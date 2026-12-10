// api/quotations/index.js
// GET  /api/quotations — list all quotations
// POST /api/quotations — create a quotation (no stock deduction, no payment)

const supabase = require('../../lib/supabase');
const { applyCors } = require('../../lib/cors');
const { requireAuth } = require('../../lib/auth');
const { createOrder } = require('../../lib/orders');

const crypto = require('crypto');
const { logActivity } = require('../../lib/activity');
const { branchFor } = require('../../lib/branch');

const kenyaToday = () => new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const r2 = (n) => Math.round(Number(n) * 100) / 100;

// A quote line is either a product from the shop (agreed price optional) or a free line such as
// labour, transport or a made-to-order item ({ kind: 'custom', name, quantity, price }).
function validateLines(items) {
  if (!Array.isArray(items) || !items.length) return 'Add at least one item to the quote.';
  if (items.length > 100) return 'Too many lines in one quote.';
  for (const i of items) {
    const qty = Number(i.quantity);
    if (!Number.isFinite(qty) || qty <= 0 || r2(qty) !== qty) return 'Each line needs a quantity above zero (up to 2 decimals).';
    if (i.kind === 'custom') {
      if (!String(i.name || '').trim()) return 'A labour or other line needs a description.';
      if (!(Number(i.price) >= 0)) return 'A labour or other line needs a price.';
    } else {
      if (!i.product_id) return 'Each product line needs a product.';
      if (i.price !== undefined && i.price !== null && i.price !== '' && !(Number(i.price) >= 0)) return 'An agreed price must be zero or more.';
    }
  }
  return null;
}

async function buildLines(customerId, items) {
  let trade = false;
  if (customerId) {
    const { data: customer } = await supabase.from('customers').select('id, customer_type').eq('id', customerId).maybeSingle();
    if (!customer) return { error: { status: 404, body: { error: 'Customer not found.' } } };
    trade = customer.customer_type === 'trade';
  }
  const productIds = items.filter(i => i.kind !== 'custom').map(i => Number(i.product_id));
  let products = [];
  if (productIds.length) {
    const { data, error } = await supabase.from('products').select('id, name, price, trade_price, cost_price, price_breaks').in('id', productIds);
    if (error) return { error: { status: 500, body: { error: 'Could not load products.' } } };
    products = data || [];
  }
  const lines = [];
  for (const item of items) {
    const qty = Number(item.quantity);
    if (item.kind === 'custom') {
      const price = r2(item.price);
      lines.push({ kind: 'custom', product_id: null, product_name: String(item.name).trim().slice(0, 150), quantity: qty, unit_price: price, list_price: null, line_total: r2(price * qty) });
      continue;
    }
    const product = products.find(p => String(p.id) === String(item.product_id));
    if (!product) return { error: { status: 400, body: { error: `Product ${item.product_id} was not found.` } } };
    const list = trade && Number(product.trade_price) > 0 ? Number(product.trade_price) : Number(product.price);
    const bulk = require('../../lib/pricing').breakPrice(product, qty, list);
    const agreed = item.price !== undefined && item.price !== null && item.price !== '' ? r2(item.price) : (bulk !== null ? bulk : list);
    lines.push({ kind: 'product', product_id: product.id, product_name: product.name, quantity: qty, unit_price: agreed, list_price: list, line_total: r2(agreed * qty) });
  }
  return { lines };
}

function quoteFields(body, subtotal) {
  const discount = body.discount === undefined || body.discount === '' || body.discount === null ? 0 : r2(body.discount);
  if (!(discount >= 0)) return { error: 'The discount must be zero or more.' };
  if (discount > subtotal) return { error: 'The discount is bigger than the quote.' };
  const days = Number(body.valid_days);
  const validUntil = /^\d{4}-\d{2}-\d{2}$/.test(body.valid_until || '') ? body.valid_until
    : addDays(kenyaToday(), Number.isInteger(days) && days > 0 && days <= 365 ? days : 14);
  return { discount, valid_until: validUntil, notes: body.notes ? String(body.notes).trim().slice(0, 1000) || null : null,
    total_amount: r2(subtotal - discount) };
}

// Saves a quotation. Returns { status, body }.
async function insertQuote(admin, body) {
  const { customer_id, customer_name, customer_phone, items } = body || {};
  const invalid = validateLines(items);
  if (invalid) return { status: 400, body: { error: invalid } };
  const built = await buildLines(customer_id, items);
  if (built.error) return built.error;
  const subtotal = r2(built.lines.reduce((s, l) => s + l.line_total, 0));
  const f = quoteFields(body, subtotal);
  if (f.error) return { status: 400, body: { error: f.error } };
  const branch = await branchFor(admin, body.branch_id);
  if (branch.error) return { status: branch.status, body: { error: branch.error } };

  const { data: inserted, error: insertError } = await supabase.from('quotations').insert({
    quote_number: `TEMP-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    customer_id: customer_id || null,
    customer_name: (customer_name && String(customer_name).trim().slice(0, 120)) || 'Walk-in Customer',
    customer_phone: customer_phone ? String(customer_phone).slice(0, 20) : null,
    total_amount: f.total_amount, discount: f.discount, valid_until: f.valid_until, notes: f.notes,
    status: 'pending', created_by: admin.id, branch_id: branch.id,
    public_token: crypto.randomBytes(18).toString('base64url'),
  }).select().single();
  if (insertError) return { status: 500, body: { error: 'Could not save the quotation.' } };

  const { data: quotation, error: updateError } = await supabase.from('quotations')
    .update({ quote_number: 'Q-' + String(inserted.id).padStart(3, '0') }).eq('id', inserted.id).select().single();
  if (updateError) return { status: 500, body: { error: 'Could not save the quotation.' } };

  const { error: itemsError } = await supabase.from('quotation_items').insert(built.lines.map(li => ({ ...li, quotation_id: quotation.id })));
  if (itemsError) {
    await supabase.from('quotations').delete().eq('id', quotation.id);
    return { status: 500, body: { error: 'Could not save the quotation items. Please try again.' } };
  }
  return { status: 201, body: quotation };
}

const isClosed = (q) => !!(q.order_id || q.job_id || q.status === 'accepted');

const PDFDocument = require('pdfkit');

const kes = (n) => `KES ${Number(n || 0).toLocaleString('en-KE', { maximumFractionDigits: 2 })}`;
const niceDay = (d) => new Date(String(d).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

async function generateQuotePDF(quote, items, res) {
  const { data: branch } = quote.branch_id ? await supabase.from('branches').select('name, address, phone').eq('id', quote.branch_id).maybeSingle() : { data: null };
  const doc = new PDFDocument({ size: 'A4', margin: 50 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${quote.quote_number}.pdf"`);
  doc.pipe(res);

  doc.font('Helvetica-Bold').fontSize(18).fillColor('#3B2A20').text('BARAKA WEST MINI HARDWARE', 50, 50);
  doc.font('Helvetica').fontSize(9).fillColor('#8A7C6A')
    .text(`${branch ? branch.name + ' — ' + (branch.address || 'Kabarnet') : 'Kabarnet, Baringo County'}`, 50, 72)
    .text(`Tel / WhatsApp: ${branch?.phone || '0723 068 125'} · barakaminihardware@gmail.com`, 50, 84);

  doc.font('Helvetica-Bold').fontSize(14).fillColor('#3B2A20').text('QUOTATION', 400, 50, { align: 'right' });
  doc.font('Helvetica').fontSize(9).fillColor('#333')
    .text(`Quote No: ${quote.quote_number}`, 400, 70, { align: 'right' })
    .text(`Date: ${niceDay(quote.created_at)}`, 400, 83, { align: 'right' })
    .text(`Valid until: ${quote.valid_until ? niceDay(quote.valid_until) : '14 days'}`, 400, 96, { align: 'right' });

  doc.moveTo(50, 115).lineTo(545, 115).strokeColor('#E7DFD1').stroke();
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#8A7C6A').text('QUOTE FOR', 50, 128);
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#221D1A').text(quote.customer_name || 'Walk-in Customer', 50, 142);
  if (quote.customer_phone) doc.font('Helvetica').fontSize(9).fillColor('#555').text(`Tel: ${quote.customer_phone}`, 50, 156);

  let y = 185;
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#fff').rect(50, y, 495, 22).fill('#3B2A20');
  doc.fillColor('#fff').text('#', 58, y + 6).text('Description', 80, y + 6).text('Qty', 300, y + 6).text('Unit Price', 350, y + 6).text('Amount', 465, y + 6);
  y += 22;
  doc.font('Helvetica').fontSize(9);
  items.forEach((item, i) => {
    const h = Math.max(22, doc.heightOfString(item.product_name, { width: 210 }) + 12);
    if (y + h > 740) { doc.addPage(); y = 50; }
    doc.rect(50, y, 495, h).fillAndStroke(i % 2 === 0 ? '#FBF8F2' : '#fff', '#E7DFD1');
    doc.fillColor('#221D1A').text(String(i + 1), 58, y + 6).text(item.product_name, 80, y + 6, { width: 210 })
      .text(String(Number(item.quantity)), 300, y + 6).text(kes(item.unit_price), 350, y + 6).text(kes(item.line_total), 465, y + 6);
    y += h;
  });
  y += 12;
  const subtotal = items.reduce((s, i) => s + Number(i.line_total), 0);
  if (Number(quote.discount) > 0) {
    doc.font('Helvetica').fontSize(10).fillColor('#555').text('Subtotal', 370, y).text(kes(subtotal), 465, y); y += 16;
    doc.fillColor('#2F6A4F').text('Discount', 370, y).text(`- ${kes(quote.discount)}`, 465, y); y += 18;
  }
  doc.font('Helvetica-Bold').fontSize(12).fillColor('#221D1A').text('Total', 370, y).text(kes(quote.total_amount), 465, y);
  y += 30;
  if (quote.notes) {
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#8A7C6A').text('NOTES', 50, y); y += 13;
    doc.font('Helvetica').fontSize(9.5).fillColor('#221D1A').text(quote.notes, 50, y, { width: 495 }); y = doc.y + 12;
  }
  doc.font('Helvetica').fontSize(9).fillColor('#8A7C6A')
    .text(`Prices are held until ${quote.valid_until ? niceDay(quote.valid_until) : '14 days from the date above'}. A deposit confirms your order.`, 50, y + 10, { width: 495 })
    .text('Asante — Baraka West Mini Hardware, Kabarnet.', 50, doc.y + 4);
  doc.end();
}

module.exports = async (req, res) => {
  if (applyCors(req, res)) return;
  const admin = await requireAuth(req, res);
  if (!admin) return;

  if (req.query?.id) {
    const { id } = req.query;
    const { data: quote, error: fetchError } = await supabase.from('quotations').select('*').eq('id', id).maybeSingle();
    if (fetchError) return res.status(500).json({ error: 'Could not load the quotation.' });
    if (!quote) return res.status(404).json({ error: 'Quotation not found.' });
    const { data: items } = await supabase.from('quotation_items').select('*').eq('quotation_id', id).order('id');
    const body = req.body || {};
    const action = req.query?.action;

    if (req.method === 'GET' && action === 'pdf') return generateQuotePDF(quote, items || [], res);
    if (req.method === 'GET') {
      const { data: revisions } = await supabase.from('quotation_revisions').select('version, snapshot, changed_by, created_at').eq('quotation_id', id).order('version', { ascending: false });
      return res.json({ ...quote, items: items || [], revisions: revisions || [] });
    }

    // Change an open quote: customer, lines, discount, notes, validity.
    if (req.method === 'PUT') {
      if (isClosed(quote)) return res.status(409).json({ error: 'This quote is already a sale or a job — make a copy to change it.' });
      const invalid = validateLines(body.items);
      if (invalid) return res.status(400).json({ error: invalid });
      const customerId = body.customer_id !== undefined ? body.customer_id || null : quote.customer_id;
      const built = await buildLines(customerId, body.items);
      if (built.error) return res.status(built.error.status).json(built.error.body);
      const subtotal = r2(built.lines.reduce((s, l) => s + l.line_total, 0));
      const f = quoteFields({ valid_until: quote.valid_until, ...body }, subtotal);
      if (f.error) return res.status(400).json({ error: f.error });
      // Keep the version before this change (revision history).
      const { count: versions } = await supabase.from('quotation_revisions').select('id', { count: 'exact', head: true }).eq('quotation_id', id);
      await supabase.from('quotation_revisions').insert({ quotation_id: Number(id), version: (versions || 0) + 1, changed_by: admin.id,
        snapshot: { total_amount: quote.total_amount, discount: quote.discount, notes: quote.notes, valid_until: quote.valid_until, customer_name: quote.customer_name,
          items: (items || []).map(i => ({ name: i.product_name || i.name, quantity: i.quantity, unit_price: i.unit_price, line_total: i.line_total })) } });
      const { data: updated, error: e1 } = await supabase.from('quotations').update({
        customer_id: customerId,
        customer_name: body.customer_name !== undefined ? (String(body.customer_name).trim().slice(0, 120) || 'Walk-in Customer') : quote.customer_name,
        customer_phone: body.customer_phone !== undefined ? (body.customer_phone ? String(body.customer_phone).slice(0, 20) : null) : quote.customer_phone,
        total_amount: f.total_amount, discount: f.discount, valid_until: f.valid_until, notes: f.notes,
        status: quote.status === 'declined' ? 'pending' : quote.status, updated_at: new Date().toISOString(),
      }).eq('id', id).select().single();
      if (e1) return res.status(500).json({ error: 'Could not save the quotation.' });
      await supabase.from('quotation_items').delete().eq('quotation_id', id);
      const { error: e2 } = await supabase.from('quotation_items').insert(built.lines.map(li => ({ ...li, quotation_id: Number(id) })));
      if (e2) return res.status(500).json({ error: 'Saved the quote but not its lines — open it and save again.' });
      return res.json(updated);
    }

    // Product lines become a sale at the quoted (agreed) prices. Labour / other lines become a job.
    if (req.method === 'POST' && action === 'convert') {
      if (quote.order_id) return res.status(409).json({ error: 'This quotation was already turned into a sale.' });
      if (quote.job_id) return res.status(409).json({ error: 'This quotation was already turned into a job.' });
      const productLines = (items || []).filter(i => i.kind !== 'custom' && i.product_id);
      const customLines = (items || []).filter(i => i.kind === 'custom');
      if (!productLines.length) return res.status(400).json({ error: 'This quote has no shop items — use "Make it a job" instead.' });
      const subtotal = (items || []).reduce((s, i) => s + Number(i.line_total), 0);
      const share = subtotal > 0 ? Number(quote.discount || 0) / subtotal : 0; // the discount is spread over every line
      const result = await createOrder(admin, {
        customer_id: quote.customer_id, customer_name: quote.customer_name, customer_phone: quote.customer_phone,
        items: productLines.map(i => ({ product_id: i.product_id, quantity: Number(i.quantity), price: r2(Number(i.unit_price) * (1 - share)) })),
        payment_method: body.payment_method, pay_now: body.pay_now, mpesa_reference: body.mpesa_reference, due_date: body.due_date,
        allow_over_limit: body.allow_over_limit, allow_below_cost: body.allow_below_cost, quotation_id: quote.id,
        branch_id: body.branch_id || quote.branch_id, use_deposit: body.use_deposit,
      });
      if (result.status !== 201) return res.status(result.status).json(result.body);
      let job = null;
      if (customLines.length) {
        const amount = r2(customLines.reduce((s, i) => s + Number(i.line_total), 0) * (1 - share));
        const { data } = await supabase.from('jobs').insert({
          customer_id: quote.customer_id, customer_name: quote.customer_name, phone: quote.customer_phone, branch_id: quote.branch_id,
          title: customLines[0].product_name.slice(0, 150), details: `From quote ${quote.quote_number}: ${customLines.map(i => `${Number(i.quantity)} × ${i.product_name}`).join('; ')}`,
          quoted_amount: amount, amount_paid: 0, status: 'new', due_date: /^\d{4}-\d{2}-\d{2}$/.test(body.due_date || '') ? body.due_date : null, created_by: admin.id,
        }).select().single();
        job = data || null;
      }
      await supabase.from('quotations').update({ status: 'accepted', order_id: result.body.order_id, job_id: job?.id || null, updated_at: new Date().toISOString() }).eq('id', quote.id);
      return res.status(201).json({ ...result.body, job_id: job?.id || null, job_amount: job?.quoted_amount || 0 });
    }

    // Whole quote becomes a workshop job (upholstery, made-to-order). Materials are taken later from the job.
    if (req.method === 'POST' && action === 'job') {
      if (isClosed(quote)) return res.status(409).json({ error: 'This quotation was already turned into a sale or a job.' });
      const { data: job, error } = await supabase.from('jobs').insert({
        customer_id: quote.customer_id, customer_name: quote.customer_name, phone: quote.customer_phone, branch_id: quote.branch_id,
        title: String(body.title || (items || [])[0]?.product_name || `Quote ${quote.quote_number}`).slice(0, 150),
        details: `From quote ${quote.quote_number}: ${(items || []).map(i => `${Number(i.quantity)} × ${i.product_name}`).join('; ')}${quote.notes ? `\n${quote.notes}` : ''}`.slice(0, 2000),
        quoted_amount: Number(quote.total_amount), amount_paid: 0, status: 'new',
        due_date: /^\d{4}-\d{2}-\d{2}$/.test(body.due_date || '') ? body.due_date : null, created_by: admin.id,
      }).select().single();
      if (error) return res.status(500).json({ error: 'Could not create the job.' });
      let deposit = null;
      if (quote.customer_id && Number(body.use_deposit) > 0) {
        const amount = Math.min(Number(body.use_deposit), Number(quote.total_amount));
        const { data, error: e } = await supabase.rpc('deposit_to_job', { p_customer_id: quote.customer_id, p_job_id: job.id, p_amount: amount, p_by: admin.id });
        deposit = e ? { error: 'The job was made but the deposit was not used — record it on the job.' } : data;
      }
      await supabase.from('quotations').update({ status: 'accepted', job_id: job.id, updated_at: new Date().toISOString() }).eq('id', quote.id);
      return res.status(201).json({ job, deposit });
    }

    // Same lines for the same (or another) customer, at today's list prices for products.
    if (req.method === 'POST' && action === 'duplicate') {
      const result = await insertQuote(admin, {
        customer_id: body.customer_id !== undefined ? body.customer_id : quote.customer_id,
        customer_name: body.customer_name !== undefined ? body.customer_name : quote.customer_name,
        customer_phone: body.customer_phone !== undefined ? body.customer_phone : quote.customer_phone,
        notes: quote.notes, branch_id: quote.branch_id,
        items: (items || []).map(i => i.kind === 'custom' ? { kind: 'custom', name: i.product_name, quantity: Number(i.quantity), price: Number(i.unit_price) }
          : { product_id: i.product_id, quantity: Number(i.quantity) }),
      });
      return res.status(result.status).json(result.body);
    }

    if (req.method === 'POST' && action === 'followup') {
      const { data, error } = await supabase.from('quotations').update({ followed_up_at: new Date().toISOString(), follow_ups: (quote.follow_ups || 0) + 1 })
        .eq('id', id).select().single();
      if (error) return res.status(500).json({ error: 'Could not save.' });
      return res.json(data);
    }

    if (req.method === 'POST' && action === 'link') {
      let token = quote.public_token;
      if (!token) {
        token = crypto.randomBytes(18).toString('base64url');
        await supabase.from('quotations').update({ public_token: token }).eq('id', id);
      }
      return res.json({ token });
    }

    if (req.method === 'POST' && action === 'status') {
      const validStatuses = ['draft', 'pending', 'declined'];
      if (!validStatuses.includes(body.status)) return res.status(400).json({ error: `Status must be one of: ${validStatuses.join(', ')}.` });
      if (isClosed(quote)) return res.status(409).json({ error: 'This quote is already a sale or a job.' });
      const { data: updated, error: updateError } = await supabase.from('quotations')
        .update({ status: body.status, decline_reason: body.status === 'declined' ? (String(body.reason || '').trim().slice(0, 200) || null) : null, updated_at: new Date().toISOString() })
        .eq('id', id).select().single();
      if (updateError) return res.status(500).json({ error: 'Could not update the quotation.' });
      if (body.status === 'declined') await logActivity(admin, 'quote_declined', { entity: 'quotation', id, details: { quote: quote.quote_number, total: quote.total_amount, reason: body.reason || null } });
      return res.json(updated);
    }

    return res.status(405).json({ error: 'Method not allowed.' });
  }

  if (req.method === 'GET') {
    const { data, error } = await supabase.from('quotations')
      .select('*, quotation_items(product_name, quantity, kind)').order('created_at', { ascending: false }).limit(500);
    if (error) return res.status(500).json({ error: 'Could not load quotations.' });
    return res.json(data);
  }

  if (req.method === 'POST') {
    const result = await insertQuote(admin, req.body || {});
    return res.status(result.status).json(result.body);
  }

  res.status(405).json({ error: 'Method not allowed.' });
};

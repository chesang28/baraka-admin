// lib/bigpack.js
// M-Pesa prompts and online deposits, fabric colours, furniture designs, job profit, staff performance,
// referral codes, eTIMS details, reorder by supplier and the monthly report PDF.
// Routed from /api/business?resource=…

const crypto = require('crypto');
const PDFDocument = require('pdfkit');
const supabase = require('./supabase');
const { requireRole } = require('./auth');
const { branchFor } = require('./branch');
const { logActivity } = require('./activity');
const mpesa = require('./mpesa');

const BACK_OFFICE = ['owner', 'manager'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const text = (v, max) => { if (v === undefined || v === null) return null; const t = String(v).trim().slice(0, max); return t || null; };
const money = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };
const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const kenyaToday = () => new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
const last9 = (p) => String(p || '').replace(/\D/g, '').slice(-9);

async function uploadImage(dataUrl, folder) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return { error: 'Choose a JPG, PNG or WebP photo.' };
  const bytes = Buffer.from(m[2], 'base64');
  if (!bytes.length || bytes.length > 3000000) return { error: 'The photo is too big (3 MB at most).' };
  const path = `${folder}/${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${IMAGE_TYPES[m[1]]}`;
  const bucket = supabase.storage.from('gallery');
  const up = await bucket.upload(path, bytes, { contentType: m[1], upsert: false });
  if (up.error) return { error: 'Could not upload the photo.' };
  return { url: bucket.getPublicUrl(path).data.publicUrl, path };
}
async function removeImage(path) { if (path && supabase.storage.from('gallery').remove) await supabase.storage.from('gallery').remove([path]); }

/* ═══════════ M-Pesa prompts ═══════════ */
const MPESA_ERRORS = {
  PHONE_INVALID: 'Enter a Safaricom number like 0712 345 678.', AMOUNT_INVALID: 'The amount must be between KSh 1 and 250,000.',
  MPESA_AUTH: 'M-Pesa did not accept the shop\'s keys. Check them in Vercel.', MPESA_REJECTED: 'M-Pesa did not send the prompt. Try again in a moment.',
};
async function sendPrompt(res, { purpose, refId, phone, amount, reference, description, branchId, by, host }) {
  if (!mpesa.enabled()) return res.status(503).json({ error: 'M-Pesa prompts are not switched on yet (the shop\'s Daraja keys are needed).', code: 'MPESA_OFF' });
  const p = mpesa.normalisePhone(phone);
  if (!p) return res.status(400).json({ error: MPESA_ERRORS.PHONE_INVALID });
  // Stops a phone being flooded with prompts.
  const { count } = await supabase.from('mpesa_payments').select('id', { count: 'exact', head: true }).eq('phone', p).gte('created_at', new Date(Date.now() - 10 * 60000).toISOString());
  if ((count || 0) >= 3) return res.status(429).json({ error: 'Three prompts were sent to this phone in the last 10 minutes. Wait a little, then try again.' });
  let sent;
  try { sent = await mpesa.stkPush({ phone: p, amount, reference, description, callbackBase: host ? `https://${host}` : '' }); }
  catch (err) { return res.status(502).json({ error: MPESA_ERRORS[err.message] || 'Could not reach M-Pesa. Try again.' }); }
  const { data, error } = await supabase.from('mpesa_payments').insert({
    checkout_id: sent.checkout_id, merchant_id: sent.merchant_id, purpose, ref_id: refId || null, phone: p, amount: sent.amount, branch_id: branchId || null, created_by: by || null,
  }).select('id, status, amount').single();
  if (error) return res.status(500).json({ error: 'The prompt was sent but could not be saved. Check M-Pesa messages before charging again.' });
  return res.status(201).json({ id: data.id, status: 'pending', amount: data.amount });
}

// Till (and workshop jobs): staff send the prompt; the till waits for the result.
async function mpesaPrompt(req, res, admin) {
  if (req.method === 'GET') {
    const { data } = await supabase.from('mpesa_payments').select('id, status, receipt, amount, result, phone').eq('id', Number(req.query.id)).maybeSingle();
    if (!data) return res.status(404).json({ error: 'Not found.' });
    return res.json(data);
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const b = req.body || {};
  const purpose = b.purpose === 'job' ? 'job' : 'till';
  const branch = await branchFor(admin, b.branch_id);
  if (branch.error) return res.status(branch.status).json({ error: branch.error });
  if (purpose === 'job') {
    const { data: job } = await supabase.from('jobs').select('id, quoted_amount, amount_paid').eq('id', Number(b.ref_id)).maybeSingle();
    if (!job) return res.status(404).json({ error: 'Job not found.' });
    if (Number(b.amount) > Number(job.quoted_amount) - Number(job.amount_paid) + 0.5) return res.status(400).json({ error: 'That is more than the job balance.' });
  }
  return sendPrompt(res, { purpose, refId: purpose === 'job' ? Number(b.ref_id) : null, phone: b.phone, amount: b.amount,
    reference: purpose === 'job' ? `JOB${Number(b.ref_id)}` : 'Baraka', description: purpose === 'job' ? 'Job payment' : 'Shop sale', branchId: branch.id, by: admin.id, host: req.headers.host });
}

// Website (no login): pay a deposit for a reservation (R-12) or a quotation (its private link).
async function publicPay(req, res) {
  if (req.method === 'GET' && req.query.id) {
    const { data } = await supabase.from('mpesa_payments').select('id, status, receipt, phone').eq('id', Number(req.query.id)).maybeSingle();
    if (!data || last9(data.phone) !== last9(req.query.phone)) return res.status(404).json({ error: 'Not found.' });
    return res.json({ status: data.status, receipt: data.status === 'paid' ? data.receipt : null });
  }
  if (req.method === 'GET') return res.json({ enabled: mpesa.enabled() });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const b = req.body || {};
  const amount = Math.ceil(Number(b.amount));
  if (!(amount >= 1)) return res.status(400).json({ error: 'Enter the amount to pay.' });
  const { count } = await supabase.from('mpesa_payments').select('id', { count: 'exact', head: true }).gte('created_at', new Date(Date.now() - 3600000).toISOString()).in('purpose', ['reserve', 'quote']);
  if ((count || 0) >= 60) return res.status(429).json({ error: 'Too many payment requests just now. Please try again later.' });
  const ref = String(b.ref || '').trim();
  const r = /^R-?(\d{1,12})$/i.exec(ref);
  if (r) {
    const { data: o } = await supabase.from('web_orders').select('id, phone, items, status, branch_id, deposit_paid').eq('id', Number(r[1])).eq('kind', 'reserve').maybeSingle();
    if (!o || last9(o.phone) !== last9(b.phone) || o.status === 'cancelled') return res.status(404).json({ error: 'Reservation not found for this phone number.' });
    const ids = (o.items || []).map(i => Number(i.product_id)).filter(Boolean);
    const { data: prods } = ids.length ? await supabase.from('products').select('id, price').in('id', ids) : { data: [] };
    const total = (o.items || []).reduce((s, i) => s + Number(i.quantity) * Number((prods || []).find(p => p.id === Number(i.product_id))?.price || 0), 0);
    if (amount > Math.max(0, total - Number(o.deposit_paid)) + 1) return res.status(400).json({ error: `That is more than the reservation (KSh ${Math.round(total - Number(o.deposit_paid)).toLocaleString()} left).` });
    return sendPrompt(res, { purpose: 'reserve', refId: o.id, phone: b.phone, amount, reference: `R${o.id}`, description: 'Deposit', branchId: o.branch_id, host: req.headers.host });
  }
  if (/^[A-Za-z0-9_-]{16,64}$/.test(ref) && b.kind === 'balance') {
    const { data: c } = await supabase.from('customers').select('id, name, phone').eq('portal_token', ref).maybeSingle();
    if (!c) return res.status(404).json({ error: 'Link not found.' });
    const { data: bal } = await supabase.rpc('customer_balances', { p_customer_id: c.id });
    const owed = Number((bal || [])[0]?.balance || 0);
    if (!(owed > 0)) return res.status(400).json({ error: 'Nothing to pay — thank you!' });
    if (amount > owed + 1) return res.status(400).json({ error: `That is more than you owe (KSh ${Math.round(owed).toLocaleString()}).` });
    return sendPrompt(res, { purpose: 'balance', refId: c.id, phone: b.phone || c.phone, amount, reference: `C${c.id}`, description: 'Balance', host: req.headers.host });
  }
  if (/^[A-Za-z0-9_-]{16,64}$/.test(ref)) {
    const { data: q } = await supabase.from('quotations').select('id, quote_number, total_amount, discount, status, branch_id, customer_id, customer_phone').eq('public_token', ref).maybeSingle();
    if (!q || q.status === 'declined') return res.status(404).json({ error: 'Quotation not found.' });
    if (amount > Number(q.total_amount) + 1) return res.status(400).json({ error: 'That is more than the quotation.' });
    return sendPrompt(res, { purpose: 'quote', refId: q.id, phone: b.phone || q.customer_phone, amount, reference: String(q.quote_number || `Q${q.id}`), description: 'Deposit', branchId: q.branch_id, host: req.headers.host });
  }
  return res.status(400).json({ error: 'Enter your reservation number (e.g. R-12).' });
}

// Safaricom calls this when the customer has paid (or cancelled).
async function mpesaCallback(req, res) {
  const ack = () => res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  if (!mpesa.tokenOk(req.query.token)) return res.status(403).json({ ResultCode: 1, ResultDesc: 'Rejected' });
  const cb = mpesa.parseCallback(req.body);
  if (!cb) return ack();
  const { data: row } = await supabase.from('mpesa_payments').select('*').eq('checkout_id', cb.checkout_id).maybeSingle();
  if (!row || row.status !== 'pending') return ack(); // unknown or already handled: never apply twice
  if (!cb.ok) { await supabase.from('mpesa_payments').update({ status: 'failed', result: cb.result }).eq('id', row.id).eq('status', 'pending'); return ack(); }
  const { data: claimed } = await supabase.from('mpesa_payments').update({ status: 'paid', receipt: cb.receipt, result: cb.result, paid_at: new Date().toISOString() })
    .eq('id', row.id).eq('status', 'pending').select('id').maybeSingle();
  if (!claimed) return ack();
  const amount = Number(cb.amount || row.amount);
  if (row.purpose === 'job') {
    await supabase.rpc('job_payment', { p_job_id: row.ref_id, p_amount: amount, p_method: 'mpesa', p_note: `M-Pesa ${cb.receipt || ''}`.trim(), p_by: row.created_by, p_branch_id: row.branch_id });
  }
  if (row.purpose === 'reserve') {
    const { data: o } = await supabase.from('web_orders').select('deposit_paid, note').eq('id', row.ref_id).maybeSingle();
    if (o) await supabase.from('web_orders').update({ deposit_paid: Number(o.deposit_paid) + amount, note: `${o.note ? o.note + '\n' : ''}Deposit KSh ${amount.toLocaleString()} paid by M-Pesa ${cb.receipt || ''}`.slice(0, 640), updated_at: new Date().toISOString() }).eq('id', row.ref_id);
  }
  if (row.purpose === 'balance') {
    await supabase.rpc('pay_customer', { p_customer_id: row.ref_id, p_amount: amount, p_method: 'mpesa', p_note: `Paid online by M-Pesa ${cb.receipt || ''}`.trim(), p_by: null, p_branch_id: row.branch_id });
  }
  if (row.purpose === 'quote') {
    const { data: q } = await supabase.from('quotations').select('id, quote_number, customer_id').eq('id', row.ref_id).maybeSingle();
    if (q?.customer_id) {
      await supabase.from('customer_deposits').insert({ customer_id: q.customer_id, kind: 'in', amount, method: 'mpesa', branch_id: row.branch_id,
        note: `Online deposit for ${q.quote_number || 'quotation'} (M-Pesa ${cb.receipt || ''})`.trim() });
    }
  }
  return ack();
}

/* ═══════════ Fabric colours ═══════════ */
async function colours(req, res, admin) {
  if (req.method === 'GET') {
    let q = supabase.from('product_colours').select('*').order('sort', { ascending: true }).order('id', { ascending: true });
    if (req.query.product_id) q = q.eq('product_id', Number(req.query.product_id));
    const { data, error } = await q;
    if (error) return res.status(500).json({ error: 'Could not load colours.' });
    return res.json(data || []);
  }
  if (!requireRole(res, admin, BACK_OFFICE, 'Only the owner or a manager can change colours.')) return;
  const b = req.body || {};
  if (req.method === 'POST') {
    const name = text(b.name, 60);
    if (!name) return res.status(400).json({ error: 'Give the colour a name (e.g. Emerald green).' });
    const { data: p } = await supabase.from('products').select('id').eq('id', Number(b.product_id)).maybeSingle();
    if (!p) return res.status(404).json({ error: 'Product not found.' });
    const { count } = await supabase.from('product_colours').select('id', { count: 'exact', head: true }).eq('product_id', p.id);
    if ((count || 0) >= 40) return res.status(400).json({ error: '40 colours at most per product.' });
    let img = {};
    if (b.image) { img = await uploadImage(b.image, 'colours'); if (img.error) return res.status(400).json({ error: img.error }); }
    const { data, error } = await supabase.from('product_colours').insert({ product_id: p.id, name, image_url: img.url || null, storage_path: img.path || null, in_stock: b.in_stock !== false, sort: count || 0 }).select().single();
    if (error) return res.status(500).json({ error: 'Could not save the colour.' });
    return res.status(201).json(data);
  }
  const id = Number(req.query.id);
  const { data: cur } = await supabase.from('product_colours').select('*').eq('id', id).maybeSingle();
  if (!cur) return res.status(404).json({ error: 'Colour not found.' });
  if (req.method === 'PUT') {
    const update = {};
    if (b.name !== undefined) { const n = text(b.name, 60); if (!n) return res.status(400).json({ error: 'The colour needs a name.' }); update.name = n; }
    if (b.in_stock !== undefined) update.in_stock = b.in_stock === true;
    if (b.image) { const img = await uploadImage(b.image, 'colours'); if (img.error) return res.status(400).json({ error: img.error }); await removeImage(cur.storage_path); update.image_url = img.url; update.storage_path = img.path; }
    const { data, error } = await supabase.from('product_colours').update(update).eq('id', id).select().maybeSingle();
    if (error) return res.status(500).json({ error: 'Could not update the colour.' });
    return res.json(data);
  }
  if (req.method === 'DELETE') {
    await removeImage(cur.storage_path);
    await supabase.from('product_colours').delete().eq('id', id);
    return res.json({ ok: true });
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

/* ═══════════ Furniture designs (made to order) ═══════════ */
async function designs(req, res, admin) {
  if (req.method === 'GET') {
    const { data, error } = await supabase.from('designs').select('*').order('sort', { ascending: true }).order('id', { ascending: true });
    if (error) return res.status(500).json({ error: 'Could not load designs.' });
    return res.json(data || []);
  }
  if (!requireRole(res, admin, BACK_OFFICE, 'Only the owner or a manager can change designs.')) return;
  const b = req.body || {};
  const fields = () => {
    const out = {};
    if (b.name !== undefined) { out.name = text(b.name, 80); if (!out.name) return { error: 'Give the design a name (e.g. L-shaped 5-seater).' }; }
    if (b.description !== undefined) out.description = text(b.description, 500);
    if (b.sizes !== undefined) out.sizes = text(b.sizes, 200);
    if (b.from_price !== undefined) { const p = b.from_price === '' || b.from_price === null ? null : money(b.from_price); if (p !== null && !(p >= 0)) return { error: 'The price must be zero or more.' }; out.from_price = p; }
    if (b.is_published !== undefined) out.is_published = b.is_published === true;
    if (b.sort !== undefined && Number.isInteger(Number(b.sort))) out.sort = Number(b.sort);
    return out;
  };
  if (req.method === 'POST') {
    const f = fields();
    if (f.error) return res.status(400).json({ error: f.error });
    if (!f.name) return res.status(400).json({ error: 'Give the design a name.' });
    let img = {};
    if (b.image) { img = await uploadImage(b.image, 'designs'); if (img.error) return res.status(400).json({ error: img.error }); }
    const { data, error } = await supabase.from('designs').insert({ ...f, image_url: img.url || null, storage_path: img.path || null }).select().single();
    if (error) return res.status(500).json({ error: 'Could not save the design.' });
    return res.status(201).json(data);
  }
  const id = Number(req.query.id);
  const { data: cur } = await supabase.from('designs').select('*').eq('id', id).maybeSingle();
  if (!cur) return res.status(404).json({ error: 'Design not found.' });
  if (req.method === 'PUT') {
    const f = fields();
    if (f.error) return res.status(400).json({ error: f.error });
    if (b.image) { const img = await uploadImage(b.image, 'designs'); if (img.error) return res.status(400).json({ error: img.error }); await removeImage(cur.storage_path); f.image_url = img.url; f.storage_path = img.path; }
    const { data, error } = await supabase.from('designs').update(f).eq('id', id).select().maybeSingle();
    if (error) return res.status(500).json({ error: 'Could not update the design.' });
    return res.json(data);
  }
  if (req.method === 'DELETE') {
    await removeImage(cur.storage_path);
    await supabase.from('designs').delete().eq('id', id);
    return res.json({ ok: true });
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

/* ═══════════ Reports: job profit, staff, reorder ═══════════ */
function range(req) {
  const to = DATE.test(req.query.to || '') ? req.query.to : kenyaToday();
  const from = DATE.test(req.query.from || '') ? req.query.from : new Date(Date.parse(to) - 29 * 86400000).toISOString().slice(0, 10);
  return { from, to };
}
async function jobProfit(req, res, admin) {
  if (!requireRole(res, admin, BACK_OFFICE)) return;
  const { from, to } = range(req);
  const { data, error } = await supabase.rpc('job_profit', { p_from: from, p_to: to });
  if (error) return res.status(500).json({ error: 'Could not work out job profit.' });
  return res.json({ from, to, jobs: data || [] });
}
async function staffPerformance(req, res, admin) {
  if (!requireRole(res, admin, ['owner'], 'Only the owner can see staff performance.')) return;
  if (req.method === 'PUT') {
    const pct = Number(req.body?.percent);
    if (!(pct >= 0 && pct <= 20)) return res.status(400).json({ error: 'Commission: choose between 0% and 20%.' });
    const { data, error } = await supabase.from('site_settings').update({ commission: { percent: Math.round(pct * 10) / 10 } }).eq('id', 1).select('commission').maybeSingle();
    if (error) return res.status(500).json({ error: 'Could not save.' });
    return res.json(data.commission);
  }
  const { from, to } = range(req);
  const [{ data, error }, { data: st }] = await Promise.all([
    supabase.rpc('staff_performance', { p_from: from, p_to: to }),
    supabase.from('site_settings').select('commission').eq('id', 1).maybeSingle(),
  ]);
  if (error) return res.status(500).json({ error: 'Could not load staff performance.' });
  const pct = Number(st?.commission?.percent) || 0;
  return res.json({ from, to, percent: pct, staff: (data || []).map(s => ({ ...s, commission: Math.round(Number(s.sales) * pct) / 100 })) });
}
async function reorder(req, res, admin) {
  if (!requireRole(res, admin, BACK_OFFICE)) return;
  const branch = await branchFor(admin, req.query.branch_id, { allowAll: true });
  if (branch.error) return res.status(branch.status).json({ error: branch.error });
  const { data, error } = await supabase.rpc('reorder_by_supplier', { p_branch_id: branch.id || null });
  if (error) return res.status(500).json({ error: 'Could not work out what to reorder.' });
  const groups = new Map();
  for (const r of data || []) {
    const key = r.supplier_id || 0;
    if (!groups.has(key)) groups.set(key, { supplier_id: r.supplier_id, supplier_name: r.supplier_name || 'No supplier yet', supplier_phone: r.supplier_phone, items: [], total: 0 });
    const g = groups.get(key);
    g.items.push(r);
    g.total += Number(r.suggested_qty) * Number(r.last_cost || 0);
  }
  return res.json([...groups.values()].map(g => ({ ...g, total: Math.round(g.total) })));
}

/* ═══════════ Referral codes & settings ═══════════ */
function makeCode(name) {
  const letters = String(name || 'BW').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4) || 'BW';
  return letters + String(crypto.randomInt(100, 1000));
}
async function referral(req, res, admin) {
  if (req.method === 'GET' && !req.query.customer_id) {
    const { data } = await supabase.from('site_settings').select('referral').eq('id', 1).maybeSingle();
    return res.json(data?.referral || { enabled: false, amount: 200 });
  }
  if (req.method === 'PUT') {
    if (!requireRole(res, admin, ['owner'], 'Only the owner can change referral rewards.')) return;
    const amount = Number(req.body?.amount);
    if (!(amount >= 0 && amount <= 5000)) return res.status(400).json({ error: 'Reward: between KSh 0 and 5,000.' });
    const value = { enabled: req.body?.enabled === true, amount: Math.round(amount) };
    await supabase.from('site_settings').update({ referral: value }).eq('id', 1);
    return res.json(value);
  }
  // A customer's code (made the first time it is asked for).
  const { data: c } = await supabase.from('customers').select('id, name, referral_code').eq('id', Number(req.query.customer_id || req.body?.customer_id)).maybeSingle();
  if (!c) return res.status(404).json({ error: 'Customer not found.' });
  if (c.referral_code) return res.json({ code: c.referral_code });
  for (let i = 0; i < 5; i++) {
    const code = makeCode(c.name);
    const { error } = await supabase.from('customers').update({ referral_code: code }).eq('id', c.id).is('referral_code', null);
    if (!error) return res.json({ code });
  }
  return res.status(500).json({ error: 'Could not make a code. Try again.' });
}
// eTIMS details (KRA PIN etc.) shown on invoices. Sending invoices to KRA starts once the shop is registered.
async function etims(req, res, admin) {
  if (req.method === 'GET') {
    const { data } = await supabase.from('site_settings').select('etims').eq('id', 1).maybeSingle();
    return res.json(data?.etims || {});
  }
  if (!requireRole(res, admin, ['owner'], 'Only the owner can change tax details.')) return;
  const b = req.body || {};
  const pin = text(b.kra_pin, 11);
  if (pin && !/^[AP]\d{9}[A-Z]$/i.test(pin)) return res.status(400).json({ error: 'A KRA PIN looks like P051234567X.' });
  const value = { kra_pin: pin ? pin.toUpperCase() : null, vat_registered: b.vat_registered === true, branch_code: text(b.branch_code, 10), device_serial: text(b.device_serial, 40) };
  await supabase.from('site_settings').update({ etims: value }).eq('id', 1);
  await logActivity(admin, 'tax_details_changed', { details: { kra_pin: value.kra_pin, vat: value.vat_registered } });
  return res.json(value);
}

/* ═══════════ Monthly report (PDF) ═══════════ */
async function monthlyReport(req, res, admin) {
  if (!requireRole(res, admin, BACK_OFFICE)) return;
  const today = kenyaToday();
  const month = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : (() => { const d = new Date(Date.parse(today.slice(0, 7) + '-01') - 86400000); return d.toISOString().slice(0, 7); })();
  const from = `${month}-01`;
  const to = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const prevTo = new Date(Date.parse(from) - 86400000).toISOString().slice(0, 10);
  const prevFrom = prevTo.slice(0, 7) + '-01';
  const [cur, prev, debt, staff, jobs] = await Promise.all([
    supabase.rpc('business_report', { p_from: from, p_to: to, p_branch_id: null }),
    supabase.rpc('business_report', { p_from: prevFrom, p_to: prevTo, p_branch_id: null }),
    supabase.rpc('debtors'),
    supabase.rpc('staff_performance', { p_from: from, p_to: to }),
    supabase.rpc('job_profit', { p_from: from, p_to: to }),
  ]);
  if (cur.error) return res.status(500).json({ error: 'Could not build the report.' });
  const r = cur.data || {}, p = prev.data || {};
  const k = (n) => `KSh ${Math.round(Number(n) || 0).toLocaleString('en-KE')}`;
  const change = (a, b) => (Number(b) > 0 ? `${Number(a) >= Number(b) ? '+' : ''}${Math.round((Number(a) - Number(b)) / Number(b) * 100)}%` : '—');
  const monthName = new Date(from + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  const doc = new PDFDocument({ size: 'A4', margin: 46 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="Baraka-report-${month}.pdf"`);
  doc.pipe(res);
  doc.rect(0, 0, doc.page.width, 78).fill('#3B2A20');
  doc.fillColor('#fff').font('Helvetica-Bold').fontSize(18).text('Baraka West Mini Hardware', 46, 24);
  doc.font('Helvetica').fontSize(11).fillColor('#E9D9B8').text(`Monthly report — ${monthName}`, 46, 48);
  doc.moveDown(2.2);
  const row = (label, value, note) => {
    const y = doc.y;
    doc.font('Helvetica').fontSize(10.5).fillColor('#333').text(label, 46, y, { width: 220 });
    doc.font('Helvetica-Bold').fillColor('#221D1A').text(value, 270, y, { width: 140, align: 'right' });
    if (note) doc.font('Helvetica').fontSize(9).fillColor('#8A7C6A').text(note, 420, y + 1, { width: 130 });
    doc.moveDown(0.35);
  };
  const head = (t) => { doc.moveDown(0.6); doc.font('Helvetica-Bold').fontSize(12.5).fillColor('#3B2A20').text(t, 46); doc.moveTo(46, doc.y + 2).lineTo(549, doc.y + 2).strokeColor('#E3D7C3').stroke(); doc.moveDown(0.5); };
  head('Money');
  row('Sales', k(r.revenue), `vs last month ${change(r.revenue, p.revenue)}`);
  row('Gross profit', k(r.gross_profit), `vs last month ${change(r.gross_profit, p.gross_profit)}`);
  row('Expenses', k(r.expenses));
  row('Net profit', k(r.net_profit), `vs last month ${change(r.net_profit, p.net_profit)}`);
  row('Number of sales', String(r.transactions || 0));
  const mi = r.money_in || {};
  row('Money in: cash / M-Pesa / bank', `${k(mi.cash)} / ${k(mi.mpesa)} / ${k(mi.bank)}`);
  row('Customers owe the shop', k((debt.data || []).reduce((s, d) => s + Number(d.balance), 0)), `${(debt.data || []).filter(d => d.days_overdue > 0).length} overdue`);
  row('Stock value (at cost)', k(r.stock_value), `${r.out_of_stock || 0} items out of stock`);
  if (r.cancelled?.count) row('Undone sales', `${r.cancelled.count} (${k(r.cancelled.amount)})`);
  head('Best products (profit)');
  (r.product_margins || []).slice(0, 8).forEach(m => row(String(m.product_name || 'Service').slice(0, 40), k(m.profit), `${Number(m.margin_pct)}% margin`));
  if ((r.slow_movers || []).length) {
    head('Not selling (money tied up)');
    r.slow_movers.slice(0, 6).forEach(s => row(String(s.name).slice(0, 40), k(s.stock_value), `${Number(s.stock_quantity)} in stock`));
  }
  if ((r.by_branch || []).length > 1) { head('Branches'); r.by_branch.forEach(b => row(b.name, k(b.revenue), `profit ${k(b.gross_profit)}`)); }
  const jl = jobs.data || [];
  if (jl.length) {
    head('Workshop jobs');
    row('Jobs taken', String(jl.length));
    row('Value of jobs', k(jl.reduce((s, j) => s + Number(j.price), 0)));
    row('Profit after materials and labour', k(jl.reduce((s, j) => s + Number(j.profit), 0)));
  }
  if ((staff.data || []).length) { head('Staff'); staff.data.filter(s => Number(s.transactions) > 0).forEach(s => row(s.name, k(s.sales), `${s.transactions} sales${Number(s.discounts) > 0 ? ` · ${k(s.discounts)} discounts` : ''}`)); }
  doc.moveDown(1.2).font('Helvetica').fontSize(8.5).fillColor('#8A7C6A').text(`Made ${new Date().toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })} from the shop system.`, 46);
  doc.end();
}

// Parts of the system the owner has switched off. Everyone signed in reads it; only the owner changes it.
const FEATURE_KEYS = ['quotations', 'jobs', 'layaways', 'deliveries', 'deposits', 'institutions', 'offcuts', 'workers', 'campaign', 'forecast',
  'slowstock', 'website', 'weborders', 'mpesacheck', 'referrals', 'designs', 'cut', 'services', 'returns', 'hold', 'jobprofit', 'staffperf'];
async function features(req, res, admin) {
  if (req.method === 'GET') {
    const { data } = await supabase.from('site_settings').select('features').eq('id', 1).maybeSingle();
    return res.json({ off: (data?.features?.off || []).filter(k => FEATURE_KEYS.includes(k)), keys: FEATURE_KEYS, allow_no_stock: data?.features?.allow_no_stock === true });
  }
  if (req.method !== 'PUT') return res.status(405).json({ error: 'Method not allowed.' });
  if (!requireRole(res, admin, ['owner'], 'Only the owner can switch parts of the system on or off.')) return;
  const { data: cur } = await supabase.from('site_settings').select('features').eq('id', 1).maybeSingle();
  const off = req.body?.off !== undefined ? [...new Set((Array.isArray(req.body.off) ? req.body.off : []).filter(k => FEATURE_KEYS.includes(k)))] : (cur?.features?.off || []);
  const allowNoStock = req.body?.allow_no_stock !== undefined ? req.body.allow_no_stock === true : cur?.features?.allow_no_stock === true;
  const { error } = await supabase.from('site_settings').update({ features: { off, allow_no_stock: allowNoStock } }).eq('id', 1);
  if (error) return res.status(500).json({ error: 'Could not save.' });
  await logActivity(admin, 'features_changed', { details: { off, allow_no_stock: allowNoStock } });
  return res.json({ off, keys: FEATURE_KEYS, allow_no_stock: allowNoStock });
}

/* ═══════════ Fix-stock list: sold before the stock was entered ═══════════ */
async function stockGaps(req, res, admin) {
  if (req.method === 'GET') {
    const { data } = await supabase.from('stock_gaps').select('id, product_id, branch_id, quantity, order_id, created_at').is('resolved_at', null).order('created_at', { ascending: false }).limit(100);
    const ids = [...new Set((data || []).map(g => g.product_id))], oids = [...new Set((data || []).map(g => g.order_id).filter(Boolean))];
    const [{ data: prods }, { data: ords }] = await Promise.all([
      ids.length ? supabase.from('products').select('id, name, unit').in('id', ids) : Promise.resolve({ data: [] }),
      oids.length ? supabase.from('orders').select('id, order_number').in('id', oids) : Promise.resolve({ data: [] }),
    ]);
    return res.json((data || []).map(g => ({ ...g, product_name: (prods || []).find(p => p.id === g.product_id)?.name || '', unit: (prods || []).find(p => p.id === g.product_id)?.unit || '',
      order_number: (ords || []).find(o => o.id === g.order_id)?.order_number || '' })));
  }
  if (req.method === 'PUT') {
    if (!requireRole(res, admin, BACK_OFFICE, 'Only the owner or a manager can tick these off.')) return;
    const { data, error } = await supabase.from('stock_gaps').update({ resolved_at: new Date().toISOString(), resolved_by: admin.id }).eq('id', Number(req.query.id)).select('id').maybeSingle();
    if (error || !data) return res.status(404).json({ error: 'Not found.' });
    return res.json({ ok: true });
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

/* ═══════════ Sales page: summary cards ═══════════ */
async function salesSummary(req, res, admin) {
  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  const today = kenyaToday();
  const to = DATE.test(req.query.to || '') ? req.query.to : today;
  const from = DATE.test(req.query.from || '') ? req.query.from : to;
  const branch = await branchFor(admin, req.query.branch_id, { allowAll: true });
  if (branch.error) return res.status(branch.status).json({ error: branch.error });
  let qo = supabase.from('orders').select('id, total_amount, amount_paid, payment_status, order_status, due_date, is_opening_balance')
    .gte('created_at', `${from}T00:00:00+03:00`).lte('created_at', `${to}T23:59:59.999+03:00`).neq('order_status', 'cancelled');
  let qp = supabase.from('order_payments').select('amount, method').gte('paid_at', `${from}T00:00:00+03:00`).lte('paid_at', `${to}T23:59:59.999+03:00`);
  let qu = supabase.from('orders').select('id, total_amount, amount_paid, due_date').neq('payment_status', 'paid').neq('order_status', 'cancelled');
  if (branch.id) { qo = qo.eq('branch_id', branch.id); qp = qp.eq('branch_id', branch.id); qu = qu.eq('branch_id', branch.id); }
  const [{ data: orders }, { data: pays }, { data: unpaid }] = await Promise.all([qo, qp, qu]);
  const real = (orders || []).filter(o => !o.is_opening_balance);
  const mix = {};
  (pays || []).forEach(p => { const m = p.method || 'cash'; mix[m] = Math.round(((mix[m] || 0) + Number(p.amount)) * 100) / 100; });
  const soon = new Date(Date.parse(today) + 3 * 86400000).toISOString().slice(0, 10);
  const open = (unpaid || []).map(o => ({ ...o, owed: Number(o.total_amount) - Number(o.amount_paid) })).filter(o => o.owed > 0.009);
  return res.json({ from, to, count: real.length, total: Math.round(real.reduce((s, o) => s + Number(o.total_amount), 0) * 100) / 100,
    payment_mix: mix, pending: { count: open.length, amount: Math.round(open.reduce((s, o) => s + o.owed, 0)),
      overdue: open.filter(o => o.due_date && o.due_date < today).length, due_soon: open.filter(o => o.due_date && o.due_date >= today && o.due_date <= soon).length } });
}

/* ═══════════ Phone alerts (web push) ═══════════ */
async function push(req, res, admin) {
  const alerts = require('./alerts');
  if (req.method === 'GET') {
    const { count } = await supabase.from('push_subscriptions').select('id', { count: 'exact', head: true }).eq('admin_id', admin.id);
    return res.json({ enabled: alerts.ready(), public_key: process.env.VAPID_PUBLIC_KEY || null, subscribed: (count || 0) > 0 });
  }
  if (!requireRole(res, admin, BACK_OFFICE, 'Alerts are for the owner and managers.')) return;
  const sub = req.body?.subscription;
  if (req.method === 'POST' && req.query.action === 'test') {
    const r = await alerts.notify('Baraka alerts are on', 'You will get a message like this when something needs attention.', { roles: [admin.role] });
    return res.json(r);
  }
  if (req.method === 'POST') {
    if (!alerts.ready()) return res.status(503).json({ error: 'Phone alerts are not switched on yet.' });
    if (!sub || !/^https:\/\/[^\s]{10,500}$/.test(sub.endpoint || '') || !sub.keys?.p256dh || !sub.keys?.auth) return res.status(400).json({ error: 'This phone did not give a valid alert address.' });
    const { error } = await supabase.from('push_subscriptions').upsert({ admin_id: admin.id, endpoint: sub.endpoint, keys: { p256dh: String(sub.keys.p256dh).slice(0, 200), auth: String(sub.keys.auth).slice(0, 100) } }, { onConflict: 'endpoint' });
    if (error) return res.status(500).json({ error: 'Could not switch alerts on.' });
    return res.status(201).json({ subscribed: true });
  }
  if (req.method === 'DELETE') {
    await supabase.from('push_subscriptions').delete().eq('admin_id', admin.id).eq('endpoint', String(req.body?.endpoint || req.query.endpoint || ''));
    return res.json({ subscribed: false });
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}
async function alertSettings(req, res, admin) {
  const alerts = require('./alerts');
  if (req.method === 'GET') return res.json(await alerts.limits());
  if (!requireRole(res, admin, ['owner'], 'Only the owner can change alert limits.')) return;
  const b = req.body || {}, out = {};
  for (const k of Object.keys(alerts.DEFAULTS)) {
    const n = Number(b[k]);
    if (!(n >= 0 && n <= 10000000)) return res.status(400).json({ error: 'Alert limits must be zero or more.' });
    out[k] = Math.round(n);
  }
  await supabase.from('site_settings').update({ alerts: out }).eq('id', 1);
  return res.json(out);
}

/* ═══════════ Cash-up history per person ═══════════ */
async function cashHistory(req, res, admin) {
  if (!requireRole(res, admin, BACK_OFFICE)) return;
  const since = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
  const [{ data: rows }, { data: staff }, lim] = await Promise.all([
    supabase.from('cash_counts').select('id, count_date, branch_id, expected_cash, counted_cash, difference, counted_by, note, created_at').gte('count_date', since).order('created_at', { ascending: false }).limit(300),
    supabase.from('admins').select('id, full_name, username'),
    require('./alerts').limits(),
  ]);
  const name = new Map((staff || []).map(a => [a.id, a.full_name || a.username]));
  const people = new Map();
  for (const r of rows || []) {
    const k = r.counted_by || 0;
    if (!people.has(k)) people.set(k, { admin_id: r.counted_by, name: name.get(r.counted_by) || 'Unknown', counts: 0, short_times: 0, short_total: 0, over_total: 0, short_7d: 0 });
    const p = people.get(k);
    p.counts++;
    const d = Number(r.difference);
    if (d <= -Number(lim.cash_short)) { p.short_times++; if (Date.parse(r.created_at) > Date.now() - 7 * 86400000) p.short_7d++; }
    if (d < 0) p.short_total += -d; else p.over_total += d;
  }
  const list = [...people.values()].map(p => ({ ...p, short_total: Math.round(p.short_total), over_total: Math.round(p.over_total), warning: p.short_7d >= 2 }));
  return res.json({ limit: lim.cash_short, people: list, counts: (rows || []).slice(0, 60).map(r => ({ ...r, counted_by_name: name.get(r.counted_by) || '' })) });
}

module.exports = { stockGaps, salesSummary, mpesaPrompt, features, push, alertSettings, cashHistory, publicPay, mpesaCallback, colours, designs, jobProfit, staffPerformance, reorder, referral, etims, monthlyReport };

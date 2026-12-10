// api/orders/[id].js
// GET  /api/orders/:id                — full order detail with items and payment history
// POST /api/orders/:id?action=payment — record a payment against this order

const supabase = require('../../lib/supabase');
const { applyCors } = require('../../lib/cors');
const { requireAuth, requireRole, canSeeCosts, stripCosts } = require('../../lib/auth');
const { branchFor } = require('../../lib/branch');
const { logActivity } = require('../../lib/activity');
const PDFDocument = require('pdfkit');

function generateInvoicePDF(order, items, res, tax = {}){
  const doc = new PDFDocument({ size: 'A4', margin: 50 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${order.invoice_number}.pdf"`);
  doc.pipe(res);

  doc.font('Helvetica-Bold').fontSize(18).fillColor('#3B2A20').text('BARAKA WEST MINI HARDWARE', 50, 50);
  doc.font('Helvetica').fontSize(10).fillColor('#8A7C6A').text('Kabarnet Branches, Baringo County, Kenya', 50, 72);
  if (tax.kra_pin) doc.font('Helvetica').fontSize(9).fillColor('#555').text(`KRA PIN: ${tax.kra_pin}`, 50, 86);

  doc.font('Helvetica-Bold').fontSize(14).fillColor('#3B2A20').text('SALES INVOICE', 400, 50, { align: 'right' });
  doc.font('Helvetica').fontSize(9).fillColor('#333')
    .text(`Invoice No: ${order.invoice_number}`, 400, 70, { align: 'right' })
    .text(`Order Ref: ${order.order_number}`, 400, 83, { align: 'right' })
    .text(`Issue Date: ${new Date(order.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`, 400, 96, { align: 'right' });

  doc.moveTo(50, 125).lineTo(545, 125).strokeColor('#E7DFD1').stroke();

  doc.font('Helvetica-Bold').fontSize(10).fillColor('#8A7C6A').text('BILL TO', 50, 140);
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#221D1A').text(order.customer_name || 'Walk-in Customer', 50, 154);
  if (order.customer_phone) doc.font('Helvetica').fontSize(9).fillColor('#555').text(`Tel: ${order.customer_phone}`, 50, 168);
  // Schools, hotels and churches order with an LPO number.
  if (order.lpo_number) doc.font('Helvetica-Bold').fontSize(9).fillColor('#3B2A20').text(`LPO No: ${order.lpo_number}`, 50, 181);

  let y = 200;
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#fff').rect(50, y, 495, 22).fill('#3B2A20');
  doc.fillColor('#fff').text('#', 58, y + 6).text('Description', 90, y + 6).text('Qty', 300, y + 6).text('Unit Price', 350, y + 6).text('Amount', 470, y + 6);
  y += 22;

  doc.font('Helvetica').fontSize(9).fillColor('#221D1A');
  items.forEach((item, i) => {
    doc.rect(50, y, 495, 22).fillAndStroke(i % 2 === 0 ? '#FBF8F2' : '#fff', '#E7DFD1');
    doc.fillColor('#221D1A')
      .text(String(i + 1), 58, y + 6)
      .text(item.product_name, 90, y + 6, { width: 200 })
      .text(String(Number(item.quantity)), 300, y + 6)
      .text(`KES ${Number(item.unit_price).toLocaleString()}`, 350, y + 6)
      .text(`KES ${Number(item.line_total).toLocaleString()}`, 470, y + 6);
    y += 22;
  });

  y += 15;
  const totalsX = 380;
  doc.font('Helvetica').fontSize(10).fillColor('#555')
    .text('Subtotal', totalsX, y).text(`KES ${Number(order.subtotal).toLocaleString()}`, 470, y);
  y += 18;
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#221D1A')
    .text('Total', totalsX, y).text(`KES ${Number(order.total_amount).toLocaleString()}`, 470, y);
  y += 18;
  // VAT-registered shops: prices include 16% VAT, shown separately.
  if (tax.vat_registered) {
    const vat = Math.round(Number(order.total_amount) * 16 / 116 * 100) / 100;
    doc.font('Helvetica').fontSize(9).fillColor('#555').text('of which VAT 16%', totalsX, y).text(`KES ${vat.toLocaleString()}`, 470, y);
    y += 16;
  }
  doc.font('Helvetica').fontSize(10).fillColor('#2F6A4F')
    .text('Amount Paid', totalsX, y).text(`KES ${Number(order.amount_paid).toLocaleString()}`, 470, y);
  y += 18;
  const balance = Number(order.total_amount) - Number(order.amount_paid);
  doc.font('Helvetica-Bold').fontSize(10).fillColor(balance > 0 ? '#B3453A' : '#2F6A4F')
    .text('Balance Due', totalsX, y).text(`KES ${balance.toLocaleString()}`, 470, y);

  doc.font('Helvetica').fontSize(9).fillColor('#8A7C6A').text('Thank you for your business!', 50, y + 60);

  doc.end();
}

module.exports = async (req, res) => {
  if (applyCors(req, res)) return;
  const admin = await requireAuth(req, res);
  if (!admin) return;

  const { id } = req.query;

  const { data: order, error: fetchError } = await supabase.from('orders').select('*').eq('id', id).maybeSingle();
  if (fetchError) return res.status(500).json({ error: fetchError.message });
  if (!order) return res.status(404).json({ error: 'Order not found.' });

  if (req.method === 'GET' && req.query?.action === 'invoice') {
    const [{ data: items }, { data: st }] = await Promise.all([
      supabase.from('order_items').select('*').eq('order_id', id),
      supabase.from('site_settings').select('etims').eq('id', 1).maybeSingle(),
    ]);
    return generateInvoicePDF(order, items || [], res, st?.etims || {});
  }

  if (req.method === 'GET') {
    const [{ data: items }, { data: payments }, { data: returns }] = await Promise.all([
      supabase.from('order_items').select('*').eq('order_id', id),
      supabase.from('order_payments').select('*').eq('order_id', id).order('paid_at', { ascending: false }),
      supabase.from('sale_returns').select('product_name, quantity, amount, refunded, refund_method, reason, created_at').eq('order_id', id).order('created_at', { ascending: false }),
    ]);
    // Timeline: who did what to this sale, in order.
    const { data: staff } = await supabase.from('admins').select('id, full_name, username');
    const who = (id) => { const a = (staff || []).find(x => x.id === id); return a ? (a.full_name || a.username) : null; };
    const history = [{ at: order.created_at, what: `Sale recorded${order.payment_method ? ` (${order.payment_method})` : ''}`, by: who(order.created_by) }]
      .concat((payments || []).map(p => ({ at: p.paid_at, what: `Payment KSh ${Number(p.amount).toLocaleString()}${p.method ? ` by ${p.method}` : ''}${p.note ? ` — ${p.note}` : ''}`, by: who(p.recorded_by) })))
      .concat((returns || []).map(r => ({ at: r.created_at, what: `Taken back: ${Number(r.quantity)} × ${r.product_name}${Number(r.refunded) > 0 ? ` (KSh ${Number(r.refunded).toLocaleString()} back by ${r.refund_method})` : ''}${r.reason ? ` — ${r.reason}` : ''}`, by: null })))
      .concat(order.order_status === 'cancelled' ? [{ at: order.cancelled_at, what: `Sale undone${order.cancel_reason ? ` — ${order.cancel_reason}` : ''}`, by: who(order.cancelled_by) }] : [])
      .filter(h => h.at).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const detail = { ...order, items: items || [], payments: payments || [], returns: returns || [], history };
    return res.json(canSeeCosts(admin) ? detail : stripCosts(detail));
  }

  if (req.method === 'POST' && req.query?.action === 'payment') {
    const amount = Number(req.body?.amount);
    if (Number.isNaN(amount) || amount <= 0) {
      return res.status(400).json({ error: 'Payment amount must be a positive number.' });
    }

    // Lock-protected in the database, so two payments at the same moment
    // can't overwrite each other's amount_paid.
    const { data: updated, error } = await supabase.rpc('record_order_payment', {
      p_order_id: Number(id),
      p_amount: amount,
      p_note: req.body?.note ? String(req.body.note) : null,
      p_recorded_by: admin.id,
      p_method: ['cash', 'mpesa', 'bank'].includes(req.body?.method) ? req.body.method : null,
      p_branch_id: admin.branch_id || null,
    });
    if (error) {
      if (error.message === 'ORDER_CANCELLED') return res.status(400).json({ error: 'This sale was undone — no payment can be recorded.' });
      if (error.message?.startsWith('OVERPAYMENT')) {
        const remaining = error.message.split(':')[1];
        return res.status(400).json({ error: `Payment exceeds the balance due (${remaining} remaining).` });
      }
      return res.status(500).json({ error: 'Could not record payment.' });
    }

    return res.status(201).json(updated);
  }

  // Return some items (not the whole sale): stock goes back, money back or kept as the customer's deposit.
  if (req.method === 'POST' && req.query?.action === 'return') {
    if (!requireRole(res, admin, ['owner', 'manager'], 'Only the owner or a manager can take back goods.')) return;
    const branch = await branchFor(admin, order.branch_id);
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    const b = req.body || {};
    const lines = Array.isArray(b.lines) ? b.lines.slice(0, 100).map(l => ({ item_id: Number(l.item_id), quantity: Math.round(Number(l.quantity) * 100) / 100 }))
      .filter(l => Number.isInteger(l.item_id) && l.quantity > 0) : [];
    if (!lines.length) return res.status(400).json({ error: 'Choose what is being returned.' });
    const refund = ['cash', 'mpesa', 'bank', 'deposit'].includes(b.refund) ? b.refund : null;
    if (!refund) return res.status(400).json({ error: 'Choose how the money goes back: cash, M-Pesa, bank or deposit.' });
    const reason = String(b.reason || '').trim().slice(0, 300);
    if (!reason) return res.status(400).json({ error: 'Say why the goods came back (e.g. wrong size).' });
    const { data, error } = await supabase.rpc('return_items', { p_order_id: Number(id), p_lines: lines, p_refund: refund, p_reason: reason, p_by: admin.id });
    if (error) {
      const m = error.message || '';
      if (m === 'ALREADY_CANCELLED') return res.status(409).json({ error: 'This sale was already undone.' });
      if (m === 'NEEDS_CUSTOMER') return res.status(400).json({ error: 'This sale has no customer, so the money cannot be kept as a deposit. Give it back in cash or M-Pesa.' });
      if (m === 'USE_UNDO') return res.status(400).json({ error: 'Everything is coming back — use "Undo sale" instead.' });
      if (m.startsWith('TOO_MANY')) { const [, name, q] = m.split(':'); return res.status(400).json({ error: `Only ${Number(q)} of "${name}" were sold.` }); }
      if (m === 'ITEM_NOT_FOUND') return res.status(404).json({ error: 'That item is not on this sale.' });
      return res.status(500).json({ error: 'Could not record the return.' });
    }
    await logActivity(admin, 'items_returned', { entity: 'order', id, details: { order: order.order_number, items: data.items, amount: data.returned, refunded: data.refunded, method: refund, reason }, branchId: order.branch_id });
    return res.json(data);
  }

  // Undo a sale (wrong item, returned goods): stock goes back, money paid is recorded as refunded.
  if (req.method === 'POST' && req.query?.action === 'cancel') {
    if (!requireRole(res, admin, ['owner', 'manager'], 'Only the owner or a manager can undo a sale.')) return;
    const branch = await branchFor(admin, order.branch_id);
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    const reason = String(req.body?.reason || '').trim().slice(0, 300);
    if (!reason) return res.status(400).json({ error: 'Say why the sale is being undone.' });
    const { data, error } = await supabase.rpc('cancel_order', { p_order_id: Number(id), p_reason: reason, p_by: admin.id });
    if (error) {
      if (error.message === 'ALREADY_CANCELLED') return res.status(409).json({ error: 'This sale was already undone.' });
      if (error.message === 'OPENING_BALANCE') return res.status(400).json({ error: 'An opening balance cannot be undone here.' });
      return res.status(500).json({ error: 'Could not undo the sale.' });
    }
    await logActivity(admin, 'sale_cancelled', { entity: 'order', id, details: { order: order.order_number, total: order.total_amount, paid: order.amount_paid, reason }, branchId: order.branch_id });
    return res.json(data);
  }

  res.status(405).json({ error: 'Method not allowed.' });
};

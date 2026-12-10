// lib/pack.js
// Customer deposits, stock take, offcuts and rolls, bulk price changes, supplier orders,
// monthly target, worker log, M-Pesa statement check, activity log and backups.
// Routed from /api/business?resource=deposits|stock-count|offcuts|rolls|bulk-price|
//   supplier-orders|target|workers|mpesa-check|activity|backup

const supabase = require('./supabase');
const { requireRole } = require('./auth');
const { branchFor } = require('./branch');
const { logActivity } = require('./activity');

const METHODS = ['cash', 'mpesa', 'bank'];
const BACK_OFFICE = ['owner', 'manager'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const text = (v, max) => { if (v === undefined || v === null) return null; const t = String(v).trim().slice(0, max); return t || null; };
const money = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };
const kenyaToday = () => new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
const shillings = (n) => `KSh ${Math.round(Number(n) || 0).toLocaleString()}`;

function rpcFail(res, error, fallback) {
  const msg = error?.message || '';
  if (msg.startsWith('NOT_ENOUGH_DEPOSIT')) return res.status(400).json({ error: `The customer only has ${shillings(msg.split(':')[1])} on deposit.` });
  if (msg.startsWith('OVERPAYMENT')) return res.status(400).json({ error: `That is more than what is owed on the sale (${shillings(msg.split(':')[1])}).` });
  if (msg.startsWith('INSUFFICIENT_STOCK')) {
    const [, name, have] = msg.split(':');
    return res.status(409).json({ error: `Only ${Number(have)} of "${name}" at this branch.` });
  }
  const words = {
    INVALID_AMOUNT: [400, 'Enter an amount above zero.'], INVALID_METHOD: [400, 'Choose cash, M-Pesa or bank.'],
    CUSTOMER_NOT_FOUND: [404, 'Customer not found.'], ORDER_NOT_FOUND: [404, 'That sale is not this customer\'s.'],
    QUOTATION_NOT_FOUND: [404, 'Quotation not found.'], COUNT_OPEN: [409, 'A stock take is already open at this branch — finish or cancel it first.'],
    COUNT_NOT_FOUND: [404, 'Stock take not found.'], COUNT_CLOSED: [400, 'This stock take is already finished.'],
    BRANCH_NOT_FOUND: [400, 'That branch does not exist or is closed.'], PRODUCT_NOT_FOUND: [404, 'Product not found.'],
    ALREADY_OFFCUT: [400, 'That is already an offcut.'], INVALID_QUANTITY: [400, 'Enter a length or quantity above zero.'],
    INVALID_PRICE: [400, 'The price must be zero or more.'], ORDER_CANCELLED: [400, 'That sale was undone.'],
  };
  if (words[msg]) return res.status(words[msg][0]).json({ error: words[msg][1] });
  return res.status(500).json({ error: fallback });
}

// ── Customer deposits ─────────────────────────────────────────────────────
async function deposits(req, res, admin) {
  const body = req.body || {};
  if (req.method === 'GET') {
    if (req.query.customer_id) {
      const id = Number(req.query.customer_id);
      const [bal, hist] = await Promise.all([
        supabase.rpc('deposit_balance', { p_customer_id: id }),
        supabase.from('customer_deposits').select('*').eq('customer_id', id).order('created_at', { ascending: false }).limit(50),
      ]);
      if (bal.error || hist.error) return res.status(500).json({ error: 'Could not load the deposit.' });
      const { data: loyalty } = await supabase.rpc('loyalty_balance', { p_customer_id: id });
      return res.json({ balance: Number(bal.data) || 0, history: hist.data || [], loyalty: loyalty || { enabled: false } });
    }
    const { data, error } = await supabase.rpc('deposit_balances');
    if (error) return res.status(500).json({ error: 'Could not load deposits.' });
    return res.json(data || []);
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const customerId = Number(body.customer_id);
  if (!customerId) return res.status(400).json({ error: 'Choose the customer.' });
  const action = req.query.action || 'add';
  if (action === 'add') {
    const branch = await branchFor(admin, body.branch_id);
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    const { data, error } = await supabase.rpc('deposit_add', {
      p_customer_id: customerId, p_amount: money(body.amount), p_method: body.method, p_note: text(body.note, 300),
      p_by: admin.id, p_branch_id: branch.id, p_quotation_id: body.quotation_id ? Number(body.quotation_id) : null,
    });
    if (error) return rpcFail(res, error, 'Could not record the deposit.');
    // A quotation made for a walk-in name is linked to the customer, so the deposit can be used when it becomes a sale.
    if (body.quotation_id) await supabase.from('quotations').update({ customer_id: customerId }).eq('id', Number(body.quotation_id)).is('customer_id', null);
    return res.status(201).json(data);
  }
  // Loyalty points become deposit money the customer can spend.
  if (action === 'points') {
    const branch = await branchFor(admin, body.branch_id);
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    const { data, error } = await supabase.rpc('points_to_deposit', { p_customer_id: customerId, p_by: admin.id, p_branch_id: branch.id });
    if (error) {
      const m = error.message || '';
      if (m === 'NO_POINTS') return res.status(400).json({ error: 'No points to use yet.' });
      if (m === 'LOYALTY_OFF') return res.status(400).json({ error: 'Points are switched off.' });
      return rpcFail(res, error, 'Could not use the points.');
    }
    return res.status(201).json(data);
  }
  if (action === 'use') {
    const { data, error } = await supabase.rpc('deposit_use', { p_customer_id: customerId, p_order_id: Number(body.order_id), p_amount: money(body.amount), p_by: admin.id });
    if (error) return rpcFail(res, error, 'Could not pay from the deposit.');
    return res.status(201).json(data);
  }
  if (action === 'refund') {
    if (!requireRole(res, admin, BACK_OFFICE, 'Only the owner or a manager can give deposit money back.')) return;
    const branch = await branchFor(admin, body.branch_id);
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    const { data, error } = await supabase.rpc('deposit_refund', {
      p_customer_id: customerId, p_amount: money(body.amount), p_method: body.method, p_note: text(body.note, 300), p_by: admin.id, p_branch_id: branch.id,
    });
    if (error) return rpcFail(res, error, 'Could not record the refund.');
    await logActivity(admin, 'deposit_refunded', { entity: 'customer', id: customerId, details: { amount: money(body.amount), method: body.method }, branchId: branch.id });
    return res.status(201).json(data);
  }
  return res.status(400).json({ error: 'Unknown action.' });
}

// ── Stock take ────────────────────────────────────────────────────────────
async function countWithLines(id) {
  const [{ data: count }, { data: lines }] = await Promise.all([
    supabase.from('stock_counts').select('*').eq('id', id).maybeSingle(),
    supabase.from('stock_count_lines').select('product_id, expected, counted, unit_cost').eq('count_id', id),
  ]);
  if (!count) return null;
  const ids = (lines || []).map(l => l.product_id);
  const { data: products } = ids.length ? await supabase.from('products').select('id, name, unit, category, barcode').in('id', ids) : { data: [] };
  const byId = new Map((products || []).map(p => [p.id, p]));
  return { ...count, lines: (lines || []).map(l => ({ ...l, ...(byId.get(l.product_id) || {}), product_id: l.product_id }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name))) };
}

async function stockCount(req, res, admin) {
  const body = req.body || {};
  const branch = await branchFor(admin, req.query.branch_id || body.branch_id);
  if (branch.error) return res.status(branch.status).json({ error: branch.error });
  const id = Number(req.query.id) || null;
  if (req.method === 'GET') {
    if (id) {
      const c = await countWithLines(id);
      return c ? res.json(c) : res.status(404).json({ error: 'Stock take not found.' });
    }
    const [{ data: open }, { data: history }] = await Promise.all([
      supabase.from('stock_counts').select('id').eq('branch_id', branch.id).eq('status', 'open').maybeSingle(),
      supabase.from('stock_counts').select('*').eq('branch_id', branch.id).neq('status', 'open').order('started_at', { ascending: false }).limit(10),
    ]);
    return res.json({ open: open ? await countWithLines(open.id) : null, history: history || [] });
  }
  if (req.method === 'POST' && !id) {
    const { data, error } = await supabase.rpc('stock_count_start', { p_branch_id: branch.id, p_category: text(body.category, 60), p_by: admin.id });
    if (error) return rpcFail(res, error, 'Could not start the stock take.');
    return res.status(201).json(data);
  }
  if (req.method === 'PUT' && id) {
    const lines = Array.isArray(body.lines) ? body.lines.slice(0, 2000) : [];
    for (const l of lines) {
      if (l.counted !== null && !(money(l.counted) >= 0)) return res.status(400).json({ error: 'Counts must be zero or more.' });
    }
    const { data, error } = await supabase.rpc('stock_count_save', {
      p_count_id: id, p_lines: lines.map(l => ({ product_id: Number(l.product_id), counted: l.counted === null || l.counted === '' ? null : money(l.counted) })),
    });
    if (error) return rpcFail(res, error, 'Could not save the counts.');
    return res.json(data);
  }
  if (req.method === 'POST' && id && req.query.action === 'apply') {
    if (!requireRole(res, admin, BACK_OFFICE, 'Only the owner or a manager can apply a stock take.')) return;
    const { data, error } = await supabase.rpc('stock_count_apply', { p_count_id: id, p_by: admin.id });
    if (error) return rpcFail(res, error, 'Could not apply the stock take.');
    await logActivity(admin, 'stock_take_applied', { entity: 'stock_count', id, details: data, branchId: branch.id });
    return res.json(data);
  }
  if (req.method === 'POST' && id && req.query.action === 'cancel') {
    const { data, error } = await supabase.from('stock_counts').update({ status: 'cancelled' }).eq('id', id).eq('status', 'open').select().maybeSingle();
    if (error) return res.status(500).json({ error: 'Could not cancel the stock take.' });
    if (!data) return res.status(400).json({ error: 'This stock take is already finished.' });
    return res.json(data);
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

// ── Offcuts and rolls ─────────────────────────────────────────────────────
async function offcuts(req, res, admin) {
  if (req.method === 'GET') {
    const { data, error } = await supabase.from('products').select('id, name, price, cost_price, size, parent_product_id, offcut_length, stock_quantity, created_at')
      .not('parent_product_id', 'is', null).eq('is_active', true).gt('stock_quantity', 0).order('created_at', { ascending: false });
    if (error) return res.status(500).json({ error: 'Could not load offcuts.' });
    return res.json(data || []);
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  if (!requireRole(res, admin, BACK_OFFICE, 'Only the owner or a manager can make offcuts.')) return;
  const body = req.body || {};
  const branch = await branchFor(admin, body.branch_id);
  if (branch.error) return res.status(branch.status).json({ error: branch.error });
  const { data, error } = await supabase.rpc('make_offcut', {
    p_parent_id: Number(body.product_id), p_length: money(body.length), p_price: money(body.price),
    p_branch_id: branch.id, p_note: text(body.note, 300), p_by: admin.id,
  });
  if (error) return rpcFail(res, error, 'Could not make the offcut.');
  await logActivity(admin, 'offcut_made', { entity: 'product', id: data.id, details: { from: Number(body.product_id), length: money(body.length), price: money(body.price) }, branchId: branch.id });
  return res.status(201).json(data);
}

async function rolls(req, res, admin) {
  const body = req.body || {};
  const branch = await branchFor(admin, req.query.branch_id || body.branch_id);
  if (branch.error) return res.status(branch.status).json({ error: branch.error });
  if (req.method === 'GET') {
    const { data, error } = await supabase.rpc('roll_status', { p_branch_id: branch.id });
    if (error) return res.status(500).json({ error: 'Could not load rolls.' });
    return res.json(data || []);
  }
  if (!requireRole(res, admin, BACK_OFFICE, 'Only the owner or a manager can register rolls.')) return;
  if (req.method === 'POST') {
    const length = money(body.length);
    if (!(length > 0)) return res.status(400).json({ error: 'Enter the roll length.' });
    const { data, error } = await supabase.from('rolls').insert({
      product_id: Number(body.product_id), branch_id: branch.id, length, label: text(body.label, 60), added_by: admin.id,
    }).select().single();
    if (error) return res.status(500).json({ error: 'Could not save the roll.' });
    return res.status(201).json(data);
  }
  if (req.method === 'DELETE') {
    const { error } = await supabase.from('rolls').delete().eq('id', req.query.id);
    if (error) return res.status(500).json({ error: 'Could not remove the roll.' });
    return res.json({ ok: true });
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

// ── Bulk price change ─────────────────────────────────────────────────────
function newPrice(old, mode, value, roundTo) {
  const base = mode === 'percent' ? Number(old) * (1 + value / 100) : Number(old) + value;
  const r = [1, 5, 10, 50, 100].includes(roundTo) ? roundTo : 1;
  return Math.max(0, Math.round(base / r) * r);
}
async function bulkPrice(req, res, admin) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  if (!requireRole(res, admin, BACK_OFFICE, 'Only the owner or a manager can change prices.')) return;
  const body = req.body || {};
  const ids = (Array.isArray(body.product_ids) ? body.product_ids : []).map(Number).filter(Boolean).slice(0, 1000);
  const value = Number(body.value);
  const mode = body.mode === 'amount' ? 'amount' : 'percent';
  const field = body.field === 'trade_price' ? 'trade_price' : 'price';
  if (!ids.length) return res.status(400).json({ error: 'Choose the products to change.' });
  if (!Number.isFinite(value) || value === 0 || (mode === 'percent' && (value < -90 || value > 500))) {
    return res.status(400).json({ error: 'Enter a change, e.g. 8 for 8% up or -5 for 5% down.' });
  }
  const { data: products, error } = await supabase.from('products').select('id, name, price, trade_price').in('id', ids);
  if (error) return res.status(500).json({ error: 'Could not load the products.' });
  const changes = (products || []).filter(p => field === 'price' || p.trade_price !== null)
    .map(p => ({ id: p.id, name: p.name, old: Number(p[field]), new: newPrice(p[field], mode, value, Number(body.round)) }))
    .filter(c => c.new !== c.old);
  if (body.preview === true) return res.json({ field, changes });
  const now = new Date().toISOString();
  for (const c of changes) {
    const { error: e } = await supabase.from('products').update({ [field]: c.new, updated_at: now }).eq('id', c.id);
    if (e) return res.status(500).json({ error: `Stopped at "${c.name}" — some prices were changed. Check the list and try again.` });
  }
  await logActivity(admin, 'bulk_price_change', { entity: 'products', details: { field, mode, value, count: changes.length, changes: changes.slice(0, 100) } });
  return res.json({ field, changed: changes.length, changes });
}

// ── Supplier orders (WhatsApp) ────────────────────────────────────────────
async function supplierOrders(req, res, admin) {
  if (!requireRole(res, admin, BACK_OFFICE)) return;
  const body = req.body || {};
  const id = Number(req.query.id) || null;
  if (req.method === 'GET') {
    const { data, error } = await supabase.from('supplier_orders').select('*, suppliers(name, phone)').order('created_at', { ascending: false }).limit(100);
    if (error) return res.status(500).json({ error: 'Could not load supplier orders.' });
    return res.json(data || []);
  }
  if (req.method === 'POST' && !id) {
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, 100).map(i => ({
      product_id: Number(i.product_id) || null, name: text(i.name, 150), quantity: money(i.quantity), unit_cost: money(i.unit_cost) || 0,
    })).filter(i => i.name && i.quantity > 0);
    if (!body.supplier_id) return res.status(400).json({ error: 'Choose the supplier.' });
    if (!items.length) return res.status(400).json({ error: 'Add at least one item with a quantity.' });
    const branch = await branchFor(admin, body.branch_id);
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    const { data, error } = await supabase.from('supplier_orders').insert({
      supplier_id: Number(body.supplier_id), branch_id: branch.id, items, note: text(body.note, 300), created_by: admin.id,
    }).select('*, suppliers(name, phone)').single();
    if (error) return res.status(500).json({ error: 'Could not save the order.' });
    return res.status(201).json(data);
  }
  if (req.method === 'PUT' && id) {
    if (body.status !== 'cancelled') return res.status(400).json({ error: 'Only cancelling is allowed here.' });
    const { data, error } = await supabase.from('supplier_orders').update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', id).eq('status', 'sent').select().maybeSingle();
    if (error) return res.status(500).json({ error: 'Could not update the order.' });
    if (!data) return res.status(400).json({ error: 'Only orders still waiting can be cancelled.' });
    return res.json(data);
  }
  if (req.method === 'POST' && id && req.query.action === 'receive') {
    const { data: order } = await supabase.from('supplier_orders').select('*').eq('id', id).maybeSingle();
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    if (order.status !== 'sent') return res.status(400).json({ error: 'This order was already received or cancelled.' });
    const items = (Array.isArray(body.items) ? body.items : []).filter(i => Number(i.product_id) && Number(i.quantity) > 0);
    if (!items.length) return res.status(400).json({ error: 'Enter what arrived (products already in your list).' });
    if (items.some(i => !(Number(i.unit_cost) >= 0))) return res.status(400).json({ error: 'Each item needs a buying price.' });
    const paid = body.amount_paid === undefined || body.amount_paid === '' ? 0 : money(body.amount_paid);
    if (Number.isNaN(paid) || paid < 0) return res.status(400).json({ error: 'Amount paid must be zero or more.' });
    const { data, error } = await supabase.rpc('receive_purchase', {
      p_supplier_id: order.supplier_id,
      p_items: items.map(i => ({ product_id: Number(i.product_id), quantity: money(i.quantity), unit_cost: money(i.unit_cost) })),
      p_invoice_ref: text(body.invoice_ref, 80) || `PO-${id}`, p_amount_paid: paid, p_notes: `Supplier order PO-${id}`,
      p_receipt_url: null, p_by: admin.id, p_method: METHODS.includes(body.method) ? body.method : 'cash', p_branch_id: order.branch_id,
    });
    if (error) return rpcFail(res, error, 'Could not record the delivery.');
    const purchaseId = data?.purchase_id || data?.id || null;
    await supabase.from('supplier_orders').update({ status: 'received', purchase_id: purchaseId, updated_at: new Date().toISOString() }).eq('id', id);
    return res.status(201).json({ ...(data || {}), supplier_order_id: id });
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

// ── Monthly target ────────────────────────────────────────────────────────
async function target(req, res, admin) {
  if (!requireRole(res, admin, BACK_OFFICE)) return;
  const month = /^\d{4}-\d{2}$/.test(req.query.month || req.body?.month || '') ? (req.query.month || req.body.month) : kenyaToday().slice(0, 7);
  const first = `${month}-01`;
  if (req.method === 'GET') {
    const today = kenyaToday();
    const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
    const to = today < last ? today : last;
    const [{ data: t }, { data: r }] = await Promise.all([
      supabase.from('targets').select('*').eq('month', first).eq('branch_id', 0).maybeSingle(),
      supabase.rpc('business_report', { p_from: first, p_to: to < first ? first : to, p_branch_id: null }),
    ]);
    const daysInMonth = Number(last.slice(8, 10));
    const daysLeft = today > last ? 0 : today < first ? daysInMonth : daysInMonth - Number(today.slice(8, 10)) + 1;
    return res.json({ month, target: t || null, sales: Number(r?.revenue) || 0, profit: Number(r?.net_profit) || 0,
      gross_profit: Number(r?.gross_profit) || 0, days_in_month: daysInMonth, days_left: daysLeft });
  }
  if (req.method === 'PUT') {
    if (!requireRole(res, admin, ['owner'], 'Only the owner sets the monthly target.')) return;
    const s = req.body?.sales_target === '' || req.body?.sales_target == null ? null : money(req.body.sales_target);
    const p = req.body?.profit_target === '' || req.body?.profit_target == null ? null : money(req.body.profit_target);
    if ((s !== null && !(s >= 0)) || (p !== null && !(p >= 0))) return res.status(400).json({ error: 'Targets must be zero or more.' });
    const { data, error } = await supabase.from('targets').upsert({ month: first, branch_id: 0, sales_target: s, profit_target: p, updated_by: admin.id },
      { onConflict: 'month,branch_id' }).select().single();
    if (error) return res.status(500).json({ error: 'Could not save the target.' });
    return res.json(data);
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

// ── Worker log ────────────────────────────────────────────────────────────
async function workers(req, res, admin) {
  if (!requireRole(res, admin, BACK_OFFICE, 'Only the owner or a manager can see the worker log.')) return;
  const body = req.body || {};
  const part = req.query.part || '';
  if (req.method === 'GET') {
    const [{ data: ws, error }, { data: entries }] = await Promise.all([
      supabase.from('workers').select('*').order('created_at'),
      supabase.from('worker_entries').select('*').order('entry_date', { ascending: false }).order('id', { ascending: false }).limit(1000),
    ]);
    if (error) return res.status(500).json({ error: 'Could not load workers.' });
    return res.json((ws || []).map(w => {
      const mine = (entries || []).filter(e => e.worker_id === w.id);
      const sum = (k) => mine.filter(e => e.kind === k).reduce((s, e) => s + Number(e.amount), 0);
      return { ...w, earned: sum('work'), advances: sum('advance'), paid: sum('pay'), owed: Math.round((sum('work') - sum('advance') - sum('pay')) * 100) / 100,
        days: mine.filter(e => e.kind === 'work').reduce((s, e) => s + Number(e.days || 0), 0), entries: mine.slice(0, 60) };
    }));
  }
  if (part === 'worker' && req.method === 'POST') {
    const name = text(body.name, 80);
    if (!name) return res.status(400).json({ error: 'Enter the worker\'s name.' });
    const rate = money(body.daily_rate || 0);
    if (!(rate >= 0)) return res.status(400).json({ error: 'Daily pay must be zero or more.' });
    const { data, error } = await supabase.from('workers').insert({ name, phone: text(body.phone, 20), daily_rate: rate }).select().single();
    if (error) return res.status(500).json({ error: 'Could not add the worker.' });
    return res.status(201).json(data);
  }
  if (part === 'worker' && req.method === 'PUT') {
    const update = {};
    if (body.name !== undefined) update.name = text(body.name, 80);
    if (body.phone !== undefined) update.phone = text(body.phone, 20);
    if (body.daily_rate !== undefined) { update.daily_rate = money(body.daily_rate); if (!(update.daily_rate >= 0)) return res.status(400).json({ error: 'Daily pay must be zero or more.' }); }
    if (body.is_active !== undefined) update.is_active = body.is_active === true;
    const { data, error } = await supabase.from('workers').update(update).eq('id', req.query.id).select().maybeSingle();
    if (error) return res.status(500).json({ error: 'Could not update the worker.' });
    if (!data) return res.status(404).json({ error: 'Worker not found.' });
    return res.json(data);
  }
  if (part === 'entry' && req.method === 'POST') {
    const { data: w } = await supabase.from('workers').select('*').eq('id', Number(body.worker_id)).maybeSingle();
    if (!w) return res.status(404).json({ error: 'Worker not found.' });
    if (!['work', 'advance', 'pay'].includes(body.kind)) return res.status(400).json({ error: 'Choose days worked, an advance or a payment.' });
    const date = DATE.test(body.date || '') ? body.date : kenyaToday();
    if (date > kenyaToday()) return res.status(400).json({ error: 'The date cannot be in the future.' });
    const row = { worker_id: w.id, kind: body.kind, entry_date: date, note: text(body.note, 200), recorded_by: admin.id };
    if (body.kind === 'work') {
      const days = money(body.days);
      if (!(days > 0) || days > 31) return res.status(400).json({ error: 'Days worked: between 0.5 and 31.' });
      row.days = days;
      row.amount = body.amount !== undefined && body.amount !== '' ? money(body.amount) : Math.round(days * Number(w.daily_rate) * 100) / 100;
      if (!(row.amount >= 0)) return res.status(400).json({ error: 'Amount must be zero or more.' });
    } else {
      row.amount = money(body.amount);
      if (!(row.amount > 0)) return res.status(400).json({ error: 'Enter the amount paid.' });
      row.method = METHODS.includes(body.method) ? body.method : 'cash';
      // Money paid out is also an expense, so the cash-up and profit include it.
      const branch = await branchFor(admin, body.branch_id);
      if (branch.error) return res.status(branch.status).json({ error: branch.error });
      const { data: exp, error: e } = await supabase.from('expenses').insert({
        category: 'Salaries & Wages', amount: row.amount, paid_via: row.method, spent_on: date, recorded_by: admin.id, branch_id: branch.id,
        note: `${w.name}: ${body.kind === 'advance' ? 'advance' : 'pay'}${row.note ? ' — ' + row.note : ''}`.slice(0, 300),
      }).select('id').single();
      if (e) return res.status(500).json({ error: 'Could not record the payment.' });
      row.expense_id = exp.id;
    }
    const { data, error } = await supabase.from('worker_entries').insert(row).select().single();
    if (error) return res.status(500).json({ error: 'Could not save.' });
    if (row.kind !== 'work') await logActivity(admin, `worker_${row.kind}`, { entity: 'worker', id: w.id, details: { name: w.name, amount: row.amount, method: row.method } });
    return res.status(201).json(data);
  }
  if (part === 'entry' && req.method === 'DELETE') {
    if (!requireRole(res, admin, ['owner'], 'Only the owner can delete a worker entry.')) return;
    const { data: e } = await supabase.from('worker_entries').select('*').eq('id', req.query.id).maybeSingle();
    if (!e) return res.status(404).json({ error: 'Entry not found.' });
    await supabase.from('worker_entries').delete().eq('id', e.id);
    if (e.expense_id) await supabase.from('expenses').delete().eq('id', e.expense_id);
    await logActivity(admin, 'worker_entry_deleted', { entity: 'worker', id: e.worker_id, details: { kind: e.kind, amount: e.amount, date: e.entry_date } });
    return res.json({ ok: true });
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

// ── M-Pesa statement check ────────────────────────────────────────────────
// statement: [{ ref, at, amount, name }] money received; recorded: rows from mpesa_recorded().
function matchMpesa(statement, recorded) {
  const rec = recorded.map(r => ({ ...r, amount: Number(r.amount), t: new Date(r.at).getTime(), used: false }));
  const st = statement.map(s => ({ ...s, amount: Number(s.amount), t: new Date(s.at).getTime(), done: false }));
  const matched = [];
  const take = (s, r, how) => { s.done = true; r.used = true; matched.push({ statement: strip(s), recorded: strip(r), how }); };
  const strip = (x) => { const { t, used, done, ...rest } = x; return rest; };
  // 1. The M-Pesa code was typed at the till.
  for (const s of st) {
    if (!s.ref) continue;
    const r = rec.find(x => !x.used && x.mpesa_ref && String(x.mpesa_ref).trim().toUpperCase() === String(s.ref).trim().toUpperCase());
    if (r) take(s, r, 'M-Pesa code');
  }
  // 2. Same amount, closest time within 12 hours.
  for (const s of st.filter(x => !x.done).sort((a, b) => a.t - b.t)) {
    let best = null;
    for (const r of rec) {
      if (r.used || Math.abs(r.amount - s.amount) > 0.009) continue;
      const gap = Math.abs(r.t - s.t);
      if (gap <= 12 * 3600 * 1000 && (!best || gap < best.gap)) best = { r, gap };
    }
    if (best) take(s, best.r, 'amount and time');
  }
  const notRecorded = st.filter(s => !s.done).map(strip);
  const notReceived = rec.filter(r => !r.used).map(strip);
  const sum = (a) => Math.round(a.reduce((s, x) => s + Number(x.amount), 0) * 100) / 100;
  return { matched, not_recorded: notRecorded, not_received: notReceived,
    totals: { statement: sum(st), recorded: sum(rec), matched: sum(matched.map(m => m.statement)), not_recorded: sum(notRecorded), not_received: sum(notReceived) } };
}
async function mpesaCheck(req, res, admin) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  if (!requireRole(res, admin, BACK_OFFICE, 'Only the owner or a manager can check M-Pesa statements.')) return;
  const rows = (Array.isArray(req.body?.rows) ? req.body.rows : []).slice(0, 5000)
    .map(r => ({ ref: text(r.ref, 20), at: r.at, amount: money(r.amount), name: text(r.name, 80) }))
    .filter(r => r.amount > 0 && !Number.isNaN(new Date(r.at).getTime()));
  if (!rows.length) return res.status(400).json({ error: 'No money-received lines found in that statement.' });
  const ke = (iso) => new Date(new Date(iso).getTime() + 3 * 3600 * 1000).toISOString().slice(0, 10);
  const from = rows.map(r => ke(r.at)).sort()[0];
  const to = rows.map(r => ke(r.at)).sort().slice(-1)[0];
  const branch = await branchFor(admin, req.body?.branch_id, { allowAll: true });
  if (branch.error) return res.status(branch.status).json({ error: branch.error });
  const { data, error } = await supabase.rpc('mpesa_recorded', { p_from: from, p_to: to, p_branch_id: branch.id });
  if (error) return res.status(500).json({ error: 'Could not load recorded M-Pesa payments.' });
  return res.json({ from, to, ...matchMpesa(rows, data || []) });
}

// ── Activity log ──────────────────────────────────────────────────────────
async function activity(req, res, admin) {
  if (!requireRole(res, admin, ['owner'], 'Only the owner can see the activity log.')) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });
  let q = supabase.from('activity_log').select('*').order('at', { ascending: false }).limit(Math.min(Number(req.query.limit) || 200, 500));
  if (req.query.action) q = q.eq('action', req.query.action);
  if (req.query.admin_id) q = q.eq('admin_id', req.query.admin_id);
  const { data, error } = await q;
  if (error) return res.status(500).json({ error: 'Could not load the activity log.' });
  return res.json(data || []);
}

// ── Backups ───────────────────────────────────────────────────────────────
const BACKUP_TABLES = ['branches', 'products', 'branch_stock', 'customers', 'orders', 'order_items', 'order_payments', 'order_refunds',
  'credit_payments', 'sales', 'quotations', 'quotation_items', 'suppliers', 'purchases', 'purchase_items', 'supplier_payments',
  'expenses', 'cash_counts', 'stock_movements', 'jobs', 'job_payments', 'job_materials', 'layaways', 'layaway_payments', 'deliveries',
  'web_orders', 'customer_deposits', 'workers', 'worker_entries', 'supplier_orders', 'rolls', 'targets', 'stock_counts',
  'stock_count_lines', 'reviews', 'gallery', 'site_settings', 'activity_log'];
async function buildBackup() {
  const out = { made_at: new Date().toISOString(), shop: 'Baraka West Mini Hardware', tables: {} };
  for (const t of BACKUP_TABLES) {
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from(t).select('*').range(from, from + 999);
      if (error) { out.tables[t] = { error: 'not read' }; break; }
      rows.push(...(data || []));
      if (!data || data.length < 1000) { out.tables[t] = rows; break; }
    }
  }
  // Staff accounts without passwords.
  const { data: staff } = await supabase.from('admins').select('id, username, full_name, phone, role, is_active, branch_id, created_at');
  out.tables.admins = staff || [];
  return out;
}
async function nightlyBackup() {
  try {
    const body = Buffer.from(JSON.stringify(await buildBackup()));
    const bucket = supabase.storage.from('backups');
    const name = `${kenyaToday()}.json`;
    const up = await bucket.upload(name, body, { contentType: 'application/json', upsert: true });
    if (up.error) return { saved: false };
    // Keep 30 days.
    const { data: files } = await bucket.list('', { limit: 200 });
    const old = (files || []).map(f => f.name).filter(n => /^\d{4}-\d{2}-\d{2}\.json$/.test(n))
      .filter(n => n < new Date(Date.now() - 30 * 86400 * 1000).toISOString().slice(0, 10));
    if (old.length) await bucket.remove(old);
    return { saved: true, file: name, bytes: body.length };
  } catch (_) { return { saved: false }; }
}
async function backup(req, res, admin) {
  if (!requireRole(res, admin, ['owner'], 'Only the owner can download a backup.')) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });
  if (req.query.list === '1') {
    const { data } = await supabase.storage.from('backups').list('', { limit: 60, sortBy: { column: 'name', order: 'desc' } });
    return res.json((data || []).map(f => ({ name: f.name, size: f.metadata?.size || null })));
  }
  const data = await buildBackup();
  await logActivity(admin, 'backup_downloaded', {});
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="baraka-backup-${kenyaToday()}.json"`);
  return res.send(JSON.stringify(data));
}

module.exports = { deposits, stockCount, offcuts, rolls, bulkPrice, supplierOrders, target, workers, mpesaCheck, activity, backup,
  nightlyBackup, matchMpesa, newPrice };

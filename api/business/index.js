// api/business/index.js
// One function for the back-office features (Vercel's free plan allows 12 functions).
//
//   ?resource=staff             GET list · POST create · PUT ?id= update          (owner)
//   ?resource=expenses          GET ?from&to (owner/manager) · POST (anyone) · DELETE ?id= (owner)
//   ?resource=suppliers         GET with balances · POST · PUT ?id=               (owner/manager)
//   ?resource=purchases         GET ?supplier_id · POST receive stock             (owner/manager)
//   ?resource=supplier-payment  POST                                              (owner/manager)
//   ?resource=stock             GET ?product_id movements · POST adjust           (owner/manager)
//   ?resource=cash-count        GET ?date (expected + history, owner/manager) · POST count (anyone)
//   ?resource=report            GET ?type=business|debtors|reorder|daily|statement
//   ?resource=import            POST ?type=products|customers|suppliers   (owner/manager)
//   ?resource=branches          GET (anyone) · POST · PUT ?id=                 (owner)
//   ?resource=transfers         GET · POST move stock between branches          (owner/manager)
//   ?resource=web-orders        GET website reservations · PUT ?id= status     (anyone signed in)
//   ?resource=site              website: deal, labour prices, gallery, reviews, visit counts (owner/manager)
//   ?resource=scores            GET customer payment grade and fundi tier       (anyone signed in)
// Most resources accept branch_id (query or body); staff assigned to a branch are kept to it.

const bcrypt = require('bcryptjs');
const supabase = require('../../lib/supabase');
const { applyCors } = require('../../lib/cors');
const { requireAuth, requireRole } = require('../../lib/auth');
const { branchFor } = require('../../lib/branch');
const workshop = require('../../lib/workshop');
const site = require('../../lib/site');
const bigpack = require('../../lib/bigpack');
const pack = require('../../lib/pack');
const growth = require('../../lib/growth');
const { logActivity } = require('../../lib/activity');

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const EXPENSE_CATEGORIES = [
  'Rent', 'Electricity & Water', 'Transport & Delivery', 'Salaries & Wages', 'Casual Labour',
  'Airtime & Internet', 'Repairs & Maintenance', 'Licences & Fees', 'Packaging', 'Meals & Tea',
  'Bank & M-Pesa Charges', 'Other',
];
const METHODS = ['cash', 'mpesa', 'bank'];
const ROLES = ['owner', 'manager', 'cashier'];

function kenyaToday() {
  return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
}
function text(value, max) {
  if (value === undefined || value === null) return null;
  const t = String(value).trim().slice(0, max);
  return t || null;
}
function money(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}
function rpcError(res, error, fallback) {
  const msg = error?.message || '';
  if (msg.startsWith('OVERPAYMENT')) {
    return res.status(400).json({ error: `That is more than is owed (KSh ${Number(msg.split(':')[1]).toLocaleString()}).` });
  }
  const known = {
    PRODUCT_NOT_FOUND: [404, 'Product not found.'],
    SUPPLIER_NOT_FOUND: [404, 'Supplier not found.'],
    PURCHASE_NOT_FOUND: [404, 'Delivery not found for this supplier.'],
    INVALID_QUANTITY: [400, 'Quantities must be zero or more.'],
    INVALID_COST: [400, 'Buying prices must be zero or more.'],
    INVALID_AMOUNT: [400, 'Amount must be above zero.'],
    INVALID_REASON: [400, 'Choose a reason for the stock change.'],
    NO_ITEMS: [400, 'Add at least one item.'],
    SUPPLIER_REQUIRED_FOR_PAYMENT: [400, 'Choose the supplier you paid.'],
  };
  if (known[msg]) return res.status(known[msg][0]).json({ error: known[msg][1] });
  return res.status(500).json({ error: fallback });
}

// ── Staff ─────────────────────────────────────────────────────────────────
async function staff(req, res, admin) {
  if (!requireRole(res, admin, ['owner'], 'Only the owner can manage staff accounts.')) return;
  const columns = 'id, username, full_name, phone, role, is_active, last_login_at, created_at, branch_id';

  if (req.method === 'GET') {
    const { data, error } = await supabase.from('admins').select(columns).order('created_at');
    if (error) return res.status(500).json({ error: 'Could not load staff.' });
    return res.json(data);
  }

  const body = req.body || {};
  if (req.method === 'POST') {
    const username = text(body.username, 40)?.toLowerCase();
    if (!username || !/^[a-z0-9._-]{3,40}$/.test(username)) {
      return res.status(400).json({ error: 'Username: 3-40 letters, numbers, dots, dashes or underscores.' });
    }
    if (!ROLES.includes(body.role)) return res.status(400).json({ error: 'Choose a role: owner, manager or cashier.' });
    if (typeof body.password !== 'string' || body.password.length < 10 || body.password.length > 200) {
      return res.status(400).json({ error: 'Starting password must be 10 to 200 characters.' });
    }
    const { data: taken } = await supabase.from('admins').select('id').eq('username', username).maybeSingle();
    if (taken) return res.status(409).json({ error: 'That username is already taken.' });

    const { data, error } = await supabase.from('admins').insert({
      username, role: body.role, full_name: text(body.full_name, 80), phone: text(body.phone, 20),
      branch_id: body.branch_id ? Number(body.branch_id) : null,
      password_hash: bcrypt.hashSync(body.password, 12),
    }).select(columns).single();
    if (error) return res.status(500).json({ error: 'Could not create the account.' });
    await logActivity(admin, 'staff_added', { entity: 'staff', id: data.id, details: { username, role: body.role } });
    return res.status(201).json(data);
  }

  if (req.method === 'PUT') {
    const id = Number(req.query.id);
    const { data: target } = await supabase.from('admins').select('*').eq('id', id).maybeSingle();
    if (!target) return res.status(404).json({ error: 'Staff account not found.' });

    const update = {};
    if (body.full_name !== undefined) update.full_name = text(body.full_name, 80);
    if (body.phone !== undefined) update.phone = text(body.phone, 20);
    if (body.role !== undefined) {
      if (!ROLES.includes(body.role)) return res.status(400).json({ error: 'Choose a role: owner, manager or cashier.' });
      update.role = body.role;
    }
    if (body.is_active !== undefined) update.is_active = body.is_active === true;
    if (body.branch_id !== undefined) update.branch_id = body.branch_id ? Number(body.branch_id) : null;
    if (body.new_password !== undefined) {
      if (typeof body.new_password !== 'string' || body.new_password.length < 10 || body.new_password.length > 200) {
        return res.status(400).json({ error: 'New password must be 10 to 200 characters.' });
      }
      update.password_hash = bcrypt.hashSync(body.new_password, 12);
    }

    // Never leave the shop without an active owner.
    const losesOwner = target.role === 'owner' && ((update.role && update.role !== 'owner') || update.is_active === false);
    if (losesOwner) {
      const { data: owners } = await supabase.from('admins').select('id, is_active').eq('role', 'owner');
      const otherActiveOwners = (owners || []).filter(o => o.id !== id && o.is_active !== false);
      if (!otherActiveOwners.length) return res.status(400).json({ error: 'There must always be at least one active owner.' });
    }

    // Removing access, changing role or resetting the password signs that person out everywhere.
    if (update.is_active === false || update.role !== undefined || update.password_hash || update.branch_id !== undefined) {
      update.token_version = (target.token_version || 0) + 1;
    }
    const { data, error } = await supabase.from('admins').update(update).eq('id', id).select(columns).single();
    if (error) return res.status(500).json({ error: 'Could not update the account.' });
    const { password_hash, token_version, ...changed } = update;
    await logActivity(admin, 'staff_changed', { entity: 'staff', id, details: { username: target.username, ...changed, password_reset: !!password_hash } });
    return res.json(data);
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

// ── Expenses ──────────────────────────────────────────────────────────────
async function expenses(req, res, admin) {
  if (req.method === 'GET') {
    if (!requireRole(res, admin, ['owner', 'manager'])) return;
    const from = DATE.test(req.query.from || '') ? req.query.from : kenyaToday().slice(0, 8) + '01';
    const to = DATE.test(req.query.to || '') ? req.query.to : kenyaToday();
    const branch = await branchFor(admin, req.query.branch_id, { allowAll: true });
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    let q = supabase.from('expenses').select('*')
      .gte('spent_on', from).lte('spent_on', to).order('spent_on', { ascending: false }).limit(1000);
    if (branch.id) q = q.eq('branch_id', branch.id);
    const { data, error } = await q;
    if (error) return res.status(500).json({ error: 'Could not load expenses.' });
    return res.json({ from, to, categories: EXPENSE_CATEGORIES, items: data });
  }
  if (req.method === 'POST') {
    const body = req.body || {};
    const amount = money(body.amount);
    if (!(amount > 0)) return res.status(400).json({ error: 'Amount must be above zero.' });
    if (!EXPENSE_CATEGORIES.includes(body.category)) return res.status(400).json({ error: 'Choose an expense category.' });
    const spentOn = DATE.test(body.spent_on || '') ? body.spent_on : kenyaToday();
    const branch = await branchFor(admin, body.branch_id);
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    if (spentOn > kenyaToday()) return res.status(400).json({ error: 'The date cannot be in the future.' });
    const { data, error } = await supabase.from('expenses').insert({
      category: body.category, amount, paid_via: METHODS.includes(body.paid_via) ? body.paid_via : 'cash',
      note: text(body.note, 300), spent_on: spentOn, recorded_by: admin.id, branch_id: branch.id,
    }).select().single();
    if (error) return res.status(500).json({ error: 'Could not save the expense.' });
    return res.status(201).json(data);
  }
  if (req.method === 'DELETE') {
    if (!requireRole(res, admin, ['owner'], 'Only the owner can delete an expense.')) return;
    const { data: gone } = await supabase.from('expenses').select('category, amount, spent_on').eq('id', req.query.id).maybeSingle();
    const { error } = await supabase.from('expenses').delete().eq('id', req.query.id);
    if (error) return res.status(500).json({ error: 'Could not delete the expense.' });
    if (gone) await logActivity(admin, 'expense_deleted', { entity: 'expense', id: req.query.id, details: gone });
    return res.json({ success: true });
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

// ── Suppliers, deliveries, supplier payments ──────────────────────────────
async function suppliers(req, res) {
  if (req.method === 'GET') {
    const [{ data: list, error }, { data: balances }] = await Promise.all([
      supabase.from('suppliers').select('*').order('name'),
      supabase.rpc('supplier_balances'),
    ]);
    if (error) return res.status(500).json({ error: 'Could not load suppliers.' });
    const byId = new Map((balances || []).map(b => [String(b.supplier_id), b]));
    return res.json(list.map(s => {
      const b = byId.get(String(s.id)) || {};
      return { ...s, total_purchased: Number(b.total_purchased || 0), total_paid: Number(b.total_paid || 0),
               balance: Number(b.balance || 0), last_purchase: b.last_purchase || null };
    }));
  }
  const body = req.body || {};
  const row = { name: text(body.name, 120), phone: text(body.phone, 20), notes: text(body.notes, 500) };
  if (req.method === 'POST') {
    if (!row.name) return res.status(400).json({ error: 'Supplier name is required.' });
    const { data, error } = await supabase.from('suppliers').insert(row).select().single();
    if (error) return res.status(500).json({ error: 'Could not save the supplier.' });
    return res.status(201).json(data);
  }
  if (req.method === 'PUT') {
    if (!row.name) return res.status(400).json({ error: 'Supplier name is required.' });
    const { data, error } = await supabase.from('suppliers').update(row).eq('id', req.query.id).select().maybeSingle();
    if (error) return res.status(500).json({ error: 'Could not save the supplier.' });
    if (!data) return res.status(404).json({ error: 'Supplier not found.' });
    return res.json(data);
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

async function purchases(req, res, admin) {
  if (req.method === 'GET') {
    let query = supabase.from('purchases').select('*, purchase_items(product_name, quantity, unit_cost, line_total)')
      .order('created_at', { ascending: false }).limit(200);
    if (req.query.supplier_id) query = query.eq('supplier_id', req.query.supplier_id);
    const { data, error } = await query;
    if (error) return res.status(500).json({ error: 'Could not load deliveries.' });
    return res.json(data);
  }
  if (req.method === 'POST') {
    const body = req.body || {};
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length || items.length > 100) return res.status(400).json({ error: 'Add between 1 and 100 items.' });
    for (const i of items) {
      if (!i.product_id || !(Number(i.quantity) > 0) || !(Number(i.unit_cost) >= 0)) {
        return res.status(400).json({ error: 'Each item needs a product, a quantity above zero and a buying price.' });
      }
    }
    const paid = body.amount_paid === undefined || body.amount_paid === '' ? 0 : money(body.amount_paid);
    const branch = await branchFor(admin, body.branch_id);
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    if (Number.isNaN(paid) || paid < 0) return res.status(400).json({ error: 'Amount paid must be zero or more.' });
    const { data, error } = await supabase.rpc('receive_purchase', {
      p_supplier_id: body.supplier_id ? Number(body.supplier_id) : null,
      p_items: items.map(i => ({ product_id: Number(i.product_id), quantity: money(i.quantity), unit_cost: money(i.unit_cost) })),
      p_invoice_ref: text(body.invoice_ref, 80),
      p_amount_paid: paid,
      p_notes: text(body.notes, 1000),
      p_receipt_url: null,
      p_by: admin.id,
      p_method: METHODS.includes(body.method) ? body.method : 'cash',
      p_branch_id: branch.id,
    });
    if (error) return rpcError(res, error, 'Could not record the delivery.');
    return res.status(201).json(data);
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

async function supplierPayment(req, res, admin) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const body = req.body || {};
  const amount = money(body.amount);
  if (!(amount > 0)) return res.status(400).json({ error: 'Amount must be above zero.' });
  const branch = await branchFor(admin, body.branch_id);
  if (branch.error) return res.status(branch.status).json({ error: branch.error });
  const { data, error } = await supabase.rpc('record_supplier_payment', {
    p_branch_id: branch.id,
    p_supplier_id: Number(body.supplier_id),
    p_purchase_id: body.purchase_id ? Number(body.purchase_id) : null,
    p_amount: amount,
    p_note: text(body.note, 500),
    p_by: admin.id,
    p_method: METHODS.includes(body.method) ? body.method : 'cash',
  });
  if (error) return rpcError(res, error, 'Could not record the payment.');
  return res.status(201).json(data);
}

// ── Stock-take / damage / returns ─────────────────────────────────────────
async function stock(req, res, admin) {
  const branch = await branchFor(admin, req.query.branch_id || req.body?.branch_id, { allowAll: req.method === 'GET' });
  if (branch.error) return res.status(branch.status).json({ error: branch.error });
  if (req.method === 'GET') {
    const { data, error } = await supabase.from('stock_movements').select('*')
      .eq('product_id', req.query.product_id).order('created_at', { ascending: false }).limit(100);
    if (error) return res.status(500).json({ error: 'Could not load stock history.' });
    return res.json(data);
  }
  if (req.method === 'POST') {
    const body = req.body || {};
    const qty = money(body.new_quantity);
    if (Number.isNaN(qty) || qty < 0) return res.status(400).json({ error: 'Counted quantity must be zero or more.' });
    const { data, error } = await supabase.rpc('adjust_stock', {
      p_product_id: Number(body.product_id), p_new_quantity: qty,
      p_reason: body.reason, p_note: text(body.note, 500), p_by: admin.id, p_branch_id: branch.id,
    });
    if (error) return rpcError(res, error, 'Could not update the stock.');
    await logActivity(admin, 'stock_adjusted', { entity: 'product', id: body.product_id, details: { reason: body.reason, from: data?.old_quantity, to: data?.new_quantity, note: text(body.note, 200) }, branchId: branch.id });
    return res.status(201).json(data);
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

// ── End-of-day cash count ─────────────────────────────────────────────────
// Cashiers count "blind": they submit what is in the drawer without seeing the
// expected figure, and only the owner/manager sees the difference.
async function cashCount(req, res, admin) {
  const date = DATE.test(req.query.date || req.body?.date || '') ? (req.query.date || req.body.date) : kenyaToday();
  // A cash count is always for one branch's drawer.
  const branch = await branchFor(admin, req.query.branch_id || req.body?.branch_id);
  if (branch.error) return res.status(branch.status).json({ error: branch.error });
  if (req.method === 'GET') {
    if (!requireRole(res, admin, ['owner', 'manager'])) return;
    const [{ data: expected, error }, { data: history }] = await Promise.all([
      supabase.rpc('expected_cash', { p_date: date, p_branch_id: branch.id }),
      supabase.from('cash_counts').select('*').eq('branch_id', branch.id).order('created_at', { ascending: false }).limit(60),
    ]);
    if (error) return res.status(500).json({ error: 'Could not work out the expected cash.' });
    return res.json({ date, expected, history: history || [] });
  }
  if (req.method === 'POST') {
    const counted = money(req.body?.counted_cash);
    if (Number.isNaN(counted) || counted < 0) return res.status(400).json({ error: 'Enter the cash counted (0 or more).' });
    const countedMpesa = req.body?.counted_mpesa === undefined || req.body.counted_mpesa === '' ? null : money(req.body.counted_mpesa);
    const { data: expected, error } = await supabase.rpc('expected_cash', { p_date: date, p_branch_id: branch.id });
    if (error) return res.status(500).json({ error: 'Could not work out the expected cash.' });
    const float = req.body?.opening_float === undefined || req.body.opening_float === '' ? 0 : money(req.body.opening_float);
    if (Number.isNaN(float) || float < 0) return res.status(400).json({ error: 'Starting float must be 0 or more.' });
    const row = {
      branch_id: branch.id,
      opening_float: float,
      count_date: date,
      expected_cash: Math.round((Number(expected.expected_cash) + float) * 100) / 100,
      counted_cash: counted,
      expected_mpesa: Number(expected.mpesa_in),
      counted_mpesa: Number.isNaN(countedMpesa) ? null : countedMpesa,
      difference: Math.round((counted - Number(expected.expected_cash) - float) * 100) / 100,
      note: text(req.body?.note, 500),
      counted_by: admin.id,
    };
    const { data, error: insertError } = await supabase.from('cash_counts').insert(row).select().single();
    if (insertError) return res.status(500).json({ error: 'Could not save the count.' });
    await require('../../lib/alerts').cashShort(admin, data);
    const canSee = admin.role === 'owner' || admin.role === 'manager';
    return res.status(201).json(canSee ? data : { id: data.id, count_date: data.count_date, counted_cash: data.counted_cash, saved: true });
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

// ── Import from Excel/CSV (switching from another system) ─────────────────
const CATEGORIES = ['Mattresses & Cushions', 'Premium Fabrics', 'Elite Furniture Leather', 'Cabinetry & Joinery Hardware', 'Other'];
const UNITS = ['piece', 'metre', 'kg', 'bag', 'roll', 'sheet', 'litre', 'pair', 'box', 'set', 'length'];
function optNumber(v) {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN;
}
function cleanImportRow(type, raw, line) {
  const name = text(raw?.name, type === 'products' ? 150 : 120);
  if (!name) return { error: `Row ${line}: name is missing.` };
  const row = { name };
  const nums = type === 'products'
    ? ['price', 'cost_price', 'trade_price', 'stock', 'low_stock_threshold']
    : type === 'customers' ? ['credit_limit', 'opening_balance'] : ['opening_balance'];
  for (const key of nums) {
    const n = optNumber(raw[key]);
    if (Number.isNaN(n)) return { error: `Row ${line} (${name}): "${key.replace(/_/g, ' ')}" must be a number of 0 or more.` };
    if (n !== undefined) row[key] = n;
  }
  if (type === 'products') {
    if (raw.category !== undefined && raw.category !== '') {
      if (!CATEGORIES.includes(raw.category)) return { error: `Row ${line} (${name}): unknown category.` };
      row.category = raw.category;
    }
    if (raw.unit !== undefined && raw.unit !== '') {
      if (!UNITS.includes(raw.unit)) return { error: `Row ${line} (${name}): unknown unit.` };
      row.unit = raw.unit;
    }
    if (raw.size) row.size = text(raw.size, 100);
  } else {
    if (raw.phone) row.phone = text(raw.phone, 20);
    if (type === 'customers') {
      if (raw.customer_type === 'trade' || raw.customer_type === 'retail') row.customer_type = raw.customer_type;
      const terms = optNumber(raw.payment_terms_days);
      if (terms !== undefined && !Number.isNaN(terms) && terms <= 365) row.payment_terms_days = Math.round(terms);
      if (DATE.test(raw.due_date || '')) row.due_date = raw.due_date;
    }
  }
  return { row };
}

async function importRows(req, res, admin) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const type = req.query.type;
  if (!['products', 'customers', 'suppliers'].includes(type)) return res.status(400).json({ error: 'Choose what to import.' });
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : null;
  if (!rows || !rows.length) return res.status(400).json({ error: 'The file has no rows to import.' });
  if (rows.length > 2000) return res.status(400).json({ error: 'Import at most 2,000 rows at a time.' });

  const clean = [];
  for (let i = 0; i < rows.length; i++) {
    const result = cleanImportRow(type, rows[i] || {}, i + 2);
    if (result.error) return res.status(400).json({ error: result.error });
    clean.push(result.row);
  }
  const args = { p_rows: clean, p_by: admin.id };
  if (type === 'products') {
    const branch = await branchFor(admin, req.query.branch_id || req.body?.branch_id);
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    args.p_branch_id = branch.id;
  }
  const { data, error } = await supabase.rpc(`import_${type}`, args);
  if (error) return res.status(500).json({ error: 'The import failed and nothing was changed. Please check the file and try again.' });
  return res.status(201).json(data);
}

// ── Branches ──────────────────────────────────────────────────────────────
async function branches(req, res, admin) {
  const columns = 'id, name, short_name, address, phone, is_main, is_active';
  if (req.method === 'GET') {
    const { data, error } = await supabase.from('branches').select(columns).order('id');
    if (error) return res.status(500).json({ error: 'Could not load branches.' });
    return res.json(data);
  }
  if (!requireRole(res, admin, ['owner'], 'Only the owner can change branches.')) return;
  const body = req.body || {};
  const row = { name: text(body.name, 80), short_name: text(body.short_name, 20), address: text(body.address, 200), phone: text(body.phone, 20) };
  if (!row.name) return res.status(400).json({ error: 'Branch name is required.' });
  if (req.method === 'POST') {
    const { data, error } = await supabase.from('branches').insert(row).select(columns).single();
    if (error) return res.status(error.code === '23505' ? 409 : 500).json({ error: error.code === '23505' ? 'A branch with that name already exists.' : 'Could not add the branch.' });
    return res.status(201).json(data);
  }
  if (req.method === 'PUT') {
    if (body.is_active !== undefined) row.is_active = body.is_active === true;
    const { data: target } = await supabase.from('branches').select('id, is_main').eq('id', req.query.id).maybeSingle();
    if (!target) return res.status(404).json({ error: 'Branch not found.' });
    if (target.is_main && row.is_active === false) return res.status(400).json({ error: 'The main branch cannot be closed.' });
    const { data, error } = await supabase.from('branches').update(row).eq('id', target.id).select(columns).single();
    if (error) return res.status(500).json({ error: 'Could not save the branch.' });
    return res.json(data);
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

// ── Moving stock between branches ─────────────────────────────────────────
async function transfers(req, res, admin) {
  if (req.method === 'GET') {
    const { data, error } = await supabase.from('stock_transfers')
      .select('*, stock_transfer_items(product_name, quantity)').order('created_at', { ascending: false }).limit(100);
    if (error) return res.status(500).json({ error: 'Could not load transfers.' });
    return res.json(data);
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const body = req.body || {};
  const from = await branchFor(admin, body.from_branch_id);
  if (from.error) return res.status(from.status).json({ error: from.error });
  const to = await branchFor({ ...admin, branch_id: null }, body.to_branch_id);
  if (to.error) return res.status(to.status).json({ error: to.error });
  if (from.id === to.id) return res.status(400).json({ error: 'Choose two different branches.' });
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length || items.length > 100) return res.status(400).json({ error: 'Add between 1 and 100 items to move.' });
  for (const i of items) {
    if (!i.product_id || !(Number(i.quantity) > 0)) return res.status(400).json({ error: 'Each item needs a product and a quantity above zero.' });
  }
  const { data, error } = await supabase.rpc('transfer_stock', {
    p_from: from.id, p_to: to.id, p_note: text(body.note, 500), p_by: admin.id,
    p_items: items.map(i => ({ product_id: Number(i.product_id), quantity: money(i.quantity) })),
  });
  if (error) {
    const msg = error.message || '';
    if (msg.startsWith('INSUFFICIENT_STOCK')) {
      const [, name, have] = msg.split(':');
      return res.status(409).json({ error: `Only ${Number(have)} of "${name}" at the sending branch.` });
    }
    return rpcError(res, error, 'Could not move the stock.');
  }
  return res.status(201).json(data);
}

// ── Website reservations ──────────────────────────────────────────────────
async function webOrders(req, res, admin) {
  if (req.method === 'GET') {
    const branch = await branchFor(admin, req.query.branch_id, { allowAll: true });
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    let q = supabase.from('web_orders').select('*').order('created_at', { ascending: false }).limit(200);
    if (req.query.open === '1') q = q.in('status', ['new', 'confirmed']);
    if (branch.id) q = q.eq('branch_id', branch.id);
    const { data, error } = await q;
    if (error) return res.status(500).json({ error: 'Could not load reservations.' });
    return res.json(data);
  }
  if (req.method === 'PUT') {
    const status = req.body?.status;
    if (!['new', 'confirmed', 'collected', 'cancelled'].includes(status)) return res.status(400).json({ error: 'Unknown status.' });
    const { data, error } = await supabase.from('web_orders')
      .update({ status, handled_by: admin.id, updated_at: new Date().toISOString() })
      .eq('id', req.query.id).select().maybeSingle();
    if (error) return res.status(500).json({ error: 'Could not update the reservation.' });
    if (!data) return res.status(404).json({ error: 'Reservation not found.' });
    return res.json(data);
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

// ── Reports ───────────────────────────────────────────────────────────────
async function report(req, res, admin) {
  const type = req.query.type;
  const today = kenyaToday();
  if (type === 'statement') {
    const { data, error } = await supabase.rpc('customer_statement', { p_customer_id: Number(req.query.customer_id) });
    if (error) return res.status(500).json({ error: 'Could not load the statement.' });
    let running = 0;
    return res.json((data || []).map(r => {
      running = Math.round((running + Number(r.debit) - Number(r.credit)) * 100) / 100;
      return { ...r, balance: running };
    }));
  }
  if (type === 'debtors') {
    const { data, error } = await supabase.rpc('debtors');
    if (error) return res.status(500).json({ error: 'Could not load who owes you.' });
    return res.json(data);
  }

  if (!requireRole(res, admin, ['owner', 'manager'], 'Reports are for the owner and managers.')) return;
  const branch = await branchFor(admin, req.query.branch_id, { allowAll: true });
  if (branch.error) return res.status(branch.status).json({ error: branch.error });

  if (type === 'business') {
    const from = DATE.test(req.query.from || '') ? req.query.from : today.slice(0, 8) + '01';
    const to = DATE.test(req.query.to || '') ? req.query.to : today;
    if (from > to) return res.status(400).json({ error: '"From" must be before "to".' });
    const { data, error } = await supabase.rpc('business_report', { p_from: from, p_to: to, p_branch_id: branch.id });
    if (error) return res.status(500).json({ error: 'Could not build the report.' });
    return res.json(data);
  }
  if (type === 'reorder') {
    const { data, error } = await supabase.rpc('reorder_suggestions', { p_days: 30, p_cover_days: 30, p_branch_id: branch.id });
    if (error) return res.status(500).json({ error: 'Could not work out what to reorder.' });
    return res.json(data);
  }
  if (type === 'daily') {
    const date = DATE.test(req.query.date || '') ? req.query.date : today;
    const [r, cash, debt, reorder] = await Promise.all([
      supabase.rpc('business_report', { p_from: date, p_to: date, p_branch_id: branch.id }),
      supabase.rpc('expected_cash', { p_date: date, p_branch_id: branch.id }),
      supabase.rpc('debtors'),
      supabase.rpc('reorder_suggestions', { p_days: 30, p_cover_days: 30, p_branch_id: branch.id }),
    ]);
    if (r.error || cash.error) return res.status(500).json({ error: 'Could not build the daily summary.' });
    const debtors = debt.data || [];
    return res.json({
      date,
      branch_id: branch.id,
      report: r.data,
      cash: cash.data,
      owed_to_shop: debtors.reduce((s, d) => s + Number(d.balance), 0),
      overdue_customers: debtors.filter(d => d.days_overdue > 0).length,
      reorder_count: (reorder.data || []).length,
    });
  }
  return res.status(400).json({ error: 'Unknown report type.' });
}

// The shop's website may call the deposit-payment endpoint (and nothing else) from the browser.
const SITE_ORIGINS = (process.env.SITE_ORIGINS || 'https://barakaminihardware.co.ke,https://www.barakaminihardware.co.ke,https://baraka-website-six.vercel.app').split(',').map(x => x.trim()).filter(Boolean);

module.exports = async (req, res) => {
  if (req.query?.resource === 'pay' && SITE_ORIGINS.includes(req.headers.origin)) {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.status(204).end();
    return bigpack.publicPay(req, res);
  }
  if (applyCors(req, res)) return;
  // Daily automatic messages: called by Vercel Cron with its own secret, not a login.
  if (req.query?.resource === 'cron') return workshop.cron(req, res);
  // M-Pesa: Safaricom's callback, and website customers paying a deposit (no login).
  if (req.query?.resource === 'mpesa-callback') return bigpack.mpesaCallback(req, res);
  if (req.query?.resource === 'pay') return bigpack.publicPay(req, res);
  const admin = await requireAuth(req, res);
  if (!admin) return;

  const resource = req.query?.resource;
  const backOffice = ['owner', 'manager'];
  switch (resource) {
    case 'staff': return staff(req, res, admin);
    case 'expenses': return expenses(req, res, admin);
    case 'suppliers':
      if (!requireRole(res, admin, backOffice)) return;
      return suppliers(req, res);
    case 'purchases':
      if (!requireRole(res, admin, backOffice)) return;
      return purchases(req, res, admin);
    case 'supplier-payment':
      if (!requireRole(res, admin, backOffice)) return;
      return supplierPayment(req, res, admin);
    case 'stock':
      if (!requireRole(res, admin, backOffice)) return;
      return stock(req, res, admin);
    case 'cash-count': return cashCount(req, res, admin);
    case 'branches': return branches(req, res, admin);
    case 'jobs': return workshop.jobs(req, res, admin);
    case 'layaways': return workshop.layaways(req, res, admin);
    case 'deliveries': return workshop.deliveries(req, res, admin);
    case 'portal-link': return workshop.portalLink(req, res, admin);
    case 'price-history': return workshop.priceHistory(req, res, admin);
    case 'mpesa': return bigpack.mpesaPrompt(req, res, admin);
    case 'features': return bigpack.features(req, res, admin);
    case 'stock-gaps': return bigpack.stockGaps(req, res, admin);
    case 'customer-stats': {
      // Purchases, total spent, average, last purchase and favourite items for every customer.
      const { data, error } = await supabase.rpc('customer_stats');
      if (error) return res.status(500).json({ error: 'Could not load customer figures.' });
      return res.json(data || []);
    }
    case 'sales-summary': return bigpack.salesSummary(req, res, admin);
    case 'push': return bigpack.push(req, res, admin);
    case 'alerts': return bigpack.alertSettings(req, res, admin);
    case 'cash-history': return bigpack.cashHistory(req, res, admin);
    case 'colours': return bigpack.colours(req, res, admin);
    case 'designs': return bigpack.designs(req, res, admin);
    case 'job-profit': return bigpack.jobProfit(req, res, admin);
    case 'staff-performance': return bigpack.staffPerformance(req, res, admin);
    case 'reorder-suppliers': return bigpack.reorder(req, res, admin);
    case 'referral': return bigpack.referral(req, res, admin);
    case 'etims': return bigpack.etims(req, res, admin);
    case 'monthly-report': return bigpack.monthlyReport(req, res, admin);
    case 'delivery-areas': {
      // Delivery areas and fees set on the Website page, for "Deliver this sale" at the till.
      const { data } = await supabase.from('site_settings').select('delivery').eq('id', 1).maybeSingle();
      return res.json(Array.isArray(data?.delivery) ? data.delivery : []);
    }
    case 'mpesa-code': {
      // Has this M-Pesa code already been used for a sale? Stops the same SMS being shown twice.
      const code = String(req.query.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!/^[A-Z0-9]{8,12}$/.test(code)) return res.status(400).json({ error: 'That does not look like an M-Pesa code.' });
      const [{ data: o }, { data: p }] = await Promise.all([
        supabase.from('orders').select('order_number, total_amount, created_at').ilike('mpesa_reference', `%${code}%`).limit(1),
        supabase.from('order_payments').select('order_id, amount, paid_at').ilike('note', `%${code}%`).limit(1),
      ]);
      const hit = (o || [])[0] || (p || [])[0];
      return res.json({ used: !!hit, order_number: hit?.order_number || null, at: hit?.created_at || hit?.paid_at || null });
    }
    case 'bought-with': {
      // "Often bought with" hints at the till, from the shop's own sales.
      const { data, error } = await supabase.rpc('bought_with', { p_product_id: Number(req.query.product_id) });
      if (error) return res.status(500).json({ error: 'Could not load suggestions.' });
      return res.json(data || []);
    }
    case 'messages': return workshop.messages(req, res, admin);
    case 'web-orders': return webOrders(req, res, admin);
    case 'site': return site.site(req, res, admin);
    case 'deposits': return pack.deposits(req, res, admin);
    case 'stock-count': return pack.stockCount(req, res, admin);
    case 'offcuts': return pack.offcuts(req, res, admin);
    case 'rolls': return pack.rolls(req, res, admin);
    case 'bulk-price': return pack.bulkPrice(req, res, admin);
    case 'supplier-orders': return pack.supplierOrders(req, res, admin);
    case 'target': return pack.target(req, res, admin);
    case 'workers': return pack.workers(req, res, admin);
    case 'mpesa-check': return pack.mpesaCheck(req, res, admin);
    case 'activity': return pack.activity(req, res, admin);
    case 'backup': return pack.backup(req, res, admin);
    case 'slow-stock': return growth.slowStock(req, res, admin);
    case 'campaign': return growth.campaign(req, res, admin);
    case 'bills': return growth.bills(req, res, admin);
    case 'forecast': return growth.forecast(req, res, admin);
    case 'job-photos': return growth.jobPhotos(req, res, admin);
    case 'client-error': {
      // The app reports problems it hits on a phone, so they can be fixed. Owner reads them.
      if (req.method === 'GET') {
        if (!requireRole(res, admin, ['owner'])) return;
        const [{ data }, { data: staff }] = await Promise.all([
          supabase.from('client_errors').select('*').order('at', { ascending: false }).limit(100),
          supabase.from('admins').select('id, full_name, username'),
        ]);
        const names = new Map((staff || []).map(a => [a.id, a.full_name || a.username]));
        return res.json((data || []).map(e => ({ ...e, admin_name: names.get(e.admin_id) || null })));
      }
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
      const b = req.body || {};
      const { count } = await supabase.from('client_errors').select('id', { count: 'exact', head: true }).gte('at', new Date(Date.now() - 86400000).toISOString());
      if ((count || 0) < 500) {
        await supabase.from('client_errors').insert({ admin_id: admin.id, page: text(b.page, 60), message: text(b.message, 500) || 'unknown',
          detail: text(b.detail, 2000), user_agent: text(req.headers['user-agent'], 300), app_version: text(b.version, 30) });
      }
      return res.status(204).end();
    }
    case 'scores': {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });
      const { data, error } = await supabase.rpc('customer_scores');
      if (error) return res.status(500).json({ error: 'Could not work out customer scores.' });
      return res.json(data);
    }
    case 'transfers':
      if (!requireRole(res, admin, backOffice, 'Only the owner or a manager can move stock.')) return;
      return transfers(req, res, admin);
    case 'import':
      if (!requireRole(res, admin, backOffice, 'Only the owner or a manager can import.')) return;
      return importRows(req, res, admin);
    case 'report': return report(req, res, admin);
    default: return res.status(400).json({ error: 'Unknown resource.' });
  }
};

module.exports.EXPENSE_CATEGORIES = EXPENSE_CATEGORIES;

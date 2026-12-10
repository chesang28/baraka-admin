// lib/workshop.js
// Job cards (upholstery, tailoring), lipa pole pole (lay-by), deliveries,
// customer balance links, supplier price history and automatic SMS.
// Routed from /api/business?resource=jobs|layaways|deliveries|portal-link|price-history|messages|cron

const crypto = require('crypto');
const supabase = require('./supabase');
const { requireRole } = require('./auth');
const { branchFor } = require('./branch');

const METHODS = ['cash', 'mpesa', 'bank'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const text = (v, max) => { if (v === undefined || v === null) return null; const t = String(v).trim().slice(0, max); return t || null; };
const amount = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };
const kePhone = (p) => {
  let d = String(p || '').replace(/[^0-9]/g, '');
  if (d.startsWith('0')) d = '254' + d.slice(1); else if (d.length === 9) d = '254' + d;
  return /^254[17]\d{8}$/.test(d) ? '+' + d : null;
};

function rpcFail(res, error, fallback) {
  const msg = error?.message || '';
  if (msg.startsWith('OVERPAYMENT')) return res.status(400).json({ error: `That is more than the balance (KSh ${Number(msg.split(':')[1]).toLocaleString()}).` });
  if (msg.startsWith('INSUFFICIENT_STOCK')) {
    const [, name, have] = msg.split(':');
    return res.status(409).json({ error: `Only ${Number(have)} of "${name}" at this branch.` });
  }
  const known = { JOB_NOT_FOUND: 404, LAYAWAY_NOT_FOUND: 404, PRODUCT_NOT_FOUND: 404, JOB_CANCELLED: 400, LAYAWAY_CLOSED: 400,
    INVALID_AMOUNT: 400, INVALID_QUANTITY: 400, NO_ITEMS: 400, NAME_REQUIRED: 400, INVALID_PRICE: 400 };
  const words = { JOB_NOT_FOUND: 'Job not found.', LAYAWAY_NOT_FOUND: 'Lay-by not found.', PRODUCT_NOT_FOUND: 'Product not found.',
    JOB_CANCELLED: 'This job was cancelled.', LAYAWAY_CLOSED: 'This lay-by is already finished or cancelled.', INVALID_AMOUNT: 'Enter an amount above zero.',
    INVALID_QUANTITY: 'Quantities must be above zero.', NO_ITEMS: 'Add at least one item.', NAME_REQUIRED: 'Customer name is required.', INVALID_PRICE: 'Prices must be zero or more.' };
  if (known[msg]) return res.status(known[msg]).json({ error: words[msg] });
  return res.status(500).json({ error: fallback });
}

// ── SMS (Africa's Talking). Off until AT_USERNAME and AT_API_KEY are set in Vercel. ──
function smsConfigured() { return !!(process.env.AT_USERNAME && process.env.AT_API_KEY); }
async function sendSms(to, message, { kind, customerId } = {}) {
  const phone = kePhone(to);
  if (!phone) return { sent: false, reason: 'bad phone' };
  if (!smsConfigured()) return { sent: false, reason: 'not configured' };
  const body = new URLSearchParams({ username: process.env.AT_USERNAME, to: phone, message: message.slice(0, 459) });
  if (process.env.AT_SENDER_ID) body.set('from', process.env.AT_SENDER_ID);
  let status = 'failed', ref = null;
  try {
    const r = await fetch('https://api.africastalking.com/version1/messaging', {
      method: 'POST', body,
      headers: { apiKey: process.env.AT_API_KEY, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    const data = await r.json().catch(() => ({}));
    const rec = data?.SMSMessageData?.Recipients?.[0];
    status = r.ok && rec && /success/i.test(rec.status) ? 'sent' : 'failed';
    ref = rec?.messageId || null;
  } catch (_) { status = 'failed'; }
  await supabase.from('message_log').insert({ kind: kind || 'sms', to_phone: phone, customer_id: customerId || null, body: message, status, provider_ref: ref });
  return { sent: status === 'sent' };
}

// ── Job cards ────────────────────────────────────────────────────────────
const JOB_STATUS = ['new', 'measured', 'in_progress', 'ready', 'collected', 'cancelled'];
async function jobs(req, res, admin) {
  const body = req.body || {};
  if (req.method === 'GET') {
    const branch = await branchFor(admin, req.query.branch_id, { allowAll: true });
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    let q = supabase.from('jobs').select('*, job_payments(amount, method, paid_at), job_materials(product_name, quantity, unit_cost)')
      .order('created_at', { ascending: false }).limit(300);
    if (req.query.open === '1') q = q.in('status', ['new', 'measured', 'in_progress', 'ready']);
    if (branch.id) q = q.eq('branch_id', branch.id);
    const { data, error } = await q;
    if (error) return res.status(500).json({ error: 'Could not load jobs.' });
    const showCost = admin.role === 'owner' || admin.role === 'manager';
    return res.json(showCost ? data : data.map(j => ({ ...j, job_materials: (j.job_materials || []).map(({ unit_cost, ...m }) => m) })));
  }
  if (req.method === 'POST' && !req.query.id) {
    const name = text(body.customer_name, 120);
    const title = text(body.title, 150);
    const quoted = body.quoted_amount === undefined || body.quoted_amount === '' ? 0 : amount(body.quoted_amount);
    if (!name || !title) return res.status(400).json({ error: 'Customer name and what is being made are required.' });
    if (Number.isNaN(quoted) || quoted < 0) return res.status(400).json({ error: 'The price must be zero or more.' });
    if (body.due_date && !DATE.test(body.due_date)) return res.status(400).json({ error: 'Due date must be a valid date.' });
    const branch = await branchFor(admin, body.branch_id);
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    const { data, error } = await supabase.from('jobs').insert({
      customer_id: body.customer_id ? Number(body.customer_id) : null, customer_name: name, phone: text(body.phone, 20),
      branch_id: branch.id, title, details: text(body.details, 2000), quoted_amount: quoted, due_date: body.due_date || null,
      status: body.status && JOB_STATUS.includes(body.status) ? body.status : 'new', created_by: admin.id,
    }).select().single();
    if (error) return res.status(500).json({ error: 'Could not save the job.' });
    const deposit = body.deposit === undefined || body.deposit === '' ? 0 : amount(body.deposit);
    if (deposit > 0) {
      const { error: payError } = await supabase.rpc('job_payment', { p_job_id: data.id, p_amount: deposit,
        p_method: METHODS.includes(body.method) ? body.method : 'cash', p_note: 'Deposit', p_by: admin.id, p_branch_id: branch.id });
      if (payError) return rpcFail(res, payError, 'The job was saved but the deposit was not.');
    }
    return res.status(201).json(data);
  }
  const id = Number(req.query.id);
  if (req.method === 'POST' && req.query.action === 'pay') {
    const { data, error } = await supabase.rpc('job_payment', { p_job_id: id, p_amount: amount(body.amount),
      p_method: METHODS.includes(body.method) ? body.method : 'cash', p_note: text(body.note, 300), p_by: admin.id, p_branch_id: admin.branch_id || null });
    if (error) return rpcFail(res, error, 'Could not record the payment.');
    return res.status(201).json(data);
  }
  if (req.method === 'POST' && req.query.action === 'material') {
    if (!requireRole(res, admin, ['owner', 'manager'], 'Only the owner or a manager can take materials from stock.')) return;
    const { data, error } = await supabase.rpc('job_add_material', { p_job_id: id, p_product_id: Number(body.product_id), p_quantity: amount(body.quantity), p_by: admin.id });
    if (error) return rpcFail(res, error, 'Could not take the material from stock.');
    return res.status(201).json(data);
  }
  if (req.method === 'PUT') {
    const update = { updated_at: new Date().toISOString() };
    if (body.status !== undefined) {
      if (!JOB_STATUS.includes(body.status)) return res.status(400).json({ error: 'Unknown status.' });
      update.status = body.status;
      if (body.status === 'ready') update.ready_at = update.updated_at;
      if (body.status === 'collected') update.collected_at = update.updated_at;
    }
    if (body.title !== undefined) update.title = text(body.title, 150);
    if (body.details !== undefined) update.details = text(body.details, 2000);
    if (body.due_date !== undefined) update.due_date = DATE.test(body.due_date || '') ? body.due_date : null;
    if (body.labour_cost !== undefined) {
      if (!['owner', 'manager'].includes(admin.role)) return res.status(403).json({ error: 'Only the owner or a manager can set labour costs.' });
      const l = amount(body.labour_cost);
      if (Number.isNaN(l) || l < 0) return res.status(400).json({ error: 'Labour must be zero or more.' });
      update.labour_cost = l;
    }
    if (body.quoted_amount !== undefined) {
      const q = amount(body.quoted_amount);
      if (Number.isNaN(q) || q < 0) return res.status(400).json({ error: 'The price must be zero or more.' });
      update.quoted_amount = q;
    }
    const { data, error } = await supabase.from('jobs').update(update).eq('id', id).select().maybeSingle();
    if (error) return res.status(500).json({ error: 'Could not update the job.' });
    if (!data) return res.status(404).json({ error: 'Job not found.' });
    let sms = null;
    if (body.status === 'ready' && data.phone) {
      const owed = Math.max(0, Number(data.quoted_amount) - Number(data.amount_paid));
      sms = await sendSms(data.phone, `Habari ${data.customer_name}, your ${data.title} (JOB-${data.id}) is ready at Baraka West Mini Hardware.` +
        `${owed > 0 ? ` Balance KSh ${owed.toLocaleString()}.` : ''} Karibu!`, { kind: 'job_ready', customerId: data.customer_id });
    }
    // After collection, a thank-you with a link to leave a review (needs a saved customer).
    if (body.status === 'collected' && data.phone && data.customer_id) {
      const t = await ensurePortalToken(data.customer_id);
      if (t.token) sms = await sendSms(data.phone, `Asante ${String(data.customer_name || '').split(' ')[0]} for choosing Baraka West Mini Hardware! ` +
        `How was your ${data.title}? Tell us here: ${reviewUrl(t.token)}`, { kind: 'review_request', customerId: data.customer_id });
    }
    return res.json({ ...data, sms });
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

// ── Lipa pole pole ───────────────────────────────────────────────────────
async function layaways(req, res, admin) {
  const body = req.body || {};
  if (req.method === 'GET') {
    const branch = await branchFor(admin, req.query.branch_id, { allowAll: true });
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    let q = supabase.from('layaways').select('*, layaway_payments(amount, method, kind, paid_at)').order('created_at', { ascending: false }).limit(300);
    if (req.query.open === '1') q = q.eq('status', 'active');
    if (branch.id) q = q.eq('branch_id', branch.id);
    const { data, error } = await q;
    if (error) return res.status(500).json({ error: 'Could not load lay-bys.' });
    return res.json(data.map(l => ({ ...l, items: (l.items || []).map(({ cost, ...i }) => i) })));
  }
  if (req.method === 'POST' && !req.query.id) {
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length || items.length > 30) return res.status(400).json({ error: 'Add between 1 and 30 items.' });
    if (body.due_date && !DATE.test(body.due_date)) return res.status(400).json({ error: 'Due date must be a valid date.' });
    const branch = await branchFor(admin, body.branch_id);
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    const { data, error } = await supabase.rpc('layaway_create', {
      p_customer_id: body.customer_id ? Number(body.customer_id) : null, p_name: text(body.customer_name, 120), p_phone: text(body.phone, 20),
      p_items: items.map(i => ({ product_id: Number(i.product_id), quantity: amount(i.quantity), ...(i.price !== undefined && i.price !== '' ? { price: amount(i.price) } : {}) })),
      p_branch_id: branch.id, p_deposit: body.deposit === undefined || body.deposit === '' ? 0 : amount(body.deposit),
      p_method: METHODS.includes(body.method) ? body.method : 'cash', p_due: body.due_date || null, p_by: admin.id,
    });
    if (error) return rpcFail(res, error, 'Could not start the lay-by.');
    return res.status(201).json(data);
  }
  const id = Number(req.query.id);
  if (req.method === 'POST' && req.query.action === 'pay') {
    const { data, error } = await supabase.rpc('layaway_pay', { p_id: id, p_amount: amount(body.amount),
      p_method: METHODS.includes(body.method) ? body.method : 'cash', p_by: admin.id, p_branch_id: admin.branch_id || null });
    if (error) return rpcFail(res, error, 'Could not record the payment.');
    return res.status(201).json(data);
  }
  if (req.method === 'POST' && req.query.action === 'cancel') {
    if (!requireRole(res, admin, ['owner', 'manager'], 'Only the owner or a manager can cancel a lay-by.')) return;
    const refund = body.refund === undefined || body.refund === '' ? 0 : amount(body.refund);
    const { data, error } = await supabase.rpc('layaway_cancel', { p_id: id, p_refund: refund, p_method: METHODS.includes(body.method) ? body.method : 'cash', p_by: admin.id });
    if (error) return rpcFail(res, error, 'Could not cancel the lay-by.');
    return res.json(data);
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

// ── Deliveries ───────────────────────────────────────────────────────────
const DELIVERY_STATUS = ['pending', 'out', 'delivered', 'cancelled'];
async function deliveries(req, res, admin) {
  const body = req.body || {};
  if (req.method === 'GET') {
    const branch = await branchFor(admin, req.query.branch_id, { allowAll: true });
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    let q = supabase.from('deliveries').select('*').order('created_at', { ascending: false }).limit(300);
    if (req.query.open === '1') q = q.in('status', ['pending', 'out']);
    if (branch.id) q = q.eq('branch_id', branch.id);
    const { data, error } = await q;
    if (error) return res.status(500).json({ error: 'Could not load deliveries.' });
    return res.json(data);
  }
  if (req.method === 'POST') {
    const name = text(body.customer_name, 120), address = text(body.address, 300);
    if (!name || !address) return res.status(400).json({ error: 'Customer name and address are required.' });
    const fee = body.fee === undefined || body.fee === '' ? 0 : amount(body.fee);
    if (Number.isNaN(fee) || fee < 0) return res.status(400).json({ error: 'Delivery fee must be zero or more.' });
    if (body.scheduled_for && !DATE.test(body.scheduled_for)) return res.status(400).json({ error: 'Choose a valid date.' });
    const branch = await branchFor(admin, body.branch_id);
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    const { data, error } = await supabase.from('deliveries').insert({
      order_id: body.order_id ? Number(body.order_id) : null, customer_name: name, phone: text(body.phone, 20), address,
      branch_id: branch.id, items_note: text(body.items_note, 500), fee, rider: text(body.rider, 80),
      scheduled_for: body.scheduled_for || null, created_by: admin.id,
    }).select().single();
    if (error) return res.status(500).json({ error: 'Could not save the delivery.' });
    return res.status(201).json(data);
  }
  if (req.method === 'PUT') {
    const update = {};
    if (body.status !== undefined) {
      if (!DELIVERY_STATUS.includes(body.status)) return res.status(400).json({ error: 'Unknown status.' });
      update.status = body.status;
      if (body.status === 'delivered') update.delivered_at = new Date().toISOString();
    }
    if (body.rider !== undefined) update.rider = text(body.rider, 80);
    const { data, error } = await supabase.from('deliveries').update(update).eq('id', req.query.id).select().maybeSingle();
    if (error) return res.status(500).json({ error: 'Could not update the delivery.' });
    if (!data) return res.status(404).json({ error: 'Delivery not found.' });
    return res.json(data);
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

// ── Customer balance link ────────────────────────────────────────────────
// The same private token opens the customer's balance page and their review form.
async function ensurePortalToken(customerId, renew = false) {
  const { data: c } = await supabase.from('customers').select('id, portal_token').eq('id', Number(customerId)).maybeSingle();
  if (!c) return { error: 'Customer not found.', status: 404 };
  let token = c.portal_token;
  if (!token || renew) {
    token = crypto.randomBytes(18).toString('base64url');
    const { error } = await supabase.from('customers').update({ portal_token: token }).eq('id', c.id);
    if (error) return { error: 'Could not create the link.', status: 500 };
  }
  return { token };
}
const ADMIN_URL = () => (process.env.ADMIN_URL || 'https://baraka-mini-hardware-admini-sage.vercel.app').replace(/\/+$/, '');
const SITE_URL = () => (process.env.SITE_URL || 'https://barakamini-main-website.vercel.app').replace(/\/+$/, '');
const reviewUrl = (token) => `${SITE_URL()}/?review=${encodeURIComponent(token)}`;

async function portalLink(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const out = await ensurePortalToken(req.body?.customer_id, req.body?.renew === true);
  if (out.error) return res.status(out.status).json({ error: out.error });
  return res.json({ token: out.token, review_url: reviewUrl(out.token) });
}

// ── Supplier price history ───────────────────────────────────────────────
async function priceHistory(req, res, admin) {
  if (!requireRole(res, admin, ['owner', 'manager'])) return;
  const { data, error } = await supabase.rpc('price_history', { p_product_id: Number(req.query.product_id) });
  if (error) return res.status(500).json({ error: 'Could not load price history.' });
  return res.json(data);
}

// ── Automatic messages: daily owner summary + weekly overdue reminders ───
async function runDaily(billsDue = []) {
  const today = new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
  const out = { summary: null, reminders: 0 };
  const owner = process.env.OWNER_PHONE;
  if (owner) {
    const [{ data: r }, { data: cash }, { data: debt }] = await Promise.all([
      supabase.rpc('business_report', { p_from: today, p_to: today, p_branch_id: null }),
      supabase.rpc('expected_cash', { p_date: today, p_branch_id: null }),
      supabase.rpc('debtors'),
    ]);
    const k = (n) => `KSh ${Math.round(Number(n) || 0).toLocaleString()}`;
    const mi = r?.money_in || {};
    const msg = `Baraka ${today}: sales ${k(r?.revenue)} (${r?.transactions || 0}), profit ${k(r?.net_profit)}, cash ${k(mi.cash)}, M-Pesa ${k(mi.mpesa)}, ` +
      `drawer should have ${k(cash?.expected_cash)}. Customers owe ${k((debt || []).reduce((s, d) => s + Number(d.balance), 0))}.` +
      (billsDue.length ? ` Bills due: ${billsDue.slice(0, 3).map(b => `${b.name} ${k(b.amount)}`).join(', ')}.` : '');
    out.summary = await sendSms(owner, msg, { kind: 'daily_summary' });
  }
  // 1st of the month: every customer who owes gets a short statement with their private balance link.
  const keDay = new Date(Date.now() + 3 * 3600 * 1000);
  if (keDay.getUTCDate() === 1) {
    const { data: debt } = await supabase.rpc('debtors');
    const monthStart = new Date(Date.UTC(keDay.getUTCFullYear(), keDay.getUTCMonth(), 1) - 3 * 3600 * 1000).toISOString();
    out.statements = 0;
    for (const d of (debt || []).filter(x => Number(x.balance) > 0 && x.phone).slice(0, 100)) {
      const { count } = await supabase.from('message_log').select('id', { count: 'exact', head: true })
        .eq('customer_id', d.customer_id).eq('kind', 'statement').gte('sent_at', monthStart);
      if (count) continue;
      const t = await ensurePortalToken(d.customer_id);
      if (!t.token) continue;
      const r = await sendSms(d.phone, `Habari ${String(d.name).split(' ')[0]}, your Baraka West Mini Hardware statement: balance KSh ${Math.round(d.balance).toLocaleString()}. ` +
        `See details: ${ADMIN_URL()}/b/${t.token}`, { kind: 'statement', customerId: d.customer_id });
      if (r.sent) out.statements++;
    }
  }
  // Birthdays: a short greeting from the shop, once a year, never to people who asked for no offers.
  {
    const md = new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(5, 10);
    const yearStart = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1)).toISOString();
    const { data: born } = await supabase.from('customers').select('id, name, phone, birthday, no_marketing').not('birthday', 'is', null);
    out.birthdays = 0;
    for (const c of (born || []).filter(x => x.phone && !x.no_marketing && String(x.birthday).slice(5, 10) === md).slice(0, 50)) {
      const { count } = await supabase.from('message_log').select('id', { count: 'exact', head: true }).eq('customer_id', c.id).eq('kind', 'birthday').gte('sent_at', yearStart);
      if (count) continue;
      const r = await sendSms(c.phone, `Happy birthday ${String(c.name).split(' ')[0]}! 🎉 Wishing you a blessed year — from all of us at Baraka West Mini Hardware, Kabarnet.`, { kind: 'birthday', customerId: c.id });
      if (r.sent) out.birthdays++;
    }
  }
  // Mondays: polite reminder to customers more than 7 days late, at most once a week each.
  if (new Date(Date.now() + 3 * 3600 * 1000).getUTCDay() === 1) {
    const { data: debt } = await supabase.rpc('debtors');
    const weekAgo = new Date(Date.now() - 6 * 86400 * 1000).toISOString();
    for (const d of (debt || []).filter(x => x.days_overdue > 7 && x.phone).slice(0, 50)) {
      const { count } = await supabase.from('message_log').select('id', { count: 'exact', head: true })
        .eq('customer_id', d.customer_id).eq('kind', 'reminder').gte('sent_at', weekAgo);
      if (count) continue;
      const r = await sendSms(d.phone, `Habari ${d.name}, this is Baraka West Mini Hardware. A friendly reminder that your balance is KSh ${Math.round(d.balance).toLocaleString()}. ` +
        `Pay by M-Pesa or at the shop. Asante!`, { kind: 'reminder', customerId: d.customer_id });
      if (r.sent) out.reminders++;
    }
  }
  return out;
}

async function cron(req, res) {
  // Vercel Cron sends "Authorization: Bearer <CRON_SECRET>".
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'Not allowed.' });
  // Nightly backup runs whether or not SMS is set up.
  const backup = await require('./pack').nightlyBackup();
  const housekeeping = await require('./growth').nightly();
  if (!smsConfigured()) return res.json({ backup, housekeeping, skipped: 'SMS not configured (AT_USERNAME, AT_API_KEY).' });
  return res.json({ backup, housekeeping, ...(await runDaily(housekeeping.bills_due)) });
}

async function messages(req, res, admin) {
  if (!requireRole(res, admin, ['owner'], 'Only the owner can see message settings.')) return;
  const { data } = await supabase.from('message_log').select('kind, to_phone, status, sent_at').order('sent_at', { ascending: false }).limit(30);
  return res.json({
    sms_ready: smsConfigured(), owner_phone_set: !!process.env.OWNER_PHONE, cron_secret_set: !!process.env.CRON_SECRET, recent: data || [],
  });
}

module.exports = { jobs, layaways, deliveries, portalLink, priceHistory, cron, messages, sendSms, kePhone, ensurePortalToken, reviewUrl };

// lib/growth.js
// Slow stock & clearance prices, customer messages (with opt-out), regular bills,
// money-in/money-out forecast and job photos.
// Routed from /api/business?resource=slow-stock|campaign|bills|forecast|job-photos

const crypto = require('crypto');
const supabase = require('./supabase');
const { requireRole } = require('./auth');
const { branchFor } = require('./branch');
const { logActivity } = require('./activity');
const { sendSms } = require('./workshop');

const BACK_OFFICE = ['owner', 'manager'];
const METHODS = ['cash', 'mpesa', 'bank'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const kenyaToday = () => new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
const text = (v, max) => { if (v === undefined || v === null) return null; const t = String(v).trim().slice(0, max); return t || null; };
const money = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };

// Next due date after paying: same day next week / month / quarter / year (month ends kept sensible).
function nextDue(iso, every) {
  const d = new Date(iso + 'T00:00:00Z');
  if (every === 'week') return new Date(d.getTime() + 7 * 86400000).toISOString().slice(0, 10);
  const months = every === 'month' ? 1 : every === 'quarter' ? 3 : 12;
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + months, day = d.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, last))).toISOString().slice(0, 10);
}

// ── Slow stock & clearance ────────────────────────────────────────────────
function clearancePrice(regular, percent) { return Math.max(0, Math.round(Number(regular) * (1 - percent / 100) / 10) * 10); }
async function slowStock(req, res, admin) {
  if (!requireRole(res, admin, BACK_OFFICE)) return;
  if (req.method === 'GET') {
    const days = Math.min(Math.max(Number(req.query.days) || 60, 14), 365);
    const branch = await branchFor(admin, req.query.branch_id, { allowAll: true });
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    const { data, error } = await supabase.rpc('slow_stock', { p_days: days, p_branch_id: branch.id });
    if (error) return res.status(500).json({ error: 'Could not find slow stock.' });
    return res.json({ days, items: data || [] });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const body = req.body || {};
  if (req.query.action === 'clearance') {
    const percent = Number(body.percent);
    if (!(percent > 0 && percent <= 80)) return res.status(400).json({ error: 'Choose a discount between 1% and 80%.' });
    if (!DATE.test(body.until || '') || body.until < kenyaToday()) return res.status(400).json({ error: 'Choose the last day of the offer.' });
    const ids = (Array.isArray(body.product_ids) ? body.product_ids : []).map(Number).filter(Boolean).slice(0, 200);
    if (!ids.length) return res.status(400).json({ error: 'Choose the products.' });
    const { data: products } = await supabase.from('products').select('id, name, price, regular_price').in('id', ids);
    const changed = [];
    for (const p of products || []) {
      const regular = p.regular_price !== null && p.regular_price !== undefined ? Number(p.regular_price) : Number(p.price);
      const price = clearancePrice(regular, percent);
      const { error } = await supabase.from('products').update({ regular_price: regular, price, sale_until: body.until, updated_at: new Date().toISOString() }).eq('id', p.id);
      if (!error) changed.push({ id: p.id, name: p.name, was: regular, now: price });
    }
    await logActivity(admin, 'clearance_started', { entity: 'products', details: { percent, until: body.until, count: changed.length, changes: changed.slice(0, 50) } });
    return res.json({ changed });
  }
  if (req.query.action === 'end') {
    const { data: p } = await supabase.from('products').select('id, name, regular_price').eq('id', Number(body.product_id)).maybeSingle();
    if (!p || p.regular_price === null) return res.status(400).json({ error: 'That product is not on offer.' });
    await supabase.from('products').update({ price: p.regular_price, regular_price: null, sale_until: null, updated_at: new Date().toISOString() }).eq('id', p.id);
    await logActivity(admin, 'clearance_ended', { entity: 'product', id: p.id, details: { name: p.name, price: p.regular_price } });
    return res.json({ ok: true });
  }
  return res.status(400).json({ error: 'Unknown action.' });
}

// ── Customer messages (offers) ────────────────────────────────────────────
async function audience(q) {
  let { data: customers } = await supabase.from('customers').select('id, name, phone, customer_type, no_marketing');
  customers = (customers || []).filter(c => c.phone && !c.no_marketing);
  if (q.audience === 'trade') return customers.filter(c => c.customer_type === 'trade');
  if (q.audience === 'owes') {
    const { data: debt } = await supabase.rpc('debtors');
    const ids = new Set((debt || []).filter(d => Number(d.balance) > 0).map(d => String(d.customer_id)));
    return customers.filter(c => ids.has(String(c.id)));
  }
  if (q.audience === 'bought') {
    const since = new Date(Date.now() - Math.min(Math.max(Number(q.days) || 180, 1), 730) * 86400000).toISOString();
    let { data: orders } = await supabase.from('orders').select('id, customer_id').not('customer_id', 'is', null).neq('order_status', 'cancelled').gte('created_at', since);
    orders = orders || [];
    if (q.category) {
      const { data: prods } = await supabase.from('products').select('id').eq('category', q.category);
      const pids = (prods || []).map(p => p.id);
      if (!pids.length || !orders.length) return [];
      const { data: lines } = await supabase.from('order_items').select('order_id, product_id').in('order_id', orders.map(o => o.id)).in('product_id', pids);
      const oids = new Set((lines || []).map(l => String(l.order_id)));
      orders = orders.filter(o => oids.has(String(o.id)));
    }
    const ids = new Set(orders.map(o => String(o.customer_id)));
    return customers.filter(c => ids.has(String(c.id)));
  }
  return customers;
}
async function campaign(req, res, admin) {
  if (!requireRole(res, admin, BACK_OFFICE, 'Only the owner or a manager can message customers.')) return;
  if (req.method === 'GET') {
    const list = await audience(req.query);
    return res.json({ customers: list.map(c => ({ id: c.id, name: c.name, phone: c.phone })), sms_ready: !!(process.env.AT_USERNAME && process.env.AT_API_KEY) });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const body = req.body || {};
  const message = text(body.message, 300);
  if (!message || message.length < 5) return res.status(400).json({ error: 'Write the message.' });
  if (!(process.env.AT_USERNAME && process.env.AT_API_KEY)) return res.status(400).json({ error: 'SMS is not set up — use the WhatsApp buttons instead.' });
  const ids = new Set((Array.isArray(body.customer_ids) ? body.customer_ids : []).map(String));
  const { data: customers } = await supabase.from('customers').select('id, name, phone, no_marketing');
  const targets = (customers || []).filter(c => ids.has(String(c.id)) && c.phone && !c.no_marketing).slice(0, 300);
  let sent = 0;
  for (const c of targets) {
    const msg = `${message.replace(/\{name\}/gi, String(c.name).split(' ')[0])} - Baraka West Mini Hardware. To stop offers, tell us STOP.`;
    const r = await sendSms(c.phone, msg, { kind: 'campaign', customerId: c.id });
    if (r.sent) sent++;
  }
  await logActivity(admin, 'customers_messaged', { details: { count: targets.length, sent, message } });
  return res.json({ targeted: targets.length, sent });
}

// ── Regular bills ─────────────────────────────────────────────────────────
async function bills(req, res, admin) {
  if (!requireRole(res, admin, BACK_OFFICE, 'Only the owner or a manager can manage bills.')) return;
  const body = req.body || {};
  const id = Number(req.query.id) || null;
  if (req.method === 'GET') {
    const { data, error } = await supabase.from('bills').select('*').eq('is_active', true).order('next_due');
    if (error) return res.status(500).json({ error: 'Could not load bills.' });
    return res.json(data || []);
  }
  const fields = () => {
    const row = {};
    if (body.name !== undefined) row.name = text(body.name, 80);
    if (body.amount !== undefined) row.amount = money(body.amount);
    if (body.category !== undefined) row.category = text(body.category, 60);
    if (body.every !== undefined) row.every = body.every;
    if (body.next_due !== undefined) row.next_due = body.next_due;
    if (body.method !== undefined) row.method = METHODS.includes(body.method) ? body.method : 'cash';
    if (body.is_active !== undefined) row.is_active = body.is_active === true;
    if (row.name === null || (row.amount !== undefined && !(row.amount > 0)) || (row.every !== undefined && !['week', 'month', 'quarter', 'year'].includes(row.every))
      || (row.next_due !== undefined && !DATE.test(row.next_due || '')) || row.category === null) return null;
    return row;
  };
  if (req.method === 'POST' && !id) {
    const row = fields();
    if (!row || !row.name || !row.amount || !row.every || !row.next_due || !row.category) return res.status(400).json({ error: 'Enter the name, amount, how often and the next due date.' });
    const branch = await branchFor(admin, body.branch_id);
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    const { data, error } = await supabase.from('bills').insert({ ...row, branch_id: branch.id, created_by: admin.id }).select().single();
    if (error) return res.status(500).json({ error: 'Could not save the bill.' });
    return res.status(201).json(data);
  }
  if (req.method === 'PUT' && id) {
    const row = fields();
    if (!row) return res.status(400).json({ error: 'Check the bill details.' });
    const { data, error } = await supabase.from('bills').update(row).eq('id', id).select().maybeSingle();
    if (error) return res.status(500).json({ error: 'Could not update the bill.' });
    if (!data) return res.status(404).json({ error: 'Bill not found.' });
    return res.json(data);
  }
  if (req.method === 'POST' && id && req.query.action === 'pay') {
    const { data: bill } = await supabase.from('bills').select('*').eq('id', id).maybeSingle();
    if (!bill) return res.status(404).json({ error: 'Bill not found.' });
    const amount = body.amount === undefined || body.amount === '' ? Number(bill.amount) : money(body.amount);
    if (!(amount > 0)) return res.status(400).json({ error: 'Enter the amount paid.' });
    const date = DATE.test(body.date || '') ? body.date : kenyaToday();
    if (date > kenyaToday()) return res.status(400).json({ error: 'The date cannot be in the future.' });
    const { data: exp, error } = await supabase.from('expenses').insert({
      category: bill.category, amount, paid_via: METHODS.includes(body.method) ? body.method : bill.method, spent_on: date,
      note: `${bill.name} (${new Date(bill.next_due + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })})`.slice(0, 300),
      recorded_by: admin.id, branch_id: bill.branch_id,
    }).select().single();
    if (error) return res.status(500).json({ error: 'Could not record the payment.' });
    const { data: updated } = await supabase.from('bills').update({ next_due: nextDue(bill.next_due, bill.every), last_paid_at: new Date().toISOString() }).eq('id', id).select().single();
    return res.status(201).json({ expense: exp, bill: updated });
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

// ── Money in / money out, next weeks ──────────────────────────────────────
async function forecast(req, res, admin) {
  if (!requireRole(res, admin, BACK_OFFICE)) return;
  const days = Math.min(Math.max(Number(req.query.days) || 30, 7), 90);
  const today = kenyaToday();
  const end = new Date(Date.parse(today) + days * 86400000).toISOString().slice(0, 10);
  const [orders, lays, jobs, sup, supNames, billsR, workers, entries] = await Promise.all([
    supabase.from('orders').select('id, order_number, customer_name, total_amount, amount_paid, due_date, created_at').neq('order_status', 'cancelled').neq('payment_status', 'paid'),
    supabase.from('layaways').select('id, customer_name, total_amount, amount_paid, due_date').eq('status', 'active'),
    supabase.from('jobs').select('id, title, customer_name, quoted_amount, amount_paid, due_date, status').in('status', ['new', 'measured', 'in_progress', 'ready']),
    supabase.rpc('supplier_balances'),
    supabase.from('suppliers').select('id, name'),
    supabase.from('bills').select('*').eq('is_active', true),
    supabase.from('workers').select('id, name').eq('is_active', true),
    supabase.from('worker_entries').select('worker_id, kind, amount'),
  ]);
  const items = [];
  const add = (direction, type, label, amount, date) => { if (amount > 0.009) items.push({ direction, type, label, amount: Math.round(amount * 100) / 100, date: date || null }); };
  (orders.data || []).forEach(o => add('in', 'customer', `${o.customer_name} — ${o.order_number}`, Number(o.total_amount) - Number(o.amount_paid), o.due_date));
  (lays.data || []).forEach(l => add('in', 'layby', `${l.customer_name} — lipa pole pole LB-${l.id}`, Number(l.total_amount) - Number(l.amount_paid), l.due_date));
  (jobs.data || []).forEach(j => add('in', 'job', `${j.customer_name} — ${j.title} (JOB-${j.id})`, Number(j.quoted_amount) - Number(j.amount_paid), j.due_date));
  const supName = new Map((supNames.data || []).map(s => [String(s.id), s.name]));
  (sup.data || []).forEach(s => add('out', 'supplier', `Supplier: ${supName.get(String(s.supplier_id)) || 'supplier ' + s.supplier_id}`, Number(s.balance), null));
  (billsR.data || []).forEach(b => { let d = b.next_due; for (let i = 0; i < 60 && d <= end; i++) { add('out', 'bill', b.name, Number(b.amount), d); d = nextDue(d, b.every); } });
  (workers.data || []).forEach(w => {
    const mine = (entries.data || []).filter(e => e.worker_id === w.id);
    const owed = mine.reduce((s, e) => s + (e.kind === 'work' ? 1 : -1) * Number(e.amount), 0);
    add('out', 'worker', `Wages owed: ${w.name}`, owed, null);
  });
  return res.json({ today, end, days, items });
}

// ── Job photos (private; short-lived links) ───────────────────────────────
async function jobPhotos(req, res, admin) {
  const body = req.body || {};
  const bucket = supabase.storage.from('job-photos');
  if (req.method === 'GET') {
    const { data, error } = await supabase.from('job_photos').select('*').eq('job_id', Number(req.query.job_id)).order('created_at');
    if (error) return res.status(500).json({ error: 'Could not load the photos.' });
    const out = [];
    for (const p of data || []) {
      const { data: s } = bucket.createSignedUrl ? await bucket.createSignedUrl(p.storage_path, 3600) : { data: null };
      out.push({ ...p, url: s?.signedUrl || null });
    }
    return res.json(out);
  }
  if (req.method === 'POST' && req.query.action === 'publish') {
    if (!requireRole(res, admin, BACK_OFFICE, 'Only the owner or a manager can put photos on the website.')) return;
    const { data: p } = await supabase.from('job_photos').select('*').eq('id', Number(body.id)).maybeSingle();
    if (!p) return res.status(404).json({ error: 'Photo not found.' });
    const { data: file, error: dlErr } = await bucket.download(p.storage_path);
    if (dlErr || !file) return res.status(500).json({ error: 'Could not read the photo.' });
    const bytes = Buffer.from(await file.arrayBuffer());
    const path = `work/${Date.now()}-${crypto.randomBytes(5).toString('hex')}.jpg`;
    const pub = supabase.storage.from('gallery');
    const up = await pub.upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
    if (up.error) return res.status(500).json({ error: 'Could not publish the photo.' });
    const { data: g, error } = await supabase.from('gallery').insert({ image_url: pub.getPublicUrl(path).data.publicUrl, storage_path: path,
      caption: text(body.caption, 120), created_by: admin.id }).select().single();
    if (error) return res.status(500).json({ error: 'Could not publish the photo.' });
    await supabase.from('job_photos').update({ published: true }).eq('id', p.id);
    return res.status(201).json(g);
  }
  if (req.method === 'POST') {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(body.image || ''));
    if (!m) return res.status(400).json({ error: 'Choose a photo.' });
    if (!['before', 'after'].includes(body.kind)) return res.status(400).json({ error: 'Is it a before or an after photo?' });
    const bytes = Buffer.from(m[2], 'base64');
    if (!bytes.length || bytes.length > 3000000) return res.status(400).json({ error: 'The photo is too big (3 MB at most).' });
    const { data: job } = await supabase.from('jobs').select('id').eq('id', Number(body.job_id)).maybeSingle();
    if (!job) return res.status(404).json({ error: 'Job not found.' });
    const path = `jobs/${job.id}/${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${m[1].split('/')[1].replace('jpeg', 'jpg')}`;
    const up = await bucket.upload(path, bytes, { contentType: m[1], upsert: false });
    if (up.error) return res.status(500).json({ error: 'Could not upload the photo.' });
    const { data, error } = await supabase.from('job_photos').insert({ job_id: job.id, kind: body.kind, storage_path: path, created_by: admin.id }).select().single();
    if (error) return res.status(500).json({ error: 'Could not save the photo.' });
    return res.status(201).json(data);
  }
  if (req.method === 'DELETE') {
    const { data: p } = await supabase.from('job_photos').select('*').eq('id', Number(req.query.id)).maybeSingle();
    if (!p) return res.status(404).json({ error: 'Photo not found.' });
    if (bucket.remove) await bucket.remove([p.storage_path]);
    await supabase.from('job_photos').delete().eq('id', p.id);
    return res.json({ ok: true });
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

// Nightly: clearance prices that ended go back to normal; bills due tomorrow for the owner's SMS.
async function nightly() {
  const { data: ended } = await supabase.rpc('end_expired_sales');
  const tomorrow = new Date(Date.parse(kenyaToday()) + 86400000).toISOString().slice(0, 10);
  const { data: due } = await supabase.from('bills').select('name, amount, next_due').eq('is_active', true).lte('next_due', tomorrow);
  return { sales_ended: ended || 0, bills_due: due || [] };
}

module.exports = { slowStock, campaign, bills, forecast, jobPhotos, nightly, nextDue, clearancePrice };

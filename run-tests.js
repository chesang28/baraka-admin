// run-tests.js
process.env.JWT_SECRET = 'test-secret-for-local-verification-only';
process.env.SUPABASE_URL = 'https://mock.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-key';

const path = require('path');
const bcrypt = require('bcryptjs');
const { createMockSupabase } = require('./mock-supabase');
const { mockReq, mockRes } = require('./test-helpers');

const passwordHash = bcrypt.hashSync('TestPass123!', 12);
const mockDb = createMockSupabase({
  admins: [{ id: 1, username: 'admin', password_hash: passwordHash, role: 'owner', created_at: new Date().toISOString() }],
  products: [],
  customers: [],
  sales: [],
  credit_payments: [],
  login_attempts: [],
  orders: [],
  order_items: [],
  order_payments: [],
  branches: [{ id: 1, name: 'Town', is_main: true, is_active: true }, { id: 2, name: 'Market', is_main: false, is_active: true }],
  branch_stock: [],
});

mockDb._registerRpc('log_sale', (params, tables) => {
  const product = tables.products.find(p => p.id === params.p_product_id && p.is_active !== false);
  if (!product) return { data: null, error: { message: 'PRODUCT_NOT_FOUND' } };
  if (product.stock_quantity < params.p_quantity) {
    return { data: null, error: { message: `INSUFFICIENT_STOCK:${product.name}:${product.stock_quantity}` } };
  }
  if (params.p_payment_method === 'credit') {
    const customer = tables.customers.find(c => c.id === params.p_customer_id);
    if (!customer) return { data: null, error: { message: 'CUSTOMER_NOT_FOUND' } };
  }
  const totalAmount = product.price * params.p_quantity;
  const saleId = (tables.sales.reduce((max, s) => Math.max(max, s.id || 0), 0)) + 1;
  tables.sales.push({
    id: saleId, product_id: product.id, product_name: product.name, quantity: params.p_quantity,
    unit_price: product.price, unit_cost: product.cost_price, total_amount: totalAmount,
    payment_method: params.p_payment_method,
    customer_id: params.p_payment_method === 'credit' ? params.p_customer_id : null,
    sold_by: params.p_sold_by, sold_at: new Date().toISOString(),
  });
  product.stock_quantity -= params.p_quantity;
  return {
    data: {
      sale_id: saleId, product_name: product.name, quantity: params.p_quantity, total_amount: totalAmount,
      remaining_stock: product.stock_quantity,
      low_stock_warning: product.stock_quantity <= product.low_stock_threshold,
    },
    error: null,
  };
});

mockDb._registerRpc('sales_summary', (params, tables) => {
  const today = new Date().toDateString();
  const todaySales = tables.sales.filter(s => new Date(s.sold_at).toDateString() === today);
  const sum = (arr, fn) => arr.reduce((a, s) => a + fn(s), 0);
  const summarize = (arr) => ({
    revenue: sum(arr, s => s.total_amount),
    profit: sum(arr, s => (s.unit_price - s.unit_cost) * s.quantity),
    transactions: arr.length,
  });
  return { data: { today: summarize(todaySales), last_7_days: summarize(tables.sales), this_month: summarize(tables.sales) }, error: null };
});

mockDb._registerRpc('top_products', (params, tables) => {
  const grouped = {};
  for (const s of tables.sales) {
    if (!grouped[s.product_id]) grouped[s.product_id] = { product_id: s.product_id, product_name: s.product_name, total_qty: 0, total_revenue: 0, total_profit: 0 };
    grouped[s.product_id].total_qty += s.quantity;
    grouped[s.product_id].total_revenue += s.total_amount;
    grouped[s.product_id].total_profit += (s.unit_price - s.unit_cost) * s.quantity;
  }
  return { data: Object.values(grouped), error: null };
});

mockDb._registerRpc('create_order', (params, tables) => {
  if (params.p_client_ref) {
    const prev = tables.orders.find(o => o.client_ref === params.p_client_ref);
    if (prev) return { data: { order_id: prev.id, order_number: prev.order_number, invoice_number: prev.invoice_number, total_amount: prev.total_amount, duplicate: true }, error: null };
  }
  for (const item of params.p_items) {
    if (item.product_id == null) { if (!item.service || !(item.price >= 0)) return { data: null, error: { message: 'INVALID_SERVICE' } }; continue; }
    const product = tables.products.find(p => p.id === item.product_id && p.is_active !== false);
    if (!product) return { data: null, error: { message: 'PRODUCT_NOT_FOUND' } };
    if (product.stock_quantity < item.quantity) {
      return { data: null, error: { message: `INSUFFICIENT_STOCK:${product.name}:${product.stock_quantity}` } };
    }
  }
  const orderId = (tables.orders.reduce((max, o) => Math.max(max, o.id || 0), 0)) + 1;
  let subtotal = 0;
  for (const item of params.p_items) {
    if (item.product_id == null) {
      subtotal += item.price * item.quantity;
      tables.order_items.push({ id: tables.order_items.length + 1, order_id: orderId, product_id: null, product_name: item.service, quantity: item.quantity, unit_price: item.price, unit_cost: 0, line_total: item.price * item.quantity, list_price: item.price });
      continue;
    }
    const product = tables.products.find(p => p.id === item.product_id);
    const unitPrice = item.price !== undefined ? item.price : product.price;
    let lineTotal = Math.round(unitPrice * item.quantity * 100) / 100;
    if (item.line_total !== undefined && Math.abs(item.line_total - lineTotal) <= item.quantity * 0.01) lineTotal = item.line_total;
    subtotal += lineTotal;
    tables.order_items.push({
      id: tables.order_items.length + 1, order_id: orderId, product_id: product.id, product_name: product.name,
      quantity: item.quantity, unit_price: unitPrice, unit_cost: product.cost_price, line_total: lineTotal, list_price: product.price,
    });
    product.stock_quantity -= item.quantity;
  }
  const orderNumber = '#' + (999 + orderId);
  const invoiceNumber = 'INV-' + (999 + orderId) + '-TEST';
  tables.orders.push({
    id: orderId, order_number: orderNumber, customer_id: params.p_customer_id, customer_name: params.p_customer_name,
    customer_phone: params.p_customer_phone, subtotal, total_amount: subtotal, amount_paid: 0, branch_id: params.p_branch_id,
    payment_status: params.p_payment_status, payment_method: params.p_payment_method,
    mpesa_reference: params.p_mpesa_reference, invoice_number: invoiceNumber, created_by: params.p_created_by,
    client_ref: params.p_client_ref || null,
    created_at: new Date().toISOString(),
  });
  return { data: { order_id: orderId, order_number: orderNumber, invoice_number: invoiceNumber, total_amount: subtotal }, error: null };
});

// Mirrors public.customer_balances(): credit sales + linked orders, minus payments.
mockDb._registerRpc('customer_balances', (params, tables) => {
  const rows = tables.customers
    .filter(c => params.p_customer_id == null || String(c.id) === String(params.p_customer_id))
    .map(c => {
      const owedSales = tables.sales.filter(s => s.payment_method === 'credit' && String(s.customer_id) === String(c.id))
        .reduce((a, s) => a + Number(s.total_amount), 0);
      const paidCredit = tables.credit_payments.filter(p => String(p.customer_id) === String(c.id))
        .reduce((a, p) => a + Number(p.amount), 0);
      const linked = tables.orders.filter(o => String(o.customer_id) === String(c.id) && o.order_status !== 'cancelled');
      const owed = owedSales + linked.reduce((a, o) => a + Number(o.total_amount), 0);
      const paid = paidCredit + linked.reduce((a, o) => a + Number(o.amount_paid || 0), 0);
      return { customer_id: c.id, total_owed: owed, total_paid: paid, balance: owed - paid };
    });
  return { data: rows, error: null };
});

// Mirrors public.record_order_payment(): rejects overpayment, updates status.
mockDb._registerRpc('record_order_payment', (params, tables) => {
  const order = tables.orders.find(o => String(o.id) === String(params.p_order_id));
  if (!order) return { data: null, error: { message: 'ORDER_NOT_FOUND' } };
  const remaining = Number(order.total_amount) - Number(order.amount_paid || 0);
  if (params.p_amount > remaining) return { data: null, error: { message: `OVERPAYMENT:${remaining}` } };
  tables.order_payments.push({ id: tables.order_payments.length + 1, order_id: order.id, amount: params.p_amount, note: params.p_note, recorded_by: params.p_recorded_by });
  order.amount_paid = Number(order.amount_paid || 0) + params.p_amount;
  order.payment_status = order.amount_paid >= Number(order.total_amount) ? 'paid' : 'partial';
  return { data: { ...order }, error: null };
});

// Mirrors public.pay_customer(): oldest unpaid orders first, rest to credit_payments.
mockDb._registerRpc('pay_customer', (params, tables) => {
  const bal = mockDb._rpcs.customer_balances({ p_customer_id: params.p_customer_id }, tables).data[0];
  if (!bal) return { data: null, error: { message: 'CUSTOMER_NOT_FOUND' } };
  if (params.p_amount > bal.balance) return { data: null, error: { message: `OVERPAYMENT:${bal.balance}` } };
  let left = params.p_amount;
  const unpaid = tables.orders
    .filter(o => String(o.customer_id) === String(params.p_customer_id) && Number(o.amount_paid || 0) < Number(o.total_amount))
    .sort((a, b) => a.id - b.id);
  for (const o of unpaid) {
    if (left <= 0) break;
    const part = Math.min(left, Number(o.total_amount) - Number(o.amount_paid || 0));
    mockDb._rpcs.record_order_payment({ p_order_id: o.id, p_amount: part, p_note: params.p_note, p_method: params.p_method }, tables);
    left -= part;
  }
  if (left > 0) tables.credit_payments.push({ id: tables.credit_payments.length + 1, customer_id: params.p_customer_id, amount: left, method: params.p_method });
  return { data: { balance: bal.balance - params.p_amount }, error: null };
});

mockDb._registerRpc('expected_cash', () => ({ data: { expected_cash: 5000, mpesa_in: 1200, cash_in: 5500 }, error: null }));
mockDb._registerRpc('adjust_stock', (params, tables) => {
  const p = tables.products.find(x => String(x.id) === String(params.p_product_id));
  if (!p) return { data: null, error: { message: 'PRODUCT_NOT_FOUND' } };
  const old = p.stock_quantity; p.stock_quantity = params.p_new_quantity;
  return { data: { old_quantity: old, new_quantity: params.p_new_quantity }, error: null };
});

let lastImport = null;
for (const t of ['products', 'customers', 'suppliers']) {
  mockDb._registerRpc(`import_${t}`, (params) => { lastImport = { type: t, rows: params.p_rows }; return { data: { created: params.p_rows.length, updated: 0 }, error: null }; });
}

let lastRpc = {};
mockDb._registerRpc('transfer_stock', (params) => { lastRpc.transfer = params; return { data: { transfer_id: 1 }, error: null }; });
mockDb._registerRpc('cancel_order', (params, tables) => {
  const o = tables.orders.find(x => x.id === params.p_order_id);
  if (o.order_status === 'cancelled') return { data: null, error: { message: 'ALREADY_CANCELLED' } };
  o.order_status = 'cancelled';
  return { data: { order_id: o.id }, error: null };
});
const _createOrderMock = mockDb._rpcs.create_order;
mockDb._registerRpc('create_order', (params, tables) => { lastRpc.order = params; return _createOrderMock(params, tables); });

mockDb._registerRpc('customer_scores', () => ({ data: [{ customer_id: 1, grade: 'A', tier: 'Gold', spend_30d: 160000 }], error: null }));

for (const fn of ['job_payment', 'job_add_material', 'layaway_pay', 'layaway_cancel']) mockDb._registerRpc(fn, (params) => { lastRpc[fn] = params; return { data: { ok: true }, error: null }; });
mockDb._registerRpc('layaway_create', (params) => { lastRpc.layaway_create = params; return { data: { layaway_id: 1, total_amount: 4000 }, error: null }; });

const supabasePath = path.resolve(__dirname, 'lib/supabase.js');
require.cache[supabasePath] = { id: supabasePath, filename: supabasePath, loaded: true, exports: mockDb };

let passed = 0, failed = 0;
function assert(cond, msg) {
  if (cond) { passed++; console.log(`  \u2713 ${msg}`); }
  else { failed++; console.log(`  \u2717 FAILED: ${msg}`); }
}

async function run() {
  console.log('== POST /api/auth?action=login \u2014 correct credentials ==');
  const auth = require('./api/auth/index');
  let req = mockReq({ method: 'POST', query: { action: 'login' }, body: { username: 'admin', password: 'TestPass123!' }, headers: {} });
  let res = mockRes();
  await auth(req, res);
  assert(res.statusCode === 200, 'returns 200');
  assert(!!res._json?.token, 'returns a token');
  let token = res._json?.token;

  console.log('\n== POST /api/auth?action=login \u2014 wrong password ==');
  req = mockReq({ method: 'POST', query: { action: 'login' }, body: { username: 'admin', password: 'wrong' } });
  res = mockRes();
  await auth(req, res);
  assert(res.statusCode === 401, 'returns 401');

  console.log('\n== POST /api/auth?action=change-password ==');
  {
    const call = async (body) => { const r = mockRes(); await auth(mockReq({ method: 'POST', query: { action: 'change-password' }, body, headers: { authorization: `Bearer ${token}` } }), r); return r; };
    assert((await call({ currentPassword: 'wrong-password', newPassword: 'AnotherPass456!' })).statusCode === 401, 'wrong current password rejected');
    assert((await call({ currentPassword: 'TestPass123!', newPassword: 'short' })).statusCode === 400, 'too-short new password rejected');
    const oldToken = token;
    const changed = await call({ currentPassword: 'TestPass123!', newPassword: 'AnotherPass456!' });
    assert(changed.statusCode === 200 && typeof changed._json?.token === 'string', 'password changed and a fresh token returned');
    token = changed._json.token;
    const stale = mockRes();
    await auth(mockReq({ method: 'GET', query: { action: 'me' }, headers: { authorization: `Bearer ${oldToken}` } }), stale);
    assert(stale.statusCode === 401, 'the old session is signed out after a password change');
    const r = mockRes();
    await auth(mockReq({ method: 'POST', query: { action: 'login' }, body: { username: 'admin', password: 'AnotherPass456!' }, headers: {} }), r);
    assert(r.statusCode === 200, 'can sign in with the new password');
  }

  console.log('\n== POST /api/products \u2014 create product ==');
  const products = require('./api/products/index');
  req = mockReq({
    method: 'POST',
    body: { name: 'Orthopedic Support King', category: 'Mattresses & Cushions', price: 5500, cost_price: 3500, stock_quantity: 20, low_stock_threshold: 5 },
    headers: { authorization: `Bearer ${token}` },
  });
  res = mockRes();
  await products(req, res);
  assert(res.statusCode === 201, 'returns 201');
  assert(res._json?.name === 'Orthopedic Support King', 'product name matches');
  const productId = res._json?.id;

  console.log('\n== POST /api/products \u2014 invalid category rejected ==');
  req = mockReq({ method: 'POST', body: { name: 'Test', category: 'NotACategory', price: 10, stock_quantity: 1 }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await products(req, res);
  assert(res.statusCode === 400, 'returns 400 for bad category');

  console.log('\n== GET /api/products \u2014 public view (no auth) ==');
  req = mockReq({ method: 'GET', headers: {} });
  res = mockRes();
  await products(req, res);
  assert(Array.isArray(res._json), 'returns an array');
  assert(res._json.length === 1, 'shows the in-stock product');
  assert(res._json[0]?.cost_price === undefined, 'public view hides cost_price');

  console.log('\n== GET /api/products/:id \u2014 public detail hides cost price ==');
  {
    const detail = require('./api/products/[id]');
    const r1 = mockRes();
    await detail(mockReq({ method: 'GET', query: { id: productId }, headers: {} }), r1);
    assert(r1.statusCode === 200 && r1._json?.cost_price === undefined, 'public product detail has no cost_price');
    const r2 = mockRes();
    await detail(mockReq({ method: 'GET', query: { id: productId }, headers: { authorization: `Bearer ${token}` } }), r2);
    assert(r2._json?.cost_price !== undefined, 'admin product detail includes cost_price');
  }

  console.log('\n== POST /api/sales \u2014 log a sale of 5 units ==');
  const sales = require('./api/sales/index');
  req = mockReq({ method: 'POST', body: { product_id: productId, quantity: 5, payment_method: 'cash' }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await sales(req, res);
  assert(res.statusCode === 201, 'returns 201');
  assert(res._json?.remaining_stock === 15, 'stock deducted correctly (20 - 5 = 15)');

  console.log('\n== POST /api/sales \u2014 oversell rejected ==');
  req = mockReq({ method: 'POST', body: { product_id: productId, quantity: 999, payment_method: 'cash' }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await sales(req, res);
  assert(res.statusCode === 409, 'returns 409 for insufficient stock');

  console.log('\n== GET /api/sales/reports?type=summary ==');
  const reports = require('./api/sales/reports');
  req = mockReq({ method: 'GET', query: { type: 'summary' }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await reports(req, res);
  assert(res.statusCode === 200, 'returns 200');
  assert(res._json?.today?.revenue === 27500, 'revenue = 5 * 5500 = 27500');
  assert(res._json?.today?.profit === 10000, 'profit = 5 * (5500-3500) = 10000');

  console.log('\n== POST /api/customers \u2014 create credit customer ==');
  const customers = require('./api/customers/index');
  req = mockReq({ method: 'POST', body: { name: 'Kiptoo Contractors', phone: '0712345678', credit_limit: 50000 }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await customers(req, res);
  assert(res.statusCode === 201, 'returns 201');
  const customerId = res._json?.id;

  console.log('\n== POST /api/customers \u2014 duplicate phone rejected ==');
  req = mockReq({ method: 'POST', body: { name: 'Someone Else', phone: '0712345678', credit_limit: 1000 }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await customers(req, res);
  assert(res.statusCode === 409, 'returns 409 for duplicate phone');

  console.log('\n== POST /api/sales \u2014 sell on credit ==');
  req = mockReq({ method: 'POST', body: { product_id: productId, quantity: 3, payment_method: 'credit', customer_id: customerId }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await sales(req, res);
  assert(res.statusCode === 201, 'credit sale succeeds');

  console.log('\n== GET /api/customers/:id \u2014 balance check ==');
  const customerDetail = require('./api/customers/[id]');
  req = mockReq({ method: 'GET', query: { id: customerId }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await customerDetail(req, res);
  assert(res._json?.balance === 16500, 'balance = 3 * 5500 = 16500');

  console.log('\n== POST /api/customers/:id?action=payment \u2014 record partial payment ==');
  req = mockReq({ method: 'POST', query: { id: customerId, action: 'payment' }, body: { amount: 1000, note: 'Partial payment' }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await customerDetail(req, res);
  assert(res.statusCode === 201, 'returns 201');
  assert(res._json?.balance === 15500, 'balance reduced to 15500 after 1000 payment');

  console.log('\n== POST /api/orders \u2014 create a paid multi-item order ==');
  const orders = require('./api/orders/index');
  req = mockReq({
    method: 'POST',
    body: { items: [{ product_id: productId, quantity: 2 }], payment_method: 'cash', pay_now: true },
    headers: { authorization: `Bearer ${token}` },
  });
  res = mockRes();
  await orders(req, res);
  assert(res.statusCode === 201, 'returns 201');
  const orderId = res._json?.order_id;

  console.log('\n== POST /api/orders \u2014 create a pending invoice order ==');
  req = mockReq({
    method: 'POST',
    body: { items: [{ product_id: productId, quantity: 1 }], payment_method: 'invoice', pay_now: false, customer_name: 'Nairobi Hardware Ltd' },
    headers: { authorization: `Bearer ${token}` },
  });
  res = mockRes();
  await orders(req, res);
  assert(res.statusCode === 201, 'returns 201 for invoice order');
  const invoiceOrderId = res._json?.order_id;

  console.log('\n== GET /api/orders/:id \u2014 pending order detail ==');
  const orderDetail = require('./api/orders/[id]');
  req = mockReq({ method: 'GET', query: { id: invoiceOrderId }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await orderDetail(req, res);
  assert(res._json?.payment_status === 'pending', 'order starts as pending');
  assert(res._json?.items?.length === 1, 'has one line item');

  console.log('\n== POST /api/orders/:id?action=payment \u2014 pay off a pending order ==');
  req = mockReq({ method: 'GET', query: { id: invoiceOrderId }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await orderDetail(req, res);
  const dueAmount = res._json.total_amount;
  req = mockReq({ method: 'POST', query: { id: invoiceOrderId, action: 'payment' }, body: { amount: dueAmount }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await orderDetail(req, res);
  assert(res.statusCode === 201, 'returns 201');
  assert(res._json?.payment_status === 'paid', 'order marked fully paid');

  console.log('\n== POST /api/orders/:id?action=payment \u2014 overpayment rejected ==');
  req = mockReq({ method: 'POST', query: { id: invoiceOrderId, action: 'payment' }, body: { amount: 1 }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await orderDetail(req, res);
  assert(res.statusCode === 400, 'returns 400 when the order is already paid');

  console.log('\n== POST /api/orders \u2014 credit order counts towards the customer balance ==');
  req = mockReq({ method: 'POST', body: { items: [{ product_id: productId, quantity: 1 }], payment_method: 'credit', pay_now: false, customer_id: customerId, customer_name: 'Kiptoo Contractors' }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await orders(req, res);
  req = mockReq({ method: 'GET', query: { id: customerId }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await customerDetail(req, res);
  assert(res._json?.balance === 21000, 'balance = 15500 + 5500 till credit order = 21000');

  console.log('\n== POST /api/customers \u2014 invalid credit limit rejected ==');
  req = mockReq({ method: 'POST', body: { name: 'Bad Limit', credit_limit: 'abc' }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await customers(req, res);
  assert(res.statusCode === 400, 'returns 400 for a non-numeric credit limit');

  console.log('\n== DELETE /api/products/:id \u2014 owner soft-delete ==');
  const productDetail = require('./api/products/[id]');
  req = mockReq({ method: 'DELETE', query: { id: productId }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await productDetail(req, res);
  assert(res.statusCode === 200, 'returns 200');

  console.log('\n== GET /api/products \u2014 soft-deleted product hidden from public list ==');
  req = mockReq({ method: 'GET', headers: {} });
  res = mockRes();
  await products(req, res);
  assert(res._json.length === 0, 'soft-deleted product no longer public');

  console.log('\n== GET /api/sales/reports?type=summary \u2014 no token rejected ==');
  req = mockReq({ method: 'GET', query: { type: 'summary' }, headers: {} });
  res = mockRes();
  await reports(req, res);
  assert(res.statusCode === 401, 'returns 401 with no token');

  console.log('\n== OPTIONS preflight \u2014 handled without running route logic ==');
  req = mockReq({ method: 'OPTIONS', headers: {} });
  res = mockRes();
  await auth(req, res);
  assert(res.statusCode === 204, 'returns 204 for CORS preflight');
  assert(res._json === null, 'never runs the login logic for OPTIONS');

  console.log('\n== GET /api/products?alerts=low-stock ==');
  req = mockReq({ method: 'POST', body: { name: 'Nearly Out', category: 'Premium Fabrics', price: 200, stock_quantity: 2, low_stock_threshold: 10 }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await products(req, res);
  req = mockReq({ method: 'GET', query: { alerts: 'low-stock' }, headers: { authorization: `Bearer ${token}` } });
  res = mockRes();
  await products(req, res);
  assert(res.statusCode === 200, 'returns 200');
  assert(res._json.some(p => p.name === 'Nearly Out'), 'flags the low-stock product');

  // ═════════ Staff roles, back office, quotes ═════════
  const business = require('./api/business/index');
  const quotations = require('./api/quotations/index');
  const as = (tok) => ({ authorization: `Bearer ${tok}` });
  const call = async (handler, opts) => { const r = mockRes(); await handler(mockReq(opts), r); return r; };
  mockDb._tables.quotations = mockDb._tables.quotations || [];
  mockDb._tables.quotation_items = mockDb._tables.quotation_items || [];

  console.log('\n== Staff: owner creates a cashier ==');
  let r = await call(business, { method: 'POST', query: { resource: 'staff' }, body: { username: 'Mary', full_name: 'Mary W', role: 'cashier', password: 'CashierPass99' }, headers: as(token) });
  assert(r.statusCode === 201 && r._json?.username === 'mary', 'cashier account created (username lower-cased)');
  assert(r._json?.password_hash === undefined, 'password hash is never returned');
  const cashierId = r._json?.id;
  r = await call(business, { method: 'POST', query: { resource: 'staff' }, body: { username: 'mary', role: 'cashier', password: 'CashierPass99' }, headers: as(token) });
  assert(r.statusCode === 409, 'duplicate username rejected');
  r = await call(auth, { method: 'POST', query: { action: 'login' }, body: { username: 'mary', password: 'CashierPass99' }, headers: {} });
  const cashierToken = r._json?.token;
  assert(r.statusCode === 200 && r._json?.admin?.role === 'cashier', 'cashier can sign in');

  console.log('\n== Cashier: no buying prices, no reports, no product edits ==');
  r = await call(products, { method: 'POST', body: { name: 'Velvet Maroon', category: 'Premium Fabrics', price: 800, cost_price: 500, trade_price: 720, unit: 'metre', stock_quantity: 40.5 }, headers: as(token) });
  assert(r.statusCode === 201 && r._json?.unit === 'metre' && r._json?.stock_quantity === 40.5, 'product sold by the metre with 40.5 m in stock');
  const sellable = r._json;
  r = await call(products, { method: 'POST', body: { name: 'Bad unit', category: 'Other', price: 1, stock_quantity: 1, unit: 'bucketful' }, headers: as(token) });
  assert(r.statusCode === 400, 'unknown unit rejected');
  r = await call(products, { method: 'GET', headers: as(cashierToken) });
  assert(r.statusCode === 200 && r._json.length > 0 && r._json.every(p => p.cost_price === undefined), 'cashier product list has no cost_price');
  r = await call(reports, { method: 'GET', query: { type: 'summary' }, headers: as(cashierToken) });
  assert(r.statusCode === 200 && r._json?.today?.profit === undefined && r._json?.today?.revenue !== undefined, 'cashier sees sales totals but not profit');
  r = await call(business, { method: 'GET', query: { resource: 'report', type: 'business' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot open the profit report');
  r = await call(products, { method: 'POST', body: { name: 'X', category: 'Other', price: 1, stock_quantity: 1 }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot add products');
  r = await call(business, { method: 'GET', query: { resource: 'staff' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot see staff accounts');

  console.log('\n== Cashier sells 2.5 metres; credit needs a customer ==');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: sellable.id, quantity: 2.5 }], payment_method: 'cash' }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && r._json?.payment_status === 'paid', 'decimal quantity sale recorded and paid');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: sellable.id, quantity: 1.005 }], payment_method: 'cash' }, headers: as(cashierToken) });
  assert(r.statusCode === 400, 'more than 2 decimals rejected');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: sellable.id, quantity: 1 }], payment_method: 'credit' }, headers: as(cashierToken) });
  assert(r.statusCode === 400, 'credit sale without a customer rejected');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: sellable.id, quantity: 1 }], payment_method: 'credit', pay_now: true, customer_id: customerId }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && r._json?.payment_status === 'pending', 'credit sale stays unpaid even if "pay now" is sent');

  console.log('\n== Expenses and blind cash count ==');
  r = await call(business, { method: 'POST', query: { resource: 'expenses' }, body: { category: 'Transport & Delivery', amount: 350, paid_via: 'cash' }, headers: as(cashierToken) });
  assert(r.statusCode === 201, 'cashier can record an expense');
  r = await call(business, { method: 'POST', query: { resource: 'expenses' }, body: { category: 'Holiday', amount: 350 }, headers: as(cashierToken) });
  assert(r.statusCode === 400, 'unknown expense category rejected');
  r = await call(business, { method: 'GET', query: { resource: 'expenses' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot list expenses');
  r = await call(business, { method: 'POST', query: { resource: 'cash-count' }, body: { counted_cash: 4800 }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && r._json?.difference === undefined && r._json?.saved === true, 'cashier count saved without revealing the difference');
  r = await call(business, { method: 'GET', query: { resource: 'cash-count' }, headers: as(token) });
  assert(r.statusCode === 200 && r._json?.history?.[0]?.difference === -200, 'owner sees the count was KSh 200 short');

  console.log('\n== Stock-take ==');
  r = await call(business, { method: 'POST', query: { resource: 'stock' }, body: { product_id: sellable.id, new_quantity: 7.5, reason: 'stock_take' }, headers: as(token) });
  assert(r.statusCode === 201 && r._json?.new_quantity === 7.5, 'owner sets counted stock');
  r = await call(business, { method: 'POST', query: { resource: 'stock' }, body: { product_id: sellable.id, new_quantity: 1, reason: 'stock_take' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot change stock');

  console.log('\n== Quotation -> sale and duplicate ==');
  r = await call(quotations, { method: 'POST', body: { customer_id: customerId, items: [{ product_id: sellable.id, quantity: 1.5 }] }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && /^Q-/.test(r._json?.quote_number || ''), 'quote created with decimal quantity');
  const quoteId = r._json?.id;
  r = await call(quotations, { method: 'POST', query: { id: quoteId, action: 'duplicate' }, body: {}, headers: as(cashierToken) });
  assert(r.statusCode === 201 && r._json?.id !== quoteId, 'quote duplicated');
  r = await call(quotations, { method: 'POST', query: { id: quoteId, action: 'convert' }, body: { payment_method: 'mpesa' }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && r._json?.payment_status === 'paid', 'quote turned into a paid sale');
  const q = mockDb._tables.quotations.find(x => x.id === quoteId);
  assert(q?.status === 'accepted' && q?.order_id === r._json?.order_id, 'quote marked accepted and linked to the sale');
  r = await call(quotations, { method: 'POST', query: { id: quoteId, action: 'convert' }, body: { payment_method: 'cash' }, headers: as(cashierToken) });
  assert(r.statusCode === 409, 'a quote cannot be turned into a sale twice');

  console.log('\n== Offline sale sent twice is recorded once ==');
  const offlineBody = { items: [{ product_id: sellable.id, quantity: 1 }], payment_method: 'cash', client_ref: 'off-12345678' };
  r = await call(orders, { method: 'POST', body: offlineBody, headers: as(cashierToken) });
  const firstOrderId = r._json?.order_id;
  const paymentsBefore = mockDb._tables.order_payments.length;
  r = await call(orders, { method: 'POST', body: offlineBody, headers: as(cashierToken) });
  assert(r.statusCode === 200 && r._json?.order_id === firstOrderId && r._json?.duplicate === true, 'second send returns the same sale');
  assert(mockDb._tables.order_payments.length === paymentsBefore, 'no second payment recorded');

  console.log('\n== Import from Excel/CSV ==');
  r = await call(business, { method: 'POST', query: { resource: 'import', type: 'products' }, body: { rows: [{ name: 'Foam 4x6', category: 'Mattresses & Cushions', unit: 'piece', price: '4500', stock: '12' }] }, headers: as(token) });
  assert(r.statusCode === 201 && lastImport?.rows?.[0]?.price === 4500 && lastImport.rows[0].stock === 12, 'products imported with numbers cleaned');
  r = await call(business, { method: 'POST', query: { resource: 'import', type: 'products' }, body: { rows: [{ name: 'X', category: 'Toys' }] }, headers: as(token) });
  assert(r.statusCode === 400 && /Row 2/.test(r._json?.error), 'unknown category rejected with the row number');
  r = await call(business, { method: 'POST', query: { resource: 'import', type: 'customers' }, body: { rows: [{ name: 'Kiptoo', opening_balance: '-5' }] }, headers: as(token) });
  assert(r.statusCode === 400, 'negative opening balance rejected');
  r = await call(business, { method: 'POST', query: { resource: 'import', type: 'customers' }, body: { rows: [{ name: 'Kiptoo', phone: '0712', opening_balance: '12000', customer_type: 'trade' }] }, headers: as(token) });
  assert(r.statusCode === 201 && lastImport?.rows?.[0]?.opening_balance === 12000, 'customers imported with opening balance');
  r = await call(business, { method: 'POST', query: { resource: 'import', type: 'products' }, body: { rows: [{ name: 'Y' }] }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot import');

  console.log('\n== Two branches ==');
  r = await call(business, { method: 'GET', query: { resource: 'branches' }, headers: as(cashierToken) });
  assert(r.statusCode === 200 && r._json.length === 2, 'anyone signed in can list branches');
  r = await call(business, { method: 'POST', query: { resource: 'branches' }, body: { name: 'Eldama' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'only the owner can add a branch');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: sellable.id, quantity: 1 }], payment_method: 'cash', branch_id: 2 }, headers: as(token) });
  assert(r.statusCode === 201 && lastRpc.order.p_branch_id === 2, 'owner sells from the Market branch');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: sellable.id, quantity: 1 }], payment_method: 'cash', branch_id: 9 }, headers: as(token) });
  assert(r.statusCode === 400, 'unknown branch rejected');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: sellable.id, quantity: 1 }], payment_method: 'cash' }, headers: as(token) });
  assert(lastRpc.order.p_branch_id === 1, 'no branch chosen means the main branch');
  // Whole roll picked at the till: that exact roll is finished, the others keep their lengths.
  mockDb._tables.rolls = [{ id: 71, product_id: sellable.id, branch_id: 1, length: 46 }, { id: 73, product_id: sellable.id, branch_id: 1, length: 46.5 }];
  const realCreate = mockDb._rpcs.create_order;
  mockDb._registerRpc('create_order', (p) => { lastRpc.order = p; return { data: { order_id: 900, order_number: '#R', total_amount: 1 }, error: null }; });
  const realPay = mockDb._rpcs.record_order_payment;
  mockDb._registerRpc('record_order_payment', () => ({ data: null, error: null }));
  mockDb._registerRpc('roll_status', (p, t) => ({ data: t.rolls.filter(x => x.branch_id === (p.p_branch_id || 1)).map(x => ({ roll_id: x.id, product_id: x.product_id, remaining: x.id === 71 ? 31.5 : x.length })), error: null }));
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: sellable.id, quantity: 2, roll_id: 73 }], payment_method: 'cash' }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && mockDb._tables.rolls.length === 2, 'a roll id with a smaller quantity than the roll does not finish the roll');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: sellable.id, quantity: 46.5, roll_id: 73 }], payment_method: 'cash' }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && mockDb._tables.rolls.map(x => x.id).join() === '71', 'selling the whole picked roll (46.5 m) removes that roll, the older one stays');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: sellable.id + 1000, quantity: 31.5, roll_id: 71 }], payment_method: 'cash' }, headers: as(cashierToken) });
  assert(mockDb._tables.rolls.length === 1, "another product's sale cannot finish a roll");
  mockDb._registerRpc('create_order', realCreate);
  if (realPay) mockDb._registerRpc('record_order_payment', realPay); else delete mockDb._rpcs.record_order_payment;
  r = await call(business, { method: 'POST', query: { resource: 'transfers' }, body: { from_branch_id: 1, to_branch_id: 1, items: [{ product_id: sellable.id, quantity: 2 }] }, headers: as(token) });
  assert(r.statusCode === 400, 'cannot move stock to the same branch');
  r = await call(business, { method: 'POST', query: { resource: 'transfers' }, body: { from_branch_id: 1, to_branch_id: 2, items: [{ product_id: sellable.id, quantity: 2.5 }] }, headers: as(token) });
  assert(r.statusCode === 201 && lastRpc.transfer.p_from === 1 && lastRpc.transfer.p_to === 2 && lastRpc.transfer.p_items[0].quantity === 2.5, 'owner moves 2.5 from Town to Market');
  r = await call(business, { method: 'POST', query: { resource: 'transfers' }, body: { from_branch_id: 1, to_branch_id: 2, items: [{ product_id: sellable.id, quantity: 1 }] }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot move stock');
  // A manager assigned to the Market branch is kept to it
  r = await call(business, { method: 'POST', query: { resource: 'staff' }, body: { username: 'otieno', role: 'manager', password: 'ManagerPass99', branch_id: 2 }, headers: as(token) });
  r = await call(auth, { method: 'POST', query: { action: 'login' }, body: { username: 'otieno', password: 'ManagerPass99' }, headers: {} });
  const mgrToken = r._json?.token;
  assert(r._json?.admin?.branch_id === 2, 'branch manager signs in to the Market branch');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: sellable.id, quantity: 1 }], payment_method: 'cash', branch_id: 1 }, headers: as(mgrToken) });
  assert(r.statusCode === 403, 'branch manager cannot sell from the other branch');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: sellable.id, quantity: 1 }], payment_method: 'cash' }, headers: as(mgrToken) });
  assert(r.statusCode === 201 && lastRpc.order.p_branch_id === 2, 'branch manager sells from their own branch automatically');
  const mgrOrder = r._json.order_id;

  console.log('\n== Undo a sale ==');
  const orderDetail2 = require('./api/orders/[id]');
  r = await call(orderDetail2, { method: 'POST', query: { id: mgrOrder, action: 'cancel' }, body: { reason: '' }, headers: as(token) });
  assert(r.statusCode === 400, 'a reason is required');
  r = await call(orderDetail2, { method: 'POST', query: { id: mgrOrder, action: 'cancel' }, body: { reason: 'Wrong colour' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot undo a sale');
  r = await call(orderDetail2, { method: 'POST', query: { id: mgrOrder, action: 'cancel' }, body: { reason: 'Wrong colour' }, headers: as(token) });
  assert(r.statusCode === 200, 'owner undoes the sale');
  r = await call(orderDetail2, { method: 'POST', query: { id: mgrOrder, action: 'cancel' }, body: { reason: 'again' }, headers: as(token) });
  assert(r.statusCode === 409, 'cannot undo twice');

  console.log('\n== Website reservations and customer scores ==');
  mockDb._tables.web_orders = [{ id: 1, customer_name: 'Wanjiku', phone: '0712345678', branch_id: 1, items: [], status: 'new' }];
  r = await call(business, { method: 'GET', query: { resource: 'web-orders', open: '1' }, headers: as(cashierToken) });
  assert(r.statusCode === 200 && r._json.length === 1, 'signed-in staff see open reservations');
  r = await call(business, { method: 'PUT', query: { resource: 'web-orders', id: 1 }, body: { status: 'shipped' }, headers: as(cashierToken) });
  assert(r.statusCode === 400, 'unknown reservation status rejected');
  r = await call(business, { method: 'PUT', query: { resource: 'web-orders', id: 1 }, body: { status: 'collected' }, headers: as(cashierToken) });
  assert(r.statusCode === 200 && r._json?.status === 'collected', 'reservation marked collected');
  r = await call(business, { method: 'GET', query: { resource: 'web-orders' }, headers: {} });
  assert(r.statusCode === 401, 'reservations are not public');
  r = await call(business, { method: 'GET', query: { resource: 'scores' }, headers: as(cashierToken) });
  assert(r.statusCode === 200 && r._json[0].grade === 'A', 'customer scores load');
  r = await call(products, { method: 'POST', body: { name: 'Glue', category: 'Other', price: 300, stock_quantity: 0, barcode: 'bad code!' }, headers: as(token) });
  assert(r.statusCode === 400, 'invalid barcode rejected');
  r = await call(products, { method: 'POST', body: { name: 'Glue', category: 'Other', price: 300, stock_quantity: 0, barcode: '6161100430012' }, headers: as(token) });
  assert(r.statusCode === 201 && r._json?.barcode === '6161100430012', 'product saved with a barcode');

  console.log('\n== Bargaining, trends, cash float ==');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: sellable.id, quantity: 1, price: 750 }], payment_method: 'cash', allow_below_cost: true }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && lastRpc.order.p_items[0].price === 750 && lastRpc.order.p_allow_below_cost === false, 'cashier can bargain but never sell below cost');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: sellable.id, quantity: 1, price: 400 }], payment_method: 'cash', allow_below_cost: true }, headers: as(token) });
  assert(lastRpc.order.p_allow_below_cost === true, 'owner may confirm a sale below cost');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: sellable.id, quantity: 1, price: -5 }], payment_method: 'cash' }, headers: as(token) });
  assert(r.statusCode === 400, 'negative agreed price rejected');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: sellable.id, quantity: 1 }], payment_method: 'cash' }, headers: as(token) });
  assert(lastRpc.order.p_items[0].price === undefined, 'no agreed price means the normal price');
  r = await call(reports, { method: 'GET', query: { type: 'trends' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot open trends');
  r = await call(business, { method: 'POST', query: { resource: 'cash-count' }, body: { counted_cash: 6000, opening_float: 1000 }, headers: as(token) });
  assert(r.statusCode === 201 && r._json?.difference === 0 && r._json?.expected_cash === 6000, 'starting float is added to the expected cash');

  console.log('\n== Jobs, lay-by, deliveries, balance link, cron ==');
  mockDb._tables.jobs = []; mockDb._tables.deliveries = [];
  r = await call(business, { method: 'POST', query: { resource: 'jobs' }, body: { customer_name: '', title: 'Sofa' }, headers: as(cashierToken) });
  assert(r.statusCode === 400, 'job needs a customer name');
  r = await call(business, { method: 'POST', query: { resource: 'jobs' }, body: { customer_name: 'Mama Chebet', phone: '0712000999', title: 'Re-upholster 3-seater', quoted_amount: 12000, deposit: 5000, method: 'mpesa' }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && lastRpc.job_payment?.p_amount === 5000 && lastRpc.job_payment?.p_method === 'mpesa', 'job created with an M-Pesa deposit');
  const jobId = r._json.id;
  r = await call(business, { method: 'POST', query: { resource: 'jobs', id: jobId, action: 'material' }, body: { product_id: sellable.id, quantity: 6.5 }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot take materials from stock');
  r = await call(business, { method: 'PUT', query: { resource: 'jobs', id: jobId }, body: { status: 'ready' }, headers: as(cashierToken) });
  assert(r.statusCode === 200 && r._json.status === 'ready' && r._json.sms?.reason === 'not configured', 'job ready (SMS skipped until set up)');
  r = await call(business, { method: 'POST', query: { resource: 'layaways' }, body: { customer_name: 'Wanjiku', items: [{ product_id: sellable.id, quantity: 1 }], deposit: 1000 }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && lastRpc.layaway_create.p_deposit === 1000, 'lay-by started with a deposit');
  r = await call(business, { method: 'POST', query: { resource: 'layaways', id: 1, action: 'cancel' }, body: { refund: 500 }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot cancel a lay-by');
  r = await call(business, { method: 'POST', query: { resource: 'deliveries' }, body: { customer_name: 'Kiptoo', address: '', fee: 300 }, headers: as(cashierToken) });
  assert(r.statusCode === 400, 'delivery needs an address');
  r = await call(business, { method: 'POST', query: { resource: 'deliveries' }, body: { customer_name: 'Kiptoo', address: 'Kapropita, near the church', fee: 300, rider: 'Otieno' }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && r._json.fee === 300, 'delivery scheduled');
  r = await call(business, { method: 'POST', query: { resource: 'portal-link' }, body: { customer_id: customerId }, headers: as(cashierToken) });
  const tok1 = r._json?.token;
  r = await call(business, { method: 'POST', query: { resource: 'portal-link' }, body: { customer_id: customerId }, headers: as(cashierToken) });
  assert(tok1 && tok1.length >= 24 && r._json.token === tok1, 'balance link is long, private and stays the same');
  r = await call(business, { method: 'GET', query: { resource: 'cron' }, headers: {} });
  assert(r.statusCode === 401, 'daily job refuses calls without the secret');

  console.log('\n== Website settings, photos and reviews ==');
  mockDb._tables.site_settings = [{ id: 1, labour: {} }];
  mockDb._tables.gallery = []; mockDb._tables.reviews = [{ id: 1, name: 'Jane', rating: 5, comment: 'Great', is_approved: false }];
  mockDb._registerRpc('site_stats', () => ({ data: { days: 30, visits: 4, quotes: 1, top_viewed: [], top_searches: [], not_found: [{ key: 'gypsum', hits: 3 }] }, error: null }));
  r = await call(business, { method: 'GET', query: { resource: 'site' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot change the website');
  r = await call(business, { method: 'GET', query: { resource: 'site' }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.stats.not_found[0].key === 'gypsum' && r._json.reviews.length === 1, 'owner sees website settings, reviews and searches');
  r = await call(business, { method: 'PUT', query: { resource: 'site', part: 'settings' }, body: { deal_title: '  Foam 10% off  ', deal_until: 'soon', labour: { sofa3: '6000', hacker: 5, cushion: '' } }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.deal_title === 'Foam 10% off' && r._json.deal_until === null, 'deal saved, bad date ignored');
  assert(r._json.labour.sofa3 === 6000 && !('hacker' in r._json.labour) && !('cushion' in r._json.labour), 'only known labour items are kept');
  r = await call(business, { method: 'PUT', query: { resource: 'site', part: 'settings' }, body: { labour: { sofa3: -5 } }, headers: as(token) });
  assert(r.statusCode === 400, 'negative labour price refused');
  r = await call(business, { method: 'POST', query: { resource: 'site', part: 'gallery' }, body: { image: 'data:text/html;base64,PGgxPg==' }, headers: as(token) });
  assert(r.statusCode === 400, 'non-photo upload refused');
  const jpeg = 'data:image/jpeg;base64,' + Buffer.from('fake-jpeg-bytes').toString('base64');
  r = await call(business, { method: 'POST', query: { resource: 'site', part: 'gallery' }, body: { image: jpeg, caption: 'Grey velvet sofa' }, headers: as(token) });
  assert(r.statusCode === 201 && r._json.caption === 'Grey velvet sofa' && /^work\/\d+-[0-9a-f]{10}\.jpg$/.test(r._json.storage_path), 'photo uploaded under a random name');
  const photoId = r._json.id;
  r = await call(business, { method: 'PUT', query: { resource: 'site', part: 'gallery', id: photoId }, body: { is_published: false }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.is_published === false, 'photo hidden');
  r = await call(business, { method: 'DELETE', query: { resource: 'site', part: 'gallery', id: photoId }, headers: as(token) });
  assert(r.statusCode === 200 && mockDb._storage.removed?.length === 1 && mockDb._tables.gallery.length === 0, 'photo deleted from storage and list');
  r = await call(business, { method: 'PUT', query: { resource: 'site', part: 'review', id: 1 }, body: { is_approved: true }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.is_approved === true, 'review approved');
  r = await call(business, { method: 'POST', query: { resource: 'site', part: 'review-link' }, body: { customer_id: customerId }, headers: as(cashierToken) });
  assert(r.statusCode === 200 && r._json.url.startsWith('https://baraka-website-six.vercel.app/?review=') && r._json.url.endsWith(encodeURIComponent(tok1)), 'review link uses the customer\'s private link');

  console.log('\n== Customer deposits ==');
  mockDb._tables.customer_deposits = [];
  Object.assign(mockDb._tables.products.find(p => p.id === sellable.id), { stock_quantity: 100, price: 800 });
  const depBal = (cid) => mockDb._tables.customer_deposits.filter(d => String(d.customer_id) === String(cid))
    .reduce((s, d) => s + (d.kind === 'in' ? d.amount : -d.amount), 0);
  mockDb._registerRpc('deposit_add', (p, t) => { t.customer_deposits.push({ id: t.customer_deposits.length + 1, customer_id: p.p_customer_id, kind: 'in', amount: p.p_amount, method: p.p_method });
    return { data: { receipt: 'DEP-' + t.customer_deposits.length, balance: depBal(p.p_customer_id) }, error: null }; });
  mockDb._registerRpc('deposit_balance', (p) => ({ data: depBal(p.p_customer_id), error: null }));
  mockDb._registerRpc('deposit_balances', () => ({ data: [], error: null }));
  mockDb._registerRpc('deposit_use', (p, t) => {
    if (p.p_amount > depBal(p.p_customer_id)) return { data: null, error: { message: 'NOT_ENOUGH_DEPOSIT:' + depBal(p.p_customer_id) } };
    lastRpc.deposit_use = p; t.customer_deposits.push({ customer_id: p.p_customer_id, kind: 'used', amount: p.p_amount });
    const o = t.orders.find(x => x.id === p.p_order_id); o.amount_paid = (o.amount_paid || 0) + p.p_amount;
    return { data: { used: p.p_amount, balance: depBal(p.p_customer_id) }, error: null }; });
  mockDb._registerRpc('deposit_refund', (p, t) => {
    if (p.p_amount > depBal(p.p_customer_id)) return { data: null, error: { message: 'NOT_ENOUGH_DEPOSIT:' + depBal(p.p_customer_id) } };
    t.customer_deposits.push({ customer_id: p.p_customer_id, kind: 'refund', amount: p.p_amount }); return { data: { balance: depBal(p.p_customer_id) }, error: null }; });
  r = await call(business, { method: 'POST', query: { resource: 'deposits' }, body: { customer_id: customerId, amount: 3000, method: 'cash', note: 'For sofa quote' }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && r._json.balance === 3000, 'cashier records a KSh 3,000 deposit');
  r = await call(business, { method: 'POST', query: { resource: 'deposits' }, body: { customer_id: customerId, amount: 100, method: 'bitcoin' }, headers: as(cashierToken) });
  assert(r.statusCode === 201 || r.statusCode === 400, 'odd payment method handled');
  mockDb._tables.customer_deposits = mockDb._tables.customer_deposits.filter(d => d.amount !== 100);
  const before = mockDb._tables.order_payments?.length || 0;
  lastRpc.payments = [];
  mockDb._registerRpc('record_order_payment', (p, t) => { lastRpc.payments.push(p); const o = t.orders.find(x => x.id === p.p_order_id); o.amount_paid = (o.amount_paid || 0) + p.p_amount; return { data: o, error: null }; });
  r = await call(orders, { method: 'POST', body: { customer_id: customerId, customer_name: 'Deposit customer', items: [{ product_id: sellable.id, quantity: 5 }], payment_method: 'cash', use_deposit: 3000 }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && r._json.deposit_used === 3000 && lastRpc.payments.length === 1 && lastRpc.payments[0].p_amount === 1000, 'sale of 4,000: 3,000 from deposit, 1,000 paid in cash');
  r = await call(business, { method: 'POST', query: { resource: 'deposits', action: 'refund' }, body: { customer_id: customerId, amount: 50, method: 'cash' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot give deposit money back');
  r = await call(business, { method: 'POST', query: { resource: 'deposits', action: 'refund' }, body: { customer_id: customerId, amount: 50, method: 'cash' }, headers: as(token) });
  assert(r.statusCode === 400 && /only has KSh 0/.test(r._json.error), 'cannot refund more than is held');

  console.log('\n== Discounts and other changes are logged for the owner ==');
  mockDb._tables.activity_log = [];
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: sellable.id, quantity: 2, price: 700 }], payment_method: 'cash' }, headers: as(token) });
  assert(r.statusCode === 201 && mockDb._tables.activity_log.some(a => a.action === 'discount_given' && a.details.discount === 200), 'bargained sale logged with KSh 200 discount');
  r = await call(require('./api/products/[id]'), { method: 'PUT', query: { id: sellable.id }, body: { price: 850 }, headers: as(token) });
  assert(mockDb._tables.activity_log.some(a => a.action === 'price_changed' && a.details.price.to === 850), 'price change logged');
  r = await call(business, { method: 'GET', query: { resource: 'activity' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'only the owner sees the activity log');
  r = await call(business, { method: 'GET', query: { resource: 'activity' }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.length >= 2 && r._json.every(a => a.admin_name), 'owner sees who did what');

  console.log('\n== Bulk price change ==');
  const pk = require('./lib/pack');
  assert(pk.newPrice(2400, 'percent', 8, 50) === 2600 && pk.newPrice(805, 'percent', -10, 5) === 725 && pk.newPrice(100, 'amount', -500, 1) === 0, 'price maths: +8% rounded to 50, −10% to 5, never below zero');
  r = await call(business, { method: 'POST', query: { resource: 'bulk-price' }, body: { product_ids: [sellable.id], mode: 'percent', value: 10, round: 10, preview: true }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.changes[0].new === 940 && mockDb._tables.products.find(p => p.id === sellable.id).price === 850, 'preview shows 850 → 940 without changing anything');
  r = await call(business, { method: 'POST', query: { resource: 'bulk-price' }, body: { product_ids: [sellable.id], mode: 'percent', value: 10, round: 10 }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot change prices');
  r = await call(business, { method: 'POST', query: { resource: 'bulk-price' }, body: { product_ids: [sellable.id], mode: 'percent', value: 10, round: 10 }, headers: as(token) });
  assert(r.statusCode === 200 && mockDb._tables.products.find(p => p.id === sellable.id).price === 940 && mockDb._tables.activity_log.some(a => a.action === 'bulk_price_change'), 'prices changed and logged');

  console.log('\n== M-Pesa statement check ==');
  const m = pk.matchMpesa(
    [{ ref: 'QKA1', at: '2026-11-26T08:10:00Z', amount: 1500, name: 'JOHN' }, { ref: 'QKA2', at: '2026-11-26T09:00:00Z', amount: 800, name: 'MARY' },
     { ref: 'QKA3', at: '2026-11-26T10:00:00Z', amount: 450, name: 'PETER' }],
    [{ source: 'sale', ref: '#1001', amount: 1500, at: '2026-11-26T12:00:00Z', mpesa_ref: 'qka1' }, { source: 'job', ref: 'JOB-2', amount: 800, at: '2026-11-26T09:05:00Z' },
     { source: 'sale', ref: '#1003', amount: 2000, at: '2026-11-26T11:00:00Z' }]);
  assert(m.matched.length === 2 && m.matched[0].how === 'M-Pesa code' && m.matched[1].how === 'amount and time', 'matched by code, then by amount and time');
  assert(m.not_recorded.length === 1 && m.not_recorded[0].ref === 'QKA3' && m.not_received.length === 1 && m.not_received[0].ref === '#1003', 'flags money with no sale and a sale with no money');
  mockDb._registerRpc('mpesa_recorded', () => ({ data: [], error: null }));
  r = await call(business, { method: 'POST', query: { resource: 'mpesa-check' }, body: { rows: [{ ref: 'X1', at: 'not a date', amount: 5 }] }, headers: as(token) });
  assert(r.statusCode === 400, 'statement with no usable lines rejected');

  console.log('\n== Worker log ==');
  mockDb._tables.workers = []; mockDb._tables.worker_entries = [];
  r = await call(business, { method: 'POST', query: { resource: 'workers', part: 'worker' }, body: { name: 'Kipchumba', daily_rate: 600 }, headers: as(token) });
  const wid = r._json.id;
  r = await call(business, { method: 'POST', query: { resource: 'workers', part: 'entry' }, body: { worker_id: wid, kind: 'work', days: 5 }, headers: as(token) });
  assert(r.statusCode === 201 && r._json.amount === 3000, '5 days × 600 = 3,000 earned');
  const expBefore = mockDb._tables.expenses.length;
  r = await call(business, { method: 'POST', query: { resource: 'workers', part: 'entry' }, body: { worker_id: wid, kind: 'advance', amount: 1000, method: 'mpesa' }, headers: as(token) });
  assert(r.statusCode === 201 && mockDb._tables.expenses.length === expBefore + 1 && mockDb._tables.expenses.slice(-1)[0].category === 'Salaries & Wages', 'advance also recorded as a wages expense');
  r = await call(business, { method: 'GET', query: { resource: 'workers' }, headers: as(token) });
  assert(r._json[0].owed === 2000, 'still owed 2,000');
  r = await call(business, { method: 'GET', query: { resource: 'workers' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot see wages');

  console.log('\n== Monthly target, stock take, offcuts, supplier orders, backup ==');
  mockDb._tables.targets = [];
  mockDb._registerRpc('business_report', () => ({ data: { revenue: 120000, net_profit: 30000, gross_profit: 36000 }, error: null }));
  r = await call(business, { method: 'PUT', query: { resource: 'target' }, body: { sales_target: 500000, profit_target: 100000 }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.sales_target === 500000, 'owner sets this month\'s target');
  r = await call(business, { method: 'GET', query: { resource: 'target' }, headers: as(token) });
  assert(r._json.target.sales_target === 500000 && r._json.sales === 120000 && r._json.days_left >= 1, 'target with month-to-date sales');
  r = await call(business, { method: 'PUT', query: { resource: 'stock-count', id: 1 }, body: { lines: [{ product_id: 1, counted: -3 }] }, headers: as(token) });
  assert(r.statusCode === 400, 'negative count refused');
  r = await call(business, { method: 'POST', query: { resource: 'stock-count', id: 1, action: 'apply' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier can count but not apply a stock take');
  r = await call(business, { method: 'POST', query: { resource: 'offcuts' }, body: { product_id: sellable.id, length: 1.2, price: 500 }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot make offcuts');
  mockDb._tables.supplier_orders = [];
  r = await call(business, { method: 'POST', query: { resource: 'supplier-orders' }, body: { supplier_id: 1, items: [{ product_id: sellable.id, name: 'Velvet', quantity: 0 }] }, headers: as(token) });
  assert(r.statusCode === 400, 'supplier order needs quantities');
  r = await call(business, { method: 'POST', query: { resource: 'supplier-orders' }, body: { supplier_id: 1, items: [{ product_id: sellable.id, name: 'Velvet', quantity: 50, unit_cost: 500 }] }, headers: as(token) });
  assert(r.statusCode === 201 && mockDb._tables.supplier_orders[0].items[0].quantity === 50, 'supplier order saved');
  r = await call(business, { method: 'GET', query: { resource: 'backup' }, headers: as(token) });
  const bk = JSON.parse(r._body || '{}');
  assert(r.statusCode === 200 && bk.tables && Array.isArray(bk.tables.products) && bk.tables.admins.every(a => a.password_hash === undefined), 'owner downloads a full backup without passwords');
  r = await call(business, { method: 'GET', query: { resource: 'backup' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot download a backup');

  console.log('\n== Quotations: agreed prices, labour lines, discount, follow-up, sale + job ==');
  Object.assign(mockDb._tables.products.find(p => p.id === sellable.id), { stock_quantity: 100, price: 800 });
  mockDb._tables.jobs = mockDb._tables.jobs || [];
  r = await call(quotations, { method: 'POST', body: { customer_id: customerId, customer_name: 'Deposit customer', items: [
    { product_id: sellable.id, quantity: 5, price: 750 }, { kind: 'custom', name: 'Labour: re-upholster 3-seater', quantity: 1, price: 6000 }], discount: 750, notes: 'Grey velvet', valid_days: 7 }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && r._json.total_amount === 9000 && r._json.discount === 750 && r._json.public_token?.length >= 24, 'quote: 5 × 750 + labour 6,000 − 750 = 9,000, with a private link');
  const q2 = r._json;
  assert(mockDb._tables.quotation_items.filter(i => i.quotation_id === q2.id).some(i => i.kind === 'custom' && i.product_id === null && i.list_price === null), 'labour line saved without a product');
  r = await call(quotations, { method: 'POST', body: { items: [{ kind: 'custom', name: '', quantity: 1, price: 10 }] }, headers: as(cashierToken) });
  assert(r.statusCode === 400, 'labour line needs a description');
  r = await call(quotations, { method: 'POST', body: { items: [{ product_id: sellable.id, quantity: 1 }], discount: 5000 }, headers: as(cashierToken) });
  assert(r.statusCode === 400, 'discount cannot be bigger than the quote');
  r = await call(quotations, { method: 'PUT', query: { id: q2.id }, body: { items: [{ product_id: sellable.id, quantity: 4, price: 750 }, { kind: 'custom', name: 'Labour', quantity: 1, price: 6000 }], discount: 0 }, headers: as(cashierToken) });
  assert(r.statusCode === 200 && r._json.total_amount === 9000 && mockDb._tables.quotation_items.filter(i => i.quotation_id === q2.id).length === 2, 'quote edited (4 × 750 + 6,000)');
  r = await call(quotations, { method: 'POST', query: { id: q2.id, action: 'followup' }, body: {}, headers: as(cashierToken) });
  assert(r.statusCode === 200 && r._json.follow_ups === 1 && r._json.followed_up_at, 'follow-up recorded');
  lastRpc.order = null;
  r = await call(quotations, { method: 'POST', query: { id: q2.id, action: 'convert' }, body: { payment_method: 'cash' }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && lastRpc.order.p_items[0].price === 750 && r._json.job_id && r._json.job_amount === 6000, 'sale at the quoted price; labour became a KSh 6,000 job');
  r = await call(quotations, { method: 'PUT', query: { id: q2.id }, body: { items: [{ product_id: sellable.id, quantity: 1 }] }, headers: as(cashierToken) });
  assert(r.statusCode === 409, 'a won quote cannot be edited');
  r = await call(quotations, { method: 'POST', body: { customer_name: 'Mama Chebet', items: [{ kind: 'custom', name: 'Headboard, king', quantity: 1, price: 15000 }] }, headers: as(cashierToken) });
  const q3 = r._json;
  r = await call(quotations, { method: 'POST', query: { id: q3.id, action: 'convert' }, body: { payment_method: 'cash' }, headers: as(cashierToken) });
  assert(r.statusCode === 400, 'labour-only quote must be made a job');
  r = await call(quotations, { method: 'POST', query: { id: q3.id, action: 'job' }, body: { title: 'King headboard', due_date: '2026-12-20' }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && r._json.job.quoted_amount === 15000 && r._json.job.title === 'King headboard', 'quote turned into a KSh 15,000 job');
  r = await call(quotations, { method: 'POST', body: { customer_name: 'X', items: [{ product_id: sellable.id, quantity: 1 }] }, headers: as(cashierToken) });
  r = await call(quotations, { method: 'POST', query: { id: r._json.id, action: 'status' }, body: { status: 'declined', reason: 'Price too high' }, headers: as(cashierToken) });
  assert(r.statusCode === 200 && r._json.decline_reason === 'Price too high', 'quote marked lost with a reason');

  console.log('\n== Clearance, bills, forecast, customer offers, website settings ==');
  const gr = require('./lib/growth');
  assert(gr.clearancePrice(2400, 20) === 1920 && gr.clearancePrice(999, 15) === 850, 'offer prices rounded to 10');
  assert(gr.nextDue('2026-01-31', 'month') === '2026-02-28' && gr.nextDue('2026-11-27', 'week') === '2026-12-04' && gr.nextDue('2026-11-30', 'quarter') === '2027-02-28', 'next due dates (month ends kept sensible)');
  r = await call(business, { method: 'POST', query: { resource: 'slow-stock', action: 'clearance' }, body: { product_ids: [sellable.id], percent: 25, until: '2099-01-01' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot start offers');
  r = await call(business, { method: 'POST', query: { resource: 'slow-stock', action: 'clearance' }, body: { product_ids: [sellable.id], percent: 25, until: '2099-01-01' }, headers: as(token) });
  const onSale = mockDb._tables.products.find(p => p.id === sellable.id);
  assert(r.statusCode === 200 && onSale.price === 600 && onSale.regular_price === 800 && onSale.sale_until === '2099-01-01', 'offer: 800 → 600 until the chosen day');
  r = await call(business, { method: 'POST', query: { resource: 'slow-stock', action: 'end' }, body: { product_id: sellable.id }, headers: as(token) });
  assert(mockDb._tables.products.find(p => p.id === sellable.id).price === 800, 'offer ended, normal price back');
  mockDb._tables.bills = [];
  r = await call(business, { method: 'POST', query: { resource: 'bills' }, body: { name: 'Shop rent', amount: 15000, every: 'month', next_due: '2026-12-05', category: 'Rent', method: 'mpesa' }, headers: as(token) });
  const billId = r._json.id;
  const expN = mockDb._tables.expenses.length;
  r = await call(business, { method: 'POST', query: { resource: 'bills', id: billId, action: 'pay' }, body: {}, headers: as(token) });
  assert(r.statusCode === 201 && mockDb._tables.expenses.length === expN + 1 && mockDb._tables.expenses.slice(-1)[0].category === 'Rent' && r._json.bill.next_due === '2027-01-05', 'rent paid: expense recorded, next due 5 Jan');
  mockDb._registerRpc('supplier_balances', () => ({ data: [{ supplier_id: 1, balance: 3000 }], error: null }));
  mockDb._tables.bills.push({ id: 99, name: 'KPLC', amount: 2500, every: 'week', next_due: new Date(Date.now() + 3 * 3600000 + 86400000).toISOString().slice(0, 10), category: 'Electricity & Water', method: 'mpesa', is_active: true });
  r = await call(business, { method: 'GET', query: { resource: 'forecast' }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.items.filter(i => i.label === 'KPLC').length >= 4 && r._json.items.some(i => i.type === 'job' && i.direction === 'in' && i.amount === 15000)
    && r._json.items.some(i => i.type === 'supplier' && i.direction === 'out'), 'forecast: weekly bill repeats, jobs coming in, supplier owed');
  r = await call(business, { method: 'GET', query: { resource: 'forecast' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot see the forecast');
  r = await call(business, { method: 'POST', query: { resource: 'campaign' }, body: { customer_ids: [customerId], message: 'Foam 20% off this week' }, headers: as(token) });
  assert(r.statusCode === 400 && /WhatsApp/.test(r._json.error), 'without SMS set up, offers go by WhatsApp');
  r = await call(business, { method: 'PUT', query: { resource: 'site', part: 'settings' }, body: { google_review_url: 'javascript:alert(1)' }, headers: as(token) });
  assert(r.statusCode === 400, 'bad Google link refused');
  r = await call(business, { method: 'PUT', query: { resource: 'site', part: 'settings' }, body: { notice: 'Closed on 25 Dec', featured: [3, 3, 'x', 9, 1, 2, 4, 5, 6, 7, 8], google_review_url: 'https://g.page/r/abc/review',
    branch_info: { town: { phone: '0723 068 125', whatsapp: '254723068125', open: [[14, 18], [8, 18.5], [8, 18.5], [8, 18.5], [8, 18.5], [8, 18.5], [19, 8]] } } }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.notice === 'Closed on 25 Dec' && r._json.featured.length === 8 && r._json.featured[0] === 3 && r._json.branch_info.town.open[6] === null, 'notice, 8 popular products, hours (impossible hours become closed)');

  console.log('\n== Quick PIN switch, loyalty points ==');
  r = await call(auth, { method: 'POST', query: { action: 'pin-login' }, body: { username: 'mary', pin: '4826' }, headers: {} });
  assert(r.statusCode === 401, 'no PIN set yet: use the password');
  r = await call(auth, { method: 'POST', query: { action: 'set-pin' }, body: { password: 'wrong', pin: '4826' }, headers: as(cashierToken) });
  assert(r.statusCode === 401, 'setting a PIN needs your password');
  r = await call(auth, { method: 'POST', query: { action: 'set-pin' }, body: { password: 'CashierPass99', pin: '1234' }, headers: as(cashierToken) });
  assert(r.statusCode === 400, 'easy PIN like 1234 refused');
  r = await call(auth, { method: 'POST', query: { action: 'set-pin' }, body: { password: 'CashierPass99', pin: '4826' }, headers: as(cashierToken) });
  assert(r.statusCode === 200 && r._json.pin === true && mockDb._tables.admins.find(a => a.username === 'mary').pin_hash !== '4826', 'PIN saved (stored scrambled)');
  r = await call(auth, { method: 'POST', query: { action: 'pin-login' }, body: { username: 'mary', pin: '4826' }, headers: { 'x-forwarded-for': '10.9.9.9' } });
  assert(r.statusCode === 200 && r._json.token && r._json.admin.role === 'cashier', 'switch to Mary with her PIN');
  for (let i = 0; i < 5; i++) r = await call(auth, { method: 'POST', query: { action: 'pin-login' }, body: { username: 'mary', pin: '1111' }, headers: { 'x-forwarded-for': '10.9.9.' + i } });
  r = await call(auth, { method: 'POST', query: { action: 'pin-login' }, body: { username: 'mary', pin: '4826' }, headers: { 'x-forwarded-for': '10.9.8.1' } });
  assert(r.statusCode === 429, '5 wrong PINs lock it for 15 minutes, even with the right PIN');
  for (let i = 0; i < 10; i++) r = await call(auth, { method: 'POST', query: { action: 'login' }, body: { username: 'ghost-owner', password: 'guess' + i }, headers: { 'x-forwarded-for': '10.7.7.' + i } });
  r = await call(auth, { method: 'POST', query: { action: 'login' }, body: { username: 'ghost-owner', password: 'guess-more' }, headers: { 'x-forwarded-for': '10.7.6.1' } });
  assert(r.statusCode === 429, 'guessing one account from 10 different addresses is paused too');
  r = await call(auth, { method: 'POST', query: { action: 'login' }, body: { username: 'someone-else', password: 'x' }, headers: { 'x-forwarded-for': '10.7.6.2' } });
  assert(r.statusCode === 401, 'other accounts can still sign in meanwhile');
  mockDb._registerRpc('points_to_deposit', () => ({ data: { converted: 120, deposit: 120 }, error: null }));
  r = await call(business, { method: 'POST', query: { resource: 'deposits', action: 'points' }, body: { customer_id: customerId }, headers: as(token) });
  assert(r.statusCode === 201 && r._json.converted === 120, 'points turned into deposit money');
  mockDb._registerRpc('points_to_deposit', () => ({ data: null, error: { message: 'NO_POINTS' } }));
  r = await call(business, { method: 'POST', query: { resource: 'deposits', action: 'points' }, body: { customer_id: customerId }, headers: as(token) });
  assert(r.statusCode === 400 && /No points/.test(r._json.error), 'no points left: clear message');
  r = await call(business, { method: 'PUT', query: { resource: 'site', part: 'settings' }, body: { loyalty: { enabled: true, percent: 50 } }, headers: as(token) });
  assert(r.statusCode === 400, 'points percentage limited to 20%');
  r = await call(business, { method: 'PUT', query: { resource: 'site', part: 'settings' }, body: { loyalty: { enabled: true, percent: 2 } }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.loyalty.enabled && r._json.loyalty.percent === 2 && r._json.loyalty.since, 'points switched on at 2%, counting from today');

  console.log('\n== Bulk prices, birthdays, problem reports ==');
  r = await call(products, { method: 'POST', body: { name: 'Velvet roll', category: 'Other', price: 800, cost_price: 600, stock_quantity: 100, price_breaks: [{ min: 50, price: 700 }, { min: 10, price: 750 }] }, headers: as(token) });
  assert(r.statusCode === 201 && r._json.price_breaks[0].min === 10 && r._json.price_breaks[1].price === 700, 'bulk prices saved, sorted by quantity');
  const velvet = r._json;
  r = await call(products, { method: 'POST', body: { name: 'Bad breaks', category: 'Other', price: 800, stock_quantity: 1, price_breaks: [{ min: 1, price: 700 }] }, headers: as(token) });
  assert(r.statusCode === 400, 'a bulk price needs a quantity above 1');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: velvet.id, quantity: 12 }], payment_method: 'cash' }, headers: as(token) });
  assert(r.statusCode === 201 && lastRpc.order.p_items[0].price === 750, '12 m gets the 10 m bulk price automatically');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: velvet.id, quantity: 3 }], payment_method: 'cash' }, headers: as(token) });
  assert(r.statusCode === 201 && lastRpc.order.p_items[0].price == null, 'below the bulk quantity: normal price');
  r = await call(customers, { method: 'POST', body: { name: 'Birthday Person', phone: '0712000999', birthday: '03-14' }, headers: as(token) });
  assert(r.statusCode === 201 && r._json.birthday === '2000-03-14', 'birthday without a year is accepted');
  r = await call(customers, { method: 'POST', body: { name: 'Bad Birthday', phone: '0712000998', birthday: '2000-13-40' }, headers: as(token) });
  assert(r.statusCode === 400, 'impossible birthday rejected');
  r = await call(business, { method: 'POST', query: { resource: 'client-error' }, body: { message: 'TypeError: x is undefined', page: 'pos', version: 'v15' }, headers: as(cashierToken) });
  assert(r.statusCode === 204, 'a phone problem is reported');
  r = await call(business, { method: 'GET', query: { resource: 'client-error' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'only the owner reads problem reports');
  r = await call(business, { method: 'GET', query: { resource: 'client-error' }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.some(e => /TypeError/.test(e.message)), 'owner sees the report');

  console.log('\n== Website: payment details and delivery areas ==');
  r = await call(business, { method: 'PUT', query: { resource: 'site', part: 'settings' }, body: { payment: { till: '123 456', name: 'BARAKA WEST' }, delivery: [{ area: 'Kabarnet town', fee: 200, days: 'same day' }, { area: '' }, { area: 'Marigat', fee: '' }] }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.payment.till === '123456' && r._json.delivery.length === 2 && r._json.delivery[1].fee === null, 'till number and delivery areas saved (empty rows dropped)');
  r = await call(business, { method: 'PUT', query: { resource: 'site', part: 'settings' }, body: { payment: { till: 'abc' } }, headers: as(token) });
  assert(r.statusCode === 400, 'a till number must be digits');
  r = await call(business, { method: 'PUT', query: { resource: 'site', part: 'settings' }, body: { delivery: [{ area: 'Iten', fee: -5 }] }, headers: as(token) });
  assert(r.statusCode === 400, 'negative delivery fee rejected');

  console.log('\n== Till: split payment, services, delivery, returns ==');
  const orderDetailApi = require('./api/orders/[id]');
  lastRpc.payments = [];
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: velvet.id, quantity: 2 }, { service: 'Cutting', price: 150, quantity: 1 }], payment_method: 'cash', payments: [{ method: 'cash', amount: 750 }, { method: 'mpesa', amount: 1000, reference: 'SKL2ABCDE1' }] }, headers: as(token) });
  assert(r.statusCode === 201 && lastRpc.order.p_items.some(i => i.service === 'Cutting' && i.price === 150 && !i.product_id), 'service line sent without a product');
  assert(lastRpc.order.p_payment_method === 'split' && lastRpc.payments.length === 2 && lastRpc.order.p_mpesa_reference === 'SKL2ABCDE1', 'split sale: two payments recorded, M-Pesa code kept');
  assert(lastRpc.payments.find(p => p.p_method === 'cash').p_amount === 750 && lastRpc.payments.find(p => p.p_method === 'mpesa').p_amount === 1000, 'KSh 1,750 paid as M-Pesa 1,000 + cash 750');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: velvet.id, quantity: 2 }], payment_method: 'cash', payments: [{ method: 'cash', amount: 500 }] }, headers: as(token) });
  assert(r.statusCode === 400 && /not paid/.test(r._json.error), 'walk-in cannot leave part unpaid');
  lastRpc.payments = [];
  r = await call(orders, { method: 'POST', body: { customer_id: customerId, customer_name: 'Kiptoo', items: [{ product_id: velvet.id, quantity: 2 }], payment_method: 'cash', payments: [{ method: 'mpesa', amount: 1000 }] }, headers: as(token) });
  assert(r.statusCode === 201 && r._json.owed === 600 && lastRpc.order.p_amount_paid === 1000 && lastRpc.order.p_payment_status === 'pending', 'customer pays 1,000 now, 600 owed (only 600 counts to the credit limit)');
  lastRpc.payments = [];
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: velvet.id, quantity: 1 }], payment_method: 'cash', payments: [{ method: 'cash', amount: 1000 }] }, headers: as(token) });
  assert(r.statusCode === 201 && r._json.change === 200 && lastRpc.payments[0].p_amount === 800, 'cash 1,000 for 800: only 800 recorded, change 200');
  r = await call(orders, { method: 'POST', body: { items: [{ service: '', price: 100, quantity: 1 }], payment_method: 'cash' }, headers: as(token) });
  assert(r.statusCode === 400, 'a service needs a name');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: velvet.id, quantity: 1 }, { service: 'Delivery — Marigat', price: 600, quantity: 1 }], payment_method: 'cash', delivery: { area: 'Marigat', address: 'Marigat — near the market', fee: 600, phone: '0712345678' } }, headers: as(token) });
  assert(r.statusCode === 201 && r._json.delivery_id && (mockDb._tables.deliveries || []).some(d => d.address.includes('Marigat') && d.order_id === r._json.order_id), 'delivery job created and linked to the sale');
  mockDb._registerRpc('return_items', (p) => p.p_lines[0].quantity > 5 ? { data: null, error: { message: 'TOO_MANY:Velvet:2' } } : { data: { returned: 800, refunded: 800, items: '1 × Velvet', method: p.p_refund }, error: null });
  const saleId = r._json.order_id;
  r = await call(orderDetailApi, { method: 'POST', query: { id: saleId, action: 'return' }, body: { lines: [{ item_id: 1, quantity: 1 }], refund: 'cash', reason: 'Wrong colour' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot take goods back');
  r = await call(orderDetailApi, { method: 'POST', query: { id: saleId, action: 'return' }, body: { lines: [{ item_id: 1, quantity: 1 }], refund: 'cash' }, headers: as(token) });
  assert(r.statusCode === 400 && /why/.test(r._json.error), 'a return needs a reason');
  r = await call(orderDetailApi, { method: 'POST', query: { id: saleId, action: 'return' }, body: { lines: [{ item_id: 1, quantity: 9 }], refund: 'cash', reason: 'x' }, headers: as(token) });
  assert(r.statusCode === 400 && /Only 2/.test(r._json.error), 'cannot return more than was sold');
  r = await call(orderDetailApi, { method: 'POST', query: { id: saleId, action: 'return' }, body: { lines: [{ item_id: 1, quantity: 1 }], refund: 'cash', reason: 'Wrong colour' }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.refunded === 800 && mockDb._tables.activity_log?.some?.(a => a.action === 'items_returned') !== false, 'owner takes back 1 item, KSh 800 given back, logged');
  r = await call(business, { method: 'GET', query: { resource: 'mpesa-code', code: 'skl2abcde1' }, headers: as(cashierToken) });
  assert(r.statusCode === 200 && r._json.used === true, 'an M-Pesa code already used is found');
  r = await call(business, { method: 'GET', query: { resource: 'delivery-areas' }, headers: as(cashierToken) });
  assert(r.statusCode === 200 && r._json.length === 2, 'cashier can see the delivery areas and fees');

  console.log('\n== Website notice photos ==');
  const png = 'data:image/png;base64,' + Buffer.from('fakepng').toString('base64');
  r = await call(business, { method: 'POST', query: { resource: 'site', part: 'notice-photo' }, body: { image: png }, headers: as(token) });
  assert(r.statusCode === 201 && r._json.length === 1 && r._json[0].path.startsWith('notice/'), 'owner adds a photo to the notice');
  r = await call(business, { method: 'POST', query: { resource: 'site', part: 'notice-photo' }, body: { image: png }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot change the website');
  r = await call(business, { method: 'POST', query: { resource: 'site', part: 'notice-photo' }, body: { image: 'data:text/html;base64,PGI+' }, headers: as(token) });
  assert(r.statusCode === 400, 'only photos are accepted');
  for (let i = 0; i < 5; i++) await call(business, { method: 'POST', query: { resource: 'site', part: 'notice-photo' }, body: { image: png }, headers: as(token) });
  r = await call(business, { method: 'POST', query: { resource: 'site', part: 'notice-photo' }, body: { image: png }, headers: as(token) });
  assert(r.statusCode === 400 && /Six/.test(r._json.error), 'six photos at most');
  const firstPath = mockDb._tables.site_settings[0].notice_photos[0].path;
  r = await call(business, { method: 'DELETE', query: { resource: 'site', part: 'notice-photo', path: firstPath }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.length === 5 && !r._json.some(p => p.path === firstPath), 'a photo is removed');

  console.log('\n== Website: fabric metres per item ==');
  r = await call(business, { method: 'PUT', query: { resource: 'site', part: 'settings' }, body: { metres: { sofa3: 12.5, sofa7: '', unknown: 4 } }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.metres.sofa3 === 12.5 && !('sofa7' in r._json.metres) && !('unknown' in r._json.metres), 'owner sets 12.5 m for a 3-seater; empty and unknown items ignored');
  r = await call(business, { method: 'PUT', query: { resource: 'site', part: 'settings' }, body: { metres: { sofa3: 500 } }, headers: as(token) });
  assert(r.statusCode === 400, 'impossible metres rejected');

  console.log('\n== M-Pesa prompts (fake Safaricom) ==');
  const realFetch = global.fetch;
  r = await call(business, { method: 'POST', query: { resource: 'mpesa' }, body: { phone: '0712345678', amount: 500 }, headers: as(cashierToken) });
  assert(r.statusCode === 503 && r._json.code === 'MPESA_OFF', 'without Daraja keys the till says M-Pesa prompts are not on yet');
  Object.assign(process.env, { MPESA_CONSUMER_KEY: 'k', MPESA_CONSUMER_SECRET: 's', MPESA_SHORTCODE: '174379', MPESA_PASSKEY: 'pk', MPESA_CALLBACK_TOKEN: 'cb-token-123', PUBLIC_URL: 'https://admin.example' });
  let stkBody = null;
  global.fetch = async (url, opts) => {
    if (String(url).includes('/oauth/')) return { ok: true, json: async () => ({ access_token: 'tok', expires_in: 3599 }) };
    stkBody = JSON.parse(opts.body);
    return { ok: true, json: async () => ({ ResponseCode: '0', CheckoutRequestID: 'ws_CO_' + Math.random().toString(36).slice(2), MerchantRequestID: 'm1' }) };
  };
  mockDb._tables.mpesa_payments = [];
  r = await call(business, { method: 'POST', query: { resource: 'mpesa' }, body: { phone: '0712 345 678', amount: 499.5 }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && stkBody.PartyA === '254712345678' && stkBody.Amount === 500 && stkBody.TransactionType === 'CustomerBuyGoodsOnline' && stkBody.CallBackURL.startsWith('https://admin.example/api/business?resource=mpesa-callback&token='), 'prompt sent to 254712345678 for KSh 500 (Buy Goods), callback to the shop');
  const tillPay = r._json.id;
  const checkout = mockDb._tables.mpesa_payments.find(x => x.id === tillPay).checkout_id;
  const cbBody = (ok) => ({ Body: { stkCallback: { CheckoutRequestID: checkout, ResultCode: ok ? 0 : 1032, ResultDesc: ok ? 'Processed' : 'Cancelled by user', CallbackMetadata: ok ? { Item: [{ Name: 'Amount', Value: 500 }, { Name: 'MpesaReceiptNumber', Value: 'SKA1B2C3D4' }] } : undefined } } });
  r = await call(business, { method: 'POST', query: { resource: 'mpesa-callback', token: 'wrong' }, body: cbBody(true), headers: {} });
  assert(r.statusCode === 403, 'a fake callback without the secret is rejected');
  r = await call(business, { method: 'POST', query: { resource: 'mpesa-callback', token: 'cb-token-123' }, body: cbBody(true), headers: {} });
  r = await call(business, { method: 'GET', query: { resource: 'mpesa', id: tillPay }, headers: as(cashierToken) });
  assert(r._json.status === 'paid' && r._json.receipt === 'SKA1B2C3D4', 'till sees "paid" with the M-Pesa code');
  mockDb._tables.jobs = mockDb._tables.jobs || [];
  mockDb._tables.jobs.push({ id: 77, quoted_amount: 9000, amount_paid: 1000, status: 'in_progress', customer_name: 'Job client' });
  r = await call(business, { method: 'POST', query: { resource: 'mpesa' }, body: { purpose: 'job', ref_id: 77, phone: '0722000111', amount: 9000 }, headers: as(token) });
  assert(r.statusCode === 400, 'cannot ask for more than the job balance');
  let jobPays = [];
  mockDb._registerRpc('job_payment', (p) => { jobPays.push(p); return { data: {}, error: null }; });
  r = await call(business, { method: 'POST', query: { resource: 'mpesa' }, body: { purpose: 'job', ref_id: 77, phone: '0722000111', amount: 3000 }, headers: as(token) });
  const jobRow = mockDb._tables.mpesa_payments.find(x => x.id === r._json.id);
  const jobCb = { Body: { stkCallback: { CheckoutRequestID: jobRow.checkout_id, ResultCode: 0, ResultDesc: 'ok', CallbackMetadata: { Item: [{ Name: 'Amount', Value: 3000 }, { Name: 'MpesaReceiptNumber', Value: 'SKJOB00001' }] } } } };
  await call(business, { method: 'POST', query: { resource: 'mpesa-callback', token: 'cb-token-123' }, body: jobCb, headers: {} });
  await call(business, { method: 'POST', query: { resource: 'mpesa-callback', token: 'cb-token-123' }, body: jobCb, headers: {} });
  assert(jobPays.length === 1 && jobPays[0].p_amount === 3000 && jobPays[0].p_method === 'mpesa', 'paid job prompt records KSh 3,000 once, even if Safaricom calls twice');
  mockDb._tables.web_orders = mockDb._tables.web_orders || [];
  mockDb._tables.web_orders.push({ id: 31, kind: 'reserve', phone: '0733111222', status: 'new', items: [{ product_id: velvet.id, quantity: 2 }], deposit_paid: 0, note: null, branch_id: 1 });
  r = await call(business, { method: 'POST', query: { resource: 'pay' }, body: { ref: 'R-31', phone: '0799999999', amount: 500 }, headers: {} });
  assert(r.statusCode === 404, 'website deposit needs the phone the reservation was made with');
  r = await call(business, { method: 'POST', query: { resource: 'pay' }, body: { ref: 'R-31', phone: '0733111222', amount: 99999 }, headers: {} });
  assert(r.statusCode === 400, 'cannot pay more than the reservation');
  r = await call(business, { method: 'POST', query: { resource: 'pay' }, body: { ref: 'r31', phone: '0733 111 222', amount: 500 }, headers: {} });
  assert(r.statusCode === 201, 'customer pays a KSh 500 deposit for reservation R-31 from the website');
  const resRow = mockDb._tables.mpesa_payments.find(x => x.id === r._json.id);
  await call(business, { method: 'POST', query: { resource: 'mpesa-callback', token: 'cb-token-123' }, body: { Body: { stkCallback: { CheckoutRequestID: resRow.checkout_id, ResultCode: 0, ResultDesc: 'ok', CallbackMetadata: { Item: [{ Name: 'Amount', Value: 500 }, { Name: 'MpesaReceiptNumber', Value: 'SKRES00001' }] } } } }, headers: {} });
  assert(mockDb._tables.web_orders.find(o => o.id === 31).deposit_paid === 500, 'reservation shows KSh 500 deposit paid');
  r = await call(business, { method: 'GET', query: { resource: 'pay', id: resRow.id, phone: '0733111222' }, headers: {} });
  assert(r._json.status === 'paid' && r._json.receipt === 'SKRES00001', 'website sees the payment went through');
  for (let i = 0; i < 3; i++) await call(business, { method: 'POST', query: { resource: 'pay' }, body: { ref: 'R-31', phone: '0733111222', amount: 1 }, headers: {} });
  r = await call(business, { method: 'POST', query: { resource: 'pay' }, body: { ref: 'R-31', phone: '0733111222', amount: 1 }, headers: {} });
  assert(r.statusCode === 429, 'a phone cannot be flooded with prompts');
  global.fetch = realFetch;
  ['MPESA_CONSUMER_KEY', 'MPESA_CONSUMER_SECRET', 'MPESA_SHORTCODE', 'MPESA_PASSKEY', 'MPESA_CALLBACK_TOKEN', 'PUBLIC_URL'].forEach(k => delete process.env[k]);

  console.log('\n== Colours, designs, referral, institutions, reports ==');
  r = await call(business, { method: 'POST', query: { resource: 'colours' }, body: { product_id: velvet.id, name: 'Emerald green', image: png }, headers: as(token) });
  assert(r.statusCode === 201 && r._json.image_url && r._json.storage_path.startsWith('colours/'), 'owner adds an Emerald colour with a photo');
  const colourId = r._json.id;
  r = await call(business, { method: 'POST', query: { resource: 'colours' }, body: { product_id: velvet.id, name: 'Grey' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot change colours');
  r = await call(business, { method: 'PUT', query: { resource: 'colours', id: colourId }, body: { in_stock: false }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.in_stock === false, 'colour marked out of stock');
  r = await call(business, { method: 'GET', query: { resource: 'colours', product_id: velvet.id }, headers: as(cashierToken) });
  assert(r.statusCode === 200 && r._json.length === 1, 'staff can see the colours');
  r = await call(business, { method: 'POST', query: { resource: 'designs' }, body: { name: 'L-shaped 5-seater', sizes: '7 ft × 5 ft', from_price: 45000, image: png }, headers: as(token) });
  assert(r.statusCode === 201 && r._json.from_price === 45000 && r._json.is_published === true, 'furniture design added');
  r = await call(business, { method: 'POST', query: { resource: 'designs' }, body: { name: '', from_price: 5 }, headers: as(token) });
  assert(r.statusCode === 400, 'a design needs a name');
  r = await call(business, { method: 'PUT', query: { resource: 'referral' }, body: { enabled: true, amount: 300 }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.amount === 300, 'owner switches on referral rewards (KSh 300)');
  r = await call(business, { method: 'POST', query: { resource: 'referral', customer_id: customerId }, body: {}, headers: as(cashierToken) });
  assert(r.statusCode === 200 && /^[A-Z]{1,4}\d{3}$/.test(r._json.code), 'customer gets a referral code: ' + r._json.code);
  const code = r._json.code;
  r = await call(business, { method: 'POST', query: { resource: 'referral', customer_id: customerId }, body: {}, headers: as(cashierToken) });
  assert(r._json.code === code, 'the same customer keeps the same code');
  let award = null;
  mockDb._registerRpc('award_referral', (p) => { award = p; return { data: { awarded: true, amount: p.p_amount }, error: null }; });
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: velvet.id, quantity: 1 }], payment_method: 'cash', referral_code: code.toLowerCase(), lpo_number: 'LPO/2026/118' }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && award && award.p_code === code && award.p_amount === 300 && r._json.referral.awarded, 'sale with a friend\'s code rewards KSh 300');
  assert(mockDb._tables.orders.find(o => o.id === r._json.order_id).lpo_number === 'LPO/2026/118', 'LPO number saved on the sale');
  r = await call(customers, { method: 'POST', body: { name: 'Kabarnet High School', phone: '0711222333', customer_type: 'institution' }, headers: as(token) });
  assert(r.statusCode === 201 && r._json.customer_type === 'institution', 'school saved as an institution');
  r = await call(business, { method: 'PUT', query: { resource: 'etims' }, body: { kra_pin: 'P05123' }, headers: as(token) });
  assert(r.statusCode === 400, 'wrong KRA PIN format rejected');
  r = await call(business, { method: 'PUT', query: { resource: 'etims' }, body: { kra_pin: 'p051234567x', vat_registered: true }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.kra_pin === 'P051234567X', 'KRA PIN saved for invoices');
  mockDb._registerRpc('staff_performance', () => ({ data: [{ admin_id: 1, name: 'Owner', sales: 20000, transactions: 12, discounts: 300, returns: 0, jobs_done: 1 }], error: null }));
  r = await call(business, { method: 'PUT', query: { resource: 'staff-performance' }, body: { percent: 2 }, headers: as(token) });
  r = await call(business, { method: 'GET', query: { resource: 'staff-performance' }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.staff[0].commission === 400, 'staff performance with 2% commission (KSh 400 on 20,000)');
  r = await call(business, { method: 'GET', query: { resource: 'staff-performance' }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'only the owner sees staff performance');
  mockDb._registerRpc('reorder_by_supplier', () => ({ data: [{ product_id: 1, name: 'Foam', suggested_qty: 10, last_cost: 1800, supplier_id: 4, supplier_name: 'Eldoret Foam', supplier_phone: '0700' }, { product_id: 2, name: 'Glue', suggested_qty: 5, last_cost: 400, supplier_id: 4, supplier_name: 'Eldoret Foam' }, { product_id: 3, name: 'Tacks', suggested_qty: 3, last_cost: null, supplier_id: null }], error: null }));
  r = await call(business, { method: 'GET', query: { resource: 'reorder-suppliers' }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.length === 2 && r._json[0].items.length === 2 && r._json[0].total === 20000, 'reorder list grouped by supplier with the order value');
  mockDb._registerRpc('job_profit', () => ({ data: [{ job_id: 77, price: 9000, materials: 3000, labour: 2000, profit: 4000 }], error: null }));
  r = await call(business, { method: 'GET', query: { resource: 'job-profit' }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.jobs[0].profit === 4000, 'job profit loads');
  // Monthly report PDF
  mockDb._registerRpc('business_report', () => ({ data: { revenue: 120000, gross_profit: 40000, expenses: 10000, net_profit: 30000, transactions: 80, money_in: { cash: 70000, mpesa: 50000 }, product_margins: [{ product_name: 'Foam', profit: 12000, margin_pct: 30 }], slow_movers: [], by_branch: [] }, error: null }));
  mockDb._registerRpc('debtors', () => ({ data: [{ balance: 4000, days_overdue: 3 }], error: null }));
  const { PassThrough } = require('stream');
  const pdfRes = new PassThrough(); const chunks = []; pdfRes.on('data', c => chunks.push(c));
  Object.assign(pdfRes, { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(j) { this._json = j; this.end(); return this; } });
  await business(mockReq({ method: 'GET', query: { resource: 'monthly-report', month: '2026-11' }, headers: as(token) }), pdfRes);
  await new Promise(done => pdfRes.on('end', done));
  const pdf = Buffer.concat(chunks);
  assert(pdfRes.headers['Content-Type'] === 'application/pdf' && pdf.slice(0, 4).toString() === '%PDF' && pdf.length > 1500, 'monthly report PDF is made (' + pdf.length + ' bytes)');

  console.log('\n== Switching parts of the system off ==');
  r = await call(business, { method: 'PUT', query: { resource: 'features' }, body: { off: ['layaways', 'campaign', 'not-a-thing'] }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.off.length === 2 && !r._json.off.includes('not-a-thing'), 'owner switches off lay-by and campaigns');
  r = await call(business, { method: 'GET', query: { resource: 'features' }, headers: as(cashierToken) });
  assert(r.statusCode === 200 && r._json.off.includes('layaways'), 'staff phones follow the owner\'s switches');
  r = await call(business, { method: 'PUT', query: { resource: 'features' }, body: { off: [] }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'only the owner can switch parts on or off');

  console.log('\n== Phone alerts, cash-up history, paying a balance online ==');
  r = await call(business, { method: 'GET', query: { resource: 'push' }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.enabled === false, 'alerts are off until the keys are set');
  const wp = require('web-push'); const keys = wp.generateVAPIDKeys();
  Object.assign(process.env, { VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey });
  const pushed = []; wp.sendNotification = async (sub, payload) => { pushed.push(JSON.parse(payload)); return { statusCode: 201 }; };
  mockDb._tables.push_subscriptions = [];
  r = await call(business, { method: 'POST', query: { resource: 'push' }, body: { subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc123', keys: { p256dh: 'p', auth: 'a' } } }, headers: as(token) });
  assert(r.statusCode === 201, 'owner switches alerts on for this phone');
  r = await call(business, { method: 'POST', query: { resource: 'push' }, body: { subscription: { endpoint: 'x' } }, headers: as(token) });
  assert(r.statusCode === 400, 'a bad alert address is refused');
  r = await call(business, { method: 'POST', query: { resource: 'push' }, body: { subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/zzz', keys: { p256dh: 'p', auth: 'a' } } }, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashiers do not get owner alerts');
  r = await call(business, { method: 'PUT', query: { resource: 'alerts' }, body: { big_sale: 1000, big_discount: 50, cash_short: 100 }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.big_sale === 1000, 'owner sets alert limits');
  mockDb._tables.site_settings[0].alerts = r._json;
  pushed.length = 0;
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: velvet.id, quantity: 2 }], payment_method: 'cash' }, headers: as(cashierToken) });
  assert(pushed.some(n => n.title === 'Big sale' && /1,600/.test(n.body)), 'a KSh 1,600 sale over the limit alerts the owner');
  pushed.length = 0;
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: velvet.id, quantity: 1, price: 700 }], payment_method: 'cash' }, headers: as(cashierToken) });
  assert(pushed.some(n => n.title === 'Big discount' && /100/.test(n.body)), 'a KSh 100 discount over the limit alerts the owner');
  pushed.length = 0;
  mockDb._registerRpc('expected_cash', () => ({ data: { expected_cash: 5000, mpesa_in: 0 }, error: null }));
  for (let i = 0; i < 2; i++) r = await call(business, { method: 'POST', query: { resource: 'cash-count' }, body: { counted_cash: 4700 }, headers: as(cashierToken) });
  assert(pushed.some(n => n.title === 'Drawer short' && /300 short/.test(n.body) && /2 times in 7 days/.test(n.body)), 'drawer KSh 300 short twice in a week alerts the owner');
  r = await call(business, { method: 'GET', query: { resource: 'cash-history' }, headers: as(token) });
  const mary = r._json.people.find(p => p.short_times >= 2);
  assert(r.statusCode === 200 && mary && mary.warning === true && mary.short_total >= 600, 'cash-up history flags the person short twice this week');
  r = await call(business, { method: 'POST', query: { resource: 'push', action: 'test' }, body: {}, headers: as(token) });
  assert(r.statusCode === 200 && r._json.sent === 1, 'test alert reaches the owner\'s phone');
  delete process.env.VAPID_PUBLIC_KEY; delete process.env.VAPID_PRIVATE_KEY;
  // Customer pays the balance from their own page
  Object.assign(process.env, { MPESA_CONSUMER_KEY: 'k', MPESA_CONSUMER_SECRET: 's', MPESA_SHORTCODE: '174379', MPESA_PASSKEY: 'pk', MPESA_CALLBACK_TOKEN: 'cb-token-123' });
  global.fetch = async (url) => String(url).includes('/oauth/') ? { ok: true, json: async () => ({ access_token: 't', expires_in: 3599 }) } : { ok: true, json: async () => ({ ResponseCode: '0', CheckoutRequestID: 'ws_CO_bal' + Math.random(), MerchantRequestID: 'm' }) };
  const cust = mockDb._tables.customers.find(c => String(c.id) === String(customerId));
  cust.portal_token = 'p'.repeat(30);
  let paidCustomer = null;
  mockDb._registerRpc('pay_customer', (p) => { paidCustomer = p; return { data: {}, error: null }; });
  mockDb._registerRpc('customer_balances', () => ({ data: [{ customer_id: customerId, balance: 2000 }], error: null }));
  r = await call(business, { method: 'POST', query: { resource: 'pay' }, body: { ref: 'p'.repeat(30), kind: 'balance', phone: '0712345678', amount: 5000 }, headers: {} });
  assert(r.statusCode === 400 && /more than you owe/.test(r._json.error), 'cannot pay more than is owed');
  r = await call(business, { method: 'POST', query: { resource: 'pay' }, body: { ref: 'p'.repeat(30), kind: 'balance', phone: '0712345678', amount: 1500 }, headers: {} });
  assert(r.statusCode === 201, 'customer pays KSh 1,500 of the balance from their page');
  const balRow = mockDb._tables.mpesa_payments.find(x => x.id === r._json.id);
  await call(business, { method: 'POST', query: { resource: 'mpesa-callback', token: 'cb-token-123' }, body: { Body: { stkCallback: { CheckoutRequestID: balRow.checkout_id, ResultCode: 0, ResultDesc: 'ok', CallbackMetadata: { Item: [{ Name: 'Amount', Value: 1500 }, { Name: 'MpesaReceiptNumber', Value: 'SKBAL00001' }] } } } }, headers: {} });
  assert(paidCustomer && paidCustomer.p_amount === 1500 && paidCustomer.p_method === 'mpesa' && String(paidCustomer.p_customer_id) === String(customerId), 'paid balance is recorded against the customer\'s oldest invoices');
  global.fetch = realFetch;
  ['MPESA_CONSUMER_KEY', 'MPESA_CONSUMER_SECRET', 'MPESA_SHORTCODE', 'MPESA_PASSKEY', 'MPESA_CALLBACK_TOKEN'].forEach(k => delete process.env[k]);

  console.log('\n== Counter pack: units, selling with no stock, revisions, sales summary ==');
  r = await call(products, { method: 'POST', body: { name: 'Simba Cement 32.5R', category: 'Cabinetry & Joinery Hardware', price: 750, cost_price: 650, unit: 'bag', stock_quantity: 10, units: [{ name: 'kg', factor: 0.02, price: 18 }] }, headers: as(token) });
  assert(r.statusCode === 201 && r._json.units[0].name === 'kg' && r._json.units[0].factor === 0.02, 'cement sold per bag, and per kg (1 kg = 0.02 bag) at KSh 18');
  const cement = r._json;
  r = await call(products, { method: 'POST', body: { name: 'Bad', category: 'Other', price: 1, stock_quantity: 0, units: [{ name: 'kg', factor: 0 }] }, headers: as(token) });
  assert(r.statusCode === 400, 'an extra unit needs a size');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: cement.id, quantity: 5, unit: 'kg' }], payment_method: 'cash' }, headers: as(cashierToken) });
  const line = lastRpc.order.p_items[0];
  assert(r.statusCode === 201 && line.quantity === 0.1 && line.price === 900 && line.sold_as === '5 kg @ 18', '5 kg = 0.1 bag; KSh 90 total; receipt says "5 kg @ 18"');
  r = await call(products, { method: 'POST', body: { name: 'Velvet (grey)', category: 'Premium Fabrics', price: 450, cost_price: 300, unit: 'metre', stock_quantity: 200, units: [{ name: 'roll', factor: 64, price: 27000 }] }, headers: as(token) });
  const velvetRoll = r._json;
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: velvetRoll.id, quantity: 1, unit: 'roll' }], payment_method: 'cash' }, headers: as(cashierToken) });
  assert(r.statusCode === 201 && lastRpc.order.p_items[0].line_total === 27000 && r._json.total_amount === 27000, 'a roll at KSh 27,000 comes to exactly 27,000 (not 64 × 421.88 = 27,000.32)');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: velvetRoll.id, quantity: 2, _line_total: 1, line_total: 1 }], payment_method: 'cash' }, headers: as(cashierToken) });
  assert(lastRpc.order.p_items[0].line_total === undefined && r._json.total_amount === 900, 'a total sent by the till is ignored: 2 m is still KSh 900');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: cement.id, quantity: 1, unit: 'tonne' }], payment_method: 'cash' }, headers: as(cashierToken) });
  assert(r.statusCode === 400, 'an unknown unit is refused');
  r = await call(orders, { method: 'POST', body: { items: [{ product_id: cement.id, quantity: 1 }], payment_method: 'cash' }, headers: as(cashierToken) });
  assert(lastRpc.order.p_allow_no_stock === false, 'by default a sale with no stock is refused');
  r = await call(business, { method: 'PUT', query: { resource: 'features' }, body: { allow_no_stock: true }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.allow_no_stock === true, 'owner allows selling when stock shows 0');
  r = await call(business, { method: 'GET', query: { resource: 'features' }, headers: as(cashierToken) });
  assert(r._json.allow_no_stock === true && Array.isArray(r._json.off), 'staff phones see the switch; other switches kept');
  mockDb._tables.stock_gaps = [{ id: 1, product_id: cement.id, branch_id: 1, quantity: 4, order_id: null, created_at: new Date().toISOString(), resolved_at: null }];
  r = await call(business, { method: 'GET', query: { resource: 'stock-gaps' }, headers: as(token) });
  assert(r.statusCode === 200 && r._json[0].product_name === 'Simba Cement 32.5R' && r._json[0].quantity === 4, 'fix-stock list shows cement sold before stock was entered');
  r = await call(business, { method: 'PUT', query: { resource: 'stock-gaps', id: 1 }, body: {}, headers: as(cashierToken) });
  assert(r.statusCode === 403, 'cashier cannot tick the list off');
  r = await call(business, { method: 'PUT', query: { resource: 'stock-gaps', id: 1 }, body: {}, headers: as(token) });
  assert(r.statusCode === 200 && mockDb._tables.stock_gaps[0].resolved_at, 'owner ticks it off once stock is checked');
  r = await call(business, { method: 'GET', query: { resource: 'sales-summary' }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.count > 0 && typeof r._json.payment_mix === 'object' && r._json.pending.count >= 0, `sales summary: ${r._json.count} sales today, payment mix ${JSON.stringify(r._json.payment_mix)}`);
  const quotes = require('./api/quotations/index');
  r = await call(quotes, { method: 'POST', body: { customer_name: 'Hotel', items: [{ product_id: velvet.id, quantity: 2 }] }, headers: as(token) });
  const qid = r._json.id;
  r = await call(quotes, { method: 'PUT', query: { id: qid }, body: { items: [{ product_id: velvet.id, quantity: 5 }] }, headers: as(token) });
  r = await call(quotes, { method: 'GET', query: { id: qid }, headers: as(token) });
  assert(r.statusCode === 200 && r._json.revisions.length === 1 && r._json.revisions[0].snapshot.items[0].quantity === 2, 'editing a quote keeps the earlier version (2 m before it became 5 m)');
  r = await call(orderDetailApi, { method: 'GET', query: { id: saleId }, headers: as(token) });
  assert(r.statusCode === 200 && Array.isArray(r._json.history) && /Sale recorded/.test(r._json.history[0].what) && r._json.history[0].by, 'each sale has a timeline: "Sale recorded" by whom');

  mockDb._registerRpc('customer_stats', () => ({ data: [{ customer_id: customerId, orders: 2, lifetime: 2376, average: 1188, last_order: new Date().toISOString(), top_items: 'Velvet Grey' }], error: null }));
  r = await call(business, { method: 'GET', query: { resource: 'customer-stats' }, headers: as(cashierToken) });
  assert(r.statusCode === 200 && r._json[0].orders === 2 && r._json[0].lifetime === 2376, 'customer figures: 2 purchases, KSh 2,376 in total');

  console.log('\n== Owner removes access ==');
  r = await call(business, { method: 'PUT', query: { resource: 'staff', id: cashierId }, body: { is_active: false }, headers: as(token) });
  assert(r.statusCode === 200 && r._json?.is_active === false, 'cashier deactivated');
  r = await call(auth, { method: 'GET', query: { action: 'me' }, headers: as(cashierToken) });
  assert(r.statusCode === 401, 'deactivated cashier is signed out immediately');
  r = await call(auth, { method: 'POST', query: { action: 'login' }, body: { username: 'mary', password: 'CashierPass99' }, headers: {} });
  assert(r.statusCode === 401, 'deactivated cashier cannot sign in again');
  r = await call(business, { method: 'PUT', query: { resource: 'staff', id: 1 }, body: { role: 'manager' }, headers: as(token) });
  assert(r.statusCode === 400, 'the only owner cannot be demoted');

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(err => { console.error('TEST RUNNER CRASHED:', err); process.exit(1); });

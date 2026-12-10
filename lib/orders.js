// lib/orders.js
// Creating an order is shared by the till (POST /api/orders) and by turning a
// quotation into a sale (POST /api/quotations?id=..&action=convert).

const supabase = require('./supabase');
const { branchFor } = require('./branch');
const { logActivity } = require('./activity');
const { breakPrice } = require('./pricing');

const PAYMENT_METHODS = ['cash', 'mpesa', 'bank', 'credit', 'invoice'];
const PAID_NOW_METHODS = ['cash', 'mpesa', 'bank'];

function validateItems(items) {
  if (!Array.isArray(items) || items.length === 0) return 'At least one item is required.';
  if (items.length > 100) return 'Too many items in one order.';
  for (const item of items) {
    const qty = Number(item.quantity);
    // A service line (cutting, labour, delivery…) has a name and a price but no product.
    if (!item.product_id && item.service !== undefined) {
      const name = String(item.service || '').trim();
      if (!name || name.length > 80) return 'Each service needs a short name (e.g. Cutting).';
      if (!(Number(item.price) >= 0) || item.price === '' || item.price === null) return `Enter a price for "${name}".`;
      if (!Number.isFinite(qty) || qty <= 0) return `Enter a quantity for "${name}".`;
      continue;
    }
    if (!item.product_id || !Number.isFinite(qty) || qty <= 0 || Math.round(qty * 100) / 100 !== qty) {
      return 'Each item needs a product and a quantity above zero (up to 2 decimals, e.g. 2.5).';
    }
    if (item.price !== undefined && item.price !== null && item.price !== '' && !(Number(item.price) >= 0)) {
      return 'An agreed price must be zero or more.';
    }
  }
  return null;
}

function isValidDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

// Returns { status, body } so each route can send it as-is.
async function createOrder(admin, input) {
  const {
    customer_id, customer_name, customer_phone, items, payment_method, pay_now,
    mpesa_reference, due_date, allow_over_limit, quotation_id, client_ref, branch_id, allow_below_cost, use_deposit,
    payments, delivery, lpo_number, referral_code,
  } = input || {};
  const isService = (i) => !i.product_id && i.service !== undefined;

  const itemsError = validateItems(items);
  if (itemsError) return { status: 400, body: { error: itemsError } };

  // Split payment: [{ method: 'cash'|'mpesa'|'bank', amount, reference }]. Whatever is not paid is owed.
  let parts = null;
  if (Array.isArray(payments) && payments.length) {
    parts = [];
    for (const p of payments.slice(0, 4)) {
      const amt = Math.round(Number(p?.amount) * 100) / 100;
      if (!PAID_NOW_METHODS.includes(p?.method) || !(amt >= 0)) return { status: 400, body: { error: 'Each part of the payment needs cash, M-Pesa or bank and an amount.' } };
      if (amt > 0) parts.push({ method: p.method, amount: amt, reference: p.reference ? String(p.reference).trim().slice(0, 40) : null });
    }
  }
  let method = PAYMENT_METHODS.includes(payment_method) ? payment_method : 'invoice';
  // Only cash, M-Pesa and bank can be paid at the till. Credit and invoice are owed.
  const paidNow = PAID_NOW_METHODS.includes(method) && pay_now !== false;
  if (!paidNow && !customer_id && method === 'credit') {
    return { status: 400, body: { error: 'Choose the customer who is buying on credit.' } };
  }
  if (due_date !== undefined && due_date !== null && due_date !== '' && !isValidDate(due_date)) {
    return { status: 400, body: { error: 'Due date must be a valid date.' } };
  }
  const branch = await branchFor(admin, branch_id);
  if (branch.error) return { status: branch.status, body: { error: branch.error } };

  // Bulk prices: lines without an agreed price get the cheaper price for their quantity.
  const productLines = items.filter(i => !isService(i));
  // Sold in another unit (e.g. 1 roll of fabric): quantity and price become the main unit's; the receipt says "3 kg".
  for (const i of items) delete i._line_total; // never taken from the request
  const unitLines = productLines.filter(i => i.unit);
  const [{ data: unitProds }, settings] = await Promise.all([
    unitLines.length ? supabase.from('products').select('id, unit, units').in('id', unitLines.map(i => Number(i.product_id))) : Promise.resolve({ data: [] }),
    shopSettings(),
  ]);
  for (const i of unitLines) {
    const p = (unitProds || []).find(x => String(x.id) === String(i.product_id));
    const u = (p?.units || []).find(x => x.name === i.unit);
    if (!u) return { status: 400, body: { error: `"${i.unit}" is not a unit this product is sold in.` } };
    const q = Number(i.quantity);
    const base = Math.round(q * Number(u.factor) * 100) / 100;
    if (!(base > 0)) return { status: 400, body: { error: `${q} ${u.name} is too small to sell — the smallest is ${Math.ceil(0.01 / u.factor * 100) / 100} ${u.name}.` } };
    const each = i.price !== undefined && i.price !== null && i.price !== '' ? Number(i.price) : Number(u.price);
    i.price = Math.round((each * q / base) * 100) / 100;
    // The exact amount (1 roll at 27,000 is 27,000, not 64 × 421.88); only the server sets it.
    i._line_total = Math.round(each * q * 100) / 100;
    i.sold_as = `${q} ${u.name} @ ${each}`;
    i.quantity = base;
  }
  const bulkLines = new Set();
  const plain = productLines.filter(i => i.price === undefined || i.price === null || i.price === '');
  let estimate = null;
  if (plain.length || parts) {
    const [{ data: prods }, cust] = await Promise.all([
      supabase.from('products').select('id, price, trade_price, cost_price, price_breaks').in('id', productLines.map(i => Number(i.product_id))),
      customer_id ? supabase.from('customers').select('customer_type').eq('id', Number(customer_id)).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const trade = cust?.data?.customer_type === 'trade';
    const listOf = (i) => { const p = (prods || []).find(x => String(x.id) === String(i.product_id)); return p ? (trade && Number(p.trade_price) > 0 ? Number(p.trade_price) : Number(p.price)) : 0; };
    for (const i of plain) {
      const p = (prods || []).find(x => String(x.id) === String(i.product_id));
      if (!p) continue;
      const list = trade && Number(p.trade_price) > 0 ? Number(p.trade_price) : Number(p.price);
      const bp = breakPrice(p, Number(i.quantity), list);
      if (bp !== null) { i.price = bp; bulkLines.add(Number(p.id)); }
    }
    // What the sale will come to, so a split payment can be checked before anything is saved.
    estimate = Math.round(items.reduce((s, i) => s + (i._line_total !== undefined ? i._line_total : Number(i.quantity) * (i.price !== undefined && i.price !== null && i.price !== '' ? Number(i.price) : listOf(i))), 0) * 100) / 100;
  }
  let partsTotal = 0, owedPart = 0;
  if (parts) {
    partsTotal = Math.round(parts.reduce((s, p) => s + p.amount, 0) * 100) / 100;
    const due = Math.max(0, estimate - Math.max(0, Number(use_deposit) || 0));
    owedPart = Math.round(Math.max(0, due - partsTotal) * 100) / 100;
    if (owedPart > 0 && !customer_id) return { status: 400, body: { error: `KSh ${owedPart.toLocaleString()} is not paid. Choose the customer who will owe it, or take the full amount.` } };
    method = parts.length === 1 && owedPart === 0 ? parts[0].method : 'split';
  }

  // Only the owner or a manager may sell beyond a customer's credit limit.
  const overrideLimit = allow_over_limit === true && (admin.role === 'owner' || admin.role === 'manager');

  // Whole rolls picked at the till; only a sale of the roll's full remaining length finishes it.
  const pickedRolls = await rollsToFinish(items, branch.id);

  const { data, error } = await supabase.rpc('create_order', {
    p_customer_id: customer_id ? Number(customer_id) : null,
    p_customer_name: (customer_name && String(customer_name).trim().slice(0, 120)) || 'Walk-in Customer',
    p_customer_phone: customer_phone ? String(customer_phone).slice(0, 20) : null,
    // An agreed (bargained) price is optional; without one the list or trade price is used.
    p_items: items.map(i => {
      if (isService(i)) return { service: String(i.service).trim().slice(0, 80), price: Math.round(Number(i.price) * 100) / 100, quantity: Number(i.quantity) };
      const line = { product_id: Number(i.product_id), quantity: Number(i.quantity), ...(i.sold_as ? { sold_as: String(i.sold_as).slice(0, 60) } : {}) };
      if (i.price !== undefined && i.price !== null && i.price !== '') line.price = Math.round(Number(i.price) * 100) / 100;
      if (i._line_total !== undefined) line.line_total = i._line_total;
      return line;
    }),
    p_payment_method: method,
    // Fully paid now: no credit-limit check. Part paid: only the owed part counts.
    p_payment_status: parts && owedPart === 0 ? 'paid' : 'pending',
    p_amount_paid: parts ? partsTotal : 0,
    p_mpesa_reference: (parts ? parts.find(p => p.method === 'mpesa' && p.reference)?.reference : null) || (mpesa_reference ? String(mpesa_reference).trim().slice(0, 40) : null),
    p_created_by: admin.id,
    p_due_date: due_date || null,
    p_allow_over_limit: overrideLimit,
    p_quotation_id: quotation_id ? Number(quotation_id) : null,
    // Set by the till for every sale; a sale queued offline and sent twice is recorded once.
    p_client_ref: typeof client_ref === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(client_ref) ? client_ref : null,
    p_branch_id: branch.id,
    // Selling below the buying price needs the owner or a manager to confirm.
    p_allow_below_cost: allow_below_cost === true && (admin.role === 'owner' || admin.role === 'manager'),
    // Owner's switch: sell even when the system shows no stock (missing stock goes on a fix-stock list).
    p_allow_no_stock: settings.allow_no_stock === true,
  });

  if (error) {
    const msg = error.message || '';
    if (msg.startsWith('INSUFFICIENT_STOCK')) {
      const [, name, stock] = msg.split(':');
      return { status: 409, body: { error: `Not enough stock at this branch. Only ${Number(stock)} of "${name}" here — move stock from the other branch first.` } };
    }
    if (msg.startsWith('BELOW_COST')) {
      const [, name, cost] = msg.split(':');
      return { status: 409, body: { error: `That price for "${name}" is below what it cost (KSh ${Number(cost).toLocaleString()}). Only the owner or a manager can sell at a loss.`, code: 'BELOW_COST' } };
    }
    if (msg.startsWith('CREDIT_LIMIT')) {
      const [, balance, limit] = msg.split(':');
      return {
        status: 409,
        body: {
          error: `Over credit limit: this customer already owes KSh ${Number(balance).toLocaleString()} and the limit is KSh ${Number(limit).toLocaleString()}.`,
          code: 'CREDIT_LIMIT', balance: Number(balance), limit: Number(limit),
        },
      };
    }
    if (msg === 'PRODUCT_NOT_FOUND') return { status: 404, body: { error: 'One or more products were not found or are no longer sold.' } };
    if (msg === 'CUSTOMER_NOT_FOUND') return { status: 404, body: { error: 'Customer not found.' } };
    if (msg === 'BRANCH_NOT_FOUND') return { status: 400, body: { error: 'That branch does not exist or is closed.' } };
    if (msg === 'INVALID_SERVICE') return { status: 400, body: { error: 'Each service needs a name and a price.' } };
    if (msg === 'INVALID_QUANTITY') return { status: 400, body: { error: 'Quantities must be above zero.' } };
    return { status: 500, body: { error: 'Could not save the sale. Please try again.' } };
  }

  // Re-sent offline sale that was already recorded: nothing more to do.
  if (data.duplicate) {
    return { status: 200, body: { ...data, payment_status: paidNow ? 'paid' : 'pending' } };
  }

  // A whole roll the cashier picked is finished: remove it so the other rolls keep their true lengths.
  await finishPickedRolls(pickedRolls);

  // Money the customer left earlier (deposit) pays first; the rest is paid now or owed.
  let fromDeposit = 0;
  const wantDeposit = Math.round(Number(use_deposit) * 100) / 100;
  if (customer_id && wantDeposit > 0) {
    fromDeposit = Math.min(wantDeposit, Number(data.total_amount));
    const { data: dep, error: depError } = await supabase.rpc('deposit_use', {
      p_customer_id: Number(customer_id), p_order_id: data.order_id, p_amount: fromDeposit, p_by: admin.id,
    });
    if (depError) {
      return { status: 500, body: { error: `Sale ${data.order_number} was saved but the deposit was not used. Use it from the customer's page.` } };
    }
    data.deposit_used = fromDeposit;
    data.deposit_left = dep?.balance;
  }

  // Sold below the normal price: noted for the owner.
  if (productLines.some(i => i.price !== undefined && i.price !== null && i.price !== '' && !bulkLines.has(Number(i.product_id)))) {
    const { data: lines } = await supabase.from('order_items').select('product_id, product_name, quantity, unit_price, list_price').eq('order_id', data.order_id);
    const cut = (lines || []).filter(l => l.product_id !== null && l.list_price !== null && Number(l.unit_price) < Number(l.list_price) && !bulkLines.has(Number(l.product_id)));
    if (cut.length) {
      await logActivity(admin, 'discount_given', { entity: 'order', id: data.order_id, branchId: branch.id, details: {
        order: data.order_number, discount: Math.round(cut.reduce((s, l) => s + (Number(l.list_price) - Number(l.unit_price)) * Number(l.quantity), 0) * 100) / 100,
        lines: cut.slice(0, 10) } });
    }
  }

  const payNow = Math.round((Number(data.total_amount) - fromDeposit) * 100) / 100;
  if (parts) {
    // Record each part; cash given above what is owed is change, not income.
    let left = payNow;
    const ordered = [...parts.filter(p => p.method !== 'cash'), ...parts.filter(p => p.method === 'cash')];
    data.change = 0;
    for (const p of ordered) {
      const amt = Math.round(Math.min(p.amount, left) * 100) / 100;
      if (p.method === 'cash') data.change = Math.round((p.amount - amt) * 100) / 100;
      if (amt <= 0) continue;
      const { error: payError } = await supabase.rpc('record_order_payment', {
        p_order_id: data.order_id, p_amount: amt, p_note: p.reference ? `Paid at time of sale (${p.reference})` : 'Paid at time of sale',
        p_recorded_by: admin.id, p_method: p.method, p_branch_id: branch.id,
      });
      if (payError) return { status: 500, body: { error: `Sale ${data.order_number} was saved but part of its payment was not recorded. Record it from the order screen.` } };
      left = Math.round((left - amt) * 100) / 100;
    }
    data.owed = Math.max(0, left);
    await saveDelivery(admin, data, delivery, branch.id, customer_name);
    await afterSaleExtras(admin, data, lpo_number, referral_code);
    return { status: 201, body: { ...data, payment_status: left <= 0 ? 'paid' : partsTotal + fromDeposit > 0 ? 'partial' : 'pending' } };
  }
  if (paidNow && payNow > 0) {
    const { error: payError } = await supabase.rpc('record_order_payment', {
      p_order_id: data.order_id,
      p_amount: payNow,
      p_note: 'Paid at time of sale',
      p_recorded_by: admin.id,
      p_method: method,
      p_branch_id: branch.id,
    });
    if (payError) {
      return {
        status: 500,
        body: { error: `Sale ${data.order_number} was saved but its payment was not recorded. Record it from the order screen.` },
      };
    }
  }

  await saveDelivery(admin, data, delivery, branch.id, customer_name);
  await afterSaleExtras(admin, data, lpo_number, referral_code);
  const status = paidNow || fromDeposit >= Number(data.total_amount) ? 'paid' : fromDeposit > 0 ? 'partial' : 'pending';
  return { status: 201, body: { ...data, payment_status: status } };
}

// Shop settings read at every sale, kept for a minute so sales stay quick.
let settingsCache = { at: 0, value: {} };
async function shopSettings() {
  if (Date.now() - settingsCache.at < 60000) return settingsCache.value;
  const { data } = await supabase.from('site_settings').select('features').eq('id', 1).maybeSingle();
  settingsCache = { at: Date.now(), value: { allow_no_stock: data?.features?.allow_no_stock === true } };
  return settingsCache.value;
}

// LPO number (schools, hotels) and a friend's referral code, recorded after the sale is saved.
async function afterSaleExtras(admin, data, lpo, code) {
  await require('./alerts').bigSale(admin, data);
  const lpoText = lpo ? String(lpo).trim().slice(0, 40) : '';
  if (lpoText) await supabase.from('orders').update({ lpo_number: lpoText }).eq('id', data.order_id);
  const c = code ? String(code).trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) : '';
  if (!c) return;
  const { data: st } = await supabase.from('site_settings').select('referral').eq('id', 1).maybeSingle();
  if (!st?.referral?.enabled) { data.referral = { awarded: false, reason: 'off' }; return; }
  const { data: r } = await supabase.rpc('award_referral', { p_order_id: data.order_id, p_code: c, p_amount: Number(st.referral.amount) || 0, p_by: admin.id });
  data.referral = r || { awarded: false };
}

// "Deliver this sale": a delivery job linked to the order (the fee is a service line on the sale).
async function rollsToFinish(items, branchId) {
  const want = (items || []).filter(i => i.product_id && !i.unit && Number.isInteger(Number(i.roll_id)) && Number(i.roll_id) > 0).slice(0, 20);
  if (!want.length) return [];
  const { data: status } = await supabase.rpc('roll_status', { p_branch_id: branchId });
  return want.map(i => (status || []).find(r => Number(r.roll_id) === Number(i.roll_id) && Number(r.product_id) === Number(i.product_id)
    && Math.abs(Number(r.remaining) - Number(i.quantity)) < 0.01)).filter(Boolean).map(r => Number(r.roll_id));
}

async function finishPickedRolls(ids) {
  for (const id of ids) {
    try { await supabase.from('rolls').delete().eq('id', id); } catch (_) { /* the sale stands; the list just counts oldest-first */ }
  }
}

async function saveDelivery(admin, data, delivery, branchId, customerName) {
  if (!delivery || typeof delivery !== 'object') return;
  const address = String(delivery.address || delivery.area || '').trim().slice(0, 300);
  if (!address) return;
  const { data: row } = await supabase.from('deliveries').insert({
    order_id: data.order_id, customer_name: String(customerName || 'Walk-in Customer').trim().slice(0, 120) || 'Walk-in Customer',
    phone: delivery.phone ? String(delivery.phone).slice(0, 20) : null, address, branch_id: branchId,
    items_note: `Sale ${data.order_number}`, fee: Math.max(0, Number(delivery.fee) || 0),
    scheduled_for: /^\d{4}-\d{2}-\d{2}$/.test(delivery.date || '') ? delivery.date : null, created_by: admin.id,
  }).select('id').maybeSingle();
  if (row) data.delivery_id = row.id;
}

module.exports = { createOrder, validateItems, PAYMENT_METHODS };

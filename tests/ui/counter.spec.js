// Counter pack: Sales page, Customers page, units at the till, selling with no stock, catalogue,
// quotation revisions, sale timeline, "Saving…" feedback.
const { chromium } = require('playwright');
module.exports = async function (BASE) {
  let f = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ FAILED: ') + m); if (!c) f++; };
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 950 }, acceptDownloads: true }); const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  const posts = []; let allowNoStock = false; let orderDelay = 0;
  await page.addInitScript(() => { localStorage.setItem('baraka_token', 'fake'); localStorage.setItem('baraka_till_more', '1'); });
  const t = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
  const products = [
    { id: 1, name: 'Simba Cement 32.5R', price: 750, cost_price: 650, unit: 'bag', stock_quantity: 10, is_active: true, category: 'Other', branch_stock: [], units: [{ name: 'kg', factor: 0.02, price: 18 }] },
    { id: 2, name: 'Velvet Grey', price: 800, cost_price: 600, unit: 'metre', stock_quantity: 0, is_active: true, category: 'Premium Fabrics', branch_stock: [] },
  ];
  const orders = [
    { id: 11, order_number: '#1010', created_at: `${t}T09:15:00+03:00`, customer_name: 'Walk-in Customer', total_amount: 2250, amount_paid: 2250, payment_status: 'paid', order_status: 'completed', order_items: [{ product_id: 1, product_name: 'Simba Cement 32.5R', quantity: 3 }] },
    { id: 12, order_number: '#1011', created_at: `${t}T10:40:00+03:00`, customer_id: 9, customer_name: 'Kiprop Fundi', total_amount: 5000, amount_paid: 1000, payment_status: 'partial', order_status: 'completed', due_date: '2026-11-01', order_items: [{ product_id: 2, product_name: 'Velvet Grey', quantity: 6.25 }] },
  ];
  await ctx.route('**/api/**', async r => {
    const u = new URL(r.request().url()); const q = u.searchParams; const m = r.request().method(); const J = (j, s = 200) => r.fulfill({ status: s, json: j });
    let body = null; try { body = r.request().postDataJSON(); } catch (_) {}
    if (m !== 'GET') posts.push({ p: u.pathname + u.search, body });
    if (u.pathname === '/api/auth') return J({ admin: { id: 1, username: 'owner', full_name: 'Owner', role: 'owner' } });
    if (u.pathname === '/api/products' && m === 'POST') return J({ id: 50 + posts.length, ...body }, 201);
    if (u.pathname === '/api/products') return J(products);
    if (u.pathname === '/api/customers') return J([{ id: 9, name: 'Kiprop Fundi', phone: '0722000111', customer_type: 'trade', balance: 4000 }, { id: 10, name: 'Jane Wanjiku', phone: '0711', customer_type: 'retail', balance: 0 }]);
    if (u.pathname === '/api/orders' && m === 'POST') { await new Promise(res => setTimeout(res, orderDelay)); return J({ order_id: 60, order_number: '#1059', invoice_number: 'INV-1059', total_amount: 90, payment_status: 'paid' }, 201); }
    if (u.pathname === '/api/orders/12') return J({ ...orders[1], items: [{ id: 1, product_id: 2, product_name: 'Velvet Grey', quantity: 6.25, unit_price: 800, line_total: 5000, sold_as: '6.25 m' }], payments: [],
      history: [{ at: `${t}T10:40:00+03:00`, what: 'Sale recorded (credit)', by: 'Mary W' }, { at: `${t}T12:00:00+03:00`, what: 'Payment KSh 1,000 by mpesa', by: 'Owner' }] });
    if (u.pathname === '/api/orders') return J(q.get('customer_id') ? orders.filter(o => o.customer_id === Number(q.get('customer_id'))) : orders);
    if (u.pathname === '/api/quotations' && q.get('id')) return J({ id: 3, quote_number: 'Q-3', customer_name: 'Hotel', created_at: `${t}T08:00:00Z`, status: 'accepted', accepted_online_at: `${t}T09:00:00Z`, total_amount: 9000, discount: 0, items: [{ product_name: 'Velvet Grey', quantity: 10, unit_price: 800, line_total: 8000 }],
      revisions: [{ version: 1, created_at: `${t}T08:30:00Z`, snapshot: { total_amount: 4000, items: [{ name: 'Velvet Grey', quantity: 5 }] } }] });
    if (u.pathname === '/api/quotations') return J([{ id: 3, quote_number: 'Q-3', customer_id: 9, customer_name: 'Kiprop Fundi', total_amount: 9000, status: 'pending', created_at: `${t}T08:00:00Z`, quotation_items: [] }]);
    if (u.pathname === '/api/sales/reports') return J(q.get('type') === 'summary' ? { today: {}, last_7_days: {}, this_month: {} } : []);
    const res = q.get('resource');
    if (res === 'features' && m === 'PUT') { allowNoStock = body.allow_no_stock; return J({ off: [], allow_no_stock: allowNoStock }); }
    if (res === 'features') return J({ off: [], allow_no_stock: allowNoStock });
    if (res === 'customer-stats') return J([{ customer_id: 9, orders: 7, lifetime: 48000, average: 6857, last_order: new Date(Date.now() - 90 * 86400e3).toISOString(), top_items: 'Velvet Grey, Contact glue 1L' },
      { customer_id: 10, orders: 2, lifetime: 3000, average: 1500, last_order: new Date().toISOString(), top_items: 'Foam' }]);
    if (res === 'sales-summary') return J({ count: 2, total: 7250, payment_mix: { cash: 2250, mpesa: 1000 }, pending: { count: 1, amount: 4000, overdue: 1, due_soon: 0 } });
    if (res === 'stock-gaps' && m === 'PUT') return J({ ok: true });
    if (res === 'stock-gaps') return J([{ id: 4, product_name: 'Velvet Grey', unit: 'metre', quantity: 2, order_number: '#1009', created_at: `${t}T08:00:00Z` }]);
    if (res === 'messages') return J({ recent: [] });
    if (res === 'deposits') return J(q.get('customer_id') ? { balance: 500, history: [], loyalty: { enabled: false } } : []);
    if (res === 'branches') return J([{ id: 1, name: 'Kabarnet Branch', is_main: true, is_active: true }]);
    return J([]);
  });
  await page.goto(BASE + '/'); await page.waitForTimeout(1800);
  const glance = await page.textContent('#glance').catch(() => '');
  ok(glance.includes('Sales today') && glance.includes('2 ·') && glance.includes('Open quotations') && glance.includes('1 ·'), 'dashboard shows "Sales today 2" and "Open quotations 1" at a glance');
  // Sales page
  await page.click('.nav-item[data-page="sales"]'); await page.waitForTimeout(800);
  const sp = await page.textContent('#page-sales');
  ok(sp.includes('#1010') && sp.includes('#1011') && sp.includes('Kiprop Fundi') && sp.includes('4,000 owed') && sp.includes('Overdue'), 'Sales page lists every sale with customer, items, what is owed and status');
  ok(sp.includes('Cash KSh 2,250') && sp.includes('1 overdue'), 'Sales page cards: payment mix and payments waiting');
  await page.click('[data-srange="7"]'); await page.waitForTimeout(800);
  ok((await page.textContent('#sales-list')).includes('2 sales · KSh 7,250'), 'last 7 days: each day has its own total line');
  const [sdl] = await Promise.all([page.waitForEvent('download'), page.click('#sales-csv')]);
  ok(/baraka-sales-.*\.csv/.test(sdl.suggestedFilename()), 'sales download for Excel');
  await page.click('[data-sstat="owed"]'); await page.waitForTimeout(500);
  ok(!(await page.textContent('#sales-list')).includes('#1010'), '"Owed" filter shows only unpaid sales');
  await page.fill('#sales-q', 'velvet'); await page.waitForTimeout(200);
  await page.click('[data-open-order="12"]'); await page.waitForTimeout(800);
  const od = await page.textContent('#order-history').catch(() => '');
  ok(od.includes('Sale recorded (credit)') && od.includes('Mary W') && od.includes('Payment KSh 1,000') && od.includes('sold as 6.25 m'), 'a sale shows what happened, by whom, and how it was sold');
  await page.evaluate(() => document.querySelectorAll('.modal-backdrop.open').forEach(x => x.classList.remove('open')));
  // Customers page
  await page.click('.nav-item[data-page="customers"]'); await page.waitForTimeout(800);
  ok((await page.textContent('#cust-list')).includes('Kiprop Fundi') && (await page.textContent('#cust-list')).includes('4,000'), 'Customers page lists customers with what they owe');
  const cl = await page.textContent('#cust-list');
  ok(cl.includes('48,000') && cl.includes('7') && cl.includes('not seen lately') && cl.includes('about KSh 6,857 a visit'), 'customer list shows purchases, total spent, average and "not seen lately"');
  await page.click('[data-csort="recent"]'); await page.waitForTimeout(200);
  ok((await page.locator('#cust-list tr[data-cust]').first().getAttribute('data-cust')) === '10', '"Bought recently" puts Jane first');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#cust-csv')]);
  ok(/baraka-customers-.*\.csv/.test(dl.suggestedFilename()), 'customer list downloads for Excel');
  await page.click('[data-cf2="quiet"]'); await page.waitForTimeout(600);
  ok((await page.textContent('#cust-list')).includes('Kiprop') && !(await page.textContent('#cust-list')).includes('Jane'), '"Not seen lately" shows customers away 60+ days');
  await page.click('[data-cf="owes"]'); await page.waitForTimeout(400);
  ok(!(await page.textContent('#cust-list')).includes('Jane'), '"Owe money" filter');
  await page.click('[data-cust="9"]'); await page.waitForTimeout(900);
  const cc = await page.textContent('#cc-body');
  ok(cc.includes('Usually buys') && cc.includes('Velvet Grey, Contact glue 1L') && cc.includes('Say hello on WhatsApp'), 'customer card: what they usually buy, and a hello after 90 days away');
  ok(cc.includes('#1011') && cc.includes('Q-3') && cc.includes('500') && cc.includes('Sell to Kiprop'), 'customer card: purchases, quotations, deposit and quick actions');
  await page.evaluate(() => document.querySelectorAll('.modal-backdrop.open').forEach(x => x.classList.remove('open')));
  // Quotation revisions
  await page.evaluate(() => openQuoteDetail(3)); await page.waitForTimeout(900);
  const qd = await page.textContent('.modal-backdrop.open:last-of-type').catch(() => '') || await page.locator('.modal-backdrop.open').last().textContent();
  ok(/Approved by the customer/.test(qd) && /Revised 1 time/.test(qd), 'quotation shows "Approved" and "Revised 1 time"');
  await page.evaluate(() => document.querySelectorAll('.modal-backdrop.open').forEach(x => x.classList.remove('open')));
  // Till: cement per kg
  await page.evaluate(() => goToPage('pos')); await page.waitForTimeout(700);
  await page.evaluate(() => addToPosCart(1)); await page.waitForTimeout(300);
  await page.selectOption('[data-unit-sel="1"]', 'kg'); await page.waitForTimeout(200);
  await page.evaluate(() => { posCart[0].qty = 5; renderPosCart(); }); await page.waitForTimeout(200);
  ok((await page.textContent('#pos-cart-total')).includes('90'), '5 kg of cement at KSh 18/kg = KSh 90');
  orderDelay = 1500;
  await page.selectOption('#pos-payment', 'cash');
  await page.click('#pos-confirm-btn'); await page.waitForTimeout(200);
  ok((await page.textContent('#pos-confirm-btn')).includes('Saving sale'), 'the Confirm button says "Saving sale…" straight away');
  await page.waitForTimeout(1800);
  const sale = posts.filter(p => p.p === '/api/orders').pop()?.body;
  ok(sale && sale.items[0].unit === 'kg' && sale.items[0].quantity === 5, 'sale sent as 5 kg (the server works out 0.1 bag)');
  ok(!(await page.textContent('#pos-confirm-btn')).includes('Saving'), 'button back to normal after saving');
  await page.click('#receipt-close-btn').catch(() => {});
  // Selling with no stock
  await page.evaluate(() => { posCart = []; addToPosCart(2); }); await page.waitForTimeout(200);
  ok(await page.evaluate(() => posCart.length) === 0, 'with the switch off, an item with 0 stock is not added');
  await page.evaluate(() => goToPage('products')); await page.waitForTimeout(1000);
  ok((await page.textContent('#gaps-card')).includes('1 sold before the stock was entered'), 'fix-stock list on the Products page');
  await page.check('#nostock-switch'); await page.waitForTimeout(300);
  ok(allowNoStock === true, 'owner switches on "Allow selling when stock shows 0"');
  await page.click('[data-gap="4"]'); await page.waitForTimeout(300);
  ok(posts.some(p => p.p.includes('stock-gaps&id=4')), 'a fix-stock line is ticked off');
  await page.evaluate(() => goToPage('pos')); await page.waitForTimeout(500);
  await page.evaluate(() => { posCart = []; addToPosCart(2); renderPosCart(); }); await page.waitForTimeout(200);
  ok(await page.evaluate(() => posCart.length === 1 && posCart[0].noStock === true), 'with the switch on, it can be sold (goes on the list)');
  // Starter catalogue
  await page.evaluate(() => goToPage('products')); await page.waitForTimeout(800);
  await page.click('#catalogue-btn'); await page.waitForTimeout(300);
  const md = page.locator('.modal-backdrop.open').last();
  await md.locator('#cat-q').fill('hinges'); await page.waitForTimeout(150);
  const row = md.locator('[data-cat]:visible').first();
  await row.locator('.c-price').fill('350'); await row.locator('.c-qty').fill('20');
  await md.locator('button[type=submit]').click(); await page.waitForTimeout(800);
  const added = posts.find(p => p.p === '/api/products' && /hinges/i.test(p.body.name));
  ok(added && added.body.price === 350 && added.body.stock_quantity === 20 && added.body.unit === 'pair', 'catalogue item added with its price, quantity and unit: ' + (added && added.body.name));
  // Product form units
  await page.evaluate(() => openEditProduct(1)); await page.waitForTimeout(300);
  ok(await page.locator('#product-units .unit-row').count() === 1 && await page.inputValue('#product-units .u-per') === '50', 'product form shows "1 bag = 50 kg"');
  ok(JSON.stringify(await page.evaluate(() => readProductUnits())) === '[{"name":"kg","factor":0.02,"price":18}]', 'the form reads it back correctly');
  // Fabric: "1 roll = 64 metres" — the form offers to count stock in metres.
  await page.evaluate(() => { document.querySelectorAll('.modal-backdrop.open').forEach(x => x.classList.remove('open')); document.getElementById('add-product-btn').click(); });
  await page.waitForTimeout(300);
  await page.selectOption('#product-unit', 'roll'); await page.fill('#product-price', '28000'); await page.fill('#product-stock', '5');
  await page.click('#product-unit-add'); await page.waitForTimeout(100);
  await page.fill('#product-units .u-per', '64'); await page.selectOption('#product-units .u-pick', 'metre'); await page.waitForTimeout(150);
  ok((await page.textContent('#product-units')).includes('1 roll = 64 metre'), 'the row reads "1 roll = 64 metre"');
  ok(await page.isVisible('#units-flip'), 'it suggests counting stock in metres');
  await page.click('#units-flip'); await page.waitForTimeout(200);
  const flipped = await page.evaluate(() => ({ unit: document.getElementById('product-unit').value, price: document.getElementById('product-price').value, stock: document.getElementById('product-stock').value, units: readProductUnits() }));
  ok(flipped.unit === 'metre' && flipped.price === '438' && flipped.stock === '320' && flipped.units[0].name === 'roll' && flipped.units[0].factor === 64 && flipped.units[0].price === 28000,
    'one tap: sold per metre (KSh 438), 5 rolls = 320 m in stock, and 1 roll = 64 m at KSh 28,000: ' + JSON.stringify(flipped));
  ok(errors.length === 0, 'no page errors ' + errors.join(' | '));
  await b.close();
  return f;
};

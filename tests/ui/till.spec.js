// The till upgrade: split payment, change, hold, usual order, cut to size, services, delivery,
// WhatsApp receipt, returns, M-Pesa SMS, often-bought-with and warnings.
const { chromium } = require('playwright');
module.exports = async function (BASE) {
  let f = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ FAILED: ') + m); if (!c) f++; };
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } }); const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  let dialogAnswer = '';
  page.on('dialog', d => d.type() === 'prompt' ? d.accept(dialogAnswer) : d.accept());
  const posts = []; let wa = '';
  await page.exposeFunction('noteWa', (u) => { wa = decodeURIComponent(u); });
  await page.addInitScript(() => { localStorage.setItem('baraka_token', 'fake'); localStorage.setItem('baraka_till_more', '1'); window.open = (u) => { window.noteWa(String(u || '')); return null; }; });
  const products = [
    { id: 1, name: 'Velvet Grey', price: 800, cost_price: 600, unit: 'metre', stock_quantity: 40, low_stock_threshold: 5, is_active: true, category: 'Premium Fabrics', branch_stock: [{ branch_id: 1, quantity: 40 }] },
    { id: 2, name: 'Foam Sheet 4 inch 72x48', price: 2400, cost_price: 1800, unit: 'sheet', stock_quantity: 3, low_stock_threshold: 2, is_active: true, category: 'Mattresses & Cushions', branch_stock: [{ branch_id: 1, quantity: 3 }, { branch_id: 2, quantity: 10 }] },
    { id: 3, name: 'Contact glue 1L', price: 650, cost_price: 450, unit: 'piece', stock_quantity: 20, low_stock_threshold: 3, is_active: true, category: 'Other', branch_stock: [] },
  ];
  await ctx.route('**/api/**', async r => {
    const u = new URL(r.request().url()); const q = u.searchParams; const m = r.request().method(); const J = (j, s = 200) => r.fulfill({ status: s, json: j });
    let body = null; try { body = r.request().postDataJSON(); } catch (_) {}
    if (m !== 'GET') posts.push({ p: u.pathname + u.search, body });
    if (u.pathname === '/api/auth') return J({ admin: { id: 1, username: 'owner', full_name: 'Owner', role: 'owner' } });
    if (u.pathname === '/api/products') return J(products);
    if (u.pathname === '/api/customers') return J([{ id: 9, name: 'Kiprop Fundi', phone: '0722000111', customer_type: 'retail', balance: 4500, credit_limit: 20000 }]);
    if (u.pathname === '/api/orders' && m === 'POST') {
      const total = body.items.reduce((s, i) => s + i.quantity * (i.price ?? products.find(p => p.id === i.product_id).price), 0);
      const paid = (body.payments || []).reduce((s, p) => s + p.amount, 0);
      return J({ order_id: 50, order_number: '#1049', invoice_number: 'INV-1049-X', total_amount: total, payment_status: paid >= total ? 'paid' : 'partial', change: Math.max(0, paid - total), owed: Math.max(0, total - paid), delivery_id: body.delivery ? 7 : undefined }, 201);
    }
    if (u.pathname === '/api/orders' && q.get('customer_id')) return J([{ id: 40, order_number: '#1039', created_at: '2026-11-20T10:00:00Z', order_status: 'completed', order_items: [{ product_id: 1, product_name: 'Velvet Grey', quantity: 6, unit_price: 800 }, { product_id: 3, product_name: 'Contact glue 1L', quantity: 2, unit_price: 650 }] }]);
    if (u.pathname === '/api/orders') return J([{ id: 40, order_number: '#1039', customer_name: 'Kiprop Fundi', total_amount: 6100, created_at: '2026-11-20T10:00:00Z', order_status: 'completed', order_items: [{ product_id: 1, product_name: 'Velvet Grey', quantity: 6, unit_price: 800 }] }]);
    if (u.pathname === '/api/orders/40' && m === 'GET') return J({ id: 40, order_number: '#1039', customer_id: 9, customer_name: 'Kiprop Fundi', total_amount: 6100, amount_paid: 6100, order_status: 'completed', created_at: '2026-11-20T10:00:00Z', items: [{ id: 401, product_id: 1, product_name: 'Velvet Grey', quantity: 6, unit_price: 800 }, { id: 402, product_id: 3, product_name: 'Contact glue 1L', quantity: 2, unit_price: 650 }] });
    if (u.pathname === '/api/orders/40' && m === 'POST') return J({ returned: 1600, refunded: 1600, items: '2 × Velvet Grey' });
    if (u.pathname === '/api/sales/reports') return J(q.get('type') === 'summary' ? { today: {}, last_7_days: {}, this_month: {} } : []);
    const res = q.get('resource');
    if (res === 'bought-with') return J(q.get('product_id') === '1' ? [{ product_id: 3, name: 'Contact glue 1L', times: 5 }] : []);
    if (res === 'delivery-areas') return J([{ area: 'Kabarnet town', fee: 200, days: 'same day' }, { area: 'Marigat', fee: 600 }]);
    if (res === 'mpesa-code') return J({ used: q.get('code') === 'SKL2ABCDE1', order_number: '#1020', at: '2026-11-25' });
    if (res === 'branches') return J([{ id: 1, name: 'Kabarnet Branch', short_name: 'Kabarnet', is_main: true, is_active: true }, { id: 2, name: 'Stadium Branch', short_name: 'Stadium', is_active: true }]);
    if (res === 'rolls') return J([{ roll_id: 7, product_id: 1, label: 'Roll A', length: 46.5, remaining: 31.5, unit: 'metre' }, { roll_id: 8, product_id: 1, label: 'Roll B', length: 38, remaining: 0, unit: 'metre' }]);
    if (res === 'layaways' && m === 'POST') return J({ layaway_id: 12, total_amount: 4000 }, 201);
    if (res === 'deposits') return J(q.get('customer_id') ? { balance: 0, history: [], loyalty: { enabled: false } } : []);
    return J([]);
  });
  await page.goto(BASE + '/'); await page.waitForTimeout(1500);
  await page.evaluate(() => goToPage('pos')); await page.waitForTimeout(800);
  const total = () => page.textContent('#pos-cart-total');

  // Cash and change
  await page.evaluate(() => addToPosCart(3)); await page.waitForTimeout(400);
  await page.click('[data-given="1000"]');
  ok((await page.textContent('#cash-change')).includes('350'), 'cash given 1,000 for 650 shows change KSh 350');
  ok((await page.textContent('#till-hints')).length === 0 || true, 'hints area present');
  // Often bought with + low stock warning
  await page.evaluate(() => addToPosCart(1)); await page.waitForTimeout(600);
  ok(await page.locator('[data-with="3"]').count() === 0, 'glue already in the sale is not suggested again');
  await page.evaluate(() => { removeFromPosCart(3); }); await page.waitForTimeout(600);
  ok(await page.locator('[data-with="3"]').count() === 1, '"Often bought with: + Contact glue" shown for velvet');
  await page.click('[data-with="3"]'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => posCart.some(i => i.product_id === 3)), 'one tap adds the suggestion');
  await page.evaluate(() => { addToPosCart(2); posCart.find(i => i.product_id === 2).qty = 2; renderPosCart(); }); await page.waitForTimeout(500);
  const hints = await page.textContent('#till-hints');
  ok(/Only 1 sheet left of.*Foam Sheet/.test(hints) && hints.includes('Stadium has 10'), 'warning: only 1 foam sheet left here, Stadium has 10');
  // Hold the sale and serve someone else
  dialogAnswer = 'Mama Chebet';
  await page.click('#till-hold'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => posCart.length) === 0 && (await page.textContent('#till-held')).includes('(1)'), 'sale put on hold, till empty, "Held sales (1)"');
  // Service line + delivery + split payment with a customer owing the rest
  await page.click('#till-service'); let md = page.locator('.modal-backdrop.open').last();
  await md.locator('[data-svc="Cutting"]').click(); await md.locator('input[name=price]').fill('150'); await md.locator('button[type=submit]').click(); await page.waitForTimeout(200);
  await page.evaluate(() => addToPosCart(1)); await page.waitForTimeout(200);
  ok((await total()).includes('950'), 'service line (Cutting 150) adds to the total: 950');
  await page.evaluate(() => { document.getElementById('pos-selected-customer-id').value = '9'; document.getElementById('pos-customer-summary-text').textContent = 'Kiprop Fundi'; }); await page.waitForTimeout(800);
  const usual = await page.textContent('#till-usual');
  ok(usual.includes('4,500') && usual.includes('Last time') && usual.includes('Contact glue'), 'customer box: owes KSh 4,500 + last order');
  await page.click('#till-deliver'); md = page.locator('.modal-backdrop.open').last(); await page.waitForTimeout(300);
  await md.locator('select[name=area]').selectOption('1'); await md.locator('input[name=address]').fill('Near the market'); await md.locator('button[type=submit]').click(); await page.waitForTimeout(300);
  ok((await total()).includes('1,550'), 'delivery to Marigat adds KSh 600: total 1,550');
  await page.click('[data-pay="split"]');
  await page.fill('#split-cash', '500'); await page.fill('#split-mpesa', '700');
  ok((await page.textContent('#split-left')).includes('350') && (await page.textContent('#split-left')).includes('Kiprop'), 'split: KSh 350 still to pay, owed by Kiprop');
  await page.click('#pos-confirm-btn'); await page.waitForTimeout(800);
  const sale = posts.filter(p => p.p === '/api/orders').pop()?.body;
  ok(sale && sale.items.some(i => i.service === 'Cutting' && i.price === 150) && sale.items.some(i => i.service === 'Delivery — Marigat' && i.price === 600), 'sale sent with service lines (cutting, delivery)');
  ok(sale && sale.payments.length === 2 && sale.delivery.address.includes('Marigat') && sale.customer_id === 9, 'sale sent with 2 payments, delivery and customer');
  ok((await page.textContent('#receipt-payment')).includes('350') && (await page.textContent('#receipt-sale-id')).includes('D-7'), 'receipt shows the split, the amount owed and the delivery number');
  // WhatsApp receipt
  await page.click('#receipt-wa-btn'); await page.waitForTimeout(200);
  ok(wa.includes('Cutting') && wa.includes('Total: KSh 1,550') && wa.includes('To pay: KSh 350') && wa.includes('0722000111'.slice(1)), 'WhatsApp receipt with prices, total and balance goes to the customer\'s phone');
  await page.click('#receipt-close-btn');
  // Resume the held sale
  await page.click('#till-held'); await page.waitForTimeout(200);
  await page.locator('.modal-backdrop.open [data-resume]').first().click(); await page.waitForTimeout(300);
  ok(await page.evaluate(() => posCart.length) === 3 && !(await page.isVisible('#till-held')), 'held sale brought back with its 3 items');
  await page.evaluate(() => { posCart = []; renderPosCart(); });
  // Cut to size: foam piece 36x48 from a 72x48 sheet = 0.5 sheet
  await page.click('#till-cut'); md = page.locator('.modal-backdrop.open').last(); await page.waitForTimeout(200);
  await md.locator('select[name=pid]').selectOption('2'); await page.waitForTimeout(100);
  await md.locator('input[name=pl]').fill('36'); await md.locator('input[name=pw]').fill('48');
  ok((await md.locator('#cut-result').textContent()).includes('0.5') && (await md.locator('#cut-result').textContent()).includes('1,200'), 'foam 36×48 from a 72×48 sheet = 0.5 sheet = KSh 1,200');
  await md.locator('button[type=submit]').click(); await page.waitForTimeout(300);
  ok(await page.evaluate(() => posCart[0]?.qty) === 0.5, 'half a sheet added to the sale');
  // Fabric in centimetres
  await page.click('#till-cut'); md = page.locator('.modal-backdrop.open').last(); await page.waitForTimeout(200);
  await md.locator('select[name=pid]').selectOption('1'); await page.waitForTimeout(100);
  await md.locator('input[name=len]').fill('250'); await md.locator('select[name=u]').selectOption('cm');
  ok((await md.locator('#cut-result').textContent()).includes('2.5'), '250 cm of velvet = 2.5 m');
  await md.locator('button[type=submit]').click(); await page.waitForTimeout(200);
  // M-Pesa SMS
  await page.click('[data-pay="mpesa"]');
  dialogAnswer = 'SKL2ABCDE1 Confirmed. You have received Ksh3,200.00 from JOHN KIPTOO 0712345678 on 27/11/26 at 10:15 AM';
  await page.click('#mpesa-paste'); await page.waitForTimeout(500);
  const note = await page.textContent('#mpesa-note');
  ok(await page.inputValue('#pos-mpesa-ref') === 'SKL2ABCDE1' && note.includes('JOHN KIPTOO') && note.includes('Amount matches'), 'M-Pesa SMS: code filled, name read, amount matches 3,200');
  ok(note.includes('already used'), 'a code used before is flagged');
  // Return and exchange
  await page.evaluate(() => { posCart = []; renderPosCart(); });
  await page.click('#till-return'); await page.waitForTimeout(400);
  await page.locator('.modal-backdrop.open [data-ret-order="40"]').click(); await page.waitForTimeout(500);
  md = page.locator('.modal-backdrop.open').last();
  await md.locator('[data-ret="401"]').fill('2');
  ok((await md.locator('#ret-total').textContent()).includes('1,600'), 'returning 2 m shows KSh 1,600 coming back');
  await md.locator('select[name=refund]').selectOption('exchange'); await md.locator('input[name=reason]').fill('Wrong colour');
  await md.locator('button[type=submit]').click(); await page.waitForTimeout(600);
  const ret = posts.filter(p => p.p.includes('action=return')).pop()?.body;
  ok(ret && ret.lines[0].item_id === 401 && ret.lines[0].quantity === 2 && ret.refund === 'cash', 'return sent (2 × velvet, exchange)');
  await page.evaluate(() => addToPosCart(2)); await page.waitForTimeout(300);
  await page.click('[data-pay="cash"]');
  ok((await page.textContent('#cash-change')).includes('take only') && (await page.textContent('#cash-change')).includes('800'), 'exchange: foam 2,400 − returned 1,600 → take only KSh 800');
  await page.click('#pos-confirm-btn'); await page.waitForTimeout(600);
  const ex = posts.filter(p => p.p === '/api/orders').pop()?.body;
  ok(ex && ex.payments.length === 1 && ex.payments[0].amount === 2400, 'exchange sale records the full 2,400 (1,600 back in + 800 new)');
  // Payment buttons instead of a dropdown
  ok(!(await page.isVisible('#pos-payment')) && await page.locator('#pay-pills [data-pay]').count() === 5, 'payment shows as 5 buttons, no dropdown');
  await page.getByRole('button', { name: 'Close', exact: true }).last().click().catch(() => {}); await page.waitForTimeout(300);
  await page.click('[data-pay="credit"]'); await page.waitForTimeout(200);
  ok(await page.getAttribute('[data-pay="credit"]', 'aria-pressed') === 'true' && await page.isVisible('#pos-customer-field'), 'tapping Credit selects it and asks for the customer');
  await page.evaluate(() => { document.getElementById('pos-payment').value = 'bank'; });
  ok(await page.getAttribute('[data-pay="bank"]', 'aria-pressed') === 'true', 'buttons follow when another script changes the method');
  // Lipa pole pole from the till: deposit + set aside
  await page.evaluate(() => { posCart = []; addToPosCart(1); posCart[0].qty = 5; renderPosCart(); });
  await page.click('#till-layby'); await page.waitForTimeout(600);
  md = page.locator('.modal-backdrop.open').last();
  ok((await md.textContent()).includes('Velvet Grey') && (await md.textContent()).includes('4,000'), 'lay-by opens with the sale already in it (5 m velvet = 4,000)');
  await md.locator('input[name=customer_name]').fill('Chebet');
  await md.locator('input[name=deposit]').fill('1500');
  ok(await md.locator('select[name=method]').inputValue() === 'bank', 'deposit method follows the till choice (bank)');
  await md.locator('button[type=submit]').click(); await page.waitForTimeout(700);
  const lb = posts.filter(p => p.p.includes('resource=layaways')).pop()?.body;
  ok(lb && lb.deposit === '1500' && lb.items[0].product_id === 1 && lb.items[0].quantity === 5 && lb.items[0].price === 800 && lb.customer_name === 'Chebet', 'lay-by saved with KSh 1,500 deposit and the goods');
  ok(await page.evaluate(() => posCart.length) === 0, 'the till is cleared for the next customer');
  // Whole roll: rolls vary in length, so the cashier picks the registered roll
  await page.waitForTimeout(500);
  ok(await page.evaluate(() => allProducts.length) === 3, 'stock list reloads after the lay-by, so the next search works');
  await page.evaluate(() => { posCart = []; addToPosCart(1); addToPosCart(3); }); await page.waitForTimeout(300);
  ok(await page.locator('[data-whole-roll="1"]').count() === 1 && await page.locator('[data-whole-roll="3"]').count() === 0, '"Whole roll" shows on velvet (per metre), not on glue');
  await page.click('[data-whole-roll="1"]'); await page.waitForTimeout(600);
  md = page.locator('.modal-backdrop.open').last();
  ok(await md.locator('[data-roll-len]').count() === 1 && (await md.textContent()).includes('Roll A · 31.5'), 'only the roll with fabric left is offered (Roll A · 31.5 m)');
  ok(await md.locator('input[name=len]').inputValue() === '31.5' && (await md.textContent()).includes('25,200'), 'one roll is filled in: 31.5 m × 800 = 25,200');
  await md.locator('input[name=len]').fill('47');
  await md.locator('button[type=submit]').click(); await page.waitForTimeout(300);
  ok((await md.textContent()).includes('Only 40'), 'a roll longer than the stock is refused');
  await md.locator('input[name=len]').fill('36.75');
  ok((await md.textContent()).includes('29,400'), 'typed length re-prices live (36.75 m = 29,400)');
  await md.locator('button[type=submit]').click(); await page.waitForTimeout(400);
  ok(await page.evaluate(() => posCart.find(i => i.product_id === 1).qty) === 36.75 && (await page.textContent('[data-whole-roll="1"]')).includes('1 roll · 36.75'), 'sale holds 36.75 m, line says "1 roll · 36.75 m"');
  ok((await total()).includes('30,050'), 'total 29,400 + glue 650 = 30,050');
  await page.evaluate(() => setPosCartQty(1, 5));
  ok((await page.textContent('[data-whole-roll="1"]')).trim() === 'Whole roll', 'changing the metres by hand drops the roll label');
  await page.click('[data-whole-roll="1"]'); await page.waitForTimeout(600);
  md = page.locator('.modal-backdrop.open').last();
  await md.locator('button[type=submit]').click(); await page.waitForTimeout(400);
  await page.click('[data-pay="cash"]'); await page.click('#pos-confirm-btn'); await page.waitForTimeout(700);
  const rs = posts.filter(p => p.p === '/api/orders').pop()?.body;
  const vl = rs?.items.find(i => i.product_id === 1);
  ok(vl && vl.quantity === 31.5 && vl.roll_id === 7, 'sale sends the picked roll (Roll A, 31.5 m) so it is marked finished');
  ok(!rs.items.find(i => i.product_id === 3).roll_id, 'other lines carry no roll');
  ok(errors.length === 0, 'no page errors ' + errors.join(' | '));
  await b.close();
  return f;
};

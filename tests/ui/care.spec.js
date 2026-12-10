// Care pack: practice mode, alerts, paste a stock list, cash-up history, backup copy, customer page.
const { chromium, devices } = require('playwright');
module.exports = async function (BASE) {
  let f = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ FAILED: ') + m); if (!c) f++; };
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 950 } }); const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  const posts = [];
  await page.addInitScript(() => localStorage.setItem('baraka_token', 'fake'));
  await ctx.route('**/api/**', r => { const u = new URL(r.request().url()); const q = u.searchParams; const m = r.request().method(); const J = (j, s = 200) => r.fulfill({ status: s, json: j });
    let body = null; try { body = r.request().postDataJSON(); } catch (_) {}
    if (m !== 'GET') posts.push({ p: u.pathname + u.search, body });
    if (u.pathname === '/api/auth') return J({ admin: { id: 1, username: 'owner', full_name: 'Owner', role: 'owner' } });
    if (u.pathname === '/api/products') return J([{ id: 1, name: 'Velvet Grey', price: 800, unit: 'metre', stock_quantity: 40, is_active: true, category: 'Premium Fabrics', branch_stock: [] }]);
    if (u.pathname === '/api/sales/reports') return J(q.get('type') === 'summary' ? { today: {}, last_7_days: {}, this_month: {} } : []);
    if (u.pathname === '/api/orders' && m === 'POST') return J({ order_id: 9, order_number: '#REAL', total_amount: 800, payment_status: 'paid' }, 201);
    const res = q.get('resource');
    if (res === 'features') return J({ off: [] });
    if (res === 'push') return J({ enabled: true, public_key: 'BAbc', subscribed: false });
    if (res === 'alerts' && m === 'PUT') return J(body);
    if (res === 'alerts') return J({ big_sale: 20000, big_discount: 500, cash_short: 200 });
    if (res === 'cash-history') return J({ limit: 200, people: [{ admin_id: 2, name: 'Mary W', counts: 5, short_times: 2, short_total: 700, over_total: 50, short_7d: 2, warning: true }],
      counts: [{ id: 1, count_date: '2026-11-28', counted_by_name: 'Mary W', difference: -400 }, { id: 2, count_date: '2026-11-27', counted_by_name: 'Mary W', difference: -300 }] });
    if (res === 'cash-count') return J({ date: '2026-11-29', expected: { expected_cash: 5000 }, history: [] });
    if (res === 'messages') return J({ recent: [] });
    return J([]); });
  await page.goto(BASE + '/'); await page.waitForTimeout(1500);
  ok((await page.textContent('#dash-todo')).includes('backup copy'), 'dashboard reminds the owner to save a backup copy to Drive');
  // Practice mode
  await page.click('#my-settings-btn'); await page.click('#practice-btn'); await page.waitForTimeout(200);
  ok(await page.isVisible('#practice-bar'), 'orange PRACTICE MODE bar shows');
  await page.evaluate(() => goToPage('pos')); await page.waitForTimeout(600);
  await page.evaluate(() => { addToPosCart(1); document.getElementById('pos-payment').value = 'cash'; });
  await page.click('#pos-confirm-btn'); await page.waitForTimeout(600);
  ok(!posts.some(p => p.p === '/api/orders'), 'a practice sale is NOT sent to the system');
  ok((await page.textContent('#receipt-sale-id')).includes('PRACTICE'), 'receipt says PRACTICE');
  await page.click('#receipt-close-btn').catch(() => {});
  // Adding a product while practising: it shows on this phone and can be sold.
  await page.evaluate(() => { goToPage('products'); }); await page.waitForTimeout(600);
  await page.evaluate(() => document.getElementById('add-product-btn').click()); await page.waitForTimeout(300);
  await page.fill('#product-name', 'Practice velvet'); await page.selectOption('#product-category', 'Premium Fabrics');
  await page.selectOption('#product-unit', 'metre'); await page.fill('#product-price', '450'); await page.fill('#product-stock', '320');
  await page.click('#product-unit-add'); await page.selectOption('#product-units .u-pick', 'roll'); await page.selectOption('#product-units .u-dir', 'big');
  await page.fill('#product-units .u-per', '64'); await page.fill('#product-units .u-price', '27000');
  await page.click('#product-save-btn'); await page.waitForTimeout(900);
  ok(!posts.some(p => p.p === '/api/products'), 'a practice product is not sent to the real stock');
  ok((await page.textContent('#page-products')).includes('Practice velvet'), 'but it shows in the stock list on this phone');
  await page.evaluate(() => goToPage('pos')); await page.waitForTimeout(700);
  await page.evaluate(() => { const p = allProducts.find(x => x.name === 'Practice velvet'); addToPosCart(p.id); }); await page.waitForTimeout(200);
  await page.evaluate(() => { const el = document.querySelector('[data-unit-sel]'); el.value = 'roll'; el.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(200);
  ok((await page.textContent('#pos-cart-total')).includes('27,000'), 'sold as 1 roll = KSh 27,000');
  await page.click('#pos-confirm-btn'); await page.waitForTimeout(700);
  await page.click('#receipt-close-btn').catch(() => {});
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('baraka_practice_products'))[0].stock_quantity) === 256, 'practice stock goes from 320 m to 256 m after selling a roll');
  await page.click('#practice-off'); await page.waitForTimeout(200);
  ok(!(await page.isVisible('#practice-bar')), 'practice mode switched off');
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('baraka_practice_products') || '[]').length) === 0, 'practice products are cleared when practice stops');
  // Alerts
  if (!(await page.isVisible('#alerts-btn'))) await page.click('#my-settings-btn');
  await page.click('#alerts-btn'); await page.waitForTimeout(500);
  let md = page.locator('.modal-backdrop.open').last();
  ok((await md.textContent()).includes('Turn on alerts on this phone'), 'alerts window offers to turn alerts on');
  await md.locator('input[name=big_sale]').fill('15000'); await md.locator('button[type=submit]').click(); await page.waitForTimeout(300);
  ok(posts.some(p => p.p.includes('resource=alerts') && Number(p.body.big_sale) === 15000), 'owner sets the big-sale alert to KSh 15,000');
  // Paste a stock list
  await page.evaluate(() => goToPage('data')); await page.waitForTimeout(900);
  await page.click('#paste-list-btn'); md = page.locator('.modal-backdrop.open').last();
  await md.locator('textarea').fill('Velvet grey - 800/m - 40\nFoam 4 inch 72x48, 2400 per sheet, qty 12\nContact glue 1L @650 x20');
  await md.locator('button[type=submit]').click(); await page.waitForTimeout(500);
  const prev = await page.textContent('#import-preview');
  ok(/Velvet grey/i.test(prev) && /Foam 4 inch 72x48/.test(prev) && /Contact glue 1L/.test(prev), 'typed list shows in the import preview');
  const parsed = await page.evaluate(() => ['Velvet grey - 800/m - 40', 'Foam 4 inch 72x48, 2400 per sheet, qty 12', 'Contact glue 1L @650 x20'].map(parseStockLine));
  ok(parsed[0].price === 800 && parsed[0].unit === 'metre' && parsed[0].stock === 40 && parsed[1].price === 2400 && parsed[1].unit === 'sheet' && parsed[1].stock === 12 && parsed[2].price === 650 && parsed[2].stock === 20,
    'lines read correctly: ' + JSON.stringify(parsed));
  ok(await page.isVisible('#drive-card'), '"Keep a copy in Google Drive" card on the data page');
  // Cash-up history
  await page.evaluate(() => goToPage('cashup')); await page.waitForTimeout(1200);
  const ch = await page.textContent('#cash-history-card').catch(() => '');
  ok(ch.includes('Mary W was short 2 times in the last 7 days') && ch.includes('700'), 'cash-up history warns: Mary short twice this week');
  ok(errors.length === 0, 'no page errors ' + errors.join(' | '));
  await ctx.close();
  // Customer's own page
  const c2 = await b.newContext({ ...devices['Pixel 7'] }); const p2 = await c2.newPage(); const e2 = []; p2.on('pageerror', e => e2.push(e.message));
  await c2.route('https://aubtwybsclkydyqqciln.supabase.co/**', r => r.fulfill({ json: { name: 'Jane', balance: 3500, deposit: 1000, statement: [], unpaid: [{ ref: '#1050', date: '2026-11-20', owed: 3500, lpo: null }], jobs: [], layaways: [],
    quotes: [{ ref: 'Q-12', total: 18000, valid_until: '2026-12-10', link: 'tok'.repeat(8), date: '2026-11-25' }], shop: { name: 'Baraka West Mini Hardware', phone: '0723 068 125' } } }));
  await c2.route('**/api/business?resource=pay**', r => r.fulfill({ json: { enabled: true } }));
  await p2.goto(BASE + '/b/' + 'x'.repeat(30)); await p2.waitForTimeout(1500);
  const txt = await p2.textContent('body');
  ok(txt.includes('Q-12') && txt.includes('18,000') && txt.includes('1,000'), 'customer page shows the open quotation and the deposit held');
  ok(await p2.isVisible('#pbtn'), 'customer page offers "Pay by M-Pesa" for the balance');
  ok(e2.length === 0, 'no errors on the customer page ' + e2.join(' | '));
  await b.close();
  return f;
};

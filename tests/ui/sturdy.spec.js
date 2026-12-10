// Bulk prices at the till, birthday field + greeting, shared reads and problem reports.
const { chromium } = require('playwright');
module.exports = async function (BASE) {
  let f = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ FAILED: ') + m); if (!c) f++; };
  const b = await chromium.launch(); const page = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
  const posts = []; const gets = {};
  const md = new Date(Date.now() + 3 * 3600e3).toISOString().slice(5, 10);
  await page.addInitScript(() => { localStorage.setItem('baraka_token', 'fake'); window.open = () => null; });
  await page.route('**/api/**', async r => {
    const u = new URL(r.request().url()); const q = u.searchParams; const m = r.request().method(); const J = (j, s = 200) => r.fulfill({ status: s, json: j });
    let body = null; try { body = r.request().postDataJSON(); } catch (_) {}
    if (m !== 'GET') posts.push({ p: u.pathname + u.search, body }); else gets[u.pathname + u.search] = (gets[u.pathname + u.search] || 0) + 1;
    if (u.pathname === '/api/auth') return J({ admin: { id: 1, username: 'owner', full_name: 'Owner', role: 'owner' } });
    if (u.pathname === '/api/products') return J([{ id: 1, name: 'Velvet Grey', price: 800, cost_price: 600, unit: 'metre', stock_quantity: 40, is_active: true, category: 'Premium Fabrics', branch_stock: [], price_breaks: [{ min: 10, price: 750 }, { min: 50, price: 700 }] }]);
    if (u.pathname === '/api/customers' && m === 'POST') return J({ id: 10, ...body }, 201);
    if (u.pathname === '/api/customers') return J([{ id: 9, name: 'Jane Wanjiku', phone: '0711111111', customer_type: 'retail', birthday: '2000-' + md }]);
    if (u.pathname === '/api/sales/reports') return J(q.get('type') === 'summary' ? { today: {}, last_7_days: {}, this_month: {} } : []);
    if (q.get('resource') === 'client-error') return r.fulfill({ status: 204, body: '' });
    if (q.get('resource') === 'branches') return J([{ id: 1, name: 'Kabarnet Branch', is_main: true, is_active: true }]);
    return J([]);
  });
  await page.goto(BASE + '/'); await page.waitForTimeout(2000);
  ok((await page.textContent('#dash-todo').catch(() => '')).includes('Birthdays today') && (await page.textContent('#bday-card')).includes('Jane Wanjiku'), 'dashboard lists today\'s birthday with a greeting button');
  ok((gets['/api/products'] || 0) <= 1, `products downloaded once on opening (${gets['/api/products'] || 0})`);
  // Till: 12 m of velvet -> 750 each
  await page.evaluate(() => goToPage('pos')); await page.waitForTimeout(800);
  await page.evaluate(() => { addToPosCart(1); posCart[0].qty = 12; renderPosCart(); });
  ok(await page.evaluate(() => posPrice(posCart[0])) === 750, '12 m at the till gets the 10 m bulk price (750)');
  ok(await page.evaluate(() => { posCart[0].qty = 3; return posPrice(posCart[0]); }) === 800, '3 m: normal price (800)');
  ok(await page.evaluate(() => { posCart[0].qty = 60; posCart[0].agreed = 780; return posPrice(posCart[0]); }) === 780, 'a hand-agreed price is kept');
  // Product form shows and reads the bulk prices
  await page.evaluate(() => openEditProduct(1)); await page.waitForTimeout(200);
  ok(await page.inputValue('#product-breaks') === '10=750, 50=700', 'product form shows the bulk prices');
  await page.fill('#product-breaks', '5=780, 20 = 720');
  ok(JSON.stringify(await page.evaluate(() => readPriceBreaks())) === '[{"min":5,"price":780},{"min":20,"price":720}]', 'typed bulk prices are read correctly');
  await page.keyboard.press('Escape');
  // Customer form has a birthday field that is sent
  await page.evaluate(() => openAddCustomer()); await page.waitForTimeout(200);
  ok(await page.isVisible('#customer-birthday'), 'customer form has a birthday field');
  // Problem reports
  await page.evaluate(() => setTimeout(() => { throw new Error('test problem 123'); }));
  await page.waitForTimeout(500);
  ok(posts.some(p => p.p.includes('client-error') && /test problem 123/.test(p.body.message) && p.body.version === 'v20'), 'a crash on the phone is reported to the owner');
  ok(errors.filter(e => !/test problem 123/.test(e)).length === 0, 'no other page errors: ' + errors.join(' | '));
  await b.close();
  return f;
};

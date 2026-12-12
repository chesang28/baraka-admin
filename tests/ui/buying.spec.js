// Products tab: owner and manager see each item's buying price and profit; cashiers do not.
const { chromium } = require('playwright');
module.exports = async function (BASE) {
  let f = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ FAILED: ') + m); if (!c) f++; };
  const b = await chromium.launch();
  const P = (id, name, price, cost, group, size) => ({ id, name, price, cost_price: cost, unit: 'piece', stock_quantity: 2, is_active: true, category: 'Cabinetry & Joinery Hardware', branch_stock: [], group_name: group, size });
  const products = [
    P(1, 'Mindy padlock 40mm', 650, 460, 'Padlocks', '40mm'),
    P(2, 'Mindy padlock 50mm', 750, 580, 'Padlocks', '50mm'),
    P(3, 'Mindy padlock 60mm', 850, 0, 'Padlocks', '60mm'),
    P(4, 'Turpentine 1 litre', 350, 250, null, '1 litre'),
    P(5, 'Odd item', 100, 120, null, null),
  ];
  async function open(role, width) {
    const ctx = await b.newContext({ viewport: { width, height: 900 } }); const page = await ctx.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => { localStorage.setItem('baraka_token', 'fake'); });
    await ctx.route('**/api/**', async r => {
      const u = new URL(r.request().url()); const q = u.searchParams; const J = j => r.fulfill({ status: 200, json: j });
      if (u.pathname === '/api/auth') return J({ admin: { id: 1, username: role, full_name: role, role } });
      if (u.pathname === '/api/products') return J(products);
      if (u.pathname === '/api/sales/reports') return J(q.get('type') === 'summary' ? { today: {}, last_7_days: {}, this_month: {} } : []);
      if (q.get('resource') === 'branches') return J([{ id: 1, name: 'Kabarnet Branch', is_main: true, is_active: true }]);
      return J([]);
    });
    await page.goto(BASE + '/'); await page.waitForTimeout(1800);
    await page.evaluate(() => goToPage('products')); await page.waitForTimeout(800);
    return { page, ctx, errors };
  }
  const visibleText = (page, sel) => page.$$eval(sel, els => els.filter(e => e.offsetParent !== null).map(e => e.innerText.replace(/\s+/g, ' ').trim()));
  // Owner, computer
  let { page, ctx, errors } = await open('owner', 1280);
  const head = await page.evaluate(() => [...document.getElementById('products-tbody').closest('table').querySelectorAll('thead th')].filter(x => x.offsetParent !== null).map(x => x.innerText).join('|'));
  ok(/Buying price/i.test(head), 'owner sees a "Buying price" column: ' + head);
  let rows = await visibleText(page, '#products-tbody > tr');
  const tu = rows.find(r => /Turpentine/.test(r)) || '';
  ok(/250/.test(tu) && /Profit (KES|KSh)\s?100 \(29%\)/.test(tu), 'item row shows buying price 250 and profit 100 (29%): ' + tu);
  const pad = rows.find(r => /Padlocks/.test(r)) || '';
  ok(/460/.test(pad) && /580/.test(pad) && /1 not set/.test(pad), 'family row shows buying price range and how many are not set');
  ok(/Loss/.test(rows.find(r => /Odd item/.test(r)) || ''), 'selling below buying price shows as a loss');
  await page.click('#products-tbody > tr:has-text("Padlocks")');
  rows = await visibleText(page, '#products-tbody > tr');
  ok(rows.some(r => /60mm/.test(r) && /—/.test(r)), 'a size without a buying price shows a dash');
  await page.setViewportSize({ width: 390, height: 800 }); await page.evaluate(() => renderProductsTable()); await page.waitForTimeout(200);
  const cards = await visibleText(page, '#products-mobile-list .m-card');
  ok(cards.some(c => /Turpentine/.test(c) && /Buys at (KES|KSh)\s?250/.test(c)), 'phone card shows "Buys at" for the owner');
  ok(errors.length === 0, 'no page errors (owner): ' + errors.join(' | '));
  await ctx.close();
  // Cashier
  ({ page, ctx, errors } = await open('cashier', 1280));
  const th = await page.evaluate(() => [...document.getElementById('products-tbody').closest('table').querySelectorAll('thead th')].filter(x => x.offsetParent !== null).map(x => x.innerText).join('|'));
  ok(!/Buying price/i.test(th), 'cashier does not see the buying price column');
  rows = await visibleText(page, '#products-tbody > tr');
  ok(!rows.some(r => /Profit|Loss/.test(r)), 'cashier sees no profit figures');
  ok(errors.length === 0, 'no page errors (cashier): ' + errors.join(' | '));
  await ctx.close(); await b.close();
  return f;
};

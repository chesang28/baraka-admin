// Product families: sizes of one product show as one row in the stock list and open to list every size.
const { chromium } = require('playwright');
module.exports = async function (BASE) {
  let f = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ FAILED: ') + m); if (!c) f++; };
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
  const puts = [];
  await page.addInitScript(() => { localStorage.setItem('baraka_token', 'fake'); });
  const P = (id, name, price, stock, group, size) => ({ id, name, price, cost_price: 0, unit: 'piece', stock_quantity: stock, is_active: true, category: 'Mattresses & Cushions', branch_stock: [], group_name: group, size });
  const products = [
    P(1, 'Johari mattress 3.5 x 6, 6 inch, Flower HD', 4500, 8, 'Johari mattresses', '3.5 ft x 6 ft x 6 in'),
    P(2, 'Johari mattress 4 x 6, 6 inch, quilted', 6500, 4, 'Johari mattresses', '4 ft x 6 ft x 6 in'),
    P(3, 'Johari mattress 5 x 6, 10 inch, Premium HD', 14000, 0, 'Johari mattresses', '5 ft x 6 ft x 10 in'),
    P(4, 'Duvet', 2700, 0, null, null),
    P(5, 'Throw pillow', 600, 3, 'Pillows', null),
  ];
  await ctx.route('**/api/**', async r => {
    const u = new URL(r.request().url()); const q = u.searchParams; const m = r.request().method(); const J = (j, s = 200) => r.fulfill({ status: s, json: j });
    if (m === 'PUT') { puts.push(r.request().postDataJSON()); return J({ ok: true }); }
    if (u.pathname === '/api/auth') return J({ admin: { id: 1, username: 'owner', full_name: 'Owner', role: 'owner' } });
    if (u.pathname === '/api/products') return J(products);
    if (u.pathname === '/api/sales/reports') return J(q.get('type') === 'summary' ? { today: {}, last_7_days: {}, this_month: {} } : []);
    if (q.get('resource') === 'branches') return J([{ id: 1, name: 'Kabarnet Branch', is_main: true, is_active: true }]);
    return J([]);
  });
  await page.goto(BASE + '/'); await page.waitForTimeout(1800);
  await page.evaluate(() => goToPage('products')); await page.waitForTimeout(800);
  const rows = await page.$$eval('#products-tbody > tr', trs => trs.filter(t => t.style.display !== 'none').map(t => t.innerText.replace(/\s+/g, ' ').trim()));
  ok(rows.length === 3, `3 rows shown before opening (Johari family, Duvet, Throw pillow): ${rows.length}`);
  const jo = rows.find(r => /Johari mattresses/.test(r)) || '';
  ok(/3 sizes/.test(jo), 'Johari shows as one row with "3 sizes"');
  ok(/4,500/.test(jo) && /14,000/.test(jo), 'family row shows the price range');
  ok(/\b12\b/.test(jo) && /2 of 3 in stock/.test(jo), 'family row adds up stock (12) and says 2 of 3 in stock');
  const tp = rows.find(r => /Throw pillow/.test(r)) || '';
  ok(tp && !/sizes/.test(tp), 'a family with one product shows as a normal row');
  await page.click('#products-tbody > tr:has-text("Johari mattresses")');
  const open = await page.$$eval('#products-tbody > tr', trs => trs.filter(t => t.style.display !== 'none').length);
  ok(open === 6, `clicking the family opens its 3 sizes (${open} rows)`);
  await page.click('#products-tbody > tr:has-text("Johari mattresses")');
  ok(await page.$$eval('#products-tbody > tr', trs => trs.filter(t => t.style.display !== 'none').length) === 3, 'clicking again closes it');
  await page.fill('#product-search', '10 inch'); await page.evaluate(() => renderProductsTable());
  const s = await page.$$eval('#products-tbody > tr', trs => trs.filter(t => t.style.display !== 'none').map(t => t.innerText));
  ok(s.length === 1 && /Premium HD/.test(s[0]), 'searching finds the single size inside a family');
  await page.fill('#product-search', ''); await page.evaluate(() => renderProductsTable());
  // Form: family field filled, suggestions offered, sent on save
  await page.evaluate(() => openEditProduct(2)); await page.waitForTimeout(200);
  ok(await page.inputValue('#product-group') === 'Johari mattresses', 'edit form shows the family');
  ok(await page.$$eval('#product-group-list option', o => o.map(x => x.value).join('|')) === 'Johari mattresses|Pillows', 'family box suggests existing families');
  await page.fill('#product-group', 'Johari mattresses ');
  await page.click('#product-save-btn');
  await page.waitForTimeout(500);
  ok(puts.some(p => p.group_name === 'Johari mattresses'), 'saving sends the family name');
  // Phone view
  await page.setViewportSize({ width: 390, height: 800 }); await page.evaluate(() => renderProductsTable()); await page.waitForTimeout(200);
  const cards = await page.$$eval('#products-mobile-list > .m-card', c => c.map(x => x.innerText.replace(/\s+/g, ' ')));
  ok(cards.length === 3 && cards.some(c => /Johari mattresses/.test(c) && /3 sizes/.test(c)), 'phone list also shows the family as one card');
  ok(errors.length === 0, 'no page errors: ' + errors.join(' | '));
  await b.close();
  return f;
};

// A simpler system with nothing removed: ~12 menu entries with tabs, owner switches,
// a calmer till, task buttons on the dashboard, bigger text.
const { chromium, devices } = require('playwright');
module.exports = async function (BASE) {
  let f = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ FAILED: ') + m); if (!c) f++; };
  const b = await chromium.launch();
  let off = [];
  const run = async (role, opts) => {
    const ctx = await b.newContext(opts); const page = await ctx.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => localStorage.setItem('baraka_token', 'fake'));
    await ctx.route('**/api/**', r => { const u = new URL(r.request().url()); const q = u.searchParams; const J = j => r.fulfill({ json: j }); const m = r.request().method();
      let body = null; try { body = r.request().postDataJSON(); } catch (_) {}
      if (u.pathname === '/api/auth') return J({ admin: { id: 1, username: role, full_name: role, role } });
      if (u.pathname === '/api/sales/reports') return J(q.get('type') === 'summary' ? { today: {}, last_7_days: {}, this_month: {} } : []);
      if (q.get('resource') === 'features' && m === 'PUT') { off = body.off; return J({ off }); }
      if (q.get('resource') === 'features') return J({ off });
      if (q.get('resource') === 'messages') return J({ recent: [] });
      if (q.get('resource') === 'report') return J({ date: '2026-11-28', report: { revenue: 18450, transactions: 9, gross_profit: 5200, money_in: { cash: 10000, mpesa: 8450 } }, cash: { expected_cash: 9500 }, owed_to_shop: 4500, overdue_customers: 1, reorder_count: 3 });
      return J([]); });
    await page.goto(BASE + '/'); await page.waitForTimeout(1500);
    return { page, ctx, errors };
  };
  const visible = (page) => page.evaluate(() => [...document.querySelectorAll('#sidebar .nav-item')].filter(n => n.offsetParent !== null).map(n => n.dataset.page || 'hub:' + n.dataset.hub));
  let { page, ctx, errors } = await run('owner', { viewport: { width: 1280, height: 860 } });
  let shown = await visible(page);
  ok(shown.length === 14, `owner menu has 14 entries instead of ~30 (${shown.length}): ${shown.join(', ')}`);
  await page.click('.hub-item[data-hub="buying"]'); await page.waitForTimeout(500);
  const tabs = await page.locator('#hub-tabs button').allInnerTexts();
  ok(await page.isVisible('#page-reorder.active') && tabs.length === 6, `"Buying & stock" opens Reorder with 6 tabs: ${tabs.join(' | ')}`);
  await page.click('#hub-tabs [data-hub-page="suppliers"]'); await page.waitForTimeout(400);
  ok(await page.isVisible('#page-suppliers.active'), 'a tab switches to Suppliers');
  ok(await page.evaluate(() => document.querySelector('.hub-item[data-hub="buying"]').classList.contains('active')), 'the menu entry stays highlighted');
  await page.click('.hub-item[data-hub="today"]'); await page.waitForTimeout(400);
  const todayTabs = await page.locator('#hub-tabs button').allInnerTexts();
  ok(todayTabs.some(t => /Bills/.test(t)), '"Money today" has a Bills & money ahead tab: ' + todayTabs.join(' | '));
  await page.fill('#menu-search', 'profit'); await page.waitForTimeout(150);
  ok((await visible(page)).includes('jobprofit'), 'menu search still finds every page');
  await page.fill('#menu-search', ''); await page.dispatchEvent('#menu-search', 'input');
  // Dashboard
  await page.evaluate(() => goToPage('dashboard')); await page.waitForTimeout(400);
  ok(await page.locator('#task-grid button').count() === 6 && !(await page.isVisible('#dash-quick-actions')), 'dashboard: 6 task buttons; charts and extras folded');
  await page.click('#dash-more-btn');
  ok(await page.isVisible('#dash-quick-actions'), '"Show more" brings everything back');
  // Till
  await page.evaluate(() => goToPage('pos')); await page.waitForTimeout(500);
  ok(!(await page.isVisible('#till-tools')) && !(await page.isVisible('#till-hold')), 'till: extras folded under "More options"');
  await page.click('#till-more-btn');
  ok(await page.isVisible('#till-tools') && await page.isVisible('#till-hold'), '"More options" shows cut, service, return, hold');
  await page.selectOption('#pos-payment', 'mpesa');
  // Switches
  await page.click('#my-settings-btn'); await page.click('#features-btn'); await page.waitForTimeout(300);
  const md = page.locator('.modal-backdrop.open').last();
  await md.locator('input[value="layaways"]').uncheck(); await md.locator('input[value="hold"]').uncheck(); await md.locator('button[type=submit]').click(); await page.waitForTimeout(400);
  ok(off.includes('layaways') && off.includes('hold'), 'owner switches off lay-by and "hold a sale"');
  await page.click('.hub-item[data-hub="work"]'); await page.waitForTimeout(400);
  const t2 = await page.locator('#hub-tabs button').allInnerTexts();
  ok(!t2.some(t => /lay/i.test(t)), 'lay-by tab is gone from "Jobs & delivery": ' + t2.join(' | '));
  await page.evaluate(() => goToPage('pos')); await page.waitForTimeout(300);
  ok(!(await page.isVisible('#till-hold')), '"Hold" button hidden at the till');
  await page.reload(); await page.waitForTimeout(1500);
  await page.evaluate(() => goToPage('pos')); await page.waitForTimeout(400);
  ok(await page.inputValue('#pos-payment') === 'mpesa', 'the till remembers the last payment method');
  await page.click('#my-settings-btn'); await page.click('#big-text-btn');
  ok(await page.evaluate(() => document.documentElement.classList.contains('big-text')), 'bigger text switched on');
  let wa = '';
  await page.exposeFunction('noteWa2', (u) => { wa = decodeURIComponent(u); });
  await page.evaluate(() => { window.open = (u) => { window.noteWa2(String(u || '')); return null; }; goToPage('dashboard'); });
  await page.waitForTimeout(300);
  await page.click('#wa-summary-btn'); await page.waitForTimeout(500);
  ok(wa.includes('Baraka West') && wa.includes('Drawer should have'), 'today\'s summary opens in WhatsApp');
  await page.evaluate(() => goToPage('pos')); await page.waitForTimeout(600);
  await page.click('#page-pos .help-q'); await page.waitForTimeout(200);
  ok((await page.locator('.modal-backdrop.open').last().textContent()).includes('More options'), '"?" explains the till in plain words');
  ok(errors.length === 0, 'no page errors (owner) ' + errors.join(' | '));
  await ctx.close();
  // Cashier on a phone: fewer entries; switched-off parts stay off
  ({ page, ctx, errors } = await run('cashier', { ...devices['Pixel 7'] }));
  shown = await visible(page);
  ok(!shown.includes('hub:owner') && !shown.includes('hub:online') && shown.length <= 12, 'cashier menu is shorter still: ' + shown.join(', '));
  ok(!(await page.evaluate(() => document.querySelector('[data-task="4"]').offsetParent)), 'cashier does not get the "Stock arrived" task');
  ok(errors.length === 0, 'no page errors (cashier) ' + errors.join(' | '));
  await b.close();
  off = [];
  return f;
};

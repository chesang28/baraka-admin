// Big pack screens: M-Pesa prompt at the till, referral + LPO, colours, designs, reorder,
// job profit, institutions, staff performance, tax details, reminders.
const { chromium } = require('playwright');
module.exports = async function (BASE) {
  let f = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ FAILED: ') + m); if (!c) f++; };
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } }); const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  let promptAnswer = '0712345678';
  page.on('dialog', d => d.type() === 'prompt' ? d.accept(promptAnswer) : d.accept());
  const posts = []; let wa = '';
  await page.exposeFunction('noteWa', (u) => { wa = decodeURIComponent(u); });
  await page.addInitScript(() => { localStorage.setItem('baraka_token', 'fake'); localStorage.setItem('baraka_till_more', '1'); window.open = (u) => { window.noteWa(String(u || '')); return null; }; });
  let mpesaPolls = 0;
  const day = (n) => new Date(Date.now() - n * 86400000).toISOString();
  await ctx.route('**/api/**', async r => {
    const u = new URL(r.request().url()); const q = u.searchParams; const m = r.request().method(); const J = (j, s = 200) => r.fulfill({ status: s, json: j });
    let body = null; try { body = r.request().postDataJSON(); } catch (_) {}
    if (m !== 'GET') posts.push({ p: u.pathname + u.search, body });
    if (u.pathname === '/api/auth') return J({ admin: { id: 1, username: 'owner', full_name: 'Owner', role: 'owner' } });
    if (u.pathname === '/api/products') return J([{ id: 1, name: 'Velvet Grey', price: 800, cost_price: 600, unit: 'metre', stock_quantity: 40, is_active: true, category: 'Premium Fabrics', branch_stock: [] }]);
    if (u.pathname === '/api/customers') return J([{ id: 9, name: 'Kabarnet High School', phone: '0711222333', customer_type: 'institution', balance: 56000 }, { id: 10, name: 'Jane Wanjiku', phone: '0722000111', customer_type: 'retail', balance: 0 }]);
    if (u.pathname === '/api/orders' && m === 'POST') return J({ order_id: 60, order_number: '#1059', invoice_number: 'INV-1059', total_amount: 1600, payment_status: 'paid', referral: { awarded: true, amount: 300, buyer: true } }, 201);
    if (u.pathname === '/api/orders' && q.get('unpaid') === '1') return J([{ id: 55, invoice_number: 'INV-1054', lpo_number: 'LPO/118', total_amount: 56000, amount_paid: 0, created_at: day(20) }]);
    if (u.pathname === '/api/orders') return J([]);
    if (u.pathname === '/api/sales/reports') return J(q.get('type') === 'summary' ? { today: {}, last_7_days: {}, this_month: {} } : []);
    const res = q.get('resource');
    if (res === 'mpesa' && m === 'POST') return J({ id: 5, status: 'pending', amount: 1600 }, 201);
    if (res === 'mpesa') { mpesaPolls++; return J(mpesaPolls < 2 ? { id: 5, status: 'pending' } : { id: 5, status: 'paid', receipt: 'SKA1B2C3D4', amount: 1600 }); }
    if (res === 'referral' && m === 'POST') return J({ code: 'JANE482' });
    if (res === 'referral') return J({ enabled: true, amount: 300 });
    if (res === 'colours' && m === 'GET') return J([{ id: 1, product_id: 1, name: 'Emerald', image_url: null, in_stock: true }]);
    if (res === 'colours') return J({ id: 2 }, m === 'POST' ? 201 : 200);
    if (res === 'designs' && m === 'GET') return J([{ id: 1, name: 'L-shaped 5-seater', from_price: 45000, sizes: '7 ft × 5 ft', is_published: true }]);
    if (res === 'reorder-suppliers') return J([{ supplier_id: 4, supplier_name: 'Eldoret Foam', supplier_phone: '0700111222', total: 20000, items: [{ product_id: 1, name: 'Velvet Grey', unit: 'metre', stock: 4, days_left: 6, suggested_qty: 25, last_cost: 600 }] }]);
    if (res === 'supplier-orders') return J({ id: 3 }, 201);
    if (res === 'job-profit') return J({ jobs: [{ job_id: 7, title: '3-seater re-upholstery', customer_name: 'Jane', status: 'collected', price: 12000, materials: 4800, labour: 2000, profit: 5200, margin_pct: 43.3 }] });
    if (res === 'jobs' && m === 'PUT') return J({ id: 7 });
    if (res === 'jobs') return J([{ id: 7, title: '3-seater sofa', customer_name: 'Jane Wanjiku', phone: '0722000111', status: 'ready', ready_at: day(4), quoted_amount: 12000, amount_paid: 8000 },
      { id: 3, title: 'Dining chairs', customer_name: 'Peter Kibet', phone: '0733000111', status: 'collected', collected_at: day(185), quoted_amount: 6000, amount_paid: 6000 }]);
    if (res === 'staff-performance') return J({ percent: 2, staff: [{ admin_id: 1, name: 'Mary W', role: 'cashier', sales: 50000, transactions: 31, discounts: 400, returns: 0, jobs_done: 0, commission: 1000 }] });
    if (res === 'etims' && m === 'PUT') return J(body);
    if (res === 'etims') return J({});
    if (res === 'staff') return J([]);
    if (res === 'messages') return J({ recent: [], sms_ready: false });
    if (res === 'branches') return J([{ id: 1, name: 'Kabarnet Branch', is_main: true, is_active: true }]);
    if (res === 'deposits') return J(q.get('customer_id') ? { balance: 0, history: [], loyalty: { enabled: false } } : []);
    return J([]);
  });
  await page.goto(BASE + '/'); await page.waitForTimeout(2000);
  const rem = await page.textContent('#remind-card').catch(() => '');
  ok(rem.includes('Jane Wanjiku') && rem.includes('Remind to collect') && rem.includes('Peter Kibet') && rem.includes('Say hello'), 'dashboard reminders: collect the ready sofa + 6-month hello');
  await page.click('[data-remind="ready:7"]');
  ok(wa.includes('ready for collection') && wa.includes('4,000'), 'reminder message includes the KSh 4,000 balance');
  // Till: referral + LPO + M-Pesa prompt
  await page.evaluate(() => goToPage('pos')); await page.waitForTimeout(700);
  await page.evaluate(() => { addToPosCart(1); posCart[0].qty = 2; document.getElementById('pos-selected-customer-id').value = '9'; document.getElementById('pos-customer-summary-text').textContent = 'Kabarnet High School'; renderPosCart(); });
  await page.waitForTimeout(500);
  ok(await page.isVisible('#pos-lpo'), 'LPO box shows for a school');
  await page.fill('#pos-lpo', 'LPO/2026/118'); await page.fill('#pos-referral', 'jane482');
  await page.selectOption('#pos-payment', 'mpesa'); await page.waitForTimeout(200);
  await page.click('#stk-btn'); await page.waitForTimeout(300);
  ok((await page.textContent('#stk-note')).includes('Waiting'), 'till waits while the customer enters their PIN');
  await page.waitForTimeout(7000);
  const sale = posts.filter(p => p.p === '/api/orders').pop()?.body;
  ok(sale && sale.lpo_number === 'LPO/2026/118' && sale.referral_code === 'jane482', 'sale sent with the LPO number and referral code');
  ok(posts.some(p => p.p.includes('resource=mpesa') && p.body.phone === '0712345678' && p.body.amount === 1600), 'M-Pesa prompt sent for KSh 1,600');
  ok(sale && sale.mpesa_reference === 'SKA1B2C3D4', 'paid prompt fills the M-Pesa code and confirms the sale by itself');
  await page.click('#receipt-close-btn').catch(() => {});
  // Colours from the product form
  await page.evaluate(() => openEditProduct(1)); await page.waitForTimeout(300);
  ok(await page.isVisible('#colours-btn'), '"Colours" button on the product form');
  await page.click('#colours-btn'); await page.waitForTimeout(500);
  let md = page.locator('.modal-backdrop.open').last();
  ok((await md.textContent()).includes('Emerald'), 'colour list shows Emerald');
  await md.locator('input[name=name]').fill('Royal blue'); await md.locator('#col-add').click(); await page.waitForTimeout(500);
  ok(posts.some(p => p.p.includes('resource=colours') && p.body.name === 'Royal blue' && p.body.product_id === 1), 'new colour saved');
  await page.evaluate(() => document.querySelectorAll('.modal-backdrop.open').forEach(x => x.classList.remove('open')));
  // Reorder
  await page.evaluate(() => goToPage('reorder')); await page.waitForTimeout(600);
  ok((await page.textContent('#page-reorder')).includes('Eldoret Foam'), 'reorder list grouped under Eldoret Foam');
  await page.click('[data-ro-wa="0"]');
  ok(wa.includes('Velvet Grey — 25 m'), 'order sent to the supplier on WhatsApp');
  await page.click('[data-ro-order="0"]'); await page.waitForTimeout(300);
  ok(posts.some(p => p.p.includes('supplier-orders') && p.body.supplier_id === 4 && p.body.items[0].quantity === 25), 'supplier order created from the list');
  // Job profit
  await page.evaluate(() => goToPage('jobprofit')); await page.waitForTimeout(600);
  ok((await page.textContent('#page-jobprofit')).includes('5,200'), 'job profit shows KSh 5,200 on the sofa job');
  await page.fill('[data-jp-labour="7"]', '2500'); await page.dispatchEvent('[data-jp-labour="7"]', 'change'); await page.waitForTimeout(300);
  ok(posts.some(p => p.p.includes('resource=jobs&id=7') && p.body.labour_cost === 2500), 'labour cost changed to KSh 2,500');
  // Institutions
  await page.evaluate(() => goToPage('institutions')); await page.waitForTimeout(800);
  const inst = await page.textContent('#page-institutions');
  ok(inst.includes('Kabarnet High School') && inst.includes('LPO/118') && inst.includes('56,000'), 'institutions page: school owes KSh 56,000 with LPO');
  await page.click('[data-inst-wa="0"]');
  ok(wa.includes('LPO LPO/118') && wa.includes('Total due'), 'statement with LPO numbers sent on WhatsApp');
  // Staff performance + referral settings
  await page.evaluate(() => goToPage('staffperf')); await page.waitForTimeout(800);
  ok((await page.textContent('#page-staffperf')).includes('Mary W') && (await page.textContent('#page-staffperf')).includes('1,000'), 'staff performance with KSh 1,000 commission');
  ok(await page.isVisible('#ref-form'), 'referral reward settings shown');
  // Tax details on the Staff page
  await page.evaluate(() => goToPage('staff')); await page.waitForTimeout(900);
  await page.fill('#tax-form input[name=pin]', 'P051234567X'); await page.click('#tax-form button'); await page.waitForTimeout(300);
  ok(posts.some(p => p.p.includes('resource=etims') && p.body.kra_pin === 'P051234567X'), 'KRA PIN saved');
  ok(errors.length === 0, 'no page errors ' + errors.join(' | '));
  await b.close();
  return f;
};

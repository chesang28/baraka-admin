/* Baraka admin — a simpler system, with nothing removed.
   - Menu: the everyday pages, then related pages share one entry with tabs at the top of the screen.
   - The owner can switch off parts he does not use (hidden on every staff phone, switched back on any time).
   - The till shows only what every sale needs; the rest is under "More options".
   - Dashboard: the big three numbers, to-do and task buttons first; charts under "Show more".
   - Bigger text option. Loaded last. */

const MENU_TOP = ['dashboard', 'pos', 'sales', 'customers', 'products', 'quotations', 'weborders'];
const HUBS = [
  ['work', 'Jobs & delivery', ['jobs', 'deliveries', 'layaways'], '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z"/>'],
  ['custmoney', 'Customer money', ['credit', 'deposits', 'institutions'], '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>'],
  ['today', 'Money today', ['cashup', 'expenses', 'forecast', 'mpesa', 'workers'], '<path d="M12 3v18"/><path d="M17 7H9.5a3 3 0 0 0 0 6h5a3 3 0 0 1 0 6H6"/>'],
  ['buying', 'Buying & stock', ['reorder', 'supplierorders', 'suppliers', 'stocktake', 'offcuts', 'slowstock'], '<path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 7v10l9 4 9-4V7"/>'],
  ['reports', 'Reports', ['reports', 'analytics', 'jobprofit', 'staffperf'], '<path d="M4 19h16"/><path d="M7 15l4-4 3 3 5-6"/>'],
  ['online', 'Website', ['website', 'campaign'], '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'],
  ['owner', 'Owner', ['staff', 'activity', 'data'], '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>'],
];
// Which page belongs to which switch (pages not listed are always on).
const FEATURE_PAGES = { quotations: 'quotations', jobs: 'jobs', layaways: 'layaways', deliveries: 'deliveries', deposits: 'deposits', institutions: 'institutions',
  offcuts: 'offcuts', workers: 'workers', campaign: 'campaign', forecast: 'forecast', slowstock: 'slowstock', website: 'website', weborders: 'weborders',
  mpesacheck: 'mpesa', jobprofit: 'jobprofit', staffperf: 'staffperf' };
const FEATURE_LABELS = { quotations: 'Quotations', jobs: 'Workshop jobs', layaways: 'Lay-by (pay in parts)', deliveries: 'Deliveries', deposits: 'Customer deposits',
  institutions: 'Schools & institutions', offcuts: 'Offcuts & rolls', workers: 'Workers & wages', campaign: 'Offers to customers (campaigns)', forecast: 'Money forecast',
  slowstock: 'Slow stock', website: 'Website settings', weborders: 'Website orders', mpesacheck: 'M-Pesa statement check', referrals: 'Referral codes',
  designs: 'Made-to-order designs', cut: 'Till: cut to size', services: 'Till: services & labour', returns: 'Till: returns & exchanges', hold: 'Till: hold a sale',
  jobprofit: 'Job profit', staffperf: 'Staff performance' };
let featuresOff = new Set((() => { try { return JSON.parse(localStorage.getItem('baraka_features_off') || '[]'); } catch (_) { return []; } })());
const featureOn = (k) => !featuresOff.has(k);
window.featureOn = featureOn;

const menuNavOf = (p) => document.querySelector(`#sidebar .nav-item[data-page="${p}"]`);
const menuPageAllowed = (p) => { const n = menuNavOf(p); return !!n && n.style.display !== 'none' && !n.classList.contains('feature-off'); };

/* ═══════════ Menu ═══════════ */
(function buildMenu() {
  const sb = document.getElementById('sidebar');
  const dash = menuNavOf('dashboard');
  if (!sb || !dash || document.getElementById('menu-top')) return;
  document.head.insertAdjacentHTML('beforeend', `<style>
    #menu-pages{display:none;} #sidebar.menu-searching #menu-pages{display:block;} #sidebar.menu-searching .hub-item{display:none !important;}
    .nav-item.feature-off{display:none !important;}
    #hub-tabs{display:none; gap:6px; flex-wrap:wrap; margin:0 0 18px;} #hub-tabs.on{display:flex;}
    #hub-tabs button{border:1px solid var(--line); background:var(--paper, #fff); color:var(--charcoal); border-radius:999px; padding:7px 14px; font:inherit; font-size:13.5px; cursor:pointer;}
    #hub-tabs button.active{background:var(--espresso); color:var(--alabaster); border-color:transparent; font-weight:600;}
    .till-more-hidden{display:none !important;}
    .dash-more-hidden{display:none !important;}
    html.big-text{font-size:112%;} html.big-text body{font-size:16.5px;}
    #task-grid{display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:12px; margin-bottom:22px;}
    #task-grid button{display:flex; flex-direction:column; align-items:flex-start; gap:6px; padding:16px; border-radius:14px; border:1px solid var(--line); background:var(--paper, #fff); color:var(--charcoal); font:inherit; cursor:pointer; text-align:left;}
    #task-grid button b{font-size:15.5px;} #task-grid button span{font-size:12.5px; color:var(--muted);} #task-grid .ic{font-size:22px;}
  </style>`);
  const top = document.createElement('div'); top.id = 'menu-top';
  dash.parentElement.insertBefore(top, dash);
  MENU_TOP.forEach(p => { const n = menuNavOf(p); if (n) top.appendChild(n); });
  HUBS.forEach(([key, label, pages, icon]) => {
    const h = document.createElement('div');
    h.className = 'nav-item hub-item'; h.dataset.hub = key;
    h.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${icon}</svg>${label}`;
    h.addEventListener('click', () => { const first = pages.find(menuPageAllowed); if (first) goToPage(first); });
    top.appendChild(h);
  });
  // Every page's own menu entry is kept (search finds them; other screens still use them), just out of sight.
  const rest = document.createElement('div'); rest.id = 'menu-pages';
  top.after(rest);
  sb.querySelectorAll('.nav-item[data-page]').forEach(n => { if (!n.closest('#menu-top')) rest.appendChild(n); });
  sb.querySelectorAll('.nav-section, .menu-group').forEach(s => s.remove());
  document.querySelector('.main')?.insertAdjacentHTML('afterbegin', '<div id="hub-tabs" role="tablist"></div>');
  refreshMenu();
})();

function menuHubOf(page) { return HUBS.find(h => h[2].includes(page)); }
function refreshMenu() {
  document.querySelectorAll('#sidebar .nav-item[data-page]').forEach(n => {
    const key = Object.keys(FEATURE_PAGES).find(k => FEATURE_PAGES[k] === n.dataset.page);
    n.classList.toggle('feature-off', !!key && !featureOn(key));
  });
  const active = document.querySelector('.page.active')?.id?.replace('page-', '');
  HUBS.forEach(([key, , pages]) => {
    const h = document.querySelector(`.hub-item[data-hub="${key}"]`);
    if (!h) return;
    h.style.display = pages.some(menuPageAllowed) ? '' : 'none';
    h.classList.toggle('active', pages.includes(active));
  });
  // Tabs at the top for the pages that share one menu entry.
  const tabs = document.getElementById('hub-tabs');
  const hub = menuHubOf(active);
  const list = hub ? hub[2].filter(menuPageAllowed) : [];
  if (!tabs) return;
  tabs.classList.toggle('on', list.length > 1);
  tabs.innerHTML = list.length > 1 ? list.map(p => `<button type="button" role="tab" data-hub-page="${p}" class="${p === active ? 'active' : ''}">${escapeHtml(typeof navLabel === 'function' ? navLabel(p) : p)}</button>`).join('') : '';
}
window.refreshMenu = refreshMenu;
document.addEventListener('click', (e) => { const b = e.target.closest('[data-hub-page]'); if (b) goToPage(b.dataset.hubPage); });
const _applyRoleMenu = window.applyRole;
window.applyRole = applyRole = function () { const r = _applyRoleMenu.apply(this, arguments); setTimeout(() => { refreshMenu(); applyFeatures(); }, 0); return r; };
const _onPageOpenMenu = window.onPageOpen;
window.onPageOpen = function (page) {
  const key = Object.keys(FEATURE_PAGES).find(k => FEATURE_PAGES[k] === page);
  if (key && !featureOn(key)) { showToast(`${FEATURE_LABELS[key]} is switched off. The owner can switch it on in ⚙ My settings.`); return goToPage('dashboard'); }
  _onPageOpenMenu(page); refreshMenu(); applyFeatures();
};
document.getElementById('menu-search')?.addEventListener('input', (e) => {
  document.getElementById('sidebar').classList.toggle('menu-searching', !!e.target.value.trim());
});

/* ═══════════ Switches: hide what is not used (owner, for every phone) ═══════════ */
function applyFeatures() {
  const hide = (sel, off) => document.querySelectorAll(sel).forEach(el => el.classList.toggle('feature-off-el', off));
  hide('#till-cut', !featureOn('cut')); hide('#till-service', !featureOn('services')); hide('#till-return', !featureOn('returns'));
  hide('#till-hold, #till-held', !featureOn('hold')); hide('#pos-referral, #ref-chip', !featureOn('referrals'));
  hide('#designs-card', !featureOn('designs')); hide('#till-layby', !featureOn('layaways'));
  hide('#till-deliver', !featureOn('deliveries')); const dl = document.getElementById('till-deliver')?.closest('label'); if (dl) dl.classList.toggle('feature-off-el', !featureOn('deliveries'));
}
document.head.insertAdjacentHTML('beforeend', '<style>.feature-off-el{display:none !important;}</style>');
async function loadFeatures() {
  try {
    const f = await api('/business?resource=features', { noCache: true });
    featuresOff = new Set(f.off || []);
    try { localStorage.setItem('baraka_features_off', JSON.stringify([...featuresOff])); } catch (_) {}
  } catch (_) {}
  refreshMenu(); applyFeatures();
}
function openFeatures() {
  const m = openModal({ title: 'Parts of the system you use', submitLabel: 'Save', wide: true,
    body: `<p style="font-size:13.5px; margin:-4px 0 12px;">Untick what the shop does not use — it disappears from every staff phone. <b>Nothing is deleted</b>: tick it again any day and it comes back with all its records.</p>
      <div style="display:grid; grid-template-columns:repeat(auto-fill,minmax(230px,1fr)); gap:6px 14px;">
      ${Object.entries(FEATURE_LABELS).map(([k, l]) => `<label style="display:flex; gap:8px; align-items:center; font-size:14px; text-transform:none; letter-spacing:0; color:inherit; margin:0; padding:4px 0;"><input type="checkbox" name="f" value="${k}" ${featureOn(k) ? 'checked' : ''}> ${escapeHtml(l)}</label>`).join('')}</div>`,
    onSubmit: async (form) => {
      const off = [...form.querySelectorAll('input[name=f]')].filter(i => !i.checked).map(i => i.value);
      const r = await api('/business?resource=features', { method: 'PUT', body: JSON.stringify({ off }) });
      featuresOff = new Set(r.off);
      try { localStorage.setItem('baraka_features_off', JSON.stringify(r.off)); } catch (_) {}
      refreshMenu(); applyFeatures();
      showToast(off.length ? `${off.length} part${off.length === 1 ? '' : 's'} switched off. Tick them again any time.` : 'Everything is switched on.');
    } });
  void m;
}
window.openFeatures = openFeatures;

/* ═══════════ A calmer till: extras under "More options" ═══════════ */
(function calmTill() {
  const confirmBtn = document.getElementById('pos-confirm-btn');
  if (!confirmBtn || document.getElementById('till-more-btn')) return;
  const extras = () => ['till-tools', 'till-hold', 'pos-referral'].map(id => document.getElementById(id)).concat([document.getElementById('till-deliver')?.closest('label')]).filter(Boolean);
  let open = false;
  try { open = localStorage.getItem('baraka_till_more') === '1'; } catch (_) {}
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'till-more-btn'; btn.className = 'btn btn-ghost btn-sm';
  btn.style.cssText = 'width:auto; margin:-4px 0 12px;';
  const draw = () => { extras().forEach(el => el.classList.toggle('till-more-hidden', !open)); btn.textContent = open ? '− Fewer options' : '+ More options (cut, service, return, hold, delivery…)'; };
  btn.addEventListener('click', () => { open = !open; try { localStorage.setItem('baraka_till_more', open ? '1' : '0'); } catch (_) {} draw(); });
  document.getElementById('pos-search-results')?.after(btn);
  draw();
  // The till remembers how customers usually pay.
  const pay = document.getElementById('pos-payment');
  try { const last = localStorage.getItem('baraka_last_pay'); if (last && [...pay.options].some(o => o.value === last) && last !== 'split') { pay.value = last; pay.dispatchEvent(new Event('change')); } } catch (_) {}
  pay.addEventListener('change', () => { try { localStorage.setItem('baraka_last_pay', pay.value); } catch (_) {} });
  // Plainer words.
  const inv = document.querySelector('#pos-invoice-btn div');
  if (inv && inv.firstChild) inv.firstChild.textContent = 'Sell now, pay later (invoice) ';
})();

/* ═══════════ Dashboard: task buttons first, the rest under "Show more" ═══════════ */
(function simpleDashboard() {
  const head = document.querySelector('#page-dashboard .page-head');
  if (!head || document.getElementById('task-grid')) return;
  const tasks = [
    ['🛒', 'Sell', 'Log a sale', () => goToPage('pos')],
    ['💵', 'Customer paid', 'Money for a credit sale', () => goToPage('credit')],
    ['🤝', 'Took a deposit', 'Money before the job or quote', () => (window.takeDeposit ? takeDeposit() : goToPage('deposits'))],
    ['🧾', 'Spent money', 'Rent, transport, lunch…', () => goToPage('expenses')],
    ['📦', 'Stock arrived', 'Goods from a supplier', () => goToPage('supplierorders')],
    ['🛠', 'Job update', 'Workshop jobs', () => goToPage('jobs')],
  ];
  head.insertAdjacentHTML('afterend', `<div id="task-grid">${tasks.map((t, i) => `<button type="button" data-task="${i}"><span class="ic">${t[0]}</span><b>${t[1]}</b><span>${t[2]}</span></button>`).join('')}</div>`);
  document.getElementById('task-grid').addEventListener('click', (e) => { const b = e.target.closest('[data-task]'); if (b) tasks[Number(b.dataset.task)][3](); });
  const more = ['dash-target', 'dash-quick-actions', 'dash-margin', 'dash-chart-slot', 'dash-extra'].map(id => document.getElementById(id)).filter(Boolean);
  const lowStock = document.getElementById('dash-low-stock')?.closest('.grid-2');
  if (lowStock) more.push(lowStock);
  let open = false;
  try { open = localStorage.getItem('baraka_dash_more') === '1'; } catch (_) {}
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'btn btn-ghost'; btn.id = 'dash-more-btn'; btn.style.cssText = 'width:100%; margin-bottom:20px;';
  const draw = () => { more.forEach(el => el.classList.toggle('dash-more-hidden', !open)); btn.textContent = open ? 'Show less' : 'Show more — target, charts, low stock, top sellers'; };
  btn.addEventListener('click', () => { open = !open; try { localStorage.setItem('baraka_dash_more', open ? '1' : '0'); } catch (_) {} draw(); });
  document.getElementById('dash-stats')?.after(btn);
  draw();
})();
// Tasks that are switched off are hidden too.
const _refreshMenuTasks = refreshMenu;
refreshMenu = function () {
  _refreshMenuTasks();
  const map = { 2: 'deposits', 5: 'jobs' };
  Object.entries(map).forEach(([i, k]) => { const b = document.querySelector(`[data-task="${i}"]`); if (b) b.style.display = featureOn(k) ? '' : 'none'; });
  const back = isBackOffice();
  const stock = document.querySelector('[data-task="4"]'); if (stock) stock.style.display = back ? '' : 'none';
};
window.refreshMenu = refreshMenu;

/* ═══════════ My settings: bigger text, switches ═══════════ */
try { if (localStorage.getItem('baraka_big_text') === '1') document.documentElement.classList.add('big-text'); } catch (_) {}
(function foldSettings() {
  const ids = ['appearance-btn', 'change-password-btn', 'my-pin-btn', 'choose-tabs-btn'];
  const btns = ids.map(id => document.getElementById(id)).filter(Boolean);
  const anchor = document.getElementById('switch-person-btn') || document.getElementById('logout-btn');
  if (btns.length < 2 || !anchor || document.getElementById('my-settings-btn')) return;
  const style = 'width:100%; margin-bottom:8px; color:var(--chrome-fg); border-color:rgba(245,240,230,.25);';
  const mk = (id, text) => { const b = document.createElement('button'); b.id = id; b.className = 'btn btn-ghost btn-sm'; b.style.cssText = style; b.textContent = text; return b; };
  const big = mk('big-text-btn', 'Bigger text');
  big.addEventListener('click', () => { const on = document.documentElement.classList.toggle('big-text'); try { localStorage.setItem('baraka_big_text', on ? '1' : '0'); } catch (_) {} big.textContent = on ? 'Normal text' : 'Bigger text'; });
  if (document.documentElement.classList.contains('big-text')) big.textContent = 'Normal text';
  const feat = mk('features-btn', 'Parts of the system I use');
  feat.dataset.roles = 'owner';
  feat.addEventListener('click', () => { if (window.closeMenu) closeMenu(() => {})(); openFeatures(); });
  const wrap = document.createElement('div');
  wrap.id = 'my-settings-box'; wrap.style.display = 'none';
  [feat, big, ...btns].forEach(b => wrap.appendChild(b));
  const toggle = mk('my-settings-btn', '⚙ My settings');
  toggle.addEventListener('click', () => { const open = wrap.style.display === 'none'; wrap.style.display = open ? 'block' : 'none'; toggle.textContent = open ? '⚙ My settings ▴' : '⚙ My settings'; });
  anchor.parentElement.insertBefore(toggle, anchor);
  anchor.parentElement.insertBefore(wrap, anchor);
})();

if (authToken) loadFeatures();
// After signing in on a phone, load the owner's switches straight away (not only after a refresh).
const showAppBeforeFeatures = showApp;
showApp = function () {
  showAppBeforeFeatures.apply(this, arguments);
  loadFeatures();
  if (typeof loadNoStock === 'function') loadNoStock();
};
setTimeout(() => { refreshMenu(); applyFeatures(); }, 500);

if (typeof SW === 'object') Object.assign(SW, {
  'Jobs & delivery': 'Kazi na usafirishaji', 'Customer money': 'Pesa za wateja', 'Money today': 'Pesa ya leo', 'Buying & stock': 'Ununuzi na stoki',
  'Reports': 'Ripoti', 'Website': 'Tovuti', 'Owner': 'Mmiliki', '⚙ My settings': '⚙ Mipangilio yangu', 'Bigger text': 'Herufi kubwa', 'Normal text': 'Herufi za kawaida',
  'Parts of the system I use': 'Sehemu za mfumo ninazotumia', 'Sell': 'Uza', 'Customer paid': 'Mteja amelipa', 'Took a deposit': 'Nimepokea amana', 'Spent money': 'Nimetumia pesa',
  'Stock arrived': 'Stoki imefika', 'Job update': 'Habari za kazi', 'Show less': 'Onyesha kidogo', '− Fewer options': '− Chaguo chache',
  '+ More options (cut, service, return, hold, delivery…)': '+ Chaguo zaidi (kata, huduma, rudisha, shikilia, peleka…)',
});

/* ═══════════ Jobs: M-Pesa prompt for the balance ═══════════ */
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-job-stk]');
  if (!b) return;
  const j = (typeof jobsCache !== 'undefined' ? jobsCache : []).find(x => x.id === Number(b.dataset.jobStk));
  if (!j) return;
  const owed = Math.max(0, Number(j.quoted_amount) - Number(j.amount_paid));
  const amount = Number(prompt(`Amount to ask ${j.customer_name} for (balance ${money(owed)}):`, String(Math.ceil(owed))));
  if (!(amount > 0)) return;
  const phone = prompt('Customer\'s M-Pesa number:', j.phone || '');
  if (!phone) return;
  try {
    const sent = await api('/business?resource=mpesa', { method: 'POST', body: JSON.stringify({ purpose: 'job', ref_id: j.id, phone, amount }) });
    b.textContent = '⏳ Waiting for PIN…'; b.disabled = true;
    const started = Date.now();
    const t = setInterval(async () => {
      if (Date.now() - started > 120000) { clearInterval(t); b.textContent = 'No answer — try again'; b.disabled = false; return; }
      let s; try { s = await api(`/business?resource=mpesa&id=${sent.id}`, { noCache: true }); } catch (_) { return; }
      if (s.status === 'paid') { clearInterval(t); showToast(`Paid ${money(s.amount)} by M-Pesa (${s.receipt}). Recorded on JOB-${j.id}.`); if (typeof renderJobs === 'function') renderJobs(); }
      if (s.status === 'failed') { clearInterval(t); b.textContent = 'Not paid — try again'; b.disabled = false; }
    }, 3000);
  } catch (err) { showToast(err.message, 'error'); }
});

/* ═══════════ Today's summary on WhatsApp (no SMS keys needed) ═══════════ */
(function summaryButton() {
  const grid = document.getElementById('task-grid');
  if (!grid || document.getElementById('wa-summary-btn')) return;
  grid.insertAdjacentHTML('afterend', `<button type="button" class="btn btn-ghost" id="wa-summary-btn" data-roles="owner,manager" style="width:100%; margin:-8px 0 20px;">📲 Send today's summary on WhatsApp</button>`);
  document.getElementById('wa-summary-btn').addEventListener('click', async () => {
    let d;
    try { d = await api(`/business?resource=report&type=daily&date=${todayKE()}`, { noCache: true }); } catch (err) { return showToast(err.message, 'error'); }
    const r = d.report || {}, mi = r.money_in || {}, k = (n) => money(Math.round(Number(n) || 0));
    let ready = 0;
    try { ready = (await api('/business?resource=jobs&open=1')).filter(j => j.status === 'ready').length; } catch (_) {}
    const lines = [`*Baraka West — ${niceDate(d.date)}*`, `Sales: ${k(r.revenue)} (${r.transactions || 0})`, `Profit: ${k(r.gross_profit)}`,
      `Money in: cash ${k(mi.cash)} · M-Pesa ${k(mi.mpesa)}${Number(mi.bank) ? ` · bank ${k(mi.bank)}` : ''}`,
      `Drawer should have: ${k(d.cash?.expected_cash)}`, `Customers owe: ${k(d.owed_to_shop)}${d.overdue_customers ? ` (${d.overdue_customers} overdue)` : ''}`,
      ready ? `Jobs ready for collection: ${ready}` : null, d.reorder_count ? `Items to reorder: ${d.reorder_count}` : null].filter(Boolean);
    openWhatsApp('', lines.join('\n'));
  });
  if (typeof applyRole === 'function' && currentAdmin) applyRole();
})();

/* ═══════════ "?" help in plain words on the busiest pages ═══════════ */
const HELP = {
  pos: 'Tap or search items, choose the customer if any, pick how they paid and tap Confirm. Bargained price: tap "change price". Extras (cut, service, return, hold, delivery) are under "More options".',
  credit: 'Customers who owe the shop. Tap a customer to record money they bring, or send them their statement on WhatsApp.',
  deposits: 'Money a customer leaves before the job or quotation is ready. It is used later at the till or on the job — or given back.',
  cashup: 'At closing: count the cash in the drawer. The system shows what should be there, so differences are seen the same day.',
  jobs: 'Workshop work (sofas, cushions, headboards). Move each job along: measured → being made → ready → collected. Record payments as they come.',
  quotations: 'A price for a customer before they buy. Send it on WhatsApp; when they agree, turn it into a sale or a workshop job.',
  reorder: 'Items that will run out in the next 30 days, grouped by supplier. Send the list on WhatsApp or make a supplier order.',
  expenses: 'Money the shop spent today (transport, lunch, rent). It is taken off the profit and off the cash expected in the drawer.',
};
const _onPageOpenHelp = window.onPageOpen;
window.onPageOpen = function (page) {
  _onPageOpenHelp(page);
  const addHelp = () => {
    const head = document.querySelector(`#page-${page} .page-head h2`);
    if (!HELP[page] || !head || head.querySelector('.help-q')) return;
    head.insertAdjacentHTML('beforeend', ` <button type="button" class="help-q" aria-label="What is this page?" style="width:24px; height:24px; border-radius:50%; border:1px solid var(--line); background:var(--paper, #fff); color:var(--gold-deep); font:600 13px/1 Inter, sans-serif; cursor:pointer; vertical-align:middle;">?</button>`);
    head.querySelector('.help-q').addEventListener('click', () => openModal({ title: 'What is this page?', body: `<p style="font-size:15px; line-height:1.6;">${escapeHtml(t2(HELP[page]))}</p>` }));
  };
  // Pages that redraw after loading get the "?" again.
  [350, 1500].forEach(ms => setTimeout(addHelp, ms));
};
const t2 = (s) => s; // Kiswahili for the help text comes from the dictionary when added

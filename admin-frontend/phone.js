/* Baraka admin — phone pack: "More" menu with search and your own bottom tabs, quick-sale tiles,
   home-screen shortcuts, quick PIN switch on a shared phone, monthly statements on WhatsApp,
   loyalty points, and product photos straight from the camera. Loaded last. */

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* private mode */ } },
};
const navItem = (page) => document.querySelector(`#sidebar .nav-item[data-page="${page}"]`);
const pageAllowed = (page) => { const n = navItem(page); return !!n && n.style.display !== 'none'; };
const navLabel = (page) => (navItem(page)?.childNodes ? [...navItem(page).childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ').trim() : page);

/* ═══════════ 1. Phone menu: bottom tabs you choose + "More" ═══════════ */
function defaultTabs() {
  return isBackOffice() ? ['dashboard', 'quotations', 'jobs'] : ['dashboard', 'products', 'credit'];
}
function buildTabs() {
  const bar = document.getElementById('bottom-tabs');
  if (!bar) return;
  let chosen = store.get('baraka_tabs', null);
  if (!Array.isArray(chosen) || chosen.length !== 3) chosen = defaultTabs();
  chosen = chosen.map(p => pageAllowed(p) ? p : null);
  defaultTabs().concat(['dashboard', 'products', 'credit', 'pos']).forEach(p => { if (!chosen.includes(p) && chosen.includes(null) && pageAllowed(p)) chosen[chosen.indexOf(null)] = p; });
  const active = document.querySelector('.page.active')?.id?.replace('page-', '');
  const tab = (p) => {
    const n = navItem(p), svg = n?.querySelector('svg')?.outerHTML || '';
    const label = p === 'dashboard' ? 'Home' : navLabel(p).replace(/\s+\d+.*$/, '').split(' ')[0];
    return `<button class="tab-item ${p === active ? 'active' : ''}" data-page="${p}">${svg}${escapeHtml(label)}</button>`;
  };
  bar.innerHTML = `${tab(chosen[0])}${tab(chosen[1])}<button class="tab-fab" id="fab-new-sale" aria-label="Log a sale">+</button>${tab(chosen[2])}
    <button class="tab-item" id="tab-more" aria-label="All pages"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>More</button>`;
}
document.getElementById('bottom-tabs')?.addEventListener('click', (e) => {
  const t = e.target.closest('[data-page], #fab-new-sale, #tab-more');
  if (!t) return;
  e.stopImmediatePropagation();
  if (t.id === 'fab-new-sale') return goToPage('pos');
  if (t.id === 'tab-more') return openMoreMenu();
  goToPage(t.dataset.page);
}, true);

function openMoreMenu() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('sidebar-backdrop').classList.add('open');
  const s = document.getElementById('menu-search');
  if (s) { s.value = ''; filterMenu(''); }
}
function filterMenu(q) {
  q = q.trim().toLowerCase();
  const items = [...document.querySelectorAll('#sidebar .nav-item')];
  items.forEach(n => { if (n.style.display === 'none' && !n.dataset.hiddenBySearch) return; const hit = !q || n.textContent.toLowerCase().includes(q) || (n.dataset.page || '').includes(q);
    n.style.display = hit ? '' : 'none'; n.dataset.hiddenBySearch = hit ? '' : '1'; });
  document.querySelectorAll('#sidebar .nav-section').forEach(sec => { sec.style.display = q ? 'none' : ''; });
}
(function addMenuTools() {
  const sb = document.getElementById('sidebar');
  if (!sb || document.getElementById('menu-search')) return;
  const brand = sb.querySelector('.brand');
  brand.insertAdjacentHTML('afterend', `<div style="padding:0 4px 10px;"><input id="menu-search" type="search" placeholder="Find a page… (e.g. cash, jobs)" aria-label="Find a page"
    style="width:100%; padding:10px 12px; border-radius:10px; border:1px solid rgba(245,240,230,.25); background:rgba(245,240,230,.08); color:var(--chrome-fg); font:inherit; font-size:14px;"></div>`);
  document.getElementById('menu-search').addEventListener('input', (e) => filterMenu(e.target.value));
  document.getElementById('menu-search').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const first = [...document.querySelectorAll('#sidebar .nav-item')].find(n => n.style.display !== 'none');
    if (first) goToPage(first.dataset.page);
  });
  const logout = document.getElementById('logout-btn');
  const btn = (id, text) => `<button class="btn btn-ghost btn-sm" style="width:100%; margin-bottom:8px; color:var(--chrome-fg); border-color:rgba(245,240,230,.25);" id="${id}">${text}</button>`;
  logout?.insertAdjacentHTML('beforebegin', btn('switch-person-btn', 'Switch person') + btn('my-pin-btn', 'My quick PIN') + btn('choose-tabs-btn', 'Phone bottom bar'));
  // These open a window, so the menu closes first (otherwise it stays over the screen on a phone).
  const closeMenu = (fn) => () => { document.getElementById('sidebar').classList.remove('open'); document.getElementById('sidebar-backdrop').classList.remove('open'); fn(); };
  document.getElementById('switch-person-btn').addEventListener('click', closeMenu(openSwitchPerson));
  document.getElementById('my-pin-btn').addEventListener('click', closeMenu(openMyPin));
  document.getElementById('choose-tabs-btn').addEventListener('click', closeMenu(chooseTabs));
  ['appearance-btn', 'change-password-btn'].forEach(id => document.getElementById(id)?.addEventListener('click', closeMenu(() => {})));
})();
function chooseTabs() {
  const pages = [...document.querySelectorAll('#sidebar .nav-item')].map(n => n.dataset.page).filter((p, i, a) => p && a.indexOf(p) === i && pageAllowed(p) && p !== 'pos');
  const now = store.get('baraka_tabs', defaultTabs());
  openModal({ title: 'Phone bottom bar', submitLabel: 'Save',
    body: `<p style="font-size:13.5px; color:var(--muted); margin:-4px 0 12px;">Pick the 3 pages you use most. "+" (new sale) and "More" are always there.</p>
      ${pages.map(p => `<label style="display:flex; gap:10px; align-items:center; font-size:14px; padding:6px 0; text-transform:none; letter-spacing:0; color:inherit; font-weight:500;">
        <input type="checkbox" name="t" value="${escapeHtml(p)}" ${now.includes(p) ? 'checked' : ''}> ${escapeHtml(navLabel(p))}</label>`).join('')}`,
    onSubmit: async (form) => {
      const picked = [...form.querySelectorAll('input[name=t]:checked')].map(i => i.value);
      if (picked.length !== 3) throw new Error(`Pick exactly 3 (you picked ${picked.length}).`);
      store.set('baraka_tabs', picked); buildTabs(); showToast('Bottom bar saved on this phone.');
    } });
}

/* ═══════════ 3. Home-screen shortcuts (?go=…) ═══════════ */
function runShortcut() {
  const go = new URLSearchParams(location.search).get('go');
  if (!go || !currentAdmin) return;
  try { history.replaceState(null, '', location.pathname); } catch (_) { /* ignore */ }
  if (go === 'deposit') { goToPage('deposits'); setTimeout(() => takeDeposit(), 300); return; }
  if (go === 'new-quote') { goToPage('quotations'); setTimeout(() => openQuoteEditor(), 300); return; }
  if (['pos', 'stocktake', 'jobs', 'cashup'].includes(go) && document.getElementById(`page-${go}`)) goToPage(go);
}

/* ═══════════ 4. Quick PIN switch on a shared phone ═══════════ */
function rememberDeviceUser() {
  if (!currentAdmin) return;
  const list = store.get('baraka_device_users', []).filter(u => u.username !== currentAdmin.username);
  list.unshift({ username: currentAdmin.username, name: currentAdmin.full_name || currentAdmin.username });
  store.set('baraka_device_users', list.slice(0, 8));
}
async function pinSignIn(username, name) {
  openModal({ title: `${name} — enter PIN`, submitLabel: 'Open',
    body: `<div class="field"><input name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="6" pattern="\\d*" placeholder="••••" style="font-size:26px; letter-spacing:.4em; text-align:center;" required></div>
      <p style="font-size:12.5px; color:var(--muted);">No PIN yet? Sign in with the password, then set one under "My quick PIN".</p>`,
    onSubmit: async (form) => {
      const data = await api('/auth?action=pin-login', { method: 'POST', body: JSON.stringify({ username, pin: form.elements.pin.value }), noAuth: true });
      authToken = data.token; currentAdmin = data.admin;
      localStorage.setItem('baraka_token', authToken);
      try { localStorage.setItem('baraka_admin', JSON.stringify(currentAdmin)); } catch (_) {}
      showApp(); goToPage('dashboard');
      showToast(`Welcome, ${currentAdmin.full_name || currentAdmin.username}.`);
    } });
}
function openSwitchPerson() {
  const users = store.get('baraka_device_users', []).filter(u => u.username !== currentAdmin?.username);
  const m = openModal({ title: 'Switch person',
    body: `${users.map(u => `<button type="button" class="btn btn-ghost" style="width:100%; margin-bottom:8px; justify-content:flex-start;" data-sw="${escapeHtml(u.username)}" data-nm="${escapeHtml(u.name)}">👤 ${escapeHtml(u.name)}</button>`).join('')
      || '<p style="font-size:13.5px; color:var(--muted);">Nobody else has used this phone yet.</p>'}
      <button type="button" class="btn btn-ghost btn-sm" style="width:auto; margin-top:6px;" id="sw-pass">Someone else — sign in with password</button>` });
  m.wrap.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sw]');
    if (b) { m.close(); pinSignIn(b.dataset.sw, b.dataset.nm); }
    if (e.target.id === 'sw-pass') { m.close(); document.getElementById('logout-btn').click(); }
  });
}
function openMyPin() {
  openModal({ title: 'My quick PIN', submitLabel: 'Save',
    body: `<p style="font-size:13.5px; color:var(--muted); margin:-4px 0 12px;">With a PIN you can switch to your account on a shared phone without typing your password. Everything you do is still recorded under your name.</p>
      <div class="field"><label>Your password (to confirm it's you)</label><input name="pw" type="password" autocomplete="current-password" required></div>
      <div class="field"><label>New PIN (4–6 digits) — leave empty to remove</label><input name="pin" type="password" inputmode="numeric" maxlength="6" pattern="\\d*"></div>`,
    onSubmit: async (form) => {
      const r = await api('/auth?action=set-pin', { method: 'POST', body: JSON.stringify({ password: form.elements.pw.value, pin: form.elements.pin.value || null }) });
      showToast(r.pin ? 'PIN saved. Use "Switch person" to change who is using the phone.' : 'PIN removed.');
    } });
}
// On the sign-in screen: people who used this phone before can tap their name and use a PIN.
(function quickPinOnLogin() {
  const form = document.getElementById('login-form');
  if (!form || document.getElementById('login-quick')) return;
  form.insertAdjacentHTML('afterend', '<div id="login-quick" style="margin-top:14px;"></div>');
  const draw = () => {
    const users = store.get('baraka_device_users', []);
    document.getElementById('login-quick').innerHTML = users.length ? `<p style="font-size:12.5px; color:var(--muted); margin-bottom:6px; text-align:center;">Or tap your name to use your PIN</p>
      <div style="display:flex; gap:6px; flex-wrap:wrap; justify-content:center;">${users.map(u => `<button type="button" class="pill" data-lq="${escapeHtml(u.username)}" data-nm="${escapeHtml(u.name)}">${escapeHtml(u.name)}</button>`).join('')}</div>` : '';
  };
  draw();
  document.getElementById('login-quick').addEventListener('click', (e) => { const b = e.target.closest('[data-lq]'); if (b) pinSignIn(b.dataset.lq, b.dataset.nm); });
  const _showLogin = window.showLogin || showLogin;
  window.showLogin = showLogin = function () { _showLogin.apply(this, arguments); draw(); };
})();

/* ═══════════ 2. Quick-sale tiles at the till ═══════════ */
async function drawQuickAdd() {
  const search = document.getElementById('pos-search');
  if (!search) return;
  let box = document.getElementById('pos-quick');
  if (!box) {
    box = document.createElement('div');
    box.id = 'pos-quick';
    search.closest('.field').after(box);
    box.addEventListener('click', (e) => {
      if (e.target.closest('#pos-fav-edit')) return editFavourites();
      const b = e.target.closest('[data-quick]');
      if (b) { addToPosCart(Number(b.dataset.quick)); b.animate?.([{ transform: 'scale(.95)' }, { transform: 'scale(1)' }], 150); }
    });
  }
  let ids = [];
  try { ids = (await api('/sales/reports?type=top-products&by=quantity&days=30&limit=12')).map(t => t.product_id); } catch (_) { /* offline */ }
  const inStock = (allProducts || []).filter(p => p.is_active !== false && Number(p.stock_quantity) > 0);
  const pins = store.get('baraka_pins', []);
  const picks = [];
  [...pins, ...ids].forEach(id => { const p = inStock.find(x => x.id === Number(id)); if (p && !picks.includes(p)) picks.push(p); });
  inStock.forEach(p => { if (picks.length < 12 && !picks.includes(p)) picks.push(p); });
  box.style.cssText = 'margin:-4px 0 14px;';
  box.innerHTML = picks.length ? `<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
      <span style="font-size:11.5px; color:var(--muted); text-transform:uppercase; letter-spacing:.08em;">Tap to add</span>
      <button type="button" id="pos-fav-edit" style="background:none; border:0; color:var(--gold-deep); font:inherit; font-size:12.5px; text-decoration:underline; cursor:pointer;">★ Choose favourites</button></div>
    <div style="display:grid; grid-template-columns:repeat(auto-fill,minmax(104px,1fr)); gap:8px;">${picks.slice(0, 12).map(p => `
      <button type="button" data-quick="${Number(p.id)}" title="${escapeHtml(p.name)}" style="text-align:left; padding:8px; border:1px solid var(--line); border-radius:10px; background:var(--paper); color:var(--charcoal); cursor:pointer; min-height:74px; font:inherit;">
        ${p.image_url ? `<div style="height:38px; border-radius:6px; margin-bottom:5px; background:center/cover no-repeat url('${cssImageUrl(p.image_url)}');"></div>` : ''}
        <div style="font-size:12.5px; font-weight:600; line-height:1.25; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">${pins.includes(p.id) ? '★ ' : ''}${escapeHtml(p.name)}</div>
        <div style="font-size:12px; color:var(--gold-deep); margin-top:3px;">${money(window.posPrice ? posPrice({ ...p, product_id: p.id }) : p.price)}</div></button>`).join('')}</div>` : '';
}
function editFavourites() {
  const pins = store.get('baraka_pins', []);
  const list = (allProducts || []).filter(p => p.is_active !== false && !p.parent_product_id).sort((a, b) => a.name.localeCompare(b.name));
  const m = openModal({ title: 'Favourites at the till', submitLabel: 'Save',
    body: `<p style="font-size:13.5px; color:var(--muted); margin:-4px 0 10px;">Ticked items always show first as big buttons on this phone. Best sellers fill the rest.</p>
      <div class="field"><input name="q" placeholder="Search…" autocomplete="off"></div>
      <div id="fav-list" style="max-height:320px; overflow:auto;">${list.map(p => `<label data-fav-name="${escapeHtml(p.name.toLowerCase())}" style="display:flex; gap:10px; align-items:center; padding:6px 0; font-size:14px; text-transform:none; letter-spacing:0; color:inherit; font-weight:500;">
        <input type="checkbox" name="f" value="${Number(p.id)}" ${pins.includes(p.id) ? 'checked' : ''}> ${escapeHtml(p.name)}</label>`).join('')}</div>`,
    onSubmit: async (form) => {
      const picked = [...form.querySelectorAll('input[name=f]:checked')].map(i => Number(i.value));
      if (picked.length > 12) throw new Error('12 favourites at most.');
      store.set('baraka_pins', picked); drawQuickAdd(); showToast('Favourites saved on this phone.');
    } });
  m.form.elements.q.addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    m.form.querySelectorAll('[data-fav-name]').forEach(l => { l.style.display = !q || l.dataset.favName.includes(q) ? 'flex' : 'none'; });
  });
}

/* ═══════════ 5. Monthly statements on WhatsApp ═══════════ */
async function sendStatements() {
  let debt;
  try { debt = (await api('/business?resource=report&type=debtors')).filter(d => Number(d.balance) > 0); } catch (err) { return showToast(err.message, 'error'); }
  const m = openModal({ title: 'Send statements', wide: true,
    body: `<p style="font-size:13.5px; color:var(--muted); margin:-4px 0 10px;">Each customer gets their balance and a private link showing what they bought and paid. ${debt.length} customer${debt.length === 1 ? '' : 's'} owe money.
      (With SMS set up, statements also go out by themselves on the 1st of every month.)</p>
      ${debt.map(d => `<div style="display:flex; justify-content:space-between; gap:8px; align-items:center; padding:8px 0; border-bottom:1px solid var(--line); font-size:13.5px;">
        <span><b>${escapeHtml(d.name)}</b> ${d.phone ? `<span style="color:var(--muted); font-size:12px;">${escapeHtml(d.phone)}</span>` : '<span style="color:var(--danger); font-size:12px;">no phone</span>'}<br>
          ${money(d.balance)}${Number(d.days_overdue) > 0 ? ` <span style="color:var(--danger); font-size:12px;">· ${Number(d.days_overdue)} days late</span>` : ''}</span>
        ${d.phone ? `<button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-st="${Number(d.customer_id)}">WhatsApp</button>` : ''}</div>`).join('') || '<p>Nobody owes money. 🎉</p>'}` });
  m.wrap.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-st]');
    if (!b) return;
    const d = debt.find(x => x.customer_id === Number(b.dataset.st));
    try {
      const { token } = await api('/business?resource=portal-link', { method: 'POST', body: JSON.stringify({ customer_id: d.customer_id }) });
      openWhatsApp(d.phone, `Habari ${String(d.name).split(' ')[0]}, this is Baraka West Mini Hardware. Your balance with us is ${money(d.balance)}.` +
        ` See your statement here: ${location.origin}/b/${token}\nYou can pay by M-Pesa or at the shop. Asante!`);
      b.textContent = 'Sent ✓'; b.disabled = true;
    } catch (err) { showToast(err.message, 'error'); }
  });
}
(function addStatementsButton() {
  const btn = document.getElementById('add-customer-btn');
  if (!btn || document.getElementById('statements-btn')) return;
  btn.insertAdjacentHTML('beforebegin', '<button class="btn btn-ghost" id="statements-btn" style="width:auto; margin-right:8px;">Send statements</button>');
  btn.parentElement.style.display = 'flex'; btn.parentElement.style.gap = '8px'; btn.parentElement.style.flexWrap = 'wrap';
  document.getElementById('statements-btn').addEventListener('click', sendStatements);
})();

/* ═══════════ 6. Loyalty points ═══════════ */
const loyaltyCache = new Map();
async function loyaltyFor(id, fresh) {
  if (!fresh && loyaltyCache.has(String(id))) return loyaltyCache.get(String(id));
  try { const d = await api(`/business?resource=deposits&customer_id=${Number(id)}`); loyaltyCache.set(String(id), d.loyalty || {}); depositCache.set(String(id), Number(d.balance) || 0); return d.loyalty || {}; }
  catch (_) { return {}; }
}
async function showPosPoints() {
  const c = window.posCustomer ? posCustomer() : null;
  let box = document.getElementById('pos-points-box');
  if (!c) { box?.remove(); return; }
  const l = await loyaltyFor(c.id);
  box = document.getElementById('pos-points-box');
  if (!l.enabled || !(Number(l.value) >= 1)) { box?.remove(); return; }
  const btn = document.getElementById('pos-confirm-btn');
  if (!box && btn) btn.insertAdjacentHTML('beforebegin', '<div id="pos-points-box" style="display:flex; justify-content:space-between; gap:10px; align-items:center; background:#F6EBDD; border-radius:8px; padding:10px 12px; margin-bottom:12px; font-size:13.5px;"></div>');
  box = document.getElementById('pos-points-box');
  if (!box) return;
  box.innerHTML = `<span>⭐ <b>${escapeHtml(c.name)}</b> has points worth <b>${money(l.value)}</b>.</span><button type="button" class="btn btn-ghost btn-sm" style="width:auto;" id="pos-use-points">Use points</button>`;
  document.getElementById('pos-use-points').onclick = async () => {
    try {
      const r = await api('/business?resource=deposits&action=points', { method: 'POST', body: JSON.stringify({ customer_id: c.id, branch_id: window.sellingBranchId ? sellingBranchId() : undefined }) });
      loyaltyCache.delete(String(c.id)); depositCache.set(String(c.id), Number(r.deposit) || 0);
      showToast(`${money(r.converted)} of points added — tick "use it" to take it off this sale.`); renderPosCart();
    } catch (err) { showToast(err.message, 'error'); }
  };
}
const _renderPosCartPhone = window.renderPosCart || renderPosCart;
window.renderPosCart = renderPosCart = function () { _renderPosCartPhone.apply(this, arguments); showPosPoints(); };
const _submitPosOrderPhone = window.submitPosOrder || submitPosOrder;
// After a sale the customer's points change, so forget the cached figure.
window.submitPosOrder = submitPosOrder = async function () { const c = window.posCustomer ? posCustomer() : null; const r = await _submitPosOrderPhone.apply(this, arguments); if (c) loyaltyCache.delete(String(c.id)); return r; };

async function drawLoyaltySettings() {
  if (!isOwner()) return;
  const page = document.getElementById('page-deposits');
  if (!page || document.getElementById('loyalty-card')) return;
  let s;
  try { s = (await api('/business?resource=site')).settings || {}; } catch (_) { return; }
  const l = s.loyalty || { enabled: false, percent: 1 };
  page.insertAdjacentHTML('beforeend', `<div class="card" id="loyalty-card" style="margin-top:20px;">
    <h3 style="font-size:16px; margin-bottom:4px;">⭐ Points for regular customers</h3>
    <p style="font-size:13px; color:var(--muted); margin-bottom:10px;">Saved (non-trade) customers earn a share of what they pay for. At the till you see their points and can turn them into money off their purchase. Fundis already get trade prices, so they do not earn points.</p>
    <form id="loyalty-form" style="display:flex; gap:10px; flex-wrap:wrap; align-items:flex-end;">
      <label style="display:flex; gap:8px; align-items:center; font-size:14px; text-transform:none; letter-spacing:0; color:inherit; font-weight:500;"><input type="checkbox" name="on" ${l.enabled ? 'checked' : ''}> Points switched on</label>
      <div class="field" style="margin:0;"><label>Customers earn</label><select name="pct">${[0.5, 1, 2, 3, 5].map(p => `<option value="${p}" ${Number(l.percent) === p ? 'selected' : ''}>${p}% back (KSh ${p * 10} per KSh 1,000)</option>`).join('')}</select></div>
      <button class="btn btn-primary" style="width:auto;">Save</button></form>
    ${l.enabled && l.since ? `<p style="font-size:12.5px; color:var(--muted); margin-top:8px;">Counting sales since ${niceDate(l.since)}.</p>` : ''}</div>`);
  document.getElementById('loyalty-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/business?resource=site&part=settings', { method: 'PUT', body: JSON.stringify({ loyalty: { enabled: e.target.elements.on.checked, percent: Number(e.target.elements.pct.value) } }) });
      loyaltyCache.clear(); showToast(e.target.elements.on.checked ? 'Points are on.' : 'Points are off.');
      document.getElementById('loyalty-card')?.remove(); drawLoyaltySettings();
    } catch (err) { showToast(err.message, 'error'); }
  });
}
const _renderDepositsPhone = renderDeposits;
renderDeposits = async function () { await _renderDepositsPhone.apply(this, arguments); drawLoyaltySettings(); };

/* ═══════════ 7. Product photos from the camera ═══════════ */
async function snapProductPhoto(id) {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'image/*'; input.setAttribute('capture', 'environment');
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      showToast('Uploading photo…');
      const blob = await (await fetch(await shrinkPhoto(file))).blob();
      const fd = new FormData(); fd.append('image', blob, 'photo.jpg');
      const res = await fetch(`${API_BASE}/products/${Number(id)}/image`, { method: 'POST', body: fd, headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not upload the photo.');
      showToast('Photo saved — it shows at the till and on the website.'); allProducts = []; loadProducts();
    } catch (err) { showToast(err.message, 'error'); }
  };
  input.click();
}
const _renderProductsTablePhone = renderProductsTable;
renderProductsTable = function () {
  _renderProductsTablePhone.apply(this, arguments);
  if (!isBackOffice()) return;
  document.querySelectorAll('#products-mobile-list .m-card').forEach(card => {
    if (card.querySelector('.m-cam')) return;
    const id = Number((card.getAttribute('onclick') || '').match(/\d+/)?.[0]);
    if (!id) return;
    card.querySelector('.m-thumb')?.insertAdjacentHTML('afterend', `<button type="button" class="m-cam" aria-label="Take a photo" title="Take a photo" data-cam="${id}"
      style="margin-left:-34px; margin-top:22px; width:28px; height:28px; border-radius:50%; border:0; background:var(--primary-bg); color:var(--primary-fg); font-size:13px; flex:0 0 auto; z-index:1;">📷</button>`);
  });
  document.querySelectorAll('#products-tbody tr').forEach(tr => {
    const edit = tr.querySelector('[onclick^="openEditProduct("]');
    if (!edit || tr.querySelector('[data-cam]')) return;
    const id = Number(edit.getAttribute('onclick').match(/\d+/)?.[0]);
    edit.insertAdjacentHTML('beforebegin', `<button class="icon-btn" data-cam="${id}" aria-label="Take a photo" title="Take a photo">📷</button>`);
  });
};
document.getElementById('page-products')?.addEventListener('click', (e) => {
  const c = e.target.closest('[data-cam]');
  if (!c) return;
  e.stopPropagation();
  snapProductPhoto(Number(c.dataset.cam));
}, true);

/* ═══════════ Start-up ═══════════ */
const _applyRolePhone = window.applyRole;
window.applyRole = function (role) {
  if (_applyRolePhone) _applyRolePhone(role);
  buildTabs(); rememberDeviceUser();
  setTimeout(runShortcut, 300);
};
if (currentAdmin) { buildTabs(); rememberDeviceUser(); }

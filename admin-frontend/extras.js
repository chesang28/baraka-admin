/* Baraka admin — branches, undo a sale, appearance and "install as an app".
   Loaded last; uses helpers from index.html, business.js and switch.js. */

/* ═══════════ Branches ═══════════ */
let branchList = [];
const BRANCH_KEY = 'baraka_branch';

function lockedBranchId() {
  return currentAdmin?.branch_id && currentAdmin?.role !== 'owner' ? Number(currentAdmin.branch_id) : null;
}
function canSeeAllBranches() {
  return !lockedBranchId() && ['owner', 'manager'].includes(currentAdmin?.role);
}
function mainBranchId() {
  return Number((branchList.find(b => b.is_main) || branchList[0] || {}).id) || null;
}
// 'all' or a branch id, as chosen in the sidebar.
function chosenBranch() {
  const locked = lockedBranchId();
  if (locked) return locked;
  let saved = null;
  try { saved = localStorage.getItem(BRANCH_KEY); } catch (_) { /* private mode */ }
  if (saved === 'all') return canSeeAllBranches() ? 'all' : (mainBranchId() || 'all');
  if (saved && (!branchList.length || branchList.some(b => String(b.id) === saved && b.is_active !== false))) return Number(saved);
  return canSeeAllBranches() ? 'all' : (mainBranchId() || 'all');
}
// The branch a sale, delivery, expense or cash count is recorded in.
function sellingBranchId() {
  const b = chosenBranch();
  return b === 'all' ? (mainBranchId() || undefined) : b;
}
function branchName(id, short) {
  const b = branchList.find(x => Number(x.id) === Number(id));
  return b ? (short && b.short_name ? b.short_name : b.name) : '';
}
function branchLabel() {
  const b = chosenBranch();
  return b === 'all' ? 'all branches' : branchName(b) || 'main branch';
}

// Shows the chosen branch's stock everywhere (the total when "All branches" is chosen).
function adaptStock(p, b) {
  if (!p || !Array.isArray(p.branch_stock)) return p;
  const total = Number(p.stock_quantity);
  const here = b === 'all' ? total : Number((p.branch_stock.find(x => Number(x.branch_id) === Number(b)) || {}).quantity || 0);
  return { ...p, total_stock: total, stock_quantity: here };
}

// Every request carries the branch, so the existing screens work per branch without changes.
const _apiNoBranch = api;
api = async function (path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const b = chosenBranch();
  let p = path;
  const withParam = (value) => { if (!/[?&]branch_id=/.test(p)) p += (p.includes('?') ? '&' : '?') + 'branch_id=' + encodeURIComponent(value); };
  if (method === 'GET') {
    if (/^\/(sales\/reports|orders)(\?|$)/.test(p) || /^\/business\?resource=(report|expenses|stock)/.test(p)) {
      if (b !== 'all') withParam(b);
    }
    if (/^\/business\?resource=cash-count/.test(p)) withParam(sellingBranchId() || '');
  } else if (typeof options.body === 'string' && (
      /^\/(orders|products)(\/\d+)?(\?|$)/.test(p) || /^\/quotations\?id=\d+&action=convert/.test(p) ||
      /^\/customers\/\d+\?action=payment/.test(p) ||
      /^\/business\?resource=(expenses|purchases|supplier-payment|stock|cash-count|import)/.test(p))) {
    try {
      const body = JSON.parse(options.body);
      if (body && typeof body === 'object' && !Array.isArray(body) && body.branch_id === undefined && sellingBranchId()) {
        options = { ...options, body: JSON.stringify({ ...body, branch_id: sellingBranchId() }) };
      }
    } catch (_) { /* not JSON */ }
  }

  // Low-stock alerts for one branch are worked out from that branch's stock.
  if (method === 'GET' && /^\/products\?alerts=low-stock/.test(path) && b !== 'all') {
    const list = await _apiNoBranch('/products', options);
    return list.map(x => adaptStock(x, b))
      .filter(x => x.is_active !== false && Number(x.stock_quantity) <= Number(x.low_stock_threshold));
  }
  const result = await _apiNoBranch(p, options);
  if (method === 'GET' && /^\/products(\?|$)/.test(path) && Array.isArray(result)) return result.map(x => adaptStock(x, b));
  return result;
};

// Stock column: the chosen branch's quantity, or the total with a per-branch split.
function stockCell(p) {
  const label = qtyLabel(p.stock_quantity, p.unit);
  if (chosenBranch() !== 'all' || !Array.isArray(p.branch_stock) || branchList.length < 2) return label;
  const split = branchList.filter(b => b.is_active !== false).map(b => {
    const q = (p.branch_stock.find(x => Number(x.branch_id) === Number(b.id)) || {}).quantity || 0;
    return `${escapeHtml(b.short_name || b.name)} ${fmtQty(q)}`;
  }).join(' · ');
  return `${label}<div class="meta" style="font-size:11.5px; color:var(--muted);">${split}</div>`;
}

function drawBranchPicker() {
  const wrap = document.getElementById('branch-picker-wrap');
  const chip = document.getElementById('branch-chip');
  if (!wrap) return;
  const active = branchList.filter(b => b.is_active !== false);
  if (active.length < 2 && !lockedBranchId()) { wrap.innerHTML = ''; if (chip) chip.textContent = ''; return; }
  const current = chosenBranch();
  if (lockedBranchId()) {
    wrap.innerHTML = `<div class="branch-picker"><span>Branch</span><b>${escapeHtml(branchName(current))}</b></div>`;
  } else {
    wrap.innerHTML = `<label class="branch-picker"><span>Branch</span>
      <select id="branch-picker" aria-label="Branch">
        ${canSeeAllBranches() ? `<option value="all" ${current === 'all' ? 'selected' : ''}>All branches</option>` : ''}
        ${active.map(b => `<option value="${Number(b.id)}" ${Number(current) === Number(b.id) ? 'selected' : ''}>${escapeHtml(b.name)}</option>`).join('')}
      </select></label>`;
    document.getElementById('branch-picker').addEventListener('change', (e) => {
      try { localStorage.setItem(BRANCH_KEY, e.target.value); } catch (_) { /* private mode */ }
      allProducts = [];
      afterBranchChange();
    });
  }
  if (chip) chip.textContent = current === 'all' ? '· All' : `· ${branchName(current, true)}`;
}

function afterBranchChange() {
  drawBranchPicker();
  const sub = document.getElementById('dash-subtitle');
  if (sub) sub.textContent = chosenBranch() === 'all' ? "Today's snapshot across all branches" : `Today at ${branchLabel()}`;
  const page = document.querySelector('.page.active')?.id?.replace('page-', '') || 'dashboard';
  goToPage(page);
}

async function loadBranches() {
  try {
    branchList = await _apiNoBranch('/business?resource=branches');
    try { localStorage.setItem('baraka_branches', JSON.stringify(branchList)); } catch (_) { /* private mode */ }
  } catch (_) {
    // Offline: use the list saved last time.
    try { branchList = JSON.parse(localStorage.getItem('baraka_branches') || '[]'); } catch (__) { branchList = []; }
  }
  window.branchList = branchList;
  drawBranchPicker();
  const sub = document.getElementById('dash-subtitle');
  if (sub) sub.textContent = chosenBranch() === 'all' ? "Today's snapshot across all branches" : `Today at ${branchLabel()}`;
}

// Load branches as soon as someone is signed in (applyRole runs on every sign-in).
const _applyRoleBase = window.applyRole;
window.applyRole = applyRole = function (role) {
  _applyRoleBase(role);
  if (currentAdmin && !branchList.length) loadBranches();
};
if (currentAdmin) loadBranches();

// The till: remind which branch a sale is recorded in when viewing all branches.
const _onPageOpenSwitch = window.onPageOpen;
window.onPageOpen = function (page) {
  _onPageOpenSwitch(page);
  const note = document.getElementById('pos-branch-note');
  if (page === 'pos') {
    const card = document.querySelector('#page-pos .page-head');
    if (card && !note) card.insertAdjacentHTML('afterend', '<div id="pos-branch-note" style="margin:-8px 0 14px; font-size:13px; color:var(--muted);"></div>');
    const el = document.getElementById('pos-branch-note');
    if (el) el.innerHTML = branchList.length > 1
      ? `Selling from <b>${escapeHtml(branchName(sellingBranchId()))}</b>${chosenBranch() === 'all' ? ' — choose a branch in the menu to sell from another one.' : '.'}`
      : '';
  }
};

/* ═══════════ Move stock between branches ═══════════ */
document.getElementById('move-stock-btn')?.addEventListener('click', openMoveStock);

async function openMoveStock() {
  if (branchList.filter(b => b.is_active !== false).length < 2) return showToast('There is only one branch.', 'error');
  let products = [];
  try { products = await _apiNoBranch('/products'); } catch (err) { return showToast(err.message, 'error'); }
  const active = branchList.filter(b => b.is_active !== false);
  const fromDefault = lockedBranchId() || (chosenBranch() === 'all' ? mainBranchId() : chosenBranch());
  const toDefault = (active.find(b => Number(b.id) !== Number(fromDefault)) || {}).id;
  const lines = [];
  const qtyAt = (prod, b) => Number((prod.branch_stock || []).find(x => Number(x.branch_id) === Number(b))?.quantity || 0);
  const opts = (sel) => active.map(b => `<option value="${Number(b.id)}" ${Number(b.id) === Number(sel) ? 'selected' : ''}>${escapeHtml(b.name)}</option>`).join('');
  const m = openModal({
    title: 'Move stock between branches',
    submitLabel: 'Move stock',
    wide: true,
    body: `
      <div class="field-row">
        <div class="field"><label>From</label><select name="from" ${lockedBranchId() ? 'disabled' : ''}>${opts(fromDefault)}</select></div>
        <div class="field"><label>To</label><select name="to">${opts(toDefault)}</select></div>
      </div>
      <div class="field"><label>Add items</label><input name="search" placeholder="Search products…" autocomplete="off"></div>
      <div id="move-results" style="display:none; max-height:180px; overflow:auto; border:1px solid var(--line); border-radius:8px; margin-bottom:12px;"></div>
      <div id="move-lines"><p style="color:var(--muted); font-size:14px;">No items yet.</p></div>
      <div class="field" style="margin-top:12px;"><label>Note (optional)</label><input name="note" maxlength="300" placeholder="e.g. Sent with the pickup at 2pm"></div>`,
    onSubmit: async (form) => {
      if (!lines.length) throw new Error('Add at least one item to move.');
      await _apiNoBranch('/business?resource=transfers', { method: 'POST', body: JSON.stringify({
        from_branch_id: Number(lockedBranchId() || form.elements.from.value), to_branch_id: Number(form.elements.to.value),
        note: form.elements.note.value, items: lines.map(l => ({ product_id: l.id, quantity: l.qty })) }) });
      showToast(`Moved ${lines.length} item${lines.length === 1 ? '' : 's'} to ${branchName(form.elements.to.value)}.`);
      allProducts = [];
      if (document.getElementById('page-products').classList.contains('active')) loadProducts();
    },
  });
  const form = m.form;
  const fromId = () => Number(lockedBranchId() || form.elements.from.value);
  const draw = () => {
    form.querySelector('#move-lines').innerHTML = lines.length ? lines.map((l, i) => `
      <div style="display:grid; grid-template-columns:1fr 110px auto; gap:8px; align-items:center; padding:8px 0; border-bottom:1px solid var(--line);">
        <div style="font-size:13.5px;"><b>${escapeHtml(l.name)}</b><div style="font-size:12px; color:var(--muted);">${qtyLabel(qtyAt(l.prod, fromId()), l.unit)} at ${escapeHtml(branchName(fromId(), true))}</div></div>
        <input type="number" min="0.01" step="0.01" value="${l.qty}" data-move-qty="${i}" aria-label="Quantity to move">
        <button type="button" class="icon-btn danger" data-move-remove="${i}" aria-label="Remove">&times;</button>
      </div>`).join('') : '<p style="color:var(--muted); font-size:14px;">No items yet.</p>';
  };
  form.elements.search.addEventListener('input', () => {
    const q = form.elements.search.value.trim().toLowerCase();
    const box = form.querySelector('#move-results');
    if (!q) { box.style.display = 'none'; return; }
    const matches = products.filter(x => x.is_active !== false && x.name.toLowerCase().includes(q) && qtyAt(x, fromId()) > 0).slice(0, 8);
    box.style.display = 'block';
    box.innerHTML = matches.length ? matches.map(x => `<div data-move-add="${Number(x.id)}" style="padding:9px 12px; border-bottom:1px solid var(--line); cursor:pointer; font-size:13.5px;">
      ${escapeHtml(x.name)} <span style="color:var(--muted); font-size:12px;">${qtyLabel(qtyAt(x, fromId()), x.unit)} here</span></div>`).join('')
      : '<div style="padding:10px 12px; font-size:13.5px; color:var(--muted);">Nothing with stock at this branch.</div>';
  });
  form.addEventListener('click', (e) => {
    const add = e.target.closest('[data-move-add]');
    if (add) {
      const prod = products.find(x => x.id === Number(add.dataset.moveAdd));
      if (prod && !lines.some(l => l.id === prod.id)) lines.push({ id: prod.id, name: prod.name, unit: prod.unit, qty: 1, prod });
      form.elements.search.value = ''; form.querySelector('#move-results').style.display = 'none';
      draw();
    }
    const rm = e.target.closest('[data-move-remove]');
    if (rm) { lines.splice(Number(rm.dataset.moveRemove), 1); draw(); }
  });
  form.addEventListener('change', (e) => {
    const q = e.target.closest('[data-move-qty]');
    if (q) lines[Number(q.dataset.moveQty)].qty = Math.round(Math.max(0, Number(q.value) || 0) * 100) / 100;
    if (e.target.name === 'from') { lines.length = 0; draw(); }
  });
}

/* ═══════════ Undo a sale ═══════════ */
// Money paid from a customer's deposit goes back on the deposit, not out of the drawer.
function undoMoneyText(order) {
  const fromDeposit = (order.payments || []).filter(p => p.method === 'deposit').reduce((s, p) => s + Number(p.amount), 0);
  const refunded = Number(order.amount_paid) - fromDeposit;
  return `${refunded > 0 ? ` and ${money(refunded)} was refunded` : ''}${fromDeposit > 0 ? `${refunded > 0 ? ';' : ' and'} ${money(fromDeposit)} went back on the customer's deposit` : ''}`;
}
function renderOrderUndo(order) {
  const box = document.getElementById('order-detail-undo');
  if (!box) return;
  if (order.order_status === 'cancelled') {
    box.innerHTML = `<div class="form-error" style="display:block;">Undone${order.cancelled_at ? ' on ' + niceDate(order.cancelled_at) : ''}${order.cancel_reason ? ' — ' + escapeHtml(order.cancel_reason) : ''}. Stock was put back${undoMoneyText(order)}.</div>`;
    return;
  }
  if (!['owner', 'manager'].includes(currentAdmin?.role) || order.is_opening_balance) { box.innerHTML = ''; return; }
  box.innerHTML = `<button type="button" class="btn btn-ghost btn-sm" style="width:100%; color:var(--danger); border-color:var(--danger);" id="undo-sale-btn">Undo this sale</button>`;
  document.getElementById('undo-sale-btn').addEventListener('click', () => openModal({
    title: `Undo sale ${order.order_number}?`,
    submitLabel: 'Undo sale',
    body: `<p style="font-size:14px; margin:-4px 0 14px;">The items go back into stock${Number(order.amount_paid) > 0 ? ` and <b>${money(order.amount_paid)}</b> is recorded as refunded to the customer` : ''}. This cannot be reversed.</p>
      <div class="field"><label>Why?</label><input name="reason" maxlength="300" required placeholder="e.g. Wrong item, customer returned it"></div>`,
    onSubmit: async (form) => {
      const reason = form.elements.reason.value.trim();
      if (!reason) throw new Error('Say why the sale is being undone.');
      await api(`/orders/${order.id}?action=cancel`, { method: 'POST', body: JSON.stringify({ reason }) });
      showToast(`Sale ${order.order_number} undone.`);
      document.getElementById('order-detail-backdrop').classList.remove('open');
      allProducts = [];
      if (typeof loadRecentSales === 'function') loadRecentSales();
    },
  }));
}

/* ═══════════ Reports: branches side by side ═══════════ */
function branchCompare(r) {
  if (r.branch_id || !Array.isArray(r.by_branch) || r.by_branch.length < 2) return '';
  const best = Math.max(...r.by_branch.map(b => Number(b.revenue)), 1);
  return `<div class="card" style="margin-bottom:20px;">
    <h3 style="font-size:16px; margin-bottom:12px;">Branches side by side</h3>
    ${r.by_branch.map(b => `<div style="display:grid; grid-template-columns:160px 1fr auto; gap:12px; align-items:center; padding:8px 0; border-bottom:1px solid var(--line); font-size:13.5px;">
      <span>${escapeHtml(b.name)}</span>
      <span style="background:var(--cream); border-radius:6px; height:10px; overflow:hidden;"><span style="display:block; height:100%; width:${Math.round(100 * Number(b.revenue) / best)}%; background:var(--gold);"></span></span>
      <span class="mono">${money(b.revenue)} · profit ${money(b.gross_profit)} · ${b.transactions} sale${b.transactions === 1 ? '' : 's'}</span></div>`).join('')}
    ${r.cancelled && r.cancelled.count ? `<p style="font-size:12.5px; color:var(--muted); margin-top:10px;">${r.cancelled.count} sale${r.cancelled.count === 1 ? '' : 's'} undone in this period (${money(r.cancelled.amount)}) — not counted above.</p>` : ''}
  </div>`;
}

/* ═══════════ Branch management (owner, on the Staff page) ═══════════ */
async function drawBranchesCard() {
  const page = document.getElementById('page-staff');
  if (!page || currentAdmin?.role !== 'owner') return;
  let card = document.getElementById('branches-card');
  if (!card) {
    card = document.createElement('div');
    card.id = 'branches-card';
    card.className = 'card';
    card.style.marginTop = '20px';
    page.appendChild(card);
  }
  try { branchList = await _apiNoBranch('/business?resource=branches'); window.branchList = branchList; } catch (_) { /* keep old list */ }
  card.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; gap:8px;">
      <h3 style="font-size:16px;">Branches</h3>
      <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" id="add-branch-btn">+ Add branch</button></div>
    ${branchList.map(b => `<div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:9px 0; border-bottom:1px solid var(--line); font-size:14px;">
      <span style="flex:1; min-width:0; overflow-wrap:anywhere;"><b>${escapeHtml(b.name)}</b>${b.is_main ? ' <span class="badge badge-success">Main</span>' : ''}${b.is_active === false ? ' <span class="badge badge-danger">Closed</span>' : ''}
        <div style="font-size:12.5px; color:var(--muted);">${escapeHtml(b.address || '')}${b.phone ? ' · ' + escapeHtml(b.phone) : ''}</div></span>
      <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-edit-branch="${Number(b.id)}">Edit</button></div>`).join('')}`;
  card.querySelector('#add-branch-btn').addEventListener('click', () => branchForm());
  card.querySelectorAll('[data-edit-branch]').forEach(btn => btn.addEventListener('click', () =>
    branchForm(branchList.find(b => b.id === Number(btn.dataset.editBranch)))));
}
function branchForm(existing) {
  openModal({
    title: existing ? 'Edit branch' : 'Add branch',
    body: `
      <div class="field-row">
        <div class="field"><label>Name</label><input name="name" maxlength="80" required value="${escapeHtml(existing?.name || '')}"></div>
        <div class="field"><label>Short name</label><input name="short_name" maxlength="20" value="${escapeHtml(existing?.short_name || '')}" placeholder="e.g. Stadium"></div>
      </div>
      <div class="field"><label>Address</label><input name="address" maxlength="200" value="${escapeHtml(existing?.address || '')}"></div>
      <div class="field"><label>Phone</label><input name="phone" maxlength="20" value="${escapeHtml(existing?.phone || '')}"></div>
      ${existing && !existing.is_main ? `<div class="field"><label>Status</label><select name="is_active">
        <option value="true" ${existing.is_active !== false ? 'selected' : ''}>Open</option>
        <option value="false" ${existing.is_active === false ? 'selected' : ''}>Closed</option></select></div>` : ''}`,
    onSubmit: async (form) => {
      const body = { name: form.elements.name.value, short_name: form.elements.short_name.value, address: form.elements.address.value, phone: form.elements.phone.value };
      if (form.elements.is_active) body.is_active = form.elements.is_active.value === 'true';
      if (existing) await _apiNoBranch(`/business?resource=branches&id=${existing.id}`, { method: 'PUT', body: JSON.stringify(body) });
      else await _apiNoBranch('/business?resource=branches', { method: 'POST', body: JSON.stringify(body) });
      showToast('Branch saved.');
      await drawBranchesCard();
      drawBranchPicker();
    },
  });
}
window.afterStaffRender = drawBranchesCard;

/* ═══════════ Appearance ═══════════ */
const ACCENTS = { gold: ['Gold', '#C9A15D'], forest: ['Forest', '#4E9A6F'], ocean: ['Ocean', '#4C8DBF'], maroon: ['Maroon', '#C0605A'] };
function appearance() {
  try { return JSON.parse(localStorage.getItem('baraka_appearance') || '{}'); } catch (_) { return {}; }
}
function applyAppearance(a) {
  const root = document.documentElement;
  if (a.theme === 'light' || a.theme === 'dark') root.dataset.theme = a.theme; else delete root.dataset.theme;
  if (a.accent && a.accent !== 'gold') root.dataset.accent = a.accent; else delete root.dataset.accent;
  if (a.text === 'large') root.dataset.text = 'large'; else delete root.dataset.text;
  const dark = a.theme === 'dark' || (a.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0E0A08' : '#3B2A20');
}
applyAppearance(appearance());
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyAppearance(appearance()));

document.getElementById('appearance-btn')?.addEventListener('click', () => {
  const a = appearance();
  const choice = (name, value, label, current) => `<label class="pill ${current === value ? 'active' : ''}" style="cursor:pointer;">
    <input type="radio" name="${name}" value="${value}" ${current === value ? 'checked' : ''} style="position:absolute; opacity:0;">${label}</label>`;
  const m = openModal({
    title: 'Appearance',
    body: `
      <div class="field"><label>Theme</label><div class="filter-pills">
        ${choice('theme', 'system', 'Same as phone', a.theme || 'system')}${choice('theme', 'light', 'Light', a.theme)}${choice('theme', 'dark', 'Dark', a.theme)}</div></div>
      <div class="field"><label>Colour</label><div class="filter-pills">
        ${Object.entries(ACCENTS).map(([k, [label, hex]]) => `<label class="pill ${(a.accent || 'gold') === k ? 'active' : ''}" style="cursor:pointer; display:inline-flex; align-items:center; gap:6px;">
          <input type="radio" name="accent" value="${k}" ${(a.accent || 'gold') === k ? 'checked' : ''} style="position:absolute; opacity:0;">
          <span style="width:12px; height:12px; border-radius:50%; background:${hex}; display:inline-block;"></span>${label}</label>`).join('')}</div></div>
      <div class="field"><label>Text size</label><div class="filter-pills">
        ${choice('text', 'normal', 'Normal', a.text || 'normal')}${choice('text', 'large', 'Large', a.text)}</div></div>
      <div class="field"><label>Language / Lugha</label><div class="filter-pills">
        ${choice('lang', 'en', 'English', a.lang || 'en')}${choice('lang', 'sw', 'Kiswahili', a.lang)}</div></div>
      <p style="font-size:12.5px; color:var(--muted);">Saved on this phone or computer only.</p>
      <div class="modal-actions"><button type="button" class="btn btn-primary" data-close>Done</button></div>`,
  });
  m.form.addEventListener('change', () => {
    const next = { theme: m.form.elements.theme.value, accent: m.form.elements.accent.value, text: m.form.elements.text.value, lang: m.form.elements.lang.value };
    try { localStorage.setItem('baraka_appearance', JSON.stringify(next)); } catch (_) { /* private mode */ }
    applyAppearance(next);
    if (window.setLanguage) setLanguage(next.lang);
    m.form.querySelectorAll('label.pill').forEach(l => l.classList.toggle('active', l.querySelector('input').checked));
  });
});

/* ═══════════ Install as an app ═══════════ */
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  drawInstallButton();
});
function drawInstallButton() {
  if (document.getElementById('install-app-btn') || !installPrompt) return;
  const footer = document.querySelector('.sidebar-footer');
  if (!footer) return;
  footer.insertAdjacentHTML('afterbegin', `<button class="btn btn-sm" id="install-app-btn" style="width:100%; margin-bottom:8px; background:var(--gold); color:#16110D;">Install as an app</button>`);
  document.getElementById('install-app-btn').addEventListener('click', async () => {
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    document.getElementById('install-app-btn')?.remove();
  });
}
window.addEventListener('appinstalled', () => { document.getElementById('install-app-btn')?.remove(); showToast('Installed — open Baraka from your home screen.'); });

/* ═══════════ Styles ═══════════ */
(function () {
  const el = document.createElement('style');
  el.textContent = `
    .branch-picker{display:flex; flex-direction:column; gap:4px; margin:0 6px 16px; font-size:11px; letter-spacing:.12em; text-transform:uppercase; color:rgba(245,240,230,.55);}
    .branch-picker b{font-size:14px; letter-spacing:0; text-transform:none; color:var(--chrome-fg); font-weight:600;}
    .branch-picker select{font:inherit; font-size:14px; letter-spacing:0; text-transform:none; padding:8px 10px; border-radius:8px;
      background:rgba(245,240,230,.08); color:var(--chrome-fg); border:1px solid rgba(245,240,230,.2);}
    /* The open list uses the page colours, so it is readable in light, dark and "same as phone". */
    .branch-picker select option, select option{color:var(--charcoal); background:var(--paper);}
    .filter-pills label.pill{position:relative;}
  `;
  document.head.appendChild(el);
})();

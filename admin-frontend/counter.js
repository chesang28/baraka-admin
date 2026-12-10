/* Baraka admin — counter pack: Sales and Customers pages, other selling units (fabric by the roll…),
   selling when stock shows 0 (fix-stock list), starter catalogue, quotation revisions, sale timeline,
   and an instant "Saving…" at the till. Loaded before menu.js (so the new pages join the menu). */

const ksh = (n) => money(Math.round(Number(n) || 0));

/* ═══════════ New pages: Sales and Customers ═══════════ */
(function addPages() {
  const anchor = document.querySelector('.nav-item[data-page="products"]');
  const pages = document.getElementById('page-products')?.parentElement;
  if (!anchor || !pages || document.querySelector('.nav-item[data-page="sales"]')) return;
  anchor.insertAdjacentHTML('beforebegin', `
    <div class="nav-item" data-page="sales"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16v16H4z"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>Sales</div>
    <div class="nav-item" data-page="customers"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 3-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17.5" cy="9" r="2.5"/><path d="M16 14.2c3 .2 5.5 2.2 5.5 5.3"/></svg>Customers</div>`);
  pages.insertAdjacentHTML('beforeend', '<div class="page" id="page-sales"></div><div class="page" id="page-customers"></div>');
  document.querySelectorAll('.nav-item[data-page="sales"], .nav-item[data-page="customers"]').forEach(n => n.addEventListener('click', () => goToPage(n.dataset.page)));
})();
const _onPageOpenCounter = window.onPageOpen;
window.onPageOpen = function (page) {
  _onPageOpenCounter(page);
  if (page === 'sales') renderSales();
  if (page === 'customers') renderCustomers();
  if (page === 'products') setTimeout(drawProductExtras, 300);
  if (page === 'pos') warmUp();
};

/* ═══════════ Sales page ═══════════ */
let salesState = { range: 'today', from: null, to: null, status: 'all', q: '' };
function rangeDates(r) {
  const t = todayKE(), back = (d) => new Date(Date.parse(t) - d * 86400000).toISOString().slice(0, 10);
  if (r === 'today') return [t, t];
  if (r === '7') return [back(6), t];
  if (r === '30') return [back(29), t];
  return [salesState.from || back(6), salesState.to || t];
}
async function renderSales() {
  const page = document.getElementById('page-sales');
  const [from, to] = rangeDates(salesState.range);
  page.innerHTML = `${pageHead('Sales', 'Every sale recorded — tap one to see it, print it or send the receipt', '<button class="btn btn-primary" style="width:auto;" onclick="goToPage(\'pos\')">+ Record sale</button>')}
    <div class="grid-3" id="sales-cards" style="display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:14px; margin-bottom:18px;">
      <div class="card">Loading…</div></div>
    <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:10px;">
      <input id="sales-q" class="search-input" placeholder="Search by sale number, customer or item" value="${escapeHtml(salesState.q)}" style="flex:1; min-width:220px;">
      ${[['today', 'Today'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['custom', 'Pick dates']].map(([k, l]) => `<button class="pill ${salesState.range === k ? 'active' : ''}" data-srange="${k}">${l}</button>`).join('')}
      ${salesState.range === 'custom' ? `<input type="date" id="sales-from" value="${from}"><input type="date" id="sales-to" value="${to}">` : ''}</div>
    <div class="filter-pills" style="margin-bottom:12px;">${[['all', 'All'], ['paid', 'Paid'], ['owed', 'Owed / pending'], ['undone', 'Undone']].map(([k, l]) => `<button class="pill ${salesState.status === k ? 'active' : ''}" data-sstat="${k}">${l}</button>`).join('')}</div>
    <div class="card" id="sales-list" style="padding:0; overflow-x:auto;">Loading…</div>`;
  page.querySelectorAll('[data-srange]').forEach(b => b.onclick = () => { salesState.range = b.dataset.srange; renderSales(); });
  page.querySelectorAll('[data-sstat]').forEach(b => b.onclick = () => { salesState.status = b.dataset.sstat; renderSales(); });
  ['sales-from', 'sales-to'].forEach(id => document.getElementById(id)?.addEventListener('change', (e) => { salesState[id === 'sales-from' ? 'from' : 'to'] = e.target.value; renderSales(); }));
  document.getElementById('sales-q').addEventListener('input', (e) => { salesState.q = e.target.value; drawSalesList(); });
  let orders = [], sum = null;
  try { [orders, sum] = await Promise.all([api(`/orders?from=${from}&to=${to}&limit=1000`), api(`/business?resource=sales-summary&from=${from}&to=${to}`)]); }
  catch (err) { return showToast(err.message, 'error'); }
  window.__salesOrders = orders;
  const mixText = Object.entries(sum.payment_mix || {}).sort((a, b) => b[1] - a[1]).map(([m, a]) => `${({ cash: 'Cash', mpesa: 'M-Pesa', bank: 'Bank', deposit: 'Deposit' })[m] || m} ${ksh(a)}`).join(' · ') || 'No money in yet';
  document.getElementById('sales-cards').innerHTML = `
    <div class="card"><div style="font-size:12.5px; color:var(--muted);">Sales recorded</div><div style="font-size:26px; font-family:'Fraunces',serif; margin-top:4px;">${sum.count} · ${ksh(sum.total)}</div><div style="font-size:12.5px; color:var(--muted);">${from === to ? niceDate(from) : `${niceDate(from)} – ${niceDate(to)}`}</div></div>
    <div class="card" style="cursor:pointer; border:1px solid var(--warn, #E2B162);" onclick="goToPage('credit')"><div style="font-size:12.5px; color:var(--muted);">Waiting for payment (all dates)</div><div style="font-size:26px; font-family:'Fraunces',serif; margin-top:4px;">${sum.pending.count} · ${ksh(sum.pending.amount)}</div><div style="font-size:12.5px; color:${sum.pending.overdue ? 'var(--danger)' : 'var(--muted)'};">${sum.pending.overdue} overdue · ${sum.pending.due_soon} due in 3 days →</div></div>
    <div class="card"><div style="font-size:12.5px; color:var(--muted);">Money in by method</div><div style="font-size:15px; margin-top:8px; line-height:1.6;">${escapeHtml(mixText)}</div></div>`;
  drawSalesList();
}
function drawSalesList() {
  const box = document.getElementById('sales-list');
  if (!box) return;
  const q = salesState.q.trim().toLowerCase().replace('#', '');
  const st = salesState.status;
  const rows = (window.__salesOrders || []).filter(o => {
    if (st === 'paid' && (o.payment_status !== 'paid' || o.order_status === 'cancelled')) return false;
    if (st === 'owed' && (o.payment_status === 'paid' || o.order_status === 'cancelled')) return false;
    if (st === 'undone' && o.order_status !== 'cancelled') return false;
    if (!q) return true;
    return String(o.order_number).toLowerCase().includes(q) || String(o.customer_name || '').toLowerCase().includes(q) || (o.order_items || []).some(i => String(i.product_name).toLowerCase().includes(q));
  });
  const today = todayKE();
  const status = (o) => o.order_status === 'cancelled' ? '<span class="badge badge-danger">Undone</span>'
    : o.payment_status === 'paid' ? '<span class="badge badge-success">Paid</span>'
    : o.due_date && o.due_date < today ? '<span class="badge badge-danger">Overdue</span>' : `<span class="badge badge-warn">${o.payment_status === 'partial' ? 'Part paid' : 'Pending'}</span>`;
  box.innerHTML = rows.length ? `<table style="width:100%; border-collapse:collapse; font-size:13.5px; min-width:640px;">
    <tr style="text-align:left; color:var(--muted); font-size:12px; background:var(--cream);"><th style="padding:10px 12px;">Sale</th><th>Date</th><th>Customer</th><th>What</th><th style="text-align:right;">Amount</th><th style="padding-left:12px;">Status</th></tr>
    ${rows.map(o => `<tr data-open-order="${Number(o.id)}" style="border-top:1px solid var(--line); cursor:pointer;">
      <td style="padding:10px 12px; font-weight:600; color:var(--gold-deep);">${escapeHtml(o.order_number)}</td>
      <td>${new Date(o.created_at).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Nairobi' })}</td>
      <td>${escapeHtml(o.customer_name || 'Walk-in')}</td>
      <td style="color:var(--muted); max-width:260px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${(o.order_items || []).map(i => `${fmtQty(i.quantity)} × ${escapeHtml(i.product_name)}`).join(', ')}</td>
      <td style="text-align:right; font-weight:600;">${ksh(o.total_amount)}${Number(o.amount_paid) < Number(o.total_amount) && o.order_status !== 'cancelled' ? `<br><span style="font-size:12px; color:var(--danger); font-weight:400;">${ksh(Number(o.total_amount) - Number(o.amount_paid))} owed</span>` : ''}</td>
      <td style="padding-left:12px;">${status(o)}</td></tr>`).join('')}</table>`
    : `<p style="padding:20px; color:var(--muted);">No sales ${q ? 'match that search' : 'in this period'}.</p>`;
}
document.addEventListener('click', (e) => { const r = e.target.closest('[data-open-order]'); if (r && typeof openOrderDetail === 'function') openOrderDetail(Number(r.dataset.openOrder)); });

/* ═══════════ Customers page ═══════════ */
let custState = { q: '', f: 'all' };
async function renderCustomers() {
  const page = document.getElementById('page-customers');
  page.innerHTML = `${pageHead('Customers', 'Everyone who buys from the shop — tap a name for their balance, purchases and quotes', '<button class="btn btn-primary" style="width:auto;" id="cust-add">+ Add customer</button>')}
    <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;"><input id="cust-q" class="search-input" placeholder="Search by name or phone" value="${escapeHtml(custState.q)}" style="flex:1; min-width:220px;">
      ${[['all', 'All'], ['owes', 'Owe money'], ['trade', 'Fundis / trade'], ['institution', 'Schools & institutions']].map(([k, l]) => `<button class="pill ${custState.f === k ? 'active' : ''}" data-cf="${k}">${l}</button>`).join('')}</div>
    <div class="card" id="cust-list" style="padding:0;">Loading…</div>`;
  document.getElementById('cust-add').onclick = () => openAddCustomer();
  page.querySelectorAll('[data-cf]').forEach(b => b.onclick = () => { custState.f = b.dataset.cf; renderCustomers(); });
  document.getElementById('cust-q').addEventListener('input', (e) => { custState.q = e.target.value; drawCustomerList(); });
  try { allCustomers = await api('/customers', { noCache: true }); } catch (err) { return showToast(err.message, 'error'); }
  drawCustomerList();
}
function drawCustomerList() {
  const box = document.getElementById('cust-list');
  if (!box) return;
  const q = custState.q.trim().toLowerCase();
  const rows = (allCustomers || []).filter(c => {
    if (custState.f === 'owes' && !(Number(c.balance) > 0)) return false;
    if (['trade', 'institution'].includes(custState.f) && c.customer_type !== custState.f) return false;
    return !q || String(c.name).toLowerCase().includes(q) || String(c.phone || '').replace(/\s/g, '').includes(q.replace(/\s/g, ''));
  }).sort((a, b) => Number(b.balance || 0) - Number(a.balance || 0) || String(a.name).localeCompare(String(b.name)));
  const type = { trade: '<span class="badge badge-success">Fundi / trade</span>', institution: '<span class="badge badge-warn">Institution</span>' };
  box.innerHTML = rows.length ? rows.map(c => `<div data-cust="${Number(c.id)}" style="display:flex; justify-content:space-between; gap:10px; align-items:center; padding:12px 14px; border-bottom:1px solid var(--line); cursor:pointer;">
      <div style="display:flex; gap:12px; align-items:center; min-width:0;"><div style="width:38px; height:38px; border-radius:50%; background:var(--cream); display:flex; align-items:center; justify-content:center; font-weight:700; color:var(--gold-deep); flex-shrink:0;">${escapeHtml(String(c.name).trim().charAt(0).toUpperCase())}</div>
        <div style="min-width:0;"><b>${escapeHtml(c.name)}</b> ${type[c.customer_type] || ''}<br><span style="font-size:12.5px; color:var(--muted);">${escapeHtml(c.phone || 'no phone')}</span></div></div>
      <div style="text-align:right; flex-shrink:0;">${Number(c.balance) > 0 ? `<b style="color:var(--danger);">${ksh(c.balance)}</b><br><span style="font-size:12px; color:var(--muted);">owes</span>` : '<span style="font-size:12.5px; color:var(--muted);">nothing owed</span>'}</div></div>`).join('')
    : `<p style="padding:20px; color:var(--muted);">${q ? 'No customer matches that search.' : 'No customers yet. Tap "+ Add customer".'}</p>`;
}
document.addEventListener('click', async (e) => {
  const row = e.target.closest('[data-cust]');
  if (!row) return;
  const c = (allCustomers || []).find(x => x.id === Number(row.dataset.cust));
  if (c) openCustomerCard(c);
});
async function openCustomerCard(c) {
  const m = openModal({ title: c.name, wide: true, body: '<div id="cc-body">Loading…</div>' });
  let orders = [], quotes = [], dep = 0;
  try {
    [orders, quotes, dep] = await Promise.all([
      api(`/orders?customer_id=${c.id}&limit=20`).catch(() => []),
      api('/quotations').then(list => (Array.isArray(list) ? list : []).filter(q => q.customer_id === c.id)).catch(() => []),
      typeof depositBalance === 'function' ? depositBalance(c.id, true).catch(() => 0) : 0,
    ]);
  } catch (_) {}
  const body = document.getElementById('cc-body');
  if (!body) return;
  body.innerHTML = `
    <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:10px; margin-bottom:14px;">
      <div class="card" style="padding:12px;"><div style="font-size:12px; color:var(--muted);">Owes</div><b style="font-size:20px; color:${Number(c.balance) > 0 ? 'var(--danger)' : 'inherit'};">${ksh(c.balance)}</b></div>
      <div class="card" style="padding:12px;"><div style="font-size:12px; color:var(--muted);">Deposit held</div><b style="font-size:20px;">${ksh(dep)}</b></div>
      <div class="card" style="padding:12px;"><div style="font-size:12px; color:var(--muted);">Bought (last 20)</div><b style="font-size:20px;">${ksh(orders.filter(o => o.order_status !== 'cancelled').reduce((s, o) => s + Number(o.total_amount), 0))}</b></div></div>
    <div style="font-size:13.5px; margin-bottom:12px; color:var(--muted);">${escapeHtml(c.phone || 'No phone')}${c.credit_limit ? ` · credit limit ${ksh(c.credit_limit)}` : ''}${c.customer_type ? ` · ${escapeHtml(c.customer_type)}` : ''}</div>
    <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:16px;">
      <button type="button" class="btn btn-primary btn-sm" style="width:auto;" data-cc="sell">Sell to ${escapeHtml(String(c.name).split(' ')[0])}</button>
      <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-cc="quote">New quotation</button>
      ${Number(c.balance) > 0 ? '<button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-cc="pay">Record payment</button>' : ''}
      <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-cc="deposit">Take a deposit</button>
      ${c.phone ? `<a class="btn btn-ghost btn-sm" style="width:auto;" href="tel:${escapeHtml(c.phone)}">Call</a><button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-cc="wa">WhatsApp</button>` : ''}
      <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-cc="link">Send their own page</button></div>
    <h4 style="font-size:14px; margin-bottom:6px;">Recent purchases</h4>
    ${orders.length ? orders.map(o => `<div data-open-order="${Number(o.id)}" style="display:flex; justify-content:space-between; gap:8px; padding:7px 0; border-bottom:1px solid var(--line); font-size:13.5px; cursor:pointer;">
      <span><b style="color:var(--gold-deep);">${escapeHtml(o.order_number)}</b> · ${niceDate(o.created_at)}<br><span style="color:var(--muted); font-size:12.5px;">${(o.order_items || []).slice(0, 3).map(i => `${fmtQty(i.quantity)} × ${escapeHtml(i.product_name)}`).join(', ')}</span></span>
      <span style="text-align:right;">${ksh(o.total_amount)}${o.order_status === 'cancelled' ? '<br><span class="badge badge-danger">Undone</span>' : Number(o.amount_paid) < Number(o.total_amount) ? `<br><span style="color:var(--danger); font-size:12px;">${ksh(Number(o.total_amount) - Number(o.amount_paid))} owed</span>` : ''}</span></div>`).join('') : '<p style="color:var(--muted); font-size:13.5px;">No purchases yet.</p>'}
    <h4 style="font-size:14px; margin:14px 0 6px;">Quotations</h4>
    ${quotes.length ? quotes.slice(0, 10).map(q => `<div data-open-quote="${Number(q.id)}" style="display:flex; justify-content:space-between; padding:7px 0; border-bottom:1px solid var(--line); font-size:13.5px; cursor:pointer;"><span><b>${escapeHtml(q.quote_number)}</b> · ${niceDate(q.created_at)}</span><span>${ksh(q.total_amount)} · ${escapeHtml(q.status)}</span></div>`).join('') : '<p style="color:var(--muted); font-size:13.5px;">No quotations.</p>'}`;
  body.onclick = async (e) => {
    const b = e.target.closest('[data-cc]');
    const qo = e.target.closest('[data-open-quote]');
    if (qo && typeof openQuoteDetail === 'function') return openQuoteDetail(Number(qo.dataset.openQuote));
    if (!b) return;
    const close = () => document.querySelectorAll('.modal-backdrop.open').forEach(x => x.classList.remove('open'));
    const act = b.dataset.cc;
    if (act === 'sell') { close(); goToPage('pos'); setTimeout(() => { document.getElementById('pos-selected-customer-id').value = c.id; document.getElementById('pos-customer-summary-text').textContent = c.name; document.getElementById('pos-customer-summary-text').style.color = 'var(--charcoal)'; renderPosCart(); }, 400); }
    if (act === 'quote') { close(); if (typeof openQuoteEditor === 'function') openQuoteEditor({ customer_id: c.id, customer_name: c.name, customer_phone: c.phone, items: [] }); else goToPage('quotations'); }
    if (act === 'pay') { close(); if (typeof openPaymentModal === 'function') openPaymentModal(c.id, c.name); else goToPage('credit'); }
    if (act === 'deposit') { close(); if (typeof takeDeposit === 'function') takeDeposit({ customerId: c.id, name: c.name, phone: c.phone }); }
    if (act === 'wa') openWhatsApp(c.phone, `Habari ${String(c.name).split(' ')[0]}, this is Baraka West Mini Hardware, Kabarnet.`);
    if (act === 'link') {
      try { const r = await api('/business?resource=portal-link', { method: 'POST', body: JSON.stringify({ customer_id: c.id }) }); openWhatsApp(c.phone, `Habari ${String(c.name).split(' ')[0]}, see your balance, quotations and orders with Baraka West Mini Hardware here: ${location.origin}/b/${r.token}`); }
      catch (err) { showToast(err.message, 'error'); }
    }
  };
  void m;
}
window.openCustomerCard = openCustomerCard;

/* ═══════════ Other selling units (fabric per metre as well as by the roll…) ═══════════ */
const UNIT_CHOICES = ['metre', 'kg', 'piece', 'roll', 'bag', 'sheet', 'litre', 'ft', 'inch', 'cm', 'pair', 'box', 'set', 'dozen', 'length'];
const MAIN_LABEL = (v) => ({ piece: 'piece', metre: 'metre', roll: 'roll', kg: 'kg', bag: 'bag', sheet: 'sheet', length: 'length', litre: 'litre', pair: 'pair', box: 'box', set: 'set' })[v] || v;
(function unitsField() {
  const unit = document.getElementById('product-unit');
  if (!unit || document.getElementById('product-units')) return;
  unit.closest('.field-row, .field').insertAdjacentHTML('afterend', `<div class="field" id="product-units-field"><label>Also sold as (optional)</label>
    <div id="product-units"></div><button type="button" class="btn btn-ghost btn-sm" style="width:auto; margin-top:4px;" id="product-unit-add">+ Another way of selling it</button>
    <div id="units-tip" style="font-size:12.5px; margin-top:6px;"></div>
    <div style="font-size:12px; color:var(--muted); margin-top:4px;">Examples: upholstery nails sold per <b>kg</b>, also per <b>¼ kg</b> · zip sliders per <b>piece</b>, also per <b>dozen</b>. Rolls of different lengths: keep it per <b>metre</b> and use <b>Whole roll</b> at the till.</div></div>`);
  document.getElementById('product-unit-add').onclick = () => addUnitRow();
  document.getElementById('units-tip').addEventListener('click', (e) => { const b = e.target.closest('#units-flip'); if (b) flipUnits({ target: b }); });
  unit.addEventListener('change', refreshUnitRows);
  document.getElementById('product-units').addEventListener('input', refreshUnitRows);
  document.getElementById('product-units').addEventListener('change', refreshUnitRows);
  document.getElementById('product-price')?.addEventListener('input', refreshUnitRows);
})();
// Each row reads: "1 [Roll] = [64] [metre]" when the extra unit is smaller, or "1 [roll] = [64] [metre]" for a bigger one.
// Stored as factor = how many of the main unit one extra unit is.
function addUnitRow(u = {}) {
  const box = document.getElementById('product-units');
  if (!box || box.children.length >= 5) return;
  const bigger = u.factor >= 1;
  const n = u.factor ? (bigger ? Math.round(u.factor * 10000) / 10000 : Math.round((1 / u.factor) * 10000) / 10000) : '';
  const known = !u.name || UNIT_CHOICES.includes(u.name);
  const sel = (st) => `padding:7px; border:1px solid var(--line); border-radius:8px; ${st || ''}`;
  box.insertAdjacentHTML('beforeend', `<div class="unit-row" style="border:1px solid var(--line); border-radius:10px; padding:10px; margin-bottom:8px; font-size:13.5px;">
    <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
      <span>Unit:</span>
      <select class="u-pick" aria-label="Unit" style="${sel()}"><option value="">choose…</option>${UNIT_CHOICES.map(c => `<option value="${c}" ${u.name === c ? 'selected' : ''}>${c}</option>`).join('')}<option value="__other" ${known ? '' : 'selected'}>other…</option></select>
      <input class="u-name" maxlength="20" value="${known ? '' : escapeHtml(u.name || '')}" placeholder="unit name" aria-label="Unit name" style="${sel('width:110px;')} ${known ? 'display:none;' : ''}">
      <button type="button" class="icon-btn" aria-label="Remove" style="margin-left:auto;" onclick="this.closest('.unit-row').remove(); refreshUnitRows();">&times;</button></div>
    <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center; margin-top:8px;">
      <select class="u-dir" aria-label="Which is bigger" style="${sel()}"><option value="small" ${bigger ? '' : 'selected'}></option><option value="big" ${bigger ? 'selected' : ''}></option></select>
      <input type="number" min="0.01" step="any" class="u-per" value="${n}" placeholder="64" aria-label="How many" style="${sel('width:80px;')}">
      <span class="u-other"></span></div>
    <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center; margin-top:8px;">
      <span class="u-price-label">Price per unit (KSh)</span>
      <input type="number" min="0" step="1" class="u-price" value="${u.price ?? ''}" placeholder="KSh" aria-label="Price" style="${sel('width:110px;')}">
      <span class="u-hint" style="color:var(--muted); font-size:12.5px;"></span></div>
    <div class="u-err" style="color:var(--danger); font-size:12.5px; margin-top:4px;"></div></div>`);
  refreshUnitRows();
}
function unitRowValue(r) {
  const pick = r.querySelector('.u-pick').value;
  const name = pick === '__other' ? r.querySelector('.u-name').value.trim() : pick;
  return { name, n: Number(r.querySelector('.u-per').value), price: Number(r.querySelector('.u-price').value), big: r.querySelector('.u-dir').value === 'big' };
}
function refreshUnitRows() {
  const main = MAIN_LABEL(document.getElementById('product-unit')?.value || 'piece');
  const mainPrice = Number(document.getElementById('product-price')?.value) || 0;
  let tip = '';
  document.querySelectorAll('#product-units .unit-row').forEach(r => {
    const v = unitRowValue(r);
    r.querySelector('.u-name').style.display = r.querySelector('.u-pick').value === '__other' ? '' : 'none';
    const dir = r.querySelector('.u-dir');
    dir.options[0].textContent = `1 ${main} =`;
    dir.options[1].textContent = `1 ${v.name || '…'} =`;
    r.querySelector('.u-other').textContent = v.big ? main : (v.name || '…');
    const unitWord = v.name || 'unit';
    r.querySelector('.u-price-label').textContent = `Price per ${unitWord} (KSh)`;
    // The sentence the owner reads, e.g. "1 roll has 64 metre".
    const sentence = v.n > 0 && v.name ? (v.big ? `1 ${v.name} = ${v.n} ${main}` : `1 ${main} = ${v.n} ${v.name}`) : '';
    const suggested = v.n > 0 && mainPrice ? Math.round(v.big ? mainPrice * v.n : mainPrice / v.n) : 0;
    r.querySelector('.u-hint').textContent = sentence ? `${sentence}${suggested && !v.price ? ` · at the normal price that is KSh ${suggested.toLocaleString()} per ${v.name}` : ''}` : '';
    r.querySelector('.u-err').textContent = v.n > 0 && !v.name ? 'Choose the unit (e.g. metre).' : v.name && !(v.n > 0) ? `Type how many ${v.big ? main : v.name}.` : '';
    // Selling small pieces of a big main unit (1 metre of a 64 m roll) is counted best the other way round.
    if (!v.big && v.n > 0 && v.name && Math.round(100 / v.n) !== 100 / v.n) {
      tip = `<div style="background:var(--warn-bg, #FFF4D6); border-radius:8px; padding:8px 10px;">💡 For exact stock, count it in <b>${escapeHtml(v.name)}</b>: sell per ${escapeHtml(v.name)} and add "1 ${escapeHtml(main)} = ${v.n} ${escapeHtml(v.name)}".
        <button type="button" class="btn btn-ghost btn-sm" style="width:auto; margin-left:6px;" id="units-flip" data-name="${escapeHtml(v.name)}" data-n="${v.n}" data-price="${v.price || ''}">Switch it for me</button></div>`;
    }
  });
  const t = document.getElementById('units-tip');
  if (t && t.dataset.html !== tip) { t.innerHTML = tip; t.dataset.html = tip; }
}
window.refreshUnitRows = refreshUnitRows;
// "1 roll = 64 metres, sold per roll" becomes "sold per metre, also 1 roll = 64 metres" (stock and prices converted).
function flipUnits(e) {
  const b = e.target;
  const smallName = b.dataset.name, n = Number(b.dataset.n), smallPrice = Number(b.dataset.price) || 0;
  const sel = document.getElementById('product-unit');
  const bigName = MAIN_LABEL(sel.value);
  if (![...sel.options].some(o => o.value === smallName)) return showToast(`"${smallName}" is not one of the main units — keep it as it is, or choose a main unit like metre or kg.`, 'error');
  const price = document.getElementById('product-price'), trade = document.getElementById('product-trade-price');
  const stock = document.getElementById('product-stock'), low = document.getElementById('product-low-stock') || document.getElementById('product-threshold');
  const bigPrice = Number(price.value) || 0;
  sel.value = smallName;
  price.value = smallPrice || (bigPrice ? Math.round(bigPrice / n) : '');
  if (trade?.value) trade.value = Math.round(Number(trade.value) / n);
  if (stock?.value) stock.value = Math.round(Number(stock.value) * n * 100) / 100;
  if (low?.value) low.value = Math.round(Number(low.value) * n * 100) / 100;
  const box = document.getElementById('product-units');
  box.innerHTML = '';
  const tip = document.getElementById('units-tip'); if (tip) { tip.innerHTML = ''; tip.dataset.html = ''; }
  addUnitRow({ name: bigName, factor: n, price: bigPrice || (smallPrice ? smallPrice * n : '') });
  const breaks = document.getElementById('product-breaks');
  if (breaks?.value) showToast('Check the bulk prices — they are now per ' + smallName + '.');
  showToast(`Done: sold per ${smallName}, and 1 ${bigName} = ${n} ${smallName}. Stock is now in ${smallName}.`);
  refreshUnitRows();
}
window.readProductUnits = function () {
  const box = document.getElementById('product-units');
  if (!box) return undefined;
  const rows = [...box.querySelectorAll('.unit-row')].map(unitRowValue);
  const bad = rows.find(u => (u.n > 0) !== !!u.name);
  if (bad) showToast(bad.name ? `Type how many for "${bad.name}".` : 'Choose the unit for the extra way of selling, or remove that row.', 'error');
  return rows.filter(u => u.name && u.n > 0).map(u => ({ name: u.name, factor: u.big ? u.n : 1 / u.n, price: u.price || 0 }));
};
const _openEditProductCounter = openEditProduct;
openEditProduct = function (id) {
  _openEditProductCounter(id);
  const box = document.getElementById('product-units'); if (!box) return;
  box.innerHTML = '';
  ((allProducts || []).find(p => p.id === id)?.units || []).forEach(u => addUnitRow(u));
};
document.getElementById('add-product-btn')?.addEventListener('click', () => { const box = document.getElementById('product-units'); if (box) box.innerHTML = ''; });

// Till: pick the unit on the sale line.
const findProduct = (id) => (allProducts || []).find(p => p.id === Number(id));
const _posPriceCounter = posPrice;
posPrice = function (item) {
  if (item.altUnit && item.agreed == null) return Number(item.altUnit.price);
  return _posPriceCounter(item);
};
window.posPrice = posPrice;
const _renderPosCartCounter = window.renderPosCart || renderPosCart;
window.renderPosCart = renderPosCart = function () {
  _renderPosCartCounter.apply(this, arguments);
  posCart.forEach(item => {
    const p = findProduct(item.product_id);
    if (!p || !Array.isArray(p.units) || !p.units.length) return;
    const remove = document.querySelector(`#pos-cart-list [onclick="removeFromPosCart(${item.product_id})"]`);
    const name = remove?.parentElement?.querySelector('div > div:first-child');
    if (!name || name.querySelector('[data-unit-sel]')) return;
    name.insertAdjacentHTML('beforeend', ` <select data-unit-sel="${item.product_id}" style="font-size:12px; padding:2px 4px; border:1px solid var(--line); border-radius:6px; margin-left:4px;">
      <option value="">per ${escapeHtml(p.unit)}</option>${p.units.map(u => `<option value="${escapeHtml(u.name)}" ${item.altUnit?.name === u.name ? 'selected' : ''}>per ${escapeHtml(u.name)}</option>`).join('')}</select>`);
    const unitLabel = remove.parentElement.querySelector('input[type=number] + span');
    if (unitLabel && item.altUnit) unitLabel.textContent = item.altUnit.name;
  });
};
// Whole roll: rolls are not all the same length, so the cashier picks the registered roll (or types its metres).
const ROLL_UNITS = ['metre', 'm', 'ft', 'yard'];
const _renderPosCartRoll = window.renderPosCart;
window.renderPosCart = renderPosCart = function () {
  _renderPosCartRoll.apply(this, arguments);
  posCart.forEach(item => {
    if (item.altUnit || !ROLL_UNITS.includes(String(item.unit))) return;
    const remove = document.querySelector(`#pos-cart-list [onclick="removeFromPosCart(${item.product_id})"]`);
    const info = remove?.parentElement?.querySelector('div > div:nth-child(2)');
    if (!info || info.querySelector('[data-whole-roll]')) return;
    info.insertAdjacentHTML('beforeend', ` · <button type="button" data-whole-roll="${Number(item.product_id)}" style="background:none; border:none; padding:0; color:var(--gold-deep); font-size:12px; font-weight:600; cursor:pointer; text-decoration:underline;">${item.rollLen === item.qty ? `1 roll · ${fmtQty(item.qty)} ${escapeHtml(window.unitShort ? unitShort(item.unit) : item.unit)}` : 'Whole roll'}</button>`);
  });
};
document.getElementById('pos-cart-list')?.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-whole-roll]');
  if (!b) return;
  const item = posCart.find(i => i.product_id === Number(b.dataset.wholeRoll));
  if (!item) return;
  const u = window.unitShort ? unitShort(item.unit) : item.unit;
  let rolls = [];
  try { rolls = (await api(`/business?resource=rolls${window.sellingBranchId ? `&branch_id=${sellingBranchId()}` : ''}`)).filter(r => r.product_id === item.product_id && Number(r.remaining) > 0); } catch (_) {}
  const m = openModal({ title: `Whole roll — ${item.name}`, submitLabel: 'Sell this roll',
    body: `${rolls.length ? `<p style="font-size:13.5px; margin:-4px 0 8px;">Tap the roll the customer is taking:</p>
        <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:10px;">${rolls.map(r => `<button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-roll-len="${Number(r.remaining)}" data-roll-id="${Number(r.roll_id)}">${escapeHtml(r.label || 'Roll')} · ${fmtQty(r.remaining)} ${escapeHtml(u)}</button>`).join('')}</div>`
        : `<p style="font-size:13px; color:var(--muted); margin:-4px 0 8px;">Measure or read the length on the roll's label. (Register rolls on the Offcuts &amp; rolls page to pick them here.)</p>`}
      <div class="field"><label>Length on this roll (${escapeHtml(u)})</label><input name="len" type="number" min="0.01" step="0.01" required value="${rolls.length === 1 ? Number(rolls[0].remaining) : ''}" placeholder="e.g. 46.5"></div>
      <div id="roll-price" style="font-size:14px; font-weight:600;"></div>`,
    onSubmit: async (form) => {
      const len = Math.round(Number(form.elements.len.value) * 100) / 100;
      if (!(len > 0)) throw new Error('Type the length on the roll.');
      if (len > item.stock) throw new Error(`Only ${item.stock} ${u} of ${item.name} in stock.`);
      const pick = rolls.find(r => Number(r.roll_id) === Number(form.dataset.rollId) && Number(r.remaining) === len);
      item.qty = len;
      item.rollLen = len;
      item.rollId = pick ? Number(pick.roll_id) : null;
      renderPosCart();
    } });
  const len = m.form.elements.len;
  if (rolls.length === 1) m.form.dataset.rollId = rolls[0].roll_id;
  const show = () => { const v = Number(len.value); document.getElementById('roll-price').textContent = v > 0 ? `${v} ${u} × ${money(window.posPrice ? posPrice(item) : item.price)} = ${money(Math.round(v * (window.posPrice ? posPrice(item) : item.price)))}` : ''; };
  m.form.addEventListener('click', (ev) => { const r = ev.target.closest('[data-roll-len]'); if (r) { len.value = r.dataset.rollLen; m.form.dataset.rollId = r.dataset.rollId; show(); } });
  len.addEventListener('input', show);
  show();
});
document.getElementById('pos-cart-list')?.addEventListener('change', (e) => {
  const sel = e.target.closest('[data-unit-sel]');
  if (!sel) return;
  const item = posCart.find(i => i.product_id === Number(sel.dataset.unitSel));
  const p = findProduct(item.product_id);
  const u = (p.units || []).find(x => x.name === sel.value) || null;
  item.baseStock = item.baseStock ?? item.stock;
  item.altUnit = u;
  item.agreed = null;
  item.stock = u ? Math.floor((item.baseStock / u.factor) * 100) / 100 : item.baseStock;
  item.qty = 1;
  renderPosCart();
});
// The sale is sent with the chosen unit; the server works out the bags (or metres).
const _apiCounter = api;
api = async function (path, options = {}) {
  if (path === '/orders' && (options.method || '').toUpperCase() === 'POST' && typeof options.body === 'string') {
    try {
      const body = JSON.parse(options.body);
      let changed = false;
      (body.items || []).forEach(i => { const c = posCart.find(x => x.product_id === i.product_id && x.altUnit); if (c) { i.unit = c.altUnit.name; changed = true; } });
      // A picked whole roll: the server marks that exact roll finished.
      (body.items || []).forEach(i => { const c = posCart.find(x => x.product_id === i.product_id && x.rollId && x.rollLen === x.qty && !x.altUnit); if (c && !i.unit) { i.roll_id = c.rollId; changed = true; } });
      if (changed) options = { ...options, body: JSON.stringify(body) };
    } catch (_) {}
  }
  return _apiCounter(path, options);
};
window.api = api;

/* ═══════════ Selling when stock shows 0 (owner's choice) ═══════════ */
let allowNoStock = false;
async function loadNoStock() { try { allowNoStock = !!(await api('/business?resource=features')).allow_no_stock; } catch (_) {} }
if (authToken) loadNoStock();
const _addToPosCartCounter = addToPosCart;
addToPosCart = function (productId) {
  const p = findProduct(productId);
  if (allowNoStock && p) {
    const line = posCart.find(c => c.product_id === productId);
    if (line) { line.stock = Math.max(line.stock, 1e9); line.qty = Math.round((line.qty + 1) * 100) / 100; renderPosCart(); return; }
    if (Number(p.stock_quantity) <= 0) {
      posCart.push({ product_id: productId, name: p.name, price: Number(p.price), trade_price: Number(p.trade_price) || 0, unit: p.unit || 'piece', stock: 1e9, baseStock: 1e9, qty: 1, noStock: true });
      document.getElementById('pos-search').value = ''; document.getElementById('pos-search-results').style.display = 'none';
      showToast(`${p.name}: no stock recorded — the sale will go on the fix-stock list.`);
      renderPosCart(); return;
    }
    _addToPosCartCounter.apply(this, arguments);
    const added = posCart.find(c => c.product_id === productId); if (added) added.stock = 1e9;
    return;
  }
  if (p && Number(p.stock_quantity) <= 0 && !posCart.some(c => c.product_id === productId)) {
    showToast(`${p.name}: the system shows no stock here. Record the delivery first${isBackOffice() ? ', or switch on "Allow selling when stock shows 0" on the Products page' : ' (or ask the owner)'}.`, 'error');
    return;
  }
  return _addToPosCartCounter.apply(this, arguments);
};

/* Products page: fix-stock list, the switch, and the starter catalogue */
async function drawProductExtras() {
  const page = document.getElementById('page-products');
  if (!page || !isBackOffice()) return;
  const head = page.querySelector('.page-head');
  if (head && !document.getElementById('catalogue-btn')) {
    const actions = head.querySelector('div:last-child');
    (actions || head).insertAdjacentHTML('afterbegin', '<button class="btn btn-ghost" style="width:auto;" id="catalogue-btn">📚 Starter catalogue</button>');
    document.getElementById('catalogue-btn').onclick = () => openCatalogue();
  }
  document.getElementById('gaps-card')?.remove();
  let gaps = [];
  try { gaps = await api('/business?resource=stock-gaps', { noCache: true }); } catch (_) {}
  head?.insertAdjacentHTML('afterend', `<div class="card" id="gaps-card" style="margin-bottom:16px; ${gaps.length ? 'border:1px solid var(--warn, #E2B162);' : ''}">
    <div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap; align-items:center;">
      <div><b>${gaps.length ? `⚠ ${gaps.length} sold before the stock was entered` : 'Selling when stock shows 0'}</b>
        <div style="font-size:12.5px; color:var(--muted);">${gaps.length ? 'Check the real count for each, record the delivery that came in, then tick it off.' : 'When on, staff can still sell an item the system shows as 0 — it goes on a list here for you to check.'}</div></div>
      ${currentAdmin?.role === 'owner' ? `<label style="display:flex; gap:8px; align-items:center; font-size:13.5px; text-transform:none; letter-spacing:0; color:inherit; margin:0;"><input type="checkbox" id="nostock-switch" ${allowNoStock ? 'checked' : ''}> Allow selling when stock shows 0</label>` : ''}</div>
    ${gaps.map(g => `<div style="display:flex; justify-content:space-between; gap:8px; align-items:center; padding:7px 0; border-top:1px solid var(--line); font-size:13.5px;">
      <span><b>${escapeHtml(g.product_name)}</b>: ${fmtQty(g.quantity)} ${escapeHtml(unitShort(g.unit))} added at sale ${escapeHtml(g.order_number || '')} · ${niceDate(g.created_at)}</span>
      <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-gap="${Number(g.id)}">Checked ✓</button></div>`).join('')}</div>`);
  document.getElementById('nostock-switch')?.addEventListener('change', async (e) => {
    try { const r = await api('/business?resource=features', { method: 'PUT', body: JSON.stringify({ allow_no_stock: e.target.checked }) }); allowNoStock = r.allow_no_stock; showToast(allowNoStock ? 'Staff can now sell when stock shows 0 (it goes on this list). Takes up to a minute everywhere.' : 'Sales with no stock are refused again.'); }
    catch (err) { showToast(err.message, 'error'); e.target.checked = !e.target.checked; }
  });
  document.getElementById('gaps-card').onclick = async (e) => {
    const b = e.target.closest('[data-gap]'); if (!b) return;
    try { await api(`/business?resource=stock-gaps&id=${b.dataset.gap}`, { method: 'PUT', body: '{}' }); b.closest('div').remove(); showToast('Ticked off.'); } catch (err) { showToast(err.message, 'error'); }
  };
}

/* ═══════════ Starter catalogue ═══════════ */
function openCatalogue(prefill = '') {
  const have = new Set((allProducts || []).map(p => String(p.name).toLowerCase()));
  const list = (window.STARTER_CATALOGUE || []).filter(c => !have.has(c.name.toLowerCase()));
  const cats = [...new Set(list.map(c => c.category))];
  const m = openModal({ title: 'Starter catalogue', submitLabel: 'Add ticked items', wide: true,
    body: `<p style="font-size:13.5px; margin:-4px 0 10px;">Tick what the shop sells, type its selling price (and how many you have), then "Add ticked items". You can change names and prices later.</p>
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px;"><input id="cat-q" placeholder="Search e.g. velvet, foam, hinges" value="${escapeHtml(prefill)}" style="flex:1; min-width:180px; padding:9px 10px; border:1px solid var(--line); border-radius:8px; font:inherit;">
        <select id="cat-c" style="padding:8px; border:1px solid var(--line); border-radius:8px;"><option value="">All kinds</option>${cats.map(c => `<option>${escapeHtml(c)}</option>`).join('')}</select></div>
      <div id="cat-list" style="max-height:52vh; overflow:auto;"></div><div id="cat-count" style="font-size:13px; margin-top:6px; color:var(--muted);"></div>`,
    onSubmit: async (form) => {
      const rows = [...form.querySelectorAll('[data-cat]')].filter(r => r.querySelector('.c-tick').checked);
      if (!rows.length) throw new Error('Tick at least one item.');
      const missing = rows.filter(r => !(Number(r.querySelector('.c-price').value) > 0));
      if (missing.length) throw new Error(`Type a price for every ticked item (${missing.length} without a price).`);
      let ok = 0;
      for (const r of rows) {
        const c = list[Number(r.dataset.cat)];
        const body = { name: c.name, category: c.category, unit: c.unit, price: Number(r.querySelector('.c-price').value), cost_price: Number(r.querySelector('.c-cost').value) || 0,
          stock_quantity: Number(r.querySelector('.c-qty').value) || 0, size: c.size || undefined,
          units: (c.units || []).map(u => ({ name: u.name, factor: u.factor, price: Math.round(Number(r.querySelector('.c-price').value) * u.factor) })) };
        try { await api('/products', { method: 'POST', body: JSON.stringify(body) }); ok++; showToast(`Adding… ${ok} of ${rows.length}`); } catch (err) { showToast(`${c.name}: ${err.message}`, 'error'); }
      }
      showToast(`${ok} item${ok === 1 ? '' : 's'} added to your stock.`);
      try { allProducts = await api('/products', { noCache: true }); } catch (_) {}
      if (typeof loadProducts === 'function') loadProducts();
    } });
  const draw = () => {
    const q = document.getElementById('cat-q').value.trim().toLowerCase(), cat = document.getElementById('cat-c').value;
    document.querySelectorAll('#cat-list [data-cat]').forEach(r => { const c = list[Number(r.dataset.cat)]; r.style.display = (!q || c.name.toLowerCase().includes(q)) && (!cat || c.category === cat) ? '' : 'none'; });
    document.getElementById('cat-count').textContent = `${document.querySelectorAll('#cat-list .c-tick:checked').length} ticked`;
  };
  document.getElementById('cat-list').innerHTML = list.map((c, i) => `<div data-cat="${i}" style="display:grid; grid-template-columns:auto 1fr 90px 80px 70px; gap:6px; align-items:center; padding:5px 0; border-bottom:1px solid var(--line); font-size:13px;">
    <input type="checkbox" class="c-tick" aria-label="Tick ${escapeHtml(c.name)}"><span>${escapeHtml(c.name)} <span style="color:var(--muted); font-size:11.5px;">per ${escapeHtml(c.unit)}${(c.units || []).length ? ' · also ' + c.units.map(u => escapeHtml(u.name)).join(', ') : ''}</span></span>
    <input type="number" class="c-price" min="0" step="1" placeholder="Price" aria-label="Selling price"><input type="number" class="c-cost" min="0" step="1" placeholder="Cost" aria-label="Buying price"><input type="number" class="c-qty" min="0" step="1" placeholder="Qty" aria-label="How many"></div>`).join('') || '<p style="color:var(--muted);">Every catalogue item is already in your stock.</p>';
  m.form.addEventListener('input', (e) => { if (e.target.classList.contains('c-price') && e.target.value) e.target.closest('[data-cat]').querySelector('.c-tick').checked = true; draw(); });
  m.form.addEventListener('change', draw);
  draw();
}
window.openCatalogue = openCatalogue;
// Till search: "From the catalogue" — add a new item in two taps (owner/manager).
document.getElementById('pos-search')?.addEventListener('input', () => setTimeout(() => {
  const q = document.getElementById('pos-search').value.trim().toLowerCase();
  const box = document.getElementById('pos-search-results');
  document.getElementById('pos-cat-hint')?.remove();
  if (!box || q.length < 3 || !isBackOffice()) return;
  const have = new Set((allProducts || []).map(p => String(p.name).toLowerCase()));
  const hits = (window.STARTER_CATALOGUE || []).filter(c => c.name.toLowerCase().includes(q) && !have.has(c.name.toLowerCase())).slice(0, 4);
  if (!hits.length) return;
  box.style.display = 'block';
  box.insertAdjacentHTML('beforeend', `<div id="pos-cat-hint"><div style="padding:6px 12px; font-size:11.5px; color:var(--muted); text-transform:uppercase; letter-spacing:.05em; background:var(--cream);">From the catalogue — not in your stock yet</div>
    ${hits.map(c => `<div data-cat-add="${escapeHtml(c.name)}" style="padding:9px 12px; border-top:1px solid var(--line); cursor:pointer; font-size:13.5px;">${escapeHtml(c.name)} <span style="color:var(--gold-deep); font-size:12.5px;">· tap to set price &amp; add</span></div>`).join('')}</div>`);
}, 50));
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-cat-add]');
  if (!b) return;
  const c = (window.STARTER_CATALOGUE || []).find(x => x.name === b.dataset.catAdd);
  openModal({ title: `Add ${c.name}`, submitLabel: 'Add & put in the sale',
    body: `<div class="field-row"><div class="field"><label>Selling price per ${escapeHtml(c.unit)}</label><input name="price" type="number" min="0" step="1" required></div>
      <div class="field"><label>Buying price (optional)</label><input name="cost" type="number" min="0" step="1"></div></div>
      <div class="field"><label>How many in stock now</label><input name="qty" type="number" min="0" step="1" value="1"></div>`,
    onSubmit: async (form) => {
      const price = Number(form.elements.price.value);
      if (!(price > 0)) throw new Error('Type the selling price.');
      const p = await api('/products', { method: 'POST', body: JSON.stringify({ name: c.name, category: c.category, unit: c.unit, price, cost_price: Number(form.elements.cost.value) || 0, stock_quantity: Number(form.elements.qty.value) || 0, size: c.size,
        units: (c.units || []).map(u => ({ name: u.name, factor: u.factor, price: Math.round(price * u.factor) })) }) });
      try { allProducts = await api('/products', { noCache: true }); } catch (_) { allProducts.push({ ...p, stock_quantity: Number(form.elements.qty.value) || 0 }); }
      if (typeof loadProductsForPos === 'function') await loadProductsForPos();
      addToPosCart(p.id);
      showToast(`${c.name} added to your stock and to the sale.`);
    } });
});

/* ═══════════ Quotation revisions & approved ═══════════ */
const _openQuoteDetailCounter = openQuoteDetail;
openQuoteDetail = async function (id) {
  await _openQuoteDetailCounter(id);
  let q; try { q = await api(`/quotations?id=${id}`); } catch (_) { return; }
  const modal = [...document.querySelectorAll('.modal-backdrop.open .modal')].pop();
  const body = modal?.querySelector('form') || modal;
  if (!body || body.querySelector('#q-revs')) return;
  const approved = q.status === 'accepted' || q.accepted_online_at;
  body.insertAdjacentHTML('afterbegin', `<div id="q-revs" style="display:flex; gap:8px; flex-wrap:wrap; margin:-4px 0 10px;">
    ${approved ? '<span class="badge badge-success">✓ Approved by the customer</span>' : '<span class="badge badge-warn">Waiting for the customer</span>'}
    ${(q.revisions || []).length ? `<span class="badge">Revised ${q.revisions.length} time${q.revisions.length === 1 ? '' : 's'}</span>` : ''}</div>`);
  if ((q.revisions || []).length) {
    body.insertAdjacentHTML('beforeend', `<details style="margin-top:12px;"><summary style="cursor:pointer; font-size:13.5px;">Earlier versions (${q.revisions.length})</summary>
      ${q.revisions.map(r => `<div style="font-size:13px; padding:6px 0; border-bottom:1px solid var(--line);"><b>Version ${r.version}</b> · ${niceDate(r.created_at)} · ${ksh(r.snapshot.total_amount)}<br>
        <span style="color:var(--muted);">${(r.snapshot.items || []).map(i => `${fmtQty(i.quantity)} × ${escapeHtml(i.name || '')}`).join(', ')}</span></div>`).join('')}</details>`);
  }
};
window.openQuoteDetail = openQuoteDetail;

/* ═══════════ Sale timeline (who did what) ═══════════ */
const _renderOrderUndoCounter = window.renderOrderUndo;
if (_renderOrderUndoCounter) {
  window.renderOrderUndo = renderOrderUndo = function (order) {
    _renderOrderUndoCounter(order);
    const box = document.getElementById('order-detail-undo');
    if (!box) return;
    document.getElementById('order-history')?.remove();
    const items = (order.items || []).filter(i => i.sold_as);
    box.insertAdjacentHTML('beforebegin', `<div id="order-history" style="margin:12px 0;">
      ${items.length ? `<div style="font-size:12.5px; color:var(--muted); margin-bottom:8px;">${items.map(i => `${escapeHtml(i.product_name)}: sold as ${escapeHtml(i.sold_as)}`).join(' · ')}</div>` : ''}
      ${(order.history || []).length ? `<h4 style="font-size:13.5px; margin-bottom:6px;">What happened</h4>${order.history.map(h => `<div style="display:flex; gap:10px; font-size:13px; padding:5px 0; border-bottom:1px solid var(--line);">
        <span style="color:var(--muted); white-space:nowrap;">${new Date(h.at).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Nairobi' })}</span>
        <span>${escapeHtml(h.what)}${h.by ? ` <span style="color:var(--muted);">— ${escapeHtml(h.by)}</span>` : ''}</span></div>`).join('')}` : ''}</div>`);
  };
}

/* ═══════════ Till: instant feedback while saving ═══════════ */
function warmUp() {
  // Wakes the sales service while the cashier is still choosing items, so "Confirm" answers quickly.
  fetch(`${API_BASE}/orders?limit=1`, { headers: { Authorization: `Bearer ${authToken}` } }).catch(() => {});
}
const _submitCounter = window.submitPosOrder || submitPosOrder;
window.submitPosOrder = submitPosOrder = async function () {
  const btn = document.getElementById('pos-confirm-btn');
  if (btn?.dataset.saving === '1') return;
  const label = btn?.textContent;
  if (btn) { btn.dataset.saving = '1'; btn.disabled = true; btn.innerHTML = '<span class="spin" style="display:inline-block; width:14px; height:14px; border:2px solid currentColor; border-right-color:transparent; border-radius:50%; animation:spin .7s linear infinite; vertical-align:-2px; margin-right:8px;"></span>Saving sale…'; }
  const slow = setTimeout(() => showToast('Still saving — please wait, do not tap again.'), 4000);
  try { return await _submitCounter.apply(this, arguments); }
  finally { clearTimeout(slow); if (btn) { btn.dataset.saving = ''; btn.disabled = false; btn.textContent = label || 'Confirm sale'; } }
};
document.head.insertAdjacentHTML('beforeend', '<style>@keyframes spin{to{transform:rotate(360deg)}}</style>');

/* ═══════════ Dashboard: today's sales and open quotations at a glance ═══════════ */
async function drawGlance() {
  const grid = document.getElementById('task-grid');
  if (!grid) return;
  document.getElementById('glance')?.remove();
  const t = todayKE();
  let sales = [], quotes = [];
  try { [sales, quotes] = await Promise.all([api(`/orders?from=${t}&to=${t}&limit=500`), api('/quotations').catch(() => [])]); } catch (_) { return; }
  const live = sales.filter(o => o.order_status !== 'cancelled');
  const open = (Array.isArray(quotes) ? quotes : []).filter(q => !q.order_id && !q.job_id && ['draft', 'pending', 'accepted'].includes(q.status));
  grid.insertAdjacentHTML('beforebegin', `<div id="glance" style="display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:12px; margin-bottom:14px;">
    <button type="button" class="card" style="text-align:left; cursor:pointer; border:1px solid var(--line); font:inherit; color:inherit;" onclick="salesState.range='today'; goToPage('sales')">
      <div style="font-size:12.5px; color:var(--muted);">Sales today</div><div style="font-size:22px; font-family:'Fraunces',serif;">${live.length} · ${ksh(live.reduce((s, o) => s + Number(o.total_amount), 0))}</div><div style="font-size:12.5px; color:var(--gold-deep);">See every sale →</div></button>
    <button type="button" class="card" style="text-align:left; cursor:pointer; border:1px solid var(--line); font:inherit; color:inherit;" onclick="goToPage('quotations')">
      <div style="font-size:12.5px; color:var(--muted);">Open quotations</div><div style="font-size:22px; font-family:'Fraunces',serif;">${open.length} · ${ksh(open.reduce((s, q) => s + Number(q.total_amount), 0))}</div><div style="font-size:12.5px; color:var(--gold-deep);">See quotations →</div></button></div>`);
}
const _drawTodoCounter = drawTodo;
drawTodo = async function () { await _drawTodoCounter(); await drawGlance(); };

if (typeof SW === 'object') Object.assign(SW, {
  'Sales': 'Mauzo', 'Customers': 'Wateja', '+ Record sale': '+ Rekodi mauzo', '+ Add customer': '+ Ongeza mteja', 'Sales today': 'Mauzo ya leo', 'Open quotations': 'Makadirio yaliyo wazi',
  'See every sale →': 'Ona mauzo yote →', 'See quotations →': 'Ona makadirio →', 'Starter catalogue': 'Orodha ya kuanzia', '📚 Starter catalogue': '📚 Orodha ya kuanzia',
  'Add ticked items': 'Ongeza zilizochaguliwa', 'Also sold as (optional)': 'Pia inauzwa kama (hiari)', '+ Another unit': '+ Kipimo kingine', 'Checked ✓': 'Imekaguliwa ✓',
  'Allow selling when stock shows 0': 'Ruhusu kuuza stoki ikionyesha 0', 'What happened': 'Kilichotokea', 'Record payment': 'Rekodi malipo', 'New quotation': 'Makadirio mapya',
  'Take a deposit': 'Pokea amana', 'Send their own page': 'Tuma ukurasa wake', 'Recent purchases': 'Manunuzi ya karibuni', 'Quotations': 'Makadirio',
  'Owe money': 'Wanaodaiwa', 'Fundis / trade': 'Mafundi / jumla', 'Schools & institutions': 'Shule na taasisi', 'Saving sale…': 'Inahifadhi mauzo…',
});

/* ═══════════ Customers: figures, sorting, "not seen lately", downloads ═══════════ */
let custStats = new Map();
let custSort = 'owes';
const daysSince = (iso) => iso ? Math.floor((Date.now() - Date.parse(iso)) / 86400000) : null;
const ago = (iso) => { const d = daysSince(iso); return d == null ? '—' : d === 0 ? 'today' : d === 1 ? 'yesterday' : d < 30 ? `${d} days ago` : d < 365 ? `${Math.round(d / 30)} month${Math.round(d / 30) === 1 ? '' : 's'} ago` : `${Math.round(d / 365)} yr ago`; };
async function loadCustStats() {
  try { custStats = new Map((await api('/business?resource=customer-stats', { noCache: true })).map(s => [Number(s.customer_id), s])); } catch (_) {}
}
const _renderCustomersPlus = renderCustomers;
renderCustomers = async function () {
  await Promise.all([_renderCustomersPlus(), loadCustStats()]);
  const bar = document.querySelector('#page-customers [data-cf]')?.parentElement;
  if (bar && !document.getElementById('cust-sort')) {
    bar.insertAdjacentHTML('beforeend', `<button class="pill ${custState.f === 'quiet' ? 'active' : ''}" data-cf2="quiet">Not seen lately</button>`);
    bar.insertAdjacentHTML('afterend', `<div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin:-4px 0 12px; font-size:13px;">
      <span style="color:var(--muted);">Order by:</span>${[['owes', 'Owes most'], ['best', 'Best customers'], ['recent', 'Bought recently'], ['az', 'A–Z'], ['new', 'Newest']].map(([k, l]) => `<button class="pill ${custSort === k ? 'active' : ''}" data-csort="${k}" style="padding:4px 10px; font-size:12.5px;">${l}</button>`).join('')}
      <button type="button" class="btn btn-ghost btn-sm" style="width:auto; margin-left:auto;" id="cust-csv">⬇ Download list</button></div><div id="cust-sort"></div>`);
    document.querySelector('[data-cf2="quiet"]').onclick = () => { custState.f = 'quiet'; renderCustomers(); };
    document.querySelectorAll('[data-csort]').forEach(b => b.onclick = () => { custSort = b.dataset.csort; document.querySelectorAll('[data-csort]').forEach(x => x.classList.toggle('active', x === b)); drawCustomerList(); });
    document.getElementById('cust-csv').onclick = downloadCustomers;
  }
  drawCustomerList();
};
function customerRows() {
  const q = custState.q.trim().toLowerCase();
  const st = (c) => custStats.get(c.id) || {};
  return (allCustomers || []).filter(c => {
    if (custState.f === 'owes' && !(Number(c.balance) > 0)) return false;
    if (['trade', 'institution'].includes(custState.f) && c.customer_type !== custState.f) return false;
    if (custState.f === 'quiet' && !(st(c).last_order && daysSince(st(c).last_order) >= 60)) return false;
    return !q || String(c.name).toLowerCase().includes(q) || String(c.phone || '').replace(/\s/g, '').includes(q.replace(/\s/g, ''));
  }).sort((a, b) => ({
    owes: () => Number(b.balance || 0) - Number(a.balance || 0) || Number(st(b).lifetime || 0) - Number(st(a).lifetime || 0),
    best: () => Number(st(b).lifetime || 0) - Number(st(a).lifetime || 0),
    recent: () => Date.parse(st(b).last_order || 0) - Date.parse(st(a).last_order || 0),
    az: () => String(a.name).localeCompare(String(b.name)),
    new: () => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0),
  }[custSort] || (() => 0))());
}
drawCustomerList = function () {
  const box = document.getElementById('cust-list');
  if (!box) return;
  const rows = customerRows();
  const type = { trade: '<span class="badge badge-success">Fundi / trade</span>', institution: '<span class="badge badge-warn">Institution</span>' };
  const month = todayKE().slice(5, 7);
  box.innerHTML = rows.length ? `<div style="overflow-x:auto;"><table style="width:100%; border-collapse:collapse; font-size:13.5px; min-width:680px;">
    <tr style="text-align:left; color:var(--muted); font-size:12px; background:var(--cream);"><th style="padding:10px 14px;">Customer</th><th>Purchases</th><th>Spent in total</th><th>Owes</th><th>Customer since</th></tr>
    ${rows.map(c => { const s = custStats.get(c.id) || {}; const quiet = s.last_order && daysSince(s.last_order) >= 60;
      return `<tr data-cust="${Number(c.id)}" style="border-top:1px solid var(--line); cursor:pointer;">
      <td style="padding:10px 14px;"><div style="display:flex; gap:10px; align-items:center;"><div style="width:36px; height:36px; border-radius:50%; background:var(--cream); display:flex; align-items:center; justify-content:center; font-weight:700; color:var(--gold-deep); flex-shrink:0;">${escapeHtml(String(c.name).trim().charAt(0).toUpperCase())}</div>
        <div><b>${escapeHtml(c.name)}</b> ${type[c.customer_type] || ''}${c.birthday && String(c.birthday).slice(5, 7) === month ? ' 🎂' : ''}<br><span style="font-size:12.5px; color:var(--muted);">${escapeHtml(c.phone || 'no phone')}</span></div></div></td>
      <td>${s.orders ? `<b>${s.orders}</b><br><span style="font-size:12px; color:${quiet ? 'var(--danger)' : 'var(--muted)'};">last ${ago(s.last_order)}${quiet ? ' · not seen lately' : ''}</span>` : '<span style="color:var(--muted);">none yet</span>'}</td>
      <td>${s.lifetime ? `<b>${ksh(s.lifetime)}</b><br><span style="font-size:12px; color:var(--muted);">about ${ksh(s.average)} a visit</span>` : '—'}</td>
      <td>${Number(c.balance) > 0 ? `<b style="color:var(--danger);">${ksh(c.balance)}</b>` : '<span style="color:var(--muted);">—</span>'}</td>
      <td style="color:var(--muted);">${c.created_at ? niceDate(c.created_at) : '—'}</td></tr>`; }).join('')}</table></div>
    <p style="padding:10px 14px; font-size:12.5px; color:var(--muted); margin:0;">${rows.length} customer${rows.length === 1 ? '' : 's'} · spent in total ${ksh(rows.reduce((t, c) => t + Number((custStats.get(c.id) || {}).lifetime || 0), 0))} · owe ${ksh(rows.reduce((t, c) => t + Math.max(0, Number(c.balance || 0)), 0))}</p>`
    : `<p style="padding:20px; color:var(--muted);">${custState.f === 'quiet' ? 'Nobody has been away for 60 days or more. 🎉' : custState.q ? 'No customer matches that search.' : 'No customers yet. Tap "+ Add customer".'}</p>`;
};
function csv(rows) { return rows.map(r => r.map(v => { const t = String(v ?? ''); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }).join(',')).join('\n'); }
function saveCsv(name, rows) {
  const blob = new Blob(['﻿' + csv(rows)], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  showToast('Downloaded — it opens in Excel.');
}
function downloadCustomers() {
  saveCsv(`baraka-customers-${todayKE()}.csv`, [['Name', 'Phone', 'Type', 'Purchases', 'Spent in total', 'Average', 'Last purchase', 'Owes', 'Customer since', 'Usually buys'],
    ...customerRows().map(c => { const s = custStats.get(c.id) || {}; return [c.name, c.phone || '', c.customer_type || 'retail', s.orders || 0, s.lifetime || 0, s.average || 0, s.last_order ? s.last_order.slice(0, 10) : '', Number(c.balance || 0), (c.created_at || '').slice(0, 10), s.top_items || '']; })]);
}
// Customer card: what they usually buy, since when, and a hello for those away a while.
const _openCustomerCardPlus = openCustomerCard;
openCustomerCard = async function (c) {
  await _openCustomerCardPlus(c);
  const body = document.getElementById('cc-body');
  const s = custStats.get(c.id);
  if (!body || !s) return;
  const quiet = s.last_order && daysSince(s.last_order) >= 60;
  body.insertAdjacentHTML('afterbegin', `<div style="background:var(--cream); border-radius:10px; padding:10px 12px; margin-bottom:12px; font-size:13.5px; line-height:1.6;">
    <b>${s.orders}</b> purchase${s.orders === 1 ? '' : 's'} · <b>${ksh(s.lifetime)}</b> in total · about ${ksh(s.average)} a visit · last ${ago(s.last_order)}${c.created_at ? ` · customer since ${niceDate(c.created_at)}` : ''}
    ${s.top_items ? `<br>Usually buys: <b>${escapeHtml(s.top_items)}</b>` : ''}
    ${quiet && c.phone ? `<br><span style="color:var(--danger);">Not seen for ${daysSince(s.last_order)} days.</span> <button type="button" class="btn btn-ghost btn-sm" style="width:auto; margin-left:6px;" id="cc-hello">Say hello on WhatsApp</button>` : ''}</div>`);
  document.getElementById('cc-hello')?.addEventListener('click', () => openWhatsApp(c.phone, `Habari ${String(c.name).split(' ')[0]}! We have missed you at Baraka West Mini Hardware.${s.top_items ? ` ${s.top_items.split(',')[0]} and more are in stock` : ' New stock is in'} — karibu Kabarnet, along Referral Hospital Road.`));
};
window.openCustomerCard = openCustomerCard;

/* ═══════════ Sales: grouped by day, and a download ═══════════ */
const _drawSalesListPlus = drawSalesList;
drawSalesList = function () {
  _drawSalesListPlus();
  const box = document.getElementById('sales-list');
  const table = box?.querySelector('table');
  if (table && salesState.range !== 'today') {
    // A line with each day's total, so the owner sees the days at a glance.
    const rows = [...table.querySelectorAll('tr[data-open-order]')];
    let day = null, groupStart = null;
    const orders = window.__salesOrders || [];
    const kday = (iso) => new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(0, 10);
    rows.forEach(r => {
      const o = orders.find(x => x.id === Number(r.dataset.openOrder));
      if (!o) return;
      const d = kday(o.created_at);
      if (d !== day) {
        day = d;
        const same = orders.filter(x => kday(x.created_at) === d && x.order_status !== 'cancelled');
        r.insertAdjacentHTML('beforebegin', `<tr style="background:var(--cream);"><td colspan="6" style="padding:7px 12px; font-size:12.5px;"><b>${niceDate(d)}</b> · ${same.length} sale${same.length === 1 ? '' : 's'} · ${ksh(same.reduce((t, x) => t + Number(x.total_amount), 0))}</td></tr>`);
      }
      void groupStart;
    });
  }
  if (box && !document.getElementById('sales-csv')) {
    box.insertAdjacentHTML('beforebegin', `<div style="text-align:right; margin:-4px 0 8px;"><button type="button" class="btn btn-ghost btn-sm" style="width:auto;" id="sales-csv">⬇ Download these sales</button></div>`);
    document.getElementById('sales-csv').onclick = () => {
      const [from, to] = rangeDates(salesState.range);
      saveCsv(`baraka-sales-${from}-to-${to}.csv`, [['Sale', 'Date', 'Time', 'Customer', 'Items', 'Amount', 'Paid', 'Owed', 'Status'],
        ...(window.__salesOrders || []).map(o => { const k = new Date(Date.parse(o.created_at) + 3 * 3600e3).toISOString(); return [o.order_number, k.slice(0, 10), k.slice(11, 16), o.customer_name || 'Walk-in',
          (o.order_items || []).map(i => `${Number(i.quantity)} x ${i.product_name}`).join('; '), Number(o.total_amount), Number(o.amount_paid), Math.max(0, Number(o.total_amount) - Number(o.amount_paid)),
          o.order_status === 'cancelled' ? 'Undone' : o.payment_status]; })]);
    };
  }
};

/* ═══════════ "A new version is ready — Update" ═══════════ */
(function updateNotice() {
  if (!('serviceWorker' in navigator)) return;
  let hadController = !!navigator.serviceWorker.controller;
  const show = () => {
    if (document.getElementById('update-bar')) return;
    document.body.insertAdjacentHTML('beforeend', `<div id="update-bar" role="status" style="position:fixed; right:16px; bottom:84px; z-index:9998; max-width:340px; background:var(--paper, #fff); color:var(--charcoal); border:1px solid var(--line); border-radius:14px; box-shadow:0 8px 30px rgba(0,0,0,.18); padding:14px 16px; display:flex; gap:12px; align-items:center;">
      <div style="font-size:13.5px;"><b>A new version is ready</b><br><span style="color:var(--muted);">Tap Update when you are not in the middle of a sale.</span></div>
      <button type="button" class="btn btn-primary btn-sm" style="width:auto;" id="update-now">Update</button></div>`);
    document.getElementById('update-now').onclick = () => {
      if (posCart?.length && !confirm('There is a sale on the screen. Update anyway? (It will be cleared.)')) return;
      location.reload();
    };
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) show(); hadController = true; });
  // Look for a new version every 30 minutes and whenever the app is opened again.
  const check = () => navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => {});
  setInterval(check, 30 * 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
})();

if (typeof SW === 'object') Object.assign(SW, {
  'Not seen lately': 'Hawajaonekana', 'Owes most': 'Wanaodaiwa zaidi', 'Best customers': 'Wateja bora', 'Bought recently': 'Walionunua karibuni', 'Newest': 'Wapya',
  '⬇ Download list': '⬇ Pakua orodha', '⬇ Download these sales': '⬇ Pakua mauzo haya', 'Say hello on WhatsApp': 'Salimia kwa WhatsApp', 'Update': 'Sasisha',
  'A new version is ready': 'Toleo jipya liko tayari',
});

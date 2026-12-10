/* Baraka admin — sturdier and faster: the same data is not downloaded several times at once,
   problems on a phone are reported, plus bulk prices, birthdays, supplier price hints and more
   Kiswahili. Loaded last. */

window.APP_VERSION = 'v20';

/* ═══════════ Faster: share identical reads made at the same moment ═══════════ */
// The dashboard and other screens ask for the same lists (products, customers…) several times
// within a second. Identical reads now share one download for a few seconds; any change
// (save, sale, payment) clears it so nothing shows old figures.
const readCache = new Map();
const READ_TTL = 4000;
const _apiBase = api;
api = async function (path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  if (method !== 'GET' || options.noAuth || String(path).startsWith('/auth') || options.noCache) {
    if (method !== 'GET') readCache.clear();
    return _apiBase(path, options);
  }
  const key = `${authToken || ''}|${path}`;
  const hit = readCache.get(key);
  let p;
  if (hit && Date.now() - hit.at < READ_TTL) p = hit.p;
  else { p = _apiBase(path, options); readCache.set(key, { at: Date.now(), p }); p.catch(() => readCache.delete(key)); }
  const data = await p;
  return data && typeof data === 'object' ? (typeof structuredClone === 'function' ? structuredClone(data) : JSON.parse(JSON.stringify(data))) : data;
};
window.api = api;

// The setup checklist downloaded every product, order and customer on each visit to the
// dashboard. Once the shop is selling, it is never needed again on this phone.
const _updateGettingStarted = updateGettingStarted;
updateGettingStarted = async function () {
  try { if (localStorage.getItem('baraka_setup_done') === '1') { document.getElementById('getting-started-card').style.display = 'none'; return; } } catch (_) {}
  await _updateGettingStarted();
  if (document.getElementById('getting-started-card')?.style.display === 'none') { try { localStorage.setItem('baraka_setup_done', '1'); } catch (_) {} }
};

/* ═══════════ Problems are reported, so they can be fixed ═══════════ */
let errorsSent = 0;
const sentMessages = new Set();
function reportProblem(message, detail) {
  if (!authToken || errorsSent >= 10) return;
  const m = String(message || 'error').slice(0, 300);
  if (sentMessages.has(m) || /ResizeObserver|Script error\.?$|NotFoundError|AbortError/.test(m)) return;
  sentMessages.add(m); errorsSent++;
  const page = document.querySelector('.page.active')?.id?.replace('page-', '') || '';
  _apiBase('/business?resource=client-error', { method: 'POST', body: JSON.stringify({ message: m, detail: String(detail || '').slice(0, 1500), page, version: window.APP_VERSION }) }).catch(() => {});
}
window.addEventListener('error', (e) => reportProblem(e.message, `${e.filename || ''}:${e.lineno || ''}:${e.colno || ''} ${e.error?.stack || ''}`));
window.addEventListener('unhandledrejection', (e) => {
  const r = e.reason;
  if (r?.offline || r?.status) return; // no internet / server answered with a message: not a bug in the app
  reportProblem(r?.message || String(r), r?.stack);
});

/* ═══════════ Bulk prices ═══════════ */
function productById(id) { return (allProducts || []).find(p => p.id === Number(id)); }
function bulkUnitPrice(productId, qty, listPrice) {
  const p = productById(productId);
  const breaks = Array.isArray(p?.price_breaks) ? p.price_breaks : [];
  const hit = breaks.filter(b => Number(qty) >= Number(b.min)).sort((a, b) => b.min - a.min)[0];
  if (!hit || !(Number(hit.price) < Number(listPrice))) return listPrice;
  if (p.cost_price !== undefined && Number(p.cost_price) > 0 && Number(hit.price) < Number(p.cost_price)) return listPrice;
  return Number(hit.price);
}
window.bulkUnitPrice = bulkUnitPrice;
const breaksText = (breaks) => (breaks || []).map(b => `${fmtQty(b.min)}=${Number(b.price)}`).join(', ');
window.readPriceBreaks = function () {
  const el = document.getElementById('product-breaks');
  if (!el) return undefined;
  const v = el.value.trim();
  if (!v) return [];
  return v.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean).map(s => { const [min, price] = s.split(/[=:@]/).map(x => Number(String(x).replace(/[^\d.]/g, ''))); return { min, price }; });
};
(function addBreaksField() {
  const trade = document.getElementById('product-trade-price');
  if (!trade || document.getElementById('product-breaks')) return;
  trade.closest('.field-row').insertAdjacentHTML('afterend', `<div class="field"><label>Bulk prices (optional) — quantity = price each</label>
    <input id="product-breaks" placeholder="e.g. 10=750, 50=700  (10 or more: 750 each)" autocomplete="off">
    <div style="font-size:12px; color:var(--muted); margin-top:4px;">Used automatically at the till and in quotes for normal customers. Never below the buying price.</div></div>`);
})();
const _openEditProductSturdy = openEditProduct;
openEditProduct = function (id) { _openEditProductSturdy(id); const el = document.getElementById('product-breaks'); if (el) el.value = breaksText(productById(id)?.price_breaks); };
document.getElementById('add-product-btn')?.addEventListener('click', () => { const el = document.getElementById('product-breaks'); if (el) el.value = ''; });
// Till: the price follows the quantity (e.g. 10 m or more of velvet at 750), unless a price was agreed by hand.
const _posPriceSturdy = posPrice;
posPrice = function (item) {
  const base = _posPriceSturdy(item);
  if (item.agreed != null) return base;
  return Math.min(base, bulkUnitPrice(item.product_id, item.qty, base));
};
window.posPrice = posPrice;

/* ═══════════ Birthdays ═══════════ */
(function addBirthdayField() {
  const type = document.getElementById('customer-type');
  if (!type || document.getElementById('customer-birthday')) return;
  type.closest('.field').insertAdjacentHTML('afterend', `<div class="field"><label>Birthday (optional — for a greeting)</label><input type="date" id="customer-birthday"></div>`);
})();
const _openAddCustomerSturdy = openAddCustomer;
openAddCustomer = function () { _openAddCustomerSturdy.apply(this, arguments); const b = document.getElementById('customer-birthday'); if (b) b.value = ''; };
async function drawBirthdays() {
  const slot = document.getElementById('dash-todo');
  if (!slot) return;
  await ensureCustomers();
  const md = todayKE().slice(5, 10);
  const today = (allCustomers || []).filter(c => c.birthday && String(c.birthday).slice(5, 10) === md && c.phone);
  document.getElementById('bday-card')?.remove();
  if (!today.length) return;
  slot.insertAdjacentHTML('beforeend', `<div class="card" id="bday-card" style="margin-bottom:20px;"><h3 style="font-size:16px; margin-bottom:6px;">🎂 Birthdays today</h3>
    ${today.map(c => `<div style="display:flex; justify-content:space-between; gap:8px; align-items:center; padding:6px 0; border-bottom:1px solid var(--line); font-size:13.5px;">
      <span><b>${escapeHtml(c.name)}</b> ${escapeHtml(c.phone)}</span><button class="btn btn-ghost btn-sm" style="width:auto;" data-bday="${Number(c.id)}">Send greeting</button></div>`).join('')}</div>`);
  document.getElementById('bday-card').addEventListener('click', (e) => {
    const b = e.target.closest('[data-bday]');
    if (!b) return;
    const c = allCustomers.find(x => x.id === Number(b.dataset.bday));
    openWhatsApp(c.phone, `Happy birthday ${String(c.name).split(' ')[0]}! 🎉 Wishing you a blessed year — from all of us at Baraka West Mini Hardware, Kabarnet.`);
    b.textContent = 'Sent ✓'; b.disabled = true;
  });
}
const _drawTodoSturdy = drawTodo;
drawTodo = async function () { await _drawTodoSturdy(); await drawBirthdays(); };

/* ═══════════ Supplier price hints (when ordering) ═══════════ */
const priceHints = new Map();
async function supplierHint(productId) {
  if (!isBackOffice()) return '';
  if (!priceHints.has(productId)) {
    try { priceHints.set(productId, await api(`/business?resource=price-history&product_id=${Number(productId)}`)); } catch (_) { priceHints.set(productId, []); }
  }
  const rows = priceHints.get(productId) || [];
  if (!rows.length) return '';
  const cheapest = rows.slice().sort((a, b) => Number(a.last_cost) - Number(b.last_cost))[0];
  return `Last bought: ${rows.map(r => `${escapeHtml(r.supplier_name)} ${money(r.last_cost)} (${niceDate(r.last_date)})`).join(' · ')}${rows.length > 1 ? ` — cheapest: <b>${escapeHtml(cheapest.supplier_name)}</b>` : ''}`;
}
// Adds the hint under each line of a new supplier order.
new MutationObserver(async () => {
  const box = document.getElementById('po-lines');
  if (!box) return;
  for (const row of box.querySelectorAll('[data-po-q]')) {
    const line = row.closest('div');
    if (!line || line.dataset.hinted) continue;
    line.dataset.hinted = '1';
    const title = line.querySelector('span')?.textContent;
    const p = (allProducts || []).find(x => x.name === title);
    if (!p) continue;
    const hint = await supplierHint(p.id);
    if (hint && line.isConnected) line.insertAdjacentHTML('afterend', `<div class="po-hint" style="font-size:12px; color:var(--muted); margin:-2px 0 6px;">${hint}</div>`);
  }
}).observe(document.body, { childList: true, subtree: true });

/* ═══════════ More Kiswahili ═══════════ */
if (typeof SW === 'object') Object.assign(SW, {
  'Quotations': 'Bei za makadirio', 'New quotation': 'Makadirio mapya', '+ New quotation': '+ Makadirio mapya', 'Open quotes': 'Makadirio yaliyo wazi',
  'To follow up': 'Za kufuatilia', 'Won this month': 'Zilizokubaliwa mwezi huu', 'Win rate (90 days)': 'Kiwango cha mafanikio (siku 90)', 'Open': 'Wazi',
  'Won': 'Imekubaliwa', 'Lost & expired': 'Zilizopotea na kuisha', 'Send on WhatsApp': 'Tuma kwa WhatsApp', 'Follow up': 'Fuatilia', 'Edit': 'Hariri',
  'Copy': 'Nakili', 'Take deposit': 'Pokea amana', 'Turn into sale': 'Geuza kuwa mauzo', 'Make it a job': 'Ifanye kazi ya karakana', 'Mark lost': 'Weka imepotea',
  'Add shop items': 'Ongeza bidhaa za duka', '+ Labour': '+ Ufundi', '+ Transport': '+ Usafiri', '+ Other line': '+ Mstari mwingine',
  'Discount (KSh)': 'Punguzo (KSh)', 'Price held for': 'Bei inashikiliwa kwa', 'Notes for the customer (optional)': 'Maelezo kwa mteja (hiari)',
  'Save & send on WhatsApp': 'Hifadhi na tuma kwa WhatsApp', 'Choose the customer': 'Chagua mteja', 'Customer for this sale': 'Mteja wa mauzo haya',
  '+ Add a new customer': '+ Ongeza mteja mpya', 'To do': 'Ya kufanya', "This month's target": 'Lengo la mwezi huu', 'Set target': 'Weka lengo',
  'Last 14 days': 'Siku 14 zilizopita', 'See trends': 'Angalia mwenendo', 'Take a deposit': 'Pokea amana', '+ Take a deposit': '+ Pokea amana',
  'Give back': 'Rudisha', 'History': 'Historia', 'Add more': 'Ongeza', 'Start counting': 'Anza kuhesabu', 'See differences': 'Ona tofauti',
  'Finish & fix stock': 'Maliza na rekebisha stoki', '+ Make an offcut': '+ Tengeneza kipande', '+ Register a roll': '+ Sajili roli',
  'Offcuts for sale': 'Vipande vya kuuza', 'Rolls': 'Roli', '+ New order': '+ Oda mpya', 'It arrived': 'Imefika', 'Fill from the reorder list': 'Jaza kutoka orodha ya kuagiza',
  'Check': 'Kagua', '+ Add worker': '+ Ongeza mfanyakazi', 'Days worked': 'Siku alizofanya', 'Advance': 'Malipo ya mapema', '+ Regular bill': '+ Bili ya kawaida',
  'Regular bills': 'Bili za kawaida', 'Paid': 'Imelipwa', 'Put ticked items on offer': 'Weka zilizochaguliwa kwenye ofa', 'Share offer on WhatsApp': 'Shiriki ofa kwa WhatsApp',
  'Show who will get it': 'Onyesha watakaopokea', 'Stop offers': 'Acha ofa', 'Photos': 'Picha', 'Ask for a review': 'Omba maoni',
  'Visitors, last 30 days': 'Wageni, siku 30', 'Save notice': 'Hifadhi tangazo', 'Save hours': 'Hifadhi saa', 'Print QR poster': 'Chapisha bango la QR',
  'Popular products (shown first)': 'Bidhaa maarufu (zinaonyeshwa kwanza)', 'Opening hours & phones': 'Saa za kazi na simu', 'Google reviews': 'Maoni ya Google',
  'Choose favourites': 'Chagua unazopenda', '★ Choose favourites': '★ Chagua unazopenda', 'More': 'Zaidi', '🖨 Print receipt': '🖨 Chapisha risiti',
  'Birthdays today': 'Siku za kuzaliwa leo', 'Send greeting': 'Tuma salamu', 'Bulk prices (optional) — quantity = price each': 'Bei za jumla (hiari) — idadi = bei ya kila moja',
});

/* ═══════════ Owner: app problems (on the Activity log) ═══════════ */
const _renderActivitySturdy = renderActivity;
renderActivity = async function (filter = '') {
  if (filter !== '__problems') {
    await _renderActivitySturdy(filter);
  } else {
    await _renderActivitySturdy('');
    document.querySelectorAll('#page-activity [data-act]').forEach(b => b.classList.remove('active'));
  }
  const pills = document.querySelector('#page-activity .filter-pills');
  if (!pills || currentAdmin?.role !== 'owner' || pills.querySelector('[data-act="__problems"]')) return;
  pills.insertAdjacentHTML('beforeend', `<button class="pill ${filter === '__problems' ? 'active' : ''}" data-act="__problems">App problems</button>`);
  pills.querySelector('[data-act="__problems"]').addEventListener('click', () => renderActivity('__problems'));
  if (filter !== '__problems') return;
  let rows;
  try { rows = await api('/business?resource=client-error'); } catch (err) { return showToast(err.message, 'error'); }
  document.getElementById('act-list').innerHTML = `<p style="font-size:13px; color:var(--muted); margin-bottom:6px;">Errors that happened on staff phones. Send a screenshot of this list when asking for a fix.</p>` +
    rowsOrEmpty(rows.map(e => `<div style="padding:8px 0; border-bottom:1px solid var(--line); font-size:13px;">
      <span style="color:var(--muted); font-size:12px;">${new Date(e.at).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' })} · ${escapeHtml(e.page || '')} · ${escapeHtml(e.app_version || '')}</span><br>
      <b>${escapeHtml(e.admin_name || '')}</b> ${escapeHtml(e.message)}</div>`), 'No problems reported. 🎉');
};

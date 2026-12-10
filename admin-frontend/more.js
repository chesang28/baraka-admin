/* Baraka admin — website reservations, customer grades, fundi loyalty,
   barcode scanning and Kiswahili. Loaded last. */

/* ═══════════ Website reservations ═══════════ */
const WO_STATUS = { new: ['New', 'danger'], confirmed: ['Confirmed', 'warn'], collected: ['Collected', 'success'], cancelled: ['Cancelled', 'danger'] };
let webOrders = [];

async function refreshWebOrderCount() {
  if (!currentAdmin) return;
  try {
    const open = await api('/business?resource=web-orders&open=1');
    const fresh = open.filter(o => o.status === 'new').length;
    const el = document.getElementById('weborders-count');
    if (el) { el.textContent = fresh; el.style.display = fresh ? '' : 'none'; }
    return fresh;
  } catch (_) { return 0; }
}
setInterval(refreshWebOrderCount, 2 * 60 * 1000);
setTimeout(refreshWebOrderCount, 2500);

function woTotal(o) { return (o.items || []).reduce((s, i) => s + Number(i.price) * Number(i.quantity), 0); }

async function renderWebOrders(filter = 'open') {
  const page = document.getElementById('page-weborders');
  page.innerHTML = `${pageHead('Website orders', 'Reservations for pickup and measuring-visit requests from your website')}
    <div class="filter-pills" style="margin-bottom:16px;">
      <button class="pill ${filter === 'open' ? 'active' : ''}" data-wo-filter="open">To handle</button>
      <button class="pill ${filter === 'all' ? 'active' : ''}" data-wo-filter="all">All</button></div>
    <div id="wo-list"><p style="color:var(--muted)">Loading…</p></div>`;
  page.querySelectorAll('[data-wo-filter]').forEach(b => b.addEventListener('click', () => renderWebOrders(b.dataset.woFilter)));
  try {
    webOrders = await api(`/business?resource=web-orders${filter === 'open' ? '&open=1' : ''}`);
  } catch (err) { return showToast(err.message, 'error'); }
  refreshWebOrderCount();
  const list = document.getElementById('wo-list');
  if (!webOrders.length) {
    list.innerHTML = `<div class="card"><p style="color:var(--muted); font-size:14px;">No reservations ${filter === 'open' ? 'waiting' : 'yet'}. Customers can reserve from your website with the "Reserve" button on each product.</p></div>`;
    return;
  }
  list.innerHTML = webOrders.map(o => {
    const [label, kind] = WO_STATUS[o.status] || [o.status, 'warn'];
    const open = o.status === 'new' || o.status === 'confirmed';
    return `<div class="card" style="margin-bottom:14px;">
      <div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap; align-items:flex-start;">
        <div><b>${o.kind === 'visit' ? 'V' : 'R'}-${Number(o.id)} · ${escapeHtml(o.customer_name)}</b> <span class="badge badge-${kind}">${label}</span>
          ${o.kind === 'visit' ? '<span class="badge badge-warn">Measuring visit</span>' : ''}
          <div style="font-size:12.5px; color:var(--muted); margin-top:3px;">${escapeHtml(o.phone)} · ${escapeHtml(window.branchName ? branchName(o.branch_id) : '')} ·
            ${new Date(o.created_at).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })}</div></div>
        ${o.kind === 'visit' ? '' : `<div style="font-family:'Fraunces',serif; font-size:20px;">${money(woTotal(o))}</div>`}
      </div>
      <div style="margin:10px 0; font-size:13.5px;">${(o.items || []).map(i => `${fmtQty(i.quantity)} ${unitShort(i.unit)} × ${escapeHtml(i.name)} <span style="color:var(--muted)">@ ${money(i.price)}</span>`).join('<br>')}</div>
      ${o.note ? `<div style="font-size:13px; color:${o.kind === 'visit' ? 'inherit' : 'var(--muted)'}; margin-bottom:10px; white-space:pre-line;">${o.kind === 'visit' ? escapeHtml(o.note) : `"${escapeHtml(o.note)}"`}</div>` : ''}
      ${open ? `<div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button class="btn btn-ghost btn-sm" style="width:auto;" data-wo-wa="${Number(o.id)}">WhatsApp customer</button>
        ${o.kind === 'visit' ? `<button class="btn btn-ghost btn-sm" style="width:auto;" data-wo-job="${Number(o.id)}">Make it a job</button>`
          : `<button class="btn btn-ghost btn-sm" style="width:auto;" data-wo-till="${Number(o.id)}">Sell at the till</button>`}
        ${o.status === 'new' ? `<button class="btn btn-ghost btn-sm" style="width:auto;" data-wo-status="confirmed" data-id="${Number(o.id)}">Mark confirmed</button>` : ''}
        <button class="btn btn-ghost btn-sm" style="width:auto;" data-wo-status="collected" data-id="${Number(o.id)}">Collected</button>
        <button class="btn btn-ghost btn-sm" style="width:auto; color:var(--danger);" data-wo-status="cancelled" data-id="${Number(o.id)}">Cancel</button>
      </div>` : ''}
    </div>`;
  }).join('');
}

document.getElementById('page-weborders')?.addEventListener('click', async (e) => {
  const wa = e.target.closest('[data-wo-wa]');
  const till = e.target.closest('[data-wo-till]');
  const st = e.target.closest('[data-wo-status]');
  const job = e.target.closest('[data-wo-job]');
  const o = webOrders.find(x => x.id === Number((wa || till || {}).dataset?.woWa || (wa || till || {}).dataset?.woTill || job?.dataset.woJob || st?.dataset.id));
  if (!o) return;
  if (job) {
    const [title, ...rest] = String(o.note || '').split('\n');
    goToPage('jobs');
    await newJob({ customer_name: o.customer_name, phone: o.phone, title: title.replace(/^Measuring visit:\s*/, ''), details: rest.join('\n') + ` (website request V-${o.id})` });
    return;
  }
  if (wa && o.kind === 'visit') {
    openWhatsApp(o.phone, `Hello ${o.customer_name}, this is Baraka West Mini Hardware about your request V-${o.id} (${String(o.note || '').split('\n')[0]}). When can we come to measure?`);
    if (o.status === 'new') await setWoStatus(o.id, 'confirmed', true);
    return;
  }
  if (wa) {
    const lines = [`Hello ${o.customer_name}, this is Baraka West Mini Hardware about your reservation R-${o.id}:`,
      ...(o.items || []).map(i => `• ${fmtQty(i.quantity)} ${unitShort(i.unit)} × ${i.name}`),
      `Total: ${money(woTotal(o))}. Your items are ready for pickup at our ${window.branchName ? branchName(o.branch_id) : 'shop'}. Karibu!`];
    openWhatsApp(o.phone, lines.join('\n'));
    if (o.status === 'new') await setWoStatus(o.id, 'confirmed', true);
  }
  if (till) {
    try { if (!allProducts.length) allProducts = await api('/products'); } catch (err) { return showToast(err.message, 'error'); }
    posCart = [];
    const missing = [];
    (o.items || []).forEach(i => {
      const p = allProducts.find(x => x.id === Number(i.product_id));
      if (!p || Number(p.stock_quantity) < Number(i.quantity)) { missing.push(i.name); return; }
      addToPosCart(p.id);
      setPosCartQty(p.id, Number(i.quantity));
    });
    goToPage('pos');
    showToast(missing.length ? `Not enough stock here for: ${missing.join(', ')}` : `Reservation R-${o.id} is in the till — confirm the sale, then mark it collected.`, missing.length ? 'error' : 'success');
  }
  if (st) {
    if (st.dataset.woStatus === 'cancelled' && !confirm(`Cancel ${o.kind === 'visit' ? 'V' : 'R'}-${o.id}?`)) return;
    await setWoStatus(o.id, st.dataset.woStatus);
  }
});
async function setWoStatus(id, status, quiet) {
  try {
    await api(`/business?resource=web-orders&id=${id}`, { method: 'PUT', body: JSON.stringify({ status }) });
    if (!quiet) showToast(`Website order ${id}: ${WO_STATUS[status][0].toLowerCase()}.`);
    renderWebOrders('open');
  } catch (err) { showToast(err.message, 'error'); }
}

/* ═══════════ Customer grade and fundi tier ═══════════ */
let scoresById = new Map();
async function loadScores() {
  try { scoresById = new Map((await api('/business?resource=scores')).map(s => [String(s.customer_id), s])); } catch (_) { /* optional */ }
  return scoresById;
}
function gradeBadge(s) {
  if (!s) return '';
  const g = { A: ['Pays on time', 'success'], B: ['Sometimes late', 'warn'], C: ['Often late', 'danger'], New: ['New', 'warn'] }[s.grade];
  const tier = s.tier && s.tier !== 'Member' ? ` <span class="badge" style="background:${s.tier === 'Gold' ? '#F3E3B8; color:#6b4f12' : '#E6E8EC; color:#3d4450'};">${s.tier} fundi</span>` : '';
  return g ? `<span class="badge badge-${g[1]}" title="${s.paid_on_time} on time, ${s.paid_late} late, ${s.unpaid_overdue} overdue">${s.grade === 'New' ? 'New' : s.grade} · ${g[0]}</span>${tier}` : tier;
}
const _loadDebtorsInfoBase = window.loadDebtorsInfo;
window.loadDebtorsInfo = async function () {
  await _loadDebtorsInfoBase();
  await loadScores();
  document.querySelectorAll('[data-overdue]').forEach(cell => {
    const s = scoresById.get(cell.dataset.overdue);
    if (s) cell.insertAdjacentHTML('beforeend', `<div style="margin-top:4px;">${gradeBadge(s)}</div>`);
  });
};

// Top fundis this month (Reports page): thank them on WhatsApp.
const _renderReportsBase = renderReports;
renderReports = async function (...args) {
  await _renderReportsBase(...args);
  const body = document.getElementById('rep-body');
  if (!body) return;
  await loadScores();
  if (!allCustomers?.length) { try { allCustomers = await api('/customers'); } catch (_) { return; } }
  const fundis = allCustomers.filter(c => c.customer_type === 'trade')
    .map(c => ({ c, s: scoresById.get(String(c.id)) })).filter(x => x.s && Number(x.s.spend_30d) > 0)
    .sort((a, b) => Number(b.s.spend_30d) - Number(a.s.spend_30d)).slice(0, 10);
  body.insertAdjacentHTML('beforeend', `<div class="card" style="margin-top:20px;">
    <h3 style="font-size:16px; margin-bottom:4px;">Top fundis (last 30 days)</h3>
    <p style="font-size:12.5px; color:var(--muted); margin-bottom:10px;">Silver from ${money(50000)} a month, Gold from ${money(150000)}. Thank them — loyal fundis bring repeat business.</p>
    ${fundis.length ? fundis.map((x, i) => `<div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:8px 0; border-bottom:1px solid var(--line); font-size:13.5px;">
      <span>${i + 1}. <b>${escapeHtml(x.c.name)}</b> ${gradeBadge(x.s)}</span>
      <span style="display:flex; gap:8px; align-items:center;"><span class="mono">${money(x.s.spend_30d)}</span>
        ${x.c.phone ? `<button class="btn btn-ghost btn-sm" style="width:auto;" data-thank="${Number(x.c.id)}">Thank on WhatsApp</button>` : ''}</span></div>`).join('')
      : '<p style="color:var(--muted); font-size:14px;">No trade customers bought in the last 30 days. Mark carpenters and tailors as "Trade" in the credit ledger.</p>'}
  </div>`);
  body.querySelectorAll('[data-thank]').forEach(btn => btn.addEventListener('click', () => {
    const x = fundis.find(f => f.c.id === Number(btn.dataset.thank));
    const next = x.s.tier === 'Gold' ? '' : x.s.tier === 'Silver'
      ? ` You are ${money(150000 - Number(x.s.spend_30d))} away from Gold this month.`
      : ` You are ${money(50000 - Number(x.s.spend_30d))} away from Silver this month.`;
    openWhatsApp(x.c.phone, `Hello ${x.c.name}, thank you for choosing Baraka West Mini Hardware! You bought ${money(x.s.spend_30d)} with us in the last 30 days` +
      `${x.s.tier && x.s.tier !== 'Member' ? ` — you are a ${x.s.tier} fundi` : ''}.${next} Karibu tena!`);
  }));
};

/* ═══════════ Barcode scanning (phone camera; USB scanners type into the search box) ═══════════ */
async function scanBarcode() {
  if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) {
    showToast('This browser cannot scan with the camera. Use Chrome on Android, type the number, or plug in a USB scanner.', 'error');
    return null;
  }
  return new Promise((resolve) => {
    let stream = null, timer = null, done = false;
    const m = openModal({ title: 'Scan a barcode', body: `<video playsinline muted style="width:100%; border-radius:10px; background:#000; aspect-ratio:4/3; object-fit:cover;"></video>
      <p style="font-size:13px; color:var(--muted); margin-top:8px;">Point the camera at the barcode.</p>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-close>Cancel</button></div>` });
    const finish = (code) => {
      if (done) return; done = true;
      clearInterval(timer);
      if (stream) stream.getTracks().forEach(t => t.stop());
      m.close();
      resolve(code);
    };
    new MutationObserver((_, obs) => { if (!document.body.contains(m.wrap)) { obs.disconnect(); finish(null); } }).observe(document.body, { childList: true });
    const video = m.wrap.querySelector('video');
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then(async (s) => {
      stream = s; video.srcObject = s; await video.play();
      const detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'] });
      timer = setInterval(async () => {
        try { const codes = await detector.detect(video); if (codes.length) finish(codes[0].rawValue); } catch (_) { /* keep trying */ }
      }, 300);
    }).catch(() => { showToast('Camera not available — allow camera access for this site.', 'error'); finish(null); });
  });
}

(function addTillScanButton() {
  const search = document.getElementById('pos-search');
  if (!search || document.getElementById('pos-scan-btn')) return;
  search.insertAdjacentHTML('afterend', `<button type="button" class="btn btn-ghost btn-sm" id="pos-scan-btn" style="width:auto; margin-top:8px;">Scan barcode</button>`);
  document.getElementById('pos-scan-btn').addEventListener('click', async () => {
    const code = await scanBarcode();
    if (!code) return;
    if (!allProducts.length) { try { allProducts = await api('/products'); } catch (_) { /* offline list */ } }
    const p = allProducts.find(x => (x.barcode && x.barcode === code.trim()) || `BW${String(x.id).padStart(5, '0')}` === code.trim().toUpperCase());
    if (p) { addToPosCart(p.id); showToast(`Added ${p.name}.`); }
    else showToast(`No product has barcode ${code}. Add it to a product under Products → Edit.`, 'error');
  });
})();
document.getElementById('product-barcode-scan')?.addEventListener('click', async () => {
  const code = await scanBarcode();
  if (code) document.getElementById('product-barcode').value = code.trim();
});

/* ═══════════ Kiswahili ═══════════ */
const SW = {
  'Dashboard': 'Dashibodi', 'Jobs': 'Kazi za karakana', 'Deliveries': 'Usafirishaji', 'Workshop & customers': 'Karakana na wateja', 'Trends': 'Mwenendo', 'Sell at': 'Uza kwa', 'Starting float (KSh)': 'Pesa ya kuanzia (KSh)', 'Products': 'Bidhaa', 'Log a Sale': 'Uza', 'Analytics': 'Takwimu', 'Credit Ledger': 'Madeni',
  'Quotations': 'Bei za makadirio', 'Website orders': 'Oda za tovuti', 'Back office': 'Ofisi', 'Expenses': 'Matumizi',
  'Control': 'Udhibiti', 'Deposits': 'Amana', 'Stock take': 'Kuhesabu stoki', 'Offcuts & rolls': 'Vipande na roli', 'Supplier orders': 'Oda kwa wasambazaji',
  'Switch person': 'Badilisha mtu', 'My quick PIN': 'PIN yangu', 'Phone bottom bar': 'Vitufe vya chini', 'Send statements': 'Tuma taarifa za deni',
  'Slow stock': 'Bidhaa zisizouzika', 'Customer offers': 'Ofa kwa wateja', 'Money ahead': 'Pesa zijazo',
  'M-Pesa check': 'Kukagua M-Pesa', 'Workers': 'Wafanyakazi', 'Activity log': 'Kumbukumbu', 'Change prices': 'Badilisha bei', 'Website': 'Tovuti',
  'Cash-up': 'Hesabu ya pesa', 'Suppliers & Deliveries': 'Wasambazaji na mizigo', 'Profit & Reports': 'Faida na ripoti',
  'Import & Export': 'Leta na pakua data', 'Staff': 'Wafanyakazi', 'Appearance': 'Mwonekano', 'Change password': 'Badilisha nenosiri',
  'Sign out': 'Toka', 'Branch': 'Tawi', 'All branches': 'Matawi yote', 'Home': 'Nyumbani', 'Stock': 'Stoki', 'Credit': 'Mikopo',
  "Today's Revenue": 'Mauzo ya leo', "Today's Profit": 'Faida ya leo', 'Last 7 Days': 'Siku 7 zilizopita', 'Low Stock Items': 'Bidhaa zinazoisha',
  'Low stock alerts': 'Bidhaa zinazoisha', 'Top sellers (30 days)': 'Zinazouzwa zaidi (siku 30)', 'Today in one message': 'Leo kwa ujumbe mmoja',
  'Send on WhatsApp': 'Tuma kwa WhatsApp', 'Reorder soon': 'Agiza tena karibuni', 'Full list': 'Orodha kamili', 'Check these prices': 'Angalia bei hizi',
  'Fix price': 'Rekebisha bei', 'Search products...': 'Tafuta bidhaa...', 'Search products by name...': 'Tafuta bidhaa kwa jina...',
  'Search products': 'Tafuta bidhaa', 'Tap to add': 'Gusa kuongeza', 'Scan barcode': 'Skani barcode', 'Customer details': 'Maelezo ya mteja',
  'No customer selected': 'Hakuna mteja aliyechaguliwa', 'Payment method': 'Njia ya malipo', 'Cash': 'Pesa taslimu', 'Bank': 'Benki',
  'Confirm sale': 'Thibitisha mauzo', 'Record & Invoice': 'Rekodi na ankara', 'Recent sales': 'Mauzo ya hivi karibuni',
  'Your sale is empty. Search above to add a product.': 'Mauzo hayana kitu. Tafuta juu kuongeza bidhaa.',
  '+ Add product': '+ Ongeza bidhaa', 'Move stock': 'Hamisha stoki', 'Price list & labels': 'Orodha ya bei na lebo', 'My Stock': 'Stoki yangu',
  'Product Catalog': 'Katalogi', 'All': 'Zote', 'Product': 'Bidhaa', 'Category': 'Aina', 'Price': 'Bei', 'Status': 'Hali',
  'In stock': 'Ipo', 'Out of stock': 'Imeisha', 'Low stock': 'Inaisha', 'Customer': 'Mteja', 'Phone': 'Simu', 'Credit limit': 'Kikomo cha mkopo',
  'Balance': 'Salio', 'Overdue': 'Imechelewa', '+ Add customer': '+ Ongeza mteja', 'Payment': 'Malipo', 'Statement': 'Taarifa', 'Remind': 'Kumbusha',
  '+ New quote': '+ Makadirio mapya', 'Pending': 'Inasubiri', 'Accepted': 'Imekubaliwa', 'Draft': 'Rasimu', 'Sold': 'Imeuzwa',
  'Record an expense': 'Rekodi matumizi', 'What for': 'Kwa ajili ya', 'Amount (KSh)': 'Kiasi (KSh)', 'Paid with': 'Imelipwa kwa',
  'Date': 'Tarehe', 'Note (optional)': 'Maelezo (hiari)', 'Save expense': 'Hifadhi matumizi', 'Save': 'Hifadhi', 'Cancel': 'Ghairi',
  'Close': 'Funga', 'Done': 'Imekamilika', 'Print': 'Chapisha', 'End-of-day cash count': 'Hesabu ya pesa ya jioni',
  'Enter the count': 'Weka hesabu', 'Cash in the drawer (KSh)': 'Pesa kwenye droo (KSh)', 'Save count': 'Hifadhi hesabu',
  'Should be in the drawer': 'Inapaswa kuwa kwenye droo', 'Suppliers': 'Wasambazaji', 'Receive a delivery': 'Pokea mzigo',
  'Past deliveries': 'Mizigo iliyopita', '+ Add supplier': '+ Ongeza msambazaji', 'You owe': 'Unadaiwa', 'Pay': 'Lipa',
  'Add to stock': 'Ongeza kwenye stoki', 'Profit & reports': 'Faida na ripoti', 'Today': 'Leo', 'Yesterday': 'Jana',
  'Last 7 days': 'Siku 7', 'This month': 'Mwezi huu', 'Last month': 'Mwezi uliopita', 'Show': 'Onyesha', 'Sales': 'Mauzo',
  'Gross profit': 'Faida ghafi', 'Net profit': 'Faida halisi', 'Who owes you': 'Wanaokudai', 'What to reorder': 'Cha kuagiza tena',
  'Report for bank / SACCO': 'Ripoti ya benki / SACCO', 'Top fundis (last 30 days)': 'Mafundi bora (siku 30)',
  'Thank on WhatsApp': 'Shukuru kwa WhatsApp', 'Website orders': 'Oda za tovuti', 'To handle': 'Za kushughulikia',
  'WhatsApp customer': 'WhatsApp mteja', 'Sell at the till': 'Uza kwenye kaunta', 'Mark confirmed': 'Thibitisha', 'Collected': 'Imechukuliwa',
  'Log a Sale ': 'Uza', 'Expenses ': 'Matumizi', 'Admin sign in': 'Ingia', 'Username': 'Jina la mtumiaji', 'Password': 'Nenosiri', 'Sign in': 'Ingia',
  'Language / Lugha': 'Lugha / Language', 'Theme': 'Mandhari', 'Colour': 'Rangi', 'Text size': 'Ukubwa wa maandishi',
  'Same as phone': 'Kama simu', 'Light': 'Mwanga', 'Dark': 'Giza', 'Normal': 'Kawaida', 'Large': 'Kubwa',
  'Undo this sale': 'Futa mauzo haya', 'Moving from another system?': 'Unahama kutoka mfumo mwingine?',
  'Choose Excel / CSV file': 'Chagua faili ya Excel / CSV', 'Download a sample': 'Pakua mfano',
};
const originalText = new WeakMap();
let lang = 'en';
function translateNode(node) {
  if (node.nodeType === 3) {
    const raw = node.nodeValue; const key = raw.trim();
    if (!key) return;
    if (!originalText.has(node)) originalText.set(node, raw);
    const orig = originalText.get(node).trim();
    const target = lang === 'sw' && SW[orig] ? SW[orig] : orig;
    if (key !== target) node.nodeValue = raw.replace(key, target);
  } else if (node.nodeType === 1 && node.placeholder) {
    if (!node.dataset.phEn) node.dataset.phEn = node.placeholder;
    node.placeholder = lang === 'sw' && SW[node.dataset.phEn] ? SW[node.dataset.phEn] : node.dataset.phEn;
  }
}
function translateTree(root) {
  if (!root) return;
  if (root.nodeType === 1 && /^(SCRIPT|STYLE|TEXTAREA)$/.test(root.tagName)) return;
  translateNode(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n; while ((n = walker.nextNode())) {
    if (n.nodeType === 1 && /^(SCRIPT|STYLE|TEXTAREA)$/.test(n.tagName)) continue;
    if (n.nodeType === 3 && n.parentElement?.closest('input, textarea, [contenteditable]')) continue;
    translateNode(n);
  }
}
let translating = false;
const i18nObserver = new MutationObserver((muts) => {
  if (lang !== 'sw' || translating) return;
  translating = true;
  muts.forEach(m => m.addedNodes.forEach(translateTree));
  translating = false;
});
function setLanguage(next) {
  lang = next === 'sw' ? 'sw' : 'en';
  document.documentElement.lang = lang;
  translating = true; translateTree(document.body); translating = false;
  if (lang === 'sw') i18nObserver.observe(document.body, { childList: true, subtree: true });
  else i18nObserver.disconnect();
}
window.setLanguage = setLanguage;
try { const a = JSON.parse(localStorage.getItem('baraka_appearance') || '{}'); if (a.lang === 'sw') setLanguage('sw'); } catch (_) { /* default English */ }

/* ═══════════ Page routing ═══════════ */
const _onPageOpenExtras = window.onPageOpen;
window.onPageOpen = function (page) {
  _onPageOpenExtras(page);
  if (page === 'weborders') renderWebOrders('open');
};

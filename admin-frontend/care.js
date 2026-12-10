/* Baraka admin — care pack: practice mode, phone alerts, typed/pasted stock lists, Kiswahili help,
   cash-up history and warnings, backup to Google Drive (share sheet). Loaded last. */

/* ═══════════ 1. Practice mode (nothing is saved) ═══════════ */
let practice = false;
try { practice = localStorage.getItem('baraka_practice') === '1'; } catch (_) {}
document.head.insertAdjacentHTML('beforeend', `<style>
  #practice-bar{position:fixed; top:0; left:0; right:0; z-index:9999; background:#E8862A; color:#1B1209; text-align:center; font:600 13.5px/1.3 Inter, sans-serif; padding:7px 12px; display:none;}
  html.practice #practice-bar{display:block;} html.practice body{padding-top:32px;}
  html.practice .main{outline:3px dashed #E8862A; outline-offset:-3px;}
</style>`);
document.body.insertAdjacentHTML('afterbegin', `<div id="practice-bar" role="status">PRACTICE MODE — sales, payments and changes are NOT saved. <button type="button" id="practice-off" style="margin-left:8px; border:0; border-radius:999px; padding:3px 10px; font:inherit; cursor:pointer;">Stop practising</button></div>`);
// Products added while practising live only on this phone, so the owner can learn to add stock and sell it.
const readPracticeProducts = () => { try { return JSON.parse(localStorage.getItem('baraka_practice_products') || '[]'); } catch (_) { return []; } };
const savePracticeProducts = (list) => { try { localStorage.setItem('baraka_practice_products', JSON.stringify(list)); } catch (_) {} };
function setPractice(on) {
  if (!on) savePracticeProducts([]);
  practice = on;
  try { localStorage.setItem('baraka_practice', on ? '1' : '0'); } catch (_) {}
  document.documentElement.classList.toggle('practice', on);
  const b = document.getElementById('practice-btn'); if (b) b.textContent = on ? 'Stop practice mode' : 'Practice mode (nothing saved)';
}
document.getElementById('practice-off').addEventListener('click', () => { setPractice(false); showToast('Practice mode off — everything is saved again.'); });
setPractice(practice);
const PRACTICE_OK = /^\/auth|resource=(features|push|client-error)/;
const _apiCare = api;
api = async function (path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  if (!practice || PRACTICE_OK.test(path)) return _apiCare(path, options);
  // Pretend M-Pesa prompts are paid after a moment.
  if (method === 'GET' && /resource=mpesa&id=-1/.test(path)) return { id: -1, status: 'paid', receipt: 'PRACTICE', amount: window.__practiceAmount || 0 };
  const pid = (path.match(/^\/products\/(-\d+)/) || [])[1];
  if (method === 'GET' && /^\/products(\?|$)/.test(path)) {
    const real = await _apiCare(path, options);
    return Array.isArray(real) ? real.concat(readPracticeProducts()) : real;
  }
  if (method === 'GET' && pid) return readPracticeProducts().find(p => p.id === Number(pid)) || {};
  if (method === 'GET') return _apiCare(path, options);
  let body = {}; try { body = JSON.parse(options.body || '{}'); } catch (_) {}
  if (path === '/products' && method === 'POST') {
    const list = readPracticeProducts();
    const p = { id: -(1000000 + Date.now() % 100000000), is_active: true, branch_stock: [], units: [], price_breaks: [], cost_price: 0, low_stock_threshold: 5, ...body,
      price: Number(body.price) || 0, stock_quantity: Number(body.stock_quantity) || 0, created_at: new Date().toISOString(), practice: true };
    list.push(p); savePracticeProducts(list);
    showToast('Practice product added — it shows only on this phone and goes when practice stops.');
    return p;
  }
  if (pid) {
    const list = readPracticeProducts();
    const i = list.findIndex(p => p.id === Number(pid));
    if (/\/image/.test(path)) return { image_url: list[i]?.image_url || null };
    if (i >= 0 && method === 'PUT') { list[i] = { ...list[i], ...body, price: body.price != null ? Number(body.price) : list[i].price, stock_quantity: body.stock_quantity != null ? Number(body.stock_quantity) : list[i].stock_quantity }; savePracticeProducts(list); showToast('Practice product changed (this phone only).'); return list[i]; }
    if (i >= 0 && method === 'DELETE') { list.splice(i, 1); savePracticeProducts(list); return { ok: true }; }
  }
  showToast('Practice — not saved.');
  // Practice sales take stock off practice products, so the stock count can be shown going down.
  if (path === '/orders' && method === 'POST') {
    const list = readPracticeProducts();
    (body.items || []).forEach(it => {
      const p = list.find(x => x.id === it.product_id);
      if (!p) return;
      const line = (typeof posCart !== 'undefined' ? posCart : []).find(c => c.product_id === it.product_id && c.altUnit);
      const unitName = it.unit || line?.altUnit?.name;
      const u = unitName ? (p.units || []).find(x => x.name === unitName) : null;
      p.stock_quantity = Math.max(0, Math.round((Number(p.stock_quantity) - Number(it.quantity) * (u ? Number(u.factor) : 1)) * 100) / 100);
    });
    savePracticeProducts(list);
  }
  if (path === '/orders') {
    const total = Math.round((body.items || []).reduce((s, i) => s + Number(i.quantity) * (i.price != null ? Number(i.price) : (() => { const p = (allProducts || []).find(x => x.id === i.product_id); const ln = (typeof posCart !== 'undefined' ? posCart : []).find(c => c.product_id === i.product_id && c.altUnit); const un = i.unit || ln?.altUnit?.name; const u = un ? (p?.units || []).find(x => x.name === un) : null; return Number(u ? u.price : p?.price || 0); })()), 0) * 100) / 100;
    const paid = (body.payments || []).reduce((s, p) => s + Number(p.amount), 0);
    return { order_id: 0, order_number: 'PRACTICE', invoice_number: 'PRACTICE', total_amount: total, payment_status: body.pay_now === false ? 'pending' : 'paid', change: Math.max(0, paid - total), owed: body.payments ? Math.max(0, total - paid) : 0, practice: true };
  }
  if (/resource=mpesa/.test(path)) { window.__practiceAmount = Number(body.amount) || 0; return { id: -1, status: 'pending', amount: body.amount }; }
  return { ok: true, practice: true, id: 0, balance: 0, refunded: 0, returned: 0, items: '', code: 'PRACTICE' };
};
window.api = api;

/* ═══════════ 2. Phone alerts for the owner ═══════════ */
const b64ToBytes = (s) => { const pad = '='.repeat((4 - s.length % 4) % 4); const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...raw].map(c => c.charCodeAt(0))); };
async function openAlerts() {
  let st = {}, lim = {};
  try { [st, lim] = await Promise.all([api('/business?resource=push', { noCache: true }), api('/business?resource=alerts', { noCache: true })]); } catch (err) { return showToast(err.message, 'error'); }
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const owner = currentAdmin?.role === 'owner';
  openModal({ title: '🔔 Alerts on this phone', submitLabel: owner ? 'Save limits' : 'Close',
    body: `<p style="font-size:14px; margin:-4px 0 12px;">Get a message on this phone when: a big sale happens, a big discount is given, goods are taken back, a sale is undone, or the drawer is short at cash-up (and if the same person is short again within a week). Free — no SMS.</p>
      ${!st.enabled ? '<p class="form-error" style="display:block;">Alerts are not switched on in the system yet.</p>' : !supported ? '<p class="form-error" style="display:block;">This browser cannot show alerts. On iPhone, add the app to the home screen first (Share → Add to Home Screen), then open it from there.</p>'
        : `<div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px;"><button type="button" class="btn btn-primary" style="width:auto;" id="alerts-on">${st.subscribed ? 'Alerts are on ✓ — send a test' : 'Turn on alerts on this phone'}</button>
          ${st.subscribed ? '<button type="button" class="btn btn-ghost" style="width:auto;" id="alerts-off">Turn off on this phone</button>' : ''}</div>`}
      ${owner ? `<div class="field-row"><div class="field"><label>Big sale from (KSh)</label><input name="big_sale" type="number" min="0" step="500" value="${Number(lim.big_sale)}"></div>
        <div class="field"><label>Big discount from (KSh)</label><input name="big_discount" type="number" min="0" step="50" value="${Number(lim.big_discount)}"></div></div>
        <div class="field"><label>Drawer short by (KSh) or more</label><input name="cash_short" type="number" min="0" step="50" value="${Number(lim.cash_short)}"></div>` : ''}`,
    onSubmit: owner ? async (form) => {
      await api('/business?resource=alerts', { method: 'PUT', body: JSON.stringify({ big_sale: form.elements.big_sale.value, big_discount: form.elements.big_discount.value, cash_short: form.elements.cash_short.value }) });
      showToast('Alert limits saved.');
    } : undefined });
  document.getElementById('alerts-on')?.addEventListener('click', async (e) => {
    try {
      if (st.subscribed) { const r = await api('/business?resource=push&action=test', { method: 'POST', body: '{}' }); return showToast(r.sent ? 'Test alert sent — check the top of the phone.' : 'No alert was delivered. Turn alerts off and on again.', r.sent ? undefined : 'error'); }
      if (await Notification.requestPermission() !== 'granted') return showToast('Alerts were not allowed. Allow notifications for this app in the phone settings.', 'error');
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(st.public_key) });
      await api('/business?resource=push', { method: 'POST', body: JSON.stringify({ subscription: sub.toJSON() }) });
      await api('/business?resource=push&action=test', { method: 'POST', body: '{}' });
      e.target.textContent = 'Alerts are on ✓ — send a test'; st.subscribed = true;
      showToast('Alerts are on. A test alert is on its way.');
    } catch (err) { showToast(err.message || 'Could not turn alerts on.', 'error'); }
  });
  document.getElementById('alerts-off')?.addEventListener('click', async () => {
    try {
      const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription();
      if (sub) { await api('/business?resource=push', { method: 'DELETE', body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); }
      showToast('Alerts turned off on this phone.');
      document.querySelectorAll('.modal-backdrop.open').forEach(x => x.classList.remove('open'));
    } catch (err) { showToast(err.message, 'error'); }
  });
}
window.openAlerts = openAlerts;

/* My settings: practice mode + alerts */
(function settingsButtons() {
  const box = document.getElementById('my-settings-box');
  if (!box || document.getElementById('practice-btn')) return;
  const style = 'width:100%; margin-bottom:8px; color:var(--chrome-fg); border-color:rgba(245,240,230,.25);';
  const mk = (id, text, roles) => { const b = document.createElement('button'); b.id = id; b.className = 'btn btn-ghost btn-sm'; b.style.cssText = style; b.textContent = text; if (roles) b.dataset.roles = roles; box.prepend(b); return b; };
  mk('practice-btn', practice ? 'Stop practice mode' : 'Practice mode (nothing saved)').addEventListener('click', () => {
    if (!practice && !confirm('Practice mode: sales, payments and changes on THIS phone are not saved, so staff can learn safely. Start?')) return;
    setPractice(!practice); showToast(practice ? 'Practice mode on — nothing is saved.' : 'Practice mode off — everything is saved again.');
  });
  mk('alerts-btn', '🔔 Alerts on this phone', 'owner,manager').addEventListener('click', () => { if (window.closeMenu) closeMenu(() => {})(); openAlerts(); });
  if (typeof applyRole === 'function' && currentAdmin) applyRole();
})();

/* ═══════════ 3. Type or paste a stock list ═══════════ */
const UNIT_WORDS = { m: 'metre', mt: 'metre', mtr: 'metre', metre: 'metre', metres: 'metre', meter: 'metre', meters: 'metre', pc: 'piece', pcs: 'piece', piece: 'piece', pieces: 'piece', each: 'piece',
  sheet: 'sheet', sheets: 'sheet', roll: 'roll', rolls: 'roll', kg: 'kg', bag: 'bag', bags: 'bag', litre: 'litre', l: 'litre', ltr: 'litre', pair: 'pair', pairs: 'pair', box: 'box', set: 'set', sets: 'set', length: 'length' };
// "Velvet grey - 800/m - 40" · "Foam 4 inch 72x48, 2400 per sheet, qty 12" · "Glue 1L @650 x20"
function parseStockLine(line) {
  const raw = line.replace(/\t/g, ' - ').replace(/\s+/g, ' ').trim();
  if (!raw || raw.length < 3) return null;
  const num = (t) => Number(String(t).replace(/,/g, ''));
  // The name is everything before the first separator ( - , @ | : ) — so "Foam 4 inch 72x48" and "Glue 1L" keep their numbers.
  const sep = raw.search(/\s[-–|]\s|,|@|:\s|\s(?:ksh|kes|price|bei|qty|quantity|stock|idadi)\b/i);
  const name = (sep > 0 ? raw.slice(0, sep) : raw.replace(/\s+\d[\d,]*(?:\.\d+)?(?:\s*\/\s*\w+)?(?:\s+\d[\d,]*)?\s*$/, '')).trim();
  const rest = sep > 0 ? raw.slice(sep) : raw.slice(name.length);
  if (!name || name.length < 2) return null;
  const unitM = rest.match(/(?:\/\s*|per\s+)(metres?|meters?|mtrs?|mt|m|pcs?|pieces?|each|sheets?|rolls?|kg|bags?|litres?|ltr|l|pairs?|box|sets?|length)\b/i);
  const loneUnit = rest.match(/\b(metres?|meters?|pcs|pieces?|sheets?|rolls?|kg|bags?|litres?|pairs?|box|sets?)\b/i);
  const unit = unitM ? UNIT_WORDS[unitM[1].toLowerCase()] : loneUnit ? UNIT_WORDS[loneUnit[1].toLowerCase()] : '';
  const qtyM = rest.match(/(?:qty|quantity|stock|idadi)\s*[:=]?\s*(\d[\d,]*(?:\.\d+)?)/i) || rest.match(/\bx\s*(\d[\d,]*(?:\.\d+)?)\b/i);
  const priceM = rest.match(/(?:ksh|kes|@|price|bei)\s*[:=]?\s*(\d[\d,]*(?:\.\d+)?)/i) || rest.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:\/|per\b)/i);
  let price = priceM ? num(priceM[1]) : null;
  let qty = qtyM ? num(qtyM[1]) : null;
  // Plain numbers left over: the first is the price, the last is how many.
  const left = [...rest.matchAll(/(?:^|[\s,:–-])(\d[\d,]*(?:\.\d+)?)(?![\d.]*\s*\/)/g)].map(m => num(m[1])).filter(v => v !== price && v !== qty);
  if (price == null && left.length) price = left.shift();
  if (qty == null && left.length) qty = left.pop();
  return { name, price: price ?? '', unit, stock: qty ?? '' };
}
window.parseStockLine = parseStockLine;
function openPasteList() {
  openModal({ title: 'Type or paste a stock list', submitLabel: 'Check the list', wide: true,
    body: `<p style="font-size:13.5px; margin:-4px 0 10px;">One item per line — name, price, unit and how many. For example:<br>
      <code>Velvet grey - 800/m - 40</code><br><code>Foam 4 inch 72x48, 2400 per sheet, qty 12</code><br><code>Contact glue 1L @650 x20</code><br>
      You see every line before anything is saved, and can fix it in the preview. Photos of a stock book: send them to whoever set up the system to read them for you.</p>
      <div class="field"><textarea name="list" rows="10" placeholder="Velvet grey - 800/m - 40"></textarea></div>`,
    onSubmit: (form) => {
      const lines = form.elements.list.value.split(/\r?\n/).map(parseStockLine).filter(Boolean);
      if (!lines.length) throw new Error('No items found. Put one item per line with its name first.');
      const rows = [['name', 'price', 'unit', 'stock'], ...lines.map(l => [l.name, l.price, l.unit, l.stock])];
      importState = { type: 'products', ...mapRows('products', rows) };
      drawImportPreview();
      document.getElementById('import-preview')?.scrollIntoView({ behavior: 'smooth' });
    } });
}
window.openPasteList = openPasteList;
const _onPageOpenCare = window.onPageOpen;
window.onPageOpen = function (page) {
  _onPageOpenCare(page);
  if (page === 'data') setTimeout(() => {
    const p = document.getElementById('page-data');
    if (!p || document.getElementById('paste-list-btn')) return;
    const anchor = p.querySelector('[data-import="products"]')?.closest('.card, div') || p.querySelector('.page-head');
    anchor?.insertAdjacentHTML('afterend', `<div class="card" style="margin:12px 0;"><b>No spreadsheet?</b> <span style="font-size:13.5px; color:var(--muted);">Type or paste the items straight from a notebook or WhatsApp.</span>
      <button type="button" class="btn btn-primary btn-sm" style="width:auto; margin-left:8px;" id="paste-list-btn">Type or paste a list</button></div>`);
    document.getElementById('paste-list-btn')?.addEventListener('click', openPasteList);
    drawBackupCard();
  }, 400);
  if (page === 'cashup') setTimeout(drawCashHistory, 600);
};

/* ═══════════ 5. Cash-up history and warnings ═══════════ */
async function drawCashHistory() {
  const page = document.getElementById('page-cashup');
  if (!page || !isBackOffice()) return;
  document.getElementById('cash-history-card')?.remove();
  let h;
  try { h = await api('/business?resource=cash-history', { noCache: true }); } catch (_) { return; }
  if (!h || !Array.isArray(h.counts) || !h.counts.length) return;
  page.insertAdjacentHTML('beforeend', `<div class="card" id="cash-history-card" style="margin-top:20px;"><h3 style="font-size:16px; margin-bottom:6px;">Cash-up history (60 days)</h3>
    ${h.people.filter(p => p.warning).map(p => `<div class="form-error" style="display:block; margin-bottom:8px;">⚠ ${escapeHtml(p.name)} was short ${p.short_7d} times in the last 7 days. Count together at the next closing.</div>`).join('')}
    <div style="overflow-x:auto;"><table style="width:100%; font-size:13.5px; border-collapse:collapse; margin-bottom:12px;">
      <tr style="color:var(--muted); font-size:12px; text-align:left;"><th>Who counted</th><th>Counts</th><th>Times short*</th><th>Total short</th><th>Total over</th></tr>
      ${h.people.map(p => `<tr style="border-top:1px solid var(--line);"><td>${escapeHtml(p.name)}</td><td>${p.counts}</td><td>${p.short_times}</td><td style="color:${p.short_total ? 'var(--danger)' : 'inherit'};">${money(p.short_total)}</td><td>${money(p.over_total)}</td></tr>`).join('')}
    </table></div>
    <details><summary style="cursor:pointer; font-size:13.5px;">Every count</summary>
      ${h.counts.map(c => `<div style="display:flex; justify-content:space-between; gap:8px; padding:6px 0; border-bottom:1px solid var(--line); font-size:13px;">
        <span>${niceDate(c.count_date)} · ${escapeHtml(c.counted_by_name)}${c.note ? ` — ${escapeHtml(c.note)}` : ''}</span>
        <b style="color:${Number(c.difference) < 0 ? 'var(--danger)' : Number(c.difference) > 0 ? 'var(--success)' : 'inherit'};">${Number(c.difference) === 0 ? 'exact' : (Number(c.difference) < 0 ? 'short ' : 'over ') + money(Math.abs(c.difference))}</b></div>`).join('')}</details>
    <p style="font-size:12px; color:var(--muted); margin-top:6px;">*short by ${money(h.limit)} or more. The limit is set in 🔔 Alerts.</p></div>`);
}

/* ═══════════ 6. Backup copy to Google Drive (or anywhere) ═══════════ */
async function saveBackupCopy() {
  try {
    showToast('Preparing the backup…');
    const res = await fetch(`${API_BASE}/business?resource=backup`, { headers: { Authorization: `Bearer ${authToken}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not make the backup.');
    const blob = await res.blob();
    const file = new File([blob], `baraka-backup-${todayKE()}.json`, { type: 'application/json' });
    try { localStorage.setItem('baraka_backup_saved', todayKE()); } catch (_) {}
    // On a phone this opens the share sheet: choose "Drive" (Save to Drive) or Gmail.
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Baraka backup' }); showToast('Backup shared — check it arrived in Drive.'); return; } catch (_) {} }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
    showToast('Backup downloaded. Upload it to Google Drive to keep a copy outside the system.');
  } catch (err) { showToast(err.message, 'error'); }
}
window.saveBackupCopy = saveBackupCopy;
function drawBackupCard() {
  const p = document.getElementById('page-data');
  if (!p || currentAdmin?.role !== 'owner' || document.getElementById('drive-card')) return;
  let last = ''; try { last = localStorage.getItem('baraka_backup_saved') || ''; } catch (_) {}
  p.insertAdjacentHTML('beforeend', `<div class="card" id="drive-card" style="margin-top:20px;"><h3 style="font-size:16px; margin-bottom:4px;">Keep a copy in Google Drive</h3>
    <p style="font-size:13.5px; color:var(--muted); margin-bottom:10px;">The system backs itself up every night. Once a week, save a copy to your own Google Drive too: tap the button, then choose <b>Drive</b>. ${last ? `Last copy from this phone: <b>${niceDate(last)}</b>.` : ''}</p>
    <button type="button" class="btn btn-primary" style="width:auto;" onclick="saveBackupCopy()">Save a backup copy</button></div>`);
}
// Weekly reminder on the dashboard (owner).
async function drawBackupReminder() {
  if (currentAdmin?.role !== 'owner') return;
  const slot = document.getElementById('dash-todo');
  if (!slot || document.getElementById('backup-remind')) return;
  let last = ''; try { last = localStorage.getItem('baraka_backup_saved') || ''; } catch (_) {}
  if (last && Date.parse(todayKE()) - Date.parse(last) < 7 * 86400000) return;
  slot.insertAdjacentHTML('beforeend', `<div class="card" id="backup-remind" style="margin-bottom:20px; display:flex; justify-content:space-between; gap:10px; align-items:center; flex-wrap:wrap;">
    <span style="font-size:14px;">💾 ${last ? 'It has been a week since' : 'You have not yet saved'} a backup copy to your Google Drive.</span>
    <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" onclick="saveBackupCopy(); this.closest('.card').remove();">Save a copy</button></div>`);
}
const _drawTodoCare = drawTodo;
drawTodo = async function () { await _drawTodoCare(); await drawBackupReminder(); };

/* ═══════════ 4. Kiswahili: help and new words ═══════════ */
if (typeof SW === 'object') Object.assign(SW, {
  'Tap or search items, choose the customer if any, pick how they paid and tap Confirm. Bargained price: tap "change price". Extras (cut, service, return, hold, delivery) are under "More options".':
    'Gusa au tafuta bidhaa, chagua mteja kama yupo, chagua jinsi alivyolipa kisha gusa Thibitisha. Bei ya maelewano: gusa "badilisha bei". Ziada (kata, huduma, rudisha, shikilia, peleka) ziko kwenye "Chaguo zaidi".',
  'Customers who owe the shop. Tap a customer to record money they bring, or send them their statement on WhatsApp.':
    'Wateja wanaodaiwa na duka. Gusa mteja kurekodi pesa analeta, au mtumie taarifa yake kwa WhatsApp.',
  'Money a customer leaves before the job or quotation is ready. It is used later at the till or on the job — or given back.':
    'Pesa mteja anaacha kabla kazi au makadirio hayajakamilika. Inatumika baadaye kwenye mauzo au kazi — au inarudishwa.',
  'At closing: count the cash in the drawer. The system shows what should be there, so differences are seen the same day.':
    'Wakati wa kufunga: hesabu pesa taslimu kwenye droo. Mfumo unaonyesha kiasi kinachopaswa kuwepo, hivyo tofauti zinaonekana siku hiyo hiyo.',
  'Workshop work (sofas, cushions, headboards). Move each job along: measured → being made → ready → collected. Record payments as they come.':
    'Kazi za karakana (sofa, mito, vichwa vya kitanda). Songesha kila kazi: imepimwa → inatengenezwa → iko tayari → imechukuliwa. Rekodi malipo yanapoingia.',
  'A price for a customer before they buy. Send it on WhatsApp; when they agree, turn it into a sale or a workshop job.':
    'Bei kwa mteja kabla hajanunua. Itume kwa WhatsApp; akikubali, igeuze kuwa mauzo au kazi ya karakana.',
  'Items that will run out in the next 30 days, grouped by supplier. Send the list on WhatsApp or make a supplier order.':
    'Bidhaa zitakazoisha ndani ya siku 30, zimepangwa kwa msambazaji. Tuma orodha kwa WhatsApp au tengeneza oda.',
  'Money the shop spent today (transport, lunch, rent). It is taken off the profit and off the cash expected in the drawer.':
    'Pesa duka limetumia leo (usafiri, chakula, kodi). Inatolewa kwenye faida na kwenye pesa inayotarajiwa kwenye droo.',
  'What is this page?': 'Ukurasa huu ni wa nini?', 'Practice mode (nothing saved)': 'Mazoezi (hakuna kinachohifadhiwa)', 'Stop practice mode': 'Acha mazoezi',
  '🔔 Alerts on this phone': '🔔 Arifa kwenye simu hii', 'Type or paste a list': 'Andika au bandika orodha', 'Save a backup copy': 'Hifadhi nakala ya data',
  'Save a copy': 'Hifadhi nakala', 'Cash-up history (60 days)': 'Historia ya kuhesabu pesa (siku 60)', 'Every count': 'Kila hesabu',
  "📲 Send today's summary on WhatsApp": '📲 Tuma muhtasari wa leo kwa WhatsApp', '📲 M-Pesa prompt': '📲 Ombi la M-Pesa',
  'Show more — target, charts, low stock, top sellers': 'Onyesha zaidi — lengo, chati, stoki ndogo, zinazouzwa zaidi',
  'Sell now, pay later (invoice) ': 'Uza sasa, lipa baadaye (ankara) ', 'Customers & orders': 'Wateja na oda', 'Bills & money ahead': 'Bili na pesa zijazo', 'Jobs & delivery': 'Kazi na usafirishaji',
});

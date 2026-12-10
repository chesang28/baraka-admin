/* Baraka admin — growth tools: "to do" card (quote follow-ups, quotes accepted online, bills due),
   slow stock & clearance offers, customer offers with opt-out, money ahead (forecast) & regular bills,
   Bluetooth receipt printer and job before/after photos. Loaded after quotes.js. */

const BILL_EVERY = { week: 'Every week', month: 'Every month', quarter: 'Every 3 months', year: 'Every year' };
const EXPENSE_CATS_FOR_BILLS = ['Rent', 'Electricity & Water', 'Licences & Fees', 'Airtime & Internet', 'Salaries & Wages', 'Transport & Delivery', 'Repairs & Maintenance', 'Other'];

/* ═══════════ Dashboard: what needs doing today ═══════════ */
async function drawTodo() {
  if (!isBackOffice()) return;
  const dash = document.getElementById('page-dashboard');
  if (!dash) return;
  const [quotes, bills] = await Promise.all([api('/quotations').catch(() => []), api('/business?resource=bills').catch(() => [])]);
  const soon = new Date(Date.parse(todayKE()) + 7 * 86400000).toISOString().slice(0, 10);
  const follow = quotes.filter(needsFollowUp);
  const accepted = quotes.filter(q => q.accepted_online_at && quoteState(q) === 'open');
  const due = bills.filter(b => b.next_due <= soon);
  const slot = document.getElementById('dash-todo');
  if (!slot) return;
  if (!follow.length && !accepted.length && !due.length) { slot.innerHTML = ''; return; }
  const row = (html) => `<div style="display:flex; justify-content:space-between; gap:10px; align-items:center; padding:8px 0; border-bottom:1px solid var(--line); font-size:13.5px;">${html}</div>`;
  slot.innerHTML = `<div class="card" id="todo-card" style="margin-bottom:20px;"><h3 style="font-size:16px; margin-bottom:6px;">To do</h3>
    ${accepted.map(q => row(`<span>✅ <b>${escapeHtml(q.customer_name)}</b> accepted quote ${escapeHtml(q.quote_number)} (${money(q.total_amount)}) — call them for the deposit.</span>
      <button class="btn btn-primary btn-sm" style="width:auto;" data-todo-q="${Number(q.id)}">Open</button>`)).join('')}
    ${follow.slice(0, 5).map(q => row(`<span>📞 Follow up <b>${escapeHtml(q.customer_name)}</b> — ${escapeHtml(q.quote_number)}, ${money(q.total_amount)}, ${daysBetween(q.created_at, todayKE())} days old</span>
      <button class="btn btn-ghost btn-sm" style="width:auto;" data-todo-q="${Number(q.id)}">Open</button>`)).join('')}
    ${follow.length > 5 ? `<p style="font-size:12.5px; color:var(--muted); margin-top:6px;">…and ${follow.length - 5} more under Quotations → To follow up.</p>` : ''}
    ${due.map(b => row(`<span>🧾 <b>${escapeHtml(b.name)}</b> ${money(b.amount)} — ${b.next_due < todayKE() ? `<b style="color:var(--danger)">overdue since ${niceDate(b.next_due)}</b>` : `due ${niceDate(b.next_due)}`}</span>
      <button class="btn btn-ghost btn-sm" style="width:auto;" data-todo-bill="${Number(b.id)}">Pay</button>`)).join('')}</div>`;
  document.getElementById('todo-card').addEventListener('click', (e) => {
    const q = e.target.closest('[data-todo-q]'), b = e.target.closest('[data-todo-bill]');
    if (q) openQuoteDetail(Number(q.dataset.todoQ));
    if (b) payBill(bills.find(x => x.id === Number(b.dataset.todoBill)), drawTodo);
  });
}
const _loadDashboardPlus = window.loadDashboard || loadDashboard;
window.loadDashboard = loadDashboard = async function () { const r = await _loadDashboardPlus.apply(this, arguments); drawTodo(); return r; };

/* ═══════════ Slow stock & clearance offers ═══════════ */
let slowData = null;
async function renderSlowStock(days = 60) {
  const page = document.getElementById('page-slowstock');
  page.innerHTML = `${pageHead('Slow stock', 'Things that have not sold — turn them back into cash with a time-limited offer')}
    <div class="filter-pills" style="margin-bottom:14px;">${[60, 90, 180].map(d => `<button class="pill ${d === days ? 'active' : ''}" data-ss-days="${d}">Not sold in ${d} days</button>`).join('')}</div>
    <div id="ss-body"><p style="color:var(--muted)">Loading…</p></div>`;
  try { slowData = await api(`/business?resource=slow-stock&days=${days}`); } catch (err) { return showToast(err.message, 'error'); }
  const items = slowData.items;
  const total = items.reduce((s, i) => s + Number(i.stock_value), 0);
  document.getElementById('ss-body').innerHTML = items.length ? `
    <div class="card" style="margin-bottom:14px;"><p style="font-size:14px;"><b>${money(total)}</b> (at buying price) is sitting in ${items.length} slow item${items.length === 1 ? '' : 's'}.
      Tick items, then put them on a short offer — the website shows the offer price with the old price crossed out, and the normal price comes back by itself when the offer ends.</p>
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;"><button class="btn btn-primary" style="width:auto;" id="ss-offer">Put ticked items on offer</button>
        <button class="btn btn-ghost" style="width:auto;" id="ss-wa">Share offer on WhatsApp</button></div></div>
    <div class="card">${items.map(i => `<label style="display:grid; grid-template-columns:auto 1fr auto; gap:10px; align-items:center; padding:9px 0; border-bottom:1px solid var(--line); font-size:13.5px; cursor:pointer;">
      <input type="checkbox" data-ss="${Number(i.id)}" ${i.regular_price !== null ? 'disabled' : ''}>
      <span><b>${escapeHtml(i.name)}</b> <span style="color:var(--muted); font-size:12px;">${qtyLabel(i.stock, i.unit)} · ${i.last_sold ? 'last sold ' + niceDate(i.last_sold) : 'never sold'}</span>
        ${i.regular_price !== null ? `<br><span style="color:var(--success); font-size:12.5px;">On offer ${money(i.price)} (was ${money(i.regular_price)}) until ${niceDate(i.sale_until)}</span> <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-ss-end="${Number(i.id)}">End offer</button>` : ''}</span>
      <span style="text-align:right;">${money(i.stock_value)}<br><span style="color:var(--muted); font-size:12px;">sells at ${money(i.price)}</span></span></label>`).join('')}</div>`
    : `<div class="card"><p style="color:var(--muted); font-size:14px;">Nothing has been sitting for ${days} days. 👍</p></div>`;
}
document.getElementById('page-slowstock')?.addEventListener('click', async (e) => {
  const d = e.target.closest('[data-ss-days]'), end = e.target.closest('[data-ss-end]');
  if (d) return renderSlowStock(Number(d.dataset.ssDays));
  if (end) {
    e.preventDefault();
    try { await api('/business?resource=slow-stock&action=end', { method: 'POST', body: JSON.stringify({ product_id: Number(end.dataset.ssEnd) }) }); allProducts = []; renderSlowStock(slowData?.days); } catch (err) { showToast(err.message, 'error'); }
    return;
  }
  const ticked = [...document.querySelectorAll('[data-ss]:checked')].map(c => Number(c.dataset.ss));
  if (e.target.id === 'ss-offer') {
    if (!ticked.length) return showToast('Tick the items first.', 'error');
    const until = new Date(Date.parse(todayKE()) + 14 * 86400000).toISOString().slice(0, 10);
    openModal({ title: `Offer on ${ticked.length} item${ticked.length === 1 ? '' : 's'}`, submitLabel: 'Start offer',
      body: `<div class="field-row"><div class="field"><label>Discount</label><select name="pct">${[10, 15, 20, 25, 30, 40, 50].map(p => `<option value="${p}" ${p === 20 ? 'selected' : ''}>${p}% off</option>`).join('')}</select></div>
        <div class="field"><label>Offer ends on</label><input name="until" type="date" min="${todayKE()}" value="${until}" required></div></div>
        <p style="font-size:13px; color:var(--muted);">Prices are rounded to the nearest 10. The till, quotes and website all use the offer price until it ends.</p>`,
      onSubmit: async (f) => {
        const r = await api('/business?resource=slow-stock&action=clearance', { method: 'POST', body: JSON.stringify({ product_ids: ticked, percent: Number(f.elements.pct.value), until: f.elements.until.value }) });
        showToast(`${r.changed.length} item${r.changed.length === 1 ? '' : 's'} on offer.`); allProducts = []; renderSlowStock(slowData?.days);
      } });
  }
  if (e.target.id === 'ss-wa') {
    const onOffer = slowData.items.filter(i => i.regular_price !== null || ticked.includes(i.id));
    if (!onOffer.length) return showToast('Put items on offer (or tick some) first.', 'error');
    openWhatsApp('', [`*Offers this week at Baraka West Mini Hardware* 🎉`, ...onOffer.map(i => `• ${i.name} — ${i.regular_price !== null ? `${money(i.price)} (was ${money(i.regular_price)})` : money(i.price)}`),
      '', 'Kabarnet Branch (Referral Hospital Road) & Stadium Branch. Call/WhatsApp 0723 068 125.', 'https://barakamini-main-website.vercel.app'].join('\n'));
  }
});

/* ═══════════ Customer offers (with opt-out) ═══════════ */
let campaignList = [];
async function renderCampaign() {
  const page = document.getElementById('page-campaign');
  page.innerHTML = `${pageHead('Customer offers', 'Tell chosen customers about an offer or new stock — people who asked to stop are never included')}
    <div class="card" style="margin-bottom:14px;">
      <div class="field-row"><div class="field"><label>Who</label><select id="cp-aud">
        <option value="all">Everyone with a phone number</option><option value="trade">Fundis & trade customers</option>
        <option value="bought">Bought from a department recently</option><option value="owes">Customers who owe money</option></select></div>
        <div class="field" id="cp-cat-f" style="display:none;"><label>Department · how recent</label><div style="display:flex; gap:6px;">
          <select id="cp-cat">${['Mattresses & Cushions', 'Premium Fabrics', 'Elite Furniture Leather', 'Cabinetry & Joinery Hardware', 'Other'].map(c => `<option>${escapeHtml(c)}</option>`).join('')}</select>
          <select id="cp-days"><option value="90">3 months</option><option value="180" selected>6 months</option><option value="365">1 year</option></select></div></div></div>
      <div class="field"><label>Message ({name} becomes the customer's first name)</label>
        <textarea id="cp-msg" rows="3" maxlength="250" placeholder="Habari {name}! Foam sheets are 20% off this week at Baraka West. Karibu!"></textarea></div>
      <p style="font-size:12.5px; color:var(--muted);">"To stop offers, tell us STOP" is added for you. If a customer asks to stop, tap "Stop offers" next to their name.</p>
      <button class="btn btn-ghost" style="width:auto;" id="cp-load">Show who will get it</button></div>
    <div id="cp-list"></div>`;
  document.getElementById('cp-aud').addEventListener('change', (e) => { document.getElementById('cp-cat-f').style.display = e.target.value === 'bought' ? '' : 'none'; });
  document.getElementById('cp-load').addEventListener('click', loadAudience);
}
async function loadAudience() {
  const aud = document.getElementById('cp-aud').value;
  let r;
  try { r = await api(`/business?resource=campaign&audience=${aud}&category=${encodeURIComponent(document.getElementById('cp-cat').value)}&days=${document.getElementById('cp-days').value}`); }
  catch (err) { return showToast(err.message, 'error'); }
  campaignList = r.customers;
  const msg = () => document.getElementById('cp-msg').value.trim();
  document.getElementById('cp-list').innerHTML = `<div class="card">
    <div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap; align-items:center; margin-bottom:8px;">
      <b>${campaignList.length} customer${campaignList.length === 1 ? '' : 's'}</b>
      ${r.sms_ready && campaignList.length ? `<button class="btn btn-primary" style="width:auto;" id="cp-sms">Send SMS to all ${campaignList.length}</button>` : `<span style="font-size:12.5px; color:var(--muted);">${r.sms_ready ? '' : 'SMS is not set up — send one by one on WhatsApp.'}</span>`}</div>
    ${campaignList.map(c => `<div style="display:flex; justify-content:space-between; gap:8px; align-items:center; padding:7px 0; border-bottom:1px solid var(--line); font-size:13.5px;">
      <span>${escapeHtml(c.name)} <span style="color:var(--muted); font-size:12px;">${escapeHtml(c.phone)}</span></span>
      <span style="display:flex; gap:6px;"><button class="btn btn-ghost btn-sm" style="width:auto;" data-cp-wa="${Number(c.id)}">WhatsApp</button>
        <button class="btn btn-ghost btn-sm" style="width:auto; color:var(--danger);" data-cp-stop="${Number(c.id)}">Stop offers</button></span></div>`).join('') || '<p style="color:var(--muted)">Nobody matches.</p>'}</div>`;
  document.getElementById('cp-sms')?.addEventListener('click', async () => {
    if (!msg()) return showToast('Write the message first.', 'error');
    if (!confirm(`Send this SMS to ${campaignList.length} customers? Each SMS costs money on your Africa's Talking account.`)) return;
    try { const s = await api('/business?resource=campaign', { method: 'POST', body: JSON.stringify({ customer_ids: campaignList.map(c => c.id), message: msg() }) }); showToast(`Sent to ${s.sent} of ${s.targeted}.`); }
    catch (err) { showToast(err.message, 'error'); }
  });
}
document.getElementById('page-campaign')?.addEventListener('click', async (e) => {
  const wa = e.target.closest('[data-cp-wa]'), stop = e.target.closest('[data-cp-stop]');
  const text = document.getElementById('cp-msg')?.value.trim();
  if (wa) {
    if (!text) return showToast('Write the message first.', 'error');
    const c = campaignList.find(x => x.id === Number(wa.dataset.cpWa));
    openWhatsApp(c.phone, `${text.replace(/\{name\}/gi, String(c.name).split(' ')[0])}\n— Baraka West Mini Hardware. To stop offers, tell us STOP.`);
    wa.textContent = 'Sent ✓'; wa.disabled = true;
  }
  if (stop && confirm('This customer will not get offers any more. Continue?')) {
    try { await api(`/customers/${Number(stop.dataset.cpStop)}`, { method: 'PUT', body: JSON.stringify({ no_marketing: true }) }); campaignList = campaignList.filter(c => c.id !== Number(stop.dataset.cpStop)); stop.closest('div').remove(); showToast('They will not get offers.'); }
    catch (err) { showToast(err.message, 'error'); }
  }
});

/* ═══════════ Money ahead (forecast) & regular bills ═══════════ */
async function renderForecast() {
  const page = document.getElementById('page-forecast');
  page.innerHTML = `${pageHead('Money ahead', 'What should come in and go out in the next 4 weeks — spot a cash squeeze early',
      '<button class="btn btn-primary" style="background:var(--gold-deep); width:auto;" id="bill-new">+ Regular bill</button>')}<div id="fc-body"><p style="color:var(--muted)">Loading…</p></div>`;
  document.getElementById('bill-new').addEventListener('click', () => editBill());
  let f, billList;
  try { [f, billList] = await Promise.all([api('/business?resource=forecast&days=28'), api('/business?resource=bills')]); } catch (err) { return showToast(err.message, 'error'); }
  const weeks = [0, 1, 2, 3].map(w => {
    const from = new Date(Date.parse(f.today) + w * 7 * 86400000).toISOString().slice(0, 10);
    const to = new Date(Date.parse(f.today) + (w * 7 + 6) * 86400000).toISOString().slice(0, 10);
    const inside = f.items.filter(i => i.date && (w === 0 ? i.date <= to : i.date >= from && i.date <= to));
    return { label: w === 0 ? 'This week (incl. overdue)' : `${niceDate(from)} – ${niceDate(to)}`, inn: inside.filter(i => i.direction === 'in').reduce((s, i) => s + i.amount, 0),
      out: inside.filter(i => i.direction === 'out').reduce((s, i) => s + i.amount, 0), items: inside };
  });
  const undated = f.items.filter(i => !i.date);
  const uIn = undated.filter(i => i.direction === 'in').reduce((s, i) => s + i.amount, 0), uOut = undated.filter(i => i.direction === 'out').reduce((s, i) => s + i.amount, 0);
  let run = 0;
  document.getElementById('fc-body').innerHTML = `<div class="card" style="margin-bottom:16px; overflow:auto;"><table style="width:100%; font-size:13.5px; border-collapse:collapse; min-width:460px;">
      <tr style="text-align:left; color:var(--muted); font-size:12px;"><th>Week</th><th style="text-align:right">Should come in</th><th style="text-align:right">Must go out</th><th style="text-align:right">Difference</th></tr>
      ${weeks.map(w => { run += w.inn - w.out; return `<tr style="border-top:1px solid var(--line);"><td style="padding:8px 0;">${w.label}</td><td style="text-align:right; color:var(--success);">${money(w.inn)}</td>
        <td style="text-align:right; color:var(--danger);">${money(w.out)}</td><td style="text-align:right; font-weight:700; color:${w.inn - w.out < 0 ? 'var(--danger)' : 'inherit'}">${w.inn - w.out < 0 ? '−' : ''}${money(Math.abs(w.inn - w.out))}</td></tr>`; }).join('')}
    </table>${weeks.some(w => w.out > w.inn) ? '<p style="font-size:13px; color:var(--danger); margin-top:8px;">⚠ A week ahead has more going out than coming in — chase customers who owe, or plan supplier payments.</p>' : ''}</div>
    <div class="grid-2" style="display:grid; grid-template-columns:repeat(auto-fit,minmax(300px,1fr)); gap:16px; margin-bottom:16px;">
      <div class="card"><h3 style="font-size:15px; margin-bottom:6px;">Owed to you, no date set — ${money(uIn)}</h3>
        ${undated.filter(i => i.direction === 'in').slice(0, 12).map(i => `<div style="display:flex; justify-content:space-between; font-size:13px; padding:4px 0; border-bottom:1px solid var(--line);"><span>${escapeHtml(i.label)}</span><b>${money(i.amount)}</b></div>`).join('') || '<p style="color:var(--muted); font-size:13px;">Nothing.</p>'}</div>
      <div class="card"><h3 style="font-size:15px; margin-bottom:6px;">You owe now — ${money(uOut)}</h3>
        ${undated.filter(i => i.direction === 'out').map(i => `<div style="display:flex; justify-content:space-between; font-size:13px; padding:4px 0; border-bottom:1px solid var(--line);"><span>${escapeHtml(i.label)}</span><b>${money(i.amount)}</b></div>`).join('') || '<p style="color:var(--muted); font-size:13px;">Nothing.</p>'}</div></div>
    <div class="card"><h3 style="font-size:15px; margin-bottom:6px;">Regular bills</h3>
      <p style="font-size:12.5px; color:var(--muted); margin-bottom:8px;">Rent, power, licences… You get a reminder on the dashboard (and in the evening SMS) before they are due. "Paid" records the expense and moves the date on.</p>
      ${billList.map(b => `<div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap; align-items:center; padding:8px 0; border-bottom:1px solid var(--line); font-size:13.5px;">
        <span><b>${escapeHtml(b.name)}</b> ${money(b.amount)} · ${BILL_EVERY[b.every]} · <span style="color:${b.next_due < todayKE() ? 'var(--danger)' : 'var(--muted)'}">next ${niceDate(b.next_due)}</span></span>
        <span style="display:flex; gap:6px;"><button class="btn btn-primary btn-sm" style="width:auto;" data-bill-pay="${Number(b.id)}">Paid</button>
          <button class="btn btn-ghost btn-sm" style="width:auto;" data-bill-edit="${Number(b.id)}">Edit</button></span></div>`).join('') || '<p style="color:var(--muted); font-size:13px;">No bills yet — add rent, electricity, licences.</p>'}</div>`;
  document.getElementById('fc-body').onclick = (e) => {
    const p = e.target.closest('[data-bill-pay]'), ed = e.target.closest('[data-bill-edit]');
    if (p) payBill(billList.find(b => b.id === Number(p.dataset.billPay)), renderForecast);
    if (ed) editBill(billList.find(b => b.id === Number(ed.dataset.billEdit)));
  };
}
function editBill(b) {
  openModal({ title: b ? `Edit ${b.name}` : 'Add a regular bill', submitLabel: 'Save',
    body: `<div class="field"><label>Name</label><input name="name" maxlength="80" required value="${escapeHtml(b?.name || '')}" placeholder="e.g. Shop rent"></div>
      <div class="field-row"><div class="field"><label>Amount (KSh)</label><input name="amount" type="number" min="1" step="1" required value="${b?.amount || ''}"></div>
        <div class="field"><label>How often</label><select name="every">${Object.entries(BILL_EVERY).map(([k, l]) => `<option value="${k}" ${(b?.every || 'month') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
      <div class="field-row"><div class="field"><label>Next due</label><input name="due" type="date" required value="${b?.next_due || todayKE()}"></div>
        <div class="field"><label>Type of expense</label><select name="cat">${EXPENSE_CATS_FOR_BILLS.map(c => `<option ${b?.category === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}</select></div></div>
      <div class="field"><label>Usually paid with</label><select name="method">${['cash', 'mpesa', 'bank'].map(m => `<option value="${m}" ${b?.method === m ? 'selected' : ''}>${m === 'mpesa' ? 'M-Pesa' : m[0].toUpperCase() + m.slice(1)}</option>`).join('')}</select></div>
      ${b ? '<label style="display:flex; gap:8px; font-size:14px;"><input type="checkbox" name="stop"> Stop this bill (no more reminders)</label>' : ''}`,
    onSubmit: async (f) => {
      const body = { name: f.elements.name.value, amount: f.elements.amount.value, every: f.elements.every.value, next_due: f.elements.due.value, category: f.elements.cat.value, method: f.elements.method.value,
        ...(f.elements.stop?.checked ? { is_active: false } : {}) };
      await api(`/business?resource=bills${b ? `&id=${b.id}` : ''}`, { method: b ? 'PUT' : 'POST', body: JSON.stringify(body) });
      showToast('Saved.'); renderForecast();
    } });
}
function payBill(b, after) {
  if (!b) return;
  openModal({ title: `Pay ${b.name}`, submitLabel: 'Record payment',
    body: `<div class="field-row"><div class="field"><label>Amount (KSh)</label><input name="amount" type="number" min="1" step="1" value="${Number(b.amount)}" required></div>
      <div class="field"><label>Paid with</label><select name="method">${['cash', 'mpesa', 'bank'].map(m => `<option value="${m}" ${b.method === m ? 'selected' : ''}>${m === 'mpesa' ? 'M-Pesa' : m[0].toUpperCase() + m.slice(1)}</option>`).join('')}</select></div></div>
      <div class="field"><label>Date paid</label><input name="date" type="date" max="${todayKE()}" value="${todayKE()}"></div>`,
    onSubmit: async (f) => {
      const r = await api(`/business?resource=bills&id=${b.id}&action=pay`, { method: 'POST', body: JSON.stringify({ amount: f.elements.amount.value, method: f.elements.method.value, date: f.elements.date.value }) });
      showToast(`Recorded as an expense. Next due ${niceDate(r.bill.next_due)}.`); after && after();
    } });
}

/* ═══════════ Bluetooth receipt printer (58 mm, ESC/POS) ═══════════ */
// Chrome on Android can print straight to Bluetooth Low Energy printers. For older (classic
// Bluetooth) printers the free RawBT app does the printing.
const PRINTER_SERVICES = ['000018f0-0000-1000-8000-00805f9b34fb', 'e7810a71-73ae-499d-8c15-faa9aef0c3f2', '49535343-fe7d-4ae5-8fa9-9fafd205e455', '0000ff00-0000-1000-8000-00805f9b34fb', '0000fee7-0000-1000-8000-00805f9b34fb'];
let printerChar = null, printerDevice = null;
async function connectPrinter() {
  if (!navigator.bluetooth) throw new Error('This phone/browser cannot reach Bluetooth printers directly — use "Print with RawBT" (Android app).');
  printerDevice = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: PRINTER_SERVICES });
  const server = await printerDevice.gatt.connect();
  for (const svc of await server.getPrimaryServices()) {
    for (const ch of await svc.getCharacteristics()) {
      if (ch.properties.write || ch.properties.writeWithoutResponse) { printerChar = ch; try { localStorage.setItem('baraka_printer', printerDevice.name || 'printer'); } catch (_) {} return printerDevice.name || 'printer'; }
    }
  }
  throw new Error('That device does not accept printing.');
}
function receiptBytes(r) {
  const W = 32, ascii = (s) => String(s).normalize('NFKD').replace(/[×]/g, 'x').replace(/[–—]/g, '-').replace(/[^\x20-\x7E]/g, '');
  const pad = (l, rgt) => { l = ascii(l); rgt = ascii(rgt); const sp = W - rgt.length; return (l.length > sp - 1 ? l.slice(0, sp - 1) : l).padEnd(sp) + rgt; };
  const lines = [];
  const enc = (s) => lines.push(...Array.from(ascii(s) + '\n').map(c => c.charCodeAt(0)));
  const cmd = (...b) => lines.push(...b);
  cmd(0x1b, 0x40, 0x1b, 0x61, 1, 0x1b, 0x45, 1); enc('BARAKA WEST MINI HARDWARE'); cmd(0x1b, 0x45, 0);
  enc('Kabarnet - 0723 068 125'); enc(new Date().toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' }));
  enc(`Receipt ${r.order_number || ''}`); cmd(0x1b, 0x61, 0); enc('-'.repeat(W));
  (r.items || []).forEach(i => { enc(ascii(i.name).slice(0, W)); enc(pad(`  ${fmtQty(i.qty)} ${unitShort(i.unit)} x ${Math.round(Number(i.price || 0)).toLocaleString()}`, Math.round(Number(i.price || 0) * Number(i.qty)).toLocaleString())); });
  enc('-'.repeat(W));
  if (Number(r.discount) > 0) enc(pad('Discount', '-' + Math.round(r.discount).toLocaleString()));
  if (Number(r.deposit_used) > 0) enc(pad('Paid from deposit', Math.round(r.deposit_used).toLocaleString()));
  cmd(0x1b, 0x45, 1, 0x1d, 0x21, 0x01); enc(pad('TOTAL KSh', Math.round(Number(r.total)).toLocaleString())); cmd(0x1d, 0x21, 0x00, 0x1b, 0x45, 0);
  enc(r.paid ? `Paid: ${String(r.method || '').toUpperCase()}` : 'To pay later');
  if (r.customer?.name) enc(`Customer: ${r.customer.name}`);
  cmd(0x1b, 0x61, 1); enc(''); enc('Asante! Karibu tena.'); enc('barakamini-main-website.vercel.app'); cmd(0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x42, 0x00);
  return new Uint8Array(lines);
}
async function printReceipt(r) {
  const data = receiptBytes(r);
  if (!printerChar || !printerDevice?.gatt?.connected) {
    if (printerDevice && !printerDevice.gatt.connected) { try { await printerDevice.gatt.connect(); } catch (_) { printerChar = null; } }
    if (!printerChar) await connectPrinter();
  }
  for (let i = 0; i < data.length; i += 100) {
    const part = data.slice(i, i + 100);
    if (printerChar.writeValueWithoutResponse && printerChar.properties.writeWithoutResponse) await printerChar.writeValueWithoutResponse(part); else await printerChar.writeValue(part);
  }
}
function printWithRawBT(r) {
  const b = receiptBytes(r);
  let s = ''; b.forEach(x => { s += String.fromCharCode(x); });
  location.href = 'rawbt:base64,' + btoa(s);
}
(function addPrintButtons() {
  const wa = document.getElementById('receipt-wa-btn');
  if (!wa || document.getElementById('receipt-print-btn')) return;
  wa.insertAdjacentHTML('afterend', `<button type="button" class="btn btn-ghost" id="receipt-print-btn" style="margin-top:8px;">🖨 Print receipt</button>
    <button type="button" class="btn btn-ghost btn-sm" id="receipt-rawbt-btn" style="margin-top:6px; width:auto;">Print with RawBT app</button>`);
  document.getElementById('receipt-print-btn').addEventListener('click', async () => {
    if (!window.lastReceipt) return;
    try { await printReceipt(window.lastReceipt); showToast('Receipt printed.'); }
    catch (err) { if (err.name !== 'NotFoundError') showToast(err.message || 'Could not print.', 'error'); }
  });
  document.getElementById('receipt-rawbt-btn').addEventListener('click', () => window.lastReceipt && printWithRawBT(window.lastReceipt));
})();

/* ═══════════ Job photos (before / after) ═══════════ */
async function openJobPhotos(job) {
  let photos = [];
  try { photos = await api(`/business?resource=job-photos&job_id=${job.id}`); } catch (err) { return showToast(err.message, 'error'); }
  const m = openModal({ title: `JOB-${job.id} photos`, wide: true,
    body: `<p style="font-size:13px; color:var(--muted); margin:-4px 0 10px;">"Before" photos stay private. Good "after" photos can go to the website's "Our work" gallery.</p>
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
        <label class="btn btn-ghost" style="width:auto; cursor:pointer;">+ Before photo<input type="file" accept="image/*" capture="environment" hidden data-jp-kind="before"></label>
        <label class="btn btn-primary" style="width:auto; cursor:pointer;">+ After photo<input type="file" accept="image/*" capture="environment" hidden data-jp-kind="after"></label></div>
      <div style="display:grid; grid-template-columns:repeat(auto-fill,minmax(150px,1fr)); gap:10px;">
        ${photos.map(p => `<div style="border:1px solid var(--line); border-radius:10px; overflow:hidden;">${p.url ? `<img src="${escapeHtml(p.url)}" alt="" style="width:100%; height:130px; object-fit:cover; display:block;">` : ''}
          <div style="padding:6px 8px; font-size:12.5px;">${p.kind === 'before' ? 'Before' : 'After'} · ${niceDate(p.created_at)}
            <div style="display:flex; gap:4px; margin-top:4px; flex-wrap:wrap;">${p.kind === 'after' && !p.published && isBackOffice() ? `<button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-jp-pub="${Number(p.id)}">To website</button>` : p.published ? badge('On website', 'success') : ''}
            <button type="button" class="btn btn-ghost btn-sm" style="width:auto; color:var(--danger);" data-jp-del="${Number(p.id)}">Delete</button></div></div></div>`).join('') || '<p style="color:var(--muted); font-size:13.5px;">No photos yet.</p>'}</div>` });
  m.wrap.addEventListener('change', async (e) => {
    const kind = e.target.dataset?.jpKind;
    if (!kind || !e.target.files[0]) return;
    try { showToast('Uploading…'); await api('/business?resource=job-photos', { method: 'POST', body: JSON.stringify({ job_id: job.id, kind, image: await shrinkPhoto(e.target.files[0]) }) }); m.close(); openJobPhotos(job); }
    catch (err) { showToast(err.message, 'error'); }
  });
  m.wrap.addEventListener('click', async (e) => {
    const pub = e.target.closest('[data-jp-pub]'), del = e.target.closest('[data-jp-del]');
    try {
      if (pub) { const caption = prompt('Describe it for the website', job.title || ''); if (caption === null) return;
        await api('/business?resource=job-photos&action=publish', { method: 'POST', body: JSON.stringify({ id: Number(pub.dataset.jpPub), caption }) }); showToast('On the website now.'); m.close(); openJobPhotos(job); }
      if (del && confirm('Delete this photo?')) { await api(`/business?resource=job-photos&id=${Number(del.dataset.jpDel)}`, { method: 'DELETE' }); m.close(); openJobPhotos(job); }
    } catch (err) { showToast(err.message, 'error'); }
  });
}
document.getElementById('page-jobs')?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-job-photos]');
  if (!b) return;
  const job = (jobsCache || []).find(j => j.id === Number(b.dataset.jobPhotos));
  if (job) openJobPhotos(job);
});

/* ═══════════ Routing ═══════════ */
const _onPageOpenPlus = window.onPageOpen;
window.onPageOpen = function (page) {
  if (['slowstock', 'campaign', 'forecast'].includes(page) && !isBackOffice()) { goToPage('dashboard'); return; }
  _onPageOpenPlus(page);
  if (page === 'slowstock') renderSlowStock();
  if (page === 'campaign') renderCampaign();
  if (page === 'forecast') renderForecast();
};

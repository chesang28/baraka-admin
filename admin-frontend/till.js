/* Baraka admin — the till ("Log a sale") upgrade:
   split payment, cash & change, hold a sale, repeat a customer's usual order, cut-to-size,
   service lines, delivery from the sale, WhatsApp receipt, returns & exchanges, M-Pesa SMS check,
   "often bought with" and warnings while selling. Loaded after the other till scripts. */

const isServiceItem = (i) => i && i.service === true;
const linePrice = (i) => (window.posPrice ? posPrice(i) : i.price);
const tillTotal = () => Math.round((posCart || []).reduce((s, i) => s + Number(linePrice(i)) * Number(i.qty), 0) * 100) / 100;
let exchangeCredit = 0;          // money from goods just returned, put towards this sale
let nextServiceId = -1;

/* ═══════════ Layout: extra buttons and boxes on the till ═══════════ */
document.head.insertAdjacentHTML('beforeend', `<style>
  #till-split input, #till-cash input { width:100%; padding:9px 10px; border:1px solid var(--line); border-radius:8px; font:inherit; font-size:15px; background:var(--paper, #fff); }
</style>`);
(function buildTill() {
  const results = document.getElementById('pos-search-results');
  if (!results || document.getElementById('till-tools')) return;
  results.insertAdjacentHTML('afterend', `<div id="till-tools" style="display:flex; flex-wrap:wrap; gap:6px; margin:-6px 0 12px;">
      <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" id="till-service">+ Service / labour</button>
      <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" id="till-cut">✂ Cut to size</button>
      <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" id="till-return">↩ Return / exchange</button>
      <button type="button" class="btn btn-ghost btn-sm" style="width:auto; display:none;" id="till-held"></button></div>`);
  document.getElementById('pos-cart-list').insertAdjacentHTML('afterend', '<div id="till-hints"></div>');
  document.getElementById('pos-customer-summary')?.insertAdjacentHTML('afterend', '<div id="till-usual"></div>');
  const pay = document.getElementById('pos-payment');
  pay.insertAdjacentHTML('beforeend', '<option value="split">Split (cash + M-Pesa / part owed)</option>');
  pay.closest('.field').insertAdjacentHTML('afterend', `
    <div id="till-split" style="display:none; background:var(--cream); border-radius:8px; padding:10px 12px; margin-bottom:12px;">
      <div style="display:grid; grid-template-columns:70px 1fr; gap:6px; align-items:center; font-size:13.5px;">
        <span>Cash</span><input type="number" min="0" step="1" id="split-cash" inputmode="decimal" placeholder="0">
        <span>M-Pesa</span><input type="number" min="0" step="1" id="split-mpesa" inputmode="decimal" placeholder="0">
        <span></span><input id="split-mpesa-ref" maxlength="20" placeholder="M-Pesa code (optional)">
        <span>Bank</span><input type="number" min="0" step="1" id="split-bank" inputmode="decimal" placeholder="0">
      </div>
      <div id="split-left" style="font-size:13px; margin-top:8px;"></div></div>
    <div id="till-cash" style="background:var(--cream); border-radius:8px; padding:10px 12px; margin-bottom:12px;">
      <label style="font-size:12px; font-weight:600; color:var(--muted); text-transform:uppercase; letter-spacing:.05em;">Money given (optional)</label>
      <div style="display:flex; gap:6px; margin-top:6px; flex-wrap:wrap;">
        <input type="number" min="0" step="1" id="cash-given" inputmode="decimal" placeholder="e.g. 2000" style="flex:1; min-width:90px;">
        ${[500, 1000, 2000, 5000].map(n => `<button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-given="${n}">${n.toLocaleString()}</button>`).join('')}
      </div><div id="cash-change" style="font-size:15px; margin-top:8px;"></div></div>`);
  document.getElementById('pos-mpesa-ref')?.closest('.field')?.insertAdjacentHTML('beforeend', `
    <button type="button" class="btn btn-ghost btn-sm" style="width:auto; margin-top:6px;" id="mpesa-paste">Paste the M-Pesa SMS</button><div id="mpesa-note" style="font-size:13px; margin-top:6px;"></div>`);
  const confirm = document.getElementById('pos-confirm-btn');
  confirm.insertAdjacentHTML('beforebegin', `<label style="display:flex; gap:8px; align-items:center; font-size:13.5px; margin-bottom:10px; cursor:pointer; text-transform:none; letter-spacing:0; color:inherit;">
      <input type="checkbox" id="till-deliver"> Deliver this sale <span id="till-deliver-text" style="color:var(--muted);"></span></label>`);
  confirm.insertAdjacentHTML('afterend', `<button type="button" class="btn btn-ghost" style="margin-top:8px;" id="till-hold">Hold this sale (serve someone else)</button>`);
})();

/* ═══════════ Payment: cash & change, split, M-Pesa SMS ═══════════ */
function methodNow() { return document.getElementById('pos-payment').value; }
function dueNow() {
  const dep = window.posDepositToUse ? Number(posDepositToUse()) || 0 : 0;
  return Math.max(0, Math.round((tillTotal() - dep - exchangeCredit) * 100) / 100);
}
function drawPayment() {
  const m = methodNow();
  const split = document.getElementById('till-split'), cash = document.getElementById('till-cash');
  split.style.display = m === 'split' ? 'block' : 'none';
  cash.style.display = m === 'cash' ? 'block' : 'none';
  const due = dueNow();
  if (m === 'cash') {
    const given = Number(document.getElementById('cash-given').value) || 0;
    document.getElementById('cash-change').innerHTML = exchangeCredit > 0 ? `Returned goods: <b>${money(exchangeCredit)}</b> — take only <b>${money(due)}</b>. ` : '';
    if (given > 0) document.getElementById('cash-change').innerHTML += given >= due ? `Change: <b style="font-size:20px; color:var(--success, #2e7d32);">${money(given - due)}</b>` : `<span style="color:var(--danger);">Short by ${money(due - given)}</span>`;
  }
  if (m === 'split') {
    const parts = ['cash', 'mpesa', 'bank'].reduce((s, k) => s + (Number(document.getElementById('split-' + k).value) || 0), 0);
    const left = Math.round((due - parts) * 100) / 100;
    const c = window.posCustomer ? posCustomer() : null;
    document.getElementById('split-left').innerHTML = left > 0
      ? `Still to pay: <b>${money(left)}</b> — ${c ? `owed by <b>${escapeHtml(c.name)}</b>` : '<span style="color:var(--danger);">choose a customer to owe it, or take the rest</span>'}`
      : left < 0 ? `Change from cash: <b>${money(-left)}</b>` : '<b>Fully paid ✓</b>';
  }
}
document.getElementById('pos-payment').addEventListener('change', drawPayment);
['cash-given', 'split-cash', 'split-mpesa', 'split-bank'].forEach(id => document.getElementById(id)?.addEventListener('input', drawPayment));
document.getElementById('till-cash').addEventListener('click', (e) => {
  const b = e.target.closest('[data-given]');
  if (b) { document.getElementById('cash-given').value = b.dataset.given; drawPayment(); }
});
// "Paste the M-Pesa SMS": the code is filled in, the amount checked, and a code used before is caught.
function parseMpesaSms(text) {
  const t = String(text || '');
  const code = (t.match(/\b([A-Z0-9]{10})\b\s*(?:Confirmed|confirmed)/) || t.match(/\b([A-Z]{2,3}[A-Z0-9]{7,8})\b/) || [])[1] || '';
  const amt = (t.match(/Ksh\s?([\d,]+(?:\.\d{1,2})?)/i) || [])[1];
  const name = (t.match(/from\s+([A-Z][A-Z .'-]{2,40}?)\s+(?:\d|on\b)/i) || [])[1] || '';
  return { code, amount: amt ? Number(amt.replace(/,/g, '')) : null, name: name.trim() };
}
window.parseMpesaSms = parseMpesaSms;
document.getElementById('mpesa-paste')?.addEventListener('click', async () => {
  let text = '';
  try { text = await navigator.clipboard.readText(); } catch (_) {}
  if (!/Ksh/i.test(text)) text = prompt('Paste the M-Pesa message here:') || '';
  const sms = parseMpesaSms(text);
  const note = document.getElementById('mpesa-note');
  if (!sms.code) { note.innerHTML = '<span style="color:var(--danger);">No M-Pesa code found in that message.</span>'; return; }
  document.getElementById('pos-mpesa-ref').value = sms.code;
  const due = dueNow();
  let html = `Code <b>${escapeHtml(sms.code)}</b>${sms.amount ? ` · ${money(sms.amount)}` : ''}${sms.name ? ` from ${escapeHtml(sms.name)}` : ''}. `;
  if (sms.amount && Math.abs(sms.amount - due) > 0.5) html += `<span style="color:var(--danger);">The sale is ${money(due)} — ${sms.amount < due ? `${money(due - sms.amount)} short` : `${money(sms.amount - due)} too much`}.</span>`;
  else if (sms.amount) html += '<span style="color:var(--success, #2e7d32);">Amount matches ✓</span>';
  note.innerHTML = html;
  try {
    const r = await api(`/business?resource=mpesa-code&code=${encodeURIComponent(sms.code)}`, { noCache: true });
    if (r.used) note.innerHTML += `<br><b style="color:var(--danger);">⚠ This code was already used for sale ${escapeHtml(r.order_number || '')}${r.at ? ' on ' + niceDate(r.at) : ''}. Check before accepting.</b>`;
  } catch (_) {}
});

/* ═══════════ Service lines (cutting, labour, delivery…) ═══════════ */
function addServiceLine(name, price, qty = 1, extra = {}) {
  posCart.push({ product_id: nextServiceId--, name, price: Number(price), trade_price: 0, unit: 'service', stock: 1e9, qty: Number(qty) || 1, agreed: Number(price), service: true, ...extra });
  renderPosCart();
}
document.getElementById('till-service').addEventListener('click', () => {
  const m = openModal({ title: 'Add a service', submitLabel: 'Add to sale',
    body: `<div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:12px;">${['Cutting', 'Sewing', 'Labour', 'Transport', 'Foam shaping', 'Fixing'].map(s => `<button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-svc="${s}">${s}</button>`).join('')}</div>
      <div class="field"><label>What is it?</label><input name="name" maxlength="80" required placeholder="e.g. Cutting foam to size"></div>
      <div class="field-row"><div class="field"><label>Price (KSh)</label><input name="price" type="number" min="0" step="1" required inputmode="decimal"></div>
        <div class="field"><label>How many</label><input name="qty" type="number" min="0.5" step="0.5" value="1"></div></div>`,
    onSubmit: (form) => {
      const name = val(form, 'name'), price = Number(val(form, 'price'));
      if (!name) throw new Error('Say what the service is.');
      if (!(price >= 0) || val(form, 'price') === '') throw new Error('Enter the price.');
      addServiceLine(name, price, Number(val(form, 'qty')) || 1);
    } });
  m.form.addEventListener('click', (e) => { const b = e.target.closest('[data-svc]'); if (b) { m.form.elements.name.value = b.dataset.svc; m.form.elements.price.focus(); } });
});

/* ═══════════ Delivery from the sale ═══════════ */
let deliveryAreas = null;
let tillDelivery = null;
async function loadAreas() {
  if (deliveryAreas) return deliveryAreas;
  try { deliveryAreas = await api('/business?resource=delivery-areas'); } catch (_) { deliveryAreas = []; }
  return deliveryAreas;
}
function clearDelivery() {
  tillDelivery = null;
  posCart = posCart.filter(i => !i.deliveryFee);
  document.getElementById('till-deliver').checked = false;
  document.getElementById('till-deliver-text').textContent = '';
}
document.getElementById('till-deliver').addEventListener('change', async (e) => {
  if (!e.target.checked) { clearDelivery(); renderPosCart(); return; }
  e.target.checked = false;
  const areas = await loadAreas();
  const c = window.posCustomer ? posCustomer() : null;
  const m = openModal({ title: 'Deliver this sale', submitLabel: 'Add delivery',
    body: `<div class="field"><label>Area</label><select name="area">${areas.map((a, i) => `<option value="${i}">${escapeHtml(a.area)}${a.fee != null ? ` — ${money(a.fee)}` : ''}${a.days ? ` (${escapeHtml(a.days)})` : ''}</option>`).join('')}<option value="other">Other area…</option></select></div>
      <div class="field"><label>Where exactly? (landmark)</label><input name="address" maxlength="200" required placeholder="e.g. Behind Kabarnet market, blue gate"></div>
      <div class="field-row"><div class="field"><label>Phone</label><input name="phone" type="tel" maxlength="15" value="${escapeHtml(c?.phone || '')}"></div>
        <div class="field"><label>Delivery fee (KSh)</label><input name="fee" type="number" min="0" step="1" value="${areas[0]?.fee ?? ''}"></div></div>
      <div class="field"><label>Day (optional)</label><input name="date" type="date"></div>
      ${areas.length ? '' : '<p style="font-size:12.5px; color:var(--muted);">Tip: set delivery areas and fees on the Website page so they fill in here.</p>'}`,
    onSubmit: (form) => {
      const a = areas[Number(val(form, 'area'))];
      const area = a ? a.area : 'Other';
      const fee = Number(val(form, 'fee')) || 0;
      if (!val(form, 'address')) throw new Error('Say where to deliver.');
      clearDelivery();
      tillDelivery = { area, address: `${area} — ${val(form, 'address')}`, phone: val(form, 'phone'), fee, date: val(form, 'date') || undefined };
      if (fee > 0) addServiceLine(`Delivery — ${area}`, fee, 1, { deliveryFee: true });
      document.getElementById('till-deliver').checked = true;
      document.getElementById('till-deliver-text').textContent = `→ ${area}`;
      renderPosCart();
    } });
  m.form.elements.area.addEventListener('change', () => { const a = areas[Number(m.form.elements.area.value)]; m.form.elements.fee.value = a?.fee ?? ''; });
});

/* ═══════════ Cut to size (fabric by length, foam from a sheet) ═══════════ */
const sheetSizes = (() => { try { return JSON.parse(localStorage.getItem('baraka_sheet_sizes') || '{}'); } catch (_) { return {}; } })();
function guessSheet(p) {
  if (sheetSizes[p.id]) return sheetSizes[p.id];
  const m = String(p.size || p.name || '').match(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)/i);
  return m ? { l: Number(m[1]), w: Number(m[2]) } : { l: 72, w: 48 };
}
document.getElementById('till-cut').addEventListener('click', async () => {
  if (!allProducts.length && window.ensureProducts) await ensureProducts();
  const list = allProducts.filter(p => p.is_active !== false && !p.parent_product_id && Number(p.stock_quantity) > 0);
  const m = openModal({ title: 'Cut to size', submitLabel: 'Add to sale',
    body: `<div class="field"><label>Product</label><select name="pid">${list.map(p => `<option value="${p.id}">${escapeHtml(p.name)} — ${money(p.price)} / ${escapeHtml(unitShort(p.unit))}</option>`).join('')}</select></div>
      <div id="cut-body"></div><div id="cut-result" style="font-size:15px; margin:8px 0;"></div>
      ${isBackOffice() ? `<label style="display:flex; gap:8px; font-size:13.5px; text-transform:none; letter-spacing:0; color:inherit;"><input type="checkbox" name="leftover"> Save the leftover piece as an offcut for sale</label>
      <div class="field" id="cut-left-price" style="display:none; margin-top:6px;"><label>Offcut price (KSh)</label><input name="left_price" type="number" min="0" step="10"></div>` : ''}`,
    onSubmit: async (form) => {
      const r = calc();
      if (!r || !(r.qty > 0)) throw new Error('Enter the size of the piece.');
      if (r.qty > Number(r.p.stock_quantity)) throw new Error(`Only ${fmtQty(r.p.stock_quantity)} ${unitShort(r.p.unit)} in stock.`);
      if (r.kind === 'sheet') { sheetSizes[r.p.id] = r.sheet; try { localStorage.setItem('baraka_sheet_sizes', JSON.stringify(sheetSizes)); } catch (_) {} }
      if (form.elements.leftover?.checked && r.leftover > 0) {
        const price = Number(form.elements.left_price.value);
        if (!(price > 0)) throw new Error('Enter a price for the leftover piece, or untick it.');
        await api('/business?resource=offcuts', { method: 'POST', body: JSON.stringify({ product_id: r.p.id, length: r.leftover, price, note: 'Left over from a cut at the till', branch_id: window.sellingBranchId ? sellingBranchId() : undefined }) });
        r.p.stock_quantity = Number(r.p.stock_quantity) - r.leftover;
        showToast('Leftover saved as an offcut.');
      }
      addToPosCart(r.p.id);
      const item = posCart.find(i => i.product_id === r.p.id);
      if (item) { item.qty = Math.min(r.qty, Number(item.stock) || r.qty); item.cutNote = r.note; }
      renderPosCart();
    } });
  const f = m.form;
  const product = () => list.find(p => p.id === Number(f.elements.pid.value));
  function draw() {
    const p = product();
    if (!p) return;
    const sheet = p.unit === 'sheet' || (p.unit === 'piece' && /foam|mattress/i.test(p.name + p.category));
    document.getElementById('cut-body').innerHTML = sheet
      ? (() => { const s = guessSheet(p); return `<p style="font-size:12.5px; color:var(--muted); margin-bottom:6px;">Priced as part of a whole ${escapeHtml(unitShort(p.unit))} (same units for both, e.g. inches).</p>
        <div class="field-row"><div class="field"><label>Whole sheet length</label><input name="sl" type="number" min="1" step="0.5" value="${s.l}"></div><div class="field"><label>Whole sheet width</label><input name="sw" type="number" min="1" step="0.5" value="${s.w}"></div></div>
        <div class="field-row"><div class="field"><label>Piece length</label><input name="pl" type="number" min="0" step="0.5"></div><div class="field"><label>Piece width</label><input name="pw" type="number" min="0" step="0.5"></div></div>
        <div class="field"><label>How many pieces</label><input name="n" type="number" min="1" step="1" value="1"></div>`; })()
      : `<div class="field-row"><div class="field"><label>Length</label><input name="len" type="number" min="0" step="0.01" inputmode="decimal"></div>
        <div class="field"><label>In</label><select name="u"><option value="m">metres</option><option value="cm">centimetres</option><option value="ft">feet</option><option value="in">inches</option></select></div></div>
        <div class="field"><label>How many pieces</label><input name="n" type="number" min="1" step="1" value="1"></div>`;
    calc();
  }
  function calc() {
    const p = product();
    if (!p) return null;
    const n = Math.max(1, Number(f.elements.n?.value) || 1);
    let qty = 0, note = '', kind = 'length', sheet = null, leftover = 0;
    if (f.elements.sl) {
      kind = 'sheet';
      sheet = { l: Number(f.elements.sl.value), w: Number(f.elements.sw.value) };
      const pl = Number(f.elements.pl.value), pw = Number(f.elements.pw.value);
      if (sheet.l > 0 && sheet.w > 0 && pl > 0 && pw > 0) {
        const frac = (pl * pw) / (sheet.l * sheet.w);
        qty = Math.ceil(frac * n * 100) / 100;
        note = `${n} × ${pl}×${pw}`;
        leftover = n === 1 && frac < 1 ? Math.floor((1 - frac) * 100) / 100 : 0;
      }
    } else {
      const toM = { m: 1, cm: 0.01, ft: 0.3048, in: 0.0254 }[f.elements.u.value];
      const len = Number(f.elements.len.value) * toM;
      if (len > 0) { qty = Math.ceil(len * n * 100) / 100; note = `${n} × ${f.elements.len.value} ${f.elements.u.value}`; }
      if (p.unit !== 'metre' && len > 0) note += ' (check the unit)';
    }
    const price = window.bulkUnitPrice ? bulkUnitPrice(p.id, qty, Number(p.price)) : Number(p.price);
    document.getElementById('cut-result').innerHTML = qty > 0 ? `<b>${fmtQty(qty)} ${escapeHtml(unitShort(p.unit))}</b> × ${money(price)} = <b>${money(Math.round(qty * price))}</b>${leftover > 0 ? `<br><span style="font-size:13px; color:var(--muted);">Leftover: ${fmtQty(leftover)} ${escapeHtml(unitShort(p.unit))}</span>` : ''}` : '';
    const lp = document.getElementById('cut-left-price');
    if (lp) { lp.style.display = f.elements.leftover?.checked && leftover > 0 ? 'block' : 'none'; if (!f.elements.left_price.value && leftover > 0) f.elements.left_price.value = Math.round(leftover * Number(p.price) * 0.7 / 10) * 10; }
    return { p, qty, note, kind, sheet, leftover };
  }
  f.addEventListener('input', (e) => { if (e.target.name === 'pid') draw(); else calc(); });
  f.addEventListener('change', (e) => { if (e.target.name === 'pid') draw(); else calc(); });
  draw();
});

/* ═══════════ Hold a sale ═══════════ */
const readHeld = () => { try { return JSON.parse(localStorage.getItem('baraka_held') || '[]'); } catch (_) { return []; } };
const writeHeld = (list) => { try { localStorage.setItem('baraka_held', JSON.stringify(list)); } catch (_) {} drawHeld(); };
function drawHeld() {
  const b = document.getElementById('till-held');
  const n = readHeld().length;
  b.style.display = n ? 'inline-flex' : 'none';
  b.textContent = `⏸ Held sales (${n})`;
  b.style.background = n ? '#FFF4D6' : '';
}
function resetTill() {
  posCart = [];
  exchangeCredit = 0;
  clearDelivery();
  document.getElementById('pos-selected-customer-id').value = '';
  document.getElementById('pos-customer-summary-text').textContent = 'No customer selected';
  document.getElementById('pos-customer-summary-text').style.color = 'var(--muted)';
  ['cash-given', 'split-cash', 'split-mpesa', 'split-bank', 'split-mpesa-ref', 'pos-mpesa-ref'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  const note = document.getElementById('mpesa-note'); if (note) note.innerHTML = '';
  renderPosCart();
}
document.getElementById('till-hold').addEventListener('click', () => {
  if (!posCart.length) return showToast('The sale is empty.', 'error');
  const c = window.posCustomer ? posCustomer() : null;
  const label = prompt('Name or note for this sale (so you find it again):', c?.name || '') ?? null;
  if (label === null) return;
  const list = readHeld();
  if (list.length >= 10) return showToast('10 sales are already on hold. Finish one first.', 'error');
  list.push({ id: Date.now(), at: new Date().toISOString(), label: label.trim() || 'Customer', cart: posCart, customer_id: c?.id || null, delivery: tillDelivery, total: tillTotal() });
  writeHeld(list);
  resetTill();
  showToast('Sale on hold. Serve the next customer.');
});
document.getElementById('till-held').addEventListener('click', () => {
  const list = readHeld();
  const m = openModal({ title: 'Sales on hold',
    body: list.map(h => `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 0; border-bottom:1px solid var(--line);">
      <div><b>${escapeHtml(h.label)}</b> · ${money(h.total)}<br><span style="font-size:12px; color:var(--muted);">${h.cart.length} item${h.cart.length === 1 ? '' : 's'} · held ${new Date(h.at).toLocaleTimeString('en-KE', { timeStyle: 'short', timeZone: 'Africa/Nairobi' })}</span></div>
      <div style="display:flex; gap:6px;"><button type="button" class="btn btn-primary btn-sm" style="width:auto;" data-resume="${h.id}">Continue</button><button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-drop="${h.id}">Delete</button></div></div>`).join('') || '<p>No sales on hold.</p>' });
  m.form.addEventListener('click', (e) => {
    const r = e.target.closest('[data-resume]'), d = e.target.closest('[data-drop]');
    if (d) { writeHeld(readHeld().filter(h => h.id !== Number(d.dataset.drop))); d.closest('div[style]').parentElement.remove(); return; }
    if (!r) return;
    if (posCart.length && !confirm('The sale on screen will be put on hold first. OK?')) return;
    if (posCart.length) document.getElementById('till-hold').click();
    const h = readHeld().find(x => x.id === Number(r.dataset.resume));
    if (!h) return;
    writeHeld(readHeld().filter(x => x.id !== h.id));
    posCart = h.cart;
    tillDelivery = h.delivery || null;
    if (tillDelivery) { document.getElementById('till-deliver').checked = true; document.getElementById('till-deliver-text').textContent = `→ ${tillDelivery.area}`; }
    const c = h.customer_id ? (allCustomers || []).find(x => x.id === h.customer_id) : null;
    if (c) { document.getElementById('pos-selected-customer-id').value = c.id; document.getElementById('pos-customer-summary-text').textContent = c.name; document.getElementById('pos-customer-summary-text').style.color = 'var(--charcoal)'; }
    renderPosCart();
    document.querySelector('.modal-backdrop.open:last-of-type .modal-close')?.click();
    document.querySelectorAll('.modal-backdrop.open').forEach(x => x.classList.remove('open'));
  });
});
drawHeld();

/* ═══════════ Customer: usual order and what they owe ═══════════ */
let usualFor = null;
async function drawUsual() {
  const box = document.getElementById('till-usual');
  const c = window.posCustomer ? posCustomer() : null;
  if (!c) { box.innerHTML = ''; usualFor = null; return; }
  if (usualFor === c.id) return;
  usualFor = c.id;
  box.innerHTML = '';
  const owes = Number(c.balance) > 0 ? `<div style="background:#FDECEA; color:#8a1c12; border-radius:8px; padding:8px 10px; margin-top:8px; font-size:13px;">⚠ ${escapeHtml(c.name)} already owes <b>${money(c.balance)}</b>${Number(c.credit_limit) > 0 ? ` (limit ${money(c.credit_limit)})` : ''}.</div>` : '';
  let last = null;
  try { last = (await api(`/orders?customer_id=${Number(c.id)}&limit=5`)).find(o => o.order_status !== 'cancelled' && (o.order_items || []).some(i => i.product_id)); } catch (_) {}
  if (usualFor !== c.id) return;
  const items = (last?.order_items || []).filter(i => i.product_id && allProducts.some(p => p.id === i.product_id));
  box.innerHTML = owes + (items.length ? `<div style="background:var(--cream); border-radius:8px; padding:8px 10px; margin-top:8px; font-size:13px;">
    Last time (${niceDate(last.created_at)}): ${items.slice(0, 4).map(i => `${fmtQty(i.quantity)} × ${escapeHtml(i.product_name)}`).join(', ')}${items.length > 4 ? '…' : ''}
    <button type="button" class="btn btn-ghost btn-sm" style="width:auto; margin-top:6px; display:block;" id="till-repeat">Add the same items</button></div>` : '');
  document.getElementById('till-repeat')?.addEventListener('click', () => {
    let missing = 0;
    for (const i of items) {
      const p = allProducts.find(x => x.id === i.product_id);
      if (!p || Number(p.stock_quantity) <= 0) { missing++; continue; }
      addToPosCart(p.id);
      const line = posCart.find(x => x.product_id === p.id);
      if (line) line.qty = Math.min(Number(i.quantity), Number(line.stock));
    }
    renderPosCart();
    showToast(missing ? `Added. ${missing} item${missing === 1 ? ' is' : 's are'} out of stock.` : 'Same items added — check the quantities.');
  });
}

/* ═══════════ Often bought with + stock warnings ═══════════ */
const withCache = new Map();
async function boughtWith(id) {
  if (!withCache.has(id)) withCache.set(id, api(`/business?resource=bought-with&product_id=${Number(id)}`).catch(() => []));
  return withCache.get(id);
}
let hintsRun = 0;
async function drawHints() {
  const box = document.getElementById('till-hints');
  const run = ++hintsRun;
  const products = posCart.filter(i => !isServiceItem(i));
  if (!products.length) { box.innerHTML = ''; return; }
  const warn = [];
  for (const i of products) {
    const p = allProducts.find(x => x.id === i.product_id);
    if (!p) continue;
    const left = Number(i.stock) - Number(i.qty);
    if (left <= Number(p.low_stock_threshold || 0)) {
      const other = (p.branch_stock || []).filter(b => Number(b.branch_id) !== Number(window.sellingBranchId ? sellingBranchId() : 0) && Number(b.quantity) > 0)
        .map(b => `${(window.branchList || []).find(x => Number(x.id) === Number(b.branch_id))?.short_name || 'other branch'} has ${fmtQty(b.quantity)}`);
      warn.push(`${left <= 0 ? 'Last' : `Only ${fmtQty(left)} ${unitShort(p.unit)} left of`} <b>${escapeHtml(p.name)}</b> after this sale${other.length ? ` — ${escapeHtml(other.join(', '))}` : ''}.`);
    }
  }
  const inCart = new Set(products.map(i => i.product_id));
  const lists = await Promise.all(products.slice(-3).map(i => boughtWith(i.product_id)));
  if (run !== hintsRun) return;
  const sugg = [];
  lists.flat().forEach(s => { if (!inCart.has(s.product_id) && !sugg.some(x => x.product_id === s.product_id)) sugg.push(s); });
  const avail = sugg.filter(s => allProducts.some(p => p.id === s.product_id && Number(p.stock_quantity) > 0)).slice(0, 4);
  box.innerHTML = (warn.length ? `<div style="background:#FFF4D6; border-radius:8px; padding:8px 10px; margin-bottom:8px; font-size:13px;">${warn.map(w => `⚠ ${w}`).join('<br>')}</div>` : '') +
    (avail.length ? `<div style="font-size:13px; margin-bottom:8px;"><span style="color:var(--muted);">Often bought with:</span> ${avail.map(s => `<button type="button" class="btn btn-ghost btn-sm" style="width:auto; margin:2px;" data-with="${Number(s.product_id)}">+ ${escapeHtml(s.name)}</button>`).join('')}</div>` : '');
}
document.getElementById('till-hints').addEventListener('click', (e) => {
  const b = e.target.closest('[data-with]');
  if (b) addToPosCart(Number(b.dataset.with));
});

/* ═══════════ Cart drawing: service lines, cut notes ═══════════ */
const _renderPosCartTill = window.renderPosCart || renderPosCart;
window.renderPosCart = renderPosCart = function () {
  _renderPosCartTill.apply(this, arguments);
  posCart.forEach(item => {
    if (!isServiceItem(item) && !item.cutNote) return;
    const remove = document.querySelector(`#pos-cart-list [onclick="removeFromPosCart(${item.product_id})"]`);
    const sub = remove?.parentElement?.querySelector('div > div:nth-child(2)');
    if (!sub || sub.dataset.till) return;
    sub.dataset.till = '1';
    if (isServiceItem(item)) { const u = remove.parentElement.querySelector('input[type=number] + span'); if (u) u.textContent = ''; }
    if (isServiceItem(item)) sub.innerHTML = `<span style="background:var(--cream); border-radius:4px; padding:0 5px;">service</span> ${money(item.agreed)} each` + (sub.querySelector('[data-agree]') ? ` · <button type="button" data-agree="${item.product_id}" style="background:none; border:0; padding:0; color:var(--gold-deep); font:inherit; text-decoration:underline; cursor:pointer;">change price</button>` : '');
    else sub.insertAdjacentHTML('beforeend', ` · ✂ ${escapeHtml(item.cutNote)}`);
  });
  if (exchangeCredit > 0 && posCart.length) document.getElementById('pos-cart-count').textContent += ` · returned goods −${money(exchangeCredit)}`;
  drawPayment();
  drawHints();
  drawUsual();
};

/* ═══════════ Confirm the sale ═══════════ */
const _submitPosOrderTill = window.submitPosOrder || submitPosOrder;
window.submitPosOrder = submitPosOrder = async function (payNow, allowOverLimit) {
  const m = methodNow();
  const services = posCart.filter(isServiceItem);
  if (payNow && m !== 'split' && !services.length && !tillDelivery && !exchangeCredit) {
    // Nothing new to add: the normal till does the work (offline queue included).
    const given = Number(document.getElementById('cash-given').value) || 0;
    const due = dueNow();
    const before = window.lastReceipt;
    await _submitPosOrderTill.apply(this, arguments);
    if (window.lastReceipt && window.lastReceipt !== before) {
      if (m === 'cash' && given >= due) window.lastReceipt.change = Math.round((given - due) * 100) / 100;
      afterSale();
    }
    return;
  }
  return submitRich(payNow, allowOverLimit);
};
async function submitRich(payNow, allowOverLimit) {
  const errEl = document.getElementById('pos-error');
  errEl.style.display = 'none';
  if (!posCart.length) { errEl.textContent = 'Add at least one item to the sale.'; errEl.style.display = 'block'; return; }
  const m = methodNow();
  const c = window.posCustomer ? posCustomer() : null;
  const due = dueNow();
  let payments;
  let method = payNow ? m : 'invoice';
  if (payNow && m === 'split') {
    payments = ['cash', 'mpesa', 'bank'].map(k => ({ method: k, amount: Number(document.getElementById('split-' + k).value) || 0, reference: k === 'mpesa' ? document.getElementById('split-mpesa-ref').value.trim() || undefined : undefined })).filter(p => p.amount > 0);
    const paid = payments.reduce((s, p) => s + p.amount, 0);
    if (paid < due - 0.5 && !c) { errEl.textContent = `${money(due - paid)} is not paid. Choose the customer who will owe it, or enter the full amount.`; errEl.style.display = 'block'; return; }
  } else if (payNow && m === 'credit') {
    if (!c) { errEl.textContent = 'Select a credit customer.'; errEl.style.display = 'block'; return; }
  } else if (payNow && ['cash', 'mpesa', 'bank'].includes(m)) {
    // A returned-goods credit is paid as cash given back, then the full sale is paid now.
    const given = Number(document.getElementById('cash-given').value) || 0;
    payments = exchangeCredit > 0 && m === 'cash' ? [{ method: 'cash', amount: Math.min(exchangeCredit, tillTotal()) + Math.max(due, given) }]
      : exchangeCredit > 0 ? [{ method: 'cash', amount: Math.min(exchangeCredit, tillTotal()) }, ...(due > 0 ? [{ method: m, amount: due, reference: m === 'mpesa' ? document.getElementById('pos-mpesa-ref').value.trim() || undefined : undefined }] : [])]
      : [{ method: m, amount: m === 'cash' ? Math.max(due, Number(document.getElementById('cash-given').value) || 0) : due, reference: m === 'mpesa' ? document.getElementById('pos-mpesa-ref').value.trim() || undefined : undefined }];
  }
  const body = {
    customer_id: c ? Number(c.id) : null, customer_name: c?.name, customer_phone: c?.phone,
    items: posCart.map(i => isServiceItem(i) ? { service: i.name, price: i.agreed, quantity: i.qty } : { product_id: i.product_id, quantity: i.qty, ...(i.agreed != null ? { price: i.agreed } : {}) }),
    allow_below_cost: window.__allowBelowCost === true,
    payment_method: method === 'split' ? 'cash' : method,
    pay_now: payNow,
    payments,
    delivery: tillDelivery || undefined,
    allow_over_limit: allowOverLimit === true,
    client_ref: window.newClientRef ? newClientRef() : undefined,
    branch_id: window.sellingBranchId ? sellingBranchId() : undefined,
    use_deposit: window.posDepositToUse ? posDepositToUse() : undefined,
  };
  const btn = document.getElementById('pos-confirm-btn');
  btn.disabled = true;
  try {
    const result = await api('/orders', { method: 'POST', body: JSON.stringify(body) });
    window.__allowBelowCost = false;
    const label = { cash: 'Cash', mpesa: 'M-Pesa', bank: 'Bank' };
    window.lastReceipt = {
      discount: Number(result.discount) || 0, order_number: result.order_number, invoice_number: result.invoice_number, total: result.total_amount,
      paid: result.payment_status === 'paid', method: payments && payments.length > 1 ? 'split' : (payments?.[0]?.method || method), due_date: result.due_date,
      customer: c, deposit_used: Number(result.deposit_used) || 0, change: Number(result.change) || 0, owed: Number(result.owed) || 0,
      payments: (payments || []).map(p => `${label[p.method]} ${money(p.amount)}`), exchange: exchangeCredit, delivery: tillDelivery,
      items: posCart.map(i => ({ name: i.name, qty: i.qty, unit: isServiceItem(i) ? '' : i.unit, price: linePrice(i) })),
    };
    showToast(`Sale logged: ${result.order_number} — ${money(result.total_amount)}${result.change > 0 ? ` · change ${money(result.change)}` : ''}${result.owed > 0 ? ` · ${money(result.owed)} owed` : ''}`);
    const r = window.lastReceipt;
    document.getElementById('receipt-date').textContent = new Date().toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' });
    document.getElementById('receipt-item').innerHTML = r.items.map(i => `${fmtQty(i.qty)}${i.unit ? ' ' + unitShort(i.unit) : ''} × ${escapeHtml(i.name)}`).join('<br>');
    document.getElementById('receipt-qty').textContent = r.items.length + (r.items.length === 1 ? ' item' : ' items');
    document.getElementById('receipt-unit').textContent = r.discount > 0 ? `− ${money(r.discount)} discount` : '—';
    document.getElementById('receipt-payment').textContent = (r.payments.length ? r.payments.join(' + ') : (payNow ? method : 'Owed')) + (r.owed > 0 ? ` · ${money(r.owed)} owed` : '') + (r.change > 0 ? ` · change ${money(r.change)}` : '');
    document.getElementById('receipt-total').textContent = money(result.total_amount);
    document.getElementById('receipt-sale-id').textContent = `${result.order_number} · ${result.invoice_number}${result.delivery_id ? ` · delivery D-${result.delivery_id}` : ''}`;
    document.getElementById('receipt-backdrop').classList.add('open');
    if (c && typeof loyaltyCache !== 'undefined') loyaltyCache.delete(String(c.id));
    if (c && typeof depositCache !== 'undefined') depositCache.delete(String(c.id));
    resetTill();
    afterSale();
    try { allProducts = await api('/products'); await loadProductsForPos(); loadRecentSales(); } catch (_) {}
  } catch (err) {
    if (err.data?.code === 'BELOW_COST' && window.__allowBelowCost !== true && ['owner', 'manager'].includes(currentAdmin?.role) && confirm(`${err.message}\n\nSell at a loss anyway?`)) {
      window.__allowBelowCost = true; btn.disabled = false; return submitRich(payNow, allowOverLimit);
    }
    window.__allowBelowCost = false;
    if (err.data?.code === 'CREDIT_LIMIT' && !allowOverLimit && ['owner', 'manager'].includes(currentAdmin?.role) && confirm(`${err.message}\n\nSell anyway?`)) {
      btn.disabled = false; return submitRich(payNow, true);
    }
    errEl.textContent = err.offline ? 'No internet. Sales with services, split payments or delivery need internet — try again in a moment, or sell the items alone.' : err.message;
    errEl.style.display = 'block';
  } finally { btn.disabled = false; }
}
function afterSale() {
  const given = document.getElementById('cash-given'); if (given) given.value = '';
  ['split-cash', 'split-mpesa', 'split-bank', 'split-mpesa-ref'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  usualFor = null;
  drawPayment();
}

/* ═══════════ WhatsApp receipt (to any phone) ═══════════ */
const waBtn = document.getElementById('receipt-wa-btn');
if (waBtn) {
  const fresh = waBtn.cloneNode(true);      // replaces the simpler receipt message
  waBtn.replaceWith(fresh);
  fresh.addEventListener('click', () => {
    const r = window.lastReceipt;
    if (!r) return;
    let phone = r.customer?.phone || '';
    if (!phone) phone = prompt('Customer\'s phone number (leave empty to choose in WhatsApp):', '') || '';
    const lines = [
      `*Baraka West Mini Hardware* — receipt ${r.order_number}`,
      new Date().toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' }),
      '',
      ...r.items.map(i => `${fmtQty(i.qty)}${i.unit ? ' ' + unitShort(i.unit) : ''} × ${i.name} — ${money(Number(i.price) * Number(i.qty))}`),
      '',
      r.discount > 0 ? `Discount: −${money(r.discount)}` : null,
      `*Total: ${money(r.total)}*`,
      r.deposit_used > 0 ? `From your deposit: ${money(r.deposit_used)}` : null,
      r.exchange > 0 ? `Returned goods: −${money(r.exchange)}` : null,
      r.payments?.length ? `Paid: ${r.payments.join(' + ')}` : (r.paid ? `Paid: ${METHOD_LABEL[r.method] || r.method}` : null),
      r.change > 0 ? `Change: ${money(r.change)}` : null,
      r.owed > 0 || !r.paid ? `To pay: ${money(r.owed || r.total)}${r.due_date ? ` by ${niceDate(r.due_date)}` : ''}` : null,
      r.delivery ? `Delivery: ${r.delivery.address}` : null,
      '',
      'Thank you for shopping with us! Kabarnet, along Referral Hospital Road. Call/WhatsApp 0723 068 125.',
    ].filter(x => x !== null);
    openWhatsApp(phone, lines.join('\n'));
  });
}

/* ═══════════ Returns & exchanges ═══════════ */
async function openReturn(orderId) {
  if (!['owner', 'manager'].includes(currentAdmin?.role)) return showToast('Ask the owner or a manager to take back goods.', 'error');
  let order;
  try { order = await api(`/orders/${Number(orderId)}`, { noCache: true }); } catch (err) { return showToast(err.message, 'error'); }
  if (order.order_status === 'cancelled') return showToast('This sale was already undone.', 'error');
  const items = order.items || [];
  const m = openModal({ title: `Return from ${order.order_number}`, submitLabel: 'Take back', wide: true,
    body: `<p style="font-size:13.5px; margin:-4px 0 10px;">${escapeHtml(order.customer_name)} · ${niceDate(order.created_at)} · total ${money(order.total_amount)}${Number(order.amount_paid) < Number(order.total_amount) ? ` · paid ${money(order.amount_paid)}` : ''}</p>
      ${items.map(i => `<div style="display:grid; grid-template-columns:1fr 90px; gap:8px; align-items:center; padding:6px 0; border-bottom:1px solid var(--line); font-size:13.5px;">
        <span>${escapeHtml(i.product_name)}<br><span style="font-size:12px; color:var(--muted);">sold ${fmtQty(i.quantity)} at ${money(i.unit_price)}</span></span>
        <input type="number" min="0" max="${Number(i.quantity)}" step="0.01" value="0" data-ret="${Number(i.id)}" data-price="${Number(i.unit_price)}" aria-label="How many back"></div>`).join('')}
      <div id="ret-total" style="font-size:15px; margin:10px 0;"></div>
      <div class="field"><label>What happens to the money?</label><select name="refund">
        <option value="exchange">Exchange — put it towards new items now</option>
        <option value="cash">Give back cash</option><option value="mpesa">Give back by M-Pesa</option><option value="bank">Give back by bank</option>
        ${order.customer_id ? '<option value="deposit">Keep as the customer\'s deposit</option>' : ''}</select></div>
      <div class="field"><label>Why did it come back?</label><input name="reason" maxlength="300" required placeholder="e.g. Wrong size, colour not matching"></div>
      <p style="font-size:12.5px; color:var(--muted);">Items go back into stock. If the sale was not fully paid, the amount comes off what is owed first.</p>`,
    onSubmit: async (form) => {
      const lines = [...form.querySelectorAll('[data-ret]')].map(x => ({ item_id: Number(x.dataset.ret), quantity: Number(x.value) })).filter(l => l.quantity > 0);
      if (!lines.length) throw new Error('Enter how many of each item came back.');
      const choice = form.elements.refund.value;
      const r = await api(`/orders/${order.id}?action=return`, { method: 'POST', body: JSON.stringify({ lines, refund: choice === 'exchange' ? 'cash' : choice, reason: form.elements.reason.value }) });
      allProducts = [];
      try { allProducts = await api('/products'); await loadProductsForPos(); } catch (_) {}
      loadRecentSales?.();
      if (choice === 'exchange') {
        exchangeCredit = Math.round((exchangeCredit + Number(r.refunded)) * 100) / 100;
        if (order.customer_id) {
          const c = (allCustomers || []).find(x => x.id === order.customer_id);
          if (c) { document.getElementById('pos-selected-customer-id').value = c.id; document.getElementById('pos-customer-summary-text').textContent = c.name; }
        }
        if (typeof goToPage === 'function') goToPage('pos');
        renderPosCart();
        showToast(Number(r.refunded) > 0 ? `${money(r.refunded)} from the returned goods will come off the new items. Add them to the sale.` : `Taken back. ${money(r.returned)} came off what is owed.`);
      } else {
        showToast(Number(r.refunded) > 0 ? `Taken back. Give the customer ${money(r.refunded)}${choice === 'deposit' ? ' — kept as deposit' : ''}.` : `Taken back. ${money(r.returned)} came off what is owed.`);
      }
      document.getElementById('order-detail-backdrop')?.classList.remove('open');
    } });
  const total = () => { const t = [...m.form.querySelectorAll('[data-ret]')].reduce((s, x) => s + Math.min(Number(x.value) || 0, Number(x.max)) * Number(x.dataset.price), 0); document.getElementById('ret-total').innerHTML = t > 0 ? `Value coming back: <b>${money(t)}</b>` : ''; };
  m.form.addEventListener('input', total);
}
window.openReturn = openReturn;
document.getElementById('till-return').addEventListener('click', async () => {
  let recent = [];
  try { recent = (await api(`/orders?limit=30`, { noCache: true })).filter(o => o.order_status !== 'cancelled'); } catch (err) { return showToast(err.message, 'error'); }
  const m = openModal({ title: 'Which sale is it from?',
    body: `<div class="field"><input name="q" placeholder="Sale number (e.g. 1034), customer or item" autocomplete="off"></div><div id="ret-list" style="max-height:360px; overflow:auto;"></div>` });
  const draw = () => {
    const q = (m.form.elements.q.value || '').toLowerCase().replace('#', '');
    const rows = recent.filter(o => !q || o.order_number.toLowerCase().includes(q) || String(o.customer_name || '').toLowerCase().includes(q) || (o.order_items || []).some(i => i.product_name.toLowerCase().includes(q))).slice(0, 20);
    document.getElementById('ret-list').innerHTML = rows.map(o => `<button type="button" data-ret-order="${Number(o.id)}" style="display:block; width:100%; text-align:left; background:none; border:0; border-bottom:1px solid var(--line); padding:8px 2px; cursor:pointer; font:inherit;">
      <b>${escapeHtml(o.order_number)}</b> · ${escapeHtml(o.customer_name)} · ${money(o.total_amount)} <span style="color:var(--muted); font-size:12px;">${niceDate(o.created_at)}</span><br>
      <span style="font-size:12.5px; color:var(--muted);">${(o.order_items || []).slice(0, 3).map(i => `${fmtQty(i.quantity)} × ${escapeHtml(i.product_name)}`).join(', ')}</span></button>`).join('') || '<p style="color:var(--muted);">No sale found in the last 30. Open older sales from the Orders page.</p>';
  };
  m.form.addEventListener('input', draw);
  m.form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ret-order]');
    if (!b) return;
    document.querySelectorAll('.modal-backdrop.open').forEach(x => x.classList.remove('open'));
    openReturn(Number(b.dataset.retOrder));
  });
  draw();
});
// "Return items" next to "Undo this sale" on a sale's details.
const _renderOrderUndoTill = window.renderOrderUndo;
if (_renderOrderUndoTill) {
  window.renderOrderUndo = renderOrderUndo = function (order) {
    _renderOrderUndoTill(order);
    const box = document.getElementById('order-detail-undo');
    if (!box || order.order_status === 'cancelled' || !['owner', 'manager'].includes(currentAdmin?.role) || order.is_opening_balance) return;
    if ((order.returns || []).length) box.insertAdjacentHTML('afterbegin', `<div style="font-size:12.5px; color:var(--muted); margin-bottom:6px;">Returned: ${order.returns.map(r => `${fmtQty(r.quantity)} × ${escapeHtml(r.product_name)} (${niceDate(r.created_at)})`).join(', ')}</div>`);
    box.insertAdjacentHTML('afterbegin', `<button type="button" class="btn btn-ghost btn-sm" style="width:100%; margin-bottom:6px;" id="return-items-btn">↩ Return some items</button>`);
    document.getElementById('return-items-btn').addEventListener('click', () => openReturn(order.id));
  };
}

/* ═══════════ Kiswahili ═══════════ */
if (typeof SW === 'object') Object.assign(SW, {
  '+ Service / labour': '+ Huduma / ufundi', '✂ Cut to size': '✂ Kata kwa kipimo', '↩ Return / exchange': '↩ Rudisha / badilisha',
  'Hold this sale (serve someone else)': 'Shikilia mauzo haya (hudumia mwingine)', 'Deliver this sale': 'Peleka mauzo haya', 'Money given (optional)': 'Pesa aliyotoa (hiari)',
  'Paste the M-Pesa SMS': 'Bandika ujumbe wa M-Pesa', 'Add a service': 'Ongeza huduma', 'Add to sale': 'Ongeza kwenye mauzo', 'Cut to size': 'Kata kwa kipimo',
  'Sales on hold': 'Mauzo yaliyoshikiliwa', 'Continue': 'Endelea', 'Add the same items': 'Ongeza bidhaa zile zile', 'Take back': 'Pokea', '↩ Return some items': '↩ Rudisha baadhi ya bidhaa',
  'Which sale is it from?': 'Ni mauzo yapi?', 'Deliver this sale ': 'Peleka mauzo haya ', 'Add delivery': 'Ongeza usafirishaji',
});

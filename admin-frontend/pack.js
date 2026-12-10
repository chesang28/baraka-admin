/* Baraka admin — deposits, stock take, offcuts & rolls, supplier orders, M-Pesa check,
   worker log, activity log, bulk price change, monthly target and backups. Loaded after website.js. */

const PO_STATUS = { sent: ['Waiting', 'warn'], received: ['Received', 'success'], cancelled: ['Cancelled', 'danger'] };
const productCode = (p) => p.barcode || `BW${String(p.id).padStart(5, '0')}`;
const methodSelect = (name = 'method') => `<select name="${name}"><option value="cash">Cash</option><option value="mpesa">M-Pesa</option><option value="bank">Bank</option></select>`;
const rowsOrEmpty = (rows, empty) => rows.length ? rows.join('') : `<p style="color:var(--muted); font-size:14px;">${empty}</p>`;
async function ensureProducts() { if (!allProducts.length) { try { allProducts = await api('/products'); } catch (_) { /* offline */ } } return allProducts; }

/* ═══════════ Customer deposits ═══════════ */
const depositCache = new Map();
async function depositBalance(customerId, fresh) {
  if (!customerId) return 0;
  if (!fresh && depositCache.has(String(customerId))) return depositCache.get(String(customerId));
  try {
    const d = await api(`/business?resource=deposits&customer_id=${Number(customerId)}`);
    depositCache.set(String(customerId), Number(d.balance) || 0);
    return Number(d.balance) || 0;
  } catch (_) { return 0; }
}

async function takeDeposit({ customerId = null, quotationId = null, name = '', phone = '', amount = '' } = {}) {
  await ensureCustomers();
  const m = openModal({
    title: 'Take a deposit', submitLabel: 'Record deposit',
    body: `<p style="font-size:13.5px; color:var(--muted); margin:-4px 0 12px;">Money a customer leaves now, before the quotation or sale is ready. It is counted in today's cash-up and used when they buy.</p>
      ${customerFields()}
      ${quotationId ? `<p style="font-size:13px; margin:-4px 0 10px;">For quotation <b>#${Number(quotationId)}</b></p>` : ''}
      <div class="field-row"><div class="field"><label>Amount (KSh)</label><input name="amount" type="number" min="1" step="1" required value="${escapeHtml(String(amount))}"></div>
        <div class="field"><label>Paid with</label>${methodSelect()}</div></div>
      <div class="field"><label>What is it for? (optional)</label><input name="note" maxlength="300" placeholder="e.g. 3-seater sofa, quote to follow"></div>`,
    onSubmit: async (form) => {
      const f = (n) => form.elements[n].value.trim();
      let cid = f('customer_id');
      if (!cid) {
        if (f('customer_name').length < 2) throw new Error('Enter the customer\'s name (a deposit needs a named customer).');
        const created = await api('/customers', { method: 'POST', body: JSON.stringify({ name: f('customer_name'), phone: f('phone') }) });
        allCustomers.push(created); cid = created.id;
      }
      const r = await api('/business?resource=deposits', { method: 'POST', body: JSON.stringify({
        customer_id: Number(cid), amount: f('amount'), method: form.elements.method.value, note: f('note'), quotation_id: quotationId,
        branch_id: window.sellingBranchId ? sellingBranchId() : undefined }) });
      depositCache.set(String(cid), Number(r.balance));
      const c = allCustomers.find(x => String(x.id) === String(cid));
      showToast(`Deposit ${r.receipt} recorded. ${c?.name || 'Customer'} now has ${money(r.balance)} with you.`);
      if (c?.phone && confirm('Send the customer a WhatsApp receipt for the deposit?')) {
        openWhatsApp(c.phone, `Habari ${c.name}, Baraka West Mini Hardware has received your deposit of ${money(f('amount'))} (${r.receipt}).` +
          ` You now have ${money(r.balance)} with us, to be used for your order. Asante!`);
      }
      if (document.getElementById('page-deposits')?.classList.contains('active')) renderDeposits();
    },
  });
  fillFromCustomer(m.form);
  if (customerId) { m.form.elements.customer_id.value = String(customerId); m.form.elements.customer_id.dispatchEvent(new Event('change')); }
  else { if (name) m.form.elements.customer_name.value = name; if (phone) m.form.elements.phone.value = phone; }
}

async function renderDeposits() {
  const page = document.getElementById('page-deposits');
  page.innerHTML = `${pageHead('Deposits', 'Money customers left with you before their quotation or sale — used when they buy',
      '<button class="btn btn-primary" style="background:var(--gold-deep); width:auto;" id="dep-new">+ Take a deposit</button>')}
    <div class="card" id="dep-list"><p style="color:var(--muted)">Loading…</p></div>`;
  document.getElementById('dep-new').addEventListener('click', () => takeDeposit());
  let list;
  try { list = await api('/business?resource=deposits'); } catch (err) { return showToast(err.message, 'error'); }
  const total = list.reduce((s, d) => s + Number(d.balance), 0);
  document.getElementById('dep-list').innerHTML = list.length ? `
    <p style="font-size:14px; margin-bottom:10px;">Held for <b>${list.length}</b> customer${list.length === 1 ? '' : 's'}: <b>${money(total)}</b>.
      To use a deposit, choose the customer at the till — the deposit is offered there.</p>
    ${list.map(d => `<div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap; padding:10px 0; border-bottom:1px solid var(--line);">
      <div><b>${escapeHtml(d.name)}</b> <span style="color:var(--muted); font-size:12.5px;">${escapeHtml(d.phone || '')} · last ${niceDate(d.last_at)}</span></div>
      <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;"><b style="font-family:'Fraunces',serif; font-size:18px;">${money(d.balance)}</b>
        <button class="btn btn-ghost btn-sm" style="width:auto;" data-dep-add="${Number(d.customer_id)}">Add more</button>
        <button class="btn btn-ghost btn-sm" style="width:auto;" data-dep-hist="${Number(d.customer_id)}">History</button>
        ${isBackOffice() ? `<button class="btn btn-ghost btn-sm" style="width:auto; color:var(--danger);" data-dep-back="${Number(d.customer_id)}">Give back</button>` : ''}</div></div>`).join('')}`
    : `<p style="color:var(--muted); font-size:14px;">No deposits held. When a customer brings money before the quotation is ready, tap "Take a deposit".</p>`;
}
document.getElementById('page-deposits')?.addEventListener('click', async (e) => {
  const add = e.target.closest('[data-dep-add]'), hist = e.target.closest('[data-dep-hist]'), back = e.target.closest('[data-dep-back]');
  if (add) return takeDeposit({ customerId: add.dataset.depAdd });
  const id = Number(hist?.dataset.depHist || back?.dataset.depBack);
  if (!id) return;
  const d = await api(`/business?resource=deposits&customer_id=${id}`).catch(err => { showToast(err.message, 'error'); return null; });
  if (!d) return;
  const name = (allCustomers || []).find(c => c.id === id)?.name || 'Customer';
  if (hist) {
    const word = { in: 'Received', used: 'Used on sale', refund: 'Given back' };
    openModal({ title: `${name} — deposit`, body: `<p style="font-size:14px;">Held now: <b>${money(d.balance)}</b></p>
      ${d.history.map(h => `<div style="display:flex; justify-content:space-between; font-size:13.5px; padding:6px 0; border-bottom:1px solid var(--line);">
        <span>${niceDate(h.created_at)} · ${word[h.kind]}${h.method && h.kind !== 'used' ? ` (${escapeHtml(h.method)})` : ''}${h.note ? ` — ${escapeHtml(h.note)}` : ''}</span>
        <b style="color:${h.kind === 'in' ? 'var(--success)' : 'inherit'}">${h.kind === 'in' ? '+' : '−'}${money(h.amount)}</b></div>`).join('')}` });
    return;
  }
  openModal({ title: `Give deposit back — ${name}`, submitLabel: 'Record refund',
    body: `<p style="font-size:14px; margin:-4px 0 12px;">Held: <b>${money(d.balance)}</b></p>
      <div class="field-row"><div class="field"><label>Amount (KSh)</label><input name="amount" type="number" min="1" step="1" value="${Math.round(d.balance)}" required></div>
      <div class="field"><label>Given back as</label>${methodSelect()}</div></div>
      <div class="field"><label>Reason</label><input name="note" maxlength="300" placeholder="e.g. order cancelled, change"></div>`,
    onSubmit: async (form) => {
      const r = await api('/business?resource=deposits&action=refund', { method: 'POST', body: JSON.stringify({ customer_id: id, amount: form.elements.amount.value, method: form.elements.method.value, note: form.elements.note.value }) });
      depositCache.set(String(id), Number(r.balance));
      showToast(`Refund recorded. ${money(r.balance)} still held.`);
      renderDeposits();
    } });
});

// Till: offer the customer's deposit.
const _renderPosCartPack = window.renderPosCart || renderPosCart;
let posDepositShownFor = null;
window.renderPosCart = renderPosCart = function () {
  _renderPosCartPack.apply(this, arguments);
  showPosDeposit();
};
function posCartTotal() {
  return (posCart || []).reduce((s, i) => s + Number(i.agreed != null ? i.agreed : (window.posPrice ? posPrice(i) : i.price)) * Number(i.qty), 0);
}
async function showPosDeposit() {
  const btn = document.getElementById('pos-confirm-btn');
  if (!btn) return;
  let box = document.getElementById('pos-deposit-box');
  const c = window.posCustomer ? posCustomer() : null;
  if (!c) { if (box) box.remove(); posDepositShownFor = null; return; }
  const bal = await depositBalance(c.id);
  box = document.getElementById('pos-deposit-box');
  if (!(bal > 0)) { if (box) box.remove(); return; }
  if (!box) {
    btn.insertAdjacentHTML('beforebegin', `<label id="pos-deposit-box" style="display:flex; gap:10px; align-items:flex-start; background:#E4EFE7; border-radius:8px; padding:10px 12px; margin-bottom:12px; font-size:13.5px; cursor:pointer;">
      <input type="checkbox" id="pos-use-deposit" checked style="margin-top:3px;"><span id="pos-deposit-text"></span></label>`);
    document.getElementById('pos-use-deposit').addEventListener('change', showPosDeposit);
  }
  if (posDepositShownFor !== c.id) { document.getElementById('pos-use-deposit').checked = true; posDepositShownFor = c.id; }
  const use = Math.min(bal, posCartTotal());
  const on = document.getElementById('pos-use-deposit').checked;
  document.getElementById('pos-deposit-text').innerHTML = `<b>${escapeHtml(c.name)} has ${money(bal)} on deposit.</b><br>
    ${on ? `Use ${money(use)} for this sale${posCartTotal() > use ? ` — customer pays the other <b>${money(posCartTotal() - use)}</b> now` : ' — nothing more to pay'}.` : 'Tick to use it for this sale.'}`;
}
window.posDepositToUse = function () {
  const c = window.posCustomer ? posCustomer() : null;
  const tick = document.getElementById('pos-use-deposit');
  if (!c || !tick?.checked) return undefined;
  const bal = depositCache.get(String(c.id)) || 0;
  const use = Math.min(bal, posCartTotal());
  if (use > 0) depositCache.delete(String(c.id));
  return use > 0 ? Math.round(use * 100) / 100 : undefined;
};

// Quotations: take a deposit on a quote, and use it when the quote becomes a sale.
async function depositForQuote(id) {
  try {
    const q = await api(`/quotations?id=${Number(id)}`);
    takeDeposit({ customerId: q.customer_id, quotationId: q.id, name: q.customer_name, phone: q.customer_phone,
      amount: Math.round(Number(q.total_amount) / 2) || '' });
  } catch (err) { showToast(err.message, 'error'); }
}
async function convertQuote(id, allowOverLimit) {
  let q = null, bal = 0;
  try { q = await api(`/quotations?id=${Number(id)}`); bal = q.customer_id ? await depositBalance(q.customer_id, true) : 0; } catch (_) { /* fall back */ }
  const total = Number(q?.total_amount) || 0;
  openModal({
    title: 'Turn quote into a sale', submitLabel: 'Record sale',
    body: `<p style="font-size:13.5px; color:var(--muted); margin:-4px 0 14px;">Stock is taken out now, at today's prices.</p>
      ${bal > 0 ? `<label style="display:flex; gap:10px; background:#E4EFE7; border-radius:8px; padding:10px 12px; margin-bottom:12px; font-size:13.5px;">
        <input type="checkbox" name="use_dep" checked> <span><b>${escapeHtml(q.customer_name)} has ${money(bal)} on deposit.</b> Use it for this sale${total ? ` (about ${money(Math.min(bal, total))})` : ''}.</span></label>` : ''}
      <div class="field"><label>How is the rest paid?</label>
        <select name="method"><option value="cash">Cash — paid now</option><option value="mpesa">M-Pesa — paid now</option>
          <option value="bank">Bank — paid now</option><option value="credit">Credit — customer pays later</option></select></div>
      <div class="field"><label>M-Pesa code (optional)</label><input name="mpesa" maxlength="40"></div>`,
    onSubmit: async (form) => {
      const useDep = form.elements.use_dep?.checked ? bal : undefined;
      const send = (over) => api(`/quotations?id=${id}&action=convert`, { method: 'POST',
        body: JSON.stringify({ payment_method: val(form, 'method'), mpesa_reference: val(form, 'mpesa') || undefined, allow_over_limit: over, use_deposit: useDep }) });
      let result;
      try { result = await send(allowOverLimit === true); }
      catch (err) {
        if (err.data?.code === 'CREDIT_LIMIT' && isBackOffice() && confirm(`${err.message}\n\nSell anyway?`)) result = await send(true);
        else throw err;
      }
      if (q?.customer_id) depositCache.delete(String(q.customer_id));
      showToast(`Sale ${result.order_number} recorded — ${money(result.total_amount)}${result.deposit_used ? ` (${money(result.deposit_used)} from deposit)` : ''}`);
      allProducts = [];
      loadQuotations();
    },
  });
}

/* ═══════════ Stock take ═══════════ */
let countData = null, countFilter = '';
const countSaveQueue = new Map();
let countSaveTimer = null;
async function renderStockTake() {
  const page = document.getElementById('page-stocktake');
  page.innerHTML = `${pageHead('Stock take', 'Count what is on the shelves; see what is missing in shillings')}<div id="st-body"><p style="color:var(--muted)">Loading…</p></div>`;
  let d;
  try { d = await api(`/business?resource=stock-count${window.sellingBranchId ? `&branch_id=${sellingBranchId()}` : ''}`); }
  catch (err) { return showToast(err.message, 'error'); }
  countData = d.open;
  const body = document.getElementById('st-body');
  if (!countData) {
    const cats = ['Mattresses & Cushions', 'Premium Fabrics', 'Elite Furniture Leather', 'Cabinetry & Joinery Hardware', 'Other'];
    body.innerHTML = `<div class="card" style="margin-bottom:20px;">
        <h3 style="font-size:16px; margin-bottom:6px;">Start a stock take</h3>
        <p style="font-size:13.5px; color:var(--muted); margin-bottom:12px;">Count one department at a time if the shop is busy. Selling can go on while you count — the system allows for it.</p>
        <form id="st-start" style="display:flex; gap:10px; flex-wrap:wrap; align-items:flex-end;">
          <div class="field" style="margin:0; min-width:220px;"><label>What to count</label><select name="category"><option value="">Everything</option>${cats.map(c => `<option>${escapeHtml(c)}</option>`).join('')}</select></div>
          <button class="btn btn-primary" style="width:auto;">Start counting</button></form></div>
      <div class="card"><h3 style="font-size:15px; margin-bottom:8px;">Past stock takes</h3>
        ${rowsOrEmpty(d.history.map(h => `<div style="font-size:13.5px; padding:6px 0; border-bottom:1px solid var(--line);">#${Number(h.id)} · ${niceDate(h.started_at)} · ${escapeHtml(h.category || 'Everything')} · ${badge(h.status === 'applied' ? 'Applied' : 'Cancelled', h.status === 'applied' ? 'success' : 'danger')}</div>`), 'None yet.')}</div>`;
    document.getElementById('st-start').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { const r = await api('/business?resource=stock-count', { method: 'POST', body: JSON.stringify({ category: e.target.elements.category.value, branch_id: window.sellingBranchId ? sellingBranchId() : undefined }) });
        showToast(`Stock take started — ${r.lines} products to count.`); renderStockTake(); }
      catch (err) { showToast(err.message, 'error'); }
    });
    return;
  }
  drawCount();
}
function countLineValue(l) { return l.counted === null || l.counted === undefined ? 0 : (Number(l.counted) - Number(l.expected)) * Number(l.unit_cost || 0); }
function drawCount() {
  const c = countData, back = isBackOffice();
  const counted = c.lines.filter(l => l.counted !== null && l.counted !== undefined);
  const diffs = counted.filter(l => Number(l.counted) !== Number(l.expected));
  const value = diffs.reduce((s, l) => s + countLineValue(l), 0);
  const q = countFilter.toLowerCase();
  const shown = c.lines.filter(l => !q || String(l.name).toLowerCase().includes(q) || productCode({ id: l.product_id, barcode: l.barcode }).toLowerCase() === q);
  document.getElementById('st-body').innerHTML = `<div class="card" style="margin-bottom:16px;">
      <div style="display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap; align-items:center;">
        <div><b>Stock take #${Number(c.id)}</b> · ${escapeHtml(c.category || 'Everything')} · started ${niceDate(c.started_at)}
          <div style="font-size:13.5px; margin-top:4px;">Counted <b>${counted.length}</b> of ${c.lines.length}${back ? ` · differences: <b>${diffs.length}</b> · value <b style="color:${value < 0 ? 'var(--danger)' : 'var(--success)'}">${value < 0 ? '−' : '+'}${money(Math.abs(value))}</b>` : ''}</div></div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${back ? `<button class="btn btn-ghost" style="width:auto;" id="st-review">See differences</button><button class="btn btn-primary" style="width:auto;" id="st-apply">Finish & fix stock</button>` : ''}
          <button class="btn btn-ghost" style="width:auto; color:var(--danger);" id="st-cancel">Cancel</button></div></div>
      <div style="height:6px; background:var(--line); border-radius:9px; margin-top:12px;"><div style="height:6px; border-radius:9px; background:var(--gold-deep); width:${c.lines.length ? Math.round(100 * counted.length / c.lines.length) : 0}%;"></div></div></div>
    <div class="card"><input id="st-search" placeholder="Find a product (name or barcode)…" value="${escapeHtml(countFilter)}" style="width:100%; margin-bottom:10px;">
      <p style="font-size:12.5px; color:var(--muted); margin-bottom:8px;">Type what you see on the shelf. ${back ? 'The "System" column is what the system expected.' : 'Count without looking at the system figure.'} Saved automatically.</p>
      ${shown.slice(0, 300).map(l => {
        const d = l.counted === null || l.counted === undefined ? null : Number(l.counted) - Number(l.expected);
        return `<div style="display:grid; grid-template-columns:1fr ${back ? '70px ' : ''}100px; gap:8px; align-items:center; padding:6px 0; border-bottom:1px solid var(--line); font-size:13.5px;">
          <span>${escapeHtml(l.name)} <span style="color:var(--muted); font-size:12px;">${escapeHtml(unitShort(l.unit))}</span>
            ${back && d ? `<span style="font-size:12px; color:${d < 0 ? 'var(--danger)' : 'var(--success)'};"> ${d > 0 ? '+' : ''}${fmtQty(d)} (${money(countLineValue(l))})</span>` : ''}</span>
          ${back ? `<span style="color:var(--muted); text-align:right;">${fmtQty(l.expected)}</span>` : ''}
          <input type="number" min="0" step="0.01" inputmode="decimal" data-count="${Number(l.product_id)}" value="${l.counted ?? ''}" placeholder="count" style="width:100%;"></div>`;
      }).join('')}${shown.length > 300 ? '<p style="color:var(--muted); font-size:13px;">Showing 300 — search to find others.</p>' : ''}</div>`;
  document.getElementById('st-search').addEventListener('input', (e) => { countFilter = e.target.value; drawCount(); const s = document.getElementById('st-search'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); });
  document.getElementById('st-cancel').addEventListener('click', async () => {
    if (!confirm('Cancel this stock take? Counts are thrown away; stock is not changed.')) return;
    try { await api(`/business?resource=stock-count&id=${c.id}&action=cancel`, { method: 'POST', body: '{}' }); renderStockTake(); } catch (err) { showToast(err.message, 'error'); }
  });
  document.getElementById('st-review')?.addEventListener('click', () => {
    openModal({ title: 'Differences found', wide: true, body: diffs.length ? `<table style="width:100%; font-size:13.5px;"><tr><th style="text-align:left">Product</th><th>System</th><th>Counted</th><th>Value</th></tr>
      ${diffs.sort((a, b) => countLineValue(a) - countLineValue(b)).map(l => `<tr><td>${escapeHtml(l.name)}</td><td style="text-align:center">${fmtQty(l.expected)}</td><td style="text-align:center">${fmtQty(l.counted)}</td>
        <td style="text-align:right; color:${countLineValue(l) < 0 ? 'var(--danger)' : 'var(--success)'}">${countLineValue(l) < 0 ? '−' : '+'}${money(Math.abs(countLineValue(l)))}</td></tr>`).join('')}</table>
      <p style="margin-top:10px; font-size:14px;">Total: <b>${value < 0 ? '−' : '+'}${money(Math.abs(value))}</b> at buying price.</p>` : '<p>No differences so far.</p>' });
  });
  document.getElementById('st-apply')?.addEventListener('click', async () => {
    await flushCountSaves();
    if (!confirm(`Fix the stock for ${diffs.length} product${diffs.length === 1 ? '' : 's'}? Difference: ${value < 0 ? '−' : '+'}${money(Math.abs(value))}. Products not counted are left as they are.`)) return;
    try { const r = await api(`/business?resource=stock-count&id=${c.id}&action=apply`, { method: 'POST', body: '{}' });
      showToast(`Stock fixed for ${r.changed} product${r.changed === 1 ? '' : 's'}.`); allProducts = []; renderStockTake(); }
    catch (err) { showToast(err.message, 'error'); }
  });
}
document.getElementById('page-stocktake')?.addEventListener('change', (e) => {
  const id = e.target.dataset?.count;
  if (!id || !countData) return;
  const v = e.target.value === '' ? null : Math.max(0, Number(e.target.value));
  const line = countData.lines.find(l => String(l.product_id) === id);
  if (line) line.counted = v;
  countSaveQueue.set(id, v);
  clearTimeout(countSaveTimer);
  countSaveTimer = setTimeout(flushCountSaves, 600);
  if (isBackOffice()) { const pos = window.scrollY; drawCount(); window.scrollTo(0, pos); }
});
async function flushCountSaves() {
  if (!countSaveQueue.size || !countData) return;
  const lines = [...countSaveQueue].map(([product_id, counted]) => ({ product_id: Number(product_id), counted }));
  countSaveQueue.clear();
  try { await api(`/business?resource=stock-count&id=${countData.id}`, { method: 'PUT', body: JSON.stringify({ lines }) }); }
  catch (err) { showToast(`Count not saved: ${err.message}`, 'error'); lines.forEach(l => countSaveQueue.set(String(l.product_id), l.counted)); }
}

/* ═══════════ Offcuts and rolls ═══════════ */
async function renderOffcuts() {
  const page = document.getElementById('page-offcuts');
  page.innerHTML = `${pageHead('Offcuts & rolls', 'Short pieces sold cheaper instead of wasted, and how much is left on each roll',
      '<button class="btn btn-ghost" style="width:auto;" id="roll-new">+ Register a roll</button> <button class="btn btn-primary" style="background:var(--gold-deep); width:auto;" id="off-new">+ Make an offcut</button>')}
    <div class="card" style="margin-bottom:20px;"><h3 style="font-size:16px; margin-bottom:4px;">Offcuts for sale</h3>
      <p style="font-size:13px; color:var(--muted); margin-bottom:10px;">Each offcut sells at the till like any product and shows on the website as an offcut deal.</p><div id="off-list">Loading…</div></div>
    <div class="card"><h3 style="font-size:16px; margin-bottom:4px;">Rolls</h3>
      <p style="font-size:13px; color:var(--muted); margin-bottom:10px;">Register each roll's length when it arrives. Sales come off the oldest roll first, so you can see what is left on each.</p><div id="roll-list">Loading…</div></div>`;
  document.getElementById('off-new').addEventListener('click', () => makeOffcut());
  document.getElementById('roll-new').addEventListener('click', () => addRoll());
  const [offs, rolls] = await Promise.all([api('/business?resource=offcuts').catch(() => []), api(`/business?resource=rolls${window.sellingBranchId ? `&branch_id=${sellingBranchId()}` : ''}`).catch(() => [])]);
  document.getElementById('off-list').innerHTML = rowsOrEmpty(offs.map(o => `<div style="display:flex; justify-content:space-between; gap:8px; padding:7px 0; border-bottom:1px solid var(--line); font-size:13.5px;">
    <span>${escapeHtml(o.name)} <span style="color:var(--muted); font-size:12px;">${niceDate(o.created_at)}</span></span><b>${money(o.price)}</b></div>`), 'No offcuts in stock.');
  const byProduct = {};
  rolls.forEach(r => (byProduct[r.product_id] = byProduct[r.product_id] || []).push(r));
  document.getElementById('roll-list').innerHTML = rowsOrEmpty(Object.values(byProduct).map(rs => {
    const stock = Number(rs[0].stock), registered = rs.reduce((s, r) => s + Number(r.remaining), 0);
    return `<div style="padding:10px 0; border-bottom:1px solid var(--line);"><b>${escapeHtml(rs[0].product_name)}</b>
      <span style="color:var(--muted); font-size:12.5px;">${fmtQty(stock)} ${escapeHtml(unitShort(rs[0].unit))} in stock${stock > registered + 0.01 ? ` · ${fmtQty(stock - registered)} not on a registered roll` : ''}</span>
      ${rs.map(r => { const pct = Math.round(100 * Number(r.remaining) / Number(r.length)); const short = Number(r.remaining) > 0 && Number(r.remaining) < 3;
        return `<div style="display:grid; grid-template-columns:120px 1fr auto; gap:10px; align-items:center; font-size:13px; margin-top:6px;">
          <span>${escapeHtml(r.label || 'Roll')} · ${fmtQty(r.length)}</span>
          <div style="height:8px; background:var(--line); border-radius:9px;"><div style="height:8px; border-radius:9px; width:${pct}%; background:${short ? 'var(--danger)' : 'var(--gold-deep)'};"></div></div>
          <span>${fmtQty(r.remaining)} left ${short ? `<button class="btn btn-ghost btn-sm" style="width:auto;" data-roll-off="${Number(r.product_id)}" data-len="${Number(r.remaining)}">Make offcut</button>` : ''}
            ${Number(r.remaining) === 0 ? `<button class="btn btn-ghost btn-sm" style="width:auto;" data-roll-del="${Number(r.roll_id)}">Remove</button>` : ''}</span></div>`; }).join('')}</div>`;
  }), 'No rolls registered yet.');
}
document.getElementById('page-offcuts')?.addEventListener('click', async (e) => {
  const off = e.target.closest('[data-roll-off]'), del = e.target.closest('[data-roll-del]');
  if (off) { await ensureProducts(); makeOffcut(allProducts.find(p => p.id === Number(off.dataset.rollOff)), off.dataset.len); }
  if (del && confirm('Remove this finished roll?')) {
    try { await api(`/business?resource=rolls&id=${Number(del.dataset.rollDel)}`, { method: 'DELETE' }); renderOffcuts(); } catch (err) { showToast(err.message, 'error'); }
  }
});
function makeOffcut(product, length) {
  const m = openModal({ title: 'Make an offcut', submitLabel: 'Make offcut',
    body: `${pickerHtml('Cut from (product)')}<div id="off-chosen" style="font-size:14px; margin-bottom:10px; color:var(--muted);">Choose the fabric, foam or roll above.</div>
      <div class="field-row"><div class="field"><label>Length / amount</label><input name="cut_len" type="number" min="0.01" step="0.01" required value="${escapeHtml(length || '')}"></div>
        <div class="field"><label>Offcut price (KSh)</label><input name="price" type="number" min="0" step="10" required></div></div>
      <div class="field"><label>Note (optional)</label><input name="note" maxlength="200" placeholder="e.g. small stain at one end"></div>`,
    onSubmit: async (form) => {
      if (!form.dataset.pid) throw new Error('Choose the product it is cut from.');
      const r = await api('/business?resource=offcuts', { method: 'POST', body: JSON.stringify({ product_id: Number(form.dataset.pid),
        length: form.elements.cut_len.value, price: form.elements.price.value, note: form.elements.note.value, branch_id: window.sellingBranchId ? sellingBranchId() : undefined }) });
      showToast(`"${r.name}" is ready to sell.`); allProducts = []; renderOffcuts();
    } });
  const choose = (p) => {
    m.form.dataset.pid = p.id;
    m.form.querySelector('#off-chosen').innerHTML = `<b>${escapeHtml(p.name)}</b> — ${qtyLabel(p.stock_quantity, p.unit)} in stock, normal price ${money(p.price)}/${escapeHtml(unitShort(p.unit))}`;
    const suggest = () => { const l = Number(m.form.elements.cut_len.value); if (l > 0) m.form.elements.price.placeholder = `normal ${money(Math.round(l * p.price))} — e.g. ${money(Math.round(l * p.price * 0.7 / 10) * 10)}`; };
    m.form.elements.cut_len.addEventListener('input', suggest); suggest();
  };
  productPicker(m.form, choose);
  if (product) choose(product);
}
function addRoll() {
  const m = openModal({ title: 'Register a roll', submitLabel: 'Save roll',
    body: `${pickerHtml('Product')}<div id="roll-chosen" style="font-size:14px; margin-bottom:10px; color:var(--muted);">Choose the fabric or material.</div>
      <div class="field-row"><div class="field"><label>Length on the roll</label><input name="roll_len" type="number" min="0.1" step="0.1" required placeholder="e.g. 50"></div>
        <div class="field"><label>Label (optional)</label><input name="label" maxlength="60" placeholder="e.g. Roll A, grey"></div></div>`,
    onSubmit: async (form) => {
      if (!form.dataset.pid) throw new Error('Choose the product.');
      await api('/business?resource=rolls', { method: 'POST', body: JSON.stringify({ product_id: Number(form.dataset.pid), length: form.elements.roll_len.value, label: form.elements.label.value,
        branch_id: window.sellingBranchId ? sellingBranchId() : undefined }) });
      showToast('Roll registered.'); renderOffcuts();
    } });
  productPicker(m.form, (p) => { m.form.dataset.pid = p.id; m.form.querySelector('#roll-chosen').innerHTML = `<b>${escapeHtml(p.name)}</b> — ${qtyLabel(p.stock_quantity, p.unit)} in stock`; }, { needStock: false });
}

/* ═══════════ Supplier orders ═══════════ */
let poCache = [];
async function renderSupplierOrders() {
  const page = document.getElementById('page-supplierorders');
  page.innerHTML = `${pageHead('Supplier orders', 'Order on WhatsApp from your reorder list; record the delivery when it arrives',
      '<button class="btn btn-primary" style="background:var(--gold-deep); width:auto;" id="po-new">+ New order</button>')}<div id="po-list"><p style="color:var(--muted)">Loading…</p></div>`;
  document.getElementById('po-new').addEventListener('click', newSupplierOrder);
  try { poCache = await api('/business?resource=supplier-orders'); } catch (err) { return showToast(err.message, 'error'); }
  document.getElementById('po-list').innerHTML = poCache.length ? poCache.map(o => {
    const [label, kind] = PO_STATUS[o.status];
    const total = o.items.reduce((s, i) => s + Number(i.quantity) * Number(i.unit_cost || 0), 0);
    return `<div class="card" style="margin-bottom:12px;"><div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap;">
      <div><b>PO-${Number(o.id)} · ${escapeHtml(o.suppliers?.name || 'Supplier')}</b> ${badge(label, kind)}<div style="font-size:12.5px; color:var(--muted);">${niceDate(o.created_at)} · ${o.items.length} item${o.items.length === 1 ? '' : 's'}${total ? ` · about ${money(total)}` : ''}</div></div>
      ${o.status === 'sent' ? `<div style="display:flex; gap:6px; flex-wrap:wrap;"><button class="btn btn-ghost btn-sm" style="width:auto;" data-po-wa="${Number(o.id)}">WhatsApp again</button>
        <button class="btn btn-primary btn-sm" style="width:auto;" data-po-recv="${Number(o.id)}">It arrived</button>
        <button class="btn btn-ghost btn-sm" style="width:auto; color:var(--danger);" data-po-cancel="${Number(o.id)}">Cancel</button></div>` : ''}</div>
      <div style="font-size:13px; margin-top:8px;">${o.items.map(i => `${fmtQty(i.quantity)} × ${escapeHtml(i.name)}`).join(' · ')}</div></div>`;
  }).join('') : '<div class="card"><p style="color:var(--muted); font-size:14px;">No supplier orders yet. Tap "+ New order" — you can fill it from the reorder list.</p></div>';
}
function poMessage(o, supplierName) {
  return [`Habari ${supplierName || ''}, this is Baraka West Mini Hardware, Kabarnet. Please send (order PO-${o.id}):`,
    ...o.items.map(i => `• ${fmtQty(i.quantity)} × ${i.name}`), o.note ? `Note: ${o.note}` : '', 'Please confirm price and delivery. Asante!'].filter(Boolean).join('\n');
}
async function newSupplierOrder() {
  let suppliers = [];
  try { suppliers = await api('/business?resource=suppliers'); } catch (err) { return showToast(err.message, 'error'); }
  if (!suppliers.length) return showToast('Add a supplier first (Suppliers & Deliveries).', 'error');
  await ensureProducts();
  const lines = [];
  const m = openModal({ title: 'New supplier order', submitLabel: 'Save & send on WhatsApp', wide: true,
    body: `<div class="field"><label>Supplier</label><select name="supplier">${suppliers.map(s => `<option value="${Number(s.id)}">${escapeHtml(s.name)}${s.phone ? ' · ' + escapeHtml(s.phone) : ''}</option>`).join('')}</select></div>
      <button type="button" class="btn btn-ghost btn-sm" style="width:auto; margin-bottom:10px;" id="po-fill">Fill from the reorder list</button>
      ${pickerHtml('Add a product')}<div id="po-lines" style="margin-bottom:10px;"></div>
      <div class="field"><label>Note to supplier (optional)</label><input name="note" maxlength="300"></div>`,
    onSubmit: async (form) => {
      const items = lines.filter(l => Number(l.quantity) > 0);
      if (!items.length) throw new Error('Add at least one item with a quantity.');
      const o = await api('/business?resource=supplier-orders', { method: 'POST', body: JSON.stringify({ supplier_id: Number(form.elements.supplier.value), items, note: form.elements.note.value,
        branch_id: window.sellingBranchId ? sellingBranchId() : undefined }) });
      const s = suppliers.find(x => x.id === Number(form.elements.supplier.value));
      openWhatsApp(s?.phone || '', poMessage(o, s?.name));
      showToast(`PO-${o.id} saved.`); renderSupplierOrders();
    } });
  const draw = () => {
    m.form.querySelector('#po-lines').innerHTML = lines.map((l, i) => `<div style="display:grid; grid-template-columns:1fr 80px 100px auto; gap:6px; align-items:center; padding:4px 0; font-size:13.5px;">
      <span>${escapeHtml(l.name)}</span><input type="number" min="0" step="0.5" value="${l.quantity}" data-po-q="${i}" aria-label="Quantity">
      <input type="number" min="0" step="1" value="${l.unit_cost}" data-po-c="${i}" aria-label="Buying price"><button type="button" class="icon-btn" data-po-x="${i}" aria-label="Remove">&times;</button></div>`).join('')
      || '<p style="color:var(--muted); font-size:13px;">No items yet.</p>';
  };
  const add = (p, qty) => { if (!lines.some(l => l.product_id === p.id)) lines.push({ product_id: p.id, name: p.name, quantity: qty || 1, unit_cost: Number(p.cost_price) || 0 }); draw(); };
  productPicker(m.form, (p) => add(p), { needStock: false });
  m.form.querySelector('#po-lines').addEventListener('input', (e) => {
    if (e.target.dataset.poQ) lines[e.target.dataset.poQ].quantity = Number(e.target.value);
    if (e.target.dataset.poC) lines[e.target.dataset.poC].unit_cost = Number(e.target.value);
  });
  m.form.querySelector('#po-lines').addEventListener('click', (e) => { const x = e.target.closest('[data-po-x]'); if (x) { lines.splice(Number(x.dataset.poX), 1); draw(); } });
  m.form.querySelector('#po-fill').addEventListener('click', async () => {
    try {
      const sug = await api(`/business?resource=report&type=reorder${window.sellingBranchId ? `&branch_id=${sellingBranchId()}` : ''}`);
      sug.forEach(s => { const p = allProducts.find(x => x.id === s.product_id); if (p) add(p, Math.ceil(Number(s.suggested_qty) || 1)); });
      showToast(sug.length ? `${sug.length} item${sug.length === 1 ? '' : 's'} added from the reorder list.` : 'Nothing needs reordering right now.');
    } catch (err) { showToast(err.message, 'error'); }
  });
  draw();
}
document.getElementById('page-supplierorders')?.addEventListener('click', async (e) => {
  const wa = e.target.closest('[data-po-wa]'), rc = e.target.closest('[data-po-recv]'), cx = e.target.closest('[data-po-cancel]');
  const o = poCache.find(x => x.id === Number(wa?.dataset.poWa || rc?.dataset.poRecv || cx?.dataset.poCancel));
  if (!o) return;
  if (wa) openWhatsApp(o.suppliers?.phone || '', poMessage(o, o.suppliers?.name));
  if (cx && confirm(`Cancel PO-${o.id}?`)) {
    try { await api(`/business?resource=supplier-orders&id=${o.id}`, { method: 'PUT', body: JSON.stringify({ status: 'cancelled' }) }); renderSupplierOrders(); } catch (err) { showToast(err.message, 'error'); }
  }
  if (rc) {
    const items = o.items.filter(i => i.product_id);
    openModal({ title: `PO-${o.id} arrived`, submitLabel: 'Add to stock', wide: true,
      body: `<p style="font-size:13.5px; color:var(--muted); margin:-4px 0 10px;">Change the numbers to what actually came and what it cost.</p>
        ${items.map((i, n) => `<div style="display:grid; grid-template-columns:1fr 90px 110px; gap:6px; align-items:center; padding:4px 0; font-size:13.5px;"><span>${escapeHtml(i.name)}</span>
          <input name="q${n}" type="number" min="0" step="0.5" value="${Number(i.quantity)}" aria-label="Quantity received"><input name="c${n}" type="number" min="0" step="1" value="${Number(i.unit_cost) || 0}" aria-label="Buying price"></div>`).join('')}
        <div class="field-row" style="margin-top:10px;"><div class="field"><label>Paid now (KSh)</label><input name="paid" type="number" min="0" step="1" value="0"></div>
          <div class="field"><label>Paid with</label>${methodSelect()}</div></div>
        <div class="field"><label>Supplier's invoice number (optional)</label><input name="ref" maxlength="80"></div>`,
      onSubmit: async (form) => {
        const got = items.map((i, n) => ({ product_id: i.product_id, quantity: form.elements[`q${n}`].value, unit_cost: form.elements[`c${n}`].value })).filter(i => Number(i.quantity) > 0);
        await api(`/business?resource=supplier-orders&id=${o.id}&action=receive`, { method: 'POST', body: JSON.stringify({ items: got, amount_paid: form.elements.paid.value, method: form.elements.method.value, invoice_ref: form.elements.ref.value }) });
        showToast(`PO-${o.id} received — stock added.`); allProducts = []; renderSupplierOrders();
      } });
  }
});

/* ═══════════ M-Pesa statement check ═══════════ */
// Statement times are Kenya time; turn "26/11/2026 14:05:00" or "2026-11-26 14:05:00" into an exact moment.
function keTime(dateStr, timeStr) {
  let d = String(dateStr || '').trim(), t = String(timeStr || '00:00:00').trim();
  let y, mo, da;
  let m = d.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) [, y, mo, da] = m; else if ((m = d.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/))) { [, da, mo, y] = m; if (y.length === 2) y = '20' + y; } else return null;
  const tm = t.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AP]M)?/i);
  let h = tm ? Number(tm[1]) : 0; const mi = tm ? Number(tm[2]) : 0, s = tm && tm[3] ? Number(tm[3]) : 0;
  if (tm && tm[4]) { const pm = /p/i.test(tm[4]); if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; }
  const iso = `${y}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${String(s).padStart(2, '0')}+03:00`;
  return Number.isNaN(new Date(iso).getTime()) ? null : new Date(iso).toISOString();
}
function csvRows(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const amountOf = (v) => Number(String(v || '').replace(/[^0-9.\-]/g, '')) || 0;
function parseMpesa(text) {
  const out = [];
  // 1. Statement exported as CSV (M-Pesa business portal / app): Receipt No., Completion Time, Details, Transaction Status, Paid In …
  const rows = csvRows(text);
  const h = rows.findIndex(r => r.some(c => /receipt/i.test(c)) && r.some(c => /paid\s*in/i.test(c)));
  if (h >= 0) {
    const head = rows[h].map(c => c.trim().toLowerCase());
    const col = (re) => head.findIndex(c => re.test(c));
    const cRef = col(/receipt/), cTime = col(/completion|date|time/), cIn = col(/paid\s*in/), cStatus = col(/status/), cDet = col(/details|other party|name/);
    rows.slice(h + 1).forEach(r => {
      const amt = amountOf(r[cIn]);
      if (!(amt > 0) || (cStatus >= 0 && r[cStatus] && !/complete/i.test(r[cStatus]))) return;
      const [d, t] = String(r[cTime] || '').trim().split(/\s+/);
      const at = keTime(d, t);
      if (at) out.push({ ref: (r[cRef] || '').trim(), at, amount: amt, name: (r[cDet] || '').trim().slice(0, 80) });
    });
    return out;
  }
  // 2. M-Pesa SMS messages pasted from the shop phone ("… Confirmed. Ksh1,500.00 received from JOHN …").
  const re = /\b([A-Z0-9]{10})\b\s+Confirmed\.?([\s\S]*?)(?=\b[A-Z0-9]{10}\b\s+Confirmed|$)/g;
  let m;
  while ((m = re.exec(text))) {
    const body = m[2];
    if (!/received/i.test(body)) continue;
    const amt = body.match(/Ksh\s?([\d,]+(?:\.\d{1,2})?)/i);
    const when = body.match(/on\s+(\d{1,2}\/\d{1,2}\/\d{2,4})\s+at\s+(\d{1,2}:\d{2}\s*[AP]M)/i);
    const who = body.match(/from\s+(.+?)(?:\s+\d[\d*]{5,}|\s+on\s+\d)/i);
    const at = when && keTime(when[1], when[2]);
    if (amt && at) out.push({ ref: m[1], at, amount: amountOf(amt[1]), name: who ? who[1].trim().slice(0, 80) : '' });
  }
  return out;
}
function renderMpesaCheck() {
  const page = document.getElementById('page-mpesa');
  page.innerHTML = `${pageHead('M-Pesa check', 'Compare the M-Pesa statement with the sales recorded here')}
    <div class="card" style="margin-bottom:20px;">
      <p style="font-size:13.5px; margin-bottom:10px;">Either <b>upload the statement</b> (CSV file from the M-Pesa business portal or M-Pesa app → Statements),
        or <b>paste the M-Pesa SMS messages</b> from the shop phone. Only money received is checked.</p>
      <div class="field"><label>Statement file (.csv)</label><input type="file" id="mp-file" accept=".csv,text/csv"></div>
      <div class="field"><label>…or paste M-Pesa messages</label><textarea id="mp-text" rows="5" placeholder="QKX1ABC2DE Confirmed. Ksh1,500.00 received from JOHN DOE 0712345678 on 26/11/26 at 2:15 PM …"></textarea></div>
      <button class="btn btn-primary" style="width:auto;" id="mp-run">Check</button></div>
    <div id="mp-result"></div>`;
  document.getElementById('mp-run').addEventListener('click', async () => {
    const file = document.getElementById('mp-file').files[0];
    const text = file ? await file.text() : document.getElementById('mp-text').value;
    const rows = parseMpesa(text);
    if (!rows.length) return showToast('No money-received lines found. Check it is the M-Pesa statement or M-Pesa messages.', 'error');
    let r;
    try { r = await api('/business?resource=mpesa-check', { method: 'POST', body: JSON.stringify({ rows, branch_id: window.sellingBranchId ? sellingBranchId() : undefined }) }); }
    catch (err) { return showToast(err.message, 'error'); }
    const t = r.totals;
    const when = (iso) => new Date(iso).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Nairobi' });
    const table = (rowsHtml, empty) => rowsHtml.length ? `<table style="width:100%; font-size:13px; border-collapse:collapse;">${rowsHtml.join('')}</table>` : `<p style="color:var(--muted); font-size:13.5px;">${empty}</p>`;
    document.getElementById('mp-result').innerHTML = `
      <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:12px; margin-bottom:16px;">
        <div class="card"><div style="font-size:12px; color:var(--muted);">On the statement (${niceDate(r.from)} – ${niceDate(r.to)})</div><b style="font-size:20px;">${money(t.statement)}</b></div>
        <div class="card"><div style="font-size:12px; color:var(--muted);">Matched with a sale</div><b style="font-size:20px; color:var(--success);">${money(t.matched)}</b></div>
        <div class="card"><div style="font-size:12px; color:var(--muted);">Money in, no sale recorded</div><b style="font-size:20px; color:var(--danger);">${money(t.not_recorded)}</b></div>
        <div class="card"><div style="font-size:12px; color:var(--muted);">Marked M-Pesa here, not on statement</div><b style="font-size:20px; color:var(--danger);">${money(t.not_received)}</b></div></div>
      <div class="card" style="margin-bottom:16px;"><h3 style="font-size:15px; margin-bottom:6px; color:var(--danger);">Money received but no sale recorded (${r.not_recorded.length})</h3>
        <p style="font-size:12.5px; color:var(--muted); margin-bottom:8px;">Goods may have left without a sale being logged — or it was a customer paying their balance that was not recorded.</p>
        ${table(r.not_recorded.map(s => `<tr style="border-bottom:1px solid var(--line);"><td>${when(s.at)}</td><td>${escapeHtml(s.ref || '')}</td><td>${escapeHtml(s.name || '')}</td><td style="text-align:right;"><b>${money(s.amount)}</b></td></tr>`), 'None — every payment has a sale. 👍')}</div>
      <div class="card" style="margin-bottom:16px;"><h3 style="font-size:15px; margin-bottom:6px; color:var(--danger);">Sales marked M-Pesa that are not on the statement (${r.not_received.length})</h3>
        <p style="font-size:12.5px; color:var(--muted); margin-bottom:8px;">Check these were really paid — or they were paid to another number.</p>
        ${table(r.not_received.map(x => `<tr style="border-bottom:1px solid var(--line);"><td>${when(x.at)}</td><td>${escapeHtml(x.source)} ${escapeHtml(x.ref)}</td><td>${escapeHtml(x.who || '')}</td><td style="text-align:right;"><b>${money(x.amount)}</b></td></tr>`), 'None.')}</div>
      <details class="card"><summary style="cursor:pointer; font-weight:600;">Matched (${r.matched.length})</summary>
        ${table(r.matched.map(x => `<tr style="border-bottom:1px solid var(--line);"><td>${when(x.statement.at)}</td><td>${escapeHtml(x.statement.ref || '')} → ${escapeHtml(x.recorded.ref)}</td><td>${escapeHtml(x.how)}</td><td style="text-align:right;">${money(x.statement.amount)}</td></tr>`), 'None.')}</details>`;
  });
}

/* ═══════════ Worker log ═══════════ */
let workersCache = [];
async function renderWorkers() {
  const page = document.getElementById('page-workers');
  page.innerHTML = `${pageHead('Workers', 'Days worked, pay and advances — no arguments on pay day',
      '<button class="btn btn-primary" style="background:var(--gold-deep); width:auto;" id="wk-new">+ Add worker</button>')}<div id="wk-list"><p style="color:var(--muted)">Loading…</p></div>`;
  document.getElementById('wk-new').addEventListener('click', () => openModal({ title: 'Add worker', submitLabel: 'Save',
    body: `<div class="field"><label>Name</label><input name="name" maxlength="80" required></div>
      <div class="field-row"><div class="field"><label>Phone</label><input name="phone" maxlength="20"></div>
      <div class="field"><label>Pay per day (KSh)</label><input name="rate" type="number" min="0" step="10" required></div></div>`,
    onSubmit: async (f) => { await api('/business?resource=workers&part=worker', { method: 'POST', body: JSON.stringify({ name: f.elements.name.value, phone: f.elements.phone.value, daily_rate: f.elements.rate.value }) }); renderWorkers(); } }));
  try { workersCache = await api('/business?resource=workers'); } catch (err) { return showToast(err.message, 'error'); }
  document.getElementById('wk-list').innerHTML = workersCache.length ? workersCache.filter(w => w.is_active).map(w => `<div class="card" style="margin-bottom:14px;">
    <div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap;">
      <div><b style="font-size:16px;">${escapeHtml(w.name)}</b> <span style="color:var(--muted); font-size:12.5px;">${money(w.daily_rate)} a day${w.phone ? ' · ' + escapeHtml(w.phone) : ''}</span>
        <div style="font-size:13.5px; margin-top:4px;">${fmtQty(w.days)} days worked · earned ${money(w.earned)} · advances ${money(w.advances)} · paid ${money(w.paid)}</div></div>
      <div style="text-align:right;"><div style="font-size:12px; color:var(--muted);">${w.owed >= 0 ? 'Still to pay' : 'Paid ahead'}</div><b style="font-family:'Fraunces',serif; font-size:22px; color:${w.owed > 0 ? 'var(--danger)' : 'var(--success)'};">${money(Math.abs(w.owed))}</b></div></div>
    <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
      <button class="btn btn-primary btn-sm" style="width:auto;" data-wk="work" data-id="${Number(w.id)}">Days worked</button>
      <button class="btn btn-ghost btn-sm" style="width:auto;" data-wk="advance" data-id="${Number(w.id)}">Advance</button>
      <button class="btn btn-ghost btn-sm" style="width:auto;" data-wk="pay" data-id="${Number(w.id)}">Pay</button>
      <button class="btn btn-ghost btn-sm" style="width:auto;" data-wk="history" data-id="${Number(w.id)}">History</button></div></div>`).join('')
    : '<div class="card"><p style="color:var(--muted); font-size:14px;">No workers yet. Add your employee to keep track of days, pay and advances.</p></div>';
}
document.getElementById('page-workers')?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-wk]');
  if (!b) return;
  const w = workersCache.find(x => x.id === Number(b.dataset.id));
  const kind = b.dataset.wk;
  if (kind === 'history') {
    const word = { work: 'Worked', advance: 'Advance', pay: 'Paid' };
    return openModal({ title: `${w.name} — history`, body: rowsOrEmpty(w.entries.map(x => `<div style="display:flex; justify-content:space-between; gap:8px; font-size:13.5px; padding:6px 0; border-bottom:1px solid var(--line);">
      <span>${niceDate(x.entry_date)} · ${word[x.kind]}${x.kind === 'work' ? ` ${fmtQty(x.days)} day${Number(x.days) === 1 ? '' : 's'}` : ` (${escapeHtml(x.method || '')})`}${x.note ? ` — ${escapeHtml(x.note)}` : ''}</span>
      <span><b>${money(x.amount)}</b>${isOwner() ? ` <button class="icon-btn" data-wk-del="${Number(x.id)}" aria-label="Delete">&times;</button>` : ''}</span></div>`), 'Nothing recorded yet.') });
  }
  openModal({ title: `${w.name} — ${kind === 'work' ? 'days worked' : kind === 'advance' ? 'advance' : 'pay'}`, submitLabel: 'Save',
    body: kind === 'work'
      ? `<div class="field-row"><div class="field"><label>Days</label><input name="days" type="number" min="0.5" max="31" step="0.5" value="1" required></div>
          <div class="field"><label>Date (last day)</label><input name="date" type="date" value="${todayKE()}" max="${todayKE()}"></div></div>
         <p style="font-size:13px; color:var(--muted);">At ${money(w.daily_rate)} a day.</p>`
      : `<div class="field-row"><div class="field"><label>Amount (KSh)</label><input name="amount" type="number" min="1" step="1" required value="${kind === 'pay' && w.owed > 0 ? Math.round(w.owed) : ''}"></div>
          <div class="field"><label>Paid with</label>${methodSelect()}</div></div>
         <div class="field"><label>Date</label><input name="date" type="date" value="${todayKE()}" max="${todayKE()}"></div>
         <p style="font-size:13px; color:var(--muted);">Also recorded as a wages expense, so the cash-up and profit include it.</p>`
      + `<div class="field"><label>Note (optional)</label><input name="note" maxlength="200"></div>`,
    onSubmit: async (f) => {
      await api('/business?resource=workers&part=entry', { method: 'POST', body: JSON.stringify({ worker_id: w.id, kind, days: f.elements.days?.value, amount: f.elements.amount?.value,
        method: f.elements.method?.value, date: f.elements.date.value, note: f.elements.note.value, branch_id: window.sellingBranchId ? sellingBranchId() : undefined }) });
      showToast('Saved.'); renderWorkers();
    } });
});
document.addEventListener('click', async (e) => {
  const d = e.target.closest('[data-wk-del]');
  if (!d || !confirm('Delete this entry? A payment\'s wages expense is deleted too.')) return;
  try { await api(`/business?resource=workers&part=entry&id=${Number(d.dataset.wkDel)}`, { method: 'DELETE' }); d.closest('.modal-backdrop')?.remove(); renderWorkers(); } catch (err) { showToast(err.message, 'error'); }
});

/* ═══════════ Activity log ═══════════ */
const ACTIONS = {
  discount_given: (d) => `gave a discount of ${money(d.discount)} on sale ${d.order}`,
  price_changed: (d) => `changed the price of ${d.name}: ${Object.entries(d).filter(([k]) => k !== 'name').map(([k, v]) => `${k.replace('_', ' ')} ${money(v.from)} → ${money(v.to)}`).join(', ')}`,
  stock_adjusted: (d) => `changed stock${d.name ? ` of ${d.name}` : ''} from ${fmtQty(d.from)} to ${fmtQty(d.to)} (${d.reason || ''}${d.note ? ': ' + d.note : ''})`,
  sale_cancelled: (d) => `undid sale ${d.order} (${money(d.total)}) — "${d.reason}"`,
  items_returned: (d) => `took back ${d.items} from sale ${d.order} (${money(d.amount)}${Number(d.refunded) > 0 ? `, gave back ${money(d.refunded)} by ${d.method}` : ''}) — "${d.reason}"`,
  bulk_price_change: (d) => `changed ${d.count} ${d.field === 'trade_price' ? 'trade ' : ''}prices by ${d.mode === 'percent' ? d.value + '%' : money(d.value)}`,
  stock_take_applied: (d) => `finished a stock take: ${d.changed} products fixed, difference ${money(d.value_difference)}`,
  deposit_refunded: (d) => `gave back ${money(d.amount)} of a deposit (${d.method})`,
  offcut_made: (d) => `made an offcut of ${fmtQty(d.length)} priced ${money(d.price)}`,
  worker_advance: (d) => `gave ${d.name} an advance of ${money(d.amount)}`, worker_pay: (d) => `paid ${d.name} ${money(d.amount)}`,
  worker_entry_deleted: (d) => `deleted a worker ${d.kind} entry of ${money(d.amount)}`,
  expense_deleted: (d) => `deleted a ${d.category} expense of ${money(d.amount)} (${niceDate(d.spent_on)})`,
  staff_added: (d) => `added staff account "${d.username}" (${d.role})`,
  staff_changed: (d) => `changed staff account "${d.username}"${d.is_active === false ? ' — access removed' : ''}${d.role ? ` — role ${d.role}` : ''}${d.password_reset ? ' — password reset' : ''}`,
  product_removed: () => 'removed a product', backup_downloaded: () => 'downloaded a backup',
};
async function renderActivity(filter = '') {
  const page = document.getElementById('page-activity');
  page.innerHTML = `${pageHead('Activity log', 'Who changed prices, stock, sales and money — newest first')}
    <div class="filter-pills" style="margin-bottom:14px;">${[['', 'All'], ['discount_given', 'Discounts'], ['price_changed', 'Prices'], ['stock_adjusted', 'Stock'], ['sale_cancelled', 'Undone sales'], ['items_returned', 'Returns'], ['expense_deleted', 'Deleted expenses']]
      .map(([k, l]) => `<button class="pill ${filter === k ? 'active' : ''}" data-act="${k}">${l}</button>`).join('')}</div><div class="card" id="act-list">Loading…</div>`;
  page.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => renderActivity(b.dataset.act)));
  let rows;
  try { rows = await api(`/business?resource=activity${filter ? `&action=${filter}` : ''}`); } catch (err) { return showToast(err.message, 'error'); }
  document.getElementById('act-list').innerHTML = rowsOrEmpty(rows.map(a => `<div style="padding:8px 0; border-bottom:1px solid var(--line); font-size:13.5px;">
    <span style="color:var(--muted); font-size:12px;">${new Date(a.at).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' })}</span><br>
    <b>${escapeHtml(a.admin_name || 'Someone')}</b> ${escapeHtml(ACTIONS[a.action] ? ACTIONS[a.action](a.details || {}) : a.action.replace(/_/g, ' '))}</div>`), 'Nothing recorded yet.');
}

/* ═══════════ Bulk price change (Products page) ═══════════ */
async function openBulkPrice() {
  await ensureProducts();
  const cats = [...new Set(allProducts.filter(p => p.is_active !== false && !p.parent_product_id).map(p => p.category))];
  const m = openModal({ title: 'Change many prices', submitLabel: 'Apply new prices', wide: true,
    body: `<div class="field"><label>Which products?</label>${cats.map(c => `<label style="display:flex; gap:8px; font-size:14px;"><input type="checkbox" name="cat" value="${escapeHtml(c)}"> ${escapeHtml(c)}</label>`).join('')}</div>
      <div class="field"><label>…and only names containing (optional)</label><input name="q" placeholder="e.g. foam"></div>
      <div class="field-row"><div class="field"><label>Change by</label><input name="value" type="number" step="0.5" placeholder="8 = up 8%, -5 = down 5%" required></div>
        <div class="field"><label>In</label><select name="mode"><option value="percent">Percent (%)</option><option value="amount">Shillings</option></select></div></div>
      <div class="field-row"><div class="field"><label>Round to</label><select name="round"><option value="1">Exact</option><option value="5">5</option><option value="10" selected>10</option><option value="50">50</option><option value="100">100</option></select></div>
        <div class="field"><label>Which price</label><select name="field"><option value="price">Normal price</option><option value="trade_price">Trade price</option></select></div></div>
      <button type="button" class="btn btn-ghost" style="width:auto;" id="bp-preview">Preview</button><div id="bp-list" style="margin-top:10px; max-height:280px; overflow:auto;"></div>`,
    onSubmit: async (form) => {
      const body = payload(form);
      if (!body.product_ids.length) throw new Error('Choose a department.');
      if (!confirm(`Change ${body.product_ids.length} product price${body.product_ids.length === 1 ? '' : 's'} now?`)) return true;
      const r = await api('/business?resource=bulk-price', { method: 'POST', body: JSON.stringify(body) });
      showToast(`${r.changed} price${r.changed === 1 ? '' : 's'} changed.`); allProducts = [];
      if (window.loadProducts) loadProducts();
    } });
  const payload = (form) => {
    const chosen = [...form.querySelectorAll('input[name=cat]:checked')].map(i => i.value);
    const q = form.elements.q.value.trim().toLowerCase();
    return { product_ids: allProducts.filter(p => p.is_active !== false && !p.parent_product_id && chosen.includes(p.category) && (!q || p.name.toLowerCase().includes(q))).map(p => p.id),
      value: Number(form.elements.value.value), mode: form.elements.mode.value, round: Number(form.elements.round.value), field: form.elements.field.value };
  };
  m.wrap.querySelector('#bp-preview').addEventListener('click', async () => {
    const body = payload(m.form);
    if (!body.product_ids.length) return showToast('Choose a department.', 'error');
    try {
      const r = await api('/business?resource=bulk-price', { method: 'POST', body: JSON.stringify({ ...body, preview: true }) });
      m.wrap.querySelector('#bp-list').innerHTML = r.changes.length ? `<table style="width:100%; font-size:13px;">${r.changes.map(c => `<tr><td>${escapeHtml(c.name)}</td><td style="text-align:right; color:var(--muted)">${money(c.old)}</td><td style="text-align:right"><b>${money(c.new)}</b></td></tr>`).join('')}</table>`
        : '<p style="color:var(--muted)">No price would change.</p>';
    } catch (err) { showToast(err.message, 'error'); }
  });
}

/* ═══════════ Monthly target (dashboard) ═══════════ */
async function drawTarget() {
  if (!isBackOffice()) return;
  const dash = document.getElementById('page-dashboard');
  if (!dash) return;
  let t;
  try { t = await api('/business?resource=target'); } catch (_) { return; }
  const slot = document.getElementById('dash-target');
  if (!slot) return;
  const s = Number(t.target?.sales_target) || 0, p = Number(t.target?.profit_target) || 0;
  const bar = (have, goal, label) => {
    const pct = goal ? Math.min(100, Math.round(100 * have / goal)) : 0, left = Math.max(0, goal - have);
    return `<div style="margin-top:10px;"><div style="display:flex; justify-content:space-between; font-size:13.5px;"><span>${label}: <b>${money(have)}</b> of ${money(goal)}</span><b>${pct}%</b></div>
      <div style="height:8px; background:var(--line); border-radius:9px; margin-top:4px;"><div style="height:8px; border-radius:9px; width:${pct}%; background:${pct >= 100 ? 'var(--success)' : 'var(--gold-deep)'};"></div></div>
      ${left > 0 && t.days_left ? `<div style="font-size:12.5px; color:var(--muted); margin-top:3px;">Needs about ${money(left / t.days_left)} a day for the ${t.days_left} day${t.days_left === 1 ? '' : 's'} left.</div>` : pct >= 100 ? '<div style="font-size:12.5px; color:var(--success); margin-top:3px;">Target reached! 🎉</div>' : ''}</div>`;
  };
  slot.innerHTML = `<div class="card" id="target-card" style="margin-bottom:20px;"><div style="display:flex; justify-content:space-between; gap:10px; align-items:center;">
      <h3 style="font-size:16px;">This month's target</h3>${isOwner() ? '<button class="btn btn-ghost btn-sm" style="width:auto;" id="target-set">Set target</button>' : ''}</div>
      ${s || p ? `${s ? bar(t.sales, s, 'Sales') : ''}${p ? bar(t.profit, p, 'Profit after expenses') : ''}` : `<p style="font-size:13.5px; color:var(--muted); margin-top:6px;">No target set for this month yet.${isOwner() ? ' Set one to see progress every day.' : ''}</p>`}</div>`;
  document.getElementById('target-set')?.addEventListener('click', () => openModal({ title: 'Target for this month', submitLabel: 'Save',
    body: `<div class="field-row"><div class="field"><label>Sales (KSh)</label><input name="s" type="number" min="0" step="1000" value="${s || ''}"></div>
      <div class="field"><label>Profit after expenses (KSh)</label><input name="p" type="number" min="0" step="1000" value="${p || ''}"></div></div>`,
    onSubmit: async (f) => { await api('/business?resource=target', { method: 'PUT', body: JSON.stringify({ sales_target: f.elements.s.value, profit_target: f.elements.p.value }) }); drawTarget(); } }));
}
const _loadDashboardPack = window.loadDashboard || loadDashboard;
window.loadDashboard = loadDashboard = async function () { const r = await _loadDashboardPack.apply(this, arguments); drawTarget(); return r; };

/* ═══════════ Backups (owner, on the Staff page) ═══════════ */
const _afterStaffRenderPack = window.afterStaffRender;
window.afterStaffRender = async function () {
  if (_afterStaffRenderPack) await _afterStaffRenderPack();
  if (!isOwner()) return;
  let files = [];
  try { files = await api('/business?resource=backup&list=1'); } catch (_) { /* optional */ }
  document.getElementById('backup-card')?.remove();
  document.getElementById('page-staff').insertAdjacentHTML('beforeend', `<div class="card" id="backup-card" style="margin-top:20px;">
    <h3 style="font-size:16px; margin-bottom:6px;">Backups</h3>
    <p style="font-size:13px; color:var(--muted); margin-bottom:10px;">A full copy of your shop's records is saved every night (last 30 days kept). Download one now and keep it on your phone or email it to yourself.</p>
    <button class="btn btn-primary" style="width:auto;" id="backup-now">Download backup now</button>
    <p style="font-size:12.5px; color:var(--muted); margin-top:10px;">${files.length ? `Nightly copies: ${files.slice(0, 7).map(f => escapeHtml(f.name.replace('.json', ''))).join(', ')}${files.length > 7 ? '…' : ''}` : 'Nightly copies start after the first night (needs CRON_SECRET set in Vercel).'}</p></div>`);
  document.getElementById('backup-now').addEventListener('click', async () => {
    try {
      const token = localStorage.getItem('baraka_token');
      const r = await fetch('/api/business?resource=backup', { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) throw new Error('Could not make the backup.');
      const blob = await r.blob();
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `baraka-backup-${todayKE()}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      showToast('Backup downloaded.');
    } catch (err) { showToast(err.message, 'error'); }
  });
};

/* ═══════════ Buttons on existing pages ═══════════ */
function addPackButtons() {
  const pricesHead = document.getElementById('price-list-btn')?.parentElement;
  if (pricesHead && !document.getElementById('bulk-price-btn')) {
    pricesHead.insertAdjacentHTML('afterbegin', `<button class="btn btn-ghost" id="bulk-price-btn" data-roles="owner,manager" style="width:auto;">Change prices</button>`);
    document.getElementById('bulk-price-btn').addEventListener('click', openBulkPrice);
    if (!isBackOffice()) document.getElementById('bulk-price-btn').style.display = 'none';
  }
}
addPackButtons();

/* ═══════════ Routing ═══════════ */
const _onPageOpenPack = window.onPageOpen;
window.onPageOpen = function (page) {
  const back = ['offcuts', 'supplierorders', 'mpesa', 'workers'];
  if ((back.includes(page) && !isBackOffice()) || (page === 'activity' && !isOwner())) { goToPage('dashboard'); return; }
  _onPageOpenPack(page);
  if (page === 'deposits') renderDeposits();
  if (page === 'stocktake') renderStockTake();
  if (page === 'offcuts') renderOffcuts();
  if (page === 'supplierorders') renderSupplierOrders();
  if (page === 'mpesa') renderMpesaCheck();
  if (page === 'workers') renderWorkers();
  if (page === 'activity') renderActivity();
  if (page === 'products') { addPackButtons(); if (!isBackOffice()) document.getElementById('bulk-price-btn')?.style.setProperty('display', 'none'); }
};

/* ═══════════ Till: choose an existing customer (or add one) ═══════════ */
// The "Customer details" box used to only add new customers. Now it searches the customers you
// already have by name or phone, shows what they owe and hold on deposit, and can add a new one.
function setPosCustomer(c) {
  document.getElementById('pos-selected-customer-id').value = c ? c.id : '';
  const t = document.getElementById('pos-customer-summary-text');
  t.textContent = c ? `${c.name}${c.phone ? ' · ' + c.phone : ''}` : 'No customer selected';
  t.style.color = c ? 'var(--charcoal)' : 'var(--muted)';
  const sel = document.getElementById('pos-customer');
  if (c && sel && document.getElementById('pos-payment').value === 'credit') {
    if (!sel.querySelector(`option[value="${c.id}"]`)) sel.insertAdjacentHTML('beforeend', `<option value="${c.id}">${escapeHtml(c.name)}</option>`);
    sel.value = String(c.id);
  }
  renderPosCart();
}
async function openCustomerPicker() {
  await ensureCustomers();
  const m = openModal({ title: 'Customer for this sale',
    body: `<div class="field"><input name="q" placeholder="Search name or phone…" autocomplete="off"></div>
      <button type="button" class="btn btn-ghost" style="width:100%; margin-bottom:10px;" id="cp-new">+ Add a new customer</button>
      <div id="cp-list" style="max-height:340px; overflow:auto;"></div>
      ${document.getElementById('pos-selected-customer-id').value ? '<button type="button" class="btn btn-ghost btn-sm" style="width:auto; margin-top:10px; color:var(--danger);" id="cp-clear">No customer (walk-in)</button>' : ''}` });
  const draw = () => {
    const q = m.form.elements.q.value.trim().toLowerCase(), digits = q.replace(/\D/g, '');
    const list = (allCustomers || []).filter(c => !q || c.name.toLowerCase().includes(q) || (digits.length >= 3 && String(c.phone || '').replace(/\D/g, '').includes(digits))).slice(0, 40);
    m.form.querySelector('#cp-list').innerHTML = list.length ? list.map(c => `<div data-cp="${Number(c.id)}" style="display:flex; justify-content:space-between; gap:8px; padding:10px 8px; border-bottom:1px solid var(--line); cursor:pointer;">
      <span><b>${escapeHtml(c.name)}</b>${c.customer_type === 'trade' ? ' ' + badge('Trade', 'success') : ''}<br><span style="color:var(--muted); font-size:12.5px;">${escapeHtml(c.phone || 'no phone')}</span></span>
      <span style="font-size:12.5px; text-align:right;">${Number(c.balance) > 0 ? `<span style="color:var(--danger);">owes ${money(c.balance)}</span>` : ''}${depositCache.get(String(c.id)) > 0 ? `<br><span style="color:var(--success);">deposit ${money(depositCache.get(String(c.id)))}</span>` : ''}</span></div>`).join('')
      : `<p style="color:var(--muted); font-size:14px; padding:8px;">No customer matches "${escapeHtml(q)}". Tap "+ Add a new customer".</p>`;
  };
  m.form.elements.q.addEventListener('input', draw);
  m.form.querySelector('#cp-list').addEventListener('click', (e) => {
    const row = e.target.closest('[data-cp]');
    if (!row) return;
    setPosCustomer(allCustomers.find(c => c.id === Number(row.dataset.cp)));
    m.close();
  });
  m.form.querySelector('#cp-new').addEventListener('click', () => {
    const typed = m.form.elements.q.value.trim();
    m.close();
    openAddCustomer(true);
    if (typed && !/^\+?\d[\d\s]+$/.test(typed)) document.getElementById('customer-name').value = typed;
    else if (typed) document.getElementById('customer-phone').value = typed;
  });
  m.form.querySelector('#cp-clear')?.addEventListener('click', () => { setPosCustomer(null); m.close(); });
  draw();
  m.form.elements.q.focus();
  // Deposits held, so they show in the list.
  api('/business?resource=deposits').then(list => { list.forEach(d => depositCache.set(String(d.customer_id), Number(d.balance))); draw(); }).catch(() => {});
}
(function useCustomerPicker() {
  const box = document.getElementById('pos-customer-summary');
  if (!box) return;
  box.removeAttribute('onclick');
  box.onclick = openCustomerPicker;
  const plus = box.querySelector('span:last-child');
  if (plus) plus.textContent = '⌕';
  box.title = 'Choose a customer';
})();

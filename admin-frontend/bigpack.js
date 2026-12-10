/* Baraka admin — big pack screens: M-Pesa prompt at the till, referral codes, institutions & LPOs,
   fabric colours, furniture designs, job profit, staff performance, reorder by supplier,
   monthly report, tax (KRA) details, and reminders on the dashboard. Loaded last. */

const kes = (n) => money(Math.round(Number(n) || 0));
const firstName = (n) => String(n || '').trim().split(' ')[0] || '';

/* ═══════════ New menu pages ═══════════ */
(function addPages() {
  const nav = document.querySelector('.nav-item[data-page="activity"]');
  const pages = document.getElementById('page-activity')?.parentElement;
  if (!nav || !pages || document.querySelector('.nav-item[data-page="reorder"]')) return;
  const items = [
    ['reorder', 'owner,manager', 'Reorder', '<path d="M3 3h2l2 12h11l2-8H7"/><circle cx="9" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/>'],
    ['jobprofit', 'owner,manager', 'Job profit', '<path d="M4 19h16"/><path d="M7 15l4-4 3 3 5-6"/>'],
    ['institutions', 'owner,manager', 'Schools & institutions', '<path d="M3 10l9-6 9 6"/><path d="M5 10v9h14v-9"/><path d="M10 19v-5h4v5"/>'],
    ['staffperf', 'owner', 'Staff performance', '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 3-5 6-5s6 2 6 5"/><path d="M17 11l2 2 4-4"/>'],
  ];
  nav.insertAdjacentHTML('beforebegin', items.map(([page, roles, label, icon]) =>
    `<div class="nav-item" data-page="${page}" data-roles="${roles}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${icon}</svg>${label}</div>`).join(''));
  pages.insertAdjacentHTML('beforeend', items.map(([page]) => `<div class="page" id="page-${page}"></div>`).join(''));
  document.querySelectorAll('.nav-item[data-page="reorder"], .nav-item[data-page="jobprofit"], .nav-item[data-page="institutions"], .nav-item[data-page="staffperf"]')
    .forEach(n => n.addEventListener('click', () => goToPage(n.dataset.page)));
  if (typeof applyRole === 'function' && currentAdmin) applyRole();
})();
const _onPageOpenBig = window.onPageOpen;
window.onPageOpen = function (page) {
  _onPageOpenBig(page);
  if (['reorder', 'jobprofit', 'institutions'].includes(page) && !isBackOffice()) return goToPage('dashboard');
  if (page === 'staffperf' && currentAdmin?.role !== 'owner') return goToPage('dashboard');
  if (page === 'reorder') renderReorder();
  if (page === 'jobprofit') renderJobProfit();
  if (page === 'institutions') renderInstitutions();
  if (page === 'staffperf') renderStaffPerf();
  if (page === 'staff') setTimeout(drawTaxCard, 300);
  if (page === 'website') setTimeout(drawDesigns, 300);
};

/* ═══════════ Till: M-Pesa prompt, referral code, LPO ═══════════ */
(function tillExtras() {
  const ref = document.getElementById('pos-mpesa-ref');
  if (ref && !document.getElementById('stk-btn')) {
    ref.closest('.field').insertAdjacentHTML('afterbegin', `<button type="button" class="btn btn-primary btn-sm" style="width:auto; margin-bottom:8px;" id="stk-btn">📲 Send M-Pesa prompt to the customer's phone</button><div id="stk-note" style="font-size:13px; margin-bottom:6px;"></div>`);
  }
  const sum = document.getElementById('till-usual') || document.getElementById('pos-customer-summary');
  if (sum && !document.getElementById('pos-lpo')) {
    sum.insertAdjacentHTML('afterend', `<div id="pos-extra-fields" style="margin-top:10px; display:grid; gap:8px;">
      <input id="pos-referral" maxlength="12" placeholder="Friend's referral code (optional)" autocomplete="off" style="padding:9px 10px; border:1px solid var(--line); border-radius:8px; font:inherit; text-transform:uppercase;">
      <input id="pos-lpo" maxlength="40" placeholder="LPO number (schools & institutions)" autocomplete="off" style="padding:9px 10px; border:1px solid var(--line); border-radius:8px; font:inherit; display:none;"></div>`);
  }
})();
// The LPO box shows for institutions; both values go with the next sale.
const _renderPosCartBig = window.renderPosCart || renderPosCart;
window.renderPosCart = renderPosCart = function () {
  _renderPosCartBig.apply(this, arguments);
  const c = window.posCustomer ? posCustomer() : null;
  const lpo = document.getElementById('pos-lpo');
  if (lpo) lpo.style.display = c?.customer_type === 'institution' || lpo.value ? 'block' : 'none';
  drawReferralChip(c);
};
const _apiBig = api;
api = async function (path, options = {}) {
  if (path === '/orders' && (options.method || '').toUpperCase() === 'POST' && typeof options.body === 'string') {
    try {
      const body = JSON.parse(options.body);
      const code = document.getElementById('pos-referral')?.value.trim();
      const lpo = document.getElementById('pos-lpo')?.value.trim();
      if (code && !body.referral_code) body.referral_code = code;
      if (lpo && !body.lpo_number) body.lpo_number = lpo;
      options = { ...options, body: JSON.stringify(body) };
      const result = await _apiBig(path, options);
      ['pos-referral', 'pos-lpo'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
      if (result?.referral?.awarded) showToast(`Referral reward: ${kes(result.referral.amount)} added as deposit${result.referral.buyer ? ' for both customers' : ' for the friend who sent them'}.`);
      else if (code && result?.referral && result.referral.reason !== 'off') showToast({ NO_CODE: 'That referral code was not found.', OWN_CODE: 'Customers cannot use their own code.', ALREADY: 'This customer already used a referral code.', NOT_NEW: 'Referral rewards are for new customers.' }[result.referral.reason] || 'No referral reward this time.', 'error');
      return result;
    } catch (err) { if (err instanceof SyntaxError) return _apiBig(path, options); throw err; }
  }
  return _apiBig(path, options);
};
window.api = api;

// Customer's own code, to share with friends.
const codeCache = new Map();
async function drawReferralChip(c) {
  const box = document.getElementById('till-usual');
  document.getElementById('ref-chip')?.remove();
  if (!c || !box) return;
  let settings = window.__refSettings;
  if (!settings) { try { settings = window.__refSettings = await api('/business?resource=referral'); } catch (_) { return; } }
  if (!settings.enabled) return;
  box.insertAdjacentHTML('beforeend', `<div id="ref-chip" style="font-size:12.5px; margin-top:6px;"><button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-share-code="${Number(c.id)}">🎁 Share ${escapeHtml(firstName(c.name))}'s referral code</button></div>`);
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-share-code]');
  if (!b) return;
  const c = (allCustomers || []).find(x => x.id === Number(b.dataset.shareCode));
  try {
    const { code } = codeCache.get(c.id) || await api('/business?resource=referral&customer_id=' + c.id, { method: 'POST', body: '{}' });
    codeCache.set(c.id, { code });
    const amt = window.__refSettings?.amount || 0;
    openWhatsApp(c.phone, `Habari ${firstName(c.name)}! Your Baraka West Mini Hardware code is *${code}*. When a friend buys with your code, you both get KSh ${amt} to spend at the shop. Kabarnet, along Referral Hospital Road.`);
  } catch (err) { showToast(err.message, 'error'); }
});

// M-Pesa prompt: the customer types their PIN on their own phone; the sale confirms itself when paid.
let stkTimer = null;
document.getElementById('stk-btn')?.addEventListener('click', async () => {
  const note = document.getElementById('stk-note');
  const total = window.dueNow ? dueNow() : (window.posCartTotal ? posCartTotal() : 0);
  if (!(total > 0)) return showToast('Add items to the sale first.', 'error');
  const c = window.posCustomer ? posCustomer() : null;
  const phone = prompt(`Customer's M-Pesa number (KSh ${Math.round(total).toLocaleString()}):`, c?.phone || '');
  if (!phone) return;
  let sent;
  try { sent = await api('/business?resource=mpesa', { method: 'POST', body: JSON.stringify({ phone, amount: Math.ceil(total), branch_id: window.sellingBranchId ? sellingBranchId() : undefined }) }); }
  catch (err) { note.innerHTML = `<span style="color:var(--danger);">${escapeHtml(err.message)}</span>`; return; }
  note.innerHTML = `⏳ Waiting for the customer to enter their M-Pesa PIN… (${kes(sent.amount)})`;
  clearInterval(stkTimer);
  const started = Date.now();
  stkTimer = setInterval(async () => {
    if (Date.now() - started > 120000) { clearInterval(stkTimer); note.innerHTML = '<span style="color:var(--danger);">No answer from M-Pesa after 2 minutes. Ask the customer, or send again.</span>'; return; }
    let s;
    try { s = await api(`/business?resource=mpesa&id=${sent.id}`, { noCache: true }); } catch (_) { return; }
    if (s.status === 'failed') { clearInterval(stkTimer); note.innerHTML = `<span style="color:var(--danger);">Not paid: ${escapeHtml(s.result || 'cancelled')}.</span>`; }
    if (s.status === 'paid') {
      clearInterval(stkTimer);
      document.getElementById('pos-mpesa-ref').value = s.receipt || '';
      note.innerHTML = `<b style="color:var(--success, #2e7d32);">✓ Paid ${kes(s.amount)} — ${escapeHtml(s.receipt || '')}. Confirming the sale…</b>`;
      document.getElementById('pos-payment').value = 'mpesa';
      submitPosOrder(true);
    }
  }, 3000);
});

/* ═══════════ Customers: institution type ═══════════ */
(function institutionType() {
  const sel = document.getElementById('customer-type');
  if (sel && !sel.querySelector('option[value="institution"]')) sel.insertAdjacentHTML('beforeend', '<option value="institution">School / hotel / church (LPO, term statements)</option>');
})();

/* ═══════════ Fabric colours (from the product form) ═══════════ */
(function colourButton() {
  const title = document.getElementById('product-modal-title');
  if (!title || document.getElementById('colours-btn')) return;
  title.insertAdjacentHTML('afterend', `<button type="button" class="btn btn-ghost btn-sm" style="width:auto; margin-left:auto; margin-right:8px; display:none;" id="colours-btn" data-roles="owner,manager">🎨 Colours</button>`);
})();
let colourProductId = null;
const _openEditProductBig = openEditProduct;
openEditProduct = function (id) {
  _openEditProductBig(id);
  colourProductId = id;
  const b = document.getElementById('colours-btn');
  if (b) b.style.display = isBackOffice() ? 'inline-flex' : 'none';
};
document.getElementById('add-product-btn')?.addEventListener('click', () => { colourProductId = null; const b = document.getElementById('colours-btn'); if (b) b.style.display = 'none'; });
document.getElementById('colours-btn')?.addEventListener('click', () => openColours(colourProductId));
async function openColours(productId) {
  const p = (allProducts || []).find(x => x.id === productId);
  let list = [];
  try { list = await api(`/business?resource=colours&product_id=${productId}`, { noCache: true }); } catch (err) { return showToast(err.message, 'error'); }
  const m = openModal({ title: `Colours — ${p?.name || ''}`, wide: true,
    body: `<p style="font-size:13px; color:var(--muted); margin:-4px 0 10px;">Each colour with its photo shows on the website. Untick "In stock" when a colour runs out.</p>
      <div id="col-list" style="display:grid; grid-template-columns:repeat(auto-fill,minmax(130px,1fr)); gap:10px; margin-bottom:14px;">
        ${list.map(c => `<div style="border:1px solid var(--line); border-radius:10px; overflow:hidden;">
          ${c.image_url ? `<img src="${escapeHtml(c.image_url)}" alt="" style="width:100%; aspect-ratio:1; object-fit:cover; display:block;">` : '<div style="aspect-ratio:1; background:var(--cream);"></div>'}
          <div style="padding:6px 8px; font-size:13px;"><b>${escapeHtml(c.name)}</b>
            <label style="display:flex; gap:6px; align-items:center; font-size:12px; text-transform:none; letter-spacing:0; color:inherit; margin:4px 0;"><input type="checkbox" data-col-stock="${c.id}" ${c.in_stock ? 'checked' : ''}> In stock</label>
            <button type="button" class="btn btn-ghost btn-sm" style="width:100%;" data-col-del="${c.id}">Remove</button></div></div>`).join('') || '<p style="color:var(--muted);">No colours yet.</p>'}
      </div>
      <div style="border-top:1px solid var(--line); padding-top:12px;"><b style="font-size:14px;">Add a colour</b>
        <div class="field-row" style="margin-top:8px;"><div class="field"><label>Name</label><input name="name" maxlength="60" placeholder="e.g. Emerald green"></div>
          <div class="field"><label>Photo</label><input name="photo" type="file" accept="image/*" capture="environment"></div></div>
        <button type="button" class="btn btn-primary" style="width:auto;" id="col-add">Add colour</button></div>` });
  m.form.addEventListener('change', async (e) => {
    const t = e.target.closest('[data-col-stock]');
    if (!t) return;
    try { await api(`/business?resource=colours&id=${t.dataset.colStock}`, { method: 'PUT', body: JSON.stringify({ in_stock: t.checked }) }); showToast(t.checked ? 'Back in stock.' : 'Marked out of stock.'); } catch (err) { showToast(err.message, 'error'); t.checked = !t.checked; }
  });
  m.form.addEventListener('click', async (e) => {
    const del = e.target.closest('[data-col-del]');
    if (del) {
      if (!confirm('Remove this colour?')) return;
      try { await api(`/business?resource=colours&id=${del.dataset.colDel}`, { method: 'DELETE' }); m.close?.(); document.querySelectorAll('.modal-backdrop.open').forEach(x => x.querySelector('#col-list') && x.remove()); openColours(productId); } catch (err) { showToast(err.message, 'error'); }
    }
    if (e.target.id === 'col-add') {
      const name = m.form.elements.name.value.trim();
      if (!name) return showToast('Give the colour a name.', 'error');
      const file = m.form.elements.photo.files[0];
      try {
        e.target.disabled = true; e.target.textContent = 'Saving…';
        await api('/business?resource=colours', { method: 'POST', body: JSON.stringify({ product_id: productId, name, image: file ? await shrinkPhoto(file) : undefined }) });
        showToast('Colour added — it is on the website.');
        m.close?.(); document.querySelectorAll('.modal-backdrop.open').forEach(x => x.querySelector('#col-list') && x.remove());
        openColours(productId);
      } catch (err) { showToast(err.message, 'error'); e.target.disabled = false; e.target.textContent = 'Add colour'; }
    }
  });
}

/* ═══════════ Furniture designs (Website page) ═══════════ */
async function drawDesigns() {
  const body = document.getElementById('site-body');
  if (!body || document.getElementById('designs-card')) return;
  let list = [];
  try { list = await api('/business?resource=designs', { noCache: true }); } catch (_) { return; }
  body.insertAdjacentHTML('beforeend', `<div class="card" id="designs-card" style="margin-top:20px;">
    <div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap; align-items:center;">
      <div><h3 style="font-size:16px; margin-bottom:4px;">Made-to-order designs</h3>
        <p style="font-size:13px; color:var(--muted);">Sofa sets, beds and chairs the workshop makes. They show on the website with an "Order this design" button.</p></div>
      <button type="button" class="btn btn-primary" style="width:auto;" id="design-add">+ Add a design</button></div>
    <div style="display:grid; grid-template-columns:repeat(auto-fill,minmax(180px,1fr)); gap:12px; margin-top:12px;">
      ${list.map(d => `<div style="border:1px solid var(--line); border-radius:12px; overflow:hidden; ${d.is_published ? '' : 'opacity:.55;'}">
        ${d.image_url ? `<img src="${escapeHtml(d.image_url)}" alt="" style="width:100%; aspect-ratio:4/3; object-fit:cover; display:block;">` : '<div style="aspect-ratio:4/3; background:var(--cream);"></div>'}
        <div style="padding:8px 10px; font-size:13px;"><b>${escapeHtml(d.name)}</b>${d.from_price ? `<br>from ${kes(d.from_price)}` : ''}${d.sizes ? `<br><span style="color:var(--muted);">${escapeHtml(d.sizes)}</span>` : ''}
          <div style="display:flex; gap:6px; margin-top:6px;"><button type="button" class="btn btn-ghost btn-sm" style="flex:1;" data-design-toggle="${d.id}" data-on="${d.is_published ? 1 : 0}">${d.is_published ? 'Hide' : 'Show'}</button>
          <button type="button" class="btn btn-ghost btn-sm" style="flex:1;" data-design-del="${d.id}">Delete</button></div></div></div>`).join('') || '<p style="color:var(--muted); font-size:13.5px;">No designs yet.</p>'}
    </div></div>`);
}
document.getElementById('page-website')?.addEventListener('click', async (e) => {
  const redraw = () => { document.getElementById('designs-card')?.remove(); drawDesigns(); };
  const t = e.target.closest('[data-design-toggle]'), d = e.target.closest('[data-design-del]');
  try {
    if (t) { await api(`/business?resource=designs&id=${t.dataset.designToggle}`, { method: 'PUT', body: JSON.stringify({ is_published: t.dataset.on !== '1' }) }); redraw(); }
    if (d && confirm('Delete this design from the website?')) { await api(`/business?resource=designs&id=${d.dataset.designDel}`, { method: 'DELETE' }); redraw(); }
  } catch (err) { showToast(err.message, 'error'); }
  if (e.target.id !== 'design-add') return;
  openModal({ title: 'Add a design', submitLabel: 'Save design',
    body: `<div class="field"><label>Name</label><input name="name" maxlength="80" required placeholder="e.g. L-shaped 5-seater"></div>
      <div class="field"><label>Photo</label><input name="photo" type="file" accept="image/*"></div>
      <div class="field-row"><div class="field"><label>Price from (KSh)</label><input name="price" type="number" min="0" step="500"></div>
        <div class="field"><label>Sizes</label><input name="sizes" maxlength="200" placeholder="e.g. 7 ft × 5 ft"></div></div>
      <div class="field"><label>Description</label><textarea name="desc" rows="3" maxlength="500" placeholder="Wood, foam density, fabric choices…"></textarea></div>`,
    onSubmit: async (form) => {
      const file = form.elements.photo.files[0];
      await api('/business?resource=designs', { method: 'POST', body: JSON.stringify({ name: form.elements.name.value, from_price: form.elements.price.value, sizes: form.elements.sizes.value, description: form.elements.desc.value, image: file ? await shrinkPhoto(file) : undefined }) });
      showToast('Design added — it is on the website.');
      redraw();
    } });
});

/* ═══════════ Reorder by supplier ═══════════ */
async function renderReorder() {
  const page = document.getElementById('page-reorder');
  page.innerHTML = `${pageHead('Reorder', 'What will run out in the next 30 days, grouped by the supplier you last bought it from')}<div id="ro-body"><div class="card">Working it out…</div></div>`;
  let groups;
  try { groups = await api('/business?resource=reorder-suppliers', { noCache: true }); } catch (err) { return showToast(err.message, 'error'); }
  document.getElementById('ro-body').innerHTML = groups.length ? groups.map((g, gi) => `<div class="card" style="margin-bottom:16px;">
    <div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap; align-items:center; margin-bottom:8px;">
      <div><h3 style="font-size:16px;">${escapeHtml(g.supplier_name)}</h3>${g.total ? `<span style="font-size:13px; color:var(--muted);">about ${kes(g.total)} at last prices</span>` : ''}</div>
      ${g.supplier_id ? `<div style="display:flex; gap:6px;"><button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-ro-wa="${gi}">Send on WhatsApp</button><button type="button" class="btn btn-primary btn-sm" style="width:auto;" data-ro-order="${gi}">Make supplier order</button></div>` : '<span style="font-size:12.5px; color:var(--muted);">Record a purchase to link these to a supplier.</span>'}</div>
    <div style="overflow-x:auto;"><table style="width:100%; font-size:13.5px; border-collapse:collapse;">
      <tr style="color:var(--muted); font-size:12px; text-align:left;"><th>Item</th><th>In stock</th><th>Runs out</th><th>Order</th></tr>
      ${g.items.map((it, ii) => `<tr style="border-top:1px solid var(--line);"><td>${escapeHtml(it.name)}</td><td>${fmtQty(it.stock)} ${escapeHtml(unitShort(it.unit))}</td>
        <td>${it.days_left != null ? `${Math.round(it.days_left)} days` : '—'}</td>
        <td><input type="number" min="0" step="1" value="${Math.ceil(Number(it.suggested_qty))}" data-ro-q="${gi}:${ii}" style="width:80px; padding:4px 6px; border:1px solid var(--line); border-radius:6px;"></td></tr>`).join('')}
    </table></div></div>`).join('') : '<div class="card"><p>Nothing needs reordering in the next 30 days. 🎉</p></div>';
  const qty = (gi, ii) => Number(document.querySelector(`[data-ro-q="${gi}:${ii}"]`)?.value) || 0;
  page.onclick = async (e) => {
    const wa = e.target.closest('[data-ro-wa]'), ord = e.target.closest('[data-ro-order]');
    if (wa) {
      const g = groups[Number(wa.dataset.roWa)];
      const lines = g.items.map((it, ii) => qty(Number(wa.dataset.roWa), ii) > 0 ? `• ${it.name} — ${qty(Number(wa.dataset.roWa), ii)} ${unitShort(it.unit)}` : null).filter(Boolean);
      openWhatsApp(g.supplier_phone || '', `Habari, this is Baraka West Mini Hardware, Kabarnet. We would like to order:\n${lines.join('\n')}\nPlease confirm prices and when you can deliver. Asante.`);
    }
    if (ord) {
      const gi = Number(ord.dataset.roOrder), g = groups[gi];
      const items = g.items.map((it, ii) => ({ product_id: it.product_id, name: it.name, quantity: qty(gi, ii), unit_cost: Number(it.last_cost) || 0 })).filter(i => i.quantity > 0);
      if (!items.length) return showToast('Enter quantities first.', 'error');
      try { await api('/business?resource=supplier-orders', { method: 'POST', body: JSON.stringify({ supplier_id: g.supplier_id, items, note: 'From the reorder list' }) }); showToast(`Supplier order made for ${g.supplier_name}. Mark it "arrived" when the goods come.`); }
      catch (err) { showToast(err.message, 'error'); }
    }
  };
}

/* ═══════════ Job profit ═══════════ */
async function renderJobProfit(range = 90) {
  const page = document.getElementById('page-jobprofit');
  const to = todayKE(), from = new Date(Date.parse(to) - (range - 1) * 86400000).toISOString().slice(0, 10);
  page.innerHTML = `${pageHead('Job profit', 'Each workshop job: price, materials at cost and labour — so you see which jobs really pay')}
    <div class="filter-pills" style="margin-bottom:14px;">${[[30, '30 days'], [90, '90 days'], [365, 'This year']].map(([d, l]) => `<button class="pill ${d === range ? 'active' : ''}" data-jp="${d}">${l}</button>`).join('')}</div>
    <div class="card" id="jp-body">Loading…</div>`;
  page.querySelectorAll('[data-jp]').forEach(b => b.addEventListener('click', () => renderJobProfit(Number(b.dataset.jp))));
  let r;
  try { r = await api(`/business?resource=job-profit&from=${from}&to=${to}`, { noCache: true }); } catch (err) { return showToast(err.message, 'error'); }
  const t = r.jobs.reduce((a, j) => ({ price: a.price + Number(j.price), materials: a.materials + Number(j.materials), labour: a.labour + Number(j.labour), profit: a.profit + Number(j.profit) }), { price: 0, materials: 0, labour: 0, profit: 0 });
  document.getElementById('jp-body').innerHTML = r.jobs.length ? `
    <p style="font-size:14px; margin-bottom:10px;"><b>${r.jobs.length}</b> jobs · price ${kes(t.price)} · materials ${kes(t.materials)} · labour ${kes(t.labour)} · <b>profit ${kes(t.profit)}</b>${t.price > 0 ? ` (${Math.round(t.profit / t.price * 100)}%)` : ''}</p>
    <div style="overflow-x:auto;"><table style="width:100%; font-size:13.5px; border-collapse:collapse; min-width:560px;">
      <tr style="color:var(--muted); font-size:12px; text-align:left;"><th>Job</th><th>Price</th><th>Materials</th><th>Labour (tap to change)</th><th>Profit</th></tr>
      ${r.jobs.map(j => `<tr style="border-top:1px solid var(--line);"><td>JOB-${j.job_id} · ${escapeHtml(j.title)}<br><span style="font-size:12px; color:var(--muted);">${escapeHtml(j.customer_name || '')} · ${escapeHtml(j.status)}</span></td>
        <td>${kes(j.price)}</td><td>${kes(j.materials)}</td>
        <td><input type="number" min="0" step="100" value="${Number(j.labour)}" data-jp-labour="${j.job_id}" style="width:95px; padding:4px 6px; border:1px solid var(--line); border-radius:6px;"></td>
        <td style="font-weight:600; color:${Number(j.profit) < 0 ? 'var(--danger)' : 'inherit'};">${kes(j.profit)}<br><span style="font-size:11.5px; color:var(--muted); font-weight:400;">${Number(j.margin_pct)}%</span></td></tr>`).join('')}
    </table></div>` : '<p style="color:var(--muted);">No workshop jobs in this period.</p>';
  document.getElementById('jp-body').onchange = async (e) => {
    const i = e.target.closest('[data-jp-labour]');
    if (!i) return;
    try { await api(`/business?resource=jobs&id=${i.dataset.jpLabour}`, { method: 'PUT', body: JSON.stringify({ labour_cost: Number(i.value) || 0 }) }); showToast('Labour saved.'); renderJobProfit(range); }
    catch (err) { showToast(err.message, 'error'); }
  };
}

/* ═══════════ Schools & institutions ═══════════ */
async function renderInstitutions() {
  const page = document.getElementById('page-institutions');
  page.innerHTML = `${pageHead('Schools & institutions', 'Schools, hotels and churches: what each one owes, with LPO numbers', '<button class="btn btn-primary" style="width:auto;" id="inst-add">+ Add institution</button>')}<div id="inst-body"><div class="card">Loading…</div></div>`;
  document.getElementById('inst-add').onclick = () => { openAddCustomer(); setTimeout(() => { const t = document.getElementById('customer-type'); if (t) t.value = 'institution'; }, 50); };
  let customers;
  try { customers = await api('/customers', { noCache: true }); } catch (err) { return showToast(err.message, 'error'); }
  const inst = customers.filter(c => c.customer_type === 'institution');
  if (!inst.length) { document.getElementById('inst-body').innerHTML = '<div class="card"><p>No institutions yet. Add a school, hotel or church as a customer with the type "School / hotel / church".</p></div>'; return; }
  const unpaid = await Promise.all(inst.map(c => api(`/orders?customer_id=${c.id}&unpaid=1`).catch(() => [])));
  document.getElementById('inst-body').innerHTML = inst.map((c, i) => `<div class="card" style="margin-bottom:14px;">
    <div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap; align-items:center;">
      <div><h3 style="font-size:16px;">${escapeHtml(c.name)}</h3><span style="font-size:13px; color:var(--muted);">${escapeHtml(c.phone || '')}</span></div>
      <div style="text-align:right;"><div style="font-size:12px; color:var(--muted);">Owes</div><b style="font-size:18px; color:${Number(c.balance) > 0 ? 'var(--danger)' : 'inherit'};">${kes(c.balance)}</b></div></div>
    ${unpaid[i].length ? `<div style="overflow-x:auto;"><table style="width:100%; font-size:13px; border-collapse:collapse; margin-top:8px;"><tr style="color:var(--muted); font-size:12px; text-align:left;"><th>Invoice</th><th>LPO</th><th>Date</th><th>Balance</th></tr>
      ${unpaid[i].map(o => `<tr style="border-top:1px solid var(--line);"><td>${escapeHtml(o.invoice_number || o.order_number)}</td><td>${escapeHtml(o.lpo_number || '—')}</td><td>${niceDate(o.created_at)}</td><td>${kes(Number(o.total_amount) - Number(o.amount_paid))}</td></tr>`).join('')}</table></div>` : '<p style="font-size:13px; color:var(--muted); margin-top:6px;">Nothing unpaid. ✓</p>'}
    ${Number(c.balance) > 0 && c.phone ? `<button type="button" class="btn btn-ghost btn-sm" style="width:auto; margin-top:10px;" data-inst-wa="${i}">Send statement on WhatsApp</button>` : ''}</div>`).join('');
  document.getElementById('inst-body').onclick = (e) => {
    const b = e.target.closest('[data-inst-wa]');
    if (!b) return;
    const i = Number(b.dataset.instWa), c = inst[i];
    const lines = unpaid[i].map(o => `• ${o.invoice_number || o.order_number}${o.lpo_number ? ` (LPO ${o.lpo_number})` : ''} — ${niceDate(o.created_at)} — ${kes(Number(o.total_amount) - Number(o.amount_paid))}`);
    openWhatsApp(c.phone, `Statement for ${c.name} from Baraka West Mini Hardware, Kabarnet:\n${lines.join('\n')}\n*Total due: ${kes(c.balance)}*\nThank you for your business.`);
  };
}

/* ═══════════ Staff performance & monthly report ═══════════ */
async function renderStaffPerf(range = 30) {
  const page = document.getElementById('page-staffperf');
  const to = todayKE(), from = new Date(Date.parse(to) - (range - 1) * 86400000).toISOString().slice(0, 10);
  page.innerHTML = `${pageHead('Staff performance', 'Sales, discounts given and returns taken, per person', '<button class="btn btn-ghost" style="width:auto;" id="month-report-btn">📄 Last month\'s report (PDF)</button>')}
    <div class="filter-pills" style="margin-bottom:14px;">${[[7, '7 days'], [30, '30 days'], [90, '90 days']].map(([d, l]) => `<button class="pill ${d === range ? 'active' : ''}" data-sp="${d}">${l}</button>`).join('')}</div>
    <div class="card" id="sp-body">Loading…</div>`;
  page.querySelectorAll('[data-sp]').forEach(b => b.addEventListener('click', () => renderStaffPerf(Number(b.dataset.sp))));
  document.getElementById('month-report-btn').onclick = () => openMonthlyReport();
  let r;
  try { r = await api(`/business?resource=staff-performance&from=${from}&to=${to}`, { noCache: true }); } catch (err) { return showToast(err.message, 'error'); }
  document.getElementById('sp-body').innerHTML = `<div style="overflow-x:auto;"><table style="width:100%; font-size:13.5px; border-collapse:collapse; min-width:520px;">
    <tr style="color:var(--muted); font-size:12px; text-align:left;"><th>Name</th><th>Sales</th><th>No.</th><th>Discounts</th><th>Returns</th><th>Jobs done</th>${r.percent ? '<th>Commission</th>' : ''}</tr>
    ${r.staff.map(s => `<tr style="border-top:1px solid var(--line);"><td><b>${escapeHtml(s.name)}</b><br><span style="font-size:12px; color:var(--muted);">${escapeHtml(s.role)}</span></td>
      <td>${kes(s.sales)}</td><td>${s.transactions}</td><td>${Number(s.discounts) ? kes(s.discounts) : '—'}</td><td>${Number(s.returns) ? kes(s.returns) : '—'}</td><td>${s.jobs_done || '—'}</td>${r.percent ? `<td><b>${kes(s.commission)}</b></td>` : ''}</tr>`).join('')}
    </table></div>
    <form id="comm-form" style="display:flex; gap:8px; align-items:flex-end; margin-top:14px; flex-wrap:wrap;"><div class="field" style="margin:0;"><label>Commission on sales (%)</label><input name="pct" type="number" min="0" max="20" step="0.5" value="${r.percent}" style="width:120px;"></div>
      <button class="btn btn-ghost" style="width:auto;">Save</button><span style="font-size:12.5px; color:var(--muted);">0 = no commission. Shown here only; pay it with "Workers".</span></form>
    <div id="ref-settings" style="margin-top:18px; border-top:1px solid var(--line); padding-top:12px;"></div>`;
  document.getElementById('comm-form').onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/business?resource=staff-performance', { method: 'PUT', body: JSON.stringify({ percent: Number(e.target.elements.pct.value) || 0 }) }); showToast('Commission saved.'); renderStaffPerf(range); } catch (err) { showToast(err.message, 'error'); }
  };
  drawReferralSettings();
}
async function drawReferralSettings() {
  const box = document.getElementById('ref-settings');
  if (!box) return;
  let s;
  try { s = await api('/business?resource=referral', { noCache: true }); } catch (_) { return; }
  box.innerHTML = `<b style="font-size:14px;">🎁 Referral rewards</b>
    <p style="font-size:12.5px; color:var(--muted); margin:2px 0 8px;">Each customer gets a code (share it from the till). When a new customer buys with it, both get this amount as deposit money to spend at the shop.</p>
    <form id="ref-form" style="display:flex; gap:10px; align-items:flex-end; flex-wrap:wrap;">
      <label style="display:flex; gap:6px; align-items:center; font-size:13.5px; text-transform:none; letter-spacing:0; color:inherit; margin:0;"><input type="checkbox" name="on" ${s.enabled ? 'checked' : ''}> Switched on</label>
      <div class="field" style="margin:0;"><label>Reward (KSh each)</label><input name="amount" type="number" min="0" max="5000" step="50" value="${s.amount}" style="width:120px;"></div>
      <button class="btn btn-ghost" style="width:auto;">Save</button></form>`;
  document.getElementById('ref-form').onsubmit = async (e) => {
    e.preventDefault();
    try { window.__refSettings = await api('/business?resource=referral', { method: 'PUT', body: JSON.stringify({ enabled: e.target.elements.on.checked, amount: Number(e.target.elements.amount.value) || 0 }) }); showToast('Referral rewards saved.'); } catch (err) { showToast(err.message, 'error'); }
  };
}
async function openMonthlyReport(month) {
  showToast('Making the report…');
  try {
    const res = await fetch(`${API_BASE}/business?resource=monthly-report${month ? `&month=${month}` : ''}`, { headers: { Authorization: `Bearer ${authToken}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not make the report.');
    const blob = await res.blob();
    const file = new File([blob], `Baraka-report-${month || 'last-month'}.pdf`, { type: 'application/pdf' });
    // On a phone: share straight to WhatsApp; otherwise open it.
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Baraka monthly report' }); return; } catch (_) {} }
    window.open(URL.createObjectURL(blob), '_blank');
  } catch (err) { showToast(err.message, 'error'); }
}
window.openMonthlyReport = openMonthlyReport;

/* ═══════════ Tax details (KRA / eTIMS) on the Staff page ═══════════ */
async function drawTaxCard() {
  const page = document.getElementById('page-staff');
  if (!page || currentAdmin?.role !== 'owner' || document.getElementById('tax-card')) return;
  let t = {};
  try { t = await api('/business?resource=etims', { noCache: true }); } catch (_) {}
  page.insertAdjacentHTML('beforeend', `<div class="card" id="tax-card" style="margin-top:20px;"><h3 style="font-size:16px; margin-bottom:4px;">Tax details (KRA)</h3>
    <p style="font-size:13px; color:var(--muted); margin-bottom:10px;">The KRA PIN prints on every invoice. If the shop is VAT-registered, invoices show the 16% VAT inside the price.
      Sending invoices to KRA (eTIMS) starts once the shop is registered with KRA and has its eTIMS device details.</p>
    <form id="tax-form"><div class="field-row"><div class="field"><label>KRA PIN</label><input name="pin" maxlength="11" value="${escapeHtml(t.kra_pin || '')}" placeholder="P051234567X" style="text-transform:uppercase;"></div>
      <div class="field"><label>eTIMS branch code (when registered)</label><input name="branch" maxlength="10" value="${escapeHtml(t.branch_code || '')}" placeholder="00"></div></div>
      <div class="field"><label>eTIMS device serial (when registered)</label><input name="serial" maxlength="40" value="${escapeHtml(t.device_serial || '')}"></div>
      <label style="display:flex; gap:8px; align-items:center; font-size:13.5px; text-transform:none; letter-spacing:0; color:inherit; margin-bottom:10px;"><input type="checkbox" name="vat" ${t.vat_registered ? 'checked' : ''}> The shop is VAT-registered</label>
      <button class="btn btn-primary" style="width:auto;">Save tax details</button></form></div>`);
  document.getElementById('tax-form').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    try { await api('/business?resource=etims', { method: 'PUT', body: JSON.stringify({ kra_pin: f.pin.value, branch_code: f.branch.value, device_serial: f.serial.value, vat_registered: f.vat.checked }) }); showToast('Tax details saved — they print on invoices.'); } catch (err) { showToast(err.message, 'error'); }
  };
}

/* ═══════════ Dashboard: collect & come-back reminders, monthly report ═══════════ */
async function drawReminders() {
  const slot = document.getElementById('dash-todo');
  if (!slot) return;
  document.getElementById('remind-card')?.remove();
  let jobs = [];
  try { jobs = await api('/business?resource=jobs'); } catch (_) {}
  const now = Date.now();
  const ready = jobs.filter(j => j.status === 'ready' && j.ready_at && now - Date.parse(j.ready_at) > 2 * 86400000 && j.phone);
  const comeBack = jobs.filter(j => j.status === 'collected' && j.collected_at && j.phone && (now - Date.parse(j.collected_at)) / 86400000 >= 180 && (now - Date.parse(j.collected_at)) / 86400000 < 200);
  const day = Number(todayKE().slice(8, 10));
  const report = isBackOffice() && day <= 5;
  if (!ready.length && !comeBack.length && !report) return;
  const row = (j, kind) => `<div style="display:flex; justify-content:space-between; gap:8px; align-items:center; padding:6px 0; border-bottom:1px solid var(--line); font-size:13.5px;">
    <span><b>${escapeHtml(j.customer_name)}</b> — ${escapeHtml(j.title)}<br><span style="font-size:12px; color:var(--muted);">${kind === 'ready' ? `ready since ${niceDate(j.ready_at)}` : `collected ${niceDate(j.collected_at)}`}</span></span>
    <button class="btn btn-ghost btn-sm" style="width:auto;" data-remind="${kind}:${j.id}">${kind === 'ready' ? 'Remind to collect' : 'Say hello'}</button></div>`;
  slot.insertAdjacentHTML('beforeend', `<div class="card" id="remind-card" style="margin-bottom:20px;"><h3 style="font-size:16px; margin-bottom:6px;">📞 Reminders</h3>
    ${report ? `<div style="display:flex; justify-content:space-between; gap:8px; align-items:center; padding:6px 0; border-bottom:1px solid var(--line); font-size:13.5px;"><span>Last month's report is ready</span><button class="btn btn-ghost btn-sm" style="width:auto;" onclick="openMonthlyReport()">Open PDF</button></div>` : ''}
    ${ready.map(j => row(j, 'ready')).join('')}${comeBack.slice(0, 5).map(j => row(j, 'back')).join('')}</div>`);
  document.getElementById('remind-card').onclick = (e) => {
    const b = e.target.closest('[data-remind]');
    if (!b) return;
    const [kind, id] = b.dataset.remind.split(':');
    const j = jobs.find(x => x.id === Number(id));
    const owed = Math.max(0, Number(j.quoted_amount) - Number(j.amount_paid));
    openWhatsApp(j.phone, kind === 'ready'
      ? `Habari ${firstName(j.customer_name)}, your ${j.title} (JOB-${j.id}) is ready for collection at Baraka West Mini Hardware.${owed > 0 ? ` Balance KSh ${owed.toLocaleString()}.` : ''} Karibu!`
      : `Habari ${firstName(j.customer_name)}! It's been about 6 months since we did your ${j.title}. Time to refresh the cushions or do another piece? New fabrics are in — see them at Baraka West Mini Hardware, Kabarnet.`);
    b.textContent = 'Sent ✓'; b.disabled = true;
  };
}
const _drawTodoBig = drawTodo;
drawTodo = async function () { await _drawTodoBig(); await drawReminders(); };

/* ═══════════ Kiswahili ═══════════ */
if (typeof SW === 'object') Object.assign(SW, {
  'Reorder': 'Agiza tena', 'Job profit': 'Faida ya kazi', 'Schools & institutions': 'Shule na taasisi', 'Staff performance': 'Utendaji wa wafanyakazi',
  'Send on WhatsApp': 'Tuma kwa WhatsApp', 'Make supplier order': 'Tengeneza oda kwa msambazaji', '+ Add a design': '+ Ongeza muundo', 'Add colour': 'Ongeza rangi',
  '🎨 Colours': '🎨 Rangi', 'Remind to collect': 'Kumbusha kuchukua', 'Say hello': 'Salimia', 'Open PDF': 'Fungua PDF', '+ Add institution': '+ Ongeza taasisi',
  'Save tax details': 'Hifadhi maelezo ya kodi', 'Send statement on WhatsApp': 'Tuma taarifa kwa WhatsApp',
});

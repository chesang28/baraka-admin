/* Baraka admin — Jobs (upholstery & tailoring), Lipa pole pole, Deliveries,
   customer balance links, supplier price hints and automatic-message status. */

const JOB_LABEL = { new: ['New', 'warn'], measured: ['Measured', 'warn'], in_progress: ['Being made', 'warn'], ready: ['Ready', 'success'], collected: ['Collected', 'success'], cancelled: ['Cancelled', 'danger'] };
const JOB_NEXT = { new: 'measured', measured: 'in_progress', in_progress: 'ready', ready: 'collected' };
const DEL_LABEL = { pending: ['To deliver', 'warn'], out: ['On the way', 'warn'], delivered: ['Delivered', 'success'], cancelled: ['Cancelled', 'danger'] };

// Product search used inside forms (jobs materials, lay-by items).
function productPicker(form, onPick, { needStock = true } = {}) {
  const input = form.querySelector('[data-picker]');
  const box = form.querySelector('[data-picker-results]');
  input.addEventListener('input', async () => {
    const q = input.value.trim().toLowerCase();
    if (!q) { box.style.display = 'none'; return; }
    if (!allProducts.length) { try { allProducts = await api('/products'); } catch (_) { return; } }
    const matches = allProducts.filter(p => p.is_active !== false && (!needStock || Number(p.stock_quantity) > 0)
      && (p.name.toLowerCase().includes(q) || p.barcode === input.value.trim())).slice(0, 8);
    box.style.display = 'block';
    box.innerHTML = matches.length ? matches.map(p => `<div data-pick="${Number(p.id)}" style="padding:9px 12px; border-bottom:1px solid var(--line); cursor:pointer; font-size:13.5px;">
      ${escapeHtml(p.name)} <span style="color:var(--muted); font-size:12px;">${qtyLabel(p.stock_quantity, p.unit)} · ${money(p.price)}</span></div>`).join('')
      : '<div style="padding:10px 12px; color:var(--muted); font-size:13.5px;">No matching products in stock.</div>';
  });
  box.addEventListener('click', (e) => {
    const row = e.target.closest('[data-pick]');
    if (!row) return;
    onPick(allProducts.find(p => p.id === Number(row.dataset.pick)));
    input.value = ''; box.style.display = 'none';
  });
}
const pickerHtml = (label) => `<div class="field"><label>${label}</label><input data-picker placeholder="Search products…" autocomplete="off"></div>
  <div data-picker-results style="display:none; max-height:180px; overflow:auto; border:1px solid var(--line); border-radius:8px; margin:-6px 0 12px;"></div>`;
const customerOptions = () => `<option value="">— New / walk-in customer —</option>` +
  (allCustomers || []).map(c => `<option value="${Number(c.id)}">${escapeHtml(c.name)}${c.phone ? ' · ' + escapeHtml(c.phone) : ''}</option>`).join('');
async function ensureCustomers() { if (!allCustomers?.length) { try { allCustomers = await api('/customers'); } catch (_) { allCustomers = []; } } }
function fillFromCustomer(form) {
  form.elements.customer_id?.addEventListener('change', () => {
    const c = allCustomers.find(x => String(x.id) === form.elements.customer_id.value);
    if (c) { form.elements.customer_name.value = c.name; form.elements.phone.value = c.phone || ''; }
  });
}
const payFields = (label = 'Deposit now (KSh)') => `<div class="field-row">
  <div class="field"><label>${label}</label><input name="deposit" type="number" min="0" step="1" value="0"></div>
  <div class="field"><label>Paid with</label><select name="method"><option value="cash">Cash</option><option value="mpesa">M-Pesa</option><option value="bank">Bank</option></select></div></div>`;
const customerFields = () => `<div class="field"><label>Customer</label><select name="customer_id">${customerOptions()}</select></div>
  <div class="field-row"><div class="field"><label>Name</label><input name="customer_name" maxlength="120" required></div>
  <div class="field"><label>Phone</label><input name="phone" maxlength="20" placeholder="07xx xxx xxx"></div></div>`;

/* ═══════════ Jobs ═══════════ */
let jobsCache = [];
async function renderJobs(filter = 'open') {
  const page = document.getElementById('page-jobs');
  page.innerHTML = `${pageHead('Jobs', 'Upholstery, tailoring and made-to-order work — deposit, materials, ready, collected',
      '<button class="btn btn-primary" style="background:var(--gold-deep); width:auto;" id="new-job-btn">+ New job</button>')}
    <div class="filter-pills" style="margin-bottom:16px;">
      <button class="pill ${filter === 'open' ? 'active' : ''}" data-job-filter="open">In progress</button>
      <button class="pill ${filter === 'all' ? 'active' : ''}" data-job-filter="all">All</button></div>
    <div id="jobs-list"><p style="color:var(--muted)">Loading…</p></div>`;
  page.querySelectorAll('[data-job-filter]').forEach(b => b.addEventListener('click', () => renderJobs(b.dataset.jobFilter)));
  document.getElementById('new-job-btn').addEventListener('click', newJob);
  try { jobsCache = await api(`/business?resource=jobs${filter === 'open' ? '&open=1' : ''}`); } catch (err) { return showToast(err.message, 'error'); }
  updateJobsCount();
  const list = document.getElementById('jobs-list');
  if (!jobsCache.length) { list.innerHTML = `<div class="card"><p style="color:var(--muted); font-size:14px;">No jobs ${filter === 'open' ? 'in progress' : 'yet'}. Add one when a customer orders upholstery, a cushion, a headboard or tailoring.</p></div>`; return; }
  const today = todayKE();
  list.innerHTML = jobsCache.map(j => {
    const [label, kind] = JOB_LABEL[j.status];
    const owed = Math.max(0, Number(j.quoted_amount) - Number(j.amount_paid));
    const late = j.due_date && j.due_date < today && !['ready', 'collected', 'cancelled'].includes(j.status);
    const materials = (j.job_materials || []);
    const matCost = materials.reduce((s, m) => s + Number(m.unit_cost || 0) * Number(m.quantity), 0);
    const next = JOB_NEXT[j.status];
    return `<div class="card" style="margin-bottom:14px;">
      <div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap;">
        <div><b>JOB-${Number(j.id)} · ${escapeHtml(j.title)}</b> <span class="badge badge-${kind}">${label}</span>${late ? ' <span class="badge badge-danger">Late</span>' : ''}
          <div style="font-size:12.5px; color:var(--muted); margin-top:3px;">${escapeHtml(j.customer_name)}${j.phone ? ' · ' + escapeHtml(j.phone) : ''}${j.due_date ? ' · due ' + niceDate(j.due_date) : ''}</div></div>
        <div style="text-align:right;"><div style="font-family:'Fraunces',serif; font-size:20px;">${money(j.quoted_amount)}</div>
          <div style="font-size:12.5px; color:${owed > 0 ? 'var(--danger)' : 'var(--success)'};">${owed > 0 ? `${money(owed)} to pay` : 'Fully paid'} · paid ${money(j.amount_paid)}</div></div>
      </div>
      ${j.details ? `<p style="font-size:13.5px; margin:8px 0;">${escapeHtml(j.details)}</p>` : ''}
      ${materials.length ? `<div style="font-size:12.5px; color:var(--muted); margin:6px 0;">Materials: ${materials.map(m => `${fmtQty(m.quantity)} × ${escapeHtml(m.product_name)}`).join(', ')}
        ${matCost > 0 ? ` · cost ${money(matCost)} · profit ${money(Number(j.quoted_amount) - matCost)}` : ''}</div>` : ''}
      ${!['collected', 'cancelled'].includes(j.status) ? `<div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
        ${next ? `<button class="btn btn-primary btn-sm" style="width:auto;" data-job-status="${next}" data-id="${Number(j.id)}">Mark ${JOB_LABEL[next][0].toLowerCase()}</button>` : ''}
        ${owed > 0 ? `<button class="btn btn-ghost btn-sm" style="width:auto;" data-job-pay="${Number(j.id)}">Record payment</button>` : ''}
        ${owed > 0 && j.phone ? `<button class="btn btn-ghost btn-sm" style="width:auto;" data-job-stk="${Number(j.id)}">📲 M-Pesa prompt</button>` : ''}
        ${['owner', 'manager'].includes(currentAdmin?.role) ? `<button class="btn btn-ghost btn-sm" style="width:auto;" data-job-mat="${Number(j.id)}">Use materials</button>` : ''}
        ${j.phone ? `<button class="btn btn-ghost btn-sm" style="width:auto;" data-job-wa="${Number(j.id)}">WhatsApp</button>` : ''}
        <button class="btn btn-ghost btn-sm" style="width:auto;" data-job-photos="${Number(j.id)}">Photos</button>
        <button class="btn btn-ghost btn-sm" style="width:auto; color:var(--danger);" data-job-status="cancelled" data-id="${Number(j.id)}">Cancel</button></div>` : ''}
      ${j.status === 'collected' ? `<div style="margin-top:10px; display:flex; gap:8px; flex-wrap:wrap;">${j.customer_id && j.phone ? `<button class="btn btn-ghost btn-sm" style="width:auto;" data-job-review="${Number(j.id)}">Ask for a review</button>` : ''}
        <button class="btn btn-ghost btn-sm" style="width:auto;" data-job-photos="${Number(j.id)}">Photos</button></div>` : ''}
    </div>`;
  }).join('');
}
async function updateJobsCount() {
  const el = document.getElementById('jobs-count');
  if (!el) return;
  try {
    const open = jobsCache.length && document.querySelector('[data-job-filter="open"].active') ? jobsCache : await api('/business?resource=jobs&open=1');
    const ready = open.filter(j => j.status === 'ready').length;
    el.textContent = ready ? `${ready} ready` : ''; el.style.display = ready ? '' : 'none';
  } catch (_) { /* optional */ }
}
setTimeout(updateJobsCount, 3500);

async function newJob(prefill) {
  if (prefill instanceof Event) prefill = null;
  await ensureCustomers();
  const m = openModal({
    title: 'New job', submitLabel: 'Save job',
    body: `${customerFields()}
      <div class="field"><label>What is being made</label><input name="title" maxlength="150" required placeholder="e.g. Re-upholster 3-seater in grey velvet"></div>
      <div class="field"><label>Details / measurements</label><textarea name="details" rows="3" maxlength="2000" placeholder="Sizes, colours, foam density…"></textarea></div>
      <div class="field-row"><div class="field"><label>Price agreed (KSh)</label><input name="quoted_amount" type="number" min="0" step="1" required></div>
        <div class="field"><label>Ready by</label><input name="due_date" type="date" min="${todayKE()}"></div></div>
      ${payFields()}`,
    onSubmit: async (form) => {
      const f = (n) => form.elements[n].value;
      const job = await api('/business?resource=jobs', { method: 'POST', body: JSON.stringify({ customer_id: f('customer_id') || null, customer_name: f('customer_name'), phone: f('phone'),
        title: f('title'), details: f('details'), quoted_amount: f('quoted_amount'), due_date: f('due_date') || null, deposit: f('deposit'), method: f('method') }) });
      showToast(`JOB-${job.id} saved.`);
      renderJobs('open');
    },
  });
  fillFromCustomer(m.form);
  if (prefill) ['customer_name', 'phone', 'title', 'details'].forEach(k => { if (prefill[k]) m.form.elements[k].value = prefill[k]; });
}

// WhatsApp a customer the link to review the shop (same private link as their balance page).
async function askForReview(customerId, phone, name, what) {
  try {
    const { url, google } = await api('/business?resource=site&part=review-link', { method: 'POST', body: JSON.stringify({ customer_id: customerId }) });
    openWhatsApp(phone, `Asante ${String(name || '').split(' ')[0]} for choosing Baraka West Mini Hardware! How was your ${what || 'order'}? Please tell us here (1 minute): ${url}` +
      (google ? `\nIf you are happy, a Google review helps other people find us: ${google}` : ''));
  } catch (err) { showToast(err.message, 'error'); }
}

document.getElementById('page-jobs')?.addEventListener('click', async (e) => {
  const st = e.target.closest('[data-job-status]'), pay = e.target.closest('[data-job-pay]');
  const mat = e.target.closest('[data-job-mat]'), wa = e.target.closest('[data-job-wa]'), rv = e.target.closest('[data-job-review]');
  const id = Number(st?.dataset.id || pay?.dataset.jobPay || mat?.dataset.jobMat || wa?.dataset.jobWa || rv?.dataset.jobReview);
  const j = jobsCache.find(x => x.id === id);
  if (!j) return;
  if (rv) return askForReview(j.customer_id, j.phone, j.customer_name, j.title);
  if (st) {
    if (st.dataset.jobStatus === 'cancelled' && !confirm(`Cancel JOB-${id}? Money already paid stays recorded.`)) return;
    try {
      const r = await api(`/business?resource=jobs&id=${id}`, { method: 'PUT', body: JSON.stringify({ status: st.dataset.jobStatus }) });
      if (st.dataset.jobStatus === 'ready' && j.phone && !r.sms?.sent) {
        const owed = Math.max(0, Number(j.quoted_amount) - Number(j.amount_paid));
        openWhatsApp(j.phone, `Habari ${j.customer_name}, your ${j.title} (JOB-${j.id}) is ready at Baraka West Mini Hardware.${owed > 0 ? ` Balance ${money(owed)}.` : ''} Karibu!`);
      }
      if (st.dataset.jobStatus === 'collected' && j.customer_id && j.phone && !r.sms?.sent
          && confirm('Collected. Send the customer a WhatsApp asking for a review?')) await askForReview(j.customer_id, j.phone, j.customer_name, j.title);
      showToast(r.sms?.sent ? (st.dataset.jobStatus === 'ready' ? 'Marked ready — the customer was sent an SMS.' : 'Done — the customer was sent a thank-you SMS with a review link.')
        : `JOB-${id}: ${JOB_LABEL[st.dataset.jobStatus][0].toLowerCase()}.`);
      renderJobs('open');
    } catch (err) { showToast(err.message, 'error'); }
  }
  if (pay) payModal(`Payment for JOB-${id}`, Math.max(0, Number(j.quoted_amount) - Number(j.amount_paid)),
    (amount, method) => api(`/business?resource=jobs&id=${id}&action=pay`, { method: 'POST', body: JSON.stringify({ amount, method }) }), () => renderJobs('open'));
  if (wa) openWhatsApp(j.phone, `Habari ${j.customer_name}, an update on your ${j.title} (JOB-${j.id}) from Baraka West Mini Hardware: `);
  if (mat) {
    const m = openModal({ title: `Materials for JOB-${id}`, submitLabel: 'Take from stock',
      body: `${pickerHtml('Material')}<div id="mat-chosen" style="font-size:14px; margin-bottom:10px; color:var(--muted);">Choose a product above.</div>
        <div class="field"><label>Quantity used</label><input name="qty" type="number" min="0.01" step="0.01" value="1" required></div>`,
      onSubmit: async (form) => {
        if (!form.dataset.pid) throw new Error('Choose the material first.');
        await api(`/business?resource=jobs&id=${id}&action=material`, { method: 'POST', body: JSON.stringify({ product_id: Number(form.dataset.pid), quantity: form.elements.qty.value }) });
        showToast('Material taken from stock.'); allProducts = []; renderJobs('open');
      } });
    productPicker(m.form, (p) => { m.form.dataset.pid = p.id; m.form.querySelector('#mat-chosen').innerHTML = `<b>${escapeHtml(p.name)}</b> — ${qtyLabel(p.stock_quantity, p.unit)} in stock`; });
  }
});

function payModal(title, owed, send, after) {
  openModal({ title, submitLabel: 'Record payment',
    body: `<p style="font-size:14px; margin:-4px 0 12px;">Still to pay: <b>${money(owed)}</b></p>
      <div class="field-row"><div class="field"><label>Amount (KSh)</label><input name="amount" type="number" min="1" step="1" value="${Math.round(owed)}" required></div>
      <div class="field"><label>Paid with</label><select name="method"><option value="cash">Cash</option><option value="mpesa">M-Pesa</option><option value="bank">Bank</option></select></div></div>`,
    onSubmit: async (form) => {
      const r = await send(form.elements.amount.value, form.elements.method.value);
      showToast(r?.completed ? `Fully paid — recorded as sale ${r.order_number}. The customer can collect.` : 'Payment recorded.');
      after();
    } });
}

/* ═══════════ Lipa pole pole ═══════════ */
let laybyCache = [];
async function renderLayaways(filter = 'open') {
  const page = document.getElementById('page-layaways');
  page.innerHTML = `${pageHead('Lipa pole pole', 'Customer pays bit by bit; the item is set aside and becomes a sale when fully paid',
      '<button class="btn btn-primary" style="background:var(--gold-deep); width:auto;" id="new-layby-btn">+ New lay-by</button>')}
    <div class="filter-pills" style="margin-bottom:16px;">
      <button class="pill ${filter === 'open' ? 'active' : ''}" data-lb-filter="open">Paying</button>
      <button class="pill ${filter === 'all' ? 'active' : ''}" data-lb-filter="all">All</button></div>
    <div id="lb-list"><p style="color:var(--muted)">Loading…</p></div>`;
  page.querySelectorAll('[data-lb-filter]').forEach(b => b.addEventListener('click', () => renderLayaways(b.dataset.lbFilter)));
  document.getElementById('new-layby-btn').addEventListener('click', () => newLayaway());
  try { laybyCache = await api(`/business?resource=layaways${filter === 'open' ? '&open=1' : ''}`); } catch (err) { return showToast(err.message, 'error'); }
  const list = document.getElementById('lb-list');
  if (!laybyCache.length) { list.innerHTML = `<div class="card"><p style="color:var(--muted); font-size:14px;">No lay-bys ${filter === 'open' ? 'being paid' : 'yet'}. Good for mattresses and sofa sets — the customer pays over a few weeks.</p></div>`; return; }
  list.innerHTML = laybyCache.map(l => {
    const pct = Math.min(100, Math.round(100 * Number(l.amount_paid) / Number(l.total_amount)));
    const owed = Number(l.total_amount) - Number(l.amount_paid);
    const badgeHtml = l.status === 'active' ? badge(`${pct}% paid`, 'warn') : l.status === 'completed' ? badge('Collected — sold', 'success') : badge('Cancelled', 'danger');
    return `<div class="card" style="margin-bottom:14px;">
      <div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap;">
        <div><b>LB-${Number(l.id)} · ${escapeHtml(l.customer_name)}</b> ${badgeHtml}
          <div style="font-size:12.5px; color:var(--muted); margin-top:3px;">${escapeHtml(l.phone || '')}${l.due_date ? ' · pay by ' + niceDate(l.due_date) : ''} · started ${niceDate(l.created_at)}</div></div>
        <div style="text-align:right;"><div style="font-family:'Fraunces',serif; font-size:20px;">${money(l.total_amount)}</div>
          <div style="font-size:12.5px; color:var(--muted);">paid ${money(l.amount_paid)}${l.status === 'active' ? ` · <span style="color:var(--danger)">${money(owed)} left</span>` : ''}</div></div>
      </div>
      <div style="background:var(--cream); border-radius:6px; height:8px; margin:10px 0;"><div style="height:100%; border-radius:6px; background:var(--gold); width:${pct}%;"></div></div>
      <div style="font-size:13.5px;">${(l.items || []).map(i => `${fmtQty(i.quantity)} ${unitShort(i.unit)} × ${escapeHtml(i.name)} @ ${money(i.price)}`).join('<br>')}</div>
      ${l.status === 'active' ? `<div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
        <button class="btn btn-primary btn-sm" style="width:auto;" data-lb-pay="${Number(l.id)}">Record payment</button>
        ${l.phone ? `<button class="btn btn-ghost btn-sm" style="width:auto;" data-lb-wa="${Number(l.id)}">Send balance on WhatsApp</button>` : ''}
        ${['owner', 'manager'].includes(currentAdmin?.role) ? `<button class="btn btn-ghost btn-sm" style="width:auto; color:var(--danger);" data-lb-cancel="${Number(l.id)}">Cancel</button>` : ''}</div>` : ''}
    </div>`;
  }).join('');
}

async function newLayaway(preset = {}) {
  await ensureCustomers();
  const lines = (preset.lines || []).map(l => ({ ...l }));
  const m = openModal({ title: 'New lay-by (lipa pole pole)', submitLabel: 'Set aside & save', wide: true,
    body: `${customerFields()}${pickerHtml('Items to set aside')}<div id="lb-lines" style="margin-bottom:10px;"></div>
      <div class="field"><label>Pay in full by (optional)</label><input name="due_date" type="date" min="${todayKE()}"></div>${payFields('Deposit now (KSh)')}`,
    onSubmit: async (form) => {
      if (!lines.length) throw new Error('Add at least one item.');
      const f = (n) => form.elements[n].value;
      const r = await api('/business?resource=layaways', { method: 'POST', body: JSON.stringify({ customer_id: f('customer_id') || null, customer_name: f('customer_name'),
        phone: f('phone'), due_date: f('due_date') || null, deposit: f('deposit'), method: f('method'),
        items: lines.map(l => ({ product_id: l.id, quantity: l.qty, price: l.price })) }) });
      showToast(`LB-${r.layaway_id} saved — items set aside (${money(r.total_amount)}).`);
      allProducts = [];
      if (preset.onSaved) preset.onSaved(r); else renderLayaways('open');
    } });
  fillFromCustomer(m.form);
  const draw = () => {
    m.form.querySelector('#lb-lines').innerHTML = lines.map((l, i) => `<div style="display:grid; grid-template-columns:1fr 80px 110px auto; gap:8px; align-items:center; padding:6px 0; border-bottom:1px solid var(--line); font-size:13.5px;">
      <span>${escapeHtml(l.name)}</span><input type="number" min="0.01" step="0.01" value="${l.qty}" data-lb-q="${i}" aria-label="Quantity">
      <input type="number" min="0" step="1" value="${l.price}" data-lb-p="${i}" aria-label="Price each"><button type="button" class="icon-btn danger" data-lb-x="${i}" aria-label="Remove">&times;</button></div>`).join('')
      + (lines.length ? `<div style="text-align:right; font-weight:600; margin-top:6px;">Total ${money(lines.reduce((s, l) => s + l.qty * l.price, 0))}</div>` : '');
  };
  productPicker(m.form, (p) => { if (!lines.some(l => l.id === p.id)) lines.push({ id: p.id, name: p.name, qty: 1, price: Number(p.price) }); draw(); });
  m.form.addEventListener('change', (e) => {
    const q = e.target.dataset.lbQ, pr = e.target.dataset.lbP;
    if (q !== undefined) lines[q].qty = Math.max(0.01, Number(e.target.value) || 1);
    if (pr !== undefined) lines[pr].price = Math.max(0, Number(e.target.value) || 0);
    if (q !== undefined || pr !== undefined) draw();
  });
  m.form.addEventListener('click', (e) => { const x = e.target.closest('[data-lb-x]'); if (x) { lines.splice(Number(x.dataset.lbX), 1); draw(); } });
  const c = preset.customer;
  if (c) { m.form.elements.customer_id.value = String(c.id); m.form.elements.customer_name.value = c.name || ''; m.form.elements.phone.value = c.phone || ''; }
  if (preset.method && [...m.form.elements.method.options].some(o => o.value === preset.method)) m.form.elements.method.value = preset.method;
  draw();
  if (lines.length) m.form.elements.deposit.focus();
}
window.newLayaway = newLayaway;

document.getElementById('page-layaways')?.addEventListener('click', (e) => {
  const pay = e.target.closest('[data-lb-pay]'), wa = e.target.closest('[data-lb-wa]'), cancel = e.target.closest('[data-lb-cancel]');
  const l = laybyCache.find(x => x.id === Number(pay?.dataset.lbPay || wa?.dataset.lbWa || cancel?.dataset.lbCancel));
  if (!l) return;
  const owed = Number(l.total_amount) - Number(l.amount_paid);
  if (pay) payModal(`Payment for LB-${l.id}`, owed, (amount, method) => api(`/business?resource=layaways&id=${l.id}&action=pay`, { method: 'POST', body: JSON.stringify({ amount, method }) }), () => renderLayaways('open'));
  if (wa) openWhatsApp(l.phone, `Habari ${l.customer_name}, your lipa pole pole LB-${l.id} at Baraka West Mini Hardware: paid ${money(l.amount_paid)} of ${money(l.total_amount)}. ` +
    `Balance ${money(owed)}${l.due_date ? ` by ${niceDate(l.due_date)}` : ''}. Pay by M-Pesa or at the shop. Asante!`);
  if (cancel) openModal({ title: `Cancel LB-${l.id}?`, submitLabel: 'Cancel lay-by',
    body: `<p style="font-size:14px; margin:-4px 0 12px;">The items go back on sale. The customer has paid <b>${money(l.amount_paid)}</b>.</p>
      <div class="field-row"><div class="field"><label>Refund to customer (KSh)</label><input name="refund" type="number" min="0" max="${Number(l.amount_paid)}" step="1" value="${Math.round(Number(l.amount_paid))}"></div>
      <div class="field"><label>Refunded by</label><select name="method"><option value="cash">Cash</option><option value="mpesa">M-Pesa</option><option value="bank">Bank</option></select></div></div>`,
    onSubmit: async (form) => {
      const r = await api(`/business?resource=layaways&id=${l.id}&action=cancel`, { method: 'POST', body: JSON.stringify({ refund: form.elements.refund.value, method: form.elements.method.value }) });
      showToast(`LB-${l.id} cancelled. Refunded ${money(r.refunded)}${Number(r.kept) > 0 ? `, kept ${money(r.kept)}` : ''}.`);
      allProducts = []; renderLayaways('open');
    } });
});

/* ═══════════ Deliveries ═══════════ */
let delCache = [];
async function renderDeliveries(filter = 'open') {
  const page = document.getElementById('page-deliveries');
  page.innerHTML = `${pageHead('Deliveries', 'Mattresses, rolls and furniture going to customers',
      '<button class="btn btn-primary" style="background:var(--gold-deep); width:auto;" id="new-del-btn">+ New delivery</button>')}
    <div class="filter-pills" style="margin-bottom:16px;">
      <button class="pill ${filter === 'open' ? 'active' : ''}" data-del-filter="open">To deliver</button>
      <button class="pill ${filter === 'all' ? 'active' : ''}" data-del-filter="all">All</button></div>
    <div id="del-list"><p style="color:var(--muted)">Loading…</p></div>`;
  page.querySelectorAll('[data-del-filter]').forEach(b => b.addEventListener('click', () => renderDeliveries(b.dataset.delFilter)));
  document.getElementById('new-del-btn').addEventListener('click', newDelivery);
  try { delCache = await api(`/business?resource=deliveries${filter === 'open' ? '&open=1' : ''}`); } catch (err) { return showToast(err.message, 'error'); }
  const list = document.getElementById('del-list');
  if (!delCache.length) { list.innerHTML = `<div class="card"><p style="color:var(--muted); font-size:14px;">No deliveries ${filter === 'open' ? 'waiting' : 'yet'}.</p></div>`; return; }
  const byDay = {};
  delCache.forEach(d => { const k = d.scheduled_for || 'No date'; (byDay[k] = byDay[k] || []).push(d); });
  list.innerHTML = Object.entries(byDay).map(([day, items]) => `<h3 style="font-size:14px; margin:6px 0 10px; color:var(--muted);">${day === 'No date' ? 'No date set' : niceDate(day)}${day === todayKE() ? ' — today' : ''}</h3>` +
    items.map(d => {
      const [label, kind] = DEL_LABEL[d.status];
      return `<div class="card" style="margin-bottom:12px;">
        <div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap;">
          <div><b>${escapeHtml(d.customer_name)}</b> <span class="badge badge-${kind}">${label}</span>
            <div style="font-size:13.5px; margin-top:3px;">${escapeHtml(d.address)}</div>
            <div style="font-size:12.5px; color:var(--muted);">${escapeHtml(d.phone || '')}${d.rider ? ' · rider: ' + escapeHtml(d.rider) : ''}${Number(d.fee) ? ' · fee ' + money(d.fee) : ''}</div>
            ${d.items_note ? `<div style="font-size:13px; margin-top:4px;">${escapeHtml(d.items_note)}</div>` : ''}</div>
          ${['pending', 'out'].includes(d.status) ? `<div style="display:flex; gap:8px; flex-wrap:wrap; align-items:flex-start;">
            ${d.status === 'pending' ? `<button class="btn btn-primary btn-sm" style="width:auto;" data-del-status="out" data-id="${Number(d.id)}">On the way</button>` : ''}
            <button class="btn btn-ghost btn-sm" style="width:auto;" data-del-status="delivered" data-id="${Number(d.id)}">Delivered</button>
            ${d.phone ? `<button class="btn btn-ghost btn-sm" style="width:auto;" data-del-wa="${Number(d.id)}">WhatsApp</button>` : ''}
            <a class="btn btn-ghost btn-sm" style="width:auto;" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d.address + ', Baringo, Kenya')}">Map</a>
            <button class="btn btn-ghost btn-sm" style="width:auto; color:var(--danger);" data-del-status="cancelled" data-id="${Number(d.id)}">Cancel</button></div>` : ''}
        </div></div>`;
    }).join('')).join('');
}

async function newDelivery(prefill = {}) {
  await ensureCustomers();
  const m = openModal({ title: 'New delivery', submitLabel: 'Save delivery',
    body: `${customerFields()}
      <div class="field"><label>Where to</label><input name="address" maxlength="300" required placeholder="e.g. Kapropita, next to the church"></div>
      <div class="field"><label>What is going</label><input name="items_note" maxlength="500" value="${escapeHtml(prefill.items_note || '')}" placeholder="e.g. 1 mattress 5x6, 10 m velvet"></div>
      <div class="field-row"><div class="field"><label>Date</label><input name="scheduled_for" type="date" value="${todayKE()}"></div>
        <div class="field"><label>Delivery fee (KSh)</label><input name="fee" type="number" min="0" step="10" value="0"></div></div>
      <div class="field"><label>Rider / driver</label><input name="rider" maxlength="80"></div>`,
    onSubmit: async (form) => {
      const f = (n) => form.elements[n].value;
      await api('/business?resource=deliveries', { method: 'POST', body: JSON.stringify({ customer_name: f('customer_name'), phone: f('phone'), address: f('address'),
        items_note: f('items_note'), scheduled_for: f('scheduled_for') || null, fee: f('fee'), rider: f('rider'), order_id: prefill.order_id || null }) });
      showToast('Delivery saved.'); renderDeliveries('open');
    } });
  fillFromCustomer(m.form);
  if (prefill.customer_name) { m.form.elements.customer_name.value = prefill.customer_name; m.form.elements.phone.value = prefill.phone || ''; }
}

document.getElementById('page-deliveries')?.addEventListener('click', async (e) => {
  const st = e.target.closest('[data-del-status]'), wa = e.target.closest('[data-del-wa]');
  const d = delCache.find(x => x.id === Number(st?.dataset.id || wa?.dataset.delWa));
  if (!d) return;
  if (wa) openWhatsApp(d.phone, `Habari ${d.customer_name}, Baraka West Mini Hardware here. Your delivery${d.items_note ? ` (${d.items_note})` : ''} is ${d.status === 'out' ? 'on the way' : 'scheduled'}${d.rider ? ` with ${d.rider}` : ''}. Asante!`);
  if (st) {
    if (st.dataset.delStatus === 'cancelled' && !confirm('Cancel this delivery?')) return;
    try { await api(`/business?resource=deliveries&id=${d.id}`, { method: 'PUT', body: JSON.stringify({ status: st.dataset.delStatus }) });
      showToast(`Delivery: ${DEL_LABEL[st.dataset.delStatus][0].toLowerCase()}.`); renderDeliveries('open'); }
    catch (err) { showToast(err.message, 'error'); }
  }
});

/* ═══════════ Customer balance link (credit ledger) ═══════════ */
const _loadDebtorsInfoMore = window.loadDebtorsInfo;
window.loadDebtorsInfo = async function () {
  await _loadDebtorsInfoMore();
  document.querySelectorAll('#credit-tbody [data-statement]').forEach(btn => {
    if (btn.parentElement.querySelector('[data-portal]')) return;
    btn.insertAdjacentHTML('afterend', ` <button class="btn btn-ghost btn-sm" data-portal="${btn.dataset.statement}">Balance link</button>`);
  });
};
document.getElementById('credit-tbody')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-portal]');
  if (!btn) return;
  const c = allCustomers.find(x => x.id === Number(btn.dataset.portal));
  try {
    const { token } = await api('/business?resource=portal-link', { method: 'POST', body: JSON.stringify({ customer_id: Number(btn.dataset.portal) }) });
    const link = `${location.origin}/b/${token}`;
    openModal({ title: `Balance link — ${c?.name || ''}`,
      body: `<p style="font-size:14px; margin-bottom:10px;">The customer opens this to see their balance, statement, jobs and lay-bys. Only people with the link can see it.</p>
        <input readonly value="${escapeHtml(link)}" style="width:100%; padding:10px; border:1px solid var(--line); border-radius:8px; font:inherit;" onclick="this.select()">
        <div class="modal-actions"><button type="button" class="btn btn-ghost" data-close>Close</button>
          <button type="button" class="btn btn-primary" id="portal-wa">Send on WhatsApp</button></div>` })
      .wrap.querySelector('#portal-wa').addEventListener('click', () => openWhatsApp(c?.phone,
        `Habari ${c?.name || ''}, you can check your balance with Baraka West Mini Hardware any time here: ${link}`));
  } catch (err) { showToast(err.message, 'error'); }
});

/* ═══════════ Supplier price hints (receiving a delivery) ═══════════ */
const priceHintCache = new Map();
window.loadPriceHints = function () {
  document.querySelectorAll('[data-price-hint]').forEach(async (el) => {
    const id = Number(el.dataset.priceHint);
    if (!priceHintCache.has(id)) {
      priceHintCache.set(id, api(`/business?resource=price-history&product_id=${id}`).catch(() => []));
    }
    const rows = await priceHintCache.get(id);
    if (!rows.length) { el.textContent = 'First delivery of this item.'; return; }
    const cheapest = rows[0];
    el.innerHTML = rows.slice(0, 3).map(r => `${escapeHtml(r.supplier_name)}: last ${money(r.last_cost)} (${niceDate(r.last_date)})`).join(' · ') +
      (rows.length > 1 ? ` — <b style="color:var(--success)">cheapest: ${escapeHtml(cheapest.supplier_name)} ${money(cheapest.lowest_cost)}</b>` : '');
  });
};

/* ═══════════ Automatic messages (owner, on the Staff page) ═══════════ */
const _afterStaffRender = window.afterStaffRender;
window.afterStaffRender = async function () {
  if (_afterStaffRender) await _afterStaffRender();
  if (currentAdmin?.role !== 'owner') return;
  let s;
  try { s = await api('/business?resource=messages'); } catch (_) { return; }
  document.getElementById('messages-card')?.remove();
  const ok = (v) => v ? badge('Set', 'success') : badge('Missing', 'danger');
  document.getElementById('page-staff').insertAdjacentHTML('beforeend', `<div class="card" id="messages-card" style="margin-top:20px;">
    <h3 style="font-size:16px; margin-bottom:6px;">Automatic SMS ${s.sms_ready ? badge('On', 'success') : badge('Off', 'warn')}</h3>
    <p style="font-size:13px; color:var(--muted); margin-bottom:10px;">When on: the owner gets the day's summary at 8 pm, customers more than 7 days late get a polite reminder on Mondays (once a week at most), and customers get an SMS when their job is ready.</p>
    <div style="display:grid; grid-template-columns:auto 1fr; gap:6px 12px; font-size:13.5px; margin-bottom:10px;">
      <span>AT_USERNAME + AT_API_KEY</span><span>${ok(s.sms_ready)} <span style="color:var(--muted)">Africa's Talking account</span></span>
      <span>OWNER_PHONE</span><span>${ok(s.owner_phone_set)} <span style="color:var(--muted)">receives the 8 pm summary</span></span>
      <span>CRON_SECRET</span><span>${ok(s.cron_secret_set)} <span style="color:var(--muted)">any long random text; lets Vercel run the daily job</span></span>
    </div>
    <p style="font-size:12.5px; color:var(--muted);">Add these in Vercel → baraka-mini-hardware-admini → Settings → Environment Variables (Production), then redeploy.</p>
    ${s.recent.length ? `<h4 style="font-size:13px; margin:12px 0 6px;">Recent messages</h4>${s.recent.slice(0, 8).map(m => `<div style="font-size:12.5px; padding:4px 0; border-bottom:1px solid var(--line);">${niceDate(m.sent_at)} · ${escapeHtml(m.kind)} → ${escapeHtml(m.to_phone)} · ${escapeHtml(m.status)}</div>`).join('')}` : ''}
  </div>`);
};

/* ═══════════ Routing ═══════════ */
const _onPageOpenMore = window.onPageOpen;
window.onPageOpen = function (page) {
  _onPageOpenMore(page);
  if (page === 'jobs') renderJobs('open');
  if (page === 'layaways') renderLayaways('open');
  if (page === 'deliveries') renderDeliveries('open');
  if (page === 'website') renderWebsite();
};

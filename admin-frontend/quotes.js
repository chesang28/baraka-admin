/* Baraka admin — quotations, rebuilt: pick an existing customer, agreed prices, labour/other lines,
   discount, notes and validity; a link the customer opens and accepts; follow-ups; turn into a
   sale and/or a job; edit, copy, mark lost. Loaded after pack.js. */

const QUOTE_DAYS = [7, 14, 30];
let quotesCache = [];
let quoteFilter = 'open';
let quoteSearch = '';
const kenyaDay = () => todayKE();
const daysBetween = (a, b) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86400000);

function quoteState(q) {
  if (q.order_id || q.job_id || q.status === 'accepted') return 'won';
  if (q.status === 'declined') return 'lost';
  if (q.valid_until && q.valid_until < kenyaDay()) return 'expired';
  return 'open';
}
// Open quotes 3+ days old that were not chased in the last 3 days.
function needsFollowUp(q) {
  if (quoteState(q) !== 'open') return false;
  const last = (q.followed_up_at || q.created_at).slice(0, 10);
  return daysBetween(last, kenyaDay()) >= 3;
}
const quoteLink = (q) => `${location.origin}/q/${encodeURIComponent(q.public_token || '')}`;

/* ── Pick a customer (search existing, or add new) ── */
async function pickCustomer(onPick, { allowNone = true } = {}) {
  await ensureCustomers();
  const m = openModal({ title: 'Choose the customer',
    body: `<div class="field"><input name="q" placeholder="Search name or phone…" autocomplete="off"></div>
      <div class="field-row"><div class="field"><input name="nn" placeholder="New customer: name" maxlength="120"></div>
        <div class="field"><input name="np" placeholder="Phone" maxlength="20"></div></div>
      <button type="button" class="btn btn-ghost" style="width:100%; margin:-4px 0 10px;" id="pc-add">+ Save as a new customer</button>
      <div id="pc-list" style="max-height:300px; overflow:auto;"></div>
      ${allowNone ? '<button type="button" class="btn btn-ghost btn-sm" style="width:auto; margin-top:10px;" id="pc-none">Walk-in (no saved customer)</button>' : ''}` });
  const draw = () => {
    const q = m.form.elements.q.value.trim().toLowerCase(), digits = q.replace(/\D/g, '');
    const list = (allCustomers || []).filter(c => !q || c.name.toLowerCase().includes(q) || (digits.length >= 3 && String(c.phone || '').replace(/\D/g, '').includes(digits))).slice(0, 40);
    m.form.querySelector('#pc-list').innerHTML = list.map(c => `<div data-pc="${Number(c.id)}" style="padding:10px 8px; border-bottom:1px solid var(--line); cursor:pointer;">
      <b>${escapeHtml(c.name)}</b>${c.customer_type === 'trade' ? ' ' + badge('Trade', 'success') : ''} <span style="color:var(--muted); font-size:12.5px;">${escapeHtml(c.phone || '')}</span></div>`).join('')
      || `<p style="color:var(--muted); font-size:13.5px; padding:6px;">No match — add them as a new customer above.</p>`;
  };
  m.form.elements.q.addEventListener('input', () => {
    const v = m.form.elements.q.value.trim();
    if (/^\+?\d[\d\s]{5,}$/.test(v)) m.form.elements.np.value = v; else m.form.elements.nn.value = v;
    draw();
  });
  m.form.querySelector('#pc-list').addEventListener('click', (e) => {
    const row = e.target.closest('[data-pc]');
    if (row) { onPick(allCustomers.find(c => c.id === Number(row.dataset.pc))); m.close(); }
  });
  m.form.querySelector('#pc-add').addEventListener('click', async () => {
    const name = m.form.elements.nn.value.trim(), phone = m.form.elements.np.value.trim();
    if (name.length < 2) return showToast('Type the new customer\'s name.', 'error');
    try {
      const c = await api('/customers', { method: 'POST', body: JSON.stringify({ name, phone }) });
      allCustomers.push(c); onPick(c); m.close(); showToast(`${c.name} saved.`);
    } catch (err) { showToast(err.message, 'error'); }
  });
  m.form.querySelector('#pc-none')?.addEventListener('click', () => { onPick(null); m.close(); });
  draw(); m.form.elements.q.focus();
}

/* ── Quote editor ── */
let qe = null; // { id, customer, name, phone, lines: [{kind, product_id, name, qty, price, list, unit}], discount, days, valid_until, notes }
function lineTotal(l) { return Math.round(Number(l.qty || 0) * Number(l.price || 0) * 100) / 100; }
function qeTotals() {
  const sub = qe.lines.reduce((s, l) => s + lineTotal(l), 0);
  return { sub, total: Math.max(0, sub - Number(qe.discount || 0)) };
}
async function openQuoteEditor(existing) {
  await Promise.all([ensureProducts(), ensureCustomers()]);
  qe = existing ? {
    id: existing.id, number: existing.quote_number,
    customer: existing.customer_id ? (allCustomers.find(c => c.id === existing.customer_id) || null) : null,
    name: existing.customer_name, phone: existing.customer_phone || '',
    lines: (existing.items || []).map(i => {
      const p = allProducts.find(x => x.id === i.product_id);
      return { kind: i.kind || 'product', product_id: i.product_id, name: i.product_name, qty: Number(i.quantity), price: Number(i.unit_price), list: i.list_price != null ? Number(i.list_price) : null, unit: p?.unit || '' };
    }),
    discount: Number(existing.discount) || 0, valid_until: existing.valid_until, notes: existing.notes || '',
  } : { id: null, customer: null, name: '', phone: '', lines: [], discount: 0, days: 14, notes: '' };
  goToPage('new-quote');
  drawQuoteEditor();
}
function drawQuoteEditor() {
  const page = document.getElementById('page-new-quote');
  const t = qeTotals();
  const c = qe.customer;
  page.innerHTML = `${pageHead(qe.id ? `Edit quote ${escapeHtml(qe.number)}` : 'New quotation', 'Shop items at agreed prices, plus labour or anything else; the customer gets a link to see and accept it')}
  <div class="grid-2" style="align-items:start;">
    <div class="card">
      <div class="field"><label>Add shop items</label><input id="qe-search" placeholder="Search products…" autocomplete="off"></div>
      <div id="qe-results" style="display:none; max-height:220px; overflow:auto; border:1px solid var(--line); border-radius:8px; margin:-6px 0 12px;"></div>
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
        <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-qe-custom="Labour">+ Labour</button>
        <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-qe-custom="Transport / delivery">+ Transport</button>
        <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-qe-custom="">+ Other line</button></div>
      <div id="qe-lines">${qe.lines.length ? qe.lines.map((l, i) => `<div style="padding:10px 0; border-bottom:1px solid var(--line);">
        <div style="display:flex; justify-content:space-between; gap:8px; align-items:center;">
          ${l.kind === 'custom' ? `<input data-qe-name="${i}" value="${escapeHtml(l.name)}" placeholder="Description (e.g. Labour: re-upholster 3-seater)" maxlength="150" style="flex:1;">`
            : `<b style="font-size:14px;">${escapeHtml(l.name)}</b>`}
          <button type="button" class="icon-btn" data-qe-x="${i}" aria-label="Remove">&times;</button></div>
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px; margin-top:6px; align-items:end; font-size:12.5px;">
          <label style="color:var(--muted);">Qty${l.unit ? ` (${escapeHtml(unitShort(l.unit))})` : ''}<input type="number" min="0.01" step="0.5" value="${l.qty}" data-qe-qty="${i}" style="width:100%;"></label>
          <label style="color:var(--muted);">Price each${l.kind !== 'custom' && l.list != null && Number(l.price) !== Number(l.list) ? ` <span style="color:var(--gold-deep)">(list ${money(l.list)})</span>` : ''}<input type="number" min="0" step="1" value="${l.price}" data-qe-price="${i}" style="width:100%;"></label>
          <div style="text-align:right; font-weight:700; font-size:14px;">${money(lineTotal(l))}</div></div></div>`).join('')
        : '<p style="color:var(--muted); font-size:14px; text-align:center; padding:20px 0;">Search above to add items, or add labour / other lines.</p>'}</div>
    </div>
    <div>
      <div class="card" style="margin-bottom:16px;">
        <h3 style="font-size:14px; margin-bottom:10px;">Customer</h3>
        <div id="qe-customer" style="display:flex; justify-content:space-between; align-items:center; background:var(--cream); border:1px dashed var(--line); border-radius:8px; padding:12px 14px; cursor:pointer;">
          <span style="font-size:13.5px;">${c ? `<b>${escapeHtml(c.name)}</b> ${escapeHtml(c.phone || '')}` : qe.name ? `${escapeHtml(qe.name)} ${escapeHtml(qe.phone)} <span style="color:var(--muted)">(not saved)</span>` : '<span style="color:var(--muted)">Choose or add a customer</span>'}</span><span>⌕</span></div>
      </div>
      <div class="card">
        <div class="field-row"><div class="field"><label>Discount (KSh)</label><input type="number" min="0" step="10" id="qe-discount" value="${qe.discount || ''}" placeholder="0"></div>
          <div class="field"><label>Price held for</label><select id="qe-days">${qe.id && qe.valid_until ? `<option value="keep">until ${niceDate(qe.valid_until)}</option>` : ''}${QUOTE_DAYS.map(d => `<option value="${d}" ${!qe.id && d === (qe.days || 14) ? 'selected' : ''}>${d} days</option>`).join('')}</select></div></div>
        <div class="field"><label>Notes for the customer (optional)</label><textarea id="qe-notes" rows="3" maxlength="1000" placeholder="e.g. Fabric colour grey velvet. Delivery within Kabarnet included. 50% deposit to start.">${escapeHtml(qe.notes || '')}</textarea></div>
        ${Number(qe.discount) > 0 ? `<div style="display:flex; justify-content:space-between; font-size:13.5px; color:var(--muted);"><span>Before discount</span><span>${money(t.sub)}</span></div>` : ''}
        <div style="display:flex; justify-content:space-between; align-items:baseline; margin:6px 0 14px;"><span style="font-size:13px; color:var(--muted);">${qe.lines.length} line${qe.lines.length === 1 ? '' : 's'}</span>
          <span style="font-family:'Fraunces',serif; font-size:24px;">${money(t.total)}</span></div>
        <div class="form-error" id="qe-error"></div>
        <button class="btn btn-ghost" style="width:100%; margin-bottom:8px;" id="qe-cancel">Cancel</button>
        <button class="btn btn-ghost" style="width:100%; margin-bottom:8px;" id="qe-save">Save</button>
        <button class="btn btn-primary" id="qe-send">Save & send on WhatsApp</button>
      </div>
    </div>
  </div>`;
}
function qeAddProduct(p) {
  const c = qe.customer;
  const list = c && c.customer_type === 'trade' && Number(p.trade_price) > 0 ? Number(p.trade_price) : Number(p.price);
  const have = qe.lines.find(l => l.product_id === p.id);
  if (have) have.qty = Number(have.qty) + 1;
  else qe.lines.push({ kind: 'product', product_id: p.id, name: p.name, qty: 1, price: list, list, unit: p.unit, auto: true });
  drawQuoteEditor();
}
async function saveQuote(send) {
  const err = document.getElementById('qe-error');
  err.style.display = 'none';
  const fail = (m) => { err.textContent = m; err.style.display = 'block'; };
  if (!qe.lines.length) return fail('Add at least one line.');
  if (qe.lines.some(l => l.kind === 'custom' && !String(l.name).trim())) return fail('Give every labour / other line a description.');
  if (!qe.customer && !qe.name) return fail('Choose the customer (or "Walk-in").');
  const days = document.getElementById('qe-days').value;
  const body = {
    customer_id: qe.customer?.id || null, customer_name: qe.customer?.name || qe.name || 'Walk-in Customer', customer_phone: qe.customer?.phone || qe.phone || null,
    items: qe.lines.map(l => l.kind === 'custom' ? { kind: 'custom', name: l.name, quantity: Number(l.qty), price: Number(l.price) }
      : { product_id: l.product_id, quantity: Number(l.qty), price: Number(l.price) }),
    discount: Number(document.getElementById('qe-discount').value) || 0, notes: document.getElementById('qe-notes').value,
    ...(days === 'keep' ? {} : { valid_days: Number(days), valid_until: undefined }),
    branch_id: window.sellingBranchId ? sellingBranchId() : undefined,
  };
  try {
    const saved = qe.id ? await api(`/quotations?id=${qe.id}`, { method: 'PUT', body: JSON.stringify(body) })
      : await api('/quotations', { method: 'POST', body: JSON.stringify(body) });
    showToast(`Quote ${saved.quote_number} saved — ${money(saved.total_amount)}.`);
    if (send) await sendQuoteWhatsApp(saved);
    qe = null; goToPage('quotations');
  } catch (e) { fail(e.message); }
}
async function sendQuoteWhatsApp(q) {
  if (!q.public_token) { try { q.public_token = (await api(`/quotations?id=${q.id}&action=link`, { method: 'POST', body: '{}' })).token; } catch (_) { /* link optional */ } }
  const first = String(q.customer_name || '').split(' ')[0];
  openWhatsApp(q.customer_phone || '', `Habari ${first}, here is your quotation ${q.quote_number} from Baraka West Mini Hardware: *${money(q.total_amount)}*` +
    `${q.valid_until ? `, price held until ${niceDate(q.valid_until)}` : ''}.\nSee the details and accept it here: ${quoteLink(q)}\nAsante!`);
}
document.getElementById('page-new-quote')?.addEventListener('input', (e) => {
  if (!qe) return;
  const t = e.target, d = t.dataset;
  if (t.id === 'qe-search') {
    const q = t.value.trim().toLowerCase(), box = document.getElementById('qe-results');
    if (!q) { box.style.display = 'none'; return; }
    const hits = allProducts.filter(p => p.is_active !== false && (p.name.toLowerCase().includes(q) || p.barcode === t.value.trim())).slice(0, 8);
    box.style.display = 'block';
    box.innerHTML = hits.length ? hits.map(p => `<div data-qe-add="${Number(p.id)}" style="display:flex; justify-content:space-between; padding:9px 12px; border-bottom:1px solid var(--line); cursor:pointer; font-size:13.5px;">
      <span>${escapeHtml(p.name)} <span style="color:var(--muted); font-size:12px;">${qtyLabel(p.stock_quantity, p.unit)} in stock</span></span><b>${money(p.price)}</b></div>`).join('')
      : '<div style="padding:10px 12px; color:var(--muted); font-size:13.5px;">No product — add it as an "Other line".</div>';
    return;
  }
  const refresh = () => { // update totals without losing focus
    const tt = qeTotals();
    const big = document.querySelector('#page-new-quote span[style*="font-size:24px"]');
    if (big) big.textContent = money(tt.total);
  };
  if (d.qeQty) {
    const l = qe.lines[d.qeQty]; l.qty = Number(t.value);
    // Until the price is typed by hand, it follows the bulk price for the quantity.
    if (l.kind === 'product' && l.auto !== false && window.bulkUnitPrice) l.price = bulkUnitPrice(l.product_id, l.qty, l.list);
    refresh();
  }
  if (d.qePrice) { qe.lines[d.qePrice].price = Number(t.value); qe.lines[d.qePrice].auto = false; refresh(); }
  if (d.qeName) qe.lines[d.qeName].name = t.value;
  if (t.id === 'qe-discount') { qe.discount = Number(t.value) || 0; refresh(); }
  if (t.id === 'qe-notes') qe.notes = t.value;
});
document.getElementById('page-new-quote')?.addEventListener('change', (e) => {
  if (!qe) return;
  if (e.target.dataset.qeQty || e.target.dataset.qePrice || e.target.id === 'qe-discount') drawQuoteEditor();
});
document.getElementById('page-new-quote')?.addEventListener('click', (e) => {
  if (!qe) return;
  const add = e.target.closest('[data-qe-add]'), x = e.target.closest('[data-qe-x]'), cu = e.target.closest('[data-qe-custom]');
  if (add) return qeAddProduct(allProducts.find(p => p.id === Number(add.dataset.qeAdd)));
  if (x) { qe.lines.splice(Number(x.dataset.qeX), 1); return drawQuoteEditor(); }
  if (cu) {
    qe.lines.push({ kind: 'custom', product_id: null, name: cu.dataset.qeCustom ? `${cu.dataset.qeCustom}: ` : '', qty: 1, price: 0, list: null, unit: '' });
    drawQuoteEditor();
    const inputs = document.querySelectorAll('[data-qe-name]'); inputs[inputs.length - 1]?.focus();
    return;
  }
  if (e.target.closest('#qe-customer')) return pickCustomer((c) => {
    qe.customer = c; if (!c) { qe.name = 'Walk-in Customer'; qe.phone = ''; }
    // Trade customers get trade prices on lines still at the list price.
    qe.lines.forEach(l => { if (l.kind === 'product' && Number(l.price) === Number(l.list)) {
      const p = allProducts.find(x => x.id === l.product_id);
      if (p) { l.list = c && c.customer_type === 'trade' && Number(p.trade_price) > 0 ? Number(p.trade_price) : Number(p.price); l.price = l.list; } } });
    drawQuoteEditor();
  });
  if (e.target.id === 'qe-cancel') { qe = null; goToPage('quotations'); }
  if (e.target.id === 'qe-save') saveQuote(false);
  if (e.target.id === 'qe-send') saveQuote(true);
});

/* ── Quotations list ── */
async function loadQuotations() {
  const page = document.getElementById('page-quotations');
  page.innerHTML = `${pageHead('Quotations', 'Prices for customers — send a link, follow up, turn into a sale or a job',
      '<button class="btn btn-primary" style="background:var(--gold-deep); width:auto;" id="q-new">+ New quotation</button>')}
    <div class="grid-4" id="q-stats" style="margin-bottom:16px;"></div>
    <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center; margin-bottom:14px;">
      <div class="filter-pills" id="q-filters"></div>
      <input id="q-search" placeholder="Search customer or quote number…" value="${escapeHtml(quoteSearch)}" style="flex:1; min-width:200px;"></div>
    <div id="q-list"><p style="color:var(--muted)">Loading…</p></div>`;
  document.getElementById('q-new').addEventListener('click', () => openQuoteEditor());
  document.getElementById('q-search').addEventListener('input', (e) => { quoteSearch = e.target.value; drawQuoteList(); });
  try { quotesCache = await api('/quotations'); } catch (err) { return showToast(err.message, 'error'); }
  drawQuoteList();
}
function drawQuoteList() {
  const today = kenyaDay(), month = today.slice(0, 7);
  const open = quotesCache.filter(q => quoteState(q) === 'open');
  const follow = quotesCache.filter(needsFollowUp);
  const won = quotesCache.filter(q => quoteState(q) === 'won');
  const recent = quotesCache.filter(q => daysBetween(q.created_at, today) <= 90 && quoteState(q) !== 'open');
  const rate = recent.length ? Math.round(100 * recent.filter(q => quoteState(q) === 'won').length / recent.length) : null;
  document.getElementById('q-stats').innerHTML = `
    <div class="stat-card"><div class="label">Open quotes</div><div class="value">${money(open.reduce((s, q) => s + Number(q.total_amount), 0))}</div><div style="font-size:12px; color:var(--muted);">${open.length} waiting</div></div>
    <div class="stat-card"><div class="label">To follow up</div><div class="value" style="color:${follow.length ? 'var(--danger)' : 'inherit'}">${follow.length}</div><div style="font-size:12px; color:var(--muted);">3+ days, no answer</div></div>
    <div class="stat-card"><div class="label">Won this month</div><div class="value">${money(won.filter(q => (q.updated_at || q.created_at).slice(0, 7) === month).reduce((s, q) => s + Number(q.total_amount), 0))}</div></div>
    <div class="stat-card"><div class="label">Win rate (90 days)</div><div class="value">${rate === null ? '—' : rate + '%'}</div></div>`;
  const F = [['follow', `To follow up (${follow.length})`], ['open', 'Open'], ['won', 'Won'], ['lost', 'Lost & expired'], ['all', 'All']];
  document.getElementById('q-filters').innerHTML = F.map(([k, l]) => `<button class="pill ${quoteFilter === k ? 'active' : ''}" data-qf="${k}">${l}</button>`).join('');
  const s = quoteSearch.trim().toLowerCase();
  const list = quotesCache.filter(q => (quoteFilter === 'all' || (quoteFilter === 'follow' ? needsFollowUp(q) : quoteFilter === 'lost' ? ['lost', 'expired'].includes(quoteState(q)) : quoteState(q) === quoteFilter))
    && (!s || `${q.quote_number} ${q.customer_name} ${q.customer_phone || ''}`.toLowerCase().includes(s)));
  document.getElementById('q-list').innerHTML = list.length ? list.map(q => {
    const st = quoteState(q);
    const age = daysBetween(q.created_at, today);
    const items = (q.quotation_items || []);
    return `<div class="card" data-q="${Number(q.id)}" style="margin-bottom:10px; cursor:pointer;">
      <div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap;">
        <div><b>${escapeHtml(q.quote_number)} · ${escapeHtml(q.customer_name)}</b>
          ${st === 'won' ? badge(q.job_id && !q.order_id ? 'Job' : 'Won', 'success') : st === 'lost' ? badge('Lost', 'danger') : st === 'expired' ? badge('Expired', 'danger') : badge('Open', 'warn')}
          ${q.accepted_online_at && st === 'open' ? badge('Customer accepted ✓', 'success') : ''}${needsFollowUp(q) ? ' ' + badge('Follow up', 'danger') : ''}
          <div style="font-size:12.5px; color:var(--muted); margin-top:3px;">${age === 0 ? 'today' : age === 1 ? 'yesterday' : `${age} days ago`}${q.valid_until && st === 'open' ? ` · held until ${niceDate(q.valid_until)}` : ''}${q.follow_ups ? ` · followed up ${q.follow_ups}×` : ''}
            · ${escapeHtml(items.slice(0, 3).map(i => i.product_name).join(', '))}${items.length > 3 ? '…' : ''}</div></div>
        <div style="font-family:'Fraunces',serif; font-size:20px;">${money(q.total_amount)}</div></div></div>`;
  }).join('') : `<div class="card"><p style="color:var(--muted); font-size:14px;">${quoteFilter === 'follow' ? 'Nothing to follow up — well done.' : 'No quotations here.'}</p></div>`;
}
document.getElementById('page-quotations')?.addEventListener('click', (e) => {
  const f = e.target.closest('[data-qf]'), row = e.target.closest('[data-q]');
  if (f) { quoteFilter = f.dataset.qf; drawQuoteList(); }
  if (row) openQuoteDetail(Number(row.dataset.q));
});

async function openQuoteDetail(id) {
  let q;
  try { q = await api(`/quotations?id=${id}`); } catch (err) { return showToast(err.message, 'error'); }
  const st = quoteState(q);
  const sub = q.items.reduce((s, i) => s + Number(i.line_total), 0);
  const bal = q.customer_id ? await depositBalance(q.customer_id, true) : 0;
  const m = openModal({ title: `${q.quote_number} · ${q.customer_name}`, wide: true,
    body: `<div style="font-size:13px; color:var(--muted); margin:-6px 0 10px;">${niceDate(q.created_at)}${q.valid_until ? ` · held until ${niceDate(q.valid_until)}` : ''}${q.customer_phone ? ' · ' + escapeHtml(q.customer_phone) : ''}
        ${q.accepted_online_at ? `<br><b style="color:var(--success);">Customer accepted online on ${niceDate(q.accepted_online_at)}</b>` : ''}${q.decline_reason ? `<br>Lost: ${escapeHtml(q.decline_reason)}` : ''}${bal > 0 ? `<br><b style="color:var(--success);">Deposit held: ${money(bal)}</b>` : ''}</div>
      ${q.items.map(i => `<div style="display:flex; justify-content:space-between; gap:8px; font-size:13.5px; padding:6px 0; border-bottom:1px solid var(--line);">
        <span>${fmtQty(i.quantity)} × ${escapeHtml(i.product_name)}${i.kind === 'custom' ? ' ' + badge('labour / other', 'warn') : ''}${i.list_price != null && Number(i.unit_price) < Number(i.list_price) ? ` <span style="color:var(--muted); font-size:12px;">(list ${money(i.list_price)})</span>` : ''}</span>
        <b>${money(i.line_total)}</b></div>`).join('')}
      ${Number(q.discount) > 0 ? `<div style="display:flex; justify-content:space-between; font-size:13.5px; padding:6px 0;"><span>Discount</span><span>− ${money(q.discount)}</span></div>` : ''}
      <div style="display:flex; justify-content:space-between; font-size:16px; padding:8px 0;"><b>Total</b><b>${money(q.total_amount)}</b></div>
      ${q.notes ? `<p style="font-size:13.5px; white-space:pre-line; background:var(--cream); padding:10px; border-radius:8px;">${escapeHtml(q.notes)}</p>` : ''}
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:12px;">
        <button type="button" class="btn btn-primary btn-sm" style="width:auto;" data-qa="send">Send on WhatsApp</button>
        ${st === 'open' ? `<button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-qa="follow">Follow up</button>` : ''}
        <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-qa="pdf">PDF</button>
        ${st === 'open' || st === 'expired' || st === 'lost' ? `<button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-qa="edit">Edit</button>` : ''}
        <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-qa="copy">Copy</button>
        ${st === 'open' ? `<button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-qa="deposit">Take deposit</button>
          ${q.items.some(i => i.kind !== 'custom') ? `<button type="button" class="btn btn-primary btn-sm" style="width:auto; background:var(--success);" data-qa="sale">Turn into sale</button>` : ''}
          <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-qa="job">Make it a job</button>
          <button type="button" class="btn btn-ghost btn-sm" style="width:auto; color:var(--danger);" data-qa="lost">Mark lost</button>` : ''}
        ${q.order_id ? `<span style="font-size:13px; align-self:center;">Sale recorded.</span>` : ''}${q.job_id ? `<button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-qa="openjob">Open JOB-${Number(q.job_id)}</button>` : ''}
      </div>` });
  m.wrap.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-qa]')?.dataset.qa;
    if (!a) return;
    try {
      if (a === 'send') await sendQuoteWhatsApp(q);
      if (a === 'follow') {
        const first = String(q.customer_name).split(' ')[0];
        openWhatsApp(q.customer_phone || '', `Habari ${first}, this is Baraka West Mini Hardware following up on your quotation ${q.quote_number} (${money(q.total_amount)}).` +
          ` The price is held until ${niceDate(q.valid_until)}. Shall we go ahead? You can see it here: ${quoteLink(q)}`);
        await api(`/quotations?id=${q.id}&action=followup`, { method: 'POST', body: '{}' });
        m.close(); loadQuotations();
      }
      if (a === 'pdf') downloadQuotePDF(q.id);
      if (a === 'edit') { m.close(); openQuoteEditor(q); }
      if (a === 'copy') { const c = await api(`/quotations?id=${q.id}&action=duplicate`, { method: 'POST', body: '{}' }); m.close(); showToast(`Copied as ${c.quote_number}.`); openQuoteEditor(await api(`/quotations?id=${c.id}`)); }
      if (a === 'deposit') { m.close(); depositForQuote(q.id); }
      if (a === 'sale') { m.close(); convertQuote(q.id); }
      if (a === 'job') { m.close(); quoteToJob(q, bal); }
      if (a === 'openjob') { m.close(); goToPage('jobs'); }
      if (a === 'lost') {
        const reason = prompt('Why was it lost? (e.g. price too high, bought elsewhere, no answer)', '');
        if (reason === null) return;
        await api(`/quotations?id=${q.id}&action=status`, { method: 'POST', body: JSON.stringify({ status: 'declined', reason }) });
        m.close(); loadQuotations();
      }
    } catch (err) { showToast(err.message, 'error'); }
  });
}

function quoteToJob(q, depositHeld) {
  openModal({ title: `Make ${q.quote_number} a job`, submitLabel: 'Create job',
    body: `<p style="font-size:13.5px; color:var(--muted); margin:-4px 0 12px;">For work you make: upholstery, cushions, headboards. The job is priced at ${money(q.total_amount)}; take materials from stock on the job as you use them.</p>
      <div class="field"><label>What is being made</label><input name="title" maxlength="150" required value="${escapeHtml(q.items[0]?.product_name || '')}"></div>
      <div class="field"><label>Ready by (optional)</label><input name="due" type="date" min="${todayKE()}"></div>
      ${depositHeld > 0 ? `<label style="display:flex; gap:10px; background:#E4EFE7; border-radius:8px; padding:10px 12px; font-size:13.5px;"><input type="checkbox" name="dep" checked>
        <span>Use the customer's deposit of <b>${money(depositHeld)}</b> as the job's first payment.</span></label>` : ''}`,
    onSubmit: async (form) => {
      const r = await api(`/quotations?id=${q.id}&action=job`, { method: 'POST', body: JSON.stringify({ title: form.elements.title.value, due_date: form.elements.due.value || null,
        use_deposit: form.elements.dep?.checked ? depositHeld : 0 }) });
      if (q.customer_id) depositCache.delete(String(q.customer_id));
      showToast(`JOB-${r.job.id} created${r.deposit?.used ? ` — ${money(r.deposit.used)} paid from the deposit` : ''}.${r.deposit?.error ? ' ' + r.deposit.error : ''}`);
      loadQuotations();
    } });
}

// Turn into a sale: shop items at the quoted prices; labour / other lines become a job.
async function convertQuote(id, allowOverLimit, allowBelowCost) {
  let q = null, bal = 0;
  try { q = await api(`/quotations?id=${Number(id)}`); bal = q.customer_id ? await depositBalance(q.customer_id, true) : 0; } catch (err) { return showToast(err.message, 'error'); }
  const custom = q.items.filter(i => i.kind === 'custom');
  openModal({ title: `Turn ${q.quote_number} into a sale`, submitLabel: 'Record sale',
    body: `<p style="font-size:13.5px; color:var(--muted); margin:-4px 0 12px;">Shop items leave stock now at the quoted prices.${custom.length ? ` The labour / other lines (${custom.map(i => escapeHtml(i.product_name)).join(', ')}) become a job you can track.` : ''}</p>
      ${bal > 0 ? `<label style="display:flex; gap:10px; background:#E4EFE7; border-radius:8px; padding:10px 12px; margin-bottom:12px; font-size:13.5px;">
        <input type="checkbox" name="use_dep" checked> <span><b>${escapeHtml(q.customer_name)} has ${money(bal)} on deposit.</b> Use it for this sale.</span></label>` : ''}
      <div class="field"><label>How is the rest paid?</label>
        <select name="method"><option value="cash">Cash — paid now</option><option value="mpesa">M-Pesa — paid now</option>
          <option value="bank">Bank — paid now</option><option value="credit">Credit — customer pays later</option></select></div>
      <div class="field"><label>M-Pesa code (optional)</label><input name="mpesa" maxlength="40"></div>`,
    onSubmit: async (form) => {
      const send = (over, below) => api(`/quotations?id=${id}&action=convert`, { method: 'POST',
        body: JSON.stringify({ payment_method: val(form, 'method'), mpesa_reference: val(form, 'mpesa') || undefined, allow_over_limit: over, allow_below_cost: below,
          use_deposit: form.elements.use_dep?.checked ? bal : undefined }) });
      let result, over = allowOverLimit === true, below = allowBelowCost === true;
      for (let i = 0; i < 3 && !result; i++) {
        try { result = await send(over, below); }
        catch (err) {
          if (err.data?.code === 'CREDIT_LIMIT' && !over && isBackOffice() && confirm(`${err.message}\n\nSell anyway?`)) { over = true; continue; }
          if (err.data?.code === 'BELOW_COST' && !below && isBackOffice() && confirm(`${err.message}\n\nSell at the quoted price anyway?`)) { below = true; continue; }
          throw err;
        }
      }
      if (q.customer_id) depositCache.delete(String(q.customer_id));
      showToast(`Sale ${result.order_number} recorded — ${money(result.total_amount)}${result.deposit_used ? ` (${money(result.deposit_used)} from deposit)` : ''}${result.job_id ? `. JOB-${result.job_id} created for ${money(result.job_amount)} of labour.` : ''}`);
      allProducts = [];
      loadQuotations();
    } });
}

/* ── Wire the old buttons to the new screens ── */
(function takeOverQuoteButtons() {
  const btn = document.getElementById('new-quote-btn');
  if (btn) { const c = btn.cloneNode(true); btn.replaceWith(c); c.addEventListener('click', () => openQuoteEditor()); }
})();
// The old new-quote screen loader is replaced by the editor above.
function loadProductsForQuote() { return ensureProducts(); }
const _onPageOpenQuotes = window.onPageOpen;
window.onPageOpen = function (page) {
  _onPageOpenQuotes(page);
  if (page === 'new-quote' && !qe) openQuoteEditor();
};

// Inputs inside the editor and list are not in ".field" blocks, so give them the app's input look.
document.head.insertAdjacentHTML('beforeend', `<style>
  #qe-lines input, #q-search, #page-website input[type=time] { padding:9px 11px; border:1px solid var(--line); border-radius:8px; background:var(--cream); color:var(--charcoal); font:inherit; font-size:14px; min-width:0; }
  #qe-lines input:focus, #q-search:focus { outline:2px solid var(--gold); outline-offset:1px; }
</style>`);

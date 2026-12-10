/* Baraka admin — back-office screens (one branch).
   Loaded after the main script in index.html and uses its helpers:
   api(), money(), escapeHtml(), showToast(), goToPage(), currentAdmin,
   allProducts, allCustomers, posCart, renderPosCart(), loadQuotations(), loadCredit(). */

/* ═══════════ Shared helpers ═══════════ */
const UNIT_SHORT = { piece: 'pc', metre: 'm', kg: 'kg', bag: 'bag', roll: 'roll', sheet: 'sheet', litre: 'L', pair: 'pair', box: 'box', set: 'set', length: 'length' };
const EXPENSE_CATEGORIES = [
  'Rent', 'Electricity & Water', 'Transport & Delivery', 'Salaries & Wages', 'Casual Labour',
  'Airtime & Internet', 'Repairs & Maintenance', 'Licences & Fees', 'Packaging', 'Meals & Tea',
  'Bank & M-Pesa Charges', 'Other',
];
const METHOD_LABEL = { cash: 'Cash', mpesa: 'M-Pesa', bank: 'Bank', credit: 'Credit', invoice: 'Invoice', unrecorded: 'Other' };

function unitShort(unit) { return UNIT_SHORT[unit] || 'pc'; }
function fmtQty(q) { return Number(q || 0).toLocaleString('en-KE', { maximumFractionDigits: 2 }); }
function qtyLabel(q, unit) { return `${fmtQty(q)} ${unitShort(unit)}`; }
function todayKE() { return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10); }
function addDays(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10);
}
function niceDate(d) {
  if (!d) return '—';
  return new Date(String(d).length === 10 ? d + 'T00:00:00' : d).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
}
function isBackOffice() { return ['owner', 'manager'].includes(currentAdmin?.role); }
function isOwner() { return currentAdmin?.role === 'owner'; }

// 0712 345 678 / +254712345678 / 712345678 -> 254712345678
function kePhone(phone) {
  let digits = String(phone || '').replace(/[^0-9]/g, '');
  if (digits.startsWith('0')) digits = '254' + digits.slice(1);
  else if (digits.length === 9) digits = '254' + digits;
  return /^254\d{9}$/.test(digits) ? digits : '';
}
function openWhatsApp(phone, text) {
  const num = kePhone(phone);
  window.open(`https://wa.me/${num}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}
function badge(text, kind) { return `<span class="badge badge-${kind}">${escapeHtml(text)}</span>`; }
function empty(text, cols) {
  return cols ? `<tr><td colspan="${cols}" class="empty-state">${escapeHtml(text)}</td></tr>` : `<div class="empty-state">${escapeHtml(text)}</div>`;
}
function pageHead(title, sub, actionHtml) {
  return `<div class="page-head"><div><h2>${escapeHtml(title)}</h2><p>${escapeHtml(sub)}</p></div>${actionHtml || ''}</div>`;
}
function stat(label, value, sub, tone) {
  return `<div class="stat-card"><div class="label">${escapeHtml(label)}</div>
    <div class="value"${tone ? ` style="color:var(--${tone})"` : ''}>${value}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
}

// Small modal built from the page's existing modal styles.
function openModal({ title, body, submitLabel = 'Save', onSubmit, wide = false }) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop open';
  wrap.innerHTML = `
    <div class="modal"${wide ? ' style="max-width:720px;"' : ''} role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
      <div class="modal-head"><h3>${escapeHtml(title)}</h3><button type="button" class="modal-close" aria-label="Close">&times;</button></div>
      <form novalidate>
        <div class="form-error"></div>
        ${body}
        ${onSubmit ? `<div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-close>Cancel</button>
          <button type="submit" class="btn btn-primary">${escapeHtml(submitLabel)}</button>
        </div>` : ''}
      </form>
    </div>`;
  document.body.appendChild(wrap);
  const form = wrap.querySelector('form');
  const errEl = wrap.querySelector('.form-error');
  const close = () => wrap.remove();
  wrap.querySelector('.modal-close').addEventListener('click', close);
  wrap.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!onSubmit) return;
    errEl.style.display = 'none';
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const keepOpen = await onSubmit(form, close);
      if (keepOpen !== true) close();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.style.display = 'block';
    } finally {
      btn.disabled = false;
    }
  });
  const first = form.querySelector('input, select, textarea');
  if (first) first.focus();
  return { wrap, form, close };
}
const val = (form, name) => (form.elements[name]?.value ?? '').trim();

/* ═══════════ Roles: hide what a role may not use (the server enforces it too) ═══════════ */
function applyRole(role) {
  document.querySelectorAll('[data-roles]').forEach(el => {
    const allowed = el.dataset.roles.split(',').includes(role);
    el.style.display = allowed ? '' : 'none';
  });
}
window.applyRole = applyRole;

/* ═══════════ Page routing for the new screens ═══════════ */
window.onPageOpen = function (page) {
  const page403 = { suppliers: isBackOffice, reports: isBackOffice, staff: isOwner, analytics: isBackOffice };
  if (page403[page] && !page403[page]()) { goToPage('dashboard'); return; }
  if (page === 'expenses') renderExpenses();
  if (page === 'cashup') renderCashup();
  if (page === 'suppliers') renderSuppliers();
  if (page === 'reports') renderReports();
  if (page === 'staff') renderStaff();
};

// The dashboard gets extra cards after it loads.
const _loadDashboard = loadDashboard;
loadDashboard = async function () {
  await _loadDashboard();
  renderDashExtra();
};

/* ═══════════ Dashboard extras ═══════════ */
async function renderDashExtra() {
  const box = document.getElementById('dash-extra');
  if (!box) return;
  if (!isBackOffice()) {
    box.innerHTML = `<div class="card" style="margin-bottom:20px; display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
      <span style="flex:1; min-width:180px; font-size:14px; color:var(--muted);">Quick actions</span>
      <button class="btn btn-ghost btn-sm" onclick="goToPage('expenses')">Record an expense</button>
      <button class="btn btn-ghost btn-sm" onclick="goToPage('cashup')">End-of-day cash count</button>
    </div>`;
    return;
  }
  try {
    const [daily, reorder] = await Promise.all([
      api('/business?resource=report&type=daily'),
      api('/business?resource=report&type=reorder'),
    ]);
    const r = daily.report || {};
    const mi = r.money_in || {};
    box.innerHTML = `
      <div class="grid-2" style="margin-bottom:20px;">
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; gap:8px;">
            <h3 style="font-size:16px;">Today in one message</h3>
            <button class="btn btn-primary btn-sm" style="width:auto;" id="send-daily-btn">Send on WhatsApp</button>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px 16px; font-size:13.5px;">
            <span style="color:var(--muted)">Cash received</span><span class="mono">${money(mi.cash)}</span>
            <span style="color:var(--muted)">M-Pesa received</span><span class="mono">${money(mi.mpesa)}</span>
            <span style="color:var(--muted)">Expenses</span><span class="mono">${money(r.expenses)}</span>
            <span style="color:var(--muted)">Net profit</span><span class="mono">${money(r.net_profit)}</span>
            <span style="color:var(--muted)">Customers owe you</span><span class="mono">${money(daily.owed_to_shop)}</span>
            <span style="color:var(--muted)">Overdue customers</span><span class="mono">${daily.overdue_customers}</span>
          </div>
        </div>
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
            <h3 style="font-size:16px;">Reorder soon</h3>
            <button class="btn btn-ghost btn-sm" style="width:auto;" onclick="goToPage('reports')">Full list</button>
          </div>
          ${reorder.length ? reorder.slice(0, 5).map(p => `
            <div style="display:flex; justify-content:space-between; padding:7px 0; border-bottom:1px solid var(--line); font-size:13.5px; gap:10px;">
              <span>${escapeHtml(p.name)} <span style="color:var(--muted); font-size:12px;">${qtyLabel(p.stock, p.unit)} left${p.days_left != null ? ` · ~${fmtQty(p.days_left)} days` : ''}</span></span>
              <span class="mono">buy ${qtyLabel(p.suggested_qty, p.unit)}</span>
            </div>`).join('') : '<p style="color:var(--muted); font-size:14px;">Nothing needs reordering right now.</p>'}
        </div>
      </div>`;
    document.getElementById('send-daily-btn').addEventListener('click', () => openWhatsApp('', dailyText(daily)));
  } catch (err) {
    box.innerHTML = '';
  }
}

function dailyText(d) {
  const r = d.report || {};
  const mi = r.money_in || {};
  const lines = [
    `*Baraka West Mini Hardware — ${niceDate(d.date)}*`,
    `Sales: ${money(r.revenue)} (${r.transactions || 0} sales)`,
    `Money in: cash ${money(mi.cash)}, M-Pesa ${money(mi.mpesa)}${mi.bank ? `, bank ${money(mi.bank)}` : ''}`,
    `Expenses: ${money(r.expenses)}`,
    `Gross profit: ${money(r.gross_profit)} · Net profit: ${money(r.net_profit)}`,
    `Cash expected in drawer: ${money(d.cash?.expected_cash)}`,
    `Customers owe: ${money(d.owed_to_shop)} (${d.overdue_customers} overdue)`,
    `Items to reorder: ${d.reorder_count}`,
  ];
  const top = (r.product_margins || []).slice().sort((a, b) => b.revenue - a.revenue).slice(0, 3);
  if (top.length) lines.push(`Top sellers: ${top.map(t => `${t.product_name} (${money(t.revenue)})`).join(', ')}`);
  return lines.join('\n');
}

/* ═══════════ Till: trade prices and WhatsApp receipts ═══════════ */
function posCustomer() {
  const creditId = document.getElementById('pos-payment')?.value === 'credit' ? document.getElementById('pos-customer')?.value : '';
  const id = creditId || document.getElementById('pos-selected-customer-id')?.value;
  return id ? (allCustomers || []).find(c => String(c.id) === String(id)) : null;
}
function posPrice(item) {
  const c = posCustomer();
  return c && c.customer_type === 'trade' && item.trade_price > 0 ? item.trade_price : item.price;
}
function posTradeNote() {
  const c = posCustomer();
  return c && c.customer_type === 'trade' ? ' · trade prices' : '';
}
['pos-customer', 'pos-payment'].forEach(id => document.getElementById(id)?.addEventListener('change', () => renderPosCart()));
const posSummary = document.getElementById('pos-customer-summary-text');
if (posSummary) new MutationObserver(() => renderPosCart()).observe(posSummary, { childList: true, characterData: true, subtree: true });

document.getElementById('receipt-wa-btn')?.addEventListener('click', () => {
  const r = window.lastReceipt;
  if (!r) return;
  const lines = [
    `*Baraka West Mini Hardware* — receipt ${r.order_number}`,
    ...r.items.map(i => `${fmtQty(i.qty)} ${unitShort(i.unit)} × ${i.name}`),
    `Total: ${money(r.total)}`,
    r.paid ? `Paid: ${METHOD_LABEL[r.method] || r.method}` : `To pay${r.due_date ? ` by ${niceDate(r.due_date)}` : ''} — invoice ${r.invoice_number}`,
    'Thank you for shopping with us!',
  ];
  openWhatsApp(r.customer?.phone, lines.join('\n'));
});

/* ═══════════ Quotes: turn into a sale, duplicate ═══════════ */
async function convertQuote(id, allowOverLimit) {
  openModal({
    title: 'Turn quote into a sale',
    submitLabel: 'Record sale',
    body: `
      <p style="font-size:13.5px; color:var(--muted); margin:-4px 0 14px;">Stock is taken out now, at today's prices.</p>
      <div class="field"><label>How is it being paid?</label>
        <select name="method">
          <option value="cash">Cash — paid now</option><option value="mpesa">M-Pesa — paid now</option>
          <option value="bank">Bank — paid now</option><option value="credit">Credit — customer pays later</option>
        </select></div>
      <div class="field"><label>M-Pesa code (optional)</label><input name="mpesa" maxlength="40"></div>`,
    onSubmit: async (form) => {
      const send = (over) => api(`/quotations?id=${id}&action=convert`, {
        method: 'POST',
        body: JSON.stringify({ payment_method: val(form, 'method'), mpesa_reference: val(form, 'mpesa') || undefined, allow_over_limit: over }),
      });
      let result;
      try {
        result = await send(allowOverLimit === true);
      } catch (err) {
        if (err.data?.code === 'CREDIT_LIMIT' && isBackOffice() && confirm(`${err.message}\n\nSell anyway?`)) result = await send(true);
        else throw err;
      }
      showToast(`Sale ${result.order_number} recorded — ${money(result.total_amount)}`);
      allProducts = [];
      loadQuotations();
    },
  });
}
async function duplicateQuote(id) {
  try {
    const q = await api(`/quotations?id=${id}&action=duplicate`, { method: 'POST', body: '{}' });
    showToast(`Copied as ${q.quote_number} at today's prices.`);
    loadQuotations();
  } catch (err) { showToast(err.message, 'error'); }
}

/* ═══════════ Credit ledger: overdue, statements, reminders ═══════════ */
let debtorsById = new Map();
window.loadDebtorsInfo = async function () {
  try {
    const list = await api('/business?resource=report&type=debtors');
    debtorsById = new Map(list.map(d => [String(d.customer_id), d]));
    document.querySelectorAll('[data-overdue]').forEach(cell => {
      const d = debtorsById.get(cell.dataset.overdue);
      cell.innerHTML = !d ? '' : d.days_overdue > 0
        ? badge(`${d.days_overdue} day${d.days_overdue === 1 ? '' : 's'} late`, d.days_overdue > 30 ? 'danger' : 'warn')
        : (d.oldest_due ? `<span style="font-size:12.5px; color:var(--muted)">due ${niceDate(d.oldest_due)}</span>` : '');
    });
  } catch (_) { /* the table still works without overdue info */ }
};

document.getElementById('credit-tbody')?.addEventListener('click', (e) => {
  const st = e.target.closest('[data-statement]');
  if (st) return openStatement(Number(st.dataset.statement));
  const rm = e.target.closest('[data-remind]');
  if (rm) return sendReminder(Number(rm.dataset.remind));
});

function sendReminder(customerId) {
  const c = allCustomers.find(x => x.id === customerId);
  if (!c) return;
  const d = debtorsById.get(String(customerId));
  const late = d && d.days_overdue > 0 ? ` It was due on ${niceDate(d.oldest_due)}.` : '';
  openWhatsApp(c.phone,
    `Hello ${c.name}, this is Baraka West Mini Hardware, Kabarnet. A friendly reminder that your balance with us is ${money(c.balance)}.${late} ` +
    `You can pay by M-Pesa or at the shop. Thank you for your business!`);
}

async function openStatement(customerId) {
  const c = allCustomers.find(x => x.id === customerId);
  try {
    const rows = await api(`/business?resource=report&type=statement&customer_id=${customerId}`);
    const m = openModal({
      title: `Statement — ${c?.name || ''}`,
      wide: true,
      body: `
        <div class="table-wrap" style="max-height:55vh; overflow:auto;">
          <table><thead><tr><th>Date</th><th>Details</th><th>Bought</th><th>Paid</th><th>Balance</th></tr></thead>
          <tbody>${rows.length ? rows.map(r => `<tr>
            <td>${niceDate(r.entry_date)}</td>
            <td>${escapeHtml(r.reference)} — ${escapeHtml(r.description || '')}</td>
            <td>${Number(r.debit) ? money(r.debit) : ''}</td>
            <td>${Number(r.credit) ? money(r.credit) : ''}</td>
            <td class="mono">${money(r.balance)}</td></tr>`).join('') : empty('No sales or payments yet.', 5)}</tbody></table>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-close>Close</button>
          <button type="button" class="btn btn-primary" id="statement-wa">Send on WhatsApp</button>
        </div>`,
    });
    m.wrap.querySelector('#statement-wa').addEventListener('click', () => {
      const lines = [`*Baraka West Mini Hardware — statement for ${c?.name || ''}*`];
      rows.slice(-15).forEach(r => lines.push(
        `${niceDate(r.entry_date)}: ${r.kind === 'sale' ? 'Bought' : 'Paid'} ${money(Number(r.debit) || Number(r.credit))} (${r.reference})`));
      lines.push(`*Balance: ${money(rows.length ? rows[rows.length - 1].balance : 0)}*`);
      openWhatsApp(c?.phone, lines.join('\n'));
    });
  } catch (err) { showToast(err.message, 'error'); }
}

/* ═══════════ Stock: count, damaged, returned ═══════════ */
async function openStockTake(productId) {
  const p = allProducts.find(x => x.id === productId);
  if (!p) return;
  let history = [];
  try { history = await api(`/business?resource=stock&product_id=${productId}`); } catch (_) { /* optional */ }
  const reasons = { stock_take: 'Counted', damaged: 'Damaged / expired', returned: 'Returned to supplier', correction: 'Correction', purchase: 'Delivery received' };
  openModal({
    title: `Stock — ${p.name}`,
    submitLabel: 'Save count',
    body: `
      <p style="font-size:14px; margin:-4px 0 14px;">The system says <b>${qtyLabel(p.stock_quantity, p.unit)}</b>.</p>
      <div class="field-row">
        <div class="field"><label>Quantity actually on the shelf (${unitShort(p.unit)})</label><input name="qty" type="number" min="0" step="0.01" required value="${Number(p.stock_quantity)}"></div>
        <div class="field"><label>Reason</label><select name="reason">
          <option value="stock_take">Counted (stock-take)</option><option value="damaged">Damaged / expired</option>
          <option value="returned">Returned to supplier</option><option value="correction">Correction</option></select></div>
      </div>
      <div class="field"><label>Note (optional)</label><input name="note" maxlength="300"></div>
      ${history.length ? `<h4 style="font-size:13px; margin:6px 0 8px; color:var(--muted);">Recent changes</h4>
        <div style="max-height:160px; overflow:auto; font-size:12.5px;">${history.slice(0, 10).map(h => `
          <div style="display:flex; justify-content:space-between; padding:5px 0; border-bottom:1px solid var(--line);">
            <span>${niceDate(h.created_at)} · ${escapeHtml(reasons[h.reason] || h.reason)}${h.note ? ' — ' + escapeHtml(h.note) : ''}</span>
            <span class="mono">${Number(h.change) > 0 ? '+' : ''}${fmtQty(h.change)} → ${fmtQty(h.stock_after)}</span></div>`).join('')}</div>` : ''}`,
    onSubmit: async (form) => {
      const r = await api('/business?resource=stock', {
        method: 'POST',
        body: JSON.stringify({ product_id: productId, new_quantity: val(form, 'qty'), reason: val(form, 'reason'), note: val(form, 'note') }),
      });
      showToast(r.change === 0 ? 'Count matches — nothing changed.' : `Stock updated (${r.change > 0 ? '+' : ''}${fmtQty(r.change)} ${unitShort(p.unit)}).`);
      loadProducts();
    },
  });
}

/* ═══════════ Expenses ═══════════ */
async function renderExpenses() {
  const page = document.getElementById('page-expenses');
  const back = isBackOffice();
  page.innerHTML = `${pageHead('Expenses', 'Money spent running the shop — counted against profit')}
    <div class="grid-2">
      <div class="card">
        <h3 style="font-size:16px; margin-bottom:14px;">Record an expense</h3>
        <form id="expense-form" novalidate>
          <div class="form-error" id="expense-error"></div>
          <div class="field-row">
            <div class="field"><label for="exp-category">What for</label><select id="exp-category" name="category">${EXPENSE_CATEGORIES.map(c => `<option>${escapeHtml(c)}</option>`).join('')}</select></div>
            <div class="field"><label for="exp-amount">Amount (KSh)</label><input id="exp-amount" name="amount" type="number" min="1" step="0.01" required></div>
          </div>
          <div class="field-row">
            <div class="field"><label for="exp-via">Paid with</label><select id="exp-via" name="paid_via"><option value="cash">Cash from the drawer</option><option value="mpesa">M-Pesa</option><option value="bank">Bank</option></select></div>
            <div class="field"><label for="exp-date">Date</label><input id="exp-date" name="spent_on" type="date" max="${todayKE()}" value="${todayKE()}"></div>
          </div>
          <div class="field"><label for="exp-note">Note (optional)</label><input id="exp-note" name="note" maxlength="300" placeholder="e.g. Pickup to Kabarnet market"></div>
          <button class="btn btn-primary" type="submit">Save expense</button>
        </form>
      </div>
      <div class="card" id="expense-summary">${back ? '<p style="color:var(--muted)">Loading…</p>' :
        '<p style="color:var(--muted); font-size:14px;">Expenses you record here are checked by the owner at the end of the day.</p>'}</div>
    </div>
    ${back ? `<div class="card" style="padding:0; margin-top:20px;">
      <div style="display:flex; gap:10px; align-items:end; padding:16px; flex-wrap:wrap;">
        <div class="field" style="margin:0;"><label>From</label><input type="date" id="exp-from"></div>
        <div class="field" style="margin:0;"><label>To</label><input type="date" id="exp-to"></div>
        <button class="btn btn-ghost btn-sm" style="width:auto;" id="exp-filter">Show</button>
      </div>
      <div class="table-wrap"><table><thead><tr><th>Date</th><th>What for</th><th>Note</th><th>Paid with</th><th>Amount</th><th></th></tr></thead>
      <tbody id="expense-tbody">${empty('Loading…', 6)}</tbody></table></div></div>` : ''}`;

  document.getElementById('expense-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target; const err = document.getElementById('expense-error');
    err.style.display = 'none';
    try {
      await api('/business?resource=expenses', { method: 'POST', body: JSON.stringify({
        category: val(f, 'category'), amount: val(f, 'amount'), paid_via: val(f, 'paid_via'), spent_on: val(f, 'spent_on'), note: val(f, 'note') }) });
      showToast(`Expense of ${money(val(f, 'amount'))} saved.`);
      f.elements.amount.value = ''; f.elements.note.value = '';
      if (back) loadExpenseList();
    } catch (ex) { err.textContent = ex.message; err.style.display = 'block'; }
  });
  if (back) {
    document.getElementById('exp-from').value = todayKE().slice(0, 8) + '01';
    document.getElementById('exp-to').value = todayKE();
    document.getElementById('exp-filter').addEventListener('click', loadExpenseList);
    loadExpenseList();
  }
}

async function loadExpenseList() {
  const from = document.getElementById('exp-from').value;
  const to = document.getElementById('exp-to').value;
  try {
    const data = await api(`/business?resource=expenses&from=${from}&to=${to}`);
    const total = data.items.reduce((s, x) => s + Number(x.amount), 0);
    const byCat = {};
    data.items.forEach(x => { byCat[x.category] = (byCat[x.category] || 0) + Number(x.amount); });
    document.getElementById('expense-summary').innerHTML = `
      <h3 style="font-size:16px; margin-bottom:4px;">${niceDate(data.from)} – ${niceDate(data.to)}</h3>
      <div style="font-family:'Fraunces',serif; font-size:26px; margin-bottom:12px;">${money(total)}</div>
      ${Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => `
        <div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px solid var(--line); font-size:13.5px;">
          <span>${escapeHtml(k)}</span><span class="mono">${money(v)}</span></div>`).join('') || '<p style="color:var(--muted)">No expenses in this period.</p>'}`;
    document.getElementById('expense-tbody').innerHTML = data.items.length ? data.items.map(x => `<tr>
        <td>${niceDate(x.spent_on)}</td><td>${escapeHtml(x.category)}</td><td>${escapeHtml(x.note || '')}</td>
        <td>${escapeHtml(METHOD_LABEL[x.paid_via] || x.paid_via)}</td><td class="mono">${money(x.amount)}</td>
        <td>${isOwner() ? `<button class="icon-btn danger" data-del-expense="${Number(x.id)}" aria-label="Delete">&#128465;</button>` : ''}</td></tr>`).join('')
      : empty('No expenses in this period.', 6);
  } catch (err) { showToast(err.message, 'error'); }
}
document.getElementById('page-expenses')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-del-expense]');
  if (!btn || !confirm('Delete this expense?')) return;
  try { await api(`/business?resource=expenses&id=${btn.dataset.delExpense}`, { method: 'DELETE' }); showToast('Expense deleted.'); loadExpenseList(); }
  catch (err) { showToast(err.message, 'error'); }
});

/* ═══════════ End-of-day cash count ═══════════ */
async function renderCashup() {
  const page = document.getElementById('page-cashup');
  const back = isBackOffice();
  const drawer = window.sellingBranchId && (window.branchList || []).length > 1 ? ` — ${branchName(sellingBranchId())}` : '';
  page.innerHTML = `${pageHead('End-of-day cash count' + drawer, back ? 'What should be in the drawer vs what is there' : 'Count the cash in the drawer before closing')}
    <div class="grid-2">
      <div class="card">
        ${back ? `<div class="field" style="max-width:220px;"><label>Day</label><input type="date" id="cash-date" max="${todayKE()}" value="${todayKE()}"></div>
          <div id="cash-expected"><p style="color:var(--muted)">Loading…</p></div>` :
          `<p style="font-size:14px; color:var(--muted);">Count every note and coin in the drawer, then enter the total. The owner compares it with the day's sales.</p>`}
      </div>
      <div class="card">
        <h3 style="font-size:16px; margin-bottom:14px;">Enter the count</h3>
        <form id="cash-form" novalidate>
          <div class="form-error" id="cash-error"></div>
          <div class="field-row">
            <div class="field"><label for="cash-float">Starting float (KSh)</label><input id="cash-float" name="opening_float" type="number" min="0" step="1"
              value="${(() => { try { return localStorage.getItem('baraka_float') || '0'; } catch (_) { return '0'; } })()}"></div>
            <div class="field"><label for="cash-counted">Cash in the drawer now (KSh)</label><input id="cash-counted" name="counted_cash" type="number" min="0" step="0.01" required></div>
          </div>
          <div class="field"><label for="cash-mpesa">M-Pesa received today per the phone/till statement (optional)</label><input id="cash-mpesa" name="counted_mpesa" type="number" min="0" step="0.01"></div>
          <div class="field"><label for="cash-note">Note (optional)</label><input id="cash-note" name="note" maxlength="300"></div>
          <button class="btn btn-primary" type="submit">Save count</button>
        </form>
        <div id="cash-result" style="margin-top:14px;"></div>
      </div>
    </div>
    ${back ? `<div class="card" style="padding:0; margin-top:20px;"><div class="table-wrap"><table>
      <thead><tr><th>Day</th><th>Expected cash</th><th>Counted</th><th>Difference</th><th>M-Pesa (system / phone)</th><th>Note</th></tr></thead>
      <tbody id="cash-history">${empty('Loading…', 6)}</tbody></table></div></div>` : ''}`;

  const dateInput = document.getElementById('cash-date');
  if (dateInput) { dateInput.addEventListener('change', loadCashExpected); loadCashExpected(); }
  document.getElementById('cash-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target; const err = document.getElementById('cash-error');
    err.style.display = 'none';
    try {
      const r = await api('/business?resource=cash-count', { method: 'POST', body: JSON.stringify({
        date: dateInput ? dateInput.value : todayKE(), counted_cash: val(f, 'counted_cash'), counted_mpesa: val(f, 'counted_mpesa'),
        opening_float: val(f, 'opening_float'), note: val(f, 'note') }) });
      try { localStorage.setItem('baraka_float', val(f, 'opening_float') || '0'); } catch (_) { /* private mode */ }
      const keepFloat = val(f, 'opening_float');
      f.reset();
      f.elements.opening_float.value = keepFloat;
      document.getElementById('cash-result').innerHTML = r.difference === undefined
        ? `<p style="color:var(--success); font-size:14px;">Count saved. Thank you!</p>`
        : `<p style="font-size:14px;">${diffText(r.difference)}</p>`;
      if (back) loadCashExpected();
    } catch (ex) { err.textContent = ex.message; err.style.display = 'block'; }
  });
}
function diffText(diff) {
  const d = Number(diff);
  if (Math.abs(d) < 1) return badge('Exact', 'success') + ' The drawer matches.';
  return d < 0 ? `${badge('Short', 'danger')} ${money(-d)} less than expected.` : `${badge('Over', 'warn')} ${money(d)} more than expected.`;
}
async function loadCashExpected() {
  const date = document.getElementById('cash-date').value;
  try {
    const data = await api(`/business?resource=cash-count&date=${date}`);
    const x = data.expected;
    document.getElementById('cash-expected').innerHTML = `
      <div style="display:grid; grid-template-columns:1fr auto; gap:8px 16px; font-size:14px;">
        <span>Cash received (sales + customer payments)</span><span class="mono">${money(x.cash_in)}</span>
        <span>− Expenses paid in cash</span><span class="mono">${money(x.cash_expenses)}</span>
        <span>− Suppliers paid in cash</span><span class="mono">${money(x.cash_supplier_payments)}</span>
        <b>Should be in the drawer</b><b class="mono">${money(x.expected_cash)}</b>
        <span style="color:var(--muted)">M-Pesa received</span><span class="mono" style="color:var(--muted)">${money(x.mpesa_in)}</span>
        <span style="color:var(--muted)">Bank received</span><span class="mono" style="color:var(--muted)">${money(x.bank_in)}</span>
      </div>
      <p style="font-size:12px; color:var(--muted); margin-top:10px;">The starting float you enter is added to this when you save the count.</p>`;
    document.getElementById('cash-history').innerHTML = data.history.length ? data.history.map(h => `<tr>
        <td>${niceDate(h.count_date)}</td><td class="mono">${money(h.expected_cash)}</td><td class="mono">${money(h.counted_cash)}</td>
        <td>${diffText(h.difference)}</td>
        <td class="mono">${money(h.expected_mpesa)} / ${h.counted_mpesa == null ? '—' : money(h.counted_mpesa)}</td>
        <td>${escapeHtml(h.note || '')}</td></tr>`).join('') : empty('No counts yet.', 6);
  } catch (err) { showToast(err.message, 'error'); }
}

/* ═══════════ Suppliers & deliveries ═══════════ */
let suppliersCache = [];
let deliveryLines = [];

async function renderSuppliers(tab = 'list') {
  const page = document.getElementById('page-suppliers');
  page.innerHTML = `${pageHead('Suppliers & deliveries', 'What you buy, what it costs, and what you still owe',
      `<button class="btn btn-primary" style="background:var(--gold-deep); width:auto;" id="add-supplier-btn">+ Add supplier</button>`)}
    <div class="filter-pills" style="margin-bottom:20px;">
      <button class="pill ${tab === 'list' ? 'active' : ''}" data-sup-tab="list">Suppliers</button>
      <button class="pill ${tab === 'receive' ? 'active' : ''}" data-sup-tab="receive">Receive a delivery</button>
      <button class="pill ${tab === 'history' ? 'active' : ''}" data-sup-tab="history">Past deliveries</button>
    </div>
    <div id="sup-body"><p style="color:var(--muted)">Loading…</p></div>`;
  page.querySelectorAll('[data-sup-tab]').forEach(b => b.addEventListener('click', () => renderSuppliers(b.dataset.supTab)));
  document.getElementById('add-supplier-btn').addEventListener('click', () => supplierForm());
  try {
    suppliersCache = await api('/business?resource=suppliers');
    if (!allProducts.length) allProducts = await api('/products');
  } catch (err) { showToast(err.message, 'error'); return; }
  if (tab === 'list') return supplierList();
  if (tab === 'receive') return deliveryForm();
  return deliveryHistory();
}

function supplierList() {
  const owed = suppliersCache.reduce((s, x) => s + Math.max(0, x.balance), 0);
  document.getElementById('sup-body').innerHTML = `
    <div class="grid-4" style="margin-bottom:20px;">${stat('You owe suppliers', money(owed), null, owed > 0 ? 'danger' : null)}${stat('Suppliers', suppliersCache.length)}</div>
    <div class="card" style="padding:0;"><div class="table-wrap"><table>
      <thead><tr><th>Supplier</th><th>Phone</th><th>Bought</th><th>Paid</th><th>You owe</th><th>Last delivery</th><th></th></tr></thead>
      <tbody>${suppliersCache.length ? suppliersCache.map(s => `<tr>
        <td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.phone || '—')}</td>
        <td class="mono">${money(s.total_purchased)}</td><td class="mono">${money(s.total_paid)}</td>
        <td class="mono" style="${s.balance > 0 ? 'color:var(--danger); font-weight:600;' : ''}">${money(s.balance)}</td>
        <td>${niceDate(s.last_purchase)}</td>
        <td><div class="row-actions" style="gap:6px;">
          ${s.balance > 0 ? `<button class="btn btn-ghost btn-sm" data-pay-supplier="${Number(s.id)}">Pay</button>` : ''}
          <button class="btn btn-ghost btn-sm" data-edit-supplier="${Number(s.id)}">Edit</button></div></td></tr>`).join('')
        : empty('No suppliers yet. Add the wholesalers you buy from.', 7)}</tbody></table></div></div>`;
}

document.getElementById('page-suppliers')?.addEventListener('click', (e) => {
  const pay = e.target.closest('[data-pay-supplier]');
  if (pay) return paySupplier(Number(pay.dataset.paySupplier), pay.dataset.purchase ? Number(pay.dataset.purchase) : null);
  const edit = e.target.closest('[data-edit-supplier]');
  if (edit) return supplierForm(suppliersCache.find(s => s.id === Number(edit.dataset.editSupplier)));
});

function supplierForm(existing) {
  openModal({
    title: existing ? 'Edit supplier' : 'Add supplier',
    body: `
      <div class="field"><label>Name</label><input name="name" maxlength="120" required value="${escapeHtml(existing?.name || '')}"></div>
      <div class="field"><label>Phone</label><input name="phone" maxlength="20" value="${escapeHtml(existing?.phone || '')}"></div>
      <div class="field"><label>Notes (what they supply, terms)</label><input name="notes" maxlength="500" value="${escapeHtml(existing?.notes || '')}"></div>`,
    onSubmit: async (form) => {
      const body = JSON.stringify({ name: val(form, 'name'), phone: val(form, 'phone'), notes: val(form, 'notes') });
      if (existing) await api(`/business?resource=suppliers&id=${existing.id}`, { method: 'PUT', body });
      else await api('/business?resource=suppliers', { method: 'POST', body });
      showToast('Supplier saved.');
      renderSuppliers('list');
    },
  });
}

async function paySupplier(supplierId, purchaseId) {
  const s = suppliersCache.find(x => x.id === supplierId);
  let unpaid = [];
  try {
    unpaid = (await api(`/business?resource=purchases&supplier_id=${supplierId}`))
      .filter(p => Number(p.total_amount) > Number(p.amount_paid));
  } catch (_) { /* paying without choosing a delivery still works */ }
  openModal({
    title: `Pay ${s?.name || 'supplier'}`,
    submitLabel: 'Record payment',
    body: `
      <p style="font-size:14px; margin:-4px 0 14px;">You owe <b>${money(s?.balance)}</b>.</p>
      <div class="field"><label>For which delivery?</label><select name="purchase">
        <option value="">General payment</option>
        ${unpaid.map(p => `<option value="${Number(p.id)}" ${p.id === purchaseId ? 'selected' : ''}>${niceDate(p.purchased_on)} · ${escapeHtml(p.invoice_ref || 'no ref')} · owes ${money(Number(p.total_amount) - Number(p.amount_paid))}</option>`).join('')}
      </select></div>
      <div class="field-row">
        <div class="field"><label>Amount (KSh)</label><input name="amount" type="number" min="1" step="0.01" required></div>
        <div class="field"><label>Paid with</label><select name="method"><option value="cash">Cash from the drawer</option><option value="mpesa">M-Pesa</option><option value="bank">Bank</option></select></div>
      </div>
      <div class="field"><label>Note (optional)</label><input name="note" maxlength="300"></div>`,
    onSubmit: async (form) => {
      await api('/business?resource=supplier-payment', { method: 'POST', body: JSON.stringify({
        supplier_id: supplierId, purchase_id: val(form, 'purchase') || null, amount: val(form, 'amount'), method: val(form, 'method'), note: val(form, 'note') }) });
      showToast('Payment recorded.');
      renderSuppliers('list');
    },
  });
}

function deliveryForm() {
  deliveryLines = [];
  document.getElementById('sup-body').innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="form-error" id="delivery-error"></div>
        <div class="field"><label for="delivery-search">Add items that arrived</label>
          <input id="delivery-search" placeholder="Search your products…" autocomplete="off"></div>
        <div id="delivery-results" style="display:none; max-height:220px; overflow-y:auto; border:1px solid var(--line); border-radius:8px; margin-bottom:16px;"></div>
        <div id="delivery-lines"></div>
        <p style="font-size:12.5px; color:var(--muted); margin-top:10px;">New item? Add it under Products first with 0 stock, then receive it here.</p>
      </div>
      <div class="card">
        <div class="field"><label for="delivery-supplier">Supplier</label><select id="delivery-supplier">
          <option value="">— Not recorded —</option>${suppliersCache.map(s => `<option value="${Number(s.id)}">${escapeHtml(s.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="delivery-ref">Their invoice / delivery note number</label><input id="delivery-ref" maxlength="80"></div>
        <div style="display:flex; justify-content:space-between; align-items:baseline; margin:6px 0 14px;">
          <span style="color:var(--muted); font-size:13px;">Delivery total</span>
          <span style="font-family:'Fraunces',serif; font-size:22px;" id="delivery-total">${money(0)}</span></div>
        <div class="field-row">
          <div class="field"><label for="delivery-paid">Paid now (KSh)</label><input id="delivery-paid" type="number" min="0" step="0.01" value="0"></div>
          <div class="field"><label for="delivery-method">Paid with</label><select id="delivery-method"><option value="cash">Cash from the drawer</option><option value="mpesa">M-Pesa</option><option value="bank">Bank</option></select></div>
        </div>
        <div class="field"><label for="delivery-notes">Notes</label><input id="delivery-notes" maxlength="500"></div>
        <button class="btn btn-primary" id="delivery-save">Add to stock</button>
        <p style="font-size:12px; color:var(--muted); margin-top:10px;">Buying prices update each product's cost (averaged with what is already in stock), so profit stays accurate.</p>
      </div>
    </div>`;
  const search = document.getElementById('delivery-search');
  const results = document.getElementById('delivery-results');
  search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    if (!q) { results.style.display = 'none'; return; }
    const matches = allProducts.filter(p => p.is_active !== false && p.name.toLowerCase().includes(q)).slice(0, 8);
    results.style.display = 'block';
    results.innerHTML = matches.length ? matches.map(p => `
      <div data-add-delivery="${Number(p.id)}" style="display:flex; justify-content:space-between; padding:10px 12px; cursor:pointer; border-bottom:1px solid var(--line); font-size:13.5px;">
        <span>${escapeHtml(p.name)} <span style="color:var(--muted); font-size:11.5px;">${qtyLabel(p.stock_quantity, p.unit)} in stock</span></span>
        <span style="color:var(--muted)">cost ${money(p.cost_price)}</span></div>`).join('')
      : '<div style="padding:12px; font-size:13.5px; color:var(--muted);">No matching products.</div>';
  });
  results.addEventListener('click', (e) => {
    const row = e.target.closest('[data-add-delivery]');
    if (!row) return;
    const p = allProducts.find(x => x.id === Number(row.dataset.addDelivery));
    if (p && !deliveryLines.some(l => l.product_id === p.id)) {
      deliveryLines.push({ product_id: p.id, name: p.name, unit: p.unit, quantity: 1, unit_cost: Number(p.cost_price) || 0 });
    }
    search.value = ''; results.style.display = 'none';
    drawDeliveryLines();
  });
  document.getElementById('delivery-save').addEventListener('click', saveDelivery);
  drawDeliveryLines();
}

function drawDeliveryLines() {
  const box = document.getElementById('delivery-lines');
  box.innerHTML = deliveryLines.length ? deliveryLines.map((l, i) => `
    <div style="display:grid; grid-template-columns:1fr 90px 110px auto; gap:8px; align-items:end; padding:8px 0; border-bottom:1px solid var(--line);">
      <div style="font-size:13.5px; font-weight:600;">${escapeHtml(l.name)}<div style="font-weight:400; color:var(--muted); font-size:12px;">${money(l.quantity * l.unit_cost)}</div></div>
      <label style="font-size:11px; color:var(--muted);">Qty (${unitShort(l.unit)})<input type="number" min="0.01" step="0.01" value="${l.quantity}" data-line="${i}" data-field="quantity" style="width:100%;"></label>
      <label style="font-size:11px; color:var(--muted);">Buying price each<input type="number" min="0" step="0.01" value="${l.unit_cost}" data-line="${i}" data-field="unit_cost" style="width:100%;"></label>
      <button type="button" class="icon-btn danger" data-remove-line="${i}" aria-label="Remove">&times;</button>
      <div data-price-hint="${Number(l.product_id)}" style="grid-column:1/-1; font-size:12px; color:var(--muted);"></div>
    </div>`).join('') : '<p style="color:var(--muted); font-size:14px; text-align:center; padding:16px 0;">No items yet.</p>';
  if (window.loadPriceHints) loadPriceHints();
  document.getElementById('delivery-total').textContent = money(deliveryLines.reduce((s, l) => s + l.quantity * l.unit_cost, 0));
}
document.getElementById('page-suppliers')?.addEventListener('change', (e) => {
  const input = e.target.closest('[data-line]');
  if (!input) return;
  deliveryLines[Number(input.dataset.line)][input.dataset.field] = Math.max(0, Number(input.value) || 0);
  drawDeliveryLines();
});
document.getElementById('page-suppliers')?.addEventListener('click', (e) => {
  const rm = e.target.closest('[data-remove-line]');
  if (!rm) return;
  deliveryLines.splice(Number(rm.dataset.removeLine), 1);
  drawDeliveryLines();
});

async function saveDelivery() {
  const err = document.getElementById('delivery-error');
  err.style.display = 'none';
  const btn = document.getElementById('delivery-save');
  btn.disabled = true;
  try {
    const r = await api('/business?resource=purchases', { method: 'POST', body: JSON.stringify({
      supplier_id: document.getElementById('delivery-supplier').value || null,
      invoice_ref: document.getElementById('delivery-ref').value,
      amount_paid: document.getElementById('delivery-paid').value,
      method: document.getElementById('delivery-method').value,
      notes: document.getElementById('delivery-notes').value,
      items: deliveryLines.map(l => ({ product_id: l.product_id, quantity: l.quantity, unit_cost: l.unit_cost })),
    }) });
    showToast(`Delivery of ${money(r.total_amount)} added to stock.`);
    allProducts = await api('/products');
    renderSuppliers('history');
  } catch (ex) {
    err.textContent = ex.message; err.style.display = 'block';
  } finally { btn.disabled = false; }
}

async function deliveryHistory() {
  try {
    const list = await api('/business?resource=purchases');
    const name = (id) => suppliersCache.find(s => s.id === id)?.name || '—';
    document.getElementById('sup-body').innerHTML = `<div class="card" style="padding:0;"><div class="table-wrap"><table>
      <thead><tr><th>Date</th><th>Supplier</th><th>Ref</th><th>Items</th><th>Total</th><th>Paid</th><th>Owed</th><th></th></tr></thead>
      <tbody>${list.length ? list.map(p => {
        const owed = Number(p.total_amount) - Number(p.amount_paid);
        return `<tr><td>${niceDate(p.purchased_on)}</td><td>${escapeHtml(name(p.supplier_id))}</td><td>${escapeHtml(p.invoice_ref || '')}</td>
          <td style="font-size:12.5px;">${(p.purchase_items || []).map(i => `${fmtQty(i.quantity)} × ${escapeHtml(i.product_name)} @ ${money(i.unit_cost)}`).join('<br>')}</td>
          <td class="mono">${money(p.total_amount)}</td><td class="mono">${money(p.amount_paid)}</td>
          <td class="mono" style="${owed > 0 ? 'color:var(--danger)' : ''}">${money(owed)}</td>
          <td>${owed > 0 && p.supplier_id ? `<button class="btn btn-ghost btn-sm" data-pay-supplier="${Number(p.supplier_id)}" data-purchase="${Number(p.id)}">Pay</button>` : ''}</td></tr>`;
      }).join('') : empty('No deliveries recorded yet.', 8)}</tbody></table></div></div>`;
  } catch (err) { showToast(err.message, 'error'); }
}

/* ═══════════ Profit & reports ═══════════ */
function periodRange(key) {
  const t = todayKE();
  if (key === 'today') return [t, t];
  if (key === 'yesterday') { const y = addDays(t, -1); return [y, y]; }
  if (key === 'week') return [addDays(t, -6), t];
  if (key === 'month') return [t.slice(0, 8) + '01', t];
  if (key === 'lastmonth') {
    const firstThis = t.slice(0, 8) + '01';
    const lastPrev = addDays(firstThis, -1);
    return [lastPrev.slice(0, 8) + '01', lastPrev];
  }
  return [t.slice(0, 8) + '01', t];
}

async function renderReports(period = 'month', custom) {
  const page = document.getElementById('page-reports');
  const [from, to] = custom || periodRange(period);
  const pills = [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 days'], ['month', 'This month'], ['lastmonth', 'Last month']];
  page.innerHTML = `${pageHead('Profit & reports', 'Real profit after buying prices and expenses' + (window.branchLabel ? ' — ' + branchLabel() : ''),
      '<button class="btn btn-primary" style="width:auto;" onclick="openLenderReport()">Report for bank / SACCO</button>')}
    <div class="filter-pills" style="margin-bottom:12px; flex-wrap:wrap;">
      ${pills.map(([k, l]) => `<button class="pill ${!custom && k === period ? 'active' : ''}" data-period="${k}">${l}</button>`).join('')}
    </div>
    <div style="display:flex; gap:10px; align-items:end; margin-bottom:20px; flex-wrap:wrap;">
      <div class="field" style="margin:0;"><label>From</label><input type="date" id="rep-from" value="${from}" max="${todayKE()}"></div>
      <div class="field" style="margin:0;"><label>To</label><input type="date" id="rep-to" value="${to}" max="${todayKE()}"></div>
      <button class="btn btn-ghost btn-sm" style="width:auto;" id="rep-go">Show</button>
    </div>
    <div id="rep-body"><p style="color:var(--muted)">Loading…</p></div>`;
  page.querySelectorAll('[data-period]').forEach(b => b.addEventListener('click', () => renderReports(b.dataset.period)));
  document.getElementById('rep-go').addEventListener('click', () =>
    renderReports(null, [document.getElementById('rep-from').value, document.getElementById('rep-to').value]));

  try {
    const [r, reorder, debtors] = await Promise.all([
      api(`/business?resource=report&type=business&from=${from}&to=${to}`),
      api('/business?resource=report&type=reorder'),
      api('/business?resource=report&type=debtors'),
    ]);
    const mi = r.money_in || {};
    const marginPct = Number(r.revenue) > 0 ? Math.round(1000 * r.gross_profit / r.revenue) / 10 : 0;
    const buckets = { 'Not yet due': 0, '1–30 days late': 0, '31–60 days late': 0, '61–90 days late': 0, 'Over 90 days late': 0 };
    debtors.forEach(d => {
      const k = d.days_overdue <= 0 ? 'Not yet due' : d.days_overdue <= 30 ? '1–30 days late' : d.days_overdue <= 60 ? '31–60 days late' : d.days_overdue <= 90 ? '61–90 days late' : 'Over 90 days late';
      buckets[k] += Number(d.balance);
    });
    document.getElementById('rep-body').innerHTML = `
      <div class="grid-4" style="margin-bottom:16px;">
        ${stat('Sales', money(r.revenue), `${r.transactions} sale${r.transactions === 1 ? '' : 's'}`)}
        ${stat('Buying cost of what sold', money(r.cost_of_goods))}
        ${stat('Gross profit', money(r.gross_profit), `${marginPct}% margin`)}
        ${stat('Net profit', money(r.net_profit), `after ${money(r.expenses)} expenses`, Number(r.net_profit) < 0 ? 'danger' : 'success')}
      </div>
      <div class="grid-4" style="margin-bottom:20px;">
        ${stat('Cash received', money(mi.cash))}${stat('M-Pesa received', money(mi.mpesa))}
        ${stat('Stock value (at cost)', money(r.stock_value))}${stat('Out of stock', String(r.out_of_stock), 'active products')}
      </div>
      ${window.branchCompare ? branchCompare(r) : ''}
      <div class="grid-2" style="margin-bottom:20px;">
        <div class="card"><h3 style="font-size:16px; margin-bottom:12px;">Who owes you</h3>
          ${Object.entries(buckets).map(([k, v]) => `<div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px solid var(--line); font-size:13.5px;">
            <span>${k}</span><span class="mono" style="${v > 0 && k.startsWith('Over') ? 'color:var(--danger); font-weight:600;' : ''}">${money(v)}</span></div>`).join('')}
          <button class="btn btn-ghost btn-sm" style="margin-top:12px; width:auto;" onclick="goToPage('credit')">Open credit ledger</button></div>
        <div class="card"><h3 style="font-size:16px; margin-bottom:12px;">Expenses by type</h3>
          ${Object.entries(r.expenses_by_category || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => `
            <div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px solid var(--line); font-size:13.5px;"><span>${escapeHtml(k)}</span><span class="mono">${money(v)}</span></div>`).join('')
            || '<p style="color:var(--muted); font-size:14px;">No expenses in this period.</p>'}</div>
      </div>
      <div class="card" style="padding:0; margin-bottom:20px;">
        <h3 style="font-size:16px; padding:16px 16px 0;">Profit by product</h3>
        <div class="table-wrap"><table><thead><tr><th>Product</th><th>Sold</th><th>Sales</th><th>Profit</th><th>Margin</th></tr></thead>
        <tbody>${(r.product_margins || []).length ? r.product_margins.map(m => `<tr>
          <td>${escapeHtml(m.product_name)}</td><td>${fmtQty(m.qty)}</td><td class="mono">${money(m.revenue)}</td>
          <td class="mono">${money(m.profit)}</td>
          <td>${badge(`${m.margin_pct}%`, m.margin_pct < 10 ? 'danger' : m.margin_pct < 25 ? 'warn' : 'success')}</td></tr>`).join('')
          : empty('No sales in this period.', 5)}</tbody></table></div></div>
      <div class="grid-2">
        <div class="card" style="padding:0;">
          <div style="display:flex; justify-content:space-between; align-items:center; padding:16px 16px 0; gap:8px;">
            <h3 style="font-size:16px;">What to reorder</h3>
            ${reorder.length ? '<button class="btn btn-ghost btn-sm" style="width:auto;" id="share-reorder">Send list on WhatsApp</button>' : ''}</div>
          <div class="table-wrap"><table><thead><tr><th>Product</th><th>Left</th><th>Sells/day</th><th>Runs out in</th><th>Buy</th></tr></thead>
          <tbody>${reorder.length ? reorder.map(p => `<tr><td>${escapeHtml(p.name)}</td><td>${qtyLabel(p.stock, p.unit)}</td>
            <td>${fmtQty(p.per_day)}</td><td>${p.days_left == null ? '—' : `${fmtQty(p.days_left)} days`}</td>
            <td class="mono">${qtyLabel(p.suggested_qty, p.unit)}</td></tr>`).join('') : empty('Nothing needs reordering.', 5)}</tbody></table></div></div>
        <div class="card" style="padding:0;">
          <h3 style="font-size:16px; padding:16px 16px 0;">Not selling (money sitting on shelves)</h3>
          <div class="table-wrap"><table><thead><tr><th>Product</th><th>In stock</th><th>Value at cost</th></tr></thead>
          <tbody>${(r.slow_movers || []).length ? r.slow_movers.map(s => `<tr><td>${escapeHtml(s.name)}</td><td>${qtyLabel(s.stock_quantity, s.unit)}</td>
            <td class="mono">${money(s.stock_value)}</td></tr>`).join('') : empty('Everything in stock sold at least once.', 3)}</tbody></table></div></div>
      </div>`;
    document.getElementById('share-reorder')?.addEventListener('click', () => openWhatsApp('',
      ['*Baraka West Mini Hardware — order list*', ...reorder.map(p => `• ${p.name}: ${qtyLabel(p.suggested_qty, p.unit)}`)].join('\n')));
  } catch (err) {
    document.getElementById('rep-body').innerHTML = `<div class="card"><p style="color:var(--danger)">${escapeHtml(err.message)}</p></div>`;
  }
}

/* ═══════════ Staff (owner only) ═══════════ */
function strongPassword() {
  const words = ['jiko', 'simba', 'mvua', 'ndege', 'kesho', 'baraka', 'tembo', 'kahawa', 'mlima', 'nyota', 'chai', 'dagaa'];
  const pick = () => words[crypto.getRandomValues(new Uint32Array(1))[0] % words.length];
  const n = 10 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90);
  return `${pick()}-${pick()}-${pick()}-${n}`;
}

async function renderStaff() {
  const page = document.getElementById('page-staff');
  page.innerHTML = `${pageHead('Staff', 'Each person signs in with their own account — sales show who made them',
      `<button class="btn btn-primary" style="background:var(--gold-deep); width:auto;" id="add-staff-btn">+ Add staff</button>`)}
    <div class="grid-4" style="margin-bottom:20px;">
      ${stat('Cashier', 'Sell', 'quotes, customers, expenses, cash count — no buying prices or profit')}
      ${stat('Manager', 'Run the shop', 'everything except staff accounts and deleting products')}
      ${stat('Owner', 'Everything', 'including staff accounts')}
    </div>
    <div class="card" style="padding:0;"><div class="table-wrap"><table>
      <thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Branch</th><th>Status</th><th>Last sign-in</th><th></th></tr></thead>
      <tbody id="staff-tbody">${empty('Loading…', 7)}</tbody></table></div></div>`;
  document.getElementById('add-staff-btn').addEventListener('click', addStaff);
  try {
    const list = await api('/business?resource=staff');
    window.staffCache = list;
    document.getElementById('staff-tbody').innerHTML = list.map(a => `<tr>
      <td>${escapeHtml(a.full_name || '—')}${a.id === currentAdmin?.id ? ' <span style="color:var(--muted); font-size:12px;">(you)</span>' : ''}</td>
      <td>${escapeHtml(a.username)}</td>
      <td><select data-staff-role="${Number(a.id)}" ${a.id === currentAdmin?.id ? 'disabled' : ''}>
        ${['cashier', 'manager', 'owner'].map(r => `<option value="${r}" ${a.role === r ? 'selected' : ''}>${r[0].toUpperCase() + r.slice(1)}</option>`).join('')}</select></td>
      <td><select data-staff-branch="${Number(a.id)}" ${a.id === currentAdmin?.id ? 'disabled' : ''}>
        <option value="">All branches</option>${(window.branchList || []).map(b => `<option value="${Number(b.id)}" ${Number(a.branch_id) === Number(b.id) ? 'selected' : ''}>${escapeHtml(b.name)}</option>`).join('')}</select></td>
      <td>${a.is_active === false ? badge('No access', 'danger') : badge('Active', 'success')}</td>
      <td>${a.last_login_at ? niceDate(a.last_login_at) : 'Never'}</td>
      <td><div class="row-actions" style="gap:6px;">
        ${a.id === currentAdmin?.id ? '' : `<button class="btn btn-ghost btn-sm" data-staff-reset="${Number(a.id)}">New password</button>
        <button class="btn btn-ghost btn-sm" data-staff-toggle="${Number(a.id)}">${a.is_active === false ? 'Give access' : 'Remove access'}</button>`}
      </div></td></tr>`).join('');
    if (window.afterStaffRender) window.afterStaffRender();
  } catch (err) { showToast(err.message, 'error'); }
}

function showPasswordOnce(username, password) {
  openModal({
    title: 'Give this to the staff member',
    body: `<p style="font-size:14px; margin-bottom:12px;">Username: <b>${escapeHtml(username)}</b><br>Password: <b class="mono">${escapeHtml(password)}</b></p>
      <p style="font-size:12.5px; color:var(--muted);">It is not shown again. They can change it after signing in (Change password).</p>
      <div class="modal-actions"><button type="button" class="btn btn-primary" data-close>Done</button></div>`,
  });
}

function addStaff() {
  const pw = strongPassword();
  openModal({
    title: 'Add staff',
    submitLabel: 'Create account',
    body: `
      <div class="field"><label>Full name</label><input name="full_name" maxlength="80" required></div>
      <div class="field-row">
        <div class="field"><label>Username (for signing in)</label><input name="username" maxlength="40" required autocomplete="off" placeholder="e.g. mary"></div>
        <div class="field"><label>Phone</label><input name="phone" maxlength="20"></div>
      </div>
      <div class="field-row">
        <div class="field"><label>Role</label><select name="role"><option value="cashier">Cashier</option><option value="manager">Manager</option><option value="owner">Owner</option></select></div>
        <div class="field"><label>Works at</label><select name="branch_id"><option value="">All branches</option>${(window.branchList || []).map(b => `<option value="${Number(b.id)}">${escapeHtml(b.name)}</option>`).join('')}</select></div>
      </div>
      <div class="field"><label>Starting password</label><input name="password" value="${pw}" minlength="10" required autocomplete="off"></div>`,
    onSubmit: async (form) => {
      const created = await api('/business?resource=staff', { method: 'POST', body: JSON.stringify({
        full_name: val(form, 'full_name'), username: val(form, 'username'), phone: val(form, 'phone'),
        role: val(form, 'role'), branch_id: val(form, 'branch_id') || null, password: form.elements.password.value }) });
      renderStaff();
      showPasswordOnce(created.username, form.elements.password.value);
    },
  });
}

document.getElementById('page-staff')?.addEventListener('change', async (e) => {
  const branchSel = e.target.closest('[data-staff-branch]');
  if (branchSel) {
    try {
      await api(`/business?resource=staff&id=${branchSel.dataset.staffBranch}`, { method: 'PUT', body: JSON.stringify({ branch_id: branchSel.value || null }) });
      showToast('Branch changed. They will need to sign in again.');
    } catch (err) { showToast(err.message, 'error'); }
    return renderStaff();
  }
  const sel = e.target.closest('[data-staff-role]');
  if (!sel) return;
  try {
    await api(`/business?resource=staff&id=${sel.dataset.staffRole}`, { method: 'PUT', body: JSON.stringify({ role: sel.value }) });
    showToast('Role changed. They will need to sign in again.');
  } catch (err) { showToast(err.message, 'error'); }
  renderStaff();
});
document.getElementById('page-staff')?.addEventListener('click', async (e) => {
  const toggle = e.target.closest('[data-staff-toggle]');
  const reset = e.target.closest('[data-staff-reset]');
  const id = Number((toggle || reset)?.dataset.staffToggle || (toggle || reset)?.dataset.staffReset);
  if (!id) return;
  const person = (window.staffCache || []).find(a => a.id === id);
  try {
    if (toggle) {
      const giving = person?.is_active === false;
      if (!giving && !confirm(`Remove access for ${person?.full_name || person?.username}? They are signed out immediately.`)) return;
      await api(`/business?resource=staff&id=${id}`, { method: 'PUT', body: JSON.stringify({ is_active: giving }) });
      showToast(giving ? 'Access given.' : 'Access removed.');
      renderStaff();
    } else {
      const pw = strongPassword();
      if (!confirm(`Set a new password for ${person?.username}? They are signed out everywhere.`)) return;
      await api(`/business?resource=staff&id=${id}`, { method: 'PUT', body: JSON.stringify({ new_password: pw }) });
      showPasswordOnce(person?.username, pw);
    }
  } catch (err) { showToast(err.message, 'error'); }
});

/* ═══════════ Styles for the new pieces ═══════════ */
(function addStyles() {
  const css = `
    .nav-section{margin:18px 14px 6px;font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;color:rgba(245,240,230,.45);}
    .stat-card .sub{font-size:12px;color:var(--muted);margin-top:4px;}
    .grid-2 > *, .grid-4 > *{min-width:0;}
    @media (max-width: 700px){ #delivery-lines > div{grid-template-columns:1fr 1fr !important;} }
    #page-suppliers input[type=number], #page-suppliers select{font:inherit;}
  `;
  const el = document.createElement('style');
  el.textContent = css;
  document.head.appendChild(el);
})();

if (currentAdmin) applyRole(currentAdmin.role);

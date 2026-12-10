/* Baraka admin — what makes switching easy and selling fast:
   - works without internet (sales are kept on this device and sent later)
   - one-tap best sellers at the till, Enter adds the top search result
   - Import from Excel/CSV (products, customers who owe, suppliers you owe)
   - Export everything to Excel at any time
   Uses helpers from index.html and business.js. */

/* ═══════════ Offline sales ═══════════ */
const OFFLINE_KEY = 'baraka_offline_sales';

function newClientRef() {
  const rnd = crypto.getRandomValues(new Uint32Array(3));
  return `till-${Date.now().toString(36)}-${Array.from(rnd, n => n.toString(36)).join('')}`.slice(0, 64);
}
function readQueue() {
  try { return JSON.parse(localStorage.getItem(OFFLINE_KEY) || '[]'); } catch (_) { return []; }
}
function writeQueue(queue) {
  try { localStorage.setItem(OFFLINE_KEY, JSON.stringify(queue)); } catch (_) { /* storage full or blocked */ }
  drawConnectionBar();
}

// Called by the till when the sale could not be sent. Returns a receipt-like result.
function queueOfflineSale(body, cart) {
  const price = (item) => (window.posPrice ? posPrice(item) : item.price);
  const total = Math.round(cart.reduce((s, i) => s + price(i) * i.qty, 0) * 100) / 100;
  const ref = body.client_ref || newClientRef();
  const queue = readQueue();
  queue.push({ client_ref: ref, body: { ...body, client_ref: ref }, total, created_at: new Date().toISOString(),
               summary: cart.map(i => `${i.qty} ${window.unitShort ? unitShort(i.unit) : ''} × ${i.name}`).join(', ') });
  writeQueue(queue);
  // Keep the on-screen stock honest until the sale is sent.
  cart.forEach(i => {
    const p = (allProducts || []).find(x => x.id === i.product_id);
    if (p) p.stock_quantity = Math.max(0, Number(p.stock_quantity) - i.qty);
  });
  const short = ref.slice(-6).toUpperCase();
  return {
    order_number: `OFFLINE-${short}`, invoice_number: 'sends when online', total_amount: total,
    payment_status: ['cash', 'mpesa', 'bank'].includes(body.payment_method) && body.pay_now !== false ? 'paid' : 'pending',
    offline: true,
  };
}

let syncing = false;
async function syncOfflineSales() {
  if (syncing || !navigator.onLine || !authToken) return;
  const queue = readQueue();
  if (!queue.length) return;
  syncing = true;
  let sent = 0;
  try {
    for (const entry of queue) {
      if (entry.failed) continue;
      try {
        await api('/orders', { method: 'POST', body: JSON.stringify(entry.body) });
        entry.done = true;
        sent++;
      } catch (err) {
        if (isOfflineError(err)) break;            // still no internet: try later
        if (err.status === 401) break;             // signed out: try after sign-in
        entry.failed = err.message;                // e.g. not enough stock: needs a person
      }
    }
  } finally {
    writeQueue(readQueue().filter(q => !queue.find(x => x.client_ref === q.client_ref && x.done))
      .map(q => ({ ...q, failed: queue.find(x => x.client_ref === q.client_ref)?.failed || q.failed })));
    syncing = false;
  }
  if (sent) {
    showToast(`${sent} offline sale${sent === 1 ? '' : 's'} sent.`);
    try { allProducts = await api('/products'); } catch (_) { /* later */ }
  }
}

function drawConnectionBar() {
  let bar = document.getElementById('connection-bar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'connection-bar';
    bar.setAttribute('role', 'status');
    document.body.appendChild(bar);
    bar.addEventListener('click', (e) => {
      if (e.target.closest('[data-show-queue]')) showQueue();
    });
  }
  const queue = readQueue();
  const waiting = queue.filter(q => !q.failed).length;
  const failed = queue.filter(q => q.failed).length;
  const offline = !navigator.onLine;
  if (!offline && !queue.length) { bar.style.display = 'none'; return; }
  bar.style.display = 'flex';
  bar.className = failed ? 'warn' : offline ? 'off' : 'sync';
  bar.innerHTML = `<span>${offline ? 'No internet — you can keep selling.' : 'Back online.'}
    ${waiting ? ` ${waiting} sale${waiting === 1 ? '' : 's'} waiting to send.` : ''}
    ${failed ? ` ${failed} sale${failed === 1 ? '' : 's'} need${failed === 1 ? 's' : ''} attention.` : ''}</span>
    ${queue.length ? '<button type="button" data-show-queue>See</button>' : ''}`;
}

function showQueue() {
  const queue = readQueue();
  const m = openModal({
    title: 'Sales saved on this device',
    wide: true,
    body: `<div class="table-wrap"><table><thead><tr><th>Time</th><th>Items</th><th>Total</th><th>Status</th><th></th></tr></thead><tbody>
      ${queue.map(q => `<tr><td>${new Date(q.created_at).toLocaleString('en-KE', { dateStyle: 'short', timeStyle: 'short' })}</td>
        <td style="font-size:12.5px;">${escapeHtml(q.summary)}</td><td class="mono">${money(q.total)}</td>
        <td>${q.failed ? `<span class="badge badge-danger">Not recorded</span><div style="font-size:12px; color:var(--danger); margin-top:4px;">${escapeHtml(q.failed)}</div>` : '<span class="badge badge-warn">Waiting</span>'}</td>
        <td>${q.failed ? `<button type="button" class="btn btn-ghost btn-sm" data-drop="${escapeHtml(q.client_ref)}">Remove</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>
      <p style="font-size:12.5px; color:var(--muted); margin-top:10px;">"Not recorded" usually means the stock ran out before the sale reached the system. Record it again by hand if it really happened, then remove it here.</p>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-close>Close</button>
        <button type="button" class="btn btn-primary" id="queue-retry">Send now</button></div>`,
  });
  m.wrap.addEventListener('click', (e) => {
    const drop = e.target.closest('[data-drop]');
    if (drop && confirm('Remove this sale from the device? It was not recorded.')) {
      writeQueue(readQueue().filter(q => q.client_ref !== drop.dataset.drop));
      m.close(); showQueue();
    }
  });
  m.wrap.querySelector('#queue-retry').addEventListener('click', async () => {
    writeQueue(readQueue().map(q => ({ ...q, failed: undefined })));
    m.close();
    await syncOfflineSales();
  });
}

window.addEventListener('online', () => { drawConnectionBar(); syncOfflineSales(); });
window.addEventListener('offline', drawConnectionBar);
setInterval(syncOfflineSales, 60 * 1000);
setTimeout(() => { drawConnectionBar(); syncOfflineSales(); }, 1500);

// Keeps the app itself available without internet.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('/sw.js').catch(() => { /* the app still works online */ });
}
// Signing out removes cached shop data from this device.
document.getElementById('logout-btn')?.addEventListener('click', () => {
  try { localStorage.removeItem('baraka_admin'); } catch (_) {}
  if (navigator.serviceWorker?.controller) navigator.serviceWorker.controller.postMessage('clear-data');
});

/* ═══════════ Faster till: one-tap best sellers, Enter adds the top match ═══════════ */
async function drawQuickAdd() {
  const search = document.getElementById('pos-search');
  if (!search) return;
  let box = document.getElementById('pos-quick');
  if (!box) {
    box = document.createElement('div');
    box.id = 'pos-quick';
    box.style.cssText = 'display:flex; flex-wrap:wrap; gap:8px; margin:-4px 0 14px;';
    search.closest('.field').after(box);
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-quick]');
      if (b) addToPosCart(Number(b.dataset.quick));
    });
  }
  let ids = [];
  try {
    const top = await api('/sales/reports?type=top-products&by=quantity&days=30&limit=10');
    ids = top.map(t => t.product_id);
  } catch (_) { /* offline: fall back to products in stock */ }
  const inStock = (allProducts || []).filter(p => p.is_active !== false && Number(p.stock_quantity) > 0);
  const picks = ids.map(id => inStock.find(p => p.id === id)).filter(Boolean);
  inStock.forEach(p => { if (picks.length < 10 && !picks.includes(p)) picks.push(p); });
  box.innerHTML = picks.length
    ? `<span style="width:100%; font-size:11.5px; color:var(--muted); text-transform:uppercase; letter-spacing:.08em;">Tap to add</span>` +
      picks.slice(0, 10).map(p => `<button type="button" class="pill" data-quick="${Number(p.id)}" title="${escapeHtml(p.name)}">${escapeHtml(p.name.length > 22 ? p.name.slice(0, 21) + '…' : p.name)}</button>`).join('')
    : '';
}
document.getElementById('pos-search')?.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const first = document.querySelector('#pos-search-results [onclick^="addToPosCart"]');
  if (first) first.click();
});

const _onPageOpenBusiness = window.onPageOpen;
window.onPageOpen = function (page) {
  _onPageOpenBusiness(page);
  if (page === 'pos') setTimeout(drawQuickAdd, 300);
  if (page === 'data') {
    if (!['owner', 'manager'].includes(currentAdmin?.role)) return goToPage('dashboard');
    renderDataPage();
  }
};

/* ═══════════ Import from Excel / CSV ═══════════ */
// Column names we recognise (lower-case, letters only), including common names from other systems.
const IMPORT_FIELDS = {
  products: {
    name: ['name', 'product', 'productname', 'item', 'itemname', 'description', 'jina', 'bidhaa'],
    category: ['category', 'categories', 'group', 'department', 'aina'],
    unit: ['unit', 'units', 'uom', 'unitofmeasure', 'soldper', 'kipimo'],
    price: ['price', 'sellingprice', 'sellprice', 'retailprice', 'unitprice', 'beiyakuuza', 'bei'],
    trade_price: ['tradeprice', 'wholesaleprice', 'wholesale', 'bulkprice', 'fundiprice'],
    cost_price: ['cost', 'costprice', 'buyingprice', 'buyprice', 'purchaseprice', 'beiyakununua'],
    stock: ['stock', 'quantity', 'qty', 'instock', 'stockqty', 'quantityinstock', 'currentstock', 'idadi'],
    low_stock_threshold: ['lowstock', 'reorder', 'reorderlevel', 'reorderat', 'minstock', 'minimum', 'alertat'],
    size: ['size', 'variant', 'spec', 'measurement', 'dimensions', 'colour', 'color'],
  },
  customers: {
    name: ['name', 'customer', 'customername', 'client', 'mteja', 'jina'],
    phone: ['phone', 'phonenumber', 'mobile', 'tel', 'telephone', 'simu'],
    opening_balance: ['balance', 'owed', 'amountowed', 'debt', 'outstanding', 'balancedue', 'amountdue', 'deni', 'openingbalance'],
    credit_limit: ['creditlimit', 'limit'],
    customer_type: ['type', 'customertype', 'tier'],
    payment_terms_days: ['terms', 'paymentterms', 'days', 'creditdays'],
  },
  suppliers: {
    name: ['name', 'supplier', 'suppliername', 'vendor', 'company', 'msambazaji'],
    phone: ['phone', 'phonenumber', 'mobile', 'tel', 'telephone', 'simu'],
    opening_balance: ['balance', 'owed', 'amountowed', 'debt', 'outstanding', 'payable', 'balancedue', 'deni', 'openingbalance'],
  },
};
const CATEGORY_GUESS = [
  ['Mattresses & Cushions', /mattress|foam|cushion|pillow|godoro|bed/i],
  ['Premium Fabrics', /fabric|textile|velvet|cloth|material|curtain|kitenge|linen|chenille/i],
  ['Elite Furniture Leather', /leather|vinyl|pvc|ngozi/i],
  ['Cabinetry & Joinery Hardware', /hardware|hinge|handle|screw|nail|bolt|glue|slider|lock|joinery|cabinet|tool/i],
];
const UNIT_GUESS = [
  ['metre', /^(m|mt|mtr|mtrs|meter|meters|metre|metres|mita)$/i], ['kg', /^(kg|kgs|kilo|kilos|kilogram)/i],
  ['piece', /^(pc|pcs|piece|pieces|each|ea|unit|item|no|nos)$/i], ['roll', /^rolls?$/i], ['bag', /^(bag|bags|sack|gunia)$/i],
  ['sheet', /^sheets?$/i], ['litre', /^(l|lt|ltr|litre|litres|liter|liters)$/i], ['pair', /^pairs?$/i],
  ['box', /^(box|boxes|carton|ctn)$/i], ['set', /^sets?$/i], ['length', /^(length|lengths|lgth)$/i],
];
function guessCategory(text) {
  const t = String(text || '').trim();
  if (!t) return '';
  const exact = ['Mattresses & Cushions', 'Premium Fabrics', 'Elite Furniture Leather', 'Cabinetry & Joinery Hardware', 'Other'].find(c => c.toLowerCase() === t.toLowerCase());
  if (exact) return exact;
  return (CATEGORY_GUESS.find(([, re]) => re.test(t)) || ['Other'])[0];
}
function guessUnit(text) {
  const t = String(text || '').trim();
  if (!t) return '';
  return (UNIT_GUESS.find(([, re]) => re.test(t)) || ['piece'])[0];
}
function toNumber(v) {
  if (v === undefined || v === null || String(v).trim() === '') return '';
  const n = parseFloat(String(v).replace(/[^\d.\-]/g, ''));
  return Number.isFinite(n) ? n : 'bad';
}

let importState = null;

async function readSheet(file) {
  if (/\.xlsx$/i.test(file.name)) return readXlsx(await file.arrayBuffer());
  if (/\.(csv|txt)$/i.test(file.name)) return readCsv(await file.text());
  throw new Error('Choose an Excel (.xlsx) or CSV file. Old .xls files: open in Excel and "Save as" .xlsx first.');
}

function mapRows(type, rows) {
  const headerIndex = rows.findIndex(r => r.some(c => String(c).trim()));
  if (headerIndex < 0) throw new Error('The file is empty.');
  const head = rows[headerIndex].map(h => String(h).toLowerCase().replace(/[^a-z]/g, ''));
  const fields = IMPORT_FIELDS[type];
  const index = {};
  for (const [key, names] of Object.entries(fields)) {
    const i = head.findIndex(h => names.includes(h));
    if (i >= 0) index[key] = i;
  }
  if (index.name === undefined) throw new Error('No "Name" column found. The first row of the sheet must be the column names.');
  const cell = (r, k) => index[k] === undefined ? '' : String(r[index[k]] ?? '').trim();
  const out = [], problems = [];
  rows.slice(headerIndex + 1).forEach((r, n) => {
    const name = cell(r, 'name');
    if (!name) return;
    const line = headerIndex + n + 2;
    const row = { name };
    for (const key of Object.keys(fields)) {
      if (key === 'name' || index[key] === undefined) continue;
      const raw = cell(r, key);
      if (['price', 'trade_price', 'cost_price', 'stock', 'low_stock_threshold', 'opening_balance', 'credit_limit', 'payment_terms_days'].includes(key)) {
        const n2 = toNumber(raw);
        if (n2 === 'bad' || (n2 !== '' && n2 < 0)) { problems.push(`Row ${line} (${name}): "${raw}" is not a valid amount — left blank.`); continue; }
        if (n2 !== '') row[key] = n2;
      } else if (key === 'category') { if (raw) row.category = guessCategory(raw); }
      else if (key === 'unit') { if (raw) row.unit = guessUnit(raw); }
      else if (key === 'customer_type') { if (/trade|fundi|carpenter|tailor|wholesale/i.test(raw)) row.customer_type = 'trade'; }
      else if (raw) row[key] = raw;
    }
    out.push(row);
  });
  const found = Object.keys(index).filter(k => k !== 'name');
  return { rows: out, problems, found };
}

const TEMPLATES = {
  products: [['Name', 'Category', 'Unit', 'Price', 'Trade price', 'Buying price', 'Stock', 'Low stock alert', 'Size'],
    ['Crushed Velvet Maroon', 'Premium Fabrics', 'metre', 850, 780, 520, 45.5, 10, '140 cm wide'],
    ['Orthopedic Mattress 5x6', 'Mattresses & Cushions', 'piece', 14500, '', 10800, 6, 2, '8 inch'],
    ['Soft-close Hinges', 'Cabinetry & Joinery Hardware', 'pair', 350, 300, 220, 120, 20, '']],
  customers: [['Name', 'Phone', 'Balance owed', 'Credit limit', 'Type', 'Payment terms (days)'],
    ['Kiptoo Carpentry', '0712345678', 12000, 50000, 'trade', 14], ['Mama Chebet', '0722000111', 2500, 5000, 'retail', 30]],
  suppliers: [['Name', 'Phone', 'Balance owed'], ['Eldoret Textiles Ltd', '0700111222', 36000]],
};

function renderDataPage() {
  const page = document.getElementById('page-data');
  const card = (type, title, help) => `
    <div class="card">
      <h3 style="font-size:16px; margin-bottom:6px;">${title}</h3>
      <p style="font-size:13px; color:var(--muted); margin-bottom:12px;">${help}</p>
      <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
        <label class="btn btn-primary btn-sm" style="width:auto; cursor:pointer;">Choose Excel / CSV file
          <input type="file" accept=".xlsx,.csv,text/csv" data-import="${type}" style="display:none;"></label>
        <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-template="${type}">Download a sample</button>
      </div>
    </div>`;
  page.innerHTML = `${pageHead('Import & Export', 'Bring your records in from Jumba or a notebook, and take them out any time')}
    <div class="card" style="margin-bottom:20px; border-left:4px solid var(--gold);">
      <b>Moving from another system?</b>
      <p style="font-size:13.5px; color:var(--muted); margin-top:6px; line-height:1.6;">
        1. In the old system, export (download) your products, customers and suppliers to Excel — or type them into the samples below.<br>
        2. Import products first, then customers (with what each still owes), then suppliers (with what you still owe them).<br>
        3. You see a preview before anything is saved. Importing the same file again updates — it does not create duplicates.</p>
    </div>
    <div class="grid-3" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:16px; margin-bottom:20px;">
      ${card('products', 'Products & stock', 'Name, category, unit (metre, kg, piece…), selling price, trade price, buying price, stock.')}
      ${card('customers', 'Customers who owe you', 'Name, phone, balance owed, credit limit, retail or trade.')}
      ${card('suppliers', 'Suppliers you owe', 'Name, phone, balance you still owe them.')}
    </div>
    <div id="import-preview"></div>
    <div class="card">
      <h3 style="font-size:16px; margin-bottom:6px;">Download your records (Excel)</h3>
      <p style="font-size:13px; color:var(--muted); margin-bottom:12px;">Your data is yours — keep a copy or open it in Excel any time.</p>
      <div style="display:flex; gap:10px; align-items:end; flex-wrap:wrap; margin-bottom:12px;">
        <div class="field" style="margin:0;"><label>From</label><input type="date" id="exp-range-from" value="${todayKE().slice(0, 8)}01" max="${todayKE()}"></div>
        <div class="field" style="margin:0;"><label>To</label><input type="date" id="exp-range-to" value="${todayKE()}" max="${todayKE()}"></div>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-export="stock">Stock list</button>
        <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-export="sales">Sales (dates above)</button>
        <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-export="debtors">Who owes you</button>
        <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-export="expenses">Expenses (dates above)</button>
        <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-export="suppliers">Suppliers</button>
      </div>
    </div>`;
}

document.getElementById('page-data')?.addEventListener('change', async (e) => {
  const input = e.target.closest('[data-import]');
  if (!input || !input.files[0]) return;
  const type = input.dataset.import;
  const preview = document.getElementById('import-preview');
  preview.innerHTML = '<div class="card" style="margin-bottom:20px;">Reading the file…</div>';
  try {
    const mapped = mapRows(type, await readSheet(input.files[0]));
    if (!mapped.rows.length) throw new Error('No rows with a name were found under the column names.');
    importState = { type, ...mapped };
    drawImportPreview();
  } catch (err) {
    preview.innerHTML = `<div class="card" style="margin-bottom:20px; color:var(--danger);">${escapeHtml(err.message)}</div>`;
  } finally { input.value = ''; }
});

function drawImportPreview() {
  const { type, rows, problems, found } = importState;
  const cols = ['name', ...Object.keys(IMPORT_FIELDS[type]).filter(k => k !== 'name' && found.includes(k))];
  const label = (k) => ({ cost_price: 'Buying price', trade_price: 'Trade price', low_stock_threshold: 'Low stock alert',
    opening_balance: 'Balance owed', credit_limit: 'Credit limit', customer_type: 'Type', payment_terms_days: 'Terms (days)' }[k]
    || k[0].toUpperCase() + k.slice(1));
  const fmt = (k, v) => v === undefined ? '' : ['price', 'trade_price', 'cost_price', 'opening_balance', 'credit_limit'].includes(k) ? money(v) : escapeHtml(String(v));
  const owedTotal = rows.reduce((s, r) => s + (Number(r.opening_balance) || 0), 0);
  document.getElementById('import-preview').innerHTML = `
    <div class="card" style="margin-bottom:20px;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:10px;">
        <h3 style="font-size:16px;">Check before saving — ${rows.length} ${type}${owedTotal ? ` · ${money(owedTotal)} owed in total` : ''}</h3>
        <div style="display:flex; gap:8px;">
          <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" id="import-cancel">Cancel</button>
          <button type="button" class="btn btn-primary btn-sm" style="width:auto;" id="import-go">Import ${rows.length}</button>
        </div>
      </div>
      <p style="font-size:12.5px; color:var(--muted); margin-bottom:10px;">Columns found: ${cols.map(label).join(', ')}.
        ${type === 'products' ? 'Categories and units were matched to the closest ones in this system.' : ''}</p>
      ${problems.length ? `<div class="form-error" style="display:block; margin-bottom:10px;">${problems.slice(0, 8).map(escapeHtml).join('<br>')}${problems.length > 8 ? `<br>…and ${problems.length - 8} more` : ''}</div>` : ''}
      <div class="table-wrap" style="max-height:320px; overflow:auto;"><table>
        <thead><tr>${cols.map(c => `<th>${label(c)}</th>`).join('')}</tr></thead>
        <tbody>${rows.slice(0, 50).map(r => `<tr>${cols.map(c => `<td>${fmt(c, r[c])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      ${rows.length > 50 ? `<p style="font-size:12px; color:var(--muted); margin-top:8px;">Showing the first 50 of ${rows.length}.</p>` : ''}
    </div>`;
  document.getElementById('import-cancel').addEventListener('click', () => { importState = null; document.getElementById('import-preview').innerHTML = ''; });
  document.getElementById('import-go').addEventListener('click', async (ev) => {
    ev.target.disabled = true;
    try {
      const r = await api(`/business?resource=import&type=${type}`, { method: 'POST', body: JSON.stringify({ rows }) });
      document.getElementById('import-preview').innerHTML = `<div class="card" style="margin-bottom:20px; border-left:4px solid var(--success);">
        <b>Done.</b> ${r.created} added, ${r.updated} updated${r.opening_balances ? `, ${r.opening_balances} opening balance${r.opening_balances === 1 ? '' : 's'} recorded` : ''}.</div>`;
      importState = null;
      if (type === 'products') allProducts = [];
    } catch (err) {
      ev.target.disabled = false;
      showToast(err.message, 'error');
    }
  });
}

/* ═══════════ Export to Excel (CSV) ═══════════ */
function downloadCsv(filename, rows) {
  const esc = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;      // stop spreadsheet formulas from running
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = '﻿' + rows.map(r => r.map(esc).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.getElementById('page-data')?.addEventListener('click', async (e) => {
  const tpl = e.target.closest('[data-template]');
  if (tpl) return downloadCsv(`baraka-${tpl.dataset.template}-sample.csv`, TEMPLATES[tpl.dataset.template]);
  const exp = e.target.closest('[data-export]');
  if (!exp) return;
  const from = document.getElementById('exp-range-from').value;
  const to = document.getElementById('exp-range-to').value;
  const stamp = todayKE();
  try {
    if (exp.dataset.export === 'stock') {
      const list = await api('/products');
      downloadCsv(`baraka-stock-${stamp}.csv`, [['Name', 'Category', 'Unit', 'Price', 'Trade price', 'Buying price', 'Stock', 'Stock value (buying price)', 'Low stock alert', 'Size', 'Active'],
        ...list.map(p => [p.name, p.category, p.unit, p.price, p.trade_price ?? '', p.cost_price, p.stock_quantity,
          Math.round(Number(p.stock_quantity) * Number(p.cost_price) * 100) / 100, p.low_stock_threshold, p.size || '', p.is_active === false ? 'no' : 'yes'])]);
    } else if (exp.dataset.export === 'sales') {
      const list = await api(`/orders?from=${from}&to=${to}&limit=1000`);
      downloadCsv(`baraka-sales-${from}-to-${to}.csv`, [['Date', 'Sale', 'Customer', 'Items', 'Total', 'Paid', 'Balance', 'Paid with', 'Status'],
        ...list.map(o => [new Date(o.created_at).toLocaleString('en-KE'), o.order_number, o.customer_name,
          (o.order_items || []).map(i => `${Number(i.quantity)} x ${i.product_name}`).join('; '),
          o.total_amount, o.amount_paid, Math.round((o.total_amount - o.amount_paid) * 100) / 100, o.payment_method, o.payment_status])]);
    } else if (exp.dataset.export === 'debtors') {
      const list = await api('/business?resource=report&type=debtors');
      downloadCsv(`baraka-who-owes-${stamp}.csv`, [['Customer', 'Phone', 'Type', 'Balance', 'Credit limit', 'Oldest due date', 'Days late'],
        ...list.map(d => [d.name, d.phone || '', d.customer_type, d.balance, d.credit_limit, d.oldest_due || '', d.days_overdue])]);
    } else if (exp.dataset.export === 'expenses') {
      const data = await api(`/business?resource=expenses&from=${from}&to=${to}`);
      downloadCsv(`baraka-expenses-${from}-to-${to}.csv`, [['Date', 'What for', 'Amount', 'Paid with', 'Note'],
        ...data.items.map(x => [x.spent_on, x.category, x.amount, x.paid_via, x.note || ''])]);
    } else if (exp.dataset.export === 'suppliers') {
      const list = await api('/business?resource=suppliers');
      downloadCsv(`baraka-suppliers-${stamp}.csv`, [['Supplier', 'Phone', 'Bought', 'Paid', 'You owe', 'Last delivery'],
        ...list.map(s => [s.name, s.phone || '', s.total_purchased, s.total_paid, s.balance, s.last_purchase || ''])]);
    }
  } catch (err) { showToast(err.message, 'error'); }
});

/* ═══════════ Styles ═══════════ */
(function () {
  const el = document.createElement('style');
  el.textContent = `
    #connection-bar{position:fixed;left:50%;transform:translateX(-50%);bottom:84px;z-index:300;display:none;align-items:center;gap:12px;
      padding:10px 16px;border-radius:999px;font-size:13.5px;box-shadow:0 6px 24px rgba(0,0,0,.18);max-width:calc(100vw - 32px);}
    #connection-bar.off{background:#3B2A20;color:#F5F0E6;} #connection-bar.sync{background:#2F6A4F;color:#fff;}
    #connection-bar.warn{background:#B3453A;color:#fff;}
    #connection-bar button{background:rgba(255,255,255,.18);border:0;color:inherit;border-radius:999px;padding:4px 12px;font:inherit;cursor:pointer;}
    @media (min-width: 901px){ #connection-bar{bottom:24px;} }
  `;
  document.head.appendChild(el);
})();

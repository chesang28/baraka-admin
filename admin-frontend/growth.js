/* Baraka admin — tools that make the shop grow:
   - Report for bank / SACCO (6 months, printable) — take it to any lender
   - Margin guard: items selling below their buying price or at a thin margin
   - Price list on WhatsApp and printable shelf labels
   Uses helpers from index.html, business.js and extras.js. */

const SHOP = { name: 'Baraka West Mini Hardware', place: 'Kabarnet, Baringo County, Kenya', phone: '0723 068 125', email: 'barakaminihardware@gmail.com' };

// A separate printable page (opens the browser's print / "Save as PDF").
function openPrintable(title, bodyHtml) {
  const w = window.open('', '_blank');
  if (!w) { showToast('Allow pop-ups for this site to print.', 'error'); return; }
  w.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
      body{font-family:Georgia,'Times New Roman',serif;color:#221D1A;margin:32px;line-height:1.45;}
      h1{font-size:22px;margin:0;} h2{font-size:15px;margin:26px 0 8px;border-bottom:2px solid #C9A15D;padding-bottom:4px;}
      .muted{color:#6b5e4f;font-size:12.5px;} .head{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #3B2A20;padding-bottom:10px;}
      table{width:100%;border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;font-size:12.5px;}
      th,td{padding:6px 8px;border-bottom:1px solid #E7DFD1;text-align:right;} th:first-child,td:first-child{text-align:left;}
      th{background:#F5F0E6;font-weight:600;} tfoot td{font-weight:700;border-top:2px solid #3B2A20;}
      .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;font-family:Arial,sans-serif;}
      .box{border:1px solid #E7DFD1;border-radius:6px;padding:10px;} .box b{display:block;font-size:17px;margin-top:4px;}
      .labels{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;}
      .label{border:1.5px dashed #8C6A4E;border-radius:6px;padding:10px;text-align:center;page-break-inside:avoid;font-family:Arial,sans-serif;}
      .label .n{font-weight:700;font-size:13px;min-height:32px;} .label .p{font-size:22px;font-weight:800;margin:6px 0 2px;font-family:Georgia,serif;}
      .label .u{font-size:11px;color:#6b5e4f;} .label .t{font-size:11px;margin-top:4px;color:#2F6A4F;}
      .noprint{margin-bottom:18px;} .noprint button{font:inherit;padding:8px 16px;border-radius:999px;border:0;background:#3B2A20;color:#F5F0E6;cursor:pointer;}
      @media print{ .noprint{display:none;} body{margin:12mm;} }
    </style></head><body>
    <div class="noprint"><button onclick="print()">Print / Save as PDF</button></div>
    ${bodyHtml}</body></html>`);
  w.document.close();
}

/* ═══════════ Report for bank / SACCO ═══════════ */
function monthRanges(count) {
  const t = todayKE();
  let first = t.slice(0, 8) + '01';
  const out = [];
  for (let i = 0; i < count; i++) {
    const to = i === 0 ? t : addDays(addDays(first, 32).slice(0, 8) + '01', -1);
    out.unshift({ from: first, to, label: new Date(first + 'T00:00:00').toLocaleDateString('en-KE', { month: 'short', year: 'numeric' }) });
    first = addDays(first, -1).slice(0, 8) + '01';
  }
  return out;
}

async function openLenderReport() {
  showToast('Preparing the report…');
  try {
    const months = monthRanges(6);
    const reports = await Promise.all(months.map(m => api(`/business?resource=report&type=business&from=${m.from}&to=${m.to}`)));
    const [debtors, suppliers] = await Promise.all([
      api('/business?resource=report&type=debtors'),
      api('/business?resource=suppliers').catch(() => []),
    ]);
    const n = (v) => Number(v) || 0;
    const sum = (k) => reports.reduce((s, r) => s + n(r[k]), 0);
    const full = reports.slice(0, -1).filter(r => n(r.revenue) > 0);    // complete months with sales
    const avg = (k) => full.length ? full.reduce((s, r) => s + n(r[k]), 0) / full.length : 0;
    const receivable = debtors.reduce((s, d) => s + n(d.balance), 0);
    const overdue = debtors.filter(d => d.days_overdue > 30).reduce((s, d) => s + n(d.balance), 0);
    const payable = suppliers.reduce((s, x) => s + Math.max(0, n(x.balance)), 0);
    const stock = n(reports[reports.length - 1].stock_value);
    const firstFull = full[0], lastFull = full[full.length - 1];
    const growth = firstFull && lastFull && firstFull !== lastFull && n(firstFull.revenue) > 0
      ? Math.round(100 * (n(lastFull.revenue) - n(firstFull.revenue)) / n(firstFull.revenue)) : null;
    const margin = sum('revenue') > 0 ? Math.round(1000 * sum('gross_profit') / sum('revenue')) / 10 : 0;
    const scope = window.branchLabel ? branchLabel() : 'all branches';
    const row = (m, r) => `<tr><td>${escapeHtml(m.label)}${m.to === todayKE() ? ' (to date)' : ''}</td><td>${money(r.revenue)}</td><td>${money(r.cost_of_goods)}</td>
      <td>${money(r.gross_profit)}</td><td>${money(r.expenses)}</td><td>${money(r.net_profit)}</td><td>${n(r.transactions)}</td></tr>`;
    openPrintable(`${SHOP.name} — business report`, `
      <div class="head"><div><h1>${SHOP.name}</h1><div class="muted">${SHOP.place} · ${SHOP.phone} · ${SHOP.email}</div></div>
        <div class="muted" style="text-align:right;">Business performance report<br>${escapeHtml(months[0].label)} – ${escapeHtml(months[5].label)} · ${escapeHtml(scope)}<br>Prepared ${niceDate(todayKE())}</div></div>
      <h2>Summary</h2>
      <div class="grid">
        <div class="box">Average monthly sales<b>${money(avg('revenue'))}</b><span class="muted">complete months</span></div>
        <div class="box">Average monthly net profit<b>${money(avg('net_profit'))}</b><span class="muted">after buying cost and expenses</span></div>
        <div class="box">Gross margin<b>${margin}%</b><span class="muted">over the 6 months</span></div>
        <div class="box">Stock on hand (at cost)<b>${money(stock)}</b></div>
        <div class="box">Owed by customers<b>${money(receivable)}</b><span class="muted">${money(overdue)} more than 30 days late</span></div>
        <div class="box">Owed to suppliers<b>${money(payable)}</b></div>
      </div>
      ${growth !== null ? `<p class="muted" style="margin-top:10px;">Sales changed by <b>${growth > 0 ? '+' : ''}${growth}%</b> from ${escapeHtml(firstFull === reports[0] ? months[0].label : months[reports.indexOf(firstFull)].label)} to ${escapeHtml(months[reports.indexOf(lastFull)].label)}.</p>` : ''}
      <h2>Month by month</h2>
      <table><thead><tr><th>Month</th><th>Sales</th><th>Buying cost</th><th>Gross profit</th><th>Expenses</th><th>Net profit</th><th>Sales count</th></tr></thead>
        <tbody>${months.map((m, i) => row(m, reports[i])).join('')}</tbody>
        <tfoot><tr><td>Total</td><td>${money(sum('revenue'))}</td><td>${money(sum('cost_of_goods'))}</td><td>${money(sum('gross_profit'))}</td>
          <td>${money(sum('expenses'))}</td><td>${money(sum('net_profit'))}</td><td>${sum('transactions')}</td></tr></tfoot></table>
      <h2>Best-selling products (last 6 months)</h2>
      <table><thead><tr><th>Product</th><th>Sales</th><th>Profit</th><th>Margin</th></tr></thead><tbody>
        ${(() => {
          const byP = {};
          reports.forEach(r => (r.product_margins || []).forEach(p => {
            const x = byP[p.product_id] = byP[p.product_id] || { name: p.product_name, revenue: 0, profit: 0 };
            x.revenue += n(p.revenue); x.profit += n(p.profit);
          }));
          const top = Object.values(byP).sort((a, b) => b.revenue - a.revenue).slice(0, 10);
          return top.length ? top.map(p => `<tr><td>${escapeHtml(p.name)}</td><td>${money(p.revenue)}</td><td>${money(p.profit)}</td>
            <td>${p.revenue > 0 ? Math.round(1000 * p.profit / p.revenue) / 10 : 0}%</td></tr>`).join('') : '<tr><td colspan="4">No sales yet.</td></tr>';
        })()}</tbody></table>
      <p class="muted" style="margin-top:22px;">Figures come from the shop's sales, delivery and expense records in the Baraka management system.
        Sales are recorded at the till; buying cost is the average buying price of the goods sold. Undone (cancelled) sales are excluded.</p>
      <p style="margin-top:40px;font-family:Arial,sans-serif;font-size:12.5px;">Owner's signature: ______________________ &nbsp;&nbsp; Date: ______________</p>`);
  } catch (err) { showToast(err.message, 'error'); }
}

/* ═══════════ Margin guard (dashboard, owner/manager) ═══════════ */
async function drawMarginGuard() {
  const box = document.getElementById('dash-margin');
  if (!box || !['owner', 'manager'].includes(currentAdmin?.role)) return;
  let products = [];
  try { products = await api('/products'); } catch (_) { return; }
  const issues = products.filter(p => p.is_active !== false && Number(p.cost_price) > 0).map(p => {
    const price = Number(p.price), cost = Number(p.cost_price), trade = Number(p.trade_price) || 0;
    const margin = price > 0 ? Math.round(1000 * (price - cost) / price) / 10 : -100;
    let problem = null;
    if (price <= cost) problem = `sells at ${money(price)} but costs ${money(cost)} — losing ${money(cost - price)} on each`;
    else if (trade > 0 && trade <= cost) problem = `trade price ${money(trade)} is below the buying price ${money(cost)}`;
    else if (margin < 10) problem = `only ${margin}% margin (${money(price - cost)} profit on each)`;
    return problem ? { p, problem, serious: price <= cost || (trade > 0 && trade <= cost) } : null;
  }).filter(Boolean).sort((a, b) => b.serious - a.serious);
  if (!issues.length) { box.innerHTML = ''; return; }
  box.innerHTML = (`<div class="card" id="margin-guard" style="margin-bottom:20px; border-left:4px solid var(--danger);">
    <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:8px;">
      <h3 style="font-size:16px;">Check these prices</h3><span class="badge badge-danger">${issues.length}</span></div>
    <p style="font-size:13px; color:var(--muted); margin-bottom:8px;">Buying prices change with each delivery. These items now make little or no profit:</p>
    ${issues.slice(0, 6).map(i => `<div style="display:flex; justify-content:space-between; gap:10px; padding:7px 0; border-bottom:1px solid var(--line); font-size:13.5px;">
      <span><b>${escapeHtml(i.p.name)}</b> — ${i.problem}</span>
      <button type="button" class="btn btn-ghost btn-sm" style="width:auto;" onclick="goToPage('products'); setTimeout(() => openEditProduct(${Number(i.p.id)}), 400)">Fix price</button></div>`).join('')}
    ${issues.length > 6 ? `<p style="font-size:12.5px; color:var(--muted); margin-top:6px;">…and ${issues.length - 6} more.</p>` : ''}
  </div>`);
}
const _loadDashboardBusiness = loadDashboard;
loadDashboard = async function () {
  await _loadDashboardBusiness();
  drawMarginGuard();
};

/* ═══════════ Price list (WhatsApp) and shelf labels ═══════════ */
document.getElementById('price-list-btn')?.addEventListener('click', async () => {
  let products = [];
  try { products = await api('/products'); } catch (err) { return showToast(err.message, 'error'); }
  const cats = [...new Set(products.filter(p => p.is_active !== false).map(p => p.category))];
  const m = openModal({
    title: 'Price list & shelf labels',
    body: `
      <div class="field"><label>Which products?</label><div style="display:flex; flex-direction:column; gap:6px;">
        ${cats.map(c => `<label style="display:flex; gap:8px; align-items:center; font-size:14px;"><input type="checkbox" name="cat" value="${escapeHtml(c)}" checked> ${escapeHtml(c)}</label>`).join('')}
        <label style="display:flex; gap:8px; align-items:center; font-size:14px; margin-top:6px;"><input type="checkbox" name="instock" checked> Only items in stock</label>
        <label style="display:flex; gap:8px; align-items:center; font-size:14px;"><input type="checkbox" name="qr" checked> QR code on labels (opens the item on the website)</label>
      </div></div>
      <div class="field"><label>Prices</label><select name="prices">
        <option value="retail">Normal prices</option><option value="trade">Trade prices (carpenters & tailors)</option><option value="both">Both</option></select></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" id="labels-btn">Print shelf labels</button>
        <button type="button" class="btn btn-primary" id="pricelist-wa-btn">Send price list on WhatsApp</button>
      </div>`,
  });
  const pick = () => {
    const chosen = [...m.form.querySelectorAll('input[name=cat]:checked')].map(i => i.value);
    const inStock = m.form.elements.instock.checked;
    return products.filter(p => p.is_active !== false && chosen.includes(p.category) && (!inStock || Number(p.stock_quantity) > 0))
      .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  };
  const priceText = (p, mode) => {
    const unit = unitShort(p.unit);
    const trade = Number(p.trade_price) > 0 ? Number(p.trade_price) : null;
    if (mode === 'trade') return `${money(trade || p.price)}/${unit}`;
    if (mode === 'both' && trade) return `${money(p.price)}/${unit} (trade ${money(trade)})`;
    return `${money(p.price)}/${unit}`;
  };
  m.wrap.querySelector('#pricelist-wa-btn').addEventListener('click', () => {
    const list = pick();
    if (!list.length) return showToast('No products match.', 'error');
    const mode = m.form.elements.prices.value;
    const lines = [`*${SHOP.name} — price list ${niceDate(todayKE())}*${mode === 'trade' ? ' (trade prices)' : ''}`];
    let cat = '';
    list.forEach(p => {
      if (p.category !== cat) { cat = p.category; lines.push('', `*${cat}*`); }
      lines.push(`• ${p.name}${p.size ? ` (${p.size})` : ''} — ${priceText(p, mode)}`);
    });
    lines.push('', `Order on WhatsApp or call ${SHOP.phone}. Kabarnet Branch (Referral Hospital Road) & Stadium Branch.`);
    openWhatsApp('', lines.join('\n'));
  });
  m.wrap.querySelector('#labels-btn').addEventListener('click', () => {
    const list = pick();
    if (!list.length) return showToast('No products match.', 'error');
    const mode = m.form.elements.prices.value;
    openPrintable('Shelf labels', `<div class="labels">${list.map(p => {
      const trade = Number(p.trade_price) > 0 ? Number(p.trade_price) : null;
      const price = mode === 'trade' && trade ? trade : Number(p.price);
      return `<div class="label"><div class="n">${escapeHtml(p.name)}</div>
        <div class="p">${money(price)}</div><div class="u">per ${escapeHtml(p.unit || 'piece')}${p.size ? ' · ' + escapeHtml(p.size) : ''}</div>
        ${mode === 'both' && trade ? `<div class="t">Trade: ${money(trade)}</div>` : ''}
        <svg class="bc" data-code="${escapeHtml(p.barcode || `BW${String(p.id).padStart(5, '0')}`)}"></svg>
        ${m.form.elements.qr?.checked ? `<div class="qr" data-url="${escapeHtml((typeof SITE_URL !== 'undefined' ? SITE_URL : 'https://barakamini-main-website.vercel.app') + '/?p=' + Number(p.id))}" style="display:flex; justify-content:center; margin:4px 0;"></div><div class="u">Scan for photos &amp; colours</div>` : ''}
        <div class="u" style="margin-top:2px;">${SHOP.name}</div></div>`;
    }).join('')}</div>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/jsbarcode/3.11.6/JsBarcode.all.min.js"><\/script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"><\/script>
    <script>document.querySelectorAll('svg.bc').forEach(function (s) { try { JsBarcode(s, s.dataset.code, { format: 'CODE128', height: 34, width: 1.4, fontSize: 11, margin: 2 }); } catch (e) { s.remove(); } });
    document.querySelectorAll('.qr').forEach(function (d) { try { new QRCode(d, { text: d.dataset.url, width: 70, height: 70 }); } catch (e) {} });<\/script>`);
  });
});

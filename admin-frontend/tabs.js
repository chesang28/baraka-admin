/* Baraka admin — tab-by-tab polish: Trends page, dashboard sales chart,
   bargaining at the till, and stock filters/sorting. Loaded last. */

/* ═══════════ Small bar chart (SVG, no libraries) ═══════════ */
function barChart(points, { height = 140, label = (p) => p.label, value = (p) => p.value, line = null, money: isMoney = true } = {}) {
  const max = Math.max(1, ...points.map(value), ...(line ? points.map(line) : [0]));
  const w = 100 / Math.max(points.length, 1);
  const bars = points.map((p, i) => {
    const h = Math.round((value(p) / max) * (height - 22));
    const tip = `${label(p)}: ${isMoney ? money(value(p)) : value(p)}${line ? ` · profit ${money(line(p))}` : ''}`;
    return `<g><title>${escapeHtml(tip)}</title>
      <rect x="${i * w + w * 0.15}%" y="${height - 18 - h}" width="${w * 0.7}%" height="${Math.max(h, value(p) > 0 ? 2 : 0)}" rx="3" fill="var(--gold)"></rect></g>`;
  }).join('');
  const dots = line ? points.map((p, i) => {
    const y = height - 18 - Math.round((line(p) / max) * (height - 22));
    return `<circle cx="${i * w + w / 2}%" cy="${y}" r="3" fill="var(--success)"><title>${escapeHtml(label(p))}: profit ${money(line(p))}</title></circle>`;
  }).join('') : '';
  const every = Math.ceil(points.length / 8);
  const last = points.length - 1;
  const labels = points.map((p, i) => i % every === 0 && (i === last || last - i >= every / 2) || (i === last && last % every >= every / 2)
    ? `<text x="${i * w + w / 2}%" y="${height - 4}" text-anchor="middle" font-size="10" fill="var(--muted)">${escapeHtml(label(p))}</text>` : '').join('');
  return `<svg width="100%" height="${height}" role="img" aria-label="Chart" style="display:block;">${bars}${dots}${labels}</svg>`;
}
const shortDay = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-KE', { day: 'numeric', month: 'short' });

/* ═══════════ Dashboard: last 14 days ═══════════ */
const _loadDashboardGrowth = loadDashboard;
loadDashboard = async function () {
  await _loadDashboardGrowth();
  if (!['owner', 'manager'].includes(currentAdmin?.role)) return;
  try {
    const t = await api('/sales/reports?type=trends&days=14');
    const total = t.days.reduce((s, d) => s + Number(d.revenue), 0);
    const slot = document.getElementById('dash-chart-slot');
    if (slot) slot.innerHTML = (`<div class="card" id="dash-chart" style="margin-bottom:20px;">
      <div style="display:flex; justify-content:space-between; align-items:baseline; gap:10px; margin-bottom:8px;">
        <h3 style="font-size:16px;">Last 14 days</h3>
        <span style="font-size:13px; color:var(--muted);">${money(total)} in sales · <span style="color:var(--success)">●</span> profit</span></div>
      ${barChart(t.days, { label: (d) => shortDay(d.date), value: (d) => Number(d.revenue), line: (d) => Number(d.profit) })}
      <button class="btn btn-ghost btn-sm" style="width:auto; margin-top:8px;" onclick="goToPage('analytics')">See trends</button></div>`);
  } catch (_) { /* chart is optional */ }
};

/* ═══════════ Trends (replaces the old Analytics page) ═══════════ */
const DOW = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
loadAnalytics = async function (days) {
  days = days || 30;
  const page = document.getElementById('page-analytics');
  page.innerHTML = `${pageHead('Trends', 'When and what sells — plan stock, staff and offers' + (window.branchLabel ? ' — ' + branchLabel() : ''))}
    <div class="filter-pills" style="margin-bottom:16px;">${[7, 30, 90].map(d => `<button class="pill ${d === days ? 'active' : ''}" data-trend-days="${d}">${d} days</button>`).join('')}</div>
    <div id="trend-body"><p style="color:var(--muted)">Loading…</p></div>`;
  page.querySelectorAll('[data-trend-days]').forEach(b => b.addEventListener('click', () => loadAnalytics(Number(b.dataset.trendDays))));
  let t;
  try { t = await api(`/sales/reports?type=trends&days=${days}`); }
  catch (err) { document.getElementById('trend-body').innerHTML = `<div class="card" style="color:var(--danger)">${escapeHtml(err.message)}</div>`; return; }
  const total = t.days.reduce((s, d) => s + Number(d.revenue), 0);
  const profit = t.days.reduce((s, d) => s + Number(d.profit), 0);
  const sales = t.days.reduce((s, d) => s + Number(d.sales), 0);
  const selling = t.days.filter(d => Number(d.revenue) > 0);
  const best = selling.slice().sort((a, b) => b.revenue - a.revenue)[0];
  const weekdays = [1, 2, 3, 4, 5, 6, 7].map(dow => t.weekdays.find(w => w.dow === dow) || { dow, revenue: 0, sales: 0 });
  const bestDow = weekdays.slice().sort((a, b) => b.revenue - a.revenue)[0];
  const hours = Array.from({ length: 14 }, (_, i) => i + 7).map(h => t.hours.find(x => x.hour === h) || { hour: h, revenue: 0, sales: 0 });
  const bestHour = hours.slice().sort((a, b) => b.sales - a.sales)[0];
  const catTotal = t.categories.reduce((s, c) => s + Number(c.revenue), 0) || 1;
  const methodTotal = t.methods.reduce((s, m) => s + Number(m.revenue), 0) || 1;
  const card = (title, inner, extra = '') => `<div class="card" style="margin-bottom:20px;"><h3 style="font-size:16px; margin-bottom:10px;">${title}</h3>${inner}${extra}</div>`;
  document.getElementById('trend-body').innerHTML = `
    <div class="grid-4" style="margin-bottom:16px;">
      ${stat('Sales', money(total), `${sales} sale${sales === 1 ? '' : 's'}`)}
      ${stat('Profit (before expenses)', money(profit), total ? `${Math.round(1000 * profit / total) / 10}% margin` : '')}
      ${stat('Average per sale', money(sales ? Math.round(total / sales) : 0))}
      ${stat('Discounts given', money(t.discounts), 'bargaining off the normal price', Number(t.discounts) > total * 0.05 ? 'danger' : null)}
    </div>
    ${card(`Sales per day${best ? ` <span style="font-size:13px; color:var(--muted); font-weight:400;">— best: ${shortDay(best.date)}, ${money(best.revenue)}</span>` : ''}`,
      barChart(t.days, { height: 170, label: (d) => shortDay(d.date), value: (d) => Number(d.revenue), line: (d) => Number(d.profit) }))}
    <div class="grid-2">
      ${card('Best days of the week', barChart(weekdays, { label: (w) => DOW[w.dow], value: (w) => Number(w.revenue) }),
        bestDow && bestDow.revenue > 0 ? `<p style="font-size:13px; color:var(--muted); margin-top:6px;">${DOW[bestDow.dow]} is your strongest day — have full stock and help in the shop.</p>` : '')}
      ${card('Busiest hours', barChart(hours, { label: (h) => `${h.hour}`, value: (h) => Number(h.sales), money: false }),
        bestHour && bestHour.sales > 0 ? `<p style="font-size:13px; color:var(--muted); margin-top:6px;">Most sales between ${bestHour.hour}:00 and ${bestHour.hour + 1}:00.</p>` : '')}
    </div>
    <div class="grid-2">
      ${card('Sales by department', t.categories.length ? t.categories.map(c => `
        <div style="margin-bottom:10px; font-size:13.5px;"><div style="display:flex; justify-content:space-between;"><span>${escapeHtml(c.category)}</span>
          <span class="mono">${money(c.revenue)} · ${Math.round(100 * c.revenue / catTotal)}%</span></div>
          <div style="background:var(--cream); border-radius:6px; height:8px; margin-top:4px;"><div style="height:100%; border-radius:6px; background:var(--gold); width:${Math.round(100 * c.revenue / catTotal)}%;"></div></div>
          <div style="font-size:12px; color:var(--muted); margin-top:2px;">profit ${money(c.profit)}${c.revenue > 0 ? ` (${Math.round(100 * c.profit / c.revenue)}%)` : ''}</div></div>`).join('')
        : '<p style="color:var(--muted); font-size:14px;">No sales in this period.</p>')}
      ${card('How customers pay', t.methods.length ? t.methods.map(m => `
        <div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px solid var(--line); font-size:13.5px;">
          <span>${escapeHtml(METHOD_LABEL[m.method] || m.method)}</span><span class="mono">${money(m.revenue)} · ${Math.round(100 * m.revenue / methodTotal)}%</span></div>`).join('')
        : '<p style="color:var(--muted); font-size:14px;">No sales in this period.</p>')}
    </div>`;
};

/* ═══════════ Till: bargaining (agreed price per item) ═══════════ */
const _posPriceBase = posPrice;
posPrice = function (item) { return item.agreed != null ? item.agreed : _posPriceBase(item); };

const _renderPosCartBase = renderPosCart;
renderPosCart = function () {
  _renderPosCartBase();
  posCart.forEach(item => {
    const remove = document.querySelector(`#pos-cart-list [onclick="removeFromPosCart(${item.product_id})"]`);
    const sub = remove?.parentElement?.querySelector('div > div:nth-child(2)');
    if (!sub || sub.querySelector('[data-agree]')) return;
    const list = _posPriceBase(item);
    if (item.agreed != null && item.agreed !== list) {
      sub.insertAdjacentHTML('beforeend', ` <s style="opacity:.6;">${money(list)}</s>`);
    }
    sub.insertAdjacentHTML('beforeend', ` · <button type="button" data-agree="${Number(item.product_id)}" style="background:none; border:0; padding:0; color:var(--gold-deep); font:inherit; text-decoration:underline; cursor:pointer;">change price</button>`);
  });
};
document.getElementById('pos-cart-list')?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-agree]');
  if (!btn) return;
  const item = posCart.find(c => c.product_id === Number(btn.dataset.agree));
  if (!item) return;
  const list = _posPriceBase(item);
  openModal({
    title: `Agreed price — ${item.name}`,
    submitLabel: 'Use this price',
    body: `<p style="font-size:14px; margin:-4px 0 12px;">Normal price: <b>${money(list)}</b> per ${escapeHtml(unitShort(item.unit))}.</p>
      <div class="field"><label>Agreed price per ${escapeHtml(unitShort(item.unit))} (KSh)</label>
        <input name="price" type="number" min="0" step="1" value="${item.agreed != null ? item.agreed : list}" required></div>
      <p style="font-size:12.5px; color:var(--muted);">Discounts show in Trends, so you can see how much bargaining costs each month.</p>`,
    onSubmit: async (form) => {
      const v = Math.round(Number(form.elements.price.value) * 100) / 100;
      if (!(v >= 0)) throw new Error('Enter a price of 0 or more.');
      item.agreed = v === list ? null : v;
      renderPosCart();
    },
  });
});

/* ═══════════ Products: show and sort ═══════════ */
let stockView = 'all', stockSort = 'name';
(function addStockControls() {
  const toolbar = document.querySelector('#stock-view-mystock .toolbar');
  if (!toolbar || document.getElementById('stock-view')) return;
  toolbar.insertAdjacentHTML('beforeend', `
    <select id="stock-view" aria-label="Show" style="padding:10px 12px; border:1px solid var(--line); border-radius:8px; background:var(--paper); color:var(--charcoal); font:inherit;">
      <option value="all">Show: all</option><option value="low">Low stock</option><option value="out">Out of stock</option>
      <option value="instock">In stock</option><option value="inactive">Removed</option></select>
    <select id="stock-sort" aria-label="Sort" style="padding:10px 12px; border:1px solid var(--line); border-radius:8px; background:var(--paper); color:var(--charcoal); font:inherit;">
      <option value="name">Sort: name</option><option value="stock">Least stock first</option><option value="value">Most money in stock</option><option value="price">Highest price</option></select>`);
  toolbar.style.display = 'flex'; toolbar.style.gap = '8px'; toolbar.style.flexWrap = 'wrap';
  document.getElementById('stock-view').addEventListener('change', (e) => { stockView = e.target.value; renderProductsTable(); });
  document.getElementById('stock-sort').addEventListener('change', (e) => { stockSort = e.target.value; renderProductsTable(); });
})();
const _renderProductsTableBase = renderProductsTable;
renderProductsTable = function () {
  const saved = allProducts;
  const q = (p) => Number(p.stock_quantity) || 0;
  let rows = saved.filter(p => {
    if (stockView === 'inactive') return p.is_active === false;
    if (p.is_active === false) return stockView === 'all';
    if (stockView === 'low') return q(p) > 0 && q(p) <= Number(p.low_stock_threshold ?? 5);
    if (stockView === 'out') return q(p) <= 0;
    if (stockView === 'instock') return q(p) > 0;
    return true;
  });
  const by = {
    name: (a, b) => a.name.localeCompare(b.name),
    stock: (a, b) => q(a) - q(b),
    value: (a, b) => q(b) * Number(b.cost_price || 0) - q(a) * Number(a.cost_price || 0),
    price: (a, b) => Number(b.price) - Number(a.price),
  }[stockSort];
  rows = rows.slice().sort(by);
  allProducts = rows;
  try { _renderProductsTableBase(); } finally { allProducts = saved; }
};

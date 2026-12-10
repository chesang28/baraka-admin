/* Baraka admin — the public website: deal of the week, labour prices for the instant
   upholstery quote, photos of finished work, customer reviews and what visitors look for. */

// The website's standard fabric metres per item (normal fabric), used when the owner leaves a box empty.
const DEFAULT_METRES = { sofa1: 3, sofa3: 10, sofa7: 30, diningchair: 1.5, headboard: 3.2, 'mattress-king': 6, cushion: 0.9 };
const LABOUR_LABELS = {
  sofa1: '1-seater sofa chair', sofa3: '3-seater sofa', sofa7: '7-seater sofa set', diningchair: 'Dining chair (seat + back)',
  headboard: 'King headboard', 'mattress-king': 'King mattress cover', cushion: 'Custom cushion (each)',
};
const SITE_URL = 'https://barakamini-main-website.vercel.app';
let siteData = null;

async function renderWebsite() {
  const page = document.getElementById('page-website');
  page.innerHTML = `${pageHead('Website', 'What customers see on your website — deals, quote prices, photos and reviews',
      `<a class="btn btn-ghost" style="width:auto;" href="${SITE_URL}" target="_blank" rel="noreferrer">Open website ↗</a>`)}
    <div id="site-body"><p style="color:var(--muted)">Loading…</p></div>`;
  try {
    [siteData] = await Promise.all([api('/business?resource=site'), allProducts.length ? null : api('/products').then(p => { allProducts = p; })]);
  } catch (err) { return showToast(err.message, 'error'); }
  const s = siteData.settings || {}, st = siteData.stats;
  const productOpts = `<option value="">— No product (just a message) —</option>` + allProducts.filter(p => p.is_active !== false)
    .map(p => `<option value="${Number(p.id)}" ${Number(s.deal_product_id) === p.id ? 'selected' : ''}>${escapeHtml(p.name)} · ${money(p.price)}</option>`).join('');
  const pending = siteData.reviews.filter(r => !r.is_approved);
  document.getElementById('site-body').innerHTML = `
  <div class="grid-2" style="display:grid; grid-template-columns:repeat(auto-fit,minmax(320px,1fr)); gap:20px; align-items:start;">
    <div class="card">
      <h3 style="font-size:16px; margin-bottom:4px;">Deal of the week</h3>
      <p style="font-size:13px; color:var(--muted); margin-bottom:12px;">A banner at the top of the website. Leave the title empty to hide it.</p>
      <form id="deal-form">
        <div class="field"><label>Title</label><input name="deal_title" maxlength="80" value="${escapeHtml(s.deal_title || '')}" placeholder="e.g. Foam sheets 10% off this week"></div>
        <div class="field"><label>Short message</label><input name="deal_text" maxlength="200" value="${escapeHtml(s.deal_text || '')}" placeholder="e.g. All densities, while stock lasts"></div>
        <div class="field"><label>Product (optional — shows its price and a Reserve button)</label><select name="deal_product_id">${productOpts}</select></div>
        <div class="field"><label>Show until (optional)</label><input name="deal_until" type="date" value="${escapeHtml(s.deal_until || '')}"></div>
        <button class="btn btn-primary" type="submit" style="width:auto;">Save deal</button>
        ${s.deal_title ? '<button class="btn btn-ghost" type="button" id="deal-clear" style="width:auto; margin-left:6px;">Remove deal</button>' : ''}
      </form>
    </div>
    <div class="card">
      <h3 style="font-size:16px; margin-bottom:4px;">Sofa quote: fabric metres & labour</h3>
      <p style="font-size:13px; color:var(--muted); margin-bottom:12px;"><b>Metres</b>: how much fabric each item takes in your shop (normal fabric). Velvet adds about 12% and leather about 8% less automatically. Leave empty to use the standard figure shown.<br>
        <b>Labour</b>: added to the fabric price for a full estimate. Leave empty to show "labour quoted on visit".</p>
      <form id="labour-form">
        <div style="display:grid; grid-template-columns:1.6fr 1fr 1fr; gap:6px; font-size:12px; font-weight:600; color:var(--muted); text-transform:uppercase; letter-spacing:.05em; margin-bottom:4px;"><span>Item</span><span>Metres</span><span>Labour (KSh)</span></div>
        ${siteData.labour_items.map(k => `<div style="display:grid; grid-template-columns:1.6fr 1fr 1fr; gap:6px; align-items:center; margin-bottom:6px;">
          <span style="font-size:13.5px;">${escapeHtml(LABOUR_LABELS[k] || k)}</span>
          <input name="m_${escapeHtml(k)}" type="number" min="0.1" max="200" step="0.1" inputmode="decimal" placeholder="${DEFAULT_METRES[k] ?? ''} m" value="${s.metres?.[k] ?? ''}" aria-label="Metres for ${escapeHtml(LABOUR_LABELS[k] || k)}">
          <input name="${escapeHtml(k)}" type="number" min="0" step="50" placeholder="KSh" value="${s.labour?.[k] ?? ''}" aria-label="Labour for ${escapeHtml(LABOUR_LABELS[k] || k)}"></div>`).join('')}
        <button class="btn btn-primary" type="submit" style="width:auto;">Save metres & labour</button>
      </form>
    </div>
  </div>

  <div class="card" style="margin-top:20px;">
    <div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap; align-items:center;">
      <div><h3 style="font-size:16px; margin-bottom:4px;">Photos of your work</h3>
        <p style="font-size:13px; color:var(--muted);">Sofas, seats, cushions and headboards you made. They show in the "Our work" gallery.</p></div>
      <label class="btn btn-primary" style="width:auto; background:var(--gold-deep); cursor:pointer;">+ Add photos
        <input id="gallery-file" type="file" accept="image/*" multiple hidden></label>
    </div>
    <div id="gallery-grid" style="display:grid; grid-template-columns:repeat(auto-fill,minmax(150px,1fr)); gap:12px; margin-top:14px;">
      ${siteData.gallery.length ? siteData.gallery.map(g => `<div style="border:1px solid var(--line); border-radius:10px; overflow:hidden; ${g.is_published ? '' : 'opacity:.5;'}">
        <img src="${escapeHtml(g.image_url)}" alt="" loading="lazy" style="width:100%; height:120px; object-fit:cover; display:block;">
        <div style="padding:8px; font-size:12.5px;">${escapeHtml(g.caption || 'No caption')}
          <div style="display:flex; gap:6px; margin-top:6px; flex-wrap:wrap;">
            <button class="btn btn-ghost btn-sm" style="width:auto;" data-g-cap="${Number(g.id)}">Caption</button>
            <button class="btn btn-ghost btn-sm" style="width:auto;" data-g-pub="${Number(g.id)}">${g.is_published ? 'Hide' : 'Show'}</button>
            <button class="btn btn-ghost btn-sm" style="width:auto; color:var(--danger);" data-g-del="${Number(g.id)}">Delete</button></div></div></div>`).join('')
      : '<p style="color:var(--muted); font-size:13.5px;">No photos yet. Take a photo when a job is finished and add it here.</p>'}
    </div>
  </div>

  <div class="card" style="margin-top:20px;">
    <h3 style="font-size:16px; margin-bottom:4px;">Reviews ${pending.length ? badge(`${pending.length} to check`, 'warn') : ''}</h3>
    <p style="font-size:13px; color:var(--muted); margin-bottom:12px;">Only customers you send a link to can write one (after a job, or from their customer page). Nothing shows on the website until you approve it.</p>
    ${siteData.reviews.length ? siteData.reviews.map(r => `<div style="padding:10px 0; border-bottom:1px solid var(--line); display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap;">
      <div><b>${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</b> · ${escapeHtml(r.name)} <span style="color:var(--muted); font-size:12px;">${niceDate(r.created_at)}</span>
        ${r.is_approved ? badge('On website', 'success') : badge('Waiting', 'warn')}
        ${r.comment ? `<div style="font-size:13.5px; margin-top:4px;">"${escapeHtml(r.comment)}"</div>` : ''}</div>
      <div style="display:flex; gap:6px; align-items:flex-start;">
        <button class="btn btn-ghost btn-sm" style="width:auto;" data-r-ok="${Number(r.id)}" data-v="${r.is_approved ? '0' : '1'}">${r.is_approved ? 'Hide' : 'Approve'}</button>
        <button class="btn btn-ghost btn-sm" style="width:auto; color:var(--danger);" data-r-del="${Number(r.id)}">Delete</button></div></div>`).join('')
      : '<p style="color:var(--muted); font-size:13.5px;">No reviews yet. When you mark a job collected you can send the customer a review link.</p>'}
  </div>

  <div class="card" style="margin-top:20px;">
    <h3 style="font-size:16px; margin-bottom:4px;">What visitors look for (last ${st?.days || 30} days)</h3>
    ${st ? `<p style="font-size:13.5px; margin-bottom:12px;"><b>${Number(st.visits).toLocaleString()}</b> visits · <b>${Number(st.quotes).toLocaleString()}</b> quotes worked out</p>
    <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(240px,1fr)); gap:18px;">
      ${statList('Most viewed products', st.top_viewed.map(x => [x.name, x.hits]))}
      ${statList('Most searched', st.top_searches.map(x => [x.key, x.hits]))}
      ${statList('Searched but you don\'t list it — think about stocking', st.not_found.map(x => [x.key, x.hits]), true)}
    </div>` : '<p style="color:var(--muted)">No visits counted yet.</p>'}
  </div>`;
}

function statList(title, rows, warn) {
  return `<div><h4 style="font-size:13px; margin-bottom:6px; ${warn ? 'color:var(--danger);' : ''}">${escapeHtml(title)}</h4>
    ${rows.length ? rows.map(([k, n]) => `<div style="display:flex; justify-content:space-between; font-size:13.5px; padding:4px 0; border-bottom:1px solid var(--line);"><span>${escapeHtml(k)}</span><b>${Number(n)}</b></div>`).join('')
      : '<p style="color:var(--muted); font-size:13px;">Nothing yet.</p>'}</div>`;
}

// Shrinks a phone photo to at most 1600 px wide as a JPEG, so uploads are quick on mobile data.
function shrinkPhoto(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => reject(new Error(`"${file.name}" is not a photo we can read.`));
    img.src = URL.createObjectURL(file);
  });
}

const sitePage = document.getElementById('page-website');
sitePage?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  try {
    if (f.id === 'deal-form') {
      await api('/business?resource=site&part=settings', { method: 'PUT', body: JSON.stringify({
        deal_title: f.elements.deal_title.value, deal_text: f.elements.deal_text.value,
        deal_product_id: f.elements.deal_product_id.value || null, deal_until: f.elements.deal_until.value || null }) });
      showToast(f.elements.deal_title.value.trim() ? 'Deal saved — it is on the website now.' : 'Deal removed from the website.');
    }
    if (f.id === 'labour-form') {
      const labour = {};
      const metres = {};
      siteData.labour_items.forEach(k => { const v = f.elements[k].value; if (v !== '') labour[k] = Number(v); const m = f.elements['m_' + k]?.value; if (m) metres[k] = Number(m); });
      await api('/business?resource=site&part=settings', { method: 'PUT', body: JSON.stringify({ labour, metres }) });
      showToast('Metres and labour saved — the website quote uses them now.');
    }
    renderWebsite();
  } catch (err) { showToast(err.message, 'error'); }
});

sitePage?.addEventListener('change', async (e) => {
  if (e.target.id !== 'gallery-file') return;
  const files = Array.from(e.target.files || []).slice(0, 10);
  let done = 0;
  for (const file of files) {
    try {
      showToast(`Uploading ${done + 1} of ${files.length}…`);
      const image = await shrinkPhoto(file);
      await api('/business?resource=site&part=gallery', { method: 'POST', body: JSON.stringify({ image, caption: '' }) });
      done++;
    } catch (err) { showToast(err.message, 'error'); }
  }
  if (done) showToast(`${done} photo${done === 1 ? '' : 's'} added. Tap "Caption" to describe each one.`);
  renderWebsite();
});

sitePage?.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-g-cap],[data-g-pub],[data-g-del],[data-r-ok],[data-r-del],#deal-clear');
  if (!t) return;
  try {
    if (t.id === 'deal-clear') {
      await api('/business?resource=site&part=settings', { method: 'PUT', body: JSON.stringify({ deal_title: '', deal_text: '', deal_product_id: null, deal_until: null }) });
      showToast('Deal removed from the website.');
    } else if (t.dataset.gCap) {
      const g = siteData.gallery.find(x => x.id === Number(t.dataset.gCap));
      const caption = prompt('Describe this work (e.g. "3-seater in grey velvet, Kabarnet")', g?.caption || '');
      if (caption === null) return;
      await api(`/business?resource=site&part=gallery&id=${Number(t.dataset.gCap)}`, { method: 'PUT', body: JSON.stringify({ caption }) });
    } else if (t.dataset.gPub) {
      const g = siteData.gallery.find(x => x.id === Number(t.dataset.gPub));
      await api(`/business?resource=site&part=gallery&id=${g.id}`, { method: 'PUT', body: JSON.stringify({ is_published: !g.is_published }) });
    } else if (t.dataset.gDel) {
      if (!confirm('Delete this photo from the website?')) return;
      await api(`/business?resource=site&part=gallery&id=${Number(t.dataset.gDel)}`, { method: 'DELETE' });
    } else if (t.dataset.rOk) {
      await api(`/business?resource=site&part=review&id=${Number(t.dataset.rOk)}`, { method: 'PUT', body: JSON.stringify({ is_approved: t.dataset.v === '1' }) });
      showToast(t.dataset.v === '1' ? 'Review is on the website.' : 'Review hidden.');
    } else if (t.dataset.rDel) {
      if (!confirm('Delete this review?')) return;
      await api(`/business?resource=site&part=review&id=${Number(t.dataset.rDel)}`, { method: 'DELETE' });
    }
    renderWebsite();
  } catch (err) { showToast(err.message, 'error'); }
});

const _onPageOpenWorkshop = window.onPageOpen;
window.onPageOpen = function (page) {
  if (page === 'website' && !['owner', 'manager'].includes(currentAdmin?.role)) { goToPage('dashboard'); return; }
  _onPageOpenWorkshop(page);
};

/* ═══════════ More website controls ═══════════ */
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DEFAULT_HOURS = {
  town: { label: 'Kabarnet Branch', open: [[14, 18], [8, 18.5], [8, 18.5], [8, 18.5], [8, 18.5], [8, 18.5], [8, 19]], phone: '0723 068 125' },
  market: { label: 'Stadium Branch', open: [null, [7.5, 18], [7.5, 18], [7.5, 18], [7.5, 18], [7.5, 18], [7.5, 19]], phone: '0723 068 125' },
};
const hhmm = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
const fromHHMM = (v) => { const [a, b] = String(v || '').split(':').map(Number); return Number.isFinite(a) ? a + (Number(b) || 0) / 60 : null; };

function siteBarChart(daily) {
  const max = Math.max(1, ...daily.map(d => d.visits));
  const w = 100 / daily.length;
  return `<svg viewBox="0 0 100 40" preserveAspectRatio="none" style="width:100%; height:120px; display:block;" role="img" aria-label="Visits per day">
    ${daily.map((d, i) => `<rect x="${i * w + w * 0.15}" y="${40 - 36 * d.visits / max}" width="${w * 0.7}" height="${36 * d.visits / max}" fill="var(--gold-deep)" opacity="0.85"><title>${niceDate(d.day)}: ${d.visits} visits, ${d.orders} orders</title></rect>
      ${d.orders ? `<circle cx="${i * w + w / 2}" cy="${40 - 36 * d.visits / max - 2}" r="0.9" fill="var(--success)"/>` : ''}`).join('')}</svg>
    <div style="display:flex; justify-content:space-between; font-size:11.5px; color:var(--muted);"><span>${niceDate(daily[0].day)}</span><span>today</span></div>`;
}

async function renderWebsiteMore() {
  const body = document.getElementById('site-body');
  if (!body || !siteData) return;
  const s = siteData.settings || {};
  const info = s.branch_info || {};
  const featured = (s.featured || []).map(Number);
  const daily = siteData.daily || [];
  const totals = daily.reduce((a, d) => ({ visits: a.visits + d.visits, orders: a.orders + d.orders, quotes: a.quotes + d.quotes }), { visits: 0, orders: 0, quotes: 0 });
  const url = SITE_URL;
  const hoursEditor = (key) => {
    const b = info[key] || {}, def = DEFAULT_HOURS[key], open = b.open || def.open;
    return `<div style="margin-bottom:14px;"><b>${def.label}</b>
      <div class="field-row" style="margin-top:6px;"><div class="field" style="margin:0;"><label>Phone</label><input name="${key}_phone" value="${escapeHtml(b.phone || def.phone)}" maxlength="20"></div>
        <div class="field" style="margin:0;"><label>WhatsApp number</label><input name="${key}_wa" value="${escapeHtml(b.whatsapp || '254723068125')}" maxlength="20"></div></div>
      ${DAY_NAMES.map((d, i) => `<div style="display:grid; grid-template-columns:100px 1fr 1fr auto; gap:6px; align-items:center; font-size:13px; margin-top:4px;">
        <span>${d}</span><input type="time" name="${key}_o${i}" value="${open[i] ? hhmm(open[i][0]) : ''}"><input type="time" name="${key}_c${i}" value="${open[i] ? hhmm(open[i][1]) : ''}">
        <label style="display:flex; gap:4px; align-items:center; font-size:12px; text-transform:none; letter-spacing:0; color:inherit; margin:0;"><input type="checkbox" name="${key}_x${i}" ${open[i] ? '' : 'checked'}> closed</label></div>`).join('')}</div>`;
  };
  body.insertAdjacentHTML('beforeend', `
  <div class="card" style="margin-top:20px;">
    <h3 style="font-size:16px; margin-bottom:4px;">Visitors, last 30 days</h3>
    <p style="font-size:13.5px; margin-bottom:8px;"><b>${totals.visits}</b> visits · <b>${totals.quotes}</b> sofa quotes worked out · <b>${totals.orders}</b> reservations & visit requests</p>
    ${daily.length ? siteBarChart(daily) : ''}
  </div>
  <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(320px,1fr)); gap:20px; margin-top:20px; align-items:start;">
    <div class="card"><h3 style="font-size:16px; margin-bottom:4px;">Notice at the top of the website</h3>
      <p style="font-size:13px; color:var(--muted); margin-bottom:10px;">For news like "Closed on 25 December" or "New fabrics just arrived". Leave empty to hide.</p>
      <form id="notice-form"><div class="field"><input name="notice" maxlength="200" value="${escapeHtml(s.notice || '')}" placeholder="e.g. New velvet colours just arrived!"></div>
        <div class="field"><label>Show until (optional)</label><input name="until" type="date" value="${escapeHtml(s.notice_until || '')}"></div>
        <button class="btn btn-primary" style="width:auto;">Save notice</button></form>
      <div style="margin-top:14px; border-top:1px solid var(--line); padding-top:12px;">
        <b style="font-size:14px;">Photos with the notice</b>
        <p style="font-size:12.5px; color:var(--muted); margin:2px 0 8px;">e.g. the new fabrics on the shelf. They show on the website under the notice while it is on (up to 6).</p>
        <div id="notice-photos" style="display:grid; grid-template-columns:repeat(auto-fill,minmax(90px,1fr)); gap:8px; margin-bottom:8px;">
          ${(s.notice_photos || []).map(p => `<div style="position:relative;"><img src="${escapeHtml(p.url)}" alt="" style="width:100%; aspect-ratio:1; object-fit:cover; border-radius:8px;">
            <button type="button" data-notice-del="${escapeHtml(p.path)}" aria-label="Remove photo" style="position:absolute; top:4px; right:4px; width:26px; height:26px; border-radius:50%; border:0; background:rgba(0,0,0,.6); color:#fff; cursor:pointer;">&times;</button></div>`).join('')}
        </div>
        ${(s.notice_photos || []).length < 6 ? `<label class="btn btn-ghost btn-sm" style="width:auto; display:inline-flex; cursor:pointer;">📷 Add photos<input type="file" accept="image/*" multiple id="notice-photo-input" style="display:none;"></label>` : ''}
        ${!(s.notice || '').trim() && (s.notice_photos || []).length ? '<p style="font-size:12.5px; color:var(--danger); margin-top:6px;">Write a notice above — photos only show while a notice is on.</p>' : ''}
      </div></div>
    <div class="card"><h3 style="font-size:16px; margin-bottom:4px;">Google reviews</h3>
      <p style="font-size:13px; color:var(--muted); margin-bottom:10px;">Stars on Google Maps bring new customers. In your free <b>Google Business Profile</b> tap "Ask for reviews", copy the link and paste it here.
        The website then shows "Review us on Google", and review requests include it.</p>
      <form id="google-form"><div class="field"><input name="url" value="${escapeHtml(s.google_review_url || '')}" placeholder="https://g.page/r/…/review"></div>
        <button class="btn btn-primary" style="width:auto;">Save link</button>
        ${s.google_review_url ? '' : ' <a class="btn btn-ghost" style="width:auto;" href="https://www.google.com/business/" target="_blank" rel="noreferrer">Set up Google Business Profile ↗</a>'}</form></div>
  </div>
  <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(320px,1fr)); gap:20px; margin-top:20px; align-items:start;">
    <div class="card"><h3 style="font-size:16px; margin-bottom:4px;">Opening hours & phones</h3>
      <p style="font-size:13px; color:var(--muted); margin-bottom:10px;">The website's "Open now / Closed" badge and branch cards use these.</p>
      <form id="hours-form">${hoursEditor('town')}${hoursEditor('market')}<button class="btn btn-primary" style="width:auto;">Save hours</button></form></div>
    <div class="card"><h3 style="font-size:16px; margin-bottom:4px;">Popular products (shown first)</h3>
      <p style="font-size:13px; color:var(--muted); margin-bottom:10px;">Pick up to 8 to show in a "Popular now" row at the top of the price list.</p>
      <form id="featured-form"><div style="max-height:300px; overflow:auto; margin-bottom:10px;">${allProducts.filter(p => p.is_active !== false && !p.parent_product_id).map(p => `<label style="display:flex; gap:8px; align-items:center; font-size:13.5px; padding:4px 0; text-transform:none; letter-spacing:0; color:inherit; font-weight:500;">
        <input type="checkbox" name="f" value="${Number(p.id)}" ${featured.includes(p.id) ? 'checked' : ''}> ${escapeHtml(p.name)} <span style="color:var(--muted); font-size:12px;">${money(p.price)}</span></label>`).join('') || '<p style="color:var(--muted)">Add products first.</p>'}</div>
        <button class="btn btn-primary" style="width:auto;">Save popular products</button></form></div>
  </div>
  <div class="card" style="margin-top:20px;"><h3 style="font-size:16px; margin-bottom:4px;">Share the website</h3>
    <p style="font-size:13px; color:var(--muted); margin-bottom:10px;">${escapeHtml(url)} — put the poster at the counter so customers scan it, check prices and reserve.</p>
    <div style="display:flex; gap:8px; flex-wrap:wrap;"><button class="btn btn-primary" style="width:auto;" id="site-poster">Print QR poster</button>
      <button class="btn btn-ghost" style="width:auto;" id="site-wa">Share on WhatsApp</button><button class="btn btn-ghost" style="width:auto;" id="site-copy">Copy link</button>
      <button class="btn btn-ghost" style="width:auto;" onclick="goToPage('slowstock')">Put slow stock on offer →</button></div></div>
  ${heardCard(siteData.heard || {}, siteData.shares || 0)}
  <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(320px,1fr)); gap:20px; margin-top:20px; align-items:start;">
    <div class="card"><h3 style="font-size:16px; margin-bottom:4px;">How to pay (shown on the website)</h3>
      <p style="font-size:13px; color:var(--muted); margin-bottom:10px;">Customers see this when they reserve or ask for a quote, so they can send a deposit.</p>
      <form id="pay-form"><div class="field-row"><div class="field"><label>M-Pesa Till (Buy Goods)</label><input name="till" inputmode="numeric" value="${escapeHtml(s.payment?.till || '')}" placeholder="e.g. 123456"></div>
        <div class="field"><label>Or Paybill</label><input name="paybill" inputmode="numeric" value="${escapeHtml(s.payment?.paybill || '')}"></div></div>
        <div class="field-row"><div class="field"><label>Paybill account</label><input name="account" value="${escapeHtml(s.payment?.account || '')}" placeholder="e.g. your phone number"></div>
        <div class="field"><label>Name customers will see</label><input name="name" value="${escapeHtml(s.payment?.name || '')}" placeholder="BARAKA WEST MINI HARDWARE"></div></div>
        <button class="btn btn-primary" style="width:auto;">Save payment details</button></form></div>
    <div class="card"><h3 style="font-size:16px; margin-bottom:4px;">Delivery areas & fees</h3>
      <p style="font-size:13px; color:var(--muted); margin-bottom:10px;">Leave the fee empty for "ask us". Empty rows are ignored.</p>
      <form id="delivery-form">${[...(s.delivery || []), {}, {}, {}].slice(0, Math.max(5, (s.delivery || []).length + 2)).map((d, i) => `<div style="display:grid; grid-template-columns:1.4fr 90px 1fr; gap:6px; margin-bottom:6px;">
        <input name="area${i}" value="${escapeHtml(d.area || '')}" placeholder="${['Kabarnet town', 'Kabarnet outskirts', 'Eldama Ravine', 'Marigat', 'Iten'][i] || 'Area'}" aria-label="Area">
        <input name="fee${i}" type="number" min="0" value="${d.fee ?? ''}" placeholder="KSh" aria-label="Fee">
        <input name="days${i}" value="${escapeHtml(d.days || '')}" placeholder="e.g. same day" aria-label="When"></div>`).join('')}
        <button class="btn btn-primary" style="width:auto;">Save delivery areas</button></form></div>
  </div>`);
}
const HEARD_LABELS = { google: 'Google / Maps', facebook: 'Facebook', whatsapp: 'WhatsApp', friend: 'Friend or family', fundi: 'A fundi / carpenter', poster: 'Poster or flyer', radio: 'Radio', passing: 'Passing the shop', other: 'Other' };
function heardCard(heard, shares) {
  const rows = Object.entries(heard).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((s, [, n]) => s + n, 0);
  return `<div class="card" style="margin-top:20px;"><h3 style="font-size:16px; margin-bottom:4px;">How new customers heard about you (30 days)</h3>
    <p style="font-size:13px; color:var(--muted); margin-bottom:10px;">From the question on the website's reservation and quote forms. Put your marketing where the numbers are. ${shares ? `Products shared on WhatsApp: <b>${shares}</b>.` : ''}</p>
    ${rows.length ? rows.map(([k, n]) => `<div style="display:grid; grid-template-columns:150px 1fr 40px; gap:8px; align-items:center; font-size:13.5px; margin:4px 0;">
      <span>${escapeHtml(HEARD_LABELS[k] || k)}</span><div style="background:var(--line); border-radius:6px; height:10px;"><div style="width:${Math.round(n / total * 100)}%; background:var(--gold-deep); height:10px; border-radius:6px;"></div></div><b style="text-align:right;">${n}</b></div>`).join('')
      : '<p style="color:var(--muted); font-size:13.5px;">No answers yet.</p>'}</div>`;
}
const _renderWebsiteBase = renderWebsite;
renderWebsite = async function () { await _renderWebsiteBase(); await renderWebsiteMore(); };

document.getElementById('page-website')?.addEventListener('submit', async (e) => {
  const f = e.target;
  if (['notice-form', 'google-form', 'featured-form', 'hours-form', 'pay-form', 'delivery-form'].includes(f.id)) e.stopImmediatePropagation();
  const put = (body, msg) => api('/business?resource=site&part=settings', { method: 'PUT', body: JSON.stringify(body) }).then(() => { showToast(msg); renderWebsite(); });
  try {
    if (f.id === 'notice-form') { e.preventDefault(); await put({ notice: f.elements.notice.value, notice_until: f.elements.until.value || null }, f.elements.notice.value.trim() ? 'Notice is on the website.' : 'Notice removed.'); }
    if (f.id === 'pay-form') { e.preventDefault(); await put({ payment: { till: f.elements.till.value, paybill: f.elements.paybill.value, account: f.elements.account.value, name: f.elements.name.value } }, 'Payment details are on the website.'); }
    if (f.id === 'delivery-form') {
      e.preventDefault();
      const list = [];
      for (let i = 0; f.elements[`area${i}`]; i++) list.push({ area: f.elements[`area${i}`].value, fee: f.elements[`fee${i}`].value, days: f.elements[`days${i}`].value });
      await put({ delivery: list }, 'Delivery areas saved.');
    }
    if (f.id === 'google-form') { e.preventDefault(); await put({ google_review_url: f.elements.url.value }, 'Google review link saved.'); }
    if (f.id === 'featured-form') {
      e.preventDefault();
      const ids = [...f.querySelectorAll('input[name=f]:checked')].map(i => Number(i.value));
      if (ids.length > 8) return showToast('Pick 8 at most.', 'error');
      await put({ featured: ids }, 'Popular products saved.');
    }
    if (f.id === 'hours-form') {
      e.preventDefault();
      const info = {};
      for (const key of ['town', 'market']) {
        info[key] = { phone: f.elements[`${key}_phone`].value, whatsapp: f.elements[`${key}_wa`].value.replace(/\D/g, ''),
          open: DAY_NAMES.map((_, i) => {
            if (f.elements[`${key}_x${i}`].checked) return null;
            const o = fromHHMM(f.elements[`${key}_o${i}`].value), c = fromHHMM(f.elements[`${key}_c${i}`].value);
            return o !== null && c !== null && o < c ? [o, c] : null;
          }) };
      }
      await put({ branch_info: info }, 'Hours saved — the website shows them now.');
    }
  } catch (err) { showToast(err.message, 'error'); }
}, true);

document.getElementById('page-website')?.addEventListener('change', async (e) => {
  if (e.target.id !== 'notice-photo-input') return;
  const files = [...e.target.files].slice(0, 6 - ((siteData?.settings?.notice_photos || []).length));
  if (!files.length) return;
  try {
    for (const [i, file] of files.entries()) {
      showToast(`Uploading photo ${i + 1} of ${files.length}…`);
      await api('/business?resource=site&part=notice-photo', { method: 'POST', body: JSON.stringify({ image: await shrinkPhoto(file) }) });
    }
    showToast('Photos are on the website with the notice.');
  } catch (err) { showToast(err.message, 'error'); }
  renderWebsite();
});

document.getElementById('page-website')?.addEventListener('click', async (e) => {
  const del = e.target.closest('[data-notice-del]');
  if (del) {
    if (!confirm('Remove this photo from the website?')) return;
    try { await api(`/business?resource=site&part=notice-photo&path=${encodeURIComponent(del.dataset.noticeDel)}`, { method: 'DELETE' }); showToast('Photo removed.'); renderWebsite(); }
    catch (err) { showToast(err.message, 'error'); }
    return;
  }
  if (e.target.id === 'site-copy') { try { await navigator.clipboard.writeText(SITE_URL); showToast('Link copied.'); } catch (_) { prompt('Copy the link:', SITE_URL); } }
  if (e.target.id === 'site-wa') openWhatsApp('', `See today's prices, reserve for pickup and get an instant sofa quote at Baraka West Mini Hardware, Kabarnet: ${SITE_URL}`);
  if (e.target.id === 'site-poster') {
    openPrintable('Website poster', `<div style="text-align:center; font-family:Arial,sans-serif; padding:30px 10px;">
      <div style="font-family:Georgia,serif; font-size:34px; font-weight:700;">Baraka West Mini Hardware</div>
      <div style="font-size:18px; margin:8px 0 26px; color:#6b5e4f;">Fabrics · Foam · Mattresses · Sofa accessories · Hardware</div>
      <div id="qr" style="display:inline-block; padding:14px; border:3px solid #3B2A20; border-radius:14px;"></div>
      <div style="font-size:24px; font-weight:700; margin-top:22px;">Scan for today's prices</div>
      <div style="font-size:17px; margin-top:6px;">Reserve for pickup · Instant sofa quote · Track your order</div>
      <div style="font-size:15px; margin-top:20px; color:#6b5e4f;">${escapeHtml(SITE_URL.replace('https://', ''))} · Call / WhatsApp 0723 068 125</div></div>
      <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"><\/script>
      <script>new QRCode(document.getElementById('qr'), { text: ${JSON.stringify(SITE_URL)}, width: 260, height: 260, correctLevel: QRCode.CorrectLevel.M });<\/script>`);
  }
});

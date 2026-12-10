// lib/site.js
// The public website, managed from the admin: deal of the week, labour prices for the
// instant upholstery quote, gallery photos, customer reviews and visit counts.
// Routed from /api/business?resource=site&part=…

const crypto = require('crypto');
const supabase = require('./supabase');
const { requireRole } = require('./auth');
const { ensurePortalToken, reviewUrl } = require('./workshop');

const DATE = /^\d{4}-\d{2}-\d{2}$/;
// Must match ITEM_TYPES on the website.
const LABOUR_ITEMS = ['sofa1', 'sofa3', 'sofa7', 'diningchair', 'headboard', 'mattress-king', 'cushion'];
const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_IMAGE_BYTES = 3 * 1000 * 1000;
const text = (v, max) => { const t = String(v ?? '').trim().slice(0, max); return t || null; };

async function overview(res) {
  const since = new Date(Date.now() + 3 * 3600 * 1000 - 29 * 86400000).toISOString().slice(0, 10);
  const [settings, gallery, reviews, stats, events, orders] = await Promise.all([
    supabase.from('site_settings').select('*').eq('id', 1).maybeSingle(),
    supabase.from('gallery').select('*').order('sort', { ascending: true }).order('created_at', { ascending: false }),
    supabase.from('reviews').select('*').order('created_at', { ascending: false }).limit(100),
    supabase.rpc('site_stats', { p_days: 30 }),
    supabase.from('site_events').select('day, kind, key, hits').in('kind', ['visit', 'quote', 'heard', 'share']).gte('day', since),
    supabase.from('web_orders').select('created_at, kind').gte('created_at', since + 'T00:00:00+03:00'),
  ]);
  // Visits, quotes worked out and website orders per day, last 30 days (Kenya dates).
  const daily = {};
  for (let i = 0; i < 30; i++) { const d = new Date(Date.parse(since) + i * 86400000).toISOString().slice(0, 10); daily[d] = { day: d, visits: 0, quotes: 0, orders: 0 }; }
  const heard = {}; let shares = 0;
  (events.data || []).forEach(e => {
    if (e.kind === 'heard') { heard[e.key] = (heard[e.key] || 0) + Number(e.hits); return; }
    if (e.kind === 'share') { shares += Number(e.hits); return; }
    if (daily[e.day]) daily[e.day][e.kind === 'visit' ? 'visits' : 'quotes'] += Number(e.hits);
  });
  (orders.data || []).forEach(o => { const d = new Date(new Date(o.created_at).getTime() + 3 * 3600 * 1000).toISOString().slice(0, 10); if (daily[d]) daily[d].orders++; });
  if (settings.error || gallery.error || reviews.error) return res.status(500).json({ error: 'Could not load the website settings.' });
  return res.json({ settings: settings.data || {}, gallery: gallery.data || [], reviews: reviews.data || [], stats: stats.data || null,
    labour_items: LABOUR_ITEMS, daily: Object.values(daily), heard, shares });
}

async function saveSettings(req, res, admin) {
  const b = req.body || {};
  const update = { updated_at: new Date().toISOString(), updated_by: admin.id };
  if (b.deal_title !== undefined) update.deal_title = text(b.deal_title, 80);
  if (b.deal_text !== undefined) update.deal_text = text(b.deal_text, 200);
  if (b.deal_until !== undefined) update.deal_until = DATE.test(b.deal_until || '') ? b.deal_until : null;
  if (b.deal_product_id !== undefined) {
    const id = Number(b.deal_product_id);
    update.deal_product_id = Number.isInteger(id) && id > 0 ? id : null;
  }
  if (b.labour !== undefined) {
    if (!b.labour || typeof b.labour !== 'object' || Array.isArray(b.labour)) return res.status(400).json({ error: 'Labour prices are not valid.' });
    const labour = {};
    for (const key of LABOUR_ITEMS) {
      const raw = b.labour[key];
      if (raw === undefined || raw === null || raw === '') continue;
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0 || n > 10000000) return res.status(400).json({ error: 'Labour prices must be zero or more.' });
      labour[key] = Math.round(n);
    }
    update.labour = labour;
  }
  if (b.metres !== undefined) {
    if (!b.metres || typeof b.metres !== 'object' || Array.isArray(b.metres)) return res.status(400).json({ error: 'Metres are not valid.' });
    const metres = {};
    for (const key of LABOUR_ITEMS) {
      const raw = b.metres[key];
      if (raw === undefined || raw === null || raw === '') continue;
      const n = Number(raw);
      if (!(n >= 0.1 && n <= 200)) return res.status(400).json({ error: 'Metres must be between 0.1 and 200.' });
      metres[key] = Math.round(n * 10) / 10;
    }
    update.metres = metres;
  }
  if (b.notice !== undefined) update.notice = text(b.notice, 200);
  if (b.notice_until !== undefined) update.notice_until = DATE.test(b.notice_until || '') ? b.notice_until : null;
  if (b.google_review_url !== undefined) {
    const u = text(b.google_review_url, 300);
    if (u && !/^https:\/\/[^\s<>"']+$/.test(u)) return res.status(400).json({ error: 'Paste the full Google review link (starting with https://).' });
    update.google_review_url = u;
  }
  if (b.featured !== undefined) {
    if (!Array.isArray(b.featured)) return res.status(400).json({ error: 'Featured products are not valid.' });
    update.featured = [...new Set(b.featured.map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 8);
  }
  if (b.branch_info !== undefined) {
    const info = {};
    for (const key of ['town', 'market']) {
      const x = b.branch_info?.[key];
      if (!x) continue;
      const open = Array.isArray(x.open) && x.open.length === 7 ? x.open.map(d => Array.isArray(d) && d.length === 2 && d.every(h => Number.isFinite(Number(h)) && Number(h) >= 0 && Number(h) <= 24) && Number(d[0]) < Number(d[1]) ? [Number(d[0]), Number(d[1])] : null) : null;
      const phone = text(x.phone, 20);
      if (phone && !/^\+?[0-9 ]{9,16}$/.test(phone)) return res.status(400).json({ error: 'Check the branch phone number.' });
      info[key] = { open, phone, whatsapp: text(x.whatsapp, 20) };
    }
    update.branch_info = info;
  }
  if (b.payment !== undefined) {
    const x = b.payment || {};
    const digits = (v, max) => { const t = String(v ?? '').replace(/\s/g, ''); return /^\d{0,12}$/.test(t) ? (t.slice(0, max) || null) : undefined; };
    const till = digits(x.till, 10), paybill = digits(x.paybill, 10);
    if (till === undefined || paybill === undefined) return res.status(400).json({ error: 'Till and paybill numbers are digits only.' });
    update.payment = { till, paybill, account: text(x.account, 40), name: text(x.name, 60) };
  }
  if (b.delivery !== undefined) {
    if (!Array.isArray(b.delivery)) return res.status(400).json({ error: 'Delivery areas are not valid.' });
    const list = [];
    for (const d of b.delivery.slice(0, 15)) {
      const area = text(d?.area, 40);
      if (!area) continue;
      const fee = d?.fee === '' || d?.fee == null ? null : Number(d.fee);
      if (fee !== null && !(fee >= 0 && fee <= 100000)) return res.status(400).json({ error: `Check the delivery fee for ${area}.` });
      list.push({ area, fee: fee === null ? null : Math.round(fee), days: text(d?.days, 40) });
    }
    update.delivery = list;
  }
  if (b.loyalty !== undefined) {
    const pct = Number(b.loyalty?.percent);
    if (!(pct >= 0.5 && pct <= 20)) return res.status(400).json({ error: 'Points: choose between 0.5% and 20%.' });
    const { data: cur } = await supabase.from('site_settings').select('loyalty').eq('id', 1).maybeSingle();
    const was = cur?.loyalty || {};
    const enabled = b.loyalty?.enabled === true;
    // Points count from the day the scheme is switched on.
    update.loyalty = { enabled, percent: Math.round(pct * 10) / 10, since: enabled ? (was.enabled && was.since ? was.since : new Date().toISOString()) : (was.since || null) };
  }
  const { data, error } = await supabase.from('site_settings').update(update).eq('id', 1).select().maybeSingle();
  if (error) return res.status(500).json({ error: 'Could not save.' });
  return res.json(data);
}

async function addPhoto(req, res, admin) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body?.image || ''));
  if (!m) return res.status(400).json({ error: 'Choose a JPG, PNG or WebP photo.' });
  const bytes = Buffer.from(m[2], 'base64');
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) return res.status(400).json({ error: 'The photo is too big (3 MB at most).' });
  const path = `work/${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${IMAGE_TYPES[m[1]]}`;
  const bucket = supabase.storage.from('gallery');
  const up = await bucket.upload(path, bytes, { contentType: m[1], upsert: false });
  if (up.error) return res.status(500).json({ error: 'Could not upload the photo.' });
  const url = bucket.getPublicUrl(path).data.publicUrl;
  const { data, error } = await supabase.from('gallery')
    .insert({ image_url: url, storage_path: path, caption: text(req.body?.caption, 120), created_by: admin.id }).select().single();
  if (error) return res.status(500).json({ error: 'Could not save the photo.' });
  return res.status(201).json(data);
}

// Photos shown with the notice (up to 6), stored in the public gallery bucket under notice/.
async function noticePhoto(req, res) {
  const { data: cur } = await supabase.from('site_settings').select('notice_photos').eq('id', 1).maybeSingle();
  const list = Array.isArray(cur?.notice_photos) ? cur.notice_photos : [];
  const bucket = supabase.storage.from('gallery');
  if (req.method === 'DELETE') {
    const path = String(req.query.path || '');
    const hit = list.find(p => p.path === path);
    if (!hit) return res.status(404).json({ error: 'Photo not found.' });
    if (bucket.remove) await bucket.remove([hit.path]);
    const next = list.filter(p => p.path !== path);
    await supabase.from('site_settings').update({ notice_photos: next }).eq('id', 1);
    return res.json(next);
  }
  if (list.length >= 6) return res.status(400).json({ error: 'Six photos at most — remove one first.' });
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body?.image || ''));
  if (!m) return res.status(400).json({ error: 'Choose a JPG, PNG or WebP photo.' });
  const bytes = Buffer.from(m[2], 'base64');
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) return res.status(400).json({ error: 'The photo is too big (3 MB at most).' });
  const path = `notice/${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${IMAGE_TYPES[m[1]]}`;
  const up = await bucket.upload(path, bytes, { contentType: m[1], upsert: false });
  if (up.error) return res.status(500).json({ error: 'Could not upload the photo.' });
  const next = [...list, { url: bucket.getPublicUrl(path).data.publicUrl, path, caption: text(req.body?.caption, 80) }];
  const { error } = await supabase.from('site_settings').update({ notice_photos: next }).eq('id', 1);
  if (error) return res.status(500).json({ error: 'Could not save the photo.' });
  return res.status(201).json(next);
}

async function editPhoto(req, res) {
  const b = req.body || {};
  const update = {};
  if (b.caption !== undefined) update.caption = text(b.caption, 120);
  if (b.is_published !== undefined) update.is_published = b.is_published === true;
  if (b.sort !== undefined && Number.isInteger(Number(b.sort))) update.sort = Number(b.sort);
  const { data, error } = await supabase.from('gallery').update(update).eq('id', req.query.id).select().maybeSingle();
  if (error) return res.status(500).json({ error: 'Could not update the photo.' });
  if (!data) return res.status(404).json({ error: 'Photo not found.' });
  return res.json(data);
}

async function deletePhoto(req, res) {
  const { data } = await supabase.from('gallery').select('id, storage_path').eq('id', req.query.id).maybeSingle();
  if (!data) return res.status(404).json({ error: 'Photo not found.' });
  if (data.storage_path && supabase.storage.from('gallery').remove) await supabase.storage.from('gallery').remove([data.storage_path]);
  const { error } = await supabase.from('gallery').delete().eq('id', data.id);
  if (error) return res.status(500).json({ error: 'Could not delete the photo.' });
  return res.json({ ok: true });
}

async function site(req, res, admin) {
  const part = req.query.part || '';
  // Anyone signed in may fetch a review link to send a customer.
  if (part === 'review-link' && req.method === 'POST') {
    const out = await ensurePortalToken(req.body?.customer_id);
    if (out.error) return res.status(out.status).json({ error: out.error });
    const { data: st } = await supabase.from('site_settings').select('google_review_url').eq('id', 1).maybeSingle();
    return res.json({ url: reviewUrl(out.token), google: st?.google_review_url || null });
  }
  if (!requireRole(res, admin, ['owner', 'manager'], 'Only the owner or a manager can change the website.')) return;
  if (req.method === 'GET' && !part) return overview(res);
  if (part === 'settings' && req.method === 'PUT') return saveSettings(req, res, admin);
  if (part === 'notice-photo' && ['POST', 'DELETE'].includes(req.method)) return noticePhoto(req, res);
  if (part === 'gallery' && req.method === 'POST') return addPhoto(req, res, admin);
  if (part === 'gallery' && req.method === 'PUT') return editPhoto(req, res);
  if (part === 'gallery' && req.method === 'DELETE') return deletePhoto(req, res);
  if (part === 'review' && req.method === 'PUT') {
    const { data, error } = await supabase.from('reviews').update({ is_approved: req.body?.is_approved === true })
      .eq('id', req.query.id).select().maybeSingle();
    if (error) return res.status(500).json({ error: 'Could not update the review.' });
    if (!data) return res.status(404).json({ error: 'Review not found.' });
    return res.json(data);
  }
  if (part === 'review' && req.method === 'DELETE') {
    const { error } = await supabase.from('reviews').delete().eq('id', req.query.id);
    if (error) return res.status(500).json({ error: 'Could not delete the review.' });
    return res.json({ ok: true });
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}

module.exports = { site, LABOUR_ITEMS };

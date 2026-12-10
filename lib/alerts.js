// lib/alerts.js
// Notifications on the owner's (and managers') phones when something needs attention:
// a big sale, a big discount, goods taken back, a sale undone, the drawer short.
// Uses free web push (no SMS). Switched on by VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY in Vercel;
// each phone then taps "Get alerts on this phone". Never blocks or fails the real work.

const supabase = require('./supabase');

let webpush = null;
function ready() {
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return false;
  if (!webpush) {
    try {
      webpush = require('web-push');
      webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'https://barakamini-main-website.vercel.app', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
    } catch (_) { webpush = null; return false; }
  }
  return true;
}
const DEFAULTS = { big_sale: 20000, big_discount: 500, cash_short: 200 };
async function limits() {
  const { data } = await supabase.from('site_settings').select('alerts').eq('id', 1).maybeSingle();
  return { ...DEFAULTS, ...(data?.alerts || {}) };
}
const ksh = (n) => `KSh ${Math.round(Number(n) || 0).toLocaleString('en-KE')}`;

// Sends to everyone with these roles who switched alerts on. Waits at most ~4 s.
async function notify(title, body, { url = '/', roles = ['owner'] } = {}) {
  if (!ready()) return { sent: 0, reason: 'off' };
  const work = (async () => {
    const { data: people } = await supabase.from('admins').select('id').in('role', roles).neq('is_active', false);
    const ids = (people || []).map(p => p.id);
    if (!ids.length) return { sent: 0 };
    const { data: subs } = await supabase.from('push_subscriptions').select('id, endpoint, keys').in('admin_id', ids);
    let sent = 0;
    await Promise.all((subs || []).map(async (s) => {
      try { await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify({ title, body, url }), { TTL: 3600 }); sent++; }
      catch (err) { if (err.statusCode === 404 || err.statusCode === 410) await supabase.from('push_subscriptions').delete().eq('id', s.id); }
    }));
    return { sent };
  })();
  return Promise.race([work, new Promise(r => setTimeout(() => r({ sent: 0, reason: 'slow' }), 4000))]).catch(() => ({ sent: 0 }));
}

// Called after activity is logged: decides whether the owner should hear about it now.
async function onActivity(admin, action, details) {
  try {
    if (!ready()) return;
    const who = admin ? (admin.full_name || admin.username) : 'Someone';
    const d = details || {};
    if (action === 'discount_given') {
      const l = await limits();
      if (Number(d.discount) >= Number(l.big_discount)) await notify('Big discount', `${who} gave ${ksh(d.discount)} off on sale ${d.order || ''}.`, { url: '/?go=activity' });
    }
    if (action === 'items_returned') await notify('Goods taken back', `${who} took back ${d.items || 'items'} from ${d.order || 'a sale'}${Number(d.refunded) > 0 ? ` and gave back ${ksh(d.refunded)}` : ''}. Reason: ${d.reason || '—'}`, { url: '/?go=activity' });
    if (action === 'sale_cancelled') await notify('Sale undone', `${who} undid sale ${d.order || ''} (${ksh(d.total)}). Reason: ${d.reason || '—'}`, { url: '/?go=activity' });
  } catch (_) { /* never block */ }
}
async function bigSale(admin, order) {
  try {
    if (!ready()) return;
    const l = await limits();
    if (Number(order.total_amount) >= Number(l.big_sale)) await notify('Big sale', `${admin.full_name || admin.username} sold ${ksh(order.total_amount)} (${order.order_number}).`, { url: '/?go=pos' });
  } catch (_) {}
}
async function cashShort(admin, row) {
  try {
    if (!ready()) return;
    const l = await limits();
    if (!(Number(row.difference) <= -Number(l.cash_short))) return;
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    const { data: recent } = await supabase.from('cash_counts').select('difference').eq('counted_by', admin.id).gte('created_at', since);
    const times = (recent || []).filter(r => Number(r.difference) <= -Number(l.cash_short)).length;
    await notify('Drawer short', `Cash-up by ${admin.full_name || admin.username}: ${ksh(-row.difference)} short.${times >= 2 ? ` That is ${times} times in 7 days.` : ''}`, { url: '/?go=cashup', roles: ['owner'] });
  } catch (_) {}
}

module.exports = { ready, notify, onActivity, bigSale, cashShort, limits, DEFAULTS };

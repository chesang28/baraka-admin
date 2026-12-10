// lib/activity.js
// Who changed what: prices, stock, cancelled sales, discounts, staff, money handed back.
// Writing the log never blocks or fails the action itself.

const supabase = require('./supabase');

async function logActivity(admin, action, { entity = null, id = null, details = null, branchId = null } = {}) {
  try {
    await supabase.from('activity_log').insert({
      admin_id: admin?.id || null,
      admin_name: admin ? (admin.full_name || admin.username || null) : 'system',
      action,
      entity,
      entity_id: id === null || id === undefined ? null : String(id),
      details,
      branch_id: branchId || admin?.branch_id || null,
    });
  } catch (_) { /* never block the real work */ }
  // Some actions also go to the owner's phone (big discount, goods taken back, sale undone).
  try { await require('./alerts').onActivity(admin, action, details); } catch (_) {}
}

module.exports = { logActivity };

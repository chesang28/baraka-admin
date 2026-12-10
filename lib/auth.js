// lib/auth.js
// Serverless functions have no middleware chain like Express — each function
// calls these helpers directly at the top of its handler.
//
// Roles:
//   owner   — everything, including staff accounts
//   manager — everything except staff accounts and deleting products
//   cashier — sell, quotes, customers, expenses, cash count; never sees
//             buying prices, profit or reports

const jwt = require('jsonwebtoken');
const supabase = require('./supabase');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET is not set in your Vercel environment variables.');
}

const TOKEN_TTL = '12h';

function signToken(admin) {
  return jwt.sign(
    { id: admin.id, username: admin.username, role: admin.role, tv: admin.token_version || 0 },
    JWT_SECRET,
    { expiresIn: TOKEN_TTL }
  );
}

function decodeToken(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return null;
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (_) {
    return null;
  }
}

// Returns the current admin { id, username, role, full_name } or null. The
// account is re-read on every request, so a deactivated account or a changed
// role/password takes effect immediately rather than when the token expires.
async function getAdminFromRequest(req) {
  const payload = decodeToken(req);
  if (!payload) return null;
  const { data: admin, error } = await supabase
    .from('admins')
    .select('id, username, role, full_name, is_active, token_version, branch_id')
    .eq('id', payload.id)
    .maybeSingle();
  if (error || !admin) return null;
  if (admin.is_active === false) return null;
  if ((admin.token_version || 0) !== (payload.tv || 0)) return null;
  return { id: admin.id, username: admin.username, role: admin.role, full_name: admin.full_name || null, branch_id: admin.branch_id || null };
}

// For routes that MUST have a signed-in user — sends the 401 itself.
async function requireAuth(req, res) {
  const admin = await getAdminFromRequest(req);
  if (!admin) {
    res.status(401).json({ error: 'Please sign in again.' });
    return null;
  }
  return admin;
}

function requireRole(res, admin, roles, message) {
  if (!roles.includes(admin.role)) {
    res.status(403).json({ error: message || 'You do not have permission for this.' });
    return false;
  }
  return true;
}

function requireOwner(req, res, admin) {
  return requireRole(res, admin, ['owner'], 'Owner privileges required for this action.');
}

// Owners and managers see buying prices, profit and reports; cashiers don't.
function canSeeCosts(admin) {
  return !!admin && (admin.role === 'owner' || admin.role === 'manager');
}

// Removes buying-price and profit fields from a row (or list of rows).
const COST_FIELDS = ['cost_price', 'unit_cost', 'profit', 'total_profit', 'margin_pct', 'cost_of_goods', 'gross_profit', 'net_profit'];
function stripCosts(value) {
  if (Array.isArray(value)) return value.map(stripCosts);
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (COST_FIELDS.includes(k)) continue;
    out[k] = (v && typeof v === 'object') ? stripCosts(v) : v;
  }
  return out;
}

module.exports = {
  JWT_SECRET, signToken, getAdminFromRequest, requireAuth, requireRole, requireOwner,
  canSeeCosts, stripCosts,
};

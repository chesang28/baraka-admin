// api/auth/index.js
// Merged route: handles login, session check, and password change
// to stay under Vercel Hobby's 12-function limit.
//
// POST /api/auth?action=login
// GET  /api/auth?action=me
// POST /api/auth?action=change-password

const bcrypt = require('bcryptjs');
const supabase = require('../../lib/supabase');
const { applyCors } = require('../../lib/cors');
const { signToken, requireAuth } = require('../../lib/auth');

const MAX_ATTEMPTS = 8;
const MAX_PER_USER = 10; // the same account from any number of addresses
const WINDOW_MINUTES = 15;

async function handleLogin(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });

  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || 'unknown';
  const windowStart = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000).toISOString();

  const { count: recentFailures } = await supabase
    .from('login_attempts')
    .select('*', { count: 'exact', head: true })
    .eq('ip', ip)
    .eq('success', false)
    .gte('attempted_at', windowStart);

  const uname = String(username).trim().toLowerCase().slice(0, 60);
  const { count: userFailures } = await supabase
    .from('login_attempts')
    .select('*', { count: 'exact', head: true })
    .eq('username', uname)
    .eq('success', false)
    .gte('attempted_at', windowStart);

  if (recentFailures >= MAX_ATTEMPTS || userFailures >= MAX_PER_USER) {
    return res.status(429).json({ error: `Too many login attempts. Try again in ${WINDOW_MINUTES} minutes.` });
  }

  const { data: admin } = await supabase
    .from('admins')
    .select('*')
    .eq('username', String(username).trim())
    .maybeSingle();

  const valid = admin && admin.is_active !== false && bcrypt.compareSync(String(password), admin.password_hash);

  await supabase.from('login_attempts').insert({ ip, username: uname, success: !!valid });

  if (!valid) {
    return res.status(401).json({ error: 'Invalid username or password.' });
  }

  await supabase.from('admins').update({ last_login_at: new Date().toISOString() }).eq('id', admin.id);

  res.json({
    token: signToken(admin),
    admin: { id: admin.id, username: admin.username, role: admin.role, full_name: admin.full_name || null, branch_id: admin.branch_id || null },
  });
}

async function handleMe(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });

  const admin = await requireAuth(req, res);
  if (!admin) return;

  res.json({ admin });
}

async function handleChangePassword(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });

  const admin = await requireAuth(req, res);
  if (!admin) return;

  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current and new password are required.' });
  }
  if (typeof newPassword !== 'string' || newPassword.length < 10 || newPassword.length > 200) {
    return res.status(400).json({ error: 'New password must be 10 to 200 characters.' });
  }

  const { data: current } = await supabase.from('admins').select('*').eq('id', admin.id).maybeSingle();
  if (!current || !bcrypt.compareSync(String(currentPassword), current.password_hash)) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }

  // Bumping token_version signs out every other device using the old password.
  const newHash = bcrypt.hashSync(newPassword, 12);
  const tokenVersion = (current.token_version || 0) + 1;
  const { error } = await supabase.from('admins')
    .update({ password_hash: newHash, token_version: tokenVersion })
    .eq('id', admin.id);
  if (error) return res.status(500).json({ error: 'Could not save the new password. Please try again.' });

  res.json({ success: true, token: signToken({ ...current, token_version: tokenVersion }) });
}

// ── Quick switch on a shared phone: name + 4–6 digit PIN ──────────────────
// A PIN is only accepted for someone who also has a password; 5 wrong PINs lock it for 15 minutes,
// and the same per-device limit as normal sign-in applies.
const PIN = /^\d{4,6}$/;
async function handlePinLogin(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const { username, pin } = req.body || {};
  if (!username || !PIN.test(String(pin || ''))) return res.status(400).json({ error: 'Enter your 4 to 6 digit PIN.' });
  const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || 'unknown';
  const windowStart = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000).toISOString();
  const { count: recentFailures } = await supabase.from('login_attempts').select('*', { count: 'exact', head: true })
    .eq('ip', ip).eq('success', false).gte('attempted_at', windowStart);
  if (recentFailures >= MAX_ATTEMPTS) return res.status(429).json({ error: `Too many tries. Wait ${WINDOW_MINUTES} minutes.` });
  const { data: admin } = await supabase.from('admins').select('*').eq('username', String(username).trim().toLowerCase()).maybeSingle();
  if (!admin || admin.is_active === false || !admin.pin_hash) {
    await supabase.from('login_attempts').insert({ ip, success: false });
    return res.status(401).json({ error: 'No PIN set for this person — sign in with the password.' });
  }
  if (admin.pin_locked_until && new Date(admin.pin_locked_until) > new Date()) {
    return res.status(429).json({ error: 'Too many wrong PINs. Wait 15 minutes or sign in with the password.' });
  }
  const valid = bcrypt.compareSync(String(pin), admin.pin_hash);
  await supabase.from('login_attempts').insert({ ip, success: valid });
  if (!valid) {
    const failures = (admin.pin_failures || 0) + 1;
    await supabase.from('admins').update({ pin_failures: failures >= 5 ? 0 : failures,
      pin_locked_until: failures >= 5 ? new Date(Date.now() + 15 * 60000).toISOString() : null }).eq('id', admin.id);
    return res.status(401).json({ error: failures >= 5 ? 'Too many wrong PINs. Locked for 15 minutes.' : 'Wrong PIN.' });
  }
  await supabase.from('admins').update({ pin_failures: 0, pin_locked_until: null, last_login_at: new Date().toISOString() }).eq('id', admin.id);
  res.json({ token: signToken(admin), admin: { id: admin.id, username: admin.username, role: admin.role, full_name: admin.full_name || null, branch_id: admin.branch_id || null } });
}
async function handleSetPin(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const admin = await requireAuth(req, res);
  if (!admin) return;
  const { password, pin } = req.body || {};
  const { data: current } = await supabase.from('admins').select('*').eq('id', admin.id).maybeSingle();
  if (!current || !bcrypt.compareSync(String(password || ''), current.password_hash)) return res.status(401).json({ error: 'Your password is not right.' });
  if (pin === null || pin === '') {
    await supabase.from('admins').update({ pin_hash: null, pin_failures: 0, pin_locked_until: null }).eq('id', admin.id);
    return res.json({ pin: false });
  }
  if (!PIN.test(String(pin)) || /^(\d)\1+$/.test(String(pin)) || ['1234', '123456', '0000', '4321'].includes(String(pin))) {
    return res.status(400).json({ error: 'Choose 4 to 6 digits that are not easy to guess (not 1234 or 0000).' });
  }
  await supabase.from('admins').update({ pin_hash: bcrypt.hashSync(String(pin), 10), pin_failures: 0, pin_locked_until: null }).eq('id', admin.id);
  res.json({ pin: true });
}

module.exports = async (req, res) => {
  if (applyCors(req, res)) return;

  const action = req.query?.action;

  switch (action) {
    case 'login':
      return handleLogin(req, res);
    case 'me':
      return handleMe(req, res);
    case 'change-password':
      return handleChangePassword(req, res);
    case 'pin-login':
      return handlePinLogin(req, res);
    case 'set-pin':
      return handleSetPin(req, res);
    default:
      return res.status(400).json({ error: 'Missing or unknown action. Use ?action=login, ?action=me, or ?action=change-password.' });
  }
};

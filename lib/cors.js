// lib/cors.js
// Vercel serverless functions each need their own CORS handling — there's no
// single app.use(cors()) like Express. This helper is called at the top of
// every function so the admin panel (on a different origin) can call the API.

function applyCors(req, res) {
  const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const origin = req.headers.origin;

  if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin || '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  // Preflight requests end here — the actual handler never runs for OPTIONS.
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true; // tells the caller to stop processing
  }
  return false;
}

module.exports = { applyCors };

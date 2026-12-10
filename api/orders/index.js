// api/orders/index.js
// GET  /api/orders?from=YYYY-MM-DD&to=YYYY-MM-DD&customer_id=..&unpaid=1 — list orders (signed in)
// POST /api/orders — record a sale at the till (see lib/orders.js)

const supabase = require('../../lib/supabase');
const { applyCors } = require('../../lib/cors');
const { requireAuth } = require('../../lib/auth');
const { createOrder } = require('../../lib/orders');
const { branchFor } = require('../../lib/branch');

const DATE = /^\d{4}-\d{2}-\d{2}$/;

module.exports = async (req, res) => {
  if (applyCors(req, res)) return;

  if (req.method === 'GET') {
    const admin = await requireAuth(req, res);
    if (!admin) return;

    const { from, to, customer_id, unpaid, limit } = req.query || {};
    const branch = await branchFor(admin, req.query?.branch_id, { allowAll: true });
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    let query = supabase
      .from('orders')
      .select('*, order_items(product_id, product_name, quantity, unit_price)')
      .order('created_at', { ascending: false });
    // Dates are Kenya days; +03:00 keeps "today" correct around midnight.
    if (from && DATE.test(from)) query = query.gte('created_at', `${from}T00:00:00+03:00`);
    if (to && DATE.test(to)) query = query.lte('created_at', `${to}T23:59:59.999+03:00`);
    if (customer_id) query = query.eq('customer_id', customer_id);
    if (unpaid === '1') query = query.neq('payment_status', 'paid').neq('order_status', 'cancelled');
    if (branch.id) query = query.eq('branch_id', branch.id);
    query = query.limit(Math.min(Math.max(parseInt(limit, 10) || 500, 1), 1000));

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: 'Could not load sales.' });
    return res.json(data);
  }

  if (req.method === 'POST') {
    const admin = await requireAuth(req, res);
    if (!admin) return;
    const { quotation_id, ...input } = req.body || {}; // quotes are converted via /api/quotations
    const result = await createOrder(admin, input);
    return res.status(result.status).json(result.body);
  }

  res.status(405).json({ error: 'Method not allowed.' });
};

// api/sales/index.js
// POST /api/sales — log a sale via the atomic log_sale() Postgres function
// GET  /api/sales — list sales, optionally filtered by date range

const supabase = require('../../lib/supabase');
const { applyCors } = require('../../lib/cors');
const { requireAuth } = require('../../lib/auth');

module.exports = async (req, res) => {
  if (applyCors(req, res)) return;

  if (req.method === 'POST') {
    const admin = await requireAuth(req, res);
    if (!admin) return;

    const { product_id, quantity, payment_method, customer_id } = req.body || {};
    const qty = Number(quantity);
    if (!product_id || !Number.isInteger(qty) || qty <= 0) {
      return res.status(400).json({ error: 'A valid product_id and positive integer quantity are required.' });
    }

    const validMethods = ['cash', 'mpesa', 'credit'];
    const method = validMethods.includes(payment_method) ? payment_method : 'cash';
    if (method === 'credit' && !customer_id) {
      return res.status(400).json({ error: 'customer_id is required for credit sales.' });
    }

    const { data, error } = await supabase.rpc('log_sale', {
      p_product_id: product_id,
      p_quantity: qty,
      p_payment_method: method,
      p_customer_id: method === 'credit' ? customer_id : null,
      p_sold_by: admin.id,
    });

    if (error) {
      // Translate the Postgres function's custom error codes back into the
      // same HTTP statuses + messages the original Express version returned.
      if (error.message?.startsWith('INSUFFICIENT_STOCK')) {
        const [, name, stock] = error.message.split(':');
        return res.status(409).json({ error: `Insufficient stock. Only ${stock} units of "${name}" available.` });
      }
      if (error.message === 'PRODUCT_NOT_FOUND') return res.status(404).json({ error: 'Product not found or inactive.' });
      if (error.message === 'CUSTOMER_NOT_FOUND') return res.status(404).json({ error: 'Customer not found.' });
      return res.status(500).json({ error: error.message });
    }

    return res.status(201).json(data);
  }

  if (req.method === 'GET') {
    const admin = await requireAuth(req, res);
    if (!admin) return;

    const { from, to, limit } = req.query;
    let query = supabase.from('sales').select('*').order('sold_at', { ascending: false });
    if (from) query = query.gte('sold_at', from);
    if (to) query = query.lte('sold_at', to);
    const max = Math.min(Math.max(parseInt(limit, 10) || 500, 1), 1000);
    query = query.limit(max);

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: error.message });
    return res.json(data);
  }

  res.status(405).json({ error: 'Method not allowed.' });
};

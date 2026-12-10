// api/sales/reports.js
// Merged route: handles summary and top-products reports
// to stay under Vercel Hobby's 12-function limit.
//
// GET /api/sales/reports?type=summary
// GET /api/sales/reports?type=top-products&by=revenue&days=30&limit=10

const supabase = require('../../lib/supabase');
const { applyCors } = require('../../lib/cors');
const { requireAuth, canSeeCosts, stripCosts } = require('../../lib/auth');
const { branchFor } = require('../../lib/branch');

async function handleSummary(req, res, admin) {
  const branch = await branchFor(admin, req.query?.branch_id, { allowAll: true });
  if (branch.error) return res.status(branch.status).json({ error: branch.error });
  const { data, error } = await supabase.rpc('sales_summary', { p_branch_id: branch.id });
  if (error) return res.status(500).json({ error: 'Could not load the summary.' });
  res.json(canSeeCosts(admin) ? data : stripCosts(data));
}

async function handleTopProducts(req, res, admin) {
  const branch = await branchFor(admin, req.query?.branch_id, { allowAll: true });
  if (branch.error) return res.status(branch.status).json({ error: branch.error });
  const { by = 'revenue', days = 30, limit = 10 } = req.query;
  const { data, error } = await supabase.rpc('top_products', {
    p_days: Number(days),
    p_limit: Number(limit),
    p_order_by: by === 'quantity' ? 'quantity' : 'revenue',
    p_branch_id: branch.id,
  });
  if (error) return res.status(500).json({ error: 'Could not load top products.' });
  res.json(canSeeCosts(admin) ? data : stripCosts(data));
}

module.exports = async (req, res) => {
  if (applyCors(req, res)) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });

  const admin = await requireAuth(req, res);
  if (!admin) return;

  const type = req.query?.type;

  switch (type) {
    case 'summary':
      return handleSummary(req, res, admin);
    case 'trends': {
      if (!canSeeCosts(admin)) return res.status(403).json({ error: 'Trends are for the owner and managers.' });
      const branch = await branchFor(admin, req.query?.branch_id, { allowAll: true });
      if (branch.error) return res.status(branch.status).json({ error: branch.error });
      const days = Math.min(Math.max(parseInt(req.query.days, 10) || 30, 7), 365);
      const { data, error } = await supabase.rpc('sales_trends', { p_days: days, p_branch_id: branch.id });
      if (error) return res.status(500).json({ error: 'Could not load trends.' });
      return res.json(data);
    }
    case 'top-products':
      return handleTopProducts(req, res, admin);
    default:
      return res.status(400).json({ error: 'Missing or unknown type. Use ?type=summary or ?type=top-products.' });
  }
};

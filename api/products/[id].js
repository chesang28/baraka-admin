// api/products/[id].js
// GET    /api/products/:id — fetch one (public: customer-safe fields, active only)
// PUT    /api/products/:id — update (owner/manager). A stock change is recorded as a
//                            'correction' in stock_movements so every change has a trail.
// DELETE /api/products/:id — soft delete (owner only)

const supabase = require('../../lib/supabase');
const { applyCors } = require('../../lib/cors');
const { getAdminFromRequest, requireAuth, requireRole, requireOwner, canSeeCosts, stripCosts } = require('../../lib/auth');
const { validateProductInput } = require('./index');
const { branchFor } = require('../../lib/branch');
const { logActivity } = require('../../lib/activity');

const PUBLIC_COLUMNS = 'id, name, category, price, image_url, description, stock_quantity, size, unit';

module.exports = async (req, res) => {
  if (applyCors(req, res)) return;
  const { id } = req.query;

  if (req.method === 'GET') {
    const admin = await getAdminFromRequest(req);
    let query = supabase.from('products').select(admin ? '*' : PUBLIC_COLUMNS).eq('id', id);
    if (!admin) query = query.eq('is_active', true);
    const { data, error } = await query.maybeSingle();
    if (error) return res.status(500).json({ error: 'Could not load product.' });
    if (!data) return res.status(404).json({ error: 'Product not found.' });
    return res.json(!admin || canSeeCosts(admin) ? data : stripCosts(data));
  }

  if (req.method === 'PUT') {
    const admin = await requireAuth(req, res);
    if (!admin) return;
    if (!requireRole(res, admin, ['owner', 'manager'], 'Only the owner or a manager can edit products.')) return;

    const { data: existing } = await supabase.from('products').select('*').eq('id', id).maybeSingle();
    if (!existing) return res.status(404).json({ error: 'Product not found.' });

    const { errors, clean } = validateProductInput(req.body || {}, { partial: true });
    if (errors.length) return res.status(400).json({ error: errors.join(' ') });

    // Stock goes through adjust_stock() so the change is logged with who made it.
    // The form edits the stock of one branch (the one chosen in the app).
    const newStock = clean.stock_quantity;
    delete clean.stock_quantity;
    const branch = await branchFor(admin, req.body?.branch_id);
    if (branch.error) return res.status(branch.status).json({ error: branch.error });
    const { data: here } = await supabase.from('branch_stock').select('quantity')
      .eq('branch_id', branch.id).eq('product_id', id).maybeSingle();
    if (newStock !== undefined && Number(newStock) !== Number(here?.quantity || 0)) {
      const { error: adjustError } = await supabase.rpc('adjust_stock', {
        p_branch_id: branch.id,
        p_product_id: Number(id),
        p_new_quantity: newStock,
        p_reason: 'correction',
        p_note: 'Edited on the product form',
        p_by: admin.id,
      });
      if (adjustError) return res.status(500).json({ error: 'Could not update the stock quantity.' });
      await logActivity(admin, 'stock_adjusted', { entity: 'product', id, details: { name: existing.name, from: Number(here?.quantity || 0), to: Number(newStock), reason: 'product form' }, branchId: branch.id });
    }

    const { data, error } = await supabase
      .from('products')
      .update({ ...clean, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'Another product already has this barcode.' });
      return res.status(500).json({ error: 'Could not save the product.' });
    }
    const priceChanges = ['price', 'cost_price', 'trade_price'].filter(k => clean[k] !== undefined && Number(clean[k]) !== Number(existing[k]))
      .reduce((o, k) => ({ ...o, [k]: { from: existing[k], to: clean[k] } }), {});
    if (Object.keys(priceChanges).length) await logActivity(admin, 'price_changed', { entity: 'product', id, details: { name: existing.name, ...priceChanges } });
    return res.json(data);
  }

  if (req.method === 'DELETE') {
    const admin = await requireAuth(req, res);
    if (!admin) return;
    if (!requireOwner(req, res, admin)) return;

    const { data: existing } = await supabase.from('products').select('id').eq('id', id).maybeSingle();
    if (!existing) return res.status(404).json({ error: 'Product not found.' });

    // Soft delete keeps sales history and profit reports accurate.
    const { error } = await supabase
      .from('products')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq('id', id);

    if (error) return res.status(500).json({ error: 'Could not remove the product.' });
    await logActivity(admin, 'product_removed', { entity: 'product', id });
    return res.json({ success: true, message: 'Product deactivated (soft-deleted). Sales history preserved.' });
  }

  res.status(405).json({ error: 'Method not allowed.' });
};

// api/products/index.js
// GET  /api/products                   — public: active, in-stock, customer-safe fields
//                                        signed in: everything (cashiers without buying prices)
// GET  /api/products?alerts=low-stock  — signed in
// POST /api/products                   — owner/manager

const supabase = require('../../lib/supabase');
const { applyCors } = require('../../lib/cors');
const { getAdminFromRequest, requireAuth, requireRole, canSeeCosts, stripCosts } = require('../../lib/auth');
const { branchFor } = require('../../lib/branch');

// Adds branch_stock: [{ branch_id, quantity }] to each product for signed-in users.
async function withBranchStock(products) {
  const { data } = await supabase.from('branch_stock').select('branch_id, product_id, quantity');
  const byProduct = new Map();
  (data || []).forEach(r => {
    if (!byProduct.has(r.product_id)) byProduct.set(r.product_id, []);
    byProduct.get(r.product_id).push({ branch_id: r.branch_id, quantity: Number(r.quantity) });
  });
  return products.map(p => ({ ...p, branch_stock: byProduct.get(p.id) || [] }));
}

const CATEGORIES = ['Mattresses & Cushions', 'Premium Fabrics', 'Elite Furniture Leather', 'Cabinetry & Joinery Hardware', 'Other'];
const UNITS = ['piece', 'metre', 'kg', 'bag', 'roll', 'sheet', 'litre', 'pair', 'box', 'set', 'length'];
const PUBLIC_COLUMNS = 'id, name, category, price, image_url, description, stock_quantity, size, unit';

// Quantities may have up to 2 decimals (2.5 metres, 0.75 kg).
function parseQuantity(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return NaN;
  return Math.round(n * 100) / 100;
}

function validateProductInput(body, { partial = false } = {}) {
  const errors = [];
  const clean = {};
  const has = (key) => !partial || body[key] !== undefined;

  if (has('name')) {
    if (!body.name || typeof body.name !== 'string' || !body.name.trim()) errors.push('Product name is required.');
    else clean.name = body.name.trim().slice(0, 150);
  }

  if (has('category')) {
    if (!CATEGORIES.includes(body.category)) errors.push(`Category must be one of: ${CATEGORIES.join(', ')}.`);
    else clean.category = body.category;
  }

  if (has('price')) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0) errors.push('Price must be a non-negative number.');
    else clean.price = price;
  }

  if (body.cost_price !== undefined) {
    const cost = Number(body.cost_price);
    if (!Number.isFinite(cost) || cost < 0) errors.push('Cost price must be a non-negative number.');
    else clean.cost_price = cost;
  }

  if (body.trade_price !== undefined) {
    if (body.trade_price === null || body.trade_price === '') {
      clean.trade_price = null;
    } else {
      const trade = Number(body.trade_price);
      if (!Number.isFinite(trade) || trade < 0) errors.push('Trade price must be a non-negative number.');
      else clean.trade_price = trade;
    }
  }

  if (has('stock_quantity')) {
    const stock = parseQuantity(body.stock_quantity);
    if (Number.isNaN(stock)) errors.push('Stock quantity must be zero or more (up to 2 decimals).');
    else clean.stock_quantity = stock;
  }

  if (body.low_stock_threshold !== undefined) {
    const threshold = parseQuantity(body.low_stock_threshold);
    if (Number.isNaN(threshold)) errors.push('Low stock alert must be zero or more.');
    else clean.low_stock_threshold = threshold;
  }

  if (body.unit !== undefined) {
    if (!UNITS.includes(body.unit)) errors.push(`Unit must be one of: ${UNITS.join(', ')}.`);
    else clean.unit = body.unit;
  }

  if (body.description !== undefined) clean.description = String(body.description ?? '').slice(0, 2000);
  if (body.image_url !== undefined) {
    const url = String(body.image_url ?? '').trim();
    if (url && !/^https:\/\/[^\s'"()\\]{1,490}$/.test(url)) errors.push('Image link must be a plain https:// address.');
    else clean.image_url = url || null;
  }
  if (body.size !== undefined) clean.size = String(body.size ?? '').trim().slice(0, 100);
  // Family the product belongs to (e.g. 'Johari mattresses'); the stock list shows a family as one row.
  if (body.group_name !== undefined) clean.group_name = String(body.group_name ?? '').trim().replace(/\s+/g, ' ').slice(0, 60) || null;
  // Other ways the product is sold, e.g. fabric per metre as well as by the roll: [{ name: 'roll', factor: 64, price: 27000 }]
  // factor = how many of the main unit one of these is (1 kg = 0.02 bag).
  if (body.units !== undefined) {
    if (body.units === null || body.units === '') clean.units = [];
    else if (!Array.isArray(body.units) || body.units.length > 5) errors.push('Other units are not valid (5 at most).');
    else {
      const seen = new Set(); const list = [];
      for (const u of body.units) {
        const name = String(u?.name || '').trim().slice(0, 20), factor = Number(u?.factor), price = Number(u?.price);
        if (!name || !(factor > 0 && factor <= 100000) || !(price >= 0)) { errors.push('Each extra unit needs a name, how much of the main unit it is, and a price.'); break; }
        if (seen.has(name.toLowerCase())) { errors.push(`"${name}" is listed twice.`); break; }
        seen.add(name.toLowerCase()); list.push({ name, factor: Math.round(factor * 1000000) / 1000000, price: Math.round(price * 100) / 100 });
      }
      clean.units = list;
    }
  }
  if (body.price_breaks !== undefined) {
    const pb = require('../../lib/pricing').cleanBreaks(body.price_breaks);
    if (pb.error) errors.push(pb.error); else clean.price_breaks = pb.breaks;
  }
  if (body.barcode !== undefined) {
    const code = String(body.barcode ?? '').trim();
    if (code && !/^[A-Za-z0-9\-_.]{3,40}$/.test(code)) errors.push('Barcode must be 3-40 letters or numbers.');
    else clean.barcode = code || null;
  }

  return { errors, clean };
}

module.exports = async (req, res) => {
  if (applyCors(req, res)) return;

  if (req.method === 'GET') {
    if (req.query?.alerts === 'low-stock') {
      const admin = await requireAuth(req, res);
      if (!admin) return;
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .eq('is_active', true)
        .order('stock_quantity', { ascending: true });
      if (error) return res.status(500).json({ error: 'Could not load products.' });
      const lowStock = data.filter(p => Number(p.stock_quantity) <= Number(p.low_stock_threshold));
      return res.json(canSeeCosts(admin) ? lowStock : stripCosts(lowStock));
    }

    const admin = await getAdminFromRequest(req);
    const query = admin
      ? supabase.from('products').select('*').order('category').order('name')
      : supabase.from('products')
          .select(PUBLIC_COLUMNS)
          .eq('is_active', true)
          .gt('stock_quantity', 0)
          .order('category')
          .order('name');

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: 'Could not load products.' });
    if (!admin) return res.json(data);
    const full = await withBranchStock(data);
    return res.json(canSeeCosts(admin) ? full : stripCosts(full));
  }

  if (req.method === 'POST') {
    const admin = await requireAuth(req, res);
    if (!admin) return;
    if (!requireRole(res, admin, ['owner', 'manager'], 'Only the owner or a manager can add products.')) return;

    const { errors, clean } = validateProductInput(req.body || {});
    if (errors.length) return res.status(400).json({ error: errors.join(' ') });
    const branch = await branchFor(admin, req.body?.branch_id);
    if (branch.error) return res.status(branch.status).json({ error: branch.error });

    const { data, error } = await supabase
      .from('products')
      .insert({
        name: clean.name,
        category: clean.category,
        price: clean.price,
        cost_price: clean.cost_price ?? 0,
        trade_price: clean.trade_price ?? null,
        stock_quantity: 0, // starting stock is added to the chosen branch below
        low_stock_threshold: clean.low_stock_threshold ?? 5,
        unit: clean.unit ?? 'piece',
        image_url: clean.image_url ?? null,
        description: clean.description ?? null,
        size: clean.size ?? null,
        barcode: clean.barcode ?? null,
        price_breaks: clean.price_breaks ?? [],
        units: clean.units ?? [],
      })
      .select()
      .single();

    if (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'Another product already has this barcode.' });
      return res.status(500).json({ error: 'Could not save the product.' });
    }
    if (clean.stock_quantity > 0) {
      const { error: stockError } = await supabase.rpc('adjust_stock', {
        p_product_id: data.id, p_new_quantity: clean.stock_quantity, p_reason: 'stock_take',
        p_note: 'Starting stock', p_by: admin.id, p_branch_id: branch.id,
      });
      if (stockError) return res.status(500).json({ error: 'The product was saved but its stock was not. Set it with "Count stock".' });
      data.stock_quantity = clean.stock_quantity;
    }
    return res.status(201).json(data);
  }

  res.status(405).json({ error: 'Method not allowed.' });
};

module.exports.CATEGORIES = CATEGORIES;
module.exports.UNITS = UNITS;
module.exports.parseQuantity = parseQuantity;
module.exports.withBranchStock = withBranchStock;
module.exports.validateProductInput = validateProductInput;

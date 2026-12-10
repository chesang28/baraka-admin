// api/customers/[id].js
// GET /api/customers/:id — details + balance + full transaction history
// PUT /api/customers/:id — update

const supabase = require('../../lib/supabase');
const { applyCors } = require('../../lib/cors');
const { requireAuth } = require('../../lib/auth');
const { getBalance, cleanText, parseCreditLimit, parseTerms } = require('./index');

module.exports = async (req, res) => {
  if (applyCors(req, res)) return;
  const admin = await requireAuth(req, res);
  if (!admin) return;

  const { id } = req.query;
  const { data: customer, error: fetchError } = await supabase.from('customers').select('*').eq('id', id).maybeSingle();
  if (fetchError) return res.status(500).json({ error: fetchError.message });
  if (!customer) return res.status(404).json({ error: 'Customer not found.' });

  if (req.method === 'GET') {
    const [{ data: sales }, { data: payments }] = await Promise.all([
      supabase.from('sales').select('sold_at, total_amount, product_name').eq('customer_id', id).eq('payment_method', 'credit'),
      supabase.from('credit_payments').select('paid_at, amount, note').eq('customer_id', id),
    ]);

    const history = [
      ...(sales || []).map(s => ({ type: 'sale', date: s.sold_at, amount: s.total_amount, detail: s.product_name })),
      ...(payments || []).map(p => ({ type: 'payment', date: p.paid_at, amount: p.amount, detail: p.note })),
    ].sort((a, b) => new Date(b.date) - new Date(a.date));

    return res.json({ ...customer, ...(await getBalance(customer.id)), history });
  }

  if (req.method === 'PUT') {
    const body = req.body || {};
    const creditLimit = body.credit_limit !== undefined ? parseCreditLimit(body.credit_limit) : Number(customer.credit_limit);
    if (Number.isNaN(creditLimit)) return res.status(400).json({ error: 'Credit limit must be a non-negative number.' });
    const terms = body.payment_terms_days !== undefined ? parseTerms(body.payment_terms_days) : customer.payment_terms_days;
    if (Number.isNaN(terms)) return res.status(400).json({ error: 'Payment terms must be 0 to 365 days.' });
    const { data, error } = await supabase
      .from('customers')
      .update({
        name: cleanText(body.name, 120) || customer.name,
        phone: body.phone !== undefined ? cleanText(body.phone, 20) : customer.phone,
        notes: body.notes !== undefined ? cleanText(body.notes, 1000) : customer.notes,
        credit_limit: creditLimit,
        customer_type: ['trade', 'retail', 'institution'].includes(body.customer_type) ? body.customer_type : customer.customer_type,
        no_marketing: body.no_marketing !== undefined ? body.no_marketing === true : customer.no_marketing === true,
        birthday: body.birthday === undefined ? customer.birthday : (/^(\d{4}-)?\d{1,2}-\d{1,2}$/.test(String(body.birthday)) ? (String(body.birthday).length <= 5 ? `2000-${String(body.birthday).split('-').map(x => x.padStart(2, '0')).join('-')}` : body.birthday) : null),
        payment_terms_days: terms,
      })
      .eq('id', id)
      .select()
      .single();

    if (error) return res.status(500).json({ error: error.message });
    return res.json({ ...data, ...(await getBalance(data.id)) });
  }

  if (req.method === 'POST' && req.query?.action === 'payment') {
    const amount = Number(req.body?.amount);
    if (Number.isNaN(amount) || amount <= 0) {
      return res.status(400).json({ error: 'Payment amount must be a positive number.' });
    }

    // Settles the customer's oldest unpaid sales first (see pay_customer in the database).
    const { error } = await supabase.rpc('pay_customer', {
      p_customer_id: Number(id),
      p_amount: Math.round(amount * 100) / 100,
      p_method: ['cash', 'mpesa', 'bank'].includes(req.body?.method) ? req.body.method : 'cash',
      p_note: cleanText(req.body?.note, 500),
      p_by: admin.id,
      p_branch_id: admin.branch_id || (req.body?.branch_id ? Number(req.body.branch_id) : null),
    });
    if (error) {
      if (error.message?.startsWith('OVERPAYMENT')) {
        const owed = Number(error.message.split(':')[1]);
        return res.status(400).json({ error: `That is more than the customer owes (KSh ${owed.toLocaleString()}).` });
      }
      return res.status(500).json({ error: 'Could not record the payment.' });
    }
    return res.status(201).json(await getBalance(id));
  }

  res.status(405).json({ error: 'Method not allowed.' });
};

// api/customers/index.js
// GET  /api/customers — list all with computed balances
// POST /api/customers — create

const supabase = require('../../lib/supabase');
const { applyCors } = require('../../lib/cors');
const { requireAuth } = require('../../lib/auth');

// Balances come from the customer_balances() database function: credit sales
// + till orders linked to the customer, minus all payments. One query for the
// whole list instead of two per customer.
async function getBalances(customerId = null) {
  const { data, error } = await supabase.rpc('customer_balances', { p_customer_id: customerId });
  if (error) throw error;
  const map = new Map();
  for (const b of data || []) {
    map.set(String(b.customer_id), {
      total_owed: Number(b.total_owed), total_paid: Number(b.total_paid), balance: Number(b.balance),
    });
  }
  return map;
}

const EMPTY_BALANCE = { total_owed: 0, total_paid: 0, balance: 0 };

async function getBalance(customerId) {
  return (await getBalances(customerId)).get(String(customerId)) || EMPTY_BALANCE;
}

function cleanText(value, max) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim().slice(0, max);
  return text || null;
}

function parseTerms(value) {
  if (value === undefined || value === null || value === '') return 30;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 365 ? n : NaN;
}

function parseCreditLimit(value) {
  if (value === undefined || value === null || value === '') return 0;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

// Birthday: "YYYY-MM-DD" or "MM-DD" (the year is not needed). undefined = not sent, null = clear.
function parseBirthday(v) {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  const m = String(v).trim().match(/^(?:(\d{4})-)?(\d{1,2})-(\d{1,2})$/);
  if (!m) return NaN;
  const d = new Date(Date.UTC(Number(m[1] || 2000), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) ? d.toISOString().slice(0, 10) : NaN;
}
module.exports = async (req, res) => {
  if (applyCors(req, res)) return;

  if (req.method === 'GET') {
    const admin = await requireAuth(req, res);
    if (!admin) return;

    const { data: customers, error } = await supabase.from('customers').select('*').order('name');
    if (error) return res.status(500).json({ error: error.message });

    try {
      const balances = await getBalances();
      return res.json(customers.map(c => ({ ...c, ...(balances.get(String(c.id)) || EMPTY_BALANCE) })));
    } catch (err) {
      return res.status(500).json({ error: 'Could not calculate balances.' });
    }
  }

  if (req.method === 'POST') {
    const admin = await requireAuth(req, res);
    if (!admin) return;

    const body = req.body || {};
    const name = cleanText(body.name, 120);
    const phone = cleanText(body.phone, 20);
    const notes = cleanText(body.notes, 1000);
    const creditLimit = parseCreditLimit(body.credit_limit);
    if (!name) return res.status(400).json({ error: 'Customer name is required.' });
    if (Number.isNaN(creditLimit)) return res.status(400).json({ error: 'Credit limit must be a non-negative number.' });
    const customerType = ['trade', 'institution'].includes(body.customer_type) ? body.customer_type : 'retail';
    const terms = parseTerms(body.payment_terms_days);
    if (Number.isNaN(terms)) return res.status(400).json({ error: 'Payment terms must be 0 to 365 days.' });
    const birthday = parseBirthday(body.birthday);
    if (Number.isNaN(birthday)) return res.status(400).json({ error: 'Birthday must be a real date.' });

    if (phone) {
      const { data: existing } = await supabase
        .from('customers')
        .select('id, name')
        .eq('phone', phone)
        .maybeSingle();
      if (existing) {
        return res.status(409).json({
          error: `A customer with this phone number already exists ("${existing.name}", ID ${existing.id}). Use their existing record instead of creating a new one.`,
        });
      }
    }

    const { data, error } = await supabase
      .from('customers')
      .insert({ name, phone, notes, credit_limit: creditLimit, customer_type: customerType, payment_terms_days: terms, birthday: birthday || null })
      .select()
      .single();

    if (error) return res.status(500).json({ error: error.message });
    return res.status(201).json({ ...data, ...(await getBalance(data.id)) });
  }

  res.status(405).json({ error: 'Method not allowed.' });
};

module.exports.getBalance = getBalance;
module.exports.cleanText = cleanText;
module.exports.parseCreditLimit = parseCreditLimit;
module.exports.parseTerms = parseTerms;

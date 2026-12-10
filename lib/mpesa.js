// lib/mpesa.js
// M-Pesa "prompt on the customer's phone" (Safaricom Daraja STK push).
// Switched on by setting these in Vercel (never in code):
//   MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET, MPESA_SHORTCODE, MPESA_PASSKEY,
//   MPESA_ENV = sandbox | production, MPESA_TYPE = till | paybill (default till),
//   MPESA_TILL (the till number customers see, for Buy Goods; defaults to the shortcode),
//   MPESA_CALLBACK_TOKEN (any long random text; Safaricom calls back with it so strangers cannot fake payments),
//   PUBLIC_URL (e.g. https://baraka-mini-hardware-admini.vercel.app).

const crypto = require('crypto');

const env = () => process.env;
function enabled() {
  const e = env();
  return !!(e.MPESA_CONSUMER_KEY && e.MPESA_CONSUMER_SECRET && e.MPESA_SHORTCODE && e.MPESA_PASSKEY && e.MPESA_CALLBACK_TOKEN);
}
const base = () => (env().MPESA_ENV === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke');

// 07xx / 01xx / +2547xx / 2547xx → 2547xxxxxxxx (what Safaricom expects).
function normalisePhone(v) {
  const d = String(v || '').replace(/\D/g, '');
  const m = d.match(/^(?:254|0)?([17]\d{8})$/);
  return m ? '254' + m[1] : null;
}
function timestamp(now = new Date()) {
  const k = new Date(now.getTime() + 3 * 3600 * 1000).toISOString(); // Kenya time
  return k.slice(0, 19).replace(/[-:T]/g, '');
}
function password(ts) {
  return Buffer.from(`${env().MPESA_SHORTCODE}${env().MPESA_PASSKEY}${ts}`).toString('base64');
}
// Constant-time check of the token Safaricom sends back.
function tokenOk(token) {
  const a = Buffer.from(String(token || '')), b = Buffer.from(String(env().MPESA_CALLBACK_TOKEN || ''));
  return b.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

let cached = null;
async function accessToken() {
  if (cached && cached.until > Date.now()) return cached.token;
  const auth = Buffer.from(`${env().MPESA_CONSUMER_KEY}:${env().MPESA_CONSUMER_SECRET}`).toString('base64');
  const r = await fetch(`${base()}/oauth/v1/generate?grant_type=client_credentials`, { headers: { Authorization: `Basic ${auth}` }, signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('MPESA_AUTH');
  cached = { token: j.access_token, until: Date.now() + (Number(j.expires_in || 3599) - 60) * 1000 };
  return cached.token;
}

// Sends the prompt. Returns { checkout_id, merchant_id } or throws with a short code.
async function stkPush({ phone, amount, reference, description, callbackBase }) {
  const msisdn = normalisePhone(phone);
  if (!msisdn) throw new Error('PHONE_INVALID');
  const amt = Math.ceil(Number(amount));
  if (!(amt >= 1 && amt <= 250000)) throw new Error('AMOUNT_INVALID');
  const ts = timestamp();
  const till = env().MPESA_TYPE !== 'paybill';
  const root = (env().PUBLIC_URL || callbackBase || '').replace(/\/$/, '');
  const body = {
    BusinessShortCode: env().MPESA_SHORTCODE, Password: password(ts), Timestamp: ts,
    TransactionType: till ? 'CustomerBuyGoodsOnline' : 'CustomerPayBillOnline',
    Amount: amt, PartyA: msisdn, PartyB: till ? (env().MPESA_TILL || env().MPESA_SHORTCODE) : env().MPESA_SHORTCODE, PhoneNumber: msisdn,
    CallBackURL: `${root}/api/business?resource=mpesa-callback&token=${encodeURIComponent(env().MPESA_CALLBACK_TOKEN)}`,
    AccountReference: String(reference || 'Baraka').replace(/[^A-Za-z0-9-]/g, '').slice(0, 12) || 'Baraka',
    TransactionDesc: String(description || 'Payment').slice(0, 13),
  };
  const r = await fetch(`${base()}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST', headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || String(j.ResponseCode) !== '0' || !j.CheckoutRequestID) throw new Error('MPESA_REJECTED');
  return { checkout_id: j.CheckoutRequestID, merchant_id: j.MerchantRequestID, phone: msisdn, amount: amt };
}

// Reads Safaricom's callback body.
function parseCallback(body) {
  const cb = body?.Body?.stkCallback;
  if (!cb || !cb.CheckoutRequestID) return null;
  const items = Object.fromEntries((cb.CallbackMetadata?.Item || []).map(i => [i.Name, i.Value]));
  return {
    checkout_id: String(cb.CheckoutRequestID), ok: Number(cb.ResultCode) === 0, result: String(cb.ResultDesc || '').slice(0, 200),
    amount: Number(items.Amount) || null, receipt: items.MpesaReceiptNumber ? String(items.MpesaReceiptNumber) : null,
  };
}

module.exports = { enabled, stkPush, parseCallback, normalisePhone, tokenOk, timestamp };

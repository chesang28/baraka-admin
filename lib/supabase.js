// lib/supabase.js
// Creates the Supabase client using the SERVICE ROLE key — this key bypasses
// Row Level Security and must NEVER be sent to the browser. It only exists
// in Vercel's server-side environment variables, used inside these /api
// functions, which run on the server and never ship this key to the client.

const { createClient } = require('@supabase/supabase-js');

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error(
    'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in your Vercel environment variables.'
  );
}

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } } // serverless functions are stateless — nothing to persist
);

module.exports = supabase;

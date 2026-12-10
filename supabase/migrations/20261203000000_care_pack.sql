-- Care pack (applied live as migration "care_pack"): owner phone alerts (push_subscriptions), alert limits,
-- customers paying their balance by M-Pesa (purpose 'balance'), open quotations and LPOs on the customer's page.
create table if not exists public.push_subscriptions (
  id bigserial primary key,
  admin_id bigint not null references public.admins(id) on delete cascade,
  endpoint text not null unique,
  keys jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
alter table public.site_settings add column if not exists alerts jsonb not null default '{"big_sale": 20000, "big_discount": 500, "cash_short": 200}'::jsonb;
alter table public.mpesa_payments drop constraint if exists mpesa_payments_purpose_check;
alter table public.mpesa_payments add constraint mpesa_payments_purpose_check check (purpose in ('till', 'reserve', 'quote', 'job', 'balance'));
-- customer_portal(text) now also returns 'quotes' (open, with their link) and LPO numbers on unpaid invoices.

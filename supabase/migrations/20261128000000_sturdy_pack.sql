-- Bulk prices: [{ "min": 10, "price": 750 }, …] — cheaper per unit from a quantity (normal customers).
alter table public.products add column if not exists price_breaks jsonb not null default '[]'::jsonb;
grant select (price_breaks) on public.products to anon;

-- Birthday (only month and day are used) for a greeting.
alter table public.customers add column if not exists birthday date;

-- Problems the app hit on someone's phone, so they can be fixed.
create table if not exists public.client_errors (
  id bigserial primary key,
  at timestamptz not null default now(),
  admin_id bigint,
  page text,
  message text not null,
  detail text,
  user_agent text,
  app_version text
);
create index if not exists client_errors_at_idx on public.client_errors (at desc);
alter table public.client_errors enable row level security;
revoke all on public.client_errors from anon, authenticated;

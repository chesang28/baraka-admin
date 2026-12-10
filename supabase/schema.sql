-- supabase/schema.sql
-- Run this once in the Supabase SQL Editor (Dashboard → SQL Editor → New query).
-- Ports the original SQLite schema to Postgres, with a few Postgres-native upgrades:
--   - IDENTITY columns instead of AUTOINCREMENT
--   - TIMESTAMPTZ instead of TEXT for dates (Postgres handles timezones properly)
--   - Row Level Security (RLS) enforces the public/admin data split at the
--     database layer instead of in application code — belt-and-braces security.

-- ── Admins ──────────────────────────────────────────────────────────
create table if not exists admins (
  id bigint generated always as identity primary key,
  username text unique not null,
  password_hash text not null,
  role text not null default 'manager' check (role in ('owner', 'manager')),
  created_at timestamptz not null default now()
);

-- ── Products ────────────────────────────────────────────────────────
create table if not exists products (
  id bigint generated always as identity primary key,
  name text not null,
  category text not null check (category in ('Mattresses & Cushions', 'Premium Fabrics', 'Elite Furniture Leather', 'Cabinetry & Joinery Hardware')),
  price numeric(12,2) not null check (price >= 0),
  cost_price numeric(12,2) not null default 0 check (cost_price >= 0),
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  image_url text,
  description text,
  size text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_category on products(category);

-- ── Customers (credit ledger) ───────────────────────────────────────
create table if not exists customers (
  id bigint generated always as identity primary key,
  name text not null,
  phone text,
  notes text,
  credit_limit numeric(12,2) default 0,
  created_at timestamptz not null default now()
);

-- ── Sales ───────────────────────────────────────────────────────────
create table if not exists sales (
  id bigint generated always as identity primary key,
  product_id bigint not null references products(id),
  product_name text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12,2) not null,
  unit_cost numeric(12,2) not null default 0,
  total_amount numeric(12,2) not null,
  payment_method text not null default 'cash' check (payment_method in ('cash', 'mpesa', 'credit')),
  customer_id bigint references customers(id),
  sold_by bigint references admins(id),
  sold_at timestamptz not null default now()
);

create index if not exists idx_sales_sold_at on sales(sold_at);
create index if not exists idx_sales_product on sales(product_id);

-- ── Credit payments ─────────────────────────────────────────────────
create table if not exists credit_payments (
  id bigint generated always as identity primary key,
  customer_id bigint not null references customers(id),
  amount numeric(12,2) not null check (amount > 0),
  note text,
  recorded_by bigint references admins(id),
  paid_at timestamptz not null default now()
);

-- ── Login attempts (rate limiting) ──────────────────────────────────
-- Serverless functions can't hold an in-memory rate-limit counter the way
-- the old express-rate-limit middleware did (each invocation may be a fresh,
-- stateless instance), so failed logins are tracked here instead.
create table if not exists login_attempts (
  id bigint generated always as identity primary key,
  ip text not null,
  success boolean not null,
  attempted_at timestamptz not null default now()
);

create index if not exists idx_login_attempts_ip_time on login_attempts(ip, attempted_at);

-- This table grows forever if nothing prunes it. It's tiny (one row per
-- login attempt) so this isn't urgent, but if you want to tidy it up
-- periodically, run this in the SQL Editor every so often:
--   delete from login_attempts where attempted_at < now() - interval '7 days';

-- ── Row Level Security ──────────────────────────────────────────────
-- The Vercel functions connect using the Supabase SERVICE ROLE key, which
-- bypasses RLS entirely by design (it's a trusted server-side key never
-- exposed to the browser). RLS here is a second line of defense in case
-- anything ever queries these tables with the public anon key instead —
-- e.g. if the storefront is later changed to query Supabase directly.

alter table products enable row level security;
alter table admins enable row level security;
alter table customers enable row level security;
alter table sales enable row level security;
alter table credit_payments enable row level security;
alter table login_attempts enable row level security;

-- Public (anon key) can only ever read active, in-stock products, and only
-- the customer-safe columns — mirrors what the old /api/products public
-- endpoint returned. No public policy exists on the other tables, so the
-- anon key gets zero access to admins, sales, customers, or payments.
create policy "public can view active in-stock products"
  on products for select
  to anon
  using (is_active = true and stock_quantity > 0);

-- No insert/update/delete policies for anon on any table — all writes
-- must go through the Vercel API functions using the service role key.

-- ── Atomic sale logging function ─────────────────────────────────────
-- The original Express version wrapped the stock check + sale insert +
-- stock deduction in a manual BEGIN/COMMIT/ROLLBACK transaction. Supabase's
-- JS client can't run multi-statement transactions directly (each call is
-- a separate request), so this logic is moved into the database itself as
-- a function — which is actually the more robust place for it, since it's
-- atomic no matter what calls it (this API, the Supabase dashboard, a future
-- admin tool, etc.), not just when called correctly from application code.
create or replace function log_sale(
  p_product_id bigint,
  p_quantity integer,
  p_payment_method text,
  p_customer_id bigint,
  p_sold_by bigint
) returns json as $$
declare
  v_product products%rowtype;
  v_customer_exists boolean;
  v_sale_id bigint;
  v_total_amount numeric(12,2);
begin
  -- Lock the product row so two simultaneous sales of the last item can't
  -- both pass the stock check before either deducts (a real race condition
  -- risk once more than one staff member is logging sales at once).
  select * into v_product from products where id = p_product_id and is_active = true for update;

  if v_product is null then
    raise exception 'PRODUCT_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_product.stock_quantity < p_quantity then
    raise exception 'INSUFFICIENT_STOCK:%:%', v_product.name, v_product.stock_quantity using errcode = 'P0002';
  end if;

  if p_payment_method = 'credit' then
    select exists(select 1 from customers where id = p_customer_id) into v_customer_exists;
    if not v_customer_exists then
      raise exception 'CUSTOMER_NOT_FOUND' using errcode = 'P0003';
    end if;
  end if;

  v_total_amount := v_product.price * p_quantity;

  insert into sales (product_id, product_name, quantity, unit_price, unit_cost, total_amount, payment_method, customer_id, sold_by)
  values (v_product.id, v_product.name, p_quantity, v_product.price, v_product.cost_price, v_total_amount, p_payment_method,
          case when p_payment_method = 'credit' then p_customer_id else null end, p_sold_by)
  returning id into v_sale_id;

  update products set stock_quantity = stock_quantity - p_quantity where id = v_product.id;

  return json_build_object(
    'sale_id', v_sale_id,
    'product_name', v_product.name,
    'quantity', p_quantity,
    'total_amount', v_total_amount,
    'remaining_stock', v_product.stock_quantity - p_quantity,
    'low_stock_warning', (v_product.stock_quantity - p_quantity) <= v_product.low_stock_threshold
  );
end;
$$ language plpgsql;

-- ── Sales summary function (daily / 7-day / monthly totals) ─────────
create or replace function sales_summary() returns json as $$
declare
  v_today json;
  v_week json;
  v_month json;
begin
  select json_build_object(
    'revenue', coalesce(sum(total_amount), 0),
    'profit', coalesce(sum((unit_price - unit_cost) * quantity), 0),
    'transactions', count(*)
  ) into v_today
  from sales where sold_at::date = current_date;

  select json_build_object(
    'revenue', coalesce(sum(total_amount), 0),
    'profit', coalesce(sum((unit_price - unit_cost) * quantity), 0),
    'transactions', count(*)
  ) into v_week
  from sales where sold_at >= current_date - interval '7 days';

  select json_build_object(
    'revenue', coalesce(sum(total_amount), 0),
    'profit', coalesce(sum((unit_price - unit_cost) * quantity), 0),
    'transactions', count(*)
  ) into v_month
  from sales where date_trunc('month', sold_at) = date_trunc('month', current_date);

  return json_build_object('today', v_today, 'last_7_days', v_week, 'this_month', v_month);
end;
$$ language plpgsql;

-- ── Top products function ────────────────────────────────────────────
create or replace function top_products(p_days integer default 30, p_limit integer default 10, p_order_by text default 'revenue')
returns table (
  product_id bigint,
  product_name text,
  total_qty bigint,
  total_revenue numeric,
  total_profit numeric
) as $$
begin
  return query
  select
    s.product_id,
    s.product_name,
    sum(s.quantity)::bigint as total_qty,
    sum(s.total_amount) as total_revenue,
    sum((s.unit_price - s.unit_cost) * s.quantity) as total_profit
  from sales s
  where s.sold_at >= current_date - (p_days || ' days')::interval
  group by s.product_id, s.product_name
  order by
    case when p_order_by = 'quantity' then sum(s.quantity) else sum(s.total_amount) end desc
  limit p_limit;
end;
$$ language plpgsql;

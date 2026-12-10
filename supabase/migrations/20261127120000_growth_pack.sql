-- Growth pack: better quotations (agreed prices, labour lines, discount, notes, validity,
-- follow-ups, online link the customer can accept), clearance sales, customer message opt-out,
-- regular bills, job photos and more website settings.

-- ══════════ Quotations ══════════
alter table public.quotations add column if not exists valid_until date;
alter table public.quotations add column if not exists notes text;
alter table public.quotations add column if not exists discount numeric(12,2) not null default 0;
alter table public.quotations add column if not exists followed_up_at timestamptz;
alter table public.quotations add column if not exists follow_ups int not null default 0;
alter table public.quotations add column if not exists decline_reason text;
alter table public.quotations add column if not exists public_token text;
alter table public.quotations add column if not exists accepted_online_at timestamptz;
alter table public.quotations add column if not exists job_id bigint references public.jobs(id);
do $$ begin
  alter table public.quotations add constraint quotations_discount_check check (discount >= 0);
exception when duplicate_object then null; end $$;
create unique index if not exists quotations_public_token_idx on public.quotations (public_token) where public_token is not null;
update public.quotations set valid_until = (created_at at time zone 'Africa/Nairobi')::date + 14 where valid_until is null;

alter table public.quotation_items add column if not exists kind text not null default 'product';
alter table public.quotation_items add column if not exists list_price numeric(12,2);
do $$ begin
  alter table public.quotation_items add constraint quotation_items_kind_check check (kind in ('product', 'custom'));
exception when duplicate_object then null; end $$;

-- What the customer sees through the quote link (no costs, no internal notes beyond the quote's own).
create or replace function public.quote_public(p_token text)
returns json language plpgsql stable security definer set search_path = public, pg_temp as $$
declare q quotations%rowtype;
begin
  if p_token is null or length(p_token) < 24 then raise exception 'NOT_FOUND'; end if;
  select * into q from quotations where public_token = p_token;
  if not found then raise exception 'NOT_FOUND'; end if;
  return json_build_object(
    'number', q.quote_number, 'date', (q.created_at at time zone 'Africa/Nairobi')::date, 'valid_until', q.valid_until,
    'customer', split_part(btrim(q.customer_name), ' ', 1), 'notes', q.notes, 'discount', q.discount, 'total', q.total_amount,
    'status', case when q.order_id is not null or q.job_id is not null then 'done' when q.status = 'declined' then 'declined'
                   when q.valid_until < (now() at time zone 'Africa/Nairobi')::date then 'expired' else 'open' end,
    'accepted_online', q.accepted_online_at is not null,
    'items', (select coalesce(json_agg(json_build_object('name', product_name, 'quantity', quantity, 'unit_price', unit_price,
               'line_total', line_total, 'kind', kind) order by id), '[]'::json) from quotation_items where quotation_id = q.id),
    'branch', (select name from branches where id = q.branch_id),
    'shop', json_build_object('name', 'Baraka West Mini Hardware', 'phone', '0723 068 125', 'whatsapp', '254723068125'));
end;
$$;

create or replace function public.quote_accept(p_token text)
returns json language plpgsql security definer set search_path = public, pg_temp as $$
declare q quotations%rowtype;
begin
  if p_token is null or length(p_token) < 24 then raise exception 'NOT_FOUND'; end if;
  select * into q from quotations where public_token = p_token for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if q.order_id is not null or q.job_id is not null or q.status = 'declined' then raise exception 'CLOSED'; end if;
  if q.valid_until < (now() at time zone 'Africa/Nairobi')::date then raise exception 'EXPIRED'; end if;
  update quotations set accepted_online_at = coalesce(accepted_online_at, now()), updated_at = now() where id = q.id;
  return json_build_object('ok', true);
end;
$$;

-- ══════════ Clearance sales (slow stock) ══════════
alter table public.products add column if not exists regular_price numeric(12,2);
alter table public.products add column if not exists sale_until date;
grant select (regular_price, sale_until) on public.products to anon;

-- Products in stock that have not sold for p_days (and are not brand new).
create or replace function public.slow_stock(p_days int, p_branch_id bigint default null)
returns table(id bigint, name text, unit text, category text, stock numeric, cost_price numeric, price numeric,
              regular_price numeric, sale_until date, stock_value numeric, last_sold timestamptz)
language sql stable set search_path = public, pg_temp as $$
  with st as (select product_id, sum(quantity) qty from branch_stock where p_branch_id is null or branch_id = p_branch_id group by product_id),
  sold as (select oi.product_id, max(o.created_at) last_at from order_items oi join orders o on o.id = oi.order_id
           where o.order_status <> 'cancelled' group by oi.product_id)
  select p.id, p.name, p.unit, p.category, st.qty, p.cost_price, p.price, p.regular_price, p.sale_until,
         round(st.qty * p.cost_price, 2), sold.last_at
  from products p join st on st.product_id = p.id left join sold on sold.product_id = p.id
  where p.is_active and st.qty > 0 and p.created_at < now() - make_interval(days => greatest(p_days, 1))
    and (sold.last_at is null or sold.last_at < now() - make_interval(days => greatest(p_days, 1)))
  order by st.qty * p.cost_price desc limit 100;
$$;

-- Clearance prices end by themselves: the normal price comes back the day after sale_until.
create or replace function public.end_expired_sales()
returns int language plpgsql set search_path = public, pg_temp as $$
declare n int;
begin
  update products set price = regular_price, regular_price = null, sale_until = null, updated_at = now()
  where regular_price is not null and sale_until is not null and sale_until < (now() at time zone 'Africa/Nairobi')::date;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ══════════ Customer messages: opt-out ══════════
alter table public.customers add column if not exists no_marketing boolean not null default false;

-- ══════════ Regular bills ══════════
create table if not exists public.bills (
  id bigserial primary key,
  name text not null,
  amount numeric(12,2) not null check (amount > 0),
  category text not null,
  every text not null check (every in ('week', 'month', 'quarter', 'year')),
  next_due date not null,
  method text not null default 'cash' check (method in ('cash', 'mpesa', 'bank')),
  branch_id bigint references public.branches(id),
  is_active boolean not null default true,
  last_paid_at timestamptz,
  created_by bigint,
  created_at timestamptz not null default now()
);

-- ══════════ Job photos (before / after) — private; shown through short-lived links ══════════
create table if not exists public.job_photos (
  id bigserial primary key,
  job_id bigint not null references public.jobs(id) on delete cascade,
  kind text not null check (kind in ('before', 'after')),
  storage_path text not null,
  published boolean not null default false,
  created_by bigint,
  created_at timestamptz not null default now()
);
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-photos', 'job-photos', false, 3000000, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- ══════════ Website settings ══════════
alter table public.site_settings add column if not exists notice text;
alter table public.site_settings add column if not exists notice_until date;
alter table public.site_settings add column if not exists google_review_url text;
alter table public.site_settings add column if not exists featured jsonb not null default '[]'::jsonb;
alter table public.site_settings add column if not exists branch_info jsonb not null default '{}'::jsonb;

create or replace function public.site_info()
returns json language sql stable security definer set search_path = public, pg_temp as $$
  select json_build_object(
    'deal', (select json_build_object('title', s.deal_title, 'text', s.deal_text, 'until', s.deal_until,
                     'product_id', p.id, 'product_name', p.name, 'price', p.price, 'unit', p.unit)
             from site_settings s left join products p on p.id = s.deal_product_id and p.is_active
             where s.id = 1 and nullif(btrim(s.deal_title), '') is not null
               and (s.deal_until is null or s.deal_until >= (now() at time zone 'Africa/Nairobi')::date)),
    'notice', (select notice from site_settings where id = 1 and nullif(btrim(notice), '') is not null
                 and (notice_until is null or notice_until >= (now() at time zone 'Africa/Nairobi')::date)),
    'google_review_url', (select google_review_url from site_settings where id = 1),
    'branches', (select branch_info from site_settings where id = 1),
    'featured', (select coalesce(json_agg(f.id order by f.ord), '[]'::json) from site_settings s,
                   jsonb_array_elements_text(s.featured) with ordinality f(id, ord) where s.id = 1),
    'labour', (select labour from site_settings where id = 1),
    'gallery', (select coalesce(json_agg(json_build_object('url', image_url, 'caption', caption) order by sort, created_at desc), '[]'::json)
                from (select * from gallery where is_published order by sort, created_at desc limit 24) g),
    'reviews', (select coalesce(json_agg(json_build_object('name', name, 'rating', rating, 'comment', comment,
                    'date', (created_at at time zone 'Africa/Nairobi')::date) order by created_at desc), '[]'::json)
                from (select * from reviews where is_approved order by created_at desc limit 12) r),
    'rating', (select json_build_object('average', round(avg(rating)::numeric, 1), 'count', count(*))
               from reviews where is_approved)
  );
$$;

-- ══════════ Lock down ══════════
alter table public.bills enable row level security;
alter table public.job_photos enable row level security;
revoke all on public.bills, public.job_photos from anon, authenticated;
revoke all on function public.quote_public(text), public.quote_accept(text), public.slow_stock(int, bigint), public.end_expired_sales()
  from public, anon, authenticated;
grant execute on function public.quote_public(text), public.quote_accept(text) to anon, authenticated, service_role;
grant execute on function public.slow_stock(int, bigint), public.end_expired_sales() to service_role;
grant execute on function public.site_info() to anon, authenticated, service_role;

-- ══════════ A deposit can pay towards a job (applied as migration "deposit_to_job") ══════════
alter table public.customer_deposits add column if not exists job_id bigint references public.jobs(id);
create or replace function public.deposit_to_job(p_customer_id bigint, p_job_id bigint, p_amount numeric, p_by bigint)
returns json language plpgsql set search_path = public, pg_temp as $$
declare v_amount numeric(12,2) := round(p_amount, 2); v_have numeric; v_job jobs%rowtype;
begin
  if v_amount is null or v_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  perform 1 from customers where id = p_customer_id for update;
  if not found then raise exception 'CUSTOMER_NOT_FOUND'; end if;
  select * into v_job from jobs where id = p_job_id;
  if not found then raise exception 'JOB_NOT_FOUND'; end if;
  v_have := deposit_balance(p_customer_id);
  if v_amount > v_have then raise exception 'NOT_ENOUGH_DEPOSIT:%', v_have; end if;
  perform job_payment(p_job_id, v_amount, 'deposit', 'Paid from deposit', p_by, v_job.branch_id);
  insert into customer_deposits (customer_id, kind, amount, method, job_id, branch_id, recorded_by, note)
  values (p_customer_id, 'used', v_amount, 'deposit', p_job_id, v_job.branch_id, p_by, 'JOB-' || p_job_id);
  return json_build_object('used', v_amount, 'balance', deposit_balance(p_customer_id));
end;
$$;
revoke all on function public.deposit_to_job(bigint, bigint, numeric, bigint) from public, anon, authenticated;
grant execute on function public.deposit_to_job(bigint, bigint, numeric, bigint) to service_role;
-- money_in(): job payments made from a deposit are no longer counted twice
-- (same body as in 20261127000000_admin_pack.sql plus: jp.method <> 'deposit').

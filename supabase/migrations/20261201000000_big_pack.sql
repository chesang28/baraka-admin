-- Big pack: M-Pesa prompts (Daraja), online deposits, eTIMS-ready invoices, fabric colours, furniture designs,
-- job profit, labels (no DB), referrals, institutions & LPOs, reminders (no DB), staff performance,
-- monthly report (no DB), reorder by supplier.

-- Institutions (schools, hotels, churches) and LPO numbers on their invoices.
alter table public.customers drop constraint if exists customers_customer_type_check;
alter table public.customers add constraint customers_customer_type_check check (customer_type = any (array['retail','trade','institution']));
alter table public.orders add column if not exists lpo_number text;

-- Referral codes: each customer can share a code; a sale with the code rewards both.
alter table public.customers add column if not exists referral_code text;
alter table public.customers add column if not exists referred_by bigint references public.customers(id);
create unique index if not exists customers_referral_code_key on public.customers (upper(referral_code)) where referral_code is not null;
alter table public.orders add column if not exists referral_code text;
alter table public.site_settings add column if not exists referral jsonb not null default '{"enabled": false, "amount": 200}'::jsonb;
alter table public.site_settings add column if not exists commission jsonb not null default '{"percent": 0}'::jsonb;
alter table public.site_settings add column if not exists etims jsonb not null default '{}'::jsonb;

-- eTIMS: each invoice can be sent to KRA once the shop is registered.
alter table public.orders add column if not exists etims_status text;
alter table public.orders add column if not exists etims_ref text;

-- Job profit: labour paid for a job (materials already come from job_materials).
alter table public.jobs add column if not exists labour_cost numeric(12,2) not null default 0;
alter table public.jobs add column if not exists design_id bigint;

-- M-Pesa prompts sent to customers' phones and their results.
create table if not exists public.mpesa_payments (
  id bigserial primary key,
  checkout_id text unique,
  merchant_id text,
  purpose text not null check (purpose in ('till', 'reserve', 'quote', 'job')),
  ref_id bigint,
  phone text not null,
  amount numeric(12,2) not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  receipt text,
  result text,
  branch_id bigint,
  created_by bigint,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
alter table public.mpesa_payments enable row level security;
revoke all on public.mpesa_payments from anon, authenticated;
alter table public.web_orders add column if not exists deposit_paid numeric(12,2) not null default 0;

-- Fabric colours (photo per colour) and made-to-order furniture designs, shown on the website.
create table if not exists public.product_colours (
  id bigserial primary key,
  product_id bigint not null references public.products(id) on delete cascade,
  name text not null,
  image_url text,
  storage_path text,
  in_stock boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.product_colours enable row level security;
revoke all on public.product_colours from anon, authenticated;
create table if not exists public.designs (
  id bigserial primary key,
  name text not null,
  description text,
  sizes text,
  from_price numeric(12,2),
  image_url text,
  storage_path text,
  is_published boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.designs enable row level security;
revoke all on public.designs from anon, authenticated;

-- Referral and return money moved into a deposit is not new cash in the drawer.
create or replace function public.money_in(p_from date, p_to date, p_branch_id bigint default null)
returns table(method text, amount numeric) language sql stable set search_path = public, pg_temp as $$
  select coalesce(m, 'unrecorded'), sum(a) from (
    select op.method as m, op.amount as a from order_payments op
      where coalesce(op.method, '') <> 'deposit'
        and ke_date(op.paid_at) between p_from and p_to and (p_branch_id is null or op.branch_id = p_branch_id)
    union all
    select cp.method, cp.amount from credit_payments cp
      where ke_date(cp.paid_at) between p_from and p_to and (p_branch_id is null or cp.branch_id = p_branch_id)
    union all
    select s.payment_method, s.total_amount from sales s
      where s.payment_method in ('cash', 'mpesa') and ke_date(s.sold_at) between p_from and p_to
        and (p_branch_id is null or p_branch_id = main_branch_id())
    union all
    select r.method, -r.amount from order_refunds r
      where coalesce(r.method, '') <> 'deposit'
        and ke_date(r.refunded_at) between p_from and p_to and (p_branch_id is null or r.branch_id = p_branch_id)
    union all
    select jp.method, jp.amount from job_payments jp
      where coalesce(jp.method, '') <> 'deposit'
        and ke_date(jp.paid_at) between p_from and p_to and (p_branch_id is null or jp.branch_id = p_branch_id)
    union all
    select lp.method, case when lp.kind = 'refund' then -lp.amount else lp.amount end from layaway_payments lp
      where ke_date(lp.paid_at) between p_from and p_to and (p_branch_id is null or lp.branch_id = p_branch_id)
    union all
    select d.method, case when d.kind = 'refund' then -d.amount else d.amount end from customer_deposits d
      where d.kind in ('in', 'refund') and coalesce(d.method, '') not in ('points', 'return', 'referral') and ke_date(d.created_at) between p_from and p_to
        and (p_branch_id is null or d.branch_id = p_branch_id)
  ) x group by 1;
$$;

-- Referral reward after a sale with a code: both get deposit credit once per new customer.
create or replace function public.award_referral(p_order_id bigint, p_code text, p_amount numeric, p_by bigint)
returns json language plpgsql set search_path = public, pg_temp as $$
declare v_order orders%rowtype; v_ref customers%rowtype; v_buyer customers%rowtype;
begin
  if coalesce(p_amount, 0) <= 0 then return json_build_object('awarded', false, 'reason', 'off'); end if;
  select * into v_order from orders where id = p_order_id;
  select * into v_ref from customers where upper(referral_code) = upper(btrim(p_code));
  if not found then return json_build_object('awarded', false, 'reason', 'NO_CODE'); end if;
  if v_order.customer_id = v_ref.id then return json_build_object('awarded', false, 'reason', 'OWN_CODE'); end if;
  if v_order.customer_id is not null then
    select * into v_buyer from customers where id = v_order.customer_id for update;
    if v_buyer.referred_by is not null then return json_build_object('awarded', false, 'reason', 'ALREADY'); end if;
    if v_buyer.created_at < now() - interval '30 days' and exists (select 1 from orders where customer_id = v_buyer.id and id <> p_order_id and order_status <> 'cancelled')
      then return json_build_object('awarded', false, 'reason', 'NOT_NEW'); end if;
    update customers set referred_by = v_ref.id where id = v_buyer.id;
    insert into customer_deposits (customer_id, kind, amount, method, order_id, branch_id, recorded_by, note)
    values (v_buyer.id, 'in', p_amount, 'referral', p_order_id, v_order.branch_id, p_by, 'Welcome reward (code ' || upper(v_ref.referral_code) || ')');
  end if;
  update orders set referral_code = upper(v_ref.referral_code) where id = p_order_id;
  insert into customer_deposits (customer_id, kind, amount, method, order_id, branch_id, recorded_by, note)
  values (v_ref.id, 'in', p_amount, 'referral', p_order_id, v_order.branch_id, p_by, 'Thank you for bringing ' || coalesce(v_order.customer_name, 'a friend'));
  return json_build_object('awarded', true, 'referrer', v_ref.name, 'amount', p_amount, 'buyer', v_order.customer_id is not null);
end;
$$;
revoke execute on function public.award_referral(bigint, text, numeric, bigint) from public, anon, authenticated;

-- Profit per workshop job: price, materials at cost, labour.
create or replace function public.job_profit(p_from date, p_to date)
returns table(job_id bigint, title text, customer_name text, status text, created date, price numeric, paid numeric,
              materials numeric, labour numeric, profit numeric, margin_pct numeric)
language sql stable set search_path = public, pg_temp as $$
  select j.id, j.title, j.customer_name, j.status, ke_date(j.created_at), j.quoted_amount, j.amount_paid,
         coalesce(m.cost, 0), j.labour_cost, j.quoted_amount - coalesce(m.cost, 0) - j.labour_cost,
         case when j.quoted_amount > 0 then round(100 * (j.quoted_amount - coalesce(m.cost, 0) - j.labour_cost) / j.quoted_amount, 1) else 0 end
  from jobs j
  left join (select job_id, sum(quantity * unit_cost) cost from job_materials group by job_id) m on m.job_id = j.id
  where j.status <> 'cancelled' and ke_date(j.created_at) between p_from and p_to
  order by j.created_at desc;
$$;
revoke execute on function public.job_profit(date, date) from public, anon, authenticated;

-- Staff performance: sales, discounts given and returns taken, per person.
create or replace function public.staff_performance(p_from date, p_to date)
returns table(admin_id bigint, name text, role text, sales numeric, transactions bigint, discounts numeric, returns numeric, jobs_done bigint)
language sql stable set search_path = public, pg_temp as $$
  select a.id, coalesce(a.full_name, a.username), a.role,
    coalesce((select sum(o.total_amount) from orders o where o.created_by = a.id and o.order_status <> 'cancelled' and not o.is_opening_balance and ke_date(o.created_at) between p_from and p_to), 0),
    (select count(*) from orders o where o.created_by = a.id and o.order_status <> 'cancelled' and not o.is_opening_balance and ke_date(o.created_at) between p_from and p_to),
    coalesce((select sum((l.details->>'discount')::numeric) from activity_log l where l.admin_id = a.id and l.action = 'discount_given' and ke_date(l.at) between p_from and p_to), 0),
    coalesce((select sum(r.amount) from sale_returns r where r.recorded_by = a.id and ke_date(r.created_at) between p_from and p_to), 0),
    (select count(*) from jobs j where j.created_by = a.id and j.status = 'collected' and ke_date(j.collected_at) between p_from and p_to)
  from admins a where a.is_active order by 4 desc;
$$;
revoke execute on function public.staff_performance(date, date) from public, anon, authenticated;

-- What to reorder, grouped by the supplier it was last bought from.
create or replace function public.reorder_by_supplier(p_branch_id bigint default null)
returns table(product_id bigint, name text, unit text, stock numeric, suggested_qty numeric, days_left numeric,
              supplier_id bigint, supplier_name text, supplier_phone text, last_cost numeric)
language sql stable set search_path = public, pg_temp as $$
  select r.product_id, r.name, r.unit, r.stock, r.suggested_qty, r.days_left, s.id, s.name, s.phone, lp.unit_cost
  from reorder_suggestions(30, 30, p_branch_id) r
  left join lateral (select pu.supplier_id, pi.unit_cost from purchase_items pi join purchases pu on pu.id = pi.purchase_id
                     where pi.product_id = r.product_id order by pu.purchased_on desc, pu.id desc limit 1) lp on true
  left join suppliers s on s.id = lp.supplier_id
  where r.suggested_qty > 0
  order by s.name nulls last, r.days_left;
$$;
revoke execute on function public.reorder_by_supplier(bigint) from public, anon, authenticated;

-- Website: colours per fabric and furniture designs.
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
    'notice_photos', (select coalesce((select json_agg(json_build_object('url', x->>'url', 'caption', x->>'caption'))
                        from jsonb_array_elements(notice_photos) x), '[]'::json)
                      from site_settings where id = 1 and nullif(btrim(notice), '') is not null
                        and (notice_until is null or notice_until >= (now() at time zone 'Africa/Nairobi')::date)),
    'google_review_url', (select google_review_url from site_settings where id = 1),
    'branches', (select branch_info from site_settings where id = 1),
    'payment', (select payment from site_settings where id = 1),
    'delivery', (select delivery from site_settings where id = 1),
    'featured', (select coalesce(json_agg(f.id order by f.ord), '[]'::json) from site_settings s,
                   jsonb_array_elements_text(s.featured) with ordinality f(id, ord) where s.id = 1),
    'labour', (select labour from site_settings where id = 1),
    'metres', (select metres from site_settings where id = 1),
    'colours', (select coalesce(json_agg(json_build_object('product_id', c.product_id, 'name', c.name, 'url', c.image_url, 'in_stock', c.in_stock)
                   order by c.product_id, c.sort, c.id), '[]'::json)
                from (select c.* from product_colours c join products p on p.id = c.product_id and p.is_active limit 500) c),
    'designs', (select coalesce(json_agg(json_build_object('id', d.id, 'name', d.name, 'description', d.description, 'sizes', d.sizes,
                   'from_price', d.from_price, 'url', d.image_url) order by d.sort, d.id), '[]'::json)
                from designs d where d.is_published),
    'gallery', (select coalesce(json_agg(json_build_object('url', image_url, 'caption', caption) order by sort, created_at desc), '[]'::json)
                from (select * from gallery where is_published order by sort, created_at desc limit 24) g),
    'reviews', (select coalesce(json_agg(json_build_object('name', name, 'rating', rating, 'comment', comment,
                    'date', (created_at at time zone 'Africa/Nairobi')::date) order by created_at desc), '[]'::json)
                from (select * from reviews where is_approved order by created_at desc limit 12) r),
    'rating', (select json_build_object('average', round(avg(rating)::numeric, 1), 'count', count(*))
               from reviews where is_approved)
  );
$$;
grant execute on function public.site_info() to anon, authenticated, service_role;

-- Admin pack: customer deposits, activity log, stock take, offcuts, roll lengths,
-- monthly targets, worker log, supplier orders, M-Pesa check data and backups.

-- ══════════ Customer deposits (money left with the shop before a quotation/sale) ══════════
create table if not exists public.customer_deposits (
  id bigserial primary key,
  customer_id bigint not null references public.customers(id),
  kind text not null check (kind in ('in', 'used', 'refund')),
  amount numeric(12,2) not null check (amount > 0),
  method text,                       -- cash/mpesa/bank for in and refund; 'deposit' for used
  order_id bigint references public.orders(id),
  quotation_id bigint references public.quotations(id),
  note text,
  branch_id bigint references public.branches(id),
  recorded_by bigint,
  created_at timestamptz not null default now()
);
create index if not exists customer_deposits_customer_idx on public.customer_deposits (customer_id);

-- Money held = received − used on sales that still stand − refunded. Cancelling a sale paid
-- from a deposit therefore puts the money back on the deposit by itself.
create or replace function public.deposit_balance(p_customer_id bigint)
returns numeric language sql stable set search_path = public, pg_temp as $$
  select coalesce(sum(case d.kind when 'in' then d.amount else -d.amount end), 0)
  from customer_deposits d left join orders o on o.id = d.order_id
  where d.customer_id = p_customer_id and not (d.kind = 'used' and o.order_status = 'cancelled');
$$;

create or replace function public.deposit_balances()
returns table(customer_id bigint, name text, phone text, balance numeric, last_at timestamptz)
language sql stable set search_path = public, pg_temp as $$
  select c.id, c.name, c.phone, deposit_balance(c.id), max(d.created_at)
  from customers c join customer_deposits d on d.customer_id = c.id
  group by c.id having deposit_balance(c.id) > 0 order by max(d.created_at) desc;
$$;

create or replace function public.deposit_add(p_customer_id bigint, p_amount numeric, p_method text, p_note text,
  p_by bigint, p_branch_id bigint default null, p_quotation_id bigint default null)
returns json language plpgsql set search_path = public, pg_temp as $$
declare v_id bigint; v_amount numeric(12,2) := round(p_amount, 2);
begin
  if v_amount is null or v_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  if p_method not in ('cash', 'mpesa', 'bank') then raise exception 'INVALID_METHOD'; end if;
  if not exists (select 1 from customers where id = p_customer_id) then raise exception 'CUSTOMER_NOT_FOUND'; end if;
  if p_quotation_id is not null and not exists (select 1 from quotations where id = p_quotation_id) then raise exception 'QUOTATION_NOT_FOUND'; end if;
  insert into customer_deposits (customer_id, kind, amount, method, quotation_id, note, branch_id, recorded_by)
  values (p_customer_id, 'in', v_amount, p_method, p_quotation_id, nullif(left(btrim(coalesce(p_note, '')), 300), ''),
          coalesce(p_branch_id, main_branch_id()), p_by)
  returning id into v_id;
  return json_build_object('id', v_id, 'receipt', 'DEP-' || v_id, 'balance', deposit_balance(p_customer_id));
end;
$$;

create or replace function public.deposit_use(p_customer_id bigint, p_order_id bigint, p_amount numeric, p_by bigint)
returns json language plpgsql set search_path = public, pg_temp as $$
declare v_order orders%rowtype; v_amount numeric(12,2) := round(p_amount, 2); v_have numeric;
begin
  if v_amount is null or v_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  perform 1 from customers where id = p_customer_id for update;
  if not found then raise exception 'CUSTOMER_NOT_FOUND'; end if;
  select * into v_order from orders where id = p_order_id;
  if not found or v_order.customer_id is distinct from p_customer_id then raise exception 'ORDER_NOT_FOUND'; end if;
  v_have := deposit_balance(p_customer_id);
  if v_amount > v_have then raise exception 'NOT_ENOUGH_DEPOSIT:%', v_have; end if;
  perform record_order_payment(p_order_id, v_amount, 'Paid from deposit', p_by, 'deposit', v_order.branch_id);
  insert into customer_deposits (customer_id, kind, amount, method, order_id, branch_id, recorded_by)
  values (p_customer_id, 'used', v_amount, 'deposit', p_order_id, v_order.branch_id, p_by);
  return json_build_object('used', v_amount, 'balance', deposit_balance(p_customer_id));
end;
$$;

create or replace function public.deposit_refund(p_customer_id bigint, p_amount numeric, p_method text, p_note text,
  p_by bigint, p_branch_id bigint default null)
returns json language plpgsql set search_path = public, pg_temp as $$
declare v_amount numeric(12,2) := round(p_amount, 2); v_have numeric;
begin
  if v_amount is null or v_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  if p_method not in ('cash', 'mpesa', 'bank') then raise exception 'INVALID_METHOD'; end if;
  perform 1 from customers where id = p_customer_id for update;
  if not found then raise exception 'CUSTOMER_NOT_FOUND'; end if;
  v_have := deposit_balance(p_customer_id);
  if v_amount > v_have then raise exception 'NOT_ENOUGH_DEPOSIT:%', v_have; end if;
  insert into customer_deposits (customer_id, kind, amount, method, note, branch_id, recorded_by)
  values (p_customer_id, 'refund', v_amount, p_method, nullif(left(btrim(coalesce(p_note, '')), 300), ''),
          coalesce(p_branch_id, main_branch_id()), p_by);
  return json_build_object('refunded', v_amount, 'balance', deposit_balance(p_customer_id));
end;
$$;

-- Deposits received count as money in the day they come in; paying a sale from a deposit does not
-- (that money was already counted), and neither does a cancelled sale's deposit part.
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
      where ke_date(jp.paid_at) between p_from and p_to and (p_branch_id is null or jp.branch_id = p_branch_id)
    union all
    select lp.method, case when lp.kind = 'refund' then -lp.amount else lp.amount end from layaway_payments lp
      where ke_date(lp.paid_at) between p_from and p_to and (p_branch_id is null or lp.branch_id = p_branch_id)
    union all
    select d.method, case when d.kind = 'refund' then -d.amount else d.amount end from customer_deposits d
      where d.kind in ('in', 'refund') and ke_date(d.created_at) between p_from and p_to
        and (p_branch_id is null or d.branch_id = p_branch_id)
  ) x group by 1;
$$;

-- ══════════ Activity log (who changed what) ══════════
create table if not exists public.activity_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  admin_id bigint,
  admin_name text,
  action text not null,
  entity text,
  entity_id text,
  details jsonb,
  branch_id bigint
);
create index if not exists activity_log_at_idx on public.activity_log (at desc);

-- ══════════ Stock take ══════════
create table if not exists public.stock_counts (
  id bigserial primary key,
  branch_id bigint not null references public.branches(id),
  category text,
  status text not null default 'open' check (status in ('open', 'applied', 'cancelled')),
  note text,
  started_by bigint,
  started_at timestamptz not null default now(),
  applied_by bigint,
  applied_at timestamptz
);
create table if not exists public.stock_count_lines (
  count_id bigint not null references public.stock_counts(id) on delete cascade,
  product_id bigint not null references public.products(id),
  expected numeric(12,2) not null,
  counted numeric(12,2),
  unit_cost numeric(12,2) not null default 0,
  primary key (count_id, product_id)
);

create or replace function public.stock_count_start(p_branch_id bigint, p_category text, p_by bigint)
returns json language plpgsql set search_path = public, pg_temp as $$
declare v_id bigint; v_branch bigint := coalesce(p_branch_id, main_branch_id());
begin
  if not exists (select 1 from branches where id = v_branch and is_active) then raise exception 'BRANCH_NOT_FOUND'; end if;
  if exists (select 1 from stock_counts where branch_id = v_branch and status = 'open') then raise exception 'COUNT_OPEN'; end if;
  insert into stock_counts (branch_id, category, started_by) values (v_branch, nullif(p_category, ''), p_by) returning id into v_id;
  insert into stock_count_lines (count_id, product_id, expected, unit_cost)
  select v_id, p.id, coalesce(bs.quantity, 0), p.cost_price from products p
    left join branch_stock bs on bs.product_id = p.id and bs.branch_id = v_branch
  where p.is_active and (nullif(p_category, '') is null or p.category = p_category);
  return json_build_object('id', v_id, 'lines', (select count(*) from stock_count_lines where count_id = v_id));
end;
$$;

-- Applies the difference found (counted − expected) to today's stock, so sales made while
-- counting are not lost.
create or replace function public.stock_count_apply(p_count_id bigint, p_by bigint)
returns json language plpgsql set search_path = public, pg_temp as $$
declare c stock_counts%rowtype; l record; v_now numeric; v_changed int := 0; v_value numeric := 0;
begin
  select * into c from stock_counts where id = p_count_id for update;
  if not found then raise exception 'COUNT_NOT_FOUND'; end if;
  if c.status <> 'open' then raise exception 'COUNT_CLOSED'; end if;
  for l in select * from stock_count_lines where count_id = p_count_id and counted is not null and counted <> expected loop
    select coalesce((select quantity from branch_stock where branch_id = c.branch_id and product_id = l.product_id), 0) into v_now;
    perform adjust_stock(l.product_id, greatest(0, v_now + (l.counted - l.expected)), 'stock_take', 'Stock take #' || c.id, p_by, c.branch_id);
    v_changed := v_changed + 1;
    v_value := v_value + (l.counted - l.expected) * l.unit_cost;
  end loop;
  update stock_counts set status = 'applied', applied_by = p_by, applied_at = now() where id = p_count_id;
  return json_build_object('changed', v_changed, 'value_difference', round(v_value, 2));
end;
$$;

-- ══════════ Offcuts (short pieces sold cheaper) and roll lengths ══════════
alter table public.products add column if not exists parent_product_id bigint references public.products(id);
alter table public.products add column if not exists offcut_length numeric(12,2);
grant select (parent_product_id, offcut_length) on public.products to anon;

alter table public.stock_movements drop constraint if exists stock_movements_reason_check;
alter table public.stock_movements add constraint stock_movements_reason_check check (reason in ('purchase', 'stock_take', 'damaged',
  'returned', 'correction', 'transfer_in', 'transfer_out', 'sale_cancelled', 'job_material', 'job_material_returned',
  'layaway_hold', 'layaway_released', 'offcut', 'offcut_made'));

-- Takes p_length (metres, sheets…) off the product at the branch and creates a one-piece
-- "Offcut" product with its own lower price. It then sells like any product (till, website).
create or replace function public.make_offcut(p_parent_id bigint, p_length numeric, p_price numeric, p_branch_id bigint, p_note text, p_by bigint)
returns json language plpgsql set search_path = public, pg_temp as $$
declare p products%rowtype; v_branch bigint := coalesce(p_branch_id, main_branch_id()); v_len numeric(12,2) := round(p_length, 2);
  v_after numeric; v_id bigint; v_unit text;
begin
  select * into p from products where id = p_parent_id and is_active;
  if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
  if p.parent_product_id is not null then raise exception 'ALREADY_OFFCUT'; end if;
  if v_len is null or v_len <= 0 then raise exception 'INVALID_QUANTITY'; end if;
  if p_price is null or p_price < 0 then raise exception 'INVALID_PRICE'; end if;
  begin
    v_after := branch_stock_change(v_branch, p.id, -v_len);
  exception when raise_exception then
    raise exception 'INSUFFICIENT_STOCK:%:%', p.name, coalesce((select quantity from branch_stock where branch_id = v_branch and product_id = p.id), 0);
  end;
  v_unit := case p.unit when 'metre' then ' m' when 'sheet' then ' sheet' when 'kg' then ' kg' else ' ' || p.unit end;
  insert into products (name, category, price, cost_price, stock_quantity, low_stock_threshold, description, is_active, unit, size,
                        parent_product_id, offcut_length)
  values (left('Offcut · ' || p.name || ' · ' || trim_scale(v_len)::text || v_unit, 150), p.category, round(p_price, 2),
          round(p.cost_price * v_len, 2), 0, 0, nullif(left(btrim(coalesce(p_note, '')), 300), ''), true, 'piece',
          trim_scale(v_len)::text || v_unit, p.id, v_len)
  returning id into v_id;
  perform branch_stock_change(v_branch, v_id, 1);
  insert into stock_movements (product_id, change, stock_after, reason, ref, note, recorded_by, branch_id)
  values (p.id, -v_len, v_after, 'offcut', 'P-' || v_id, 'Cut off as an offcut', p_by, v_branch),
         (v_id, 1, 1, 'offcut_made', 'P-' || p.id, null, p_by, v_branch);
  return json_build_object('id', v_id, 'name', (select name from products where id = v_id), 'parent_stock_after', v_after);
end;
$$;

create table if not exists public.rolls (
  id bigserial primary key,
  product_id bigint not null references public.products(id),
  branch_id bigint not null references public.branches(id),
  length numeric(12,2) not null check (length > 0),
  label text,
  added_by bigint,
  added_at timestamptz not null default now()
);

-- What is left on each roll: the oldest roll is cut first, so stock fills the newest rolls first.
create or replace function public.roll_status(p_branch_id bigint)
returns table(roll_id bigint, product_id bigint, product_name text, unit text, label text, length numeric, remaining numeric, added_at timestamptz, stock numeric)
language sql stable set search_path = public, pg_temp as $$
  with r as (
    select r.*, coalesce((select quantity from branch_stock where branch_id = r.branch_id and product_id = r.product_id), 0) stock,
      coalesce(sum(r.length) over (partition by r.product_id order by r.added_at desc, r.id desc rows between unbounded preceding and 1 preceding), 0) newer
    from rolls r where r.branch_id = coalesce(p_branch_id, main_branch_id()))
  select r.id, r.product_id, p.name, p.unit, r.label, r.length, greatest(0, least(r.length, r.stock - r.newer)), r.added_at, r.stock
  from r join products p on p.id = r.product_id order by p.name, r.added_at;
$$;

-- ══════════ Monthly target ══════════
create table if not exists public.targets (
  month date not null,               -- first day of the month
  branch_id bigint not null default 0, -- 0 = whole business
  sales_target numeric(14,2),
  profit_target numeric(14,2),
  updated_by bigint,
  primary key (month, branch_id)
);

-- ══════════ Worker log ══════════
create table if not exists public.workers (
  id bigserial primary key,
  name text not null,
  phone text,
  daily_rate numeric(12,2) not null default 0 check (daily_rate >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.worker_entries (
  id bigserial primary key,
  worker_id bigint not null references public.workers(id),
  kind text not null check (kind in ('work', 'advance', 'pay')),
  entry_date date not null,
  days numeric(6,2),
  amount numeric(12,2) not null check (amount >= 0),
  method text check (method in ('cash', 'mpesa', 'bank')),
  expense_id bigint references public.expenses(id),
  note text,
  recorded_by bigint,
  created_at timestamptz not null default now()
);

-- ══════════ Supplier orders ══════════
create table if not exists public.supplier_orders (
  id bigserial primary key,
  supplier_id bigint not null references public.suppliers(id),
  branch_id bigint references public.branches(id),
  items jsonb not null,
  status text not null default 'sent' check (status in ('sent', 'received', 'cancelled')),
  note text,
  purchase_id bigint references public.purchases(id),
  created_by bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ══════════ M-Pesa check: every M-Pesa payment the system knows about ══════════
create or replace function public.mpesa_recorded(p_from date, p_to date, p_branch_id bigint default null)
returns table(source text, ref text, amount numeric, at timestamptz, mpesa_ref text, who text)
language sql stable set search_path = public, pg_temp as $$
  select 'sale', o.order_number, op.amount, op.paid_at, o.mpesa_reference, o.customer_name
    from order_payments op join orders o on o.id = op.order_id
    where op.method = 'mpesa' and ke_date(op.paid_at) between p_from and p_to and (p_branch_id is null or op.branch_id = p_branch_id)
  union all
  select 'customer payment', 'CP-' || cp.id, cp.amount, cp.paid_at, null, c.name
    from credit_payments cp left join customers c on c.id = cp.customer_id
    where cp.method = 'mpesa' and ke_date(cp.paid_at) between p_from and p_to and (p_branch_id is null or cp.branch_id = p_branch_id)
  union all
  select 'job', 'JOB-' || jp.job_id, jp.amount, jp.paid_at, null, j.customer_name
    from job_payments jp join jobs j on j.id = jp.job_id
    where jp.method = 'mpesa' and ke_date(jp.paid_at) between p_from and p_to and (p_branch_id is null or jp.branch_id = p_branch_id)
  union all
  select 'lipa pole pole', 'LB-' || lp.layaway_id, lp.amount, lp.paid_at, null, l.customer_name
    from layaway_payments lp join layaways l on l.id = lp.layaway_id
    where lp.method = 'mpesa' and lp.kind <> 'refund' and ke_date(lp.paid_at) between p_from and p_to and (p_branch_id is null or lp.branch_id = p_branch_id)
  union all
  select 'deposit', 'DEP-' || d.id, d.amount, d.created_at, null, c.name
    from customer_deposits d join customers c on c.id = d.customer_id
    where d.kind = 'in' and d.method = 'mpesa' and ke_date(d.created_at) between p_from and p_to and (p_branch_id is null or d.branch_id = p_branch_id)
  order by 4;
$$;

-- ══════════ Nightly backup files (private) ══════════
insert into storage.buckets (id, name, public) values ('backups', 'backups', false) on conflict (id) do nothing;

-- ══════════ Lock everything down: only the server (service role) uses these ══════════
do $$ declare t text; begin
  foreach t in array array['customer_deposits', 'activity_log', 'stock_counts', 'stock_count_lines', 'rolls', 'targets',
                           'workers', 'worker_entries', 'supplier_orders'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on function public.deposit_balance(bigint), public.deposit_balances(), public.deposit_add(bigint, numeric, text, text, bigint, bigint, bigint),
  public.deposit_use(bigint, bigint, numeric, bigint), public.deposit_refund(bigint, numeric, text, text, bigint, bigint),
  public.money_in(date, date, bigint), public.stock_count_start(bigint, text, bigint), public.stock_count_apply(bigint, bigint),
  public.make_offcut(bigint, numeric, numeric, bigint, text, bigint), public.roll_status(bigint),
  public.mpesa_recorded(date, date, bigint) from public, anon, authenticated;
grant execute on function public.deposit_balance(bigint), public.deposit_balances(), public.deposit_add(bigint, numeric, text, text, bigint, bigint, bigint),
  public.deposit_use(bigint, bigint, numeric, bigint), public.deposit_refund(bigint, numeric, text, text, bigint, bigint),
  public.money_in(date, date, bigint), public.stock_count_start(bigint, text, bigint), public.stock_count_apply(bigint, bigint),
  public.make_offcut(bigint, numeric, numeric, bigint, text, bigint), public.roll_status(bigint),
  public.mpesa_recorded(date, date, bigint) to service_role;

-- Customers see money they have on deposit on their balance page.
do $$ declare d text; begin
  d := pg_get_functiondef('public.customer_portal'::regproc);
  if position('''deposit''' in d) = 0 then
    d := replace(d, '''shop'', json_build_object(', '''deposit'', deposit_balance(c.id),' || E'\n    ' || '''shop'', json_build_object(');
    execute d;
  end if;
end $$;

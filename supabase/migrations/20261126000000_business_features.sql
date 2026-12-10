-- Business features for a single branch: staff roles, units & decimal quantities,
-- trade prices, credit terms, expenses, suppliers & purchases, stock-take,
-- cash-up, reports. Applied to the live database on 2026-11-26.

-- ── Staff accounts ─────────────────────────────────────────────────────────
alter table public.admins drop constraint if exists admins_role_check;
alter table public.admins add constraint admins_role_check check (role in ('owner', 'manager', 'cashier'));
alter table public.admins
  add column if not exists full_name text,
  add column if not exists phone text,
  add column if not exists is_active boolean not null default true,
  add column if not exists token_version integer not null default 0,
  add column if not exists last_login_at timestamptz;

-- ── Products: units, decimal stock, trade price ────────────────────────────
-- The anon read policy references stock_quantity, so it is dropped and recreated
-- around the type change.
drop policy if exists "public can view active in-stock products" on public.products;
alter table public.products alter column stock_quantity type numeric(12,2);
alter table public.products alter column low_stock_threshold type numeric(12,2);
alter table public.products
  add column if not exists unit text not null default 'piece',
  add column if not exists trade_price numeric(12,2) check (trade_price is null or trade_price >= 0);
alter table public.products drop constraint if exists products_unit_check;
alter table public.products add constraint products_unit_check
  check (unit in ('piece', 'metre', 'kg', 'bag', 'roll', 'sheet', 'litre', 'pair', 'box', 'set', 'length'));
create policy "public can view active in-stock products" on public.products
  for select to anon using (is_active = true and stock_quantity > 0);
grant select (id, name, category, price, image_url, description, stock_quantity, size, unit)
  on public.products to anon;

alter table public.order_items alter column quantity type numeric(12,2);
alter table public.quotation_items alter column quantity type numeric(12,2);

-- ── Customers: retail vs trade, payment terms ─────────────────────────────
alter table public.customers
  add column if not exists customer_type text not null default 'retail',
  add column if not exists payment_terms_days integer not null default 30;
alter table public.customers drop constraint if exists customers_type_check;
alter table public.customers add constraint customers_type_check check (customer_type in ('retail', 'trade', 'institution'));
alter table public.customers drop constraint if exists customers_terms_check;
alter table public.customers add constraint customers_terms_check check (payment_terms_days between 0 and 365);

-- ── Orders: due date, quote link, payment method on each payment ──────────
alter table public.orders
  add column if not exists due_date date,
  add column if not exists quotation_id bigint references public.quotations(id);
alter table public.order_payments add column if not exists method text;
alter table public.credit_payments add column if not exists method text;
alter table public.quotations add column if not exists order_id bigint references public.orders(id);

-- ── New tables ─────────────────────────────────────────────────────────────
create table if not exists public.expenses (
  id bigint generated always as identity primary key,
  category text not null,
  amount numeric(12,2) not null check (amount > 0),
  paid_via text not null default 'cash' check (paid_via in ('cash', 'mpesa', 'bank')),
  note text,
  spent_on date not null default ((now() at time zone 'Africa/Nairobi')::date),
  recorded_by bigint references public.admins(id),
  created_at timestamptz not null default now()
);

create table if not exists public.suppliers (
  id bigint generated always as identity primary key,
  name text not null,
  phone text,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.purchases (
  id bigint generated always as identity primary key,
  supplier_id bigint references public.suppliers(id),
  invoice_ref text,
  total_amount numeric(12,2) not null default 0,
  amount_paid numeric(12,2) not null default 0,
  notes text,
  receipt_url text,
  purchased_on date not null default ((now() at time zone 'Africa/Nairobi')::date),
  recorded_by bigint references public.admins(id),
  created_at timestamptz not null default now()
);

create table if not exists public.purchase_items (
  id bigint generated always as identity primary key,
  purchase_id bigint not null references public.purchases(id) on delete cascade,
  product_id bigint not null references public.products(id),
  product_name text not null,
  quantity numeric(12,2) not null check (quantity > 0),
  unit_cost numeric(12,2) not null check (unit_cost >= 0),
  line_total numeric(12,2) not null
);

create table if not exists public.supplier_payments (
  id bigint generated always as identity primary key,
  supplier_id bigint not null references public.suppliers(id),
  purchase_id bigint references public.purchases(id),
  amount numeric(12,2) not null check (amount > 0),
  method text,
  note text,
  paid_at timestamptz not null default now(),
  recorded_by bigint references public.admins(id)
);

create table if not exists public.stock_movements (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.products(id),
  change numeric(12,2) not null,
  stock_after numeric(12,2) not null,
  reason text not null check (reason in ('purchase', 'stock_take', 'damaged', 'returned', 'correction')),
  ref text,
  note text,
  recorded_by bigint references public.admins(id),
  created_at timestamptz not null default now()
);

create table if not exists public.cash_counts (
  id bigint generated always as identity primary key,
  count_date date not null,
  expected_cash numeric(12,2) not null,
  counted_cash numeric(12,2) not null,
  expected_mpesa numeric(12,2) not null default 0,
  counted_mpesa numeric(12,2),
  difference numeric(12,2) not null,
  note text,
  counted_by bigint references public.admins(id),
  created_at timestamptz not null default now()
);

alter table public.expenses enable row level security;
alter table public.suppliers enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.supplier_payments enable row level security;
alter table public.stock_movements enable row level security;
alter table public.cash_counts enable row level security;

create index if not exists idx_expenses_spent_on on public.expenses(spent_on);
create index if not exists idx_purchases_supplier on public.purchases(supplier_id);
create index if not exists idx_purchase_items_purchase on public.purchase_items(purchase_id);
create index if not exists idx_supplier_payments_supplier on public.supplier_payments(supplier_id);
create index if not exists idx_stock_movements_product on public.stock_movements(product_id, created_at);
create index if not exists idx_orders_created on public.orders(created_at);
create index if not exists idx_order_payments_paid on public.order_payments(paid_at);

-- ── Helper: Kenya date of a timestamp ──────────────────────────────────────
create or replace function public.ke_date(ts timestamptz) returns date
language sql stable set search_path = public, pg_temp as $$
  select (ts at time zone 'Africa/Nairobi')::date;
$$;

-- ── create_order: decimals, trade prices, due dates, credit limits ────────
drop function if exists public.create_order(bigint, text, text, jsonb, text, text, numeric, text, bigint);
create or replace function public.create_order(
  p_customer_id bigint, p_customer_name text, p_customer_phone text, p_items jsonb,
  p_payment_method text, p_payment_status text, p_amount_paid numeric,
  p_mpesa_reference text, p_created_by bigint,
  p_due_date date default null, p_allow_over_limit boolean default false, p_quotation_id bigint default null)
returns json language plpgsql set search_path = public, pg_temp as $$
declare
  v_order_id bigint;
  v_order_number text;
  v_invoice_number text;
  v_item jsonb;
  v_product products%rowtype;
  v_customer customers%rowtype;
  v_trade boolean := false;
  v_price numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_qty numeric(12,2);
  v_balance numeric := 0;
  v_due date := p_due_date;
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'NO_ITEMS'; end if;

  if p_customer_id is not null then
    select * into v_customer from customers where id = p_customer_id;
    if not found then raise exception 'CUSTOMER_NOT_FOUND'; end if;
    v_trade := v_customer.customer_type = 'trade';
  end if;

  for v_item in
    select value from jsonb_array_elements(p_items) order by (value->>'product_id')::bigint
  loop
    v_qty := round((v_item->>'quantity')::numeric, 2);
    if v_qty is null or v_qty <= 0 then raise exception 'INVALID_QUANTITY'; end if;
    select * into v_product from products
      where id = (v_item->>'product_id')::bigint and is_active = true for update;
    if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
    if v_product.stock_quantity < v_qty then
      raise exception 'INSUFFICIENT_STOCK:%:%', v_product.name, v_product.stock_quantity;
    end if;
    v_price := case when v_trade and coalesce(v_product.trade_price, 0) > 0 then v_product.trade_price else v_product.price end;
    v_subtotal := v_subtotal + round(v_price * v_qty, 2);
  end loop;

  -- Unpaid sale to a customer: enforce the credit limit (0 = no limit) and set a due date
  if p_customer_id is not null and coalesce(p_payment_status, 'pending') <> 'paid' then
    select coalesce(balance, 0) into v_balance from customer_balances(p_customer_id);
    if coalesce(v_customer.credit_limit, 0) > 0
       and coalesce(v_balance, 0) + v_subtotal > v_customer.credit_limit
       and not coalesce(p_allow_over_limit, false) then
      raise exception 'CREDIT_LIMIT:%:%', coalesce(v_balance, 0), v_customer.credit_limit;
    end if;
    v_due := coalesce(v_due, ke_date(now()) + v_customer.payment_terms_days);
  end if;

  insert into orders (order_number, customer_id, customer_name, customer_phone, subtotal, total_amount,
                      amount_paid, payment_status, payment_method, mpesa_reference, invoice_number,
                      created_by, due_date, quotation_id)
  values ('PENDING', p_customer_id, p_customer_name, p_customer_phone, v_subtotal, v_subtotal,
          coalesce(p_amount_paid, 0), p_payment_status, p_payment_method, p_mpesa_reference, 'PENDING',
          p_created_by, v_due, p_quotation_id)
  returning id into v_order_id;

  v_order_number := '#' || (999 + v_order_id);
  v_invoice_number := 'INV-' || (999 + v_order_id) || '-' || upper(substr(md5(random()::text), 1, 4));
  update orders set order_number = v_order_number, invoice_number = v_invoice_number where id = v_order_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_qty := round((v_item->>'quantity')::numeric, 2);
    select * into v_product from products where id = (v_item->>'product_id')::bigint;
    v_price := case when v_trade and coalesce(v_product.trade_price, 0) > 0 then v_product.trade_price else v_product.price end;
    insert into order_items (order_id, product_id, product_name, quantity, unit_price, unit_cost, line_total)
    values (v_order_id, v_product.id, v_product.name, v_qty, v_price, v_product.cost_price, round(v_price * v_qty, 2));
    update products set stock_quantity = stock_quantity - v_qty, updated_at = now() where id = v_product.id;
  end loop;

  return json_build_object('order_id', v_order_id, 'order_number', v_order_number,
                           'invoice_number', v_invoice_number, 'total_amount', v_subtotal,
                           'due_date', v_due, 'trade_prices', v_trade);
end;
$$;

-- ── record_order_payment: remembers how it was paid ───────────────────────
drop function if exists public.record_order_payment(bigint, numeric, text, bigint);
create or replace function public.record_order_payment(
  p_order_id bigint, p_amount numeric, p_note text, p_recorded_by bigint, p_method text default null)
returns orders language plpgsql set search_path = public, pg_temp as $$
declare
  v_order orders%rowtype;
  v_remaining numeric;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  select * into v_order from orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  v_remaining := v_order.total_amount - v_order.amount_paid;
  if p_amount > v_remaining then raise exception 'OVERPAYMENT:%', v_remaining; end if;

  insert into order_payments (order_id, amount, note, recorded_by, method)
  values (p_order_id, p_amount, nullif(left(p_note, 500), ''), p_recorded_by,
          coalesce(nullif(p_method, ''), case when v_order.payment_method in ('cash', 'mpesa', 'bank') then v_order.payment_method end));

  update orders set
    amount_paid = amount_paid + p_amount,
    payment_status = case when amount_paid + p_amount >= total_amount then 'paid' else 'partial' end,
    updated_at = now()
  where id = p_order_id
  returning * into v_order;
  return v_order;
end;
$$;

-- ── top_products: decimal quantities ───────────────────────────────────────
drop function if exists public.top_products(integer, integer, text);
create or replace function public.top_products(p_days integer default 30, p_limit integer default 10, p_order_by text default 'revenue')
returns table (product_id bigint, product_name text, total_qty numeric, total_revenue numeric, total_profit numeric)
language plpgsql stable set search_path = public, pg_temp as $$
begin
  return query
  with combined as (
    select s.product_id, s.product_name, s.quantity::numeric as quantity, s.total_amount as revenue,
           (s.unit_price - s.unit_cost) * s.quantity as profit, s.sold_at as ts
    from sales s
    union all
    select oi.product_id, oi.product_name, oi.quantity, oi.line_total,
           (oi.unit_price - oi.unit_cost) * oi.quantity, o.created_at
    from order_items oi join orders o on o.id = oi.order_id
    where o.order_status <> 'cancelled'
  )
  select c.product_id, max(c.product_name), sum(c.quantity), sum(c.revenue), sum(c.profit)
  from combined c
  where ke_date(c.ts) > ke_date(now()) - least(greatest(coalesce(p_days, 30), 1), 3650)
  group by c.product_id
  order by case when p_order_by = 'quantity' then sum(c.quantity) else sum(c.revenue) end desc
  limit least(greatest(coalesce(p_limit, 10), 1), 100);
end;
$$;

-- ── Suppliers: receive stock (weighted-average cost) and pay ──────────────
create or replace function public.receive_purchase(
  p_supplier_id bigint, p_items jsonb, p_invoice_ref text, p_amount_paid numeric,
  p_notes text, p_receipt_url text, p_by bigint, p_method text default 'cash')
returns json language plpgsql set search_path = public, pg_temp as $$
declare
  v_purchase_id bigint;
  v_item jsonb;
  v_product products%rowtype;
  v_qty numeric(12,2);
  v_cost numeric(12,2);
  v_total numeric(12,2) := 0;
  v_new_stock numeric(12,2);
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'NO_ITEMS'; end if;
  if p_supplier_id is not null and not exists (select 1 from suppliers where id = p_supplier_id) then
    raise exception 'SUPPLIER_NOT_FOUND';
  end if;

  insert into purchases (supplier_id, invoice_ref, notes, receipt_url, recorded_by)
  values (p_supplier_id, nullif(left(p_invoice_ref, 80), ''), nullif(left(p_notes, 1000), ''), p_receipt_url, p_by)
  returning id into v_purchase_id;

  for v_item in
    select value from jsonb_array_elements(p_items) order by (value->>'product_id')::bigint
  loop
    v_qty := round((v_item->>'quantity')::numeric, 2);
    v_cost := round((v_item->>'unit_cost')::numeric, 2);
    if v_qty is null or v_qty <= 0 then raise exception 'INVALID_QUANTITY'; end if;
    if v_cost is null or v_cost < 0 then raise exception 'INVALID_COST'; end if;
    select * into v_product from products where id = (v_item->>'product_id')::bigint for update;
    if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;

    v_new_stock := v_product.stock_quantity + v_qty;
    -- Weighted-average cost keeps profit figures honest when buying prices change
    update products set
      stock_quantity = v_new_stock,
      cost_price = case when v_new_stock > 0
        then round((greatest(v_product.stock_quantity, 0) * v_product.cost_price + v_qty * v_cost) / v_new_stock, 2)
        else v_cost end,
      updated_at = now()
    where id = v_product.id;

    insert into purchase_items (purchase_id, product_id, product_name, quantity, unit_cost, line_total)
    values (v_purchase_id, v_product.id, v_product.name, v_qty, v_cost, round(v_qty * v_cost, 2));
    insert into stock_movements (product_id, change, stock_after, reason, ref, recorded_by)
    values (v_product.id, v_qty, v_new_stock, 'purchase', 'PUR-' || v_purchase_id, p_by);
    v_total := v_total + round(v_qty * v_cost, 2);
  end loop;

  update purchases set total_amount = v_total where id = v_purchase_id;

  if coalesce(p_amount_paid, 0) > 0 then
    if p_supplier_id is null then raise exception 'SUPPLIER_REQUIRED_FOR_PAYMENT'; end if;
    if p_amount_paid > v_total then raise exception 'OVERPAYMENT:%', v_total; end if;
    insert into supplier_payments (supplier_id, purchase_id, amount, method, note, recorded_by)
    values (p_supplier_id, v_purchase_id, p_amount_paid, p_method, 'Paid on delivery', p_by);
    update purchases set amount_paid = p_amount_paid where id = v_purchase_id;
  end if;

  return json_build_object('purchase_id', v_purchase_id, 'total_amount', v_total,
                           'amount_paid', coalesce(p_amount_paid, 0));
end;
$$;

create or replace function public.record_supplier_payment(
  p_supplier_id bigint, p_purchase_id bigint, p_amount numeric, p_note text, p_by bigint, p_method text default 'cash')
returns json language plpgsql set search_path = public, pg_temp as $$
declare
  v_purchase purchases%rowtype;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  if not exists (select 1 from suppliers where id = p_supplier_id) then raise exception 'SUPPLIER_NOT_FOUND'; end if;
  if p_purchase_id is not null then
    select * into v_purchase from purchases where id = p_purchase_id and supplier_id = p_supplier_id for update;
    if not found then raise exception 'PURCHASE_NOT_FOUND'; end if;
    if p_amount > v_purchase.total_amount - v_purchase.amount_paid then
      raise exception 'OVERPAYMENT:%', v_purchase.total_amount - v_purchase.amount_paid;
    end if;
    update purchases set amount_paid = amount_paid + p_amount where id = p_purchase_id;
  end if;
  insert into supplier_payments (supplier_id, purchase_id, amount, method, note, recorded_by)
  values (p_supplier_id, p_purchase_id, p_amount, p_method, nullif(left(p_note, 500), ''), p_by);
  return json_build_object('ok', true);
end;
$$;

create or replace function public.supplier_balances()
returns table (supplier_id bigint, total_purchased numeric, total_paid numeric, balance numeric, last_purchase date)
language sql stable set search_path = public, pg_temp as $$
  select s.id,
         coalesce((select sum(total_amount) from purchases p where p.supplier_id = s.id), 0),
         coalesce((select sum(amount) from supplier_payments sp where sp.supplier_id = s.id), 0),
         coalesce((select sum(total_amount) from purchases p where p.supplier_id = s.id), 0)
           - coalesce((select sum(amount) from supplier_payments sp where sp.supplier_id = s.id), 0),
         (select max(purchased_on) from purchases p where p.supplier_id = s.id)
  from suppliers s;
$$;

-- ── Stock-take / damage / corrections, with an audit trail ────────────────
create or replace function public.adjust_stock(
  p_product_id bigint, p_new_quantity numeric, p_reason text, p_note text, p_by bigint)
returns json language plpgsql set search_path = public, pg_temp as $$
declare
  v_product products%rowtype;
  v_new numeric(12,2) := round(p_new_quantity, 2);
begin
  if v_new is null or v_new < 0 then raise exception 'INVALID_QUANTITY'; end if;
  if p_reason not in ('stock_take', 'damaged', 'returned', 'correction') then raise exception 'INVALID_REASON'; end if;
  select * into v_product from products where id = p_product_id for update;
  if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
  update products set stock_quantity = v_new, updated_at = now() where id = p_product_id;
  insert into stock_movements (product_id, change, stock_after, reason, note, recorded_by)
  values (p_product_id, v_new - v_product.stock_quantity, v_new, p_reason, nullif(left(p_note, 500), ''), p_by);
  return json_build_object('product_id', p_product_id, 'old_quantity', v_product.stock_quantity,
                           'new_quantity', v_new, 'change', v_new - v_product.stock_quantity);
end;
$$;

-- ── Money in on a day, by method (for cash-up and the daily summary) ──────
create or replace function public.money_in(p_from date, p_to date)
returns table (method text, amount numeric)
language sql stable set search_path = public, pg_temp as $$
  select coalesce(m, 'unrecorded'), sum(a) from (
    select op.method as m, op.amount as a from order_payments op where ke_date(op.paid_at) between p_from and p_to
    union all
    select cp.method, cp.amount from credit_payments cp where ke_date(cp.paid_at) between p_from and p_to
    union all
    select s.payment_method, s.total_amount from sales s
      where s.payment_method in ('cash', 'mpesa') and ke_date(s.sold_at) between p_from and p_to
  ) x group by 1;
$$;

-- ── Profit & loss style report for any period ─────────────────────────────
create or replace function public.business_report(p_from date, p_to date)
returns json language plpgsql stable set search_path = public, pg_temp as $$
declare
  v_result json;
begin
  with lines as (
    select oi.product_id, oi.product_name, oi.quantity, oi.line_total as revenue,
           oi.unit_cost * oi.quantity as cost, o.id as order_id, o.payment_method
    from order_items oi join orders o on o.id = oi.order_id
    where o.order_status <> 'cancelled' and ke_date(o.created_at) between p_from and p_to
    union all
    select s.product_id, s.product_name, s.quantity, s.total_amount, s.unit_cost * s.quantity, -s.id, s.payment_method
    from sales s where ke_date(s.sold_at) between p_from and p_to
  ),
  totals as (
    select coalesce(sum(revenue), 0) as revenue, coalesce(sum(cost), 0) as cost,
           count(distinct order_id) as transactions from lines
  ),
  exp as (
    select coalesce(sum(amount), 0) as total from expenses where spent_on between p_from and p_to
  ),
  margins as (
    select product_id, max(product_name) as product_name, sum(quantity) as qty, sum(revenue) as revenue,
           sum(revenue - cost) as profit,
           case when sum(revenue) > 0 then round(100 * sum(revenue - cost) / sum(revenue), 1) else 0 end as margin_pct
    from lines group by product_id order by sum(revenue - cost) desc limit 50
  ),
  slow as (
    select p.id, p.name, p.stock_quantity, p.unit, round(p.stock_quantity * p.cost_price, 2) as stock_value
    from products p
    where p.is_active and p.stock_quantity > 0 and not exists (select 1 from lines l where l.product_id = p.id)
    order by p.stock_quantity * p.cost_price desc limit 20
  )
  select json_build_object(
    'from', p_from, 'to', p_to,
    'revenue', t.revenue,
    'cost_of_goods', t.cost,
    'gross_profit', t.revenue - t.cost,
    'expenses', e.total,
    'net_profit', t.revenue - t.cost - e.total,
    'transactions', t.transactions,
    'sales_by_method', (select coalesce(json_object_agg(payment_method, amt), '{}'::json)
                        from (select payment_method, sum(revenue) amt from lines group by 1) m),
    'money_in', (select coalesce(json_object_agg(method, amount), '{}'::json) from money_in(p_from, p_to)),
    'expenses_by_category', (select coalesce(json_object_agg(category, amt), '{}'::json)
                             from (select category, sum(amount) amt from expenses
                                   where spent_on between p_from and p_to group by 1) c),
    'product_margins', (select coalesce(json_agg(m), '[]'::json) from margins m),
    'slow_movers', (select coalesce(json_agg(s), '[]'::json) from slow s),
    'out_of_stock', (select count(*) from products where is_active and stock_quantity <= 0),
    'stock_value', (select coalesce(sum(stock_quantity * cost_price), 0) from products where is_active)
  ) into v_result
  from totals t, exp e;
  return v_result;
end;
$$;

-- ── Who owes money, how much, and how late ─────────────────────────────────
create or replace function public.debtors()
returns table (customer_id bigint, name text, phone text, customer_type text, credit_limit numeric,
               balance numeric, oldest_due date, days_overdue integer, unpaid_orders integer)
language sql stable set search_path = public, pg_temp as $$
  with b as (select * from customer_balances(null)),
  unpaid as (
    select o.customer_id, min(coalesce(o.due_date, ke_date(o.created_at) + 30)) as oldest_due, count(*) as n
    from orders o
    where o.customer_id is not null and o.order_status <> 'cancelled' and o.amount_paid < o.total_amount
    group by o.customer_id
  )
  select c.id, c.name, c.phone, c.customer_type, c.credit_limit, b.balance, u.oldest_due,
         greatest(0, ke_date(now()) - u.oldest_due)::integer, coalesce(u.n, 0)::integer
  from customers c
  join b on b.customer_id = c.id
  left join unpaid u on u.customer_id = c.id
  where b.balance > 0
  order by greatest(0, ke_date(now()) - coalesce(u.oldest_due, ke_date(now()))) desc, b.balance desc;
$$;

-- ── Customer statement (every sale and payment, oldest first) ─────────────
create or replace function public.customer_statement(p_customer_id bigint)
returns table (entry_date timestamptz, kind text, reference text, description text, debit numeric, credit numeric)
language sql stable set search_path = public, pg_temp as $$
  select * from (
    select o.created_at, 'sale', o.order_number,
           (select string_agg(oi.quantity::text || ' x ' || oi.product_name, ', ') from order_items oi where oi.order_id = o.id),
           o.total_amount, 0::numeric
    from orders o where o.customer_id = p_customer_id and o.order_status <> 'cancelled'
    union all
    select op.paid_at, 'payment', o.order_number, coalesce(op.note, 'Payment') || coalesce(' (' || op.method || ')', ''), 0, op.amount
    from order_payments op join orders o on o.id = op.order_id where o.customer_id = p_customer_id
    union all
    select s.sold_at, 'sale', 'S-' || s.id, s.quantity || ' x ' || s.product_name, s.total_amount, 0
    from sales s where s.customer_id = p_customer_id and s.payment_method = 'credit'
    union all
    select cp.paid_at, 'payment', 'CP-' || cp.id, coalesce(cp.note, 'Payment') || coalesce(' (' || cp.method || ')', ''), 0, cp.amount
    from credit_payments cp where cp.customer_id = p_customer_id
  ) x order by 1;
$$;

-- ── What to reorder, based on how fast each item sells ────────────────────
create or replace function public.reorder_suggestions(p_days integer default 30, p_cover_days integer default 30)
returns table (product_id bigint, name text, unit text, stock numeric, sold numeric,
               per_day numeric, days_left numeric, suggested_qty numeric, low_stock_threshold numeric)
language sql stable set search_path = public, pg_temp as $$
  with sold as (
    select oi.product_id, sum(oi.quantity) as qty
    from order_items oi join orders o on o.id = oi.order_id
    where o.order_status <> 'cancelled' and o.created_at >= now() - make_interval(days => greatest(p_days, 1))
    group by oi.product_id
  )
  select p.id, p.name, p.unit, p.stock_quantity, coalesce(s.qty, 0),
         round(coalesce(s.qty, 0) / greatest(p_days, 1), 2),
         case when coalesce(s.qty, 0) > 0 then round(p.stock_quantity / (s.qty / greatest(p_days, 1)), 1) end,
         greatest(0, ceil(coalesce(s.qty, 0) / greatest(p_days, 1) * p_cover_days - p.stock_quantity)),
         p.low_stock_threshold
  from products p left join sold s on s.product_id = p.id
  where p.is_active
    and (p.stock_quantity <= p.low_stock_threshold
         or (coalesce(s.qty, 0) > 0 and p.stock_quantity / (s.qty / greatest(p_days, 1)) < 14))
  order by case when coalesce(s.qty, 0) > 0 then p.stock_quantity / (s.qty / greatest(p_days, 1)) else 9999 end,
           p.stock_quantity;
$$;

-- ── End-of-day: what should be in the drawer ──────────────────────────────
create or replace function public.expected_cash(p_date date)
returns json language sql stable set search_path = public, pg_temp as $$
  select json_build_object(
    'date', p_date,
    'cash_in', coalesce((select amount from money_in(p_date, p_date) where method = 'cash'), 0),
    'mpesa_in', coalesce((select amount from money_in(p_date, p_date) where method = 'mpesa'), 0),
    'bank_in', coalesce((select amount from money_in(p_date, p_date) where method = 'bank'), 0),
    'cash_expenses', coalesce((select sum(amount) from expenses where spent_on = p_date and paid_via = 'cash'), 0),
    'cash_supplier_payments', coalesce((select sum(amount) from supplier_payments
                                        where ke_date(paid_at) = p_date and coalesce(method, 'cash') = 'cash'), 0),
    'expected_cash',
      coalesce((select amount from money_in(p_date, p_date) where method = 'cash'), 0)
      - coalesce((select sum(amount) from expenses where spent_on = p_date and paid_via = 'cash'), 0)
      - coalesce((select sum(amount) from supplier_payments where ke_date(paid_at) = p_date and coalesce(method, 'cash') = 'cash'), 0)
  );
$$;

-- ── Only the server may call these functions ──────────────────────────────
revoke execute on function
  public.ke_date(timestamptz),
  public.create_order(bigint, text, text, jsonb, text, text, numeric, text, bigint, date, boolean, bigint),
  public.record_order_payment(bigint, numeric, text, bigint, text),
  public.top_products(integer, integer, text),
  public.receive_purchase(bigint, jsonb, text, numeric, text, text, bigint, text),
  public.record_supplier_payment(bigint, bigint, numeric, text, bigint, text),
  public.supplier_balances(),
  public.adjust_stock(bigint, numeric, text, text, bigint),
  public.money_in(date, date),
  public.business_report(date, date),
  public.debtors(),
  public.customer_statement(bigint),
  public.reorder_suggestions(integer, integer),
  public.expected_cash(date)
from public, anon, authenticated;
grant execute on function
  public.ke_date(timestamptz),
  public.create_order(bigint, text, text, jsonb, text, text, numeric, text, bigint, date, boolean, bigint),
  public.record_order_payment(bigint, numeric, text, bigint, text),
  public.top_products(integer, integer, text),
  public.receive_purchase(bigint, jsonb, text, numeric, text, text, bigint, text),
  public.record_supplier_payment(bigint, bigint, numeric, text, bigint, text),
  public.supplier_balances(),
  public.adjust_stock(bigint, numeric, text, text, bigint),
  public.money_in(date, date),
  public.business_report(date, date),
  public.debtors(),
  public.customer_statement(bigint),
  public.reorder_suggestions(integer, integer),
  public.expected_cash(date)
to service_role;

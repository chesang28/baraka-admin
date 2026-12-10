-- Applied to the live database on 2026-11-25 (version 20261125221130).
--
-- 1. Anonymous visitors (public anon key) may only read customer-safe product columns
revoke select on public.products from anon;
grant select (id, name, category, price, image_url, description, stock_quantity, size)
  on public.products to anon;

-- 2. Sales summary: Kenya time, and count orders (not line items) as transactions
create or replace function public.sales_summary() returns json
language plpgsql stable set search_path = public, pg_temp as $$
declare
  v_today date := (now() at time zone 'Africa/Nairobi')::date;
  v_result json;
begin
  with combined as (
    select 's' || id as txn, total_amount as amt, (unit_price - unit_cost) * quantity as profit,
           (sold_at at time zone 'Africa/Nairobi')::date as d
    from sales
    union all
    select 'o' || o.id, oi.line_total, (oi.unit_price - oi.unit_cost) * oi.quantity,
           (o.created_at at time zone 'Africa/Nairobi')::date
    from order_items oi join orders o on o.id = oi.order_id
    where o.order_status <> 'cancelled'
  ),
  agg as (
    select
      json_build_object('revenue', coalesce(sum(amt) filter (where d = v_today), 0),
                        'profit', coalesce(sum(profit) filter (where d = v_today), 0),
                        'transactions', count(distinct txn) filter (where d = v_today)) as today,
      json_build_object('revenue', coalesce(sum(amt) filter (where d > v_today - 7), 0),
                        'profit', coalesce(sum(profit) filter (where d > v_today - 7), 0),
                        'transactions', count(distinct txn) filter (where d > v_today - 7)) as week,
      json_build_object('revenue', coalesce(sum(amt) filter (where date_trunc('month', d) = date_trunc('month', v_today)), 0),
                        'profit', coalesce(sum(profit) filter (where date_trunc('month', d) = date_trunc('month', v_today)), 0),
                        'transactions', count(distinct txn) filter (where date_trunc('month', d) = date_trunc('month', v_today))) as month
    from combined
  )
  select json_build_object('today', today, 'last_7_days', week, 'this_month', month) into v_result from agg;
  return v_result;
end;
$$;

-- 3. Top products: include till (order) sales, Kenya time, bounded inputs
create or replace function public.top_products(p_days integer default 30, p_limit integer default 10, p_order_by text default 'revenue')
returns table (product_id bigint, product_name text, total_qty bigint, total_revenue numeric, total_profit numeric)
language plpgsql stable set search_path = public, pg_temp as $$
begin
  return query
  with combined as (
    select s.product_id, s.product_name, s.quantity, s.total_amount as revenue,
           (s.unit_price - s.unit_cost) * s.quantity as profit, s.sold_at as ts
    from sales s
    union all
    select oi.product_id, oi.product_name, oi.quantity, oi.line_total,
           (oi.unit_price - oi.unit_cost) * oi.quantity, o.created_at
    from order_items oi join orders o on o.id = oi.order_id
    where o.order_status <> 'cancelled'
  )
  select c.product_id, max(c.product_name), sum(c.quantity)::bigint, sum(c.revenue), sum(c.profit)
  from combined c
  where (c.ts at time zone 'Africa/Nairobi')::date
        > (now() at time zone 'Africa/Nairobi')::date - least(greatest(coalesce(p_days, 30), 1), 3650)
  group by c.product_id
  order by case when p_order_by = 'quantity' then sum(c.quantity) else sum(c.revenue) end desc
  limit least(greatest(coalesce(p_limit, 10), 1), 100);
end;
$$;

-- 4. create_order: race-free order/invoice numbers derived from the real id
--    (old code used max(id)+1, which gave #1000, #2, #3... and could collide)
create or replace function public.create_order(
  p_customer_id bigint, p_customer_name text, p_customer_phone text, p_items jsonb,
  p_payment_method text, p_payment_status text, p_amount_paid numeric,
  p_mpesa_reference text, p_created_by bigint)
returns json language plpgsql set search_path = public, pg_temp as $$
declare
  v_order_id bigint;
  v_order_number text;
  v_invoice_number text;
  v_item jsonb;
  v_product products%rowtype;
  v_subtotal numeric(12,2) := 0;
  v_qty integer;
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'NO_ITEMS';
  end if;

  -- Lock in a stable order (by product id) so two tills can't deadlock each other
  for v_item in
    select value from jsonb_array_elements(p_items) order by (value->>'product_id')::bigint
  loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty is null or v_qty <= 0 then raise exception 'INVALID_QUANTITY'; end if;
    select * into v_product from products
      where id = (v_item->>'product_id')::bigint and is_active = true for update;
    if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
    if v_product.stock_quantity < v_qty then
      raise exception 'INSUFFICIENT_STOCK:%:%', v_product.name, v_product.stock_quantity;
    end if;
    v_subtotal := v_subtotal + v_product.price * v_qty;
  end loop;

  insert into orders (order_number, customer_id, customer_name, customer_phone, subtotal, total_amount,
                      amount_paid, payment_status, payment_method, mpesa_reference, invoice_number, created_by)
  values ('PENDING', p_customer_id, p_customer_name, p_customer_phone, v_subtotal, v_subtotal,
          coalesce(p_amount_paid, 0), p_payment_status, p_payment_method, p_mpesa_reference, 'PENDING', p_created_by)
  returning id into v_order_id;

  v_order_number := '#' || (999 + v_order_id);
  v_invoice_number := 'INV-' || (999 + v_order_id) || '-' || upper(substr(md5(random()::text), 1, 4));
  update orders set order_number = v_order_number, invoice_number = v_invoice_number where id = v_order_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::integer;
    select * into v_product from products where id = (v_item->>'product_id')::bigint;
    insert into order_items (order_id, product_id, product_name, quantity, unit_price, unit_cost, line_total)
    values (v_order_id, v_product.id, v_product.name, v_qty, v_product.price, v_product.cost_price, v_product.price * v_qty);
    update products set stock_quantity = stock_quantity - v_qty, updated_at = now() where id = v_product.id;
  end loop;

  return json_build_object('order_id', v_order_id, 'order_number', v_order_number,
                           'invoice_number', v_invoice_number, 'total_amount', v_subtotal);
end;
$$;

-- 5. NEW: atomic order payment (row lock prevents two payments overwriting each other)
create or replace function public.record_order_payment(
  p_order_id bigint, p_amount numeric, p_note text, p_recorded_by bigint)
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

  insert into order_payments (order_id, amount, note, recorded_by)
  values (p_order_id, p_amount, nullif(left(p_note, 500), ''), p_recorded_by);

  update orders set
    amount_paid = amount_paid + p_amount,
    payment_status = case when amount_paid + p_amount >= total_amount then 'paid' else 'partial' end,
    updated_at = now()
  where id = p_order_id
  returning * into v_order;
  return v_order;
end;
$$;

-- 6. NEW: all customer balances in one query (replaces 2 queries per customer),
--    now including till orders linked to the customer
create or replace function public.customer_balances(p_customer_id bigint default null)
returns table (customer_id bigint, total_owed numeric, total_paid numeric, balance numeric)
language sql stable set search_path = public, pg_temp as $$
  with ledger as (
    select s.customer_id, s.total_amount as owed, 0::numeric as paid
      from sales s where s.payment_method = 'credit' and s.customer_id is not null
    union all
    select cp.customer_id, 0, cp.amount from credit_payments cp
    union all
    select o.customer_id, o.total_amount, o.amount_paid
      from orders o where o.customer_id is not null and o.order_status <> 'cancelled'
  )
  select c.id, coalesce(sum(l.owed), 0), coalesce(sum(l.paid), 0), coalesce(sum(l.owed) - sum(l.paid), 0)
  from customers c left join ledger l on l.customer_id = c.id
  where p_customer_id is null or c.id = p_customer_id
  group by c.id;
$$;

-- 7. Fixed search_path on the remaining function
alter function public.log_sale(bigint, integer, text, bigint, bigint) set search_path = public, pg_temp;

-- 8. Only the server (service_role) may call these functions
revoke execute on function
  public.log_sale(bigint, integer, text, bigint, bigint),
  public.sales_summary(),
  public.top_products(integer, integer, text),
  public.create_order(bigint, text, text, jsonb, text, text, numeric, text, bigint),
  public.record_order_payment(bigint, numeric, text, bigint),
  public.customer_balances(bigint)
from public, anon, authenticated;
grant execute on function
  public.log_sale(bigint, integer, text, bigint, bigint),
  public.sales_summary(),
  public.top_products(integer, integer, text),
  public.create_order(bigint, text, text, jsonb, text, text, numeric, text, bigint),
  public.record_order_payment(bigint, numeric, text, bigint),
  public.customer_balances(bigint)
to service_role;

-- 9. Index used by the customer balance and order lookups
create index if not exists idx_orders_customer on public.orders(customer_id);
create index if not exists idx_order_items_order on public.order_items(order_id);

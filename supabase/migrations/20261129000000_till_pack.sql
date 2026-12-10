-- Till pack: split payments, service lines (cutting, labour, delivery), returns of single items,
-- "often bought with".

-- A sale paid in several ways is marked "split"; each part is in order_payments.
alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders add constraint orders_payment_method_check
  check (payment_method = any (array['cash','mpesa','bank','credit','invoice','layaway','split']));

-- Item returns (part of a sale): history for the owner.
create table if not exists public.sale_returns (
  id bigserial primary key,
  order_id bigint not null references public.orders(id),
  order_item_id bigint,
  product_id bigint references public.products(id),
  product_name text not null,
  quantity numeric(12,2) not null check (quantity > 0),
  amount numeric(12,2) not null check (amount >= 0),
  refund_method text not null,
  refunded numeric(12,2) not null default 0,
  reason text,
  branch_id bigint references public.branches(id),
  recorded_by bigint,
  created_at timestamptz not null default now()
);
alter table public.sale_returns enable row level security;
revoke all on public.sale_returns from anon, authenticated;

-- Lines without a product are services: {"service": "Cutting", "price": 200, "quantity": 1}. No stock is used.
create or replace function public.create_order(
  p_customer_id bigint, p_customer_name text, p_customer_phone text, p_items jsonb,
  p_payment_method text, p_payment_status text, p_amount_paid numeric,
  p_mpesa_reference text, p_created_by bigint,
  p_due_date date default null, p_allow_over_limit boolean default false, p_quotation_id bigint default null,
  p_client_ref text default null, p_branch_id bigint default null, p_allow_below_cost boolean default false)
returns json language plpgsql set search_path = public, pg_temp as $$
declare
  v_branch bigint := coalesce(p_branch_id, main_branch_id());
  v_order_id bigint; v_order_number text; v_invoice_number text;
  v_item jsonb; v_product products%rowtype; v_customer customers%rowtype;
  v_trade boolean := false; v_list numeric(12,2); v_price numeric(12,2); v_subtotal numeric(12,2) := 0;
  v_qty numeric(12,2); v_have numeric(12,2); v_balance numeric := 0; v_due date := p_due_date;
  v_existing orders%rowtype; v_discount numeric(12,2) := 0;
begin
  if p_client_ref is not null then
    select * into v_existing from orders where client_ref = p_client_ref;
    if found then
      return json_build_object('order_id', v_existing.id, 'order_number', v_existing.order_number,
        'invoice_number', v_existing.invoice_number, 'total_amount', v_existing.total_amount,
        'due_date', v_existing.due_date, 'duplicate', true, 'branch_id', v_existing.branch_id);
    end if;
  end if;
  if not exists (select 1 from branches where id = v_branch and is_active) then raise exception 'BRANCH_NOT_FOUND'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'NO_ITEMS'; end if;

  if p_customer_id is not null then
    select * into v_customer from customers where id = p_customer_id;
    if not found then raise exception 'CUSTOMER_NOT_FOUND'; end if;
    v_trade := v_customer.customer_type = 'trade';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) order by (value->>'product_id')::bigint nulls last loop
    v_qty := round((v_item->>'quantity')::numeric, 2);
    if v_qty is null or v_qty <= 0 then raise exception 'INVALID_QUANTITY'; end if;
    if v_item->>'product_id' is null then
      v_price := round((v_item->>'price')::numeric, 2);
      if v_price is null or v_price < 0 or coalesce(btrim(v_item->>'service'), '') = '' then raise exception 'INVALID_SERVICE'; end if;
      v_subtotal := v_subtotal + round(v_price * v_qty, 2);
      continue;
    end if;
    select * into v_product from products where id = (v_item->>'product_id')::bigint and is_active = true;
    if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
    insert into branch_stock (branch_id, product_id, quantity) values (v_branch, v_product.id, 0) on conflict do nothing;
    select quantity into v_have from branch_stock where branch_id = v_branch and product_id = v_product.id for update;
    if v_have < v_qty then raise exception 'INSUFFICIENT_STOCK:%:%', v_product.name, v_have; end if;
    v_list := case when v_trade and coalesce(v_product.trade_price, 0) > 0 then v_product.trade_price else v_product.price end;
    v_price := coalesce(round((v_item->>'price')::numeric, 2), v_list);
    if v_price < 0 then raise exception 'INVALID_PRICE'; end if;
    if v_price < v_product.cost_price and v_price < v_list and not coalesce(p_allow_below_cost, false) then
      raise exception 'BELOW_COST:%:%', v_product.name, v_product.cost_price;
    end if;
    v_subtotal := v_subtotal + round(v_price * v_qty, 2);
    v_discount := v_discount + greatest(0, round((v_list - v_price) * v_qty, 2));
  end loop;

  if p_customer_id is not null and coalesce(p_payment_status, 'pending') <> 'paid' then
    select coalesce(balance, 0) into v_balance from customer_balances(p_customer_id);
    -- Only the part not paid now counts towards the credit limit.
    if coalesce(v_customer.credit_limit, 0) > 0
       and coalesce(v_balance, 0) + v_subtotal - coalesce(p_amount_paid, 0) > v_customer.credit_limit
       and not coalesce(p_allow_over_limit, false) then
      raise exception 'CREDIT_LIMIT:%:%', coalesce(v_balance, 0), v_customer.credit_limit;
    end if;
    v_due := coalesce(v_due, ke_date(now()) + v_customer.payment_terms_days);
  end if;

  insert into orders (order_number, customer_id, customer_name, customer_phone, subtotal, total_amount,
                      amount_paid, payment_status, payment_method, mpesa_reference, invoice_number,
                      created_by, due_date, quotation_id, client_ref, branch_id)
  values ('PENDING', p_customer_id, p_customer_name, p_customer_phone, v_subtotal + v_discount, v_subtotal,
          0, p_payment_status, p_payment_method, p_mpesa_reference, 'PENDING',
          p_created_by, v_due, p_quotation_id, nullif(left(p_client_ref, 64), ''), v_branch)
  returning id into v_order_id;
  v_order_number := '#' || (999 + v_order_id);
  v_invoice_number := 'INV-' || (999 + v_order_id) || '-' || upper(substr(md5(random()::text), 1, 4));
  update orders set order_number = v_order_number, invoice_number = v_invoice_number where id = v_order_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := round((v_item->>'quantity')::numeric, 2);
    if v_item->>'product_id' is null then
      v_price := round((v_item->>'price')::numeric, 2);
      insert into order_items (order_id, product_id, product_name, quantity, unit_price, unit_cost, line_total, list_price)
      values (v_order_id, null, left(btrim(v_item->>'service'), 80), v_qty, v_price, 0, round(v_price * v_qty, 2), v_price);
      continue;
    end if;
    select * into v_product from products where id = (v_item->>'product_id')::bigint;
    v_list := case when v_trade and coalesce(v_product.trade_price, 0) > 0 then v_product.trade_price else v_product.price end;
    v_price := coalesce(round((v_item->>'price')::numeric, 2), v_list);
    insert into order_items (order_id, product_id, product_name, quantity, unit_price, unit_cost, line_total, list_price)
    values (v_order_id, v_product.id, v_product.name, v_qty, v_price, v_product.cost_price, round(v_price * v_qty, 2), v_list);
    perform branch_stock_change(v_branch, v_product.id, -v_qty);
  end loop;

  return json_build_object('order_id', v_order_id, 'order_number', v_order_number,
                           'invoice_number', v_invoice_number, 'total_amount', v_subtotal, 'discount', v_discount,
                           'due_date', v_due, 'trade_prices', v_trade, 'duplicate', false, 'branch_id', v_branch);
end;
$$;

-- Undoing a whole sale: services use no stock, and money already given back for returned items is not refunded twice.
create or replace function public.cancel_order(p_order_id bigint, p_reason text, p_by bigint)
returns json language plpgsql set search_path = public, pg_temp as $$
declare v_order orders%rowtype; v_item record; v_after numeric(12,2); v_pay record;
begin
  if coalesce(btrim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  select * into v_order from orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.order_status = 'cancelled' then raise exception 'ALREADY_CANCELLED'; end if;
  if v_order.is_opening_balance then raise exception 'OPENING_BALANCE'; end if;
  for v_item in select product_id, sum(quantity) qty from order_items where order_id = p_order_id and product_id is not null group by product_id loop
    v_after := branch_stock_change(coalesce(v_order.branch_id, main_branch_id()), v_item.product_id, v_item.qty);
    insert into stock_movements (product_id, change, stock_after, reason, ref, note, recorded_by, branch_id)
    values (v_item.product_id, v_item.qty, v_after, 'sale_cancelled', v_order.order_number, left(p_reason, 300), p_by, v_order.branch_id);
  end loop;
  for v_pay in
    select m, sum(a) a from (
      select coalesce(method, 'cash') m, amount a from order_payments where order_id = p_order_id
      union all
      select coalesce(method, 'cash'), -amount from order_refunds where order_id = p_order_id) x
    group by m having sum(a) > 0
  loop
    insert into order_refunds (order_id, amount, method, branch_id, recorded_by)
    values (p_order_id, v_pay.a, v_pay.m, v_order.branch_id, p_by);
  end loop;
  update orders set order_status = 'cancelled', cancelled_at = now(), cancelled_by = p_by,
    cancel_reason = left(p_reason, 300), updated_at = now() where id = p_order_id;
  return json_build_object('order_id', p_order_id, 'refunded', v_order.amount_paid);
end;
$$;

-- Return some items from a sale. Stock goes back; the sale total drops. If more was paid than the new
-- total, the difference is given back as cash / M-Pesa / bank, or kept as the customer's deposit.
create or replace function public.return_items(p_order_id bigint, p_lines jsonb, p_refund text, p_reason text, p_by bigint)
returns json language plpgsql set search_path = public, pg_temp as $$
declare
  v_order orders%rowtype; v_line jsonb; v_item order_items%rowtype; v_qty numeric(12,2);
  v_amount numeric(12,2) := 0; v_line_amt numeric(12,2); v_after numeric(12,2); v_refund numeric(12,2) := 0;
  v_names text := '';
begin
  if p_refund not in ('cash', 'mpesa', 'bank', 'deposit') then raise exception 'INVALID_REFUND'; end if;
  if p_lines is null or jsonb_array_length(p_lines) = 0 then raise exception 'NO_ITEMS'; end if;
  select * into v_order from orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.order_status = 'cancelled' then raise exception 'ALREADY_CANCELLED'; end if;
  if p_refund = 'deposit' and v_order.customer_id is null then raise exception 'NEEDS_CUSTOMER'; end if;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    v_qty := round((v_line->>'quantity')::numeric, 2);
    if v_qty is null or v_qty <= 0 then raise exception 'INVALID_QUANTITY'; end if;
    select * into v_item from order_items where id = (v_line->>'item_id')::bigint and order_id = p_order_id for update;
    if not found then raise exception 'ITEM_NOT_FOUND'; end if;
    if v_qty > v_item.quantity then raise exception 'TOO_MANY:%:%', v_item.product_name, v_item.quantity; end if;
    v_line_amt := round(v_item.unit_price * v_qty, 2);
    v_amount := v_amount + v_line_amt;
    v_names := v_names || case when v_names = '' then '' else ', ' end || v_qty || ' × ' || v_item.product_name;
    if v_item.product_id is not null then
      v_after := branch_stock_change(coalesce(v_order.branch_id, main_branch_id()), v_item.product_id, v_qty);
      insert into stock_movements (product_id, change, stock_after, reason, ref, note, recorded_by, branch_id)
      values (v_item.product_id, v_qty, v_after, 'returned', v_order.order_number, left(coalesce(p_reason, ''), 300), p_by, v_order.branch_id);
    end if;
    if v_qty = v_item.quantity then delete from order_items where id = v_item.id;
    else update order_items set quantity = quantity - v_qty, line_total = round(unit_price * (quantity - v_qty), 2) where id = v_item.id;
    end if;
    insert into sale_returns (order_id, order_item_id, product_id, product_name, quantity, amount, refund_method, reason, branch_id, recorded_by)
    values (p_order_id, v_item.id, v_item.product_id, v_item.product_name, v_qty, v_line_amt, p_refund, left(p_reason, 300), v_order.branch_id, p_by);
  end loop;
  if not exists (select 1 from order_items where order_id = p_order_id) then raise exception 'USE_UNDO'; end if;

  -- Money back only for what was paid above the new total.
  v_refund := greatest(0, least(v_amount, v_order.amount_paid - (v_order.total_amount - v_amount)));
  if v_refund > 0 then
    insert into order_refunds (order_id, amount, method, branch_id, recorded_by)
    values (p_order_id, v_refund, p_refund, v_order.branch_id, p_by);
    if p_refund = 'deposit' then
      insert into customer_deposits (customer_id, kind, amount, method, order_id, branch_id, recorded_by, note)
      values (v_order.customer_id, 'in', v_refund, 'return', p_order_id, v_order.branch_id, p_by, 'Returned: ' || left(v_names, 200));
    end if;
  end if;
  update sale_returns set refunded = round(v_refund * amount / nullif(v_amount, 0), 2)
    where order_id = p_order_id and created_at = now();
  update orders set total_amount = total_amount - v_amount, subtotal = greatest(0, subtotal - v_amount),
    amount_paid = amount_paid - v_refund,
    payment_status = case when amount_paid - v_refund >= total_amount - v_amount then 'paid'
                          when amount_paid - v_refund > 0 then 'partial' else 'pending' end,
    updated_at = now()
  where id = p_order_id returning * into v_order;
  return json_build_object('order_id', p_order_id, 'returned', v_amount, 'refunded', v_refund, 'method', p_refund,
    'total_amount', v_order.total_amount, 'items', v_names);
end;
$$;
revoke execute on function public.return_items(bigint, jsonb, text, text, bigint) from public, anon, authenticated;

-- Money moved into a deposit from a return is not new money in the drawer.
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
      where d.kind in ('in', 'refund') and coalesce(d.method, '') not in ('points', 'return') and ke_date(d.created_at) between p_from and p_to
        and (p_branch_id is null or d.branch_id = p_branch_id)
  ) x group by 1;
$$;

-- Products most often bought together with this one (last 180 days).
create or replace function public.bought_with(p_product_id bigint)
returns table(product_id bigint, name text, times bigint) language sql stable set search_path = public, pg_temp as $$
  select oi2.product_id, max(p.name), count(distinct oi2.order_id)
  from order_items oi1
  join orders o on o.id = oi1.order_id and o.order_status <> 'cancelled' and o.created_at > now() - interval '180 days'
  join order_items oi2 on oi2.order_id = oi1.order_id and oi2.product_id is not null and oi2.product_id <> oi1.product_id
  join products p on p.id = oi2.product_id and p.is_active
  where oi1.product_id = p_product_id
  group by oi2.product_id having count(distinct oi2.order_id) >= 2
  order by 3 desc limit 3;
$$;
revoke execute on function public.bought_with(bigint) from public, anon, authenticated;

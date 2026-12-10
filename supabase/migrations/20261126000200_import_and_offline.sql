-- Switching from another system (import with opening balances) and offline sales.
-- Applied to the live database on 2026-11-26.

-- ── Offline sales: each sale made on the till carries a unique reference so a
--    sale queued offline is never recorded twice when it is re-sent.
alter table public.orders add column if not exists client_ref text;
create unique index if not exists orders_client_ref_key on public.orders(client_ref) where client_ref is not null;
alter table public.orders add column if not exists is_opening_balance boolean not null default false;
alter table public.purchases add column if not exists is_opening_balance boolean not null default false;

-- create_order gains p_client_ref (same rules as before otherwise)
drop function if exists public.create_order(bigint, text, text, jsonb, text, text, numeric, text, bigint, date, boolean, bigint);
create or replace function public.create_order(
  p_customer_id bigint, p_customer_name text, p_customer_phone text, p_items jsonb,
  p_payment_method text, p_payment_status text, p_amount_paid numeric,
  p_mpesa_reference text, p_created_by bigint,
  p_due_date date default null, p_allow_over_limit boolean default false, p_quotation_id bigint default null,
  p_client_ref text default null)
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
  v_existing orders%rowtype;
begin
  -- Already recorded (an offline sale sent twice): return the original.
  if p_client_ref is not null then
    select * into v_existing from orders where client_ref = p_client_ref;
    if found then
      return json_build_object('order_id', v_existing.id, 'order_number', v_existing.order_number,
        'invoice_number', v_existing.invoice_number, 'total_amount', v_existing.total_amount,
        'due_date', v_existing.due_date, 'duplicate', true);
    end if;
  end if;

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
                      created_by, due_date, quotation_id, client_ref)
  values ('PENDING', p_customer_id, p_customer_name, p_customer_phone, v_subtotal, v_subtotal,
          coalesce(p_amount_paid, 0), p_payment_status, p_payment_method, p_mpesa_reference, 'PENDING',
          p_created_by, v_due, p_quotation_id, nullif(left(p_client_ref, 64), ''))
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
                           'due_date', v_due, 'trade_prices', v_trade, 'duplicate', false);
end;
$$;

-- ── Import products: match by name (case-insensitive), update or create.
--    Stock from the file is recorded as a stock-take so the change has a trail.
create or replace function public.import_products(p_rows jsonb, p_by bigint)
returns json language plpgsql set search_path = public, pg_temp as $$
declare
  r jsonb; v_id bigint; v_old products%rowtype;
  v_created int := 0; v_updated int := 0;
  v_name text; v_stock numeric(12,2);
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then raise exception 'TOO_MANY_ROWS'; end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    v_name := left(btrim(r->>'name'), 150);
    if v_name is null or v_name = '' then continue; end if;
    v_stock := case when r ? 'stock' and r->>'stock' <> '' then round((r->>'stock')::numeric, 2) end;
    select * into v_old from products where lower(name) = lower(v_name) order by is_active desc, id limit 1 for update;
    if found then
      update products set
        category = coalesce(r->>'category', category),
        unit = coalesce(r->>'unit', unit),
        price = coalesce((r->>'price')::numeric, price),
        cost_price = coalesce((r->>'cost_price')::numeric, cost_price),
        trade_price = coalesce((r->>'trade_price')::numeric, trade_price),
        low_stock_threshold = coalesce((r->>'low_stock_threshold')::numeric, low_stock_threshold),
        size = coalesce(nullif(r->>'size', ''), size),
        is_active = true,
        updated_at = now()
      where id = v_old.id;
      if v_stock is not null and v_stock <> v_old.stock_quantity then
        perform adjust_stock(v_old.id, v_stock, 'stock_take', 'Imported', p_by);
      end if;
      v_updated := v_updated + 1;
    else
      insert into products (name, category, unit, price, cost_price, trade_price, low_stock_threshold, size, stock_quantity)
      values (v_name, coalesce(r->>'category', 'Other'), coalesce(r->>'unit', 'piece'),
              coalesce((r->>'price')::numeric, 0), coalesce((r->>'cost_price')::numeric, 0),
              (r->>'trade_price')::numeric, coalesce((r->>'low_stock_threshold')::numeric, 5),
              nullif(r->>'size', ''), coalesce(v_stock, 0))
      returning id into v_id;
      if coalesce(v_stock, 0) > 0 then
        insert into stock_movements (product_id, change, stock_after, reason, note, recorded_by)
        values (v_id, v_stock, v_stock, 'stock_take', 'Imported', p_by);
      end if;
      v_created := v_created + 1;
    end if;
  end loop;
  return json_build_object('created', v_created, 'updated', v_updated);
end;
$$;

-- ── Import customers with what they already owe (opening balance).
create or replace function public.import_customers(p_rows jsonb, p_by bigint)
returns json language plpgsql set search_path = public, pg_temp as $$
declare
  r jsonb; v_id bigint; v_name text; v_phone text; v_owed numeric(12,2);
  v_created int := 0; v_updated int := 0; v_balances int := 0; v_order_id bigint;
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then raise exception 'TOO_MANY_ROWS'; end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    v_name := left(btrim(r->>'name'), 120);
    if v_name is null or v_name = '' then continue; end if;
    v_phone := nullif(left(btrim(coalesce(r->>'phone', '')), 20), '');
    select id into v_id from customers
      where (v_phone is not null and phone = v_phone) or (v_phone is null and lower(name) = lower(v_name))
      order by id limit 1;
    if found then
      update customers set
        credit_limit = coalesce((r->>'credit_limit')::numeric, credit_limit),
        customer_type = coalesce(r->>'customer_type', customer_type),
        payment_terms_days = coalesce((r->>'payment_terms_days')::int, payment_terms_days)
      where id = v_id;
      v_updated := v_updated + 1;
    else
      insert into customers (name, phone, credit_limit, customer_type, payment_terms_days, notes)
      values (v_name, v_phone, coalesce((r->>'credit_limit')::numeric, 0), coalesce(r->>'customer_type', 'retail'),
              coalesce((r->>'payment_terms_days')::int, 30), 'Imported')
      returning id into v_id;
      v_created := v_created + 1;
    end if;

    v_owed := round(coalesce((r->>'opening_balance')::numeric, 0), 2);
    if v_owed > 0 and not exists (select 1 from orders where customer_id = v_id and is_opening_balance) then
      insert into orders (order_number, customer_id, customer_name, customer_phone, subtotal, total_amount, amount_paid,
                          payment_status, payment_method, invoice_number, created_by, due_date, is_opening_balance)
      values ('PENDING', v_id, v_name, v_phone, v_owed, v_owed, 0, 'pending', 'credit', 'PENDING', p_by,
              coalesce((r->>'due_date')::date, ke_date(now())), true)
      returning id into v_order_id;
      update orders set order_number = 'OPEN-' || v_order_id, invoice_number = 'OPEN-' || v_order_id where id = v_order_id;
      v_balances := v_balances + 1;
    end if;
  end loop;
  return json_build_object('created', v_created, 'updated', v_updated, 'opening_balances', v_balances);
end;
$$;

-- ── Import suppliers with what the shop already owes them.
create or replace function public.import_suppliers(p_rows jsonb, p_by bigint)
returns json language plpgsql set search_path = public, pg_temp as $$
declare
  r jsonb; v_id bigint; v_name text; v_owed numeric(12,2);
  v_created int := 0; v_updated int := 0; v_balances int := 0;
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then raise exception 'TOO_MANY_ROWS'; end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    v_name := left(btrim(r->>'name'), 120);
    if v_name is null or v_name = '' then continue; end if;
    select id into v_id from suppliers where lower(name) = lower(v_name) order by id limit 1;
    if found then
      update suppliers set phone = coalesce(nullif(left(r->>'phone', 20), ''), phone) where id = v_id;
      v_updated := v_updated + 1;
    else
      insert into suppliers (name, phone, notes) values (v_name, nullif(left(r->>'phone', 20), ''), 'Imported')
      returning id into v_id;
      v_created := v_created + 1;
    end if;
    v_owed := round(coalesce((r->>'opening_balance')::numeric, 0), 2);
    if v_owed > 0 and not exists (select 1 from purchases where supplier_id = v_id and is_opening_balance) then
      insert into purchases (supplier_id, invoice_ref, total_amount, amount_paid, notes, recorded_by, is_opening_balance)
      values (v_id, 'Opening balance', v_owed, 0, 'Owed when switching systems', p_by, true);
      v_balances := v_balances + 1;
    end if;
  end loop;
  return json_build_object('created', v_created, 'updated', v_updated, 'opening_balances', v_balances);
end;
$$;

revoke execute on function
  public.create_order(bigint, text, text, jsonb, text, text, numeric, text, bigint, date, boolean, bigint, text),
  public.import_products(jsonb, bigint),
  public.import_customers(jsonb, bigint),
  public.import_suppliers(jsonb, bigint)
from public, anon, authenticated;
grant execute on function
  public.create_order(bigint, text, text, jsonb, text, text, numeric, text, bigint, date, boolean, bigint, text),
  public.import_products(jsonb, bigint),
  public.import_customers(jsonb, bigint),
  public.import_suppliers(jsonb, bigint)
to service_role;

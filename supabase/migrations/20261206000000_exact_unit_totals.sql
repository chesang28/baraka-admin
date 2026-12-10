-- A line sold in another unit (1 roll = 64 m at KSh 27,000) is stored per main unit (421.875/m),
-- which rounds to 421.88 and would charge 27,000.32. The server now sends the exact line total
-- ("line_total") for such lines and create_order uses it as is. Only lib/orders.js sets it.
create or replace function public.create_order(p_customer_id bigint, p_customer_name text, p_customer_phone text, p_items jsonb, p_payment_method text, p_payment_status text, p_amount_paid numeric, p_mpesa_reference text, p_created_by bigint, p_due_date date DEFAULT NULL::date, p_allow_over_limit boolean DEFAULT false, p_quotation_id bigint DEFAULT NULL::bigint, p_client_ref text DEFAULT NULL::text, p_branch_id bigint DEFAULT NULL::bigint, p_allow_below_cost boolean DEFAULT false, p_allow_no_stock boolean DEFAULT false)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_branch bigint := coalesce(p_branch_id, main_branch_id());
  v_order_id bigint; v_order_number text; v_invoice_number text;
  v_item jsonb; v_product products%rowtype; v_customer customers%rowtype;
  v_trade boolean := false; v_list numeric(12,2); v_price numeric(12,2); v_subtotal numeric(12,2) := 0;
  v_qty numeric(12,2); v_have numeric(12,2); v_balance numeric := 0; v_due date := p_due_date;
  v_existing orders%rowtype; v_discount numeric(12,2) := 0;
  v_gaps jsonb := '[]'::jsonb; v_gap jsonb; v_after numeric(12,2); v_line numeric(12,2);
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
    if v_have < v_qty then
      if not coalesce(p_allow_no_stock, false) then raise exception 'INSUFFICIENT_STOCK:%:%', v_product.name, v_have; end if;
      -- Sold before the stock was entered: add what is missing now, and list it for the owner to check.
      perform branch_stock_change(v_branch, v_product.id, v_qty - v_have);
      v_gaps := v_gaps || jsonb_build_object('product_id', v_product.id, 'qty', v_qty - v_have);
    end if;
    v_list := case when v_trade and coalesce(v_product.trade_price, 0) > 0 then v_product.trade_price else v_product.price end;
    v_price := coalesce(round((v_item->>'price')::numeric, 2), v_list);
    if v_price < 0 then raise exception 'INVALID_PRICE'; end if;
    if v_price < v_product.cost_price and v_price < v_list and not coalesce(p_allow_below_cost, false) then
      raise exception 'BELOW_COST:%:%', v_product.name, v_product.cost_price;
    end if;
    v_line := round(v_price * v_qty, 2);
    -- An exact total is accepted only when it is within a cent per unit of price × quantity.
    if v_item ? 'line_total' and abs((v_item->>'line_total')::numeric - v_line) <= v_qty * 0.01 then
      v_line := round((v_item->>'line_total')::numeric, 2);
    end if;
    v_subtotal := v_subtotal + v_line;
    v_discount := v_discount + greatest(0, round(v_list * v_qty, 2) - v_line);
  end loop;

  if p_customer_id is not null and coalesce(p_payment_status, 'pending') <> 'paid' then
    select coalesce(balance, 0) into v_balance from customer_balances(p_customer_id);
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

  for v_gap in select value from jsonb_array_elements(v_gaps) loop
    select quantity into v_after from branch_stock where branch_id = v_branch and product_id = (v_gap->>'product_id')::bigint;
    insert into stock_movements (product_id, change, stock_after, reason, ref, note, recorded_by, branch_id)
    values ((v_gap->>'product_id')::bigint, (v_gap->>'qty')::numeric, v_after, 'correction', v_order_number, 'Sold before the stock was entered — check', p_created_by, v_branch);
    insert into stock_gaps (product_id, branch_id, quantity, order_id, created_by)
    values ((v_gap->>'product_id')::bigint, v_branch, (v_gap->>'qty')::numeric, v_order_id, p_created_by);
  end loop;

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
    v_line := round(v_price * v_qty, 2);
    if v_item ? 'line_total' and abs((v_item->>'line_total')::numeric - v_line) <= v_qty * 0.01 then
      v_line := round((v_item->>'line_total')::numeric, 2);
    end if;
    insert into order_items (order_id, product_id, product_name, quantity, unit_price, unit_cost, line_total, list_price, sold_as)
    values (v_order_id, v_product.id, v_product.name, v_qty, v_price, v_product.cost_price, v_line, v_list,
            nullif(left(btrim(coalesce(v_item->>'sold_as', '')), 60), ''));
    perform branch_stock_change(v_branch, v_product.id, -v_qty);
  end loop;

  return json_build_object('order_id', v_order_id, 'order_number', v_order_number,
                           'invoice_number', v_invoice_number, 'total_amount', v_subtotal, 'discount', v_discount,
                           'due_date', v_due, 'trade_prices', v_trade, 'duplicate', false, 'branch_id', v_branch,
                           'stock_gaps', jsonb_array_length(v_gaps));
end;
$function$;

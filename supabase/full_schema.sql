-- Full structure of the live database (public schema + storage buckets), exported 2026-12-10
-- when it moved to chesang28's Supabase account. Load this on an empty project to rebuild it;
-- then run supabase/migrations/20261210000000_public_product_columns.sql (column grants are not in this file).
set check_function_bodies = off;
create sequence if not exists public.activity_log_id_seq;
create sequence if not exists public.bills_id_seq;
create sequence if not exists public.client_errors_id_seq;
create sequence if not exists public.customer_deposits_id_seq;
create sequence if not exists public.designs_id_seq;
create sequence if not exists public.gallery_id_seq;
create sequence if not exists public.job_photos_id_seq;
create sequence if not exists public.mpesa_payments_id_seq;
create sequence if not exists public.product_colours_id_seq;
create sequence if not exists public.push_subscriptions_id_seq;
create sequence if not exists public.quotation_revisions_id_seq;
create sequence if not exists public.reviews_id_seq;
create sequence if not exists public.rolls_id_seq;
create sequence if not exists public.sale_returns_id_seq;
create sequence if not exists public.stock_counts_id_seq;
create sequence if not exists public.stock_gaps_id_seq;
create sequence if not exists public.supplier_orders_id_seq;
create sequence if not exists public.worker_entries_id_seq;
create sequence if not exists public.workers_id_seq;
create table public.activity_log (
  id bigint not null,
  at timestamp with time zone not null,
  admin_id bigint,
  admin_name text,
  action text not null,
  entity text,
  entity_id text,
  details jsonb,
  branch_id bigint
);
create table public.admins (
  id bigint generated always as identity not null,
  username text not null,
  password_hash text not null,
  role text not null,
  created_at timestamp with time zone not null,
  full_name text,
  phone text,
  is_active boolean not null,
  token_version integer not null,
  last_login_at timestamp with time zone,
  branch_id bigint,
  pin_hash text,
  pin_failures integer not null,
  pin_locked_until timestamp with time zone
);
create table public.bills (
  id bigint not null,
  name text not null,
  amount numeric(12,2) not null,
  category text not null,
  every text not null,
  next_due date not null,
  method text not null,
  branch_id bigint,
  is_active boolean not null,
  last_paid_at timestamp with time zone,
  created_by bigint,
  created_at timestamp with time zone not null
);
create table public.branch_stock (
  branch_id bigint not null,
  product_id bigint not null,
  quantity numeric(12,2) not null
);
create table public.branches (
  id bigint generated always as identity not null,
  name text not null,
  short_name text,
  address text,
  phone text,
  is_main boolean not null,
  is_active boolean not null,
  created_at timestamp with time zone not null
);
create table public.cash_counts (
  id bigint generated always as identity not null,
  count_date date not null,
  expected_cash numeric(12,2) not null,
  counted_cash numeric(12,2) not null,
  expected_mpesa numeric(12,2) not null,
  counted_mpesa numeric(12,2),
  difference numeric(12,2) not null,
  note text,
  counted_by bigint,
  created_at timestamp with time zone not null,
  branch_id bigint,
  opening_float numeric(12,2) not null
);
create table public.client_errors (
  id bigint not null,
  at timestamp with time zone not null,
  admin_id bigint,
  page text,
  message text not null,
  detail text,
  user_agent text,
  app_version text
);
create table public.credit_payments (
  id bigint generated always as identity not null,
  customer_id bigint not null,
  amount numeric(12,2) not null,
  note text,
  recorded_by bigint,
  paid_at timestamp with time zone not null,
  method text,
  branch_id bigint
);
create table public.customer_deposits (
  id bigint not null,
  customer_id bigint not null,
  kind text not null,
  amount numeric(12,2) not null,
  method text,
  order_id bigint,
  quotation_id bigint,
  note text,
  branch_id bigint,
  recorded_by bigint,
  created_at timestamp with time zone not null,
  job_id bigint
);
create table public.customers (
  id bigint generated always as identity not null,
  name text not null,
  phone text,
  notes text,
  credit_limit numeric(12,2),
  created_at timestamp with time zone not null,
  customer_type text not null,
  payment_terms_days integer not null,
  portal_token text,
  no_marketing boolean not null,
  birthday date,
  referral_code text,
  referred_by bigint
);
create table public.deliveries (
  id bigint generated always as identity not null,
  order_id bigint,
  customer_name text not null,
  phone text,
  address text not null,
  branch_id bigint,
  items_note text,
  fee numeric(12,2) not null,
  rider text,
  scheduled_for date,
  status text not null,
  delivered_at timestamp with time zone,
  created_by bigint,
  created_at timestamp with time zone not null
);
create table public.designs (
  id bigint not null,
  name text not null,
  description text,
  sizes text,
  from_price numeric(12,2),
  image_url text,
  storage_path text,
  is_published boolean not null,
  sort integer not null,
  created_at timestamp with time zone not null
);
create table public.expenses (
  id bigint generated always as identity not null,
  category text not null,
  amount numeric(12,2) not null,
  paid_via text not null,
  note text,
  spent_on date not null,
  recorded_by bigint,
  created_at timestamp with time zone not null,
  branch_id bigint
);
create table public.gallery (
  id bigint not null,
  image_url text not null,
  storage_path text,
  caption text,
  sort integer not null,
  is_published boolean not null,
  created_by bigint,
  created_at timestamp with time zone not null
);
create table public.job_materials (
  id bigint generated always as identity not null,
  job_id bigint not null,
  product_id bigint not null,
  product_name text not null,
  quantity numeric(12,2) not null,
  unit_cost numeric(12,2) not null,
  branch_id bigint,
  added_at timestamp with time zone not null,
  recorded_by bigint
);
create table public.job_payments (
  id bigint generated always as identity not null,
  job_id bigint not null,
  amount numeric(12,2) not null,
  method text,
  branch_id bigint,
  note text,
  paid_at timestamp with time zone not null,
  recorded_by bigint
);
create table public.job_photos (
  id bigint not null,
  job_id bigint not null,
  kind text not null,
  storage_path text not null,
  published boolean not null,
  created_by bigint,
  created_at timestamp with time zone not null
);
create table public.jobs (
  id bigint generated always as identity not null,
  customer_id bigint,
  customer_name text not null,
  phone text,
  branch_id bigint,
  title text not null,
  details text,
  quoted_amount numeric(12,2) not null,
  amount_paid numeric(12,2) not null,
  status text not null,
  due_date date,
  ready_at timestamp with time zone,
  collected_at timestamp with time zone,
  created_by bigint,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null,
  labour_cost numeric(12,2) not null,
  design_id bigint
);
create table public.layaway_payments (
  id bigint generated always as identity not null,
  layaway_id bigint not null,
  amount numeric(12,2) not null,
  method text,
  branch_id bigint,
  kind text not null,
  paid_at timestamp with time zone not null,
  recorded_by bigint
);
create table public.layaways (
  id bigint generated always as identity not null,
  customer_id bigint,
  customer_name text not null,
  phone text,
  branch_id bigint,
  items jsonb not null,
  total_amount numeric(12,2) not null,
  amount_paid numeric(12,2) not null,
  status text not null,
  due_date date,
  order_id bigint,
  created_by bigint,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.login_attempts (
  id bigint generated always as identity not null,
  ip text not null,
  success boolean not null,
  attempted_at timestamp with time zone not null,
  username text
);
create table public.message_log (
  id bigint generated always as identity not null,
  kind text not null,
  to_phone text not null,
  customer_id bigint,
  body text not null,
  status text not null,
  provider_ref text,
  sent_at timestamp with time zone not null
);
create table public.mpesa_payments (
  id bigint not null,
  checkout_id text,
  merchant_id text,
  purpose text not null,
  ref_id bigint,
  phone text not null,
  amount numeric(12,2) not null,
  status text not null,
  receipt text,
  result text,
  branch_id bigint,
  created_by bigint,
  created_at timestamp with time zone not null,
  paid_at timestamp with time zone
);
create table public.order_items (
  id bigint generated always as identity not null,
  order_id bigint not null,
  product_id bigint,
  product_name text not null,
  quantity numeric(12,2) not null,
  unit_price numeric(12,2) not null,
  unit_cost numeric(12,2) not null,
  line_total numeric(12,2) not null,
  list_price numeric(12,2),
  sold_as text
);
create table public.order_payments (
  id bigint generated always as identity not null,
  order_id bigint not null,
  amount numeric(12,2) not null,
  note text,
  recorded_by bigint,
  paid_at timestamp with time zone not null,
  method text,
  branch_id bigint
);
create table public.order_refunds (
  id bigint generated always as identity not null,
  order_id bigint not null,
  amount numeric(12,2) not null,
  method text,
  branch_id bigint,
  refunded_at timestamp with time zone not null,
  recorded_by bigint
);
create table public.orders (
  id bigint generated always as identity not null,
  order_number text not null,
  customer_id bigint,
  customer_name text not null,
  customer_phone text,
  subtotal numeric(12,2) not null,
  total_amount numeric(12,2) not null,
  amount_paid numeric(12,2) not null,
  payment_status text not null,
  order_status text not null,
  payment_method text,
  mpesa_reference text,
  invoice_number text,
  created_by bigint,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null,
  due_date date,
  quotation_id bigint,
  client_ref text,
  is_opening_balance boolean not null,
  branch_id bigint,
  cancelled_at timestamp with time zone,
  cancelled_by bigint,
  cancel_reason text,
  lpo_number text,
  referral_code text,
  etims_status text,
  etims_ref text
);
create table public.product_colours (
  id bigint not null,
  product_id bigint not null,
  name text not null,
  image_url text,
  storage_path text,
  in_stock boolean not null,
  sort integer not null,
  created_at timestamp with time zone not null
);
create table public.products (
  id bigint generated always as identity not null,
  name text not null,
  category text not null,
  price numeric(12,2) not null,
  cost_price numeric(12,2) not null,
  stock_quantity numeric(12,2) not null,
  low_stock_threshold numeric(12,2) not null,
  image_url text,
  description text,
  is_active boolean not null,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null,
  size text,
  unit text not null,
  trade_price numeric(12,2),
  barcode text,
  parent_product_id bigint,
  offcut_length numeric(12,2),
  regular_price numeric(12,2),
  sale_until date,
  price_breaks jsonb not null,
  units jsonb not null
);
create table public.purchase_items (
  id bigint generated always as identity not null,
  purchase_id bigint not null,
  product_id bigint not null,
  product_name text not null,
  quantity numeric(12,2) not null,
  unit_cost numeric(12,2) not null,
  line_total numeric(12,2) not null
);
create table public.purchases (
  id bigint generated always as identity not null,
  supplier_id bigint,
  invoice_ref text,
  total_amount numeric(12,2) not null,
  amount_paid numeric(12,2) not null,
  notes text,
  receipt_url text,
  purchased_on date not null,
  recorded_by bigint,
  created_at timestamp with time zone not null,
  is_opening_balance boolean not null,
  branch_id bigint
);
create table public.push_subscriptions (
  id bigint not null,
  admin_id bigint not null,
  endpoint text not null,
  keys jsonb not null,
  created_at timestamp with time zone not null
);
create table public.quotation_items (
  id bigint generated always as identity not null,
  quotation_id bigint not null,
  product_id bigint,
  product_name text not null,
  quantity numeric(12,2) not null,
  unit_price numeric(12,2) not null,
  line_total numeric(12,2) not null,
  kind text not null,
  list_price numeric(12,2)
);
create table public.quotation_revisions (
  id bigint not null,
  quotation_id bigint not null,
  version integer not null,
  snapshot jsonb not null,
  changed_by bigint,
  created_at timestamp with time zone not null
);
create table public.quotations (
  id bigint generated always as identity not null,
  quote_number text not null,
  customer_id bigint,
  customer_name text not null,
  customer_phone text,
  total_amount numeric(12,2) not null,
  status text not null,
  created_by bigint,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null,
  order_id bigint,
  branch_id bigint,
  valid_until date,
  notes text,
  discount numeric(12,2) not null,
  followed_up_at timestamp with time zone,
  follow_ups integer not null,
  decline_reason text,
  public_token text,
  accepted_online_at timestamp with time zone,
  job_id bigint
);
create table public.reviews (
  id bigint not null,
  customer_id bigint,
  job_id bigint,
  name text not null,
  rating integer not null,
  comment text,
  is_approved boolean not null,
  created_at timestamp with time zone not null
);
create table public.rolls (
  id bigint not null,
  product_id bigint not null,
  branch_id bigint not null,
  length numeric(12,2) not null,
  label text,
  added_by bigint,
  added_at timestamp with time zone not null
);
create table public.sale_returns (
  id bigint not null,
  order_id bigint not null,
  order_item_id bigint,
  product_id bigint,
  product_name text not null,
  quantity numeric(12,2) not null,
  amount numeric(12,2) not null,
  refund_method text not null,
  refunded numeric(12,2) not null,
  reason text,
  branch_id bigint,
  recorded_by bigint,
  created_at timestamp with time zone not null
);
create table public.sales (
  id bigint generated always as identity not null,
  product_id bigint not null,
  product_name text not null,
  quantity integer not null,
  unit_price numeric(12,2) not null,
  unit_cost numeric(12,2) not null,
  total_amount numeric(12,2) not null,
  payment_method text not null,
  customer_id bigint,
  sold_by bigint,
  sold_at timestamp with time zone not null
);
create table public.site_events (
  day date not null,
  kind text not null,
  key text not null,
  hits integer not null
);
create table public.site_settings (
  id integer not null,
  deal_title text,
  deal_text text,
  deal_product_id bigint,
  deal_until date,
  labour jsonb not null,
  updated_at timestamp with time zone not null,
  updated_by bigint,
  notice text,
  notice_until date,
  google_review_url text,
  featured jsonb not null,
  branch_info jsonb not null,
  loyalty jsonb not null,
  payment jsonb not null,
  delivery jsonb not null,
  notice_photos jsonb not null,
  metres jsonb not null,
  referral jsonb not null,
  commission jsonb not null,
  etims jsonb not null,
  features jsonb not null,
  alerts jsonb not null
);
create table public.stock_count_lines (
  count_id bigint not null,
  product_id bigint not null,
  expected numeric(12,2) not null,
  counted numeric(12,2),
  unit_cost numeric(12,2) not null
);
create table public.stock_counts (
  id bigint not null,
  branch_id bigint not null,
  category text,
  status text not null,
  note text,
  started_by bigint,
  started_at timestamp with time zone not null,
  applied_by bigint,
  applied_at timestamp with time zone
);
create table public.stock_gaps (
  id bigint not null,
  product_id bigint not null,
  branch_id bigint,
  quantity numeric(12,2) not null,
  order_id bigint,
  created_by bigint,
  created_at timestamp with time zone not null,
  resolved_at timestamp with time zone,
  resolved_by bigint
);
create table public.stock_movements (
  id bigint generated always as identity not null,
  product_id bigint not null,
  change numeric(12,2) not null,
  stock_after numeric(12,2) not null,
  reason text not null,
  ref text,
  note text,
  recorded_by bigint,
  created_at timestamp with time zone not null,
  branch_id bigint
);
create table public.stock_transfer_items (
  id bigint generated always as identity not null,
  transfer_id bigint not null,
  product_id bigint not null,
  product_name text not null,
  quantity numeric(12,2) not null
);
create table public.stock_transfers (
  id bigint generated always as identity not null,
  from_branch_id bigint not null,
  to_branch_id bigint not null,
  note text,
  recorded_by bigint,
  created_at timestamp with time zone not null
);
create table public.supplier_orders (
  id bigint not null,
  supplier_id bigint not null,
  branch_id bigint,
  items jsonb not null,
  status text not null,
  note text,
  purchase_id bigint,
  created_by bigint,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.supplier_payments (
  id bigint generated always as identity not null,
  supplier_id bigint not null,
  purchase_id bigint,
  amount numeric(12,2) not null,
  method text,
  note text,
  paid_at timestamp with time zone not null,
  recorded_by bigint,
  branch_id bigint
);
create table public.suppliers (
  id bigint generated always as identity not null,
  name text not null,
  phone text,
  notes text,
  created_at timestamp with time zone not null
);
create table public.targets (
  month date not null,
  branch_id bigint not null,
  sales_target numeric(14,2),
  profit_target numeric(14,2),
  updated_by bigint
);
create table public.web_orders (
  id bigint generated always as identity not null,
  customer_name text not null,
  phone text not null,
  branch_id bigint,
  items jsonb not null,
  note text,
  status text not null,
  handled_by bigint,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null,
  kind text not null,
  deposit_paid numeric(12,2) not null
);
create table public.worker_entries (
  id bigint not null,
  worker_id bigint not null,
  kind text not null,
  entry_date date not null,
  days numeric(6,2),
  amount numeric(12,2) not null,
  method text,
  expense_id bigint,
  note text,
  recorded_by bigint,
  created_at timestamp with time zone not null
);
create table public.workers (
  id bigint not null,
  name text not null,
  phone text,
  daily_rate numeric(12,2) not null,
  is_active boolean not null,
  created_at timestamp with time zone not null
);

-- ===FUNCTIONS===
CREATE OR REPLACE FUNCTION public.adjust_stock(p_product_id bigint, p_new_quantity numeric, p_reason text, p_note text, p_by bigint, p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_branch bigint := coalesce(p_branch_id, main_branch_id()); v_new numeric(12,2) := round(p_new_quantity, 2); v_old numeric(12,2);
begin
  if v_new is null or v_new < 0 then raise exception 'INVALID_QUANTITY'; end if;
  if p_reason not in ('stock_take', 'damaged', 'returned', 'correction') then raise exception 'INVALID_REASON'; end if;
  if not exists (select 1 from products where id = p_product_id) then raise exception 'PRODUCT_NOT_FOUND'; end if;
  insert into branch_stock (branch_id, product_id, quantity) values (v_branch, p_product_id, 0) on conflict do nothing;
  select quantity into v_old from branch_stock where branch_id = v_branch and product_id = p_product_id for update;
  update branch_stock set quantity = v_new where branch_id = v_branch and product_id = p_product_id;
  insert into stock_movements (product_id, change, stock_after, reason, note, recorded_by, branch_id)
  values (p_product_id, v_new - v_old, v_new, p_reason, nullif(left(p_note, 500), ''), p_by, v_branch);
  return json_build_object('product_id', p_product_id, 'old_quantity', v_old, 'new_quantity', v_new, 'change', v_new - v_old, 'branch_id', v_branch);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.award_referral(p_order_id bigint, p_code text, p_amount numeric, p_by bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.book_visit(p_name text, p_phone text, p_branch_id bigint, p_item text, p_details text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_name text := left(btrim(coalesce(p_name, '')), 80);
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g');
  v_id bigint;
begin
  if length(v_name) < 2 then raise exception 'NAME_REQUIRED'; end if;
  if v_phone !~ '^(\+?254|0)?[17][0-9]{8}$' then raise exception 'PHONE_INVALID'; end if;
  if p_branch_id is not null and not exists (select 1 from branches where id = p_branch_id and is_active) then raise exception 'BRANCH_NOT_FOUND'; end if;
  if (select count(*) from web_orders where phone = v_phone and created_at > now() - interval '1 hour') >= 3 then raise exception 'TOO_MANY'; end if;
  if (select count(*) from web_orders where created_at > now() - interval '10 minutes') >= 30 then raise exception 'BUSY'; end if;
  insert into web_orders (customer_name, phone, branch_id, items, note, kind)
  values (v_name, v_phone, coalesce(p_branch_id, main_branch_id()), '[]'::jsonb,
          left(concat_ws(E'\n', nullif(left(btrim(coalesce(p_item, '')), 120), ''), nullif(left(btrim(coalesce(p_details, '')), 500), '')), 640),
          'visit')
  returning id into v_id;
  return json_build_object('reference', 'V-' || v_id);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.bought_with(p_product_id bigint)
 RETURNS TABLE(product_id bigint, name text, times bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select oi2.product_id, max(p.name), count(distinct oi2.order_id)
  from order_items oi1
  join orders o on o.id = oi1.order_id and o.order_status <> 'cancelled' and o.created_at > now() - interval '180 days'
  join order_items oi2 on oi2.order_id = oi1.order_id and oi2.product_id is not null and oi2.product_id <> oi1.product_id
  join products p on p.id = oi2.product_id and p.is_active
  where oi1.product_id = p_product_id
  group by oi2.product_id having count(distinct oi2.order_id) >= 2
  order by 3 desc limit 3;
$function$
;
CREATE OR REPLACE FUNCTION public.branch_stock_change(p_branch_id bigint, p_product_id bigint, p_change numeric)
 RETURNS numeric
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_qty numeric(12,2);
begin
  insert into branch_stock (branch_id, product_id, quantity) values (p_branch_id, p_product_id, 0)
  on conflict do nothing;
  select quantity into v_qty from branch_stock where branch_id = p_branch_id and product_id = p_product_id for update;
  if v_qty + p_change < 0 then raise exception 'NEGATIVE_STOCK'; end if;
  update branch_stock set quantity = v_qty + p_change where branch_id = p_branch_id and product_id = p_product_id;
  return v_qty + p_change;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.business_report(p_from date, p_to date, p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_result json;
begin
  with lines as (
    select oi.product_id, oi.product_name, oi.quantity, oi.line_total as revenue, oi.unit_cost * oi.quantity as cost,
           o.id as order_id, o.payment_method, o.branch_id
    from order_items oi join orders o on o.id = oi.order_id
    where o.order_status <> 'cancelled' and ke_date(o.created_at) between p_from and p_to
      and (p_branch_id is null or o.branch_id = p_branch_id)
    union all
    select s.product_id, s.product_name, s.quantity, s.total_amount, s.unit_cost * s.quantity, -s.id, s.payment_method, main_branch_id()
    from sales s where ke_date(s.sold_at) between p_from and p_to and (p_branch_id is null or p_branch_id = main_branch_id())
  ),
  totals as (select coalesce(sum(revenue), 0) revenue, coalesce(sum(cost), 0) cost, count(distinct order_id) transactions from lines),
  exp as (select coalesce(sum(amount), 0) total from expenses where spent_on between p_from and p_to
            and (p_branch_id is null or branch_id = p_branch_id)),
  stock as (select bs.product_id, sum(bs.quantity) qty from branch_stock bs
            where p_branch_id is null or bs.branch_id = p_branch_id group by bs.product_id),
  margins as (
    select product_id, max(product_name) product_name, sum(quantity) qty, sum(revenue) revenue, sum(revenue - cost) profit,
           case when sum(revenue) > 0 then round(100 * sum(revenue - cost) / sum(revenue), 1) else 0 end margin_pct
    from lines group by product_id order by sum(revenue - cost) desc limit 50),
  slow as (
    select p.id, p.name, st.qty as stock_quantity, p.unit, round(st.qty * p.cost_price, 2) stock_value
    from products p join stock st on st.product_id = p.id
    where p.is_active and st.qty > 0 and not exists (select 1 from lines l where l.product_id = p.id)
    order by st.qty * p.cost_price desc limit 20),
  by_branch as (
    select b.id, b.name, coalesce(sum(l.revenue), 0) revenue, coalesce(sum(l.revenue - l.cost), 0) gross_profit,
           count(distinct l.order_id) transactions
    from branches b left join lines l on l.branch_id = b.id
    where b.is_active group by b.id, b.name order by b.id)
  select json_build_object(
    'from', p_from, 'to', p_to, 'branch_id', p_branch_id,
    'revenue', t.revenue, 'cost_of_goods', t.cost, 'gross_profit', t.revenue - t.cost,
    'expenses', e.total, 'net_profit', t.revenue - t.cost - e.total, 'transactions', t.transactions,
    'sales_by_method', (select coalesce(json_object_agg(payment_method, amt), '{}'::json)
                        from (select payment_method, sum(revenue) amt from lines group by 1) m),
    'money_in', (select coalesce(json_object_agg(method, amount), '{}'::json) from money_in(p_from, p_to, p_branch_id)),
    'expenses_by_category', (select coalesce(json_object_agg(category, amt), '{}'::json)
                             from (select category, sum(amount) amt from expenses where spent_on between p_from and p_to
                                     and (p_branch_id is null or branch_id = p_branch_id) group by 1) c),
    'product_margins', (select coalesce(json_agg(m), '[]'::json) from margins m),
    'slow_movers', (select coalesce(json_agg(s), '[]'::json) from slow s),
    'out_of_stock', (select count(*) from products p where p.is_active
                       and coalesce((select qty from stock where product_id = p.id), 0) <= 0),
    'stock_value', (select coalesce(sum(st.qty * p.cost_price), 0) from stock st join products p on p.id = st.product_id where p.is_active),
    'by_branch', (select coalesce(json_agg(bb), '[]'::json) from by_branch bb),
    'cancelled', (select json_build_object('count', count(*), 'amount', coalesce(sum(total_amount), 0)) from orders
                  where order_status = 'cancelled' and ke_date(cancelled_at) between p_from and p_to
                    and (p_branch_id is null or branch_id = p_branch_id))
  ) into v_result from totals t, exp e;
  return v_result;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.cancel_order(p_order_id bigint, p_reason text, p_by bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.create_order(p_customer_id bigint, p_customer_name text, p_customer_phone text, p_items jsonb, p_payment_method text, p_payment_status text, p_amount_paid numeric, p_mpesa_reference text, p_created_by bigint, p_due_date date DEFAULT NULL::date, p_allow_over_limit boolean DEFAULT false, p_quotation_id bigint DEFAULT NULL::bigint, p_client_ref text DEFAULT NULL::text, p_branch_id bigint DEFAULT NULL::bigint, p_allow_below_cost boolean DEFAULT false, p_allow_no_stock boolean DEFAULT false)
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
$function$
;
CREATE OR REPLACE FUNCTION public.customer_balances(p_customer_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(customer_id bigint, total_owed numeric, total_paid numeric, balance numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.customer_portal(p_token text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare c customers%rowtype;
begin
  if p_token is null or length(p_token) < 24 then raise exception 'NOT_FOUND'; end if;
  select * into c from customers where portal_token = p_token;
  if not found then raise exception 'NOT_FOUND'; end if;
  return json_build_object(
    'name', c.name,
    'balance', coalesce((select balance from customer_balances(c.id)), 0),
    'statement', (select coalesce(json_agg(s order by s.entry_date desc), '[]'::json) from
                   (select * from customer_statement(c.id) order by entry_date desc limit 40) s),
    'unpaid', (select coalesce(json_agg(json_build_object('ref', order_number, 'date', ke_date(created_at), 'due', due_date,
                 'owed', total_amount - amount_paid, 'lpo', lpo_number) order by created_at), '[]'::json)
               from orders where customer_id = c.id and order_status <> 'cancelled' and amount_paid < total_amount),
    'jobs', (select coalesce(json_agg(json_build_object('ref', 'JOB-' || id, 'title', title, 'status', status, 'due', due_date,
               'quoted', quoted_amount, 'paid', amount_paid) order by created_at desc), '[]'::json)
             from jobs where customer_id = c.id and status not in ('collected', 'cancelled')),
    'layaways', (select coalesce(json_agg(json_build_object('ref', 'LB-' || id, 'items', items, 'total', total_amount, 'paid', amount_paid,
                   'due', due_date) order by created_at desc), '[]'::json)
                 from layaways where customer_id = c.id and status = 'active'),
    'quotes', (select coalesce(json_agg(json_build_object('ref', quote_number, 'total', total_amount, 'valid_until', valid_until,
                 'link', public_token, 'date', ke_date(created_at)) order by created_at desc), '[]'::json)
               from quotations where customer_id = c.id and status in ('draft', 'pending') and order_id is null and job_id is null
                 and (valid_until is null or valid_until >= ke_date(now())) and public_token is not null),
    'deposit', deposit_balance(c.id),
    'shop', json_build_object('name', 'Baraka West Mini Hardware', 'phone', '0723 068 125'));
end;
$function$
;
CREATE OR REPLACE FUNCTION public.customer_scores()
 RETURNS TABLE(customer_id bigint, credit_sales integer, paid_on_time integer, paid_late integer, unpaid_overdue integer, avg_days_late numeric, max_days_overdue integer, spend_30d numeric, spend_90d numeric, grade text, tier text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with credit as (
    select o.id, o.customer_id, o.due_date, o.total_amount, o.amount_paid,
           (select max(op.paid_at) from order_payments op where op.order_id = o.id) as last_paid
    from orders o
    where o.customer_id is not null and o.order_status <> 'cancelled' and o.due_date is not null and not o.is_opening_balance
  ),
  judged as (
    select c.customer_id,
      case when c.amount_paid >= c.total_amount then
             case when ke_date(c.last_paid) <= c.due_date then 'on_time' else 'late' end
           when c.due_date < ke_date(now()) then 'overdue' else 'open' end as outcome,
      case when c.amount_paid >= c.total_amount and ke_date(c.last_paid) > c.due_date then ke_date(c.last_paid) - c.due_date end as days_late,
      case when c.amount_paid < c.total_amount and c.due_date < ke_date(now()) then ke_date(now()) - c.due_date end as days_overdue
    from credit c
  ),
  spend as (
    select o.customer_id,
      coalesce(sum(o.total_amount) filter (where o.created_at > now() - interval '30 days'), 0) s30,
      coalesce(sum(o.total_amount) filter (where o.created_at > now() - interval '90 days'), 0) s90
    from orders o where o.customer_id is not null and o.order_status <> 'cancelled' and not o.is_opening_balance
    group by o.customer_id
  )
  select cu.id,
    count(j.*) filter (where j.outcome <> 'open')::int,
    count(*) filter (where j.outcome = 'on_time')::int,
    count(*) filter (where j.outcome = 'late')::int,
    count(*) filter (where j.outcome = 'overdue')::int,
    round(avg(j.days_late), 1),
    coalesce(max(j.days_overdue), 0)::int,
    coalesce(s.s30, 0), coalesce(s.s90, 0),
    case
      when coalesce(max(j.days_overdue), 0) > 60 then 'C'
      when count(j.*) filter (where j.outcome <> 'open') < 2 then 'New'
      when count(*) filter (where j.outcome = 'on_time')::numeric / nullif(count(j.*) filter (where j.outcome <> 'open'), 0) >= 0.8
           and coalesce(max(j.days_overdue), 0) <= 14 then 'A'
      when count(*) filter (where j.outcome = 'on_time')::numeric / nullif(count(j.*) filter (where j.outcome <> 'open'), 0) >= 0.5 then 'B'
      else 'C' end,
    case when cu.customer_type <> 'trade' then null
         when coalesce(s.s30, 0) >= 150000 then 'Gold'
         when coalesce(s.s30, 0) >= 50000 then 'Silver'
         else 'Member' end
  from customers cu
  left join judged j on j.customer_id = cu.id
  left join spend s on s.customer_id = cu.id
  group by cu.id, cu.customer_type, s.s30, s.s90;
$function$
;
CREATE OR REPLACE FUNCTION public.customer_statement(p_customer_id bigint)
 RETURNS TABLE(entry_date timestamp with time zone, kind text, reference text, description text, debit numeric, credit numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.customer_stats()
 RETURNS TABLE(customer_id bigint, orders bigint, lifetime numeric, average numeric, last_order timestamp with time zone, top_items text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with o as (
    select customer_id, count(*) n, sum(total_amount) total, max(created_at) last
    from orders where customer_id is not null and order_status <> 'cancelled' and not is_opening_balance
    group by customer_id),
  t as (
    select customer_id, string_agg(product_name, ', ' order by qty desc) items from (
      select o2.customer_id, oi.product_name, sum(oi.quantity) qty,
             row_number() over (partition by o2.customer_id order by sum(oi.quantity) desc) rn
      from order_items oi join orders o2 on o2.id = oi.order_id
      where o2.customer_id is not null and o2.order_status <> 'cancelled' and oi.product_id is not null
      group by o2.customer_id, oi.product_name) x
    where rn <= 3 group by customer_id)
  select o.customer_id, o.n, round(o.total, 2), round(o.total / nullif(o.n, 0), 2), o.last, t.items
  from o left join t on t.customer_id = o.customer_id;
$function$
;
CREATE OR REPLACE FUNCTION public.debtors()
 RETURNS TABLE(customer_id bigint, name text, phone text, customer_type text, credit_limit numeric, balance numeric, oldest_due date, days_overdue integer, unpaid_orders integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.deposit_add(p_customer_id bigint, p_amount numeric, p_method text, p_note text, p_by bigint, p_branch_id bigint DEFAULT NULL::bigint, p_quotation_id bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.deposit_balance(p_customer_id bigint)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(sum(case d.kind when 'in' then d.amount else -d.amount end), 0)
  from customer_deposits d left join orders o on o.id = d.order_id
  where d.customer_id = p_customer_id and not (d.kind = 'used' and o.order_status = 'cancelled');
$function$
;
CREATE OR REPLACE FUNCTION public.deposit_balances()
 RETURNS TABLE(customer_id bigint, name text, phone text, balance numeric, last_at timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select c.id, c.name, c.phone, deposit_balance(c.id), max(d.created_at)
  from customers c join customer_deposits d on d.customer_id = c.id
  group by c.id having deposit_balance(c.id) > 0 order by max(d.created_at) desc;
$function$
;
CREATE OR REPLACE FUNCTION public.deposit_refund(p_customer_id bigint, p_amount numeric, p_method text, p_note text, p_by bigint, p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.deposit_to_job(p_customer_id bigint, p_job_id bigint, p_amount numeric, p_by bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.deposit_use(p_customer_id bigint, p_order_id bigint, p_amount numeric, p_by bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.end_expired_sales()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare n int;
begin
  update products set price = regular_price, regular_price = null, sale_until = null, updated_at = now()
  where regular_price is not null and sale_until is not null and sale_until < (now() at time zone 'Africa/Nairobi')::date;
  get diagnostics n = row_count;
  return n;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.expected_cash(p_date date, p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with mi as (select * from money_in(p_date, p_date, p_branch_id)),
  ex as (select coalesce(sum(amount), 0) a from expenses where spent_on = p_date and paid_via = 'cash'
           and (p_branch_id is null or branch_id = p_branch_id)),
  sp as (select coalesce(sum(amount), 0) a from supplier_payments where ke_date(paid_at) = p_date and coalesce(method, 'cash') = 'cash'
           and (p_branch_id is null or branch_id = p_branch_id))
  select json_build_object(
    'date', p_date, 'branch_id', p_branch_id,
    'cash_in', coalesce((select amount from mi where method = 'cash'), 0),
    'mpesa_in', coalesce((select amount from mi where method = 'mpesa'), 0),
    'bank_in', coalesce((select amount from mi where method = 'bank'), 0),
    'cash_expenses', (select a from ex),
    'cash_supplier_payments', (select a from sp),
    'expected_cash', coalesce((select amount from mi where method = 'cash'), 0) - (select a from ex) - (select a from sp));
$function$
;
CREATE OR REPLACE FUNCTION public.guard_product_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if new.stock_quantity is distinct from old.stock_quantity
     and coalesce(current_setting('baraka.stock_sync', true), '0') <> '1' then
    raise exception 'STOCK_IS_PER_BRANCH';
  end if;
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.import_customers(p_rows jsonb, p_by bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.import_products(p_rows jsonb, p_by bigint, p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r jsonb; v_id bigint; v_created int := 0; v_updated int := 0; v_name text; v_stock numeric(12,2);
  v_branch bigint := coalesce(p_branch_id, main_branch_id());
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then raise exception 'TOO_MANY_ROWS'; end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    v_name := left(btrim(r->>'name'), 150);
    if v_name is null or v_name = '' then continue; end if;
    v_stock := case when r ? 'stock' and r->>'stock' <> '' then round((r->>'stock')::numeric, 2) end;
    select id into v_id from products where lower(name) = lower(v_name) order by is_active desc, id limit 1;
    if found then
      update products set
        category = coalesce(r->>'category', category), unit = coalesce(r->>'unit', unit),
        price = coalesce((r->>'price')::numeric, price), cost_price = coalesce((r->>'cost_price')::numeric, cost_price),
        trade_price = coalesce((r->>'trade_price')::numeric, trade_price),
        low_stock_threshold = coalesce((r->>'low_stock_threshold')::numeric, low_stock_threshold),
        size = coalesce(nullif(r->>'size', ''), size), is_active = true, updated_at = now()
      where id = v_id;
      v_updated := v_updated + 1;
    else
      insert into products (name, category, unit, price, cost_price, trade_price, low_stock_threshold, size, stock_quantity)
      values (v_name, coalesce(r->>'category', 'Other'), coalesce(r->>'unit', 'piece'),
              coalesce((r->>'price')::numeric, 0), coalesce((r->>'cost_price')::numeric, 0),
              (r->>'trade_price')::numeric, coalesce((r->>'low_stock_threshold')::numeric, 5), nullif(r->>'size', ''), 0)
      returning id into v_id;
      v_created := v_created + 1;
    end if;
    if v_stock is not null then perform adjust_stock(v_id, v_stock, 'stock_take', 'Imported', p_by, v_branch); end if;
  end loop;
  return json_build_object('created', v_created, 'updated', v_updated);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.import_suppliers(p_rows jsonb, p_by bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.job_add_material(p_job_id bigint, p_product_id bigint, p_quantity numeric, p_by bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_job jobs%rowtype; v_p products%rowtype; v_qty numeric(12,2) := round(p_quantity, 2); v_have numeric(12,2); v_after numeric(12,2);
begin
  if v_qty is null or v_qty <= 0 then raise exception 'INVALID_QUANTITY'; end if;
  select * into v_job from jobs where id = p_job_id;
  if not found then raise exception 'JOB_NOT_FOUND'; end if;
  select * into v_p from products where id = p_product_id;
  if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
  select coalesce((select quantity from branch_stock where branch_id = v_job.branch_id and product_id = p_product_id for update), 0) into v_have;
  if v_have < v_qty then raise exception 'INSUFFICIENT_STOCK:%:%', v_p.name, v_have; end if;
  v_after := branch_stock_change(v_job.branch_id, p_product_id, -v_qty);
  insert into job_materials (job_id, product_id, product_name, quantity, unit_cost, branch_id, recorded_by)
  values (p_job_id, p_product_id, v_p.name, v_qty, v_p.cost_price, v_job.branch_id, p_by);
  insert into stock_movements (product_id, change, stock_after, reason, ref, recorded_by, branch_id)
  values (p_product_id, -v_qty, v_after, 'job_material', 'JOB-' || p_job_id, p_by, v_job.branch_id);
  return json_build_object('ok', true);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.job_payment(p_job_id bigint, p_amount numeric, p_method text, p_note text, p_by bigint, p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_job jobs%rowtype;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  select * into v_job from jobs where id = p_job_id for update;
  if not found then raise exception 'JOB_NOT_FOUND'; end if;
  if v_job.status = 'cancelled' then raise exception 'JOB_CANCELLED'; end if;
  if v_job.quoted_amount > 0 and v_job.amount_paid + p_amount > v_job.quoted_amount then
    raise exception 'OVERPAYMENT:%', v_job.quoted_amount - v_job.amount_paid;
  end if;
  insert into job_payments (job_id, amount, method, branch_id, note, recorded_by)
  values (p_job_id, round(p_amount, 2), p_method, coalesce(p_branch_id, v_job.branch_id), nullif(left(p_note, 300), ''), p_by);
  update jobs set amount_paid = amount_paid + round(p_amount, 2), updated_at = now() where id = p_job_id;
  return json_build_object('amount_paid', v_job.amount_paid + round(p_amount, 2));
end;
$function$
;
CREATE OR REPLACE FUNCTION public.job_profit(p_from date, p_to date)
 RETURNS TABLE(job_id bigint, title text, customer_name text, status text, created date, price numeric, paid numeric, materials numeric, labour numeric, profit numeric, margin_pct numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select j.id, j.title, j.customer_name, j.status, ke_date(j.created_at), j.quoted_amount, j.amount_paid,
         coalesce(m.cost, 0), j.labour_cost, j.quoted_amount - coalesce(m.cost, 0) - j.labour_cost,
         case when j.quoted_amount > 0 then round(100 * (j.quoted_amount - coalesce(m.cost, 0) - j.labour_cost) / j.quoted_amount, 1) else 0 end
  from jobs j
  left join (select job_id, sum(quantity * unit_cost) cost from job_materials group by job_id) m on m.job_id = j.id
  where j.status <> 'cancelled' and ke_date(j.created_at) between p_from and p_to
  order by j.created_at desc;
$function$
;
CREATE OR REPLACE FUNCTION public.ke_date(ts timestamp with time zone)
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select (ts at time zone 'Africa/Nairobi')::date;
$function$
;
CREATE OR REPLACE FUNCTION public.layaway_cancel(p_id bigint, p_refund numeric, p_method text, p_by bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v layaways%rowtype; v_item jsonb; v_after numeric(12,2);
begin
  select * into v from layaways where id = p_id for update;
  if not found then raise exception 'LAYAWAY_NOT_FOUND'; end if;
  if v.status <> 'active' then raise exception 'LAYAWAY_CLOSED'; end if;
  if coalesce(p_refund, 0) < 0 or coalesce(p_refund, 0) > v.amount_paid then raise exception 'INVALID_AMOUNT'; end if;
  for v_item in select value from jsonb_array_elements(v.items) loop
    v_after := branch_stock_change(v.branch_id, (v_item->>'product_id')::bigint, (v_item->>'quantity')::numeric);
    insert into stock_movements (product_id, change, stock_after, reason, ref, recorded_by, branch_id)
    values ((v_item->>'product_id')::bigint, (v_item->>'quantity')::numeric, v_after, 'layaway_released', 'LB-' || p_id, p_by, v.branch_id);
  end loop;
  if coalesce(p_refund, 0) > 0 then
    insert into layaway_payments (layaway_id, amount, method, branch_id, kind, recorded_by)
    values (p_id, round(p_refund, 2), coalesce(p_method, 'cash'), v.branch_id, 'refund', p_by);
  end if;
  update layaways set status = 'cancelled', updated_at = now() where id = p_id;
  return json_build_object('refunded', coalesce(p_refund, 0), 'kept', v.amount_paid - coalesce(p_refund, 0));
end;
$function$
;
CREATE OR REPLACE FUNCTION public.layaway_create(p_customer_id bigint, p_name text, p_phone text, p_items jsonb, p_branch_id bigint, p_deposit numeric, p_method text, p_due date, p_by bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_branch bigint := coalesce(p_branch_id, main_branch_id()); v_item jsonb; v_p products%rowtype; v_qty numeric(12,2);
  v_have numeric(12,2); v_price numeric(12,2); v_total numeric(12,2) := 0; v_lines jsonb := '[]'::jsonb; v_id bigint; v_after numeric(12,2);
begin
  if coalesce(btrim(p_name), '') = '' then raise exception 'NAME_REQUIRED'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'NO_ITEMS'; end if;
  for v_item in select value from jsonb_array_elements(p_items) order by (value->>'product_id')::bigint loop
    v_qty := round((v_item->>'quantity')::numeric, 2);
    if v_qty is null or v_qty <= 0 then raise exception 'INVALID_QUANTITY'; end if;
    select * into v_p from products where id = (v_item->>'product_id')::bigint and is_active;
    if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
    select coalesce((select quantity from branch_stock where branch_id = v_branch and product_id = v_p.id for update), 0) into v_have;
    if v_have < v_qty then raise exception 'INSUFFICIENT_STOCK:%:%', v_p.name, v_have; end if;
    v_price := coalesce(round((v_item->>'price')::numeric, 2), v_p.price);
    if v_price < 0 then raise exception 'INVALID_PRICE'; end if;
    v_total := v_total + round(v_price * v_qty, 2);
    v_lines := v_lines || jsonb_build_object('product_id', v_p.id, 'name', v_p.name, 'quantity', v_qty, 'unit', v_p.unit, 'price', v_price, 'cost', v_p.cost_price);
  end loop;
  if coalesce(p_deposit, 0) > v_total then raise exception 'OVERPAYMENT:%', v_total; end if;
  insert into layaways (customer_id, customer_name, phone, branch_id, items, total_amount, due_date, created_by)
  values (p_customer_id, left(btrim(p_name), 120), nullif(left(p_phone, 20), ''), v_branch, v_lines, v_total, p_due, p_by) returning id into v_id;
  for v_item in select value from jsonb_array_elements(v_lines) loop
    v_after := branch_stock_change(v_branch, (v_item->>'product_id')::bigint, -(v_item->>'quantity')::numeric);
    insert into stock_movements (product_id, change, stock_after, reason, ref, recorded_by, branch_id)
    values ((v_item->>'product_id')::bigint, -(v_item->>'quantity')::numeric, v_after, 'layaway_hold', 'LB-' || v_id, p_by, v_branch);
  end loop;
  if coalesce(p_deposit, 0) > 0 then perform layaway_pay(v_id, p_deposit, p_method, p_by, v_branch); end if;
  return json_build_object('layaway_id', v_id, 'total_amount', v_total);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.layaway_pay(p_id bigint, p_amount numeric, p_method text, p_by bigint, p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v layaways%rowtype; v_order bigint; v_item jsonb; v_num text;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  select * into v from layaways where id = p_id for update;
  if not found then raise exception 'LAYAWAY_NOT_FOUND'; end if;
  if v.status <> 'active' then raise exception 'LAYAWAY_CLOSED'; end if;
  if v.amount_paid + p_amount > v.total_amount then raise exception 'OVERPAYMENT:%', v.total_amount - v.amount_paid; end if;
  insert into layaway_payments (layaway_id, amount, method, branch_id, recorded_by)
  values (p_id, round(p_amount, 2), p_method, coalesce(p_branch_id, v.branch_id), p_by);
  update layaways set amount_paid = amount_paid + round(p_amount, 2), updated_at = now() where id = p_id returning * into v;
  if v.amount_paid >= v.total_amount then
    -- Fully paid: becomes a sale (the money was already counted as lay-by payments).
    insert into orders (order_number, customer_id, customer_name, customer_phone, subtotal, total_amount, amount_paid,
                        payment_status, payment_method, invoice_number, created_by, branch_id)
    values ('PENDING', v.customer_id, v.customer_name, v.phone, v.total_amount, v.total_amount, v.total_amount,
            'paid', 'layaway', 'PENDING', p_by, v.branch_id) returning id into v_order;
    v_num := '#' || (999 + v_order);
    update orders set order_number = v_num, invoice_number = 'LB-' || p_id where id = v_order;
    for v_item in select value from jsonb_array_elements(v.items) loop
      insert into order_items (order_id, product_id, product_name, quantity, unit_price, unit_cost, line_total, list_price)
      values (v_order, (v_item->>'product_id')::bigint, v_item->>'name', (v_item->>'quantity')::numeric, (v_item->>'price')::numeric,
              coalesce((v_item->>'cost')::numeric, 0), round((v_item->>'price')::numeric * (v_item->>'quantity')::numeric, 2), (v_item->>'price')::numeric);
    end loop;
    update layaways set status = 'completed', order_id = v_order, updated_at = now() where id = p_id;
    return json_build_object('completed', true, 'order_number', v_num, 'amount_paid', v.amount_paid);
  end if;
  return json_build_object('completed', false, 'amount_paid', v.amount_paid, 'balance', v.total_amount - v.amount_paid);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.log_sale(p_product_id bigint, p_quantity integer, p_payment_method text, p_customer_id bigint, p_sold_by bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_product products%rowtype; v_sale_id bigint; v_total numeric(12,2); v_have numeric(12,2); v_branch bigint := main_branch_id();
begin
  select * into v_product from products where id = p_product_id and is_active = true;
  if not found then raise exception 'PRODUCT_NOT_FOUND' using errcode = 'P0001'; end if;
  insert into branch_stock (branch_id, product_id, quantity) values (v_branch, p_product_id, 0) on conflict do nothing;
  select quantity into v_have from branch_stock where branch_id = v_branch and product_id = p_product_id for update;
  if v_have < p_quantity then raise exception 'INSUFFICIENT_STOCK:%:%', v_product.name, v_have using errcode = 'P0002'; end if;
  if p_payment_method = 'credit' and not exists (select 1 from customers where id = p_customer_id) then
    raise exception 'CUSTOMER_NOT_FOUND' using errcode = 'P0003';
  end if;
  v_total := v_product.price * p_quantity;
  insert into sales (product_id, product_name, quantity, unit_price, unit_cost, total_amount, payment_method, customer_id, sold_by)
  values (v_product.id, v_product.name, p_quantity, v_product.price, v_product.cost_price, v_total, p_payment_method,
          case when p_payment_method = 'credit' then p_customer_id end, p_sold_by)
  returning id into v_sale_id;
  perform branch_stock_change(v_branch, v_product.id, -p_quantity);
  return json_build_object('sale_id', v_sale_id, 'product_name', v_product.name, 'quantity', p_quantity, 'total_amount', v_total,
    'remaining_stock', v_have - p_quantity, 'low_stock_warning', (v_have - p_quantity) <= v_product.low_stock_threshold);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.log_site_event(p_kind text, p_key text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_key text := lower(left(btrim(regexp_replace(coalesce(p_key, ''), '\s+', ' ', 'g')), 60));
  v_day date := (now() at time zone 'Africa/Nairobi')::date;
begin
  if p_kind not in ('view', 'search', 'search_none', 'quote', 'visit', 'heard', 'share') or v_key = '' then return; end if;
  if p_kind = 'view' and v_key !~ '^[0-9]{1,12}$' then return; end if;
  if p_kind = 'share' and v_key !~ '^[0-9]{1,12}$' then return; end if;
  if p_kind = 'heard' and v_key not in ('google', 'facebook', 'whatsapp', 'friend', 'fundi', 'poster', 'radio', 'passing', 'other') then return; end if;
  if not exists (select 1 from site_events where day = v_day and kind = p_kind and key = v_key)
     and (select count(*) from site_events where day = v_day) >= 3000 then return; end if;
  insert into site_events (day, kind, key, hits) values (v_day, p_kind, v_key, 1)
  on conflict (day, kind, key) do update set hits = site_events.hits + 1;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.loyalty_balance(p_customer_id bigint)
 RETURNS json
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare l jsonb; c customers%rowtype; v_spent numeric; v_used numeric; v_pct numeric; v_since timestamptz;
begin
  select loyalty into l from site_settings where id = 1;
  if l is null or coalesce((l->>'enabled')::boolean, false) = false then return json_build_object('enabled', false); end if;
  select * into c from customers where id = p_customer_id;
  if not found then raise exception 'CUSTOMER_NOT_FOUND'; end if;
  v_pct := least(greatest(coalesce((l->>'percent')::numeric, 1), 0), 20);
  v_since := coalesce((l->>'since')::timestamptz, '2000-01-01'::timestamptz);
  if c.customer_type = 'trade' then return json_build_object('enabled', true, 'trade', true, 'value', 0, 'percent', v_pct); end if;
  select coalesce(sum(total_amount), 0) into v_spent from orders
    where customer_id = p_customer_id and order_status <> 'cancelled' and payment_status = 'paid' and created_at >= v_since;
  select coalesce(sum(amount), 0) into v_used from customer_deposits where customer_id = p_customer_id and kind = 'in' and method = 'points';
  return json_build_object('enabled', true, 'trade', false, 'percent', v_pct, 'spent', v_spent,
    'value', greatest(0, floor(v_spent * v_pct / 100) - v_used), 'used', v_used);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.main_branch_id()
 RETURNS bigint
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select id from branches where is_main limit 1;
$function$
;
CREATE OR REPLACE FUNCTION public.make_offcut(p_parent_id bigint, p_length numeric, p_price numeric, p_branch_id bigint, p_note text, p_by bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.money_in(p_from date, p_to date, p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(method text, amount numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.mpesa_recorded(p_from date, p_to date, p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(source text, ref text, amount numeric, at timestamp with time zone, mpesa_ref text, who text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.pay_customer(p_customer_id bigint, p_amount numeric, p_method text, p_note text, p_by bigint, p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_left numeric := round(p_amount, 2); v_balance numeric; v_order orders%rowtype; v_part numeric; v_settled int := 0;
  v_branch bigint := coalesce(p_branch_id, main_branch_id());
begin
  if v_left is null or v_left <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  if not exists (select 1 from customers where id = p_customer_id) then raise exception 'CUSTOMER_NOT_FOUND'; end if;
  perform 1 from customers where id = p_customer_id for update;
  select balance into v_balance from customer_balances(p_customer_id);
  if v_left > coalesce(v_balance, 0) then raise exception 'OVERPAYMENT:%', coalesce(v_balance, 0); end if;
  for v_order in select * from orders
    where customer_id = p_customer_id and order_status <> 'cancelled' and amount_paid < total_amount
    order by created_at, id loop
    exit when v_left <= 0;
    v_part := least(v_left, v_order.total_amount - v_order.amount_paid);
    perform record_order_payment(v_order.id, v_part, coalesce(p_note, 'Customer payment'), p_by, p_method, v_branch);
    v_left := v_left - v_part; v_settled := v_settled + 1;
  end loop;
  if v_left > 0 then
    insert into credit_payments (customer_id, amount, note, recorded_by, method, branch_id)
    values (p_customer_id, v_left, nullif(left(p_note, 500), ''), p_by, p_method, v_branch);
  end if;
  select balance into v_balance from customer_balances(p_customer_id);
  return json_build_object('orders_paid_towards', v_settled, 'balance', coalesce(v_balance, 0));
end;
$function$
;
CREATE OR REPLACE FUNCTION public.points_to_deposit(p_customer_id bigint, p_by bigint, p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare b json; v numeric;
begin
  perform 1 from customers where id = p_customer_id for update;
  b := loyalty_balance(p_customer_id);
  if not coalesce((b->>'enabled')::boolean, false) then raise exception 'LOYALTY_OFF'; end if;
  v := coalesce((b->>'value')::numeric, 0);
  if v < 1 then raise exception 'NO_POINTS'; end if;
  insert into customer_deposits (customer_id, kind, amount, method, note, branch_id, recorded_by)
  values (p_customer_id, 'in', v, 'points', 'Loyalty points', coalesce(p_branch_id, main_branch_id()), p_by);
  return json_build_object('converted', v, 'deposit', deposit_balance(p_customer_id));
end;
$function$
;
CREATE OR REPLACE FUNCTION public.price_history(p_product_id bigint)
 RETURNS TABLE(supplier_id bigint, supplier_name text, last_cost numeric, last_date date, lowest_cost numeric, times integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select s.id, coalesce(s.name, 'No supplier recorded'),
    (array_agg(pi.unit_cost order by p.purchased_on desc, p.id desc))[1],
    max(p.purchased_on), min(pi.unit_cost), count(*)::int
  from purchase_items pi join purchases p on p.id = pi.purchase_id left join suppliers s on s.id = p.supplier_id
  where pi.product_id = p_product_id
  group by s.id, s.name order by min(pi.unit_cost);
$function$
;
CREATE OR REPLACE FUNCTION public.product_initial_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if new.stock_quantity > 0 then
    insert into branch_stock (branch_id, product_id, quantity) values (main_branch_id(), new.id, new.stock_quantity)
    on conflict (branch_id, product_id) do update set quantity = excluded.quantity;
  end if;
  return null;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.quote_accept(p_token text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.quote_public(p_token text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.receive_purchase(p_supplier_id bigint, p_items jsonb, p_invoice_ref text, p_amount_paid numeric, p_notes text, p_receipt_url text, p_by bigint, p_method text DEFAULT 'cash'::text, p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_branch bigint := coalesce(p_branch_id, main_branch_id());
  v_purchase_id bigint; v_item jsonb; v_product products%rowtype;
  v_qty numeric(12,2); v_cost numeric(12,2); v_total numeric(12,2) := 0; v_after numeric(12,2); v_all numeric(12,2);
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'NO_ITEMS'; end if;
  if p_supplier_id is not null and not exists (select 1 from suppliers where id = p_supplier_id) then raise exception 'SUPPLIER_NOT_FOUND'; end if;
  insert into purchases (supplier_id, invoice_ref, notes, receipt_url, recorded_by, branch_id)
  values (p_supplier_id, nullif(left(p_invoice_ref, 80), ''), nullif(left(p_notes, 1000), ''), p_receipt_url, p_by, v_branch)
  returning id into v_purchase_id;
  for v_item in select value from jsonb_array_elements(p_items) order by (value->>'product_id')::bigint loop
    v_qty := round((v_item->>'quantity')::numeric, 2);
    v_cost := round((v_item->>'unit_cost')::numeric, 2);
    if v_qty is null or v_qty <= 0 then raise exception 'INVALID_QUANTITY'; end if;
    if v_cost is null or v_cost < 0 then raise exception 'INVALID_COST'; end if;
    select * into v_product from products where id = (v_item->>'product_id')::bigint for update;
    if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
    v_all := greatest(v_product.stock_quantity, 0) + v_qty;
    -- Weighted-average buying price across all branches keeps profit honest.
    update products set cost_price = case when v_all > 0
        then round((greatest(v_product.stock_quantity, 0) * v_product.cost_price + v_qty * v_cost) / v_all, 2) else v_cost end,
      updated_at = now()
    where id = v_product.id;
    v_after := branch_stock_change(v_branch, v_product.id, v_qty);
    insert into purchase_items (purchase_id, product_id, product_name, quantity, unit_cost, line_total)
    values (v_purchase_id, v_product.id, v_product.name, v_qty, v_cost, round(v_qty * v_cost, 2));
    insert into stock_movements (product_id, change, stock_after, reason, ref, recorded_by, branch_id)
    values (v_product.id, v_qty, v_after, 'purchase', 'PUR-' || v_purchase_id, p_by, v_branch);
    v_total := v_total + round(v_qty * v_cost, 2);
  end loop;
  update purchases set total_amount = v_total where id = v_purchase_id;
  if coalesce(p_amount_paid, 0) > 0 then
    if p_supplier_id is null then raise exception 'SUPPLIER_REQUIRED_FOR_PAYMENT'; end if;
    if p_amount_paid > v_total then raise exception 'OVERPAYMENT:%', v_total; end if;
    insert into supplier_payments (supplier_id, purchase_id, amount, method, note, recorded_by, branch_id)
    values (p_supplier_id, v_purchase_id, p_amount_paid, p_method, 'Paid on delivery', p_by, v_branch);
    update purchases set amount_paid = p_amount_paid where id = v_purchase_id;
  end if;
  return json_build_object('purchase_id', v_purchase_id, 'total_amount', v_total, 'amount_paid', coalesce(p_amount_paid, 0));
end;
$function$
;
CREATE OR REPLACE FUNCTION public.record_order_payment(p_order_id bigint, p_amount numeric, p_note text, p_recorded_by bigint, p_method text DEFAULT NULL::text, p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS orders
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_order orders%rowtype; v_remaining numeric;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  select * into v_order from orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.order_status = 'cancelled' then raise exception 'ORDER_CANCELLED'; end if;
  v_remaining := v_order.total_amount - v_order.amount_paid;
  if p_amount > v_remaining then raise exception 'OVERPAYMENT:%', v_remaining; end if;
  insert into order_payments (order_id, amount, note, recorded_by, method, branch_id)
  values (p_order_id, p_amount, nullif(left(p_note, 500), ''), p_recorded_by,
          coalesce(nullif(p_method, ''), case when v_order.payment_method in ('cash', 'mpesa', 'bank') then v_order.payment_method end),
          coalesce(p_branch_id, v_order.branch_id, main_branch_id()));
  update orders set amount_paid = amount_paid + p_amount,
    payment_status = case when amount_paid + p_amount >= total_amount then 'paid' else 'partial' end,
    updated_at = now()
  where id = p_order_id returning * into v_order;
  return v_order;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.record_supplier_payment(p_supplier_id bigint, p_purchase_id bigint, p_amount numeric, p_note text, p_by bigint, p_method text DEFAULT 'cash'::text, p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_purchase purchases%rowtype;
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
  insert into supplier_payments (supplier_id, purchase_id, amount, method, note, recorded_by, branch_id)
  values (p_supplier_id, p_purchase_id, p_amount, p_method, nullif(left(p_note, 500), ''), p_by, coalesce(p_branch_id, main_branch_id()));
  return json_build_object('ok', true);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.reorder_by_supplier(p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(product_id bigint, name text, unit text, stock numeric, suggested_qty numeric, days_left numeric, supplier_id bigint, supplier_name text, supplier_phone text, last_cost numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select r.product_id, r.name, r.unit, r.stock, r.suggested_qty, r.days_left, s.id, s.name, s.phone, lp.unit_cost
  from reorder_suggestions(30, 30, p_branch_id) r
  left join lateral (select pu.supplier_id, pi.unit_cost from purchase_items pi join purchases pu on pu.id = pi.purchase_id
                     where pi.product_id = r.product_id order by pu.purchased_on desc, pu.id desc limit 1) lp on true
  left join suppliers s on s.id = lp.supplier_id
  where r.suggested_qty > 0
  order by s.name nulls last, r.days_left;
$function$
;
CREATE OR REPLACE FUNCTION public.reorder_suggestions(p_days integer DEFAULT 30, p_cover_days integer DEFAULT 30, p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(product_id bigint, name text, unit text, stock numeric, sold numeric, per_day numeric, days_left numeric, suggested_qty numeric, low_stock_threshold numeric, other_branches numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with sold as (
    select oi.product_id, sum(oi.quantity) qty from order_items oi join orders o on o.id = oi.order_id
    where o.order_status <> 'cancelled' and o.created_at >= now() - make_interval(days => greatest(p_days, 1))
      and (p_branch_id is null or o.branch_id = p_branch_id)
    group by oi.product_id),
  here as (
    select p.id, case when p_branch_id is null then p.stock_quantity
      else coalesce((select quantity from branch_stock where branch_id = p_branch_id and product_id = p.id), 0) end qty
    from products p)
  select p.id, p.name, p.unit, h.qty, coalesce(s.qty, 0), round(coalesce(s.qty, 0) / greatest(p_days, 1), 2),
         case when coalesce(s.qty, 0) > 0 then round(h.qty / (s.qty / greatest(p_days, 1)), 1) end,
         greatest(0, ceil(coalesce(s.qty, 0) / greatest(p_days, 1) * p_cover_days - h.qty), ceil(2 * p.low_stock_threshold - h.qty)),
         p.low_stock_threshold,
         case when p_branch_id is null then 0 else p.stock_quantity - h.qty end
  from products p join here h on h.id = p.id left join sold s on s.product_id = p.id
  where p.is_active and (h.qty <= p.low_stock_threshold or (coalesce(s.qty, 0) > 0 and h.qty / (s.qty / greatest(p_days, 1)) < 14))
  order by case when coalesce(s.qty, 0) > 0 then h.qty / (s.qty / greatest(p_days, 1)) else 9999 end, h.qty;
$function$
;
CREATE OR REPLACE FUNCTION public.reserve_items(p_name text, p_phone text, p_branch_id bigint, p_items jsonb, p_note text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_name text := left(btrim(coalesce(p_name, '')), 80);
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g');
  v_items jsonb := '[]'::jsonb; v_item jsonb; v_product products%rowtype; v_qty numeric(12,2); v_id bigint;
begin
  if length(v_name) < 2 then raise exception 'NAME_REQUIRED'; end if;
  if v_phone !~ '^(\+?254|0)?[17][0-9]{8}$' then raise exception 'PHONE_INVALID'; end if;
  if p_branch_id is not null and not exists (select 1 from branches where id = p_branch_id and is_active) then raise exception 'BRANCH_NOT_FOUND'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 20 then raise exception 'ITEMS_INVALID'; end if;
  -- Flood protection: per phone number and for the whole site.
  if (select count(*) from web_orders where phone = v_phone and created_at > now() - interval '1 hour') >= 3 then raise exception 'TOO_MANY'; end if;
  if (select count(*) from web_orders where created_at > now() - interval '10 minutes') >= 30 then raise exception 'BUSY'; end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := round((v_item->>'quantity')::numeric, 2);
    if v_qty is null or v_qty <= 0 or v_qty > 10000 then raise exception 'ITEMS_INVALID'; end if;
    select * into v_product from products where id = (v_item->>'product_id')::bigint and is_active;
    if not found then raise exception 'ITEMS_INVALID'; end if;
    v_items := v_items || jsonb_build_object('product_id', v_product.id, 'name', v_product.name, 'quantity', v_qty,
                                             'unit', v_product.unit, 'price', v_product.price);
  end loop;
  insert into web_orders (customer_name, phone, branch_id, items, note)
  values (v_name, v_phone, coalesce(p_branch_id, main_branch_id()), v_items, nullif(left(btrim(coalesce(p_note, '')), 300), ''))
  returning id into v_id;
  return json_build_object('reservation', 'R-' || v_id);
exception
  when invalid_text_representation or numeric_value_out_of_range then raise exception 'ITEMS_INVALID';
end;
$function$
;
CREATE OR REPLACE FUNCTION public.return_items(p_order_id bigint, p_lines jsonb, p_refund text, p_reason text, p_by bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.review_customer(p_token text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare c customers%rowtype;
begin
  if p_token is null or length(p_token) < 24 then raise exception 'NOT_FOUND'; end if;
  select * into c from customers where portal_token = p_token;
  if not found then raise exception 'NOT_FOUND'; end if;
  return json_build_object('first_name', split_part(btrim(c.name), ' ', 1),
    'already', exists (select 1 from reviews where customer_id = c.id and created_at > now() - interval '30 days'));
end;
$function$
;
CREATE OR REPLACE FUNCTION public.roll_status(p_branch_id bigint)
 RETURNS TABLE(roll_id bigint, product_id bigint, product_name text, unit text, label text, length numeric, remaining numeric, added_at timestamp with time zone, stock numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with r as (
    select r.*, coalesce((select quantity from branch_stock where branch_id = r.branch_id and product_id = r.product_id), 0) stock,
      coalesce(sum(r.length) over (partition by r.product_id order by r.added_at desc, r.id desc rows between unbounded preceding and 1 preceding), 0) newer
    from rolls r where r.branch_id = coalesce(p_branch_id, main_branch_id()))
  select r.id, r.product_id, p.name, p.unit, r.label, r.length, greatest(0, least(r.length, r.stock - r.newer)), r.added_at, r.stock
  from r join products p on p.id = r.product_id order by p.name, r.added_at;
$function$
;
CREATE OR REPLACE FUNCTION public.sales_summary(p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_today date := ke_date(now()); v_result json;
begin
  with combined as (
    select 's' || id as txn, total_amount as amt, (unit_price - unit_cost) * quantity as profit, ke_date(sold_at) as d
    from sales where p_branch_id is null or p_branch_id = main_branch_id()
    union all
    select 'o' || o.id, oi.line_total, (oi.unit_price - oi.unit_cost) * oi.quantity, ke_date(o.created_at)
    from order_items oi join orders o on o.id = oi.order_id
    where o.order_status <> 'cancelled' and (p_branch_id is null or o.branch_id = p_branch_id)
  )
  select json_build_object(
    'today', json_build_object('revenue', coalesce(sum(amt) filter (where d = v_today), 0),
      'profit', coalesce(sum(profit) filter (where d = v_today), 0), 'transactions', count(distinct txn) filter (where d = v_today)),
    'last_7_days', json_build_object('revenue', coalesce(sum(amt) filter (where d > v_today - 7), 0),
      'profit', coalesce(sum(profit) filter (where d > v_today - 7), 0), 'transactions', count(distinct txn) filter (where d > v_today - 7)),
    'this_month', json_build_object('revenue', coalesce(sum(amt) filter (where date_trunc('month', d) = date_trunc('month', v_today)), 0),
      'profit', coalesce(sum(profit) filter (where date_trunc('month', d) = date_trunc('month', v_today)), 0),
      'transactions', count(distinct txn) filter (where date_trunc('month', d) = date_trunc('month', v_today))))
  into v_result from combined;
  return v_result;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.sales_trends(p_days integer DEFAULT 30, p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS json
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with lines as (
    select o.id order_id, o.created_at at time zone 'Africa/Nairobi' ts, oi.line_total revenue,
           (oi.unit_price - oi.unit_cost) * oi.quantity profit, p.category, o.payment_method,
           greatest(0, (coalesce(oi.list_price, oi.unit_price) - oi.unit_price) * oi.quantity) discount
    from order_items oi join orders o on o.id = oi.order_id left join products p on p.id = oi.product_id
    where o.order_status <> 'cancelled' and not o.is_opening_balance
      and o.created_at >= (ke_date(now()) - greatest(least(coalesce(p_days, 30), 365), 7) + 1)::timestamp at time zone 'Africa/Nairobi'
      and (p_branch_id is null or o.branch_id = p_branch_id)
  ),
  days as (
    select d::date d from generate_series(ke_date(now()) - greatest(least(coalesce(p_days, 30), 365), 7) + 1, ke_date(now()), interval '1 day') d
  )
  select json_build_object(
    'days', (select json_agg(json_build_object('date', d.d, 'revenue', coalesce(x.revenue, 0), 'profit', coalesce(x.profit, 0), 'sales', coalesce(x.sales, 0)) order by d.d)
             from days d left join (select ts::date d, sum(revenue) revenue, sum(profit) profit, count(distinct order_id) sales from lines group by 1) x on x.d = d.d),
    'weekdays', (select coalesce(json_agg(json_build_object('dow', dow, 'revenue', revenue, 'sales', sales) order by dow), '[]'::json)
                 from (select extract(isodow from ts)::int dow, sum(revenue) revenue, count(distinct order_id) sales from lines group by 1) w),
    'hours', (select coalesce(json_agg(json_build_object('hour', h, 'revenue', revenue, 'sales', sales) order by h), '[]'::json)
              from (select extract(hour from ts)::int h, sum(revenue) revenue, count(distinct order_id) sales from lines group by 1) hh),
    'categories', (select coalesce(json_agg(json_build_object('category', category, 'revenue', revenue, 'profit', profit) order by revenue desc), '[]'::json)
                   from (select coalesce(category, 'Other') category, sum(revenue) revenue, sum(profit) profit from lines group by 1) c),
    'methods', (select coalesce(json_agg(json_build_object('method', payment_method, 'revenue', revenue) order by revenue desc), '[]'::json)
                from (select payment_method, sum(revenue) revenue from lines group by 1) m),
    'discounts', (select coalesce(sum(discount), 0) from lines)
  );
$function$
;
CREATE OR REPLACE FUNCTION public.site_info()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.site_stats(p_days integer DEFAULT 30)
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with ev as (select * from site_events where day > (now() at time zone 'Africa/Nairobi')::date - greatest(1, least(coalesce(p_days, 30), 365)))
  select json_build_object(
    'days', greatest(1, least(coalesce(p_days, 30), 365)),
    'visits', (select coalesce(sum(hits), 0) from ev where kind = 'visit'),
    'quotes', (select coalesce(sum(hits), 0) from ev where kind = 'quote'),
    'top_viewed', (select coalesce(json_agg(t), '[]'::json) from (
        select p.id, p.name, sum(e.hits) hits from ev e join products p on p.id = e.key::bigint
        where e.kind = 'view' group by p.id, p.name order by hits desc limit 15) t),
    'top_searches', (select coalesce(json_agg(t), '[]'::json) from (
        select key, sum(hits) hits from ev where kind = 'search' group by key order by hits desc limit 15) t),
    'not_found', (select coalesce(json_agg(t), '[]'::json) from (
        select key, sum(hits) hits from ev where kind = 'search_none' group by key order by hits desc limit 15) t)
  );
$function$
;
CREATE OR REPLACE FUNCTION public.slow_stock(p_days integer, p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(id bigint, name text, unit text, category text, stock numeric, cost_price numeric, price numeric, regular_price numeric, sale_until date, stock_value numeric, last_sold timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with st as (select product_id, sum(quantity) qty from branch_stock where p_branch_id is null or branch_id = p_branch_id group by product_id),
  sold as (select oi.product_id, max(o.created_at) last_at from order_items oi join orders o on o.id = oi.order_id
           where o.order_status <> 'cancelled' group by oi.product_id)
  select p.id, p.name, p.unit, p.category, st.qty, p.cost_price, p.price, p.regular_price, p.sale_until,
         round(st.qty * p.cost_price, 2), sold.last_at
  from products p join st on st.product_id = p.id left join sold on sold.product_id = p.id
  where p.is_active and st.qty > 0 and p.created_at < now() - make_interval(days => greatest(p_days, 1))
    and (sold.last_at is null or sold.last_at < now() - make_interval(days => greatest(p_days, 1)))
  order by st.qty * p.cost_price desc limit 100;
$function$
;
CREATE OR REPLACE FUNCTION public.staff_performance(p_from date, p_to date)
 RETURNS TABLE(admin_id bigint, name text, role text, sales numeric, transactions bigint, discounts numeric, returns numeric, jobs_done bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select a.id, coalesce(a.full_name, a.username), a.role,
    coalesce((select sum(o.total_amount) from orders o where o.created_by = a.id and o.order_status <> 'cancelled' and not o.is_opening_balance and ke_date(o.created_at) between p_from and p_to), 0),
    (select count(*) from orders o where o.created_by = a.id and o.order_status <> 'cancelled' and not o.is_opening_balance and ke_date(o.created_at) between p_from and p_to),
    coalesce((select sum((l.details->>'discount')::numeric) from activity_log l where l.admin_id = a.id and l.action = 'discount_given' and ke_date(l.at) between p_from and p_to), 0),
    coalesce((select sum(r.amount) from sale_returns r where r.recorded_by = a.id and ke_date(r.created_at) between p_from and p_to), 0),
    (select count(*) from jobs j where j.created_by = a.id and j.status = 'collected' and ke_date(j.collected_at) between p_from and p_to)
  from admins a where a.is_active order by 4 desc;
$function$
;
CREATE OR REPLACE FUNCTION public.stock_count_apply(p_count_id bigint, p_by bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.stock_count_save(p_count_id bigint, p_lines jsonb)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_status text; v_n int;
begin
  select status into v_status from stock_counts where id = p_count_id for update;
  if not found then raise exception 'COUNT_NOT_FOUND'; end if;
  if v_status <> 'open' then raise exception 'COUNT_CLOSED'; end if;
  update stock_count_lines l set counted = round((x->>'counted')::numeric, 2)
  from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) x
  where l.count_id = p_count_id and l.product_id = (x->>'product_id')::bigint
    and (x->>'counted' is null or (x->>'counted')::numeric >= 0);
  get diagnostics v_n = row_count;
  return json_build_object('saved', v_n, 'counted', (select count(*) from stock_count_lines where count_id = p_count_id and counted is not null),
    'total', (select count(*) from stock_count_lines where count_id = p_count_id));
end;
$function$
;
CREATE OR REPLACE FUNCTION public.stock_count_start(p_branch_id bigint, p_category text, p_by bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.submit_review(p_token text, p_rating integer, p_comment text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare c customers%rowtype; v_job bigint;
begin
  if p_token is null or length(p_token) < 24 then raise exception 'NOT_FOUND'; end if;
  select * into c from customers where portal_token = p_token;
  if not found then raise exception 'NOT_FOUND'; end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then raise exception 'RATING_INVALID'; end if;
  if exists (select 1 from reviews where customer_id = c.id and created_at > now() - interval '30 days') then raise exception 'ALREADY'; end if;
  select id into v_job from jobs where customer_id = c.id and status = 'collected' order by collected_at desc nulls last limit 1;
  insert into reviews (customer_id, job_id, name, rating, comment)
  values (c.id, v_job, left(split_part(btrim(c.name), ' ', 1), 40), p_rating, nullif(left(btrim(coalesce(p_comment, '')), 600), ''));
  return json_build_object('ok', true);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.supplier_balances()
 RETURNS TABLE(supplier_id bigint, total_purchased numeric, total_paid numeric, balance numeric, last_purchase date)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select s.id,
         coalesce((select sum(total_amount) from purchases p where p.supplier_id = s.id), 0),
         coalesce((select sum(amount) from supplier_payments sp where sp.supplier_id = s.id), 0),
         coalesce((select sum(total_amount) from purchases p where p.supplier_id = s.id), 0)
           - coalesce((select sum(amount) from supplier_payments sp where sp.supplier_id = s.id), 0),
         (select max(purchased_on) from purchases p where p.supplier_id = s.id)
  from suppliers s;
$function$
;
CREATE OR REPLACE FUNCTION public.sync_product_total()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_pid bigint;
begin
  perform set_config('baraka.stock_sync', '1', true);
  for v_pid in select distinct x from unnest(array[
      case when tg_op <> 'INSERT' then old.product_id end,
      case when tg_op <> 'DELETE' then new.product_id end]) x where x is not null loop
    update products set stock_quantity = coalesce((select sum(quantity) from branch_stock where product_id = v_pid), 0),
                        updated_at = now()
    where id = v_pid;
  end loop;
  perform set_config('baraka.stock_sync', '0', true);
  return null;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.top_products(p_days integer DEFAULT 30, p_limit integer DEFAULT 10, p_order_by text DEFAULT 'revenue'::text, p_branch_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(product_id bigint, product_name text, total_qty numeric, total_revenue numeric, total_profit numeric)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  return query
  with combined as (
    select s.product_id, s.product_name, s.quantity::numeric as quantity, s.total_amount as revenue,
           (s.unit_price - s.unit_cost) * s.quantity as profit, s.sold_at as ts
    from sales s where p_branch_id is null or p_branch_id = main_branch_id()
    union all
    select oi.product_id, oi.product_name, oi.quantity, oi.line_total, (oi.unit_price - oi.unit_cost) * oi.quantity, o.created_at
    from order_items oi join orders o on o.id = oi.order_id
    where o.order_status <> 'cancelled' and (p_branch_id is null or o.branch_id = p_branch_id)
  )
  select c.product_id, max(c.product_name), sum(c.quantity), sum(c.revenue), sum(c.profit)
  from combined c
  where ke_date(c.ts) > ke_date(now()) - least(greatest(coalesce(p_days, 30), 1), 3650)
  group by c.product_id
  order by case when p_order_by = 'quantity' then sum(c.quantity) else sum(c.revenue) end desc
  limit least(greatest(coalesce(p_limit, 10), 1), 100);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.track_order(p_ref text, p_phone text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_ref text := upper(regexp_replace(coalesce(p_ref, ''), '\s', '', 'g'));
  v_phone text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 9);
  v_id bigint; m text[]; r record;
begin
  if length(v_phone) < 9 then raise exception 'NOT_FOUND'; end if;
  m := regexp_match(v_ref, '^(R|V|JOB|LB|D)-?([0-9]{1,12})$');
  if m is null then raise exception 'NOT_FOUND'; end if;
  v_id := m[2]::bigint;
  if m[1] in ('R', 'V') then
    select * into r from web_orders w where w.id = v_id and w.kind = case m[1] when 'R' then 'reserve' else 'visit' end
      and right(regexp_replace(w.phone, '\D', '', 'g'), 9) = v_phone;
    if found then
      return json_build_object('type', case when r.kind = 'visit' then 'visit' else 'reservation' end, 'ref', m[1] || '-' || r.id,
        'status', r.status, 'items', (select coalesce(json_agg(json_build_object('name', i->>'name', 'quantity', (i->>'quantity')::numeric, 'unit', i->>'unit')), '[]'::json)
                                      from jsonb_array_elements(r.items) i),
        'branch', (select name from branches where id = r.branch_id), 'date', (r.created_at at time zone 'Africa/Nairobi')::date);
    end if;
  elsif m[1] = 'JOB' then
    select * into r from jobs j where j.id = v_id and right(regexp_replace(coalesce(j.phone, ''), '\D', '', 'g'), 9) = v_phone;
    if found then
      return json_build_object('type', 'job', 'ref', 'JOB-' || r.id, 'status', r.status, 'title', r.title, 'due', r.due_date,
        'total', r.quoted_amount, 'paid', r.amount_paid, 'branch', (select name from branches where id = r.branch_id));
    end if;
  elsif m[1] = 'LB' then
    select * into r from layaways l where l.id = v_id and right(regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'), 9) = v_phone;
    if found then
      return json_build_object('type', 'layaway', 'ref', 'LB-' || r.id, 'status', r.status, 'due', r.due_date,
        'total', r.total_amount, 'paid', r.amount_paid,
        'items', (select coalesce(json_agg(json_build_object('name', i->>'name', 'quantity', (i->>'quantity')::numeric)), '[]'::json) from jsonb_array_elements(r.items) i));
    end if;
  else
    select * into r from deliveries d where d.id = v_id and right(regexp_replace(coalesce(d.phone, ''), '\D', '', 'g'), 9) = v_phone;
    if found then
      return json_build_object('type', 'delivery', 'ref', 'D-' || r.id, 'status', r.status, 'scheduled', r.scheduled_for,
        'items', r.items_note, 'delivered_at', r.delivered_at);
    end if;
  end if;
  raise exception 'NOT_FOUND';
end;
$function$
;
CREATE OR REPLACE FUNCTION public.transfer_stock(p_from bigint, p_to bigint, p_items jsonb, p_note text, p_by bigint)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_id bigint; v_item jsonb; v_qty numeric(12,2); v_have numeric(12,2); v_name text; v_after numeric(12,2);
begin
  if p_from = p_to then raise exception 'SAME_BRANCH'; end if;
  if not exists (select 1 from branches where id = p_from and is_active) or not exists (select 1 from branches where id = p_to and is_active) then
    raise exception 'BRANCH_NOT_FOUND';
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'NO_ITEMS'; end if;
  insert into stock_transfers (from_branch_id, to_branch_id, note, recorded_by)
  values (p_from, p_to, nullif(left(p_note, 500), ''), p_by) returning id into v_id;
  for v_item in select value from jsonb_array_elements(p_items) order by (value->>'product_id')::bigint loop
    v_qty := round((v_item->>'quantity')::numeric, 2);
    if v_qty is null or v_qty <= 0 then raise exception 'INVALID_QUANTITY'; end if;
    select name into v_name from products where id = (v_item->>'product_id')::bigint;
    if v_name is null then raise exception 'PRODUCT_NOT_FOUND'; end if;
    select coalesce((select quantity from branch_stock where branch_id = p_from and product_id = (v_item->>'product_id')::bigint for update), 0) into v_have;
    if v_have < v_qty then raise exception 'INSUFFICIENT_STOCK:%:%', v_name, v_have; end if;
    v_after := branch_stock_change(p_from, (v_item->>'product_id')::bigint, -v_qty);
    insert into stock_movements (product_id, change, stock_after, reason, ref, recorded_by, branch_id)
    values ((v_item->>'product_id')::bigint, -v_qty, v_after, 'transfer_out', 'TR-' || v_id, p_by, p_from);
    v_after := branch_stock_change(p_to, (v_item->>'product_id')::bigint, v_qty);
    insert into stock_movements (product_id, change, stock_after, reason, ref, recorded_by, branch_id)
    values ((v_item->>'product_id')::bigint, v_qty, v_after, 'transfer_in', 'TR-' || v_id, p_by, p_to);
    insert into stock_transfer_items (transfer_id, product_id, product_name, quantity)
    values (v_id, (v_item->>'product_id')::bigint, v_name, v_qty);
  end loop;
  return json_build_object('transfer_id', v_id);
end;
$function$
;

-- ===DEFAULTS===
alter table public.activity_log alter column at set default now();
alter table public.activity_log alter column id set default nextval('activity_log_id_seq'::regclass);
alter table public.admins alter column created_at set default now();
alter table public.admins alter column is_active set default true;
alter table public.admins alter column pin_failures set default 0;
alter table public.admins alter column role set default 'manager'::text;
alter table public.admins alter column token_version set default 0;
alter table public.bills alter column created_at set default now();
alter table public.bills alter column id set default nextval('bills_id_seq'::regclass);
alter table public.bills alter column is_active set default true;
alter table public.bills alter column method set default 'cash'::text;
alter table public.branch_stock alter column quantity set default 0;
alter table public.branches alter column created_at set default now();
alter table public.branches alter column is_active set default true;
alter table public.branches alter column is_main set default false;
alter table public.cash_counts alter column branch_id set default main_branch_id();
alter table public.cash_counts alter column created_at set default now();
alter table public.cash_counts alter column expected_mpesa set default 0;
alter table public.cash_counts alter column opening_float set default 0;
alter table public.client_errors alter column at set default now();
alter table public.client_errors alter column id set default nextval('client_errors_id_seq'::regclass);
alter table public.credit_payments alter column paid_at set default now();
alter table public.customer_deposits alter column created_at set default now();
alter table public.customer_deposits alter column id set default nextval('customer_deposits_id_seq'::regclass);
alter table public.customers alter column created_at set default now();
alter table public.customers alter column credit_limit set default 0;
alter table public.customers alter column customer_type set default 'retail'::text;
alter table public.customers alter column no_marketing set default false;
alter table public.customers alter column payment_terms_days set default 30;
alter table public.deliveries alter column branch_id set default main_branch_id();
alter table public.deliveries alter column created_at set default now();
alter table public.deliveries alter column fee set default 0;
alter table public.deliveries alter column status set default 'pending'::text;
alter table public.designs alter column created_at set default now();
alter table public.designs alter column id set default nextval('designs_id_seq'::regclass);
alter table public.designs alter column is_published set default true;
alter table public.designs alter column sort set default 0;
alter table public.expenses alter column branch_id set default main_branch_id();
alter table public.expenses alter column created_at set default now();
alter table public.expenses alter column paid_via set default 'cash'::text;
alter table public.expenses alter column spent_on set default ((now() AT TIME ZONE 'Africa/Nairobi'::text))::date;
alter table public.gallery alter column created_at set default now();
alter table public.gallery alter column id set default nextval('gallery_id_seq'::regclass);
alter table public.gallery alter column is_published set default true;
alter table public.gallery alter column sort set default 0;
alter table public.job_materials alter column added_at set default now();
alter table public.job_materials alter column unit_cost set default 0;
alter table public.job_payments alter column paid_at set default now();
alter table public.job_photos alter column created_at set default now();
alter table public.job_photos alter column id set default nextval('job_photos_id_seq'::regclass);
alter table public.job_photos alter column published set default false;
alter table public.jobs alter column amount_paid set default 0;
alter table public.jobs alter column branch_id set default main_branch_id();
alter table public.jobs alter column created_at set default now();
alter table public.jobs alter column labour_cost set default 0;
alter table public.jobs alter column quoted_amount set default 0;
alter table public.jobs alter column status set default 'new'::text;
alter table public.jobs alter column updated_at set default now();
alter table public.layaway_payments alter column kind set default 'payment'::text;
alter table public.layaway_payments alter column paid_at set default now();
alter table public.layaways alter column amount_paid set default 0;
alter table public.layaways alter column branch_id set default main_branch_id();
alter table public.layaways alter column created_at set default now();
alter table public.layaways alter column status set default 'active'::text;
alter table public.layaways alter column updated_at set default now();
alter table public.login_attempts alter column attempted_at set default now();
alter table public.message_log alter column sent_at set default now();
alter table public.mpesa_payments alter column created_at set default now();
alter table public.mpesa_payments alter column id set default nextval('mpesa_payments_id_seq'::regclass);
alter table public.mpesa_payments alter column status set default 'pending'::text;
alter table public.order_items alter column unit_cost set default 0;
alter table public.order_payments alter column paid_at set default now();
alter table public.order_refunds alter column refunded_at set default now();
alter table public.orders alter column amount_paid set default 0;
alter table public.orders alter column branch_id set default main_branch_id();
alter table public.orders alter column created_at set default now();
alter table public.orders alter column customer_name set default 'Walk-in Customer'::text;
alter table public.orders alter column is_opening_balance set default false;
alter table public.orders alter column order_status set default 'completed'::text;
alter table public.orders alter column payment_status set default 'pending'::text;
alter table public.orders alter column subtotal set default 0;
alter table public.orders alter column total_amount set default 0;
alter table public.orders alter column updated_at set default now();
alter table public.product_colours alter column created_at set default now();
alter table public.product_colours alter column id set default nextval('product_colours_id_seq'::regclass);
alter table public.product_colours alter column in_stock set default true;
alter table public.product_colours alter column sort set default 0;
alter table public.products alter column cost_price set default 0;
alter table public.products alter column created_at set default now();
alter table public.products alter column is_active set default true;
alter table public.products alter column low_stock_threshold set default 5;
alter table public.products alter column price_breaks set default '[]'::jsonb;
alter table public.products alter column stock_quantity set default 0;
alter table public.products alter column unit set default 'piece'::text;
alter table public.products alter column units set default '[]'::jsonb;
alter table public.products alter column updated_at set default now();
alter table public.purchases alter column amount_paid set default 0;
alter table public.purchases alter column branch_id set default main_branch_id();
alter table public.purchases alter column created_at set default now();
alter table public.purchases alter column is_opening_balance set default false;
alter table public.purchases alter column purchased_on set default ((now() AT TIME ZONE 'Africa/Nairobi'::text))::date;
alter table public.purchases alter column total_amount set default 0;
alter table public.push_subscriptions alter column created_at set default now();
alter table public.push_subscriptions alter column id set default nextval('push_subscriptions_id_seq'::regclass);
alter table public.quotation_items alter column kind set default 'product'::text;
alter table public.quotation_revisions alter column created_at set default now();
alter table public.quotation_revisions alter column id set default nextval('quotation_revisions_id_seq'::regclass);
alter table public.quotations alter column created_at set default now();
alter table public.quotations alter column customer_name set default 'Walk-in Customer'::text;
alter table public.quotations alter column discount set default 0;
alter table public.quotations alter column follow_ups set default 0;
alter table public.quotations alter column status set default 'draft'::text;
alter table public.quotations alter column total_amount set default 0;
alter table public.quotations alter column updated_at set default now();
alter table public.reviews alter column created_at set default now();
alter table public.reviews alter column id set default nextval('reviews_id_seq'::regclass);
alter table public.reviews alter column is_approved set default false;
alter table public.rolls alter column added_at set default now();
alter table public.rolls alter column id set default nextval('rolls_id_seq'::regclass);
alter table public.sale_returns alter column created_at set default now();
alter table public.sale_returns alter column id set default nextval('sale_returns_id_seq'::regclass);
alter table public.sale_returns alter column refunded set default 0;
alter table public.sales alter column payment_method set default 'cash'::text;
alter table public.sales alter column sold_at set default now();
alter table public.sales alter column unit_cost set default 0;
alter table public.site_events alter column hits set default 0;
alter table public.site_settings alter column alerts set default '{"big_sale": 20000, "cash_short": 200, "big_discount": 500}'::jsonb;
alter table public.site_settings alter column branch_info set default '{}'::jsonb;
alter table public.site_settings alter column commission set default '{"percent": 0}'::jsonb;
alter table public.site_settings alter column delivery set default '[]'::jsonb;
alter table public.site_settings alter column etims set default '{}'::jsonb;
alter table public.site_settings alter column featured set default '[]'::jsonb;
alter table public.site_settings alter column features set default '{"off": []}'::jsonb;
alter table public.site_settings alter column id set default 1;
alter table public.site_settings alter column labour set default '{}'::jsonb;
alter table public.site_settings alter column loyalty set default '{"enabled": false, "percent": 1}'::jsonb;
alter table public.site_settings alter column metres set default '{}'::jsonb;
alter table public.site_settings alter column notice_photos set default '[]'::jsonb;
alter table public.site_settings alter column payment set default '{}'::jsonb;
alter table public.site_settings alter column referral set default '{"amount": 200, "enabled": false}'::jsonb;
alter table public.site_settings alter column updated_at set default now();
alter table public.stock_count_lines alter column unit_cost set default 0;
alter table public.stock_counts alter column id set default nextval('stock_counts_id_seq'::regclass);
alter table public.stock_counts alter column started_at set default now();
alter table public.stock_counts alter column status set default 'open'::text;
alter table public.stock_gaps alter column created_at set default now();
alter table public.stock_gaps alter column id set default nextval('stock_gaps_id_seq'::regclass);
alter table public.stock_movements alter column created_at set default now();
alter table public.stock_transfers alter column created_at set default now();
alter table public.supplier_orders alter column created_at set default now();
alter table public.supplier_orders alter column id set default nextval('supplier_orders_id_seq'::regclass);
alter table public.supplier_orders alter column status set default 'sent'::text;
alter table public.supplier_orders alter column updated_at set default now();
alter table public.supplier_payments alter column paid_at set default now();
alter table public.suppliers alter column created_at set default now();
alter table public.targets alter column branch_id set default 0;
alter table public.web_orders alter column created_at set default now();
alter table public.web_orders alter column deposit_paid set default 0;
alter table public.web_orders alter column kind set default 'reserve'::text;
alter table public.web_orders alter column status set default 'new'::text;
alter table public.web_orders alter column updated_at set default now();
alter table public.worker_entries alter column created_at set default now();
alter table public.worker_entries alter column id set default nextval('worker_entries_id_seq'::regclass);
alter table public.workers alter column created_at set default now();
alter table public.workers alter column daily_rate set default 0;
alter table public.workers alter column id set default nextval('workers_id_seq'::regclass);
alter table public.workers alter column is_active set default true;
alter sequence public.rolls_id_seq owned by public.rolls.id;
alter sequence public.activity_log_id_seq owned by public.activity_log.id;
alter sequence public.stock_counts_id_seq owned by public.stock_counts.id;
alter sequence public.workers_id_seq owned by public.workers.id;
alter sequence public.worker_entries_id_seq owned by public.worker_entries.id;
alter sequence public.gallery_id_seq owned by public.gallery.id;
alter sequence public.reviews_id_seq owned by public.reviews.id;
alter sequence public.bills_id_seq owned by public.bills.id;
alter sequence public.job_photos_id_seq owned by public.job_photos.id;
alter sequence public.mpesa_payments_id_seq owned by public.mpesa_payments.id;
alter sequence public.supplier_orders_id_seq owned by public.supplier_orders.id;
alter sequence public.client_errors_id_seq owned by public.client_errors.id;
alter sequence public.sale_returns_id_seq owned by public.sale_returns.id;
alter sequence public.customer_deposits_id_seq owned by public.customer_deposits.id;
alter sequence public.product_colours_id_seq owned by public.product_colours.id;
alter sequence public.designs_id_seq owned by public.designs.id;
alter sequence public.push_subscriptions_id_seq owned by public.push_subscriptions.id;
alter sequence public.stock_gaps_id_seq owned by public.stock_gaps.id;
alter sequence public.quotation_revisions_id_seq owned by public.quotation_revisions.id;

-- ===CONSTRAINTS===
alter table public.activity_log add constraint activity_log_pkey PRIMARY KEY (id);
alter table public.admins add constraint admins_pkey PRIMARY KEY (id);
alter table public.bills add constraint bills_pkey PRIMARY KEY (id);
alter table public.branch_stock add constraint branch_stock_pkey PRIMARY KEY (branch_id, product_id);
alter table public.branches add constraint branches_pkey PRIMARY KEY (id);
alter table public.cash_counts add constraint cash_counts_pkey PRIMARY KEY (id);
alter table public.client_errors add constraint client_errors_pkey PRIMARY KEY (id);
alter table public.credit_payments add constraint credit_payments_pkey PRIMARY KEY (id);
alter table public.customer_deposits add constraint customer_deposits_pkey PRIMARY KEY (id);
alter table public.customers add constraint customers_pkey PRIMARY KEY (id);
alter table public.deliveries add constraint deliveries_pkey PRIMARY KEY (id);
alter table public.designs add constraint designs_pkey PRIMARY KEY (id);
alter table public.expenses add constraint expenses_pkey PRIMARY KEY (id);
alter table public.gallery add constraint gallery_pkey PRIMARY KEY (id);
alter table public.job_materials add constraint job_materials_pkey PRIMARY KEY (id);
alter table public.job_payments add constraint job_payments_pkey PRIMARY KEY (id);
alter table public.job_photos add constraint job_photos_pkey PRIMARY KEY (id);
alter table public.jobs add constraint jobs_pkey PRIMARY KEY (id);
alter table public.layaway_payments add constraint layaway_payments_pkey PRIMARY KEY (id);
alter table public.layaways add constraint layaways_pkey PRIMARY KEY (id);
alter table public.login_attempts add constraint login_attempts_pkey PRIMARY KEY (id);
alter table public.message_log add constraint message_log_pkey PRIMARY KEY (id);
alter table public.mpesa_payments add constraint mpesa_payments_pkey PRIMARY KEY (id);
alter table public.order_items add constraint order_items_pkey PRIMARY KEY (id);
alter table public.order_payments add constraint order_payments_pkey PRIMARY KEY (id);
alter table public.order_refunds add constraint order_refunds_pkey PRIMARY KEY (id);
alter table public.orders add constraint orders_pkey PRIMARY KEY (id);
alter table public.product_colours add constraint product_colours_pkey PRIMARY KEY (id);
alter table public.products add constraint products_pkey PRIMARY KEY (id);
alter table public.purchase_items add constraint purchase_items_pkey PRIMARY KEY (id);
alter table public.purchases add constraint purchases_pkey PRIMARY KEY (id);
alter table public.push_subscriptions add constraint push_subscriptions_pkey PRIMARY KEY (id);
alter table public.quotation_items add constraint quotation_items_pkey PRIMARY KEY (id);
alter table public.quotation_revisions add constraint quotation_revisions_pkey PRIMARY KEY (id);
alter table public.quotations add constraint quotations_pkey PRIMARY KEY (id);
alter table public.reviews add constraint reviews_pkey PRIMARY KEY (id);
alter table public.rolls add constraint rolls_pkey PRIMARY KEY (id);
alter table public.sale_returns add constraint sale_returns_pkey PRIMARY KEY (id);
alter table public.sales add constraint sales_pkey PRIMARY KEY (id);
alter table public.site_events add constraint site_events_pkey PRIMARY KEY (day, kind, key);
alter table public.site_settings add constraint site_settings_pkey PRIMARY KEY (id);
alter table public.stock_count_lines add constraint stock_count_lines_pkey PRIMARY KEY (count_id, product_id);
alter table public.stock_counts add constraint stock_counts_pkey PRIMARY KEY (id);
alter table public.stock_gaps add constraint stock_gaps_pkey PRIMARY KEY (id);
alter table public.stock_movements add constraint stock_movements_pkey PRIMARY KEY (id);
alter table public.stock_transfer_items add constraint stock_transfer_items_pkey PRIMARY KEY (id);
alter table public.stock_transfers add constraint stock_transfers_pkey PRIMARY KEY (id);
alter table public.supplier_orders add constraint supplier_orders_pkey PRIMARY KEY (id);
alter table public.supplier_payments add constraint supplier_payments_pkey PRIMARY KEY (id);
alter table public.suppliers add constraint suppliers_pkey PRIMARY KEY (id);
alter table public.targets add constraint targets_pkey PRIMARY KEY (month, branch_id);
alter table public.web_orders add constraint web_orders_pkey PRIMARY KEY (id);
alter table public.worker_entries add constraint worker_entries_pkey PRIMARY KEY (id);
alter table public.workers add constraint workers_pkey PRIMARY KEY (id);
alter table public.admins add constraint admins_username_key UNIQUE (username);
alter table public.branches add constraint branches_name_key UNIQUE (name);
alter table public.mpesa_payments add constraint mpesa_payments_checkout_id_key UNIQUE (checkout_id);
alter table public.orders add constraint orders_order_number_key UNIQUE (order_number);
alter table public.push_subscriptions add constraint push_subscriptions_endpoint_key UNIQUE (endpoint);
alter table public.quotations add constraint quotations_quote_number_key UNIQUE (quote_number);
alter table public.admins add constraint admins_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'manager'::text, 'cashier'::text])));
alter table public.bills add constraint bills_amount_check CHECK ((amount > (0)::numeric));
alter table public.bills add constraint bills_every_check CHECK ((every = ANY (ARRAY['week'::text, 'month'::text, 'quarter'::text, 'year'::text])));
alter table public.bills add constraint bills_method_check CHECK ((method = ANY (ARRAY['cash'::text, 'mpesa'::text, 'bank'::text])));
alter table public.branch_stock add constraint branch_stock_quantity_check CHECK ((quantity >= (0)::numeric));
alter table public.credit_payments add constraint credit_payments_amount_check CHECK ((amount > (0)::numeric));
alter table public.customer_deposits add constraint customer_deposits_amount_check CHECK ((amount > (0)::numeric));
alter table public.customer_deposits add constraint customer_deposits_kind_check CHECK ((kind = ANY (ARRAY['in'::text, 'used'::text, 'refund'::text])));
alter table public.customers add constraint customers_customer_type_check CHECK ((customer_type = ANY (ARRAY['retail'::text, 'trade'::text, 'institution'::text])));
alter table public.customers add constraint customers_terms_check CHECK (((payment_terms_days >= 0) AND (payment_terms_days <= 365)));
alter table public.deliveries add constraint deliveries_fee_check CHECK ((fee >= (0)::numeric));
alter table public.deliveries add constraint deliveries_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'out'::text, 'delivered'::text, 'cancelled'::text])));
alter table public.expenses add constraint expenses_amount_check CHECK ((amount > (0)::numeric));
alter table public.expenses add constraint expenses_paid_via_check CHECK ((paid_via = ANY (ARRAY['cash'::text, 'mpesa'::text, 'bank'::text])));
alter table public.job_materials add constraint job_materials_quantity_check CHECK ((quantity > (0)::numeric));
alter table public.job_photos add constraint job_photos_kind_check CHECK ((kind = ANY (ARRAY['before'::text, 'after'::text])));
alter table public.jobs add constraint jobs_quoted_amount_check CHECK ((quoted_amount >= (0)::numeric));
alter table public.jobs add constraint jobs_status_check CHECK ((status = ANY (ARRAY['new'::text, 'measured'::text, 'in_progress'::text, 'ready'::text, 'collected'::text, 'cancelled'::text])));
alter table public.layaway_payments add constraint layaway_payments_kind_check CHECK ((kind = ANY (ARRAY['payment'::text, 'refund'::text])));
alter table public.layaways add constraint layaways_status_check CHECK ((status = ANY (ARRAY['active'::text, 'completed'::text, 'cancelled'::text])));
alter table public.layaways add constraint layaways_total_amount_check CHECK ((total_amount > (0)::numeric));
alter table public.mpesa_payments add constraint mpesa_payments_amount_check CHECK ((amount > (0)::numeric));
alter table public.mpesa_payments add constraint mpesa_payments_purpose_check CHECK ((purpose = ANY (ARRAY['till'::text, 'reserve'::text, 'quote'::text, 'job'::text, 'balance'::text])));
alter table public.mpesa_payments add constraint mpesa_payments_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'paid'::text, 'failed'::text])));
alter table public.order_items add constraint order_items_quantity_check CHECK ((quantity > (0)::numeric));
alter table public.order_payments add constraint order_payments_amount_check CHECK ((amount > (0)::numeric));
alter table public.order_refunds add constraint order_refunds_amount_check CHECK ((amount > (0)::numeric));
alter table public.orders add constraint orders_order_status_check CHECK ((order_status = ANY (ARRAY['completed'::text, 'cancelled'::text])));
alter table public.orders add constraint orders_payment_method_check CHECK ((payment_method = ANY (ARRAY['cash'::text, 'mpesa'::text, 'bank'::text, 'credit'::text, 'invoice'::text, 'layaway'::text, 'split'::text])));
alter table public.orders add constraint orders_payment_status_check CHECK ((payment_status = ANY (ARRAY['paid'::text, 'pending'::text, 'partial'::text])));
alter table public.products add constraint products_category_check CHECK ((category = ANY (ARRAY['Mattresses & Cushions'::text, 'Premium Fabrics'::text, 'Elite Furniture Leather'::text, 'Cabinetry & Joinery Hardware'::text, 'Other'::text])));
alter table public.products add constraint products_cost_price_check CHECK ((cost_price >= (0)::numeric));
alter table public.products add constraint products_low_stock_threshold_check CHECK ((low_stock_threshold >= (0)::numeric));
alter table public.products add constraint products_price_check CHECK ((price >= (0)::numeric));
alter table public.products add constraint products_stock_quantity_check CHECK ((stock_quantity >= (0)::numeric));
alter table public.products add constraint products_trade_price_check CHECK (((trade_price IS NULL) OR (trade_price >= (0)::numeric)));
alter table public.products add constraint products_unit_check CHECK ((unit = ANY (ARRAY['piece'::text, 'metre'::text, 'kg'::text, 'bag'::text, 'roll'::text, 'sheet'::text, 'litre'::text, 'pair'::text, 'box'::text, 'set'::text, 'length'::text])));
alter table public.purchase_items add constraint purchase_items_quantity_check CHECK ((quantity > (0)::numeric));
alter table public.purchase_items add constraint purchase_items_unit_cost_check CHECK ((unit_cost >= (0)::numeric));
alter table public.quotation_items add constraint quotation_items_kind_check CHECK ((kind = ANY (ARRAY['product'::text, 'custom'::text])));
alter table public.quotation_items add constraint quotation_items_quantity_check CHECK ((quantity > (0)::numeric));
alter table public.quotations add constraint quotations_discount_check CHECK ((discount >= (0)::numeric));
alter table public.quotations add constraint quotations_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'pending'::text, 'accepted'::text, 'declined'::text])));
alter table public.reviews add constraint reviews_rating_check CHECK (((rating >= 1) AND (rating <= 5)));
alter table public.rolls add constraint rolls_length_check CHECK ((length > (0)::numeric));
alter table public.sale_returns add constraint sale_returns_amount_check CHECK ((amount >= (0)::numeric));
alter table public.sale_returns add constraint sale_returns_quantity_check CHECK ((quantity > (0)::numeric));
alter table public.sales add constraint sales_payment_method_check CHECK ((payment_method = ANY (ARRAY['cash'::text, 'mpesa'::text, 'credit'::text])));
alter table public.sales add constraint sales_quantity_check CHECK ((quantity > 0));
alter table public.site_events add constraint site_events_kind_check CHECK ((kind = ANY (ARRAY['view'::text, 'search'::text, 'search_none'::text, 'quote'::text, 'visit'::text])));
alter table public.site_settings add constraint site_settings_id_check CHECK ((id = 1));
alter table public.stock_counts add constraint stock_counts_status_check CHECK ((status = ANY (ARRAY['open'::text, 'applied'::text, 'cancelled'::text])));
alter table public.stock_gaps add constraint stock_gaps_quantity_check CHECK ((quantity > (0)::numeric));
alter table public.stock_movements add constraint stock_movements_reason_check CHECK ((reason = ANY (ARRAY['purchase'::text, 'stock_take'::text, 'damaged'::text, 'returned'::text, 'correction'::text, 'transfer_in'::text, 'transfer_out'::text, 'sale_cancelled'::text, 'job_material'::text, 'job_material_returned'::text, 'layaway_hold'::text, 'layaway_released'::text, 'offcut'::text, 'offcut_made'::text])));
alter table public.stock_transfer_items add constraint stock_transfer_items_quantity_check CHECK ((quantity > (0)::numeric));
alter table public.stock_transfers add constraint stock_transfers_check CHECK ((from_branch_id <> to_branch_id));
alter table public.supplier_orders add constraint supplier_orders_status_check CHECK ((status = ANY (ARRAY['sent'::text, 'received'::text, 'cancelled'::text])));
alter table public.supplier_payments add constraint supplier_payments_amount_check CHECK ((amount > (0)::numeric));
alter table public.web_orders add constraint web_orders_kind_check CHECK ((kind = ANY (ARRAY['reserve'::text, 'visit'::text])));
alter table public.web_orders add constraint web_orders_status_check CHECK ((status = ANY (ARRAY['new'::text, 'confirmed'::text, 'collected'::text, 'cancelled'::text])));
alter table public.worker_entries add constraint worker_entries_amount_check CHECK ((amount >= (0)::numeric));
alter table public.worker_entries add constraint worker_entries_kind_check CHECK ((kind = ANY (ARRAY['work'::text, 'advance'::text, 'pay'::text])));
alter table public.worker_entries add constraint worker_entries_method_check CHECK ((method = ANY (ARRAY['cash'::text, 'mpesa'::text, 'bank'::text])));
alter table public.workers add constraint workers_daily_rate_check CHECK ((daily_rate >= (0)::numeric));
alter table public.admins add constraint admins_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.bills add constraint bills_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.branch_stock add constraint branch_stock_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.branch_stock add constraint branch_stock_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id);
alter table public.cash_counts add constraint cash_counts_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.cash_counts add constraint cash_counts_counted_by_fkey FOREIGN KEY (counted_by) REFERENCES admins(id);
alter table public.credit_payments add constraint credit_payments_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.credit_payments add constraint credit_payments_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES customers(id);
alter table public.credit_payments add constraint credit_payments_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES admins(id);
alter table public.customer_deposits add constraint customer_deposits_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.customer_deposits add constraint customer_deposits_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES customers(id);
alter table public.customer_deposits add constraint customer_deposits_job_id_fkey FOREIGN KEY (job_id) REFERENCES jobs(id);
alter table public.customer_deposits add constraint customer_deposits_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id);
alter table public.customer_deposits add constraint customer_deposits_quotation_id_fkey FOREIGN KEY (quotation_id) REFERENCES quotations(id);
alter table public.customers add constraint customers_referred_by_fkey FOREIGN KEY (referred_by) REFERENCES customers(id);
alter table public.deliveries add constraint deliveries_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.deliveries add constraint deliveries_created_by_fkey FOREIGN KEY (created_by) REFERENCES admins(id);
alter table public.deliveries add constraint deliveries_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id);
alter table public.expenses add constraint expenses_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.expenses add constraint expenses_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES admins(id);
alter table public.job_materials add constraint job_materials_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.job_materials add constraint job_materials_job_id_fkey FOREIGN KEY (job_id) REFERENCES jobs(id);
alter table public.job_materials add constraint job_materials_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id);
alter table public.job_materials add constraint job_materials_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES admins(id);
alter table public.job_payments add constraint job_payments_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.job_payments add constraint job_payments_job_id_fkey FOREIGN KEY (job_id) REFERENCES jobs(id);
alter table public.job_payments add constraint job_payments_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES admins(id);
alter table public.job_photos add constraint job_photos_job_id_fkey FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE;
alter table public.jobs add constraint jobs_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.jobs add constraint jobs_created_by_fkey FOREIGN KEY (created_by) REFERENCES admins(id);
alter table public.jobs add constraint jobs_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES customers(id);
alter table public.layaway_payments add constraint layaway_payments_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.layaway_payments add constraint layaway_payments_layaway_id_fkey FOREIGN KEY (layaway_id) REFERENCES layaways(id);
alter table public.layaway_payments add constraint layaway_payments_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES admins(id);
alter table public.layaways add constraint layaways_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.layaways add constraint layaways_created_by_fkey FOREIGN KEY (created_by) REFERENCES admins(id);
alter table public.layaways add constraint layaways_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES customers(id);
alter table public.layaways add constraint layaways_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id);
alter table public.message_log add constraint message_log_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES customers(id);
alter table public.order_items add constraint order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;
alter table public.order_items add constraint order_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id);
alter table public.order_payments add constraint order_payments_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.order_payments add constraint order_payments_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;
alter table public.order_payments add constraint order_payments_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES admins(id);
alter table public.order_refunds add constraint order_refunds_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.order_refunds add constraint order_refunds_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id);
alter table public.order_refunds add constraint order_refunds_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES admins(id);
alter table public.orders add constraint orders_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.orders add constraint orders_cancelled_by_fkey FOREIGN KEY (cancelled_by) REFERENCES admins(id);
alter table public.orders add constraint orders_created_by_fkey FOREIGN KEY (created_by) REFERENCES admins(id);
alter table public.orders add constraint orders_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES customers(id);
alter table public.orders add constraint orders_quotation_id_fkey FOREIGN KEY (quotation_id) REFERENCES quotations(id);
alter table public.product_colours add constraint product_colours_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
alter table public.products add constraint products_parent_product_id_fkey FOREIGN KEY (parent_product_id) REFERENCES products(id);
alter table public.purchase_items add constraint purchase_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id);
alter table public.purchase_items add constraint purchase_items_purchase_id_fkey FOREIGN KEY (purchase_id) REFERENCES purchases(id) ON DELETE CASCADE;
alter table public.purchases add constraint purchases_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.purchases add constraint purchases_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES admins(id);
alter table public.purchases add constraint purchases_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES suppliers(id);
alter table public.push_subscriptions add constraint push_subscriptions_admin_id_fkey FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE;
alter table public.quotation_items add constraint quotation_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id);
alter table public.quotation_items add constraint quotation_items_quotation_id_fkey FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE;
alter table public.quotation_revisions add constraint quotation_revisions_quotation_id_fkey FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE;
alter table public.quotations add constraint quotations_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.quotations add constraint quotations_created_by_fkey FOREIGN KEY (created_by) REFERENCES admins(id);
alter table public.quotations add constraint quotations_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES customers(id);
alter table public.quotations add constraint quotations_job_id_fkey FOREIGN KEY (job_id) REFERENCES jobs(id);
alter table public.quotations add constraint quotations_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id);
alter table public.reviews add constraint reviews_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL;
alter table public.reviews add constraint reviews_job_id_fkey FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE SET NULL;
alter table public.rolls add constraint rolls_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.rolls add constraint rolls_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id);
alter table public.sale_returns add constraint sale_returns_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.sale_returns add constraint sale_returns_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id);
alter table public.sale_returns add constraint sale_returns_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id);
alter table public.sales add constraint sales_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES customers(id);
alter table public.sales add constraint sales_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id);
alter table public.sales add constraint sales_sold_by_fkey FOREIGN KEY (sold_by) REFERENCES admins(id);
alter table public.site_settings add constraint site_settings_deal_product_id_fkey FOREIGN KEY (deal_product_id) REFERENCES products(id) ON DELETE SET NULL;
alter table public.stock_count_lines add constraint stock_count_lines_count_id_fkey FOREIGN KEY (count_id) REFERENCES stock_counts(id) ON DELETE CASCADE;
alter table public.stock_count_lines add constraint stock_count_lines_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id);
alter table public.stock_counts add constraint stock_counts_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.stock_gaps add constraint stock_gaps_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.stock_gaps add constraint stock_gaps_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id);
alter table public.stock_gaps add constraint stock_gaps_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id);
alter table public.stock_movements add constraint stock_movements_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.stock_movements add constraint stock_movements_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id);
alter table public.stock_movements add constraint stock_movements_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES admins(id);
alter table public.stock_transfer_items add constraint stock_transfer_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id);
alter table public.stock_transfer_items add constraint stock_transfer_items_transfer_id_fkey FOREIGN KEY (transfer_id) REFERENCES stock_transfers(id) ON DELETE CASCADE;
alter table public.stock_transfers add constraint stock_transfers_from_branch_id_fkey FOREIGN KEY (from_branch_id) REFERENCES branches(id);
alter table public.stock_transfers add constraint stock_transfers_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES admins(id);
alter table public.stock_transfers add constraint stock_transfers_to_branch_id_fkey FOREIGN KEY (to_branch_id) REFERENCES branches(id);
alter table public.supplier_orders add constraint supplier_orders_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.supplier_orders add constraint supplier_orders_purchase_id_fkey FOREIGN KEY (purchase_id) REFERENCES purchases(id);
alter table public.supplier_orders add constraint supplier_orders_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES suppliers(id);
alter table public.supplier_payments add constraint supplier_payments_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.supplier_payments add constraint supplier_payments_purchase_id_fkey FOREIGN KEY (purchase_id) REFERENCES purchases(id);
alter table public.supplier_payments add constraint supplier_payments_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES admins(id);
alter table public.supplier_payments add constraint supplier_payments_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES suppliers(id);
alter table public.web_orders add constraint web_orders_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id);
alter table public.web_orders add constraint web_orders_handled_by_fkey FOREIGN KEY (handled_by) REFERENCES admins(id);
alter table public.worker_entries add constraint worker_entries_expense_id_fkey FOREIGN KEY (expense_id) REFERENCES expenses(id);
alter table public.worker_entries add constraint worker_entries_worker_id_fkey FOREIGN KEY (worker_id) REFERENCES workers(id);

-- ===INDEXES===
CREATE INDEX activity_log_at_idx ON public.activity_log USING btree (at DESC);
CREATE UNIQUE INDEX branches_one_main ON public.branches USING btree ((true)) WHERE is_main;
CREATE INDEX client_errors_at_idx ON public.client_errors USING btree (at DESC);
CREATE INDEX customer_deposits_customer_idx ON public.customer_deposits USING btree (customer_id);
CREATE UNIQUE INDEX customers_portal_token_key ON public.customers USING btree (portal_token) WHERE (portal_token IS NOT NULL);
CREATE UNIQUE INDEX customers_referral_code_key ON public.customers USING btree (upper(referral_code)) WHERE (referral_code IS NOT NULL);
CREATE INDEX idx_deliveries_status ON public.deliveries USING btree (status, scheduled_for);
CREATE INDEX idx_expenses_spent_on ON public.expenses USING btree (spent_on);
CREATE INDEX idx_jobs_status ON public.jobs USING btree (status, due_date);
CREATE INDEX idx_layaways_status ON public.layaways USING btree (status);
CREATE INDEX idx_login_attempts_ip_time ON public.login_attempts USING btree (ip, attempted_at);
CREATE INDEX login_attempts_user_idx ON public.login_attempts USING btree (username, attempted_at) WHERE (success = false);
CREATE INDEX idx_order_items_order ON public.order_items USING btree (order_id);
CREATE INDEX idx_order_payments_order ON public.order_payments USING btree (order_id);
CREATE INDEX idx_order_payments_paid ON public.order_payments USING btree (paid_at);
CREATE INDEX idx_orders_branch_created ON public.orders USING btree (branch_id, created_at);
CREATE INDEX idx_orders_created ON public.orders USING btree (created_at);
CREATE INDEX idx_orders_customer ON public.orders USING btree (customer_id);
CREATE INDEX idx_orders_status ON public.orders USING btree (payment_status);
CREATE UNIQUE INDEX orders_client_ref_key ON public.orders USING btree (client_ref) WHERE (client_ref IS NOT NULL);
CREATE INDEX idx_products_category ON public.products USING btree (category);
CREATE UNIQUE INDEX products_barcode_key ON public.products USING btree (barcode) WHERE ((barcode IS NOT NULL) AND (barcode <> ''::text));
CREATE INDEX idx_purchase_items_purchase ON public.purchase_items USING btree (purchase_id);
CREATE INDEX idx_purchases_supplier ON public.purchases USING btree (supplier_id);
CREATE INDEX idx_quotation_items_quotation ON public.quotation_items USING btree (quotation_id);
CREATE INDEX idx_quotations_customer ON public.quotations USING btree (customer_id);
CREATE UNIQUE INDEX quotations_public_token_idx ON public.quotations USING btree (public_token) WHERE (public_token IS NOT NULL);
CREATE INDEX reviews_customer_idx ON public.reviews USING btree (customer_id, created_at);
CREATE INDEX idx_sales_product ON public.sales USING btree (product_id);
CREATE INDEX idx_sales_sold_at ON public.sales USING btree (sold_at);
CREATE INDEX idx_stock_movements_product ON public.stock_movements USING btree (product_id, created_at);
CREATE INDEX idx_supplier_payments_supplier ON public.supplier_payments USING btree (supplier_id);
CREATE INDEX idx_web_orders_phone ON public.web_orders USING btree (phone, created_at);
CREATE INDEX idx_web_orders_status ON public.web_orders USING btree (status, created_at);

-- ===TRIGGERS===
CREATE TRIGGER branch_stock_sync AFTER INSERT OR DELETE OR UPDATE ON public.branch_stock FOR EACH ROW EXECUTE FUNCTION sync_product_total();
CREATE TRIGGER product_initial_stock AFTER INSERT ON public.products FOR EACH ROW EXECUTE FUNCTION product_initial_stock();
CREATE TRIGGER guard_product_stock BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION guard_product_stock();

-- ===RLS===
alter table public.activity_log enable row level security;
alter table public.admins enable row level security;
alter table public.bills enable row level security;
alter table public.branch_stock enable row level security;
alter table public.branches enable row level security;
alter table public.cash_counts enable row level security;
alter table public.client_errors enable row level security;
alter table public.credit_payments enable row level security;
alter table public.customer_deposits enable row level security;
alter table public.customers enable row level security;
alter table public.deliveries enable row level security;
alter table public.designs enable row level security;
alter table public.expenses enable row level security;
alter table public.gallery enable row level security;
alter table public.job_materials enable row level security;
alter table public.job_payments enable row level security;
alter table public.job_photos enable row level security;
alter table public.jobs enable row level security;
alter table public.layaway_payments enable row level security;
alter table public.layaways enable row level security;
alter table public.login_attempts enable row level security;
alter table public.message_log enable row level security;
alter table public.mpesa_payments enable row level security;
alter table public.order_items enable row level security;
alter table public.order_payments enable row level security;
alter table public.order_refunds enable row level security;
alter table public.orders enable row level security;
alter table public.product_colours enable row level security;
alter table public.products enable row level security;
alter table public.purchase_items enable row level security;
alter table public.purchases enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.quotation_items enable row level security;
alter table public.quotation_revisions enable row level security;
alter table public.quotations enable row level security;
alter table public.reviews enable row level security;
alter table public.rolls enable row level security;
alter table public.sale_returns enable row level security;
alter table public.sales enable row level security;
alter table public.site_events enable row level security;
alter table public.site_settings enable row level security;
alter table public.stock_count_lines enable row level security;
alter table public.stock_counts enable row level security;
alter table public.stock_gaps enable row level security;
alter table public.stock_movements enable row level security;
alter table public.stock_transfer_items enable row level security;
alter table public.stock_transfers enable row level security;
alter table public.supplier_orders enable row level security;
alter table public.supplier_payments enable row level security;
alter table public.suppliers enable row level security;
alter table public.targets enable row level security;
alter table public.web_orders enable row level security;
alter table public.worker_entries enable row level security;
alter table public.workers enable row level security;
create policy "public can view active in-stock products" on public.products as PERMISSIVE for SELECT to anon using (((is_active = true) AND (stock_quantity > (0)::numeric)));
create policy "public can view active branches" on public.branches as PERMISSIVE for SELECT to anon using (is_active);
create policy "public can view stock in hand" on public.branch_stock as PERMISSIVE for SELECT to anon using ((quantity > (0)::numeric));

-- ===GRANTS===
revoke all on public.activity_log from anon, authenticated;
revoke all on public.activity_log_id_seq from anon, authenticated;
grant SELECT on public.activity_log_id_seq to anon;
grant UPDATE on public.activity_log_id_seq to anon;
grant USAGE on public.activity_log_id_seq to anon;
grant SELECT on public.activity_log_id_seq to authenticated;
grant UPDATE on public.activity_log_id_seq to authenticated;
grant USAGE on public.activity_log_id_seq to authenticated;
revoke all on public.admins from anon, authenticated;
grant INSERT on public.admins to anon;
grant SELECT on public.admins to anon;
grant UPDATE on public.admins to anon;
grant DELETE on public.admins to anon;
grant TRUNCATE on public.admins to anon;
grant REFERENCES on public.admins to anon;
grant TRIGGER on public.admins to anon;
grant MAINTAIN on public.admins to anon;
grant INSERT on public.admins to authenticated;
grant SELECT on public.admins to authenticated;
grant UPDATE on public.admins to authenticated;
grant DELETE on public.admins to authenticated;
grant TRUNCATE on public.admins to authenticated;
grant REFERENCES on public.admins to authenticated;
grant TRIGGER on public.admins to authenticated;
grant MAINTAIN on public.admins to authenticated;
revoke all on public.admins_id_seq from anon, authenticated;
grant SELECT on public.admins_id_seq to anon;
grant UPDATE on public.admins_id_seq to anon;
grant USAGE on public.admins_id_seq to anon;
grant SELECT on public.admins_id_seq to authenticated;
grant UPDATE on public.admins_id_seq to authenticated;
grant USAGE on public.admins_id_seq to authenticated;
revoke all on public.bills from anon, authenticated;
revoke all on public.bills_id_seq from anon, authenticated;
grant SELECT on public.bills_id_seq to anon;
grant UPDATE on public.bills_id_seq to anon;
grant USAGE on public.bills_id_seq to anon;
grant SELECT on public.bills_id_seq to authenticated;
grant UPDATE on public.bills_id_seq to authenticated;
grant USAGE on public.bills_id_seq to authenticated;
revoke all on public.branch_stock from anon, authenticated;
grant INSERT on public.branch_stock to anon;
grant SELECT on public.branch_stock to anon;
grant UPDATE on public.branch_stock to anon;
grant DELETE on public.branch_stock to anon;
grant TRUNCATE on public.branch_stock to anon;
grant REFERENCES on public.branch_stock to anon;
grant TRIGGER on public.branch_stock to anon;
grant MAINTAIN on public.branch_stock to anon;
grant INSERT on public.branch_stock to authenticated;
grant SELECT on public.branch_stock to authenticated;
grant UPDATE on public.branch_stock to authenticated;
grant DELETE on public.branch_stock to authenticated;
grant TRUNCATE on public.branch_stock to authenticated;
grant REFERENCES on public.branch_stock to authenticated;
grant TRIGGER on public.branch_stock to authenticated;
grant MAINTAIN on public.branch_stock to authenticated;
revoke all on public.branches from anon, authenticated;
grant INSERT on public.branches to anon;
grant SELECT on public.branches to anon;
grant UPDATE on public.branches to anon;
grant DELETE on public.branches to anon;
grant TRUNCATE on public.branches to anon;
grant REFERENCES on public.branches to anon;
grant TRIGGER on public.branches to anon;
grant MAINTAIN on public.branches to anon;
grant INSERT on public.branches to authenticated;
grant SELECT on public.branches to authenticated;
grant UPDATE on public.branches to authenticated;
grant DELETE on public.branches to authenticated;
grant TRUNCATE on public.branches to authenticated;
grant REFERENCES on public.branches to authenticated;
grant TRIGGER on public.branches to authenticated;
grant MAINTAIN on public.branches to authenticated;
revoke all on public.branches_id_seq from anon, authenticated;
grant SELECT on public.branches_id_seq to anon;
grant UPDATE on public.branches_id_seq to anon;
grant USAGE on public.branches_id_seq to anon;
grant SELECT on public.branches_id_seq to authenticated;
grant UPDATE on public.branches_id_seq to authenticated;
grant USAGE on public.branches_id_seq to authenticated;
revoke all on public.cash_counts from anon, authenticated;
grant INSERT on public.cash_counts to anon;
grant SELECT on public.cash_counts to anon;
grant UPDATE on public.cash_counts to anon;
grant DELETE on public.cash_counts to anon;
grant TRUNCATE on public.cash_counts to anon;
grant REFERENCES on public.cash_counts to anon;
grant TRIGGER on public.cash_counts to anon;
grant MAINTAIN on public.cash_counts to anon;
grant INSERT on public.cash_counts to authenticated;
grant SELECT on public.cash_counts to authenticated;
grant UPDATE on public.cash_counts to authenticated;
grant DELETE on public.cash_counts to authenticated;
grant TRUNCATE on public.cash_counts to authenticated;
grant REFERENCES on public.cash_counts to authenticated;
grant TRIGGER on public.cash_counts to authenticated;
grant MAINTAIN on public.cash_counts to authenticated;
revoke all on public.cash_counts_id_seq from anon, authenticated;
grant SELECT on public.cash_counts_id_seq to anon;
grant UPDATE on public.cash_counts_id_seq to anon;
grant USAGE on public.cash_counts_id_seq to anon;
grant SELECT on public.cash_counts_id_seq to authenticated;
grant UPDATE on public.cash_counts_id_seq to authenticated;
grant USAGE on public.cash_counts_id_seq to authenticated;
revoke all on public.client_errors from anon, authenticated;
revoke all on public.client_errors_id_seq from anon, authenticated;
grant SELECT on public.client_errors_id_seq to anon;
grant UPDATE on public.client_errors_id_seq to anon;
grant USAGE on public.client_errors_id_seq to anon;
grant SELECT on public.client_errors_id_seq to authenticated;
grant UPDATE on public.client_errors_id_seq to authenticated;
grant USAGE on public.client_errors_id_seq to authenticated;
revoke all on public.credit_payments from anon, authenticated;
grant INSERT on public.credit_payments to anon;
grant SELECT on public.credit_payments to anon;
grant UPDATE on public.credit_payments to anon;
grant DELETE on public.credit_payments to anon;
grant TRUNCATE on public.credit_payments to anon;
grant REFERENCES on public.credit_payments to anon;
grant TRIGGER on public.credit_payments to anon;
grant MAINTAIN on public.credit_payments to anon;
grant INSERT on public.credit_payments to authenticated;
grant SELECT on public.credit_payments to authenticated;
grant UPDATE on public.credit_payments to authenticated;
grant DELETE on public.credit_payments to authenticated;
grant TRUNCATE on public.credit_payments to authenticated;
grant REFERENCES on public.credit_payments to authenticated;
grant TRIGGER on public.credit_payments to authenticated;
grant MAINTAIN on public.credit_payments to authenticated;
revoke all on public.credit_payments_id_seq from anon, authenticated;
grant SELECT on public.credit_payments_id_seq to anon;
grant UPDATE on public.credit_payments_id_seq to anon;
grant USAGE on public.credit_payments_id_seq to anon;
grant SELECT on public.credit_payments_id_seq to authenticated;
grant UPDATE on public.credit_payments_id_seq to authenticated;
grant USAGE on public.credit_payments_id_seq to authenticated;
revoke all on public.customer_deposits from anon, authenticated;
revoke all on public.customer_deposits_id_seq from anon, authenticated;
grant SELECT on public.customer_deposits_id_seq to anon;
grant UPDATE on public.customer_deposits_id_seq to anon;
grant USAGE on public.customer_deposits_id_seq to anon;
grant SELECT on public.customer_deposits_id_seq to authenticated;
grant UPDATE on public.customer_deposits_id_seq to authenticated;
grant USAGE on public.customer_deposits_id_seq to authenticated;
revoke all on public.customers from anon, authenticated;
grant INSERT on public.customers to anon;
grant SELECT on public.customers to anon;
grant UPDATE on public.customers to anon;
grant DELETE on public.customers to anon;
grant TRUNCATE on public.customers to anon;
grant REFERENCES on public.customers to anon;
grant TRIGGER on public.customers to anon;
grant MAINTAIN on public.customers to anon;
grant INSERT on public.customers to authenticated;
grant SELECT on public.customers to authenticated;
grant UPDATE on public.customers to authenticated;
grant DELETE on public.customers to authenticated;
grant TRUNCATE on public.customers to authenticated;
grant REFERENCES on public.customers to authenticated;
grant TRIGGER on public.customers to authenticated;
grant MAINTAIN on public.customers to authenticated;
revoke all on public.customers_id_seq from anon, authenticated;
grant SELECT on public.customers_id_seq to anon;
grant UPDATE on public.customers_id_seq to anon;
grant USAGE on public.customers_id_seq to anon;
grant SELECT on public.customers_id_seq to authenticated;
grant UPDATE on public.customers_id_seq to authenticated;
grant USAGE on public.customers_id_seq to authenticated;
revoke all on public.deliveries from anon, authenticated;
grant INSERT on public.deliveries to anon;
grant SELECT on public.deliveries to anon;
grant UPDATE on public.deliveries to anon;
grant DELETE on public.deliveries to anon;
grant TRUNCATE on public.deliveries to anon;
grant REFERENCES on public.deliveries to anon;
grant TRIGGER on public.deliveries to anon;
grant MAINTAIN on public.deliveries to anon;
grant INSERT on public.deliveries to authenticated;
grant SELECT on public.deliveries to authenticated;
grant UPDATE on public.deliveries to authenticated;
grant DELETE on public.deliveries to authenticated;
grant TRUNCATE on public.deliveries to authenticated;
grant REFERENCES on public.deliveries to authenticated;
grant TRIGGER on public.deliveries to authenticated;
grant MAINTAIN on public.deliveries to authenticated;
revoke all on public.deliveries_id_seq from anon, authenticated;
grant SELECT on public.deliveries_id_seq to anon;
grant UPDATE on public.deliveries_id_seq to anon;
grant USAGE on public.deliveries_id_seq to anon;
grant SELECT on public.deliveries_id_seq to authenticated;
grant UPDATE on public.deliveries_id_seq to authenticated;
grant USAGE on public.deliveries_id_seq to authenticated;
revoke all on public.designs from anon, authenticated;
revoke all on public.designs_id_seq from anon, authenticated;
grant SELECT on public.designs_id_seq to anon;
grant UPDATE on public.designs_id_seq to anon;
grant USAGE on public.designs_id_seq to anon;
grant SELECT on public.designs_id_seq to authenticated;
grant UPDATE on public.designs_id_seq to authenticated;
grant USAGE on public.designs_id_seq to authenticated;
revoke all on public.expenses from anon, authenticated;
grant INSERT on public.expenses to anon;
grant SELECT on public.expenses to anon;
grant UPDATE on public.expenses to anon;
grant DELETE on public.expenses to anon;
grant TRUNCATE on public.expenses to anon;
grant REFERENCES on public.expenses to anon;
grant TRIGGER on public.expenses to anon;
grant MAINTAIN on public.expenses to anon;
grant INSERT on public.expenses to authenticated;
grant SELECT on public.expenses to authenticated;
grant UPDATE on public.expenses to authenticated;
grant DELETE on public.expenses to authenticated;
grant TRUNCATE on public.expenses to authenticated;
grant REFERENCES on public.expenses to authenticated;
grant TRIGGER on public.expenses to authenticated;
grant MAINTAIN on public.expenses to authenticated;
revoke all on public.expenses_id_seq from anon, authenticated;
grant SELECT on public.expenses_id_seq to anon;
grant UPDATE on public.expenses_id_seq to anon;
grant USAGE on public.expenses_id_seq to anon;
grant SELECT on public.expenses_id_seq to authenticated;
grant UPDATE on public.expenses_id_seq to authenticated;
grant USAGE on public.expenses_id_seq to authenticated;
revoke all on public.gallery from anon, authenticated;
revoke all on public.gallery_id_seq from anon, authenticated;
grant SELECT on public.gallery_id_seq to anon;
grant UPDATE on public.gallery_id_seq to anon;
grant USAGE on public.gallery_id_seq to anon;
grant SELECT on public.gallery_id_seq to authenticated;
grant UPDATE on public.gallery_id_seq to authenticated;
grant USAGE on public.gallery_id_seq to authenticated;
revoke all on public.job_materials from anon, authenticated;
grant INSERT on public.job_materials to anon;
grant SELECT on public.job_materials to anon;
grant UPDATE on public.job_materials to anon;
grant DELETE on public.job_materials to anon;
grant TRUNCATE on public.job_materials to anon;
grant REFERENCES on public.job_materials to anon;
grant TRIGGER on public.job_materials to anon;
grant MAINTAIN on public.job_materials to anon;
grant INSERT on public.job_materials to authenticated;
grant SELECT on public.job_materials to authenticated;
grant UPDATE on public.job_materials to authenticated;
grant DELETE on public.job_materials to authenticated;
grant TRUNCATE on public.job_materials to authenticated;
grant REFERENCES on public.job_materials to authenticated;
grant TRIGGER on public.job_materials to authenticated;
grant MAINTAIN on public.job_materials to authenticated;
revoke all on public.job_materials_id_seq from anon, authenticated;
grant SELECT on public.job_materials_id_seq to anon;
grant UPDATE on public.job_materials_id_seq to anon;
grant USAGE on public.job_materials_id_seq to anon;
grant SELECT on public.job_materials_id_seq to authenticated;
grant UPDATE on public.job_materials_id_seq to authenticated;
grant USAGE on public.job_materials_id_seq to authenticated;
revoke all on public.job_payments from anon, authenticated;
grant INSERT on public.job_payments to anon;
grant SELECT on public.job_payments to anon;
grant UPDATE on public.job_payments to anon;
grant DELETE on public.job_payments to anon;
grant TRUNCATE on public.job_payments to anon;
grant REFERENCES on public.job_payments to anon;
grant TRIGGER on public.job_payments to anon;
grant MAINTAIN on public.job_payments to anon;
grant INSERT on public.job_payments to authenticated;
grant SELECT on public.job_payments to authenticated;
grant UPDATE on public.job_payments to authenticated;
grant DELETE on public.job_payments to authenticated;
grant TRUNCATE on public.job_payments to authenticated;
grant REFERENCES on public.job_payments to authenticated;
grant TRIGGER on public.job_payments to authenticated;
grant MAINTAIN on public.job_payments to authenticated;
revoke all on public.job_payments_id_seq from anon, authenticated;
grant SELECT on public.job_payments_id_seq to anon;
grant UPDATE on public.job_payments_id_seq to anon;
grant USAGE on public.job_payments_id_seq to anon;
grant SELECT on public.job_payments_id_seq to authenticated;
grant UPDATE on public.job_payments_id_seq to authenticated;
grant USAGE on public.job_payments_id_seq to authenticated;
revoke all on public.job_photos from anon, authenticated;
revoke all on public.job_photos_id_seq from anon, authenticated;
grant SELECT on public.job_photos_id_seq to anon;
grant UPDATE on public.job_photos_id_seq to anon;
grant USAGE on public.job_photos_id_seq to anon;
grant SELECT on public.job_photos_id_seq to authenticated;
grant UPDATE on public.job_photos_id_seq to authenticated;
grant USAGE on public.job_photos_id_seq to authenticated;
revoke all on public.jobs from anon, authenticated;
grant INSERT on public.jobs to anon;
grant SELECT on public.jobs to anon;
grant UPDATE on public.jobs to anon;
grant DELETE on public.jobs to anon;
grant TRUNCATE on public.jobs to anon;
grant REFERENCES on public.jobs to anon;
grant TRIGGER on public.jobs to anon;
grant MAINTAIN on public.jobs to anon;
grant INSERT on public.jobs to authenticated;
grant SELECT on public.jobs to authenticated;
grant UPDATE on public.jobs to authenticated;
grant DELETE on public.jobs to authenticated;
grant TRUNCATE on public.jobs to authenticated;
grant REFERENCES on public.jobs to authenticated;
grant TRIGGER on public.jobs to authenticated;
grant MAINTAIN on public.jobs to authenticated;
revoke all on public.jobs_id_seq from anon, authenticated;
grant SELECT on public.jobs_id_seq to anon;
grant UPDATE on public.jobs_id_seq to anon;
grant USAGE on public.jobs_id_seq to anon;
grant SELECT on public.jobs_id_seq to authenticated;
grant UPDATE on public.jobs_id_seq to authenticated;
grant USAGE on public.jobs_id_seq to authenticated;
revoke all on public.layaway_payments from anon, authenticated;
grant INSERT on public.layaway_payments to anon;
grant SELECT on public.layaway_payments to anon;
grant UPDATE on public.layaway_payments to anon;
grant DELETE on public.layaway_payments to anon;
grant TRUNCATE on public.layaway_payments to anon;
grant REFERENCES on public.layaway_payments to anon;
grant TRIGGER on public.layaway_payments to anon;
grant MAINTAIN on public.layaway_payments to anon;
grant INSERT on public.layaway_payments to authenticated;
grant SELECT on public.layaway_payments to authenticated;
grant UPDATE on public.layaway_payments to authenticated;
grant DELETE on public.layaway_payments to authenticated;
grant TRUNCATE on public.layaway_payments to authenticated;
grant REFERENCES on public.layaway_payments to authenticated;
grant TRIGGER on public.layaway_payments to authenticated;
grant MAINTAIN on public.layaway_payments to authenticated;
revoke all on public.layaway_payments_id_seq from anon, authenticated;
grant SELECT on public.layaway_payments_id_seq to anon;
grant UPDATE on public.layaway_payments_id_seq to anon;
grant USAGE on public.layaway_payments_id_seq to anon;
grant SELECT on public.layaway_payments_id_seq to authenticated;
grant UPDATE on public.layaway_payments_id_seq to authenticated;
grant USAGE on public.layaway_payments_id_seq to authenticated;
revoke all on public.layaways from anon, authenticated;
grant INSERT on public.layaways to anon;
grant SELECT on public.layaways to anon;
grant UPDATE on public.layaways to anon;
grant DELETE on public.layaways to anon;
grant TRUNCATE on public.layaways to anon;
grant REFERENCES on public.layaways to anon;
grant TRIGGER on public.layaways to anon;
grant MAINTAIN on public.layaways to anon;
grant INSERT on public.layaways to authenticated;
grant SELECT on public.layaways to authenticated;
grant UPDATE on public.layaways to authenticated;
grant DELETE on public.layaways to authenticated;
grant TRUNCATE on public.layaways to authenticated;
grant REFERENCES on public.layaways to authenticated;
grant TRIGGER on public.layaways to authenticated;
grant MAINTAIN on public.layaways to authenticated;
revoke all on public.layaways_id_seq from anon, authenticated;
grant SELECT on public.layaways_id_seq to anon;
grant UPDATE on public.layaways_id_seq to anon;
grant USAGE on public.layaways_id_seq to anon;
grant SELECT on public.layaways_id_seq to authenticated;
grant UPDATE on public.layaways_id_seq to authenticated;
grant USAGE on public.layaways_id_seq to authenticated;
revoke all on public.login_attempts from anon, authenticated;
grant INSERT on public.login_attempts to anon;
grant SELECT on public.login_attempts to anon;
grant UPDATE on public.login_attempts to anon;
grant DELETE on public.login_attempts to anon;
grant TRUNCATE on public.login_attempts to anon;
grant REFERENCES on public.login_attempts to anon;
grant TRIGGER on public.login_attempts to anon;
grant MAINTAIN on public.login_attempts to anon;
grant INSERT on public.login_attempts to authenticated;
grant SELECT on public.login_attempts to authenticated;
grant UPDATE on public.login_attempts to authenticated;
grant DELETE on public.login_attempts to authenticated;
grant TRUNCATE on public.login_attempts to authenticated;
grant REFERENCES on public.login_attempts to authenticated;
grant TRIGGER on public.login_attempts to authenticated;
grant MAINTAIN on public.login_attempts to authenticated;
revoke all on public.login_attempts_id_seq from anon, authenticated;
grant SELECT on public.login_attempts_id_seq to anon;
grant UPDATE on public.login_attempts_id_seq to anon;
grant USAGE on public.login_attempts_id_seq to anon;
grant SELECT on public.login_attempts_id_seq to authenticated;
grant UPDATE on public.login_attempts_id_seq to authenticated;
grant USAGE on public.login_attempts_id_seq to authenticated;
revoke all on public.message_log from anon, authenticated;
grant INSERT on public.message_log to anon;
grant SELECT on public.message_log to anon;
grant UPDATE on public.message_log to anon;
grant DELETE on public.message_log to anon;
grant TRUNCATE on public.message_log to anon;
grant REFERENCES on public.message_log to anon;
grant TRIGGER on public.message_log to anon;
grant MAINTAIN on public.message_log to anon;
grant INSERT on public.message_log to authenticated;
grant SELECT on public.message_log to authenticated;
grant UPDATE on public.message_log to authenticated;
grant DELETE on public.message_log to authenticated;
grant TRUNCATE on public.message_log to authenticated;
grant REFERENCES on public.message_log to authenticated;
grant TRIGGER on public.message_log to authenticated;
grant MAINTAIN on public.message_log to authenticated;
revoke all on public.message_log_id_seq from anon, authenticated;
grant SELECT on public.message_log_id_seq to anon;
grant UPDATE on public.message_log_id_seq to anon;
grant USAGE on public.message_log_id_seq to anon;
grant SELECT on public.message_log_id_seq to authenticated;
grant UPDATE on public.message_log_id_seq to authenticated;
grant USAGE on public.message_log_id_seq to authenticated;
revoke all on public.mpesa_payments from anon, authenticated;
revoke all on public.mpesa_payments_id_seq from anon, authenticated;
grant SELECT on public.mpesa_payments_id_seq to anon;
grant UPDATE on public.mpesa_payments_id_seq to anon;
grant USAGE on public.mpesa_payments_id_seq to anon;
grant SELECT on public.mpesa_payments_id_seq to authenticated;
grant UPDATE on public.mpesa_payments_id_seq to authenticated;
grant USAGE on public.mpesa_payments_id_seq to authenticated;
revoke all on public.order_items from anon, authenticated;
grant INSERT on public.order_items to anon;
grant SELECT on public.order_items to anon;
grant UPDATE on public.order_items to anon;
grant DELETE on public.order_items to anon;
grant TRUNCATE on public.order_items to anon;
grant REFERENCES on public.order_items to anon;
grant TRIGGER on public.order_items to anon;
grant MAINTAIN on public.order_items to anon;
grant INSERT on public.order_items to authenticated;
grant SELECT on public.order_items to authenticated;
grant UPDATE on public.order_items to authenticated;
grant DELETE on public.order_items to authenticated;
grant TRUNCATE on public.order_items to authenticated;
grant REFERENCES on public.order_items to authenticated;
grant TRIGGER on public.order_items to authenticated;
grant MAINTAIN on public.order_items to authenticated;
revoke all on public.order_items_id_seq from anon, authenticated;
grant SELECT on public.order_items_id_seq to anon;
grant UPDATE on public.order_items_id_seq to anon;
grant USAGE on public.order_items_id_seq to anon;
grant SELECT on public.order_items_id_seq to authenticated;
grant UPDATE on public.order_items_id_seq to authenticated;
grant USAGE on public.order_items_id_seq to authenticated;
revoke all on public.order_payments from anon, authenticated;
grant INSERT on public.order_payments to anon;
grant SELECT on public.order_payments to anon;
grant UPDATE on public.order_payments to anon;
grant DELETE on public.order_payments to anon;
grant TRUNCATE on public.order_payments to anon;
grant REFERENCES on public.order_payments to anon;
grant TRIGGER on public.order_payments to anon;
grant MAINTAIN on public.order_payments to anon;
grant INSERT on public.order_payments to authenticated;
grant SELECT on public.order_payments to authenticated;
grant UPDATE on public.order_payments to authenticated;
grant DELETE on public.order_payments to authenticated;
grant TRUNCATE on public.order_payments to authenticated;
grant REFERENCES on public.order_payments to authenticated;
grant TRIGGER on public.order_payments to authenticated;
grant MAINTAIN on public.order_payments to authenticated;
revoke all on public.order_payments_id_seq from anon, authenticated;
grant SELECT on public.order_payments_id_seq to anon;
grant UPDATE on public.order_payments_id_seq to anon;
grant USAGE on public.order_payments_id_seq to anon;
grant SELECT on public.order_payments_id_seq to authenticated;
grant UPDATE on public.order_payments_id_seq to authenticated;
grant USAGE on public.order_payments_id_seq to authenticated;
revoke all on public.order_refunds from anon, authenticated;
grant INSERT on public.order_refunds to anon;
grant SELECT on public.order_refunds to anon;
grant UPDATE on public.order_refunds to anon;
grant DELETE on public.order_refunds to anon;
grant TRUNCATE on public.order_refunds to anon;
grant REFERENCES on public.order_refunds to anon;
grant TRIGGER on public.order_refunds to anon;
grant MAINTAIN on public.order_refunds to anon;
grant INSERT on public.order_refunds to authenticated;
grant SELECT on public.order_refunds to authenticated;
grant UPDATE on public.order_refunds to authenticated;
grant DELETE on public.order_refunds to authenticated;
grant TRUNCATE on public.order_refunds to authenticated;
grant REFERENCES on public.order_refunds to authenticated;
grant TRIGGER on public.order_refunds to authenticated;
grant MAINTAIN on public.order_refunds to authenticated;
revoke all on public.order_refunds_id_seq from anon, authenticated;
grant SELECT on public.order_refunds_id_seq to anon;
grant UPDATE on public.order_refunds_id_seq to anon;
grant USAGE on public.order_refunds_id_seq to anon;
grant SELECT on public.order_refunds_id_seq to authenticated;
grant UPDATE on public.order_refunds_id_seq to authenticated;
grant USAGE on public.order_refunds_id_seq to authenticated;
revoke all on public.orders from anon, authenticated;
grant INSERT on public.orders to anon;
grant SELECT on public.orders to anon;
grant UPDATE on public.orders to anon;
grant DELETE on public.orders to anon;
grant TRUNCATE on public.orders to anon;
grant REFERENCES on public.orders to anon;
grant TRIGGER on public.orders to anon;
grant MAINTAIN on public.orders to anon;
grant INSERT on public.orders to authenticated;
grant SELECT on public.orders to authenticated;
grant UPDATE on public.orders to authenticated;
grant DELETE on public.orders to authenticated;
grant TRUNCATE on public.orders to authenticated;
grant REFERENCES on public.orders to authenticated;
grant TRIGGER on public.orders to authenticated;
grant MAINTAIN on public.orders to authenticated;
revoke all on public.orders_id_seq from anon, authenticated;
grant SELECT on public.orders_id_seq to anon;
grant UPDATE on public.orders_id_seq to anon;
grant USAGE on public.orders_id_seq to anon;
grant SELECT on public.orders_id_seq to authenticated;
grant UPDATE on public.orders_id_seq to authenticated;
grant USAGE on public.orders_id_seq to authenticated;
revoke all on public.product_colours from anon, authenticated;
revoke all on public.product_colours_id_seq from anon, authenticated;
grant SELECT on public.product_colours_id_seq to anon;
grant UPDATE on public.product_colours_id_seq to anon;
grant USAGE on public.product_colours_id_seq to anon;
grant SELECT on public.product_colours_id_seq to authenticated;
grant UPDATE on public.product_colours_id_seq to authenticated;
grant USAGE on public.product_colours_id_seq to authenticated;
revoke all on public.products from anon, authenticated;
grant INSERT on public.products to anon;
grant UPDATE on public.products to anon;
grant DELETE on public.products to anon;
grant TRUNCATE on public.products to anon;
grant REFERENCES on public.products to anon;
grant TRIGGER on public.products to anon;
grant MAINTAIN on public.products to anon;
grant INSERT on public.products to authenticated;
grant SELECT on public.products to authenticated;
grant UPDATE on public.products to authenticated;
grant DELETE on public.products to authenticated;
grant TRUNCATE on public.products to authenticated;
grant REFERENCES on public.products to authenticated;
grant TRIGGER on public.products to authenticated;
grant MAINTAIN on public.products to authenticated;
revoke all on public.products_id_seq from anon, authenticated;
grant SELECT on public.products_id_seq to anon;
grant UPDATE on public.products_id_seq to anon;
grant USAGE on public.products_id_seq to anon;
grant SELECT on public.products_id_seq to authenticated;
grant UPDATE on public.products_id_seq to authenticated;
grant USAGE on public.products_id_seq to authenticated;
revoke all on public.purchase_items from anon, authenticated;
grant INSERT on public.purchase_items to anon;
grant SELECT on public.purchase_items to anon;
grant UPDATE on public.purchase_items to anon;
grant DELETE on public.purchase_items to anon;
grant TRUNCATE on public.purchase_items to anon;
grant REFERENCES on public.purchase_items to anon;
grant TRIGGER on public.purchase_items to anon;
grant MAINTAIN on public.purchase_items to anon;
grant INSERT on public.purchase_items to authenticated;
grant SELECT on public.purchase_items to authenticated;
grant UPDATE on public.purchase_items to authenticated;
grant DELETE on public.purchase_items to authenticated;
grant TRUNCATE on public.purchase_items to authenticated;
grant REFERENCES on public.purchase_items to authenticated;
grant TRIGGER on public.purchase_items to authenticated;
grant MAINTAIN on public.purchase_items to authenticated;
revoke all on public.purchase_items_id_seq from anon, authenticated;
grant SELECT on public.purchase_items_id_seq to anon;
grant UPDATE on public.purchase_items_id_seq to anon;
grant USAGE on public.purchase_items_id_seq to anon;
grant SELECT on public.purchase_items_id_seq to authenticated;
grant UPDATE on public.purchase_items_id_seq to authenticated;
grant USAGE on public.purchase_items_id_seq to authenticated;
revoke all on public.purchases from anon, authenticated;
grant INSERT on public.purchases to anon;
grant SELECT on public.purchases to anon;
grant UPDATE on public.purchases to anon;
grant DELETE on public.purchases to anon;
grant TRUNCATE on public.purchases to anon;
grant REFERENCES on public.purchases to anon;
grant TRIGGER on public.purchases to anon;
grant MAINTAIN on public.purchases to anon;
grant INSERT on public.purchases to authenticated;
grant SELECT on public.purchases to authenticated;
grant UPDATE on public.purchases to authenticated;
grant DELETE on public.purchases to authenticated;
grant TRUNCATE on public.purchases to authenticated;
grant REFERENCES on public.purchases to authenticated;
grant TRIGGER on public.purchases to authenticated;
grant MAINTAIN on public.purchases to authenticated;
revoke all on public.purchases_id_seq from anon, authenticated;
grant SELECT on public.purchases_id_seq to anon;
grant UPDATE on public.purchases_id_seq to anon;
grant USAGE on public.purchases_id_seq to anon;
grant SELECT on public.purchases_id_seq to authenticated;
grant UPDATE on public.purchases_id_seq to authenticated;
grant USAGE on public.purchases_id_seq to authenticated;
revoke all on public.push_subscriptions from anon, authenticated;
revoke all on public.push_subscriptions_id_seq from anon, authenticated;
grant SELECT on public.push_subscriptions_id_seq to anon;
grant UPDATE on public.push_subscriptions_id_seq to anon;
grant USAGE on public.push_subscriptions_id_seq to anon;
grant SELECT on public.push_subscriptions_id_seq to authenticated;
grant UPDATE on public.push_subscriptions_id_seq to authenticated;
grant USAGE on public.push_subscriptions_id_seq to authenticated;
revoke all on public.quotation_items from anon, authenticated;
grant INSERT on public.quotation_items to anon;
grant SELECT on public.quotation_items to anon;
grant UPDATE on public.quotation_items to anon;
grant DELETE on public.quotation_items to anon;
grant TRUNCATE on public.quotation_items to anon;
grant REFERENCES on public.quotation_items to anon;
grant TRIGGER on public.quotation_items to anon;
grant MAINTAIN on public.quotation_items to anon;
grant INSERT on public.quotation_items to authenticated;
grant SELECT on public.quotation_items to authenticated;
grant UPDATE on public.quotation_items to authenticated;
grant DELETE on public.quotation_items to authenticated;
grant TRUNCATE on public.quotation_items to authenticated;
grant REFERENCES on public.quotation_items to authenticated;
grant TRIGGER on public.quotation_items to authenticated;
grant MAINTAIN on public.quotation_items to authenticated;
revoke all on public.quotation_items_id_seq from anon, authenticated;
grant SELECT on public.quotation_items_id_seq to anon;
grant UPDATE on public.quotation_items_id_seq to anon;
grant USAGE on public.quotation_items_id_seq to anon;
grant SELECT on public.quotation_items_id_seq to authenticated;
grant UPDATE on public.quotation_items_id_seq to authenticated;
grant USAGE on public.quotation_items_id_seq to authenticated;
revoke all on public.quotation_revisions from anon, authenticated;
revoke all on public.quotation_revisions_id_seq from anon, authenticated;
grant SELECT on public.quotation_revisions_id_seq to anon;
grant UPDATE on public.quotation_revisions_id_seq to anon;
grant USAGE on public.quotation_revisions_id_seq to anon;
grant SELECT on public.quotation_revisions_id_seq to authenticated;
grant UPDATE on public.quotation_revisions_id_seq to authenticated;
grant USAGE on public.quotation_revisions_id_seq to authenticated;
revoke all on public.quotations from anon, authenticated;
grant INSERT on public.quotations to anon;
grant SELECT on public.quotations to anon;
grant UPDATE on public.quotations to anon;
grant DELETE on public.quotations to anon;
grant TRUNCATE on public.quotations to anon;
grant REFERENCES on public.quotations to anon;
grant TRIGGER on public.quotations to anon;
grant MAINTAIN on public.quotations to anon;
grant INSERT on public.quotations to authenticated;
grant SELECT on public.quotations to authenticated;
grant UPDATE on public.quotations to authenticated;
grant DELETE on public.quotations to authenticated;
grant TRUNCATE on public.quotations to authenticated;
grant REFERENCES on public.quotations to authenticated;
grant TRIGGER on public.quotations to authenticated;
grant MAINTAIN on public.quotations to authenticated;
revoke all on public.quotations_id_seq from anon, authenticated;
grant SELECT on public.quotations_id_seq to anon;
grant UPDATE on public.quotations_id_seq to anon;
grant USAGE on public.quotations_id_seq to anon;
grant SELECT on public.quotations_id_seq to authenticated;
grant UPDATE on public.quotations_id_seq to authenticated;
grant USAGE on public.quotations_id_seq to authenticated;
revoke all on public.reviews from anon, authenticated;
revoke all on public.reviews_id_seq from anon, authenticated;
grant SELECT on public.reviews_id_seq to anon;
grant UPDATE on public.reviews_id_seq to anon;
grant USAGE on public.reviews_id_seq to anon;
grant SELECT on public.reviews_id_seq to authenticated;
grant UPDATE on public.reviews_id_seq to authenticated;
grant USAGE on public.reviews_id_seq to authenticated;
revoke all on public.rolls from anon, authenticated;
revoke all on public.rolls_id_seq from anon, authenticated;
grant SELECT on public.rolls_id_seq to anon;
grant UPDATE on public.rolls_id_seq to anon;
grant USAGE on public.rolls_id_seq to anon;
grant SELECT on public.rolls_id_seq to authenticated;
grant UPDATE on public.rolls_id_seq to authenticated;
grant USAGE on public.rolls_id_seq to authenticated;
revoke all on public.sale_returns from anon, authenticated;
revoke all on public.sale_returns_id_seq from anon, authenticated;
grant SELECT on public.sale_returns_id_seq to anon;
grant UPDATE on public.sale_returns_id_seq to anon;
grant USAGE on public.sale_returns_id_seq to anon;
grant SELECT on public.sale_returns_id_seq to authenticated;
grant UPDATE on public.sale_returns_id_seq to authenticated;
grant USAGE on public.sale_returns_id_seq to authenticated;
revoke all on public.sales from anon, authenticated;
grant INSERT on public.sales to anon;
grant SELECT on public.sales to anon;
grant UPDATE on public.sales to anon;
grant DELETE on public.sales to anon;
grant TRUNCATE on public.sales to anon;
grant REFERENCES on public.sales to anon;
grant TRIGGER on public.sales to anon;
grant MAINTAIN on public.sales to anon;
grant INSERT on public.sales to authenticated;
grant SELECT on public.sales to authenticated;
grant UPDATE on public.sales to authenticated;
grant DELETE on public.sales to authenticated;
grant TRUNCATE on public.sales to authenticated;
grant REFERENCES on public.sales to authenticated;
grant TRIGGER on public.sales to authenticated;
grant MAINTAIN on public.sales to authenticated;
revoke all on public.sales_id_seq from anon, authenticated;
grant SELECT on public.sales_id_seq to anon;
grant UPDATE on public.sales_id_seq to anon;
grant USAGE on public.sales_id_seq to anon;
grant SELECT on public.sales_id_seq to authenticated;
grant UPDATE on public.sales_id_seq to authenticated;
grant USAGE on public.sales_id_seq to authenticated;
revoke all on public.site_events from anon, authenticated;
revoke all on public.site_settings from anon, authenticated;
revoke all on public.stock_count_lines from anon, authenticated;
revoke all on public.stock_counts from anon, authenticated;
revoke all on public.stock_counts_id_seq from anon, authenticated;
grant SELECT on public.stock_counts_id_seq to anon;
grant UPDATE on public.stock_counts_id_seq to anon;
grant USAGE on public.stock_counts_id_seq to anon;
grant SELECT on public.stock_counts_id_seq to authenticated;
grant UPDATE on public.stock_counts_id_seq to authenticated;
grant USAGE on public.stock_counts_id_seq to authenticated;
revoke all on public.stock_gaps from anon, authenticated;
revoke all on public.stock_gaps_id_seq from anon, authenticated;
grant SELECT on public.stock_gaps_id_seq to anon;
grant UPDATE on public.stock_gaps_id_seq to anon;
grant USAGE on public.stock_gaps_id_seq to anon;
grant SELECT on public.stock_gaps_id_seq to authenticated;
grant UPDATE on public.stock_gaps_id_seq to authenticated;
grant USAGE on public.stock_gaps_id_seq to authenticated;
revoke all on public.stock_movements from anon, authenticated;
grant INSERT on public.stock_movements to anon;
grant SELECT on public.stock_movements to anon;
grant UPDATE on public.stock_movements to anon;
grant DELETE on public.stock_movements to anon;
grant TRUNCATE on public.stock_movements to anon;
grant REFERENCES on public.stock_movements to anon;
grant TRIGGER on public.stock_movements to anon;
grant MAINTAIN on public.stock_movements to anon;
grant INSERT on public.stock_movements to authenticated;
grant SELECT on public.stock_movements to authenticated;
grant UPDATE on public.stock_movements to authenticated;
grant DELETE on public.stock_movements to authenticated;
grant TRUNCATE on public.stock_movements to authenticated;
grant REFERENCES on public.stock_movements to authenticated;
grant TRIGGER on public.stock_movements to authenticated;
grant MAINTAIN on public.stock_movements to authenticated;
revoke all on public.stock_movements_id_seq from anon, authenticated;
grant SELECT on public.stock_movements_id_seq to anon;
grant UPDATE on public.stock_movements_id_seq to anon;
grant USAGE on public.stock_movements_id_seq to anon;
grant SELECT on public.stock_movements_id_seq to authenticated;
grant UPDATE on public.stock_movements_id_seq to authenticated;
grant USAGE on public.stock_movements_id_seq to authenticated;
revoke all on public.stock_transfer_items from anon, authenticated;
grant INSERT on public.stock_transfer_items to anon;
grant SELECT on public.stock_transfer_items to anon;
grant UPDATE on public.stock_transfer_items to anon;
grant DELETE on public.stock_transfer_items to anon;
grant TRUNCATE on public.stock_transfer_items to anon;
grant REFERENCES on public.stock_transfer_items to anon;
grant TRIGGER on public.stock_transfer_items to anon;
grant MAINTAIN on public.stock_transfer_items to anon;
grant INSERT on public.stock_transfer_items to authenticated;
grant SELECT on public.stock_transfer_items to authenticated;
grant UPDATE on public.stock_transfer_items to authenticated;
grant DELETE on public.stock_transfer_items to authenticated;
grant TRUNCATE on public.stock_transfer_items to authenticated;
grant REFERENCES on public.stock_transfer_items to authenticated;
grant TRIGGER on public.stock_transfer_items to authenticated;
grant MAINTAIN on public.stock_transfer_items to authenticated;
revoke all on public.stock_transfer_items_id_seq from anon, authenticated;
grant SELECT on public.stock_transfer_items_id_seq to anon;
grant UPDATE on public.stock_transfer_items_id_seq to anon;
grant USAGE on public.stock_transfer_items_id_seq to anon;
grant SELECT on public.stock_transfer_items_id_seq to authenticated;
grant UPDATE on public.stock_transfer_items_id_seq to authenticated;
grant USAGE on public.stock_transfer_items_id_seq to authenticated;
revoke all on public.stock_transfers from anon, authenticated;
grant INSERT on public.stock_transfers to anon;
grant SELECT on public.stock_transfers to anon;
grant UPDATE on public.stock_transfers to anon;
grant DELETE on public.stock_transfers to anon;
grant TRUNCATE on public.stock_transfers to anon;
grant REFERENCES on public.stock_transfers to anon;
grant TRIGGER on public.stock_transfers to anon;
grant MAINTAIN on public.stock_transfers to anon;
grant INSERT on public.stock_transfers to authenticated;
grant SELECT on public.stock_transfers to authenticated;
grant UPDATE on public.stock_transfers to authenticated;
grant DELETE on public.stock_transfers to authenticated;
grant TRUNCATE on public.stock_transfers to authenticated;
grant REFERENCES on public.stock_transfers to authenticated;
grant TRIGGER on public.stock_transfers to authenticated;
grant MAINTAIN on public.stock_transfers to authenticated;
revoke all on public.stock_transfers_id_seq from anon, authenticated;
grant SELECT on public.stock_transfers_id_seq to anon;
grant UPDATE on public.stock_transfers_id_seq to anon;
grant USAGE on public.stock_transfers_id_seq to anon;
grant SELECT on public.stock_transfers_id_seq to authenticated;
grant UPDATE on public.stock_transfers_id_seq to authenticated;
grant USAGE on public.stock_transfers_id_seq to authenticated;
revoke all on public.supplier_orders from anon, authenticated;
revoke all on public.supplier_orders_id_seq from anon, authenticated;
grant SELECT on public.supplier_orders_id_seq to anon;
grant UPDATE on public.supplier_orders_id_seq to anon;
grant USAGE on public.supplier_orders_id_seq to anon;
grant SELECT on public.supplier_orders_id_seq to authenticated;
grant UPDATE on public.supplier_orders_id_seq to authenticated;
grant USAGE on public.supplier_orders_id_seq to authenticated;
revoke all on public.supplier_payments from anon, authenticated;
grant INSERT on public.supplier_payments to anon;
grant SELECT on public.supplier_payments to anon;
grant UPDATE on public.supplier_payments to anon;
grant DELETE on public.supplier_payments to anon;
grant TRUNCATE on public.supplier_payments to anon;
grant REFERENCES on public.supplier_payments to anon;
grant TRIGGER on public.supplier_payments to anon;
grant MAINTAIN on public.supplier_payments to anon;
grant INSERT on public.supplier_payments to authenticated;
grant SELECT on public.supplier_payments to authenticated;
grant UPDATE on public.supplier_payments to authenticated;
grant DELETE on public.supplier_payments to authenticated;
grant TRUNCATE on public.supplier_payments to authenticated;
grant REFERENCES on public.supplier_payments to authenticated;
grant TRIGGER on public.supplier_payments to authenticated;
grant MAINTAIN on public.supplier_payments to authenticated;
revoke all on public.supplier_payments_id_seq from anon, authenticated;
grant SELECT on public.supplier_payments_id_seq to anon;
grant UPDATE on public.supplier_payments_id_seq to anon;
grant USAGE on public.supplier_payments_id_seq to anon;
grant SELECT on public.supplier_payments_id_seq to authenticated;
grant UPDATE on public.supplier_payments_id_seq to authenticated;
grant USAGE on public.supplier_payments_id_seq to authenticated;
revoke all on public.suppliers from anon, authenticated;
grant INSERT on public.suppliers to anon;
grant SELECT on public.suppliers to anon;
grant UPDATE on public.suppliers to anon;
grant DELETE on public.suppliers to anon;
grant TRUNCATE on public.suppliers to anon;
grant REFERENCES on public.suppliers to anon;
grant TRIGGER on public.suppliers to anon;
grant MAINTAIN on public.suppliers to anon;
grant INSERT on public.suppliers to authenticated;
grant SELECT on public.suppliers to authenticated;
grant UPDATE on public.suppliers to authenticated;
grant DELETE on public.suppliers to authenticated;
grant TRUNCATE on public.suppliers to authenticated;
grant REFERENCES on public.suppliers to authenticated;
grant TRIGGER on public.suppliers to authenticated;
grant MAINTAIN on public.suppliers to authenticated;
revoke all on public.suppliers_id_seq from anon, authenticated;
grant SELECT on public.suppliers_id_seq to anon;
grant UPDATE on public.suppliers_id_seq to anon;
grant USAGE on public.suppliers_id_seq to anon;
grant SELECT on public.suppliers_id_seq to authenticated;
grant UPDATE on public.suppliers_id_seq to authenticated;
grant USAGE on public.suppliers_id_seq to authenticated;
revoke all on public.targets from anon, authenticated;
revoke all on public.web_orders from anon, authenticated;
grant INSERT on public.web_orders to anon;
grant SELECT on public.web_orders to anon;
grant UPDATE on public.web_orders to anon;
grant DELETE on public.web_orders to anon;
grant TRUNCATE on public.web_orders to anon;
grant REFERENCES on public.web_orders to anon;
grant TRIGGER on public.web_orders to anon;
grant MAINTAIN on public.web_orders to anon;
grant INSERT on public.web_orders to authenticated;
grant SELECT on public.web_orders to authenticated;
grant UPDATE on public.web_orders to authenticated;
grant DELETE on public.web_orders to authenticated;
grant TRUNCATE on public.web_orders to authenticated;
grant REFERENCES on public.web_orders to authenticated;
grant TRIGGER on public.web_orders to authenticated;
grant MAINTAIN on public.web_orders to authenticated;
revoke all on public.web_orders_id_seq from anon, authenticated;
grant SELECT on public.web_orders_id_seq to anon;
grant UPDATE on public.web_orders_id_seq to anon;
grant USAGE on public.web_orders_id_seq to anon;
grant SELECT on public.web_orders_id_seq to authenticated;
grant UPDATE on public.web_orders_id_seq to authenticated;
grant USAGE on public.web_orders_id_seq to authenticated;
revoke all on public.worker_entries from anon, authenticated;
revoke all on public.worker_entries_id_seq from anon, authenticated;
grant SELECT on public.worker_entries_id_seq to anon;
grant UPDATE on public.worker_entries_id_seq to anon;
grant USAGE on public.worker_entries_id_seq to anon;
grant SELECT on public.worker_entries_id_seq to authenticated;
grant UPDATE on public.worker_entries_id_seq to authenticated;
grant USAGE on public.worker_entries_id_seq to authenticated;
revoke all on public.workers from anon, authenticated;
revoke all on public.workers_id_seq from anon, authenticated;
grant SELECT on public.workers_id_seq to anon;
grant UPDATE on public.workers_id_seq to anon;
grant USAGE on public.workers_id_seq to anon;
grant SELECT on public.workers_id_seq to authenticated;
grant UPDATE on public.workers_id_seq to authenticated;
grant USAGE on public.workers_id_seq to authenticated;
revoke all on function log_sale(bigint,integer,text,bigint,bigint) from public, anon, authenticated;
grant execute on function log_sale(bigint,integer,text,bigint,bigint) to service_role;
revoke all on function customer_balances(bigint) from public, anon, authenticated;
grant execute on function customer_balances(bigint) to service_role;
revoke all on function ke_date(timestamp with time zone) from public, anon, authenticated;
grant execute on function ke_date(timestamp with time zone) to service_role;
revoke all on function supplier_balances() from public, anon, authenticated;
grant execute on function supplier_balances() to service_role;
revoke all on function debtors() from public, anon, authenticated;
grant execute on function debtors() to service_role;
revoke all on function customer_statement(bigint) from public, anon, authenticated;
grant execute on function customer_statement(bigint) to service_role;
revoke all on function import_customers(jsonb,bigint) from public, anon, authenticated;
grant execute on function import_customers(jsonb,bigint) to service_role;
revoke all on function import_suppliers(jsonb,bigint) from public, anon, authenticated;
grant execute on function import_suppliers(jsonb,bigint) to service_role;
revoke all on function main_branch_id() from public, anon, authenticated;
grant execute on function main_branch_id() to service_role;
revoke all on function sync_product_total() from public, anon, authenticated;
grant execute on function sync_product_total() to service_role;
revoke all on function product_initial_stock() from public, anon, authenticated;
grant execute on function product_initial_stock() to service_role;
revoke all on function guard_product_stock() from public, anon, authenticated;
grant execute on function guard_product_stock() to service_role;
revoke all on function branch_stock_change(bigint,bigint,numeric) from public, anon, authenticated;
grant execute on function branch_stock_change(bigint,bigint,numeric) to service_role;
revoke all on function transfer_stock(bigint,bigint,jsonb,text,bigint) from public, anon, authenticated;
grant execute on function transfer_stock(bigint,bigint,jsonb,text,bigint) to service_role;
revoke all on function record_order_payment(bigint,numeric,text,bigint,text,bigint) from public, anon, authenticated;
grant execute on function record_order_payment(bigint,numeric,text,bigint,text,bigint) to service_role;
revoke all on function pay_customer(bigint,numeric,text,text,bigint,bigint) from public, anon, authenticated;
grant execute on function pay_customer(bigint,numeric,text,text,bigint,bigint) to service_role;
revoke all on function cancel_order(bigint,text,bigint) from public, anon, authenticated;
grant execute on function cancel_order(bigint,text,bigint) to service_role;
revoke all on function adjust_stock(bigint,numeric,text,text,bigint,bigint) from public, anon, authenticated;
grant execute on function adjust_stock(bigint,numeric,text,text,bigint,bigint) to service_role;
revoke all on function receive_purchase(bigint,jsonb,text,numeric,text,text,bigint,text,bigint) from public, anon, authenticated;
grant execute on function receive_purchase(bigint,jsonb,text,numeric,text,text,bigint,text,bigint) to service_role;
revoke all on function record_supplier_payment(bigint,bigint,numeric,text,bigint,text,bigint) from public, anon, authenticated;
grant execute on function record_supplier_payment(bigint,bigint,numeric,text,bigint,text,bigint) to service_role;
revoke all on function import_products(jsonb,bigint,bigint) from public, anon, authenticated;
grant execute on function import_products(jsonb,bigint,bigint) to service_role;
revoke all on function money_in(date,date,bigint) from public, anon, authenticated;
grant execute on function money_in(date,date,bigint) to service_role;
revoke all on function expected_cash(date,bigint) from public, anon, authenticated;
grant execute on function expected_cash(date,bigint) to service_role;
revoke all on function sales_summary(bigint) from public, anon, authenticated;
grant execute on function sales_summary(bigint) to service_role;
revoke all on function top_products(integer,integer,text,bigint) from public, anon, authenticated;
grant execute on function top_products(integer,integer,text,bigint) to service_role;
revoke all on function business_report(date,date,bigint) from public, anon, authenticated;
grant execute on function business_report(date,date,bigint) to service_role;
revoke all on function reorder_suggestions(integer,integer,bigint) from public, anon, authenticated;
grant execute on function reorder_suggestions(integer,integer,bigint) to service_role;
revoke all on function reserve_items(text,text,bigint,jsonb,text) from public, anon, authenticated;
grant execute on function reserve_items(text,text,bigint,jsonb,text) to anon;
grant execute on function reserve_items(text,text,bigint,jsonb,text) to authenticated;
grant execute on function reserve_items(text,text,bigint,jsonb,text) to service_role;
revoke all on function customer_scores() from public, anon, authenticated;
grant execute on function customer_scores() to service_role;
revoke all on function sales_trends(integer,bigint) from public, anon, authenticated;
grant execute on function sales_trends(integer,bigint) to service_role;
revoke all on function job_payment(bigint,numeric,text,text,bigint,bigint) from public, anon, authenticated;
grant execute on function job_payment(bigint,numeric,text,text,bigint,bigint) to service_role;
revoke all on function job_add_material(bigint,bigint,numeric,bigint) from public, anon, authenticated;
grant execute on function job_add_material(bigint,bigint,numeric,bigint) to service_role;
revoke all on function layaway_pay(bigint,numeric,text,bigint,bigint) from public, anon, authenticated;
grant execute on function layaway_pay(bigint,numeric,text,bigint,bigint) to service_role;
revoke all on function layaway_create(bigint,text,text,jsonb,bigint,numeric,text,date,bigint) from public, anon, authenticated;
grant execute on function layaway_create(bigint,text,text,jsonb,bigint,numeric,text,date,bigint) to service_role;
revoke all on function layaway_cancel(bigint,numeric,text,bigint) from public, anon, authenticated;
grant execute on function layaway_cancel(bigint,numeric,text,bigint) to service_role;
revoke all on function customer_portal(text) from public, anon, authenticated;
grant execute on function customer_portal(text) to service_role;
grant execute on function customer_portal(text) to anon;
grant execute on function customer_portal(text) to authenticated;
revoke all on function price_history(bigint) from public, anon, authenticated;
grant execute on function price_history(bigint) to service_role;
revoke all on function site_info() from public, anon, authenticated;
grant execute on function site_info() to service_role;
grant execute on function site_info() to anon;
grant execute on function site_info() to authenticated;
revoke all on function book_visit(text,text,bigint,text,text) from public, anon, authenticated;
grant execute on function book_visit(text,text,bigint,text,text) to service_role;
grant execute on function book_visit(text,text,bigint,text,text) to anon;
grant execute on function book_visit(text,text,bigint,text,text) to authenticated;
revoke all on function track_order(text,text) from public, anon, authenticated;
grant execute on function track_order(text,text) to service_role;
grant execute on function track_order(text,text) to anon;
grant execute on function track_order(text,text) to authenticated;
revoke all on function review_customer(text) from public, anon, authenticated;
grant execute on function review_customer(text) to service_role;
grant execute on function review_customer(text) to anon;
grant execute on function review_customer(text) to authenticated;
revoke all on function submit_review(text,integer,text) from public, anon, authenticated;
grant execute on function submit_review(text,integer,text) to service_role;
grant execute on function submit_review(text,integer,text) to anon;
grant execute on function submit_review(text,integer,text) to authenticated;
revoke all on function log_site_event(text,text) from public, anon, authenticated;
grant execute on function log_site_event(text,text) to service_role;
grant execute on function log_site_event(text,text) to anon;
grant execute on function log_site_event(text,text) to authenticated;
revoke all on function site_stats(integer) from public, anon, authenticated;
grant execute on function site_stats(integer) to service_role;
revoke all on function deposit_balance(bigint) from public, anon, authenticated;
grant execute on function deposit_balance(bigint) to service_role;
revoke all on function deposit_balances() from public, anon, authenticated;
grant execute on function deposit_balances() to service_role;
revoke all on function deposit_add(bigint,numeric,text,text,bigint,bigint,bigint) from public, anon, authenticated;
grant execute on function deposit_add(bigint,numeric,text,text,bigint,bigint,bigint) to service_role;
revoke all on function deposit_use(bigint,bigint,numeric,bigint) from public, anon, authenticated;
grant execute on function deposit_use(bigint,bigint,numeric,bigint) to service_role;
revoke all on function deposit_refund(bigint,numeric,text,text,bigint,bigint) from public, anon, authenticated;
grant execute on function deposit_refund(bigint,numeric,text,text,bigint,bigint) to service_role;
revoke all on function stock_count_start(bigint,text,bigint) from public, anon, authenticated;
grant execute on function stock_count_start(bigint,text,bigint) to service_role;
revoke all on function stock_count_apply(bigint,bigint) from public, anon, authenticated;
grant execute on function stock_count_apply(bigint,bigint) to service_role;
revoke all on function make_offcut(bigint,numeric,numeric,bigint,text,bigint) from public, anon, authenticated;
grant execute on function make_offcut(bigint,numeric,numeric,bigint,text,bigint) to service_role;
revoke all on function roll_status(bigint) from public, anon, authenticated;
grant execute on function roll_status(bigint) to service_role;
revoke all on function mpesa_recorded(date,date,bigint) from public, anon, authenticated;
grant execute on function mpesa_recorded(date,date,bigint) to service_role;
revoke all on function stock_count_save(bigint,jsonb) from public, anon, authenticated;
grant execute on function stock_count_save(bigint,jsonb) to service_role;
revoke all on function quote_public(text) from public, anon, authenticated;
grant execute on function quote_public(text) to service_role;
grant execute on function quote_public(text) to anon;
grant execute on function quote_public(text) to authenticated;
revoke all on function quote_accept(text) from public, anon, authenticated;
grant execute on function quote_accept(text) to service_role;
grant execute on function quote_accept(text) to anon;
grant execute on function quote_accept(text) to authenticated;
revoke all on function slow_stock(integer,bigint) from public, anon, authenticated;
grant execute on function slow_stock(integer,bigint) to service_role;
revoke all on function end_expired_sales() from public, anon, authenticated;
grant execute on function end_expired_sales() to service_role;
revoke all on function deposit_to_job(bigint,bigint,numeric,bigint) from public, anon, authenticated;
grant execute on function deposit_to_job(bigint,bigint,numeric,bigint) to service_role;
revoke all on function loyalty_balance(bigint) from public, anon, authenticated;
grant execute on function loyalty_balance(bigint) to service_role;
revoke all on function points_to_deposit(bigint,bigint,bigint) from public, anon, authenticated;
grant execute on function points_to_deposit(bigint,bigint,bigint) to service_role;
revoke all on function return_items(bigint,jsonb,text,text,bigint) from public, anon, authenticated;
grant execute on function return_items(bigint,jsonb,text,text,bigint) to service_role;
revoke all on function bought_with(bigint) from public, anon, authenticated;
grant execute on function bought_with(bigint) to service_role;
revoke all on function award_referral(bigint,text,numeric,bigint) from public, anon, authenticated;
grant execute on function award_referral(bigint,text,numeric,bigint) to service_role;
revoke all on function job_profit(date,date) from public, anon, authenticated;
grant execute on function job_profit(date,date) to service_role;
revoke all on function staff_performance(date,date) from public, anon, authenticated;
grant execute on function staff_performance(date,date) to service_role;
revoke all on function reorder_by_supplier(bigint) from public, anon, authenticated;
grant execute on function reorder_by_supplier(bigint) to service_role;
revoke all on function create_order(bigint,text,text,jsonb,text,text,numeric,text,bigint,date,boolean,bigint,text,bigint,boolean,boolean) from public, anon, authenticated;
grant execute on function create_order(bigint,text,text,jsonb,text,text,numeric,text,bigint,date,boolean,bigint,text,bigint,boolean,boolean) to service_role;
revoke all on function customer_stats() from public, anon, authenticated;
grant execute on function customer_stats() to service_role;

-- ===BUCKETS===
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('product-images', 'product-images', 't', null, NULL) on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('gallery', 'gallery', 't', 3000000, '{image/jpeg,image/png,image/webp}') on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('backups', 'backups', 'f', null, NULL) on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('job-photos', 'job-photos', 'f', 3000000, '{image/jpeg,image/png,image/webp}') on conflict (id) do nothing;

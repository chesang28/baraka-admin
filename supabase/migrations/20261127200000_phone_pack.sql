-- Phone pack: quick PIN switch between people on a shared phone, and loyalty points
-- (a percentage of what retail customers spend, turned into deposit money when they use it).

alter table public.admins add column if not exists pin_hash text;
alter table public.admins add column if not exists pin_failures int not null default 0;
alter table public.admins add column if not exists pin_locked_until timestamptz;

alter table public.site_settings add column if not exists loyalty jsonb not null default '{"enabled": false, "percent": 1}'::jsonb;

-- Points are worth shillings: percent of paid, not-undone sales to the customer since the
-- scheme started, minus what was already turned into deposit money. Fundis (trade) do not earn.
create or replace function public.loyalty_balance(p_customer_id bigint)
returns json language plpgsql stable set search_path = public, pg_temp as $$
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
$$;

-- Turns all available points into deposit money the customer can spend at the till.
create or replace function public.points_to_deposit(p_customer_id bigint, p_by bigint, p_branch_id bigint default null)
returns json language plpgsql set search_path = public, pg_temp as $$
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
$$;

-- money_in(): points turned into deposit money are not money received.
do $$ declare d text; begin
  d := pg_get_functiondef('public.money_in(date, date, bigint)'::regprocedure);
  if position('''points''' in d) = 0 then
    d := replace(d, 'where d.kind in (''in'', ''refund'') and', 'where d.kind in (''in'', ''refund'') and coalesce(d.method, '''') <> ''points'' and');
    execute d;
  end if;
end $$;

revoke all on function public.loyalty_balance(bigint), public.points_to_deposit(bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.loyalty_balance(bigint), public.points_to_deposit(bigint, bigint, bigint) to service_role;
revoke all on function public.money_in(date, date, bigint) from public, anon, authenticated;
grant execute on function public.money_in(date, date, bigint) to service_role;

-- Saves counted quantities on an open stock take (null clears a count).
create or replace function public.stock_count_save(p_count_id bigint, p_lines jsonb)
returns json language plpgsql set search_path = public, pg_temp as $$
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
$$;
revoke all on function public.stock_count_save(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.stock_count_save(bigint, jsonb) to service_role;

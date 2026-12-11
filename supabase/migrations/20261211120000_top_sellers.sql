-- Best-selling products (last 90 days), so the website can show them first.
-- Returns product ids in order only: no quantities or money.
create or replace function public.top_sellers()
returns table(product_id bigint)
language sql stable security definer set search_path = public as $$
  select s.product_id from sales s
  join products p on p.id = s.product_id and p.is_active
  where s.sold_at > now() - interval '90 days'
  group by s.product_id
  order by count(*) desc, sum(s.quantity) desc
  limit 40
$$;
revoke all on function public.top_sellers() from public;
grant execute on function public.top_sellers() to anon, authenticated;

-- Main page pack: payment details, delivery areas, "how did you hear about us" counts.
alter table public.site_settings add column if not exists payment jsonb not null default '{}'::jsonb;
alter table public.site_settings add column if not exists delivery jsonb not null default '[]'::jsonb;

create or replace function public.log_site_event(p_kind text, p_key text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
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
$$;
grant execute on function public.log_site_event(text, text) to anon, authenticated, service_role;

create or replace function public.site_info()
returns json language sql stable security definer set search_path = public, pg_temp as $$
  select json_build_object(
    'deal', (select json_build_object('title', s.deal_title, 'text', s.deal_text, 'until', s.deal_until,
                     'product_id', p.id, 'product_name', p.name, 'price', p.price, 'unit', p.unit)
             from site_settings s left join products p on p.id = s.deal_product_id and p.is_active
             where s.id = 1 and nullif(btrim(s.deal_title), '') is not null
               and (s.deal_until is null or s.deal_until >= (now() at time zone 'Africa/Nairobi')::date)),
    'notice', (select notice from site_settings where id = 1 and nullif(btrim(notice), '') is not null
                 and (notice_until is null or notice_until >= (now() at time zone 'Africa/Nairobi')::date)),
    'google_review_url', (select google_review_url from site_settings where id = 1),
    'branches', (select branch_info from site_settings where id = 1),
    'payment', (select payment from site_settings where id = 1),
    'delivery', (select delivery from site_settings where id = 1),
    'featured', (select coalesce(json_agg(f.id order by f.ord), '[]'::json) from site_settings s,
                   jsonb_array_elements_text(s.featured) with ordinality f(id, ord) where s.id = 1),
    'labour', (select labour from site_settings where id = 1),
    'gallery', (select coalesce(json_agg(json_build_object('url', image_url, 'caption', caption) order by sort, created_at desc), '[]'::json)
                from (select * from gallery where is_published order by sort, created_at desc limit 24) g),
    'reviews', (select coalesce(json_agg(json_build_object('name', name, 'rating', rating, 'comment', comment,
                    'date', (created_at at time zone 'Africa/Nairobi')::date) order by created_at desc), '[]'::json)
                from (select * from reviews where is_approved order by created_at desc limit 12) r),
    'rating', (select json_build_object('average', round(avg(rating)::numeric, 1), 'count', count(*))
               from reviews where is_approved)
  );
$$;
grant execute on function public.site_info() to anon, authenticated, service_role;

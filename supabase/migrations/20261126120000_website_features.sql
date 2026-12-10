-- Website features: deal of the week, labour prices for instant quotes, gallery of finished work,
-- customer reviews, measuring-visit bookings, order tracking and visit counts.
-- Everything is reached by the public site only through the functions below (no table grants).

create table if not exists public.site_settings (
  id int primary key default 1 check (id = 1),
  deal_title text,
  deal_text text,
  deal_product_id bigint references public.products(id) on delete set null,
  deal_until date,
  labour jsonb not null default '{}'::jsonb,   -- { "sofa3": 6000, ... } KSh labour per item type
  updated_at timestamptz not null default now(),
  updated_by bigint
);
insert into public.site_settings (id) values (1) on conflict do nothing;

create table if not exists public.gallery (
  id bigserial primary key,
  image_url text not null,
  storage_path text,
  caption text,
  sort int not null default 0,
  is_published boolean not null default true,
  created_by bigint,
  created_at timestamptz not null default now()
);

create table if not exists public.reviews (
  id bigserial primary key,
  customer_id bigint references public.customers(id) on delete set null,
  job_id bigint references public.jobs(id) on delete set null,
  name text not null,
  rating int not null check (rating between 1 and 5),
  comment text,
  is_approved boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists reviews_customer_idx on public.reviews (customer_id, created_at);

create table if not exists public.site_events (
  day date not null,
  kind text not null check (kind in ('view', 'search', 'search_none', 'quote', 'visit')),
  key text not null,
  hits int not null default 0,
  primary key (day, kind, key)
);

alter table public.web_orders add column if not exists kind text not null default 'reserve';
do $$ begin
  alter table public.web_orders add constraint web_orders_kind_check check (kind in ('reserve', 'visit'));
exception when duplicate_object then null; end $$;

alter table public.site_settings enable row level security;
alter table public.gallery enable row level security;
alter table public.reviews enable row level security;
alter table public.site_events enable row level security;
revoke all on public.site_settings, public.gallery, public.reviews, public.site_events from anon, authenticated;

-- Public photo bucket for the gallery (uploads only through the admin API).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gallery', 'gallery', true, 3000000, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- ── What the public site shows ───────────────────────────────────────────
create or replace function public.site_info()
returns json language sql stable security definer set search_path = public, pg_temp as $$
  select json_build_object(
    'deal', (select json_build_object('title', s.deal_title, 'text', s.deal_text, 'until', s.deal_until,
                     'product_id', p.id, 'product_name', p.name, 'price', p.price, 'unit', p.unit)
             from site_settings s left join products p on p.id = s.deal_product_id and p.is_active
             where s.id = 1 and nullif(btrim(s.deal_title), '') is not null
               and (s.deal_until is null or s.deal_until >= (now() at time zone 'Africa/Nairobi')::date)),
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

-- ── Book a measuring visit (upholstery quote) ────────────────────────────
create or replace function public.book_visit(p_name text, p_phone text, p_branch_id bigint, p_item text, p_details text)
returns json language plpgsql security definer set search_path = public, pg_temp as $$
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
$$;

-- ── Track my order: reference + the phone number it was made with ───────
create or replace function public.track_order(p_ref text, p_phone text)
returns json language plpgsql stable security definer set search_path = public, pg_temp as $$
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
$$;

-- ── Reviews: only customers who got a link from the shop can leave one ───
create or replace function public.review_customer(p_token text)
returns json language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c customers%rowtype;
begin
  if p_token is null or length(p_token) < 24 then raise exception 'NOT_FOUND'; end if;
  select * into c from customers where portal_token = p_token;
  if not found then raise exception 'NOT_FOUND'; end if;
  return json_build_object('first_name', split_part(btrim(c.name), ' ', 1),
    'already', exists (select 1 from reviews where customer_id = c.id and created_at > now() - interval '30 days'));
end;
$$;

create or replace function public.submit_review(p_token text, p_rating int, p_comment text)
returns json language plpgsql security definer set search_path = public, pg_temp as $$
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
$$;

-- ── Visit counts (what people look at and search for) ────────────────────
create or replace function public.log_site_event(p_kind text, p_key text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_key text := lower(left(btrim(regexp_replace(coalesce(p_key, ''), '\s+', ' ', 'g')), 60));
  v_day date := (now() at time zone 'Africa/Nairobi')::date;
begin
  if p_kind not in ('view', 'search', 'search_none', 'quote', 'visit') or v_key = '' then return; end if;
  if p_kind = 'view' and v_key !~ '^[0-9]{1,12}$' then return; end if;
  -- Keeps the table small even if someone floods it with made-up searches.
  if not exists (select 1 from site_events where day = v_day and kind = p_kind and key = v_key)
     and (select count(*) from site_events where day = v_day) >= 3000 then return; end if;
  insert into site_events (day, kind, key, hits) values (v_day, p_kind, v_key, 1)
  on conflict (day, kind, key) do update set hits = site_events.hits + 1;
end;
$$;

-- Admin summary (service role only).
create or replace function public.site_stats(p_days int default 30)
returns json language sql stable security definer set search_path = public, pg_temp as $$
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
$$;

revoke all on function public.site_info(), public.book_visit(text, text, bigint, text, text), public.track_order(text, text),
  public.review_customer(text), public.submit_review(text, int, text), public.log_site_event(text, text), public.site_stats(int) from public, anon, authenticated;
grant execute on function public.site_info(), public.book_visit(text, text, bigint, text, text), public.track_order(text, text),
  public.review_customer(text), public.submit_review(text, int, text), public.log_site_event(text, text) to anon, authenticated, service_role;
grant execute on function public.site_stats(int) to service_role;

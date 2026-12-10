-- Photos with the website notice (e.g. "New fabrics just arrived"). Applied live as migration "notice_photos";
-- site_info() also returns 'notice_photos' while the notice is showing.
alter table public.site_settings add column if not exists notice_photos jsonb not null default '[]'::jsonb;

-- Fabric metres per item for the website's sofa quote (3-seater, 7-seater…), set by the owner.
-- Applied live as migration "quote_metres"; site_info() also returns 'metres'.
alter table public.site_settings add column if not exists metres jsonb not null default '{}'::jsonb;

-- Parts of the system the owner has switched off (hidden on every staff phone; nothing is deleted).
alter table public.site_settings add column if not exists features jsonb not null default '{"off": []}'::jsonb;

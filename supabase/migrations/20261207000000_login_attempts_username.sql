-- Wrong passwords are also counted per username, so guessing from many addresses is paused too.
alter table public.login_attempts add column if not exists username text;
create index if not exists login_attempts_user_idx on public.login_attempts (username, attempted_at) where success = false;

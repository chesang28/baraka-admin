-- Product families: sizes of one product (Johari 42*6, 48*6, 60*6 ...) share a group_name
-- so the stock list shows them as one row that opens to list every size.
alter table public.products add column if not exists group_name text
  check (group_name is null or char_length(group_name) between 1 and 60);
create index if not exists products_group_name_idx on public.products (group_name) where group_name is not null;

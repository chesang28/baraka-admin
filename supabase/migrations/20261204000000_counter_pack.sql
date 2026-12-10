-- Counter pack (applied live as migration "counter_pack"):
-- products.units (other selling units, e.g. cement per kg as well as per bag), order_items.sold_as,
-- stock_gaps (sold before stock was entered — owner checks), quotation_revisions,
-- create_order(..., p_allow_no_stock) adds missing stock and lists it instead of refusing the sale.
-- See the live definition of create_order for the full function.
alter table public.products add column if not exists units jsonb not null default '[]'::jsonb;
alter table public.order_items add column if not exists sold_as text;

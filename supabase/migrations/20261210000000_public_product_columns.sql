-- The website reads these product columns directly (never cost_price). Collected here in one place
-- so a fresh database gets them in one step.
grant select (id, name, category, price, image_url, description, stock_quantity, size, unit, parent_product_id, offcut_length, regular_price, sale_until, price_breaks) on public.products to anon;

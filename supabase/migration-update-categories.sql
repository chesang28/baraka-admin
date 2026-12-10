-- Migration: update products.category CHECK constraint
-- from generic hardware-store categories to Baraka's real product lines.
--
-- Run this ONCE in Supabase → SQL Editor, against your live project.
-- Safe to run even with zero existing rows.
--
-- If you DO have existing products saved under the old categories
-- (Plumbing, Electrical, Tools, Construction), run the UPDATE block
-- below FIRST to remap them, or this migration will fail with a
-- constraint violation on those rows.

-- ── Step 1 (only needed if old rows exist) ──────────────────────────
-- Uncomment and adjust the mapping below if you have real data to migrate:
--
-- update products set category = 'Cabinetry & Joinery Hardware' where category = 'Plumbing';
-- update products set category = 'Cabinetry & Joinery Hardware' where category = 'Electrical';
-- update products set category = 'Cabinetry & Joinery Hardware' where category = 'Tools';
-- update products set category = 'Cabinetry & Joinery Hardware' where category = 'Construction';

-- ── Step 2 — drop the old constraint ─────────────────────────────────
alter table products drop constraint if exists products_category_check;

-- ── Step 3 — add the new constraint with Baraka's real categories ────
alter table products add constraint products_category_check
  check (category in ('Mattresses & Cushions', 'Premium Fabrics', 'Elite Furniture Leather', 'Cabinetry & Joinery Hardware', 'Other'));

-- ── Step 4 — verify ───────────────────────────────────────────────────
-- Run this after to confirm no rows are left in an invalid state:
-- select id, name, category from products where category not in
--   ('Mattresses & Cushions', 'Premium Fabrics', 'Elite Furniture Leather', 'Cabinetry & Joinery Hardware', 'Other');

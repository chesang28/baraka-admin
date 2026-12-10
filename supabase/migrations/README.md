# Database migrations

**To rebuild the database from scratch, use `supabase/full_schema.sql`** (the exact structure exported on
10 Dec 2026, when the database moved to chesang28's Supabase account), then the migrations dated after it.

Changes applied to the live Supabase project (`baraka-minihardware`) after the
original `supabase/schema.sql`. Apply them in filename order on a fresh database,
after `schema.sql`. The live history is under Supabase → Database → Migrations.

Note: `schema.sql` does not yet contain the orders, order_items, order_payments,
quotations and quotation_items tables, which were created directly in the live
database. Export the full current structure with `supabase db dump --schema public`
before relying on `schema.sql` to rebuild the database.

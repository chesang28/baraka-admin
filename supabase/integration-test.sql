-- Real end-to-end test against actual Postgres, exercising log_sale(),
-- sales_summary(), and top_products() the same way the Vercel API calls them.
--
-- Run with: psql -d <your_test_db> -f integration-test.sql
-- (This is a verification script, not something you need to run against
-- your production Supabase database — the schema.sql migration is the
-- only file you actually need to run there.)

insert into admins (username, password_hash, role) values ('admin', 'hash', 'owner');
insert into products (name, category, price, cost_price, stock_quantity, low_stock_threshold)
  values ('Gorilla Glue 500ml', 'Construction', 850, 600, 20, 5);

\echo '=== Test 1: log_sale — normal cash sale of 5 units ==='
select log_sale(1, 5, 'cash', null, 1);

\echo '=== Test 2: stock should now be 15 ==='
select id, name, stock_quantity from products where id = 1;

\echo '=== Test 3: oversell should raise INSUFFICIENT_STOCK ==='
do $$
begin
  perform log_sale(1, 999, 'cash', null, 1);
exception when others then
  raise notice 'Caught expected error: %', sqlerrm;
end $$;

\echo '=== Test 4: credit sale requires a real customer — should fail ==='
do $$
begin
  perform log_sale(1, 1, 'credit', 999, 1);
exception when others then
  raise notice 'Caught expected error: %', sqlerrm;
end $$;

\echo '=== Test 5: credit sale with a real customer should succeed ==='
insert into customers (name, phone) values ('Kiptoo Contractors', '0712345678');
select log_sale(1, 3, 'credit', 1, 1);

\echo '=== Test 6: customer balance check (should be 3 * 850 = 2550) ==='
select
  coalesce((select sum(total_amount) from sales where customer_id = 1 and payment_method = 'credit'), 0) as owed,
  coalesce((select sum(amount) from credit_payments where customer_id = 1), 0) as paid;

\echo '=== Test 7: sales_summary — should reflect todays 2 sales (5 cash + 3 credit = 8 units, 6800 revenue) ==='
select sales_summary();

\echo '=== Test 8: top_products ==='
select * from top_products(30, 10, 'revenue');

\echo '=== Test 9: a failed sale never affects an earlier, separate successful sale ==='
-- Each log_sale() call below runs as its OWN statement — exactly how the
-- real API calls this via supabase.rpc(), where every HTTP request opens
-- its own connection/transaction. (Note: wrapping multiple calls inside one
-- `do $$ ... end $$` block would be misleading here — PL/pgSQL rolls back
-- the ENTIRE block on any exception inside it, including earlier successful
-- statements in that same block. That's a quirk of `do` blocks, not of
-- log_sale, and it's not how the real API invokes this function.)
insert into products (name, category, price, cost_price, stock_quantity, low_stock_threshold)
  values ('Last Item', 'Tools', 100, 50, 10, 2);

select log_sale(2, 8, 'cash', null, 1); -- first sale: succeeds, stock 10 -> 2

do $$
begin
  perform log_sale(2, 8, 'cash', null, 1); -- second sale: only 2 left, fails alone
exception when others then
  raise notice 'Second sale correctly rejected without touching the first: %', sqlerrm;
end $$;

select id, name, stock_quantity from products where id = 2;
\echo 'Expected: stock_quantity = 2 (the first sale of 8 committed; the second correctly failed on its own)'

-- The shop's real name is Baraka West Mini Hardware; real branch locations.
-- Main branch: next to Shalom Guest House, near Kabarnet Jaba Base (0.491163, 35.742137).
update public.branches set address = 'Next to Shalom Guest House, near Kabarnet Jaba Base' where id = 1;
update public.branches set address = 'Kabarnet (map: https://maps.app.goo.gl/Qub1rbbioz6gusDE6)' where id = 2;
do $$ declare d text; begin
  d := pg_get_functiondef('public.customer_portal'::regproc);
  d := replace(d, '''Baraka Mini Hardware''', '''Baraka West Mini Hardware''');
  execute d;
end $$;

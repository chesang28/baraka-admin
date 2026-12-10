-- Real branch names and places (short names stay Town/Market until the website matches by id,
-- then 20261126150000 changes them).
update public.branches set name = 'Kabarnet Branch', address = 'Along Kabarnet Referral Hospital Road, next to Shalom Guest House' where id = 1;
update public.branches set name = 'Stadium Branch', address = 'Near Kabarnet Stadium (map: https://maps.app.goo.gl/Qub1rbbioz6gusDE6)' where id = 2;

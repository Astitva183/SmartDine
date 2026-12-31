-- Grow the restaurant to 30 dining tables. Existing tables keep their QR tokens.
insert into public.dining_tables (table_number, label)
select n, 'Table ' || n from generate_series(1, 30) as n
on conflict (table_number) do nothing;

-- Initial production data: bookable services and weekly opening hours.
-- Safe to re-run: existing rows are updated by slug.
-- Edit freely in the Supabase dashboard afterwards (Table Editor).

insert into public.services (slug, name, description, duration, sort_order, active) values
  ('uraohjaus', 'Uraohjaus', 'Henkilökohtainen keskustelu urasuunnasta, osaamisesta ja seuraavista askelista.', 60, 10, true),
  ('opinto-ohjaus', 'Opinto-ohjaus', 'Opintojen suunnittelu, alan valinta ja hakeminen.', 60, 20, true),
  ('fysioterapia', 'Fysioterapia', 'Fysioterapeutin arvio ja yksilöllinen harjoitusohjelma.', 60, 30, true),
  ('personal-training', 'Yksilövalmennus', 'Henkilökohtainen liikunta- ja hyvinvointivalmennus.', 60, 40, true),
  ('tutustumiskeskustelu', 'Tutustumiskeskustelu', 'Maksuton 30 minuutin keskustelu: mietitään yhdessä, mistä olisi sinulle eniten apua.', 30, 50, true)
on conflict (slug) do update set
  name = excluded.name,
  description = excluded.description,
  duration = excluded.duration,
  sort_order = excluded.sort_order;

-- Default opening hours (Europe/Helsinki): Mon–Thu 9–17, Fri 9–14.
-- Only inserted when no rules exist yet, so dashboard edits are preserved.
insert into public.availability_rules (weekday, start_time, end_time)
select * from (values
  (1, time '09:00', time '17:00'),
  (2, time '09:00', time '17:00'),
  (3, time '09:00', time '17:00'),
  (4, time '09:00', time '17:00'),
  (5, time '09:00', time '14:00')
) as v(weekday, start_time, end_time)
where not exists (select 1 from public.availability_rules);

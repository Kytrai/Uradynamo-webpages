-- The exact services and weekly defaults from the original repository seed.
-- Existing production data must be imported separately before cutover.
INSERT INTO services(id,slug,name,description,duration_minutes,sort_order,created_at,updated_at) VALUES
 ('10000000-0000-4000-8000-000000000001','uraohjaus','Uraohjaus','Henkilökohtainen keskustelu urasuunnasta, osaamisesta ja seuraavista askelista.',60,10,unixepoch()*1000,unixepoch()*1000),
 ('10000000-0000-4000-8000-000000000002','opinto-ohjaus','Opinto-ohjaus','Opintojen suunnittelu, alan valinta ja hakeminen.',60,20,unixepoch()*1000,unixepoch()*1000),
 ('10000000-0000-4000-8000-000000000003','fysioterapia','Fysioterapia','Fysioterapeutin arvio ja yksilöllinen harjoitusohjelma.',60,30,unixepoch()*1000,unixepoch()*1000),
 ('10000000-0000-4000-8000-000000000004','personal-training','Yksilövalmennus','Henkilökohtainen liikunta- ja hyvinvointivalmennus.',60,40,unixepoch()*1000,unixepoch()*1000),
 ('10000000-0000-4000-8000-000000000005','tutustumiskeskustelu','Tutustumiskeskustelu','Maksuton 30 minuutin keskustelu: mietitään yhdessä, mistä olisi sinulle eniten apua.',30,50,unixepoch()*1000,unixepoch()*1000);
INSERT INTO availability_rules(id,weekday,start_time,end_time) VALUES
 ('20000000-0000-4000-8000-000000000001',1,'09:00','17:00'),
 ('20000000-0000-4000-8000-000000000002',2,'09:00','17:00'),
 ('20000000-0000-4000-8000-000000000003',3,'09:00','17:00'),
 ('20000000-0000-4000-8000-000000000004',4,'09:00','17:00'),
 ('20000000-0000-4000-8000-000000000005',5,'09:00','14:00');

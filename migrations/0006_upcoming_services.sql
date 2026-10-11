-- Client feedback 2026-10: services that are not yet bookable.
-- Uraohjaus and erityinen tuki start in spring 2027 (qualifications pending);
-- hieronta and urheiluhieronta open once the owner confirms availability.
-- All stay closed (active = 0) until the owner switches them on in
-- Ylläpito → Ajanvaraus → Palvelut. Independently of this flag, the booking API
-- refuses every service whose page status is "Tulossa" or "Piilotettu".
UPDATE services SET active = 0, updated_at = unixepoch()*1000 WHERE slug = 'uraohjaus';
INSERT OR IGNORE INTO services(id,slug,name,description,duration_minutes,active,sort_order,created_at,updated_at) VALUES
 ('10000000-0000-4000-8000-000000000006','erityinen-tuki','Erityinen tuki','Yksilöllistä tukea opintoihin.',60,0,15,unixepoch()*1000,unixepoch()*1000),
 ('10000000-0000-4000-8000-000000000007','hieronta','Hieronta','Lihashuoltoa ja rentoutusta.',60,0,35,unixepoch()*1000,unixepoch()*1000),
 ('10000000-0000-4000-8000-000000000008','urheiluhieronta','Urheiluhieronta','Liikkujan lihashuoltoa.',60,0,36,unixepoch()*1000,unixepoch()*1000);

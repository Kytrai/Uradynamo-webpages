-- Meeting methods (tapaamistavat) for bookings.
--
-- Additive and backward compatible: every existing booking keeps working with
-- meeting_method_id = NULL, and the owner can edit the methods and their
-- per-service availability entirely in the admin panel. No data is removed and
-- the seeded rows only fill the new tables.
--
-- Method kinds drive the admin form and the instruction shown to the customer:
--   phone    – we call / the customer calls; phone number is required
--   whatsapp – WhatsApp call; phone number is required
--   video    – Teams/Zoom-style link, or "link sent separately"
--   in_person – visiting address + arrival instructions
--   other    – free-form (e.g. Google Meet added later without a code change)

CREATE TABLE meeting_methods (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('phone','whatsapp','video','in_person','other')),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  details TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  link TEXT NOT NULL DEFAULT '',
  caller TEXT NOT NULL DEFAULT 'us' CHECK(caller IN ('us','customer')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX meeting_methods_order ON meeting_methods(active, sort_order, name);

-- Which methods may be chosen for which service. Optional per service: a
-- service with no rows behaves like a legacy service without a meeting method.
CREATE TABLE meeting_method_services (
  method_id TEXT NOT NULL REFERENCES meeting_methods(id) ON DELETE CASCADE,
  service_id TEXT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  PRIMARY KEY(method_id, service_id)
);
CREATE INDEX meeting_method_services_service ON meeting_method_services(service_id);

-- Historical bookings stay without a method (NULL); nothing is required
-- retroactively. A method is never deleted while it is referenced.
ALTER TABLE bookings ADD COLUMN meeting_method_id TEXT REFERENCES meeting_methods(id);
CREATE INDEX bookings_meeting_method ON bookings(meeting_method_id);

-- Default choices. Teams/Zoom links and the visiting address are intentionally
-- empty: the owner fills them in under Asetukset → Tapaamistavat, and the
-- customer is told the link is sent separately / the address is agreed.
INSERT INTO meeting_methods(id,name,kind,active,sort_order,details,location,link,caller,created_at,updated_at) VALUES
 ('30000000-0000-4000-8000-000000000001','Puhelu','phone',1,10,'', '', '', 'us',unixepoch()*1000,unixepoch()*1000),
 ('30000000-0000-4000-8000-000000000002','Teams','video',1,20,'', '', '', 'us',unixepoch()*1000,unixepoch()*1000),
 ('30000000-0000-4000-8000-000000000003','Zoom','video',1,30,'', '', '', 'us',unixepoch()*1000,unixepoch()*1000),
 ('30000000-0000-4000-8000-000000000004','WhatsApp-videopuhelu','whatsapp',1,40,'', '', '', 'us',unixepoch()*1000,unixepoch()*1000),
 ('30000000-0000-4000-8000-000000000005','Paikan päällä','in_person',1,50,'Sovitaan tarkempi osoite ja saapumisohjeet varauksen yhteydessä.','', '', 'us',unixepoch()*1000,unixepoch()*1000);

-- Every current service starts with "Paikan päällä" only...
INSERT OR IGNORE INTO meeting_method_services(method_id,service_id)
  SELECT '30000000-0000-4000-8000-000000000005', id FROM services;

-- ...except the free introductory discussion, which offers all five methods.
INSERT OR IGNORE INTO meeting_method_services(method_id,service_id)
  SELECT m.id, s.id FROM meeting_methods m CROSS JOIN services s
  WHERE s.slug = 'tutustumiskeskustelu';

PRAGMA foreign_keys = ON;

CREATE TABLE services (
  id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '', duration_minutes INTEGER NOT NULL CHECK(duration_minutes BETWEEN 5 AND 480),
  buffer_before INTEGER NOT NULL DEFAULT 0 CHECK(buffer_before BETWEEN 0 AND 120),
  buffer_after INTEGER NOT NULL DEFAULT 0 CHECK(buffer_after BETWEEN 0 AND 120),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE booking_settings (
  id INTEGER PRIMARY KEY CHECK(id = 1), timezone TEXT NOT NULL DEFAULT 'Europe/Helsinki' CHECK(timezone = 'Europe/Helsinki'),
  slot_step_minutes INTEGER NOT NULL DEFAULT 30 CHECK(slot_step_minutes IN (5,10,15,20,30,60)),
  min_notice_minutes INTEGER NOT NULL DEFAULT 720 CHECK(min_notice_minutes BETWEEN 0 AND 43200),
  max_days_ahead INTEGER NOT NULL DEFAULT 60 CHECK(max_days_ahead BETWEEN 1 AND 365), revision INTEGER NOT NULL DEFAULT 1
);
INSERT INTO booking_settings(id) VALUES(1);
CREATE TABLE availability_rules (
  id TEXT PRIMARY KEY, weekday INTEGER NOT NULL CHECK(weekday BETWEEN 1 AND 7),
  start_time TEXT NOT NULL, end_time TEXT NOT NULL CHECK(end_time > start_time),
  service_id TEXT REFERENCES services(id), enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1))
);
CREATE TABLE availability_exceptions (
  id TEXT PRIMARY KEY, date TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('open','closed')),
  start_time TEXT, end_time TEXT, reason TEXT NOT NULL DEFAULT '',
  CHECK((start_time IS NULL AND end_time IS NULL AND kind = 'closed') OR (start_time IS NOT NULL AND end_time > start_time))
);
CREATE INDEX exceptions_date ON availability_exceptions(date);
CREATE TABLE bookings (
  id TEXT PRIMARY KEY, public_reference TEXT NOT NULL UNIQUE, service_id TEXT NOT NULL REFERENCES services(id),
  customer_name TEXT NOT NULL, customer_email TEXT NOT NULL, customer_phone TEXT,
  starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL CHECK(ends_at > starts_at),
  occupied_start INTEGER NOT NULL, occupied_end INTEGER NOT NULL CHECK(occupied_end > occupied_start),
  timezone TEXT NOT NULL CHECK(timezone = 'Europe/Helsinki'), booking_date TEXT NOT NULL,
  start_time TEXT NOT NULL, end_time TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('confirmed','cancelled')),
  source TEXT NOT NULL CHECK(source IN ('web','admin')), notes TEXT,
  idempotency_key TEXT NOT NULL UNIQUE, request_hash TEXT NOT NULL,
  calendar_revision INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, cancelled_at INTEGER,
  CHECK(occupied_start <= starts_at AND occupied_end >= ends_at)
);
CREATE INDEX bookings_time ON bookings(status, starts_at);
CREATE TABLE booking_slot_locks (
  resource TEXT NOT NULL DEFAULT 'owner', slot_start_utc INTEGER NOT NULL,
  booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  PRIMARY KEY(resource, slot_start_utc)
);
CREATE INDEX booking_locks_owner ON booking_slot_locks(booking_id);
-- Exact interval enforcement also protects non-aligned durations/buffers.
CREATE TRIGGER booking_no_overlap BEFORE INSERT ON bookings WHEN NEW.status = 'confirmed' BEGIN
  SELECT CASE WHEN NEW.calendar_revision != (SELECT revision FROM booking_settings WHERE id = 1)
    THEN RAISE(ABORT, 'CALENDAR_CHANGED') END;
  SELECT CASE WHEN EXISTS(SELECT 1 FROM bookings WHERE status = 'confirmed'
    AND occupied_start < NEW.occupied_end AND occupied_end > NEW.occupied_start)
    THEN RAISE(ABORT, 'SLOT_UNAVAILABLE') END;
END;
CREATE TRIGGER booking_interval_immutable BEFORE UPDATE OF starts_at, ends_at, occupied_start, occupied_end, service_id ON bookings BEGIN
  SELECT RAISE(ABORT, 'RESCHEDULE_REQUIRES_ATOMIC_REPLACEMENT');
END;
CREATE TRIGGER booking_no_reactivate BEFORE UPDATE OF status ON bookings WHEN OLD.status = 'cancelled' AND NEW.status != 'cancelled' BEGIN
  SELECT RAISE(ABORT, 'CANCELLED_BOOKING_IMMUTABLE');
END;
CREATE TRIGGER booking_release_locks AFTER UPDATE OF status ON bookings WHEN NEW.status = 'cancelled' BEGIN
  DELETE FROM booking_slot_locks WHERE booking_id = NEW.id;
END;

CREATE TABLE email_outbox (
  id TEXT PRIMARY KEY, event_type TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL,
  recipient TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sending','sent','failed','uncertain')),
  attempts INTEGER NOT NULL DEFAULT 0, provider_message_id TEXT, last_error TEXT,
  next_attempt_at INTEGER NOT NULL, lease_token TEXT, lease_until INTEGER, first_attempt_at INTEGER,
  created_at INTEGER NOT NULL, sent_at INTEGER, UNIQUE(event_type,entity_type,entity_id)
);
CREATE INDEX outbox_due ON email_outbox(status, next_attempt_at, lease_until);
CREATE TABLE contact_requests (
  id TEXT PRIMARY KEY, idempotency_key TEXT NOT NULL UNIQUE, request_hash TEXT NOT NULL,
  name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT, message TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE admin_magic_links (
  id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, email TEXT NOT NULL,
  expires_at INTEGER NOT NULL, used_at INTEGER, created_at INTEGER NOT NULL
);
CREATE TABLE admin_sessions (
  token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, csrf_token TEXT NOT NULL,
  expires_at INTEGER NOT NULL, revoked_at INTEGER, created_at INTEGER NOT NULL,
  magic_link_id TEXT NOT NULL UNIQUE REFERENCES admin_magic_links(id)
);
CREATE TABLE content_entries (
  key TEXT PRIMARY KEY, locale TEXT NOT NULL DEFAULT 'fi', draft TEXT NOT NULL CHECK(json_valid(draft)),
  published_value TEXT CHECK(published_value IS NULL OR json_valid(published_value)),
  version INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL, updated_by TEXT NOT NULL
);
CREATE TABLE content_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL, action TEXT NOT NULL,
  value TEXT NOT NULL CHECK(json_valid(value)), created_at INTEGER NOT NULL, created_by TEXT NOT NULL
);
CREATE TABLE media (
  id TEXT PRIMARY KEY, object_key TEXT NOT NULL UNIQUE, filename TEXT NOT NULL, content_type TEXT NOT NULL,
  size INTEGER NOT NULL, alt_text TEXT NOT NULL DEFAULT '', width INTEGER, height INTEGER,
  focal_x INTEGER NOT NULL DEFAULT 50, focal_y INTEGER NOT NULL DEFAULT 50, created_at INTEGER NOT NULL
);
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL, entity_id TEXT, actor TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TRIGGER media_in_use BEFORE DELETE ON media BEGIN
  SELECT CASE WHEN EXISTS(SELECT 1 FROM content_entries c, json_tree(c.draft) j WHERE j.type = 'text' AND j.value = 'media:' || OLD.id)
    OR EXISTS(SELECT 1 FROM content_entries c, json_tree(c.published_value) j WHERE j.type = 'text' AND j.value = 'media:' || OLD.id)
    THEN RAISE(ABORT, 'MEDIA_IN_USE') END;
END;
CREATE TRIGGER content_media_insert BEFORE INSERT ON content_entries BEGIN
  SELECT CASE WHEN EXISTS(SELECT 1 FROM json_tree(NEW.draft) j WHERE j.type = 'text' AND j.value LIKE 'media:%'
    AND NOT EXISTS(SELECT 1 FROM media WHERE id = substr(j.value,7)))
    THEN RAISE(ABORT, 'MEDIA_NOT_FOUND') END;
END;
CREATE TRIGGER content_media_update BEFORE UPDATE ON content_entries BEGIN
  SELECT CASE WHEN EXISTS(SELECT 1 FROM json_tree(NEW.draft) j WHERE j.type = 'text' AND j.value LIKE 'media:%'
    AND NOT EXISTS(SELECT 1 FROM media WHERE id = substr(j.value,7)))
    THEN RAISE(ABORT, 'MEDIA_NOT_FOUND') END;
END;
CREATE TABLE rate_limits (
  key TEXT PRIMARY KEY, count INTEGER NOT NULL, window_end INTEGER NOT NULL
);

-- Availability changes invalidate any validation that was read before the change.
CREATE TRIGGER rules_insert AFTER INSERT ON availability_rules BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER rules_update AFTER UPDATE ON availability_rules BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER rules_delete AFTER DELETE ON availability_rules BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER exceptions_insert AFTER INSERT ON availability_exceptions BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER exceptions_update AFTER UPDATE ON availability_exceptions BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER exceptions_delete AFTER DELETE ON availability_exceptions BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER services_update AFTER UPDATE ON services BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER settings_update AFTER UPDATE OF slot_step_minutes,min_notice_minutes,max_days_ahead ON booking_settings BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;

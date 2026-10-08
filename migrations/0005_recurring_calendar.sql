-- Recurring calendar model: series, multi-appointment groups, availability blocks.
--
-- Design principles (see docs/BOOKING.md):
-- 1. Unavailable time is NEVER represented by deleting rows. Availability is
--    always calculated from base rules + bookings + blocks + explicit exceptions.
-- 2. Every occurrence of a recurring series is a real row in `bookings`
--    (with series_id + occurrence_index), so the existing minute-lock +
--    no-overlap trigger protection applies to each occurrence independently.
-- 3. Booking history is preserved: cancellation is UPDATE status='cancelled',
--    never DELETE. No API path issues DELETE on bookings/series/groups.
-- 4. Recurring availability blocks are rules (not materialized slots); both
--    directions are enforced in the database: bookings overlapping a block are
--    rejected (BLOCKED) and blocks overlapping a booking are rejected
--    (BLOCK_CONFLICT / BLOCK_SERIES_CONFLICT).

-- A recurring booking series. The rule (interval + weekdays + terminus) is
-- stored for audit; the materialized truth is the bookings rows pointing here.
CREATE TABLE booking_series (
  id TEXT PRIMARY KEY,
  service_id TEXT NOT NULL REFERENCES services(id),
  customer_name TEXT NOT NULL, customer_email TEXT NOT NULL, customer_phone TEXT,
  notes TEXT,
  timezone TEXT NOT NULL DEFAULT 'Europe/Helsinki' CHECK(timezone = 'Europe/Helsinki'),
  start_date TEXT NOT NULL, start_time TEXT NOT NULL,
  recurrence_interval INTEGER NOT NULL DEFAULT 1 CHECK(recurrence_interval BETWEEN 1 AND 12),
  weekdays TEXT NOT NULL CHECK(json_valid(weekdays)),
  recurrence_end_date TEXT,
  recurrence_count INTEGER CHECK(recurrence_count IS NULL OR recurrence_count BETWEEN 1 AND 104),
  occurrence_count INTEGER NOT NULL CHECK(occurrence_count BETWEEN 1 AND 104),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','cancelled','completed')),
  idempotency_key TEXT NOT NULL UNIQUE, request_hash TEXT NOT NULL,
  calendar_revision INTEGER NOT NULL,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, cancelled_at INTEGER,
  CHECK(recurrence_end_date IS NOT NULL OR recurrence_count IS NOT NULL),
  CHECK(recurrence_end_date IS NULL OR recurrence_end_date >= start_date)
);
CREATE INDEX booking_series_service ON booking_series(service_id, status);

-- One request booking several explicit appointment times together
-- (e.g. a package). Occurrences are bookings rows sharing group_id.
CREATE TABLE booking_groups (
  id TEXT PRIMARY KEY,
  service_id TEXT NOT NULL REFERENCES services(id),
  customer_name TEXT NOT NULL, customer_email TEXT NOT NULL, customer_phone TEXT,
  notes TEXT,
  timezone TEXT NOT NULL DEFAULT 'Europe/Helsinki' CHECK(timezone = 'Europe/Helsinki'),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','cancelled')),
  occurrence_count INTEGER NOT NULL CHECK(occurrence_count BETWEEN 2 AND 52),
  idempotency_key TEXT NOT NULL UNIQUE, request_hash TEXT NOT NULL,
  calendar_revision INTEGER NOT NULL,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, cancelled_at INTEGER
);

-- Explicit exceptions to a recurring booking series (audit trail for
-- single-occurrence and this-and-future cancellations). The booking row
-- itself carries status='cancelled'; this table records WHY that date left
-- the series without deleting history.
CREATE TABLE booking_series_exceptions (
  id TEXT PRIMARY KEY,
  series_id TEXT NOT NULL REFERENCES booking_series(id),
  exception_date TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('cancelled','truncated')),
  booking_id TEXT REFERENCES bookings(id),
  reason TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  UNIQUE(series_id, exception_date)
);
CREATE INDEX booking_series_exceptions_lookup ON booking_series_exceptions(series_id, exception_date);

-- One-off availability blocks (owner busy time, e.g. lunch, private
-- appointment). Stored as wall time + canonical UTC instants.
CREATE TABLE availability_blocks (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  start_time TEXT NOT NULL, end_time TEXT NOT NULL CHECK(end_time > start_time),
  starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL CHECK(ends_at > starts_at),
  reason TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX availability_blocks_date ON availability_blocks(date);

-- Recurring availability blocks (e.g. lunch every weekday 12:00-12:30).
CREATE TABLE availability_block_series (
  id TEXT PRIMARY KEY,
  weekdays TEXT NOT NULL CHECK(json_valid(weekdays)),
  start_time TEXT NOT NULL, end_time TEXT NOT NULL CHECK(end_time > start_time),
  valid_from TEXT NOT NULL, valid_until TEXT,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','cancelled')),
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, cancelled_at INTEGER,
  CHECK(valid_until IS NULL OR valid_until >= valid_from)
);
CREATE INDEX availability_block_series_status ON availability_block_series(status, valid_from);

-- Explicit exceptions to a recurring block series: dates where the block
-- does NOT apply (frees the time again). Rows are never deleted to hide
-- unavailability; a 'skipped' row only ever removes a block.
CREATE TABLE availability_block_exceptions (
  id TEXT PRIMARY KEY,
  series_id TEXT NOT NULL REFERENCES availability_block_series(id) ON DELETE CASCADE,
  exception_date TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('skipped')),
  reason TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  UNIQUE(series_id, exception_date)
);
CREATE INDEX availability_block_exceptions_lookup ON availability_block_exceptions(series_id, exception_date);

-- Link occurrences back to their series / group. Nullable so all pre-existing
-- single bookings keep working unchanged.
ALTER TABLE bookings ADD COLUMN series_id TEXT REFERENCES booking_series(id);
ALTER TABLE bookings ADD COLUMN occurrence_index INTEGER;
ALTER TABLE bookings ADD COLUMN group_id TEXT REFERENCES booking_groups(id);
CREATE INDEX bookings_series ON bookings(series_id, booking_date);
CREATE INDEX bookings_group ON bookings(group_id);

-- A block must never silently overwrite a booking.
CREATE TRIGGER block_no_booking_overlap BEFORE INSERT ON availability_blocks BEGIN
  SELECT RAISE(ABORT, 'BLOCK_CONFLICT') WHERE EXISTS(
    SELECT 1 FROM bookings WHERE status = 'confirmed'
      AND occupied_start < NEW.ends_at AND occupied_end > NEW.starts_at);
END;
CREATE TRIGGER block_no_booking_overlap_update BEFORE UPDATE OF starts_at, ends_at ON availability_blocks BEGIN
  SELECT RAISE(ABORT, 'BLOCK_CONFLICT') WHERE EXISTS(
    SELECT 1 FROM bookings WHERE status = 'confirmed'
      AND occupied_start < NEW.ends_at AND occupied_end > NEW.starts_at);
END;

-- A booking must never silently overwrite a one-off block (exact UTC overlap,
-- buffers included via occupied_*).
CREATE TRIGGER booking_no_block_overlap BEFORE INSERT ON bookings WHEN NEW.status = 'confirmed' BEGIN
  SELECT RAISE(ABORT, 'BLOCKED') WHERE EXISTS(
    SELECT 1 FROM availability_blocks
     WHERE date = NEW.booking_date AND starts_at < NEW.occupied_end AND ends_at > NEW.occupied_start);
END;

-- A booking must never silently overwrite a recurring block. Wall-clock
-- comparison expanded by the service buffers (minutes since midnight).
CREATE TRIGGER booking_no_recurring_block_overlap BEFORE INSERT ON bookings WHEN NEW.status = 'confirmed' BEGIN
  SELECT RAISE(ABORT, 'BLOCKED') WHERE EXISTS(
    SELECT 1 FROM availability_block_series bs, services s
     WHERE s.id = NEW.service_id AND bs.status = 'active'
       AND bs.valid_from <= NEW.booking_date
       AND (bs.valid_until IS NULL OR NEW.booking_date <= bs.valid_until)
       AND EXISTS (SELECT 1 FROM json_each(bs.weekdays) WHERE CAST(value AS INTEGER) =
         (CASE WHEN CAST(strftime('%w', NEW.booking_date) AS INTEGER) = 0 THEN 7
               ELSE CAST(strftime('%w', NEW.booking_date) AS INTEGER) END))
       AND (CAST(substr(NEW.start_time, 1, 2) AS INTEGER) * 60 + CAST(substr(NEW.start_time, 4, 2) AS INTEGER) - s.buffer_before)
             < (CAST(substr(bs.end_time, 1, 2) AS INTEGER) * 60 + CAST(substr(bs.end_time, 4, 2) AS INTEGER))
       AND (CAST(substr(NEW.end_time, 1, 2) AS INTEGER) * 60 + CAST(substr(NEW.end_time, 4, 2) AS INTEGER) + s.buffer_after)
             > (CAST(substr(bs.start_time, 1, 2) AS INTEGER) * 60 + CAST(substr(bs.start_time, 4, 2) AS INTEGER))
       AND NOT EXISTS (SELECT 1 FROM availability_block_exceptions be
         WHERE be.series_id = bs.id AND be.exception_date = NEW.booking_date AND be.action = 'skipped'));
END;

-- A recurring block series must never silently overwrite existing bookings.
-- Checks every confirmed booking in the series window without materializing
-- the series itself.
CREATE TRIGGER block_series_no_booking_overlap BEFORE INSERT ON availability_block_series WHEN NEW.status = 'active' BEGIN
  SELECT RAISE(ABORT, 'BLOCK_SERIES_CONFLICT') WHERE EXISTS(
    SELECT 1 FROM bookings b JOIN services s ON s.id = b.service_id
     WHERE b.status = 'confirmed'
       AND b.booking_date >= NEW.valid_from
       AND b.booking_date <= COALESCE(NEW.valid_until, date(NEW.valid_from, '+365 days'))
       AND EXISTS (SELECT 1 FROM json_each(NEW.weekdays) WHERE CAST(value AS INTEGER) =
         (CASE WHEN CAST(strftime('%w', b.booking_date) AS INTEGER) = 0 THEN 7
               ELSE CAST(strftime('%w', b.booking_date) AS INTEGER) END))
       AND (CAST(substr(b.start_time, 1, 2) AS INTEGER) * 60 + CAST(substr(b.start_time, 4, 2) AS INTEGER) - s.buffer_before)
             < (CAST(substr(NEW.end_time, 1, 2) AS INTEGER) * 60 + CAST(substr(NEW.end_time, 4, 2) AS INTEGER))
       AND (CAST(substr(b.end_time, 1, 2) AS INTEGER) * 60 + CAST(substr(b.end_time, 4, 2) AS INTEGER) + s.buffer_after)
             > (CAST(substr(NEW.start_time, 1, 2) AS INTEGER) * 60 + CAST(substr(NEW.start_time, 4, 2) AS INTEGER))
       AND NOT EXISTS (SELECT 1 FROM availability_block_exceptions be
         WHERE be.series_id = NEW.id AND be.exception_date = b.booking_date AND be.action = 'skipped'));
END;

-- Every availability mutation invalidates in-flight booking validation.
CREATE TRIGGER booking_series_insert AFTER INSERT ON booking_series BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER booking_series_update AFTER UPDATE ON booking_series BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER booking_groups_insert AFTER INSERT ON booking_groups BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER booking_groups_update AFTER UPDATE ON booking_groups BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER blocks_insert AFTER INSERT ON availability_blocks BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER blocks_delete AFTER DELETE ON availability_blocks BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER block_series_insert AFTER INSERT ON availability_block_series BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER block_series_update AFTER UPDATE ON availability_block_series BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER block_series_delete AFTER DELETE ON availability_block_series BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER block_exceptions_insert AFTER INSERT ON availability_block_exceptions BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER block_exceptions_delete AFTER DELETE ON availability_block_exceptions BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER booking_series_exceptions_insert AFTER INSERT ON booking_series_exceptions BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;

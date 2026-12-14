-- Finnish public holidays and commonly observed non-working days.
--
-- The table stores exclusion RULES, not precomputed dates: movable holidays
-- (Easter, Ascension, Midsummer, All Saints) are calculated for the requested
-- year in src/lib/booking/holidays.ts. Only custom exclusions carry a date.
--
-- All default rows are enabled for a new installation. Disabling a row (or all
-- built-in rows) re-opens booking availability immediately; existing bookings
-- are never modified or deleted by a holiday change.

CREATE TABLE holiday_exclusions (
  id TEXT PRIMARY KEY,
  -- Stable key for the built-in holidays; NULL for admin-created exclusions.
  holiday_key TEXT UNIQUE,
  name TEXT NOT NULL,
  rule TEXT NOT NULL CHECK(rule IN ('fixed','easter','midsummer-eve','midsummer-day','all-saints','custom')),
  month INTEGER CHECK(month IS NULL OR month BETWEEN 1 AND 12),
  day INTEGER CHECK(day IS NULL OR day BETWEEN 1 AND 31),
  offset_days INTEGER,
  date TEXT,
  -- Annual custom exclusions recur by month/day; one-off custom dates do not.
  recurring INTEGER NOT NULL DEFAULT 0 CHECK(recurring IN (0,1)),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  builtin INTEGER NOT NULL DEFAULT 0 CHECK(builtin IN (0,1)),
  created_at INTEGER NOT NULL DEFAULT 0,
  CHECK(
    (rule = 'fixed' AND month IS NOT NULL AND day IS NOT NULL)
    OR (rule = 'easter' AND offset_days IS NOT NULL)
    OR rule IN ('midsummer-eve','midsummer-day','all-saints')
    OR (rule = 'custom' AND date IS NOT NULL)
  )
);

-- No duplicate custom exclusions: one row per exact date, one per annual
-- month/day. Built-in rows are unique by holiday_key above.
CREATE UNIQUE INDEX holiday_custom_one_off ON holiday_exclusions(date) WHERE rule = 'custom' AND recurring = 0;
CREATE UNIQUE INDEX holiday_custom_annual ON holiday_exclusions(month, day) WHERE rule = 'custom' AND recurring = 1;

-- Finnish national public holidays and commonly observed non-working days.
-- Easter-relative: Good Friday -2, Easter Sunday 0, Easter Monday +1,
-- Ascension +39. Midsummer Eve/Day and All Saints are fixed weekday rules.
INSERT INTO holiday_exclusions(id,holiday_key,name,rule,month,day,offset_days,date,recurring,enabled,builtin) VALUES
  ('holiday-new-year','new-year','Uudenvuodenpäivä','fixed',1,1,NULL,NULL,1,1,1),
  ('holiday-epiphany','epiphany','Loppiainen','fixed',1,6,NULL,NULL,1,1,1),
  ('holiday-good-friday','good-friday','Pitkäperjantai','easter',NULL,NULL,-2,NULL,1,1,1),
  ('holiday-easter-sunday','easter-sunday','Pääsiäispäivä','easter',NULL,NULL,0,NULL,1,1,1),
  ('holiday-easter-monday','easter-monday','2. pääsiäispäivä','easter',NULL,NULL,1,NULL,1,1,1),
  ('holiday-may-day','may-day','Vappu','fixed',5,1,NULL,NULL,1,1,1),
  ('holiday-ascension','ascension','Helatorstai','easter',NULL,NULL,39,NULL,1,1,1),
  ('holiday-midsummer-eve','midsummer-eve','Juhannusaatto','midsummer-eve',NULL,NULL,NULL,NULL,1,1,1),
  ('holiday-midsummer-day','midsummer-day','Juhannuspäivä','midsummer-day',NULL,NULL,NULL,NULL,1,1,1),
  ('holiday-all-saints','all-saints','Pyhäinpäivä','all-saints',NULL,NULL,NULL,NULL,1,1,1),
  ('holiday-independence-day','independence-day','Itsenäisyyspäivä','fixed',12,6,NULL,NULL,1,1,1),
  ('holiday-christmas-eve','christmas-eve','Jouluaatto','fixed',12,24,NULL,NULL,1,1,1),
  ('holiday-christmas-day','christmas-day','Joulupäivä','fixed',12,25,NULL,NULL,1,1,1),
  ('holiday-boxing-day','boxing-day','Tapaninpäivä','fixed',12,26,NULL,NULL,1,1,1);

-- Any holiday configuration change invalidates in-flight booking validation,
-- exactly like availability rules, exceptions and blocks. Created after the
-- seed rows above, so applying this migration does not bump the revision.
CREATE TRIGGER holidays_insert AFTER INSERT ON holiday_exclusions BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER holidays_update AFTER UPDATE ON holiday_exclusions BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;
CREATE TRIGGER holidays_delete AFTER DELETE ON holiday_exclusions BEGIN UPDATE booking_settings SET revision = revision + 1 WHERE id = 1; END;

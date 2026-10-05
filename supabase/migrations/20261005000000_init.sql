-- UraDynamo booking system.
--
-- Design principles (see docs/BOOKING.md):
--   * The database is the canonical source of truth. Every web booking is
--     validated here (service, opening hours, blocks, notice, booking window),
--     so a bug in the API cannot create an invalid or overlapping booking.
--   * Canonical time zone: Europe/Helsinki. Bookings keep the local wall-clock
--     date/time the customer chose, and the database derives UTC timestamps
--     (starts_at/ends_at) from it. Overlaps are checked on the UTC ranges.
--   * Double bookings are impossible: an exclusion constraint forbids
--     overlapping active bookings, and all calendar writes take one advisory
--     lock so availability checks and inserts are serialised.
--   * Idempotency: each booking request carries a unique key.
--   * Email is decoupled: a transactional outbox row is written in the same
--     transaction as the booking and delivered afterwards with retries.
--
-- Access: RLS is enabled on every table. anon/authenticated may only read
-- active services. Everything else is accessed by the Next.js server.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Settings (single row)
-- ---------------------------------------------------------------------------
create table public.booking_settings (
  id smallint primary key default 1 check (id = 1),
  slot_step_minutes integer not null default 30 check (slot_step_minutes in (5, 10, 15, 20, 30, 60)),
  min_notice_minutes integer not null default 720 check (min_notice_minutes between 0 and 43200),
  max_days_ahead integer not null default 60 check (max_days_ahead between 1 and 365),
  updated_at timestamptz not null default now()
);

insert into public.booking_settings (id) values (1);

-- ---------------------------------------------------------------------------
-- Services
-- ---------------------------------------------------------------------------
create table public.services (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  duration integer not null check (duration between 15 and 480), -- minutes
  buffer_before integer not null default 0 check (buffer_before between 0 and 120),
  buffer_after integer not null default 0 check (buffer_after between 0 and 120),
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Availability
--
-- availability_rules: weekly opening hours (ISO weekday 1 = Monday). Several
--   rules on one day form a day with breaks. service_id null = all services.
-- availability_exceptions:
--   kind 'closed': blocked time (start/end null = whole day blocked)
--   kind 'open':   exceptional opening hours; on such a date these windows
--                  replace the weekly rules.
-- ---------------------------------------------------------------------------
create table public.availability_rules (
  id uuid primary key default gen_random_uuid(),
  weekday smallint not null check (weekday between 1 and 7),
  start_time time not null,
  end_time time not null,
  service_id uuid references public.services (id) on delete cascade,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);

create index availability_rules_weekday_idx on public.availability_rules (weekday) where active;

create table public.availability_exceptions (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  kind text not null default 'closed' check (kind in ('closed', 'open')),
  start_time time,
  end_time time,
  reason text check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  created_by uuid,
  check (
    (start_time is null and end_time is null and kind = 'closed')
    or (start_time is not null and end_time is not null and end_time > start_time)
  )
);

create index availability_exceptions_date_idx on public.availability_exceptions (date);

-- ---------------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------------
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services (id) on delete restrict,
  customer_name text not null check (char_length(customer_name) between 2 and 120),
  customer_email text not null check (
    char_length(customer_email) between 3 and 254
    and customer_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    and customer_email = lower(customer_email)
  ),
  customer_phone text check (customer_phone is null or customer_phone ~ '^\+?[0-9 ()-]{5,30}$'),
  notes text check (notes is null or char_length(notes) <= 1000),

  -- Local wall-clock time chosen by the customer (Europe/Helsinki).
  booking_date date not null,
  start_time time not null,
  end_time time not null,
  -- Snapshot of the service buffers at booking time.
  buffer_before integer not null default 0 check (buffer_before between 0 and 120),
  buffer_after integer not null default 0 check (buffer_after between 0 and 120),

  -- Canonical UTC instants, derived by the database.
  starts_at timestamptz generated always as ((booking_date + start_time) at time zone 'Europe/Helsinki') stored,
  ends_at timestamptz generated always as ((booking_date + end_time) at time zone 'Europe/Helsinki') stored,
  -- Time the calendar is occupied, including buffers.
  occupied tstzrange generated always as (
    tstzrange(
      ((booking_date + start_time) - make_interval(mins => buffer_before)) at time zone 'Europe/Helsinki',
      ((booking_date + end_time) + make_interval(mins => buffer_after)) at time zone 'Europe/Helsinki',
      '[)'
    )
  ) stored,

  status text not null default 'confirmed' check (status in ('pending', 'confirmed', 'cancelled', 'failed')),
  source text not null default 'web' check (source in ('web', 'admin')),
  idempotency_key uuid not null default gen_random_uuid(),
  request_hash text check (request_hash is null or char_length(request_hash) = 64),

  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 500),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint bookings_idempotency_key_key unique (idempotency_key),
  constraint bookings_time_order check (end_time > start_time),
  constraint bookings_cancel_consistency check ((status = 'cancelled') = (cancelled_at is not null)),
  -- Rejects local times that do not exist (spring-forward gap) or are ambiguous.
  constraint bookings_local_time_exists check (
    (starts_at at time zone 'Europe/Helsinki') = (booking_date + start_time)
    and (ends_at at time zone 'Europe/Helsinki') = (booking_date + end_time)
  ),
  -- No two active bookings may occupy overlapping time, whatever the service
  -- (one practitioner, one calendar). Race-safe: concurrent inserts for the
  -- same time fail with SQLSTATE 23P01 for all but one transaction.
  constraint bookings_no_overlap exclude using gist (occupied with &&)
    where (status in ('pending', 'confirmed'))
);

create index bookings_date_idx on public.bookings (booking_date) where status in ('pending', 'confirmed');
create index bookings_starts_at_idx on public.bookings (starts_at);
create index bookings_service_idx on public.bookings (service_id);
create index bookings_created_idx on public.bookings (created_at desc);

-- ---------------------------------------------------------------------------
-- Calendar lock: every write that affects availability takes this lock, so
-- "check availability, then insert" is atomic across concurrent requests.
-- ---------------------------------------------------------------------------
create or replace function public.lock_calendar()
returns void
language sql
as $$ select pg_advisory_xact_lock(hashtext('uradynamo.calendar')) $$;

-- Current time for booking rules. Tests can pin it per session with
-- `set uradynamo.now = '…'`; in production the setting is never set (the API
-- roles cannot execute these functions at all), so this is always now().
create or replace function public.app_now()
returns timestamptz
language sql
stable
as $$ select coalesce(nullif(current_setting('uradynamo.now', true), '')::timestamptz, now()) $$;

-- Opening windows for a date and service (exceptional opening hours replace
-- the weekly rules on that date). Times are local (Europe/Helsinki).
create or replace function public.opening_windows(p_date date, p_service_id uuid)
returns table (start_time time, end_time time)
language sql
stable
set search_path = public
as $$
  select e.start_time, e.end_time
    from availability_exceptions e
   where e.date = p_date and e.kind = 'open'
  union all
  select r.start_time, r.end_time
    from availability_rules r
   where r.active
     and r.weekday = extract(isodow from p_date)
     and (r.service_id is null or r.service_id = p_service_id)
     and not exists (select 1 from availability_exceptions e where e.date = p_date and e.kind = 'open')
$$;

-- Why a slot cannot be booked, or null when it can. This single function is
-- the canonical availability rule: the public calendar (available_slots) and
-- the insert trigger both use it, so they can never disagree.
-- Reasons: unknown_service, nonexistent_local_time, too_soon, too_far,
-- off_grid, outside_opening_hours, blocked, taken.
create or replace function public.slot_problem(p_service_id uuid, p_date date, p_start time)
returns text
language plpgsql
stable
set search_path = public
as $$
declare
  tz constant text := 'Europe/Helsinki';
  svc services%rowtype;
  cfg booking_settings%rowtype;
  v_end time;
  local_start timestamp;
  local_end timestamp;
  start_min integer;
  occ tstzrange;
begin
  select * into svc from services where id = p_service_id;
  if not found or not svc.active then
    return 'unknown_service';
  end if;
  select * into cfg from booking_settings where id = 1;

  v_end := p_start + make_interval(mins => svc.duration);
  if v_end <= p_start then
    return 'outside_opening_hours'; -- would cross midnight
  end if;
  local_start := p_date + p_start;
  local_end := p_date + v_end;

  -- Local times inside the spring-forward gap do not exist.
  if (local_start at time zone tz) at time zone tz <> local_start
     or (local_end at time zone tz) at time zone tz <> local_end then
    return 'nonexistent_local_time';
  end if;

  if (local_start at time zone tz) < app_now() + make_interval(mins => cfg.min_notice_minutes) then
    return 'too_soon';
  end if;
  if p_date > (app_now() at time zone tz)::date + cfg.max_days_ahead then
    return 'too_far';
  end if;

  start_min := extract(hour from p_start)::int * 60 + extract(minute from p_start)::int;
  if start_min % cfg.slot_step_minutes <> 0 or extract(second from p_start) <> 0 then
    return 'off_grid';
  end if;

  if not exists (
    select 1 from opening_windows(p_date, p_service_id) w
     where w.start_time <= p_start and w.end_time >= v_end
  ) then
    return 'outside_opening_hours';
  end if;

  if exists (
    select 1 from availability_exceptions e
     where e.date = p_date
       and e.kind = 'closed'
       and (
         e.start_time is null
         or (e.start_time < v_end + make_interval(mins => svc.buffer_after)
             and e.end_time > p_start - make_interval(mins => svc.buffer_before))
       )
  ) then
    return 'blocked';
  end if;

  occ := tstzrange(
    (local_start - make_interval(mins => svc.buffer_before)) at time zone tz,
    (local_end + make_interval(mins => svc.buffer_after)) at time zone tz,
    '[)'
  );
  if exists (
    select 1 from bookings b
     where b.status in ('pending', 'confirmed') and b.occupied && occ
  ) then
    return 'taken';
  end if;

  return null;
end;
$$;

-- Bookable start times for a service between two dates (inclusive).
-- Set-based equivalent of "slot_problem(...) is null" for every grid time, for
-- speed. The integration tests verify that both give identical results.
create or replace function public.available_slots(p_service_id uuid, p_from date, p_to date)
returns table (slot_date date, start_time time)
language sql
stable
set search_path = public
set jit = off -- JIT compilation costs ~0.5 s here for a ~5 ms query
as $$
  with
  tz as (select 'Europe/Helsinki'::text as name),
  cfg as (select * from booking_settings where id = 1),
  svc as (select * from services where id = p_service_id and active),
  bounds as (
    select greatest(p_from, (app_now() at time zone tz.name)::date) as d_from,
           least(p_to, (app_now() at time zone tz.name)::date + cfg.max_days_ahead) as d_to
      from tz, cfg
  ),
  days as (
    select d::date as d
      from bounds, generate_series(bounds.d_from, bounds.d_to, interval '1 day') d
  ),
  candidates as (
    select distinct days.d,
           (time '00:00' + make_interval(mins => m)) as t_start,
           (time '00:00' + make_interval(mins => m + svc.duration)) as t_end,
           m
      from days
      cross join cfg
      cross join svc
      cross join lateral generate_series(0, 1439 - svc.duration, cfg.slot_step_minutes) m
      join lateral opening_windows(days.d, p_service_id) w
        on w.start_time <= (time '00:00' + make_interval(mins => m))
       and w.end_time >= (time '00:00' + make_interval(mins => m + svc.duration))
  ),
  timed as (
    select c.*,
           (c.d + c.t_start) as l_start,
           (c.d + c.t_end) as l_end
      from candidates c
  )
  select t.d, t.t_start
    from timed t, tz, cfg, svc
   where (t.l_start at time zone tz.name) at time zone tz.name = t.l_start
     and (t.l_end at time zone tz.name) at time zone tz.name = t.l_end
     and (t.l_start at time zone tz.name) >= app_now() + make_interval(mins => cfg.min_notice_minutes)
     and not exists (
       select 1 from availability_exceptions e
        where e.date = t.d
          and e.kind = 'closed'
          and (
            e.start_time is null
            or (e.start_time < t.t_end + make_interval(mins => svc.buffer_after)
                and e.end_time > t.t_start - make_interval(mins => svc.buffer_before))
          )
     )
     and not exists (
       select 1 from bookings b
        where b.status in ('pending', 'confirmed')
          and b.occupied && tstzrange(
                (t.l_start - make_interval(mins => svc.buffer_before)) at time zone tz.name,
                (t.l_end + make_interval(mins => svc.buffer_after)) at time zone tz.name,
                '[)')
     )
   order by t.d, t.t_start
$$;

-- Validates and completes a booking before insert. Web bookings must be a
-- slot that available_slots() would offer; anything else is rejected with a
-- machine-readable message (slot_taken / slot_not_open / unknown_service).
create or replace function public.bookings_before_insert()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  svc services%rowtype;
  problem text;
begin
  perform lock_calendar();

  select * into svc from services where id = new.service_id;
  if not found then
    raise exception 'unknown_service' using errcode = 'P0001';
  end if;

  -- Duration and buffers always come from the service, never from the client.
  new.end_time := new.start_time + make_interval(mins => svc.duration);
  if new.end_time <= new.start_time then
    raise exception 'slot_not_open' using errcode = 'P0001', detail = 'crosses midnight';
  end if;
  new.buffer_before := svc.buffer_before;
  new.buffer_after := svc.buffer_after;
  new.cancelled_at := null;
  new.created_at := now();
  new.updated_at := now();

  if new.status not in ('pending', 'confirmed') then
    raise exception 'invalid_status' using errcode = 'P0001';
  end if;

  if new.source = 'web' then
    problem := slot_problem(new.service_id, new.booking_date, new.start_time);
    if problem = 'taken' then
      raise exception 'slot_taken' using errcode = 'P0001';
    elsif problem = 'unknown_service' then
      raise exception 'unknown_service' using errcode = 'P0001';
    elsif problem is not null then
      raise exception 'slot_not_open' using errcode = 'P0001', detail = problem;
    end if;
  end if;

  return new;
end;
$$;

create trigger bookings_before_insert before insert on public.bookings
  for each row execute function public.bookings_before_insert();

-- Only status changes (cancellation) and notes are allowed after creation.
create or replace function public.bookings_before_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (new.service_id, new.booking_date, new.start_time, new.end_time, new.buffer_before,
      new.buffer_after, new.customer_name, new.customer_email, new.customer_phone,
      new.idempotency_key, new.request_hash, new.source, new.created_at)
     is distinct from
     (old.service_id, old.booking_date, old.start_time, old.end_time, old.buffer_before,
      old.buffer_after, old.customer_name, old.customer_email, old.customer_phone,
      old.idempotency_key, old.request_hash, old.source, old.created_at) then
    raise exception 'booking_immutable' using errcode = 'P0001';
  end if;

  if old.status = 'cancelled' and new.status <> 'cancelled' then
    raise exception 'booking_already_cancelled' using errcode = 'P0001';
  end if;

  if new.status = 'cancelled' and old.status <> 'cancelled' then
    new.cancelled_at := now();
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger bookings_before_update before update on public.bookings
  for each row execute function public.bookings_before_update();

-- Blocking time also takes the calendar lock, so a block and a booking for the
-- same moment cannot both succeed.
create or replace function public.availability_lock_trigger()
returns trigger
language plpgsql
as $$
begin
  perform public.lock_calendar();
  return coalesce(new, old);
end;
$$;

create trigger availability_exceptions_lock before insert or update or delete on public.availability_exceptions
  for each row execute function public.availability_lock_trigger();
create trigger availability_rules_lock before insert or update or delete on public.availability_rules
  for each row execute function public.availability_lock_trigger();

-- ---------------------------------------------------------------------------
-- Email outbox (transactional; delivered after commit, with retries)
-- ---------------------------------------------------------------------------
create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  kind text not null check (kind in ('booking_confirmation', 'booking_notification', 'booking_cancellation')),
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 8 check (max_attempts between 1 and 50),
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  last_error text check (last_error is null or char_length(last_error) <= 500),
  provider_message_id text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint email_outbox_once unique (booking_id, kind),
  check ((status = 'sent') = (sent_at is not null))
);

create index email_outbox_due_idx on public.email_outbox (next_attempt_at) where status in ('pending', 'sending');

-- ---------------------------------------------------------------------------
-- Audit trail / operational events (no personal data in `detail`)
-- ---------------------------------------------------------------------------
create table public.booking_events (
  id bigint generated always as identity primary key,
  booking_id uuid references public.bookings (id) on delete set null,
  type text not null check (char_length(type) <= 60),
  actor text not null default 'system' check (char_length(actor) <= 80),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index booking_events_booking_idx on public.booking_events (booking_id, created_at);
create index booking_events_created_idx on public.booking_events (created_at desc);
create index booking_events_type_idx on public.booking_events (type, created_at desc);

-- ---------------------------------------------------------------------------
-- Rate limiting for public forms (keys are salted hashes; no raw IPs)
-- ---------------------------------------------------------------------------
create table public.rate_limit_events (
  id bigint generated always as identity primary key,
  key text not null,
  created_at timestamptz not null default now()
);

create index rate_limit_events_key_time_idx on public.rate_limit_events (key, created_at desc);
create index rate_limit_events_created_idx on public.rate_limit_events (created_at);

-- Records one hit for `p_key`; true while within `p_max` hits per window.
-- Rows older than a day are pruned, so hashes are kept at most 24 hours.
create or replace function public.rate_limit_hit(p_key text, p_window_seconds integer, p_max integer)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  hits integer;
begin
  perform pg_advisory_xact_lock(hashtext(p_key));
  delete from rate_limit_events where created_at < now() - interval '1 day';
  delete from rate_limit_events
   where key = p_key and created_at < now() - make_interval(secs => p_window_seconds);
  select count(*) into hits from rate_limit_events where key = p_key;
  if hits >= p_max then
    return false;
  end if;
  insert into rate_limit_events (key) values (p_key);
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger services_updated_at before update on public.services
  for each row execute function public.set_updated_at();
create trigger email_outbox_updated_at before update on public.email_outbox
  for each row execute function public.set_updated_at();
create trigger booking_settings_updated_at before update on public.booking_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.booking_settings enable row level security;
alter table public.services enable row level security;
alter table public.availability_rules enable row level security;
alter table public.availability_exceptions enable row level security;
alter table public.bookings enable row level security;
alter table public.email_outbox enable row level security;
alter table public.booking_events enable row level security;
alter table public.rate_limit_events enable row level security;

revoke execute on function public.rate_limit_hit(text, integer, integer) from public;
revoke execute on function public.lock_calendar() from public;
revoke execute on function public.app_now() from public;
revoke execute on function public.opening_windows(date, uuid) from public;
revoke execute on function public.slot_problem(uuid, date, time) from public;
revoke execute on function public.available_slots(uuid, date, date) from public;

do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format(
        'revoke all on public.booking_settings, public.services, public.availability_rules, '
        'public.availability_exceptions, public.bookings, public.email_outbox, '
        'public.booking_events, public.rate_limit_events from %I', r);
      execute format('grant select on public.services to %I', r);
    end if;
  end loop;
end;
$$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    create policy "Active services are publicly readable"
      on public.services for select
      to anon, authenticated
      using (active);
  end if;
end;
$$;

-- Supabase grants EXECUTE on new functions to the API roles by default.
-- None of our functions are meant for the public API: revoke them all, now
-- and for functions created later.
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke execute on all functions in schema public from %I', r);
      execute format('alter default privileges in schema public revoke execute on functions from %I', r);
    end if;
  end loop;
end;
$$;
revoke execute on all functions in schema public from public;

-- All other tables intentionally have no policies for anon/authenticated:
-- with RLS enabled that means no access at all through the public API.

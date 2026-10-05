-- UraDynamo MVP: services, availability and bookings.
--
-- All booking times are stored as local wall-clock time in Europe/Helsinki
-- (date + time without zone). The practitioner works in one time zone, and
-- this keeps the data readable in the Supabase dashboard.
--
-- Access model:
--   * The Next.js server connects with a privileged database role and is the
--     only writer. Nothing here is writable through the public Supabase API.
--   * RLS is enabled on every table. The anon/authenticated roles can only read
--     active services; bookings, availability and rate-limit data are private.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- services
-- ---------------------------------------------------------------------------
create table public.services (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  duration integer not null check (duration between 15 and 480), -- minutes
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- availability
--
-- availability_rules: recurring weekly opening hours (ISO weekday 1 = Monday).
--   service_id null = applies to every service.
-- availability_exceptions: blocked dates or time ranges (holidays, other work).
--   start_time/end_time null = the whole day is blocked.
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
  start_time time,
  end_time time,
  reason text check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  check (
    (start_time is null and end_time is null)
    or (start_time is not null and end_time is not null and end_time > start_time)
  )
);

create index availability_exceptions_date_idx on public.availability_exceptions (date);

-- ---------------------------------------------------------------------------
-- bookings
-- ---------------------------------------------------------------------------
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services (id) on delete restrict,
  customer_name text not null check (char_length(customer_name) between 2 and 120),
  customer_email text not null check (char_length(customer_email) between 3 and 254 and customer_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  customer_phone text check (customer_phone is null or char_length(customer_phone) between 5 and 30),
  booking_date date not null,
  start_time time not null,
  end_time time not null,
  notes text check (notes is null or char_length(notes) <= 1000),
  status text not null default 'confirmed' check (status in ('pending', 'confirmed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time),
  -- Double-booking protection at the database level: no two active bookings
  -- may overlap in time, whatever the service (one practitioner, one calendar).
  -- Cancelled bookings free their slot. This also makes concurrent inserts for
  -- the same slot safe: the second transaction fails with SQLSTATE 23P01.
  constraint bookings_no_overlap exclude using gist (
    tsrange(booking_date + start_time, booking_date + end_time, '[)') with &&
  ) where (status in ('pending', 'confirmed'))
);

create index bookings_date_idx on public.bookings (booking_date) where status in ('pending', 'confirmed');
create index bookings_service_idx on public.bookings (service_id);
create index bookings_created_idx on public.bookings (created_at desc);

-- ---------------------------------------------------------------------------
-- rate limiting for public forms (keys are hashed; no raw IPs are stored)
-- ---------------------------------------------------------------------------
create table public.rate_limit_events (
  id bigint generated always as identity primary key,
  key text not null,
  created_at timestamptz not null default now()
);

create index rate_limit_events_key_time_idx on public.rate_limit_events (key, created_at desc);
create index rate_limit_events_created_idx on public.rate_limit_events (created_at);

-- Records one hit for `p_key` and returns true when the caller is still within
-- `p_max` hits per `p_window_seconds`. Rows older than a day are pruned, so
-- hashed identifiers are never kept longer than 24 hours.
create or replace function public.rate_limit_hit(p_key text, p_window_seconds integer, p_max integer)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  hits integer;
begin
  perform pg_advisory_xact_lock(hashtext(p_key));
  delete from public.rate_limit_events
    where created_at < now() - interval '1 day';
  delete from public.rate_limit_events
    where key = p_key and created_at < now() - make_interval(secs => p_window_seconds);
  select count(*) into hits from public.rate_limit_events where key = p_key;
  if hits >= p_max then
    return false;
  end if;
  insert into public.rate_limit_events (key) values (p_key);
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger services_updated_at before update on public.services
  for each row execute function public.set_updated_at();
create trigger bookings_updated_at before update on public.bookings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.services enable row level security;
alter table public.availability_rules enable row level security;
alter table public.availability_exceptions enable row level security;
alter table public.bookings enable row level security;
alter table public.rate_limit_events enable row level security;

-- Public API roles: read-only access to active services, nothing else.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on public.services, public.availability_rules, public.availability_exceptions, public.bookings, public.rate_limit_events from anon';
    execute 'revoke execute on function public.rate_limit_hit(text, integer, integer) from anon';
    execute 'grant select on public.services to anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on public.services, public.availability_rules, public.availability_exceptions, public.bookings, public.rate_limit_events from authenticated';
    execute 'revoke execute on function public.rate_limit_hit(text, integer, integer) from authenticated';
    execute 'grant select on public.services to authenticated';
  end if;
end;
$$;

revoke execute on function public.rate_limit_hit(text, integer, integer) from public;

create policy "Active services are publicly readable"
  on public.services for select
  to anon, authenticated
  using (active);

-- bookings, availability_* and rate_limit_events intentionally have no
-- policies for anon/authenticated: with RLS enabled that means no access.
-- A future /admin UI should add policies scoped to an admin role/claim.

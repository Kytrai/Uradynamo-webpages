-- UraDynamo admin + content management.
--
--   admin_users    who may use /admin (checked server-side on every request)
--   pages          structured page content: a draft and a published version
--   page_revisions version history (save / publish / restore)
--   media          image library; files live in Supabase Storage bucket "media"
--
-- RLS is enabled on every table with no policies for anon/authenticated:
-- only the Next.js server (privileged connection) reads or writes them.

create table public.admin_users (
  user_id uuid primary key,
  email text not null unique check (email = lower(email) and char_length(email) <= 254),
  created_at timestamptz not null default now()
);

-- Tie admins to Supabase Auth users when the auth schema exists.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'auth' and table_name = 'users') then
    alter table public.admin_users
      add constraint admin_users_user_fk foreign key (user_id) references auth.users (id) on delete cascade;
  end if;
end;
$$;

create table public.pages (
  key text primary key check (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(key) <= 60),
  draft jsonb not null check (jsonb_typeof(draft) = 'object'),
  published jsonb check (published is null or jsonb_typeof(published) = 'object'),
  -- Optimistic concurrency: every draft save must name the version it edited.
  draft_version integer not null default 1 check (draft_version > 0),
  has_unpublished_changes boolean generated always as (published is distinct from draft) stored,
  draft_updated_at timestamptz not null default now(),
  draft_updated_by uuid,
  published_at timestamptz,
  published_by uuid,
  created_at timestamptz not null default now(),
  check ((published is null) = (published_at is null))
);

create table public.page_revisions (
  id bigint generated always as identity primary key,
  page_key text not null references public.pages (key) on delete cascade,
  action text not null check (action in ('save', 'publish', 'restore')),
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  created_at timestamptz not null default now(),
  created_by uuid,
  created_by_email text check (created_by_email is null or char_length(created_by_email) <= 254)
);

create index page_revisions_page_idx on public.page_revisions (page_key, created_at desc);

create table public.media (
  id uuid primary key default gen_random_uuid(),
  -- Server-generated name only: no user input in paths (no traversal/collision).
  storage_path text not null unique check (storage_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'),
  original_name text not null default '' check (char_length(original_name) <= 200),
  alt text not null default '' check (char_length(alt) <= 300),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  width integer not null check (width between 1 and 10000),
  height integer not null check (height between 1 and 10000),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  created_at timestamptz not null default now(),
  created_by uuid
);

create index media_created_idx on public.media (created_at desc);

alter table public.admin_users enable row level security;
alter table public.pages enable row level security;
alter table public.page_revisions enable row level security;
alter table public.media enable row level security;

do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on public.admin_users, public.pages, public.page_revisions, public.media from %I', r);
    end if;
  end loop;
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

-- Public image bucket: anyone may read files by URL; only the server
-- (service role) may write. No storage.objects policies are added for
-- anon/authenticated, so uploads through the public API are impossible.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('media', 'media', true, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do update set
      public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
  end if;
end;
$$;

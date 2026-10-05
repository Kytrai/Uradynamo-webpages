-- Videos uploaded by admins (MP4 / WebM / MOV, max 50 MB).
--
-- The browser uploads the file straight to Supabase Storage with a one-time
-- signed URL issued by the server (video files are far above the hosting
-- platform's request size limit). A row is created as 'pending' when the URL
-- is issued, so only server-issued uploads can be completed; on completion the
-- server checks the stored object's size and real file type (magic bytes)
-- before marking it 'ready'. Content references videos as "video:<uuid>".

create table public.videos (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'pending' check (status in ('pending', 'ready')),
  storage_path text not null unique check (storage_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|webm|mov)$'),
  original_name text not null default '' check (char_length(original_name) <= 200),
  mime_type text not null check (mime_type in ('video/mp4', 'video/webm', 'video/quicktime')),
  size_bytes integer check (size_bytes between 1 and 52428800),
  width integer check (width between 1 and 10000),
  height integer check (height between 1 and 10000),
  duration_seconds numeric(8, 2) check (duration_seconds >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  check (status = 'pending' or size_bytes is not null)
);

create index videos_created_idx on public.videos (created_at desc);
create trigger videos_updated_at before update on public.videos for each row execute function public.set_updated_at();

-- Server-only table: RLS on, no policies, and no table privileges for the
-- public API roles.
alter table public.videos enable row level security;

do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on public.videos from %I', r);
    end if;
  end loop;
end;
$$;

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    update storage.buckets
       set file_size_limit = 52428800,
           allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime']
     where id = 'media';
  end if;
end;
$$;

-- Focal point of an image (percent from the left/top). Layouts crop photos to
-- different shapes; the focal point keeps the important part (e.g. a face) in view.
alter table public.media
  add column focal_x smallint not null default 50 check (focal_x between 0 and 100),
  add column focal_y smallint not null default 50 check (focal_y between 0 and 100),
  add column updated_at timestamptz not null default now();

create trigger media_updated_at before update on public.media
  for each row execute function public.set_updated_at();

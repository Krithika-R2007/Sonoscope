-- Optional cloud sync for SONOSCOPE (Supabase free tier).
-- Run in the Supabase SQL editor, then create a private storage bucket named "paintings".

create table if not exists public.listenings (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text,
  recorded_at timestamptz,
  duration real,
  environment text,
  detections jsonb,
  indices jsonb,
  report jsonb,
  painting_path text,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

alter table public.listenings enable row level security;

create policy "own rows: select" on public.listenings for select using (auth.uid() = user_id);
create policy "own rows: insert" on public.listenings for insert with check (auth.uid() = user_id);
create policy "own rows: update" on public.listenings for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows: delete" on public.listenings for delete using (auth.uid() = user_id);

-- Storage: each user may only touch files under their own folder: paintings/<user id>/...
create policy "own paintings" on storage.objects for all
  using (bucket_id = 'paintings' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'paintings' and (storage.foldername(name))[1] = auth.uid()::text);

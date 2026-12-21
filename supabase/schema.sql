-- Schema MyHealth: Statistik Lari dan Tidur
-- Jalankan SQL ini di Supabase Dashboard -> SQL Editor (setelah direview & disetujui).
-- Pastikan "Allow new users to sign up" dimatikan di Authentication -> Sign In / Providers.

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type text not null check (type in ('run', 'sleep')),
  occurred_at timestamptz not null,
  data jsonb not null,
  raw_ai jsonb,
  image_paths text[] not null default '{}',
  image_hashes text[] not null default '{}',
  created_at timestamptz not null default now(),
  constraint sessions_user_type_occurred_unique unique (user_id, type, occurred_at)
);

create index if not exists sessions_user_occurred_idx
  on public.sessions (user_id, occurred_at desc);

create index if not exists sessions_image_hashes_gin_idx
  on public.sessions using gin (image_hashes);

alter table public.sessions enable row level security;

-- Grant akses tabel hanya ke role authenticated (anon tetap ditolak; RLS membatasi per user_id)
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.sessions to authenticated;
revoke all on table public.sessions from anon;

-- RLS policies: hanya user yang login & pemilik baris (auth.uid() = user_id)
drop policy if exists "sessions_select_own" on public.sessions;
create policy "sessions_select_own"
  on public.sessions for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "sessions_insert_own" on public.sessions;
create policy "sessions_insert_own"
  on public.sessions for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "sessions_update_own" on public.sessions;
create policy "sessions_update_own"
  on public.sessions for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "sessions_delete_own" on public.sessions;
create policy "sessions_delete_own"
  on public.sessions for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- Bucket privat untuk screenshot Huawei Health (batas 4 MB per file)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'screenshots',
  'screenshots',
  false,
  4194304,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- RLS storage: path file wajib diawali "<auth.uid()>/..."
drop policy if exists "screenshots_select_own" on storage.objects;
create policy "screenshots_select_own"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'screenshots'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "screenshots_insert_own" on storage.objects;
create policy "screenshots_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'screenshots'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "screenshots_update_own" on storage.objects;
create policy "screenshots_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'screenshots'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'screenshots'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "screenshots_delete_own" on storage.objects;
create policy "screenshots_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'screenshots'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );


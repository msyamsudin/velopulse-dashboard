-- ============================================================================
-- 20261230000000_hrv_samples.sql
--
-- Sampel acuan HRV pra-latihan per akun. Hanya RMSSD valid satu hari yang
-- disimpan (satu baris per tanggal); hasil cek yang tidak valid tidak pernah
-- masuk ke tabel ini. Klien tetap menyimpan cache lokal per workspace dan
-- menggabungkan baris cloud saat workspace akun aktif, sehingga acuan tidak
-- hilang ketika pengguna berganti perangkat.
-- ============================================================================

create table if not exists hrv_samples (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sample_date date not null,
  rmssd numeric not null,
  updated_at timestamptz not null default now(),
  constraint hrv_samples_rmssd_positive check (rmssd > 0),
  constraint hrv_samples_user_date_key unique (user_id, sample_date)
);

create index if not exists hrv_samples_user_date_idx
  on hrv_samples (user_id, sample_date desc);

comment on table hrv_samples is
  'Satu sampel RMSSD valid per pengguna per tanggal untuk acuan HRV pra-latihan.';

alter table hrv_samples enable row level security;

drop policy if exists "users read own hrv samples" on hrv_samples;
drop policy if exists "users insert own hrv samples" on hrv_samples;
drop policy if exists "users update own hrv samples" on hrv_samples;
drop policy if exists "users delete own hrv samples" on hrv_samples;

create policy "users read own hrv samples" on hrv_samples for select to authenticated
  using (user_id = auth.uid());
create policy "users insert own hrv samples" on hrv_samples for insert to authenticated
  with check (user_id = auth.uid());
create policy "users update own hrv samples" on hrv_samples for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "users delete own hrv samples" on hrv_samples for delete to authenticated
  using (user_id = auth.uid());

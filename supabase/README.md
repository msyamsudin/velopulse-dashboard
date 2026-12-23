# Skema database

[`schema.sql`](./schema.sql) adalah berkas SQL tunggal untuk menyiapkan database
pada proyek Supabase baru. Jalankan seluruh isinya di **Supabase Dashboard >
SQL Editor**. Semua pernyataan idempoten, jadi aman dijalankan ulang.

## Tabel `public.workouts`

Satu baris mewakili satu sesi latihan yang dimiliki satu akun.

| Kolom | Tipe | Keterangan |
| --- | --- | --- |
| `id` | `uuid` | Primary key, default `gen_random_uuid()` |
| `user_id` | `uuid` | Pemilik baris dari `auth.users` |
| `session_start_time` | `timestamptz` | Waktu mulai sesi, wajib |
| `duration` | `integer` | Durasi dalam detik, default `0` |
| `stats` | `jsonb` | Ringkasan metrik sesi, default `{}` |
| `history` | `jsonb` | Sampel telemetri sesi, default `[]` |
| `synced_to_google` | `boolean` | Penanda sinkronisasi Google, default `false` |
| `created_at` | `timestamptz` | Waktu pembuatan baris, default `now()` |
| `source_session_id` | `text` | ID sesi lokal yang stabil untuk mencegah sesi tertukar saat sinkronisasi |

Index tersedia untuk `session_start_time`, `user_id`, dan `source_session_id`.
RLS aktif; hanya role `authenticated` yang dapat mengakses baris sesuai
kepemilikan `user_id = auth.uid()`.

## Tabel `public.profiles`

Profil latihan per akun. Setiap akun memiliki paling banyak satu baris.

| Kolom | Tipe | Default | Aturan |
| --- | --- | --- | --- |
| `id` | `uuid` | `gen_random_uuid()` | Primary key |
| `user_id` | `uuid` | — | Unik, referensi `auth.users(id)` dengan `on delete cascade` |
| `age` | `integer` | `0` | `0` atau `10`–`100` |
| `max_hr` | `integer` | `190` | `0` atau `100`–`230` |
| `max_hr_source` | `text` | `'auto'` | `'auto'` atau `'manual'` |
| `ftp` | `integer` | `0` | `0`–`2000` |
| `weight` | `numeric` | `0` | `0` atau `20`–`300` kg |
| `resting_hr` | `integer` | `0` | `0` atau `25`–`120`, dan di bawah `max_hr` bila `max_hr` terisi |
| `updated_at` | `timestamptz` | `now()` | Diperbarui otomatis oleh trigger `profiles_touch_updated_at` |

RLS aktif; role `authenticated` dapat membaca, menambah, dan memperbarui baris
miliknya sendiri (`user_id = auth.uid()`). Penghapusan baris mengikuti penghapusan
akun di `auth.users`.

## Fungsi

- `public.touch_profiles_updated_at()` — trigger yang mengisi `updated_at` setiap
  baris `profiles` diperbarui.
- `public.claim_my_orphan_profile()` — menautkan satu profil yang belum memiliki
  pemilik ke akun aktif; hanya dapat dipanggil role `authenticated`.
- `public.orphan_profile_available()` — mengembalikan boolean apakah ada profil
  tanpa pemilik; hanya dapat dipanggil role `authenticated`.

## Mengubah skema

`schema.sql` dihasilkan oleh `scripts/build-schema.mjs` dari
`supabase/migrations/`. Jangan menyunting `schema.sql` secara manual: tambahkan
migrasi baru, jalankan `pnpm run schema:build`, lalu verifikasi dengan
`pnpm run schema:check`.

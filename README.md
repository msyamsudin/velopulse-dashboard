# VeloPulse Dashboard

Dashboard fitness untuk memvisualisasikan data latihan. Data dapat disimpan
secara lokal di perangkat atau disinkronkan ke Supabase per akun.

## Prasyarat

- **Node.js 24** — versi terkunci di `.nvmrc` / `.node-version`.
- **pnpm** — versi tercantum di field `packageManager` pada `package.json`;
  aktifkan lewat `corepack enable` bila belum tersedia.
- **Proyek Supabase** untuk sinkronisasi cloud.

## Instalasi

1. Clone repositori dan pasang dependensi:

   ```bash
   git clone https://github.com/msyamsudin/velopulse-dashboard.git
   cd velopulse-dashboard
   pnpm install
   ```

2. Siapkan proyek Supabase:

   - Buat proyek di [Supabase.com](https://supabase.com/).
   - Salin **Project URL** dari **Project Settings > Data API**.
   - Salin **Publishable key** (`sb_publishable_...`) dari **Project Settings >
     API Keys**. Jangan memakai secret key (`sb_secret_...`) di sisi klien.
   - Buka **Authentication > Providers > Email**, aktifkan provider **Email**.
     Nyalakan **Enable Sign ups** bila pengguna boleh mendaftar dari aplikasi.
   - Di **SQL Editor**, jalankan seluruh isi [`supabase/schema.sql`](supabase/schema.sql).
     Berkas itu membuat tabel, index, constraint, trigger, function, dan policy
     RLS yang dibutuhkan aplikasi. Lihat
     [spesifikasi skema](supabase/README.md).

3. Buat `.env` dari templat lalu isi nilainya:

   ```bash
   cp .env.example .env
   ```

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_publishable_key
   ```

   - `NEXT_PUBLIC_SUPABASE_URL` wajib Project URL lengkap dengan `https://`,
     misalnya `https://abcdefghijklmnop.supabase.co`. Jangan hanya menulis
     `abcdefghijklmnop.supabase.co` dan jangan menambahkan path seperti `/rest/v1`.
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` diisi publishable key proyek.
   - Jangan mengapit nilai dengan tanda kutip atau menambahkan spasi.

   Nilai `NEXT_PUBLIC_*` dibaca saat build. Setelah mengubah `.env`, jalankan
   ulang `pnpm run build`; restart server saja tidak memuat nilai baru.

4. Jalankan aplikasi:

   ```bash
   pnpm run dev
   ```

   Buka [http://localhost:3000](http://localhost:3000).

## Build produksi

```bash
pnpm run build
pnpm run start
```

## Penggunaan

- Layar **Masuk** menyediakan pendaftaran dan login dengan email/password. Data
  cloud tiap akun dibatasi oleh policy RLS Supabase berdasarkan `auth.uid()`.
- Tombol **Continue without account** menjalankan aplikasi dalam mode lokal:
  data tetap di perangkat dan disinkronkan ke cloud setelah Anda masuk.
- Status konfigurasi dan identitas build tampil di **Settings > System**.

## Pemeriksaan pengembangan

```bash
pnpm exec tsc --noEmit
pnpm run lint
pnpm run i18n:check:strict
pnpm run schema:check
pnpm test
```

Aturan kontribusi ada di [`CONTRIBUTING.md`](CONTRIBUTING.md); riwayat perubahan
ada di [`CHANGELOG.md`](CHANGELOG.md).

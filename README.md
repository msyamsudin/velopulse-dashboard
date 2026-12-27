# VeloPulse Dashboard

Dashboard fitness untuk memvisualisasikan data latihan. Aplikasi berjalan
lokal di browser secara bawaan; sinkronisasi Supabase bersifat opsional dan
dikonfigurasi saat aplikasi berjalan dengan proyek milik pengguna sendiri.

## Prasyarat

- **Node.js 24** — versi terkunci di `.nvmrc` / `.node-version`.
- **pnpm** — versi tercantum di field `packageManager` pada `package.json`;
  aktifkan lewat `corepack enable` bila belum tersedia.
- **Proyek Supabase** (opsional) hanya untuk sinkronisasi cloud antarperangkat.

## Instalasi

1. Clone repositori dan pasang dependensi:

   ```bash
   git clone https://github.com/msyamsudin/velopulse-dashboard.git
   cd velopulse-dashboard
   pnpm install
   ```

2. Jalankan aplikasi:

   ```bash
   pnpm run dev
   ```

   Buka [http://localhost:3000](http://localhost:3000). Tanpa konfigurasi
   Supabase, aplikasi langsung berjalan dalam mode lokal: profil dan latihan
   tersimpan di browser ini dan dapat diekspor dari menu ekspor yang ada.

3. (Opsional) Hubungkan proyek Supabase Anda sendiri untuk sinkronisasi cloud:

   - Buat proyek di [Supabase.com](https://supabase.com/).
   - Di **SQL Editor**, jalankan seluruh isi
     [`supabase/schema.sql`](supabase/schema.sql) sekali. Berkas itu membuat
     tabel, index, constraint, trigger, function, dan policy RLS yang dibutuhkan
     aplikasi. Lihat [spesifikasi skema](supabase/README.md).
   - Buka **Authentication > Providers > Email**, aktifkan provider **Email**.
     Nyalakan **Enable Sign ups** bila pengguna boleh mendaftar dari aplikasi.
   - Buka aplikasi, masuk ke **Settings > System**, lalu isi **Project URL** dari
     **Project Settings > Data API** dan **Publishable key**
     (`sb_publishable_...`) dari **Project Settings > API Keys**. Jangan memakai
     secret key (`sb_secret_...`) di sisi klien.
   - Klik **Save & connect**, lalu masuk/buat akun. Kredensial tersimpan hanya
     di browser Anda dan dapat diputuskan kapan saja lewat **Disconnect**.

   Untuk build pribadi, nilai default juga dapat ditanam saat build lewat `.env`
   (lihat `.env.example`). Konfigurasi runtime di browser tetap mengalahkan
   nilai build. Tombol **Disconnect** mengabaikan konfigurasi `.env` hanya di
   browser tersebut; konfigurasi `.env` bisa diaktifkan lagi lewat tombol
   **Use .env configuration** di **Settings > System**. Jangan menanamkan
   kredensial proyek pribadi ke build publik.

## Build produksi

```bash
pnpm run build
```

Karena aplikasi sepenuhnya berjalan di browser, build memakai static export
dan menghasilkan situs statis di direktori `out/`. Tidak perlu server Node di
produksi; unggah `out/` ke hosting statis seperti Cloudflare Pages (build
command `pnpm run build`, output directory `out`) atau pratinjau lokal dengan
`pnpm dlx serve out`.

Build tidak memerlukan Supabase. Tanpa `.env` atau konfigurasi runtime, tidak
ada permintaan jaringan ke Supabase.

## Penggunaan

- **Mode lokal** adalah bawaan: profil, riwayat latihan, dan riwayat tubuh
  tersimpan di browser (localStorage + IndexedDB) tanpa akun. Indikator
  **Local**/**Cloud** tampil di cockpit selama latihan.
- **Settings > System** menyimpan URL dan publishable key proyek Supabase milik
  Anda sendiri di browser ini, menguji koneksi, serta menyediakan tombol
  **Disconnect** dan **Delete local data**. Setelah **Disconnect**, konfigurasi
  `.env` bawaan build bisa diaktifkan lagi lewat tombol **Use .env configuration**
  di **Settings > System**. Menghapus data lokal tidak menyentuh data cloud
  maupun pengaturan koneksi.
- Bila Supabase terhubung dan Anda masuk, data cloud tiap akun dibatasi policy
  RLS berdasarkan `auth.uid()`. Sesi yang belum tersinkron (misalnya saat
  luring) masuk antrean dan dicoba ulang otomatis saat koneksi pulih.
- Setiap akun/proyek cloud memiliki ruang data browser sendiri yang terpisah
  dari ruang lokal (satu ruang lokal per browser). Keluar atau memutus Supabase
  akan kembali ke ruang lokal tanpa menghapus data lokal maupun cloud. Sesi
  lokal tidak pernah diunggah otomatis; pindahkan lewat ekspor/impor TCX.
- Ekspor latihan (TCX/CSV/JSON/PDF atau gabungan TCX/ZIP) tetap tersedia
  manual dari menu ekspor; tidak ada unduhan otomatis setelah menyimpan.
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

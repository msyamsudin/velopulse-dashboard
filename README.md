# VeloPulse Dashboard

Dashboard fitness untuk memvisualisasikan data latihan. Aplikasi berjalan
lokal di browser; sinkronisasi Supabase bersifat opsional dan dikonfigurasi
saat aplikasi berjalan dengan proyek milik pengguna sendiri. Saat pertama
dibuka, pengguna memilih mode **Cloud** atau **Lokal**, dan pilihan itu
tersimpan di browser.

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

   Buka [http://localhost:3000](http://localhost:3000). Saat pertama dibuka,
   aplikasi menampilkan dua pilihan utama: **Cloud** dan **Lokal**. Pilih
   **Lokal** untuk langsung mengisi profil dan memakai aplikasi tanpa akun,
   `.env`, atau konfigurasi Supabase. Profil dan latihan tersimpan di browser
   ini dan dapat diekspor dari menu ekspor yang ada.

3. (Opsional) Hubungkan proyek Supabase Anda sendiri untuk sinkronisasi cloud:

   - Buat proyek di [Supabase.com](https://supabase.com/).
   - Di **SQL Editor**, jalankan seluruh isi
     [`supabase/schema.sql`](supabase/schema.sql) sekali. Berkas itu membuat
     tabel, index, constraint, trigger, function, dan policy RLS yang dibutuhkan
     aplikasi. Lihat [spesifikasi skema](supabase/README.md).
   - Buka **Authentication > Providers > Email**, aktifkan provider **Email**.
     Nyalakan **Enable Sign ups** bila pengguna boleh mendaftar dari aplikasi.
   - Buka aplikasi, pilih **Cloud**, lalu isi **Project URL** dari
     **Project Settings > Data API** dan **Publishable key**
     (`sb_publishable_...`) dari **Project Settings > API Keys**, atau gunakan
     konfigurasi `.env` bila tersedia. Jangan memakai secret key
     (`sb_secret_...`) di sisi klien.
   - Jalankan **Test connection** atau **Save & connect**. Aplikasi wajib
     menyelesaikan tes koneksi sebelum membuka halaman login. Jika tes gagal,
     kredensial manual tidak disimpan dan pengguna tetap di layar setup. Jika
     tes berhasil, aplikasi lanjut ke halaman login untuk masuk atau membuat
     akun. Kredensial runtime tersimpan hanya di browser Anda dan dapat
     diputuskan kapan saja lewat **Disconnect**.

   Untuk build pribadi, nilai default juga dapat ditanam saat build lewat `.env`
   (lihat `.env.example`). Konfigurasi runtime di browser tetap mengalahkan
   nilai build. Saat `.env` aktif, memilih **Cloud** tetap menampilkan layar
   setup dengan tombol **Test connection**; login baru terbuka setelah tes itu
   berhasil. Tombol **Disconnect** mengabaikan konfigurasi `.env` hanya di
   browser tersebut; konfigurasi `.env` bisa diaktifkan lagi lewat tombol
   **Use .env configuration** di **Settings > System**. Jangan menanamkan
   kredensial proyek pribadi ke build publik.

## Alur startup: Cloud atau Lokal

- **Pilihan utama.** Saat pertama dibuka, atau setelah pengguna memilih ulang
  mode, aplikasi menampilkan dua pilihan: **Cloud** dan **Lokal**. Pilihan mode
  disimpan di browser, jadi reload memakai mode yang sama.
- **Cloud.** Pengguna mengisi URL dan publishable key Supabase atau memakai
  `.env`. Tes koneksi wajib berhasil sebelum halaman login terbuka. Konfigurasi
  manual hanya disimpan setelah tes valid. Konfigurasi yang sudah terverifikasi
  diingat di browser, sehingga reload langsung membuka login; mengubah atau
  memutus konfigurasi menghapus status verifikasi tersebut.
- **Lokal.** Pengguna langsung membuka formulir profil bila profil belum ada.
  Tidak perlu akun, `.env`, atau Supabase. Di mode ini pengaturan Supabase
  disembunyikan, pemeriksaan koneksi cloud tidak dijalankan, dan aplikasi hanya
  memakai data di browser.
- **Kembali ke pilihan mode.** Tombol **Continue without account** di halaman
  login mengembalikan pengguna ke layar dua pilihan. Tombol **Back** pada layar
  setup Cloud juga melakukan hal yang sama.
- **Ganti mode.** Buka **Settings > System**, lalu klik **Ganti mode**
  (**Change mode**). Aplikasi menghapus pilihan mode tersimpan dan menampilkan
  lagi layar dua pilihan utama. Dari mode Lokal, pilih **Cloud** untuk masuk
  kembali ke alur setup dan tes koneksi Cloud; pilih **Lokal** untuk tetap
  memakai data browser tanpa akun.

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

- **Alur startup** meminta pilihan **Cloud** atau **Lokal** saat pertama kali
  dibuka dan menyimpan pilihan itu di browser. Lihat bagian
  [Alur startup: Cloud atau Lokal](#alur-startup-cloud-atau-lokal) untuk detail
  tes koneksi dan cara ganti mode.
- **Mode Lokal** menyimpan profil, riwayat latihan, dan riwayat tubuh di browser
  (localStorage + IndexedDB) tanpa akun. Bagian Supabase di **Settings > System**
  disembunyikan dan tidak ada pemeriksaan koneksi cloud. Indikator
  **Local**/**Cloud** tetap tampil di cockpit selama latihan.
- **Settings > System** pada mode Cloud menyimpan URL dan publishable key
  proyek Supabase milik Anda sendiri di browser ini, menguji koneksi, serta
  menyediakan tombol **Disconnect**, **Use .env configuration**, dan
  **Delete local data**. Tombol **Ganti mode** tersedia di mode Cloud maupun
  Lokal untuk memilih ulang mode dari awal. Menghapus data lokal tidak menyentuh
  data cloud maupun pengaturan koneksi.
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

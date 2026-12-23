# VeloPulse Dashboard

VeloPulse adalah dashboard fitness untuk memvisualisasikan data saat latihan.

## Mulai

### Prasyarat

- **Node.js** (versi dikunci di `.nvmrc` / `.node-version` — saat ini **24**; untuk nvm/fnm/volta jalankan `nvm use` / `fnm use` agar otomatis switch)
- **pnpm** (versi yang dipakai tercantum di field `packageManager` pada `package.json`; aktifkan lewat `corepack enable` jika belum ada)
- **Akun Supabase** (untuk penyimpanan data)

### Instalasi

1.  **Clone repositori**:
    ```bash
    git clone https://github.com/msyamsudin/velopulse-dashboard.git
    cd velopulse-dashboard
    ```

2.  **Instal dependensi**:
    ```bash
    pnpm install
    ```

3.  **Konfigurasi environment variable**:
    Salin templat di root, lalu isi nilainya:

    ```bash
    cp .env.example .env
    ```

    Isi `.env` dengan konfigurasi berikut:

    ```env
    # Konfigurasi Supabase
    NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_publishable_key
    ```

    - `NEXT_PUBLIC_SUPABASE_URL` harus **Project URL lengkap** yang diawali
      `https://`, misalnya `https://abcdefghijklmnop.supabase.co`. Jangan hanya
      menulis `abcdefghijklmnop.supabase.co` atau `project.supabase.co`, dan
      jangan menambahkan akhiran seperti `/rest/v1`. URL tanpa `https://` akan
      ditolak aplikasi.
    - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` diisi **publishable key**
      (`sb_publishable_...`), bukan anon key JWT lama dan bukan secret key
      (`sb_secret_...`).
    - Jangan mengapit nilai dengan tanda kutip atau menambahkan spasi.

    Nilai `NEXT_PUBLIC_*` dibaca saat build. Setelah mengubah `.env`, jalankan
    ulang build (`pnpm run build`) lalu restart aplikasi; restart saja tidak cukup.

### Panduan Setup

#### 1. Supabase
1.  Buat project baru di [Supabase.com](https://supabase.com/).
2.  Salin **Project URL** (`https://<project-ref>.supabase.co`) dari
    **Project Settings > Data API**, lalu salin **Publishable key**
    (`sb_publishable_...`) dari **Project Settings > API Keys**. Jangan memakai
    secret key (`sb_secret_...`) di sisi klien.

#### 2. Supabase Auth (login email/password)

Data latihan diamankan per-akun dengan **Supabase Auth**. Setiap baris pada
tabel `workouts` dimiliki oleh satu user (`user_id`), dan seluruh policy RLS
mengacu pada `auth.uid()`.

1.  Buka **Supabase Dashboard > Authentication > Providers > Email**, lalu
    aktifkan provider **Email**. Nyalakan **"Enable Sign ups"** jika ingin
    pengguna bisa mendaftar sendiri dari layar login.
2.  Jalankan file [`supabase/schema.sql`](supabase/schema.sql) di
    **Supabase Dashboard > SQL Editor** (aman dijalankan ulang). Langkah ini
    wajib untuk **proyek baru maupun proyek lama**:
    - **Proyek baru:** membuat tabel `workouts` dan `profiles`, index,
      constraint, trigger, function, serta policy RLS yang dibutuhkan aplikasi.
      Tanpa langkah ini aplikasi belum bisa membaca atau menulis data.
    - **Proyek lama:** menyelaraskan skema ke versi terbaru dan menghapus policy
      `anon` lama.

    Berkas itu dihasilkan dari migrasi bertimestamp di `supabase/migrations/` —
    baca [`supabase/README.md`](supabase/README.md) sebelum mengubah skema.
3.  Buka aplikasi → layar **Masuk** akan muncul. Daftar dengan email lalu masuk.
    - **Pengguna baru:** akun langsung dipakai; tidak ada data lama yang perlu
      diklaim.
    - **Proyek lama:** data latihan yang dibuat sebelum migrasi auth
      (`user_id IS NULL`) otomatis di-claim ke akun yang masuk — tidak perlu
      backfill manual.
4.  Tombol **"Lanjutkan tanpa akun"** dipakai untuk mode lokal: data tetap di
    perangkat dan disinkronkan setelah Anda masuk.

Catatan untuk proyek lama: sebelum migrasi auth, tabel `workouts` dibuka untuk
role `anon`. `schema.sql` menghapus policy anon tersebut, jadi tanpa login cloud
tidak lagi bisa dibaca/diubah oleh siapa pun.

### Menjalankan Secara Lokal

Untuk menjalankan development server:

```bash
pnpm run dev
```

Buka [http://localhost:3000](http://localhost:3000) di browser untuk melihat hasilnya.

## Versi & Rilis

Versi mengikuti **Semantic Versioning** dan hidup di satu tempat: field `version`
pada `package.json`. Nomor itu tidak di-bump manual — `release-please` membuka
release PR dari pesan [Conventional Commits](https://www.conventionalcommits.org/),
dan merging PR itulah yang membuat tag git serta GitHub Release.

Setiap build juga menyematkan commit SHA-nya. Identitas build yang sedang berjalan
terlihat di footer dashboard dan di **Settings > System > Info build**. Sertakan
`versi+sha` dari sana saat melaporkan bug — nomor versi saja bisa berarti belasan
deployment berbeda.

- Riwayat perubahan: [`CHANGELOG.md`](CHANGELOG.md)
- Aturan commit, alur rilis, dan kebijakan cabang: [`CONTRIBUTING.md`](CONTRIBUTING.md)

Perintah yang sering dipakai:

```bash
pnpm run commit:check -- v0.1.0..HEAD        # audit pesan commit pada satu rentang
pnpm run changelog -- --range v0.1.0..HEAD   # pratinjau catatan rilis
pnpm run schema:check                        # pastikan schema.sql sinkron dengan migrasi
```

## Konfigurasi Aplikasi

Konfigurasi Supabase hanya berasal dari environment variable:
`NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` di `.env`.
Settings > System hanya menampilkan status koneksi (read-only) dan petunjuk
pengisian `.env`.

- **Rebuild diperlukan**: `NEXT_PUBLIC_*` di-inline oleh Next.js saat
  `pnpm run build`. Restart server saja tidak memuat nilai baru.
- **Tidak ada master password, berkas `.app-data/config.json`, atau backup
  konfigurasi terenkripsi.** Salin `.env` ke perangkat lain bila perlu.
- **Pembersihan dari versi lama**: jika dulu Anda mengisi konfigurasi lewat UI,
  hapus `.app-data/config.json` secara manual — berkas itu berisi secret lama
  dan tidak dipakai lagi.
- **Riwayat berat/resting HR** tetap tersimpan lokal per perangkat
  (`localStorage`) dan tidak ikut disalin saat berpindah perangkat.

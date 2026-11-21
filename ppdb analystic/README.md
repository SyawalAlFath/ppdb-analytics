# EduFunnel Dashboard

EduFunnel adalah dashboard funnel penerimaan mahasiswa berbasis HTML, CSS, JavaScript vanilla, Chart.js, dan Supabase.

## Setup Supabase

1. Buka project Supabase.
2. Masuk ke menu **SQL Editor**.
3. Buka file `supabase_schema.sql` dari project ini.
4. Salin seluruh isi file tersebut ke SQL Editor.
5. Klik **Run**.

SQL tersebut akan membuat tabel:

- `summary_metrics`
- `funnel_sources`
- `monthly_channel_traffic`
- `daily_channel_traffic`

SQL juga mengaktifkan Row Level Security dan membuat policy `select` untuk role `anon`, sehingga dashboard frontend bisa membaca data menggunakan publishable/anon key.

## Konfigurasi Supabase

Konfigurasi ada di bagian atas `js/main.js`:

```js
const SUPABASE_URL = "https://tyjgxjawjqwerwemzkhy.supabase.co";
const SUPABASE_ANON_KEY = "isi_dengan_publishable_anon_key";
```

Project ini sudah diisi dengan URL Supabase dan publishable key yang diberikan. Jika memakai project Supabase lain, ganti dua nilai tersebut. Gunakan hanya publishable/anon key di frontend. Jangan memakai service role key atau secret key di file frontend.

## Setup Login User

Login dan register user memakai **Supabase Auth**.

1. Buka Supabase Dashboard.
2. Masuk ke **Authentication**.
3. Buka menu **Users** untuk melihat user yang sudah register dari dashboard.
4. Jika ingin register langsung bisa login tanpa cek email, buka **Authentication > Providers > Email** lalu matikan **Confirm email**.
5. Jika **Confirm email** aktif, user harus membuka email verifikasi terlebih dahulu sebelum login.

Data email dan password tidak disimpan di `localStorage`. Session login dikelola oleh Supabase Auth.

## Menjalankan Project

Cara paling mudah:

1. Buka folder project di VS Code.
2. Install extension **Live Server** jika belum ada.
3. Klik kanan `index.html`.
4. Pilih **Open with Live Server**.

Dashboard mengambil data langsung dari Supabase. Jika Supabase gagal diakses atau query gagal, dashboard menampilkan pesan kesalahan dan tidak mengganti angka dengan data lokal.

## Struktur Data

Data Supabase di-mapping kembali ke format lama agar UI dashboard tetap compatible:

- `summary`
- `metric_cards`
- `funnel_stages`
- `funnel_data`
- `sources`
- `monthly_channel_traffic`
- `daily_channel_traffic`

Sumber data berdasarkan filter periode:

- **Last 7 Days** memakai `daily_channel_traffic`.
- **This Month** memakai `monthly_channel_traffic` bulan terakhir.
- **This Year** memakai `summary_metrics` dan `funnel_sources`, dengan chart bulanan dari `monthly_channel_traffic`.

Dengan mapping ini, fitur lama tetap berjalan:

- metric cards
- funnel overview
- channel analysis
- monthly traffic chart
- filter periode
- filter channel
- search data
- download report

## Catatan Keamanan

- Jangan commit service role key.
- Jangan simpan secret key di JavaScript frontend.
- Publishable/anon key boleh digunakan di frontend selama policy Supabase sudah dibatasi sesuai kebutuhan.
- User authentication memakai Supabase Auth, bukan penyimpanan password manual di browser.


## Alur PPDB empat tahap

Funnel resmi: Pengunjung → Pendaftar → Diterima → Daftar Ulang. Keempat angka dibaca dari Supabase. Pengunjung berasal dari `public.website_visitors`; pendaftar, hasil seleksi, dan daftar ulang berasal dari tabel PPDB terkait.

Menu pengelolaan: Ringkasan, Analisis Sumber, Tahapan PPDB, Calon Pendaftar, Diterima, Ditolak, Daftar Ulang, dan Tabel Data. Tidak ada menu Pendaftaran Aktual yang menduplikasi daftar calon pendaftar.

Website publik memiliki halaman `portal-siswa.html`. Siswa membuat akun Supabase Auth menggunakan email yang sama dengan email pendaftaran, memverifikasi email, lalu login untuk melihat status dan mengajukan daftar ulang jika diterima. Kebijakan RLS membatasi pembacaan data ke email akun tersebut.

PENTING: `PPDB-SMPN5-Website/js/pendaftaran.js` masih menggunakan webhook uji coba lokal `http://localhost:5678/webhook-test/ppdb-pendaftaran`. Sebelum deploy/pengujian dari perangkat lain, ganti dengan URL Production webhook n8n yang aktif. URL Production tidak tersedia di berkas ZIP sehingga sengaja tidak ditebak.

## Alur kerja dan batas data

- Funnel hanya empat tahap: Pengunjung → Pendaftar → Diterima → Daftar Ulang.
- Pengunjung dihitung dari semua baris `website_visitors` yang memiliki kanal Google, Instagram, Facebook, atau TikTok.
- Pendaftar dihitung dari `registrations` yang `lead_id`-nya terdaftar pada `ppdb_application_details` melalui RPC `get_actual_ppdb_lead_ids`.
- Diterima dihitung dari `selection_results.selection_status = accepted`.
- Ditolak dikelola terpisah dan tidak menjadi tahap funnel.
- Daftar Ulang dihitung dari `reenrollments.reenrollment_status = completed`.
- Filter dashboard: 7 hari terakhir, 30 hari terakhir, dan 1 tahun terakhir.
- Analisis Sumber hanya menampilkan pengunjung per kanal. Data pendaftar tidak dipecah menurut kanal.

## Pemasangan migrasi Supabase

Cadangkan tabel `website_visitors` terlebih dahulu. Jalankan `supabase_migration_workflow.sql` di SQL Editor. Skrip menyiapkan empat kanal pengunjung dan mengisi kekurangan menuju target Google 500, Instagram 450, Facebook 300, dan TikTok 450. Baris kanal valid yang sudah ada tidak dikurangi. Baris Organik dan kanal di luar empat pilihan dihapus sesuai permintaan. Migrasi juga menambahkan kebijakan RLS siswa dan hak admin.

## Catatan webhook n8n

Formulir website pada ZIP asal masih memakai `http://localhost:5678/webhook-test/ppdb-pendaftaran`. Ini hanya endpoint uji coba lokal. Sebelum uji lintas perangkat atau publikasi, ganti `WEBHOOK_URL` di `PPDB-SMPN5-Website/js/pendaftaran.js` dengan URL Production webhook n8n milik proyek. URL Production tidak terdapat dalam ZIP sehingga tidak dibuat-buat.


## Revisi sumber data pengunjung

- Angka pengunjung pada Ringkasan, Analisis Sumber, Tahapan PPDB, dan Tabel Data dihitung dari baris `public.website_visitors` di Supabase.
- Tidak ada generator pengunjung di browser dan tidak ada fallback angka pengunjung lokal.
- Data kanal hanya Google, Instagram, Facebook, dan TikTok. Kanal Organik serta kanal lain dihapus oleh skrip migrasi.
- Skrip migrasi mengisi kekurangan data awal dengan target Google 500, Instagram 450, Facebook 300, dan TikTok 450 (total target 1.700). Baris kanal yang sudah ada dipertahankan; bila suatu kanal sudah melampaui target, jumlahnya tidak dikurangi.
- Pembacaan tabel memakai paginasi agar hasil lebih dari 1.000 baris tidak terpotong oleh batas bawaan Supabase.
- Analisis kanal hanya membandingkan pengunjung. Pendaftar, diterima, dan daftar ulang tetap dihitung sebagai total PPDB, tidak dipaksakan dibagi menurut kanal.

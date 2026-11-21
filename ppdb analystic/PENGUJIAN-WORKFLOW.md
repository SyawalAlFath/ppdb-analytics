# Pengujian Workflow PPDB SMPN 5 Depok

1. Jalankan `supabase_migration_workflow.sql` di Supabase SQL Editor.
2. Pastikan akun admin aktif di `ppdb_admins`.
3. Pastikan fungsi `get_actual_ppdb_lead_ids()` tersedia dan mengembalikan `lead_id` dari `ppdb_application_details`.
4. Pastikan formulir publik mengirim ke webhook n8n yang aktif (ganti URL webhook-test lokal sebelum pengujian di perangkat lain).
5. Kirim satu formulir uji dengan email yang dapat diakses. Pastikan `leads`, `registrations`, dan `ppdb_application_details` bertambah.
6. Login ke PPDB Analytics. Pendaftar bertambah pada funnel.
7. Pada menu Calon Pendaftar, admin klik Terima atau Tolak. Pastikan `selection_results` tersimpan.
8. Status Diterima masuk ke menu Diterima; Ditolak masuk ke menu Ditolak.
9. Siswa membuat akun pada `portal-siswa.html` dengan email pendaftaran yang sama dan memverifikasi email.
10. Siswa login dan melihat status miliknya. Hanya status Diterima yang mendapat formulir daftar ulang.
11. Setelah pengajuan, status daftar ulang menjadi Menunggu; setelah admin menandai Selesai, funnel Daftar Ulang bertambah.
12. Uji akun siswa lain untuk memastikan tidak dapat membaca data pendaftar lain.

Catatan verifikasi pengunjung:
1. Jalankan blok PENYATUAN DATA PENGUNJUNG KE SUPABASE pada `supabase_migration_workflow.sql`.
2. Pastikan hasil query verifikasi menampilkan hanya Google, Instagram, Facebook, dan TikTok.
3. Pastikan total baris `website_visitors` sama dengan total Pengunjung di dashboard untuk rentang tanggal yang sama.
4. Jika total data lebih dari 1.000, pastikan dashboard tetap menampilkan seluruh baris (paginasi aktif).
5. Analisis Sumber hanya menampilkan jumlah pengunjung per kanal; jumlah pendaftar, diterima, dan daftar ulang tidak diatribusikan ke kanal.

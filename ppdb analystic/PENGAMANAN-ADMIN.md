# Pengamanan Akses Admin PPDB Analytics

## Perubahan pada frontend
- Halaman publik hanya menyediakan formulir login; tidak ada pendaftaran akun Admin.
- Setelah login Supabase berhasil, `js/main.js` membaca baris milik pengguna pada `public.ppdb_admins`.
- Dashboard hanya dibuka jika `is_active = true` dan role adalah `super_admin` atau `admin_ppdb`.
- Pemeriksaan yang sama dilakukan saat halaman dimuat kembali dengan sesi Supabase yang masih aktif.
- Fitur analitik, navigasi, filter, ekspor, pendaftaran aktual, dan chatbot pada `main.js` asli dipertahankan.

## Prasyarat database
Frontend ini mengharapkan tabel `public.ppdb_admins` memiliki kolom:
- `user_id` (UUID, terhubung ke `auth.users.id`)
- `role` (`super_admin` atau `admin_ppdb`)
- `is_active` (boolean)

Aktifkan RLS pada `ppdb_admins` dan sediakan kebijakan SELECT yang hanya mengizinkan pengguna terautentikasi membaca baris miliknya sendiri (`user_id = auth.uid()`).

Tabel data PPDB (`campaigns`, `website_visitors`, `leads`, `registrations`, `selection_results`, `reenrollments`, serta fungsi RPC yang digunakan aplikasi) juga wajib memiliki kebijakan RLS yang membatasi pembacaan data kepada admin aktif. Pemeriksaan role di JavaScript hanya mengatur tampilan; **RLS Supabase adalah lapisan keamanan data yang wajib**.

Jangan menjalankan `supabase_schema.sql` secara membabi buta pada database yang sudah berisi data. File tersebut adalah skema lama EduFunnel dan berisi perintah penghapusan tabel serta data seed.

## Cara memasang
1. Cadangkan folder proyek yang sekarang.
2. Ekstrak seluruh ZIP ini.
3. Ganti folder proyek lama dengan folder `ppdb analystic` hasil ekstraksi, atau salin file proyek sesuai struktur folder.
4. Pastikan `index.html` memuat `js/main.js` seperti sebelumnya.
5. Uji login dengan akun Admin aktif. Uji juga dengan akun biasa yang tidak terdaftar di `ppdb_admins`; akun tersebut tidak boleh melihat dashboard atau membaca data melalui Supabase.

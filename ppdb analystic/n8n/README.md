# Notifikasi Email Status Seleksi PPDB

File `PPDB-Notifikasi-Status-Seleksi.json` adalah draft workflow n8n untuk mengirim email Gmail setelah admin mengubah status calon siswa menjadi `accepted` atau `rejected`.

## Alur

1. Dashboard menyimpan perubahan status ke `selection_results`.
2. Dashboard memanggil webhook `ppdb-status-seleksi` dengan sesi Supabase admin dan tanggal perubahan yang tersimpan.
3. Workflow memeriksa sesi dan profil Admin PPDB aktif, lalu memastikan status yang dikirim masih sama dengan status di Supabase.
4. Workflow membaca nama, email, dan nomor pendaftaran dari Supabase, menyusun email, lalu mengirimkannya melalui Gmail.

## Menyiapkan n8n

1. Impor `PPDB-Notifikasi-Status-Seleksi.json` ke instance n8n yang sama dengan workflow pendaftaran.
2. Pastikan node Gmail memakai kredensial Gmail yang benar. Jika kredensial `Gmail account 2` tidak tersedia setelah impor, pilih kredensial Gmail yang sudah tersambung.
3. Aktifkan workflow. Workflow di file ini sengaja berstatus nonaktif sampai ditinjau dan diaktifkan di n8n.
4. Webhook production yang dipakai dashboard adalah `https://bankable-pretended-spore.ngrok-free.dev/webhook/ppdb-status-seleksi`. Jika alamat ngrok berubah, perbarui `PPDB_STATUS_WEBHOOK_URL` di `ppdb analystic/js/main.js`.

## Catatan

- Workflow memakai Supabase publishable key dan access token sesi admin. Akses baca data calon siswa tetap diperiksa oleh kebijakan RLS Supabase.
- Workflow tidak menyimpan data eksekusi berhasil maupun gagal, agar access token dan data pendaftar tidak tersimpan di riwayat eksekusi n8n.
- Admin yang sudah aktif harus bisa membaca profilnya sendiri di `ppdb_admins` dan data pendaftar melalui Supabase, seperti yang dibutuhkan dashboard.
- Status yang sama tidak memicu email ulang dari dashboard. Workflow juga menolak request jika status atau tanggal perubahan tidak cocok dengan nilai yang tersimpan di Supabase.

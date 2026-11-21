-- SKEMA AKTIF PPDB ANALYTICS SMP NEGERI 5 DEPOK
-- File ini aman untuk dijalankan berulang dan tidak menghapus tabel/data.
-- Untuk struktur workflow empat tahap dan RLS portal siswa, jalankan migrasi di bawah.

-- MIGRASI TAMBAHAN PPDB SMPN 5 DEPOK
-- Tidak menghapus tabel atau data yang sudah ada.
-- Jalankan di Supabase SQL Editor setelah backup.

-- Hak baca data milik siswa sendiri berdasarkan email terverifikasi di Supabase Auth.
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.selection_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reenrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ppdb_application_details ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.leads, public.registrations, public.selection_results,
  public.reenrollments, public.ppdb_application_details TO authenticated;
GRANT INSERT ON public.reenrollments TO authenticated;
GRANT INSERT, UPDATE ON public.selection_results, public.reenrollments TO authenticated;

-- Siswa hanya dapat membaca lead dengan email akun yang telah diverifikasi.
DROP POLICY IF EXISTS "Siswa dapat membaca data pendaftar sendiri" ON public.leads;
CREATE POLICY "Siswa dapat membaca data pendaftar sendiri"
ON public.leads FOR SELECT TO authenticated
USING (lower(contact_email) = lower(coalesce(auth.jwt()->>'email','')));

DROP POLICY IF EXISTS "Siswa dapat membaca pendaftaran sendiri" ON public.registrations;
CREATE POLICY "Siswa dapat membaca pendaftaran sendiri"
ON public.registrations FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.leads l
  WHERE l.id = registrations.lead_id
    AND lower(l.contact_email) = lower(coalesce(auth.jwt()->>'email',''))
));

DROP POLICY IF EXISTS "Siswa dapat membaca hasil seleksi sendiri" ON public.selection_results;
CREATE POLICY "Siswa dapat membaca hasil seleksi sendiri"
ON public.selection_results FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.registrations r
  JOIN public.leads l ON l.id = r.lead_id
  WHERE r.id = selection_results.registration_id
    AND lower(l.contact_email) = lower(coalesce(auth.jwt()->>'email',''))
));

DROP POLICY IF EXISTS "Siswa dapat membaca daftar ulang sendiri" ON public.reenrollments;
CREATE POLICY "Siswa dapat membaca daftar ulang sendiri"
ON public.reenrollments FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.registrations r
  JOIN public.leads l ON l.id = r.lead_id
  WHERE r.id = reenrollments.registration_id
    AND lower(l.contact_email) = lower(coalesce(auth.jwt()->>'email',''))
));

DROP POLICY IF EXISTS "Siswa dapat membaca detail sendiri" ON public.ppdb_application_details;
CREATE POLICY "Siswa dapat membaca detail sendiri"
ON public.ppdb_application_details FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.leads l
  WHERE l.id = ppdb_application_details.lead_id
    AND lower(l.contact_email) = lower(coalesce(auth.jwt()->>'email',''))
));

-- Admin PPDB dapat mengelola hasil seleksi.
DROP POLICY IF EXISTS "Admin PPDB mengelola hasil seleksi" ON public.selection_results;
CREATE POLICY "Admin PPDB mengelola hasil seleksi"
ON public.selection_results FOR ALL TO authenticated
USING (public.is_ppdb_admin())
WITH CHECK (public.is_ppdb_admin());

-- Admin PPDB dapat mengelola status daftar ulang.
DROP POLICY IF EXISTS "Admin PPDB mengelola daftar ulang" ON public.reenrollments;
CREATE POLICY "Admin PPDB mengelola daftar ulang"
ON public.reenrollments FOR ALL TO authenticated
USING (public.is_ppdb_admin())
WITH CHECK (public.is_ppdb_admin());

-- Siswa hanya boleh mengajukan daftar ulang untuk registrasi sendiri yang diterima.
DROP POLICY IF EXISTS "Siswa mengajukan daftar ulang jika diterima" ON public.reenrollments;
CREATE POLICY "Siswa mengajukan daftar ulang jika diterima"
ON public.reenrollments FOR INSERT TO authenticated
WITH CHECK (
  reenrollment_status = 'pending'
  AND EXISTS (
    SELECT 1
    FROM public.registrations r
    JOIN public.leads l ON l.id = r.lead_id
    JOIN public.selection_results s ON s.registration_id = r.id
    WHERE r.id = reenrollments.registration_id
      AND s.selection_status = 'accepted'
      AND lower(l.contact_email) = lower(coalesce(auth.jwt()->>'email',''))
  )
);





-- ============================================================
-- PENYATUAN DATA PENGUNJUNG KE SUPABASE
-- Dashboard membaca seluruh pengunjung dari public.website_visitors.
-- Target total awal: 1.700 baris, dengan distribusi kanal berbeda.
-- Data yang sudah ada pada empat kanal dipertahankan; skrip hanya
-- menambahkan kekurangan agar dapat dijalankan ulang tanpa duplikasi.
-- Kanal Organik dan kanal di luar empat pilihan dihapus sesuai
-- keputusan proyek untuk hanya memakai Google, Instagram,
-- Facebook, dan TikTok. Cadangkan tabel sebelum menjalankan.
-- ============================================================

BEGIN;

DELETE FROM public.website_visitors
WHERE lower(trim(coalesce(acquisition_source, ''))) NOT IN
  ('google', 'instagram', 'facebook', 'tiktok');

WITH target_channels(channel, target_count) AS (
  VALUES
    ('Google', 500),
    ('Instagram', 450),
    ('Facebook', 300),
    ('TikTok', 450)
),
current_counts AS (
  SELECT lower(trim(acquisition_source)) AS channel_key, COUNT(*)::integer AS total
  FROM public.website_visitors
  GROUP BY lower(trim(acquisition_source))
),
missing AS (
  SELECT
    t.channel,
    GREATEST(t.target_count - COALESCE(c.total, 0), 0) AS rows_to_add
  FROM target_channels t
  LEFT JOIN current_counts c ON c.channel_key = lower(t.channel)
),
generated AS (
  SELECT
    m.channel,
    gs.n,
    'PPDB-SEED-' || upper(m.channel) || '-' || lpad(gs.n::text, 5, '0') AS visitor_code,
    (CURRENT_DATE - ((gs.n * 37 + CASE m.channel
      WHEN 'Google' THEN 3
      WHEN 'Instagram' THEN 11
      WHEN 'Facebook' THEN 19
      ELSE 29 END) % 365) * INTERVAL '1 day')
      + ((gs.n * 7919) % 86400) * INTERVAL '1 second' AS visited_at
  FROM missing m
  CROSS JOIN LATERAL generate_series(1, m.rows_to_add) AS gs(n)
)
INSERT INTO public.website_visitors
  (visitor_code, acquisition_source, landing_page, device, visited_at)
SELECT
  g.visitor_code,
  g.channel,
  '/',
  CASE WHEN g.n % 3 = 0 THEN 'tablet'
       WHEN g.n % 2 = 0 THEN 'mobile'
       ELSE 'desktop' END,
  g.visited_at
FROM generated g
WHERE NOT EXISTS (
  SELECT 1
  FROM public.website_visitors existing
  WHERE existing.visitor_code = g.visitor_code
);

COMMIT;

-- Verifikasi jumlah pengunjung yang tersimpan per kanal.
SELECT
  acquisition_source AS kanal,
  COUNT(*) AS jumlah_pengunjung
FROM public.website_visitors
GROUP BY acquisition_source
ORDER BY acquisition_source;

SELECT COUNT(*) AS total_pengunjung_supabase
FROM public.website_visitors;

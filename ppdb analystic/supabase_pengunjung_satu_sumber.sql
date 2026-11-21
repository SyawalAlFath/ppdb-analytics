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

// Data contoh lokal untuk dokumentasi. Dashboard aktif membangun traffic simulasi
// dan membaca pendaftar/seleksi/daftar ulang dari Supabase.
window.eduFunnelData = {
  metadata: { project_name: "PPDB Analytics SMP Negeri 5 Depok", generated_by: "Data contoh lokal" },
  funnel_stages: ["Pengunjung", "Pendaftar", "Diterima", "Daftar Ulang"],
  funnel_data: [1200, 8, 0, 0],
  sources: [
    { name: "Google", pengunjung: 280 },
    { name: "Instagram", pengunjung: 260 },
    { name: "Facebook", pengunjung: 180 },
    { name: "TikTok", pengunjung: 240 },
    { name: "Organik", pengunjung: 240 }
  ]
};

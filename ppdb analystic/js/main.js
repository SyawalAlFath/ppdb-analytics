let appData = null;
let monthlyChart = null;

let currentPage = "overview";
let currentChannel = "all";
let currentDateRange = "7";
let supabaseClient = null;
let supabaseDataClient = null;
let activeDataSource = "none";
let dailyAggregationCache = null;
let actualRegistrationRows = [];

const SUPABASE_URL = "https://bwpjlnauacvuhnaejnhf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_Klz29xIRwjJyeU6Vl1liTw_BenFpYNV";
const PPDB_STATUS_WEBHOOK_URL = "https://bankable-pretended-spore.ngrok-free.dev/webhook/ppdb-status-seleksi";

const CHANNEL_TRAFFIC_KEYS = {
  Google: "google",
  Instagram: "instagram",
  Facebook: "facebook",
  TikTok: "tiktok"
};

/* ================= ELEMENTS ================= */
const loginPage = document.getElementById("loginPage");
const resetPasswordPage = document.getElementById("resetPasswordPage");
const dashboardPage = document.getElementById("dashboardPage");
const app = document.getElementById("app");
const loginForm = document.getElementById("loginForm");
const resetPasswordForm = document.getElementById("resetPasswordForm");
const forgotPasswordButton = document.getElementById("forgotPasswordButton");
const logoutButton = document.getElementById("logoutButton");

const channelFilter = document.getElementById("channelFilter");
const dateFilter = document.getElementById("dateFilter");

let passwordRecoveryMode = false;

/* ================= PAGE SWITCHING ================= */
function showLoginPage() {
  if (loginPage) loginPage.classList.remove("hidden");
  if (resetPasswordPage) resetPasswordPage.classList.add("hidden");
  if (dashboardPage) dashboardPage.classList.add("hidden");
}

function showResetPasswordPage() {
  passwordRecoveryMode = true;
  if (loginPage) loginPage.classList.add("hidden");
  if (dashboardPage) dashboardPage.classList.add("hidden");
  if (resetPasswordPage) resetPasswordPage.classList.remove("hidden");
}

function showDashboardPage() {
  if (loginPage) loginPage.classList.add("hidden");
  if (resetPasswordPage) resetPasswordPage.classList.add("hidden");
  if (dashboardPage) dashboardPage.classList.remove("hidden");
  fetchEduFunnelData();
}

function createSupabaseClient() {
  if (!window.supabase || !window.supabase.createClient) {
    throw new Error("Supabase client belum dimuat.");
  }

  if (!supabaseClient) {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: {
        fetch: function (url, options = {}) {
          return fetch(url, {
            ...options,
            cache: "no-store"
          });
        }
      }
    });
  }

  return supabaseClient;
}

function createSupabaseDataClient() {
  // Gunakan client yang sama dengan proses login
  // agar access token pengguna ikut digunakan saat mengambil data.
  return createSupabaseClient();
}


function setButtonLoading(button, isLoading, loadingText) {
  if (!button) return;

  if (isLoading) {
    button.dataset.defaultText = button.textContent;
    button.textContent = loadingText;
    button.disabled = true;
    return;
  }

  button.textContent = button.dataset.defaultText || button.textContent;
  button.disabled = false;
}

async function getCurrentSupabaseUser() {
  const client = createSupabaseClient();
  const { data, error } = await client.auth.getUser();

  if (error) return null;

  return data.user || null;
}

/* ================= ADMIN ACCESS CONTROL ================= */
async function getActiveAdminProfile(userId) {
  const client = createSupabaseClient();
  const { data, error } = await client
    .from("ppdb_admins")
    .select("user_id, role, is_active")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error("Gagal memeriksa hak akses Admin PPDB:", error);
    throw error;
  }

  if (!data || data.is_active !== true || !["super_admin", "admin_ppdb"].includes(data.role)) {
    return null;
  }
  return data;
}

async function enterAdminDashboard(user) {
  const client = createSupabaseClient();
  try {
    const currentUser = user || await getCurrentSupabaseUser();
    if (!currentUser) {
      showLoginPage();
      return false;
    }

    const adminProfile = await getActiveAdminProfile(currentUser.id);
    if (!adminProfile) {
      await client.auth.signOut();
      showLoginPage();
      alert("Akses ditolak. Akun ini belum terdaftar sebagai Admin PPDB aktif.");
      return false;
    }

    window.currentPPDBAdmin = {
      id: currentUser.id,
      email: currentUser.email,
      role: adminProfile.role
    };
    showDashboardPage();
    return true;
  } catch (error) {
    console.error("Pemeriksaan akses Admin PPDB gagal:", error);
    await client.auth.signOut();
    showLoginPage();
    alert("Hak akses Admin tidak dapat diverifikasi. Periksa koneksi dan kebijakan akses Supabase.");
    return false;
  }
}

/* ================= PASSWORD RECOVERY ================= */
if (forgotPasswordButton) {
  forgotPasswordButton.addEventListener("click", async function () {
    const emailInput = document.getElementById("loginEmail");
    const email = emailInput ? emailInput.value.trim() : "";
    if (!email) {
      alert("Masukkan alamat email akun Admin terlebih dahulu.");
      if (emailInput) emailInput.focus();
      return;
    }

    try {
      setButtonLoading(forgotPasswordButton, true, "Mengirim tautan...");
      const client = createSupabaseClient();
      const redirectTo = `${window.location.origin}${window.location.pathname}`;
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) throw error;
      alert("Tautan pemulihan telah dikirim. Periksa email dan folder Spam.");
    } catch (error) {
      console.error("Gagal mengirim email pemulihan:", error);
      alert(error.message || "Tautan pemulihan gagal dikirim.");
    } finally {
      setButtonLoading(forgotPasswordButton, false);
    }
  });
}

if (resetPasswordForm) {
  resetPasswordForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    const password = document.getElementById("newPassword").value;
    const confirmation = document.getElementById("confirmNewPassword").value;
    const submitButton = resetPasswordForm.querySelector("button[type='submit']");

    if (password.length < 8) {
      alert("Kata sandi minimal 8 karakter.");
      return;
    }
    if (password !== confirmation) {
      alert("Konfirmasi kata sandi tidak sama.");
      return;
    }

    try {
      setButtonLoading(submitButton, true, "Menyimpan...");
      const client = createSupabaseClient();
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData.session) {
        throw new Error("Sesi pemulihan tidak ditemukan atau tautan sudah kedaluwarsa. Kirim ulang tautan pemulihan.");
      }

      const { error } = await client.auth.updateUser({ password });
      if (error) throw error;

      passwordRecoveryMode = false;
      resetPasswordForm.reset();
      window.history.replaceState({}, document.title, window.location.pathname);
      await client.auth.signOut();
      showLoginPage();
      alert("Kata sandi berhasil diperbarui. Silakan masuk menggunakan kata sandi baru.");
    } catch (error) {
      console.error("Gagal memperbarui kata sandi:", error);
      alert(error.message || "Kata sandi gagal diperbarui. Coba kirim ulang tautan pemulihan.");
    } finally {
      setButtonLoading(submitButton, false);
    }
  });
}

/* ================= AUTH ================= */
if (loginForm) {
  loginForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;
    const submitButton = loginForm.querySelector("button[type='submit']");

    try {
      setButtonLoading(submitButton, true, "Sedang masuk...");
      const client = createSupabaseClient();
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      loginForm.reset();
      await enterAdminDashboard(data.user);
    } catch (error) {
      console.error("Gagal login Supabase:", error);
      alert("Email atau kata sandi salah, akun belum diverifikasi, atau terjadi kendala saat login.");
    } finally {
      setButtonLoading(submitButton, false);
    }
  });
}

if (logoutButton) {
  logoutButton.addEventListener("click", async function () {
    try {
      const client = createSupabaseClient();
      await client.auth.signOut();
    } catch (error) {
      console.error("Gagal logout Supabase:", error);
    }
    window.currentPPDBAdmin = null;
    showLoginPage();
  });
}

/* ================= FETCH DATA ================= */
function getLocalEduFunnelData() {
  if (!window.eduFunnelData) return null;

  return JSON.parse(JSON.stringify(window.eduFunnelData));
}

function validateEduFunnelData(data) {
  return data && Array.isArray(data.sources);
}


/* =====================================================
   PPDB SUPABASE DATA MAPPING
   Menggantikan summary_metrics dan funnel_sources lama
===================================================== */

function normalizePPDBChannel(value) {
  const channel = String(value || "").toLowerCase().trim();

  if (channel.includes("google")) return "Google";
  if (channel.includes("instagram")) return "Instagram";
  if (channel.includes("facebook")) return "Facebook";
  if (channel.includes("tiktok")) return "TikTok";
  return null;
}

function calculatePPDBRate(numerator, denominator) {
  if (!denominator) return 0;
  return Number(((numerator / denominator) * 100).toFixed(2));
}

function mapSupabaseData(
  campaigns,
  visitors,
  leads,
  registrations,
  selections,
  reenrollments
) {
  const campaignRows = campaigns || [];
  const visitorRows = visitors || [];
  const leadRows = leads || [];
  const registrationRows = registrations || [];
  const selectionRows = selections || [];
  const reenrollmentRows = reenrollments || [];

  const leadByVisitor = new Map();
  const registrationByLead = new Map();
  const selectionByRegistration = new Map();
  const reenrollmentByRegistration = new Map();

  leadRows.forEach(row => {
    leadByVisitor.set(row.visitor_id, row);
  });

  registrationRows.forEach(row => {
    registrationByLead.set(row.lead_id, row);
  });

  selectionRows.forEach(row => {
    selectionByRegistration.set(row.registration_id, row);
  });

  reenrollmentRows.forEach(row => {
    reenrollmentByRegistration.set(row.registration_id, row);
  });

  const dailyGroups = new Map();

  visitorRows.forEach(visitor => {
    const channel = normalizePPDBChannel(visitor.acquisition_source);
    const date = String(visitor.visited_at).slice(0, 10);
    const groupKey = `${date}|${channel}`;

    if (!dailyGroups.has(groupKey)) {
      dailyGroups.set(groupKey, {
        date,
        channel,
        pengunjung: 0,
        daftar: 0,
        test: 0,
        daftar_ulang: 0,
        berkuliah: 0
      });
    }

    const group = dailyGroups.get(groupKey);
    group.pengunjung++;

    const lead = leadByVisitor.get(visitor.id);

    if (!lead) return;
    group.daftar++;

    const registration = registrationByLead.get(lead.id);

    if (!registration) return;
    group.test++;

    const selection = selectionByRegistration.get(registration.id);

    if (!selection) return;

    if (selection.selection_status !== "accepted") return;
    group.daftar_ulang++;

    const reenrollment = reenrollmentByRegistration.get(registration.id);

    if (reenrollment && reenrollment.reenrollment_status === "completed") {
      group.berkuliah++;
    }
  });

  const dailyTraffic = Array.from(dailyGroups.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  const channelNames = Object.keys(CHANNEL_TRAFFIC_KEYS);

  const sources = channelNames.map((channel, index) => {
    const rows = dailyTraffic.filter(row => row.channel === channel);

    const totals = rows.reduce((result, row) => {
      result.pengunjung += row.pengunjung;
      result.daftar += row.daftar;
      result.test += row.test;
      result.daftar_ulang += row.daftar_ulang;
      result.berkuliah += row.berkuliah;
      return result;
    }, {
      pengunjung: 0,
      daftar: 0,
      test: 0,
      daftar_ulang: 0,
      berkuliah: 0
    });

    const conversion = calculatePPDBRate(
      totals.berkuliah,
      totals.pengunjung
    );

    return {
      name: channel,
      ...totals,
      conversion_rate: conversion,
      drop_off: Number((100 - conversion).toFixed(2)),
      progression_rates: {},
      attrition_rates: {},
      ranking: index + 1,
      status: totals.pengunjung === 0
        ? "No Data"
        : conversion >= 5 ? "Stable" : "Alert"
    };
  });

  const summary = sources.reduce((result, source) => {
    result.total_pengunjung += source.pengunjung;
    result.total_daftar += source.daftar;
    result.total_test += source.test;
    result.total_daftar_ulang += source.daftar_ulang;
    result.total_berkuliah += source.berkuliah;
    return result;
  }, {
    total_pengunjung: 0,
    total_daftar: 0,
    total_test: 0,
    total_daftar_ulang: 0,
    total_berkuliah: 0
  });

  const monthlyGroups = new Map();

  dailyTraffic.forEach(row => {
    const monthKey = row.date.slice(0, 7);

    if (!monthlyGroups.has(monthKey)) {
      const monthDate = new Date(`${monthKey}-01T00:00:00`);

      const monthRow = {
        month: monthDate.toLocaleString("en-US", { month: "short" }),
        month_order: monthKey,
        daftar: 0,
        test: 0,
        daftar_ulang: 0,
        berkuliah: 0
      };

      channelNames.forEach(channel => {
        monthRow[CHANNEL_TRAFFIC_KEYS[channel]] = 0;
      });

      monthlyGroups.set(monthKey, monthRow);
    }

    const monthRow = monthlyGroups.get(monthKey);
    const trafficKey = CHANNEL_TRAFFIC_KEYS[row.channel];

    monthRow[trafficKey] += row.pengunjung;
    monthRow.daftar += row.daftar;
    monthRow.test += row.test;
    monthRow.daftar_ulang += row.daftar_ulang;
    monthRow.berkuliah += row.berkuliah;
  });

  const monthlyTraffic = Array.from(monthlyGroups.values())
    .sort((a, b) => a.month_order.localeCompare(b.month_order));

  const campaignMetrics = campaignRows.map(campaign => ({
    ...campaign,
    ctr: calculatePPDBRate(campaign.clicks, campaign.impressions),
    cost_per_click: campaign.clicks > 0
      ? Number((Number(campaign.budget) / campaign.clicks).toFixed(2))
      : 0
  }));

  return {
    metadata: {
      project_name: "PPDB Analytics SMP Negeri 5 Depok",
      period: String(new Date().getFullYear()),
      generated_by: "Supabase"
    },

    summary: {
      ...summary,
      total_impressions: campaignRows.reduce(
        (sum, row) => sum + Number(row.impressions || 0), 0
      ),
      total_clicks: campaignRows.reduce(
        (sum, row) => sum + Number(row.clicks || 0), 0
      ),
      total_leads: leadRows.length,
      total_registrations: registrationRows.length,
      total_accepted: selectionRows.filter(
        row => row.selection_status === "accepted"
      ).length,
      total_reenrollment_completed: reenrollmentRows.filter(
        row => row.reenrollment_status === "completed"
      ).length
    },

    funnel_stages: [
      "Website Visitors",
      "Leads",
      "Registrations",
      "Accepted",
      "Re-enrollment"
    ],

    funnel_data: [
      visitorRows.length,
      leadRows.length,
      registrationRows.length,
      selectionRows.filter(row => row.selection_status === "accepted").length,
      reenrollmentRows.filter(row => row.reenrollment_status === "completed").length
    ],

    metric_cards: [
      { title: "Website Visitors", value: visitorRows.length },
      { title: "Total Leads", value: leadRows.length },
      { title: "Registrations", value: registrationRows.length },
      {
        title: "Re-enrollment",
        value: reenrollmentRows.filter(
          row => row.reenrollment_status === "completed"
        ).length
      }
    ],

    sources,
    campaigns: campaignMetrics,
    daily_channel_traffic: dailyTraffic,
    monthly_channel_traffic: monthlyTraffic,

    ppdb_details: {
      total_rejected: selectionRows.filter(
        row => row.selection_status === "rejected"
      ).length,
      total_pending_selection: selectionRows.filter(
        row => row.selection_status === "pending"
      ).length,
      total_pending_reenrollment: reenrollmentRows.filter(
        row => row.reenrollment_status === "pending"
      ).length
    }
  };
}

/* =====================================================
   FETCH DATA FROM SIX PPDB TABLES
===================================================== */

async function fetchSupabaseData() {
  const client = createSupabaseDataClient();

  const queries = await Promise.all([
    client.from("campaigns")
      .select("id,campaign_name,platform,campaign_type,impressions,clicks,budget,start_date,end_date,status"),

    client.from("website_visitors")
      .select("id,visitor_code,campaign_id,acquisition_source,landing_page,device,visited_at"),

    client.from("leads")
      .select("id,visitor_id,lead_source,created_at"),

    client.from("registrations")
      .select("id,lead_id,registration_code,registration_date,registration_status,created_at"),

    client.from("selection_results")
      .select("id,registration_id,selection_status,announcement_date"),

    client.from("reenrollments")
      .select("id,registration_id,reenrollment_date,reenrollment_status"),

    // Penanda pendaftaran aktual dari formulir website.
    // Tabel ini hanya dipakai untuk mencocokkan lead_id, bukan menampilkan data sensitif.
    client.rpc("get_actual_ppdb_lead_ids")
  ]);

  const tableNames = [
    "campaigns",
    "website_visitors",
    "leads",
    "registrations",
    "selection_results",
    "reenrollments",
    "ppdb_application_details"
  ];

  queries.forEach((result, index) => {
    if (result.error) {
      console.error(
        `Gagal mengambil data tabel ${tableNames[index]}:`,
        result.error
      );

      throw new Error(
        `Supabase gagal membaca tabel ${tableNames[index]}: ${result.error.message}`
      );
    }
  });

  const [
    campaignResult,
    visitorResult,
    leadResult,
    registrationResult,
    selectionResult,
    reenrollmentResult,
    applicationDetailResult
  ] = queries;

  const actualLeadIds = new Set(
    (applicationDetailResult.data || []).map(row => row.lead_id)
  );

  actualRegistrationRows = (registrationResult.data || [])
    .filter(row => actualLeadIds.has(row.lead_id))
    .map(row => ({
      registration_code: row.registration_code,
      registration_date: row.registration_date || row.created_at,
      registration_status: row.registration_status || "registered"
    }))
    .sort((a, b) => String(b.registration_date).localeCompare(String(a.registration_date)));

  const mappedData = mapSupabaseData(
    campaignResult.data || [],
    visitorResult.data || [],
    leadResult.data || [],
    registrationResult.data || [],
    selectionResult.data || [],
    reenrollmentResult.data || []
  );

  activeDataSource = "SUPABASE";
  dailyAggregationCache = null;

  console.log("PPDB SUPABASE DATA:", mappedData);

  return mappedData;
}


async function fetchJsonFallbackData() {
  if (window.location.protocol !== "file:") {
    const response = await fetch("data_funnel.json");

    if (response.ok) {
      return response.json();
    }
  }

  const localData = getLocalEduFunnelData();

  if (validateEduFunnelData(localData)) {
    return localData;
  }

  throw new Error("Fallback data_funnel tidak tersedia.");
}

async function fetchEduFunnelData() {
  try {
    app.innerHTML = `
      <section class="loading-state">
        <h2>Loading data...</h2>
        <p>Sedang mengambil data dashboard dari Supabase.</p>
      </section>
    `;

    appData = await fetchSupabaseData();
    activeDataSource = "SUPABASE";
    console.info("EduFunnel data source: SUPABASE");

    setupNavigation();
    setupFilters();

    renderPage("overview");
  } catch (error) {
    activeDataSource = "supabase-error";
    console.error(
      "SUPABASE FETCH FAILED: dashboard tidak menerima data terbaru dari Supabase.",
      error
    );
    console.warn(
      "EduFunnel akan mencoba data_funnel.json sebagai fallback. Data fallback mungkin tidak sama dengan database."
    );

    try {
      app.innerHTML = `
        <section class="loading-state">
          <h2>Loading data...</h2>
          <p>Supabase belum tersedia. Menggunakan fallback data_funnel.json.</p>
        </section>
      `;

      const fallbackData = await fetchJsonFallbackData();

      if (!validateEduFunnelData(fallbackData)) {
        throw new Error("Format fallback data_funnel tidak valid.");
      }

      appData = fallbackData;
      activeDataSource = "json-fallback";
      console.warn("EduFunnel data source: JSON FALLBACK", fallbackData);
      setupNavigation();
      setupFilters();
      renderPage("overview");
      return;
    } catch (fallbackError) {
      console.error("Gagal mengambil fallback data:", fallbackError);
    }

    app.innerHTML = `
      <section class="empty-state">
        <h2>Data gagal dimuat</h2>
        <p>Query Supabase gagal dan fallback data_funnel tidak tersedia.</p>
      </section>
    `;
  }
}

/* ================= NAVIGATION ================= */
function setupNavigation() {
  const menuItems = document.querySelectorAll(".menu-item");

  menuItems.forEach(function (item) {
    item.onclick = function () {
      setActiveMenu(item.dataset.page);
      renderPage(item.dataset.page);
    };
  });
}

function setActiveMenu(page) {
  const menuItems = document.querySelectorAll(".menu-item");

  menuItems.forEach(function (item) {
    item.classList.remove("active");

    if (item.dataset.page === page) {
      item.classList.add("active");
    }
  });
}

/* ================= FILTER ================= */
function setupFilters() {
  if (channelFilter) {
    channelFilter.onchange = function () {
      currentChannel = channelFilter.value;
      renderPage(currentPage);
    };
  }

  if (dateFilter) {
    dateFilter.onchange = function () {
      currentDateRange = dateFilter.value;
      renderPage(currentPage);
    };
  }
}

/* ================= DATE RANGE DATA ================= */

function getMonthlyChannelTraffic() {
  if (!appData || !Array.isArray(appData.monthly_channel_traffic)) {
    return [];
  }

  return appData.monthly_channel_traffic;
}


function getLatestMonthlyTraffic() {
  const monthlyData = getMonthlyChannelTraffic();

  if (monthlyData.length === 0) {
    return null;
  }

  const hasMonthOrder = monthlyData.some(function (item) {
    return Number(item.month_order || 0) > 0;
  });

  if (!hasMonthOrder) {
    return monthlyData[monthlyData.length - 1];
  }

  return monthlyData.reduce(function (latest, item) {
    return Number(item.month_order || 0) > Number(latest.month_order || 0)
      ? item
      : latest;
  }, monthlyData[0]);
}

function getDailyChannelTraffic() {
  return Array.isArray(appData.daily_channel_traffic)
    ? appData.daily_channel_traffic
    : [];
}

function parseDailyTrafficDate(value) {
  if (!value) return null;

  const parsedDate = new Date(`${value}T00:00:00`);

  return Number.isNaN(parsedDate.getTime()) ? null : parsedDate;
}

function getAggregatedDailyData(range = currentDateRange, channel = currentChannel) {
  const dailyRows = getDailyChannelTraffic();
  const cacheKey = `${range}:${channel}`;

  if (
    dailyAggregationCache
    && dailyAggregationCache.key === cacheKey
    && dailyAggregationCache.rowsReference === dailyRows
  ) {
    return dailyAggregationCache.result;
  }

  if (dailyRows.length === 0) {
    console.warn(
      "Supabase: daily_channel_traffic kosong total. Menggunakan funnel_sources sebagai fallback."
    );

    const fallbackSources = (Array.isArray(appData.sources) ? appData.sources : [])
      .filter(function (source) {
        return channel === "all" || source.name === channel;
      })
      .map(function (source) {
        const visitors = Number(source.pengunjung || 0);
        const enrolled = Number(source.berkuliah || 0);
        const conversionRate = calculateConversionRate(visitors, enrolled);

        return {
          ...source,
          pengunjung: visitors,
          daftar: Number(source.daftar || 0),
          test: Number(source.test || 0),
          daftar_ulang: Number(source.daftar_ulang || 0),
          berkuliah: enrolled,
          conversion_rate: Number(formatConversionRate(conversionRate)),
          drop_off: visitors > 0 ? Number(formatConversionRate(100 - conversionRate)) : 0
        };
      });
    const fallbackSummary = fallbackSources.reduce(function (totals, source) {
      totals.total_pengunjung += Number(source.pengunjung || 0);
      totals.total_daftar += Number(source.daftar || 0);
      totals.total_test += Number(source.test || 0);
      totals.total_daftar_ulang += Number(source.daftar_ulang || 0);
      totals.total_berkuliah += Number(source.berkuliah || 0);

      return totals;
    }, {
      total_pengunjung: 0,
      total_daftar: 0,
      total_test: 0,
      total_daftar_ulang: 0,
      total_berkuliah: 0
    });
    const fallbackResult = {
      range: range,
      channel: channel,
      latestDate: null,
      rows: [],
      sources: fallbackSources,
      summary: fallbackSummary,
      conversion_rate: calculateConversionRate(
        fallbackSummary.total_pengunjung,
        fallbackSummary.total_berkuliah
      ),
      source: "funnel_sources_fallback"
    };

    dailyAggregationCache = {
      key: cacheKey,
      rowsReference: dailyRows,
      result: fallbackResult
    };

    console.log("FINAL AGGREGATED DATA:", fallbackResult);

    return fallbackResult;
  }

  const datedRows = dailyRows
    .map(function (item) {
      return {
        item: item,
        parsedDate: parseDailyTrafficDate(item.date)
      };
    })
    .filter(function (entry) {
      return entry.parsedDate;
    });

  const latestDate = datedRows.length > 0
    ? datedRows.reduce(function (latest, entry) {
      return entry.parsedDate > latest ? entry.parsedDate : latest;
    }, datedRows[0].parsedDate)
    : null;
  let rangeRows = dailyRows;

  if (latestDate && range === "7") {
    const latestDates = [...new Set(
      datedRows.map(function (entry) {
        return entry.item.date;
      })
    )]
      .sort(function (dateA, dateB) {
        return parseDailyTrafficDate(dateB) - parseDailyTrafficDate(dateA);
      })
      .slice(0, 7);
    const latestDateSet = new Set(latestDates);

    rangeRows = datedRows
      .filter(function (entry) {
        return latestDateSet.has(entry.item.date);
      })
      .map(function (entry) {
        return entry.item;
      });
  }

  if (latestDate && range === "month") {
    rangeRows = datedRows
      .filter(function (entry) {
        return entry.parsedDate.getFullYear() === latestDate.getFullYear()
          && entry.parsedDate.getMonth() === latestDate.getMonth();
      })
      .map(function (entry) {
        return entry.item;
      });
  }

  if (latestDate && range === "year") {
    rangeRows = datedRows
      .filter(function (entry) {
        return entry.parsedDate.getFullYear() === latestDate.getFullYear();
      })
      .map(function (entry) {
        return entry.item;
      });
  }

  const filteredRows = channel === "all"
    ? rangeRows
    : rangeRows.filter(function (item) {
      return item.channel === channel;
    });
  const grouped = filteredRows.reduce(function (totals, item) {
    const channelName = item.channel;

    if (!totals[channelName]) {
      totals[channelName] = {
        pengunjung: 0,
        daftar: 0,
        test: 0,
        daftar_ulang: 0,
        berkuliah: 0
      };
    }

    totals[channelName].pengunjung += Number(item.pengunjung || 0);
    totals[channelName].daftar += Number(item.daftar || 0);
    totals[channelName].test += Number(item.test || 0);
    totals[channelName].daftar_ulang += Number(item.daftar_ulang || 0);
    totals[channelName].berkuliah += Number(item.berkuliah || 0);

    return totals;
  }, {});
  const selectedChannels = channel === "all"
    ? Object.keys(CHANNEL_TRAFFIC_KEYS)
    : [channel];
  const sources = selectedChannels.map(function (channelName, index) {
    const counts = grouped[channelName] || {
      pengunjung: 0,
      daftar: 0,
      test: 0,
      daftar_ulang: 0,
      berkuliah: 0
    };
    const visitors = Number(counts.pengunjung);
    const enrolled = Number(counts.berkuliah);
    const conversionRate = calculateConversionRate(visitors, enrolled);

    return {
      name: channelName,
      pengunjung: visitors,
      daftar: Number(counts.daftar),
      test: Number(counts.test),
      daftar_ulang: Number(counts.daftar_ulang),
      berkuliah: enrolled,
      conversion_rate: conversionRate.toFixed(2),
      drop_off: Number((100 - conversionRate).toFixed(2)),
      progression_rates: {},
      attrition_rates: {},
      ranking: index + 1,
      status: visitors === 0 ? "No Data" : conversionRate >= 5 ? "Stable" : "Alert"
    };
  });
  const summary = sources.reduce(function (totals, source) {
    totals.total_pengunjung += Number(source.pengunjung);
    totals.total_daftar += Number(source.daftar);
    totals.total_test += Number(source.test);
    totals.total_daftar_ulang += Number(source.daftar_ulang);
    totals.total_berkuliah += Number(source.berkuliah);

    return totals;
  }, {
    total_pengunjung: 0,
    total_daftar: 0,
    total_test: 0,
    total_daftar_ulang: 0,
    total_berkuliah: 0
  });
  const result = {
    range: range,
    channel: channel,
    latestDate: latestDate ? latestDate.toISOString().slice(0, 10) : null,
    rows: filteredRows,
    sources: sources,
    summary: summary,
    conversion_rate: calculateConversionRate(
      summary.total_pengunjung,
      summary.total_berkuliah
    ),
    source: "daily_channel_traffic"
  };

  dailyAggregationCache = {
    key: cacheKey,
    rowsReference: dailyRows,
    result: result
  };

  console.log("FINAL AGGREGATED DATA:", result);

  return result;
}


function getChartDataByDateRange() {
  const monthlyData = getMonthlyChannelTraffic();
  const latestMonth = getLatestMonthlyTraffic();

  const dailySources = getAggregatedDailyData(
    currentDateRange,
    "all"
  ).sources;

  const dailyVisitors = {};

  dailySources.forEach(source => {
    dailyVisitors[normalizePPDBChannel(source.name)] =
      Number(source.pengunjung || 0);
  });

  const dailyChartData = [{
    month: "Last 7 Days",
    google: dailyVisitors.Google || 0,
    instagram: dailyVisitors.Instagram || 0,
    facebook: dailyVisitors.Facebook || 0,
    tiktok: dailyVisitors.TikTok || 0,
  }];

  if (currentDateRange === "7") {
    return dailyChartData;
  }

  if (currentDateRange === "month" || currentDateRange === "30") {
    return latestMonth ? [latestMonth] : dailyChartData;
  }

  if (currentDateRange === "year") {
    return monthlyData;
  }

  return [];
}



function getAggregatedYearlyData(channel = currentChannel) {
  const dailyRows = getDailyChannelTraffic();

  if (dailyRows.length === 0) {
    return {
      range: "year",
      channel,
      sources: [],
      summary: {
        total_pengunjung: 0,
        total_daftar: 0,
        total_test: 0,
        total_daftar_ulang: 0,
        total_berkuliah: 0
      },
      conversion_rate: 0,
      source: "yearly_ppdb_data"
    };
  }

  // Cari tanggal terbaru untuk menentukan tahun aktif
  const latestDate = dailyRows
    .map(row => row.date)
    .filter(Boolean)
    .sort()
    .at(-1);

  const latestYear = latestDate.slice(0, 4);

  // Ambil seluruh data pada tahun terbaru
  const yearlyRows = dailyRows.filter(row =>
    row.date && row.date.slice(0, 4) === latestYear
  );

  const grouped = {};

  yearlyRows.forEach(row => {
    const channelName = normalizePPDBChannel(row.channel);

    if (channel !== "all" && channelName !== channel) return;

    if (!grouped[channelName]) {
      grouped[channelName] = {
        pengunjung: 0,
        daftar: 0,
        test: 0,
        daftar_ulang: 0,
        berkuliah: 0
      };
    }

    grouped[channelName].pengunjung += Number(row.pengunjung || 0);
    grouped[channelName].daftar += Number(row.daftar || 0);
    grouped[channelName].test += Number(row.test || 0);
    grouped[channelName].daftar_ulang += Number(row.daftar_ulang || 0);
    grouped[channelName].berkuliah += Number(row.berkuliah || 0);
  });

  const selectedChannels = channel === "all"
    ? Object.keys(CHANNEL_TRAFFIC_KEYS)
    : [channel];

  const yearlySources = selectedChannels.map((channelName, index) => {
    const counts = grouped[channelName] || {
      pengunjung: 0,
      daftar: 0,
      test: 0,
      daftar_ulang: 0,
      berkuliah: 0
    };

    const conversionRate = calculateConversionRate(
      counts.pengunjung,
      counts.berkuliah
    );

    return {
      name: channelName,
      ...counts,
      conversion_rate: Number(formatConversionRate(conversionRate)),
      drop_off: counts.pengunjung > 0
        ? Number(formatConversionRate(100 - conversionRate))
        : 0,
      progression_rates: {},
      attrition_rates: {},
      ranking: index + 1,
      status: counts.pengunjung === 0
        ? "No Data"
        : conversionRate >= 5 ? "Stable" : "Alert"
    };
  });

  const summary = yearlySources.reduce((totals, source) => {
    totals.total_pengunjung += source.pengunjung;
    totals.total_daftar += source.daftar;
    totals.total_test += source.test;
    totals.total_daftar_ulang += source.daftar_ulang;
    totals.total_berkuliah += source.berkuliah;
    return totals;
  }, {
    total_pengunjung: 0,
    total_daftar: 0,
    total_test: 0,
    total_daftar_ulang: 0,
    total_berkuliah: 0
  });

  return {
    range: "year",
    channel,
    sources: yearlySources,
    summary,
    conversion_rate: Number(formatConversionRate(
      calculateConversionRate(
        summary.total_pengunjung,
        summary.total_berkuliah
      )
    )),
    source: "yearly_ppdb_data",
    latestYear
  };
}


function getMonthlyChannelStageValue(monthRow, trafficKey, stage) {
  const candidateKeys = [
    `${trafficKey}_${stage}`,
    `${stage}_${trafficKey}`
  ];
  const matchingKey = candidateKeys.find(function (key) {
    return Object.prototype.hasOwnProperty.call(monthRow, key);
  });

  return matchingKey ? Number(monthRow[matchingKey] || 0) : null;
}


function getAggregatedMonthlyData(channel = currentChannel) {
  const dailyRows = getDailyChannelTraffic();

  if (dailyRows.length === 0) {
    return {
      range: "month",
      channel,
      sources: [],
      summary: {
        total_pengunjung: 0,
        total_daftar: 0,
        total_test: 0,
        total_daftar_ulang: 0,
        total_berkuliah: 0
      },
      conversion_rate: 0,
      source: "monthly_ppdb_data"
    };
  }

  // Tentukan bulan terbaru berdasarkan data pengunjung
  const latestDate = dailyRows
    .map(row => row.date)
    .filter(Boolean)
    .sort()
    .at(-1);

  const latestMonth = latestDate.slice(0, 7);

  // Ambil data pada bulan terbaru
  const monthlyRows = dailyRows.filter(row =>
    row.date && row.date.slice(0, 7) === latestMonth
  );

  // Kelompokkan berdasarkan channel
  const grouped = {};

  monthlyRows.forEach(row => {
    const channelName = normalizePPDBChannel(row.channel);

    if (channel !== "all" && channelName !== channel) return;

    if (!grouped[channelName]) {
      grouped[channelName] = {
        pengunjung: 0,
        daftar: 0,
        test: 0,
        daftar_ulang: 0,
        berkuliah: 0
      };
    }

    grouped[channelName].pengunjung += Number(row.pengunjung || 0);
    grouped[channelName].daftar += Number(row.daftar || 0);
    grouped[channelName].test += Number(row.test || 0);
    grouped[channelName].daftar_ulang += Number(row.daftar_ulang || 0);
    grouped[channelName].berkuliah += Number(row.berkuliah || 0);
  });

  const selectedChannels = channel === "all"
    ? Object.keys(CHANNEL_TRAFFIC_KEYS)
    : [channel];

  const sources = selectedChannels.map((channelName, index) => {
    const counts = grouped[channelName] || {
      pengunjung: 0,
      daftar: 0,
      test: 0,
      daftar_ulang: 0,
      berkuliah: 0
    };

    const conversionRate = calculateConversionRate(
      counts.pengunjung,
      counts.berkuliah
    );

    return {
      name: channelName,
      ...counts,
      conversion_rate: Number(formatConversionRate(conversionRate)),
      drop_off: counts.pengunjung > 0
        ? Number(formatConversionRate(100 - conversionRate))
        : 0,
      progression_rates: {},
      attrition_rates: {},
      ranking: index + 1,
      status: counts.pengunjung === 0
        ? "No Data"
        : conversionRate >= 5 ? "Stable" : "Alert"
    };
  });

  const summary = sources.reduce((totals, source) => {
    totals.total_pengunjung += source.pengunjung;
    totals.total_daftar += source.daftar;
    totals.total_test += source.test;
    totals.total_daftar_ulang += source.daftar_ulang;
    totals.total_berkuliah += source.berkuliah;
    return totals;
  }, {
    total_pengunjung: 0,
    total_daftar: 0,
    total_test: 0,
    total_daftar_ulang: 0,
    total_berkuliah: 0
  });

  return {
    range: "month",
    channel,
    sources,
    summary,
    conversion_rate: calculateConversionRate(
      summary.total_pengunjung,
      summary.total_berkuliah
    ),
    source: "monthly_ppdb_data",
    latestMonth
  };
}


function validateFunnelOrder(label, metrics) {
  const values = [
    Number(metrics.pengunjung ?? metrics.total_pengunjung ?? 0),
    Number(metrics.daftar ?? metrics.total_daftar ?? 0),
    Number(metrics.test ?? metrics.total_test ?? 0),
    Number(metrics.daftar_ulang ?? metrics.total_daftar_ulang ?? 0),
    Number(metrics.berkuliah ?? metrics.total_berkuliah ?? 0)
  ];
  const isValid = values.every(function (value, index) {
    return index === 0 || values[index - 1] >= value;
  });

  if (!isValid) {
    console.warn(`Invalid funnel order for ${label}.`, {
      pengunjung: values[0],
      daftar: values[1],
      test: values[2],
      daftar_ulang: values[3],
      berkuliah: values[4]
    });
  }
}

function recalculateMetricsFromChannelRows(metrics) {
  const channelRows = (Array.isArray(metrics.sources) ? metrics.sources : []).map(function (source) {
    const visitors = Number(source.pengunjung || 0);
    const enrolled = Number(source.berkuliah || 0);
    const conversionRate = calculateConversionRate(visitors, enrolled);

    return {
      ...source,
      pengunjung: visitors,
      daftar: Number(source.daftar || 0),
      test: Number(source.test || 0),
      daftar_ulang: Number(source.daftar_ulang || 0),
      berkuliah: enrolled,
      conversion_rate: Number(formatConversionRate(conversionRate)),
      drop_off: visitors > 0 ? Number(formatConversionRate(100 - conversionRate)) : 0
    };
  });
  const totals = channelRows.reduce(function (result, row) {
    result.total_pengunjung += row.pengunjung;
    result.total_daftar += row.daftar;
    result.total_test += row.test;
    result.total_daftar_ulang += row.daftar_ulang;
    result.total_berkuliah += row.berkuliah;

    return result;
  }, {
    total_pengunjung: 0,
    total_daftar: 0,
    total_test: 0,
    total_daftar_ulang: 0,
    total_berkuliah: 0
  });

  totals.total_conversion_rate = calculateConversionRate(
    totals.total_pengunjung,
    totals.total_berkuliah
  );

  console.log("CHANNEL ROWS", channelRows);
  console.log("TOTAL RECALCULATED", totals);

  return {
    ...metrics,
    sources: channelRows,
    summary: totals,
    conversion_rate: totals.total_conversion_rate
  };
}

function getMetricsByRangeAndChannel(range = currentDateRange, channel = currentChannel) {
  let metrics;

  if (range === "month" || range === "30") {
    metrics = getAggregatedMonthlyData(channel);
  } else if (range === "year") {
    metrics = getAggregatedYearlyData(channel);
  } else {
    metrics = getAggregatedDailyData("7", channel);
  }

  metrics = recalculateMetricsFromChannelRows(metrics);

  metrics.sources.forEach(function (source) {
    validateFunnelOrder(`${metrics.source}:${source.name}`, source);
  });
  validateFunnelOrder(`${metrics.source}:summary`, metrics.summary);

  console.log("METRICS SOURCE", {
    range: range,
    channel: channel,
    sourceTable: metrics.source,
    metrics: metrics
  });

  return metrics;
}

/* ================= FILTERED DATA ================= */
function getFilteredSources() {
  return getMetricsByRangeAndChannel(currentDateRange, currentChannel).sources;
}

function getFilteredSummary() {
  return getMetricsByRangeAndChannel(currentDateRange, currentChannel).summary;
}

function getDateRangeLabel() {
  if (currentDateRange === "month" || currentDateRange === "30") return "This Month";
  if (currentDateRange === "year") return "This Year";
  return "Last 7 Days";
}


function getChannelTrafficTitle() {
  if (currentDateRange === "month" || currentDateRange === "30") {
    return "Jumlah Pengunjung Bulan Ini";
  }

  if (currentDateRange === "year") {
    return "Jumlah Pengunjung Setiap Bulan";
  }

  return "Jumlah Pengunjung 7 Hari Terakhir";
}


function formatAnimatedNumber(value, format, decimals) {
  if (format === "percent") {
    return `${Number(value).toFixed(decimals)}%`;
  }

  if (format === "decimal") {
    return Number(value).toFixed(decimals);
  }

  return Math.round(Number(value)).toLocaleString("id-ID");
}

function formatConversionRate(value) {
  const numericValue = Number(value);

  return Number.isFinite(numericValue) ? numericValue.toFixed(2) : "0.00";
}

function calculateConversionRate(visitors, enrolled) {
  const visitorCount = Number(visitors || 0);
  const enrolledCount = Number(enrolled || 0);

  return visitorCount === 0 ? 0 : (enrolledCount / visitorCount) * 100;
}

function animateNumber(element, targetValue, options = {}) {
  const duration = options.duration || 900;
  const format = options.format || "int";
  const decimals = Number(options.decimals || 0);
  const target = Number(targetValue);
  const startTime = performance.now();

  if (!Number.isFinite(target)) return;

  function updateFrame(now) {
    const elapsed = now - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const easedProgress = 1 - Math.pow(1 - progress, 4);
    const currentValue = target * easedProgress;

    element.textContent = formatAnimatedNumber(currentValue, format, decimals);

    if (progress < 1) {
      requestAnimationFrame(updateFrame);
    } else {
      element.textContent = formatAnimatedNumber(target, format, decimals);
    }
  }

  element.textContent = formatAnimatedNumber(0, format, decimals);
  requestAnimationFrame(updateFrame);
}

function animateCountUps() {
  document.querySelectorAll("[data-count-up]").forEach(function (element) {
    animateNumber(element, element.dataset.value, {
      format: element.dataset.format || "int",
      decimals: element.dataset.decimals || 0,
      duration: 900
    });
  });
}

function animateProgressBars() {
  document.querySelectorAll(".bar-fill[data-width]").forEach(function (bar) {
    bar.style.width = "0%";

    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        bar.style.width = `${bar.dataset.width}%`;
      });
    });
  });
}

function runDashboardAnimations() {
  animateCountUps();
  animateProgressBars();
}

function getReportExportMarkup() {
  return `
    <div class="report-export">
      <button class="auth-button report-btn" type="button" data-report-toggle>
        Generate Detailed Report
      </button>

      <div class="export-menu" hidden>
        <button type="button" data-export-type="pdf">Download PDF</button>
        <button type="button" data-export-type="csv">Download Excel/CSV</button>
        <button type="button" data-export-type="json">Download JSON</button>
      </div>
    </div>
  `;
}

function renderEmptyState() {
  app.innerHTML = `
    <section class="empty-state">
      <h2>Data tidak ditemukan</h2>
      <p>Coba ubah filter channel, rentang tanggal, atau keyword pencarian.</p>
    </section>
  `;
}

/* ================= PAGE RENDER ================= */
function renderPage(page) {
  currentPage = page;

  if (monthlyChart) {
    monthlyChart.destroy();
    monthlyChart = null;
  }

  if (page === "overview") renderOverview();
  if (page === "channel") renderChannelAnalysis();
  if (page === "funnel") renderFunnelDepth();
  if (page === "table") renderDataTable();

  runDashboardAnimations();
  setupReportExport();
}

/* ================= HELPERS ================= */
function getTotalConversionRate(metrics = getMetricsByRangeAndChannel(
  currentDateRange,
  currentChannel
)) {

  return formatConversionRate(metrics.conversion_rate);
}

function getSummaryStages(summary = getFilteredSummary()) {
  return [
    {
      label: "Pengunjung",
      count: Number(summary.total_pengunjung || 0)
    },
    {
      label: "Calon Pendaftar",
      count: Number(summary.total_daftar || 0)
    },
    {
      label: "Pendaftar",
      count: Number(summary.total_test || 0)
    },
    {
      label: "Diterima",
      count: Number(summary.total_daftar_ulang || 0)
    },
    {
      label: "Daftar Ulang",
      count: Number(summary.total_berkuliah || 0)
    }
  ];
}

function getHighestDrop(stages) {
  let highestDrop = {
    label: "-",
    value: 0,
    percent: 0
  };

  for (let i = 1; i < stages.length; i++) {
    const previous = stages[i - 1];
    const current = stages[i];

    if (previous.count === 0) continue;

    const dropValue = previous.count - current.count;
    const dropPercent = (dropValue / previous.count) * 100;

    if (dropValue > highestDrop.value) {
      highestDrop = {
        label: `${previous.label} ke ${current.label}`,
        value: dropValue,
        percent: dropPercent
      };
    }
  }

  return highestDrop;
}

/* ================= OVERVIEW ================= */

/* ================= RINGKASAN ================= */
function renderOverview() {
  const metrics = getMetricsByRangeAndChannel(
    currentDateRange,
    currentChannel
  );

  const filteredSources = metrics.sources;

  if (filteredSources.length === 0) {
    renderEmptyState();
    return;
  }

  const summary = metrics.summary;
  const stages = getSummaryStages(summary);
  const highestDrop = getHighestDrop(stages);

  const bestSource = [...filteredSources].sort(function (a, b) {
    return Number(b.conversion_rate) - Number(a.conversion_rate);
  })[0];

  app.innerHTML = `
    <section class="page-title">
      <p>RINGKASAN PENERIMAAN PESERTA DIDIK BARU</p>
      <h1>Ringkasan PPDB</h1>
      <span>
        Pantau perkembangan ${getDateRangeLabel().toLowerCase()}
        dan evaluasi keberhasilan setiap tahapan penerimaan peserta didik baru.
      </span>
    </section>

    <section class="summary">
      <div class="summary-card">
        <h3>Total Pengunjung</h3>
        <p data-count-up data-value="${summary.total_pengunjung}">
          ${summary.total_pengunjung.toLocaleString("id-ID")}
        </p>
      </div>

      <div class="summary-card">
        <h3>Calon Pendaftar</h3>
        <p data-count-up data-value="${summary.total_daftar}">
          ${summary.total_daftar.toLocaleString("id-ID")}
        </p>
      </div>

      <div class="summary-card">
        <h3>Tingkat Konversi</h3>
        <p
          data-count-up
          data-value="${getTotalConversionRate(metrics)}"
          data-format="percent"
          data-decimals="2"
        >
          ${getTotalConversionRate(metrics)}%
        </p>
      </div>
    </section>

    <section class="dashboard-grid">
      <div class="card">
        <div class="section-header">
          <div>
            <h2>Tahapan Pendaftaran</h2>
            <span>Alur dari pengunjung hingga daftar ulang</span>
          </div>
        </div>

        <div id="overviewFunnel"></div>
      </div>

      <aside class="card insight-card">
        <h2>Temuan Utama</h2>

        <div
          class="insight-value"
          data-count-up
          data-value="${highestDrop.percent.toFixed(1)}"
          data-format="percent"
          data-decimals="1"
        >
          ${highestDrop.percent.toFixed(1)}%
        </div>

        <p>
          Penurunan terbesar terjadi pada tahapan
          <strong>${highestDrop.label}</strong>.
          Jumlah calon peserta yang tidak melanjutkan ke tahap berikutnya:
          <span
            data-count-up
            data-value="${highestDrop.value}"
          >
            ${highestDrop.value.toLocaleString("id-ID")}
          </span>.
        </p>

        <hr />

        <p>
          Sumber pengunjung dengan tingkat konversi tertinggi:
          <strong>${bestSource.name}</strong>,
          dengan tingkat konversi
          ${formatConversionRate(bestSource.conversion_rate)}%.
        </p>

        ${getReportExportMarkup()}
      </aside>
    </section>
  `;

  renderFunnelBars("overviewFunnel", stages);
}


/* ================= CHANNEL ANALYSIS ================= */

/* ================= ANALISIS SUMBER PENGUNJUNG ================= */
function renderChannelAnalysis() {
  const metrics = getMetricsByRangeAndChannel(currentDateRange, currentChannel);
  const s = metrics.summary;
  const rows = metrics.sources.map(source => `
    <tr>
      <td>${escapeHTML(source.name)}</td>
      <td>${Number(source.pengunjung || 0).toLocaleString("id-ID")}</td>
    </tr>
  `).join("");
  const totalVisitors = metrics.sources.reduce((sum, row) => sum + Number(row.pengunjung || 0), 0);
  const stages = [
    ["Total Pengunjung", s.total_pengunjung, "Pengunjung website"],
    ["Pendaftar", s.total_pendaftar, "Data pendaftaran masuk"],
    ["Diterima", s.total_diterima, "Hasil seleksi diterima"],
    ["Ditolak", s.total_rejected, "Hasil seleksi ditolak"],
    ["Daftar Ulang", s.total_daftar_ulang, "Pendaftaran ulang selesai"]
  ];
  app.innerHTML = `
    <section class="page-title">
      <p>SUMBER PENGUNJUNG WEBSITE</p>
      <h1>Analisis Sumber</h1>
      <span>Analisis kanal pengunjung dan ringkasan tahapan penerimaan PPDB pada ${getDateRangeLabel().toLowerCase()}.</span>
    </section>
    <section class="summary ppdb-source-kpis">
      ${stages.map(([label, value, note], index) => `
        <article class="summary-card source-stage-card source-stage-${index + 1}">
          <h3>${label}</h3>
          <p data-count-up data-value="${Number(value || 0)}">${Number(value || 0).toLocaleString("id-ID")}</p>
          <small>${note}</small>
        </article>
      `).join("")}
    </section>
    <section class="card source-channel-card">
      <div class="section-header"><div><h2>Pengunjung Berdasarkan Kanal</h2><span>Jumlah pengunjung yang tercatat pada setiap kanal sumber.</span></div></div>
      <div class="table-scroll"><table class="data-table">
        <thead><tr><th>Kanal</th><th>Jumlah Pengunjung</th></tr></thead>
        <tbody>${rows}<tr class="total-row"><td>TOTAL PENGUNJUNG</td><td>${totalVisitors.toLocaleString("id-ID")}</td></tr></tbody>
      </table></div>
      <p class="ppdb-data-note">Catatan: data pendaftar, diterima, ditolak, dan daftar ulang di atas merupakan ringkasan seluruh PPDB sesuai filter periode. Data tersebut tidak dibagi per kanal karena sumber kanal pada data pendaftaran tidak dipastikan.</p>
    </section>`;
}

function renderDataTable() {
  const metrics = getMetricsByRangeAndChannel(
    currentDateRange,
    currentChannel
  );

  const filteredSources = metrics.sources;

  if (filteredSources.length === 0) {
    renderEmptyState();
    return;
  }

  const summary = metrics.summary;

  const rows = filteredSources.map(function (source) {
    return `
      <tr>
        <td>${source.name}</td>
        <td>${Number(source.pengunjung || 0).toLocaleString("id-ID")}</td>
        <td>${Number(source.daftar || 0).toLocaleString("id-ID")}</td>
        <td>${Number(source.diterima || 0).toLocaleString("id-ID")}</td>
        <td>${Number(source.daftar_ulang || 0).toLocaleString("id-ID")}</td>
        <td>${formatConversionRate(source.conversion_rate)}%</td>
        <td>${source.status}</td>
      </tr>
    `;
  }).join("");

  app.innerHTML = `
    <section class="page-title">
      <p>DATA ANALITIK PPDB</p>
      <h1>Tabel Data PPDB</h1>
      <span>
        Data penerimaan peserta didik baru berdasarkan
        sumber pengunjung dan tahapan pendaftaran.
      </span>
    </section>

    <section class="summary">
      <div class="summary-card">
        <h3>Total Pengunjung</h3>
        <p>${Number(summary.total_pengunjung || 0).toLocaleString("id-ID")}</p>
      </div>

      <div class="summary-card">
        <h3>Total Pendaftar</h3>
        <p>${Number(summary.total_test || 0).toLocaleString("id-ID")}</p>
      </div>

      <div class="summary-card">
        <h3>Tingkat Konversi</h3>
        <p>${getTotalConversionRate(metrics)}%</p>
      </div>
    </section>

    <section class="card">
      <table class="data-table">
        <thead>
          <tr>
            <th>Sumber Pengunjung</th>
            <th>Pengunjung</th>
            <th>Pendaftar</th>
            <th>Diterima</th>
            <th>Daftar Ulang</th>
            <th>Tingkat Konversi</th>
            <th>Keterangan</th>
          </tr>
        </thead>

        <tbody>
          ${rows}

          <tr class="total-row">
            <td>TOTAL</td>
            <td>${Number(summary.total_pengunjung || 0).toLocaleString("id-ID")}</td>
            <td>${Number(summary.total_pendaftar || 0).toLocaleString("id-ID")}</td>
            <td>${Number(summary.total_diterima || 0).toLocaleString("id-ID")}</td>
            <td>${Number(summary.total_daftar_ulang || 0).toLocaleString("id-ID")}</td>
            <td>${getTotalConversionRate(metrics)}%</td>
            <td>Keseluruhan</td>
          </tr>
        </tbody>
      </table>
    </section>
  `;
}


/* ================= PENDAFTARAN AKTUAL ================= */
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function formatRegistrationDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric"
  });
}

function translateRegistrationStatus(value) {
  const statuses = {
    registered: "Terdaftar",
    pending: "Menunggu",
    verified: "Terverifikasi",
    rejected: "Ditolak",
    accepted: "Diterima"
  };
  return statuses[String(value || "").toLowerCase()] || value || "Terdaftar";
}


/* ================= FUNNEL BAR ================= */
function renderFunnelBars(containerId, stages) {
  const container = document.getElementById(containerId);
  const firstCount = stages[0].count;

  container.innerHTML = stages.map(function (stage, index) {
    const width = firstCount === 0 ? 0 : (stage.count / firstCount) * 100;

    let dropText = "";

    if (index > 0) {
      const previous = stages[index - 1];

      if (previous.count > 0) {
        const drop = previous.count - stage.count;
        const dropPercent = (drop / previous.count) * 100;

        dropText = `
          <div class="drop">
            ${dropPercent.toFixed(1)}% drop-off
          </div>
        `;
      }
    }

    return `
      <div class="funnel-stage">
        <div class="stage-label">
          <strong>${stage.label}</strong>
          <span data-count-up data-value="${stage.count}">${stage.count.toLocaleString("id-ID")}</span>
        </div>

        <div class="bar-bg">
          <div class="bar-fill" data-width="${width}" style="width: 0%"></div>
        </div>

        ${dropText}
      </div>
    `;
  }).join("");
}

/* ================= CHART ================= */
function getSmoothChartOptions() {
  return {
    responsive: true,
    animation: {
      duration: 1200,
      easing: "easeOutQuart"
    },
    transitions: {
      active: {
        animation: {
          duration: 400
        }
      },
      resize: {
        animation: {
          duration: 600
        }
      },
      show: {
        animations: {
          x: {
            from: 0,
            duration: 900,
            easing: "easeOutQuart"
          },
          y: {
            from: 0,
            duration: 900,
            easing: "easeOutQuart"
          }
        }
      },
      hide: {
        animation: {
          duration: 300
        }
      }
    },
    hover: {
      mode: "nearest",
      intersect: true,
      animationDuration: 250
    },
    plugins: {
      legend: {
        labels: {
          color: "#cbd5e1"
        }
      }
    },
    scales: {
      x: {
        ticks: { color: "#cbd5e1" },
        grid: { color: "rgba(255,255,255,0.06)" }
      },
      y: {
        beginAtZero: true,
        ticks: { color: "#cbd5e1" },
        grid: { color: "rgba(255,255,255,0.06)" }
      }
    }
  };
}

function renderMonthlyChart() {
  const chartElement = document.getElementById("monthlyChart");

  if (!chartElement) return;

  if (typeof Chart === "undefined") {
    const chartMessage = document.createElement("div");
    chartMessage.className = "empty-state";
    chartMessage.innerHTML = `
      <h2>Grafik belum tersedia</h2>
      <p>Chart.js gagal dimuat. Data channel tetap bisa dibaca.</p>
    `;

    chartElement.replaceWith(chartMessage);
    return;
  }

  const monthlyData = getChartDataByDateRange();

  const labels = monthlyData.map(item => item.month);

  const channelDatasets = [
    { key: "google", label: "Google" },
    { key: "instagram", label: "Instagram" },
    { key: "facebook", label: "Facebook" },
    { key: "tiktok", label: "TikTok" },
  ];

  const datasets = channelDatasets.map(channel => ({
    label: channel.label,
    data: monthlyData.map(item => Number(item[channel.key] || 0)),
    borderWidth: 1
  }));

  if (monthlyChart) {
    monthlyChart.destroy();
    monthlyChart = null;
  }

  monthlyChart = new Chart(chartElement.getContext("2d"), {
    type: "bar",
    data: {
      labels,
      datasets
    },
    options: getSmoothChartOptions()
  });
}

/* ================= DOWNLOAD REPORT ================= */
function getReportFileName(extension) {
  const period = getDateRangeLabel().toLowerCase().replace(/\s+/g, "-");
  const channel = (currentChannel === "all" ? "all-channels" : currentChannel)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  return `edufunnel-report-${period}-${channel}.${extension}`;
}


function getCurrentReportData() {
  if (!appData) {
    return null;
  }

  const summary = getFilteredSummary();
  const funnelData = getSummaryStages();
  const sources = getFilteredSources();
  const highestDrop = getHighestDrop(funnelData);

  const bestSource = sources.length > 0
    ? [...sources].sort(function (a, b) {
        return Number(b.conversion_rate) - Number(a.conversion_rate);
      })[0]
    : null;

  return {
    title: "Laporan Analitik PPDB",
    metadata: appData.metadata || {},
    selectedPeriod: getDateRangeLabel(),
    selectedChannel: currentChannel === "all"
      ? "Semua Sumber"
      : currentChannel,
    selectedPeriodValue: currentDateRange,
    summary: summary,
    funnelData: funnelData,
    sources: sources,
    chartData: getChartDataByDateRange(),
    highestDrop: highestDrop,
    bestSource: bestSource,
    generatedAt: new Date().toLocaleString("id-ID")
  };
}


function downloadBlob(content, filename, type) {
  const blob = new Blob([content], { type: type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  link.click();

  URL.revokeObjectURL(url);
}

function downloadJSONReport() {
  const reportData = getCurrentReportData();

  if (!reportData) {
    alert("Data belum siap.");
    return;
  }

  const jsonData = JSON.stringify(reportData, null, 2);
  downloadBlob(jsonData, getReportFileName("json"), "application/json");
}

function escapeCSVValue(value) {
  const text = String(value ?? "");

  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

function addCSVRow(rows, values) {
  rows.push(values.map(escapeCSVValue).join(","));
}


function downloadCSVReport() {
  const reportData = getCurrentReportData();

  if (!reportData) {
    alert("Data belum siap.");
    return;
  }

  const rows = [];

  addCSVRow(rows, ["LAPORAN ANALITIK PPDB"]);
  addCSVRow(rows, ["Waktu Pembuatan", reportData.generatedAt]);
  addCSVRow(rows, ["Periode", reportData.selectedPeriod]);
  addCSVRow(rows, ["Sumber Pengunjung", reportData.selectedChannel]);
  rows.push("");

  addCSVRow(rows, ["RINGKASAN"]);
  addCSVRow(rows, ["Indikator", "Jumlah"]);
  addCSVRow(rows, ["Total Pengunjung", reportData.summary.total_pengunjung]);
  addCSVRow(rows, ["Calon Pendaftar", reportData.summary.total_daftar]);
  addCSVRow(rows, ["Pendaftar", reportData.summary.total_test]);
  addCSVRow(rows, ["Peserta Didik Diterima", reportData.summary.total_daftar_ulang]);
  addCSVRow(rows, ["Daftar Ulang", reportData.summary.total_berkuliah]);
  addCSVRow(rows, ["Tingkat Konversi", `${getTotalConversionRate()}%`]);
  rows.push("");

  addCSVRow(rows, ["TAHAPAN PPDB"]);
  addCSVRow(rows, ["Tahapan", "Jumlah"]);
  reportData.funnelData.forEach(function (stage) {
    addCSVRow(rows, [stage.label, stage.count]);
  });
  rows.push("");

  addCSVRow(rows, ["DATA BERDASARKAN SUMBER PENGUNJUNG"]);
  addCSVRow(rows, [
    "Sumber Pengunjung",
    "Pengunjung",
    "Calon Pendaftar",
    "Pendaftar",
    "Peserta Didik Diterima",
    "Daftar Ulang",
    "Tingkat Konversi",
    "Keterangan"
  ]);

  reportData.sources.forEach(function (source) {
    addCSVRow(rows, [
      source.name,
      source.pengunjung,
      source.daftar,
      source.test,
      source.daftar_ulang,
      source.berkuliah,
      `${formatConversionRate(source.conversion_rate)}%`,
      source.status
    ]);
  });

  downloadBlob(
    "\uFEFF" + rows.join("\n"),
    getReportFileName("csv").replace("edufunnel-report", "laporan-analitik-ppdb"),
    "text/csv;charset=utf-8"
  );
}


function addPDFLine(doc, label, value, x, y) {
  doc.text(`${label}: ${value}`, x, y);
}


function downloadPDFReport() {
  const reportData = getCurrentReportData();

  if (!reportData) {
    alert("Data belum siap.");
    return;
  }

  if (!window.jspdf || !window.jspdf.jsPDF) {
    alert("Fitur PDF belum siap. Silakan muat ulang halaman.");
    return;
  }

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4"
  });

  const left = 14;
  let y = 18;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("Laporan Analitik PPDB", left, y);

  y += 10;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);

  addPDFLine(doc, "Waktu Pembuatan", reportData.generatedAt, left, y);
  y += 6;
  addPDFLine(doc, "Periode", reportData.selectedPeriod, left, y);
  y += 6;
  addPDFLine(doc, "Sumber Pengunjung", reportData.selectedChannel, left, y);

  y += 12;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Ringkasan Data", left, y);

  y += 8;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);

  addPDFLine(
    doc,
    "Total Pengunjung",
    reportData.summary.total_pengunjung.toLocaleString("id-ID"),
    left,
    y
  );

  y += 6;
  addPDFLine(
    doc,
    "Calon Pendaftar",
    reportData.summary.total_daftar.toLocaleString("id-ID"),
    left,
    y
  );

  y += 6;
  addPDFLine(
    doc,
    "Tingkat Konversi",
    `${getTotalConversionRate()}%`,
    left,
    y
  );

  y += 12;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Tahapan PPDB", left, y);

  y += 8;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);

  reportData.funnelData.forEach(function (stage) {
    addPDFLine(
      doc,
      stage.label,
      stage.count.toLocaleString("id-ID"),
      left,
      y
    );
    y += 6;
  });

  y += 6;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Temuan Utama", left, y);

  y += 8;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);

  addPDFLine(
    doc,
    "Penurunan Terbesar",
    `${reportData.highestDrop.percent.toFixed(1)}% (${reportData.highestDrop.label})`,
    left,
    y
  );

  y += 6;
  addPDFLine(
    doc,
    "Jumlah Penurunan",
    reportData.highestDrop.value.toLocaleString("id-ID"),
    left,
    y
  );

  y += 6;
  addPDFLine(
    doc,
    "Sumber Terbaik",
    reportData.bestSource
      ? `${reportData.bestSource.name} (${formatConversionRate(reportData.bestSource.conversion_rate)}%)`
      : "-",
    left,
    y
  );

  if (monthlyChart) {
    try {
      const chartImage = monthlyChart.toBase64Image();

      y += 12;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.text("Grafik Perkembangan Pengunjung", left, y);

      y += 5;
      doc.addImage(chartImage, "PNG", left, y, 180, 80);
    } catch (error) {
      console.warn("Grafik tidak dapat ditambahkan ke PDF:", error);
    }
  }

  doc.save(
    getReportFileName("pdf").replace(
      "edufunnel-report",
      "laporan-analitik-ppdb"
    )
  );
}

function setupReportExport() {
  document.querySelectorAll("[data-report-toggle]").forEach(function (toggle) {
    toggle.onclick = function () {
      const exportMenu = toggle.closest(".report-export").querySelector(".export-menu");
      exportMenu.hidden = !exportMenu.hidden;
    };
  });

  document.querySelectorAll("[data-export-type]").forEach(function (button) {
    button.onclick = function () {
      const exportMenu = button.closest(".export-menu");
      const exportType = button.dataset.exportType;

      exportMenu.hidden = true;

      if (exportType === "pdf") downloadPDFReport();
      if (exportType === "csv") downloadCSVReport();
      if (exportType === "json") downloadJSONReport();
    };
  });
}

function downloadReport() {
  downloadJSONReport();
}

/* ================= INIT ================= */
window.addEventListener("load", async function () {
  try {
    const client = createSupabaseClient();

    // Supabase emits PASSWORD_RECOVERY after a valid recovery link is opened.
    client.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        showResetPasswordPage();
      }
    });

    // Supabase PKCE recovery links commonly return as ?code=... rather than
    // retaining type=recovery in the URL. Also support the implicit-flow
    // format that returns access_token and type=recovery in the URL hash.
    const queryParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const recoveryUrl =
      queryParams.get("type") === "recovery" ||
      hashParams.get("type") === "recovery" ||
      queryParams.has("code") ||
      (hashParams.has("access_token") && hashParams.get("type") === "recovery");

    if (recoveryUrl) {
      showResetPasswordPage();

      // getSession waits for Supabase client initialization, including PKCE
      // code exchange. The reset form is shown only for the recovery callback.
      const { data, error } = await client.auth.getSession();
      if (error || !data.session) {
        console.error("Sesi pemulihan tidak ditemukan:", error);
        const resetHeading = resetPasswordPage?.querySelector("h1");
        const resetDescription = resetPasswordPage?.querySelector("p");
        if (resetHeading) resetHeading.textContent = "Tautan Pemulihan Tidak Valid";
        if (resetDescription) resetDescription.textContent = "Tautan mungkin sudah kedaluwarsa atau sudah digunakan. Kembali ke login dan minta satu tautan pemulihan baru.";
        if (resetPasswordForm) resetPasswordForm.classList.add("hidden");
      }
      return;
    }

    const user = await getCurrentSupabaseUser();
    if (user) {
      await enterAdminDashboard(user);
      return;
    }
  } catch (error) {
    console.error("Gagal mengecek session Supabase:", error);
  }

  showLoginPage();
});


/* =========================================
   CHATBOT PPDB - UI INTERACTION
========================================= */

document.addEventListener("DOMContentLoaded", function () {
  const chatbotToggle = document.getElementById("chatbotToggle");
  const chatbotPanel = document.getElementById("chatbotPanel");
  const chatbotClose = document.getElementById("chatbotClose");
  const chatbotForm = document.getElementById("chatbotForm");
  const chatbotInput = document.getElementById("chatbotInput");
  const chatbotMessages = document.getElementById("chatbotMessages");
  const chatbotSend = document.getElementById("chatbotSend");

  if (
    !chatbotToggle ||
    !chatbotPanel ||
    !chatbotClose ||
    !chatbotForm ||
    !chatbotInput ||
    !chatbotMessages
  ) {
    console.warn("Komponen chatbot belum ditemukan.");
    return;
  }

  function openChatbot() {
    chatbotPanel.classList.remove("hidden");
    chatbotInput.focus();
  }

  function closeChatbot() {
    chatbotPanel.classList.add("hidden");
  }

  function addChatMessage(message, sender) {
    const messageElement = document.createElement("div");

    messageElement.className = `chatbot-message ${sender}`;
    messageElement.textContent = message;

    chatbotMessages.appendChild(messageElement);
    chatbotMessages.scrollTop = chatbotMessages.scrollHeight;
  }

  chatbotToggle.addEventListener("click", function () {
    if (chatbotPanel.classList.contains("hidden")) {
      openChatbot();
    } else {
      closeChatbot();
    }
  });

  chatbotClose.addEventListener("click", closeChatbot);


chatbotForm.addEventListener("submit", async function (event) {
  event.preventDefault();

  const message = chatbotInput.value.trim();
  if (!message) return;

  addChatMessage(message, "user");
  chatbotInput.value = "";

  chatbotSend.disabled = true;
  chatbotInput.disabled = true;

  const loadingElement = document.createElement("div");
  loadingElement.className = "chatbot-message bot";
  loadingElement.textContent = "Sedang menganalisis data...";
  chatbotMessages.appendChild(loadingElement);

  chatbotMessages.scrollTop = chatbotMessages.scrollHeight;

  try {
    const response = await fetch(
      "https://scarce-flashing-isolated.ngrok-free.dev/webhook/ppdb-chatbot",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          message: message
        })
      }
    );

    if (!response.ok) {
      throw new Error("Webhook gagal merespons.");
    }

    const reply = await response.text();

    loadingElement.textContent = reply || "Maaf, belum ada jawaban.";

  } catch (error) {
    loadingElement.textContent =
      "Maaf, chatbot belum dapat terhubung ke server. Silakan coba lagi.";
    console.error("Chatbot error:", error);

  } finally {
    chatbotSend.disabled = false;
    chatbotInput.disabled = false;
    chatbotInput.focus();
  }
});


  document.querySelectorAll(".chatbot-suggestion").forEach(function (button) {
    button.addEventListener("click", function () {
      chatbotInput.value = button.textContent.trim();
      chatbotForm.requestSubmit();
    });
  });
});


/* =====================================================================
   PPDB ANALYTICS - REVISI ALUR FINAL 4 TAHAP
   Pengunjung > Pendaftar > Diterima > Daftar Ulang
   Seluruh tahapan dibaca dari Supabase.
===================================================================== */

let ppdbAdminRecords = [];
let ppdbSelectionRows = [];
let ppdbReenrollmentRows = [];
let ppdbLeadRows = [];
let ppdbRegistrationRows = [];
let ppdbVisitorSimulation = [];

const PPDB_CHANNELS = ["Google", "Instagram", "Facebook", "TikTok"];
const PPDB_RANGE_DAYS = { "7": 7, "30": 30, "365": 365 };

function ppdbLocalDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function ppdbNormalizeChannel(value) {
  const s = String(value || "").toLowerCase().trim();
  if (s.includes("instagram") || s === "ig") return "Instagram";
  if (s.includes("facebook") || s === "fb") return "Facebook";
  if (s.includes("tiktok") || s.includes("tik tok")) return "TikTok";
  if (s.includes("google")) return "Google";
  return null;
}

function ppdbDateValue(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function ppdbInRange(value, days) {
  const date = ppdbDateValue(value);
  if (!date) return false;
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const start = new Date(end);
  start.setDate(start.getDate() - (days - 1));
  return date >= start && date <= end;
}

// Supabase/PostgREST membatasi hasil per permintaan. Ambil semua halaman
// agar jumlah pengunjung tidak terpotong pada batas 1.000 baris.
async function ppdbFetchAllRows(client, table, columns, pageSize = 1000) {
  const allRows = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await client.from(table)
      .select(columns)
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`Gagal membaca ${table}: ${error.message}`);
    const batch = data || [];
    allRows.push(...batch);
    if (batch.length < pageSize) break;
  }
  return allRows;
}

function ppdbBuildAdminRecords() {
  const leadsById = new Map(ppdbLeadRows.map(row => [row.id, row]));
  const selectionsByRegistration = new Map(ppdbSelectionRows.map(row => [row.registration_id, row]));
  const reenrollmentsByRegistration = new Map(ppdbReenrollmentRows.map(row => [row.registration_id, row]));
  return ppdbRegistrationRows.map(reg => {
    const lead = leadsById.get(reg.lead_id) || {};
    const selection = selectionsByRegistration.get(reg.id) || null;
    const reenrollment = reenrollmentsByRegistration.get(reg.id) || null;
    return {
      id: reg.id,
      lead_id: reg.lead_id,
      registration_code: reg.registration_code || "-",
      registration_date: reg.registration_date || reg.created_at,
      registration_status: reg.registration_status || "registered",
      full_name: lead.full_name || "Nama belum tersedia",
      email: lead.contact_email || "-",
      phone: lead.contact_phone || "-",
      school_origin: lead.school_origin || "-",
      source: ppdbNormalizeChannel(lead.lead_source),
      selection_status: selection?.selection_status || "pending",
      selection_notes: selection?.notes || "",
      announcement_date: selection?.announcement_date || null,
      reenrollment_status: reenrollment?.reenrollment_status || "belum_daftar",
      reenrollment_date: reenrollment?.reenrollment_date || null
    };
  }).sort((a, b) => String(b.registration_date || "").localeCompare(String(a.registration_date || "")));
}

async function fetchSupabaseData() {
  const client = createSupabaseClient();
  const [campaignRows, visitorRows, leads, registrations, selections, reenrollments, actualIdsResult] = await Promise.all([
    ppdbFetchAllRows(client, "campaigns", "id,campaign_name,platform,campaign_type,impressions,clicks,budget,start_date,end_date,status"),
    ppdbFetchAllRows(client, "website_visitors", "id,visitor_code,campaign_id,acquisition_source,landing_page,device,visited_at"),
    ppdbFetchAllRows(client, "leads", "id,visitor_id,full_name,contact_email,contact_phone,school_origin,lead_source,created_at"),
    ppdbFetchAllRows(client, "registrations", "id,lead_id,registration_code,registration_date,registration_status,created_at"),
    ppdbFetchAllRows(client, "selection_results", "id,registration_id,selection_status,announcement_date,notes,created_at"),
    ppdbFetchAllRows(client, "reenrollments", "id,registration_id,reenrollment_date,reenrollment_status,created_at"),
    client.rpc("get_actual_ppdb_lead_ids")
  ]);
  if (actualIdsResult.error) {
    throw new Error(`Gagal membaca get_actual_ppdb_lead_ids: ${actualIdsResult.error.message}`);
  }

  const actualIds = new Set((actualIdsResult.data || []).map(row => row.lead_id || row));
  ppdbLeadRows = leads.filter(row => actualIds.has(row.id));
  ppdbRegistrationRows = registrations.filter(row => actualIds.has(row.lead_id));
  const actualRegistrationIds = new Set(ppdbRegistrationRows.map(row => row.id));
  ppdbSelectionRows = selections.filter(row => actualRegistrationIds.has(row.registration_id));
  ppdbReenrollmentRows = reenrollments.filter(row => actualRegistrationIds.has(row.registration_id));
  ppdbAdminRecords = ppdbBuildAdminRecords();

  // Satu sumber angka pengunjung: seluruh baris website_visitors di Supabase.
  // Tidak ada angka pengunjung lokal atau simulasi yang ditambahkan di browser.
  ppdbVisitorSimulation = visitorRows
    .map(row => ({
      id: row.id,
      date: row.visited_at,
      channel: ppdbNormalizeChannel(row.acquisition_source),
      pengunjung: 1
    }))
    .filter(row => row.channel && row.date);

  actualRegistrationRows = ppdbAdminRecords.map(row => ({
    registration_code: row.registration_code,
    registration_date: row.registration_date,
    registration_status: row.registration_status,
    full_name: row.full_name,
    email: row.email
  }));

  appData = {
    campaigns: campaignRows,
    visitors: visitorRows,
    summary: {},
    sources: [],
    daily_channel_traffic: [],
    monthly_channel_traffic: [],
    registrations: ppdbRegistrationRows,
    selections: ppdbSelectionRows,
    reenrollments: ppdbReenrollmentRows,
    leads: ppdbLeadRows,
    traffic_is_simulated: false
  };
  dailyAggregationCache = null;
  return appData;
}

async function fetchEduFunnelData() {
  if (!app) return;
  app.innerHTML = `<section class="loading-state"><h2>Memuat data PPDB...</h2><p>Menghubungkan data pendaftar dan data pengunjung.</p></section>`;
  try {
    await fetchSupabaseData();
    activeDataSource = "SUPABASE";
    setupNavigation();
    setupFilters();
    renderPage(currentPage || "overview");
  } catch (error) {
    console.error("Gagal memuat data PPDB:", error);
    app.innerHTML = `<section class="empty-state"><h2>Data PPDB gagal dimuat</h2><p>${escapeHTML(error.message)}</p><button class="auth-button" id="retryPpdbData">Coba Lagi</button></section>`;
    document.getElementById("retryPpdbData")?.addEventListener("click", fetchEduFunnelData);
  }
}

function getMetricsByRangeAndChannel(range = currentDateRange, channel = currentChannel) {
  const days = PPDB_RANGE_DAYS[String(range)] || 7;
  const visitors = ppdbVisitorSimulation.filter(row =>
    ppdbInRange(row.date, days) && (channel === "all" || row.channel === channel)
  );
  // Tahap PPDB berasal dari tabel pendaftaran/seleksi/daftar ulang.
  // Tahap ini tidak dipecah menurut kanal karena sumber kanal pendaftar
  // tidak dipastikan oleh data formulir.
  const registrations = ppdbAdminRecords.filter(row => ppdbInRange(row.registration_date, days));
  const accepted = registrations.filter(row =>
    row.selection_status === "accepted" &&
    ppdbInRange(row.announcement_date || row.registration_date, days)
  );
  const reenrolled = registrations.filter(row =>
    row.selection_status === "accepted" &&
    row.reenrollment_status === "completed" &&
    ppdbInRange(row.reenrollment_date || row.registration_date, days)
  );

  const visitorTotals = Object.fromEntries(PPDB_CHANNELS.map(name => [name, 0]));
  visitors.forEach(row => { visitorTotals[row.channel] = (visitorTotals[row.channel] || 0) + 1; });

  const sources = (channel === "all" ? PPDB_CHANNELS : [channel]).map((name, index) => {
    const visitorCount = visitorTotals[name] || 0;
    return {
      name, pengunjung: visitorCount,
      pendaftar: 0, diterima: 0, daftar_ulang: 0,
      daftar: 0, test: 0, berkuliah: 0,
      conversion_rate: 0, drop_off: visitorCount ? 100 : 0,
      ranking: index + 1,
      status: visitorCount ? "Tersedia" : "Belum ada data"
    };
  });

  const summary = {
    total_pengunjung: visitors.length,
    total_pendaftar: registrations.length,
    total_diterima: accepted.length,
    total_daftar_ulang: reenrolled.length,
    total_daftar: registrations.length,
    total_test: accepted.length,
    total_berkuliah: reenrolled.length,
    total_rejected: registrations.filter(row => row.selection_status === "rejected").length
  };
  const conversion = summary.total_pengunjung
    ? summary.total_daftar_ulang / summary.total_pengunjung * 100 : 0;
  return {
    range, channel, sources, summary, conversion_rate: conversion,
    source: "Supabase"
  };
}
function getFilteredSummary() { return getMetricsByRangeAndChannel(currentDateRange, currentChannel).summary; }
function getFilteredSources() { return getMetricsByRangeAndChannel(currentDateRange, currentChannel).sources; }
function getTotalConversionRate(metrics = getMetricsByRangeAndChannel(currentDateRange, currentChannel)) {
  const s = metrics.summary;
  return s.total_pengunjung ? (s.total_daftar_ulang / s.total_pengunjung * 100).toFixed(2) : "0.00";
}
function getDateRangeLabel() {
  if (String(currentDateRange) === "30") return "30 Hari Terakhir";
  if (String(currentDateRange) === "365") return "1 Tahun Terakhir";
  return "7 Hari Terakhir";
}
function getSummaryStages(summary = getFilteredSummary()) {
  return [
    { label: "Pengunjung", count: Number(summary.total_pengunjung || 0) },
    { label: "Pendaftar", count: Number(summary.total_pendaftar ?? summary.total_daftar ?? 0) },
    { label: "Diterima", count: Number(summary.total_diterima ?? summary.total_test ?? 0) },
    { label: "Daftar Ulang", count: Number(summary.total_daftar_ulang ?? summary.total_berkuliah ?? 0) }
  ];
}
function getHighestDrop(stages) {
  let best = { label: "Belum ada penurunan", value: 0, percent: 0 };
  for (let i = 1; i < stages.length; i++) {
    const prev = stages[i - 1], curr = stages[i];
    const value = Math.max(0, prev.count - curr.count);
    const percent = prev.count ? value / prev.count * 100 : 0;
    if (value > best.value) best = { label: `${prev.label} ke ${curr.label}`, value, percent };
  }
  return best;
}
function setupFilters() {
  if (channelFilter) channelFilter.onchange = () => { currentChannel = channelFilter.value; renderPage(currentPage); };
  if (dateFilter) dateFilter.onchange = () => { currentDateRange = dateFilter.value; renderPage(currentPage); };
}
function setupNavigation() {
  document.querySelectorAll(".menu-item").forEach(item => {
    item.onclick = () => { setActiveMenu(item.dataset.page); renderPage(item.dataset.page); };
  });
}
function renderPage(page) {
  currentPage = page;
  if (monthlyChart) { monthlyChart.destroy(); monthlyChart = null; }
  const renderers = {
    overview: renderOverview,
    channel: renderChannelAnalysis,
    funnel: renderFunnelDepth,
    table: renderDataTable,
    applicants: () => renderApplicantManagement("all"),
    accepted: () => renderApplicantManagement("accepted"),
    rejected: () => renderApplicantManagement("rejected"),
    reenrollments: renderReenrollmentManagement
  };
  (renderers[page] || renderOverview)();
  runDashboardAnimations?.();
  setupReportExport?.();
}
function ppdbStageMarkup(stages) {
  const max = stages[0]?.count || 1;
  return stages.map((stage, i) => {
    const width = Math.max(0, Math.min(100, stage.count / max * 100));
    const prev = stages[i - 1];
    const drop = prev && prev.count ? Math.max(0, (prev.count - stage.count) / prev.count * 100) : 0;
    return `<div class="ppdb-stage"><div class="ppdb-stage-heading"><strong>${stage.label}</strong><b>${stage.count.toLocaleString("id-ID")}</b></div><div class="ppdb-stage-track"><span style="width:${width}%"></span></div>${prev ? `<small>${drop.toFixed(1)}% tidak melanjutkan dari tahap sebelumnya</small>` : `<small>Data pengunjung dari Supabase</small>`}</div>`;
  }).join("");
}
function renderOverview() {
  const metrics = getMetricsByRangeAndChannel(currentDateRange, currentChannel);
  const s = metrics.summary, stages = getSummaryStages(s), drop = getHighestDrop(stages);
  app.innerHTML = `
    <section class="page-title"><p>RINGKASAN PENERIMAAN PESERTA DIDIK BARU</p><h1>Ringkasan PPDB</h1><span>Periode: ${getDateRangeLabel()}. Seluruh angka pengunjung dan tahapan PPDB dibaca dari tabel Supabase.</span></section>
    <section class="summary ppdb-kpi-grid">
      ${[["Total Pengunjung",s.total_pengunjung], ["Pendaftar",s.total_pendaftar], ["Diterima",s.total_diterima], ["Daftar Ulang",s.total_daftar_ulang]].map(([label,value])=>`<div class="summary-card"><h3>${label}</h3><p data-count-up data-value="${value}">${Number(value).toLocaleString("id-ID")}</p></div>`).join("")}
    </section>
    <section class="dashboard-grid"><div class="card"><div class="section-header"><div><h2>Funnel PPDB</h2><span>Empat tahap penerimaan siswa</span></div></div><div class="ppdb-four-funnel">${ppdbStageMarkup(stages)}</div></div>
    <aside class="card insight-card"><h2>Temuan Utama</h2><div class="insight-value">${drop.percent.toFixed(1)}%</div><p>Penurunan terbesar terjadi pada tahap <strong>${drop.label}</strong> dengan selisih ${drop.value.toLocaleString("id-ID")} data.</p><hr><p><strong>Catatan data:</strong> seluruh angka ditarik dari tabel Supabase.</p>${getReportExportMarkup()}</aside></section>`;
}
function renderFunnelDepth() {
  const metrics = getMetricsByRangeAndChannel(currentDateRange, currentChannel);
  const stages = getSummaryStages(metrics.summary), drop = getHighestDrop(stages);
  app.innerHTML = `<section class="page-title"><p>ALUR PENERIMAAN</p><h1>Tahapan PPDB</h1><span>Funnel resmi PPDB SMP Negeri 5 Depok: Pengunjung → Pendaftar → Diterima → Daftar Ulang.</span></section><section class="dashboard-grid"><div class="card"><h2>Empat Tahap PPDB</h2><div class="ppdb-four-funnel">${ppdbStageMarkup(stages)}</div></div><aside class="card"><h2>Analisis Perpindahan Tahap</h2><div class="insight-value">${drop.percent.toFixed(1)}%</div><p>Penurunan terbesar: <strong>${drop.label}</strong> (${drop.value.toLocaleString("id-ID")} data).</p><p>Periode: ${getDateRangeLabel()}</p>${getReportExportMarkup()}</aside></section>`;
}
function renderChannelAnalysis() {
  const metrics = getMetricsByRangeAndChannel(currentDateRange, currentChannel);
  const rows = metrics.sources.map(source => `
    <tr><td>${source.name}</td><td>${source.pengunjung.toLocaleString("id-ID")}</td></tr>
  `).join("");
  const totalVisitors = metrics.sources.reduce((sum, row) => sum + row.pengunjung, 0);
  app.innerHTML = `
    <section class="page-title">
      <p>SUMBER PENGUNJUNG WEBSITE</p>
      <h1>Analisis Sumber</h1>
      <span>Jumlah pengunjung menurut kanal yang tercatat pada tabel website_visitors di Supabase.</span>
    </section>
    <section class="summary">
      ${metrics.sources.map(source => `
        <div class="summary-card"><h3>${source.name}</h3>
        <p data-count-up data-value="${source.pengunjung}">${source.pengunjung.toLocaleString("id-ID")}</p>
        <small>Pengunjung</small></div>
      `).join("")}
      <div class="summary-card"><h3>Total Pengunjung</h3><p>${totalVisitors.toLocaleString("id-ID")}</p><small>Semua kanal terpilih</small></div>
    </section>
    <section class="card">
      <h2>Rincian Pengunjung per Kanal</h2>
      <div class="table-scroll"><table class="data-table">
        <thead><tr><th>Kanal</th><th>Jumlah Pengunjung</th></tr></thead>
        <tbody>${rows}<tr class="total-row"><td>TOTAL</td><td>${totalVisitors.toLocaleString("id-ID")}</td></tr></tbody>
      </table></div>
    </section>`;
}

function renderDataTable() {
  const metrics = getMetricsByRangeAndChannel(currentDateRange, currentChannel), s=metrics.summary;
  const rows=metrics.sources.map(r=>`<tr><td>${r.name}</td><td>${r.pengunjung}</td><td>${r.pendaftar}</td><td>${r.diterima}</td><td>${r.daftar_ulang}</td></tr>`).join("");
  app.innerHTML=`<section class="page-title"><p>DATA ANALITIK PPDB</p><h1>Tabel Data</h1><span>Ringkasan empat tahap berdasarkan periode ${getDateRangeLabel()}.</span></section><section class="card"><div class="table-scroll"><table class="data-table"><thead><tr><th>Sumber</th><th>Pengunjung</th><th>Pendaftar</th><th>Diterima</th><th>Daftar Ulang</th></tr></thead><tbody>${rows}<tr class="total-row"><td>TOTAL</td><td>${s.total_pengunjung}</td><td>${s.total_pendaftar}</td><td>${s.total_diterima}</td><td>${s.total_daftar_ulang}</td></tr></tbody></table></div></section><p class="ppdb-data-note">Seluruh angka pengunjung, pendaftar, diterima, dan daftar ulang bersumber dari Supabase.</p>`;
}
function ppdbStatusLabel(status) {
  return ({pending:"Menunggu seleksi",accepted:"Diterima",rejected:"Ditolak",completed:"Selesai",belum_daftar:"Belum daftar ulang"})[status] || status || "Menunggu seleksi";
}
function renderApplicantManagement(filter) {
  const records=ppdbAdminRecords.filter(r=>filter==="all" || r.selection_status===filter);
  const title=filter==="accepted"?"Daftar Peserta Diterima":filter==="rejected"?"Daftar Peserta Ditolak":"Calon Pendaftar";
  const rows=records.map(r=>`<tr><td>${escapeHTML(r.registration_code)}</td><td>${escapeHTML(r.full_name)}</td><td>${escapeHTML(r.email)}</td><td>${escapeHTML(r.phone)}</td><td>${escapeHTML(r.school_origin)}</td><td>${ppdbStatusLabel(r.selection_status)}</td><td>${filter==="all"?`<button class="mini-action accept" data-selection="accepted" data-id="${r.id}">Terima</button><button class="mini-action reject" data-selection="rejected" data-id="${r.id}">Tolak</button>`:`${escapeHTML(r.selection_notes || "-")}`}</td></tr>`).join("");
  app.innerHTML=`<section class="page-title"><p>PENGELOLAAN PENDAFTARAN</p><h1>${title}</h1><span>Data calon peserta didik yang dikirim melalui formulir PPDB dan tersimpan di Supabase.</span></section><section class="summary"><div class="summary-card"><h3>Total Pendaftar</h3><p>${ppdbAdminRecords.length}</p></div><div class="summary-card"><h3>Diterima</h3><p>${ppdbAdminRecords.filter(r=>r.selection_status==="accepted").length}</p></div><div class="summary-card"><h3>Ditolak</h3><p>${ppdbAdminRecords.filter(r=>r.selection_status==="rejected").length}</p></div></section><section class="card"><div class="section-header"><h2>${title}</h2><button class="actual-refresh-button" id="refreshApplicantList">Perbarui Data</button></div><div class="table-scroll"><table class="data-table"><thead><tr><th>No. Pendaftaran</th><th>Nama</th><th>Email</th><th>Telepon</th><th>Asal Sekolah</th><th>Status Seleksi</th><th>Aksi / Catatan</th></tr></thead><tbody>${rows || `<tr><td colspan="7">Belum ada data pendaftar untuk kategori ini.</td></tr>`}</tbody></table></div></section>`;
  app.querySelectorAll("[data-selection]").forEach(button=>button.addEventListener("click",()=>saveSelectionResult(button.dataset.id,button.dataset.selection)));
  document.getElementById("refreshApplicantList")?.addEventListener("click",fetchEduFunnelData);
}
async function saveSelectionResult(registrationId, status) {
  const text=status==="accepted"?"menerima":"menolak";
  if(!confirm(`Yakin ingin ${text} calon peserta didik ini?`)) return;

  let previousStatus = "pending";
  let savedSelection;
  try {
    const client=createSupabaseClient();
    const {data:previousSelection,error:previousError}=await client.from("selection_results").select("selection_status").eq("registration_id",registrationId).maybeSingle();
    if(previousError) throw previousError;
    previousStatus=previousSelection?.selection_status || "pending";
    if(previousStatus===status) {
      alert(`Status sudah ${status === "accepted" ? "Diterima" : "Ditolak"}. Email tidak dikirim ulang.`);
      return;
    }
    const {data,error}=await client.from("selection_results").upsert({registration_id:registrationId,selection_status:status,announcement_date:new Date().toISOString(),notes:status==="accepted"?"Diterima oleh Admin PPDB":"Tidak diterima oleh Admin PPDB"},{onConflict:"registration_id"}).select("registration_id,selection_status,announcement_date,notes").single();
    if(error) throw error;
    savedSelection=data;
  } catch(error) { console.error(error); alert(`Gagal menyimpan hasil seleksi: ${error.message}`); }
  if (!savedSelection) return;

  try {
    await fetchEduFunnelData();
  } catch (error) {
    console.error("Status tersimpan, tetapi data dashboard gagal diperbarui:", error);
  }
  renderPage(status==="accepted"?"accepted":"rejected");

  try {
    const client=createSupabaseClient();
    const {data:sessionData,error:sessionError}=await client.auth.getSession();
    if(sessionError) throw sessionError;
    const accessToken=sessionData.session?.access_token;
    if(!accessToken) throw new Error("Sesi admin tidak tersedia. Silakan login kembali.");

    const response=await fetch(PPDB_STATUS_WEBHOOK_URL,{
      method:"POST",
      headers:{"Content-Type":"application/json","Authorization":`Bearer ${accessToken}`},
      body:JSON.stringify({
        registration_id:registrationId,
        selection_status:status,
        previous_status:previousStatus,
        announcement_date:savedSelection.announcement_date
      })
    });
    let result;
    try { result=await response.json(); }
    catch { throw new Error("Respons workflow n8n tidak dapat dibaca."); }
    if(!response.ok || result.success!==true) {
      throw new Error(result.message || "Workflow n8n gagal mengirim email.");
    }
    alert(`Status berhasil diubah menjadi ${status==="accepted"?"Diterima":"Ditolak"} dan email Gmail berhasil dikirim.`);
  } catch(error) {
    console.error("Status tersimpan, tetapi email status seleksi gagal dikirim:",error);
    alert(`Status berhasil diubah menjadi ${status==="accepted"?"Diterima":"Ditolak"}, tetapi email notifikasi gagal dikirim. ${error.message}`);
  }
}
function renderReenrollmentManagement() {
  const accepted=ppdbAdminRecords.filter(r=>r.selection_status==="accepted");
  const rows=accepted.map(r=>`<tr><td>${escapeHTML(r.registration_code)}</td><td>${escapeHTML(r.full_name)}</td><td>${escapeHTML(r.email)}</td><td>${ppdbStatusLabel(r.reenrollment_status)}</td><td>${r.reenrollment_status==="completed"?escapeHTML(formatRegistrationDate(r.reenrollment_date)):r.reenrollment_status==="pending"?`<button class="mini-action accept" data-complete-reenroll="${r.id}">Tandai Selesai</button>`:"Menunggu pengajuan siswa"}</td></tr>`).join("");
  app.innerHTML=`<section class="page-title"><p>PEMANTAUAN DAFTAR ULANG</p><h1>Daftar Ulang</h1><span>Hanya calon peserta didik berstatus Diterima yang dapat mengajukan daftar ulang.</span></section><section class="summary"><div class="summary-card"><h3>Diterima</h3><p>${accepted.length}</p></div><div class="summary-card"><h3>Menunggu</h3><p>${accepted.filter(r=>r.reenrollment_status==="pending").length}</p></div><div class="summary-card"><h3>Selesai</h3><p>${accepted.filter(r=>r.reenrollment_status==="completed").length}</p></div></section><section class="card"><div class="table-scroll"><table class="data-table"><thead><tr><th>No. Pendaftaran</th><th>Nama</th><th>Email</th><th>Status Daftar Ulang</th><th>Tindakan</th></tr></thead><tbody>${rows || `<tr><td colspan="5">Belum ada peserta yang diterima.</td></tr>`}</tbody></table></div></section>`;
  app.querySelectorAll("[data-complete-reenroll]").forEach(btn=>btn.addEventListener("click",()=>completeReenrollment(btn.dataset.completeReenroll)));
}
async function completeReenrollment(registrationId) {
  try {
    const client=createSupabaseClient();
    const {error}=await client.from("reenrollments").upsert({registration_id:registrationId,reenrollment_status:"completed",reenrollment_date:new Date().toISOString()},{onConflict:"registration_id"});
    if(error) throw error;
    await fetchEduFunnelData(); renderPage("reenrollments");
  } catch(error) { console.error(error); alert(`Gagal memperbarui daftar ulang: ${error.message}`); }
}
function renderMonthlyChart() {
  const canvas=document.getElementById("monthlyChart");
  if(!canvas || !window.Chart) return;
  const days=PPDB_RANGE_DAYS[String(currentDateRange)]||7;
  const rows=ppdbVisitorSimulation.filter(r=>ppdbInRange(r.date,days) && (currentChannel==="all"||r.channel===currentChannel));
  const grouped=new Map();
  rows.forEach(r=>{if(!grouped.has(r.date)) grouped.set(r.date,{}); grouped.get(r.date)[r.channel]=(grouped.get(r.date)[r.channel]||0)+r.pengunjung;});
  const labels=[...grouped.keys()].sort();
  const channels=currentChannel==="all"?PPDB_CHANNELS:[currentChannel];
  monthlyChart=new Chart(canvas,{type:"line",data:{labels,datasets:channels.map((name)=>({label:name,data:labels.map(d=>grouped.get(d)?.[name]||0),tension:.3}))},options:{responsive:true,maintainAspectRatio:true,plugins:{legend:{labels:{color:"#b9c7d5"}}},scales:{x:{ticks:{color:"#91a4b7",maxTicksLimit:10},grid:{color:"rgba(255,255,255,.05)"}},y:{beginAtZero:true,ticks:{color:"#91a4b7"},grid:{color:"rgba(255,255,255,.05)"}}}}});
}
function downloadCSVReport() {
  const m=getMetricsByRangeAndChannel(currentDateRange,currentChannel);
  const rows=[["Tahap","Jumlah"],["Pengunjung (Supabase)",m.summary.total_pengunjung],["Pendaftar (Supabase)",m.summary.total_pendaftar],["Diterima (Supabase)",m.summary.total_diterima],["Daftar Ulang (Supabase)",m.summary.total_daftar_ulang],[],["Sumber pengunjung","Jumlah pengunjung"],...m.sources.map(s=>[s.name,s.pengunjung])];
  const csv=rows.map(r=>r.map(v=>`"${String(v??"").replaceAll('"','""')}"`).join(",")).join("\r\n");
  downloadBlob("\ufeff"+csv,`laporan-ppdb-${currentDateRange}-hari.csv`,`text/csv;charset=utf-8`);
}
function downloadJSONReport() {
  const m=getMetricsByRangeAndChannel(currentDateRange,currentChannel);
  const payload={dibuat_pada:new Date().toISOString(),periode:getDateRangeLabel(),catatan:"Pengunjung dan sumber traffic adalah Supabase; pendaftar, diterima, dan daftar ulang berasal dari Supabase.",ringkasan:m.summary,sumber:m.sources,daftar_pendaftar:ppdbAdminRecords};
  downloadBlob(JSON.stringify(payload,null,2),"laporan-ppdb.json","application/json");
}
function downloadPDFReport() {
  if(!window.jspdf?.jsPDF){downloadCSVReport();return;}
  const m=getMetricsByRangeAndChannel(currentDateRange,currentChannel),doc=new window.jspdf.jsPDF();
  doc.setFontSize(18);doc.text("Laporan PPDB SMP Negeri 5 Depok",14,18);doc.setFontSize(11);doc.text(`Periode: ${getDateRangeLabel()}`,14,28);
  const lines=[["Pengunjung (Supabase)",m.summary.total_pengunjung],["Pendaftar",m.summary.total_pendaftar],["Diterima",m.summary.total_diterima],["Daftar Ulang",m.summary.total_daftar_ulang]];
  lines.forEach((r,i)=>doc.text(`${r[0]}: ${r[1]}`,14,42+i*9));
  doc.text("Seluruh angka ditarik dari Supabase.",14,86);
  doc.save("laporan-ppdb-smpn5-depok.pdf");
}


function getReportExportMarkup() {
  return `<div class="report-export"><button class="auth-button report-btn" type="button" data-report-toggle>Buat Laporan</button><div class="export-menu" hidden><button type="button" data-export-type="pdf">Unduh PDF</button><button type="button" data-export-type="csv">Unduh CSV</button><button type="button" data-export-type="json">Unduh JSON</button></div></div>`;
}

let API = "";
let ACCESS_TOKEN = "";
let REFRESH_TOKEN = "";
let cachedUsers = [];
let xrayCurrentUsers = [];
let combinedUsers = [];
let serviceFilterValue = "all";
let currentSelectedUser = "";
let currentBlockState = false;
let refreshInterval = null;
let tokenRefreshInterval = null;
let systemInterval = null;
let servicesStatusInterval = null;
let logsRefreshTimer = null;
let isHandlingExpired = false;
let refreshPromise = null;
let activeLogTab = "xray";
let xrayCurrentUser = "";
let xrayCurrentUuid = "";
let xrayCurrentBlockState = false;
let xrayCurrentIssued = 0;
let xrayCurrentProtocols = [];
let haproxyPortNonTls = "80";
let haproxyPortTls = "443";
let haproxyDomain = "";
let noobzRunning = false;
let xrayRunning = false;
let haproxyRunning = false;
let nginxRunning = false;
let installerController = null;
let panelAccessInterval = null;
let panelRedirectTimer = null;

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function encodeBase64Utf8(value) {
  const bytes = typeof TextEncoder === "function"
    ? new TextEncoder().encode(value)
    : Uint8Array.from(unescape(encodeURIComponent(value)), (char) => char.charCodeAt(0));
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function formatBytes(bytes) {
  if (!bytes || bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

function formatUptime(seconds) {
  const s = Math.floor(seconds);
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function formatBandwidth(str) {
  if (str === null || str === undefined) return "Unlimited";
  const s = String(str).trim();
  if (s === "" || s.toLowerCase() === "unlimited") return "Unlimited";
  const match = s.match(/^(\d+(?:\.\d+)?)\s*([KMGT]?)B?$/i);
  if (!match) return s;
  const val = parseFloat(match[1]);
  if (!Number.isFinite(val) || val <= 0) return "Unlimited";
  const unit = (match[2] || "G").toUpperCase();
  return `${val} ${unit}B`;
}

function setProgressBar(id, percent) {
  const bar = document.getElementById(id);
  if (!bar) return;
  const p = Math.max(0, Math.min(100, percent));
  bar.style.width = p + "%";
  bar.classList.remove("green", "yellow", "red");
  if (p < 60) bar.classList.add("green");
  else if (p < 85) bar.classList.add("yellow");
  else bar.classList.add("red");
}

function getAuthHeader() {
  if (!ACCESS_TOKEN) return "";
  return "Bearer " + ACCESS_TOKEN;
}

function persistTokens(access, refresh) {
  ACCESS_TOKEN = access;
  REFRESH_TOKEN = refresh;
  localStorage.setItem("accessToken", access);
  localStorage.setItem("refreshToken", refresh);
}

function clearSession() {
  ACCESS_TOKEN = "";
  REFRESH_TOKEN = "";
  localStorage.removeItem("accessToken");
  localStorage.removeItem("refreshToken");
}

function stopAllIntervals() {
  if (refreshInterval) { clearInterval(refreshInterval); refreshInterval = null; }
  if (tokenRefreshInterval) { clearInterval(tokenRefreshInterval); tokenRefreshInterval = null; }
  if (systemInterval) { clearInterval(systemInterval); systemInterval = null; }
  if (servicesStatusInterval) { clearInterval(servicesStatusInterval); servicesStatusInterval = null; }
  if (panelAccessInterval) { clearInterval(panelAccessInterval); panelAccessInterval = null; }
  if (panelRedirectTimer) { clearTimeout(panelRedirectTimer); panelRedirectTimer = null; }
  stopLogsRefresh();
  disconnectInstallerStream();
}

function showLoginScreen() {
  stopAllIntervals();
  closeModal();
  xrayCloseModal();
  setInstallFormDisabled(false);
  document.getElementById("connectScreen").style.display = "flex";
  document.getElementById("setupScreen").style.display = "none";
  document.getElementById("dashboard").style.display = "none";
  document.getElementById("authInput").value = "";
}

function showDashboard() {
  document.getElementById("connectScreen").style.display = "none";
  document.getElementById("setupScreen").style.display = "none";
  document.getElementById("dashboard").style.display = "block";
  document.getElementById("currentApi").innerText = API;
  applyServiceVisibility();
}

function showSetupScreen() {
  document.getElementById("connectScreen").style.display = "none";
  document.getElementById("dashboard").style.display = "none";
  document.getElementById("setupScreen").style.display = "flex";
}

function handleSessionExpired() {
  if (isHandlingExpired) return;
  isHandlingExpired = true;
  clearSession();
  showLoginScreen();
  DarkSwal.fire({
    icon: "warning",
    title: "Session Expired",
    text: "Silakan login kembali"
  }).then(() => {
    isHandlingExpired = false;
  });
}

function toggleSidebar() {
  document.getElementById("sidebar").classList.toggle("open");
}

const DarkSwal = Swal.mixin({
  customClass: { popup: "swal-custom-popup" },
  background: "#0f172a",
  color: "#ffffff",
  confirmButtonColor: "#3b82f6",
  cancelButtonColor: "#475569"
});

async function refreshAccessToken() {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const attempt = async () => {
      const res = await fetch(API + "/api/check", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": getAuthHeader()
        },
        body: JSON.stringify({ refreshToken: REFRESH_TOKEN })
      });
      if (res.status === 429) return "ratelimit";
      if (res.status === 401) return false;
      const data = await res.json();
      if (!data.success) return false;
      persistTokens(data.accessToken, data.refreshToken);
      return true;
    };
    let result;
    try {
      result = await attempt();
    } catch (e) {
      result = false;
    }
    if (result === true || result === "ratelimit") return result;
    const storedRefresh = localStorage.getItem("refreshToken");
    if (storedRefresh && storedRefresh !== REFRESH_TOKEN) {
      REFRESH_TOKEN = storedRefresh;
    }
    await new Promise((r) => setTimeout(r, 500));
    try {
      return await attempt();
    } catch (e) {
      return false;
    }
  })();
  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

async function fetchWithRetry(url, options = {}) {
  const opts = Object.assign({}, options);
  opts.headers = Object.assign({}, options.headers || {});
  let res = await fetch(url, opts);
  if (res.status !== 401) return res;
  const refreshed = await refreshAccessToken();
  if (refreshed === "ratelimit") return res;
  if (!refreshed) {
    handleSessionExpired();
    return res;
  }
  opts.headers["Authorization"] = getAuthHeader();
  res = await fetch(url, opts);
  return res;
}

window.onload = function () {
  API = window.location.protocol + "//" + window.location.host + "/panel";
  const savedAccess = localStorage.getItem("accessToken");
  const savedRefresh = localStorage.getItem("refreshToken");
  if (savedAccess && savedRefresh) {
    ACCESS_TOKEN = savedAccess;
    REFRESH_TOKEN = savedRefresh;
    tryResumeSession();
  }
};

window.addEventListener("storage", function (e) {
  if (e.key === "accessToken" && e.newValue) {
    ACCESS_TOKEN = e.newValue;
  } else if (e.key === "refreshToken" && e.newValue) {
    REFRESH_TOKEN = e.newValue;
  } else if (e.key === null) {
    ACCESS_TOKEN = "";
    REFRESH_TOKEN = "";
    if (document.getElementById("dashboard").style.display === "block") {
      showLoginScreen();
    }
  }
});

document.addEventListener("click", function (e) {
  const manageButton = e.target.closest("#usersTable [data-manage-service][data-manage-username]");
  if (manageButton) {
    openManageByService(manageButton.dataset.manageService, manageButton.dataset.manageUsername);
  }
  const dd = document.getElementById("serviceFilterDropdown");
  if (dd && !dd.contains(e.target)) {
    document.getElementById("serviceFilterPanel")?.classList.remove("open");
    document.getElementById("serviceFilterTrigger")?.classList.remove("open");
  }
  const setupDropdown = document.getElementById("setupServerTypeDropdown");
  if (setupDropdown && !setupDropdown.contains(e.target)) {
    setSetupServerTypeOpen(false);
  }
  const sidebar = document.getElementById("sidebar");
  if (sidebar && sidebar.classList.contains("open")) {
    if (!sidebar.contains(e.target) && !e.target.closest(".mobile-toggle")) {
      sidebar.classList.remove("open");
    }
  }
});

function toggleFilterDropdown(e) {
  if (e) e.preventDefault();
  const trigger = document.getElementById("serviceFilterTrigger");
  const panel = document.getElementById("serviceFilterPanel");
  if (!trigger || !panel) return;
  const isOpen = panel.classList.contains("open");
  if (isOpen) {
    panel.classList.remove("open");
    trigger.classList.remove("open");
  } else {
    panel.classList.add("open");
    trigger.classList.add("open");
  }
}

function selectServiceFilter(value, label) {
  serviceFilterValue = value;
  const labelEl = document.getElementById("serviceFilterLabel");
  if (labelEl) labelEl.innerText = label;
  document.querySelectorAll("#serviceFilterPanel .custom-dropdown-option").forEach((el) => {
    el.classList.toggle("active", el.dataset.value === value);
  });
  document.getElementById("serviceFilterPanel")?.classList.remove("open");
  document.getElementById("serviceFilterTrigger")?.classList.remove("open");
  filterUsers();
}

function setSetupServerTypeOpen(open, focusOption = false) {
  const trigger = document.getElementById("setupServerTypeTrigger");
  const panel = document.getElementById("setupServerTypePanel");
  if (!trigger || !panel || (open && trigger.disabled)) return;
  trigger.classList.toggle("open", open);
  trigger.setAttribute("aria-expanded", String(open));
  panel.classList.toggle("open", open);
  if (open && focusOption) panel.querySelector('.custom-dropdown-option.active')?.focus();
}

function toggleSetupServerTypeDropdown() {
  const panel = document.getElementById("setupServerTypePanel");
  setSetupServerTypeOpen(!panel.classList.contains("open"), true);
}

function selectSetupServerType(value) {
  if (document.getElementById("setupServerTypeTrigger").disabled) return;
  const options = document.querySelectorAll("#setupServerTypePanel .custom-dropdown-option");
  const selected = Array.from(options).find((option) => option.dataset.value === value);
  if (!selected) return;
  document.getElementById("setupServerType").value = value;
  document.getElementById("setupServerTypeValue").textContent = selected.textContent;
  options.forEach((option) => {
    const active = option === selected;
    option.classList.toggle("active", active);
    option.setAttribute("aria-selected", String(active));
  });
  setSetupServerTypeOpen(false);
  document.getElementById("setupServerTypeTrigger").focus();
  toggleCloudflareSetup();
}

function onSetupServerTypeKeydown(event) {
  if (event.key === "Escape") {
    event.preventDefault();
    setSetupServerTypeOpen(false);
    document.getElementById("setupServerTypeTrigger").focus();
    return;
  }
  if (event.key === "Tab") {
    setSetupServerTypeOpen(false);
    return;
  }
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  setSetupServerTypeOpen(true);
  const options = Array.from(document.querySelectorAll("#setupServerTypePanel .custom-dropdown-option"));
  let index = options.indexOf(document.activeElement);
  if (event.key === "Home") index = 0;
  else if (event.key === "End") index = options.length - 1;
  else if (index < 0) index = event.key === "ArrowUp" ? options.length - 1 : 0;
  else index = (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
  options[index]?.focus();
}

function updateSetupDomainHint() {
  const portInput = document.getElementById("setupPortNonTls");
  const hintEl = document.getElementById("setupDomainHint");
  if (!portInput || !hintEl) return;
  const p = portInput.value || "80";
  if (document.getElementById("setupServerType").value === "nat") {
    hintEl.textContent = `Tambahkan domain ini sebagai Published application route di Cloudflare Tunnel. Untuk trafik HTTP/WebSocket Xray, arahkan Service URL ke http://127.0.0.1:${p}.`;
  } else if (p === "80") {
    hintEl.innerHTML = "Domain harus mengarah ke IP server ini dan port 80 dapat diakses publik untuk validasi Let's Encrypt";
  } else {
    hintEl.innerHTML = `Domain harus mengarah ke IP server ini. Karena menggunakan custom port, pastikan request publik (port 80) diteruskan ke port <b>${escapeHtml(p)}</b> pada VPS untuk validasi Let's Encrypt`;
  }
}

function toggleCloudflareSetup() {
  const type = document.getElementById("setupServerType").value;
  const cfWrapper = document.getElementById("cfTokenWrapper");
  if (type === "nat") {
    cfWrapper.style.display = "block";
  } else {
    cfWrapper.style.display = "none";
    document.getElementById("setupCfToken").value = "";
  }
  updateSetupDomainHint();
}

function applyServiceVisibility() {
  const showNoobz = noobzRunning === true;
  const showXray = xrayRunning === true;
  const canCreate = showNoobz || showXray;
  const canViewLogs = showXray || haproxyRunning || nginxRunning;
  const createNav = document.getElementById("navCreateUser");
  if (createNav) createNav.style.display = canCreate ? "" : "none";
  const createServiceWrapper = document.getElementById("createServiceWrapper");
  if (createServiceWrapper) createServiceWrapper.style.display = canCreate ? "" : "none";
  const services = { noobz: showNoobz, xray: showXray };
  Object.entries(services).forEach(([service, running]) => {
    const radio = document.querySelector(`input[name="createService"][value="${service}"]`);
    if (radio) {
      radio.disabled = !running;
      radio.closest(".service-card").style.display = running ? "" : "none";
    }
    const option = document.querySelector(`#serviceFilterPanel .custom-dropdown-option[data-value="${service}"]`);
    if (option) option.style.display = running ? "" : "none";
  });
  const checked = document.querySelector('input[name="createService"]:checked');
  if (!checked || !services[checked.value]) {
    if (checked) checked.checked = false;
    const fallback = document.querySelector('input[name="createService"]:not(:disabled)');
    if (fallback) fallback.checked = true;
  }
  onCreateServiceChange();
  if (serviceFilterValue !== "all" && !services[serviceFilterValue]) {
    selectServiceFilter("all", "All Services");
  }
  const noobzSettings = document.getElementById("noobzSettingsGroup");
  if (noobzSettings) noobzSettings.style.display = showNoobz ? "" : "none";
  if (!showNoobz) {
    cachedUsers = [];
    closeModal();
  }
  if (!showXray) {
    xrayCurrentUsers = [];
    xrayCloseModal();
    if (Swal.getPopup()?.querySelector("[data-xray-config]")) DarkSwal.close();
  }
  const dot = document.getElementById("xrayLiveDot");
  if (dot) {
    dot.style.display = showXray ? "inline-block" : "none";
    if (showXray) {
      dot.classList.remove("offline");
      dot.title = "Xray Service: Running";
    } else {
      dot.classList.add("offline");
      dot.title = "Xray Service: Stopped";
    }
  }
  const navLog = document.getElementById("navLogServer");
  if (navLog) navLog.style.display = canViewLogs ? "" : "none";
  const logServices = { xray: showXray, nginx: nginxRunning, haproxy: haproxyRunning };
  Object.entries(logServices).forEach(([service, running]) => {
    const tab = document.getElementById(`logTab${service[0].toUpperCase()}${service.slice(1)}`);
    if (tab) tab.style.display = running ? "" : "none";
  });
  if (document.getElementById("logs-view")?.classList.contains("active-view") && !logServices[activeLogTab]) {
    const fallbackTab = Object.keys(logServices).find((service) => logServices[service]);
    if (fallbackTab) switchLogTab(fallbackTab);
  }
  const haproxyGroup = document.getElementById("haproxySettingsGroup");
  if (haproxyGroup) haproxyGroup.style.display = haproxyRunning ? "" : "none";
  const dnsttSettings = document.getElementById("xrayDnsttSettings");
  if (dnsttSettings) dnsttSettings.style.display = showXray ? "" : "none";
  const unavailableView = (!canViewLogs && document.getElementById("logs-view")?.classList.contains("active-view")) ||
    (!canCreate && document.getElementById("create-view")?.classList.contains("active-view"));
  if (unavailableView) {
    const dashboardNav = document.querySelector('.nav-item[onclick*="dashboard-view"]');
    if (dashboardNav) switchTab(dashboardNav, "dashboard-view");
  }
  rebuildCombinedUsers();
  updateDashboardCards();
  filterUsers();
}

async function refreshServicesStatus() {
  try {
    const res = await fetchWithRetry(API + "/api/server/status", {
      headers: { "Authorization": getAuthHeader() }
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data.success) return null;
    updatePanelAccess(data.panelAccess);
    const wasNoobz = noobzRunning;
    const wasXray = xrayRunning;
    const wasHaproxy = haproxyRunning;
    const wasNginx = nginxRunning;
    noobzRunning = data.services?.noobz?.running === true;
    xrayRunning = data.services?.xray?.running === true;
    haproxyRunning = data.services?.haproxy?.running === true;
    nginxRunning = data.services?.nginx?.running === true;
    if (wasNoobz !== noobzRunning || wasXray !== xrayRunning || wasHaproxy !== haproxyRunning || wasNginx !== nginxRunning) {
      applyServiceVisibility();
      if (document.getElementById("dashboard").style.display === "block") loadAllUsers();
      if (!wasNoobz && noobzRunning && document.getElementById("settings-view")?.classList.contains("active-view")) loadConfig();
      if (!wasHaproxy && haproxyRunning && document.getElementById("dashboard").style.display === "block") loadHaproxyConfig();
    }
    const banner = document.getElementById("servicesBanner");
    const bannerText = document.getElementById("servicesBannerText");
    if (banner && bannerText) {
      if (data.deadServices && data.deadServices.length > 0) {
        banner.style.display = "flex";
        banner.classList.add("danger");
        bannerText.innerText = "Service tidak berjalan: " + data.deadServices.join(", ");
      } else {
        banner.style.display = "none";
        banner.classList.remove("danger");
      }
    }
    return data;
  } catch (e) {
    return null;
  }
}

function updatePanelAccess(access) {
  if (!access) return;
  const banner = document.getElementById("panelAccessBanner");
  const text = document.getElementById("panelAccessText");
  const link = document.getElementById("panelAccessLink");
  let target;
  try {
    target = new URL(access.panelUrl);
    if (target.protocol !== "https:" || target.username || target.password) return;
  } catch {
    return;
  }
  const pending = access.mode === "bootstrap" && access.pending;
  if (banner) banner.style.display = pending ? "flex" : "none";
  if (link) link.href = target.href;
  if (text && pending) text.textContent = access.ready
    ? "Routing panel siap. Akses awal akan ditutup dan Anda akan dialihkan ke alamat panel. Silakan login kembali bila diminta."
    : "Instalasi selesai. Akses awal tetap tersedia sampai domain panel melalui HAProxy/Cloudflare Tunnel siap. Atur route domain sebelum berpindah.";
  if (pending && !panelAccessInterval) {
    panelAccessInterval = setInterval(async () => {
      try {
        const response = await fetchWithRetry(API + "/api/installer/status", { headers: { "Authorization": getAuthHeader() } });
        if (!response.ok) return;
        const data = await response.json();
        if (data.success) updatePanelAccess(data.panelAccess);
      } catch {}
    }, 3000);
  }
  if (!pending && panelAccessInterval) {
    clearInterval(panelAccessInterval);
    panelAccessInterval = null;
  }
  if (pending && access.ready && target.origin !== window.location.origin && !panelRedirectTimer) {
    panelRedirectTimer = setTimeout(() => window.location.assign(target.href), 1000);
  }
}

async function startSystemRefresh() {
  if (systemInterval) clearInterval(systemInterval);
  systemInterval = setInterval(() => {
    const systemView = document.getElementById("system-view");
    if (systemView && systemView.classList.contains("active-view") && API) {
      loadSystemMetrics();
    }
  }, 2000);
}

function stopSystemRefresh() {
  if (systemInterval) {
    clearInterval(systemInterval);
    systemInterval = null;
  }
}

async function tryResumeSession() {
  DarkSwal.fire({
    title: "Loading...",
    text: "Memulihkan sesi",
    allowOutsideClick: false,
    didOpen: () => { DarkSwal.showLoading(); }
  });
  try {
    const res = await fetch(API + "/api/check", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": getAuthHeader()
      },
      body: JSON.stringify({ refreshToken: REFRESH_TOKEN })
    });
    if (!res.ok) throw new Error("Session invalid");
    const data = await res.json();
    if (!data.success) throw new Error("Session invalid");
    persistTokens(data.accessToken, data.refreshToken);
    await bootAfterAuth();
    DarkSwal.close();
    startTokenRefresh();
  } catch (e) {
    clearSession();
    showLoginScreen();
    DarkSwal.close();
  }
}

async function bootAfterAuth() {
  const status = await refreshServicesStatus();
  if (!status) {
    if (!ACCESS_TOKEN) return;
    showDashboard();
    const banner = document.getElementById("servicesBanner");
    const bannerText = document.getElementById("servicesBannerText");
    if (banner && bannerText) {
      banner.style.display = "flex";
      banner.classList.add("danger");
      bannerText.innerText = "Status server tidak dapat diperiksa. Gunakan Refresh untuk mencoba lagi.";
    }
    await loadAllUsers();
    await loadVnstat();
    startAutoRefresh();
    startServicesStatusRefresh();
    return;
  }
  if (!status.installed) {
    showSetupScreen();
    startServicesStatusRefresh();
    return;
  }
  showDashboard();
  await loadAllUsers();
  await loadVnstat();
  if (haproxyRunning) await loadHaproxyConfig();
  startAutoRefresh();
  startServicesStatusRefresh();
}

async function connectAPI() {
  const authInp = document.getElementById("authInput");
  const password = authInp.value.trim();
  if (!password) {
    DarkSwal.fire({ icon: "warning", title: "Password required", text: "Masukkan password terlebih dahulu" });
    return;
  }
  API = window.location.protocol + "//" + window.location.host + "/panel";
  DarkSwal.fire({
    title: "Loading...",
    text: "Menyiapkan Dashboard",
    allowOutsideClick: false,
    didOpen: () => { DarkSwal.showLoading(); }
  });
  try {
    const res = await fetch(API + "/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || "Login failed");
    }
    persistTokens(data.accessToken, data.refreshToken);
    authInp.value = "";
    await bootAfterAuth();
    DarkSwal.close();
    startTokenRefresh();
  } catch (err) {
    clearSession();
    DarkSwal.fire({
      icon: "error",
      title: "Login failed",
      text: err.message || "Password salah atau koneksi gagal"
    });
  }
}

function startAutoRefresh() {
  if (refreshInterval) clearInterval(refreshInterval);
  refreshInterval = setInterval(() => {
    const dashboardView = document.getElementById("dashboard-view");
    if (dashboardView && dashboardView.classList.contains("active-view") && API) {
      loadAllUsers();
      loadVnstat();
    }
  }, 5000);
}

function startTokenRefresh() {
  if (tokenRefreshInterval) clearInterval(tokenRefreshInterval);
  tokenRefreshInterval = setInterval(refreshAccessToken, 3 * 60 * 1000);
}

function startServicesStatusRefresh() {
  if (servicesStatusInterval) clearInterval(servicesStatusInterval);
  servicesStatusInterval = setInterval(() => {
    if (API) refreshServicesStatus();
  }, 30000);
}

function switchTab(element, viewId) {
  if (viewId === "create-view" && !noobzRunning && !xrayRunning) return;
  if (viewId === "logs-view" && !xrayRunning && !nginxRunning && !haproxyRunning) return;
  document.querySelectorAll(".nav-item").forEach((el) => el.classList.remove("active-nav"));
  element.classList.add("active-nav");
  document.querySelectorAll(".view-section").forEach((view) => view.classList.remove("active-view"));
  document.getElementById(viewId).classList.add("active-view");
  document.getElementById("panelTitle").innerText = element.innerText;
  if (viewId === "dashboard-view" && API) {
    loadAllUsers();
    loadVnstat();
    refreshServicesStatus();
  }
  if (viewId === "system-view" && API) {
    loadSystemMetrics();
    startSystemRefresh();
  } else {
    stopSystemRefresh();
  }
  if (viewId === "settings-view" && API) {
    if (noobzRunning) loadConfig();
    if (haproxyRunning) loadHaproxyConfig();
  }
  if (viewId === "logs-view" && API) {
    const services = { xray: xrayRunning, nginx: nginxRunning, haproxy: haproxyRunning };
    const tab = services[activeLogTab] ? activeLogTab : Object.keys(services).find((service) => services[service]);
    if (tab) switchLogTab(tab);
    startLogsRefresh();
  } else {
    stopLogsRefresh();
  }
  if (window.innerWidth <= 992) {
    document.getElementById("sidebar").classList.remove("open");
  }
}

function onCreateServiceChange() {
  const checked = document.querySelector('input[name="createService"]:checked');
  const service = checked && !checked.disabled ? checked.value : "";
  document.getElementById("createVpnForm").style.display = service === "noobz" && noobzRunning ? "block" : "none";
  document.getElementById("createXrayForm").style.display = service === "xray" && xrayRunning ? "block" : "none";
  document.getElementById("serviceCardVpn").classList.toggle("active", service === "noobz");
  document.getElementById("serviceCardXray").classList.toggle("active", service === "xray");
}

function formatUsageCell(user) {
  const up = user.up || 0;
  const down = user.down || 0;
  const total = up + down;
  if (total === 0) {
    return `<span style="color: var(--muted);">0 B</span>`;
  }
  return `
    <div style="display: flex; flex-direction: column; gap: 3px;">
      <span style="color: #f59e0b; font-weight: 700; font-size: 15px; letter-spacing: 0.5px;">${formatBytes(total)}</span>
      <div style="display: flex; gap: 10px; font-size: 11px; color: var(--muted); font-weight: 500;">
        <span><span style="color: #3b82f6; font-weight: bold;">↑</span> ${formatBytes(up)}</span>
        <span><span style="color: #10b981; font-weight: bold;">↓</span> ${formatBytes(down)}</span>
      </div>
    </div>
  `;
}

async function loadVnstat() {
  try {
    const res = await fetchWithRetry(API + "/api/system/vnstat", {
      headers: { "Authorization": getAuthHeader() }
    });
    if (!res.ok) return;
    const data = await res.json();
    if (!data.success) return;
    const iface = data.interfaces?.[0];
    if (!iface) return;
    document.getElementById("vnstatToday").innerText = formatBytes(iface.today.total);
    document.getElementById("vnstatTodayTx").innerText = formatBytes(iface.today.tx);
    document.getElementById("vnstatTodayRx").innerText = formatBytes(iface.today.rx);
    document.getElementById("vnstatMonth").innerText = formatBytes(iface.month.total);
    document.getElementById("vnstatMonthTx").innerText = formatBytes(iface.month.tx);
    document.getElementById("vnstatMonthRx").innerText = formatBytes(iface.month.rx);
    document.getElementById("vnstatYear").innerText = formatBytes(iface.year.total);
    document.getElementById("vnstatYearTx").innerText = formatBytes(iface.year.tx);
    document.getElementById("vnstatYearRx").innerText = formatBytes(iface.year.rx);
    document.getElementById("vnstatAllTime").innerText = formatBytes(iface.allTime.total);
    document.getElementById("vnstatAllTimeTx").innerText = formatBytes(iface.allTime.tx);
    document.getElementById("vnstatAllTimeRx").innerText = formatBytes(iface.allTime.rx);
    const upd = data.updated;
    if (upd && upd.date) {
      const d = upd.date;
      const t = upd.time || {};
      document.getElementById("vnstatUpdated").innerText =
        `Updated: ${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")} ` +
        `${String(t.hour || 0).padStart(2, "0")}:${String(t.minute || 0).padStart(2, "0")}`;
    }
  } catch (e) {}
}

async function loadSystemMetrics() {
  try {
    const res = await fetchWithRetry(API + "/api/system/metrics", {
      headers: { "Authorization": getAuthHeader() }
    });
    if (!res.ok) return;
    const data = await res.json();
    if (!data.success) return;
    const cpuUsage = data.cpu?.usage || 0;
    const memPercent = data.memory?.percent || 0;
    const firstDisk = (data.disks && data.disks.length > 0) ? data.disks[0] : null;
    const diskPercent = firstDisk ? firstDisk.percent : 0;
    document.getElementById("sysCpu").innerText = cpuUsage.toFixed(1) + "%";
    document.getElementById("sysMem").innerText = memPercent.toFixed(1) + "%";
    document.getElementById("sysDisk").innerText = diskPercent.toFixed(1) + "%";
    document.getElementById("sysUptime").innerText = formatUptime(data.uptime || 0);
    setProgressBar("sysCpuBar", cpuUsage);
    setProgressBar("sysMemBar", memPercent);
    setProgressBar("sysDiskBar", diskPercent);
    document.getElementById("sysCores").innerText = data.cpu?.cores || "-";
    document.getElementById("sysCpuDetail").innerText = cpuUsage.toFixed(2) + "%";
    const la = data.cpu?.loadAvg || {};
    document.getElementById("sysLoadAvg").innerText = `${(la.m1 || 0).toFixed(2)} / ${(la.m5 || 0).toFixed(2)} / ${(la.m15 || 0).toFixed(2)}`;
    document.getElementById("sysMemTotal").innerText = formatBytes(data.memory?.total || 0);
    document.getElementById("sysMemUsed").innerText = formatBytes(data.memory?.used || 0);
    document.getElementById("sysMemFree").innerText = formatBytes(data.memory?.free || 0);
    const diskList = document.getElementById("sysDiskList");
    if (data.disks && data.disks.length > 0) {
      diskList.innerHTML = data.disks.map((d) => `
        <div class="stat-row">
          <span class="stat-row-label">${escapeHtml(d.target)} <span style="color: var(--muted); font-size: 12px;">(${escapeHtml(d.source)})</span></span>
          <span class="stat-row-value">${formatBytes(d.used)} / ${formatBytes(d.total)} (${escapeHtml(d.percent)})%</span>
        </div>
      `).join("");
    } else {
      diskList.innerHTML = `<div style="color: var(--muted); font-size: 14px;">Tidak ada data disk</div>`;
    }
    document.getElementById("sysHostname").innerText = data.system?.hostname || "-";
    document.getElementById("sysPlatform").innerText = data.system?.platform || "-";
    document.getElementById("sysArch").innerText = data.system?.arch || "-";
    document.getElementById("sysRelease").innerText = data.system?.release || "-";
  } catch (e) {}
}

async function loadAllUsers() {
  try {
    const results = await Promise.all([
      noobzRunning ? fetchWithRetry(API + "/api/services/noobz/users", { headers: { "Authorization": getAuthHeader() } }).catch(() => null) : Promise.resolve(null),
      xrayRunning ? fetchWithRetry(API + "/api/services/xray/users", { headers: { "Authorization": getAuthHeader() } }).catch(() => null) : Promise.resolve(null)
    ]);
    const noobzRes = results[0];
    const xrayRes = results[1];
    if (noobzRes && noobzRes.ok) {
      const d = await noobzRes.json();
      if (d.success) {
        cachedUsers = d.users.map((u) => ({
          username: u.username,
          password: u.password,
          isBlocked: u.isBlocked,
          deviceOnline: String(u.deviceOnline),
          devicesLimit: u.devicesLimit,
          isOnline: u.isOnline,
          isExpired: u.isExpired,
          expired: u.expiredText,
          bandwidth: u.bandwidth,
          issued: u.issued,
          up: u.up,
          down: u.down
        }));
      }
    }
    if (xrayRes && xrayRes.ok) {
      const d = await xrayRes.json();
      if (d.success) xrayCurrentUsers = d.users;
    }
    if (!noobzRunning) cachedUsers = [];
    if (!xrayRunning) xrayCurrentUsers = [];
    rebuildCombinedUsers();
    updateDashboardCards();
    filterUsers();
  } catch (e) {}
}

function rebuildCombinedUsers() {
  combinedUsers = [
    ...(noobzRunning ? cachedUsers : []).map((u) => ({
      service: "noobz",
      username: u.username,
      isBlocked: u.isBlocked,
      deviceOnline: u.deviceOnline,
      isOnline: u.isOnline,
      isExpired: u.isExpired,
      expired: u.expired,
      bandwidth: u.bandwidth,
      up: u.up,
      down: u.down
    })),
    ...(xrayRunning ? xrayCurrentUsers : []).map((u) => ({
      service: "xray",
      username: u.username,
      isBlocked: u.isBlocked,
      deviceOnline: String(u.deviceOnline || 0),
      isOnline: u.isOnline,
      isExpired: u.isExpired,
      expired: u.expiredText,
      bandwidth: u.bandwidth,
      up: u.up || 0,
      down: u.down || 0
    }))
  ];
  combinedUsers.sort((a, b) => a.username.localeCompare(b.username, undefined, { sensitivity: "base", numeric: true }));
}

function updateDashboardCards() {
  const vpnUsers = noobzRunning ? cachedUsers : [];
  const xrayUsers = xrayRunning ? xrayCurrentUsers : [];
  const vpnCount = vpnUsers.length;
  const xrayCount = xrayUsers.length;
  const vpnOnline = vpnUsers.filter((u) => u.isOnline).length;
  const xrayOnline = xrayUsers.filter((u) => u.isOnline).length;
  const vpnBlocked = vpnUsers.filter((u) => u.isBlocked && !u.isExpired).length;
  const xrayBlocked = xrayUsers.filter((u) => u.isBlocked && !u.isExpired).length;
  document.getElementById("totalUsers").innerText = vpnCount + xrayCount;
  document.getElementById("onlineUsers").innerText = vpnOnline + xrayOnline;
  document.getElementById("blockedUsers").innerText = vpnBlocked + xrayBlocked;
  const breakdown = (vpn, xray) => [
    noobzRunning ? `<span class="vpn-tag">Noobz: ${vpn}</span>` : "",
    xrayRunning ? `<span class="xray-tag">Xray: ${xray}</span>` : ""
  ].filter(Boolean).join(" · ");
  document.getElementById("totalBreakdown").innerHTML = breakdown(vpnCount, xrayCount);
  document.getElementById("onlineBreakdown").innerHTML = breakdown(vpnOnline, xrayOnline);
  document.getElementById("blockedBreakdown").innerHTML = breakdown(vpnBlocked, xrayBlocked);
}

function renderCombinedTable(users) {
  const tbody = document.getElementById("usersTable");
  if (users.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--muted);">Tidak ada data user terdaftar</td></tr>`;
    return;
  }
  tbody.innerHTML = users.map((u) => {
    let statusBadge;
    if (u.isExpired) {
      statusBadge = `<span class="badge badge-blocked">❌ Expired</span>`;
    } else if (u.isBlocked) {
      statusBadge = `<span class="badge badge-blocked">❌ Blocked</span>`;
    } else {
      statusBadge = `<span class="badge badge-active">✔ Active</span>`;
    }
    const onlineBadge = u.isOnline
      ? `<span class="badge badge-online">🟢 Online (${escapeHtml(u.deviceOnline)})</span>`
      : `<span class="badge badge-offline">⚪ Offline</span>`;
    const serviceBadge = u.service === "xray"
      ? `<span class="badge-service badge-service-xray">Xray</span>`
      : `<span class="badge-service badge-service-vpn">Noobz</span>`;
    return `
      <tr>
        <td>${serviceBadge}</td>
        <td><span style="font-weight:600; color:#e2e8f0;">${escapeHtml(u.username)}</span></td>
        <td>${statusBadge}</td>
        <td>${onlineBadge}</td>
        <td>${formatUsageCell(u)}</td>
        <td><span style="color:#cbd5e1; font-size:14px;">${escapeHtml(u.expired)}</span></td>
        <td><button type="button" class="action" data-manage-service="${escapeHtml(u.service)}" data-manage-username="${escapeHtml(u.username)}">Manage</button></td>
      </tr>
    `;
  }).join("");
}

function filterUsers() {
  const query = (document.getElementById("searchInput").value || "").toLowerCase();
  const filtered = combinedUsers.filter((u) => {
    const matchesQuery = u.username.toLowerCase().includes(query);
    const matchesService = serviceFilterValue === "all" || u.service === serviceFilterValue;
    return matchesQuery && matchesService;
  });
  renderCombinedTable(filtered);
}

function openManageByService(service, username) {
  if (service === "xray" && xrayRunning) xrayOpenManageModal(username);
  else if (service === "noobz" && noobzRunning) openManageModal(username);
}

async function openManageModal(username) {
  if (!noobzRunning) return;
  currentSelectedUser = username;
  const user = cachedUsers.find((u) => u.username === username);
  if (!user) {
    try {
      const res = await fetchWithRetry(`${API}/api/services/noobz/users/${encodeURIComponent(username)}`, {
        headers: { "Authorization": getAuthHeader() }
      });
      if (!res.ok) return;
      const result = await res.json();
      if (noobzRunning && result.success && result.data) {
        populateModal(result.data);
        document.getElementById("manageModal").style.display = "flex";
        return;
      }
    } catch (e) {}
    DarkSwal.fire({ icon: "error", title: "Oops...", text: "Invalid load user data" });
    return;
  }
  populateModal(user);
  document.getElementById("manageModal").style.display = "flex";
}

function populateModal(uData) {
  document.getElementById("m_title").innerText = uData.username || currentSelectedUser;
  let statusText;
  if (uData.isExpired) statusText = "Expired";
  else if (uData.isBlocked) statusText = "Blocked";
  else statusText = "Active";
  document.getElementById("m_status").innerText = statusText;
  document.getElementById("m_pass").innerText = uData.password || "-";
  document.getElementById("m_blocked").innerText = uData.isBlocked ? "Yes" : "No";
  const expired = uData.expiredText ?? uData.expired;
  document.getElementById("m_expired").innerText = uData.isExpired ? "Expired" : (expired === 0 ? "Unlimited" : String(expired ?? "Unlimited"));
  document.getElementById("m_bandwidth").innerText = uData.bandwidth || "Unlimited";
  document.getElementById("m_devices").innerText = uData.devices || uData.devicesLimit || "Unlimited";
  document.getElementById("m_issued").innerText = uData.issued || "-";
  const totalBytes = (uData.up || 0) + (uData.down || 0);
  document.getElementById("m_bytes").innerText = formatBytes(totalBytes);
  document.getElementById("m_online").innerText = uData.isOnline ? `${uData.deviceOnline} devices` : "-";
  currentBlockState = uData.isBlocked;
  document.getElementById("btnBlock").innerText = currentBlockState ? "Unblock Account" : "Block Account";
}

function closeModal() {
  document.getElementById("manageModal").style.display = "none";
}

async function handleCreateVpn(e) {
  e.preventDefault();
  if (!noobzRunning) {
    DarkSwal.fire({ icon: "warning", title: "NoobzVPN tidak berjalan", text: "Service NoobzVPN tidak aktif." });
    return;
  }
  const payload = {
    username: document.getElementById("c_user").value.trim(),
    password: document.getElementById("c_pass").value.trim()
  };
  const exp = document.getElementById("c_exp").value.trim();
  const dev = document.getElementById("c_dev").value.trim();
  const band = document.getElementById("c_band").value.trim();
  if (exp) payload.expired = exp;
  if (dev) payload.devicesLimit = Number(dev);
  if (band) payload.bandwidth = band;
  DarkSwal.fire({ title: "Creating user", didOpen: () => { DarkSwal.showLoading(); } });
  try {
    const res = await fetchWithRetry(API + "/api/services/noobz/users", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": getAuthHeader()
      },
      body: JSON.stringify(payload)
    });
    let data;
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal membuat user (mungkin username sudah ada)" });
      return;
    }
    if (data.success) {
      DarkSwal.fire({ icon: "success", title: "Berhasil!", text: data.message });
      document.getElementById("createVpnForm").reset();
      switchTab(document.querySelectorAll(".nav-item")[0], "dashboard-view");
    } else {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal membuat user" });
    }
  } catch (err) {
    DarkSwal.fire({ icon: "error", title: "Error", text: "Network payload failed" });
  }
}

async function handleCreateXray(e) {
  e.preventDefault();
  if (!xrayRunning) {
    DarkSwal.fire({ icon: "warning", title: "Xray tidak berjalan", text: "Service Xray tidak aktif." });
    return;
  }
  const username = document.getElementById("xc_user").value.trim();
  if (!username) {
    DarkSwal.fire({ icon: "warning", title: "Username required", text: "Masukkan username terlebih dahulu" });
    return;
  }
  const protocols = [];
  if (document.getElementById("xc_p_vless").checked) protocols.push("vless");
  if (document.getElementById("xc_p_vmess").checked) protocols.push("vmess");
  if (document.getElementById("xc_p_trojan").checked) protocols.push("trojan");
  if (protocols.length === 0) {
    DarkSwal.fire({ icon: "warning", title: "Protocol required", text: "Pilih minimal satu protocol" });
    return;
  }
  const payload = { username, protocols };
  const exp = document.getElementById("xc_exp").value.trim();
  const dev = document.getElementById("xc_dev").value.trim();
  const band = document.getElementById("xc_band").value.trim();
  if (exp) payload.expired = exp;
  if (dev) payload.devicesLimit = dev;
  if (band) payload.bandwidth = band;
  DarkSwal.fire({ title: "Creating xray user", didOpen: () => { DarkSwal.showLoading(); } });
  try {
    const res = await fetchWithRetry(API + "/api/services/xray/users", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": getAuthHeader()
      },
      body: JSON.stringify(payload)
    });
    let data;
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal membuat user (mungkin username sudah ada)" });
      return;
    }
    if (data.success) {
      DarkSwal.fire({ icon: "success", title: "Berhasil!", text: "User created successfully" });
      document.getElementById("createXrayForm").reset();
      switchTab(document.querySelectorAll(".nav-item")[0], "dashboard-view");
    } else {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal membuat user" });
    }
  } catch (err) {
    DarkSwal.fire({ icon: "error", title: "Error", text: "Network payload failed" });
  }
}

async function executeAction(endpointPattern) {
  const confirmResult = await DarkSwal.fire({
    title: "Apakah anda yakin?",
    text: `Tindakan '${endpointPattern}' akan dijalankan pada user ${currentSelectedUser}`,
    icon: "warning",
    showCancelButton: true,
    confirmButtonText: "Ya, Jalankan!",
    cancelButtonText: "Batal"
  });
  if (!confirmResult.isConfirmed) return;
  DarkSwal.fire({ title: "Processing Command", didOpen: () => { DarkSwal.showLoading(); } });
  try {
    const res = await fetchWithRetry(`${API}/api/services/noobz/users/${encodeURIComponent(currentSelectedUser)}/${endpointPattern}`, {
      method: "POST",
      headers: { "Authorization": getAuthHeader() }
    });
    let data;
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal menjalankan aksi" });
      return;
    }
    if (data.success) {
      DarkSwal.fire({ icon: "success", title: "Sukses", text: data.message });
      loadAllUsers();
      closeModal();
    } else {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal menjalankan aksi" });
    }
  } catch (e) {
    DarkSwal.fire({ icon: "error", title: "Error", text: "Network payload failed" });
  }
}

async function actionToggleBlock() {
  DarkSwal.fire({ title: "Processing block rules", didOpen: () => { DarkSwal.showLoading(); } });
  try {
    const res = await fetchWithRetry(`${API}/api/services/noobz/users/${encodeURIComponent(currentSelectedUser)}/toggle-block`, {
      method: "POST",
      headers: { "Authorization": getAuthHeader() }
    });
    let data;
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal merubah status blokir" });
      return;
    }
    if (data.success) {
      DarkSwal.fire({ icon: "success", title: "Sukses", text: data.message });
      loadAllUsers();
      closeModal();
    } else {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal merubah status blokir" });
    }
  } catch (e) {
    DarkSwal.fire({ icon: "error", title: "Error", text: "Network payload failed" });
  }
}

async function actionRename() {
  const { value: newName } = await DarkSwal.fire({
    title: "Rename Account",
    html: `
      <div class="swal-form-container">
        <div class="swal-form-group">
          <label>Nama Pengguna Baru untuk: <span style="color:var(--primary); font-weight:600;">${escapeHtml(currentSelectedUser)}</span></label>
          <input id="swal-input-rename" class="swal-custom-input" placeholder="Masukkan nama user baru" value="" autocomplete="off">
        </div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: "Ubah Nama",
    cancelButtonText: "Batal",
    focusConfirm: false,
    preConfirm: () => {
      const val = document.getElementById("swal-input-rename").value.trim();
      if (!val) {
        Swal.showValidationMessage("Nama baru tidak boleh kosong!");
        return false;
      }
      return val;
    }
  });
  if (!newName) return;
  DarkSwal.fire({ title: "Renaming account", didOpen: () => { DarkSwal.showLoading(); } });
  try {
    const res = await fetchWithRetry(`${API}/api/services/noobz/users/${encodeURIComponent(currentSelectedUser)}/rename`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "Authorization": getAuthHeader()
      },
      body: JSON.stringify({ newUsername: newName.trim() })
    });
    let data;
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal mengubah nama" });
      return;
    }
    if (data.success) {
      DarkSwal.fire({ icon: "success", title: "Berhasil", text: data.message });
      closeModal();
      loadAllUsers();
    } else {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal mengubah nama" });
    }
  } catch (e) {
    DarkSwal.fire({ icon: "error", title: "Error", text: "Network payload failed" });
  }
}

async function actionEdit() {
  const { value: formValues } = await DarkSwal.fire({
    title: "Edit Rules Capability",
    html: `
      <div style="text-align: left; font-size: 13px; color: var(--muted); margin-bottom: 15px; border-left: 3px solid var(--primary); padding-left: 10px; line-height: 1.5;">
        Kosongkan jika tidak ingin diubah. Aturan baru akan langsung menggantikan nilai lama
      </div>
      <div class="swal-form-container">
        <div class="swal-form-group">
          <label>Password Baru</label>
          <div class="password-wrap no-margin">
            <input id="swal-input-pass" class="swal-custom-input" placeholder="e.g., password" autocomplete="off">
            <button type="button" class="password-toggle" onclick="togglePasswordVisibility('swal-input-pass', this)" aria-label="Show password">
              <svg class="eye-open" viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
              <svg class="eye-closed" viewBox="0 0 24 24"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
            </button>
          </div>
        </div>
        <div class="swal-form-group">
          <label>Expired Baru (Days / Date)</label>
          <input id="swal-input-exp" class="swal-custom-input" placeholder="e.g., 30" autocomplete="off">
        </div>
        <div class="swal-form-group">
          <label>Limit Device Baru</label>
          <input id="swal-input-dev" type="number" class="swal-custom-input" placeholder="e.g., 2" autocomplete="off">
        </div>
        <div class="swal-form-group">
          <label>Limit Bandwidth Baru</label>
          <input id="swal-input-band" class="swal-custom-input" placeholder="e.g., 100G" autocomplete="off">
        </div>
      </div>
    `,
    focusConfirm: false,
    showCancelButton: true,
    confirmButtonText: "Simpan Perubahan",
    cancelButtonText: "Batal",
    preConfirm: () => {
      return {
        password: document.getElementById("swal-input-pass").value.trim(),
        expired: document.getElementById("swal-input-exp").value.trim(),
        devicesLimit: document.getElementById("swal-input-dev").value.trim(),
        bandwidth: document.getElementById("swal-input-band").value.trim()
      };
    }
  });
  if (!formValues) return;
  const payload = {};
  if (formValues.password) payload.password = formValues.password;
  if (formValues.expired) payload.expired = formValues.expired;
  if (formValues.devicesLimit) payload.devicesLimit = Number(formValues.devicesLimit);
  if (formValues.bandwidth) payload.bandwidth = formValues.bandwidth;
  if (Object.keys(payload).length === 0) return;
  DarkSwal.fire({ title: "Updating properties", didOpen: () => { DarkSwal.showLoading(); } });
  try {
    const res = await fetchWithRetry(`${API}/api/services/noobz/users/${encodeURIComponent(currentSelectedUser)}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "Authorization": getAuthHeader()
      },
      body: JSON.stringify(payload)
    });
    let data;
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal memperbarui aturan akun" });
      return;
    }
    if (data.success) {
      DarkSwal.fire({ icon: "success", title: "Berhasil", text: data.message });
      loadAllUsers();
      closeModal();
    } else {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal memperbarui aturan akun" });
    }
  } catch (e) {
    DarkSwal.fire({ icon: "error", title: "Error", text: "Network payload failed" });
  }
}

async function actionDelete() {
  const confirmResult = await DarkSwal.fire({
    title: "Hapus Akun Permanen?",
    text: `Akun ${currentSelectedUser} akan dihapus secara permanen. Tindakan tidak bisa dibatalkan`,
    icon: "warning",
    showCancelButton: true,
    confirmButtonText: "Ya, Hapus Akun!",
    cancelButtonText: "Batal",
    confirmButtonColor: "#ef4444"
  });
  if (!confirmResult.isConfirmed) return;
  DarkSwal.fire({ title: "Removing account target", didOpen: () => { DarkSwal.showLoading(); } });
  try {
    const res = await fetchWithRetry(`${API}/api/services/noobz/users/${encodeURIComponent(currentSelectedUser)}`, {
      method: "DELETE",
      headers: { "Authorization": getAuthHeader() }
    });
    let data;
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal menghapus akun" });
      return;
    }
    if (data.success) {
      DarkSwal.fire({ icon: "success", title: "Terhapus", text: data.message });
      closeModal();
      loadAllUsers();
    } else {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal menghapus akun" });
    }
  } catch (e) {
    DarkSwal.fire({ icon: "error", title: "Error", text: "Network payload failed" });
  }
}

async function disconnectAPI() {
  const confirmResult = await DarkSwal.fire({
    title: "Disconnect VPS?",
    text: "Anda akan keluar dari dashboard manajemen saat ini",
    icon: "question",
    showCancelButton: true,
    confirmButtonText: "Ya, Keluar",
    cancelButtonText: "Batal"
  });
  if (!confirmResult.isConfirmed) return;
  try {
    await fetch(API + "/api/logout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": getAuthHeader()
      },
      body: JSON.stringify({ refreshToken: REFRESH_TOKEN })
    });
  } catch (e) {}
  clearSession();
  showLoginScreen();
}

async function loadConfig() {
  if (!noobzRunning) return;
  try {
    const res = await fetchWithRetry(API + "/api/config", {
      headers: { "Authorization": getAuthHeader() }
    });
    if (!res.ok) return;
    const data = await res.json();
    if (!data.success) {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal memuat config" });
      return;
    }
    const toml = data.data;
    const idMatch = toml.match(/^identifier\s*=\s*"([^"]*)"/m);
    const bannerMatch = toml.match(/^banner\s*=\s*"([^"]*)"/m);
    const lines = toml.split("\n");
    let inPlain = false;
    let inSsl = false;
    let plainPort = "";
    let sslPort = "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith("[tcp_plain]")) { inPlain = true; inSsl = false; continue; }
      if (trimmed.startsWith("[tcp_ssl]")) { inPlain = false; inSsl = true; continue; }
      if (trimmed.startsWith("[")) { inPlain = false; inSsl = false; continue; }
      if (inPlain && trimmed.startsWith("local_host")) {
        const match = trimmed.match(/local_host\s*=\s*\["([^"]+)"\]/);
        if (match) plainPort = match[1];
      } else if (inSsl && trimmed.startsWith("local_host")) {
        const match = trimmed.match(/local_host\s*=\s*\["([^"]+)"\]/);
        if (match) sslPort = match[1];
      }
    }
    document.getElementById("config_identifier").value = idMatch ? idMatch[1] : "";
    document.getElementById("config_banner").value = bannerMatch ? bannerMatch[1] : "";
    document.getElementById("config_plain_port").value = plainPort;
    document.getElementById("config_ssl_port").value = sslPort;
  } catch (e) {
    DarkSwal.fire({ icon: "error", title: "Error", text: "Network config failed" });
  }
}

async function saveConfig() {
  if (!noobzRunning) return;
  const identifier = document.getElementById("config_identifier").value.trim();
  const banner = document.getElementById("config_banner").value.trim();
  const plainPort = document.getElementById("config_plain_port").value.trim();
  const sslPort = document.getElementById("config_ssl_port").value.trim();
  if (!identifier && !banner && !plainPort && !sslPort) {
    DarkSwal.fire({ icon: "warning", title: "Tidak Ada Perubahan", text: "Isi salah satu form terlebih dahulu" });
    return;
  }
  const confirmResult = await DarkSwal.fire({
    title: "Simpan Perubahan?",
    text: "Server akan direstart setelah perubahan disimpan",
    icon: "warning",
    showCancelButton: true,
    confirmButtonText: "Ya, Simpan",
    cancelButtonText: "Batal"
  });
  if (!confirmResult.isConfirmed) return;
  DarkSwal.fire({ title: "Menyimpan config", didOpen: () => { DarkSwal.showLoading(); } });
  const payload = {};
  if (identifier) payload.identifier = identifier;
  if (banner) payload.banner = banner;
  if (plainPort) payload.tcpPlainPort = plainPort;
  if (sslPort) payload.tcpSslPort = sslPort;
  try {
    const res = await fetchWithRetry(API + "/api/config", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "Authorization": getAuthHeader()
      },
      body: JSON.stringify(payload)
    });
    let data;
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal menyimpan config" });
      return;
    }
    if (data.success) {
      DarkSwal.fire({ icon: "success", title: "Berhasil", text: data.message });
      loadConfig();
    } else {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal menyimpan config" });
    }
  } catch (e) {
    DarkSwal.fire({ icon: "error", title: "Error", text: "Invalid connect to server" });
  }
}

async function loadHaproxyConfig() {
  try {
    const res = await fetchWithRetry(API + "/api/server/config", { headers: { "Authorization": getAuthHeader() } });
    if (!res.ok) return;
    const data = await res.json();
    if (data.success) {
      document.getElementById("haproxy_port_nontls").value = data.portNonTls;
      document.getElementById("haproxy_port_tls").value = data.portTls;
      document.getElementById("haproxy_domain").value = data.domain;
      document.getElementById("xray_ns_domain").value = data.nsDomain || "";
      haproxyPortNonTls = String(data.portNonTls);
      haproxyPortTls = String(data.portTls);
      haproxyDomain = data.domain || "";
    }
  } catch (e) {}
}

async function saveHaproxyPorts() {
  if (!haproxyRunning) {
    DarkSwal.fire({ icon: "warning", title: "Service belum siap", text: "Instalasi belum selesai atau HAProxy tidak berjalan." });
    return;
  }
  const portNonTls = document.getElementById("haproxy_port_nontls").value.trim();
  const portTls = document.getElementById("haproxy_port_tls").value.trim();
  if (!portNonTls || !portTls) {
    DarkSwal.fire({ icon: "warning", title: "Peringatan", text: "Port tidak boleh kosong" });
    return;
  }
  if (portNonTls === portTls) {
    DarkSwal.fire({ icon: "warning", title: "Peringatan", text: "Port Non-TLS dan TLS tidak boleh sama" });
    return;
  }
  const confirm = await DarkSwal.fire({
    title: "Simpan Port?",
    html: `HAProxy akan direstart dengan port <b>${escapeHtml(portNonTls)}</b> (Non-TLS) dan <b>${escapeHtml(portTls)}</b> (TLS).<br>Domain dan sertifikat <b>tidak berubah</b>.`,
    icon: "warning",
    showCancelButton: true,
    confirmButtonText: "Ya, Simpan",
    cancelButtonText: "Batal"
  });
  if (!confirm.isConfirmed) return;
  DarkSwal.fire({ title: "Memproses...", didOpen: () => { DarkSwal.showLoading(); } });
  try {
    const res = await fetchWithRetry(API + "/api/server/haproxy/ports", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "Authorization": getAuthHeader() },
      body: JSON.stringify({ portNonTls, portTls })
    });
    let data;
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal menyimpan port" });
      return;
    }
    if (data.success) {
      DarkSwal.fire({ icon: "success", title: "Berhasil", text: data.message || "Port tersimpan" });
      loadHaproxyConfig();
    } else {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal menyimpan port" });
    }
  } catch (e) {
    DarkSwal.fire({ icon: "error", title: "Error", text: "Network payload failed" });
  }
}

async function saveNsDomain() {
  if (!xrayRunning) {
    DarkSwal.fire({ icon: "warning", title: "Xray tidak berjalan", text: "Aktifkan service Xray sebelum menyimpan NS Domain." });
    return;
  }
  const input = document.getElementById("xray_ns_domain");
  let nsDomain;
  try {
    const value = input.value.trim().replace(/\.$/, "");
    if (!value || /[\s/:?#@]/.test(value)) throw new Error();
    nsDomain = new URL("http://" + value).hostname.toLowerCase();
    if (nsDomain.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(nsDomain) || /^\d+\.\d+\.\d+\.\d+$/.test(nsDomain)) throw new Error();
  } catch {
    DarkSwal.fire({ icon: "warning", title: "NS Domain tidak valid", text: "Masukkan hostname seperti ns.example.com." });
    return;
  }
  const result = await DarkSwal.fire({
    icon: "warning", title: "Simpan NS Domain?",
    text: `NS Domain DNSTT akan menjadi ${nsDomain}. Service Xray akan direstart.`,
    showCancelButton: true, confirmButtonText: "Ya, Simpan", cancelButtonText: "Batal"
  });
  if (!result.isConfirmed) return;
  const button = document.getElementById("saveNsDomainBtn");
  button.disabled = true;
  DarkSwal.fire({ title: "Menyimpan NS Domain", didOpen: () => DarkSwal.showLoading() });
  try {
    const response = await fetchWithRetry(API + "/api/server/dnstt/ns-domain", {
      method: "PUT", headers: { "Content-Type": "application/json", "Authorization": getAuthHeader() },
      body: JSON.stringify({ nsDomain })
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.message || "Gagal menyimpan NS Domain");
    input.value = data.nsDomain;
    DarkSwal.fire({ icon: "success", title: "Berhasil", text: data.message });
  } catch (error) {
    DarkSwal.fire({ icon: "error", title: "Gagal", text: error.message || "Gagal menghubungi server" });
  } finally {
    button.disabled = false;
  }
}

async function saveHaproxyDomain() {
  if (!haproxyRunning) {
    DarkSwal.fire({ icon: "warning", title: "Service belum siap", text: "Instalasi belum selesai atau HAProxy tidak berjalan." });
    return;
  }
  const domain = document.getElementById("haproxy_domain").value.trim();
  if (!domain) {
    DarkSwal.fire({ icon: "warning", title: "Peringatan", text: "Domain tidak boleh kosong" });
    return;
  }
  const confirm = await DarkSwal.fire({
    title: "Simpan Domain?",
    html: `Domain akan diubah menjadi <b>${escapeHtml(domain)}</b>.<br>Sistem akan <b>otomatis mengambil sertifikat dari Let's Encrypt</b>.<br><br>Pastikan domain sudah mengarah ke IP server ini dan port 80 dapat diakses publik`,
    icon: "warning",
    showCancelButton: true,
    confirmButtonText: "Ya, Simpan",
    cancelButtonText: "Batal"
  });
  if (!confirm.isConfirmed) return;
  DarkSwal.fire({ title: "Memproses...", didOpen: () => { DarkSwal.showLoading(); } });
  try {
    const res = await fetchWithRetry(API + "/api/server/domain", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "Authorization": getAuthHeader() },
      body: JSON.stringify({ domain })
    });
    let data;
    try { data = await res.json(); } catch (e) { data = {}; }
    if (res.status === 422 && data.certbotFailed) {
      DarkSwal.fire({
        icon: "warning",
        title: "Gagal Ambil Sertifikat ACME",
        html: `
          <div style="text-align: left; line-height: 1.6; font-size: 13px;">
            Sistem gagal mengambil sertifikat SSL dari Let's Encrypt untuk domain <b style="color: #60a5fa;">${escapeHtml(data.domain)}</b>.<br><br>
            <b>Kemungkinan penyebab:</b>
            <ul style="margin: 8px 0 8px 20px; padding: 0;">
              <li>DNS domain belum mengarah ke IP server ini</li>
              <li>Port 80 tidak dapat diakses dari publik</li>
              <li>Domain belum propagasi penuh</li>
            </ul>
            <br>
            Domain lama tetap aktif. Perbaiki DNS/firewall lalu coba lagi.
          </div>
        `,
        confirmButtonText: "Tutup"
      });
      return;
    }
    if (!res.ok) {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal menyimpan domain" });
      return;
    }
    if (data.success) {
      DarkSwal.fire({ icon: "success", title: "Berhasil", text: data.message || "Domain tersimpan" });
      loadHaproxyConfig();
    } else {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal menyimpan domain" });
    }
  } catch (e) {
    DarkSwal.fire({ icon: "error", title: "Error", text: "Network payload failed" });
  }
}

async function downloadBackup() {
  if (!noobzRunning) return;
  try {
    const res = await fetchWithRetry(API + "/api/backup/download", {
      headers: { "Authorization": getAuthHeader() }
    });
    if (!res.ok) {
      const err = await res.json();
      DarkSwal.fire({ icon: "error", title: "Gagal", text: err.message || "Gagal mengunduh backup" });
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "db_user.json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (e) {
    DarkSwal.fire({ icon: "error", title: "Error", text: "Invalid connect to server" });
  }
}

async function restoreBackup() {
  if (!noobzRunning) return;
  const fileInput = document.getElementById("restoreFileInput");
  if (!fileInput.files || fileInput.files.length === 0) {
    DarkSwal.fire({ icon: "warning", title: "Pilih File", text: "Pilih file JSON backup terlebih dahulu" });
    return;
  }
  const file = fileInput.files[0];
  const reader = new FileReader();
  reader.onload = async function (e) {
    try {
      const jsonData = JSON.parse(e.target.result);
      const confirmResult = await DarkSwal.fire({
        title: "Restore Database?",
        text: "Database saat ini akan ditimpa dan service akan direstart. Lanjutkan?",
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Ya, Restore",
        cancelButtonText: "Batal",
        confirmButtonColor: "#ef4444"
      });
      if (!confirmResult.isConfirmed) return;
      DarkSwal.fire({ title: "Memulihkan database", didOpen: () => { DarkSwal.showLoading(); } });
      const res = await fetchWithRetry(API + "/api/backup/restore", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": getAuthHeader()
        },
        body: JSON.stringify(jsonData)
      });
      let data;
      try { data = await res.json(); } catch (e) { data = {}; }
      if (!res.ok) {
        DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal memulihkan database" });
        return;
      }
      if (data.success) {
        DarkSwal.fire({ icon: "success", title: "Berhasil", text: data.message || "Database berhasil dipulihkan" });
        fileInput.value = "";
        document.getElementById("fileUploadText").textContent = "Klik untuk pilih file JSON";
        document.getElementById("fileUploadArea").classList.remove("has-file");
      } else {
        DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal memulihkan database" });
      }
    } catch (err) {
      DarkSwal.fire({ icon: "error", title: "File Tidak Valid", text: "File JSON tidak valid atau tidak sesuai format." });
    }
  };
  reader.readAsText(file);
}

function xrayOpenManageModal(username) {
  if (!xrayRunning) return;
  xrayCurrentUser = username;
  const user = xrayCurrentUsers.find((u) => u.username === username);
  if (!user) return;
  xrayCurrentUuid = user.uuid;
  xrayCurrentBlockState = user.isBlocked;
  xrayCurrentIssued = user.issued;
  xrayCurrentProtocols = user.protocols || [];
  document.getElementById("xm_title").innerText = user.username;
  let statusText = "Active";
  if (user.isExpired) statusText = "Expired";
  else if (user.isBlocked) statusText = "Blocked";
  document.getElementById("xm_status").innerText = statusText;
  document.getElementById("xm_uuid").innerText = user.uuid;
  document.getElementById("xm_active_devices").innerText = user.deviceOnline > 0 ? `${user.deviceOnline} Online` : "Offline";
  document.getElementById("xm_devices").innerText = user.devicesLimit > 0 ? user.devicesLimit : "Unlimited";
  document.getElementById("xm_bandwidth").innerText = formatBandwidth(user.bandwidth);
  document.getElementById("xm_cumulative").innerText = formatBytes(user.total || 0);
  document.getElementById("xm_issued").innerText = new Date(user.issued).toLocaleString();
  document.getElementById("xm_expired").innerText = user.expiredText;
  document.getElementById("xm_protocols").innerText = (user.protocols || []).join(", ").toUpperCase();
  const upBytes = user.up || 0;
  const downBytes = user.down || 0;
  document.getElementById("xm_bytes").innerHTML = `<span style="color:#3b82f6;">↑ ${formatBytes(upBytes)}</span> / <span style="color:#10b981;">↓ ${formatBytes(downBytes)}</span>`;
  const ipsEl = document.getElementById("xm_ips");
  if (user.activeIps && user.activeIps.length > 0) {
    ipsEl.innerHTML = user.activeIps.map((ip) => `<li>• ${escapeHtml(ip)}</li>`).join("");
  } else {
    ipsEl.innerHTML = `<li style="color: var(--muted);">No active IPs</li>`;
  }
  const reasonWrap = document.getElementById("xm_reason_wrap");
  if (user.isBlocked && user.blockedReason) {
    reasonWrap.style.display = "block";
    document.getElementById("xm_reason").innerText = user.blockedReason;
  } else {
    reasonWrap.style.display = "none";
  }
  document.getElementById("xmBtnBlock").innerText = xrayCurrentBlockState ? "Unblock Account" : "Block Account";
  document.getElementById("xrayManageModal").style.display = "flex";
}

function xrayCloseModal() {
  document.getElementById("xrayManageModal").style.display = "none";
}

function xrayActionCopyLink() {
  if (!xrayRunning) return;
  const domain = haproxyDomain;
  const portNonTls = haproxyPortNonTls;
  const portTls = haproxyPortTls;
  const encUser = encodeURIComponent(xrayCurrentUser);
  let html = '<div data-xray-config style="display: flex; flex-direction: column; gap: 15px; text-align: left; margin-top: 15px; max-height: 60vh; overflow-y: auto; padding-right: 5px;">';
  
  if (xrayCurrentProtocols.includes("vless")) {
    const vlessWsNonTls = `vless://${xrayCurrentUuid}@${domain}:${portNonTls}?type=ws&host=${domain}&path=%2Fvless-ws&security=none#${encUser}-VLESS-WS-NonTLS`;
    const vlessWsTls = `vless://${xrayCurrentUuid}@${domain}:${portTls}?type=ws&host=${domain}&path=%2Fvless-ws&security=tls&sni=${domain}#${encUser}-VLESS-WS-TLS`;
    const vlessH2NonTls = `vless://${xrayCurrentUuid}@${domain}:${portNonTls}?type=httpupgrade&host=${domain}&path=%2Fvless-h2&security=none#${encUser}-VLESS-H2-NonTLS`;
    const vlessH2Tls = `vless://${xrayCurrentUuid}@${domain}:${portTls}?type=httpupgrade&host=${domain}&path=%2Fvless-h2&security=tls&sni=${domain}#${encUser}-VLESS-H2-TLS`;
    
    html += `
      <div style="border: 1px solid var(--border); border-radius: 12px; padding: 15px; background: rgba(255,255,255,0.02);">
        <h4 style="color: #60a5fa; margin-bottom: 10px; font-size: 14px;">VLESS</h4>
        
        <div class="swal-form-group" style="margin-bottom: 10px;">
          <label style="font-size: 12px; color: #94a3b8;">WS Non-TLS (Port ${escapeHtml(portNonTls)})</label>
          <div style="display: flex; gap: 8px;">
            <input type="text" class="swal-custom-input" value="${escapeHtml(vlessWsNonTls)}" readonly style="margin-bottom: 0; font-size: 11px; padding: 0 10px; height: 36px; color: #94a3b8;">
            <button type="button" class="btn-sm btn-primary" data-copy-config style="white-space: nowrap; padding: 0 12px; height: 36px;">Copy</button>
          </div>
        </div>
        
        <div class="swal-form-group" style="margin-bottom: 15px;">
          <label style="font-size: 12px; color: #94a3b8;">WS TLS (Port ${escapeHtml(portTls)})</label>
          <div style="display: flex; gap: 8px;">
            <input type="text" class="swal-custom-input" value="${escapeHtml(vlessWsTls)}" readonly style="margin-bottom: 0; font-size: 11px; padding: 0 10px; height: 36px; color: #94a3b8;">
            <button type="button" class="btn-sm btn-primary" data-copy-config style="white-space: nowrap; padding: 0 12px; height: 36px;">Copy</button>
          </div>
        </div>

        <div class="swal-form-group" style="margin-bottom: 10px;">
          <label style="font-size: 12px; color: #94a3b8;">H2 Non-TLS (Port ${escapeHtml(portNonTls)})</label>
          <div style="display: flex; gap: 8px;">
            <input type="text" class="swal-custom-input" value="${escapeHtml(vlessH2NonTls)}" readonly style="margin-bottom: 0; font-size: 11px; padding: 0 10px; height: 36px; color: #94a3b8;">
            <button type="button" class="btn-sm btn-primary" data-copy-config style="white-space: nowrap; padding: 0 12px; height: 36px;">Copy</button>
          </div>
        </div>
        
        <div class="swal-form-group" style="margin-bottom: 0;">
          <label style="font-size: 12px; color: #94a3b8;">H2 TLS (Port ${escapeHtml(portTls)})</label>
          <div style="display: flex; gap: 8px;">
            <input type="text" class="swal-custom-input" value="${escapeHtml(vlessH2Tls)}" readonly style="margin-bottom: 0; font-size: 11px; padding: 0 10px; height: 36px; color: #94a3b8;">
            <button type="button" class="btn-sm btn-primary" data-copy-config style="white-space: nowrap; padding: 0 12px; height: 36px;">Copy</button>
          </div>
        </div>
      </div>
    `;
  }
  
  if (xrayCurrentProtocols.includes("vmess")) {
    const vmessWsNonTlsObj = { v: "2", ps: xrayCurrentUser + "-VMess-WS-NonTLS", add: domain, port: portNonTls.toString(), id: xrayCurrentUuid, aid: "0", scy: "auto", net: "ws", type: "none", host: domain, path: "/vmess-ws" };
    const vmessWsNonTls = `vmess://${encodeBase64Utf8(JSON.stringify(vmessWsNonTlsObj))}`;
    const vmessWsTlsObj = { v: "2", ps: xrayCurrentUser + "-VMess-WS-TLS", add: domain, port: portTls.toString(), id: xrayCurrentUuid, aid: "0", scy: "auto", net: "ws", type: "none", host: domain, path: "/vmess-ws", tls: "tls", sni: domain };
    const vmessWsTls = `vmess://${encodeBase64Utf8(JSON.stringify(vmessWsTlsObj))}`;
    
    const vmessH2NonTlsObj = { v: "2", ps: xrayCurrentUser + "-VMess-H2-NonTLS", add: domain, port: portNonTls.toString(), id: xrayCurrentUuid, aid: "0", scy: "auto", net: "httpupgrade", type: "none", host: domain, path: "/vmess-h2" };
    const vmessH2NonTls = `vmess://${encodeBase64Utf8(JSON.stringify(vmessH2NonTlsObj))}`;
    const vmessH2TlsObj = { v: "2", ps: xrayCurrentUser + "-VMess-H2-TLS", add: domain, port: portTls.toString(), id: xrayCurrentUuid, aid: "0", scy: "auto", net: "httpupgrade", type: "none", host: domain, path: "/vmess-h2", tls: "tls", sni: domain };
    const vmessH2Tls = `vmess://${encodeBase64Utf8(JSON.stringify(vmessH2TlsObj))}`;
    
    html += `
      <div style="border: 1px solid var(--border); border-radius: 12px; padding: 15px; background: rgba(255,255,255,0.02);">
        <h4 style="color: #60a5fa; margin-bottom: 10px; font-size: 14px;">VMess</h4>
        
        <div class="swal-form-group" style="margin-bottom: 10px;">
          <label style="font-size: 12px; color: #94a3b8;">WS Non-TLS (Port ${escapeHtml(portNonTls)})</label>
          <div style="display: flex; gap: 8px;">
            <input type="text" class="swal-custom-input" value="${escapeHtml(vmessWsNonTls)}" readonly style="margin-bottom: 0; font-size: 11px; padding: 0 10px; height: 36px; color: #94a3b8;">
            <button type="button" class="btn-sm btn-primary" data-copy-config style="white-space: nowrap; padding: 0 12px; height: 36px;">Copy</button>
          </div>
        </div>
        
        <div class="swal-form-group" style="margin-bottom: 15px;">
          <label style="font-size: 12px; color: #94a3b8;">WS TLS (Port ${escapeHtml(portTls)})</label>
          <div style="display: flex; gap: 8px;">
            <input type="text" class="swal-custom-input" value="${escapeHtml(vmessWsTls)}" readonly style="margin-bottom: 0; font-size: 11px; padding: 0 10px; height: 36px; color: #94a3b8;">
            <button type="button" class="btn-sm btn-primary" data-copy-config style="white-space: nowrap; padding: 0 12px; height: 36px;">Copy</button>
          </div>
        </div>

        <div class="swal-form-group" style="margin-bottom: 10px;">
          <label style="font-size: 12px; color: #94a3b8;">H2 Non-TLS (Port ${escapeHtml(portNonTls)})</label>
          <div style="display: flex; gap: 8px;">
            <input type="text" class="swal-custom-input" value="${escapeHtml(vmessH2NonTls)}" readonly style="margin-bottom: 0; font-size: 11px; padding: 0 10px; height: 36px; color: #94a3b8;">
            <button type="button" class="btn-sm btn-primary" data-copy-config style="white-space: nowrap; padding: 0 12px; height: 36px;">Copy</button>
          </div>
        </div>
        
        <div class="swal-form-group" style="margin-bottom: 0;">
          <label style="font-size: 12px; color: #94a3b8;">H2 TLS (Port ${escapeHtml(portTls)})</label>
          <div style="display: flex; gap: 8px;">
            <input type="text" class="swal-custom-input" value="${escapeHtml(vmessH2Tls)}" readonly style="margin-bottom: 0; font-size: 11px; padding: 0 10px; height: 36px; color: #94a3b8;">
            <button type="button" class="btn-sm btn-primary" data-copy-config style="white-space: nowrap; padding: 0 12px; height: 36px;">Copy</button>
          </div>
        </div>
      </div>
    `;
  }
  
  if (xrayCurrentProtocols.includes("trojan")) {
    const trojanWsNonTls = `trojan://${xrayCurrentUuid}@${domain}:${portNonTls}?type=ws&host=${domain}&path=%2Ftrojan-ws&security=none#${encUser}-Trojan-WS-NonTLS`;
    const trojanWsTls = `trojan://${xrayCurrentUuid}@${domain}:${portTls}?type=ws&host=${domain}&path=%2Ftrojan-ws&security=tls&sni=${domain}#${encUser}-Trojan-WS-TLS`;
    const trojanH2NonTls = `trojan://${xrayCurrentUuid}@${domain}:${portNonTls}?type=httpupgrade&host=${domain}&path=%2Ftrojan-h2&security=none#${encUser}-Trojan-H2-NonTLS`;
    const trojanH2Tls = `trojan://${xrayCurrentUuid}@${domain}:${portTls}?type=httpupgrade&host=${domain}&path=%2Ftrojan-h2&security=tls&sni=${domain}#${encUser}-Trojan-H2-TLS`;
    
    html += `
      <div style="border: 1px solid var(--border); border-radius: 12px; padding: 15px; background: rgba(255,255,255,0.02);">
        <h4 style="color: #60a5fa; margin-bottom: 10px; font-size: 14px;">Trojan</h4>
        
        <div class="swal-form-group" style="margin-bottom: 10px;">
          <label style="font-size: 12px; color: #94a3b8;">WS Non-TLS (Port ${escapeHtml(portNonTls)})</label>
          <div style="display: flex; gap: 8px;">
            <input type="text" class="swal-custom-input" value="${escapeHtml(trojanWsNonTls)}" readonly style="margin-bottom: 0; font-size: 11px; padding: 0 10px; height: 36px; color: #94a3b8;">
            <button type="button" class="btn-sm btn-primary" data-copy-config style="white-space: nowrap; padding: 0 12px; height: 36px;">Copy</button>
          </div>
        </div>
        
        <div class="swal-form-group" style="margin-bottom: 15px;">
          <label style="font-size: 12px; color: #94a3b8;">WS TLS (Port ${escapeHtml(portTls)})</label>
          <div style="display: flex; gap: 8px;">
            <input type="text" class="swal-custom-input" value="${escapeHtml(trojanWsTls)}" readonly style="margin-bottom: 0; font-size: 11px; padding: 0 10px; height: 36px; color: #94a3b8;">
            <button type="button" class="btn-sm btn-primary" data-copy-config style="white-space: nowrap; padding: 0 12px; height: 36px;">Copy</button>
          </div>
        </div>

        <div class="swal-form-group" style="margin-bottom: 10px;">
          <label style="font-size: 12px; color: #94a3b8;">H2 Non-TLS (Port ${escapeHtml(portNonTls)})</label>
          <div style="display: flex; gap: 8px;">
            <input type="text" class="swal-custom-input" value="${escapeHtml(trojanH2NonTls)}" readonly style="margin-bottom: 0; font-size: 11px; padding: 0 10px; height: 36px; color: #94a3b8;">
            <button type="button" class="btn-sm btn-primary" data-copy-config style="white-space: nowrap; padding: 0 12px; height: 36px;">Copy</button>
          </div>
        </div>
        
        <div class="swal-form-group" style="margin-bottom: 0;">
          <label style="font-size: 12px; color: #94a3b8;">H2 TLS (Port ${escapeHtml(portTls)})</label>
          <div style="display: flex; gap: 8px;">
            <input type="text" class="swal-custom-input" value="${escapeHtml(trojanH2Tls)}" readonly style="margin-bottom: 0; font-size: 11px; padding: 0 10px; height: 36px; color: #94a3b8;">
            <button type="button" class="btn-sm btn-primary" data-copy-config style="white-space: nowrap; padding: 0 12px; height: 36px;">Copy</button>
          </div>
        </div>
      </div>
    `;
  }
  
  html += '</div><p id="configCopyStatus" role="status" aria-live="polite" style="margin-top: 12px; font-size: 13px; color: var(--muted);"></p>';
  
  DarkSwal.fire({
    title: "Configuration Links",
    html: html,
    showConfirmButton: false,
    showCloseButton: true,
    width: "600px",
    didOpen: (popup) => {
      popup.querySelector("[data-xray-config]").addEventListener("click", (event) => {
        const button = event.target.closest("[data-copy-config]");
        if (button) xrayCopySingleLink(button, button.previousElementSibling.value);
      });
    }
  });
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch (e) {}
  }
  const activeElement = document.activeElement;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.readOnly = true;
  textarea.style.cssText = "position: fixed; top: 0; left: 0; width: 1px; height: 1px; opacity: 0; font-size: 16px;";
  const container = Swal.getPopup() || document.body;
  container.appendChild(textarea);
  try {
    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    if (!document.execCommand("copy")) throw new Error("Copy failed");
  } finally {
    textarea.remove();
    if (activeElement) activeElement.focus({ preventScroll: true });
  }
}

window.xrayCopySingleLink = async function (btn, text) {
  if (btn.disabled) return;
  const originalText = btn.innerText;
  const status = document.getElementById("configCopyStatus");
  btn.disabled = true;
  if (status) status.textContent = "";
  try {
    await copyTextToClipboard(text);
    btn.innerText = "Copied!";
    btn.classList.remove("btn-primary");
    btn.classList.add("btn-success");
    if (status) status.textContent = "Config berhasil disalin.";
  } catch (e) {
    btn.innerText = "Retry";
    if (status) status.textContent = "Gagal menyalin otomatis. Pilih teks config lalu salin secara manual.";
    const input = btn.previousElementSibling;
    if (input && typeof input.select === "function") {
      input.focus();
      input.select();
    }
  } finally {
    setTimeout(() => {
      btn.innerText = originalText;
      btn.classList.remove("btn-success");
      btn.classList.add("btn-primary");
      btn.disabled = false;
    }, 1500);
  }
};

async function xrayActionRename() {
  const { value: newName } = await DarkSwal.fire({
    title: "Rename Account",
    html: `
      <div class="swal-form-container">
        <div class="swal-form-group">
          <label>Nama Pengguna Baru untuk: <span style="color:var(--primary); font-weight:600;">${escapeHtml(xrayCurrentUser)}</span></label>
          <input id="swal-input-rename" class="swal-custom-input" placeholder="Masukkan nama user baru" value="" autocomplete="off">
        </div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: "Ubah Nama",
    cancelButtonText: "Batal",
    focusConfirm: false,
    preConfirm: () => {
      const val = document.getElementById("swal-input-rename").value.trim();
      if (!val) { Swal.showValidationMessage("Nama baru tidak boleh kosong!"); return false; }
      return val;
    }
  });
  if (!newName) return;
  DarkSwal.fire({ title: "Renaming account", didOpen: () => { DarkSwal.showLoading(); } });
  try {
    const res = await fetchWithRetry(`${API}/api/services/xray/users/${encodeURIComponent(xrayCurrentUser)}/rename`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "Authorization": getAuthHeader() },
      body: JSON.stringify({ newUsername: newName.trim() })
    });
    let data;
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal mengubah nama" });
      return;
    }
    if (data.success) {
      DarkSwal.fire({ icon: "success", title: "Berhasil", text: data.message });
      xrayCloseModal();
      loadAllUsers();
    } else {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message });
    }
  } catch (e) {
    DarkSwal.fire({ icon: "error", title: "Error", text: "Network payload failed" });
  }
}

async function xrayActionEdit() {
  if (!xrayCurrentUsers.find((u) => u.username === xrayCurrentUser)) return;
  const { value: formValues } = await DarkSwal.fire({
    title: "Edit Rules Capability",
    html: `
      <div style="text-align: left; font-size: 13px; color: var(--muted); margin-bottom: 15px; border-left: 3px solid var(--primary); padding-left: 10px; line-height: 1.5;">
        Kosongkan jika tidak ingin diubah. Aturan baru akan langsung menggantikan nilai lama
      </div>
      <div class="swal-form-container">
        <div class="swal-form-group">
          <label>Expired Baru (Days)</label>
          <input id="swal-input-exp" type="number" class="swal-custom-input" placeholder="e.g., 30" autocomplete="off">
        </div>
        <div class="swal-form-group">
          <label>Limit Device Baru</label>
          <input id="swal-input-dev" type="number" class="swal-custom-input" placeholder="e.g., 2" autocomplete="off">
        </div>
        <div class="swal-form-group">
          <label>Limit Bandwidth Baru</label>
          <input id="swal-input-band" class="swal-custom-input" placeholder="e.g., 100G, 500M, 1T (angka tanpa unit = GB)" autocomplete="off">
        </div>
      </div>
    `,
    focusConfirm: false,
    showCancelButton: true,
    confirmButtonText: "Simpan Perubahan",
    cancelButtonText: "Batal",
    preConfirm: () => {
      return {
        expired: document.getElementById("swal-input-exp").value.trim(),
        devicesLimit: document.getElementById("swal-input-dev").value.trim(),
        bandwidth: document.getElementById("swal-input-band").value.trim()
      };
    }
  });
  if (!formValues) return;
  const payload = {};
  if (formValues.expired !== "") payload.expired = formValues.expired;
  if (formValues.devicesLimit !== "") payload.devicesLimit = formValues.devicesLimit;
  if (formValues.bandwidth !== "") payload.bandwidth = formValues.bandwidth;
  if (Object.keys(payload).length === 0) return;
  DarkSwal.fire({ title: "Updating properties", didOpen: () => { DarkSwal.showLoading(); } });
  try {
    const res = await fetchWithRetry(`${API}/api/services/xray/users/${encodeURIComponent(xrayCurrentUser)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "Authorization": getAuthHeader() },
      body: JSON.stringify(payload)
    });
    let data;
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal memperbarui aturan" });
      return;
    }
    if (data.success) {
      DarkSwal.fire({ icon: "success", title: "Berhasil", text: data.message });
      loadAllUsers();
      xrayCloseModal();
    } else {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message });
    }
  } catch (e) {
    DarkSwal.fire({ icon: "error", title: "Error", text: "Network payload failed" });
  }
}

async function xrayActionToggleBlock() {
  DarkSwal.fire({ title: "Processing block rules", didOpen: () => { DarkSwal.showLoading(); } });
  try {
    const res = await fetchWithRetry(`${API}/api/services/xray/users/${encodeURIComponent(xrayCurrentUser)}/toggle-block`, {
      method: "POST",
      headers: { "Authorization": getAuthHeader() }
    });
    let data;
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal merubah status blokir" });
      return;
    }
    if (data.success) {
      DarkSwal.fire({ icon: "success", title: "Sukses", text: data.message });
      loadAllUsers();
      xrayCloseModal();
    } else {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message });
    }
  } catch (e) {
    DarkSwal.fire({ icon: "error", title: "Error", text: "Network payload failed" });
  }
}

async function xrayExecuteAction(endpointPattern) {
  const confirmResult = await DarkSwal.fire({
    title: "Apakah anda yakin?",
    text: `Tindakan '${endpointPattern}' akan dijalankan pada user ${xrayCurrentUser}`,
    icon: "warning",
    showCancelButton: true,
    confirmButtonText: "Ya, Jalankan!",
    cancelButtonText: "Batal"
  });
  if (!confirmResult.isConfirmed) return;
  DarkSwal.fire({ title: "Processing Command", didOpen: () => { DarkSwal.showLoading(); } });
  try {
    const res = await fetchWithRetry(`${API}/api/services/xray/users/${encodeURIComponent(xrayCurrentUser)}/${endpointPattern}`, {
      method: "POST",
      headers: { "Authorization": getAuthHeader() }
    });
    let data;
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal menjalankan aksi" });
      return;
    }
    if (data.success) {
      DarkSwal.fire({ icon: "success", title: "Sukses", text: data.message });
      loadAllUsers();
      xrayCloseModal();
    } else {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message });
    }
  } catch (e) {
    DarkSwal.fire({ icon: "error", title: "Error", text: "Network payload failed" });
  }
}

async function xrayActionDelete() {
  const confirmResult = await DarkSwal.fire({
    title: "Hapus Akun Permanen?",
    text: `Akun ${xrayCurrentUser} akan dihapus secara permanen. Tindakan tidak bisa dibatalkan`,
    icon: "warning",
    showCancelButton: true,
    confirmButtonText: "Ya, Hapus Akun!",
    cancelButtonText: "Batal",
    confirmButtonColor: "#ef4444"
  });
  if (!confirmResult.isConfirmed) return;
  xrayCloseModal();
  DarkSwal.fire({ title: "Menghapus user...", didOpen: () => { DarkSwal.showLoading(); } });
  try {
    const res = await fetchWithRetry(`${API}/api/services/xray/users/${encodeURIComponent(xrayCurrentUser)}`, {
      method: "DELETE",
      headers: { "Authorization": getAuthHeader() }
    });
    let data;
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal menghapus user" });
      loadAllUsers();
      return;
    }
    if (data.success) {
      DarkSwal.fire({ icon: "success", title: "Terhapus", text: data.message, timer: 1500, showConfirmButton: false });
      loadAllUsers();
    } else {
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message });
      loadAllUsers();
    }
  } catch (e) {
    DarkSwal.fire({ icon: "error", title: "Error", text: "Network payload failed" });
    loadAllUsers();
  }
}

function startLogsRefresh() {
  stopLogsRefresh();
  logsRefreshTimer = setInterval(() => {
    const logsView = document.getElementById("logs-view");
    if (logsView && logsView.classList.contains("active-view")) {
      loadLogs(activeLogTab, false);
    }
  }, 3000);
}

function stopLogsRefresh() {
  if (logsRefreshTimer) {
    clearInterval(logsRefreshTimer);
    logsRefreshTimer = null;
  }
}

function switchLogTab(tab) {
  const serviceRunning = { xray: xrayRunning, nginx: nginxRunning, haproxy: haproxyRunning };
  if (!serviceRunning[tab]) return;
  activeLogTab = tab;
  const tabs = {
    xray: document.getElementById("logTabXray"),
    nginx: document.getElementById("logTabNginx"),
    haproxy: document.getElementById("logTabHaproxy")
  };
  const containers = {
    xray: document.getElementById("logContainerXray"),
    nginx: document.getElementById("logContainerNginx"),
    haproxy: document.getElementById("logContainerHaproxy")
  };
  Object.keys(tabs).forEach((k) => {
    if (tabs[k]) tabs[k].classList.toggle("active", k === tab);
    if (containers[k]) containers[k].style.display = k === tab ? "block" : "none";
  });
  loadLogs(tab, true);
}

async function loadLogs(tab, forceScroll) {
  const serviceRunning = { xray: xrayRunning, nginx: nginxRunning, haproxy: haproxyRunning };
  if (!serviceRunning[tab]) return;
  const typeMap = { xray: "xray-error", nginx: "nginx-error", haproxy: "haproxy" };
  const outputMap = { xray: "logOutputXray", nginx: "logOutputNginx", haproxy: "logOutputHaproxy" };
  const type = typeMap[tab] || "xray-error";
  const out = document.getElementById(outputMap[tab] || "logOutputXray");
  if (!out) return;
  try {
    const res = await fetchWithRetry(API + "/api/server/logs?type=" + type, {
      headers: { "Authorization": getAuthHeader() }
    });
    if (!res.ok) return;
    const data = await res.json();
    const distanceFromBottom = out.scrollHeight - out.scrollTop - out.clientHeight;
    const wasAtBottom = distanceFromBottom < 50;
    if (data.success) {
      out.innerText = data.logs || "(empty log)";
    } else {
      out.innerText = data.message || "Failed to load logs";
    }
    if (forceScroll || wasAtBottom) {
      out.scrollTop = out.scrollHeight;
    }
  } catch (e) {
    out.innerText = "Error fetching logs.";
  }
}

function renderSetupSteps(steps) {
  const container = document.getElementById("setupSteps");
  if (!container) return;
  container.innerHTML = steps.map((s) => {
    let icon = "○";
    if (s.status === "running") icon = "◐";
    else if (s.status === "success") icon = "✔";
    else if (s.status === "failed") icon = "✕";
    return `
      <div class="setup-step ${s.status}">
        <span class="setup-step-icon">${icon}</span>
        <span class="setup-step-name">${escapeHtml(s.name)}</span>
      </div>
    `;
  }).join("");
}

function appendSetupLog(line) {
  const out = document.getElementById("setupLogOutput");
  if (!out) return;
  out.textContent += line + "\n";
  out.scrollTop = out.scrollHeight;
}

function parseSSEEvent(block) {
  const lines = block.split("\n");
  let event = "message";
  let dataStr = "";
  for (const line of lines) {
    if (line.startsWith("event: ")) event = line.slice(7).trim();
    else if (line.startsWith("data: ")) dataStr += line.slice(6);
  }
  if (!dataStr) return null;
  try {
    return { event, data: JSON.parse(dataStr) };
  } catch (e) {
    return null;
  }
}

function handleInstallerEvent(evt) {
  if (!evt) return false;
  if (evt.event === "snapshot") {
    const snap = evt.data;
    if (snap.steps) renderSetupSteps(snap.steps);
    if (snap.logs && snap.logs.length > 0) {
      const out = document.getElementById("setupLogOutput");
      if (out) {
        out.textContent = snap.logs.map((l) => l.line).join("\n") + "\n";
        out.scrollTop = out.scrollHeight;
      }
    }
    if (!snap.running && snap.exitCode === 0) {
      onInstallSuccess();
      return true;
    } else if (!snap.running && snap.exitCode !== null && snap.exitCode !== 0) {
      onInstallFailure();
      return true;
    }
  } else if (evt.event === "log") {
    appendSetupLog(evt.data.line);
  } else if (evt.event === "step") {
    const step = evt.data;
    const steps = Array.from(document.querySelectorAll(".setup-step"));
    const lastStep = steps[steps.length - 1];
    if (lastStep && step.status !== "running") {
      const nameEl = lastStep.querySelector(".setup-step-name");
      if (nameEl && nameEl.textContent === step.name) {
        lastStep.classList.remove("running");
        lastStep.classList.add(step.status);
        const icon = lastStep.querySelector(".setup-step-icon");
        if (icon) icon.textContent = step.status === "success" ? "✔" : "✕";
      }
    } else if (step.status === "running") {
      const container = document.getElementById("setupSteps");
      if (container) {
        const div = document.createElement("div");
        div.className = "setup-step running";
        div.innerHTML = `<span class="setup-step-icon">◐</span><span class="setup-step-name">${escapeHtml(step.name)}</span>`;
        container.appendChild(div);
      }
    }
  } else if (evt.event === "state") {
    const state = evt.data;
    if (!state.running && state.exitCode === 0) {
      onInstallSuccess();
      return true;
    } else if (!state.running && state.exitCode !== null && state.exitCode !== 0) {
      onInstallFailure();
      return true;
    }
  }
  return false;
}

function setInstallFormDisabled(disabled) {
  ["setupInstallBtn", "setupDomain", "setupPortNonTls", "setupPortTls", "setupServerTypeTrigger", "setupCfToken"].forEach((id) => {
    const input = document.getElementById(id);
    if (input) input.disabled = disabled;
  });
}

async function startInstall() {
  const domainInput = document.getElementById("setupDomain");
  const domain = (domainInput?.value || "").trim();
  const portNonTlsInput = document.getElementById("setupPortNonTls");
  const portTlsInput = document.getElementById("setupPortTls");
  const portNonTls = parseInt(portNonTlsInput?.value, 10);
  const portTls = parseInt(portTlsInput?.value, 10);
  const serverType = document.getElementById("setupServerType").value;
  const cfToken = document.getElementById("setupCfToken").value.trim();
  if (!domain) {
    DarkSwal.fire({ icon: "warning", title: "Domain wajib diisi", text: "Masukkan domain untuk sertifikat" });
    return;
  }
  if (serverType === "nat" && !cfToken) {
    DarkSwal.fire({ icon: "warning", title: "Token wajib diisi", text: "Masukkan Cloudflare Tunnel Token" });
    return;
  }
  if (!/^[a-zA-Z0-9]([a-zA-Z0-9\-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9\-]{0,61}[a-zA-Z0-9])?)+$/.test(domain)) {
    DarkSwal.fire({ icon: "error", title: "Domain tidak valid", text: "Format domain tidak valid" });
    return;
  }
  if (!Number.isFinite(portNonTls) || portNonTls < 1 || portNonTls > 65535) {
    DarkSwal.fire({ icon: "error", title: "Port tidak valid", text: "HAProxy Non-TLS port harus berupa angka 1-65535" });
    return;
  }
  if (!Number.isFinite(portTls) || portTls < 1 || portTls > 65535) {
    DarkSwal.fire({ icon: "error", title: "Port tidak valid", text: "HAProxy TLS port harus berupa angka 1-65535" });
    return;
  }
  if (portNonTls === portTls) {
    DarkSwal.fire({ icon: "error", title: "Port tidak valid", text: "Port Non-TLS dan TLS tidak boleh sama" });
    return;
  }
  const confirm = await DarkSwal.fire({
    title: "Mulai Instalasi?",
    html: `Seluruh service akan diinstall dengan domain <b>${escapeHtml(domain)}</b>`,
    icon: "warning",
    showCancelButton: true,
    confirmButtonText: "Ya, Install",
    cancelButtonText: "Batal"
  });
  if (!confirm.isConfirmed) return;
  setInstallFormDisabled(true);
  document.getElementById("setupProgress").style.display = "block";
  document.getElementById("setupSteps").innerHTML = "";
  document.getElementById("setupLogOutput").textContent = "";
  try {
    const res = await fetchWithRetry(API + "/api/installer/start", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": getAuthHeader() },
      body: JSON.stringify({ domain, portNonTls, portTls, serverType, cfToken })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      setInstallFormDisabled(false);
      DarkSwal.fire({ icon: "error", title: "Gagal", text: data.message || "Gagal memulai instalasi" });
      return;
    }
    connectInstallerStream();
  } catch (e) {
    setInstallFormDisabled(false);
    DarkSwal.fire({ icon: "error", title: "Error", text: "Gagal menghubungi server" });
  }
}

async function connectInstallerStream() {
  disconnectInstallerStream();
  let completed = false;
  const controller = new AbortController();
  installerController = controller;
  try {
    const res = await fetchWithRetry(API + "/api/installer/stream", {
      headers: { "Authorization": getAuthHeader() },
      signal: controller.signal
    });
    if (!res.ok || !res.body) {
      throw new Error(`Gagal membuka stream installer (HTTP ${res.status})`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split("\n\n");
      buffer = events.pop();
      for (const block of events) {
        if (!block.trim() || block.startsWith(":")) continue;
        const evt = parseSSEEvent(block);
        if (evt && handleInstallerEvent(evt)) {
          completed = true;
          break;
        }
      }
      if (completed) break;
    }
    if (!completed) throw new Error("Stream installer terputus sebelum instalasi selesai");
  } catch (e) {
    if (completed || controller.signal.aborted || installerController !== controller) return;
    disconnectInstallerStream();
    setInstallFormDisabled(false);
    DarkSwal.fire({ icon: "error", title: "Stream Installer Terputus", text: e.message || "Gagal membuka stream installer" });
  }
}

function disconnectInstallerStream() {
  if (installerController) {
    try { installerController.abort(); } catch (e) {}
    installerController = null;
  }
}

async function onInstallSuccess() {
  setInstallFormDisabled(false);
  disconnectInstallerStream();
  try {
    const response = await fetchWithRetry(API + "/api/installer/status", { headers: { "Authorization": getAuthHeader() } });
    if (response.ok) {
      const data = await response.json();
      if (data.success) updatePanelAccess(data.panelAccess);
    }
  } catch {}
  await DarkSwal.fire({
    icon: "success",
    title: "Instalasi Selesai",
    text: "Semua service berhasil terpasang dan berjalan"
  });
  await bootAfterAuth();
}

function onInstallFailure() {
  setInstallFormDisabled(false);
  disconnectInstallerStream();
  DarkSwal.fire({
    icon: "error",
    title: "Instalasi Gagal",
    text: "Periksa log instalasi di terminal untuk detail error, lalu coba lagi"
  });
}

const restoreFileInput = document.getElementById("restoreFileInput");
const fileUploadArea = document.getElementById("fileUploadArea");
const fileUploadText = document.getElementById("fileUploadText");

if (restoreFileInput) {
  restoreFileInput.addEventListener("change", function () {
    const file = this.files[0];
    if (file) {
      fileUploadText.textContent = file.name;
      fileUploadArea.classList.add("has-file");
    } else {
      fileUploadText.textContent = "Klik untuk pilih file JSON";
      fileUploadArea.classList.remove("has-file");
    }
  });
}

function togglePasswordVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const isPassword = input.type === "password";
  input.type = isPassword ? "text" : "password";
  btn.classList.toggle("showing", isPassword);
  btn.setAttribute("aria-label", isPassword ? "Hide password" : "Show password");
}

particlesJS("particles-js", {
  particles: {
    number: { value: 200 },
    color: { value: "#3b82f6" },
    shape: { type: "circle" },
    opacity: { value: 0.25 },
    size: { value: 5 },
    move: { enable: true, speed: 2 }
  }
});

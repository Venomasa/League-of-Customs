// ============================================================================
// League of Customs - Cache & Storage Manager (v0.7.1)
// ============================================================================

let _cacheConfig = {
  cacheWiki: true,
  cachePatches: true,
  cacheProfiles: true,
  cacheImages: true,
  persistentOffline: true,
  autoClearScoutedOnExit: false,
  customCacheDir: ""
};

let _isOfflineWikiDownloading = false;

function initCacheSettingsTab() {
  requestCacheConfig();
  requestCacheStats();
  renderSavedPlayers();
}

function requestCacheConfig() {
  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage("get-cache-config");
  } else {
    const saved = localStorage.getItem("loc_cache_config");
    if (saved) {
      try { _cacheConfig = Object.assign(_cacheConfig, JSON.parse(saved)); } catch (e) {}
    }
    updateCacheSettingsUI();
  }
}

function requestCacheStats() {
  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage("get-cache-stats");
  }
}

function handleCacheConfigResult(data) {
  if (!data) return;
  if (data.config) {
    _cacheConfig = Object.assign(_cacheConfig, data.config);
  }
  if (data.cacheDir) {
    _cacheConfig.activePath = data.cacheDir;
  }
  _cacheConfig.isDefault = data.isDefault;
  updateCacheSettingsUI();
}

function updateCacheSettingsUI() {
  const path = _cacheConfig.activePath || _cacheConfig.customCacheDir || "";
  const pathEl = document.getElementById("cacheDirPath");
  if (pathEl) pathEl.textContent = path || "The cache folder next to the app";

  const resetBtn = document.getElementById("btnResetCacheDir");
  if (resetBtn) resetBtn.style.display = _cacheConfig.isDefault === false ? "" : "none";

  const chkProfiles = document.getElementById("chkCacheProfiles");
  const chkImages = document.getElementById("chkCacheImages");
  if (chkProfiles) chkProfiles.checked = _cacheConfig.cacheProfiles !== false;
  if (chkImages) chkImages.checked = _cacheConfig.cacheImages !== false;
}

function saveCacheSettingsFromUI() {
  const chkProfiles = document.getElementById("chkCacheProfiles");
  const chkImages = document.getElementById("chkCacheImages");
  if (chkProfiles) _cacheConfig.cacheProfiles = chkProfiles.checked;
  if (chkImages) _cacheConfig.cacheImages = chkImages.checked;

  localStorage.setItem("loc_cache_config", JSON.stringify(_cacheConfig));

  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage("save-cache-config:" + JSON.stringify(_cacheConfig));
  }

  if (typeof showToast === "function") showToast("Setting saved");
}

function browseCacheDirectory() {
  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage("browse-cache-dir");
  } else {
    const custom = prompt("Enter custom cache folder path:", _cacheConfig.activePath || "");
    if (custom) {
      _cacheConfig.customCacheDir = custom;
      saveCacheSettingsFromUI();
    }
  }
}

function resetCacheDirectory() {
  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage("reset-cache-dir");
  } else {
    _cacheConfig.customCacheDir = "";
    saveCacheSettingsFromUI();
  }
}

function openCacheFolderInExplorer() {
  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage("open-cache-dir");
  } else {
    if (typeof showToast === "function") showToast("Only available in the desktop app");
  }
}

function openLogFolderInExplorer() {
  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage("open-log-dir");
  } else {
    if (typeof showToast === "function") showToast("Only available in the desktop app");
  }
}

function handleCacheDirChanged(data) {
  if (!data) return;
  if (data.path) {
    _cacheConfig.activePath = data.path;
    _cacheConfig.isDefault = data.isDefault === true;
    updateCacheSettingsUI();
    if (typeof showToast === "function") showToast("Folder changed");
    requestCacheStats();
  }
}

function formatBytes(bytes) {
  if (!bytes || bytes === 0) return "0 KB";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

function handleCacheStatsResult(data) {
  if (!data) return;

  const set = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  const files = data.totalFiles || 0;
  set("cacheMetricTotal", formatBytes(data.totalBytes));
  set("cacheMetricFiles", files === 1 ? "in 1 file" : `in ${files.toLocaleString("en-US")} files`);

  const parts = { Profiles: "profiles", Images: "images", Wiki: "wiki", Patches: "patches" };
  Object.keys(parts).forEach((name) => {
    const bytes = data[parts[name] + "Bytes"] || 0;
    set("cacheMetric" + name, formatBytes(bytes));
    const seg = document.querySelector(`#cacheUsageBar i[data-kind="${parts[name]}"]`);
    if (seg) seg.style.width = data.totalBytes ? (bytes / data.totalBytes) * 100 + "%" : "0";
  });

  if (data.cacheDir) {
    _cacheConfig.activePath = data.cacheDir;
    updateCacheSettingsUI();
  }
}

const CLEAR_CACHE_QUESTIONS = {
  profiles: "Delete the saved match history of every player, including yours? Riot only gives back recent games.",
  images: "Delete the saved images? They download again when needed.",
  wiki: "Delete the saved champion, item and rune data? It downloads again when needed.",
  patches: "Delete the saved patch notes? They download again when needed.",
  all: "Delete everything the app saved, including your own match history? Riot only gives back recent games.",
};

function clearCacheData(scope) {
  if (!confirm(CLEAR_CACHE_QUESTIONS[scope])) return;
  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage("clear-cache-data:" + scope);
  } else if (typeof showToast === "function") {
    showToast("Only available in the desktop app");
  }
}

function handleCacheClearedResult(data) {
  if (!data) return;
  if (data.success) {
    if (data.target === "profiles" || data.target === "all") {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("loc_prof_"))
        .forEach((k) => localStorage.removeItem(k));
      renderSavedPlayers();
    }
    if (typeof showToast === "function") showToast("Cleared");
    requestCacheStats();
  } else {
    if (typeof showToast === "function") showToast("Couldn't clear: " + (data.error || "unknown error"));
  }
}

// ============================================================================
// PROFILE & MATCH HISTORY SEPARATION (My Profile & Favorites vs Scouted Players)
// ============================================================================

function getProfilesBreakdown() {
  const defaultProf = localStorage.getItem("loc_default_profile");
  let defaultParsed = null;
  if (defaultProf) {
    try { defaultParsed = JSON.parse(defaultProf); } catch (e) {}
  }

  let favorites = [];
  const favRaw = localStorage.getItem("loc_favorite_profiles");
  if (favRaw) {
    try { favorites = JSON.parse(favRaw) || []; } catch (e) {}
  }

  // Create set of normalized protected keys
  const protectedKeys = new Set();
  if (defaultParsed && defaultParsed.name && defaultParsed.tag) {
    const reg = (defaultParsed.region || "eune").toLowerCase();
    protectedKeys.add(`${reg}:${defaultParsed.name.toLowerCase()}#${defaultParsed.tag.toLowerCase()}`);
  }
  favorites.forEach(f => {
    if (f.name && f.tag) {
      const reg = (f.region || "eune").toLowerCase();
      protectedKeys.add(`${reg}:${f.name.toLowerCase()}#${f.tag.toLowerCase()}`);
    }
  });

  const scoutedList = [];
  const favoritesList = [];

  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith("loc_prof_")) {
      const keySuffix = k.substring("loc_prof_".length);
      try {
        const item = JSON.parse(localStorage.getItem(k));
        const profData = item.data || item;
        const entry = {
          storageKey: k,
          cacheKey: keySuffix,
          name: profData.gameName || keySuffix.split("#")[0].split(":")[1] || "Player",
          tag: profData.tagLine || keySuffix.split("#")[1] || "",
          region: (profData.region || keySuffix.split(":")[0] || "EUNE").toUpperCase(),
          tier: (profData.soloTier || (profData.ranked && profData.ranked.tier) || "UNRANKED").toUpperCase(),
          iconUrl: profData.iconUrl || "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/profile-icons/29.jpg",
          level: profData.level || 1,
          matchesCount: (profData.matches && profData.matches.length) || 0,
          timestamp: item.timestamp || Date.now()
        };

        if (protectedKeys.has(keySuffix.toLowerCase())) {
          favoritesList.push(entry);
        } else {
          scoutedList.push(entry);
        }
      } catch (e) {}
    }
  }

  return { defaultParsed, favorites, favoritesList, scoutedList };
}

function renderSavedPlayers() {
  const { defaultParsed, favoritesList, scoutedList } = getProfilesBreakdown();
  const same = (a, b) => String(a || "").toLowerCase() === String(b || "").toLowerCase();
  const isDefault = (p) =>
    !!defaultParsed && same(defaultParsed.name, p.name) && same(defaultParsed.tag, p.tag);

  const row = (p, meta, button) => `
    <div class="store-player">
      <img src="${escapeHtml(p.iconUrl)}" onerror="this.onerror=null;this.src='assets/app.png'" alt="">
      <div class="stg-text">
        <span class="stg-label">${escapeHtml(p.name)} <small>#${escapeHtml(p.tag)}</small></span>
        <span class="stg-desc">${escapeHtml(meta)}</span>
      </div>
      ${button}
    </div>`;
  const tier = (p) => p.tier.charAt(0) + p.tier.slice(1).toLowerCase();
  const games = (p) => (p.matchesCount === 1 ? "1 game" : `${p.matchesCount} games`);
  const fill = (listId, countId, list, html, empty) => {
    const listEl = document.getElementById(listId);
    const countEl = document.getElementById(countId);
    if (countEl) countEl.textContent = list.length;
    if (listEl) listEl.innerHTML = list.length ? html : `<span class="stg-desc">${empty}</span>`;
  };

  fill(
    "cacheMyProfilesList",
    "cacheMineCountBadge",
    favoritesList,
    favoritesList
      .map((p) =>
        row(p, [p.region, tier(p), games(p), isDefault(p) ? "Default profile" : ""].filter(Boolean).join(" \u00b7 "), ""),
      )
      .join(""),
    "None yet. Open your profile and add it to favorites.",
  );

  fill(
    "cacheScoutedProfilesList",
    "cacheScoutedCountBadge",
    scoutedList,
    scoutedList
      .sort((a, b) => b.timestamp - a.timestamp)
      .map((p) =>
        row(
          p,
          [p.region, tier(p), games(p), formatTimeAgo(p.timestamp)].join(" \u00b7 "),
          `<button type="button" class="stg-btn is-quiet" data-key="${escapeHtml(p.storageKey)}" onclick="clearSingleScoutedProfile(this.dataset.key)">Remove</button>`,
        ),
      )
      .join(""),
    "None yet.",
  );
  const clearBtn = document.getElementById("btnClearScouted");
  if (clearBtn) clearBtn.style.display = scoutedList.length ? "" : "none";
}

function clearScoutedProfiles() {
  const { scoutedList } = getProfilesBreakdown();
  if (!scoutedList.length) return;
  if (!confirm(`Remove ${scoutedList.length} saved players? Your account and favorites stay.`)) return;
  scoutedList.forEach((p) => {
    try { localStorage.removeItem(p.storageKey); } catch (e) {}
  });
  renderSavedPlayers();
}

function clearSingleScoutedProfile(storageKey) {
  try { localStorage.removeItem(storageKey); } catch (e) {}
  renderSavedPlayers();
}

function formatTimeAgo(timestamp) {
  if (!timestamp) return "recently";
  const diff = Date.now() - timestamp;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

// ============================================================================
// OFFLINE WIKI DOWNLOAD
// ============================================================================

const WIKI_DOWNLOAD_HINT = "Download every champion, item, rune and spell to use the wiki without internet.";

function setWikiDownloadUI(running, text, percent) {
  const show = (id, on) => {
    const el = document.getElementById(id);
    if (el) el.style.display = on ? "" : "none";
  };
  show("btnStartOfflineWiki", !running);
  show("btnCancelOfflineWiki", running);
  show("wikiDownloadProgressWrap", running);
  const textEl = document.getElementById("wikiDownloadStatusText");
  if (textEl) textEl.textContent = text;
  const bar = document.getElementById("wikiDownloadProgressBar");
  if (bar) bar.style.width = Math.max(0, Math.min(100, percent || 0)) + "%";
}

function startOfflineWikiDownload() {
  if (_isOfflineWikiDownloading) return;
  if (!(window.chrome && window.chrome.webview)) {
    if (typeof showToast === "function") showToast("Only available in the desktop app");
    return;
  }
  _isOfflineWikiDownloading = true;
  setWikiDownloadUI(true, "Connecting to Riot...", 0);
  window.chrome.webview.postMessage("download-offline-wiki");
}

function cancelOfflineWikiDownload() {
  if (!_isOfflineWikiDownloading) return;
  _isOfflineWikiDownloading = false;
  window.chrome.webview.postMessage("cancel-offline-wiki");
  setWikiDownloadUI(false, "Download cancelled. What was downloaded is kept.", 0);
}

// Host message: { status, current, total, percent, patch }
function handleWikiDownloadProgress(data) {
  if (!data || !_isOfflineWikiDownloading) return; // a late message after Cancel
  const champs = /^Ingested /.test(data.status || "");
  setWikiDownloadUI(
    true,
    champs ? `Downloading champions: ${data.current} of ${data.total}` : data.status || WIKI_DOWNLOAD_HINT,
    data.percent,
  );
}

// Host message: { success, totalChampions, patch } or { success: false, error }
function handleWikiDownloadComplete(data) {
  if (!data || !_isOfflineWikiDownloading) return;
  _isOfflineWikiDownloading = false;
  setWikiDownloadUI(
    false,
    data.success
      ? `Ready offline: ${data.totalChampions} champions, patch ${data.patch}.`
      : "Download failed: " + (data.error || "unknown error"),
    0,
  );
  requestCacheStats();
}

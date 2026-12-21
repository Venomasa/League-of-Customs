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
let _activeCacheSubTab = "path";

function initCacheSettingsTab() {
  requestCacheConfig();
  requestCacheStats();
  renderCacheSubTabs();
  switchCacheSubTab(_activeCacheSubTab);
}

function renderCacheSubTabs() {
  const bar = document.getElementById("cacheSubTabsBar");
  if (!bar) return;
  bar.innerHTML = `
    <button type="button" class="cache-subtab-btn ${(_activeCacheSubTab === 'path') ? 'active' : ''}" data-sub="path" onclick="switchCacheSubTab('path')">
      <svg class="subtab-asset-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg> <span>Storage Path</span>
    </button>
    <button type="button" class="cache-subtab-btn ${(_activeCacheSubTab === 'rules') ? 'active' : ''}" data-sub="rules" onclick="switchCacheSubTab('rules')">
      <svg class="subtab-asset-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg> <span>Selective Rules</span>
    </button>
    <button type="button" class="cache-subtab-btn ${(_activeCacheSubTab === 'profiles') ? 'active' : ''}" data-sub="profiles" onclick="switchCacheSubTab('profiles')">
      <svg class="subtab-asset-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg> <span>Profiles &amp; Matches</span>
    </button>
    <button type="button" class="cache-subtab-btn ${(_activeCacheSubTab === 'wiki') ? 'active' : ''}" data-sub="wiki" onclick="switchCacheSubTab('wiki')">
      <svg class="subtab-asset-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg> <span>Offline Wiki</span>
    </button>
    <button type="button" class="cache-subtab-btn ${(_activeCacheSubTab === 'stats') ? 'active' : ''}" data-sub="stats" onclick="switchCacheSubTab('stats')">
      <svg class="subtab-asset-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg> <span>Storage &amp; Maintenance</span>
    </button>
  `;
}

function switchCacheSubTab(subKey) {
  _activeCacheSubTab = subKey;

  document.querySelectorAll(".cache-subtab-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.sub === subKey);
  });

  const panePath = document.getElementById("cachePane_path");
  const paneRules = document.getElementById("cachePane_rules");
  const paneProfiles = document.getElementById("cachePane_profiles");
  const paneWiki = document.getElementById("cachePane_wiki");
  const paneStats = document.getElementById("cachePane_stats");

  if (panePath) panePath.style.display = (subKey === "path") ? "block" : "none";
  if (paneRules) paneRules.style.display = (subKey === "rules") ? "block" : "none";
  if (paneProfiles) paneProfiles.style.display = (subKey === "profiles") ? "block" : "none";
  if (paneWiki) paneWiki.style.display = (subKey === "wiki") ? "block" : "none";
  if (paneStats) paneStats.style.display = (subKey === "stats") ? "block" : "none";

  if (subKey === "profiles") {
    renderCacheProfilesSubTab();
  }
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
  const totalEl = document.getElementById("cacheMetricTotal");
  if (totalEl) totalEl.innerHTML = `<span class="stat-calc">Calculating...</span>`;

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
  const pathInput = document.getElementById("cacheDirPathInput");
  const pathBadge = document.getElementById("cachePathStatusBadge");
  const chkWiki = document.getElementById("chkCacheWiki");
  const chkPatches = document.getElementById("chkCachePatches");
  const chkProfiles = document.getElementById("chkCacheProfiles");
  const chkImages = document.getElementById("chkCacheImages");
  const chkRetention = document.getElementById("chkCacheRetention");

  if (pathInput) {
    pathInput.value = _cacheConfig.activePath || _cacheConfig.customCacheDir || "Default: [ProgramFolder]\\cache";
  }

  if (pathBadge) {
    if (_cacheConfig.isDefault) {
      pathBadge.className = "cache-badge default";
      pathBadge.textContent = "Default Program Directory (Portable)";
    } else {
      pathBadge.className = "cache-badge custom";
      pathBadge.textContent = "Custom Storage Location";
    }
  }

  if (chkWiki) chkWiki.checked = _cacheConfig.cacheWiki !== false;
  if (chkPatches) chkPatches.checked = _cacheConfig.cachePatches !== false;
  if (chkProfiles) chkProfiles.checked = _cacheConfig.cacheProfiles !== false;
  if (chkImages) chkImages.checked = _cacheConfig.cacheImages !== false;
  if (chkRetention) chkRetention.checked = _cacheConfig.persistentOffline !== false;
}

function saveCacheSettingsFromUI() {
  const chkWiki = document.getElementById("chkCacheWiki");
  const chkPatches = document.getElementById("chkCachePatches");
  const chkProfiles = document.getElementById("chkCacheProfiles");
  const chkImages = document.getElementById("chkCacheImages");
  const chkRetention = document.getElementById("chkCacheRetention");

  _cacheConfig.cacheWiki = chkWiki ? chkWiki.checked : true;
  _cacheConfig.cachePatches = chkPatches ? chkPatches.checked : true;
  _cacheConfig.cacheProfiles = chkProfiles ? chkProfiles.checked : true;
  _cacheConfig.cacheImages = chkImages ? chkImages.checked : true;
  _cacheConfig.persistentOffline = chkRetention ? chkRetention.checked : true;

  localStorage.setItem("loc_cache_config", JSON.stringify(_cacheConfig));

  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage("save-cache-config:" + JSON.stringify(_cacheConfig));
  }

  if (typeof showToast === "function") showToast("Cache settings saved successfully");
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
    if (typeof showToast === "function") showToast("Available in standalone desktop executable.");
  }
}

function openLogFolderInExplorer() {
  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage("open-log-dir");
  } else {
    if (typeof showToast === "function") showToast("Available in standalone desktop executable.");
  }
}

function handleCacheDirChanged(data) {
  if (!data) return;
  if (data.path) {
    _cacheConfig.activePath = data.path;
    _cacheConfig.isDefault = data.isDefault === true;
    updateCacheSettingsUI();
    if (typeof showToast === "function") showToast("Cache directory updated: " + data.path);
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

  const totalEl = document.getElementById("cacheMetricTotal");
  const wikiEl = document.getElementById("cacheMetricWiki");
  const patchesEl = document.getElementById("cacheMetricPatches");
  const profilesEl = document.getElementById("cacheMetricProfiles");
  const imagesEl = document.getElementById("cacheMetricImages");

  if (totalEl) totalEl.textContent = `${formatBytes(data.totalBytes)} (${data.totalFiles} files)`;
  if (wikiEl) wikiEl.textContent = `${formatBytes(data.wikiBytes)} • ${data.wikiFiles} files`;
  if (patchesEl) patchesEl.textContent = `${formatBytes(data.patchesBytes)} • ${data.patchesFiles} files`;
  if (profilesEl) profilesEl.textContent = `${formatBytes(data.profilesBytes)} • ${data.profilesFiles} files`;
  if (imagesEl) imagesEl.textContent = `${formatBytes(data.imagesBytes)} • ${data.imagesFiles} files`;

  if (data.cacheDir) {
    _cacheConfig.activePath = data.cacheDir;
    const pathInput = document.getElementById("cacheDirPathInput");
    if (pathInput) pathInput.value = data.cacheDir;
  }
}

function clearCacheData(scope) {
  const label = scope === "all" ? "ALL cached data" : `${scope} cache`;
  if (!confirm(`Are you sure you want to purge ${label}? Previously downloaded items will need to re-download.`)) {
    return;
  }

  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage("clear-cache-data:" + scope);
  } else {
    if (typeof showToast === "function") showToast(`Cleared ${label}`);
  }
}

function handleCacheClearedResult(data) {
  if (!data) return;
  if (data.success) {
    if (typeof showToast === "function") showToast(`Successfully purged ${data.target || 'selected'} cache.`);
    setTimeout(requestCacheStats, 400);
    if (_activeCacheSubTab === "profiles") renderCacheProfilesSubTab();
  } else {
    if (typeof showToast === "function") showToast("Failed to clear cache: " + (data.error || "Unknown"));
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

function renderCacheProfilesSubTab() {
  const myContainer = document.getElementById("cacheMyProfilesList");
  const scoutedContainer = document.getElementById("cacheScoutedProfilesList");
  const scoutedCountBadge = document.getElementById("cacheScoutedCountBadge");

  const { defaultParsed, favorites, favoritesList, scoutedList } = getProfilesBreakdown();

  if (scoutedCountBadge) {
    scoutedCountBadge.textContent = `${scoutedList.length} Players`;
  }

  // 1. Render Protected Profiles (My Accounts & Favorites)
  if (myContainer) {
    if (favoritesList.length === 0 && (!defaultParsed || !defaultParsed.name)) {
      myContainer.innerHTML = `
        <div class="cache-empty-hint">
          No default or favorite profiles set yet. Search your summoner in the Profile tab and click <b>Save to Favorites</b> to protect your profile permanently!
        </div>
      `;
    } else {
      myContainer.innerHTML = favoritesList.map(p => {
        const isDef = defaultParsed && defaultParsed.name && defaultParsed.name.toLowerCase() === p.name.toLowerCase() && defaultParsed.tag.toLowerCase() === p.tag.toLowerCase();
        return `
          <div class="cache-profile-item is-protected">
            <img class="cache-prof-icon" src="${p.iconUrl}" onerror="this.src='assets/app.png'" alt="Avatar">
            <div class="cache-prof-info">
              <div class="cache-prof-name-row">
                <span class="cache-prof-name">${escapeHtml(p.name)}</span>
                <span class="cache-prof-tag">#${escapeHtml(p.tag)}</span>
                <span class="cache-prof-region">${escapeHtml(p.region)}</span>
                ${isDef ? '<span class="cache-prof-def-badge">MY ACCOUNT</span>' : ''}
              </div>
              <div class="cache-prof-meta">
                <span class="cache-prof-tier">${escapeHtml(p.tier)}</span> &bull; <span>${p.matchesCount} Matches Saved</span>
              </div>
            </div>
            <div class="cache-prof-actions">
              <span class="cache-prof-shield" title="Protected: Never purged automatically"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="vertical-align:-1px;margin-right:3px;"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>PROTECTED</span>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  // 2. Render Scouted / Other Players
  if (scoutedContainer) {
    if (scoutedList.length === 0) {
      scoutedContainer.innerHTML = `
        <div class="cache-empty-hint">
          No scouted players or guest match histories in cache. Look up players in the Current Lobby or Profile tab to scout them.
        </div>
      `;
    } else {
      scoutedContainer.innerHTML = scoutedList.map(p => {
        const timeAgo = formatTimeAgo(p.timestamp);
        return `
          <div class="cache-profile-item is-scouted">
            <img class="cache-prof-icon" src="${p.iconUrl}" onerror="this.src='assets/app.png'" alt="Avatar">
            <div class="cache-prof-info">
              <div class="cache-prof-name-row">
                <span class="cache-prof-name">${escapeHtml(p.name)}</span>
                <span class="cache-prof-tag">#${escapeHtml(p.tag)}</span>
                <span class="cache-prof-region">${escapeHtml(p.region)}</span>
              </div>
              <div class="cache-prof-meta">
                <span class="cache-prof-tier">${escapeHtml(p.tier)}</span> &bull; <span>${p.matchesCount} Matches</span> &bull; <span>Scouted ${timeAgo}</span>
              </div>
            </div>
            <div class="cache-prof-actions">
              <button type="button" class="btn btn-secondary btn-sm" onclick="clearSingleScoutedProfile('${escapeHtml(p.storageKey)}')" title="Purge this player's match history">
                PURGE
              </button>
            </div>
          </div>
        `;
      }).join('');
    }
  }
}

function clearScoutedProfiles() {
  const { scoutedList } = getProfilesBreakdown();
  if (scoutedList.length === 0) {
    if (typeof showToast === "function") showToast("No scouted players in cache.");
    return;
  }

  if (!confirm(`Are you sure you want to purge ${scoutedList.length} scouted player match histories?\n\nYour profile and favorite accounts will be safely preserved!`)) {
    return;
  }

  // Delete all scouted keys from localStorage
  scoutedList.forEach(p => {
    try { localStorage.removeItem(p.storageKey); } catch (e) {}
  });

  if (typeof showToast === "function") {
    showToast(`Purged ${scoutedList.length} scouted player profiles! Favorites preserved.`);
  }

  renderCacheProfilesSubTab();
  requestCacheStats();
}

function clearSingleScoutedProfile(storageKey) {
  try {
    localStorage.removeItem(storageKey);
    if (typeof showToast === "function") showToast("Player match history purged from cache.");
    renderCacheProfilesSubTab();
    requestCacheStats();
  } catch (e) {}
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
// OFFLINE WIKI DOWNLOADER CONTROLLER
// ============================================================================

function startOfflineWikiDownload() {
  if (_isOfflineWikiDownloading) return;

  const btnStart = document.getElementById("btnStartOfflineWiki");
  const btnCancel = document.getElementById("btnCancelOfflineWiki");
  const progressWrap = document.getElementById("wikiDownloadProgressWrap");
  const statusText = document.getElementById("wikiDownloadStatusText");
  const percentBadge = document.getElementById("wikiDownloadPercentBadge");
  const progressBar = document.getElementById("wikiDownloadProgressBar");

  _isOfflineWikiDownloading = true;

  if (btnStart) btnStart.style.display = "none";
  if (btnCancel) btnCancel.style.display = "inline-flex";
  if (progressWrap) progressWrap.style.display = "block";
  if (statusText) statusText.textContent = "Connecting to Riot CDN...";
  if (percentBadge) percentBadge.textContent = "0%";
  if (progressBar) progressBar.style.width = "0%";

  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage("download-offline-wiki");
  } else {
    simulateOfflineWikiDownload();
  }
}

function cancelOfflineWikiDownload() {
  if (!_isOfflineWikiDownloading) return;

  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage("cancel-offline-wiki");
  }

  resetOfflineWikiUI();
  if (typeof showToast === "function") showToast("Offline Wiki download cancelled.");
}

function handleOfflineWikiProgress(data) {
  if (!data) return;

  const statusText = document.getElementById("wikiDownloadStatusText");
  const percentBadge = document.getElementById("wikiDownloadPercentBadge");
  const progressBar = document.getElementById("wikiDownloadProgressBar");

  if (data.status === "downloading") {
    const pct = Math.max(0, Math.min(100, data.percent || 0));
    if (statusText) statusText.textContent = data.message || `Downloading... (${pct}%)`;
    if (percentBadge) percentBadge.textContent = `${pct}%`;
    if (progressBar) progressBar.style.width = `${pct}%`;
  } else if (data.status === "completed") {
    _isOfflineWikiDownloading = false;
    if (statusText) statusText.textContent = "Download complete! All 168+ champions available offline.";
    if (percentBadge) percentBadge.textContent = "100%";
    if (progressBar) progressBar.style.width = "100%";
    if (typeof showToast === "function") showToast("Offline Wiki downloaded successfully!");
    setTimeout(resetOfflineWikiUI, 2500);
    requestCacheStats();
  } else if (data.status === "cancelled") {
    resetOfflineWikiUI();
  } else if (data.status === "error") {
    _isOfflineWikiDownloading = false;
    if (statusText) statusText.textContent = `Error: ${data.message || 'Download failed'}`;
    if (typeof showToast === "function") showToast("Offline download failed: " + (data.message || ""));
    setTimeout(resetOfflineWikiUI, 3000);
  }
}

function resetOfflineWikiUI() {
  _isOfflineWikiDownloading = false;
  const btnStart = document.getElementById("btnStartOfflineWiki");
  const btnCancel = document.getElementById("btnCancelOfflineWiki");
  const progressWrap = document.getElementById("wikiDownloadProgressWrap");

  if (btnStart) btnStart.style.display = "inline-flex";
  if (btnCancel) btnCancel.style.display = "none";
  if (progressWrap) progressWrap.style.display = "none";
}

function simulateOfflineWikiDownload() {
  let p = 0;
  const interval = setInterval(() => {
    if (!_isOfflineWikiDownloading) {
      clearInterval(interval);
      return;
    }
    p += 10;
    handleOfflineWikiProgress({
      status: p >= 100 ? "completed" : "downloading",
      percent: p,
      message: `Simulating download... (${p}%)`
    });
    if (p >= 100) clearInterval(interval);
  }, 300);
}

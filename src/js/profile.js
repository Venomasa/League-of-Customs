// Each cached profile is ~50-60 KB and localStorage holds about 5 MB, so keep only the
// most recent searches. Favorites and the default profile are never removed.
const PROFILE_CACHE_MAX = 25;

function pruneProfileCache(keep, exceptKey) {
  const protectedKeys = new Set();
  if (exceptKey) protectedKeys.add(exceptKey);
  try {
    const favs = typeof getFavoriteProfiles === "function" ? getFavoriteProfiles() : [];
    const def = JSON.parse(localStorage.getItem("loc_default_profile") || "null");
    for (const f of def ? favs.concat([def]) : favs) {
      if (!f || !f.name || !f.tag) continue;
      const reg = (f.region || "eune").toLowerCase();
      protectedKeys.add(`loc_prof_${reg}:${f.name.toLowerCase()}#${f.tag.toLowerCase()}`);
    }
  } catch (e) {}
  const entries = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k || !k.startsWith("loc_prof_") || protectedKeys.has(k)) continue;
    const head = (localStorage.getItem(k) || "").slice(0, 40);
    const m = head.match(/"timestamp":(\d+)/);
    entries.push({ k: k, t: m ? +m[1] : 0 });
  }
  // keep = 0 means "the store is full": free the older half.
  const limit = keep > 0 ? keep : Math.floor(entries.length / 2);
  if (entries.length <= limit) return 0;
  entries.sort((a, b) => b.t - a.t);
  const drop = entries.slice(limit);
  drop.forEach((e) => {
    try { localStorage.removeItem(e.k); } catch (err) {}
    if (typeof _cachedProfiles !== "undefined") delete _cachedProfiles[e.k.slice("loc_prof_".length)];
  });
  return drop.length;
}

function getProfileDDragonVersion() {
  return typeof LOL_DATA !== "undefined" && LOL_DATA.version
    ? LOL_DATA.version
    : "16.20.1";
}

const _cachedProfiles = {};
const PROFILE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes TTL
let isAutoFetchingMatches = false;

function refreshCurrentProfile() {
  searchProfile(true);
}

// force: never show what is saved. reload: show it, but always ask for the newest games too.
function searchProfile(force = false, reload = false) {
  isAutoFetchingMatches = false;

  const nameInput = document.getElementById("profNameInput");

  const tagInput = document.getElementById("profTagInput");

  const regionSelect = document.getElementById("profRegionSelect");

  const btn = document.getElementById("profSearchBtn");

  const refreshBtn = document.getElementById("profRefreshBtn");

  const status = document.getElementById("profStatus");

  let name = nameInput.value.trim();

  let tag = tagInput.value.trim().replace(/^#/, "");

  const region = regionSelect.value.trim().toLowerCase();

  // If user typed Name#Tag all in the first input box

  if (name.includes("#")) {
    const hashIndex = name.indexOf("#");

    const parsedTag = name.substring(hashIndex + 1).trim();

    name = name.substring(0, hashIndex).trim();

    if (parsedTag) tag = parsedTag;

    nameInput.value = name;

    tagInput.value = tag;
  }

  if (!name || !tag) {
    showToast("Please enter both Summoner Name and Tag");

    return;
  }

  _profileSearchSent = true;

  const cacheKey = `${region}:${name.toLowerCase()}#${tag.toLowerCase()}`;
  if (!force && _cachedProfiles[cacheKey]) {
    const cachedEntry = _cachedProfiles[cacheKey];
    if (Date.now() - cachedEntry.timestamp < PROFILE_CACHE_TTL_MS) {
      handleProfileResult(cachedEntry.data, true);
      if (!reload) return;
    }
  }
  if (!force && !(reload && _cachedProfiles[cacheKey])) {
    try {
      const lsCached = localStorage.getItem("loc_prof_" + cacheKey);
      if (lsCached) {
        const parsed = JSON.parse(lsCached);
        if (parsed && parsed.data) {
          // Shown at once; anything older than a few minutes is then loaded again below.
          _cachedProfiles[cacheKey] = parsed;
          handleProfileResult(parsed.data, true);
          if (!reload && Date.now() - (parsed.timestamp || 0) < PROFILE_CACHE_TTL_MS) return;
        }
      }
    } catch (e) {}
  }

  btn.disabled = true;

  btn.innerHTML = `<svg class="spin-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10" stroke-dasharray="32" stroke-linecap="round"/></svg> SEARCHING...`;

  if (refreshBtn) refreshBtn.disabled = true;

  status.className = "profile-status-bar show loading";

  const engineLabel =
    _lcuMe && _lcuMe.region === region ? "your League client" : "the Riot API";
  status.innerHTML = `Fetching ${escapeHtml(name)} #${escapeHtml(tag)} (${region.toUpperCase()}) via ${engineLabel}...`;

  const msg = `get-profile:${name}|${tag}|${region}`;

  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage(msg);
  } else {
    status.className = "profile-status-bar show error";

    status.innerHTML = "Desktop bridge required to query Summoner API.";

    btn.disabled = false;

    btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg> SEARCH`;

    if (refreshBtn) refreshBtn.disabled = false;
  }
}

let _profileSearchSent = false; // the running request came from the search box, not from a background refresh

// Once a profile is open the search shrinks to one small button, until it is wanted again.
function setProfileSearchOpen(open) {
  const card = document.getElementById("profSearchCard");
  if (!card) return;
  const mini = !open && !!currentProfileData;
  card.classList.toggle("mini", mini);
  if (!open || !currentProfileData) return;
  const input = document.getElementById("profNameInput");
  if (input) {
    input.focus();
    input.select();
  }
}

function onProfileSearchKey(e) {
  if (e.key === "Escape") setProfileSearchOpen(false);
}

let _failedSearch = ""; // what was searched for when the last search failed

function profileInputs() {
  return ["profNameInput", "profTagInput", "profRegionSelect"].map((id) => document.getElementById(id)?.value || "").join("|");
}

// Back online: searches again, unless something else was typed meanwhile.
function retryFailedProfile() {
  if (_failedSearch && _failedSearch === profileInputs()) searchProfile(false, true);
}

function handleProfileResult(data, fromCache = false) {
  const btn = document.getElementById("profSearchBtn");

  const refreshBtn = document.getElementById("profRefreshBtn");

  const status = document.getElementById("profStatus");

  if (btn) {
    btn.disabled = false;

    btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg> SEARCH`;
  }

  if (refreshBtn) {
    refreshBtn.disabled = false;
  }

  if (data.error) {
    status.className = "profile-status-bar show error";

    status.innerHTML = `Error: ${escapeHtml(data.error)}`;

    setProfileSearchOpen(true);

    showToast(data.error);
    _failedSearch = profileInputs();
    if (olderGamesFor) {
      olderGamesFor = "";
      matchesBusy = false;
      refreshLoadMoreButtons();
    }

    return;
  }

  if (!fromCache) _failedSearch = "";
  if (!fromCache) recordRankHistory(data);
  if (!fromCache && data.gameName && data.tagLine && data.region) {
    const cacheKey = `${data.region.toLowerCase()}:${data.gameName.toLowerCase()}#${data.tagLine.toLowerCase()}`;
    _cachedProfiles[cacheKey] = {
      timestamp: Date.now(),
      data: data,
    };
    safeLocalStorageSet(
      "loc_prof_" + cacheKey,
      JSON.stringify({ timestamp: Date.now(), data: data }),
    );
    pruneProfileCache(PROFILE_CACHE_MAX, "loc_prof_" + cacheKey);
  }

  status.className = "profile-status-bar";

  status.innerHTML = "";

  currentProfileData = data;

  // A refresh in the background must not take the box away from somebody typing in it.
  const typing = document.activeElement && /^prof(Name|Tag)Input$/.test(document.activeElement.id || "");
  if (!typing || _profileSearchSent) setProfileSearchOpen(false);
  _profileSearchSent = false;

  currentStatsQueueFilter = "ALL";

  const welcomeCard = document.getElementById("profWelcomeCard");

  const resultCard = document.getElementById("profResultCard");

  if (welcomeCard) welcomeCard.style.display = "none";

  if (resultCard) resultCard.classList.add("active");

  updateProfileMenuState();

  document.getElementById("profDisplayName").innerText =
    data.gameName || "Unknown";

  document.getElementById("profDisplayTag").innerText =
    `#${data.tagLine || ""}`;

  document.getElementById("profDisplayRegion").innerText = (
    data.region || "EUNE"
  ).toUpperCase();

  document.getElementById("profLevelBadge").innerText =
    data.level ? `Lv. ${data.level}` : "Lv. ?";

  if (data.iconUrl) document.getElementById("profIconImg").src = data.iconUrl;

  const opggUrl = `https://op.gg/lol/summoners/${data.region}/${encodeURIComponent(data.gameName)}-${encodeURIComponent(data.tagLine)}`;

  const linkBtn = document.getElementById("profOpggLink");

  if (linkBtn) linkBtn.href = opggUrl;

  // Mastery comes with Riot profiles and is asked for separately on the others.
  profileMastery = null;
  resetMasteryPage();
  if (Array.isArray(data.masteries) && data.masteries.length) {
    profileMastery = { list: normalizeMastery(data.masteries), error: "" };
  } else if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage(
      `get-mastery:${data.gameName}|${data.tagLine}|${data.region}`,
    );
  }

  // Render match history if present

  renderProfileMatches(data.matches || []);

  renderProfileStats();

  showToast(`Profile loaded: ${data.gameName}`);
  onOlderGamesProfile(); // last: its message replaces the one above
}

var currentProfileData = null; // the profile on screen
let currentProfileSubTab = "overview";

function switchProfileSubTab(subTab) {
  currentProfileSubTab = subTab;

  ["overview", "matches", "stats", "mastery"].forEach((t) => {
    const btn = document.getElementById(
      "profSubTab" + t.charAt(0).toUpperCase() + t.slice(1),
    );

    const page = document.getElementById(
      "profSubPage" + t.charAt(0).toUpperCase() + t.slice(1),
    );

    // The mastery page belongs to the overview and has no tab of its own.
    if (btn) btn.classList.toggle("active", t === subTab || (t === "overview" && subTab === "mastery"));

    if (page) page.classList.toggle("active", t === subTab);
  });

  if (subTab === "stats") {
    renderProfileStats();
  }
}

let allLoadedMatches = [];

let visibleMatchesCount = 10;

// Riot-proxy profiles page through Riot's own match list: riotMatchCursor is the index of the next
// game in that list. Games already saved on disk come back without being downloaded again.
let riotMatchCursor = 0;
let riotHistoryDone = false;

function isRiotProxyProfile() {
  return !!(currentProfileData && currentProfileData.profileType === "riot_proxy" && currentProfileData.puuid);
}

function matchTimeMs(m) {
  const t = Date.parse(m && m.createdAt);
  return isNaN(t) ? 0 : t;
}

// Same game from two sources (or two pages) must count once: match by id, and by champion + KDA + length.
function matchSignature(m) {
  const dur = Math.round((m.durationSec || m.gameDuration || 0) / 10);
  return [m.championName, m.kills, m.deaths, m.assists, dur].join("|");
}

// The Riot API says "LeeSin", the League client "Lee Sin" (or only an id). One name per champion,
// or the same champion would show up twice in the statistics.
function fillMatchChampionNames(m) {
  if (!m) return m;
  if (typeof lolChampionById !== "function") return m;
  // Saved games may carry the name an older version gave the queue. OP.GG games have neither number nor mode.
  if (m.gameType || typeof m.queueId === "number") {
    const label = lolQueueLabel(m.queueId, m.gameType, m.map === "Howling Abyss" ? 12 : 11);
    if (typeof m.queueId === "number" || label !== "Normal") m.queue = label;
  }
  [m].concat(m.participants || []).forEach((p) => {
    const champ = p && p.championId ? lolChampionById(p.championId) : null;
    if (champ) p.championName = champ.name;
  });
  if (typeof fillMatchRoles === "function") fillMatchRoles(m);
  return m;
}

// Merges new games into allLoadedMatches (newest first). Returns how many were really new.
// Riot policy: custom games are only shown to the player they belong to. Those of anyone else stay out
// of the list, and come back if the profile turns out to be yours (withheldCustoms).
let withheldCustoms = [];

function isCustomMatch(m) {
  return m.queueId === 0 || m.queue === "Custom";
}

function mergeLoadedMatches(list) {
  const mine = ownsProfile(currentProfileData);
  (list || []).forEach(fillMatchChampionNames);
  const isRiotId = (id) => /^[A-Z]+\d*_\d+$/.test(id || "");
  const ids = new Map(allLoadedMatches.filter((m) => m.gameId).map((m) => [m.gameId, m]));
  const sigs = new Map(allLoadedMatches.map((m) => [matchSignature(m), m.gameId]));
  let added = 0;
  (list || []).forEach((m) => {
    if (!m) return;
    if (!mine && isCustomMatch(m)) {
      withheldCustoms.push(m);
      return;
    }
    const known = m.gameId && ids.get(m.gameId);
    if (known && known.provisional && !m.provisional) {
      // The end screen's numbers make way for the game itself.
      delete known.provisional;
      Object.assign(known, m);
      MATCH_RATINGS.known.delete(known);
      added++;
      return;
    }
    if (known) {
      // The same game, read again with the role quest slot, all runes, its queue and Riot's remake mark.
      if ((known.questItem === undefined && m.questItem !== undefined) || (known.remake === undefined && m.remake !== undefined) || (!hasRatingData(known) && hasRatingData(m))) Object.assign(known, m);
      return;
    }
    const sig = matchSignature(m);
    // Two different Riot ids are two games, however alike they look (0/0/0 remakes do).
    if (sigs.has(sig) && !(isRiotId(m.gameId) && isRiotId(sigs.get(sig)))) return;
    if (m.gameId) ids.set(m.gameId, m);
    sigs.set(sig, m.gameId);
    allLoadedMatches.push(m);
    added++;
  });
  if (added) allLoadedMatches.sort((a, b) => matchTimeMs(b) - matchTimeMs(a));
  return added;
}

function handleStoredMatches(data) {
  if (!isRiotProxyProfile() || data.puuid !== currentProfileData.puuid) return;
  const added = mergeLoadedMatches(data.matches);
  if (!added) return;
  renderMatchCards();
  renderProfileStats();
}

let matchesBusy = false; // a load the user asked for is running
let pageRequest = ""; // the page of games being waited for; it is asked for once, also when the user clicks meanwhile

function askForPage(message, request = message) {
  if (pageRequest === request) return;
  pageRequest = request;
  window.chrome.webview.postMessage(message);
}

// Both load buttons always say what a click does right now.
function refreshLoadMoreButtons() {
  const btn = document.getElementById("profLoadMoreBtn");
  const text = document.getElementById("profLoadMoreText");
  const statsBtn = document.getElementById("statsLoadMoreBtn");
  const hidden = Math.max(0, filteredMatches().length - visibleMatchesCount);
  if (btn) btn.disabled = matchesBusy || (riotHistoryDone && !hidden);
  if (text) {
    text.innerText = matchesBusy
      ? "LOADING GAMES..."
      : hidden
        ? `SHOW MORE (${hidden} LOADED)`
        : riotHistoryDone
          ? "ALL GAMES LOADED"
          : "LOAD MORE GAMES";
  }
  if (statsBtn) {
    statsBtn.disabled = matchesBusy || riotHistoryDone;
    statsBtn.innerText = matchesBusy ? "LOADING..." : riotHistoryDone ? "ALL GAMES LOADED" : "LOAD MORE GAMES";
  }
}

function hideStatsAutoIndicator() {
  const el = document.getElementById("statsAutoIndicator");
  if (el) el.style.display = "none";
}

let skippedMatchPages = 0;

function handleMatchPage(data) {
  if (data.request !== undefined && data.request !== pageRequest) return; // for a page nobody waits for any more
  pageRequest = "";
  const wasSilent = isAutoFetchingMatches;
  isAutoFetchingMatches = false;
  matchesBusy = false;
  hideStatsAutoIndicator();

  if (data.matchPageType === "error") {
    refreshLoadMoreButtons();
    if (!wasSilent) showToast(data.error || "Could not load more games.");
    return;
  }
  if (!isRiotProxyProfile() || data.puuid !== currentProfileData.puuid) return refreshLoadMoreButtons();

  const before = riotMatchCursor;
  if (typeof data.nextStart === "number" && data.nextStart > riotMatchCursor) riotMatchCursor = data.nextStart;
  riotHistoryDone = !!data.done;
  const added = mergeLoadedMatches(data.matches);

  // A page of games that were already saved: go on to the next one instead of showing nothing new.
  if (!added && !riotHistoryDone && !wasSilent && !data.failed && riotMatchCursor > before && skippedMatchPages < 75) {
    skippedMatchPages++;
    loadMoreMatches(true);
    return;
  }
  skippedMatchPages = 0;

  visibleMatchesCount = Math.min(allLoadedMatches.length, visibleMatchesCount + (wasSilent ? 0 : added));
  renderMatchCards();
  renderProfileStats();

  if (wasSilent) return;
  let msg = added ? `Loaded ${added} more games (${allLoadedMatches.length} total).` : "No new games found.";
  if (data.failed) msg += ` Riot did not return ${data.failed} game${data.failed > 1 ? "s" : ""}; they will be retried.`;
  if (riotHistoryDone) msg = `All ${allLoadedMatches.length} games Riot keeps for this player are loaded.`;
  showToast(msg);
}


function renderProfileMatches(matches) {
  const container = document.getElementById("profMatchesList");

  if (!container) return;

  allLoadedMatches = [];
  withheldCustoms = [];
  matchesBusy = false;
  isAutoFetchingMatches = false;
  pageRequest = "";
  hideStatsAutoIndicator();
  skippedMatchPages = 0;
  mergeLoadedMatches(matches || []);
  riotMatchCursor = (matches || []).length;
  riotHistoryDone = false;

  visibleMatchesCount = MATCH_FIRST_PAGE;
  resetMatchView();

  if (isRiotProxyProfile() && window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage(`get-stored-matches:${currentProfileData.puuid}`);
  }

  renderMatchCards();

  // Background auto-accumulation: Expand profile dataset up to 60 matches automatically with rate-limit backoff
  if (
    allLoadedMatches.length > 0 &&
    allLoadedMatches.length < 60 &&
    !isAutoFetchingMatches &&
    currentProfileData
  ) {
    const nextLimit = allLoadedMatches.length < 40 ? 40 : 60;
    setTimeout(() => {
      if (!isAutoFetchingMatches && allLoadedMatches.length < nextLimit) {
        loadMoreMatches(true, true);
      }
    }, 2400);
  }

  if (
    allLoadedMatches.length > 0 &&
    currentProfileData &&
    window.chrome &&
    window.chrome.webview
  ) {
    const firstMatch = allLoadedMatches[0];
    const fGameId = firstMatch.gameId || "";
    const fCreatedAt = firstMatch.createdAt || "";
    if (fGameId) {
      setTimeout(() => {
        try {
          window.chrome.webview.postMessage(
            `prefetch-game-detail:${fGameId}|${fCreatedAt}|${currentProfileData.gameName}|${currentProfileData.tagLine}|${currentProfileData.region}`,
          );
        } catch (e) {}
      }, 250);
    }
  }
}

// Remakes have no winner that matters, so they are shown as their own result.
function matchResult(m) {
  if (isRemakeMatch(m)) return { cls: "remake", label: "REMAKE" };
  return m.win === true ? { cls: "win", label: "VICTORY" } : { cls: "lose", label: "DEFEAT" };
}

// From the start time, because saved games keep the text they were saved with.
function matchTimeAgo(m) {
  const t = matchTimeMs(m);
  if (!t) return m.timeAgo || "";
  const min = Math.floor((Date.now() - t) / 60000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min}m ago`;
  return min < 1440 ? `${Math.floor(min / 60)}h ago` : `${Math.floor(min / 1440)}d ago`;
}

// OP.GG gives the last 20 games of a player and no older ones, and a profile comes from there only when Riot did not
// answer. More games means asking Riot again: olderGamesFor is the player that was asked for.
let olderGamesFor = "";

function profileKey(p) {
  return p ? `${p.gameName}|${p.tagLine}|${p.region}`.toLowerCase() : "";
}

function askRiotForOlderGames() {
  const p = currentProfileData;
  if (matchesBusy) return;
  olderGamesFor = profileKey(p);
  matchesBusy = true;
  refreshLoadMoreButtons();
  document.getElementById("profNameInput").value = p.gameName;
  document.getElementById("profTagInput").value = p.tagLine;
  document.getElementById("profRegionSelect").value = String(p.region).toLowerCase();
  searchProfile(true);
}

function onOlderGamesProfile() {
  const wanted = olderGamesFor && olderGamesFor === profileKey(currentProfileData);
  olderGamesFor = "";
  if (!wanted) return;
  if (isRiotProxyProfile()) loadMoreMatches(true);
  else showToast("Riot does not answer right now. OP.GG only has the last 20 games.");
}

function loadMoreMatches(forceFetchMore, isSilentAuto = false) {
  // Games that are loaded but not shown yet come first.
  if (!forceFetchMore && visibleMatchesCount < filteredMatches().length) {
    visibleMatchesCount += MATCH_PAGE;
    renderMatchCards();
    return;
  }

  if (!window.chrome || !window.chrome.webview || !currentProfileData || riotHistoryDone) return;
  if (isSilentAuto && matchesBusy) return;
  if (!isRiotProxyProfile()) return isSilentAuto ? undefined : askRiotForOlderGames();

  if (isSilentAuto) {
    isAutoFetchingMatches = true;
    const autoInd = document.getElementById("statsAutoIndicator");
    if (autoInd) {
      autoInd.style.display = "inline-flex";
      autoInd.innerText = "Loading more games...";
    }
  } else {
    isAutoFetchingMatches = false;
    matchesBusy = true;
    refreshLoadMoreButtons();
  }

  const request = `${currentProfileData.region}|${currentProfileData.puuid}|${riotMatchCursor}`;
  askForPage("get-match-page:" + request, request);
}

/* ==========================================

   PROFILE FAVORITES & DEFAULT PROFILE SYSTEM

   ========================================== */

function getFavoriteProfiles() {
  try {
    const raw = localStorage.getItem("loc_favorite_profiles");

    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function saveFavoriteProfiles(list) {
  try {
    localStorage.setItem("loc_favorite_profiles", JSON.stringify(list));
  } catch (e) {}
}

function getDefaultProfile() {
  try {
    const raw = localStorage.getItem("loc_default_profile");

    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function isCurrentProfileFavorite() {
  if (!currentProfileData) return false;

  const favs = getFavoriteProfiles();

  const cName = (currentProfileData.gameName || "").toLowerCase();

  const cTag = (currentProfileData.tagLine || "").toLowerCase();

  const cReg = (currentProfileData.region || "").toLowerCase();

  return favs.some(
    (f) =>
      (f.name || "").toLowerCase() === cName &&
      (f.tag || "").toLowerCase() === cTag &&
      (f.region || "").toLowerCase() === cReg,
  );
}

function isCurrentProfileDefault() {
  if (!currentProfileData) return false;

  const def = getDefaultProfile();

  if (!def) return false;

  const cName = (currentProfileData.gameName || "").toLowerCase();

  const cTag = (currentProfileData.tagLine || "").toLowerCase();

  const cReg = (currentProfileData.region || "").toLowerCase();

  return (
    (def.name || "").toLowerCase() === cName &&
    (def.tag || "").toLowerCase() === cTag &&
    (def.region || "").toLowerCase() === cReg
  );
}

function updateProfileMenuState() {
  const favSvg = document.getElementById("profFavSvg");

  const favText = document.getElementById("profFavText");

  const defSvg = document.getElementById("profDefaultSvg");

  const defText = document.getElementById("profDefaultText");

  const defBadge = document.getElementById("profDefaultBadge");

  const isFav = isCurrentProfileFavorite();

  const isDef = isCurrentProfileDefault();

  if (favSvg) {
    favSvg.setAttribute("fill", isFav ? "var(--gold-1)" : "none");

    favSvg.style.color = isFav ? "var(--gold-1)" : "var(--gold-3)";
  }

  if (favText)
    favText.innerText = isFav ? "Remove from Favorites" : "Save to Favorites";

  if (defSvg) {
    defSvg.setAttribute("fill", isDef ? "rgba(200,155,60,0.35)" : "none");

    defSvg.style.color = isDef ? "var(--gold-1)" : "var(--gold-3)";
  }

  if (defText)
    defText.innerText = isDef
      ? "Remove Default Profile"
      : "Set as Default Profile";

  if (defBadge) defBadge.style.display = isDef ? "inline-flex" : "none";
}

function toggleProfileMenu(e) {
  e.stopPropagation();

  const menu = document.getElementById("profDropdownMenu");

  if (!menu) return;

  const isOpen = menu.style.display === "flex";

  menu.style.display = isOpen ? "none" : "flex";

  if (!isOpen) updateProfileMenuState();
}

document.addEventListener("click", function (e) {
  const menu = document.getElementById("profDropdownMenu");

  if (menu && menu.style.display === "flex") {
    if (!e.target.closest(".profile-menu-wrap")) {
      menu.style.display = "none";
    }
  }
});

function toggleCurrentFavorite() {
  if (!currentProfileData) return;

  const favs = getFavoriteProfiles();

  const cName = currentProfileData.gameName;

  const cTag = currentProfileData.tagLine;

  const cReg = currentProfileData.region;

  const idx = favs.findIndex(
    (f) =>
      (f.name || "").toLowerCase() === cName.toLowerCase() &&
      (f.tag || "").toLowerCase() === cTag.toLowerCase() &&
      (f.region || "").toLowerCase() === cReg.toLowerCase(),
  );

  if (idx >= 0) {
    favs.splice(idx, 1);

    saveFavoriteProfiles(favs);

    showToast(`Removed ${cName}#${cTag} from favorites`);
  } else {
    favs.unshift({
      name: cName,

      tag: cTag,

      region: cReg,

      iconUrl: currentProfileData.profileImageUrl || "",

      level: currentProfileData.level || 0,
    });

    saveFavoriteProfiles(favs);

    showToast(`Saved ${cName}#${cTag} to favorites!`);
  }

  updateProfileMenuState();

  const menu = document.getElementById("profDropdownMenu");

  if (menu) menu.style.display = "none";
}

function toggleCurrentDefault() {
  if (!currentProfileData) return;

  const cName = currentProfileData.gameName;

  const cTag = currentProfileData.tagLine;

  const cReg = currentProfileData.region;

  if (isCurrentProfileDefault()) {
    localStorage.removeItem("loc_default_profile");

    showToast(`Removed default profile setting`);
  } else {
    localStorage.setItem(
      "loc_default_profile",
      JSON.stringify({
        name: cName,

        tag: cTag,

        region: cReg,
      }),
    );

    showToast(
      `${cName}#${cTag} set as Default Profile! (Auto-loads on launch)`,
    );
  }

  updateProfileMenuState();

  const menu = document.getElementById("profDropdownMenu");

  if (menu) menu.style.display = "none";
}

function openFavoritesModal() {
  const modal = document.getElementById("favoritesModal");

  const menu = document.getElementById("profDropdownMenu");

  if (menu) menu.style.display = "none";

  if (modal) {
    renderFavoritesList();

    modal.classList.add("open");
  }
}

function closeFavoritesModal() {
  const modal = document.getElementById("favoritesModal");

  if (modal) modal.classList.remove("open");
}

function onFavoritesOverlayClick(e) {
  if (e.target && e.target.id === "favoritesModal") {
    closeFavoritesModal();
  }
}

function renderFavoritesList() {
  const container = document.getElementById("favoritesListContainer");

  const countBadge = document.getElementById("favCountBadge");

  if (!container) return;

  const favs = getFavoriteProfiles();

  const def = getDefaultProfile();

  if (countBadge) countBadge.innerText = favs.length;

  if (favs.length === 0) {
    container.innerHTML = `

      <div class="fav-empty-box">

        <div style="margin-bottom:10px;"><svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="var(--gold-2)" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></div>

        <div style="font-family:'Cinzel',serif;font-weight:800;color:var(--gold-1);font-size:.9rem;margin-bottom:6px;">No Favorites Saved Yet</div>

        <div style="color:var(--grey-1);font-size:.74rem;line-height:1.45;max-width:320px;margin:0 auto;">Search any summoner profile and click the three dots (⋮) in the top-right banner to bookmark them here or set them as your default profile.</div>

      </div>

    `;

    return;
  }

  let html = "";

  favs.forEach((f) => {
    const isDef =
      def &&
      (def.name || "").toLowerCase() === (f.name || "").toLowerCase() &&
      (def.tag || "").toLowerCase() === (f.tag || "").toLowerCase() &&
      (def.region || "").toLowerCase() === (f.region || "").toLowerCase();

    const avatar =
      f.iconUrl ||
      "https://opgg-static.akamaized.net/meta/images/profile_icons/profileIcon1.jpg";

    html += `

      <div class="fav-item-card ${isDef ? "is-default" : ""}">

        <div class="fav-item-left" onclick="loadFavoriteProfile('${escapeHtml(f.name)}', '${escapeHtml(f.tag)}', '${escapeHtml(f.region)}')">

          <div class="fav-avatar-wrap">

            <img class="fav-avatar-img" src="${avatar}" alt="${escapeHtml(f.name)}" onerror="this.src='https://opgg-static.akamaized.net/meta/images/profile_icons/profileIcon1.jpg'" />

            ${f.level ? `<span class="fav-level-tag">Lv.${f.level}</span>` : ""}

          </div>

          <div class="fav-meta">

            <div class="fav-name-row">

              <span class="fav-name">${escapeHtml(f.name)}</span>

              <span class="fav-tag">#${escapeHtml(f.tag)}</span>

              <span class="fav-region-pill">${escapeHtml((f.region || "eune").toUpperCase())}</span>

            </div>

            <div class="fav-sub-info" style="margin-top:2px;">

              ${isDef ? '<span class="fav-default-tag"><svg width="10" height="10" viewBox="0 0 24 24" fill="var(--gold-1)" style="vertical-align:-1px;margin-right:3px;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>DEFAULT PROFILE</span>' : '<span style="color:var(--grey-1);font-size:.65rem;">Click to load profile</span>'}

            </div>

          </div>

        </div>

        <div class="fav-actions">

          ${
            !isDef
              ? `

            <button class="fav-action-btn set-default" onclick="setDefaultFromFavorites('${escapeHtml(f.name)}', '${escapeHtml(f.tag)}', '${escapeHtml(f.region)}')" title="Set as Default (Auto-loads on launch)">

              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:middle;margin-right:4px;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg><span>Make Default</span>

            </button>

          `
              : `

            <button class="fav-action-btn is-default" onclick="unsetDefaultFromFavorites()" title="Current default profile">

              <span><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="vertical-align:-1px;margin-right:3px;"><polyline points="20 6 9 17 4 12"></polyline></svg>Default</span>

            </button>

          `
          }

          <button class="fav-action-btn delete" onclick="removeFavoriteProfile('${escapeHtml(f.name)}', '${escapeHtml(f.tag)}', '${escapeHtml(f.region)}')" title="Remove from Favorites">

            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>

          </button>

        </div>

      </div>

    `;
  });

  container.innerHTML = html;
}

function loadFavoriteProfile(name, tag, region) {
  closeFavoritesModal();

  document.getElementById("profNameInput").value = name;

  document.getElementById("profTagInput").value = tag;

  if (region)
    document.getElementById("profRegionSelect").value = region.toLowerCase();

  searchProfile();
}

function setDefaultFromFavorites(name, tag, region) {
  localStorage.setItem(
    "loc_default_profile",
    JSON.stringify({ name, tag, region }),
  );

  showToast(`${name}#${tag} set as Default Profile!`);

  renderFavoritesList();

  updateProfileMenuState();
}

function unsetDefaultFromFavorites() {
  localStorage.removeItem("loc_default_profile");

  showToast(`Removed default profile`);

  renderFavoritesList();

  updateProfileMenuState();
}

function removeFavoriteProfile(name, tag, region) {
  const favs = getFavoriteProfiles();

  const idx = favs.findIndex(
    (f) =>
      (f.name || "").toLowerCase() === name.toLowerCase() &&
      (f.tag || "").toLowerCase() === tag.toLowerCase() &&
      (f.region || "").toLowerCase() === region.toLowerCase(),
  );

  if (idx >= 0) {
    favs.splice(idx, 1);

    saveFavoriteProfiles(favs);

    showToast(`Removed ${name}#${tag} from favorites`);

    renderFavoritesList();

    updateProfileMenuState();
  }
}

// ---- Your own profile, picked up from the League client ----
// While the client is open the app knows who you are: the ME button opens your profile, and it
// opens by itself once unless you already chose another profile. Data comes from the client
// first, so this costs no proxy requests.
let _lcuMe = null;
let _lcuMeAutoLoaded = false;
let _lcuMeRetries = 0;
let _lcuMeRetryTimer = null;

function requestLcuMe() {
  if (window.chrome && window.chrome.webview) window.chrome.webview.postMessage("get-lcu-me");
}

function isMyProfile(p) {
  if (!_lcuMe || !p) return false;
  // The name counts too: the client and Riot's API do not give an account the same puuid.
  const same = (a, b) => String(a || "").toLowerCase() === String(b || "").toLowerCase();
  return (!!p.puuid && p.puuid === _lcuMe.puuid) || (same(p.gameName, _lcuMe.gameName) && same(p.tagLine, _lcuMe.tagLine) && same(p.region, _lcuMe.region));
}

// Accounts the client was signed in to on this PC: they stay yours while the client is closed.
const MY_ACCOUNTS_KEY = "loc_my_accounts";

function myAccounts() {
  try {
    const list = JSON.parse(localStorage.getItem(MY_ACCOUNTS_KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function rememberMyAccount(puuid) {
  const list = myAccounts();
  if (!puuid || list.includes(puuid)) return;
  try {
    localStorage.setItem(MY_ACCOUNTS_KEY, JSON.stringify([puuid, ...list].slice(0, 20)));
  } catch (e) {}
}

function ownsProfile(p) {
  return isMyProfile(p) || !!(p && p.puuid && myAccounts().includes(p.puuid));
}

function openMyProfile(force = true) {
  if (!_lcuMe) {
    showToast("Open the League client to use your own profile");
    return;
  }
  const nameInput = document.getElementById("profNameInput");
  const tagInput = document.getElementById("profTagInput");
  const regSelect = document.getElementById("profRegionSelect");
  if (nameInput) nameInput.value = _lcuMe.gameName;
  if (tagInput) tagInput.value = _lcuMe.tagLine;
  if (regSelect) regSelect.value = _lcuMe.region;
  searchProfile(force);
}

function handleLcuMe(data) {
  const btn = document.getElementById("profMeBtn");
  if (!data || data.lcuMeType !== "me") {
    _lcuMe = null;
    if (btn) btn.style.display = "none";
    if (typeof updateSettingsLcuStatus === "function") updateSettingsLcuStatus();
    // The client answers before the login finishes: ask again for a minute.
    if (window._lcuLive && _lcuMeRetries < 6) {
      _lcuMeRetries++;
      clearTimeout(_lcuMeRetryTimer);
      _lcuMeRetryTimer = setTimeout(requestLcuMe, 10000);
    }
    return;
  }
  _lcuMeRetries = 0;
  _lcuMe = { gameName: data.gameName, tagLine: data.tagLine, puuid: data.puuid, region: data.region };
  rememberMyAccount(data.puuid);
  if (isMyProfile(currentProfileData)) rememberMyAccount(currentProfileData.puuid);
  safeLocalStorageSet(MY_PROFILE_KEY, JSON.stringify({ name: data.gameName, tag: data.tagLine, region: data.region }));
  if (withheldCustoms.length && ownsProfile(currentProfileData) && mergeLoadedMatches(withheldCustoms.splice(0))) {
    renderMatchCards();
    renderProfileStats();
  }
  if (typeof updateSettingsLcuStatus === "function") updateSettingsLcuStatus();
  if (btn) {
    btn.style.display = "";
    btn.title = `Open ${data.gameName}#${data.tagLine} (from your League client)`;
  }
  if (_lcuMeAutoLoaded) return;
  _lcuMeAutoLoaded = true;
  refreshMyGames(MY_GAMES_AT_START_MS, 0);
  // Never replace a profile you opened yourself (a default profile counts as your choice).
  const shown = typeof currentProfileData !== "undefined" ? currentProfileData : null;
  if (shown && (!isMyProfile(shown) || shown.source === "client")) return;
  const typed = (document.getElementById("profNameInput") || {}).value || "";
  if (!shown && typed.trim() && typed.trim().toLowerCase() !== _lcuMe.gameName.toLowerCase()) return;
  openMyProfile(true);
}

function onProfileLcuConnection(connected) {
  if (connected) {
    _lcuMeRetries = 0;
    requestLcuMe();
  } else {
    clearTimeout(_lcuMeRetryTimer);
    handleLcuMe({ lcuMeType: "none" });
  }
}

// ---- Your newest games: when the app opens and after every game ----
// The client lists a finished game after a few seconds, sometimes minutes, and lists nothing right after the
// login. So it is asked several times, until there is a game newer than the ones known before.
const MY_PROFILE_KEY = "loc_my_profile"; // opened at the start while the client is closed
const MY_GAMES_AT_START_MS = [0, 10000, 20000, 40000, 60000];
const MY_GAMES_AFTER_GAME_MS = [4000, 8000, 15000, 30000, 60000, 120000];
const PHASES_IN_GAME = ["GameStart", "InProgress", "Reconnect"];
const MY_GAMES = { waits: [], timer: null, newest: 0, newerThan: 0, gameStart: 0, afterGame: false, list: [], puuid: "" }; // list: those the client gave since the app opened

function refreshMyGames(waits, newerThan, afterGame = false) {
  Object.assign(MY_GAMES, { waits: waits.slice(), newerThan, afterGame });
  askForMyGames();
}

function askForMyGames() {
  clearTimeout(MY_GAMES.timer);
  if (!MY_GAMES.waits.length || !window.chrome || !window.chrome.webview) return;
  MY_GAMES.timer = setTimeout(() => window.chrome.webview.postMessage("get-my-games"), MY_GAMES.waits.shift());
}

function handleMyGames(data) {
  const games = data.matches || [];
  const newest = Math.max(0, ...games.map(matchTimeMs));
  const shown = currentProfileData;
  if (data.myGamesType === "games" && games.length) {
    const have = new Set(games.map((m) => m.gameId));
    MY_GAMES.list = games.concat(MY_GAMES.puuid === data.puuid ? MY_GAMES.list.filter((m) => !have.has(m.gameId)) : []);
    MY_GAMES.puuid = data.puuid;
  }
  const mine = data.myGamesType === "games" && games.length && shown && (shown.puuid === data.puuid || isMyProfile(shown));
  const arrived = newest > MY_GAMES.newerThan;
  MY_GAMES.newest = Math.max(MY_GAMES.newest, newest);
  if (mine && isRiotProxyProfile() && mergeLoadedMatches(games)) {
    renderMatchCards();
    renderProfileStats();
  }
  if (!arrived) return askForMyGames();
  MY_GAMES.waits = [];
  clearTimeout(MY_GAMES.timer);
  // Rank and LP change with a ranked game. A profile from OP.GG cannot take the client's games in.
  const last = games.find((m) => matchTimeMs(m) === newest);
  if (mine && (!isRiotProxyProfile() || (MY_GAMES.afterGame && [420, 440, 710].includes(last.queueId)))) {
    const again = () => {
      const p = currentProfileData;
      if (p && (p.puuid === data.puuid || isMyProfile(p))) searchProfile(true);
    };
    if (MY_GAMES.afterGame) setTimeout(again, 15000); // the game is there sooner than the new LP
    else again();
  }
}

// The game that just ended, straight from the client (post_game.js). First maybe only the end screen's numbers.
function onFinishedGame(match, data) {
  if (!match.provisional) return handleMyGames({ myGamesType: "games", puuid: data.myId, matches: [Object.assign({}, match)] });
  if (!currentProfileData || currentProfileData.puuid !== data.myId || !isRiotProxyProfile() || !mergeLoadedMatches([Object.assign({}, match)])) return;
  renderMatchCards();
  renderProfileStats();
}

// Any way out of the game counts: the end screen can be skipped.
function onProfileGamePhase(phase, prev) {
  const inGame = PHASES_IN_GAME.includes(phase);
  if (inGame && !PHASES_IN_GAME.includes(prev)) MY_GAMES.gameStart = Date.now();
  if (inGame || !PHASES_IN_GAME.includes(prev)) return;
  // The game's own time is a little before the app saw it start; the PC's clock may be off a bit too.
  const start = MY_GAMES.gameStart ? MY_GAMES.gameStart - 15 * 60000 : 0;
  refreshMyGames(MY_GAMES_AFTER_GAME_MS, MY_GAMES.newest || start, true);
}

if (typeof window !== "undefined") {
  window.handleLcuMe = handleLcuMe;
  window.openMyProfile = openMyProfile;
  window.onProfileLcuConnection = onProfileLcuConnection;
  window.onProfileGamePhase = onProfileGamePhase;
  window.handleMyGames = handleMyGames;
}

// Runs at the start, and again when the saved settings arrive from disk.
let _autoLoadedProfile = "";

function checkAndAutoLoadDefaultProfile() {
  let def = getDefaultProfile();
  if (!def || !def.name || !def.tag) {
    try {
      def = JSON.parse(localStorage.getItem(MY_PROFILE_KEY) || "null");
    } catch (e) {}
  }

  const key = def ? `${def.name}#${def.tag}|${def.region}` : "";
  if (def && def.name && def.tag && key !== _autoLoadedProfile) {
    _autoLoadedProfile = key;
    const nameInput = document.getElementById("profNameInput");

    const tagInput = document.getElementById("profTagInput");

    const regSelect = document.getElementById("profRegionSelect");

    if (nameInput) nameInput.value = def.name;

    if (tagInput) tagInput.value = def.tag;

    if (regSelect && def.region) regSelect.value = def.region.toLowerCase();

    searchProfile(false, true);
  }
}

function syncUserDataToDisk() {
  try {
    const favs = getFavoriteProfiles();

    const def = getDefaultProfile();

    // The host replaces the whole file, so always send every field.
    const payload = JSON.stringify({
      favorites: favs,
      defaultProfile: def,
      proxyUrl: (localStorage.getItem("loc_proxy_url") || "").trim(),
      useProxy: localStorage.getItem("loc_use_proxy") !== "false",
    });

    if (window.chrome && window.chrome.webview) {
      window.chrome.webview.postMessage("save-user-data:" + payload);
    }
  } catch (e) {}
}

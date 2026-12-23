// ============================================================================
// League of Customs - Champion tier list (Wiki > Champions > Tier list)
// OP.GG's own list for ranked Solo/Duo from Emerald up, on the live patch. The app
// adds nothing to the ranking: tiers, places and numbers are theirs, the "You" column
// is your record on that lane. The host keeps the last list, so it also opens offline.
// ============================================================================

const TIER_LIST = { lanes: null, at: 0, stale: false, loading: false, error: "", patch: "", askedAt: 0, sort: "rank", down: false };
const TIER_LANES = [["top", "Top"], ["jungle", "Jungle"], ["mid", "Mid"], ["adc", "ADC"], ["support", "Support"]];
const TIER_NAMES = ["S+", "S", "A", "B", "C", "D"]; // OP.GG counts 0 to 5
const TIER_MAX_AGE = 6 * 3600 * 1000;

const tierPlainName = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

// The tool's answer as { top: [{ id, name, rank, moved, tier, games, rate, pick, ban, kda }], ... } or null.
function parseTierList(text) {
  const positions = ((parseOpggToolText(text) || {}).data || {}).positions || {};
  const byName = {};
  LOL_DATA.champions.forEach((c) => (byName[tierPlainName(c.name)] = byName[tierPlainName(c.id)] = c));
  const out = {};
  let rows = 0;
  TIER_LANES.forEach(([lane]) => {
    out[lane] = (positions[lane] || []).map((p) => {
      const c = byName[tierPlainName(p.champion)];
      const tier = Number(p.tier);
      if (!c || !(p.play > 0) || !(tier >= 0 && tier <= 5)) return null;
      return {
        id: Number(c.key), slug: c.id, name: c.name, rank: Number(p.rank), tier, games: p.play, rate: (p.win / p.play) * 100,
        moved: p.rank_prev_patch > 0 ? p.rank_prev_patch - p.rank : null, // places up since the patch before
        pick: p.pick_rate * 100, ban: p.ban_rate * 100, kda: p.kda,
      };
    }).filter(Boolean).sort((a, b) => a.rank - b.rank);
    rows += out[lane].length;
  });
  return rows ? out : null;
}

function requestTierList() {
  const patch = LOL_DATA.version || "";
  const fresh = TIER_LIST.lanes && !TIER_LIST.stale && TIER_LIST.patch === patch && Date.now() - TIER_LIST.at < TIER_MAX_AGE;
  if (fresh || TIER_LIST.loading) return;
  if (!(window.chrome && window.chrome.webview)) {
    TIER_LIST.error = "The tier list is only available in the desktop app.";
    return;
  }
  if (Date.now() - TIER_LIST.askedAt < 20000) return; // it just failed, and typing in the search draws the page again
  TIER_LIST.askedAt = Date.now();
  TIER_LIST.loading = true;
  TIER_LIST.error = "";
  TIER_LIST.patch = patch;
  window.chrome.webview.postMessage("get-tier-list:" + patch);
}

function retryTierList() {
  TIER_LIST.askedAt = 0;
  requestTierList();
  drawTierList();
}

function handleTierList(data) {
  TIER_LIST.loading = false;
  let lanes = null;
  try {
    if (data.ok) lanes = parseTierList(data.text);
  } catch (e) {
    console.error("Tier list:", e);
  }
  if (lanes) Object.assign(TIER_LIST, { lanes, at: Number(data.at) || Date.now(), stale: !!data.stale, error: "" });
  else TIER_LIST.error = data.error || "OP.GG sent a list the app could not read.";
  drawTierList();
  const chips = document.getElementById("wikiTierChips");
  if (chips) chips.innerHTML = tierChipsHtml(chips.dataset.champ);
  refreshInsights();
  if (typeof pushOverlayModel === "function") pushOverlayModel();
}

function drawTierList() {
  if (WIKI_STATE.champView === "tiers") filterAndRenderChampions();
}

function setWikiChampView(view) {
  WIKI_STATE.champView = view;
  document.querySelectorAll("#wikiChampViews button").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === view);
    b.setAttribute("aria-pressed", String(b.dataset.view === view));
  });
  filterAndRenderChampions();
}

function sortTierList(key) {
  // Rank, name and tier start with the best, numbers with the highest.
  TIER_LIST.down = TIER_LIST.sort === key ? !TIER_LIST.down : !["rank", "name", "tier"].includes(key);
  TIER_LIST.sort = key;
  drawTierList();
}

// Your own games of champion on lane: { games, rate }, or null.
function tierOwnRecords(lane) {
  const own = {};
  if (typeof currentProfileData === "undefined" || !currentProfileData || !ownsProfile(currentProfileData)) return null;
  (allLoadedMatches || []).forEach((m) => {
    if (isRemakeMatch(m) || isBotMatch(m) || !isRiftMatch(m) || (normalizeStatsRole(m.position) || "").toLowerCase() !== lane) return;
    const r = (own[Number(m.championId)] = own[Number(m.championId)] || { games: 0, wins: 0 });
    r.games++;
    if (m.win === true) r.wins++;
  });
  Object.values(own).forEach((r) => (r.rate = Math.round((r.wins / r.games) * 100)));
  return Object.keys(own).length ? own : null;
}

const tierBadge = (tier) => `<span class="tier-badge tier-${tier}">${TIER_NAMES[tier]}</span>`;
const tierPercent = (n, digits = 0) => n.toFixed(digits) + "%";
const tierIcon = (c, size) => `<img src="https://ddragon.leagueoflegends.com/cdn/${WIKI_STATE.patch}/img/champion/${c.slug}.png" width="${size}" height="${size}" alt="" loading="lazy" onerror="this.onerror=null;this.src=lolChampionIconUrl(${c.id})">`;

function tierAge(at) {
  const min = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (min < 2) return "just now";
  if (min < 60) return `${min} minutes ago`;
  const h = Math.round(min / 60);
  if (h < 48) return h === 1 ? "an hour ago" : `${h} hours ago`;
  return `${Math.round(h / 24)} days ago`;
}

function tierNoteHtml() {
  const old = TIER_LIST.stale ? ' <span class="is-old">OP.GG does not answer right now, this is the last list.</span>' : "";
  return `<p class="tier-note">Ranked Solo/Duo from Emerald up, all regions, live patch. Tiers and numbers by OP.GG, updated ${tierAge(TIER_LIST.at)}.${old}</p>`;
}

// Every lane at once: a row for each tier.
function tierBoardHtml(lanes) {
  const head = TIER_LANES.map(([lane, label]) => `
    <button type="button" class="tier-board-lane" onclick="setWikiChampLaneFilter('${label}')" title="All numbers for ${label}">
      <img src="assets/icons/${WIKI_LANE_ICONS[lane].file}" width="18" height="18" alt="" onerror="this.style.visibility='hidden'">${label}
    </button>`).join("");
  const rows = TIER_NAMES.map((name, tier) => {
    const cells = TIER_LANES.map(([lane]) => lanes[lane].filter((c) => c.tier === tier));
    if (!cells.some((c) => c.length)) return "";
    return `<div class="tier-board-tier">${tierBadge(tier)}</div>` + cells.map((list) => `<div class="tier-board-cell">${list.map((c) => `
      <button type="button" class="tier-board-champ" onclick="openChampionWikiModal('${c.slug}')" title="${escapeHtml(c.name)}: ${tierPercent(c.rate, 1)} win rate, ${tierPercent(c.pick)} picked, ${tierPercent(c.ban)} banned" aria-label="${escapeHtml(c.name)}">${tierIcon(c, 40)}</button>`).join("")}</div>`).join("");
  }).join("");
  return `<div class="tier-board"><div></div>${head}${rows}</div>`;
}

const TIER_COLUMNS = [
  ["rank", "#", "Place on this lane"], ["name", "Champion", ""], ["tier", "Tier", "OP.GG's tier"], ["rate", "Win rate", ""],
  ["pick", "Picked", "Share of games"], ["ban", "Banned", "Share of games"], ["kda", "KDA", ""], ["games", "Games", "Games counted"],
];

function tierMovedHtml(moved) {
  if (!moved) return "";
  return `<span class="tier-moved ${moved > 0 ? "is-up" : "is-down"}" title="${Math.abs(moved)} place${Math.abs(moved) === 1 ? "" : "s"} ${moved > 0 ? "up" : "down"} since the last patch">${moved > 0 ? "▲" : "▼"}${Math.abs(moved)}</span>`;
}

function tierTableHtml(list, lane) {
  const { sort, down } = TIER_LIST;
  const own = tierOwnRecords(lane);
  const value = (c) => (sort === "own" ? (own && own[c.id] ? own[c.id].games : 0) : c[sort]);
  const rows = list.slice().sort((a, b) => {
    const by = sort === "name" ? a.name.localeCompare(b.name) : value(a) - value(b);
    return (down ? -by : by) || a.rank - b.rank;
  });
  const columns = own ? TIER_COLUMNS.concat([["own", "You", "Your win rate and games on this lane, from the games loaded in your profile"]]) : TIER_COLUMNS;
  const head = columns.map(([key, label, hint]) => `
    <th class="is-${key}" aria-sort="${sort === key ? (down ? "descending" : "ascending") : "none"}"><button type="button" onclick="sortTierList('${key}')"${hint ? ` title="${hint}"` : ""}>${label}<span class="tier-arrow">${sort === key ? (down ? "▼" : "▲") : ""}</span></button></th>`).join("");
  const body = rows.map((c) => {
    const mine = own && own[c.id];
    const tone = c.rate >= 51.5 ? "is-good" : c.rate < 48.5 ? "is-bad" : "";
    return `
      <tr onclick="openChampionWikiModal('${c.slug}')">
        <td class="is-rank"><b>${c.rank}</b>${tierMovedHtml(c.moved)}</td>
        <td class="is-name"><button type="button" class="tier-champ">${tierIcon(c, 34)}<span>${escapeHtml(c.name)}</span></button></td>
        <td class="is-tier">${tierBadge(c.tier)}</td>
        <td class="is-rate ${tone}">${tierPercent(c.rate, 1)}</td>
        <td>${tierPercent(c.pick)}</td><td>${tierPercent(c.ban)}</td><td>${Number(c.kda).toFixed(2)}</td><td class="is-games">${c.games.toLocaleString("en-US")}</td>
        ${own ? `<td class="is-own">${mine ? `<b>${mine.rate}%</b> <span>${mine.games} game${mine.games === 1 ? "" : "s"}</span>` : ""}</td>` : ""}
      </tr>`;
  }).join("");
  return `<div class="tier-table-wrap"><table class="tier-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

// Draws into the champions page, with its search, class and lane filters. shown: the slugs that pass search and class.
function renderTierList(container, shown) {
  requestTierList();
  const badge = document.getElementById("wikiChampCountBadge");
  if (!TIER_LIST.lanes) {
    if (badge) badge.innerText = "Tier list";
    container.innerHTML = TIER_LIST.error
      ? `<div class="wiki-empty-state"><div class="wiki-empty-title">The tier list did not load</div><div class="wiki-empty-sub">${escapeHtml(TIER_LIST.error)}</div><button type="button" class="btn btn-primary" onclick="retryTierList()">TRY AGAIN</button></div>`
      : '<div class="wiki-modal-loading"><div class="wiki-hex-spinner"></div><div class="tier-loading">Loading the tier list...</div></div>';
    return;
  }
  const lanes = {};
  TIER_LANES.forEach(([lane]) => (lanes[lane] = TIER_LIST.lanes[lane].filter((c) => shown.has(c.slug))));
  const lane = (WIKI_STATE.champFilters.lane || "all").toLowerCase();
  const count = lane === "all" ? new Set(Object.values(lanes).flatMap((l) => l.map((c) => c.id))).size : lanes[lane].length;
  if (badge) badge.innerText = `${count} Champion${count === 1 ? "" : "s"}`;
  const body = !count
    ? '<div class="wiki-empty-state"><div class="wiki-empty-title">No champion found</div><div class="wiki-empty-sub">Nobody here matches, or the champion is played too rarely on this lane.</div></div>'
    : lane === "all" ? tierBoardHtml(lanes) : tierTableHtml(lanes[lane], lane);
  container.innerHTML = tierNoteHtml() + body;
}

// The champion's page: its tier on every lane it is ranked on.
function tierChipsHtml(slug) {
  if (!TIER_LIST.lanes) return "";
  return TIER_LANES.map(([lane, label]) => {
    const c = TIER_LIST.lanes[lane].find((x) => x.slug === slug);
    return c ? `<span class="tier-chip" title="OP.GG, ranked from Emerald up: place ${c.rank} of ${TIER_LIST.lanes[lane].length} on this lane, ${tierPercent(c.rate, 1)} win rate">${label} ${tierBadge(c.tier)}</span>` : "";
  }).join("");
}

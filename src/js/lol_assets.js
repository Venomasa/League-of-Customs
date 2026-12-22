// ============================================================================
// League of Customs - League asset helpers (one place for every icon URL)
// Champion / item / summoner spell / rune / rank crest / position icons from
// Riot's Data Dragon and CommunityDragon. Used by build import, scouting,
// post-game analysis and the overlay.
// ============================================================================

const CDRAGON_PLUGINS = "https://raw.communitydragon.org/latest/plugins";
const DDRAGON_CDN = "https://ddragon.leagueoflegends.com/cdn";

// Summoner spells that are not in LOL_DATA.spells (rare modes).
const EXTRA_SPELL_IDS = { 13: "SummonerMana", 30: "SummonerPoroRecall", 31: "SummonerPoroThrow", 39: "SummonerSnowURFSnowball_Mark" };

const LOL_TIERS = ["iron", "bronze", "silver", "gold", "platinum", "emerald", "diamond", "master", "grandmaster", "challenger"];

// Lane keys used across the app -> CommunityDragon position icon names.
const POSITION_ICON_KEYS = { top: "top", jungle: "jungle", mid: "middle", middle: "middle", adc: "bottom", bottom: "bottom", support: "utility", utility: "utility" };

function lolDdragonVersion() {
  // Prefer the live patch the Profile page resolved, then the bundled data.
  try {
    if (typeof getProfileDDragonVersion === "function") {
      const v = getProfileDDragonVersion();
      if (v) return v;
    }
  } catch (e) {}
  return typeof LOL_DATA !== "undefined" && LOL_DATA.version ? LOL_DATA.version : "16.20.1";
}

function lolChampionById(id) {
  if (typeof LOL_DATA === "undefined" || !LOL_DATA.champions) return null;
  return LOL_DATA.champions.find((c) => Number(c.key) === Number(id)) || null;
}

function lolChampionName(id) {
  const c = lolChampionById(id);
  return c ? c.name : "Champion";
}

function lolChampionIconUrl(id) {
  return `${CDRAGON_PLUGINS}/rcp-be-lol-game-data/global/default/v1/champion-icons/${Number(id) || -1}.png`;
}

function lolItemIconUrl(id) {
  return `${DDRAGON_CDN}/${lolDdragonVersion()}/img/item/${Number(id)}.png`;
}

function lolItemName(id, fallbackNames) {
  if (fallbackNames && fallbackNames[id]) return fallbackNames[id];
  if (typeof WIKI_STATE !== "undefined" && WIKI_STATE.allItems[id]) return WIKI_STATE.allItems[id].name;
  if (typeof LOL_DATA !== "undefined") {
    for (const pool of [LOL_DATA.items, LOL_DATA.boots, LOL_DATA.starters]) {
      const it = (pool || []).find((i) => Number(i.id) === Number(id));
      if (it) return it.name;
    }
  }
  return `Item ${id}`;
}

function lolSpellById(id) {
  if (typeof LOL_DATA !== "undefined" && LOL_DATA.spells) {
    const sp = LOL_DATA.spells.find((s) => Number(s.key) === Number(id));
    if (sp) return sp;
  }
  return EXTRA_SPELL_IDS[id] ? { id: EXTRA_SPELL_IDS[id], key: String(id), name: EXTRA_SPELL_IDS[id].replace(/^Summoner/, "") } : null;
}

function lolSpellIconUrl(id) {
  const sp = lolSpellById(id);
  return sp ? `${DDRAGON_CDN}/${lolDdragonVersion()}/img/spell/${sp.id}.png` : "";
}

function lolRuneById(id) {
  if (typeof LOL_DATA === "undefined") return null;
  for (const tree of LOL_DATA.runes || []) {
    if (tree.id === id) return tree;
    for (const k of tree.keystones || []) if (k.id === id) return k;
    for (const slot of tree.slots || []) for (const r of slot) if (r.id === id) return r;
  }
  const sh = LOL_DATA.shards || {};
  for (const cat of Object.keys(sh)) for (const s of sh[cat]) if (s.id === id) return s;
  return null;
}

function lolRuneIconUrl(info) {
  if (!info || !info.icon) return "";
  return info.icon.startsWith("http") ? info.icon : `${DDRAGON_CDN}/img/${info.icon}`;
}

// Small ranked crest (80x80). Emerald only exists as SVG on CommunityDragon.
function lolRankCrestUrl(tier) {
  const t = String(tier || "").toLowerCase();
  const base = `${CDRAGON_PLUGINS}/rcp-fe-lol-static-assets/global/default/images/ranked-mini-crests`;
  if (!LOL_TIERS.includes(t)) return `${base}/unranked.png`;
  return `${base}/${t}.${t === "emerald" ? "svg" : "png"}`;
}

// The client sends other players' ranked losses as 0. "23W 0L, 100%" would be wrong, so with that
// many wins and no loss at all only the wins are shown. null = no ranked games.
function lolRankedRecord(wins, losses) {
  const w = Number(wins) || 0, l = Number(losses) || 0;
  if (!w && !l) return null;
  if (!l && w >= 8) return { wins: w, losses: null, winRate: null };
  return { wins: w, losses: l, winRate: Math.round((w / (w + l)) * 100) };
}

function lolPositionIconUrl(role) {
  const key = POSITION_ICON_KEYS[String(role || "").toLowerCase()];
  return key ? `${CDRAGON_PLUGINS}/rcp-fe-lol-clash/global/default/assets/images/position-selector/positions/icon-position-${key}.png` : "";
}

if (typeof window !== "undefined") {
  Object.assign(window, {
    lolDdragonVersion, lolChampionById, lolChampionName, lolChampionIconUrl, lolItemIconUrl, lolItemName,
    lolSpellById, lolSpellIconUrl, lolRuneById, lolRuneIconUrl, lolRankCrestUrl, lolPositionIconUrl,
    lolRankedRecord,
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { lolRankedRecord, lolRankCrestUrl, lolPositionIconUrl, lolSpellById, lolChampionIconUrl };
}

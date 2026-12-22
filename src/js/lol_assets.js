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

// ---------------------------------------------------------------------------
// Roles and queues
// ---------------------------------------------------------------------------
const LOL_ROLES = ["top", "jungle", "mid", "adc", "support"];
const SMITE_SPELL = 11;
const SUPPORT_ITEMS = [3850, 3851, 3853, 3854, 3855, 3857, 3858, 3859, 3860, 3862, 3863, 3864, 3865, 3866, 3867, 3869, 3870, 3871, 3876, 3877];
// What the role quest slot holds for each role. Bot lane keeps boots in it, so anything else is bot lane.
const ROLE_QUEST_ITEMS = {
  1200: "top", 1220: "top", 1221: "top", 1201: "mid", 1206: "mid", 1202: "adc", 1207: "adc", 1203: "support", 1208: "support", 2055: "support",
  1204: "jungle", 1205: "jungle", 1209: "jungle", 1210: "jungle", 1211: "jungle",
};

// The role a player's own game proves, or null.
function lolProvenRole(p) {
  const quest = Number(p.questItem) || 0;
  if (quest) return ROLE_QUEST_ITEMS[quest] || "adc";
  if ((p.spells || []).map(Number).includes(SMITE_SPELL)) return "jungle";
  return (p.items || []).some((id) => SUPPORT_ITEMS.includes(Number(id))) ? "support" : null;
}

// Five players of one team -> their five roles. The League client only reports an old lane guess
// that is wrong for every third player, so the roles come from what each player did in the game:
// role quest, Smite, support item, then the champion's usual lanes and CS.
// p.fixed: a role that is already known for certain.
function lolAssignRoles(team) {
  if (team.length !== LOL_ROLES.length) return null;
  const byCs = team.map((p) => Number(p.cs) || 0).sort((a, b) => a - b);
  const points = team.map((p) => {
    const proven = lolProvenRole(p);
    const champ = lolChampionById(p.championId);
    const lanes = ((champ && champ.lanes) || []).map((l) => String(l).toLowerCase());
    const csRank = byCs.indexOf(Number(p.cs) || 0); // 0 = least
    return LOL_ROLES.map((role) => {
      const lane = lanes.indexOf(role);
      return (p.fixed === role ? 1000 : 0) + (proven === role ? 100 : 0) + (lane < 0 ? 0 : 6 - Math.min(lane, 4)) + (role === "support" ? (csRank === 0 ? 5 : -2 * csRank) : 0);
    });
  });
  let best = null;
  const walk = (i, used, sum, roles) => {
    if (i === team.length) {
      if (!best || sum > best.sum) best = { sum, roles };
      return;
    }
    LOL_ROLES.forEach((role, r) => {
      if (!used.includes(role)) walk(i + 1, used.concat(role), sum + points[i][r], roles.concat(role));
    });
  };
  walk(0, [], 0, []);
  return best.roles;
}

const LOL_QUEUES = { 420: "Ranked Solo", 440: "Ranked Flex", 710: "Ranked 5s", 450: "ARAM", 0: "Custom", 400: "Normal", 430: "Normal", 480: "Normal", 490: "Normal", 700: "Normal" };

// Bot games and special modes (URF, One for All, Swarm...) have their own names: their numbers do not
// belong in the averages of normal games. queueId is missing in games saved by older versions.
function lolQueueLabel(queueId, gameMode, mapId) {
  const mode = String(gameMode || "").toUpperCase();
  const id = queueId === undefined || queueId === null ? null : Number(queueId);
  if (mode === "CHERRY" || (id >= 1700 && id < 1800)) return "Arena";
  if (id !== null && LOL_QUEUES[id]) return LOL_QUEUES[id];
  if ((id >= 800 && id <= 899) || (id >= 31 && id <= 33)) return "Co-op vs AI";
  if (mode === "ARAM" || Number(mapId) === 12) return "ARAM";
  if ((mode && !["CLASSIC", "SWIFTPLAY"].includes(mode)) || (id >= 4300 && id < 4400)) return "Other modes";
  return "Normal";
}

if (typeof window !== "undefined") {
  Object.assign(window, {
    lolProvenRole, lolAssignRoles, lolQueueLabel,
    lolDdragonVersion, lolChampionById, lolChampionName, lolChampionIconUrl, lolItemIconUrl, lolItemName,
    lolSpellById, lolSpellIconUrl, lolRuneById, lolRuneIconUrl, lolRankCrestUrl, lolPositionIconUrl,
    lolRankedRecord,
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { lolRankedRecord, lolRankCrestUrl, lolPositionIconUrl, lolSpellById, lolChampionIconUrl };
}

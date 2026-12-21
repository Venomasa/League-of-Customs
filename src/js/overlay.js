// ============================================================================
// League of Customs - In-game overlay content
// Riot policy: overlays may only show static data that was available before the
// game. So the overlay shows player scouting (ranks, champion win rates, tags,
// premades) and your build. It never shows timers or live enemy information.
// ============================================================================

let _overlayLastJson = "";

const OVERLAY_TAG_COLORS = {
  otp: "#c792ea",
  main: "#f0e6d2",
  first: "#f2a65a",
  hot: "#3ddc97",
  cold: "#e06c75",
  inactive: "#a09b8c",
  premade: "#4fc3f7",
};

function overlayRankShort(p) {
  const tier = String(p.soloTier || "").toUpperCase();
  if (!tier || tier === "UNRANKED" || tier === "NONE") return "Unranked";
  const t = tier.charAt(0) + tier.slice(1).toLowerCase();
  if (["MASTER", "GRANDMASTER", "CHALLENGER"].includes(tier)) return `${t} ${p.soloLp || 0} LP`;
  return `${t} ${p.soloDivision || ""}`.trim();
}

// The overlay draws with GDI+, which cannot render SVG: use the PNG emblem for Emerald.
function overlayCrestUrl(tier) {
  const t = String(tier || "").toLowerCase();
  if (t === "emerald") return "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-emblem/emblem-emerald.png";
  return lolRankCrestUrl(t);
}

function overlayChampName(p) {
  if (p.championName && p.championName !== "None") return p.championName;
  if (p.championId) return lolChampionName(p.championId);
  return "?";
}

function overlayRowFor(p) {
  const row = {
    champ: overlayChampName(p),
    name: p.hiddenByGame ? "" : p.gameName || p.summonerName || "",
    rank: p.hiddenByGame ? "" : overlayRankShort(p),
    stat: "",
    tags: [],
    icon: p.championId ? lolChampionIconUrl(p.championId) : "",
    crest: p.hiddenByGame ? "" : overlayCrestUrl(p.soloTier),
  };
  if (p.isMe) row.name = "You";
  const scout = typeof SCOUT_STATE !== "undefined" && p.puuid ? SCOUT_STATE.data[p.puuid] : null;
  if (scout && typeof analyzeScout === "function") {
    const a = analyzeScout(scout.games, Number(p.championId) || 0, scout.mastery, SCOUT_STATE.queueId);
    if (a.games) {
      const champ = a.champGames ? `${Math.round(a.champWinRate * 100)}% in ${a.champGames}G on champ` : "0G on champ";
      row.stat = `${champ} • ${Math.round(a.winRate * 100)}% ${a.scope === "All" ? "recent" : a.scope}`;
      const group = SCOUT_STATE.premadeOf[p.puuid];
      if (group) row.tags.push({ t: `DUO ${group}`, c: OVERLAY_TAG_COLORS.premade });
      scoutTags(a).forEach((tag) => {
        const key = tag.cls.split(" ")[0];
        row.tags.push({ t: tag.label.replace(" STREAK", "").replace("FIRST TIME?", "1ST TIME"), c: OVERLAY_TAG_COLORS[key] || "#f0e6d2" });
      });
    }
  }
  return row;
}

function overlayBuildLine() {
  if (typeof BUILD_STATE === "undefined" || !BUILD_STATE.build) return "";
  const b = BUILD_STATE.build;
  const parts = [];
  if (b.skillMax && b.skillMax.length) parts.push("Max " + b.skillMax.join(" > "));
  const core = (b.core || []).map((id) => lolItemName(id, b.itemNames));
  const boots = (b.boots || []).map((id) => lolItemName(id, b.itemNames));
  if (core.length) parts.push(core.join(" > "));
  if (boots.length) parts.push(boots[0]);
  return parts.join("  •  ");
}

// Called whenever lobby data, scouting or the build changes.
function pushOverlayModel() {
  if (!(typeof window !== "undefined" && window.chrome && window.chrome.webview)) return;
  const data = typeof _currentLobbyData !== "undefined" ? _currentLobbyData : null;
  if (!data) return;
  const model = {
    allies: (data.allies || []).filter((p) => !p.isBot || p.championId).slice(0, 5).map(overlayRowFor),
    enemies: (data.enemies || []).filter((p) => !p.isBot || p.championId).slice(0, 5).map(overlayRowFor),
    build: overlayBuildLine(),
  };
  const json = JSON.stringify(model);
  if (json === _overlayLastJson) return;
  _overlayLastJson = json;
  try {
    window.chrome.webview.postMessage("overlay-update:" + json);
  } catch (e) {}
}

function syncOverlayEnabled() {
  if (!(typeof window !== "undefined" && window.chrome && window.chrome.webview)) return;
  const on = typeof APP_SETTINGS === "undefined" || APP_SETTINGS.overlayEnabled !== false;
  try {
    window.chrome.webview.postMessage("overlay-enabled:" + (on ? "true" : "false"));
  } catch (e) {}
}

if (typeof window !== "undefined") {
  window.pushOverlayModel = pushOverlayModel;
  window.syncOverlayEnabled = syncOverlayEnabled;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { overlayRankShort, overlayRowFor, overlayBuildLine };
}

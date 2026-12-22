// ============================================================================
// League of Customs - Overlay content (lobby, champion select, in game)
// Riot policy: overlays may only show static data that was available before the
// game. So this shows ranks, records and builds. It never shows timers, cooldowns
// or live enemy information, never a player the game hides, and a build always
// comes with other items to choose from.
// The window itself is src/Host/GameOverlayForm.cs.
// ============================================================================

let _overlayLastJson = "";

const OVERLAY_VIEWS = {
  Lobby: "lobby", Matchmaking: "lobby", ReadyCheck: "lobby",
  ChampSelect: "select",
  GameStart: "game", InProgress: "game", Reconnect: "game",
};
const OVERLAY_SETTINGS = { lobby: "overlayLobby", select: "overlaySelect", game: "overlayEnabled" };

const OVERLAY_TAG_COLORS = { otp: "#c792ea", main: "#e6d3a3", hot: "#3ddc97", cold: "#e8606a", premade: "#4fc3f7" };

function overlayView() {
  return OVERLAY_VIEWS[typeof window !== "undefined" && window._lcuPhase] || "";
}

function overlayOn(view) {
  return !!view && (typeof APP_SETTINGS === "undefined" || APP_SETTINGS[OVERLAY_SETTINGS[view]] !== false);
}

// The lobby data is loaded for the overlay even when Current Lobby is not the open page.
function overlayNeedsLobby() {
  return overlayOn(overlayView());
}

function overlayRankShort(p) {
  const tier = String(p.soloTier || "").toUpperCase();
  if (p.ranksKnown === false) return "Rank ?";
  if (!tier || tier === "UNRANKED" || tier === "NONE") return "Unranked";
  if (tier === "BOT") return "Bot";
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

function overlayRoleUrl(role) {
  const key = { TOP: "top", JUNGLE: "jungle", MIDDLE: "middle", MID: "middle", BOTTOM: "bottom", ADC: "bottom", UTILITY: "utility", SUPPORT: "utility" }[String(role || "").toUpperCase()];
  return key ? `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-clash/global/default/assets/images/position-selector/positions/icon-position-${key}.png` : "";
}

function overlayChampName(p) {
  if (Number(p.championId) > 0) return lolChampionName(p.championId);
  if (p.championName && p.championName !== "None") return p.championName;
  return ""; // nothing picked yet
}

// side: "ally" or "enemy". Who queues together is only shown for your own team.
function overlayRowFor(p, side) {
  const row = {
    champ: overlayChampName(p),
    name: p.hiddenByGame ? "" : p.gameName || p.summonerName || "",
    rank: p.hiddenByGame ? "" : overlayRankShort(p),
    hidden: !!p.hiddenByGame,
    isMe: !!p.isMe,
    games: 0,
    wr: -1,
    champGames: 0,
    champWr: -1,
    champKda: "",
    tags: [],
    mains: [],
    form: "",
    icon: Number(p.championId) > 0 ? lolChampionIconUrl(p.championId) : "",
    crest: p.hiddenByGame ? "" : overlayCrestUrl(p.soloTier),
    role: overlayRoleUrl(p.assignedPosition || p.role),
  };
  const scout = typeof SCOUT_STATE !== "undefined" && p.puuid && !p.hiddenByGame ? SCOUT_STATE.data[p.puuid] : null;
  if (!scout && typeof SCOUT_STATE !== "undefined" && SCOUT_STATE.pending.has(p.puuid)) row.loading = true;
  if (scout && typeof analyzeScout === "function") {
    const a = analyzeScout(scout.games, Number(p.championId) || 0, scout.mastery, SCOUT_STATE.queueId);
    if (a.games) {
      row.games = a.games;
      row.wr = Math.round(a.winRate * 100);
      row.champGames = a.champGames;
      row.mains = a.topChamps.map((c) => lolChampionIconUrl(c.c));
      row.form = (scout.games || [])
        .filter((g) => !isScoutRemake(g))
        .sort((x, y) => Number(y.t) - Number(x.t))
        .slice(0, 8)
        .map((g) => (g.w ? "W" : "L"))
        .join("");
      if (a.champGames) {
        row.champWr = Math.round(a.champWinRate * 100);
        if (a.champKda !== null) row.champKda = a.champKda.toFixed(1);
      }
      const group = side === "enemy" ? 0 : SCOUT_STATE.premadeOf[p.puuid];
      if (group) row.tags.push({ t: `DUO ${group}`, c: OVERLAY_TAG_COLORS.premade });
      scoutTags(a).forEach((tag) => {
        if (OVERLAY_TAG_COLORS[tag.cls]) row.tags.push({ t: tag.label.replace(" STREAK", ""), c: OVERLAY_TAG_COLORS[tag.cls] });
      });
    }
  }
  return row;
}

// ---------------------------------------------------------------------------
// Damage types: Riot's own label for each champion, from the client's data
// ---------------------------------------------------------------------------
const OVERLAY_DAMAGE = {}; // champion key -> "p" | "m" | "x", null while loading

function overlayDamageType(key) {
  if (OVERLAY_DAMAGE[key] !== undefined) return OVERLAY_DAMAGE[key];
  if (typeof fetch !== "function") return null;
  OVERLAY_DAMAGE[key] = null;
  fetch(`${CDRAGON_PLUGINS}/rcp-be-lol-game-data/global/default/v1/champions/${key}.json`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((d) => {
      OVERLAY_DAMAGE[key] = { kPhysical: "p", kMagic: "m", kMixed: "x" }[d.tacticalInfo && d.tacticalInfo.damageType] || "x";
      pushOverlayModel();
    })
    .catch(() => delete OVERLAY_DAMAGE[key]); // ask again with the next change
  return null;
}

function overlayDamage(players) {
  const out = { p: 0, m: 0, x: 0 };
  players.forEach((p) => {
    const type = Number(p.championId) > 0 ? overlayDamageType(Number(p.championId)) : null;
    if (type) out[type]++;
  });
  return out.p + out.m + out.x ? out : null;
}

// ---------------------------------------------------------------------------
// Your build
// ---------------------------------------------------------------------------
function overlayBuild() {
  if (typeof BUILD_STATE === "undefined" || !BUILD_STATE.build || !BUILD_STATE.champId) return null;
  const b = BUILD_STATE.build;
  const runes = b.runes || {};
  const rune = (id) => lolRuneIconUrl(lolRuneById(id));
  const letters = (list, max) => (list || []).slice(0, max).map((s) => String(s).toUpperCase().charAt(0));
  const imported = BUILD_STATE.importedFor === buildStateKey() && BUILD_STATE.importStatus === "ok";
  const build = {
    champ: lolChampionName(BUILD_STATE.champId),
    icon: lolChampionIconUrl(BUILD_STATE.champId),
    role: BUILD_STATE.mode === "aram" ? "ARAM" : BUILD_STATE.mode === "urf" ? "URF" : POSITION_LABELS[BUILD_STATE.position] || "",
    source: `Popular on OP.GG, ${b.games < MIN_BUILD_GAMES ? "only " : ""}${Number(b.games || 0).toLocaleString("en-US")} games`,
    status: imported ? "Runes, spells and items imported"
      : BUILD_STATE.importing ? "Importing..."
      : BUILD_STATE.locked ? (buildImportEnabled() ? "" : "Import it from Current Lobby")
      : buildImportEnabled() ? "Imported when you lock in" : "",
    done: imported,
    runes: (runes.primary || []).slice(0, 4).map(rune),
    tree: runes.secondaryTreeId ? rune(runes.secondaryTreeId) : "",
    second: (runes.secondary || []).slice(0, 2).map(rune),
    shards: (runes.shards || []).slice(0, 3).map(rune),
    spells: (b.spells || []).slice(0, 2).map(lolSpellIconUrl),
    start: (b.starter || []).slice(0, 3).map(lolItemIconUrl),
    core: (b.core || []).slice(0, 4).map(lolItemIconUrl),
    boots: b.boots && b.boots.length ? lolItemIconUrl(b.boots[0]) : "",
    options: (b.situational || []).slice(0, 5).map(lolItemIconUrl),
    skills: letters(b.skillMax, 3),
    order: letters(b.skillOrder, 18),
  };
  return build.core.length || build.skills.length ? build : null;
}

function overlaySelectNote() {
  if (typeof BUILD_STATE === "undefined" || BUILD_STATE.build) return "";
  if (!BUILD_STATE.champId) return "Pick a champion to see its build";
  if (BUILD_STATE.error) return `No build found for ${lolChampionName(BUILD_STATE.champId)}`;
  return BUILD_STATE.loading ? `Loading the ${lolChampionName(BUILD_STATE.champId)} build...` : "";
}

function overlayModel(view, data) {
  const phase = data && data.status === "active" ? OVERLAY_VIEWS[data.phase] : "";
  // Champion select fills the loading screen until the game's own list is there.
  const fits = phase === view || (view === "game" && phase === "select");
  const team = (list) => (fits ? (list || []).filter((p) => !p.isBot || p.championId).slice(0, 5) : []);
  const allies = team(data && data.allies), enemies = team(data && data.enemies);
  const custom = /custom/i.test((data && data.gameMode) || "");
  const model = {
    view,
    title: { lobby: { Matchmaking: "In queue", ReadyCheck: "Match found" }[window._lcuPhase] || "Lobby", select: "Champion select", game: "" }[view],
    allyTitle: view !== "lobby" ? "Your team" : custom ? "Blue team" : "Your party",
    enemyTitle: view === "lobby" ? "Red team" : "Enemy team",
    allies: allies.map((p) => overlayRowFor(p, "ally")),
    enemies: enemies.map((p) => overlayRowFor(p, "enemy")),
    build: view === "lobby" ? null : overlayBuild(),
  };
  if (view === "select") {
    model.allyDamage = overlayDamage(allies);
    model.enemyDamage = overlayDamage(enemies);
    model.note = overlaySelectNote();
  }
  return model;
}

// Called whenever the phase, lobby data, scouting or the build changes.
function pushOverlayModel() {
  if (!(typeof window !== "undefined" && window.chrome && window.chrome.webview)) return;
  const view = overlayView();
  if (!overlayOn(view)) return;
  const json = JSON.stringify(overlayModel(view, typeof _currentLobbyData !== "undefined" ? _currentLobbyData : null));
  if (json === _overlayLastJson) return;
  _overlayLastJson = json;
  try {
    window.chrome.webview.postMessage("overlay-update:" + json);
  } catch (e) {}
}

function syncOverlaySettings() {
  if (!(typeof window !== "undefined" && window.chrome && window.chrome.webview)) return;
  const on = {};
  Object.keys(OVERLAY_SETTINGS).forEach((view) => (on[view] = overlayOn(view)));
  try {
    window.chrome.webview.postMessage("overlay-settings:" + JSON.stringify(on));
  } catch (e) {}
  pushOverlayModel();
  if (typeof scheduleLobbyRefresh === "function" && overlayNeedsLobby()) scheduleLobbyRefresh(300);
}

if (typeof window !== "undefined") Object.assign(window, { pushOverlayModel, syncOverlaySettings });

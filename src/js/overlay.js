// ============================================================================
// League of Customs - Overlay content (lobby, champion select, in game)
// Riot policy: overlays may only show static data that was available before the
// game. So this shows ranks, records and builds. It never shows timers, cooldowns
// or live enemy information, never a player the game hides, and a build always
// comes with other items to choose from.
// The window itself is src/Host/GameOverlayForm.cs.
// ============================================================================

let _overlayLastJson = "";
let _overlayLastOptions = "";
let _overlayGameShown = false; // this game's players were sent
let _overlayOldGame = null; // the data of the game before, until the new one is read

const OVERLAY_VIEWS = {
  Lobby: "lobby", Matchmaking: "lobby", ReadyCheck: "lobby",
  ChampSelect: "select",
  GameStart: "game", InProgress: "game", Reconnect: "game",
};
const OVERLAY_SETTINGS = { lobby: "overlayLobby", select: "overlaySelect", game: "overlayEnabled" };

// What can be shown in each place, for the settings page. Hidden parts are in APP_SETTINGS.overlayHidden
// as "place.part"; everything else is shown.
const OVERLAY_PARTS = {
  lobby: [
    ["form", "Recent form", "Wins and losses of the last games, as small squares."],
    ["season", "Ranked season", "Ranked games and win rate this season."],
    ["roles", "Main roles", "The roles each player has most."],
    ["mains", "Most played champions", "The three champions each player plays most."],
    ["enemies", "Other team", "Both teams of a custom game, instead of only yours."],
    ["champions", "Your champions", "Your record on the champions of your last games, and their tier."],
    ["tiers", "Tier list", "The best champions of your lane."],
  ],
  select: [
    ["record", "Your record", "Your win rate and KDA on the champion you picked."],
    ["runes", "Runes", "Both trees and the stat shards."],
    ["spells", "Spells and starting items", ""],
    ["items", "Items", "Boots, core items and others to choose from."],
    ["skills", "Skill order", "Which skill to max first."],
    ["levels", "Skill for every level", "Levels 1 to 18 in a row."],
    ["suggest", "Picks against your opponent", "Until you lock in. A frame marks champions you play."],
    ["tiers", "Tier list", "The best champions of your lane that are still open."],
    ["combos", "Combos with your team", "How your pick does together with your teammates' picks, and what goes well with them."],
    ["versus", "Items for this game", "What is built against your lane opponent, and what fits against their team."],
    ["matchups", "Matchups", "Who your champion does well and badly against, and your win rate against the enemy picks."],
    ["damage", "Damage types", "How much physical and magic damage both teams have."],
    ["players", "Teammates", "Rank and champion record, when the game shows their names."],
  ],
  game: [
    ["allies", "Your team", "Rank and record on their champion."],
    ["enemies", "Enemy team", "Hide one team or both for a narrow overlay."],
    ["details", "More about each player", "Main roles, ranked season, CS or vision per minute and recent form."],
    ["loadout", "Runes and spells", "What everybody took, as the loading screen shows it."],
    ["labels", "Labels", "Duo groups, one-tricks, streaks, off role, and what stands out for the role."],
    ["average", "Team rank", "The average rank of each team."],
    ["damage", "Damage types", "How much physical and magic damage each team has."],
    ["items", "Items", "Starting items, core items and others to choose from."],
    ["skills", "Skill order", "Which skill to max first."],
    ["levels", "Skill for every level", "Levels 1 to 18 in a row."],
    ["lane", "Your lane", "Your champion's win rate against your lane opponent's."],
    ["versus", "Items for this game", "What is built against your lane opponent, and what fits against their team."],
    ["matchups", "Matchups", "Who your champion does well and badly against. A frame marks those in this game."],
  ],
};

function overlayShows(view, part) {
  const hidden = typeof APP_SETTINGS !== "undefined" && APP_SETTINGS.overlayHidden;
  return !(Array.isArray(hidden) && hidden.includes(`${view}.${part}`));
}

const OVERLAY_TAG_COLORS = { otp: "#c792ea", main: "#e6d3a3", hot: "#3ddc97", cold: "#e8606a", premade: "#4fc3f7", first: "#f2a65a", offrole: "#f2a65a", deaths: "#f2a65a", style: "#7fd1c0" };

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

// In Ranked Flex the flex rank counts, when there is one.
function overlayRankOf(p) {
  const flex = typeof SCOUT_STATE !== "undefined" && SCOUT_STATE.queueId === 440 && p.flexTier && !["UNRANKED", "NONE", "BOT"].includes(String(p.flexTier).toUpperCase());
  return flex ? { tier: p.flexTier, division: p.flexDivision, lp: p.flexLp, flex } : { tier: p.soloTier, division: p.soloDivision, lp: p.soloLp, flex };
}

function overlayRankShort(p) {
  const r = overlayRankOf(p);
  const tier = String(r.tier || "").toUpperCase();
  if (p.ranksKnown === false) return "Rank ?";
  if (!tier || tier === "UNRANKED" || tier === "NONE") return "Unranked";
  if (tier === "BOT") return "Bot";
  const t = tier.charAt(0) + tier.slice(1).toLowerCase();
  if (["MASTER", "GRANDMASTER", "CHALLENGER"].includes(tier)) return `${t} ${r.lp || 0} LP`;
  return `${t} ${r.division || ""}`.trim() + (r.flex ? " Flex" : "");
}

const overlayCrestUrl = (tier) => lolRankCrestUrl(tier);

function overlayRoleUrl(role) {
  const key = { TOP: "top", JUNGLE: "jungle", MIDDLE: "middle", MID: "middle", BOTTOM: "bottom", ADC: "bottom", UTILITY: "utility", SUPPORT: "utility" }[String(role || "").toUpperCase()];
  return key ? `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-clash/global/default/assets/images/position-selector/positions/icon-position-${key}.png` : "";
}

// This season's ranked games in the queue that counts. The client does not always tell the losses of others.
function overlaySeason(p) {
  if (p.hiddenByGame || p.isBot) return "";
  const flex = overlayRankOf(p).flex;
  const r = lolRankedRecord(flex ? p.flexWins : p.soloWins, flex ? p.flexLosses : p.soloLosses);
  if (!r) return "";
  return r.losses === null ? `${r.wins} ranked wins` : `${r.winRate}% of ${r.wins + r.losses} ranked`;
}

function overlayChampName(p) {
  if (Number(p.championId) > 0) return lolChampionName(p.championId);
  if (p.championName && p.championName !== "None") return p.championName;
  return ""; // nothing picked yet
}

const OVERLAY_GROUP_NAMES = { 2: "DUO", 3: "TRIO", 4: "4 STACK", 5: "5 STACK" };

function overlayRowFor(p) {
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
    crest: p.hiddenByGame ? "" : overlayCrestUrl(overlayRankOf(p).tier),
    role: overlayRoleUrl(p.assignedPosition || p.role),
    season: overlaySeason(p),
    roles: [],
    average: "",
    mastery: "",
    // On screen for everybody from the loading screen on, also for players without a name.
    spells: (p.spells || []).slice(0, 2).map(lolSpellIconUrl),
    runes: (p.runes || []).slice(0, 2).map((id) => lolRuneIconUrl(lolRuneById(id))),
  };
  const scout = typeof SCOUT_STATE !== "undefined" && p.puuid && !p.hiddenByGame ? SCOUT_STATE.data[p.puuid] : null;
  if (p.puuid && !p.hiddenByGame && typeof isScoutLoading === "function" && isScoutLoading(p.puuid)) row.loading = true;
  if (scout && typeof analyzeScout === "function") {
    const a = analyzeScout(scout.games, Number(p.championId) || 0, scout.mastery, SCOUT_STATE.queueId, SCOUT_STATE.roleOf[p.puuid]);
    if (a.games) {
      row.games = a.games;
      row.wr = Math.round(a.winRate * 100);
      row.champGames = a.champGames;
      row.mains = a.topChamps.map((c) => lolChampionIconUrl(c.c));
      row.form = a.recent
        .slice(0, 8)
        .map((g) => (g.w ? "W" : "L"))
        .join("");
      if (a.champGames) {
        row.champWr = Math.round(a.champWinRate * 100);
        if (a.champKda !== null) row.champKda = a.champKda.toFixed(1);
      }
      row.roles = a.roles.filter((r) => r.share >= 0.2).slice(0, 2).map((r) => overlayRoleUrl(r.role));
      if (a.averages) row.average = a.role === "support" ? `${a.averages.vis.toFixed(1)} vision/min` : `${a.averages.cs.toFixed(1)} CS/min`;
      if (a.masteryPoints >= 1000) row.mastery = `${Math.round(a.masteryPoints / 1000)}k mastery`;
      const group = SCOUT_STATE.premadeOf[p.puuid];
      if (group) row.tags.push({ t: `${OVERLAY_GROUP_NAMES[premadeSize(p.puuid)] || "DUO"} ${group}`, c: OVERLAY_TAG_COLORS.premade });
      const tags = scoutTags(a), style = tags.find((t) => ["style", "deaths"].includes(t.cls));
      tags.forEach((tag) => {
        if (["style", "deaths"].includes(tag.cls) && tag !== style) return; // only what stands out most
        if (OVERLAY_TAG_COLORS[tag.cls]) row.tags.push({ t: tag.label.replace(" STREAK", ""), c: OVERLAY_TAG_COLORS[tag.cls] });
      });
    }
  }
  return row;
}

// ---------------------------------------------------------------------------
// Damage types: Riot's own label for each champion, from the client's data
// ---------------------------------------------------------------------------
function overlayDamage(players) {
  const out = { p: 0, m: 0, x: 0 };
  players.forEach((p) => {
    const facts = Number(p.championId) > 0 ? championFacts(Number(p.championId)) : null;
    if (facts) out[facts.type]++;
  });
  return out.p + out.m + out.x ? out : null;
}

// ---------------------------------------------------------------------------
// Your build
// ---------------------------------------------------------------------------
// view: only the parts that are switched on there. enemies: to mark the matchups that are in this game.
function overlayBuild(view = "select", players = {}) {
  if (typeof BUILD_STATE === "undefined" || !BUILD_STATE.build || !BUILD_STATE.champId) return null;
  const b = BUILD_STATE.build;
  const runes = b.runes || {};
  const rune = (id) => lolRuneIconUrl(lolRuneById(id));
  const letters = (list, max) => (list || []).slice(0, max).map((s) => String(s).toUpperCase().charAt(0));
  const build = {
    champ: lolChampionName(BUILD_STATE.champId),
    icon: lolChampionIconUrl(BUILD_STATE.champId),
    role: buildModeLabel(),
    source: BUILD_STATE.savedDays !== null && BUILD_STATE.savedDays !== undefined ? "Saved build, OP.GG does not answer" : `${buildBorrowedFrom() ? `From ${buildBorrowedFrom()} on OP.GG` : "Popular on OP.GG"}, ${b.games < MIN_BUILD_GAMES ? "only " : ""}${Number(b.games || 0).toLocaleString("en-US")} games`,
    ...overlayImport(),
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
    picks: [],
    good: overlayMatchups(b.good, players.enemies),
    bad: overlayMatchups(b.bad, players.enemies),
  };
  if (!build.core.length && !build.skills.length) return null;
  const show = (part) => overlayShows(view, part);
  const clear = (...keys) => keys.forEach((k) => (build[k] = Array.isArray(build[k]) ? [] : ""));
  if (view === "game") {
    clear("runes", "tree", "second", "shards", "spells", "status"); // chosen already
    build.press = false;
    if (!show("items")) clear("start");
  } else {
    if (!show("runes")) clear("runes", "tree", "second", "shards");
    if (!show("spells")) clear("spells", "start");
    if (show("record")) Object.assign(build, overlayMyRecord(players.me));
  }
  if (!show("items")) clear("core", "boots", "options");
  if (!show("skills")) clear("skills");
  if (!show("levels")) clear("order");
  if (show("versus")) Object.assign(build, overlayItemAdvice(players.enemies)); // first: its page has the win rates below too
  if (!show("matchups")) clear("good", "bad");
  else if (view === "select") {
    build.picks = (players.enemies || []).map((p) => ({ id: Number(p.championId), m: Number(p.championId) > 0 ? laneMatchup(p.championId, players.enemies) : null }))
      .filter((x) => x.m).slice(0, 5).map((x) => ({ icon: lolChampionIconUrl(x.id), rate: x.m.rate }));
    if (build.picks.length) clear("good", "bad"); // what is really there says more
  }
  if (view === "game" && show("lane")) build.lane = overlayLane(players);
  // In game a champion's name alone is not worth a panel.
  const used = ["start", "core", "skills", "order", "good", "bad", "versus", "fits"].some((k) => (build[k] || []).length);
  return view === "game" && !used && !build.lane ? null : build;
}

// The bar under the champion: a button in champion select. status: its text, press: it can be pressed.
function overlayImport() {
  const state = buildImportState();
  const parts = (BUILD_STATE.gameMode || {}).id === "ULTBOOK" ? "runes and items" : "runes, spells and items";
  return {
    status: {
      busy: "Importing...",
      ok: `${buildImportedText()} imported`,
      full: "Rune pages are full: choose one",
      fail: "Import failed, press to try again",
    }[state] || `Import ${parts}`,
    press: state !== "busy",
    done: state === "ok",
  };
}

// The overlay's button was pressed.
function handleOverlayAction(data) {
  const value = String(data.value || "");
  if (data.overlayAction === "tab" && (OVERLAY_TABS[overlayView()] || []).some(([id]) => id === value)) OVERLAY_TAB.id = value;
  else if (data.overlayAction === "lane" && TIER_LANES.some(([id]) => id === value)) OVERLAY_TAB.lane = value;
  else if (data.overlayAction === "import" && overlayView() === "select" && !BUILD_STATE.importing) importCurrentBuild(false);
  pushOverlayModel();
}

// Neutral labels: every finished item has a high win rate, so the numbers only compare with each other.
function overlayItemAdvice(enemies) {
  const lane = itemsAgainstLane(enemies), team = itemsForTeam(enemies);
  return {
    versusTitle: lane ? `Built against ${lolChampionName(lane.foe)}, win rate` : "",
    versus: lane ? lane.items.map((i) => ({ icon: lolItemIconUrl(i.id), note: `${i.rate}%` })) : [],
    fits: team.map((i) => ({ icon: lolItemIconUrl(i.id), note: { wounds: "heal", pen: "tank", armor: "AD", mr: "AP" }[i.need] })),
  };
}

function overlaySuggest(data) {
  const c = counterPicks(data);
  if (!c) return {};
  return {
    suggestTitle: `Picks against ${lolChampionName(c.foe)}${c.sure ? "" : ", probably your lane"}`,
    suggest: c.picks.map((p) => ({ icon: lolChampionIconUrl(p.id), rate: p.rate, here: p.yours })),
  };
}

// You against the enemy with the same role.
function overlayLane(players) {
  const role = players.me && scoutRole(players.me.assignedPosition || players.me.role);
  const foe = role && (players.enemies || []).find((p) => scoutRole(p.assignedPosition || p.role) === role && Number(p.championId) > 0);
  const m = foe && laneMatchup(foe.championId, players.enemies);
  if (!m) return null;
  return { me: lolChampionIconUrl(BUILD_STATE.champId), foe: lolChampionIconUrl(foe.championId), name: lolChampionName(foe.championId), rate: m.rate, games: `${m.games.toLocaleString("en-US")} games` };
}

function overlayMatchups(list, enemies) {
  return (list || []).map((c) => ({
    icon: lolChampionIconUrl(c.id),
    rate: c.rate,
    here: (enemies || []).some((p) => Number(p.championId) === c.id),
  }));
}

// Your own games on the pick, out of the recent ones the app already has.
function overlayMyRecord(me) {
  const scout = me && typeof SCOUT_STATE !== "undefined" ? SCOUT_STATE.data[me.puuid] : null;
  if (!scout) return {};
  const a = analyzeScout(scout.games, BUILD_STATE.champId, scout.mastery, SCOUT_STATE.queueId);
  if (!a.games) return {};
  if (!a.champGames) return { mine: `Not in your last ${a.games} ${a.games === 1 ? "game" : "games"}` };
  return {
    mine: `your ${a.champGames} ${a.champGames === 1 ? "game" : "games"}${a.champKda !== null ? `, ${a.champKda.toFixed(1)} KDA` : ""}`,
    mineRate: Math.round(a.champWinRate * 100),
    mineGames: a.champGames,
  };
}

function overlaySelectNote() {
  if (typeof BUILD_STATE === "undefined" || BUILD_STATE.build) return "";
  if (BUILD_STATE.none) return BUILD_STATE.none;
  if (!BUILD_STATE.champId) return "Pick a champion to see its build";
  if (BUILD_STATE.error) return `OP.GG does not answer, trying again...`;
  return BUILD_STATE.loading ? `Loading the ${lolChampionName(BUILD_STATE.champId)} build...` : "";
}

function overlayModel(view, data) {
  const phase = data && data.status === "active" ? OVERLAY_VIEWS[data.phase] : "";
  // Champion select fills the loading screen until the game's own list is there.
  const fits = phase === view || (view === "game" && phase === "select");
  const team = (list) => (fits ? (list || []).filter((p) => !p.isBot || p.championId).slice(0, 5) : []);
  const mode = fits && typeof lobbyMode === "function" ? lobbyMode(data) : null;
  // Teamfight Tactics runs in the same client and game, but nothing here is about it: an empty overlay stays away.
  if (mode && mode.group === "tft") return { view, title: "", allyTitle: "", enemyTitle: "", allies: [], enemies: [], build: null };
  const arena = !!mode && mode.group === "arena";
  const allies = team(data && data.allies), enemies = arena ? [] : team(data && data.enemies);
  const custom = /custom/i.test((data && data.gameMode) || "");
  const model = {
    view,
    title: { lobby: { Matchmaking: "In queue", ReadyCheck: "Match found" }[window._lcuPhase] || "Lobby", select: "Champion select", game: "" }[view],
    allyTitle: view !== "lobby" ? "Your team" : custom ? "Blue team" : "Your party",
    enemyTitle: view === "lobby" ? "Red team" : "Enemy team",
    allies: allies.map(overlayRowFor),
    enemies: enemies.map(overlayRowFor),
    build: view === "lobby" ? null : overlayBuild(view, { me: allies.find((p) => p.isMe), enemies }),
  };
  if (model.title && mode && window._lcuPhase !== "ReadyCheck") model.title += `: ${mode.name}`;
  const show = (part) => overlayShows(view, part);
  const rows = model.allies.concat(model.enemies);
  if (view === "lobby") {
    if (!show("form")) rows.forEach((r) => (r.form = ""));
    if (!show("mains")) rows.forEach((r) => (r.mains = []));
    if (!show("season")) rows.forEach((r) => (r.season = ""));
    if (!show("roles")) rows.forEach((r) => (r.roles = []));
    if (!show("enemies")) model.enemies = [];
    const ranked = !mode || mode.build === "ranked", me = allies.concat(enemies).find((p) => p.isMe);
    return overlayLobbyTab(model, OVERLAY_TAB.id, { ranked, champions: () => overlayChampions(me, ranked), tiers: () => overlayTiers(data, true) });
  }
  if (show("damage")) {
    model.allyDamage = overlayDamage(allies);
    model.enemyDamage = overlayDamage(enemies);
  }
  if (view === "select") {
    model.note = overlaySelectNote();
    if (show("suggest") && fits) Object.assign(model, overlaySuggest(data));
    rows.forEach((r) => (r.spells = r.runes = [])); // the client shows them right next to it
    if (!show("players")) model.allies = model.enemies = [];
    else if (model.build && model.build.mine) model.allies = model.allies.filter((r) => !r.isMe); // on the build already
    return overlaySelectTab(model, OVERLAY_TAB.id, { ranked: fits && !!mode && mode.build === "ranked", combos: () => overlayCombos(data), tiers: () => overlayTiers(data) });
  }
  if (!show("labels")) rows.forEach((r) => (r.tags = []));
  if (!show("loadout")) rows.forEach((r) => (r.spells = r.runes = []));
  model.details = show("details");
  model.playing = fits && typeof data.gameTime === "number"; // loading is over: the overlay gets small
  if (show("average") && !(mode && mode.group === "arena")) {
    model.allyRank = overlayTeamRank(allies);
    model.enemyRank = overlayTeamRank(enemies);
  }
  if (!show("allies")) Object.assign(model, { allies: [], allyDamage: null });
  if (!show("enemies")) Object.assign(model, { enemies: [], enemyDamage: null });
  return overlayGameTab(model, OVERLAY_TAB.id, !!mode && mode.build === "ranked");
}

// Of the ranks everybody can look up, and only when most of the team has one.
function overlayTeamRank(players) {
  const avg = players.length ? teamAverage(players.filter((p) => !p.hiddenByGame && !p.isBot)) : null;
  return avg && avg.ranked >= 3 ? `Average ${avg.name}` : "";
}

// Called whenever the phase, lobby data, scouting or the build changes.
function pushOverlayModel() {
  if (!(typeof window !== "undefined" && window.chrome && window.chrome.webview)) return;
  const view = overlayView();
  let data = typeof _currentLobbyData !== "undefined" ? _currentLobbyData : null;
  const source = data && data.status === "active" ? OVERLAY_VIEWS[data.phase] : "";
  overlayTabsFor(view);
  if (view !== "game") {
    _overlayGameShown = false;
    if (source === "game") _overlayOldGame = data;
  }
  if (!overlayOn(view)) return;
  if (view === "game") {
    if (data === _overlayOldGame) data = null;
    const players = !!data && (source === "game" || source === "select");
    // The game did not answer for a moment: what is on screen is still right.
    if (!players && _overlayGameShown) return;
    if (players) _overlayGameShown = true;
  }
  const json = JSON.stringify(overlayModel(view, data));
  if (json === _overlayLastJson) return;
  _overlayLastJson = json;
  try {
    window.chrome.webview.postMessage("overlay-update:" + json);
  } catch (e) {}
}

function syncOverlaySettings() {
  if (!(typeof window !== "undefined" && window.chrome && window.chrome.webview)) return;
  const s = APP_SETTINGS;
  const options = { mouse: s.overlayMouse !== false, size: s.overlaySize, opacity: s.overlayOpacity, autoHide: s.overlayAutoHide, small: s.overlaySmall !== false, hideKey: s.overlayHideKey, moveKey: s.overlayMoveKey };
  Object.keys(OVERLAY_SETTINGS).forEach((view) => (options[view] = overlayOn(view)));
  const json = JSON.stringify(options);
  try {
    if (json !== _overlayLastOptions) window.chrome.webview.postMessage("overlay-settings:" + json);
    _overlayLastOptions = json;
  } catch (e) {}
  pushOverlayModel();
  if (typeof scheduleLobbyRefresh === "function" && overlayNeedsLobby()) scheduleLobbyRefresh(300);
}

if (typeof window !== "undefined") Object.assign(window, { pushOverlayModel, syncOverlaySettings, handleOverlayAction });

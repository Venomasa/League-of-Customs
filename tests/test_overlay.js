// What the overlay shows in a lobby, champion select and a game, and what it must never show (overlay.js).
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const ctx = loadScripts(["lol_data.js", "lol_assets.js", "app.js", "current_lobby.js", "scouting.js", "build_import.js", "own_builds.js", "popular_picks.js", "matchups.js", "tier_list.js", "champion_extras.js", "profile_stats.js", "insights.js", "overlay.js", "overlay_tabs.js", "overlay_settings.js"]);
const run = (code) => vm.runInContext(code, ctx);
const get = (code) => JSON.parse(run(`JSON.stringify(${code})`));

run(`
  var sent = [];
  window.chrome = { webview: { postMessage: (m) => sent.push(m) } };
  var player = (o) => Object.assign({ puuid: "a", gameName: "Name", championId: 103, soloTier: "GOLD", soloDivision: "II", ranksKnown: true }, o);
  var games = (c, n, w) => Array.from({ length: n }, (_, i) => ({ id: i, c, w: i < w, k: 5, de: 2, a: 5, t: Date.now() - i * 1e7, d: 1800, q: 420, tm: 100 }));
  SCOUT_STATE.data.a = { games: games(103, 10, 7) };
  SCOUT_STATE.premadeOf = { a: 1 };
  Object.assign(CHAMPION_FACTS, { 103: { type: "m", heals: 0 }, 64: { type: "p", heals: 0 }, 238: { type: "p", heals: 0 } });
`);

// A player the game hides: champion only, whatever else is known about them.
const hidden = get(`overlayRowFor(player({ hiddenByGame: true }), "enemy")`);
assert.deepStrictEqual([hidden.champ, hidden.name, hidden.rank, hidden.crest, hidden.games, hidden.form, hidden.tags.length, hidden.mains.length], ["Ahri", "", "", "", 0, "", 0, 0]);

const ally = get(`overlayRowFor(player())`);
assert.deepStrictEqual([ally.rank, ally.champGames, ally.champWr, ally.form], ["Gold II", 10, 70, "WWWWWWWL"]);
run(`SCOUT_STATE.premadeOf = { a: 1, b: 1 }`);
assert.ok(ally.tags.some((t) => t.t === "DUO 1"));
run(`SCOUT_STATE.premadeOf = { a: 1, b: 1, c: 1, d: 2, e: 2 }`);
assert.ok(get(`overlayRowFor(player())`).tags.some((t) => t.t === "TRIO 1"));
assert.strictEqual(hidden.tags.length, 0, "a hidden player is in no group");
assert.strictEqual(get(`overlayRowFor(player({ championId: 0, championName: "None" }), "ally")`).champ, "");

// Each view only takes data of its own phase; champion select fills the loading screen.
const model = (phase, data) => get(`(window._lcuPhase = "${phase}", overlayModel(overlayView(), ${data}))`);
const select = `{ status: "active", phase: "ChampSelect", allies: [player(), player({ championId: 64 }), player({ championId: 0 })], enemies: [] }`;
run(`OVERLAY_TAB.id = "team"`);
const m = model("ChampSelect", select);
assert.deepStrictEqual([m.view, m.allies.length, m.allyDamage, m.enemyDamage], ["select", 3, { p: 1, m: 1, x: 0 }, null]);
assert.strictEqual(model("Lobby", select).allies.length, 0);
assert.strictEqual(model("GameStart", select).allies.length, 3);
assert.strictEqual(model("InProgress", `{ status: "active", phase: "Lobby", allies: [player()] }`).allies.length, 0);
assert.strictEqual(model("ReadyCheck", "null").title, "Match found");

// The build always comes with a choice of items, and there is none for Arena.
run(`Object.assign(BUILD_STATE, { champId: 103, champKey: "AHRI", position: "mid", mode: "ranked", build: { games: 1200, core: [1, 2, 3], situational: [4, 5, 6, 7, 8, 9], boots: [3020], skillMax: ["Q", "W", "E"], skillOrder: ["Q", "W"], runes: {} } })`);
const b = get("overlayBuild()");
assert.deepStrictEqual([b.core.length, b.options.length, b.role, b.source], [3, 5, "Mid", "Popular on OP.GG, 1,200 games"]);
// Every mode by Riot's own name for it, or by queue and map when the name is missing.
[[2400, "KIWI", 12, "mayhem", "ARAM: Mayhem", "aram"], [2400, "ARAM", 12, "mayhem", "ARAM: Mayhem", "aram"], [2400, "", 0, "mayhem", "ARAM: Mayhem", "aram"], [2450, "KIWI_JADE", 12, "mayhem", "ARAM: Mayhem Classic-ish", null],
  [450, "ARAM", 12, "aram", "ARAM", "aram"], [0, "", 12, "aram", "ARAM", "aram"], [1700, "CHERRY", 30, "arena", "Arena", null], [1900, "URF", 11, "urf", "URF", null], [4310, "JADE", 453, "classic", "Classic Rift", null],
  [1100, "TFT", 22, "tft", "Teamfight Tactics", null], [420, "CLASSIC", 11, "rift", "Ranked Solo/Duo", "ranked"], [480, "SWIFTPLAY", 11, "rift", "Swiftplay", "ranked"], [0, "PRACTICETOOL", 11, "rift", "Practice Tool", "ranked"],
  [undefined, "", undefined, "rift", "Summoner's Rift", "ranked"], [1400, "ULTBOOK", 11, "special", "Ultimate Spellbook", "ranked"], [9999, "NEW_MODE", 11, "special", "New mode", null]]
  .forEach(([q, id, map, group, name, build]) => {
    const x = get(`lolMode(${q}, "${id}", ${map})`);
    assert.deepStrictEqual([x.group, x.name, x.build], [group, name, build], `${q} ${id} ${map}`);
  });
// ARAM: Mayhem takes the ARAM build and says where it is from; there is no lane in it.
run(`handleMyChampSelect({ inChampSelect: true, championId: 103, queueId: 2400, modeId: "KIWI", mapId: 12, assignedPosition: "middle" })`);
assert.deepStrictEqual(get("[BUILD_STATE.mode, buildModeLabel(), buildBorrowedFrom()]"), ["aram", "ARAM", "normal ARAM"]);
assert.ok(run("sent.some((m) => m.startsWith('get-champion-build:') && JSON.parse(m.slice(19)).mode === 'aram')"));
run("resetBuildState()");
// Opened during the game: still ARAM, not Summoner's Rift.
run(`ensureBuildForGame({ phase: "InProgress", gameMode: "KIWI", modeId: "KIWI", queueId: 2400, mapId: 12, allies: [player({ isMe: true })], enemies: [] })`);
assert.strictEqual(run("BUILD_STATE.mode"), "aram");
run(`resetBuildState(); handleMyChampSelect({ inChampSelect: true, championId: 103, queueId: 1900, modeId: "URF", mapId: 11 })`);
assert.deepStrictEqual(get("[BUILD_STATE.champId, overlaySelectNote()]"), [0, "No build statistics for URF"]);
run("resetBuildState()");
// Teamfight Tactics: nothing at all. Arena: only your own team, whoever was with you in champion select.
const tft = model("InProgress", `{ status: "active", phase: "InProgress", queueId: 1100, modeId: "TFT", mapId: 22, allies: [player()], enemies: [player()] }`);
assert.deepStrictEqual([tft.title, tft.allies.length, tft.enemies.length, tft.build], ["", 0, 0, null]);
run(`var realView = renderCurrentLobbyView, realFresh = keepGameFresh; renderCurrentLobbyView = keepGameFresh = () => {};
  var arena = (phase, allies, enemies) => handleCurrentLobbyResult({ status: "active", phase, queueId: 1700, modeId: "CHERRY", mapId: 30, allies, enemies });
  arena("ChampSelect", [player({ puuid: "me", isMe: true }), player({ puuid: "mate" })], []);
  arena("InProgress", [player({ puuid: "x" }), player({ puuid: "me", isMe: true })], [player({ puuid: "mate" }), player({ puuid: "y" })]);
  renderCurrentLobbyView = realView; keepGameFresh = realFresh;`);
assert.deepStrictEqual(get("[_currentLobbyData.allies.map((p) => p.puuid), _currentLobbyData.enemies.length]"), [["me", "mate"], 2]);
assert.strictEqual(model("InProgress", "_currentLobbyData").enemies.length, 0);
// Ranked Flex shows the flex rank, and the Classic modes' own champion numbers have a name.
assert.strictEqual(run(`SCOUT_STATE.queueId = 440, overlayRankShort(player({ flexTier: "SILVER", flexDivision: "I" }))`), "Silver I Flex");
assert.strictEqual(run(`SCOUT_STATE.queueId = 0, overlayRankShort(player({ flexTier: "SILVER", flexDivision: "I" }))`), "Gold II");
assert.strictEqual(run("lolChampionName(60103)"), "Ahri");
run(`Object.assign(BUILD_STATE, { champId: 103, champKey: "AHRI", position: "mid", mode: "ranked", build: { games: 1200, core: [1, 2, 3], runes: {} } })`);
run(`handleMyChampSelect({ inChampSelect: true, championId: 103, gameMode: "CHERRY" })`);
assert.strictEqual(run("BUILD_STATE.champId"), 0);

// Turned off: nothing is loaded or sent for that place.
run(`APP_SETTINGS.overlaySelect = false; window._lcuPhase = "ChampSelect"; sent.length = 0; pushOverlayModel();`);
assert.strictEqual(run("sent.length"), 0);
assert.strictEqual(run("overlayNeedsLobby()"), false);
run("syncOverlaySettings()");
assert.deepStrictEqual(JSON.parse(run("sent[0]").slice("overlay-settings:".length)), {
  mouse: true, size: 100, opacity: 100, autoHide: 0, small: true, hideKey: "Ctrl+Shift+Z", moveKey: "Ctrl+Shift+X", tabKey: "Ctrl+Shift+A", sizeKey: "Ctrl+Shift+S", lobby: true, select: false, game: true,
});

// The overlay gets small with the game's own answer, not before.
assert.deepStrictEqual([model("InProgress", `{ status: "active", phase: "InProgress", allies: [player()] }`).playing, model("InProgress", `{ status: "active", phase: "InProgress", gameTime: 1, allies: [player()] }`).playing], [false, true]);

// Lobby: a custom game has a tab for each team, yours first, then your champions and the tier list.
{
  run(`APP_SETTINGS.overlayHidden = []; SCOUT_STATE.data.me = { games: games(103, 6, 5).concat(games(90, 3, 3)) };
    var room = { status: "active", phase: "Lobby", queueId: 0, modeId: "CLASSIC", mapId: 11, gameMode: "Custom", allies: [player({ puuid: "x" })], enemies: [player({ puuid: "me", isMe: true, championId: 0 })] }; window._lcuPhase = "None"; pushOverlayModel()`);
  const at = (id, data) => (run(`OVERLAY_TAB.id = "${id}"`), model("Lobby", data));
  const first = at("", "room");
  assert.deepStrictEqual([first.tabs.map((t) => t.label), first.allies.length, first.enemies.length], [["Blue team", "Red team", "Champions", "Tier list"], 0, 1]);
  assert.strictEqual(at("party", "room").allies.length, 1);
  const own = at("champions", "room").lists[0];
  assert.deepStrictEqual([own.title, own.rows.map((r) => [r.name, r.cells, r.rate])], ["Last 9 games", [["Ahri", ["83%", "5.0", "6"], 83], ["Malzahar", ["100%", "5.0", "3"], 50]]], "three games are too few for a color");
  assert.deepStrictEqual(at("", `Object.assign({}, room, { allies: room.enemies, enemies: [] })`).tabs.map((t) => t.label), ["Party", "Champions", "Tier list"]);
  assert.deepStrictEqual(at("", `Object.assign({}, room, { allies: room.enemies, enemies: [], queueId: 450, modeId: "ARAM", mapId: 12 })`).tabs.map((t) => t.label), ["Party", "Champions"], "no lanes, no tier list");
  run(`Object.assign(TIER_LIST, { loading: false, askedAt: 0 }); OVERLAY_TAB.id = ""`);
}

// Nothing in the messages may look like live game information.
run(`APP_SETTINGS.overlaySelect = true; window._lcuPhase = "InProgress"; _currentLobbyData = { status: "active", phase: "InProgress", gameTime: 700, allies: [player({ kills: 3, cs: 90, level: 9 })], enemies: [player({ kills: 7, cs: 91, level: 11 })] }; sent.length = 0; pushOverlayModel();`);
assert.ok(!/kills|"cs"|level|gameTime|cooldown|timer|gold"/i.test(run("sent[0]")));

// A running game gives the champion's name only; the number is filled in for icons and records.
run(`handleCurrentLobbyResult({ status: "active", phase: "InProgress", allies: [{ championName: "MonkeyKing", championId: 0 }], enemies: [{ championName: "Kaisa", championId: 0 }] })`);
assert.deepStrictEqual(get("[_currentLobbyData.allies[0].championId, _currentLobbyData.enemies[0].championId]"), [62, 145]);

// The enemy names only come with the game's own list: keep looking until it is there.
run(`
  var delays = []; scheduleLobbyRefresh = (ms) => delays.push(ms); isLobbyPageActive = () => true;
  window._lcuPhase = "InProgress"; handleCurrentLobbyResult({ status: "active", phase: "InProgress", allies: [], enemies: [] });
  handleCurrentLobbyResult({ status: "active", phase: "InProgress", gameTime: 3, allies: [], enemies: [] });
  window._lcuPhase = "Lobby"; handleCurrentLobbyResult({ status: "active", phase: "Lobby", allies: [], enemies: [] });
`);
assert.deepStrictEqual(get("delays"), [4000, 30000]);

// Parts the user switched off are not sent, and the rest stays.
run(`
  APP_SETTINGS.overlayHidden = [];
  Object.assign(BUILD_STATE, { champId: 103, champKey: "AHRI", position: "mid", mode: "ranked", error: null, savedDays: null, build: { games: 1200, core: [1, 2, 3], situational: [4], boots: [3020], starter: [1056], spells: [4, 14],
    skillMax: ["Q", "W", "E"], skillOrder: ["Q", "W"], runes: { primary: [8112] }, good: [{ id: 81, rate: 56 }], bad: [{ id: 64, rate: 43 }] } });
  var inGame = { status: "active", phase: "InProgress", allies: [player({ isMe: true })], enemies: [player({ championId: 64 })] };
  var inSelect = { status: "active", phase: "ChampSelect", allies: [player({ isMe: true }), player({ championId: 64 })], enemies: [] };
`);
const gameTab = (id, data) => (run(`OVERLAY_TAB.id = "${id}"`), model("InProgress", data));
const g = gameTab("teams", "inGame"), gm = gameTab("matchups", "inGame"), gb = gameTab("build", "inGame");
const good = gm.groups.find((x) => x.tone === "good").list[0], bad = gm.groups.find((x) => x.tone === "bad").list[0];
assert.deepStrictEqual([bad.rate, bad.here, good.here, gb.build.runes.length, gb.build.start.length], [43, true, false, 0, 1]);
// Every tab keeps the width of both teams, and what stays while playing is in all of them.
assert.deepStrictEqual([g, gm, gb].map((x) => [x.teams, x.allies.length, !!x.build, x.strip.core.length, x.tabs.find((k) => k.on).id]), [[2, 1, false, 3, "teams"], [2, 0, false, 3, "matchups"], [2, 0, true, 3, "build"]]);
assert.deepStrictEqual([g.allyDamage, g.enemyDamage], [{ p: 0, m: 1, x: 0 }, { p: 1, m: 0, x: 0 }]);
const tab = (id, data) => (run(`OVERLAY_TAB.id = "${id}"`), model("ChampSelect", data));
const s = tab("build", "inSelect");
assert.deepStrictEqual([s.build.mineRate, s.build.mine, s.allies.length, s.build.good.length], [70, "your 10 games, 5.0 KDA", 0, 0]);
assert.strictEqual(tab("team", "inSelect").allies.length, 1, "your record is on the build, so your row is not repeated");
run(`APP_SETTINGS.overlayHidden = ["game.enemies", "game.items", "game.matchups", "game.labels", "select.record", "select.runes", "select.players"]`);
const g2 = gameTab("teams", "inGame"), g2b = gameTab("build", "inGame");
assert.deepStrictEqual([g2.enemies.length, g2.enemyDamage, g2.allies.length, g2.allies[0].tags.length], [0, null, 1, 0]);
assert.deepStrictEqual([g2b.build.core.length, g2b.build.start.length, g2b.build.bad.length, g2b.build.skills.length], [0, 0, 0, 3]);
const s2 = tab("build", "inSelect"), s3 = tab("team", "inSelect");
assert.deepStrictEqual([s2.build.mine, s2.build.runes.length, s2.build.core.length, s3.allies.length, s3.allyDamage.p], [undefined, 0, 3, 0, 1]);
run(`APP_SETTINGS.overlayHidden = ["game.items", "game.matchups", "game.skills", "game.levels"]`);
assert.strictEqual(gameTab("build", "inGame").build, null, "a champion's name alone is not a build");

// Settings page: one switch changes one part, and the examples follow the switches.
run(`APP_SETTINGS.overlayHidden = ["game.items"]; setOverlayPart("game", "damage", false); setOverlayPart("game", "items", true)`);
assert.deepStrictEqual(get("APP_SETTINGS.overlayHidden"), ["game.damage"]);
const example = get(`overlayExampleModel("game", "teams")`);
assert.deepStrictEqual([example.allies.length, example.enemies.length, example.allyDamage, example.strip.core.length, get(`overlayExampleModel("game", "matchups")`).lists.find((x) => /^Hardest/.test(x.title)).rows[0].here], [5, 5, undefined, 3, true]);
assert.strictEqual(run("BUILD_STATE.champKey"), "AHRI", "the example leaves the real build alone");
run(`["lobby", "select", "game"].forEach((v) => OVERLAY_PARTS[v].forEach(([part]) => { APP_SETTINGS.overlayHidden = [v + "." + part]; const all = () => JSON.stringify(OVERLAY_VIEWS_OF[v].map(([t]) => overlayExampleModel(v, t))); const a = all(); APP_SETTINGS.overlayHidden = []; if (a === all()) throw new Error("no effect: " + v + "." + part); }))`);

// Keys: the physical key counts, so an Arabic layout gives the same result.
const key = (o) => run(`overlayKeyText(${JSON.stringify(o)})`);
assert.strictEqual(key({ key: "\u0626", code: "KeyZ", ctrlKey: true, shiftKey: true }), "Ctrl+Shift+Z");
assert.strictEqual(key({ key: "F9", code: "F9" }), "F9");
assert.strictEqual(key({ key: "q", code: "KeyQ" }), null, "a bare letter casts a spell");
assert.strictEqual(key({ key: "Q", code: "KeyQ", shiftKey: true }), null);
assert.strictEqual(key({ key: "Shift", code: "ShiftLeft", shiftKey: true }), "");

// OP.GG does not answer: it asks again by itself and says so, instead of "no build".
run(`
  var timers = []; setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; }; clearTimeout = () => {};
  window._lcuPhase = "ChampSelect"; resetBuildState(); sent.length = 0;
  handleMyChampSelect({ inChampSelect: true, championId: 166, gameMode: "PRACTICETOOL", assignedPosition: "" });
`);
const asked = () => get(`sent.filter((m) => m.startsWith("get-champion-build:")).map((m) => JSON.parse(m.slice(19)))`);
assert.deepStrictEqual([asked()[0].champion, asked()[0].position, asked()[0].mode], ["AKSHAN", "mid", "ranked"]);
run(`handleChampionBuild({ requestId: BUILD_STATE.requestId, ok: false, error: "The operation has timed out" })`);
assert.strictEqual(run("overlaySelectNote()"), "OP.GG does not answer, trying again...");
run(`{ const t = timers.filter((x) => x.ms === 2000).pop(); t.fn(); }`);
assert.strictEqual(asked().length, 2);
run(`handleChampionBuild({ requestId: BUILD_STATE.requestId, ok: false, error: "x" })`);
assert.ok(run("timers.some((x) => x.ms === 5000)"), "and waits longer the next time");

// A lane without numbers falls back to the champion's usual lane, once.
run(`sent.length = 0; handleMyChampSelect({ inChampSelect: true, championId: 166, gameMode: "CLASSIC", assignedPosition: "utility" });
  handleChampionBuild({ requestId: BUILD_STATE.requestId, ok: true, text: "class LolGetChampionAnalysis: data\\nclass Data: runes\\n\\nLolGetChampionAnalysis(Data(null))" })`);
assert.deepStrictEqual(asked().map((r) => r.position), ["support", "mid"]);

// The app was opened during the game: the build still comes, and nothing is imported.
run(`resetBuildState(); sent.length = 0; ensureBuildForGame({ phase: "InProgress", gameMode: "PRACTICETOOL", allies: [{ isMe: true, championId: 166 }], enemies: [] })`);
assert.deepStrictEqual([asked()[0].champion, run("BUILD_STATE.locked")], ["AKSHAN", false]);

// The numbers behind each player: season, roles, CS, spells and runes, and the lane.
{
  run(`APP_SETTINGS.overlayHidden = []; sent.length = 0; window._lcuPhase = "InProgress";
    var deep = (o) => player(Object.assign({ puuid: "d", assignedPosition: "MIDDLE", soloWins: 60, soloLosses: 40, spells: [4, 14], runes: [8112, 8200] }, o));
    SCOUT_STATE.queueId = 420; SCOUT_STATE.premadeOf = {}; SCOUT_STATE.roleOf.d = "MIDDLE";
    SCOUT_STATE.data.d = { mastery: { 103: 45200 }, games: games(103, 20, 11).map((g) => Object.assign(g, { s: [4, 14], qi: 0, it: [], cs: 222, dm: 20000, vs: 22, de: 7 })) };
    Object.assign(BUILD_STATE, { champId: 103, champKey: "AHRI", position: "mid", lane: null, mode: "ranked", build: { games: 1200, core: [1, 2, 3], runes: {}, good: [{ id: 64, rate: 60 }], bad: [] } });
    var live = { status: "active", phase: "InProgress", queueId: 420, modeId: "CLASSIC", mapId: 11, allies: [deep({ isMe: true }), deep(), deep()], enemies: [deep({ puuid: "x", championId: 64, assignedPosition: "JUNGLE" }), deep({ puuid: "", championId: 238, hiddenByGame: true })] };`);
  const row = get(`overlayRowFor(deep())`);
  assert.deepStrictEqual([row.season, row.average, row.mastery, row.roles.length, row.spells.length, row.runes.length], ["60% of 100 ranked", "7.4 CS/min", "45k mastery", 1, 2, 2]);
  assert.strictEqual(get(`overlayRowFor(deep({ soloLosses: 0 }))`).season, "60 ranked wins", "the client hides the losses of others: no 100%");
  const quiet = get(`overlayRowFor(deep({ hiddenByGame: true }))`);
  assert.deepStrictEqual([quiet.season, quiet.average, quiet.mastery, quiet.roles.length, quiet.spells.length], ["", "", "", 0, 2], "hidden: only what the loading screen shows");
  // OP.GG is asked once, then the lane opponent and the enemy picks have a win rate.
  assert.ok(!get("(OVERLAY_TAB.id = 'matchups', overlayModel('game', live))").groups.some((x) => /^Your lane/.test(x.title)));
  get("overlayModel('game', live)");
  const asked = get(`sent.filter((x) => x.startsWith("get-lane-matchups:"))`);
  assert.deepStrictEqual(asked, ['get-lane-matchups:{"champion":"AHRI","position":"mid","opponent":"ZED","versus":true}'], "one page has it all");
  run(`handleBuildImportMessage({ buildType: "lane-matchups", champion: "AHRI", position: "mid", opponent: "ZED", versus: true, ok: true, list: [[238, 4119, 2104], [64, 60, 50]],
    items: [[3157, 386, 216], [3118, 476, 257], [3041, 400, 330], [3089, 40, 30]], boots: [[3020, 2394, 1216], [3047, 467, 247]] })`);
  const lane = get("(OVERLAY_TAB.id = 'matchups', overlayModel('game', live))").groups[0], g = get("(OVERLAY_TAB.id = 'teams', overlayModel('game', live))");
  assert.deepStrictEqual([lane.title, lane.list[0].rate, g.details, g.allyRank, g.enemyRank], ["Your lane against Zed, 4,119 games", 51, true, "Average Gold II", ""]);
  const s = get(`(live.phase = "ChampSelect", OVERLAY_TAB.id = "matchups", overlayModel("select", live))`), team = get(`(OVERLAY_TAB.id = "team", overlayModel("select", live))`);
  assert.deepStrictEqual([s.lists[0].title, s.lists[0].rows.map((p) => p.rate), s.groups.some((x) => x.title === "Good against"), team.allies[0].spells.length], ["Their picks, your lane first", [51], false, 0], "60 games are too few to count");
  run(`OVERLAY_TAB.id = ""`);
  assert.strictEqual(run(`laneMatchup(238, [])`).rate, 51);
  assert.strictEqual(run(`BUILD_STATE.mode = "aram", laneMatchup(238, [])`), null);
}

// What to pick and to build against this enemy team.
{
  run(`BUILD_STATE.mode = "ranked"; window._lcuPhase = "InProgress"; live.phase = "InProgress"; SCOUT_STATE.premadeOf = {};`);
  const g = get("(OVERLAY_TAB.id = 'matchups', overlayModel('game', live))").groups.find((x) => /^Built/.test(x.title));
  run(`OVERLAY_TAB.id = ""`);
  assert.strictEqual(g.title, "Built against Zed, win rate");
  assert.deepStrictEqual(g.list.map((x) => x.note), ["51%", "53%", "54%", "56%"], "boots first, then by games; no Mejai's, nothing with 40 games");
  // The enemy's lane is not told in champion select: Zed is a mid laner, Lee Sin and Jinx are not.
  assert.deepStrictEqual(get(`laneOpponent([{ championId: 64 }, { championId: 238 }, { championId: 222 }], "mid")`), { id: 238, sure: false });
  assert.strictEqual(run(`laneOpponent([{ championId: 64 }, { championId: 222 }], "mid")`), null, "nobody of them plays mid");
  assert.strictEqual(run(`laneOpponent([], "mid")`), null);
  assert.deepStrictEqual(get(`laneOpponent([{ championId: 222, assignedPosition: "MIDDLE" }, { championId: 238 }], "mid")`), { id: 222, sure: true });

  // Before you lock in: champions that do well against them, yours first, without picked and banned ones.
  run(`var draft = { status: "active", phase: "ChampSelect", queueId: 420, modeId: "CLASSIC", mapId: 11, allies: [player({ isMe: true, championId: 0 }), player({ puuid: "", championId: 64 })], enemies: [{ championId: 238 }, { championId: 0 }] };
    window._lcuPhase = "ChampSelect"; resetBuildState(); sent.length = 0;
    handleMyChampSelect({ inChampSelect: true, championId: 0, queueId: 420, gameMode: "CLASSIC", mapId: 11, assignedPosition: "middle", bans: [127] });`);
  assert.strictEqual(run("counterPicks(draft)"), null);
  const ask = JSON.parse(run("sent.find((x) => x.startsWith('get-lane-matchups:'))").slice(18));
  assert.deepStrictEqual([ask.champion, ask.position, ask.versus], ["ZED", "mid", undefined]);
  // Zed's wins: 45% against Ahri, 40% against Lissandra (banned), 44% against Lee Sin (taken), 40% of only 90 games against Anivia, 46% against Malzahar, 55% against Jinx.
  run(`handleBuildImportMessage({ buildType: "lane-matchups", champion: "ZED", position: "mid", ok: true, list: [[103, 4000, 1800], [127, 5000, 2000], [64, 5000, 2200], [34, 90, 36], [90, 9000, 4140], [222, 5000, 2750], [4, 50, 10]] })`);
  const c = get("counterPicks(draft)");
  assert.deepStrictEqual([c.foe, c.sure, c.picks.map((p) => p.id), c.picks[0].rate, c.picks[0].yours], [238, false, [103, 90], 55, true]);
  const shown = get("overlayModel('select', draft)");
  assert.deepStrictEqual([shown.suggestTitle, shown.suggest.length, shown.suggest[0].here], ["Picks against Zed, probably your lane", 2, true]);
  assert.ok(run("counterPicksHtml(draft)").includes("probably your Mid opponent"));
  assert.deepStrictEqual(shown.tabs.map((t) => [t.id, t.on]), [["build", true], ["matchups", false], ["team", false], ["tiers", false]]);

  // Combos: before the pick what goes with the jungler, afterwards the pair. OP.GG is asked once each.
  run(`_currentLobbyData = draft; sent.length = 0; handleOverlayAction({ overlayAction: "tab", value: "team" }); overlayModel("select", draft)`);
  const wanted = () => get(`sent.filter((x) => x.startsWith("get-synergies:")).map((x) => JSON.parse(x.slice(14))).map((x) => [x.champion, x.lane, x.partner])`);
  assert.deepStrictEqual(wanted(), [["LEE_SIN", "jungle", "mid"]]);
  assert.strictEqual(get("overlayModel('select', draft)").note, "Loading combos from OP.GG...");
  const partners = (champion, lane, partner, rows) => run(`handleBuildImportMessage(${JSON.stringify({ buildType: "synergies", champion, lane, partner, ok: true, text: `class A: data\nclass B: synergies\nclass C: synergy_champion_id,play,win\n\nA(B([${rows.map((r) => `C(${r})`)}]))` })})`);
  partners("LEE_SIN", "jungle", "mid", ["103,300,165", "127,300,170", "90,300,140", "4,40,30"]);
  const combo = get("overlayModel('select', draft)");
  assert.deepStrictEqual([combo.groups.map((g) => [g.title, g.list.map((x) => x.rate)]), combo.note, combo.build], [[["Mid picks that go with Lee Sin", [55]]], "", null], "not the banned one, not one that loses, not one with 40 games");
  run(`Object.assign(BUILD_STATE, { champId: 90, champKey: "MALZAHAR", position: "mid", mode: "ranked", locked: true }); overlayModel("select", draft)`);
  assert.deepStrictEqual(wanted()[1], ["MALZAHAR", "mid", "jungle"]);
  partners("MALZAHAR", "mid", "jungle", ["59,200,110"]);
  const pair = get("overlayModel('select', draft)");
  assert.deepStrictEqual([pair.lists[0].title, pair.lists[0].rows.map((r) => [r.name, r.cells]), (pair.groups || []).length], ["Malzahar with your team", [["Lee Sin", ["47%", "300"]]], 0], "found on the other champion's side");

  // Tier list: your lane without picks and bans, your own pick from anywhere, another lane by its button.
  run(`handleOverlayAction({ overlayAction: "tab", value: "tiers" })`);
  assert.ok(run(`sent.some((x) => x.startsWith("get-tier-list:"))`));
  assert.strictEqual(get("overlayModel('select', draft)").note, "Loading the tier list...");
  run(`var row = (id, rank) => ({ id, name: lolChampionName(id), rank, tier: 1, rate: 51.4, ban: 3.2, pick: 4, games: 9000 });
    Object.assign(TIER_LIST, { loading: false, patch: LOL_DATA.version || "", at: Date.now(), lanes: { top: [row(122, 1)], jungle: [], adc: [], support: [], mid: [238, 103, 127, 1, 4, 7, 8, 13, 34, 38, 45, 50, 55, 61, 90].map((id, i) => row(id, i + 1)) } })`);
  const tiers = get("overlayModel('select', draft)"), rows = tiers.lists[0].rows;
  assert.deepStrictEqual([tiers.lists[0].title, rows.length, rows[0].name, rows[0].n, rows[0].cells, rows[12].name, rows[12].me], ["Mid, still open", 13, "Ahri", 2, ["51.4%", "3%"], "Malzahar", true]);
  run(`handleOverlayAction({ overlayAction: "lane", value: "top" }); handleOverlayAction({ overlayAction: "lane", value: "x" }); handleOverlayAction({ overlayAction: "tab", value: "x" })`);
  assert.deepStrictEqual([get("overlayModel('select', draft)").lists[0].rows.map((r) => r.name), get("overlayModel('select', draft)").lanes.filter((l) => l.on).map((l) => l.id)], [["Darius"], ["top"]]);
  // No lanes, no tier list and no combos.
  assert.deepStrictEqual(get(`overlayModel("select", Object.assign({}, draft, { queueId: 450, modeId: "ARAM", mapId: 12 }))`).tabs.map((t) => t.id), ["build", "team"]);
  assert.deepStrictEqual(get(`teamLanes([{ championId: 0, assignedPosition: "middle" }, { championId: 64 }, { championId: 222 }, { championId: 412 }])`).map((x) => x.lane), ["mid", "jungle", "adc", "support"]);
  run(`_currentLobbyData = null; window._lcuPhase = "Lobby"; pushOverlayModel(); window._lcuPhase = "ChampSelect"`);
  assert.deepStrictEqual(get("OVERLAY_TAB"), { view: "lobby", id: "", lane: null }, "the next champion select starts with the build");
  run("BUILD_STATE.locked = true");
  assert.strictEqual(run("counterPicks(draft)"), null, "no advice after the pick");
  run("BUILD_STATE.locked = false; window._lcuPhase = 'InProgress'");

  // Items for the whole team, only out of those built on the champion.
  run(`ITEM_FACTS.map = readItemFacts({
      3165: { description: "<passive>Grievous</passive><br>Applies 40% Wounds.", stats: { FlatHPPoolMod: 350 } }, 3075: { description: "40% Wounds", stats: { FlatArmorMod: 75 } },
      3157: { description: "", stats: { FlatArmorMod: 50 } }, 3102: { description: "", stats: { FlatSpellBlockMod: 40 } }, 3135: { description: "<attention>40%</attention> Magic Penetration", stats: {} } });
    Object.assign(BUILD_STATE, { champId: 103, champKey: "AHRI", position: "mid", mode: "ranked", build: { core: [3118, 3157], situational: [ 3102, 3135, 3165] } });
    Object.assign(CHAMPION_FACTS, { 16: { type: "m", heals: 3, tank: false }, 54: { type: "m", heals: 0, tank: true }, 14: { type: "p", heals: 1, tank: true }, 238: { type: "p", heals: 0, tank: false }, 222: { type: "p", heals: 0, tank: false } });`);
  const fit = (ids) => get(`itemsForTeam([${ids.map((id) => `{ championId: ${id} }`)}])`).map((x) => [x.id, x.note]);
  assert.deepStrictEqual(fit([16, 238, 222, 14]), [[3165, "healing"], [3157, "physical"]]);
  assert.deepStrictEqual(fit([54, 14, 238]), [[3135, "tanks"]]);
  assert.deepStrictEqual(fit([238, 222]), [], "two champions are not a team yet");
  const facts = get(`readChampionFacts({ tacticalInfo: { damageType: "kMagic" }, playstyleInfo: { durability: 1 }, passive: { description: "" }, spells: [{ dynamicDescription: "<healing>Heals</healing>" }, { dynamicDescription: "Deals damage" }] })`);
  assert.deepStrictEqual(facts, { type: "m", heals: 1, tank: false });
}
{
  // The overlay stays the whole game: a moment without an answer changes nothing, a new game starts clean.
  const get = (code) => JSON.parse(vm.runInContext(`JSON.stringify(${code})`, ctx));
  vm.runInContext(`var out = [], keep = window.chrome, keepBuild = BUILD_STATE.build, keepId = BUILD_STATE.champId;
    window.chrome = { webview: { postMessage: (m) => /^overlay-update/.test(m) && out.push(JSON.parse(m.slice(15))) } };
    var team = (n) => ({ status: "active", phase: "InProgress", allies: [{ championId: n, gameName: "P" + n, puuid: "z" + n }], enemies: [] });
    window._lcuPhase = "None"; _currentLobbyData = null; pushOverlayModel();
    BUILD_STATE.champId = 103; BUILD_STATE.build = { games: 900, core: [1], runes: {} };
    window._lcuPhase = "InProgress"; _currentLobbyData = team(1); pushOverlayModel();
    _currentLobbyData = { status: "idle", phase: "InProgress" }; pushOverlayModel();
    window._lcuLive = true; handleLcuEvent({ lcuEvent: "connection", connected: false });`, ctx);
  assert.deepStrictEqual(get("[out.length, out[0].allies[0].name, window._lcuPhase, BUILD_STATE.champId]"), [1, "P1", "InProgress", 103]);
  vm.runInContext(`keepGameFresh({ status: "not_running" })`, ctx);
  assert.deepStrictEqual(get("[window._lcuPhase, BUILD_STATE.champId]"), ["None", 0], "the client is really gone");
  vm.runInContext(`_currentLobbyData = team(1); APP_SETTINGS.overlaySelect = false; window._lcuPhase = "ChampSelect"; pushOverlayModel();
    window._lcuPhase = "GameStart"; pushOverlayModel(); _currentLobbyData = team(2); pushOverlayModel()`, ctx);
  assert.deepStrictEqual(get("out.slice(1).map((m) => m.allies.map((r) => r.name))"), [[], ["P2"]], "not the players of the game before");
  // Whoever still had the old default of 3 minutes gets the new one; a choice made since then stays.
  const load = (saved) => { ctx.__saved = JSON.stringify(saved); return get(`(localStorage.setItem("loc_user_settings", __saved), loadAppSettings(), APP_SETTINGS.overlayAutoHide)`); };
  assert.deepStrictEqual([load({ overlayAutoHide: 3 }), load({ overlayAutoHide: 10 }), load({ overlayAutoHide: 3, overlayStays: true })], [0, 10, 3]);
  vm.runInContext(`localStorage.removeItem("loc_user_settings"); APP_SETTINGS = Object.assign({}, DEFAULT_SETTINGS); window.chrome = keep; BUILD_STATE.build = keepBuild; BUILD_STATE.champId = keepId; window._lcuPhase = "None"; _currentLobbyData = null`, ctx);
}
{
  // League as administrator: the app says why the keys are off, and offers the way out.
  const get = (code) => JSON.parse(vm.runInContext(`JSON.stringify(${code})`, ctx));
  vm.runInContext(`var sent = [], els = {}, realGet = document.getElementById, realChrome = window.chrome;
    document.getElementById = (id) => (els[id] = els[id] || { innerHTML: "", hidden: true });
    window.chrome = { webview: { postMessage: (m) => sent.push(m) } };
    handleOverlayKeys({ overlayKeys: true, blocked: true, admin: false, always: false })`, ctx);
  assert.deepStrictEqual(get(`[els.overlayKeysNote.hidden, /Run as administrator/.test(els.overlayKeysNote.innerHTML)]`), [false, true]);
  vm.runInContext(`setRunAsAdmin(true); handleOverlayKeys({ overlayKeys: true, blocked: false, admin: true, always: true })`, ctx);
  assert.deepStrictEqual(get(`[sent.filter((m) => /^run-as/.test(m)), els.overlayKeysNote.hidden, els.overlayKeysNote.innerHTML]`), [["run-as-admin:1"], true, ""]);
  vm.runInContext(`document.getElementById = realGet; window.chrome = realChrome`, ctx);
}
// The import: by the button, by itself only when switched on, and the bar says what really happened.
run(`resetBuildState(); sent.length = 0; window._lcuPhase = "ChampSelect";
  Object.assign(BUILD_STATE, { champId: 103, champKey: "AHRI", position: "mid", mode: "ranked", locked: true, build: { games: 1200, core: [1], situational: [], boots: [], starter: [], spells: [4, 14], skillMax: [], skillOrder: [], itemNames: {}, runes: { primaryTreeId: 8100, secondaryTreeId: 8000, primary: [1, 2, 3, 4], secondary: [5, 6], shards: [7, 8, 9] } } });`);
const imports = () => run(`sent.filter((m) => m.startsWith("import-build:")).length`);
run("maybeAutoImport()");
assert.strictEqual(imports(), 0, "not by itself");
assert.deepStrictEqual(get("overlayImport()"), { status: "Import runes, spells and items", press: true, done: false });
run(`handleOverlayAction({ overlayAction: "import" }); handleOverlayAction({ overlayAction: "import" })`);
assert.strictEqual(imports(), 1, "two quick presses are one import");
assert.deepStrictEqual(get("overlayImport()"), { status: "Importing...", press: false, done: false });
run(`handleBuildImportResult({ success: true, runesInjected: true, spellsInjected: true })`);
assert.deepStrictEqual(get("overlayImport()"), { status: "Runes and spells imported", press: true, done: true });
run(`var chosen = null; openRunePageSelectModal = (pages, champ, pick) => (chosen = pick); importCurrentBuild(false); handleBuildImportResult({ success: false, requiresPageSelection: true, pages: [{ id: 5 }] })`);
assert.strictEqual(get("overlayImport()").status, "Rune pages are full: choose one");
assert.ok(run(`sent.includes("show-window")`));
run("chosen(5)");
assert.strictEqual(run(`JSON.parse(sent.filter((m) => m.startsWith("import-build:")).pop().slice(13)).replacePageId`), 5);
run(`handleBuildImportResult({ success: false, error: "x" }); window._lcuPhase = "InProgress"; handleOverlayAction({ overlayAction: "import" })`);
assert.strictEqual(imports(), 3, "only in champion select");
run(`resetBuildState()`);

// The build path: first core item, boots, then the rest, each with what it is built from.
run(`lolRememberRecipes({ 3031: { from: ["1038", "1018", "1037"] }, 3006: { from: ["1001"] }, 3094: { from: ["3086", "1042"] } })`);
const path = get(`overlayBuildPath({ core: [3031, 3094, 3036], boots: [3006] }).steps`);
assert.deepStrictEqual(path.map((s) => Number(s.icon.match(/(\d+)\.png$/)[1])), [3031, 3006, 3094, 3036]);
assert.deepStrictEqual(path.map((s) => s.parts.length), [3, 1, 2, 0]);
assert.ok(path[0].parts[0].endsWith("/1038.png"));
assert.deepStrictEqual(get(`overlayBuildPath({ core: [], boots: [3006] }).steps`), [], "no core items, no path");
assert.strictEqual(get(`overlayBuildPath({ core: [3031] }).steps`).length, 1, "without boots");
assert.strictEqual(get(`overlayBuildPath({ core: [3031, 3094], boots: [3006] }).title`), "", "no enemy picks: the usual path");
// With enemy picks: the boots built against the lane opponent, and items for their team after the core.
run(`var keep = { lane: itemsAgainstLane, team: itemsForTeam, boots: LOL_DATA.boots };
  LOL_DATA.boots = [{ id: 3006 }, { id: 3047 }, { id: 3111 }];
  itemsAgainstLane = () => ({ foe: 157, sure: true, items: [{ id: 3006, games: 300, rate: 50 }, { id: 3047, games: 500, rate: 52 }, { id: 3031, games: 200, rate: 51 }] });
  itemsForTeam = () => [{ id: 3156, need: "mr" }, { id: 3031, need: "pen" }, { id: 3033, need: "wounds" }, { id: 3075, need: "armor" }];`);
const dyn = get(`overlayBuildPath({ core: [3031, 3094, 3036, 3072], boots: [3006] }, [{ championId: 157 }, { championId: 0 }])`);
assert.deepStrictEqual(dyn.steps.map((s) => Number(s.icon.match(/(\d+)\.png$/)[1])), [3031, 3047, 3094, 3036, 3156], "the three core items stay");
assert.strictEqual(dyn.title, "Build path · vs Yasuo, AP");
{
  const of = (core) => { const p = get(`overlayBuildPath({ core: ${JSON.stringify(core)}, boots: [3006] }, [{ championId: 157 }])`); return [p.steps.map((s) => Number(s.icon.match(/(\d+)\.png$/)[1])), p.title]; };
  assert.deepStrictEqual(of([3094]), [[3094, 3047, 3156, 3031], "Build path · vs Yasuo, AP, tank"], "what the title says is in the path");
  assert.deepStrictEqual(of([3094, 3036, 3072]), [[3094, 3047, 3036, 3072, 3156], "Build path · vs Yasuo, AP"]);
}
run(`itemsAgainstLane = keep.lane; itemsForTeam = keep.team; LOL_DATA.boots = keep.boots;`);

// Builds of other styles: Malphite tank in top, AP in mid; one just like another is left out.
{
  run(`var keepFacts = ITEM_FACTS.map;
    ITEM_FACTS.map = readItemFacts({
      3068: { description: "", stats: { FlatHPPoolMod: 450, FlatArmorMod: 50 } }, 3075: { description: "", stats: { FlatArmorMod: 75, FlatHPPoolMod: 150 } },
      3110: { description: "", stats: { FlatArmorMod: 65 } }, 6655: { description: "", stats: { FlatMagicDamageMod: 80 } },
      4646: { description: "", stats: { FlatMagicDamageMod: 90 } }, 4645: { description: "", stats: { FlatMagicDamageMod: 110 } },
      3087: { description: "", stats: { PercentAttackSpeedMod: 0.3, FlatPhysicalDamageMod: 45 } }, 3124: { description: "", stats: { PercentAttackSpeedMod: 0.25, FlatPhysicalDamageMod: 30 } },
      6694: { description: "18 Lethality", stats: { FlatPhysicalDamageMod: 55 } }, 6692: { description: "Lethality", stats: { FlatPhysicalDamageMod: 60 } } });
    var mk = (core, games) => ({ core, games, runes: { primary: [8229], secondary: [], shards: [] }, spells: [], starter: [], boots: [], situational: [], skillMax: [], skillOrder: [] });
    Object.assign(BUILD_STATE, { champId: 54, champKey: "MALPHITE", position: "top", mode: "ranked", lane: null, variant: 0, locked: false,
      variants: [{ lane: "top", build: mk([3068, 3075, 3110], 140000) }, { lane: "jungle", build: mk([3068, 3110, 3075], 16000) }, { lane: "mid", build: mk([6655, 4646, 4645], 15000) }] });
    BUILD_STATE.build = BUILD_STATE.variants[0].build;`);
  assert.deepStrictEqual(get(`buildChoices().map((c) => [c.index, c.label, c.on])`), [[0, "Tank", true], [2, "AP · Mid", false]], "the jungle build is the same tank build");
  assert.deepStrictEqual(get(`[buildStyle({ core: [3087, 3124] }, ITEM_FACTS.map), buildStyle({ core: [6694, 6692] }, ITEM_FACTS.map), buildStyle({ core: [] }, ITEM_FACTS.map)]`), ["On-hit", "Lethality", ""]);
  run(`chooseBuildVariant(2)`);
  // With the AP build chosen, the tank items of the usual one stay out of the advice.
  run(`var foes = [{ championId: 238, assignedPosition: "top" }, { championId: 222 }, { championId: 122 }];
    Object.assign(CHAMPION_FACTS, { 122: { type: "p", heals: 0, tank: false } });
    LANE_MATCHUPS["MALPHITE|top|ZED"] = { list: [], boots: [], items: [[3075, 900, 480]] }; LOL_DATA.items.some((i) => Number(i.id) === 3075) || LOL_DATA.items.push({ id: 3075 });`);
  assert.deepStrictEqual(get(`[itemsForTeam(foes), itemsAgainstLane(foes)]`), [[], null]);
  assert.deepStrictEqual(get(`[BUILD_STATE.build.core[0], buildStateKey(), overlayBuildRole()]`), [6655, "MALPHITE|top|ranked|mid", "Top · AP"]);
  assert.deepStrictEqual(get(`overlayBuild("select", {}).variants.map((v) => [v.id, v.on])`), [["0", false], ["2", true]]);
  assert.deepStrictEqual(get(`overlayBuild("game", {}).variants`), [], "chosen in champion select only");
  run(`chooseBuildVariant(0)`);
  assert.deepStrictEqual(get(`itemsForTeam(foes)`).map((x) => [x.id, x.need]), [[3068, "armor"], [3075, "armor"], [3110, "armor"]], "those of the build in use first");
  assert.deepStrictEqual(get(`(ITEM_FACTS.map = null, ITEM_FACTS.asked = Date.now(), buildChoices())`), [], "no buttons before it is known what they are");
  assert.strictEqual(get(`buildStateKey()`), "MALPHITE|top|ranked", "the usual build keeps its key");
  // Lanes with enough games are asked for, as answers with the same request id and their own lane.
  run(`var sent = []; window.chrome = { webview: { postMessage: (m) => sent.push(m) } };
    BUILD_STATE.build = { core: [3068], lanes: [{ lane: "top", games: 140000, share: 0.8 }, { lane: "mid", games: 15000, share: 0.08 }, { lane: "support", games: 900, share: 0.01 }] };
    askBuildVariants();`);
  assert.deepStrictEqual(get(`[BUILD_STATE.askedVariants, sent.length, JSON.parse(sent[0].split(":").slice(1).join(":")).position]`), [["mid"], 1, "mid"]);
  run(`ITEM_FACTS.map = keepFacts; delete LANE_MATCHUPS["MALPHITE|top|ZED"]; resetBuildState(); delete window.chrome;`);
}

// How an enemy plays: his keystone on the loading screen, else Riot's label. Never the items he buys in the game.
{
  const play = (p, f) => get(`enemyPlay(${JSON.stringify(p)}, ${JSON.stringify(f)})`);
  const varus = { type: "p", tank: false }, malphite = { type: "m", tank: false };
  assert.deepStrictEqual(play({ runes: [8229, 8200] }, varus), { type: "m", tank: false }, "Comet on Varus");
  assert.deepStrictEqual(play({ runes: [8437, 8400] }, malphite), { type: "m", tank: true }, "Grasp");
  assert.deepStrictEqual(play({ runes: [8010, 8000] }, varus), { type: "p", tank: false });
  assert.deepStrictEqual(play({ items: [6655, 4645] }, varus), { type: "p", tank: false }, "Riot's rule for overlays: nothing from the running game");
}

// An enemy pick in champion select: the champion and its likely lane, nothing of the hidden player.
{
  const pick = get(`overlayEnemyPick({ championId: 157, hiddenByGame: true, gameName: "x", soloTier: "GOLD" }, "mid", [{ championId: 157 }])`);
  assert.deepStrictEqual([pick.champ, pick.name, pick.rank, pick.hidden, pick.note.startsWith("Probably Mid")], ["Yasuo", "", "", false, true]);
  assert.strictEqual(get(`overlayEnemyPick({ championId: 0 }, "mid", [])`), null, "nothing picked yet");
}

// In game, both teams top to support; a lane given by the game wins, an unclear one fills what is left.
{
  const order = get(`overlayByLane([
    { championId: 412, role: "UTILITY" }, { championId: 75, role: "TOP" }, { championId: 17, role: "JUNGLE" },
    { championId: 7, role: "MIDDLE" }, { championId: 429, role: "BOTTOM" }]).map((p) => p.championId)`);
  assert.deepStrictEqual(order, [75, 17, 7, 429, 412]);
  const partly = get(`overlayByLane([
    { championId: 412, role: "UTILITY" }, { championId: 75, role: "" }, { championId: 17, role: "JUNGLE" },
    { championId: 7, role: "MIDDLE" }, { championId: 429, role: "BOTTOM" }]).map((p) => p.championId)`);
  assert.deepStrictEqual(partly, [75, 17, 7, 429, 412], "the one without a lane takes top, the lane left");
  assert.strictEqual(get(`overlayByLane([{ championId: 1 }, { championId: 2 }]).length`), 2, "not five: left as it is");
}

// Matchups as lists: their picks with your lane first, then the hardest and easiest you really meet.
{
  run(`APP_SETTINGS.overlayHidden = []; Object.keys(LANE_MATCHUPS).forEach((k) => delete LANE_MATCHUPS[k]); window.chrome = { webview: { postMessage: (m) => sent.push(m) } }; resetBuildState(); sent.length = 0; window._lcuPhase = "ChampSelect";
    Object.assign(BUILD_STATE, { champId: 103, champKey: "AHRI", position: "mid", mode: "ranked", build: { games: 9, core: [1], skillMax: ["Q"], skillOrder: [], spells: [], starter: [], boots: [], situational: [], runes: { primary: [], secondary: [], shards: [] }, itemNames: {}, good: [{ id: 81, rate: 56 }], bad: [{ id: 64, rate: 43 }] } });
    var pickRoom = { status: "active", phase: "ChampSelect", queueId: 420, modeId: "CLASSIC", mapId: 11, allies: [player({ isMe: true, assignedPosition: "middle" })], enemies: [{ championId: 64 }, { championId: 238 }, { championId: 0 }] }`);
  const at = (id) => get(`(overlayTabsFor("select"), OVERLAY_TAB.id = "${id}", overlayModel("select", pickRoom))`);
  assert.deepStrictEqual(at("matchups").groups.map((x) => x.tone).filter(Boolean), ["good", "bad"], "the three from the build until the page is there");
  const ask = JSON.parse(run("sent.find((x) => x.startsWith('get-lane-matchups:'))").slice(18));
  assert.deepStrictEqual([ask.champion, ask.position], ["AHRI", "mid"]);
  run(`handleLaneMatchups({ champion: "AHRI", position: "mid", ok: true, list: [[64, 300, 141], [238, 40000, 19200], [157, 30000, 15600], [1, 20000, 10800], [7, 9000, 4000], [3, 120, 30], [4, 60, 10]] })`);
  const tab = at("matchups");
  assert.deepStrictEqual(tab.lists.map((l) => [l.title, l.rows.map((x) => [x.name, x.cells[0], x.cells[1], x.here])]), [
    ["Their picks, your lane first", [["Zed", "48%", "40.0k", false], ["Lee Sin", "47%", "300", false]]],
    ["Hardest for Ahri", [["LeBlanc", "44%", "9.0k", false], ["Zed", "48%", "40.0k", true]]],
    ["Easiest for Ahri", [["Annie", "54%", "20.0k", false], ["Yasuo", "52%", "30.0k", false]]],
  ], "Galio's 120 games in 100,000 are left out");
  assert.ok(!tab.groups.some((x) => x.tone), "the small groups make way");
  run(`APP_SETTINGS.overlayHidden = ["select.matchups"]`);
  assert.ok(!at("matchups").lists);
  run(`APP_SETTINGS.overlayHidden = []`);

  // Bans: only until yours is in; never a banned one, your own pick or what a teammate wants.
  const bans = (o) => run(`handleMyChampSelect(${JSON.stringify(Object.assign({ inChampSelect: true, championId: 103, queueId: 420, gameMode: "CLASSIC", mapId: 11, assignedPosition: "middle", bans: [], banning: true }, o))})`);
  const lostTo = (id, n) => Array.from({ length: n }, (_, i) => ({ gameId: `EUW1_${id}${i}`, gameMode: "CLASSIC", queue: "Ranked Solo", queueId: 420, map: "Summoner's Rift", championId: 103, win: false, participants: [{ puuid: "me", championId: 103, teamId: 100 }, { puuid: "z", championId: id, teamId: 200, position: "MID" }] }));
  run(`var MY_GAMES = { list: ${JSON.stringify([...lostTo(238, 4), ...lostTo(1, 3), ...lostTo(64, 3), ...lostTo(90, 2)])}, puuid: "me" }, allLoadedMatches = [], currentProfileData = null, isMyProfile = () => false`);
  run("pickRoom.enemies = []"); // nobody picks before the bans are done
  bans({ bans: [1], wanted: [64] });
  let b = at("build").bans;
  assert.deepStrictEqual(b.map((x) => [x.title, x.list.map((y) => y.note || y.rate)]), [["Bans: you lost to", ["4 of 4"]], ["Hard for Ahri", [44, 48]]]);
  bans({ banning: false });
  assert.deepStrictEqual(at("build").bans, []);
  bans({ championId: 0 });
  run(`MY_GAMES.list = []`);
  b = at("build").bans;
  assert.strictEqual(b[0].title, "Bans: strong Mid now", "nothing wanted yet: the lane's best");
  assert.ok(b[0].list.length > 0 && b[0].list.length <= 6);
  run(`APP_SETTINGS.overlayHidden = ["select.bans"]`);
  assert.ok(!(at("build").bans || []).length);
  run(`APP_SETTINGS.overlayHidden = []; pickRoom.queueId = 450; pickRoom.modeId = "ARAM"; pickRoom.mapId = 12`);
  assert.deepStrictEqual(at("build").bans, [], "no bans on the Howling Abyss");
}

// The names of the pictures, components too; none for what has no name.
{
  run(`lolRememberRecipes({ 1037: { name: "Pickaxe" } })`);
  const url = (x) => run(x);
  const names = get(`overlayNames({ a: [lolItemIconUrl(1037), lolItemIconUrl(999999)], b: { c: lolChampionIconUrl(103), d: lolRuneIconUrl(lolRuneById(8112)), e: lolSpellIconUrl(4), f: overlayRoleUrl("MIDDLE") } })`);
  assert.deepStrictEqual([names[url("lolItemIconUrl(1037)")], names[url("lolChampionIconUrl(103)")], names[url("lolRuneIconUrl(lolRuneById(8112))")], names[url("lolSpellIconUrl(4)")], Object.keys(names).length], ["Pickaxe", "Ahri", "Electrocute", "Flash", 4]);
}

// A key an action before it already has does nothing for the later one.
assert.deepStrictEqual(get(`(APP_SETTINGS.overlayMoveKey = "Ctrl+Shift+A", overlayKeysInUse())`), { hideKey: "Ctrl+Shift+Z", moveKey: "Ctrl+Shift+A", tabKey: "", sizeKey: "Ctrl+Shift+S" });

console.log("overlay: ok");

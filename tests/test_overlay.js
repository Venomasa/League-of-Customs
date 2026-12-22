// What the overlay shows in a lobby, champion select and a game, and what it must never show (overlay.js).
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const ctx = loadScripts(["lol_data.js", "lol_assets.js", "app.js", "current_lobby.js", "scouting.js", "build_import.js", "profile_stats.js", "overlay.js"]);
const run = (code) => vm.runInContext(code, ctx);
const get = (code) => JSON.parse(run(`JSON.stringify(${code})`));

run(`
  var sent = [];
  window.chrome = { webview: { postMessage: (m) => sent.push(m) } };
  var player = (o) => Object.assign({ puuid: "a", gameName: "Name", championId: 103, soloTier: "GOLD", soloDivision: "II", ranksKnown: true }, o);
  var games = (c, n, w) => Array.from({ length: n }, (_, i) => ({ id: i, c, w: i < w, k: 5, de: 2, a: 5, t: Date.now() - i * 1e7, d: 1800, q: 420, tm: 100 }));
  SCOUT_STATE.data.a = { games: games(103, 10, 7) };
  SCOUT_STATE.premadeOf = { a: 1 };
  Object.assign(OVERLAY_DAMAGE, { 103: "m", 64: "p" });
`);

// A player the game hides: champion only, whatever else is known about them.
const hidden = get(`overlayRowFor(player({ hiddenByGame: true }), "enemy")`);
assert.deepStrictEqual([hidden.champ, hidden.name, hidden.rank, hidden.crest, hidden.games, hidden.form, hidden.tags.length, hidden.mains.length], ["Ahri", "", "", "", 0, "", 0, 0]);

const ally = get(`overlayRowFor(player(), "ally")`), enemy = get(`overlayRowFor(player(), "enemy")`);
assert.deepStrictEqual([ally.rank, ally.champGames, ally.champWr, ally.form], ["Gold II", 10, 70, "WWWWWWWL"]);
assert.ok(ally.tags.some((t) => t.t === "DUO 1") && !enemy.tags.some((t) => /DUO/.test(t.t)), "who queues together is only shown for your own team");
assert.strictEqual(get(`overlayRowFor(player({ championId: 0, championName: "None" }), "ally")`).champ, "");

// Each view only takes data of its own phase; champion select fills the loading screen.
const model = (phase, data) => get(`(window._lcuPhase = "${phase}", overlayModel(overlayView(), ${data}))`);
const select = `{ status: "active", phase: "ChampSelect", allies: [player(), player({ championId: 64 }), player({ championId: 0 })], enemies: [] }`;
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
assert.strictEqual(run(`opggModeFromGameMode("CHERRY", false)`), null);
run(`handleMyChampSelect({ inChampSelect: true, championId: 103, gameMode: "CHERRY" })`);
assert.strictEqual(run("BUILD_STATE.champId"), 0);

// Turned off: nothing is loaded or sent for that place.
run(`APP_SETTINGS.overlaySelect = false; window._lcuPhase = "ChampSelect"; sent.length = 0; pushOverlayModel();`);
assert.strictEqual(run("sent.length"), 0);
assert.strictEqual(run("overlayNeedsLobby()"), false);
run("syncOverlaySettings()");
assert.deepStrictEqual(JSON.parse(run("sent[0]").slice("overlay-settings:".length)), { lobby: true, select: false, game: true });

// Nothing in the messages may look like live game information.
run(`APP_SETTINGS.overlaySelect = true; window._lcuPhase = "InProgress"; _currentLobbyData = { status: "active", phase: "InProgress", gameTime: 700, allies: [player({ kills: 3, cs: 90, level: 9 })], enemies: [player({ kills: 7, cs: 91, level: 11 })] }; sent.length = 0; pushOverlayModel();`);
assert.ok(!/kills|"cs"|level|gameTime|cooldown|timer|gold"/i.test(run("sent[0]")));

// A running game gives the champion's name only; the number is filled in for icons and records.
run(`handleCurrentLobbyResult({ status: "active", phase: "InProgress", allies: [{ championName: "MonkeyKing", championId: 0 }], enemies: [{ championName: "Kaisa", championId: 0 }] })`);
assert.deepStrictEqual(get("[_currentLobbyData.allies[0].championId, _currentLobbyData.enemies[0].championId]"), [62, 145]);
console.log("overlay: ok");

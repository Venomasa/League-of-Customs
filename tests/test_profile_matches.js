// Match history rows, filters and the scoreboard that opens under a game (profile_matches.js),
// plus the lobby cards' names and ranks (current_lobby.js).
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const sent = [];
const chrome = { webview: { postMessage: (m) => sent.push(String(m)), addEventListener() {} } };
const ctx = loadScripts(
  ["lol_data.js", "lol_assets.js", "current_lobby.js", "post_game.js", "profile_stats.js", "profile_overview.js", "profile_matches.js", "profile.js"],
  { globals: { chrome } },
);
const run = (code) => vm.runInContext(code, ctx);
const plain = (v) => JSON.parse(JSON.stringify(v));

const player = (championId, teamId, k, d, a, name) => ({
  gameName: name, tagLine: "EUW", championId, championName: "x", teamId, win: teamId === 100,
  kills: k, deaths: d, assists: a, totalDamageDealtToChampions: 1000 * (k + 1), goldEarned: 9000, items: [3089, 0, 0, 0, 0, 0, 3340],
});
const game = (n, extra) => Object.assign({
  gameId: "EUW1_" + (1000000 + n), createdAt: new Date(Date.UTC(2026, 11, 1, n)).toISOString(), queue: "Normal", gameType: "CLASSIC",
  durationSec: 1800, championId: 103, championName: "Ahri", championLevel: 16, position: "MID", kills: 5, deaths: 2, assists: 7, cs: 200,
  damageDealt: 20000, damageTaken: 15000, win: true, items: [3089], spell1Id: 4, spell2Id: 14, primaryRune: 8112, subRuneStyle: 8200,
  // The profile's name changed since: "Old Name" is still the owner's row.
  participants: [player(103, 100, 5, 2, 7, "Old Name"), player(64, 100, 1, 1, 1, "Friend"), player(222, 200, 2, 5, 1, "Foe <b>")],
}, extra);
ctx.__games = [game(1), game(2, { queue: "Ranked Solo" }), game(3, { championId: 64, championName: "Lee Sin", kills: 1, deaths: 1, assists: 1 })];
run(`currentProfileData = { profileType: "riot_proxy", gameName: "New Name", tagLine: "EUW", region: "euw", puuid: "me" }; allLoadedMatches = __games;`);

// Filters
assert.strictEqual(run(`resetMatchView(); filteredMatches().length`), 3);
assert.strictEqual(run(`MATCH_VIEW.queue = "SOLO"; filteredMatches().length`), run(`STATS_QUEUES.some((q) => q[0] === "SOLO")`) ? 1 : 3);
assert.strictEqual(run(`resetMatchView(); MATCH_VIEW.champ = "Lee Sin"; filteredMatches().length`), 1);
run(`resetMatchView()`);

// The owner's row is found by score, not by a name that may have changed; other players are never "me".
let players = plain(run(`matchPlayers(allLoadedMatches[0], null)`));
assert.deepStrictEqual(players.map((p) => !!p.isMe), [true, false, false]);
assert.strictEqual(players[0].level, 16, "the saved game knows its owner's level");
assert.strictEqual(players[1].level, null, "unknown, not level 1");
assert.strictEqual(players[1].cs, null, "unknown, not 0 CS");

// Client and Riot details name the champion fields differently from the saved game.
players = plain(run(`matchPlayers(allLoadedMatches[0], { teams: [{ key: "RED", isWin: false, participants: [{ gameName: "A", tagLine: "B", champId: 222, champName: "", kills: 1, deaths: 1, assists: 1, cs: 0, level: 9 }] }] })`));
assert.strictEqual(players[0].champion, "Jinx");
assert.strictEqual(players[0].teamId, 200);
assert.strictEqual(players[0].cs, 0, "a real zero stays a zero");

// While loading, missing numbers are dashes; names are escaped.
const key = "EUW1_1000001";
run(`requestMatchDetail("${key}")`);
assert.ok(sent.some((m) => m.startsWith("get-game-detail:" + key + "|")));
let html = run(`matchBodyHtml(allLoadedMatches[0])`);
assert.ok(html.includes("Loading the full scoreboard"));
assert.ok(html.includes("<td>-</td>"));
assert.ok(html.includes("Foe &lt;b&gt;") && !html.includes("Foe <b>"));

// A failed answer keeps the saved scoreboard and offers another try.
run(`handleGameDetail({ gameDetailType: "opgg", error: "timeout" })`);
assert.strictEqual(run(`MATCH_VIEW.details["${key}"].status`), "failed");
html = run(`matchBodyHtml(allLoadedMatches[0])`);
assert.ok(html.includes("Try again") && html.includes("Friend"));

// An answer only changes its own game, and one for an unknown game is ignored.
run(`requestMatchDetail("${key}"); requestMatchDetail("EUW1_1000002");`);
run(`handleGameDetail({ gameId: "${key}", teams: [{ key: "BLUE", isWin: true, towerKills: 8, participants: [{ champId: 103, kills: 5, deaths: 2, assists: 7, cs: 201 }] }] })`);
assert.strictEqual(run(`MATCH_VIEW.details["${key}"].status`), "ready");
assert.strictEqual(run(`MATCH_VIEW.details["EUW1_1000002"].status`), "loading");
assert.ok(run(`matchBodyHtml(allLoadedMatches[0])`).includes("8 towers"));
run(`handleGameDetail({ gameId: "EUW1_9", teams: [{ key: "BLUE", participants: [{ champId: 1 }] }] })`);
assert.strictEqual(run(`MATCH_VIEW.details["EUW1_9"]`), undefined);

// Arena lists everybody in one table: a share of "team" kills would mean nothing.
ctx.__arena = game(5, { queue: "Arena", gameType: "CHERRY" });
html = run(`matchBodyHtml(__arena)`);
assert.ok(html.includes("All 3 players") && !html.includes("% KP"));

// A remake is not a perfect game.
ctx.__remake = game(4, { durationSec: 200, kills: 0, deaths: 0, assists: 0 });
assert.ok(run(`matchRowHtml(__remake)`).includes("Not counted"));
assert.ok(!run(`matchRowHtml(__remake)`).includes("Perfect"));

// Lobby: internal champion names and empty ranks from the client.
assert.strictEqual(run(`lobbyChampionName({ champion: "Kaisa", championId: 0 })`), "Kai'Sa");
assert.strictEqual(run(`lobbyChampionName({ champion: "", championId: 64 })`), "Lee Sin");
assert.strictEqual(run(`normalizeTier("NONE")`), "UNRANKED");
assert.strictEqual(run(`normalizeTier("")`), "UNRANKED");
assert.ok(!run(`renderPlayerCard({ gameName: "A", soloTier: "GOLD", soloDivision: "II", flexTier: "NONE", flexDivision: "IV" }, "ally", false)`).includes("Flex"));
assert.strictEqual(run(`calculateTeamAvgRank([{ hiddenByGame: true, soloTier: "UNRANKED" }])`), null);

console.log("profile matches: ok");

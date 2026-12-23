// Run with: node tests/run.js
const path = require("path");
const assert = require("assert");
const SRC = path.join(__dirname, "..", "src", "js");
const { loadScripts } = require("./helpers/browser_sandbox");
const assets = loadScripts(["lol_data.js", "lol_assets.js"]);
Object.assign(global, { lolAssignRoles: assets.lolAssignRoles, lolProvenRole: assets.lolProvenRole, lolMode: assets.lolMode });
const m = require(path.join(SRC, "post_game.js"));
const fx = require(path.join(__dirname, "fixtures", "post_game_fixture.js"));
const me = fx.pu("Tester");
// ARAM: Mayhem (KIWI is Riot's name for it) has no lanes, wards or dragons to talk about.
{
  const g = m.mergeGameSources(null, Object.assign({}, fx.matchDetails(), { queueId: 2400, gameMode: "KIWI" }));
  assert.ok(g.players.every((p) => !p.role));
  const r = m.analyzeGame(g, me);
  assert.strictEqual(r.opponent, null);
  assert.ok(!r.tips.some((t) => /vision|control ward|dragon|jungler|CS\/min/i.test(t.text)), JSON.stringify(r.tips));
}
for (const [label, eog, game] of [["details+eog", fx.eogBlock(), fx.matchDetails()], ["eog only", fx.eogBlock(), null], ["details only", null, fx.matchDetails()]]) {
  const g = m.mergeGameSources(eog, game);
  assert.strictEqual(g.players.length, 10, label);
  const roles = g.players.filter((p) => p.teamId === 100).map((p) => p.role).sort().join(",");
  assert.strictEqual(roles, "adc,jungle,mid,support,top", label + " roles " + roles);
  const r = m.analyzeGame(g, me);
  assert.ok(r.me, label); assert.strictEqual(r.me.name, "Tester");
  assert.strictEqual(r.opponent.name, "MidRed", label);
  const mvp = r.players.find((p) => p.badge === "MVP"), ace = r.players.find((p) => p.badge === "SVP");
  assert.ok(mvp.win && !ace.win, label);
  assert.ok(r.players.every((p) => p.score >= 0 && p.score <= 10));
  assert.ok(["S+", "S", "A"].includes(r.grade), label + " grade " + r.grade);
}
// Bad game: same game seen from the enemy mid (6/8/4, 152 CS, 0 pinks, vision 9)
const bad = m.analyzeGame(m.mergeGameSources(null, fx.matchDetails()), fx.pu("MidRed"));
assert.ok(["C", "D", "B"].includes(bad.grade));
assert.ok(bad.tips.some((t) => t.type === "bad" && t.text.startsWith("Farm")));
assert.ok(bad.tips.some((t) => t.type === "bad" && t.text.includes("control ward")));
// Two players with the same numbers: the one who absorbed more per death scores higher. Without the number, nobody does.
const twins = (taken) => {
  const game = m.mergeGameSources(null, fx.matchDetails());
  const pair = game.players.filter((p) => p.teamId === 100 && p.role !== "support").slice(0, 2);
  Object.assign(pair[1], { ...pair[0], role: pair[1].role });
  game.players.forEach((p) => (p.taken = 0));
  pair[1].taken = taken;
  m.analyzeGame(game, me);
  return pair[1].score - pair[0].score;
};
assert.ok(twins(60000) > 0);
assert.strictEqual(twins(0), 0);
// Remake
const rm = m.analyzeGame({ ...m.mergeGameSources(null, fx.matchDetails()), duration: 200 }, me);
assert.ok(rm.remake);
// Riot's own mark beats the length.
const marked = fx.matchDetails(); marked.participants[0].stats.gameEndedInEarlySurrender = false;
assert.ok(!m.analyzeGame({ ...m.mergeGameSources(null, marked), duration: 200 }, me).remake);
marked.participants[0].stats.gameEndedInEarlySurrender = true;
assert.ok(m.analyzeGame({ ...m.mergeGameSources(null, marked), duration: 260 }, me).remake);
// Role inference without labels: smite -> jungle, lower cs bottom -> support
const raw = fx.matchDetails(); raw.participants.forEach((p) => (p.timeline = {}));
const inf = m.mergeGameSources(null, raw);
assert.strictEqual(inf.players.find((p) => p.name === "JgBlue").role, "jungle");
assert.strictEqual(m.analyzeGame(inf, me).opponent.name, "MidRed", "the lane opponent is found without the client's lanes");
// The client's lane guess is ignored: it calls every third player wrong.
const lies = fx.matchDetails(); lies.participants.forEach((p) => (p.timeline = { lane: "JUNGLE", role: "NONE" }));
assert.deepStrictEqual(m.mergeGameSources(null, lies).players.map((p) => p.role), inf.players.map((p) => p.role));
// Right after a game there is only the end screen: it becomes a row of the match history, and the game itself replaces it.
{
  const c = loadScripts(["lol_data.js", "lol_assets.js", "app.js", "tier_list.js", "matchups.js", "insights.js", "champion_extras.js", "replay.js", "compare.js", "profile_stats.js", "profile_overview.js", "match_find.js", "match_timeline.js", "match_image.js", "match_rating.js", "profile_matches.js", "profile.js", "post_game.js"]);
  const vm = require("vm"), run = (code) => vm.runInContext(code, c);
  c.fx = { eog: fx.eogBlock(), game: fx.matchDetails(), me };
  run(`var sent = [], drawn = 0; window.chrome = { webview: { postMessage: (x) => sent.push(x) } };
    renderMatchCards = () => drawn++; renderProfileStats = () => {};
    currentProfileData = { puuid: "api", profileType: "riot_proxy", gameName: "Tester", tagLine: "EUW", region: "euw" }; allLoadedMatches = [];
    onPostGamePhase("InProgress", "GameStart"); onPostGamePhase("InProgress", "ChampSelect");`);
  assert.strictEqual(run("sent.join()"), "note-running-game");
  run(`onPostGamePhase("WaitingForStats", "InProgress")`);
  assert.ok(run("POSTGAME_STATE.loading && POSTGAME_STATE.waits.length") > 5, "asked for again and again");
  run(`POSTGAME_STATE.requestId = 7; handlePostGameMessage({ postGameType: "game", requestId: 7, myPuuid: fx.me, myId: "api", platform: "EUW1", region: "euw", eog: fx.eog, game: null })`);
  const row = JSON.parse(run("JSON.stringify(allLoadedMatches)"));
  assert.deepStrictEqual([row.length, row[0].provisional, row[0].participants.length, run("drawn")], [1, true, 10, 1]);
  assert.ok(run("POSTGAME_STATE.waits.length") > 5, "the game itself is still wanted");
  assert.ok(run(`typeof matchRating(allLoadedMatches[0]).score`) === "number");
  const html = run("matchRowHtml(POSTGAME_STATE.match)");
  assert.ok(html.includes("mh-game") && html.includes("% KP"));
  run(`handlePostGameMessage({ postGameType: "game", requestId: 7, myPuuid: fx.me, myId: "api", platform: "EUW1", region: "euw", eog: fx.eog, game: fx.game, match: Object.assign({}, POSTGAME_STATE.match, { provisional: undefined, multiKill: "Triple Kill" }), detail: { teams: [] } })`);
  const now = JSON.parse(run("JSON.stringify(allLoadedMatches)"));
  assert.deepStrictEqual([now.length, now[0].provisional, now[0].multiKill, run("POSTGAME_STATE.waits.length")], [1, undefined, "Triple Kill", 0]);
}
console.log("post_game: ok");
process.exit(0); // timers of the page

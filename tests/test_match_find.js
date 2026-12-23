// Finding a game by its match ID (match_find.js).
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const sent = [], toasts = [];
const input = { value: "" };
const chrome = { webview: { postMessage: (m) => sent.push(String(m)), addEventListener() {} } };
const ctx = loadScripts(
  ["lol_data.js", "lol_assets.js", "current_lobby.js", "post_game.js", "tier_list.js", "matchups.js", "insights.js", "champion_extras.js", "replay.js", "compare.js", "profile_stats.js", "profile_overview.js", "mastery_page.js", "rank_history.js", "profile_matches.js", "match_find.js", "match_rating.js", "match_timeline.js", "match_image.js", "profile.js"],
  { globals: { chrome, showToast: (t) => toasts.push(t) }, elements: { matchIdInput: input } },
);
const run = (code) => vm.runInContext(code, ctx);
const plain = (v) => JSON.parse(JSON.stringify(v));

// What people type or paste
const parse = (text, region = "eune") => ctx.parseMatchId(text, region);
assert.strictEqual(parse("EUN1_4043165277"), "EUN1_4043165277");
assert.strictEqual(parse(" eun1_4043165277 "), "EUN1_4043165277");
assert.strictEqual(parse("Match ID EUW1_123456789"), "EUW1_123456789");
assert.strictEqual(parse("KR_7654321098"), "KR_7654321098");
assert.strictEqual(parse("4043165277"), "EUN1_4043165277");
assert.strictEqual(parse("#4043165277", "kr"), "KR_4043165277");
["", "hello", "123", "ZZZ9_4043165277", "Name#4043165277"].forEach((t) => assert.strictEqual(parse(t), "", t));
assert.strictEqual(parse("4043165277", ""), "", "a number alone needs a server");

run(`currentProfileData = { profileType: "riot_proxy", gameName: "Me", tagLine: "EUNE", region: "eune", puuid: "me" }; allLoadedMatches = [{ gameId: "EUN1_1000001", createdAt: "2026-12-01T10:00:00Z", queue: "Normal", durationSec: 1800, championId: 103, championName: "Ahri", kills: 5, deaths: 2, assists: 7, win: true, participants: [] }]`);

// A loaded game opens from the list; only its own scoreboard is asked for.
input.value = "1000001";
run("findMatch()");
assert.strictEqual(run("filteredMatches().length"), 1);
assert.strictEqual(run("MATCH_VIEW.openKey"), "EUN1_1000001");
run("clearMatchSearch()");
assert.strictEqual(run("MATCH_VIEW.find"), null);

// Any other game is fetched from its own server.
input.value = "EUW1_2000002";
run("findMatch()");
assert.strictEqual(sent[sent.length - 1], "get-game-detail:EUW1_2000002||Me|EUNE|euw");
assert.strictEqual(run("filteredMatches().length"), 0);
const row = (puuid, name, champId, k, win) => ({ puuid, gameName: name, tagLine: "T", champId, champName: "", level: 15, kills: k, deaths: 2, assists: 3, cs: 100, gold: 9000, damageDealt: 9000, damageTaken: 8000, visionScore: 10, items: [3089], spells: [4, 14], win });
const detail = (mine) => ({
  gameId: "EUW1_2000002", gameDuration: 1500, gameCreation: Date.UTC(2026, 11, 2), queueId: 420, gameMode: "CLASSIC", mapId: 11,
  teams: [
    { key: "BLUE", isWin: false, participants: [row("a", "Loser", 64, 1, false), row("c", "Loser2", 238, 4, false)] },
    { key: "RED", isWin: true, participants: [row("b", "Winner", 222, 6, true), row(mine, mine === "me" ? "Older Name" : "Winner2", 103, 9, true)] },
  ],
});
ctx.__d = detail("d");
run("handleGameDetail(__d)");
let m = plain(run("filteredMatches()[0]"));
assert.deepStrictEqual(m.viewedAs, { name: "Winner", tag: "T" });
assert.strictEqual(m.queue, "Ranked Solo");
assert.strictEqual(run(`matchImageModel(filteredMatches()[0], __d).owner.name`), "Winner", "the image names who it is about");
assert.strictEqual(run(`matchImageModel(filteredMatches()[0], __d).matchId`), "EUW1_2000002");
assert.strictEqual(run("allLoadedMatches.length"), 1, "a found game never changes the statistics");
assert.ok(run(`matchBodyHtml(filteredMatches()[0])`).includes("copyContact('EUW1_2000002'"));

// Somebody else's custom game is not shown; your own is.
const custom = (mine) => { ctx.__d = Object.assign(detail(mine), { queueId: 0 }); input.value = "EUW1_2000002"; run("findMatch()"); run("handleGameDetail(__d)"); };
custom("d");
assert.strictEqual(run("MATCH_VIEW.find.status"), "private");
custom("me");
assert.strictEqual(run("MATCH_VIEW.find.status"), "private", "the open profile is not known to be yours");
run('rememberMyAccount("me")');
custom("me");
assert.strictEqual(run("MATCH_VIEW.find.status"), "found");
ctx.__d = detail("d");

// The profile's own old game: found by puuid, even under an older name.
run("findMatch()");
ctx.__d = detail("me");
run("handleGameDetail(__d)");
m = plain(run("filteredMatches()[0]"));
assert.strictEqual(m.viewedAs, undefined);
assert.strictEqual(m.championName, "Ahri");
assert.strictEqual(m.kills, 9);
assert.strictEqual(run(`matchImageModel(filteredMatches()[0], __d).owner.name`), "Me");

// Not found, and not an ID
input.value = "EUW1_3000003";
run(`findMatch(); handleGameDetail({ gameDetailType: "opgg", error: "x" })`);
assert.strictEqual(run("MATCH_VIEW.find.status"), "failed");
input.value = "hello";
run("findMatch()");
assert.ok(toasts.some((t) => t.includes("not a match ID")));
assert.strictEqual(run(`matchIdButton({ gameId: "op.gg-hash=" })`), "", "only Riot IDs can be searched");
console.log("match find: ok");

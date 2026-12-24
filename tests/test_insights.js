// Champions that work, ban ideas, partners, professional games, comparing players, replays and the kill map.
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const ctx = loadScripts(["lol_data.js", "lol_assets.js", "current_lobby.js", "build_import.js", "own_builds.js", "popular_picks.js", "matchups.js", "tier_list.js", "insights.js", "champion_extras.js", "compare.js", "replay.js", "profile_stats.js", "profile_overview.js", "mastery_page.js", "rank_history.js", "profile_matches.js", "match_find.js", "match_rating.js", "match_timeline.js", "profile.js"]);
const run = (code) => vm.runInContext(code, ctx);
const get = (code) => JSON.parse(run(`JSON.stringify(${code})`));
run(`var WIKI_STATE = { allItems: { 1026: { name: "Blasting Wand" }, 221026: { name: "Blasting Wand" } }, patch: "16.24.1" }; var sent = [];
  window.chrome = { webview: { postMessage: (m) => sent.push(m) } }; LOL_DATA.version = "16.24.1";`);

let n = 0;
const row = (id, teamId, o) => ({ championId: id, teamId, gameName: `P${id}`, tagLine: "T", puuid: `p${id}`, kills: 1, deaths: 1, assists: 1, position: "TOP", ...o });
const game = (o, others = []) => ({
  gameId: `EUW1_${++n}`, createdAt: new Date(Date.now() - n * 36e5).toISOString(), queue: "Ranked Solo", map: "Summoner's Rift", durationSec: 1800, win: true, championId: 103, championName: "Ahri", position: "MID",
  kills: 5, deaths: 5, assists: 5, cs: 180, damageDealt: 18000, controlWards: 1, participants: [row(o.championId || 103, 100, { puuid: "me", gameName: "Me", position: "MID" }), ...others], ...o,
});
const some = (count, make) => Array.from({ length: count }, (_, i) => make(i));
const use = (list) => (ctx.__l = list);

// ---- Champions ----
run(`TIER_LIST.lanes = { top: [], jungle: [], adc: [], support: [], mid: [
  { id: 103, name: "Ahri", tier: 1, rate: 51, pick: 9, games: 9000 }, { id: 99, name: "Lux", tier: 3, rate: 50, pick: 5, games: 8000 },
  { id: 61, name: "Orianna", tier: 0, rate: 52, pick: 7, games: 7000 }, { id: 1, name: "Annie", tier: 0, rate: 53, pick: 2, games: 900 }, { id: 238, name: "Zed", tier: 2, rate: 51, pick: 14, games: 9900 }] }`);
use([...some(10, (i) => game({ win: i < 8 })), ...some(10, (i) => game({ championId: 99, championName: "Lux", win: i < 2 })), ...some(3, () => game({ championId: 238, championName: "Zed" }))]);
let s = get(`championsThatSuit(__l, [{ id: 61, points: 90000 }, { id: 1, points: 500 }, { id: 103, points: 900000 }])`);
assert.deepStrictEqual([s.good.map((c) => [c.name, c.rate, c.games]), s.bad.map((c) => c.name)], [[["Ahri", 80, 10]], ["Lux"]]);
assert.deepStrictEqual(s.next.map((c) => c.name), ["Orianna"], "known, strong and not played; three games on Zed say nothing");
assert.deepStrictEqual(get(`championsThatSuit([], null)`), { good: [], bad: [], next: [] });

// ---- Bans ----
use(some(6, (i) => game({ win: i > 3 }, [row(238, 200, { position: "MID" }), row(1, 200, { position: "MID" }), row(86, 100)])));
s = get(`banIdeas(__l, "me")`);
assert.deepStrictEqual(s.list.map((c) => [c.name, c.losses, c.games]), [["Zed", 4, 6], ["Annie", 4, 6]], "the one picked more comes first, team mates never");
assert.strictEqual(get(`banIdeas([${JSON.stringify(game({ queue: "ARAM", win: false }))}], "me")`).games, 0);

// ---- Partners: the same friend under two ids ----
use([...some(3, () => game({}, [row(12, 100, { gameName: "Friend", puuid: "api-id" })])), game({ win: false }, [row(12, 100, { gameName: "friend", puuid: "client-id" })]), ...some(2, () => game({}, [row(13, 100)])), ...some(4, () => game({}, [row(14, 200)]))]);
s = get(`bestPartners(__l, "me")`);
assert.deepStrictEqual(s.list.map((p) => [p.name, p.games, p.rate]), [["Friend", 4, 75]]);

// The whole part of the page, and a name that tries to be code.
run(`profileMastery = null; currentProfileData = { puuid: "me", gameName: "Me", tagLine: "T", region: "euw" };`);
use(some(4, () => game({}, [row(12, 100, { gameName: "<img src=x>", puuid: "x" })])));
let html = run(`insightsHtml(summarizeMatches(__l, "me"), "me")`);
assert.ok(html.includes("Win rate with friends") && html.includes("&lt;img src=x&gt;") && !html.includes("<img src=x>") && !/NaN|undefined/.test(html));
assert.strictEqual(run(`insightsHtml(summarizeMatches([], ""), "")`), "");

// ---- Partners by OP.GG ----
const syn = `class A: data\nclass B: synergies\nclass C: synergy_champion_id,play,win\n\nA(B([C(64,502,287),C(254,380,197),C(59,149,66),C(20,60,50)]))`;
ctx.__t = syn;
assert.deepStrictEqual(get(`topPartners(parseSynergies(__t))`).map((c) => c.id), [64, 254], "not below half, not from a handful of games");
assert.deepStrictEqual(get(`parseSynergies(__t)`).map((c) => c.id), [64, 254, 59], "the overlay also shows pairs that lose more");
run(`championExtrasHtml("Ahri", "")`);
assert.deepStrictEqual(get("sent.filter((m) => /synerg|pro-games/.test(m)).map((m) => m.split(':')[0])"), ["get-synergies", "get-pro-games"]);
run(`championExtrasHtml("Ahri", "")`);
assert.strictEqual(run("sent.filter((m) => /synerg/.test(m)).length"), 1, "asked for once");
run(`handleChampionExtra({ buildType: "synergies", champion: "AHRI", lane: "mid", partner: "jungle", ok: true, text: __t })`);

// ---- Professional games ----
ctx.__p = JSON.stringify({ cargoquery: [{ title: { player: "Viper (Park Do-hyeon)", team: "LYON (2024 American Team)", versus: "T1", k: "5", d: "1", a: "6", items: "Blasting Wand;Control Ward;;Nashor's Tooth", runes: "Electrocute,Taste of Blood", tree: "Resolve", spells: "Teleport,Flash", win: "Yes", date: "2026-11-08 07:56:00", role: "Mid", event: "Worlds 2026 <b>", patch: "26.20" } }] });
run(`handleChampionExtra({ buildType: "pro-games", key: "Ahri", ok: true, text: __p })`);
html = run(`championExtrasHtml("Ahri", "")`);
for (const part of ["57%", "Viper", "LYON against T1", "5 / 1 / 6", "/1026.png", "/3115.png", "SummonerTeleport", "Electrocute", "8 Nov 2026, patch 26.20", "Worlds 2026 &lt;b&gt;", "Leaguepedia"]) assert.ok(html.includes(part), part);
assert.ok(!/Park|Control Ward|221026|undefined|NaN/.test(html));
run(`handleChampionExtra({ buildType: "pro-games", key: "Teemo", ok: true, text: '{"cargoquery":[]}' }); handleChampionExtra({ buildType: "pro-games", key: "Lux", ok: false, error: "x" })`);
assert.ok(run(`championExtrasHtml("Teemo", "aram")`).includes("Nobody played Teemo") && run(`championExtrasHtml("Lux", "aram")`).includes("does not answer"));
assert.ok(!run(`championExtrasHtml("Teemo", "aram")`).includes("Plays well with"), "no lanes in ARAM");

assert.deepStrictEqual(get(`["MonkeyKing", "KogMaw", "Nunu", "Renata", "DrMundo", "JarvanIV", "Kaisa"].map((id) => opggChampionKey(LOL_DATA.champions[id] || Object.values(LOL_DATA.champions).find((c) => c.id === id)))`),
  ["WUKONG", "KOGMAW", "NUNU_WILLUMP", "RENATA_GLASC", "DR_MUNDO", "JARVAN_IV", "KAISA"]);

assert.deepStrictEqual(get(`parseSynergies("[]")`), []);

// Folded in Current Lobby: nothing is asked for until it is opened, and it stays open for the next champion.
run(`sent.length = 0; var _fold = { open: true, html: "", querySelector: () => null, insertAdjacentHTML(at, h) { this.html += h; } }`);
assert.ok(!run(`championExtrasFold("Vi", "jungle")`).includes("cx-box"));
assert.strictEqual(run("sent.length"), 0);
run(`toggleChampionExtras(_fold, "Vi", "jungle")`);
assert.ok(run("_fold.html").includes("cx-box") && run("sent.join()").includes("get-pro-games") && run(`championExtrasFold("Vi", "jungle")`).includes("cx-box"));

// ---- Two players ----
ctx.__a = some(12, (i) => game({ win: i < 9, kills: 9, deaths: 3 }));
ctx.__b = [...some(8, (i) => game({ win: i < 2, kills: 2, deaths: 6 })), { ...ctx.__a[0] }, { ...ctx.__a[1], win: !ctx.__a[1].win }, game({ queue: "ARAM", map: "Howling Abyss" })];
s = get(`compareModel({ profile: { puuid: "me", soloTier: "GOLD", soloDivision: 2, soloLP: 90 }, matches: __a }, { profile: { puuid: "x", soloTier: "GOLD", soloDivision: 1, soloLP: 1 }, matches: __b })`);
assert.strictEqual(s.n, 10, "the same number of games of both, without ARAM");
const line = (label) => s.rows.find((r) => r[0] === label);
assert.deepStrictEqual(line("Ranked Solo/Duo"), ["Ranked Solo/Duo", "Gold II, 90 LP", "Gold I, 1 LP", -1]);
assert.deepStrictEqual([line("Win rate"), line("Deaths per game")[3]], [["Win rate", "90%", "30%", 1], 1]);
assert.deepStrictEqual(s.together, { team: 1, wins: 1, against: 1, beat: 1 });
assert.ok(!s.rows.some((r) => r[0] === "Ranked Flex"), "unranked on both sides");
run(`COMPARE.asked = "A|B|euw"; handleCompare({ asked: "old|x|euw", profile: { gameName: "Old" } })`);
assert.strictEqual(run("COMPARE.other"), null, "an answer nobody waits for any more");

// ---- Replays ----
run(`var _m = { gameId: "EUW1_5555555", createdAt: new Date().toISOString() }; _lcuMe = null`);
assert.ok(run("replayButtonHtml(_m)").includes("open the League client"));
run(`_lcuMe = { region: "eune" }`);
assert.ok(!run("replayButtonHtml(_m)").includes("<button"), "another server");
run(`_lcuMe = { region: "euw" }; sent.length = 0; replayButtonHtml(_m); replayButtonHtml(_m)`);
assert.deepStrictEqual(get("sent"), ["replay:state|EUW1_5555555"]);
const replay = (state, progress) => run(`handleReplay({ gameId: _m.gameId, state: "${state}", progress: ${progress || 0} }); clearTimeout(REPLAYS[_m.gameId].timer); replayButtonHtml(_m)`);
assert.ok(replay("download").includes("pressReplay('EUW1_5555555', 'download')"));
assert.ok(replay("downloading", 40).includes("Downloading 40%"));
assert.ok(replay("watch").includes("Watch replay") && replay("incompatible").includes("disabled"));
assert.strictEqual(run(`replayButtonHtml({ gameId: "EUW1_1", createdAt: "2020-01-01" })`), "");

// ---- Kill map ----
run(`var _players = [{ pid: 1, teamId: 100, champion: "Ahri", isMe: true }, { pid: 2, teamId: 100, champion: "Vi" }, { pid: 6, teamId: 200, champion: "Zed" }];
  var _kill = (t, k, v, a, x, y) => ({ type: "CHAMPION_KILL", timestamp: t, killerId: k, victimId: v, assistingParticipantIds: a, position: { x, y } });
  var _frames = [{ timestamp: 0, events: [] }, { timestamp: 1800000, events: [_kill(9e5, 0, 1, [], 14870, 14980), _kill(1e5, 1, 6, [], -120, -120), _kill(2e5, 2, 6, [1], 7375, 7430), _kill(3e5, 6, 2, [], 0, 0)] }];`);
s = get(`killMapModel(_frames, _players, KILL_MAPS["Summoner's Rift"], "me")`);
assert.deepStrictEqual(s.map((k) => [k.kind, Math.round(k.x), Math.round(k.y)]), [["kill", 0, 100], ["assist", 50, 50], ["death", 100, 0]]);
assert.strictEqual(get(`killMapModel(_frames, _players, KILL_MAPS["Summoner's Rift"], "team")`).length, 4);
run(`TIMELINES[_m.gameId] = { status: "ready", frames: _frames }; _m.map = "Summoner's Rift"; MATCH_VIEW.tab = "map"`);
html = run("killMapHtml(_m, _players)");
assert.ok(html.includes("map11.png") && html.includes("1:40: Ahri killed Zed") && html.includes("died to a tower or minions") && !/undefined|NaN/.test(html));
run(`TIMELINES[_m.gameId].frames = [{ timestamp: 0 }, { timestamp: 6e5, events: [] }]; _players[0].k = 3`);
assert.ok(run("killMapHtml(_m, _players)").includes("without the places of the kills"));
console.log("insights: ok");

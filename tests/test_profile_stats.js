// Profile statistics: remakes, weighted rates, small samples (profile_stats.js + profile.js + lol_data.js).
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const ctx = loadScripts(["lol_data.js", "lol_assets.js", "tier_list.js", "matchups.js", "insights.js", "champion_extras.js", "replay.js", "compare.js", "profile_stats.js", "profile_overview.js", "mastery_page.js", "rank_history.js", "profile_matches.js", "match_find.js", "match_rating.js", "match_timeline.js", "profile.js"]);
const plain = (v) => JSON.parse(JSON.stringify(v));
let n = 0;
const game = (o) => ({
  gameId: `EUW1_${++n}`, createdAt: new Date(1.7e12 - n * 36e5).toISOString(), queue: "Ranked Solo", map: "Summoner's Rift",
  durationSec: 1800, win: true, championId: 103, championName: "Ahri", position: "MID", kills: 5, deaths: 5, assists: 5,
  cs: 180, gold: 10000, damageDealt: 18000, wardsPlaced: 8, controlWards: 1, multiKill: "", ...o,
});
const many = (count, o) => Array.from({ length: count }, () => game(o));

// Queues by Riot's queue id. Bot games and special modes are not normal games.
[[420, "CLASSIC", 11, "Ranked Solo"], [440, "CLASSIC", 11, "Ranked Flex"], [450, "ARAM", 12, "ARAM"], [1700, "CHERRY", 30, "Arena"], [480, "SWIFTPLAY", 11, "Normal"], [400, "CLASSIC", 11, "Normal"],
  [870, "CLASSIC", 11, "Co-op vs AI"], [900, "URF", 11, "Other modes"], [2400, "KIWI", 12, "ARAM: Mayhem"], [1300, "NEXUSBLITZ", 11, "Other modes"], [0, "CLASSIC", 11, "Custom"], [undefined, "CLASSIC", 11, "Normal"]]
  .forEach(([id, mode, map, want]) => assert.strictEqual(ctx.lolQueueLabel(id, mode, map), want, `queue ${id}`));
const withBots = ctx.summarizeMatches([game({ win: false }), game({ queue: "Co-op vs AI", kills: 40, deaths: 0 })]);
assert.strictEqual(withBots.total.games, 1, "games against bots do not count");
assert.strictEqual(withBots.bots, 1);
assert.strictEqual(ctx.summarizeMatches([game({ queue: "Co-op vs AI" })]).total.games, 1, "unless there is nothing else");

// Your newest games: at the start, after every game, and also when the profile came from Riot's API, where your
// account has another puuid than in the client.
{
  const run = (code) => vm.runInContext(code, ctx);
  ctx.__g = (id, o) => game({ gameId: `EUN1_${id}`, queueId: 2400, gameType: "KIWI", map: "Howling Abyss", createdAt: new Date(1.7e12 + id * 1e6).toISOString(), ...o });
  run(`var asked = 0, timers = [], realTimeout = setTimeout, reloads = 0, realSearch = searchProfile;
    window.chrome = { webview: { postMessage: (m) => { if (m === "get-my-games") asked++; } } };
    setTimeout = (fn, ms) => timers.push([fn, ms]); var fire = () => { const t = timers.pop(); timers = []; t[0](); return t[1]; };
    renderMatchCards = renderProfileStats = () => {}; searchProfile = () => reloads++;
    _lcuMeAutoLoaded = false; currentProfileData = { profileType: "riot_proxy", puuid: "api", gameName: "Me", tagLine: "T", region: "eune", source: "proxy" };
    allLoadedMatches = [];
    handleLcuMe({ lcuMeType: "me", gameName: "Me", tagLine: "T", region: "eune", puuid: "client" });`);
  assert.ok(run("isMyProfile(currentProfileData)")); assert.ok(run("ownsProfile({ puuid: 'api' })"));
  assert.strictEqual(run(`isMyProfile({ gameName: "Me", tagLine: "T", region: "euw", puuid: "other" })`), false);
  const answer = (...ids) => run(`handleMyGames({ myGamesType: "games", puuid: "client", matches: [${ids.map((i) => `__g(${i})`)}] })`);
  assert.strictEqual(run("fire(), asked"), 1);
  answer(); // nothing right after the login
  run("fire()"); answer(2, 1);
  assert.deepStrictEqual(plain(run("[asked, allLoadedMatches.length, allLoadedMatches[0].queue, timers.length]")), [2, 2, "ARAM: Mayhem", 0]);
  assert.strictEqual(ctx.summarizeMatches(run("allLoadedMatches")).total.games, 2, "Mayhem games count");
  run(`reloads = 0; onProfileGamePhase("InProgress", "ChampSelect"); onProfileGamePhase("WaitingForStats", "InProgress")`);
  assert.strictEqual(run("fire()"), 4000); answer(2, 1); // not listed yet
  assert.strictEqual(run("fire()"), 8000); answer(3, 2, 1);
  assert.deepStrictEqual(plain(run("[allLoadedMatches.length, timers.length, reloads]")), [3, 0, 0]);
  run(`onProfileGamePhase("EndOfGame", "WaitingForStats")`);
  assert.strictEqual(run("timers.length"), 0, "asked once per game");
  run(`onProfileGamePhase("InProgress", "GameStart"); onProfileGamePhase("None", "InProgress"); fire(); handleMyGames({ myGamesType: "games", puuid: "client", matches: [__g(4, { queueId: 420, gameType: "CLASSIC", map: "Summoner's Rift" })] })`);
  assert.deepStrictEqual(plain(run("[reloads, fire(), reloads]")), [0, 15000, 1], "the new LP comes a little after the game");
  assert.strictEqual(run("reloads"), 1, "a ranked game changes the rank");
  run("setTimeout = realTimeout; searchProfile = realSearch; _lcuMe = null; localStorage.removeItem('loc_my_accounts')");
}

{
  // A click while the app is loading games by itself waits for that page: it is not asked for twice.
  const run = (code) => vm.runInContext(code, ctx);
  ctx.__p = (from, n) => Array.from({ length: n }, (_, i) => game({ gameId: `EUN1_${9000 - from - i}`, createdAt: new Date(1.7e12 - (from + i) * 1e7).toISOString() }));
  run(`var sent = [], toasts = [], keepChrome = window.chrome, keepToast = showToast, keepTimeout = setTimeout, keepCards = renderMatchCards, keepStats = renderProfileStats;
    window.chrome = { webview: { postMessage: (m) => /^get-match-page/.test(m) && sent.push(m.slice(15)) } };
    showToast = (m) => toasts.push(m); setTimeout = () => 0; renderMatchCards = renderProfileStats = () => {};
    currentProfileData = { profileType: "riot_proxy", puuid: "p9", region: "eune", gameName: "A", tagLine: "B" };
    renderProfileMatches(__p(0, 20)); loadMoreMatches(true, true); loadMoreMatches(true);`);
  assert.deepStrictEqual(plain(run("[sent, matchesBusy]")), [["eune|p9|20"], true]);
  run(`loadMoreMatches(true, true); handleMatchPage({ matchPageType: "page", request: sent[0], puuid: "p9", nextStart: 40, done: false, matches: __p(20, 20) })`);
  assert.deepStrictEqual(plain(run("[toasts, allLoadedMatches.length, matchesBusy]")), [["Loaded 20 more games (40 total)."], 40, false]);
  run(`loadMoreMatches(true); handleMatchPage({ matchPageType: "page", request: "eune|p9|20", puuid: "p9", nextStart: 40, matches: __p(20, 20) })`);
  assert.deepStrictEqual(plain(run("[sent.length, toasts.length, matchesBusy]")), [2, 1, true], "a late answer is not taken for the new page");
  run(`renderProfileMatches(__p(0, 20)); loadMoreMatches(true)`);
  assert.strictEqual(run("sent.length"), 3, "a profile opened again starts over");
  // OP.GG has no older games to give: the button asks Riot again, and never says that all games are loaded.
  run(`var searches = 0, keepSearch = searchProfile; searchProfile = () => searches++; toasts = [];
    currentProfileData = { profileType: "opgg", region: "eune", gameName: "A", tagLine: "B" };
    renderProfileMatches(__p(0, 20)); loadMoreMatches(true, true); var silent = [searches, matchesBusy]; loadMoreMatches(true); loadMoreMatches(true);`);
  assert.deepStrictEqual(plain(run("[silent, searches, matchesBusy, sent.length]")), [[0, false], 1, true, 3]);
  run("renderProfileMatches(__p(0, 20)); onOlderGamesProfile()");
  assert.deepStrictEqual(plain(run("[toasts.length, /OP.GG only has the last 20/.test(toasts[0]), matchesBusy, riotHistoryDone]")), [1, true, false, false]);
  run(`loadMoreMatches(true); currentProfileData = { profileType: "riot_proxy", puuid: "p9", region: "EUNE", gameName: "a", tagLine: "b" }; renderProfileMatches(__p(0, 20)); onOlderGamesProfile()`);
  assert.deepStrictEqual(plain(run("[sent.length, matchesBusy, toasts.length]")), [4, true, 1], "Riot answers again: on to the older games");
  run("searchProfile = keepSearch");
  run("window.chrome = keepChrome; showToast = keepToast; setTimeout = keepTimeout; renderMatchCards = keepCards; renderProfileStats = keepStats; renderProfileMatches([])");
}

// Custom games only show on your own profile, also when the client connects after the profile opened.
vm.runInContext('currentProfileData = { profileType: "riot_proxy", puuid: "p1" }; allLoadedMatches = [];', ctx);
ctx.__c = [game({ queue: "Custom", queueId: 0 }), game({ queueId: 420 })];
assert.strictEqual(vm.runInContext("mergeLoadedMatches(__c)", ctx), 1);
vm.runInContext('renderMatchCards = renderProfileStats = () => {}; _lcuMeAutoLoaded = true; handleLcuMe({ lcuMeType: "me", gameName: "A", tagLine: "B", puuid: "p1", region: "euw" })', ctx);
assert.strictEqual(vm.runInContext("allLoadedMatches.length", ctx), 2);
vm.runInContext('_lcuMe = null; allLoadedMatches = [];', ctx);
assert.strictEqual(vm.runInContext("mergeLoadedMatches(__c)", ctx), 2, "still yours with the client closed");
vm.runInContext('currentProfileData = null; allLoadedMatches = [];', ctx);

// Remakes: Riot's own mark decides; without it, games under four minutes. An unknown length is not a remake.
assert.ok(ctx.isRemakeMatch({ durationSec: 108 }));
assert.ok(!ctx.isRemakeMatch({ durationSec: 245 }), "an enemy surrender at 4:05 is a real win (EUN1_4043100643)");
assert.ok(!ctx.isRemakeMatch({ durationSec: 200, remake: false }));
assert.ok(ctx.isRemakeMatch({ durationSec: 260, remake: true }));
assert.ok(!ctx.isRemakeMatch({}));
let s = ctx.summarizeMatches([game({ durationSec: 95, win: false, kills: 0 }), game(), game({ win: false }), game()]);
assert.strictEqual(s.remakes, 1);
assert.strictEqual(s.total.games, 3);
assert.strictEqual(ctx.tallyWinRate(s.total), 67);
assert.deepStrictEqual(plain(s.streak), { win: true, count: 1 }, "a remake neither starts nor breaks a streak");
assert.strictEqual(s.champions[0].games, 3);

// CS per minute = all CS / all minutes, not the average of each game's rate (that would be 7.5).
s = ctx.summarizeMatches([game({ durationSec: 600, cs: 100 }), game({ durationSec: 2400, cs: 200 })]);
assert.strictEqual(ctx.tallyCsPerMin(s.total), 6);

// ARAM and Arena count for wins and KDA, but not for CS, wards or roles.
s = ctx.summarizeMatches([game({ cs: 210 }), game({ queue: "ARAM", map: "Howling Abyss", cs: 20, position: "NONE", wardsPlaced: 0 }), game({ queue: "Arena", cs: 0, position: "INVALID" })]);
assert.strictEqual(s.total.games, 3);
assert.strictEqual(s.total.riftGames, 1);
assert.strictEqual(ctx.tallyCsPerMin(s.total), 7);
assert.strictEqual(s.roleGames, 1, "role share is out of games with a role");
assert.strictEqual(ctx.normalizeStatsRole("UTILITY"), "SUPPORT");
assert.strictEqual(ctx.normalizeStatsRole("INVALID"), null);

// Kill participation from the scoreboard; unknown stays unknown.
const parts = [
  { puuid: "me", teamId: 100, championName: "Ahri", kills: 5, deaths: 5 },
  { puuid: "a", teamId: 100, championName: "Jinx", kills: 15, deaths: 1 },
  { puuid: "b", teamId: 200, championName: "Zed", kills: 40, deaths: 1 },
];
assert.strictEqual(ctx.matchKillParticipation(game({ participants: parts }), "me"), 50);
assert.strictEqual(ctx.summarizeMatches([game()]).killParticipation, null);
// Over many games it is a total: 10 of 20 and 10 of 60 team kills are 20 of 80 (not the average, 33%).
const busy = parts.map((p) => (p.puuid === "a" ? { ...p, kills: 55 } : p));
assert.strictEqual(ctx.summarizeMatches([game({ participants: parts }), game({ participants: busy })], "me").killParticipation, 25);
assert.strictEqual(ctx.summarizeMatches([game({ kp: 50 }), game({ participants: busy })], "me").killParticipation, 25, "sources can be mixed");
assert.strictEqual(ctx.summarizeMatches([game({ kills: 0, assists: 0, kp: 0 })]).killParticipation, 0);
assert.strictEqual(ctx.summarizeMatches([game()]).mvps, null, "no ranking data is not 0 MVPs");

// Empty and only-remake lists do not divide by zero.
assert.strictEqual(ctx.tallyWinRate(ctx.summarizeMatches([]).total), null);
assert.strictEqual(ctx.tallyKda(ctx.summarizeMatches([game({ durationSec: 60 })]).total), "-");

// Playstyle labels need 10 Summoner's Rift games.
const strong = { deaths: 2, cs: 240, damageDealt: 30000 };
assert.strictEqual(ctx.playstyleBadges(ctx.summarizeMatches(many(9, strong))).length, 0);
assert.strictEqual(ctx.playstyleBadges(ctx.summarizeMatches([...many(9, strong), ...many(5, { queue: "ARAM" })])).length, 0);
const titles = ctx.playstyleBadges(ctx.summarizeMatches(many(10, strong))).map((b) => b.title);
assert.deepStrictEqual(plain(titles), ["Hard to kill", "High damage", "Strong farmer", "Mid main"]);
assert.deepStrictEqual(
  plain(ctx.playstyleBadges(ctx.summarizeMatches(many(10, { deaths: 8, position: "" })))), [], "an average player gets no label",
);

// Colours: grey under 5 games, gold around 50%.
assert.strictEqual(ctx.winRateTone(100, 4), "few");
assert.strictEqual(ctx.winRateTone(55, 5), "good");
assert.strictEqual(ctx.winRateTone(50, 5), "even");
assert.strictEqual(ctx.winRateTone(45, 5), "bad");

// Merging: two remakes that look alike are two games; one game from two sources is one.
const remake = { durationSec: 95, kills: 0, deaths: 0, assists: 0 };
assert.strictEqual(ctx.mergeLoadedMatches([game(remake), game(remake)]), 2);
const same = game({ kills: 9 });
assert.strictEqual(ctx.mergeLoadedMatches([same]), 1);
assert.strictEqual(ctx.mergeLoadedMatches([{ ...same }, { ...same, gameId: "opgg-hash=" }]), 0);

// The same champion under two spellings is one champion.
ctx.mergeLoadedMatches([game({ championId: 64, championName: "LeeSin", kills: 3 }), game({ championId: 64, championName: "Lee Sin", kills: 4 })]);
assert.strictEqual(vm.runInContext('summarizeMatches(allLoadedMatches).champions.filter((c) => c.name === "Lee Sin")[0].games', ctx), 2);

// Arena saved under another queue name; remake label.
ctx.mergeLoadedMatches([game({ gameId: "EUW1_9999", queue: "Normal", gameType: "CHERRY", kills: 1 })]);
assert.strictEqual(vm.runInContext('allLoadedMatches.find((m) => m.gameId === "EUW1_9999").queue', ctx), "Arena");
assert.strictEqual(ctx.matchResult(game(remake)).label, "REMAKE");
assert.strictEqual(ctx.matchResult(game({ win: false })).label, "DEFEAT");
console.log("profile stats: ok");

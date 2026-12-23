// Profile overview: rank labels, mastery from every source, stale answers, escaping (profile_overview.js).
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const ctx = loadScripts(["lol_data.js", "lol_assets.js", "tier_list.js", "matchups.js", "insights.js", "champion_extras.js", "replay.js", "compare.js", "profile_stats.js", "profile_overview.js", "mastery_page.js", "rank_history.js", "profile_matches.js", "match_find.js", "match_rating.js", "match_timeline.js", "profile.js"]);
const run = (code) => vm.runInContext(code, ctx);
const plain = (v) => JSON.parse(JSON.stringify(v));

assert.strictEqual(ctx.rankLabel("GOLD", 2), "Gold II");
assert.strictEqual(ctx.rankLabel("MASTER", 1), "Master", "no divisions from Master up");
assert.strictEqual(ctx.rankLabel("UNRANKED", 0), "");
assert.strictEqual(ctx.rankLabel(undefined), "");

const unranked = ctx.overviewRankHtml("Ranked Flex", "UNRANKED", 0, 0, 0, 0);
assert.ok(unranked.includes("No ranked games") && !unranked.includes("0%"));
assert.ok(ctx.overviewRankHtml("Ranked Solo/Duo", "GOLD", 4, 10, 3, 0).includes("wr-few"), "3-0 is not a green 100%");

// Riot shape and championmastery.gg shape give the same list, highest points first.
const want = [{ id: 64, name: "Lee Sin", level: 9, points: 200 }, { id: 103, name: "Ahri", level: 5, points: 100 }];
assert.deepStrictEqual(plain(ctx.normalizeMastery([{ championId: 103, championLevel: 5, championPoints: 100 }, { championId: 64, championLevel: 9, championPoints: 200 }])), want);
assert.deepStrictEqual(plain(ctx.normalizeMastery([{ id: "64", name: "LeeSin", level: 9, points: 200 }, { id: "103", name: "Ahri", level: 5, points: 100 }])), want);
assert.deepStrictEqual(plain(ctx.normalizeMastery(undefined)), []);

// The proxy answers get-mastery with "mastery", not "champions".
run('currentProfileData = { gameName: "Me", tagLine: "EUW", profileType: "riot_proxy" }');
ctx.handleMasteryResult({ gameName: "me", mastery: [{ championId: 103, championLevel: 5, championPoints: 100 }] });
assert.strictEqual(run("profileMastery.list[0].name"), "Ahri");
ctx.handleMasteryResult({ gameName: "Someone else", champions: [{ id: 64, level: 1, points: 1 }] });
assert.strictEqual(run("profileMastery.list[0].name"), "Ahri", "a late answer for another player is ignored");

// Text from other servers is escaped.
run('allLoadedMatches = [{ gameId: "x", championName: "Ahri", queue: "<img src=x>", win: true, durationSec: 1800 }]');
assert.ok(!ctx.overviewGamesHtml().includes("<img src=x>"));
console.log("profile overview: ok");

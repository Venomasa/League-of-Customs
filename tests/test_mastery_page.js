// The full mastery page: what it needs from each source, sorting, filters, late answers (mastery_page.js).
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const ctx = loadScripts(["lol_data.js", "lol_assets.js", "tier_list.js", "matchups.js", "insights.js", "champion_extras.js", "replay.js", "compare.js", "profile_stats.js", "profile_overview.js", "mastery_page.js", "rank_history.js", "profile_matches.js", "match_find.js", "match_rating.js", "match_timeline.js", "profile.js"]);
const run = (code) => vm.runInContext(code, ctx);
const get = (code) => JSON.parse(run(`JSON.stringify(${code})`));

const list = [
  { championId: 103, championLevel: 12, championPoints: 90000, since: 2000, need: 11000, last: Date.now() - 5 * 86400000 },
  { championId: 64, championLevel: 7, championPoints: 95000, since: 30000, need: 11000, marks: 1, marksNeeded: 2 },
  { id: "222", name: "Jinx", level: 3, points: 500 },
];
run('currentProfileData = { gameName: "Me", tagLine: "EUNE", puuid: "x", region: "eune" }; allLoadedMatches = [];');
ctx.handleMasteryResult({ masteryType: "full", gameName: "Other", tagLine: "EUNE", champions: list });
assert.strictEqual(run("profileMastery"), null, "an answer for another player is ignored");
ctx.handleMasteryResult({ masteryType: "full", gameName: "me", tagLine: "eune", champions: list });
assert.deepStrictEqual(get("profileMastery.list.map((c) => c.name)"), ["Lee Sin", "Ahri", "Jinx"]);
assert.strictEqual(run("profileMastery.full"), true);
ctx.handleMasteryResult({ masteryType: "championmastery", gameName: "me", mastery: [{ championId: 1, championLevel: 1, championPoints: 1 }] });
assert.strictEqual(run("profileMastery.list.length"), 3, "a late short list does not replace the full one");

assert.deepStrictEqual(get("masteryTotals(profileMastery.list)"), { points: 185500, score: 22, champions: 3, ten: 1 });
const names = (view) => get(`(Object.assign(MASTERY_VIEW, { search: "", role: "All", sort: "points", missing: false }, ${JSON.stringify(view)}), filteredMastery(profileMastery.list).map((c) => c.name))`);
assert.deepStrictEqual(names({ sort: "level" }), ["Ahri", "Lee Sin", "Jinx"]);
assert.deepStrictEqual(names({ sort: "recent" })[0], "Ahri");
assert.deepStrictEqual(names({ sort: "next" }), ["Lee Sin", "Ahri", "Jinx"]);
assert.deepStrictEqual(names({ search: "lee s" }), ["Lee Sin"]);
assert.deepStrictEqual(names({ role: "Marksman" }), ["Jinx"]);
assert.strictEqual(names({ missing: true }).length, run("LOL_DATA.champions.length") - 3);

// The bar: points left, marks left, or nothing when the source did not say.
assert.ok(run("masteryBarHtml(profileMastery.list[1])").includes("9,000 to level 13"));
assert.ok(run("masteryBarHtml(profileMastery.list[0])").includes("1 of 2 marks"));
assert.strictEqual(run("masteryBarHtml(profileMastery.list[2])"), "");

// A failed answer keeps what is there and says so.
run('profileMastery = { list: normalizeMastery([{ championId: 1, championLevel: 1, championPoints: 1 }]), error: "" }');
ctx.handleMasteryResult({ masteryType: "full", gameName: "me", tagLine: "EUNE", champions: [], error: "No answer" });
assert.strictEqual(run("profileMastery.list.length"), 1);
assert.strictEqual(run("MASTERY_VIEW.error"), "No answer");
console.log("mastery page: ok");

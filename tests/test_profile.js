// Profile cache limits, full-storage recovery, favorites and escaping (profile.js + lol_data.js).
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const ctx = loadScripts(["lol_data.js", "lol_assets.js", "tier_list.js", "matchups.js", "insights.js", "champion_extras.js", "replay.js", "compare.js", "profile_stats.js", "profile_overview.js", "mastery_page.js", "rank_history.js", "profile_matches.js", "match_find.js", "match_rating.js", "match_timeline.js", "profile.js"]);
const run = (code) => vm.runInContext(code, ctx);
const ls = ctx.localStorage;
const entry = (t) => JSON.stringify({ timestamp: t, data: { big: "x".repeat(100) } });

// 40 cached profiles, newest = highest timestamp; one favorite and one default among the oldest.
for (let i = 0; i < 40; i++) ls.setItem(`loc_prof_euw:p${i}#t`, entry(1000 + i));
ls.setItem("loc_favorite_profiles", JSON.stringify([{ name: "P0", tag: "T", region: "EUW" }]));
ls.setItem("loc_default_profile", JSON.stringify({ name: "p1", tag: "t", region: "euw" }));
ls.setItem("loc_settings", "{}");

const removed = ctx.pruneProfileCache(25);
assert.strictEqual(removed, 13, "38 unprotected entries -> keep 25");
const left = [...ls._data.keys()].filter((k) => k.startsWith("loc_prof_"));
assert.strictEqual(left.length, 27, "25 newest + favorite + default");
assert.ok(ls.getItem("loc_prof_euw:p0#t"), "favorite kept (case-insensitive match)");
assert.ok(ls.getItem("loc_prof_euw:p1#t"), "default kept");
assert.ok(ls.getItem("loc_prof_euw:p39#t"), "newest kept");
assert.strictEqual(ls.getItem("loc_prof_euw:p2#t"), null, "oldest unprotected removed");
assert.ok(ls.getItem("loc_settings"), "other keys untouched");
assert.strictEqual(ctx.pruneProfileCache(25), 0, "already under the limit");

// keep = 0 frees the older half, except the key being written.
const before = [...ls._data.keys()].filter((k) => k.startsWith("loc_prof_")).length - 2;
const freed = ctx.pruneProfileCache(0, "loc_prof_euw:p15#t");
assert.strictEqual(freed, Math.ceil((before - 1) / 2));
assert.ok(ls.getItem("loc_prof_euw:p15#t"), "exceptKey kept");

// safeLocalStorageSet: first write fails (quota), prune frees space, retry succeeds.
let failNext = true;
const realSet = ls.setItem.bind(ls);
ls.setItem = (k, v) => {
  if (failNext && k === "loc_prof_euw:new#t") { failNext = false; throw new Error("QuotaExceededError"); }
  realSet(k, v);
};
const countBefore = [...ls._data.keys()].filter((k) => k.startsWith("loc_prof_")).length;
assert.strictEqual(ctx.safeLocalStorageSet("loc_prof_euw:new#t", entry(9999)), true);
assert.ok(ls.getItem("loc_prof_euw:new#t"));
assert.ok([...ls._data.keys()].filter((k) => k.startsWith("loc_prof_")).length < countBefore + 1, "space was freed");
// Storage that never accepts the write reports false instead of throwing.
ls.setItem = () => { throw new Error("QuotaExceededError"); };
assert.strictEqual(ctx.safeLocalStorageSet("loc_x", "1"), false);
ls.setItem = realSet;

// Favorites round-trip and bad JSON.
ctx.saveFavoriteProfiles([{ name: "A", tag: "1", region: "na" }]);
assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.getFavoriteProfiles())), [{ name: "A", tag: "1", region: "na" }]);
ls.setItem("loc_favorite_profiles", "{broken");
assert.deepStrictEqual(Array.from(ctx.getFavoriteProfiles()), []);
ls.setItem("loc_default_profile", "{broken");
assert.strictEqual(ctx.getDefaultProfile(), null);

// Mastery crest level is clamped to 1..10.
assert.ok(ctx.getMasteryCrestUrl(0).endsWith("mastery-1.png"));
assert.ok(ctx.getMasteryCrestUrl(99).endsWith("mastery-10.png"));
assert.ok(ctx.getMasteryCrestUrl("7").endsWith("mastery-7.png"));

// Names from other players are always escaped.
assert.strictEqual(ctx.escapeHtml(`<img src=x onerror="a">'&`), "&lt;img src=x onerror=&quot;a&quot;&gt;&#39;&amp;");
assert.strictEqual(ctx.escapeHtml(null), "");
assert.ok(!ctx.formatPlayerHtml("<b>x</b>#EUW").includes("<b>"));
assert.strictEqual(run("PROFILE_CACHE_MAX"), 25);
console.log("profile: ok");

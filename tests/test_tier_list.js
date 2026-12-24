// The tier list: OP.GG's answer, your own record beside it, and what happens when it does not load.
const assert = require("assert");
const { loadScripts } = require("./helpers/browser_sandbox");

const sent = [];
const els = {};
const el = (id) => (els[id] = els[id] || { id, style: {}, dataset: {}, innerHTML: "", innerText: "", classList: { toggle() {}, add() {}, remove() {} } });
const ctx = loadScripts(["lol_data.js", "lol_assets.js", "build_import.js", "own_builds.js", "popular_picks.js", "profile_stats.js", "tier_list.js", "insights.js", "wiki.js"], { globals: {
  chrome: { webview: { postMessage: (m) => sent.push(m) } },
  document: { getElementById: el, querySelectorAll: () => [], addEventListener() {} },
} });
const run = (code) => require("vm").runInContext(code, ctx);
run(`var currentProfileSubTab = ""`);
const get = (code) => JSON.parse(run(`JSON.stringify(${code})`));

// The real shape of the answer, shortened: one class line serves every lane.
const text = `class LolListLaneMetaChampions: data
class Data: positions
class Positions: top,mid,jungle,adc,support
class Top: champion,play,win,pick_rate,ban_rate,kda,tier,rank,rank_prev_patch

LolListLaneMetaChampions(Data(Positions([Top("Garen",1000,506,0.07,0.05,1.7,1,2,5),Top("Malphite",2000,1027,0.07,0.18,2.45,1,1,1),Top("Dr. Mundo",800,390,0.04,0.02,1.87,3,3,0)],[Top("Ahri",3000,1539,0.11,0.04,2.57,0,1,1),Top("Nobody",10,5,0,0,1,1,2,2)],[Top("Wukong",900,450,0.03,0.01,2.1,2,1,4),Top("Nunu & Willump",700,360,0.02,0,3,1,2,1)],[Top("Kai'Sa",5000,2500,0.2,0.1,2.3,2,1,3)],[Top("Renata Glasc",400,200,0.01,0,2.5,5,1,1)])))`;

run(`WIKI_STATE.champions = LOL_DATA.champions.map((c) => ({ id: c.id, name: c.name, title: "", tags: c.id === "Garen" ? ["Fighter"] : ["Mage"], lanes: c.lanes }))`);
run(`setWikiChampView("tiers")`);
assert.deepStrictEqual(sent, ["get-tier-list:" + run("LOL_DATA.version")], "asked for once");
assert.match(el("wikiChampionsGrid").innerHTML, /Loading the tier list/);
run("filterAndRenderChampions()");
assert.strictEqual(sent.length, 1, "not again while it is on its way");

ctx.__text = text;
run(`handleBuildImportMessage({ buildType: "tier-list", ok: true, at: Date.now() - 3 * 3600000, text: __text })`);
assert.deepStrictEqual(get("TIER_LIST.lanes.top.map((c) => [c.name, c.rank, c.tier, Math.round(c.rate * 10) / 10, c.moved])"),
  [["Malphite", 1, 1, 51.4, 0], ["Garen", 2, 1, 50.6, 3], ["Dr. Mundo", 3, 3, 48.8, null]]);
assert.deepStrictEqual(get("Object.values(TIER_LIST.lanes).slice(1).map((l) => l.map((c) => c.slug))"), [["MonkeyKing", "Nunu"], ["Ahri"], ["Kaisa"], ["Renata"]]);
const page = () => el("wikiChampionsGrid").innerHTML;
assert.match(page(), /updated 3 hours ago/);
assert.ok(page().includes("tier-board") && page().includes("Kai&#39;Sa: 50.0% win rate"));
assert.strictEqual(el("wikiChampCountBadge").innerText, "8 Champions");

// One lane: a table, the class filter works on it, and your record only for your own profile.
run(`var currentProfileData = { puuid: "p" }, allLoadedMatches = [1, 0, 1].map((w) => ({ championId: 86, win: !!w, position: "TOP", queue: "Ranked Solo", durationSec: 1800 })), mine = false; ownsProfile = () => mine; setWikiChampLaneFilter("Top")`);
assert.ok(page().includes("tier-table") && !page().includes(">You<"));
run("mine = true; filterAndRenderChampions()");
assert.match(page(), /<b>67%<\/b> <span>3 games<\/span>/);
run(`sortTierList("rate")`);
assert.ok(page().indexOf("Malphite") < page().indexOf("Garen") && page().indexOf("Garen") < page().indexOf("Dr. Mundo"), "highest first");
run(`sortTierList("rate")`);
assert.ok(page().indexOf("Dr. Mundo") < page().indexOf("Garen"), "again: lowest first");
run(`setWikiChampRoleFilter("fighter")`);
assert.ok(page().includes("Garen") && !page().includes("Malphite"));
assert.strictEqual(el("wikiChampCountBadge").innerText, "1 Champion");
assert.match(run(`tierChipsHtml("Garen")`), /place 2 of 3/);
assert.strictEqual(run(`tierChipsHtml("Yasuo")`), "");

// Fresh: no new question. A new patch: asked again, and the old list stays while OP.GG does not answer.
run(`setWikiChampRoleFilter("all"); TIER_LIST.askedAt = 0; filterAndRenderChampions()`);
assert.strictEqual(sent.length, 1);
run(`LOL_DATA.version = "99.1.1"; filterAndRenderChampions()`);
assert.strictEqual(sent[1], "get-tier-list:99.1.1");
run(`handleTierList({ ok: false, error: "no <net>" })`);
assert.ok(page().includes("Garen"));
run(`TIER_LIST.lanes = null; filterAndRenderChampions()`);
assert.ok(page().includes("no &lt;net&gt;") && page().includes("TRY AGAIN"));
run("retryTierList()");
assert.strictEqual(sent.length, 3);
run(`handleTierList({ ok: true, text: "class A: b" })`);
assert.match(page(), /could not read/);
console.log("tier list: ok");

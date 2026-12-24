// Your own builds in champion select: as choices next to OP.GG's, on the overlay, and imported from there (own_builds.js).
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const sent = [], toasts = [], els = {};
const el = (id) => (els[id] = els[id] || { id, innerHTML: "", style: {}, classList: { toggle() {}, add() {}, remove() {} }, querySelectorAll: () => [] });
const ctx = loadScripts(["lol_data.js", "lol_assets.js", "app.js", "current_lobby.js", "scouting.js", "build_import.js", "own_builds.js", "matchups.js", "tier_list.js", "champion_extras.js", "profile_stats.js",
  "overlay.js", "overlay_tabs.js", "overlay_settings.js", "wiki_calc_data.js", "wiki_live.js", "wiki_tooltip.js", "wiki.js", "builder_data.js", "builder_calc.js", "builder_runes.js", "builder_popular.js", "builder_compare.js", "builder.js"], { globals: {
  chrome: { webview: { postMessage: (m) => sent.push(m), addEventListener() {} } }, fetch: () => Promise.reject(new Error("offline")), setTimeout: () => 0, clearTimeout() {},
  document: { getElementById: (id) => (id === "buildImportPanel" ? el(id) : null), querySelector: () => null, querySelectorAll: () => [], addEventListener() {} },
} });
const run = (code) => vm.runInContext(code, ctx);
const get = (code) => JSON.parse(run(`JSON.stringify(${code}) || "null"`));
ctx.__toast = (t) => toasts.push(t);
run("showToast = __toast; openRunePageSelectModal = (pages, name, pick) => { globalThis.__pick = pick; }");

const RUNES = { primaryTreeId: 8200, secondaryTreeId: 8300, primary: [8214, 8226, 8210, 8237], secondary: [8304, 8347], shards: [5008, 5008, 5011] };
const NONE = { primaryTreeId: 0, secondaryTreeId: 0, primary: [0, 0, 0, 0], secondary: [0, 0], shards: [0, 0, 0] };
const saved = (o) => ({ role: "none", level: 18, stacks: false, minutes: 30, runes: RUNES, ...o });
const store = (list) => { ctx.__list = JSON.stringify(list); run("localStorage.setItem(BUILDER_SAVED_KEY, __list)"); };
store([
  saved({ id: "any1", at: 5, name: "Burst for anyone", champ: "", items: ["3089", "3020", "3135", null, null, null, null] }),
  saved({ id: "ahri1", at: 4, name: "Ahri long name that does not fit", champ: "Ahri", items: ["6655", "3020", "4645", "3089", "3135", "3157", null] }),
  saved({ id: "zed1", at: 3, name: "Zed", champ: "Zed", items: ["6692", null, null, null, null, null, null] }),
  saved({ id: "empty", at: 2, name: "Nothing in it", champ: "", items: [], runes: NONE }),
]);

run(`APP_SETTINGS = Object.assign({}, DEFAULT_SETTINGS); window._lcuPhase = "ChampSelect";
  var OPGG = { games: 90000, winRate: 0.51, pickRate: 0.1, runes: { primaryTreeId: 8100, secondaryTreeId: 8200, primary: [8112, 8139, 8140, 8106], secondary: [8210, 8237], shards: [5008, 5008, 5001], winRate: 0.5, games: 9000 },
    spells: [4, 14], starter: [1056, 2003], boots: [3020], core: [6655, 3089, 3157], situational: [3135], skillMax: ["Q", "W", "E"], skillOrder: ["Q", "W", "E", "Q", "Q", "R"], itemNames: {}, lanes: [], good: [], bad: [] };
  var pick = (champ, build = OPGG) => { resetBuildState(); Object.assign(BUILD_STATE, { champId: champ, champKey: "K" + champ, position: "mid", mode: "ranked", gameMode: { id: "SR", build: "ranked" }, loading: false, error: null, savedDays: null, build }); if (build) askBuildVariants(); };
  pick(103);`);

// The choices: OP.GG's, this champion's own, those for any champion. Never another champion's or an empty one.
assert.deepStrictEqual(get("buildChoices().map((c) => [String(c.index), c.on, !!c.own])"), [["0", true, false], ["o:ahri1", false, true], ["o:any1", false, true]]);
assert.deepStrictEqual(get(`(pick(1), buildChoices().map((c) => c.label))`), ["Popular", "Burst for anyone"]);
run("pick(103)");
assert.strictEqual(get(`overlayBuild("select").source`), "Popular on OP.GG, 90,000 games", "OP.GG's stays the usual one");
assert.strictEqual(get(`Math.max(...overlayBuildChoices().map((c) => c.id.length)) <= 12`), true, "the host cuts longer ones");

// Chosen on the overlay: its items in your order, its runes, no spells, starting items or win rates
run(`handleOverlayAction({ overlayAction: "variant", value: "o:ahri1" })`);
let b = get(`overlayBuild("select")`);
const icons = (ids) => get(`${JSON.stringify(ids)}.map(lolItemIconUrl)`);
assert.strictEqual(b.source, "Your build: Ahri long name that does not fit");
assert.deepStrictEqual(b.path.map((s) => s.icon), icons([6655, 3020, 4645, 3089, 3135]), "in your order");
assert.deepStrictEqual([b.options, b.optionsTitle], [icons([3157]), "Then"], "the sixth stands under them");
assert.deepStrictEqual([b.spells, b.start, b.status, b.skills], [[], [], "Import runes and items", ["Q", "W", "E"]]);
assert.deepStrictEqual(b.variants.map((v) => v.on), [false, true, false]);
assert.ok(b.runes.every(Boolean) && b.second.every(Boolean) && b.shards.every(Boolean), "every rune has its icon");
assert.deepStrictEqual(get(`overlayBuildPath(BUILD_STATE.build, [{ championId: 238 }, { championId: 222 }, { championId: 122 }]).title`), "", "enemy picks do not change it");
assert.deepStrictEqual(get(`[itemsForTeam([{ championId: 238 }, { championId: 222 }, { championId: 122 }]), itemsAgainstLane([{ championId: 238 }])]`), [[], null]);
assert.match(els.buildImportPanel.innerHTML, /Your build: Ahri long name/);
assert.doesNotMatch(els.buildImportPanel.innerHTML, /NaN|undefined|Win -|Only 0 games/);

// Imported from the overlay
const last = (name) => JSON.parse(sent.filter((m) => m.startsWith(name)).pop().slice(name.length));
run(`handleOverlayAction({ overlayAction: "import", value: "" })`);
let p = last("import-builder:");
assert.deepStrictEqual([p.championId, p.selectedPerkIds.length, p.spell1Id || 0], [103, 9, 0]);
assert.match(p.setTitle, /Ahri long name/);
assert.strictEqual(get(`overlayImport().status`), "Importing...");
run(`handleBuilderImport({ success: true, runesInjected: true, itemSetInjected: true })`);
assert.deepStrictEqual(get(`[overlayImport().status, overlayImport().done, ownBuildSentFor(103), ownBuildSentFor(1)]`), ["Runes and items imported", true, true, false]);

// OP.GG's answer that comes later, and another lane, leave the chosen build alone
run(`BUILD_STATE.position = "top"; fetchChampionBuild()`);
assert.strictEqual(get("BUILD_STATE.own.id"), "ahri1");
assert.deepStrictEqual(get(`[overlayBuild("select").source, overlayImport().done]`), ["Your build: Ahri long name that does not fit", true]);
run(`BUILD_STATE.build = OPGG; askBuildVariants(); keepOwnBuild()`);
assert.strictEqual(get("BUILD_STATE.build.core[1]"), 4645);
// In the game too, without buttons
assert.deepStrictEqual(get(`[overlayBuild("game").path.length, overlayBuild("game").variants, overlayBuild("game").status]`), [5, [], ""]);

// A build for any champion goes to the picked one, and back to OP.GG's
run(`chooseBuildVariant("o:any1"); importCurrentBuild(false)`);
p = last("import-builder:");
assert.deepStrictEqual([p.championId, p.itemBlocks.flatMap((x) => x.items).map(Number).sort()], [103, [3020, 3089, 3135]]);
run(`handleBuilderImport({ success: false, requiresPageSelection: true, pages: [{ id: 7 }], championName: "x" })`);
assert.strictEqual(get("overlayImport().status"), "Rune pages are full: choose one");
run("__pick(7)");
assert.strictEqual(last("import-builder:").replacePageId, 7);
run(`handleBuilderImport({ success: false, error: "League client is not running" })`);
assert.deepStrictEqual([get("overlayImport().status"), toasts.pop()], ["Import failed, press to try again", "League client is not running"]);
run(`handleOverlayAction({ overlayAction: "variant", value: "0" })`);
assert.deepStrictEqual(get("[BUILD_STATE.own, BUILD_STATE.build.core[1], overlayImport().status]"), [null, 3089, "Import runes, spells and items"]);

// Import on lock-in: a build chosen here is sent, the one sent from the Builder is not replaced by OP.GG's
run(`BUILDER.sent = null; pick(103); APP_SETTINGS.autoImportBuild = true; buildImportsItself = () => true; BUILD_STATE.locked = true;`);
sent.length = 0;
run(`chooseBuildVariant("o:ahri1")`);
assert.deepStrictEqual(sent.filter((m) => /^import-/.test(m)).map((m) => m.split(":")[0]), ["import-builder"]);
run(`handleBuilderImport({ success: true, runesInjected: true, itemSetInjected: true }); maybeAutoImport()`);
assert.strictEqual(sent.filter((m) => /^import-/.test(m)).length, 1, "once");

// Sent from the Builder without saving it: it is the one shown, by its champion or for any
run(`resetBuildState(); BUILDER.sent = null; importBuilderBuild({ ...savedBuilds()[0], name: "", items: ["3157", null, null, null, null, null, null], id: undefined });
  handleBuilderImport({ success: true, runesInjected: true, itemSetInjected: true });`);
sent.length = 0;
run(`handleMyChampSelect({ inChampSelect: true, championId: 103, assignedPosition: "middle", locked: true, gameMode: "CLASSIC", queueId: 420, mapId: 11 })`);
assert.deepStrictEqual(get(`[BUILD_STATE.own.id, overlayBuild("select").source, overlayImport().status, overlayImport().done]`), ["sent", "Your build", "Runes and items imported", true]);
assert.strictEqual(sent.filter((m) => /^import-/.test(m)).length, 0, "it is in the client already");
// OP.GG's chosen instead: your build stays a choice
run(`BUILD_STATE.build = OPGG; askBuildVariants(); BUILD_STATE.locked = false; chooseBuildVariant("0")`);
assert.deepStrictEqual(get("buildChoices().map((c) => c.label)"), ["Popular", "Your build", "Ahri long name that does not fit", "Burst for anyone"]);
// More than three of your own: the chosen one is always there
run(`chooseBuildVariant("o:any1")`);
store(["a", "b", "c", "d"].map((id) => saved({ id, at: 1, name: id, champ: "Ahri", items: ["3089"] })));
run(`chooseBuildVariant("o:d")`);
assert.deepStrictEqual(get("overlayBuildChoices().map((c) => [c.label, c.on])"), [["Popular", false], ["Your build", false], ["a", false], ["d", true]]);
// Changed in the Builder while it is chosen; deleted while it is chosen
ctx.__b = saved({ id: "d", at: 9, name: "d", champ: "Ahri", items: ["3135", null, null, null, null, null, null] });
run(`ownBuildSaved(__b)`);
assert.deepStrictEqual(get("BUILD_STATE.build.core"), [3135]);
store([]);
assert.strictEqual(get("buildChoices().filter((c) => c.on).length"), 1);

// OP.GG does not answer: your builds can be chosen all the same; without any there is only the note
run(`BUILDER.sent = null; pick(103, null); BUILD_STATE.error = "No answer"`);
assert.strictEqual(get(`overlayBuild("select")`), null);
store([saved({ id: "x", at: 1, name: "Mine", champ: "Ahri", items: ["3089"] })]);
assert.deepStrictEqual(get(`overlayBuild("select").variants.map((v) => v.label)`), ["Mine"]);
run(`renderBuildPanel()`);
assert.match(els.buildImportPanel.innerHTML, /Mine/);
run(`chooseBuildVariant("o:x")`);
assert.deepStrictEqual(get(`[overlayBuild("select").path.length, overlayBuild("select").skills]`), [1, []]);
console.log("own builds: ok");

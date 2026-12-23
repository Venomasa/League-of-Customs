// The patch history of a champion or an item (wiki_history.js).
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const sent = [];
const chrome = { webview: { postMessage: (m) => sent.push(m), addEventListener() {} } };
const c = loadScripts(["lol_data.js", "wiki_calc_data.js", "wiki_live.js", "wiki_history.js", "wiki_tooltip.js", "wiki.js"], {
  globals: { chrome, toOfficialLeaguePatch: (p) => String(p).replace(/^16\.(\d+).*/, "26.$1"), formatPatchDate: (d) => d, _patchesList: [{ patch: "26.6", url: "/notes-26-6", date: "Mar 17, 2026" }] },
});
const plain = (x) => JSON.parse(JSON.stringify(x));
const run = (code) => vm.runInContext(code, c);
run('WIKI_STATE.patch = "16.24.1"');

// Patch names
const title = (t) => plain(c.readPatchTitle(t));
assert.deepStrictEqual(title("V26.06"), { patch: "26.6", note: "" }, "as Riot writes it since 2026");
assert.deepStrictEqual(title("V25.04"), { patch: "25.04", note: "" });
assert.deepStrictEqual(title("V25.24 - December 17th Hotfix"), { patch: "25.24", note: "December 17th Hotfix" });
assert.deepStrictEqual(title("V7.13 June 30th Hotfix."), { patch: "7.13", note: "June 30th Hotfix" });
assert.deepStrictEqual(title("V3.5 (Balance update)"), { patch: "3.5", note: "Balance update" });
assert.deepStrictEqual(title("V25.S1.2"), { patch: "25.S1.2", note: "" });
assert.deepStrictEqual(title("V1.0.0.150 Added"), { patch: "1.0.0.150", note: "Added" });
assert.deepStrictEqual(title("May 15, 2009 Patch"), { patch: "", note: "May 15, 2009" });
assert.deepStrictEqual(title("Unknown Patch"), { patch: "", note: "Unknown" });
assert.ok(c.comparePatches("26.10", "26.9") > 0);
assert.strictEqual(c.comparePatches("25.05", "25.5"), 0);
assert.strictEqual(c.comparePatches("25.S1.2", "26.1"), null);

// Only the new value stands out
assert.strictEqual(c.patchChangeText("Cooldown reduced to 9 / 8 from 10 / 9."), "Cooldown reduced to <b>9 / 8</b> from 10 / 9.");
assert.strictEqual(c.patchChangeText("Now deals damage from afar."), "Now deals damage from afar.");

// The box
const line = (html, extra) => Object.assign({ html, looks: false, under: [] }, extra);
const games = [
  { patch: "26.25", note: "", version: "Current version", changes: [line("Health increased to 600 from 590.")] },
  { patch: "26.6", note: "", version: "Current version", changes: [line("Orb", { under: [line("Damage reduced to 35 from 40.")] })] },
  { patch: "26.2", note: "", version: "Current version", changes: [line("New Skin", { looks: true, under: [line("Added.")] })] },
];
for (let i = 9; i > 3; i--) games.push({ patch: "8." + i, note: "", version: "First rework", changes: [line("Change " + i)] });
c.__h = games;
run('LIVE_WIKI["history:Ahri"] = { status: "ok", patch: "16.24.1", data: null, history: __h }; patchHistoryView("history", "Ahri").name = "Ahri"');
let html = c.patchHistoryHtml("history", "Ahri");
assert.ok(html.includes("Last changed in patch <b>26.6</b>, 8 updates"), "a patch that is not live is not the last change");
assert.ok(html.includes("Not live yet") && !html.includes("Live now"));
assert.ok(!html.includes("New Skin") && html.includes("Skin changes"), "skins are off until asked for");
assert.strictEqual(html.split('class="ph-entry"').length - 1, 5);
assert.ok(html.includes("Show older (3)") && html.includes('<div class="ph-version">First rework</div>'));
assert.strictEqual(html.split("openPatchNotesOf('26.6')").length - 1, 1, "Riot's notes open where the app has them");
run('setPatchHistoryView("history", "Ahri", { all: true, looks: true })');
html = c.patchHistoryHtml("history", "Ahri");
assert.strictEqual(html.split('class="ph-entry"').length - 1, 9);
assert.ok(html.includes("New Skin"));
assert.ok(c.patchHistoryHtml("history", "Nobody").includes("Loading"));
run('LIVE_WIKI["item:1"] = { status: "failed", history: null }');
assert.ok(c.patchHistoryHtml("item", "1").includes("Try again"));
run('LIVE_WIKI["item:1"] = { status: "ok", history: [] }');
assert.ok(c.patchHistoryHtml("item", "1").includes("lists no changes"));

// An item the user only passed by can be asked for again
run('requestLiveWiki("item", "3031", "Infinity Edge"); handleLiveWikiPage({ kind: "item", id: "3031", passedBy: true, success: false }); requestLiveWiki("item", "3031", "Infinity Edge")');
assert.strictEqual(sent.filter((m) => m.startsWith("get-wiki-page:item:3031")).length, 2);
console.log("wiki history: ok");

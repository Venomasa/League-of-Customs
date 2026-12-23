// The tabs of a champion's page (tabbed() in lol_data.js, wiki.js): one is open, and what comes from other sites waits for its tab.
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const node = (key, name) => {
  const on = new Set();
  return { dataset: { [key]: `champion:${name}` }, on, firstChild: null, innerHTML: "", setAttribute() {}, classList: { toggle: (c, v) => (v ? on.add(c) : on.delete(c)) } };
};
const names = ["abilities", "stats", "play", "history"];
const panes = names.map((n) => node("pane", n)), buttons = names.map((n) => node("tab", n));
const box = {
  scrollTop: 300,
};
panes.concat(buttons).forEach((n) => (n.parentElement = box));
const sent = [];
const c = loadScripts(["lol_data.js", "wiki_calc_data.js", "wiki_live.js", "wiki_history.js", "wiki_tooltip.js", "wiki.js"], {
  elements: { wikiChampPlay: panes[2] },
  globals: { chrome: { webview: { postMessage: (m) => sent.push(m), addEventListener() {} } }, championExtrasBox: (id) => "extras of " + id, toOfficialLeaguePatch: (p) => p },
});
c.document.querySelectorAll = (s) => (s.startsWith("[data-tab") ? buttons : s.startsWith("[data-pane") ? panes : []);
const run = (code) => vm.runInContext(code, c);
const open = (list, key) => list.filter((n) => n.on.has("active")).map((n) => n.dataset[key].split(":")[1]).join();
run('WIKI_STATE.patch = "16.24.1"; WIKI_STATE.activeChampionId = "Akali"; WIKI_STATE.activeChampionName = "Akali"');

run("openTab('champion', 'abilities')");
assert.strictEqual(open(panes, "pane"), "abilities");
assert.strictEqual(open(buttons, "tab"), "abilities");
assert.strictEqual(box.scrollTop, 0, "a tab starts at its top");
assert.strictEqual(panes[2].innerHTML, "");
assert.deepStrictEqual(sent, [], "nothing is asked for before its tab opens");
run('openTab("champion", "play")');
assert.strictEqual(panes[2].innerHTML, "extras of Akali");
run('openTab("champion", "history")');
assert.ok(sent.some((m) => m.startsWith("get-wiki-page:history:Akali:16.24.1:Akali")));
assert.strictEqual(open(panes, "pane"), "history");

const made = (code) => run(`JSON.stringify(tabbed("champion", ${code}))`);
let r = JSON.parse(made('[["stats", "Stats", "s"], ["history", "History", "h"], ["skins", "Skins", ""]]'));
assert.strictEqual(r.open, "history", "the open tab stays open for the next champion");
assert.ok(!r.bar.includes("Skins") && !r.panes.includes("skins"), "an empty tab is left out");
r = JSON.parse(made('[["stats", "Stats", "s"], ["skins", "Skins", "k"]]'));
assert.strictEqual(r.open, "stats", "without that tab the first one is open");
assert.strictEqual(JSON.parse(made('[["stats", "Stats", "s"], ["history", "History", "h"]]')).open, "history", "and it is still remembered");
assert.strictEqual(JSON.parse(made('[["stats", "Stats", "s"]]')).bar, "", "one tab needs no bar");
console.log("tabs: ok");

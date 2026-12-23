// The app started without internet: the game data is asked for until it arrives, then what failed is loaded.
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const sent = [], waits = [], did = [], on = {};
const c = loadScripts(["reconnect.js"], { globals: { LOL_DATA: { version: "16.24.1" } } });
c.window.chrome = { webview: { postMessage: (m) => sent.push(m) } };
c.chrome = c.window.chrome;
c.setTimeout = (f, ms) => waits.push({ f, ms });
c.clearTimeout = () => {};
vm.runInContext("var _patchesList=[], TIER_LIST={error:'offline'};", c);
["loadPatchNotesList", "retryTierList", "checkForAppUpdate", "retryFailedProfile", "checkPeriodicBackgroundUpdates"].forEach((n) => (c[n] = (...a) => did.push([n, ...a].join(":"))));

c.noteSyncAnswer(true);
assert.deepStrictEqual(did, [], "nothing to repeat when the first answer was good");

for (let i = 0; i < 9; i++) c.noteSyncAnswer(false);
assert.deepStrictEqual(waits.map((w) => w.ms / 1000), [5, 10, 20, 40, 60, 120, 300, 300, 300], "waits grow, and never stop");
waits[0].f();
assert.deepStrictEqual(sent, ["sync-live-data:16.24.1"]);

c.noteSyncAnswer(true);
assert.deepStrictEqual(did, ["loadPatchNotesList:true", "retryTierList", "checkForAppUpdate", "retryFailedProfile"]);
c.noteSyncAnswer(true);
assert.strictEqual(did.length, 4, "only once");

did.length = 0;
vm.runInContext("_patchesList=[1]; TIER_LIST.error='';", c);
c.noteSyncAnswer(false);
c.noteSyncAnswer(true);
assert.deepStrictEqual(did, ["checkForAppUpdate", "retryFailedProfile"], "what loaded is left alone");
assert.strictEqual(waits[waits.length - 1].ms, 5000, "a new outage starts with a short wait");
console.log("reconnect: ok");

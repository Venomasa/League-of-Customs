// When an update may restart the app, and when it has to ask.
const assert = require("assert");
const { loadScripts } = require("./helpers/browser_sandbox");

function page(splashDismissed) {
  const sent = [], els = {};
  const el = (id) => (els[id] = els[id] || { style: {}, textContent: "", classList: { on: {}, toggle(c, v) { this.on[c] = v; } } });
  const ctx = loadScripts(["app_update.js"], { globals: {
    _splashDismissed: splashDismissed,
    chrome: { webview: { postMessage: (m) => sent.push(m) } },
    document: { getElementById: el },
  } });
  return { ctx, sent, el };
}
const ready = { autoUpdate: true, status: "ready", version: "v0.9.0", progress: 100 };

// On the start screen it installs by itself.
let p = page(false);
p.ctx.handleAutoUpdateMessage(ready);
assert.deepStrictEqual(p.sent, ["install-update"]);

// ...but not a second time for a version that already failed.
p = page(false);
p.ctx.handleAutoUpdateMessage({ ...ready, tried: true });
assert.deepStrictEqual(p.sent, []);
assert.strictEqual(p.el("appUpdateWidget").style.display, "flex");

// In use: only the user restarts the app, and Later keeps it quiet for this version.
p = page(true);
p.ctx.handleAutoUpdateMessage(ready);
assert.deepStrictEqual(p.sent, []);
assert.strictEqual(p.el("appUpdateWidget").classList.on["is-ready"], true);
p.el("appUpdateLater").onclick();
assert.strictEqual(p.el("appUpdateWidget").style.display, "none");
p.ctx.handleAutoUpdateMessage(ready);
assert.strictEqual(p.el("appUpdateWidget").style.display, "none");
p.ctx.checkForAppUpdate(true); // asking again shows it again
p.ctx.handleAutoUpdateMessage(ready);
assert.strictEqual(p.el("appUpdateWidget").style.display, "flex");

// Errors are only shown to someone who asked; the button never stays disabled.
p = page(true);
p.ctx.handleAutoUpdateMessage({ status: "error", error: "offline" });
assert.strictEqual(p.el("aboutUpdateStatus").textContent, "");
p.ctx.checkForAppUpdate(true);
assert.strictEqual(p.el("btnCheckUpdate").disabled, true);
p.ctx.handleAutoUpdateMessage({ status: "error", error: "offline" });
assert.ok(p.el("aboutUpdateStatus").textContent.includes("offline"));
assert.strictEqual(p.el("btnCheckUpdate").disabled, false);

// The button in Settings checks first, then restarts.
p = page(true);
p.ctx.onUpdateButton();
p.ctx.handleAutoUpdateMessage(ready);
assert.strictEqual(p.el("btnCheckUpdate").textContent, "Restart now");
p.ctx.onUpdateButton();
assert.deepStrictEqual(p.sent, ["check-auto-update", "install-update"]);
console.log("app update: ok");

// Hidden next to the clock with League closed: nobody notices, so it installs by itself.
p = page(true);
p.ctx.handleAutoUpdateMessage(ready);
p.ctx._lcuLive = true;
p.ctx.handleAppHidden(true);
assert.deepStrictEqual(p.sent, [], "League is open");
p.ctx._lcuLive = false;
p.ctx.handleAppHidden(true);
assert.deepStrictEqual(p.sent, ["install-update"]);
p = page(true);
p.ctx.handleAppHidden(true);
p.ctx.handleAutoUpdateMessage({ ...ready, tried: true });
assert.deepStrictEqual(p.sent, [], "a version that failed waits for the user");

// A copy in the folder of its source code says that there is a version, and never installs it.
p = page(false);
p.ctx.handleAutoUpdateMessage({ autoUpdate: true, status: "source", version: "v0.9.0" });
assert.deepStrictEqual(p.sent, []);
assert.strictEqual(p.el("appUpdateWidget").style.display, "none");

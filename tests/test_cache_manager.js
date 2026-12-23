// Storage settings: a switch never touches the chosen folder, and the wiki download tells the truth.
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const sent = [];
const elements = { chkCacheProfiles: { checked: true }, chkCacheImages: { checked: true } };
const c = loadScripts(["cache_manager.js"], { elements, globals: { showToast: () => {} } });
c.window.chrome = { webview: { postMessage: (m) => sent.push(m) } };
c.chrome = c.window.chrome;
const run = (code) => vm.runInContext(code, c);

run(`handleCacheConfigResult({ cacheDir: "C:\\\\Old", isDefault: false, config: { cacheProfiles: true, cacheImages: true, customCacheDir: "C:\\\\Old" } })`);
run(`handleCacheDirChanged({ path: "D:\\\\New", isDefault: false, success: true })`);
sent.length = 0;
elements.chkCacheImages.checked = false; // the user turns one off
run("saveCacheSettingsFromUI()");
const saved = sent.find((m) => m.startsWith("save-cache-config:"));
assert.ok(saved, "the switches are sent");
assert.deepStrictEqual(JSON.parse(saved.slice("save-cache-config:".length)), { cacheProfiles: true, cacheImages: false }, "only the switches, never a folder");

const lines = [];
c.setWikiDownloadUI = (running, text) => lines.push([running, text]);
run("_isOfflineWikiDownloading = true");
run(`handleWikiDownloadComplete({ success: false, error: "Riot's server did not answer.", totalChampions: 0 })`);
assert.deepStrictEqual(lines.pop(), [false, "Download failed: Riot's server did not answer."]);
run("_isOfflineWikiDownloading = true");
run(`handleWikiDownloadComplete({ success: true, error: "0 champions did not load.", totalChampions: 173, patch: "16.24.1" })`);
assert.deepStrictEqual(lines.pop(), [false, "Ready offline: 173 champions, patch 16.24.1."]);

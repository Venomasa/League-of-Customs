// Zoom and file names of the image viewer.
const assert = require("assert");
const { loadScripts } = require("./helpers/browser_sandbox");

const ctx = loadScripts(["image_zoom.js", "patches.js"]);
const plain = (v) => JSON.parse(JSON.stringify(v));

// The point under the pointer stays there.
const view = plain(ctx.zoomAtPoint({ scale: 1, x: 0, y: 0 }, 2.5, 200, -80));
assert.deepStrictEqual(view, { scale: 2.5, x: -300, y: 120 });
assert.deepStrictEqual(plain(ctx.zoomAtPoint(view, 1, 200, -80)), { scale: 1, x: 0, y: 0 });

// It cannot be dragged away, and a side that fits stays in the middle.
const fit = { w: 1000, h: 500 }, stage = { w: 1200, h: 800 };
assert.deepStrictEqual(plain(ctx.clampZoom({ scale: 2, x: 9999, y: -9999 }, fit, stage)), { scale: 2, x: 400, y: -100 });
assert.deepStrictEqual(plain(ctx.clampZoom({ scale: 1, x: 50, y: 50 }, fit, stage)), { scale: 1, x: 0, y: 0 });

// Names: the counter goes, the real type of the file stays.
assert.strictEqual(ctx.lightboxFileName("High Noon Jhin (2 / 9)", "https://x.com/splash/Jhin_1.jpg"), "High Noon Jhin.jpg");
assert.strictEqual(ctx.lightboxFileName("", "https://x.com/images/abc-1920x1080.jpg?w=800"), "abc-1920x1080.jpg");
assert.strictEqual(ctx.lightboxFileName("K/DA: All\\Out", "https://x.com/a.webp"), "KDA AllOut.webp");
assert.strictEqual(ctx.lightboxFileName("", "nonsense"), "league_artwork.png");
assert.strictEqual(ctx.lightboxFileName("", "https://x.com/f878.jpg", "Patch 26.24"), "Patch 26.24.jpg");
console.log("image viewer: ok");

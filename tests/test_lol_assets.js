// Run with: node tests/run.js
const path = require("path");
const assert = require("assert");
const m = require(path.join(__dirname, "..", "src", "js", "lol_assets.js"));

assert.ok(m.lolRankCrestUrl("GOLD").endsWith("/ranked-mini-crests/gold.png"));
assert.ok(m.lolRankCrestUrl("EMERALD").endsWith("/ranked-mini-crests/emerald.svg"), "emerald only exists as SVG");
assert.ok(m.lolRankCrestUrl("UNRANKED").endsWith("/unranked.png"));
assert.ok(m.lolRankCrestUrl("").endsWith("/unranked.png"));
assert.ok(m.lolPositionIconUrl("adc").endsWith("icon-position-bottom.png"));
assert.ok(m.lolPositionIconUrl("support").endsWith("icon-position-utility.png"));
assert.ok(m.lolPositionIconUrl("mid").endsWith("icon-position-middle.png"));
assert.strictEqual(m.lolPositionIconUrl("nonsense"), "");
assert.strictEqual(m.lolSpellById(13).id, "SummonerMana", "fallback for spells missing from LOL_DATA");
assert.ok(m.lolChampionIconUrl(103).endsWith("/champion-icons/103.png"));
console.log("lol_assets: ok");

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

// Roles from what the players did. Quest slot, Smite and support item are proof; lanes and CS settle the rest.
{
  const a = require("./helpers/browser_sandbox").loadScripts(["lol_data.js", "lol_assets.js"]);
  const p = (championId, cs, more) => ({ championId, cs, items: [], spells: [4, 14], ...more });
  // Garen, Lee Sin, Ahri, Jinx, Thresh in a mixed order
  const roles = (team) => Array.from(a.lolAssignRoles(team) || []);
  assert.deepStrictEqual(roles([p(412, 30), p(222, 210), p(86, 190), p(64, 160, { spells: [11, 4] }), p(103, 200)]), ["support", "adc", "top", "jungle", "mid"]);
  assert.strictEqual(roles([p(103, 200, { questItem: 1221 }), p(86, 190), p(64, 160, { spells: [11, 4] }), p(222, 210), p(412, 30)])[0], "top", "the quest slot beats the champion's usual lane");
  assert.strictEqual(a.lolProvenRole(p(1, 1, { questItem: 3006 })), "adc", "only bot lane keeps boots in the quest slot");
  assert.deepStrictEqual(roles([p(103, 1)]), [], "not a full team");
}
console.log("lol_assets: ok");

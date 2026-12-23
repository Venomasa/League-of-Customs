// Run with: node tests/run.js
const path = require("path");
const assert = require("assert");
const SRC = path.join(__dirname, "..", "src", "js");
const fs = require("fs");
const m = require(path.join(SRC, "build_import.js"));
// Real lol_get_champion_analysis response from OP.GG's MCP API (Ahri mid).
const raw = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "opgg_ahri_mid.json"), "utf8"));
const text = raw.result.content[0].text;
const b = m.buildFromOpgg(m.parseOpggToolText(text));
assert.strictEqual(b.runes.primaryTreeId, 8100);
assert.deepStrictEqual(b.runes.primary, [8112, 8139, 8140, 8106]);
assert.deepStrictEqual(b.runes.secondary, [8210, 8226]);
assert.strictEqual(b.runes.shards.length, 3);
assert.deepStrictEqual(b.spells, [4, 14]);
assert.deepStrictEqual(b.core, [3118, 4645, 3157]);
assert.deepStrictEqual(b.starter, [1056, 2003]);
assert.strictEqual(m.opggChampionKey({ id: "MonkeyKing" }), "MONKEY_KING");
assert.strictEqual(m.opggChampionKey({ id: "AurelionSol" }), "AURELION_SOL");
assert.strictEqual(m.opggChampionKey({ id: "KSante" }), "KSANTE");
assert.strictEqual(m.lcuToOpggPosition("utility"), "support");
assert.strictEqual(m.lcuToOpggPosition("", { lanes: ["Jungle"] }), "jungle");
// The games and win rate are those of the lane, not of the champion in every lane.
const malphite = () => ({ games: 185432, winRate: 0.51, pickRate: 0.09, runes: { games: 90, winRate: 0.5 }, lanes: [{ lane: "top", games: 147689, winRate: 0.51, pickRate: 0.07 }, { lane: "mid", games: 15116, winRate: 0.5, pickRate: 0.01 }] });
const lane = (l) => { const x = m.buildForLane(malphite(), l); return [x.games, x.winRate, x.pickRate]; };
assert.deepStrictEqual([lane("mid"), lane("support")], [[15116, 0.5, 0.01], [90, 0.5, null]]);
console.log("build_import: ok");

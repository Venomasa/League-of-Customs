// Run with: node tests/run.js
const path = require("path");
const assert = require("assert");
const SRC = path.join(__dirname, "..", "src", "js");
const m = require(path.join(SRC, "post_game.js"));
const fx = require(path.join(__dirname, "fixtures", "post_game_fixture.js"));
const me = fx.pu("Tester");
for (const [label, eog, game] of [["details+eog", fx.eogBlock(), fx.matchDetails()], ["eog only", fx.eogBlock(), null], ["details only", null, fx.matchDetails()]]) {
  const g = m.mergeGameSources(eog, game);
  assert.strictEqual(g.players.length, 10, label);
  const roles = g.players.filter((p) => p.teamId === 100).map((p) => p.role).sort().join(",");
  assert.strictEqual(roles, "adc,jungle,mid,support,top", label + " roles " + roles);
  const r = m.analyzeGame(g, me);
  assert.ok(r.me, label); assert.strictEqual(r.me.name, "Tester");
  assert.strictEqual(r.opponent.name, "MidRed", label);
  const mvp = r.players.find((p) => p.badge === "MVP"), ace = r.players.find((p) => p.badge === "ACE");
  assert.ok(mvp.win && !ace.win, label);
  assert.ok(r.players.every((p) => p.score >= 0 && p.score <= 10));
  assert.ok(["S+", "S", "A"].includes(r.grade), label + " grade " + r.grade);
}
// Bad game: same game seen from the enemy mid (6/8/4, 152 CS, 0 pinks, vision 9)
const bad = m.analyzeGame(m.mergeGameSources(null, fx.matchDetails()), fx.pu("MidRed"));
assert.ok(["C", "D", "B"].includes(bad.grade));
assert.ok(bad.tips.some((t) => t.type === "bad" && t.text.startsWith("Farm")));
assert.ok(bad.tips.some((t) => t.type === "bad" && t.text.includes("control ward")));
// Remake
const rm = m.analyzeGame({ ...m.mergeGameSources(null, fx.matchDetails()), duration: 200 }, me);
assert.ok(rm.remake);
// Role inference without labels: smite -> jungle, lower cs bottom -> support
const raw = fx.matchDetails(); raw.participants.forEach((p) => (p.timeline = {}));
const inf = m.mergeGameSources(null, raw);
assert.strictEqual(inf.players.find((p) => p.name === "JgBlue").role, "jungle");
assert.strictEqual(m.analyzeGame(inf, me).opponent, null, "no fake lane opponent when lanes are unknown");
console.log("post_game: ok");

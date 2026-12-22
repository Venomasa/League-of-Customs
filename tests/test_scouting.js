// Run with: node tests/run.js
const path = require("path");
const assert = require("assert");
const SRC = path.join(__dirname, "..", "src", "js");
const m = require(path.join(SRC, "scouting.js"));
const now = Date.now(), H = 3600e3;
// 20 games: newest first. Player A: 12 on champ 103 (Ahri), last 4 wins.
const mk = (i, c, w, tm, id) => ({ id: id ?? 1000 + i, t: now - i * H, d: 1800, q: 420, c, tm, w, k: 5, de: 2, a: 6 });
const A = [];
for (let i = 0; i < 20; i++) A.push(mk(i, i < 13 ? 103 : 84, i < 4 ? true : i % 2 === 1, 100));
A.push({ id: 1, t: now, d: 120, q: 420, c: 103, tm: 100, w: false, k: 0, de: 0, a: 0 }); // remake: ignored
A.push({ id: 2, t: now, d: 250, q: 420, c: 103, tm: 100, w: false, k: 0, de: 0, a: 0, r: true }); // marked by Riot: ignored too
const a = m.analyzeScout(A, 103, { 103: 250000 });
assert.strictEqual(a.games, 20);
assert.strictEqual(a.champGames, 13);
assert.ok(a.isOtp, "13/20 = 65% on Ahri -> OTP");
assert.deepStrictEqual(a.streak, { win: true, count: 4 });
assert.strictEqual(a.masteryPoints, 250000);
assert.ok(a.champKda > 5);
const tags = m.scoutTags(a).map((t) => t.label);
assert.deepStrictEqual(tags, ["OTP", "4W STREAK"]);
// First timer with a 5-loss streak
const B = []; for (let i = 0; i < 15; i++) B.push(mk(i, 1, i >= 5, 200, 5000 + i));
const b = m.analyzeScout(B, 103, null);
assert.ok(b.firstTime); assert.deepStrictEqual(b.streak, { win: false, count: 5 });
assert.deepStrictEqual(m.scoutTags(b).map((t) => t.label), ["FIRST TIME?", "5L STREAK"]);
// Premades: P1+P2 share 3 games on the same side; P3 shares 2 games but on opposite sides.
const g = (ids, tm) => ids.map((id, i) => ({ id, t: now - i * H, d: 1800, c: 1, tm, w: true }));
const groups = m.detectPremades(
  [["P1", "P2", "P3"], ["E1", "E2"]],
  { P1: g([1, 2, 3, 9], 100), P2: g([1, 2, 3, 8], 100), P3: [...g([1], 200), ...g([2], 200), ...g([7], 100)], E1: g([50, 51], 100), E2: g([50, 52], 100) },
);
assert.strictEqual(groups.P1, groups.P2); assert.ok(groups.P1);
assert.strictEqual(groups.P3, undefined, "opposite sides must not count");
assert.strictEqual(groups.E1, undefined, "only 1 shared game is not enough");
assert.strictEqual(m.scoutRegionFromPlatform("EUW1"), "euw");
// Same-queue comparison: 10 ARAM wins + 8 ranked losses on Ahri.
const Q = [];
for (let i = 0; i < 10; i++) Q.push({ ...mk(i, 103, true, 100, 8000 + i), q: 450 });
for (let i = 10; i < 18; i++) Q.push({ ...mk(i, 103, false, 100, 8000 + i), q: 420 });
const qr = m.analyzeScout(Q, 103, null, 420);
assert.strictEqual(qr.scope, "Ranked"); assert.strictEqual(qr.champGames, 8); assert.strictEqual(qr.champWinRate, 0);
const qa = m.analyzeScout(Q, 103, null, 450);
assert.strictEqual(qa.scope, "ARAM"); assert.strictEqual(qa.champWinRate, 1);
const qall = m.analyzeScout(Q, 103, null, 0);
assert.strictEqual(qall.scope, "All"); assert.strictEqual(qall.champGames, 18);
// Too few comparable games -> fall back to all queues
const few = m.analyzeScout(Q.slice(0, 13), 103, null, 420);
assert.strictEqual(few.scope, "All");
assert.strictEqual(m.queueGroupFor(440), "ranked"); assert.strictEqual(m.queueGroupFor(1700), null);
console.log("scouting: ok");

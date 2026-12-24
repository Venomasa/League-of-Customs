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
// Strangers at high ranks meet often: once against each other and they are not a group. Arena sides mean nothing.
{
  const solo = (ids, tm, q) => ids.map((id, i) => ({ id, t: now - i * H, d: 1800, c: 1, tm, w: true, q }));
  assert.deepStrictEqual(m.detectPremades([["A", "B"]], { A: solo([1, 2, 3], 100, 420), B: [...solo([1, 2], 100, 420), ...solo([3], 200, 420)] }), {});
  assert.deepStrictEqual(m.detectPremades([["A", "B"]], { A: solo([1, 2, 3], 100, 1740), B: solo([1, 2, 3], 100, 1740) }), {});
  // Ranked solo: two at most, and the pair with the most games together wins.
  const three = { A: solo([1, 2], 100, 420), B: solo([1, 2, 3, 4, 5], 100, 420), C: solo([3, 4, 5], 100, 420) };
  assert.deepStrictEqual(m.detectPremades([["A", "B", "C"]], three, 2), { B: 1, C: 1 });
  assert.deepStrictEqual(m.detectPremades([["A", "B", "C"]], three), { A: 1, B: 1, C: 1 });
  // The same two games, from the client for one player and from OP.GG for the other.
  const at = (id, t, d, tm) => ({ id, t: t * 60000, d, tm, q: 420 });
  const client = [at(1, 1000, 1801, 100), at(2, 1100, 1502, 200)], opgg = [at("opgg:a", 1002, 1801, 100), at("opgg:b", 1101, 1502, 200)];
  assert.deepStrictEqual(m.detectPremades([["A", "B"]], { A: client, B: opgg }), { A: 1, B: 1 });
  assert.deepStrictEqual(m.detectPremades([["A", "B"]], { A: client, B: [at("opgg:a", 1002, 1650, 100), opgg[1]] }), {}, "one game together is no duo");
}
// The page looks for groups in both teams.
{
  const vm = require("vm");
  const ctx = require("./helpers/browser_sandbox").loadScripts(["lol_data.js", "lol_assets.js", "scouting.js"]);
  ctx.__g = g([1, 2, 3], 100);
  vm.runInContext(`["A", "B", "C", "D"].forEach((p) => { SCOUT_STATE.teamOf[p] = p < "C" ? "ally" : "enemy"; SCOUT_STATE.data[p] = { games: __g }; }); recomputePremades();`, ctx);
  assert.deepStrictEqual(JSON.parse(vm.runInContext("JSON.stringify(SCOUT_STATE.premadeOf)", ctx)), { A: 1, B: 1, C: 2, D: 2 }, "both teams, never mixed");
  assert.strictEqual(vm.runInContext('premadeSize("C")', ctx), 2);
  // An answer without the players it was asked for: they can be asked for again.
  vm.runInContext('SCOUT_STATE.pending.add("X"); SCOUT_STATE.asked[7] = ["X"]; applyScoutingToCards = () => {}; handleScoutMessage({ scoutType: "players", requestId: 7, players: [] });', ctx);
  assert.strictEqual(vm.runInContext('SCOUT_STATE.pending.has("X")', ctx), false);
}
// Somebody joins the lobby: the client has no games for them at first. The page asks again by itself.
{
  const vm = require("vm");
  const ctx = require("./helpers/browser_sandbox").loadScripts(["lol_data.js", "lol_assets.js", "app.js", "current_lobby.js", "scouting.js", "build_import.js", "own_builds.js", "popular_picks.js", "matchups.js", "overlay.js", "overlay_tabs.js"]);
  const run = (code) => vm.runInContext(code, ctx);
  ctx.__g = g([1, 2, 3], 100);
  run(`
    var clock = 1e12, timers = [], sent = []; Date.now = () => clock; setTimeout = (fn, ms) => timers.push({ fn, at: clock + ms }); clearTimeout = (id) => { if (timers[id - 1]) timers[id - 1].fn = null; };
    var pass = (ms) => { clock += ms; timers.forEach((t) => { if (t.fn && t.at <= clock) { const fn = t.fn; t.fn = null; fn(); } }); };
    window.chrome = { webview: { postMessage: (m) => m.startsWith("scout-players:") && sent.push(JSON.parse(m.slice(14))) } };
    window._lcuPhase = "Lobby"; applyScoutingToCards = () => {};
    var lobby = (...ids) => requestScouting({ allies: ids.map((puuid) => ({ puuid, gameName: puuid, soloTier: "GOLD" })) });
    var answer = (p) => handleScoutMessage({ scoutType: "players", requestId: sent[sent.length - 1].requestId, players: p });
    var row = (puuid) => { const r = overlayRowFor({ puuid, gameName: puuid, soloTier: "GOLD" }); return [!!r.loading, r.games]; };
  `);
  const get = (code) => JSON.parse(run(`JSON.stringify(${code})`));
  run(`lobby("me"); answer([{ puuid: "me", games: __g }]); lobby("me", "friend")`);
  assert.deepStrictEqual(get("sent[1].puuids"), ["friend"]);
  run(`answer([{ puuid: "friend", games: [], empty: true }])`);
  assert.deepStrictEqual(get(`row("friend")`), [true, 0], "still loading, not an empty row");
  run("pass(1900)"); assert.strictEqual(run("sent.length"), 2);
  run("pass(200)"); assert.deepStrictEqual(get("sent[2].puuids"), ["friend"]);
  run("answer([])"); // too slow this time
  run("pass(4100)"); assert.strictEqual(run("sent.length"), 4);
  run(`answer([{ puuid: "friend", games: __g }])`);
  assert.deepStrictEqual(get(`row("friend")`), [false, 3]);
  run("pass(60000)"); assert.strictEqual(run("sent.length"), 4, "nothing more to ask");
  // A failed refresh keeps the games that are there.
  run(`pass(SCOUT_TTL_MS); lobby("me", "friend"); answer([{ puuid: "me", games: __g }, { puuid: "friend", error: "x" }])`);
  assert.deepStrictEqual(get(`row("friend")`), [false, 3]);
  // An account without games: says so after half a minute.
  run(`lobby("me", "new"); for (let i = 0; i < 5; i++) { if (SCOUT_STATE.pending.has("new")) answer([{ puuid: "new", games: [], empty: true }, { puuid: "friend", games: __g }]); pass(16000); }`);
  assert.deepStrictEqual(get(`(SCOUT_STATE.pending.clear(), row("new"))`), [false, 0]);
  // Nobody is asked for once the lobby is gone.
  run(`window._lcuLive = true; window._lcuPhase = "None"; sent.length = 0; pass(400000)`);
  assert.strictEqual(run("sent.length"), 0);
}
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
assert.strictEqual(m.queueGroupFor(440), "ranked"); assert.strictEqual(m.queueGroupFor(1700), "arena"); assert.strictEqual(m.queueGroupFor(2400), "mayhem"); assert.strictEqual(m.queueGroupFor(0), null);
// Roles, averages and what stands out. Smite, the role quest and the support item are certain.
{
  const assets = require("./helpers/browser_sandbox").loadScripts(["lol_data.js", "lol_assets.js"]);
  global.lolProvenRole = assets.lolProvenRole;
  global.lolChampionById = (id) => ({ 64: { lanes: ["Jungle"] }, 103: { lanes: ["Mid"] } })[id] || null;
  const g = (n, o) => Array.from({ length: n }, (_, i) => Object.assign({ id: i, c: 103, w: i % 2 === 0, k: 5, de: 7, a: 5, t: Date.now() - i * 1e6, d: 1800, q: 420, tm: 100, s: [4, 14], qi: 0, it: [], cs: 200, dm: 25800, vs: 22 }, o));
  const mid = m.analyzeScout(g(18).concat(g(2, { s: [4, 11], c: 64 })), 103, null, 420, "MIDDLE");
  assert.deepStrictEqual(mid.roles.map((r) => [r.role, r.n]), [["mid", 18], ["jungle", 2]]);
  assert.deepStrictEqual([mid.role, mid.offRole, mid.averages.games, mid.averages.cs.toFixed(1), Math.round(mid.averages.dmg)], ["mid", false, 18, "6.7", 860]);
  assert.deepStrictEqual(m.scoutStyle(mid), [], "an average player has nothing that stands out");
  const jungle = m.analyzeScout(g(20), 64, null, 420, "JUNGLE");
  assert.ok(jungle.offRole && m.scoutTags(jungle).some((t) => t.label === "OFF ROLE" && /mid \(100%\)/.test(t.title)));
  assert.strictEqual(jungle.averages, null, "no numbers from another role");
  assert.strictEqual(m.analyzeScout(g(10), 64, null, 420, "JUNGLE").offRole, false, "too few games to say so");
  const labels = (o) => m.scoutStyle(m.analyzeScout(g(12, o), 103, null, 420, "MIDDLE")).map((t) => t.label);
  assert.deepStrictEqual(labels({ cs: 270 }), ["HIGH CS"]);
  assert.deepStrictEqual(labels({ de: 11 }), ["MANY DEATHS"]);
  assert.deepStrictEqual(labels({ de: 4 }), ["FEW DEATHS"]);
  assert.strictEqual(m.analyzeScout(g(7, { cs: 400 }), 103, null, 420, "MIDDLE").averages, null, "seven games are too few");
  assert.strictEqual(m.analyzeScout(g(20, { q: 450 }), 103, null, 450, "").averages, null, "no roles in ARAM");
  assert.strictEqual(m.analyzeScout(g(20, { it: [3869] }), 103, null, 420, "UTILITY").role, "support");
  delete global.lolProvenRole; delete global.lolChampionById;
}
// Mayhem is compared with Mayhem, with both ARAMs when there is too little of it, and never with the Rift.
{
  const many = (q, n, w) => Array.from({ length: n }, (_, i) => ({ id: q * 100 + i, c: 103, w: i < w, k: 1, de: 1, a: 1, t: Date.now() - i * 1e6, d: 900, q, tm: 100 }));
  const own = m.analyzeScout(many(2400, 8, 6).concat(many(420, 20, 0), many(450, 8, 0)), 103, null, 2400);
  assert.deepStrictEqual([own.scope, own.games, own.wins, own.recent.length], ["Mayhem", 8, 6, 8]);
  const both = m.analyzeScout(many(2400, 3, 3).concat(many(420, 20, 0), many(450, 5, 1)), 103, null, 2400);
  assert.deepStrictEqual([both.scope, both.games, both.wins], ["ARAM", 8, 4]);
}
console.log("scouting: ok");

// Team randomizer (custom_match.js) and solo challenge (solo_randomizer.js).
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const elements = {
  chatInput: { value: "", addEventListener() {} },
  manualInput: { value: "", addEventListener() {} },
  stripTagsCheck: { checked: false },
};
const ctx = loadScripts(["lol_data.js", "custom_match.js", "solo_randomizer.js"], { elements });
const run = (code) => vm.runInContext(code, ctx);

// --- shuffle / secureRandom ---
for (let i = 0; i < 200; i++) {
  const r = ctx.secureRandom();
  assert.ok(r >= 0 && r < 1);
}
const list = ["a", "b", "c", "d", "e", "f", "g"];
const firsts = new Set();
for (let i = 0; i < 300; i++) {
  const s = ctx.shuffle(list);
  assert.deepStrictEqual([...s].sort(), list, "shuffle keeps every element once");
  firsts.add(s[0]);
}
assert.strictEqual(firsts.size, list.length, "every element can come first");
assert.deepStrictEqual(list, ["a", "b", "c", "d", "e", "f", "g"], "input is not changed");

// --- MMR balancing ---
const mmr = { p1: 3400, p2: 2800, p3: 2400, p4: 2000, p5: 1600, p6: 1200, p7: 800, p8: 400, p9: 100, p10: 0 };
ctx._playerRanksCache = {};
for (const [k, v] of Object.entries(mmr)) ctx._playerRanksCache[k] = { mmrScore: v };
assert.strictEqual(ctx.getPlayerMmrScore("P1#EUW"), 3400, "lookup ignores case and tag");
assert.strictEqual(ctx.getPlayerMmrScore("nobody"), null, "an unknown rank is not a number");
ctx._playerRanksCache.failed = { mmrScore: 600, soloTier: "UNRANKED", error: "Riot API 429" };
ctx._playerRanksCache.fresh = { mmrScore: 600, soloTier: "UNRANKED", flexTier: "UNRANKED" };
assert.strictEqual(ctx.getPlayerMmrScore("failed"), null, "a failed lookup is not a rank");
assert.strictEqual(ctx.getPlayerMmrScore("fresh"), null, "unranked is not Bronze");
const mixed = ctx.partitionPlayersByMmr(["p1", "p2", "nobody", "fresh"], 2);
assert.strictEqual(mixed.knownRanks, 2);
assert.strictEqual(mixed.t1AvgMmr, 3100, "unknown players count as the average of the known ones");
assert.strictEqual(mixed.t2AvgMmr, 3100);
assert.strictEqual(ctx.rankScoreLabel(1450), "Gold II");
assert.strictEqual(ctx.rankScoreLabel(0), "Iron IV");
assert.strictEqual(ctx.rankScoreLabel(2900), "Master");
const players = Object.keys(mmr);
const split = ctx.partitionPlayersByMmr(ctx.shuffle(players), 5);
assert.strictEqual(split.team1.length, 5);
assert.strictEqual(split.team2.length, 5);
assert.deepStrictEqual([...split.team1, ...split.team2].sort(), [...players].sort());
const sum = (t) => t.reduce((a, p) => a + mmr[p], 0);
// Compare with a brute-force search over every 5-player team.
const diff = Math.abs(sum(split.team1) - sum(split.team2));
let best = Infinity;
for (let mask = 0; mask < 1 << 10; mask++) {
  if (mask.toString(2).split("1").length - 1 !== 5) continue;
  const t1 = players.filter((_, i) => mask & (1 << i));
  best = Math.min(best, Math.abs(2 * sum(t1) - 14700));
}
assert.strictEqual(diff, best, "balance finds the closest possible split");

// --- roster parsing ---
run('currentMode = "manual"');
elements.manualInput.value = "Faker#KR1, Chovy\n# comment\n// note\nfaker#kr1\nShowmaker , Chovy";
let roster = ctx.parseActiveRoster();
assert.deepStrictEqual(Array.from(roster.players), ["Faker#KR1", "Chovy", "Showmaker"], "manual: dedupe ignoring case, skip comments");
elements.stripTagsCheck.checked = true;
roster = ctx.parseActiveRoster();
assert.deepStrictEqual(Array.from(roster.players), ["Faker", "Chovy", "Showmaker"], "manual: strip #tags");
elements.stripTagsCheck.checked = false;

run('currentMode = "chat"');
const joinRe = run("JOIN_REGEX"), leaveRe = run("LEAVE_REGEX");
assert.ok(joinRe.test("Alice joined the lobby"), "join line format");
assert.ok(leaveRe.test("Bob left the lobby"), "leave line format");
elements.chatInput.value = ["[12:01] Alice joined the lobby", "Bob has joined the room.", "+Carol", "alice joined the lobby", "Bob left the lobby", "random chat text"].join("\n");
roster = ctx.parseActiveRoster();
assert.deepStrictEqual(Array.from(roster.players), ["Alice", "Carol"]);
assert.strictEqual(roster.joins, 3);
assert.strictEqual(roster.leaves, 1);
run('currentMode = "manual"');

// --- solo challenge ---
const data = run("LOL_DATA");
const ids = (arr) => arr.map((x) => x.id);
run("antiRepeatEnabled = false");
for (let i = 0; i < 100; i++) {
  // Rift, mid lane
  run('soloMode = false; soloState.role = "Mid"');
  ctx.rollSoloItemsLogic(false);
  ctx.rollSoloSpellsLogic(false);
  ctx.rollSoloRunesLogic(false);
  const st = run("soloState");
  assert.strictEqual(st.items.coreItems.length, 5);
  assert.strictEqual(new Set(ids(st.items.coreItems)).size, 5, "no duplicate core items");
  assert.ok(st.items.starter && st.items.boots);
  const [s1, s2] = st.spells;
  assert.ok(s1 && s2 && s1.id !== s2.id, "two different spells");
  assert.ok(s1.id !== "SummonerSmite" && s2.id !== "SummonerSmite", "no smite off-jungle");
  const r = st.runes;
  assert.notStrictEqual(r.primaryTree.id, r.secondaryTree.id);
  assert.ok(r.primaryTree.keystones.some((k) => k.id === r.keystone.id), "keystone from primary tree");
  assert.strictEqual(r.primaryMinors.length, r.primaryTree.slots.length);
  r.primaryMinors.forEach((m, idx) => assert.ok(r.primaryTree.slots[idx].some((x) => x.id === m.id)));
  assert.strictEqual(r.secMinors.length, 2);
  const secRows = r.secMinors.map((m) => r.secondaryTree.slots.findIndex((row) => row.some((x) => x.id === m.id)));
  assert.ok(secRows[0] >= 0 && secRows[1] >= 0 && secRows[0] !== secRows[1], "secondary runes from two different rows");

  // Jungle: smite + jungle starter
  run('soloState.role = "Jungle"');
  ctx.rollSoloItemsLogic(false);
  ctx.rollSoloSpellsLogic(false);
  assert.strictEqual(run("soloState").spells[0].id, "SummonerSmite");
  assert.strictEqual(run("soloState").items.starter.role, "Jungle");

  // Support: 4 core items
  run('soloState.role = "Support"');
  ctx.rollSoloItemsLogic(false);
  assert.strictEqual(run("soloState").items.coreItems.length, 4);

  // Bot lane: the role quest moves the boots to their own slot, so six items fit
  run('soloState.role = "ADC"');
  ctx.rollSoloItemsLogic(false);
  assert.strictEqual(run("soloState").items.coreItems.length, 6);

  // ARAM: only ARAM spells and starters
  run('soloMode = true; soloState.role = "ARAM"');
  ctx.rollSoloItemsLogic(false);
  ctx.rollSoloSpellsLogic(false);
  const a = run("soloState");
  a.spells.forEach((s) => assert.ok(s.mode === "aram" || s.mode === "both", "ARAM spell " + s.id));
  assert.ok(a.items.starter.mode === "aram" || a.items.starter.mode === "both");
}

// Anti-repeat: the next spell pair avoids the previous pair whenever enough spells exist.
run('antiRepeatEnabled = true; soloMode = false; soloState.role = "Mid"');
for (let i = 0; i < 50; i++) {
  ctx.rollSoloSpellsLogic(true);
  const prev = ids(run("soloState").spells);
  ctx.rollSoloSpellsLogic(true);
  const next = ids(run("soloState").spells);
  assert.ok(!next.some((id) => prev.includes(id)), `spells repeated: ${prev} -> ${next}`);
}
assert.ok(data.items.length >= 10 && data.spells.length >= 4, "game data is loaded");
console.log("randomizer: ok");

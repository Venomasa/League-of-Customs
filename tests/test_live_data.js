// Live game data (app.js): what a new patch may and may not change, and ranks that are not known.
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const ctx = loadScripts(["lol_data.js", "lol_assets.js", "app.js", "current_lobby.js", "overlay.js"]);
const run = (code) => vm.runInContext(code, ctx);
const get = (expr) => JSON.parse(run(`JSON.stringify(${expr})`));

// --- boots: the pairs made from Boots, never their role quest upgrades ---
const boot = (name, from, into, extra) => ({ name, tags: ["Boots"], from, into, gold: { total: 1100, purchasable: true }, maps: { 11: true }, ...extra });
const items = {
  1001: boot("Boots", undefined, ["3006"]),
  3006: boot("Berserker's Greaves", ["1001"], ["3172"]),
  3047: boot("Plated Steelcaps", ["1001"], ["3174"]),
  3111: boot("Mercury's Treads", ["1001"], ["3173"]),
  3020: boot("Sorcerer's Shoes", ["1001"], ["3175"]),
  3117: boot("Mobility Boots", ["1001"], [], { gold: { total: 1000, purchasable: false } }),
  3174: boot("Armored Advance", ["3047"], []),
  3175: boot("Spellslinger's Shoes", ["3020"], []),
  223006: boot("Berserker's Greaves", ["1001"], []),
  1104: { name: "New Seedling", tags: ["Jungle"], gold: { total: 450, purchasable: true }, maps: { 11: true } },
  221055: { name: "Doran's Blade", tags: [], gold: { total: 450, purchasable: true }, maps: { 11: true } },
};
ctx.__items = items;
run("syncLiveBootsIntoPool(__items)");
assert.deepStrictEqual(get("LOL_DATA.boots.map((b) => b.id)"), [3006, 3111, 3047, 3020]);

// --- starters: no copies from other modes, and a new pet is known as a jungle item ---
const before = get("LOL_DATA.starters.length");
run("syncLiveItemsIntoPool(__items)");
assert.strictEqual(get("LOL_DATA.starters.length"), before + 1);
assert.strictEqual(get("LOL_DATA.starters.find((s) => s.id === 1104)").role, "Jungle");

// --- lanes: the played position leads, the others stay; a broken file changes nothing ---
const share = (o) => Object.assign(Object.fromEntries(Array.from({ length: 15 }, (_, i) => [9000 + i, 0.01])), o);
const stats = { TOP: share({ 31: 0.01 }), JUNGLE: share({ 31: 0.03 }), MIDDLE: share({}), BOTTOM: share({}), SUPPORT: share({}) };
ctx.__js = `x=JSON.parse('${JSON.stringify(stats)}')`;
run(`LOL_DATA.champions.find((c) => c.id === "Chogath").lanes = ["Top", "Mid"]`);
assert.strictEqual(run("applyChampionLaneStats(parseChampionLaneStats(__js))"), 1);
assert.deepStrictEqual(get(`LOL_DATA.champions.find((c) => c.id === "Chogath").lanes`), ["Jungle", "Top", "Mid"]);
assert.strictEqual(run("parseChampionLaneStats('<html>404</html>')"), null);
assert.strictEqual(run(`parseChampionLaneStats("JSON.parse('{\\"TOP\\":{}}')")`), null);

// --- every champion has Riot's ratings, and an unknown one gets none instead of made-up ones ---
assert.deepStrictEqual(get("LOL_DATA.champions.filter((c) => !getChampionTacticalRatings(c.id, c.name)).map((c) => c.id)"), []);
assert.strictEqual(run(`getChampionTacticalRatings("Nobody", "Nobody")`), null);

// --- ranked records and ranks that could not be loaded ---
assert.deepStrictEqual(get("lolRankedRecord(30, 20)"), { wins: 30, losses: 20, winRate: 60 });
assert.deepStrictEqual(get("lolRankedRecord(23, 0)"), { wins: 23, losses: null, winRate: null }, "hidden losses are not a 100% win rate");
assert.deepStrictEqual(get("lolRankedRecord(2, 0)"), { wins: 2, losses: 0, winRate: 100 });
assert.strictEqual(run("lolRankedRecord(0, 0)"), null);
const p = (o) => JSON.stringify({ gameName: "A", tagLine: "B", puuid: "", championId: 0, soloTier: "UNRANKED", ...o });
assert.ok(run(`renderPlayerCard(${p({ ranksKnown: false })}, "blue", false)`).includes("Rank not loaded"));
assert.ok(run(`renderPlayerCard(${p({ ranksKnown: true })}, "blue", false)`).includes("UNRANKED"));
const card = run(`renderPlayerCard(${p({ ranksKnown: true, soloTier: "GOLD", soloDivision: "II", soloWins: 23, soloLosses: 0 })}, "blue", false)`);
assert.ok(card.includes("23 wins") && !card.includes("100%"));
assert.strictEqual(run(`overlayRankShort(${p({ ranksKnown: false })})`), "Rank ?");
const team = [p({ soloTier: "GOLD", soloDivision: "IV", soloWins: 23, soloLosses: 0 }), p({ soloTier: "GOLD", soloDivision: "IV", soloWins: 10, soloLosses: 10 }), p({})];
assert.strictEqual(run(`calculateTeamAvgRank([${team}])`), "Avg Rank: Gold IV (2/3 ranked) • 50% WR (10W 10L)");
assert.strictEqual(run(`calculateTeamAvgRank([${p({ ranksKnown: false })}])`), "Ranks not loaded");
// A player the client was slow for keeps who he is and his rank, in the same game only.
run(`var before = { allies: [{ championId: 412, puuid: "a", ranksKnown: true, soloTier: "PLATINUM", soloDivision: "IV" }, { championId: 75, puuid: "b", ranksKnown: true, soloTier: "GOLD" }], enemies: [{ championId: 23, puuid: "c", ranksKnown: true, soloTier: "EMERALD" }] };
  var after = { allies: [{ championId: 412, puuid: "a", ranksKnown: true, soloTier: "PLATINUM" }, { championId: 75, puuid: "", ranksKnown: false, soloTier: "" }], enemies: [{ championId: 23, puuid: "c", ranksKnown: false }] };
  keepKnownPlayers(before, after);
  var other = { allies: [{ championId: 1, puuid: "" }, { championId: 2, puuid: "" }], enemies: [{ championId: 3 }] };
  keepKnownPlayers(before, other);`);
assert.deepStrictEqual(get("[after.allies[1].puuid, after.allies[1].soloTier, after.allies[1].ranksKnown, after.enemies[0].soloTier, after.enemies[0].puuid, other.allies[0].puuid]"), ["b", "GOLD", true, "EMERALD", "c", ""]);

// In game, a player whose rank did not come is looked for again, also when only the overlay is open; not for ever.
run(`var waits = [], keepSchedule = scheduleLobbyRefresh, keepActive = isLobbyPageActive; scheduleLobbyRefresh = (ms) => waits.push(ms); isLobbyPageActive = () => false; window._lcuPhase = "InProgress";
  var live = (rank, extra) => ({ status: "active", gameTime: 5, allies: [{ puuid: "a", ranksKnown: true }], enemies: [Object.assign({ puuid: "b", ranksKnown: rank }, extra)] });
  keepGameFresh(live(true)); keepGameFresh(live(false, { hiddenByGame: true })); keepGameFresh(live(false)); keepGameFresh({ status: "active", allies: [] });
  for (var i = 0; i < 12; i++) keepGameFresh(live(false));
  scheduleLobbyRefresh = keepSchedule; isLobbyPageActive = keepActive; window._lcuPhase = "None";`);
assert.deepStrictEqual(get("waits"), [5000, 4000].concat(Array(4).fill(5000), Array(4).fill(10000)));

const wiki = loadScripts(["wiki_live.js"]);
assert.strictEqual(vm.runInContext(`wikiPageName("Blade of The Ruined King")`, wiki), "Blade of the Ruined King");
assert.strictEqual(vm.runInContext(`wikiPageName("The Collector")`, wiki), "The Collector");
console.log("live data: ok");

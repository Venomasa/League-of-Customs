// The Worker's match format: the role quest slot and the full runes, from a Riot-shaped match. No network.
import assert from "node:assert";
import worker from "../cloudflare-worker/worker.js";

const env = { RIOT_API_KEY: "RGAPI-test-key", CLIENT_SECRET_TOKEN: "unit-test" };
const puuid = "p".repeat(78);
const participant = (id, over) => ({
  puuid: id, riotIdGameName: "A", riotIdTagline: "B", championId: 222, championName: "Jinx", teamId: 100, win: true,
  kills: 1, deaths: 2, assists: 3, champLevel: 18, totalMinionsKilled: 200, neutralMinionsKilled: 10, teamPosition: "BOTTOM",
  item0: 3031, item1: 0, item2: 0, item3: 0, item4: 0, item5: 0, item6: 3340, roleBoundItem: 3006, summoner1Id: 4, summoner2Id: 7,
  perks: { statPerks: { offense: 5005, flex: 5008, defense: 5011 }, styles: [
    { style: 8000, selections: [{ perk: 8008, var1: 1, var2: 2, var3: 3 }, { perk: 9111 }] },
    { style: 8100, selections: [{ perk: 8139, var1: 900 }] }] },
  ...over,
});
const match = {
  metadata: { matchId: "EUN1_1234567" },
  info: {
    gameId: 1234567, gameCreation: 1790000000000, gameDuration: 1800, queueId: 420, mapId: 11, gameMode: "CLASSIC",
    teams: [{ teamId: 100, win: true, objectives: {} }],
    participants: [participant(puuid), participant("q".repeat(78), { roleBoundItem: undefined, perks: undefined })],
  },
};
globalThis.fetch = async (url) => {
  const u = String(url);
  return new Response(JSON.stringify(u.includes("/ids?") ? ["EUN1_1234567"] : match), { status: 200, headers: { "Content-Type": "application/json" } });
};
const get = async (path) => {
  const r = await worker.fetch(new Request("https://w.test" + path, { headers: { "X-Customs-Token": "unit-test" } }), env, { waitUntil() {} });
  assert.strictEqual(r.status, 200, path);
  return r.json();
};
const runes = { styles: [8000, 8100], perks: [[8008, 1, 2, 3], [9111, 0, 0, 0], [8139, 900, 0, 0]], shards: [5005, 5008, 5011] };

const m = (await get(`/api/matches?region=eune&puuid=${puuid}&ids=EUN1_1234567`)).matches[0];
assert.strictEqual(m.questItem, 3006);
assert.deepStrictEqual(m.runes, runes);
assert.deepStrictEqual(m.participants.map((p) => p.questItem), [3006, 0]);
assert.strictEqual(m.items.length, 7, "the seven normal slots stay as they were");

const [a, b] = (await get("/api/match-detail?region=eune&matchId=EUN1_1234567")).teams[0].participants;
assert.strictEqual(a.questItem, 3006);
assert.deepStrictEqual(a.runes, runes);
assert.strictEqual(b.runes, null, "no perks, no runes");

const ids = await get(`/api/match-ids?region=eune&puuid=${puuid}`);
assert.ok(ids.questItems && ids.remakes, "tells the app that old games can be completed");

assert.ok(ids.ratings && m.participants.every((p) => typeof p.visionScore === "number" && p.cs === 210 && p.spells.length === 2), "all players can be rated");

// The timeline is cut down to what the app shows.
const riotFetchStub = globalThis.fetch;
globalThis.fetch = async () => new Response(JSON.stringify({ info: { frames: [{ timestamp: 60000, participantFrames: { 1: { totalGold: 500, xp: 10, minionsKilled: 1, championStats: {} } },
  events: [{ type: "ITEM_PURCHASED", participantId: 1, itemId: 1055, timestamp: 1000, extra: 1 }, { type: "WARD_PLACED" }, { type: "CHAMPION_KILL", timestamp: 2000, killerId: 1, victimId: 6, position: { x: 5, y: 9 }, bounty: 300, victimDamageReceived: [] }] }] } }), { status: 200 });
const tl = await get("/api/match-timeline?region=eune&matchId=EUN1_1234567");
assert.deepStrictEqual(tl.frames, [{ timestamp: 60000, participantFrames: { 1: { totalGold: 500, minionsKilled: 1, xp: 10 } }, events: [{ type: "ITEM_PURCHASED", timestamp: 1000, participantId: 1, itemId: 1055 }, { type: "CHAMPION_KILL", timestamp: 2000, killerId: 1, victimId: 6, position: { x: 5, y: 9 } }] }]);
globalThis.fetch = riotFetchStub;

// Every champion for the mastery page, without the fields nobody reads.
let masteryUrl = "";
globalThis.fetch = async (url) => {
  masteryUrl = String(url);
  return new Response(JSON.stringify([{ puuid, championId: 103, championLevel: 12, championPoints: 90000, championPointsSinceLastLevel: 2000, championPointsUntilNextLevel: 9000, lastPlayTime: 1790000000000, tokensEarned: 1, markRequiredForNextLevel: 2, summonerId: "x" }]), { status: 200 });
};
const mastery = await get(`/api/mastery?region=eune&puuid=${puuid}`);
assert.ok(!masteryUrl.includes("/top"), "the whole list is asked for");
assert.strictEqual(mastery.all, true);
assert.deepStrictEqual(Object.keys(mastery.masteries[0]).sort(), ["championId", "championLevel", "championPoints", "championPointsSinceLastLevel", "championPointsUntilNextLevel", "lastPlayTime", "markRequiredForNextLevel", "tokensEarned"]);
globalThis.fetch = riotFetchStub;

// The remake mark is Riot's, not the length; Ranked 5s is not a normal game.
assert.strictEqual(m.remake, false);
match.info.queueId = 710;
match.info.gameDuration = 93;
match.info.participants[0].gameEndedInEarlySurrender = true;
const short = (await get(`/api/matches?region=eune&puuid=${puuid}&ids=EUN1_7654321`)).matches[0];
assert.strictEqual(short.remake, true);
assert.strictEqual(short.queue, "Ranked 5s");
assert.strictEqual(short.queueId, 710);
console.log("worker matches: ok");

// A 28-minute ranked game. "me" = Ahri mid on blue (winning). Blue: top Garen, jg Lee (Smite), mid Ahri, adc Jinx, sup Thresh.
const P = [
  // name, champ, team, lane, role, k,d,a, cs, neutral, gold, dmg, taken, vision, wards, pinks, obj, spells
  ["Tester", 103, 100, "MIDDLE", "SOLO", 9, 2, 11, 230, 8, 14200, 31000, 16000, 22, 9, 2, 9000, [4, 14]],
  ["TopBlue", 86, 100, "TOP", "SOLO", 4, 5, 6, 210, 4, 11800, 19000, 30000, 14, 7, 1, 12000, [4, 12]],
  ["JgBlue", 64, 100, "JUNGLE", "NONE", 6, 3, 14, 30, 140, 12100, 15000, 28000, 30, 6, 3, 26000, [4, 11]],
  ["AdcBlue", 222, 100, "BOTTOM", "DUO_CARRY", 10, 4, 7, 250, 10, 15000, 33000, 14000, 15, 8, 1, 14000, [4, 7]],
  ["SupBlue", 412, 100, "BOTTOM", "DUO_SUPPORT", 1, 5, 22, 30, 0, 8300, 9000, 18000, 75, 30, 7, 2000, [4, 3]],
  ["TopRed", 122, 200, "TOP", "SOLO", 5, 6, 3, 190, 6, 11000, 21000, 32000, 10, 6, 0, 10000, [4, 12]],
  ["JgRed", 11, 200, "JUNGLE", "NONE", 3, 6, 5, 25, 120, 10000, 14000, 25000, 18, 5, 1, 22000, [4, 11]],
  ["MidRed", 238, 200, "MIDDLE", "SOLO", 6, 8, 4, 150, 2, 10500, 18000, 17000, 9, 5, 0, 4000, [4, 14]],
  ["AdcRed", 51, 200, "BOTTOM", "DUO_CARRY", 4, 5, 6, 220, 4, 12000, 22000, 15000, 12, 7, 0, 8000, [4, 7]],
  ["SupRed", 117, 200, "BOTTOM", "DUO_SUPPORT", 1, 5, 9, 20, 0, 7600, 8000, 14000, 50, 22, 3, 1000, [4, 3]],
];
const KS = [[8112, 8200], [8010, 8400], [8128, 8000], [8008, 8100], [8439, 8300], [8010, 8400], [8128, 8100], [8112, 8200], [8021, 8100], [8465, 8400]];
const pu = (n) => (n + "-puuid-0000000000000000000000000").slice(0, 36);
const GAME_ID = 7712345678;
function matchDetails() {
  return {
    gameId: GAME_ID, gameCreation: Date.now() - 30 * 60000, gameDuration: 28 * 60 + 14, queueId: 420, gameMode: "CLASSIC", mapId: 11,
    teams: [{ teamId: 100, win: "Win" }, { teamId: 200, win: "Fail" }],
    participantIdentities: P.map((p, i) => ({ participantId: i + 1, player: { puuid: pu(p[0]), gameName: p[0], tagLine: "EUW" } })),
    participants: P.map((p, i) => ({
      participantId: i + 1, teamId: p[2], championId: p[1], spell1Id: p[17][0], spell2Id: p[17][1],
      timeline: { lane: p[3], role: p[4] },
      stats: { win: p[2] === 100, kills: p[5], deaths: p[6], assists: p[7], totalMinionsKilled: p[8], neutralMinionsKilled: p[9], goldEarned: p[10],
        totalDamageDealtToChampions: p[11], totalDamageTaken: p[12], visionScore: p[13], wardsPlaced: p[14], visionWardsBoughtInGame: p[15],
        damageDealtToObjectives: p[16], champLevel: 15, perk0: KS[i][0], perkSubStyle: KS[i][1], item0: 3118, item1: 4645, item2: 3020, item3: 0, item4: 0, item5: 0, item6: 3340 },
    })),
  };
}
function eogBlock() {
  return {
    gameId: GAME_ID, gameLength: 28 * 60 + 14, gameMode: "CLASSIC", queueType: "RANKED_SOLO_5x5",
    teams: [100, 200].map((t) => ({ teamId: t, isWinningTeam: t === 100, isPlayerTeam: t === 100,
      players: P.filter((p) => p[2] === t).map((p) => ({ puuid: pu(p[0]), riotIdGameName: p[0], riotIdTagLine: "EUW", championId: p[1], teamId: t,
        detectedTeamPosition: { MIDDLE: "MIDDLE", TOP: "TOP", JUNGLE: "JUNGLE" }[p[3]] || (p[4] === "DUO_SUPPORT" ? "UTILITY" : "BOTTOM"),
        spell1Id: p[17][0], spell2Id: p[17][1], items: [3118, 4645, 3020, 0, 0, 0, 3340],
        stats: { CHAMPIONS_KILLED: p[5], NUM_DEATHS: p[6], ASSISTS: p[7], MINIONS_KILLED: p[8], NEUTRAL_MINIONS_KILLED: p[9], GOLD_EARNED: p[10],
          TOTAL_DAMAGE_DEALT_TO_CHAMPIONS: p[11], TOTAL_DAMAGE_TAKEN: p[12], VISION_SCORE: p[13], WARD_PLACED: p[14], VISION_WARDS_BOUGHT_IN_GAME: p[15], LEVEL: 15, PERK0: KS[P.indexOf(p)][0], PERK_SUB_STYLE: KS[P.indexOf(p)][1] } })) })),
  };
}
module.exports = { matchDetails, eogBlock, pu, GAME_ID };

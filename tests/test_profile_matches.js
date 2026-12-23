// Match history rows, filters and the scoreboard that opens under a game (profile_matches.js),
// plus the lobby cards' names and ranks (current_lobby.js).
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const sent = [];
const chrome = { webview: { postMessage: (m) => sent.push(String(m)), addEventListener() {} } };
const ctx = loadScripts(
  ["lol_data.js", "lol_assets.js", "current_lobby.js", "post_game.js", "tier_list.js", "matchups.js", "insights.js", "champion_extras.js", "replay.js", "compare.js", "profile_stats.js", "profile_overview.js", "mastery_page.js", "rank_history.js", "profile_matches.js", "match_find.js", "match_rating.js", "match_timeline.js", "match_image.js", "profile.js"],
  { globals: { chrome } },
);
const run = (code) => vm.runInContext(code, ctx);
const plain = (v) => JSON.parse(JSON.stringify(v));

const player = (championId, teamId, k, d, a, name) => ({
  gameName: name, tagLine: "EUW", championId, championName: "x", teamId, win: teamId === 100,
  kills: k, deaths: d, assists: a, totalDamageDealtToChampions: 1000 * (k + 1), goldEarned: 9000, items: [3089, 0, 0, 0, 0, 0, 3340],
});
const game = (n, extra) => Object.assign({
  gameId: "EUW1_" + (1000000 + n), createdAt: new Date(Date.UTC(2026, 11, 1, n)).toISOString(), queue: "Normal", gameType: "CLASSIC",
  durationSec: 1800, championId: 103, championName: "Ahri", championLevel: 16, position: "MID", kills: 5, deaths: 2, assists: 7, cs: 200,
  damageDealt: 20000, damageTaken: 15000, win: true, items: [3089], spell1Id: 4, spell2Id: 14, primaryRune: 8112, subRuneStyle: 8200,
  // The profile's name changed since: "Old Name" is still the owner's row.
  participants: [player(103, 100, 5, 2, 7, "Old Name"), player(64, 100, 1, 1, 1, "Friend"), player(222, 200, 2, 5, 1, "Foe <b>")],
}, extra);
ctx.__games = [game(1), game(2, { queue: "Ranked Solo" }), game(3, { championId: 64, championName: "Lee Sin", kills: 1, deaths: 1, assists: 1 })];
run(`currentProfileData = { profileType: "riot_proxy", gameName: "New Name", tagLine: "EUW", region: "euw", puuid: "me" }; allLoadedMatches = __games;`);

// Filters
assert.strictEqual(run(`resetMatchView(); filteredMatches().length`), 3);
assert.strictEqual(run(`MATCH_VIEW.queue = "SOLO"; filteredMatches().length`), run(`STATS_QUEUES.some((q) => q[0] === "SOLO")`) ? 1 : 3);
assert.strictEqual(run(`resetMatchView(); MATCH_VIEW.champ = "Lee Sin"; filteredMatches().length`), 1);
run(`resetMatchView()`);

// The owner's row is found by score, not by a name that may have changed; other players are never "me".
let players = plain(run(`matchPlayers(allLoadedMatches[0], null)`));
assert.deepStrictEqual(players.map((p) => !!p.isMe), [true, false, false]);
assert.strictEqual(players[0].level, 16, "the saved game knows its owner's level");
assert.strictEqual(players[1].level, null, "unknown, not level 1");
assert.strictEqual(players[1].cs, null, "unknown, not 0 CS");

// Client and Riot details name the champion fields differently from the saved game.
players = plain(run(`matchPlayers(allLoadedMatches[0], { teams: [{ key: "RED", isWin: false, participants: [{ gameName: "A", tagLine: "B", champId: 222, champName: "", kills: 1, deaths: 1, assists: 1, cs: 0, level: 9 }] }] })`));
assert.strictEqual(players[0].champion, "Jinx");
assert.strictEqual(players[0].teamId, 200);
assert.strictEqual(players[0].cs, 0, "a real zero stays a zero");

// While loading, missing numbers are dashes; names are escaped.
const key = "EUW1_1000001";
run(`requestMatchDetail("${key}")`);
assert.ok(sent.some((m) => m.startsWith("get-game-detail:" + key + "|")));
let html = run(`matchBodyHtml(allLoadedMatches[0])`);
assert.ok(html.includes("Loading the full scoreboard"));
assert.ok(html.includes("<td>-</td>"));
assert.ok(html.includes("Foe &lt;b&gt;") && !html.includes("Foe <b>"));

// A failed answer keeps the saved scoreboard and offers another try.
run(`handleGameDetail({ gameDetailType: "opgg", error: "timeout" })`);
assert.strictEqual(run(`MATCH_VIEW.details["${key}"].status`), "failed");
html = run(`matchBodyHtml(allLoadedMatches[0])`);
assert.ok(html.includes("Try again") && html.includes("Friend"));

// An answer only changes its own game, and one for an unknown game is ignored.
run(`requestMatchDetail("${key}"); requestMatchDetail("EUW1_1000002");`);
run(`handleGameDetail({ gameId: "${key}", teams: [{ key: "BLUE", isWin: true, towerKills: 8, participants: [{ champId: 103, kills: 5, deaths: 2, assists: 7, cs: 201 }] }] })`);
assert.strictEqual(run(`MATCH_VIEW.details["${key}"].status`), "ready");
assert.strictEqual(run(`MATCH_VIEW.details["EUW1_1000002"].status`), "loading");
assert.ok(run(`matchBodyHtml(allLoadedMatches[0])`).includes("8 towers"));
run(`handleGameDetail({ gameId: "EUW1_9", teams: [{ key: "BLUE", participants: [{ champId: 1 }] }] })`);
assert.strictEqual(run(`MATCH_VIEW.details["EUW1_9"]`), undefined);

// Arena lists everybody in one table: a share of "team" kills would mean nothing.
ctx.__arena = game(5, { queue: "Arena", gameType: "CHERRY" });
html = run(`matchBodyHtml(__arena)`);
assert.ok(html.includes("All 3 players") && !html.includes("% KP"));

// A remake is not a perfect game.
ctx.__remake = game(4, { durationSec: 200, kills: 0, deaths: 0, assists: 0 });
assert.ok(run(`matchRowHtml(__remake)`).includes("Not counted"));
assert.ok(!run(`matchRowHtml(__remake)`).includes("Perfect"));

// The role quest slot is not one of the seven normal slots: bot lane's boots are there after the quest.
assert.strictEqual(run(`matchItemsHtml([3031,0,0,0,0,0,3340], 3006)`).match(/<img/g).length, 3);
assert.ok(run(`matchItemsHtml([3031,0,0,0,0,0,3340], 3006)`).includes("Role quest slot"));
assert.strictEqual(run(`matchItemsHtml([3031,0,0,0,0,0,3340], 0)`).match(/<img/g).length, 2);

// Runes: Riot's match object and the app's own format give the same panel; numbers are filled in.
ctx.__riot = { roleBoundItem: 3006, perks: { statPerks: { offense: 5005, flex: 5008, defense: 5011 }, styles: [
  { style: 8100, selections: [{ perk: 8112, var1: 1893, var2: 0, var3: 0 }, { perk: 8143, var1: 642 }] },
  { style: 8000, selections: [{ perk: 9104, var1: 13, var2: 7 }, { perk: 9111, var1: 0, var2: 0 }] }] } };
assert.deepStrictEqual(plain(run(`matchRunes(__riot)`)), {
  styles: [8100, 8000], perks: [[8112, 1893, 0, 0], [8143, 642, 0, 0], [9104, 13, 7, 0], [9111, 0, 0, 0]], shards: [5005, 5008, 5011] });
assert.strictEqual(run(`matchRunes({ primaryRune: 8112 })`), null, "only the keystone is known");
run(`RUNE_STATS.map = { 8112: ["Total Damage Dealt: @eogvar1@"], 9104: ["Time Completed: @eogvar1@:@eogvar2@"], 9111: ["Total Health Restored: @eogvar1@"], 8347: ["--"] }`);
assert.strictEqual(run(`runeStatText([8112, 1893, 0, 0])`), "Damage Dealt: 1,893");
assert.strictEqual(run(`runeStatText([9104, 13, 7, 0])`), "Time Completed: 13:07");
assert.strictEqual(run(`runeStatText([9111, 0, 0, 0])`), "", "no number, no line");
assert.strictEqual(run(`runeStatText([8347, 1, 0, 0])`), "");

// An older Worker sends them only inside Riot's full match; the open game and its row learn from it.
run(`requestMatchDetail("${key}")`);
run(`handleGameDetail({ gameId: "${key}", teams: [{ key: "BLUE", isWin: true, participants: [{ puuid: "p1", champId: 103, kills: 5, deaths: 2, assists: 7, cs: 201 }] }],
  rawMatch: { info: { participants: [Object.assign({ puuid: "p1" }, __riot)] } } })`);
html = run(`matchBodyHtml(allLoadedMatches.find((m) => m.gameId === "${key}"))`);
assert.ok(html.includes("Role quest slot") && html.includes("Electrocute") && html.includes("Damage Dealt: 1,893"));
assert.strictEqual(run(`allLoadedMatches.find((m) => m.gameId === "${key}").questItem`), 3006);
// Riot's full match also knows the queue and whether it was a remake.
run(`handleGameDetail({ gameId: "${key}", teams: [{ key: "BLUE", isWin: true, participants: [{ puuid: "p1", champId: 103, kills: 5, deaths: 2, assists: 7, cs: 201 }] }],
  rawMatch: { info: { queueId: 710, participants: [Object.assign({ puuid: "p1", gameEndedInEarlySurrender: false }, __riot)] } } })`);
assert.strictEqual(run(`(() => { const m = allLoadedMatches.find((m) => m.gameId === "${key}"); return m.queue + m.remake; })()`), "Ranked 5sfalse");
assert.strictEqual(run(`MATCH_VIEW.details["${key}"].data.rawMatch`), undefined, "the big copy is not kept");

// A game saved by an older version is completed when it is read again, and never counted twice.
ctx.__again = Object.assign(game(2, { queue: "Ranked Solo" }), { questItem: 3047 });
assert.strictEqual(run(`mergeLoadedMatches([__again])`), 0);
assert.strictEqual(run(`allLoadedMatches.filter((m) => m.gameId === "EUW1_1000002").map((m) => m.questItem).join()`), "3047");

// Ratings: ten players, ranks 1 to 10, one MVP on the winning side and one SVP on the losing side.
ctx.__ten = {
  teams: ["BLUE", "RED"].map((side, s) => ({
    key: side, isWin: s === 0, towerKills: s ? 2 : 9, dragonKills: s ? 0 : 3,
    participants: ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"].map((position, i) => ({
      gameName: s === 0 && i === 2 ? "Owner" : `${side}${i}`, tagLine: "T", puuid: `${side}${i}`, position, champId: s === 0 && i === 2 ? 103 : 1 + i + s * 5,
      kills: s === 0 && i === 2 ? 5 : 3 + i, deaths: s === 0 && i === 2 ? 2 : 4 + s, assists: 7, cs: i === 4 ? 30 : 180 + i, gold: 9000 + i * 500,
      damageDealt: 9000 + i * 3000, damageTaken: 15000, visionScore: i === 4 ? 60 : 15, objectiveDamage: 2000 * i, items: [3006, 0, 0, 0, 0, 0, 3363],
      level: 15, spells: [4, i === 1 ? 11 : 14], questItem: i === 3 ? 3006 : 0,
    })),
  })),
};
run(`requestMatchDetail("${key}"); __ten.gameId = "${key}"; handleGameDetail(__ten);`);
ctx.__m = run(`allLoadedMatches.find((m) => m.gameId === "${key}")`);
const rated = plain(run(`(() => { const p = matchPlayers(__m, __ten); rateMatchPlayers(__m, p, __ten); return p; })()`));
assert.deepStrictEqual(rated.map((p) => p.rank).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
assert.ok(rated.every((p) => p.score >= 0 && p.score <= 10));
assert.deepStrictEqual(rated.filter((p) => p.badge).map((p) => p.badge + p.win).sort(), ["MVPtrue", "SVPfalse"]);
html = run(`matchBodyHtml(__m)`);
assert.ok(html.includes("Save as image") && html.includes(">MVP<") && html.includes(">SVP<") && html.includes("of 10") && html.includes('title="9 towers"'));
assert.ok(html.includes("mh-vs-row"), "you against the same lane");
assert.strictEqual((html.match(/class="pg-dmg mh-taken"/g) || []).length, 10, "a damage taken bar for every player");
assert.ok(!run(`rateMatchPlayers(Object.assign({}, __m, { remake: true }), matchPlayers(__m, __ten), __ten)`), "a remake is not rated");
assert.ok(!run(`rateMatchPlayers(__m, matchPlayers(__m, null))`), "nor a game without its full scoreboard");

// What a score is made of adds up to the score; the badge is explained against the next best of the same team.
rated.forEach((p) => assert.ok(Math.abs(p.parts.reduce((s, x) => s + x.got, 0) + (p.win ? 0.5 : 0) - p.score) < 1e-9));
assert.strictEqual(rated.find((p) => p.lane === "support").parts.find((x) => x.key === "cs").max, 0);
const why = plain(run(`(() => { const p = matchPlayers(__m, __ten); rateMatchPlayers(__m, p); return badgeReason(p, "SVP"); })()`));
assert.ok(why.best.badge === "SVP" && !why.next.win && why.next.score <= why.best.score);
run(`setMatchTab("score")`);
html = run(`matchBodyHtml(__m)`);
assert.ok(html.includes("mh-breakdown") && html.includes("ahead of") && !html.includes("Save as image"));

// The list rates a saved game once all ten players' numbers are saved with it, with the same score as the open game.
assert.strictEqual(run(`matchRating(__m)`), null);
ctx.__saved = { ...ctx.__m, participants: ctx.__ten.teams.flatMap((t, s) => t.participants.map((p) => ({
  ...p, teamId: s ? 200 : 100, win: t.isWin, championId: p.champId, goldEarned: p.gold, totalDamageDealtToChampions: p.damageDealt }))) };
const inList = plain(run(`matchRating(__saved)`));
assert.strictEqual(inList.score, rated.find((p) => p.isMe).score);
assert.ok(run(`matchRowRatingHtml(__saved)`).includes("pg-score"));
assert.strictEqual(run(`matchRating(Object.assign({}, __saved, { remake: true }))`), null);
assert.strictEqual(run(`matchRating(Object.assign({}, __saved, { remake: false, durationSec: 245 }))`), null, "given up after four minutes");
assert.strictEqual(plain(run(`averageRating([__saved, __m])`)).games, 1, "a game without a rating is left out of the average");

// Timeline: leads, purchases without the undone ones, skill order, objectives of both teams.
const frame = (min, mine, theirs, events) => ({ timestamp: min * 60000, events: events || [], participantFrames: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, { totalGold: i < 5 ? mine : theirs, minionsKilled: min * (i < 5 ? 7 : 6), jungleMinionsKilled: 0, xp: min * 400 }])) });
ctx.__frames = [frame(0, 500, 500), ...Array.from({ length: 11 }, (_, i) => frame(i + 1, 500 + (i + 1) * 400, 500 + (i + 1) * 350, i === 0 ? [
  { type: "ITEM_PURCHASED", participantId: 3, itemId: 1056, timestamp: 5000 }, { type: "ITEM_PURCHASED", participantId: 3, itemId: 1001, timestamp: 9000 },
  { type: "ITEM_UNDO", participantId: 3, beforeId: 1001, afterId: 0, timestamp: 12000 }, { type: "ITEM_PURCHASED", participantId: 4, itemId: 1055, timestamp: 12000 },
  { type: "SKILL_LEVEL_UP", participantId: 3, skillSlot: 2, levelUpType: "NORMAL", timestamp: 20000 }] : i === 7 ? [
  { type: "ITEM_PURCHASED", participantId: 3, itemId: 3020, timestamp: 480000 }, { type: "ELITE_MONSTER_KILL", killerId: 7, killerTeamId: 200, monsterType: "DRAGON", timestamp: 485000 },
  { type: "ELITE_MONSTER_KILL", killerId: 2, monsterType: "HORDE", timestamp: 486000 }, { type: "ELITE_MONSTER_KILL", killerId: 2, monsterType: "HORDE", timestamp: 487000 },
  { type: "BUILDING_KILL", buildingType: "INHIBITOR_BUILDING", teamId: 200, timestamp: 488000 }] : []))];
const tl = plain(run(`(() => { const p = matchPlayers(__m, __ten); rateMatchPlayers(__m, p); return matchTimelineModel(__frames, p, true); })()`));
assert.strictEqual(tl.lead[10].gold, 2500);
assert.deepStrictEqual(tl.rows.map((r) => r.label), ["5:00", "10:00", "End (11:00)"]);
assert.deepStrictEqual(tl.rows[1].x.lane, { gold: 500, cs: 10, xp: 0 });
assert.deepStrictEqual(tl.visits.map((v) => v.items), [[1056], [3020]]);
assert.deepStrictEqual(tl.skills, [2]);
assert.deepStrictEqual(tl.objectives.map((o) => [o.icon, o.mine, o.count]), [["dragon", false, 1], ["grub", true, 2], ["inhibitor", true, 1]]);
run(`MATCH_VIEW.openKey = "${key}"; setMatchTab("time")`);
assert.ok(run(`matchBodyHtml(__m)`).includes("Loading the timeline"));
run(`handleMatchTimeline({ matchTimelineType: "timeline", gameId: "${key}", frames: __frames })`);
html = run(`matchBodyHtml(__m)`);
assert.ok(html.includes("Gold lead") && html.includes("+2,500") && html.includes("Skill order") && !/NaN|undefined/.test(html));
run(`handleMatchTimeline({ matchTimelineType: "error", gameId: "${key}" })`);
assert.ok(run(`matchBodyHtml(__m)`).includes("could not be loaded"));
run(`setMatchTab("board")`);

// Rank history: a point per change, nothing for unranked, a line from two points on.
assert.strictEqual(run(`rankPoints("GOLD", 2, 47)`), 3 * 400 + 200 + 47);
assert.strictEqual(run(`rankPoints("GOLD", "II", 47)`), 3 * 400 + 200 + 47);
assert.strictEqual(run(`rankPoints("UNRANKED", 0, 0)`), null);
const seen = (lp, div) => run(`recordRankHistory({ puuid: "me", soloTier: "GOLD", soloDivision: ${div}, soloLP: ${lp}, flexTier: "UNRANKED" })`);
seen(90, 2); seen(90, 2);
assert.strictEqual(run(`rankHistoryHtml("me", "solo")`), "");
seen(10, 1);
assert.ok(run(`rankHistoryHtml("me", "solo")`).includes("+20 LP since"));
run(`recordRankHistory({ puuid: "me", ranksKnown: false, soloTier: "UNRANKED" })`);
assert.strictEqual(run(`loadRankHistory().me.solo.length`), 2);

// The image shows the same numbers, under a file name Windows accepts.
const model = plain(run(`matchImageModel(__m, __ten)`));
assert.strictEqual(model.total, 10);
assert.strictEqual(model.maxTaken, 15000);
assert.deepStrictEqual(model.teams.map((t) => t.players.length), [5, 5]);
assert.ok(/^[\w .-]+$/.test(model.fileName) && model.fileName.includes("5-2-7"), model.fileName);
assert.ok(run(`matchImageHeight(matchImageModel(__m, __ten))`) > 800);
assert.ok(run(`matchArtUrl(9)`).endsWith("/centered/FiddleSticks_0.jpg"));

// Vision for every player, in the table and the image; not where the map has no wards.
assert.ok(model.vision && model.teams.every((t) => t.players.every((p) => typeof p.vision === "number")));
run(`MATCH_VIEW.openKey = "${key}"; MATCH_VIEW.details["${key}"] = { status: "ready", data: __ten }; setMatchTab("board")`);
assert.ok(run(`matchBodyHtml(__m)`).includes('<th class="c-num">Vision</th>'));
assert.strictEqual(run(`showsVision([{ vision: 0 }, { vision: null }])`), false);

assert.strictEqual(plain(run(`matchImageUrls(matchImageModel(__m, __ten))`)).filter((u) => u && !u.startsWith("https://")).length, 0);

// Lobby: internal champion names and empty ranks from the client.
assert.strictEqual(run(`lobbyChampionName({ champion: "Kaisa", championId: 0 })`), "Kai'Sa");
assert.strictEqual(run(`lobbyChampionName({ champion: "", championId: 64 })`), "Lee Sin");
assert.strictEqual(run(`normalizeTier("NONE")`), "UNRANKED");
assert.strictEqual(run(`normalizeTier("")`), "UNRANKED");
assert.ok(!run(`renderPlayerCard({ gameName: "A", soloTier: "GOLD", soloDivision: "II", flexTier: "NONE", flexDivision: "IV" }, "ally", false)`).includes("Flex"));
assert.strictEqual(run(`calculateTeamAvgRank([{ hiddenByGame: true, soloTier: "UNRANKED" }])`), null);

console.log("profile matches: ok");

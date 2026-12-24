// ============================================================================
// League of Customs - What fits against this enemy team
// Champions to pick and items to build against the opponent on your lane, and items
// against the whole team. The numbers are OP.GG's, what a champion or an item does is
// Riot's own data. There are always several to choose from: Riot does not allow an
// app to make the decision, only to show what is known before the game.
// ============================================================================

const MIN_MATCHUP_GAMES = 100; // under this a win rate says little
const LANE_MATCHUPS = {}; // "CHAMPION|lane|OPPONENT" (or "CHAMPION|lane|") -> { list, items, boots, asked, tries }
const PICKS = { position: null, bans: [], banning: false, wanted: [] }; // champion select: your lane, what is banned, whether you still ban, what teammates want

// OP.GG's page for a champion in a lane. versus: with what is built against foeKey. Null until it is there.
function matchupPage(champKey, position, foeKey, versus) {
  if (!champKey || !position) return null;
  const start = `${champKey}|${position}|`, key = start + (versus ? foeKey : "");
  const e = (LANE_MATCHUPS[key] = LANE_MATCHUPS[key] || { asked: 0, tries: 0 });
  if (e.list) return e;
  // Every page has the win rates against all the others: any of them will do.
  const pages = Object.keys(LANE_MATCHUPS).filter((k) => k.startsWith(start)).map((k) => LANE_MATCHUPS[k]);
  const other = !versus && pages.find((x) => x.list);
  if (other) return other;
  const waiting = !versus && pages.some((x) => x.asked && Date.now() - x.asked < 20000);
  if (!foeKey || foeKey === champKey || waiting || e.tries >= 5 || Date.now() - e.asked <= 20000 || !window.chrome || !window.chrome.webview) return null;
  e.asked = Date.now();
  e.tries++;
  window.chrome.webview.postMessage("get-lane-matchups:" + JSON.stringify(Object.assign({ champion: champKey, position, opponent: foeKey }, versus ? { versus: true } : {})));
  return null;
}

function handleLaneMatchups(data) {
  const e = LANE_MATCHUPS[`${data.champion}|${data.position}|${data.versus ? data.opponent : ""}`];
  if (!e || !data.ok) return;
  Object.assign(e, { list: data.list || [], items: data.items || [], boots: data.boots || [] });
  renderBuildPanel(); // draws the overlay too
}

const championKeyOf = (id) => opggChampionKey(lolChampionById(id));
const myBuildLane = () => (BUILD_STATE.champKey && BUILD_STATE.mode === "ranked" ? BUILD_STATE.lane || BUILD_STATE.position : null);

// The page needs an opponent to ask about: any champion of that lane will do.
function anyOfLane(lane, notId) {
  const first = (c) => String((c.lanes || [])[0]).toLowerCase();
  return opggChampionKey(LOL_DATA.champions.find((c) => first(c) === lane && Number(c.key) !== Number(notId)));
}

const matchupOf = ([id, games, wins]) => ({ id, games, wins, rate: Math.round((wins / games) * 100) });

// Your champion against everybody it meets on your lane: { list, hard, easy }, null until OP.GG's page is there.
// hard and easy leave out the opponents it hardly ever meets (under 1% of the games).
function laneMatchups() {
  const lane = myBuildLane();
  const page = lane && matchupPage(BUILD_STATE.champKey, lane, anyOfLane(lane, BUILD_STATE.champId), false);
  if (!page) return null;
  const list = page.list.filter((c) => c[1] >= MIN_MATCHUP_GAMES).map(matchupOf);
  const all = page.list.reduce((n, c) => n + c[1], 0), met = list.filter((c) => c.games * 100 >= all);
  const lost = (c) => safeRate(c.games - c.wins, c.games), won = (c) => safeRate(c.wins, c.games);
  return {
    list,
    hard: met.filter((c) => c.wins * 2 < c.games).sort((a, b) => lost(b) - lost(a)),
    easy: met.filter((c) => c.wins * 2 > c.games).sort((a, b) => won(b) - won(a)),
  };
}

// The win rate of your champion against one champion.
function laneMatchup(championId, enemies) {
  const lane = myBuildLane();
  if (!lane) return null;
  const foe = (enemies || []).map((p) => championKeyOf(p.championId)).find((k) => k && k !== BUILD_STATE.champKey);
  const page = matchupPage(BUILD_STATE.champKey, lane, foe, false);
  const row = page && page.list.find((c) => c[0] === Number(championId));
  return row && row[1] >= MIN_MATCHUP_GAMES ? { games: row[1], rate: Math.round((row[2] / row[1]) * 100) } : null;
}

// ---------------------------------------------------------------------------
// Your opponent
// ---------------------------------------------------------------------------
// The lane of everybody in a team: [{ id, lane, sure }], lane null when it is not clear. In champion select the
// game does not tell the enemy's lanes, so they are worked out from where the picked champions are usually played.
function teamLanes(players) {
  const team = (players || []).map((p) => ({ championId: Number(p.championId) || 0, fixed: pgRole(p.assignedPosition || p.role), spells: p.spells || [] }));
  const picked = team.filter((p) => p.championId);
  const five = picked.concat(team.filter((p) => !p.championId)).slice(0, 5);
  while (five.length < 5) five.push({ championId: 0 });
  const guess = team.length <= 5 && picked.some((p) => !p.fixed) ? lolAssignRoles(five) : null;
  return team.map((p) => {
    const role = guess && p.championId ? guess[five.indexOf(p)] : null;
    const usual = role && ((lolChampionById(p.championId) || {}).lanes || []).some((l) => String(l).toLowerCase() === role);
    return { id: p.championId, lane: p.fixed || (usual ? role : null), sure: !!p.fixed };
  });
}

// The enemy on this lane: { id, sure } or null.
function laneOpponent(enemies, lane) {
  const there = lane ? teamLanes(enemies).filter((p) => p.id && p.lane === lane) : [];
  const foe = there.find((p) => p.sure) || there[0];
  return foe ? { id: foe.id, sure: foe.sure } : null;
}

// Your own lane in champion select, also before you pick.
const myPickLane = (me) => PICKS.position || pgRole(me && me.assignedPosition) || (BUILD_STATE.champId ? myBuildLane() : null);

// What you cannot pick any more: picked by others or banned.
const goneChampions = (data) => new Set(((data && data.allies) || []).filter((p) => !p.isMe).concat((data && data.enemies) || []).map((p) => Number(p.championId)).concat(PICKS.bans.map(Number)).filter((id) => id > 0));

const pgRole = (name) => ({ middle: "mid", bottom: "adc", bot: "adc", utility: "support" })[String(name || "").toLowerCase()] || (["top", "jungle", "mid", "adc", "support"].includes(String(name || "").toLowerCase()) ? String(name).toLowerCase() : null);

// ---------------------------------------------------------------------------
// Bans, until yours is in
// ---------------------------------------------------------------------------
// Your own games, also while the page shows somebody else's profile: { games, puuid }.
function yourGames() {
  if (typeof MY_GAMES === "undefined") return { games: [], puuid: "" };
  const p = currentProfileData;
  return isMyProfile(p) && allLoadedMatches.length >= MY_GAMES.list.length ? { games: allLoadedMatches, puuid: p.puuid } : { games: MY_GAMES.list, puuid: MY_GAMES.puuid };
}

// { lost: [{ id, games, losses }], hard: [{ id, rate }], strong: [{ id, rate }], lane } or null. lost: from your own
// games; hard: against the champion you want; strong: the best of your lane this patch, before you want one.
// Never what is banned, or what you or a teammate want to play.
function banChoices(data) {
  if (window._lcuPhase !== "ChampSelect" || !PICKS.banning || !data) return null;
  if (typeof lobbyMode === "function" && (lobbyMode(data) || {}).build !== "ranked") return null;
  const mine = Number(BUILD_STATE.champId) || 0, lane = myPickLane((data.allies || []).find((p) => p.isMe));
  const out = goneChampions(data);
  PICKS.wanted.concat(mine).forEach((id) => out.add(Number(id)));
  const open = (c) => !out.has(Number(c.id));
  requestTierList(); // what banIdeas weighs with
  const own = yourGames(), lost = banIdeas(own.games, own.puuid).list.filter(open);
  const against = mine ? laneMatchups() : null;
  const strong = !mine && lane && TIER_LIST.lanes ? TIER_LIST.lanes[lane].filter(open) : [];
  return { lost, hard: against ? against.hard.filter(open) : [], strong, lane };
}

// ---------------------------------------------------------------------------
// Picks against them, until you lock in
// ---------------------------------------------------------------------------
// The lowest win rate the games still allow (90%): 60% of 100 games counts less than 56% of 5,000.
function safeRate(wins, games) {
  const z = 1.645, p = wins / games;
  return (p + (z * z) / (2 * games) - z * Math.sqrt((p * (1 - p)) / games + (z * z) / (4 * games * games))) / (1 + (z * z) / games);
}

// Champions you know: played lately or with a lot of mastery.
function championsYouPlay(me) {
  const scout = me && typeof SCOUT_STATE !== "undefined" ? SCOUT_STATE.data[me.puuid] : null;
  const count = {};
  ((scout && scout.games) || []).forEach((g) => (count[g.c] = (count[g.c] || 0) + 1));
  const mastery = (scout && scout.mastery) || {};
  return new Set(Object.keys(count).filter((id) => count[id] >= 3).concat(Object.keys(mastery).filter((id) => Number(mastery[id]) >= 50000)).map(Number));
}

// { foe, sure, lane, picks: [{ id, rate, games, yours }] } with yours first, or null.
function counterPicks(data) {
  if (typeof window === "undefined" || window._lcuPhase !== "ChampSelect" || !data || BUILD_STATE.locked) return null;
  if (typeof lobbyMode === "function" && (lobbyMode(data) || {}).build !== "ranked") return null;
  const allies = data.allies || [], enemies = data.enemies || [];
  const me = allies.find((p) => p.isMe);
  const lane = myPickLane(me);
  const foe = lane && laneOpponent(enemies, lane);
  if (!foe) return null;
  const foeKey = championKeyOf(foe.id);
  const page = matchupPage(foeKey, lane, anyOfLane(lane, foe.id), false);
  if (!page) return null;
  const gone = goneChampions(data);
  const yours = championsYouPlay(me);
  const good = page.list
    .filter((c) => c[1] >= MIN_MATCHUP_GAMES && !gone.has(c[0]) && c[2] * 2 < c[1])
    .map((c) => ({ id: c[0], games: c[1], rate: Math.round((1 - c[2] / c[1]) * 100), low: safeRate(c[1] - c[2], c[1]), yours: yours.has(c[0]) }))
    .sort((a, b) => b.low - a.low);
  const mine = good.filter((c) => c.yours).slice(0, 3);
  const others = good.filter((c) => !mine.includes(c)).slice(0, 7 - mine.length);
  const byRate = (a, b) => b.rate - a.rate;
  const picks = mine.sort(byRate).concat(others.sort(byRate));
  return picks.length ? { foe: foe.id, sure: foe.sure, lane, picks } : null;
}

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------
// Finished items and boots only. Mejai's is left out by that too: it is bought in games already won.
function isFinishedItem(id) {
  return [LOL_DATA.items, LOL_DATA.boots].some((pool) => (pool || []).some((i) => Number(i.id) === Number(id)));
}

// What your champion's players finished against this opponent: { foe, items: [{ id, games, rate }] } or null.
// They are those of the usual build in your lane: with another build chosen (AP Malphite) they say nothing.
function itemsAgainstLane(enemies) {
  if (BUILD_STATE.variant || BUILD_STATE.own) return null;
  const lane = myBuildLane();
  const foe = lane && laneOpponent(enemies, lane);
  const page = foe && matchupPage(BUILD_STATE.champKey, lane, championKeyOf(foe.id), true);
  if (!page) return null;
  const best = (list, max) => list.filter((x) => x[1] >= MIN_MATCHUP_GAMES && isFinishedItem(x[0])).sort((a, b) => b[1] - a[1]).slice(0, max).map((x) => ({ id: x[0], games: x[1], rate: Math.round((x[2] / x[1]) * 100) }));
  const items = best(page.boots || [], 2).concat(best(page.items || [], 5));
  return items.length ? { foe: foe.id, sure: foe.sure, items } : null;
}

const ITEM_FACTS = { map: null, asked: 0 };

// { armor, mr, wounds, pen } of every item, from Riot's item list.
function itemFacts() {
  if (!ITEM_FACTS.map && Date.now() - ITEM_FACTS.asked > 30000 && typeof fetch === "function") {
    ITEM_FACTS.asked = Date.now();
    fetch(`${DDRAGON_CDN}/${lolDdragonVersion()}/data/en_US/item.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => {
        ITEM_FACTS.map = readItemFacts(d.data);
        renderBuildPanel();
      })
      .catch(() => {}); // asked again with a later change
  }
  return ITEM_FACTS.map;
}

function readItemFacts(items) {
  const map = {};
  Object.keys(items || {}).forEach((id) => {
    const stats = items[id].stats || {}, text = String(items[id].description || "").replace(/<[^>]+>/g, "");
    map[id] = {
      armor: stats.FlatArmorMod > 0, mr: stats.FlatSpellBlockMod > 0, wounds: /\bWounds\b/.test(text), pen: /% (Armor|Magic) Penetration/.test(text),
      ap: stats.FlatMagicDamageMod > 0, ad: stats.FlatPhysicalDamageMod > 0, hp: stats.FlatHPPoolMod > 0,
      crit: stats.FlatCritChanceMod > 0, as: stats.PercentAttackSpeedMod > 0, leth: /\bLethality\b/.test(text),
    };
  });
  return map;
}

const CHAMPION_FACTS = {}; // champion key -> { type: "p" | "m" | "x", heals, tank }, null while loading

function readChampionFacts(d) {
  const texts = [d.passive && d.passive.description].concat((d.spells || []).map((s) => s.dynamicDescription || s.description)).map((t) => String(t || ""));
  return {
    type: { kPhysical: "p", kMagic: "m", kMixed: "x" }[d.tacticalInfo && d.tacticalInfo.damageType] || "x",
    heals: texts.filter((t) => /<healing>|<lifeSteal>|<spellVamp>|omnivamp|\bheal(s|ing)? /i.test(t)).length, // abilities that heal
    tank: !!d.playstyleInfo && d.playstyleInfo.durability >= 3,
  };
}

// Riot's own description of a champion, from the client's data.
function championFacts(key) {
  if (CHAMPION_FACTS[key] !== undefined) return CHAMPION_FACTS[key];
  if (typeof fetch !== "function") return null;
  CHAMPION_FACTS[key] = null;
  fetch(`${CDRAGON_PLUGINS}/rcp-be-lol-game-data/global/default/v1/champions/${key}.json`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((d) => {
      CHAMPION_FACTS[key] = readChampionFacts(d);
      renderBuildPanel();
    })
    .catch(() => delete CHAMPION_FACTS[key]); // ask again with the next change
  return null;
}

const isBootsItem = (id) => ((typeof LOL_DATA !== "undefined" && LOL_DATA.boots) || []).some((i) => Number(i.id) === Number(id));
const KEYSTONES_TANK = [8437, 8439, 8465]; // Grasp of the Undying, Aftershock, Guardian
const KEYSTONES_MAGE = [8229, 8214]; // Arcane Comet, Summon Aery: on a champion Riot calls physical, an AP build

// How one enemy plays: Riot's label for the champion, corrected by the keystone the loading screen shows. Grasp on
// Malphite is a tank, Comet on Varus an AP build. Never by what he buys in the game: that is live information,
// which Riot does not allow an overlay to use.
// { type: "p" | "m" | "x", tank }
function enemyPlay(p, f) {
  if (!f) return null;
  const keystone = Number((p.runes || [])[0]) || 0;
  if (KEYSTONES_TANK.includes(keystone)) return { type: f.type, tank: true };
  if (KEYSTONES_MAGE.includes(keystone) && f.type === "p") return { type: "m", tank: f.tank };
  return { type: f.type, tank: f.tank };
}

// What the enemy team is made of, once three champions are known: [{ need, note, why }].
function teamNeeds(enemies) {
  const team = (enemies || []).filter((p) => Number(p.championId) > 0).map((p) => {
    const f = championFacts(Number(p.championId)), play = enemyPlay(p, f);
    return { name: lolChampionName(p.championId), f: f && Object.assign({}, f, { type: play.type, tank: play.tank }) };
  });
  if (team.length < 3 || team.some((c) => !c.f)) return [];
  const names = (list) => list.map((c) => c.name).join(", ");
  const healers = team.filter((c) => c.f.heals >= 2), tanks = team.filter((c) => c.f.tank);
  const physical = team.filter((c) => c.f.type === "p"), magic = team.filter((c) => c.f.type === "m");
  const needs = [];
  if (healers.reduce((n, c) => n + c.f.heals, 0) >= 3) needs.push({ need: "wounds", note: "healing", why: `Reduces the healing of ${names(healers)}` });
  if (tanks.length >= 2) needs.push({ need: "pen", note: "tanks", why: `Percent penetration against ${names(tanks)}` });
  if (physical.length >= 3) needs.push({ need: "armor", note: "physical", why: `Armor: ${physical.length} of them deal mostly physical damage` });
  if (magic.length >= 3) needs.push({ need: "mr", note: "magic", why: `Magic resist: ${magic.length} of them deal mostly magic damage` });
  return needs;
}

// Of the items your champion's players build, those that answer the enemy team: [{ id, need, note, why }].
function itemsForTeam(enemies) {
  const b = BUILD_STATE.build;
  const needs = b && !BUILD_STATE.own && BUILD_STATE.mode ? teamNeeds(enemies) : [];
  const facts = needs.length ? itemFacts() : null;
  if (!facts) return [];
  // The page about your lane opponent has the items of the usual build there. An item few of them build is no advice:
  // it needs at least a fifth of the games of the most built one.
  const lane = BUILD_STATE.variant ? null : myBuildLane(), foe = lane && laneOpponent(enemies, lane);
  const page = foe && LANE_MATCHUPS[`${BUILD_STATE.champKey}|${lane}|${championKeyOf(foe.id)}`];
  const common = (list) => {
    const most = Math.max(0, ...list.map((x) => x[1]));
    return list.filter((x) => x[1] >= 30 && x[1] * 5 >= most).sort((x, y) => y[1] - x[1]).map((x) => x[0]);
  };
  const built = page && page.list ? common(page.boots).concat(common(page.items)) : [];
  // Those of the build in use first, so they go with it: Varus is built four ways against the same opponent.
  const pool = Array.from(new Set((b.core || []).concat(b.situational || [], built))).filter(isFinishedItem);
  const out = [];
  for (let round = 0; round < 3; round++) {
    needs.forEach((n) => {
      const id = pool.find((x) => (facts[x] || {})[n.need] && !out.some((o) => o.id === x));
      if (id && out.length < 4) out.push({ id, need: n.need, note: n.note, why: n.why });
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Current Lobby
// ---------------------------------------------------------------------------
function counterPicksHtml(data) {
  const c = counterPicks(data);
  if (!c) return "";
  const foe = escapeHtml(lolChampionName(c.foe));
  return `
    <div class="mu-box">
      <div class="bi-label">Picks against ${foe} <span class="bi-sub">${c.sure ? "" : `${foe} is probably your ${POSITION_LABELS[c.lane]} opponent, going by where champions are usually played. `}Win rate on OP.GG</span></div>
      <div class="mu-list">${c.picks.map((p) => `
        <div class="mu-one${p.yours ? " yours" : ""}" title="${escapeHtml(lolChampionName(p.id))} against ${foe}: ${p.games.toLocaleString("en-US")} games${p.yours ? ". You play this champion" : ""}">
          <img src="${lolChampionIconUrl(p.id)}" alt="${escapeHtml(lolChampionName(p.id))}"><b>${p.rate}%</b><small>${p.yours ? "you play it" : `${matchupGames(p.games)} games`}</small>
        </div>`).join("")}</div>
    </div>`;
}

const matchupGames = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + "k" : String(n));

function itemAdviceHtml(enemies) {
  const lane = itemsAgainstLane(enemies), team = itemsForTeam(enemies);
  if (!lane && !team.length) return "";
  const img = (id, title) => `<img src="${lolItemIconUrl(id)}" alt="${escapeHtml(lolItemName(id))}" data-item-tip="${id}" title="${escapeHtml(title)}">`;
  const foe = lane ? escapeHtml(lolChampionName(lane.foe)) : "";
  return `<div class="mu-pair">
    ${lane ? `<div class="mu-box"><div class="bi-label">Built against ${foe} <span class="bi-sub">${lane.sure ? "" : "Probably your opponent. "}Win rate of the games it was finished in</span></div>
      <div class="mu-list">${lane.items.map((i) => `<div class="mu-one">${img(i.id, `${lolItemName(i.id)}: ${i.games.toLocaleString("en-US")} games`)}<b>${i.rate}%</b><small>${matchupGames(i.games)} games</small></div>`).join("")}</div></div>` : ""}
    ${team.length ? `<div class="mu-box"><div class="bi-label">Fits against their team <span class="bi-sub">Out of the items built on your champion</span></div>
      <div class="mu-list">${team.map((i) => `<div class="mu-one">${img(i.id, `${lolItemName(i.id)}. ${i.why}`)}<b class="mu-note">${i.note}</b></div>`).join("")}</div></div>` : ""}
  </div>`;
}

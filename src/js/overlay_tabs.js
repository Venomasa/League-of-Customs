// ============================================================================
// League of Customs - The tabs of the overlay
//   Lobby            the party (or both teams of a custom game), your champions, tier list
//   Champion select  build, matchups, how your pick does with your team, tier list
//   In game          both teams, build, matchups
// The win rates of champions are OP.GG's. Two of them together need 100 games.
// ============================================================================

const OVERLAY_TABS = {
  lobby: [["party", "Party"], ["other", "Red team"], ["champions", "Champions"], ["tiers", "Tier list"]],
  select: [["build", "Build"], ["matchups", "Matchups"], ["team", "Team"], ["tiers", "Tier list"]],
  game: [["teams", "Teams"], ["build", "Build"], ["matchups", "Matchups"]],
};
const OVERLAY_TAB = { view: "", id: "", lane: null }; // open now ("": the first one); the lane chosen in the tier list
const OVERLAY_TIER_ROWS = 20; // the whole top of the lane, not only the first dozen
const OVERLAY_CHAMPION_ROWS = 8;
const OVERLAY_MATCHUP_ROWS = 5;
const OVERLAY_TIER_COLORS = ["#ff8a65", "#f0c75e", "#7fd6a3", "#7cc4ea", "#a9b3bf", "#8a929c"]; // as in the Wiki

// Every place starts with its first tab.
function overlayTabsFor(view) {
  if (OVERLAY_TAB.view !== view) Object.assign(OVERLAY_TAB, { view, id: "", lane: null });
}

// offered: { tab: whether there is something in it }. One tab alone needs no bar.
function overlayTabBar(view, open, offered, labels = {}) {
  const there = OVERLAY_TABS[view].filter(([t]) => offered[t]);
  const id = offered[open] ? open : (there[0] || [""])[0];
  return { id, tabs: there.length > 1 ? there.map(([t, label]) => ({ id: t, label: labels[t] || label, on: t === id })) : [] };
}

function overlayMatchupGroups(b) {
  const lane = b.lane;
  return [
    { title: lane ? `Your lane against ${lane.name}, ${lane.games}` : "", list: lane ? [{ icon: lane.foe, rate: lane.rate }] : [] },
    { title: "Your win rate in lane against their picks", list: b.picks }, // a pick usually played in another lane has no numbers here
    { title: b.versusTitle, list: b.versus },
    { title: "Fits against their team", list: b.fits },
    { title: "Good against", list: b.good, tone: "good" }, // these two while there is no list (overlayMatchupLists)
    { title: "Hard against", list: b.bad, tone: "bad" },
  ].filter((g) => (g.list || []).length);
}

// Your champion against their picks, the one on your lane first, then who is hardest and who is easiest for it.
// null where OP.GG has no such numbers, or not yet.
function overlayMatchupLists(enemies) {
  const all = laneMatchups();
  if (!all) return null;
  const foe = laneOpponent(enemies, myBuildLane()), name = lolChampionName(BUILD_STATE.champId);
  const there = (enemies || []).map((p) => lolBaseChampionId(p.championId)).filter((id) => id > 0);
  const picks = there.map((id) => all.list.find((c) => c.id === id)).filter(Boolean);
  if (foe) picks.sort((a, b) => (b.id === foe.id) - (a.id === foe.id));
  return [
    overlayMatchupList(foe && picks.length && picks[0].id === foe.id ? "Their picks, your lane first" : "Their picks", picks),
    overlayMatchupList(`Hardest for ${name}`, all.hard.slice(0, OVERLAY_MATCHUP_ROWS), there),
    overlayMatchupList(`Easiest for ${name}`, all.easy.slice(0, OVERLAY_MATCHUP_ROWS), there),
  ].filter((l) => l.rows.length);
}

// list: [{ id, rate, games }]. there: champions to frame.
function overlayMatchupList(title, list, there = []) {
  return { title, head: ["Win", "Games"], rows: list.map((c) => ({ icon: lolChampionIconUrl(c.id), name: lolChampionName(c.id), rate: c.rate, cells: [`${c.rate}%`, matchupGames(c.games)], here: there.includes(c.id) })) };
}

// The Matchups tab: the lists in place of the small groups they say more than.
function overlayMatchupTab(groups, lists) {
  if (!lists || !lists.length) return { groups };
  const more = ["Good against", "Hard against", "Your win rate in lane against their picks"];
  return { groups: groups.filter((g) => !more.includes(g.title)), lists };
}

const withoutMatchups = (build) => Object.assign({}, build, { good: [], bad: [], picks: [], versus: [], fits: [], lane: null });

// The three functions below split the whole model of a place and keep the open tab.
// parts: { ranked: played on lanes with OP.GG's numbers, combos, tiers, champions: () => ({ groups, lists, lanes, note }),
//          matchups: () => lists or null }
function overlaySelectTab(model, open, parts) {
  const show = (part) => overlayShows("select", part);
  const groups = overlayMatchupGroups(model.build || {});
  const { id, tabs } = overlayTabBar("select", open, {
    build: true,
    matchups: (show("matchups") || show("versus")) && (parts.ranked || groups.length > 0),
    team: (parts.ranked && show("combos")) || show("players") || show("damage"),
    tiers: parts.ranked && show("tiers"),
  });
  const out = { view: "select", title: model.title, allies: [], enemies: [], build: null, note: "", tabs };
  if (id === "build") {
    return Object.assign(out, { build: model.build && withoutMatchups(model.build), note: model.note, bans: model.bans || [], suggestTitle: model.suggestTitle, suggest: model.suggest });
  }
  if (id === "matchups") {
    const tab = overlayMatchupTab(groups, parts.ranked && show("matchups") ? parts.matchups() : null);
    return Object.assign(out, tab, { note: tab.groups.length || tab.lists ? "" : model.build ? "No matchup numbers for this pick yet" : model.note || "Pick a champion to see its matchups" });
  }
  if (id === "tiers") return Object.assign(out, parts.tiers());
  if (parts.ranked && show("combos")) Object.assign(out, parts.combos());
  ["allyTitle", "enemyTitle", "allies", "enemies", "allyDamage", "enemyDamage", "details"].forEach((k) => (out[k] = model[k]));
  if (!out.note && !(out.groups || []).length && !(out.lists || []).length && !out.allyDamage && !out.enemyDamage && !out.allies.length) out.note = "Nobody on your team has picked yet";
  return out;
}

function overlayGameTab(model, open, ranked, matchups = () => null) {
  const show = (part) => overlayShows("game", part);
  const b = model.build, groups = overlayMatchupGroups(b || {});
  const teams = [model.allies, model.enemies].filter((t) => t.length).length;
  const filled = (...keys) => !!b && keys.some((k) => (b[k] || []).length);
  const { id, tabs } = overlayTabBar("game", open, {
    teams: teams > 0 || !!model.allyDamage || !!model.enemyDamage,
    build: filled("start", "core", "options", "skills", "order"),
    matchups: groups.length > 0 || (!!b && ranked && ["lane", "versus", "matchups"].some(show)),
  });
  // teams: how many stand side by side, so every tab is as wide. strip: what stays once the game has loaded.
  const out = { view: "game", title: model.title, playing: model.playing, small: model.small, teams, tabs, allies: [], enemies: [], build: null };
  if (filled("core", "options", "skills", "order")) out.strip = { core: b.core, boots: b.boots, path: b.path || [], pathTitle: b.pathTitle || "", options: b.options, optionsTitle: b.optionsTitle || "", skills: b.skills, order: b.order };
  if (id === "build") return Object.assign(out, { build: withoutMatchups(b) });
  if (id === "matchups") {
    const tab = overlayMatchupTab(groups, ranked && show("matchups") ? matchups() : null);
    return Object.assign(out, tab, { note: tab.groups.length || tab.lists ? "" : "No matchup numbers for this game yet" });
  }
  return Object.assign({}, model, out, { allies: model.allies, enemies: model.enemies });
}

function overlayLobbyTab(model, open, parts) {
  const show = (part) => overlayShows("lobby", part);
  const mine = (list) => list.some((r) => r.isMe);
  const custom = model.enemies.length > 0;
  const { id, tabs } = overlayTabBar("lobby", open || (mine(model.enemies) ? "other" : "party"), {
    party: model.allies.length > 0,
    other: custom,
    champions: show("champions") && (mine(model.allies) || mine(model.enemies)),
    tiers: parts.ranked && show("tiers") && (custom || model.allies.length > 0),
  }, custom ? { party: "Blue team" } : {});
  const out = { view: "lobby", title: model.title, allyTitle: model.allyTitle, enemyTitle: model.enemyTitle, allies: [], enemies: [], build: null, tabs };
  if (id === "tiers") return Object.assign(out, parts.tiers());
  if (id === "champions") return Object.assign(out, parts.champions());
  return Object.assign(out, id === "other" ? { enemies: model.enemies } : { allies: model.allies });
}

// ---------------------------------------------------------------------------
// Your champions
// ---------------------------------------------------------------------------
function overlayChampionRow(c, tier) {
  // A win rate only gets a color from five games on, like everywhere on the overlay.
  const rate = Math.round((c.wins / c.games) * 100);
  return { icon: lolChampionIconUrl(c.id), name: lolChampionName(c.id), badge: tier >= 0 ? TIER_NAMES[tier] : "", color: OVERLAY_TIER_COLORS[tier], rate: c.games >= 5 && (rate >= 55 || rate <= 45) ? rate : 50, cells: [`${rate}%`, c.kda.toFixed(1), String(c.games)] };
}

// OP.GG's tier on the lane a champion is played on most, -1 when there is none.
function overlayUsualTier(id) {
  const all = Object.values(TIER_LIST.lanes || {}).map((lane) => lane.find((c) => c.id === id)).filter(Boolean);
  return all.length ? all.sort((a, b) => b.games - a.games)[0].tier : -1;
}

function overlayChampions(me, ranked) {
  const scout = me && SCOUT_STATE.data[me.puuid];
  if (!scout) return { note: me && isScoutLoading(me.puuid) ? "Loading recent games..." : "No recent games found" };
  const a = analyzeScout(scout.games, 0, scout.mastery, SCOUT_STATE.queueId);
  if (!a.games) return { note: "No recent games found" };
  if (ranked) requestTierList();
  const by = {};
  a.recent.forEach((g) => {
    const c = (by[g.c] = by[g.c] || { id: Number(g.c), games: 0, wins: 0, k: 0, d: 0 });
    c.games++;
    if (g.w) c.wins++;
    c.k += Number(g.k || 0) + Number(g.a || 0);
    c.d += Number(g.de || 0);
  });
  const list = Object.values(by).sort((x, y) => y.games - x.games || y.wins - x.wins).slice(0, OVERLAY_CHAMPION_ROWS);
  const rows = list.map((c) => overlayChampionRow(Object.assign(c, { kda: c.k / Math.max(1, c.d) }), ranked ? overlayUsualTier(c.id) : -1));
  return { lists: [{ title: `Last ${a.games} ${a.games === 1 ? "game" : "games"}`, head: ["Win", "KDA", "Games"], rows }], note: rows.some((r) => r.badge) ? "Tiers by OP.GG, on the usual lane" : "" };
}

// ---------------------------------------------------------------------------
// Combos
// ---------------------------------------------------------------------------
// A few hundred games together say little about 52%: only a clear win rate gets a color.
function pairIsClear(pair) {
  const wins = Math.round((pair.rate / 100) * pair.games);
  return safeRate(wins, pair.games) > 0.5 || safeRate(pair.games - wins, pair.games) > 0.5;
}

function overlayCombos(data) {
  const allies = (data && data.allies) || [], me = allies.find((p) => p.isMe), lane = myPickLane(me);
  const out = { groups: [], lists: [], note: "" };
  if (!lane) return out;
  let waiting = false, failed = false;
  const partners = (champ, on, partner) => {
    const e = champ && requestPartners(champ, on, partner);
    if (e && e.status === "loading") waiting = true;
    if (e && e.status === "failed") failed = true;
    return e && e.status === "ready" ? e.all : null;
  };
  const mates = teamLanes(allies).filter((p, i) => !allies[i].isMe && p.id && p.lane && p.lane !== lane);
  const close = SYNERGY_LANES[lane] || [];
  const taken = goneChampions(data);
  const mine = lolChampionById(BUILD_STATE.champId);

  if (mine && mates.length) {
    const rows = mates.map((m) => {
      // OP.GG lists the ten most common partners of a champion, so the pair can be missing on one side.
      const from = partners(mine, lane, m.lane);
      let pair = from && from.find((r) => r.id === m.id);
      if (from && !pair) {
        const back = partners(lolChampionById(m.id), m.lane, lane);
        pair = back && back.find((r) => r.id === Number(mine.key));
        if (!back) return null;
      }
      if (!from) return null;
      return { id: m.id, pair };
    }).filter(Boolean).sort((a, b) => (b.pair ? b.pair.games : 0) - (a.pair ? a.pair.games : 0));
    if (rows.length) out.lists.push({
      title: `${mine.name} with your team`,
      head: ["Win", "Games"],
      rows: rows.map(({ id, pair }) => ({ icon: lolChampionIconUrl(id), name: lolChampionName(id), rate: pair && pairIsClear(pair) ? Math.round(pair.rate) : -1, cells: pair ? [`${pair.rate.toFixed(0)}%`, pair.games.toLocaleString("en-US")] : ["", "too few"] })),
    });
  }
  const tiles = (rows) => topPartners((rows || []).filter((r) => !taken.has(r.id))).map((r) => ({ icon: lolChampionIconUrl(r.id), rate: Math.round(r.rate) }));
  const group = (title, rows) => {
    const list = tiles(rows);
    if (list.length) out.groups.push({ title, list });
  };
  if (!BUILD_STATE.locked) {
    // The lanes you play with most come first.
    mates.slice().sort((a, b) => close.includes(b.lane) - close.includes(a.lane)).slice(0, 2)
      .forEach((m) => group(`${POSITION_LABELS[lane]} picks that go with ${lolChampionName(m.id)}`, partners(lolChampionById(m.id), m.lane, lane)));
  }
  if (mine) {
    close.filter((l) => !mates.some((m) => m.lane === l)).forEach((l) => group(`${POSITION_LABELS[l]} partners for ${mine.name}`, partners(mine, lane, l)));
  }
  if (waiting) out.note = "Loading combos from OP.GG...";
  else if (failed) out.note = "OP.GG does not answer, trying again...";
  else if (mates.length && !out.lists.length && !out.groups.length) out.note = "Too few games with these picks yet";
  return out;
}

// ---------------------------------------------------------------------------
// Tier list
// ---------------------------------------------------------------------------
function overlayTierRow(c, yours, picked) {
  return {
    n: c.rank, icon: lolChampionIconUrl(c.id), name: c.name, badge: TIER_NAMES[c.tier], color: OVERLAY_TIER_COLORS[c.tier],
    rate: Math.round(c.rate), cells: [`${c.rate.toFixed(1)}%`, `${c.ban.toFixed(0)}%`], here: yours, me: picked,
  };
}

// The lane you asked for, else the one you play most.
function overlayLobbyLane(me) {
  const scout = me && SCOUT_STATE.data[me.puuid];
  const top = scout && analyzeScout(scout.games, 0, null, SCOUT_STATE.queueId).roles[0];
  return pgRole(me && me.assignedPosition) || (top && pgRole(top.role));
}

// lobby: nothing is picked or banned yet.
function overlayTiers(data, lobby) {
  const me = ((data && data.allies) || []).concat((data && data.enemies) || []).find((p) => p.isMe);
  const lane = OVERLAY_TAB.lane || (lobby ? overlayLobbyLane(me) : myPickLane(me)) || "mid";
  const out = { lanes: TIER_LANES.map(([id]) => ({ id, icon: overlayRoleUrl(id), on: id === lane })), lists: [], note: "" };
  requestTierList();
  if (!TIER_LIST.lanes) return Object.assign(out, { note: TIER_LIST.error ? "OP.GG does not answer, trying again..." : "Loading the tier list..." });
  const gone = lobby ? new Set() : goneChampions(data), yours = championsYouPlay(me), picked = lobby ? 0 : Number(BUILD_STATE.champId);
  const open = TIER_LIST.lanes[lane].filter((c) => !gone.has(c.id));
  // Your pick is always in it, also from further down.
  const rows = open.filter((c, i) => i < OVERLAY_TIER_ROWS || c.id === picked).map((c) => overlayTierRow(c, yours.has(c.id), c.id === picked));
  if (rows.length) out.lists.push({ title: POSITION_LABELS[lane] + (lobby ? "" : ", still open"), head: ["Win", "Ban"], rows });
  out.note = rows.length ? `Emerald and up, OP.GG${rows.some((r) => r.here) ? ". Framed: you play it" : ""}` : "No list for this lane";
  return out;
}

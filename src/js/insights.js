// ============================================================================
// League of Customs - What the loaded games say (Profile > Stats)
// Champions that go well or badly, champions worth a ban, and the people a player wins with.
// A few games prove little, so every rate is weighed with OP.GG's win rate of that champion
// for the order; the numbers shown are always the real ones, with their games.
// ============================================================================

const SUIT_MIN_GAMES = 4;
const BAN_MIN_GAMES = 3;
const PARTNER_MIN_GAMES = 3;
const MASTERY_KNOWN = 20000; // points from which a champion counts as known

// OP.GG's row of a champion on a lane, else on the lane it is played most.
function tierRowOf(id, lane) {
  const lanes = TIER_LIST.lanes;
  if (!lanes) return null;
  const on = (l) => (lanes[l] || []).find((c) => c.id === Number(id));
  return on(lane) || TIER_LANES.map(([l]) => on(l)).filter(Boolean).sort((a, b) => b.games - a.games)[0] || null;
}

// wins of games, as if there had been `weight` more games at `usual` percent.
const weighedRate = (wins, games, usual, weight) => ((wins + (weight * usual) / 100) / (games + weight)) * 100;
const insightLane = (m) => (normalizeStatsRole(m.position) || "").toLowerCase();

// games: real games, newest first. -> { good, bad, next }, each a list of champions.
function championsThatSuit(games, mastery) {
  const by = {}, lanePlayed = {}, seen = new Set();
  games.filter(isRiftMatch).forEach((m) => {
    const lane = insightLane(m), id = Number(m.championId);
    seen.add(id);
    if (!lane || !id) return;
    lanePlayed[lane] = (lanePlayed[lane] || 0) + 1;
    const c = (by[id + lane] = by[id + lane] || { id, name: m.championName, lane, games: 0, wins: 0 });
    c.games++;
    if (m.win === true) c.wins++;
  });
  const list = Object.values(by).filter((c) => c.games >= SUIT_MIN_GAMES);
  list.forEach((c) => {
    c.rate = Math.round((c.wins / c.games) * 100);
    c.meta = tierRowOf(c.id, c.lane);
    c.usual = c.meta ? c.meta.rate : 50;
    c.weighed = weighedRate(c.wins, c.games, c.usual, 10);
  });
  const good = list.filter((c) => c.weighed >= 51.5 && c.rate >= c.usual).sort((a, b) => b.weighed - a.weighed).slice(0, 5);
  const bad = list.filter((c) => c.weighed <= 47.5 && c.rate < c.usual).sort((a, b) => a.weighed - b.weighed).slice(0, 5);

  // Known champions that are strong right now on the lane played most, without games on them lately.
  const main = Object.keys(lanePlayed).sort((a, b) => lanePlayed[b] - lanePlayed[a])[0];
  const known = new Map((mastery || []).filter((c) => c.points >= MASTERY_KNOWN).map((c) => [Number(c.id || c.championId), c.points]));
  const next = main && TIER_LIST.lanes
    ? TIER_LIST.lanes[main].filter((c) => c.tier <= 2 && known.has(c.id) && !seen.has(c.id)).slice(0, 5).map((c) => ({ id: c.id, name: c.name, lane: main, meta: c, points: known.get(c.id) }))
    : [];
  return { good, bad, next };
}

// Enemies a ban would help against most: lost against, strong on this patch and picked often.
function banIdeas(games, puuid) {
  const by = {};
  let counted = 0;
  games.filter(isRiftMatch).forEach((m) => {
    const parts = Array.isArray(m.participants) ? m.participants : [];
    const me = matchOwnRow(m, puuid);
    if (!me) return;
    counted++;
    parts.filter((p) => p.teamId !== me.teamId && Number(p.championId) > 0).forEach((p) => {
      const id = Number(p.championId);
      const c = (by[id] = by[id] || { id, games: 0, losses: 0, lanes: {} });
      const lane = (normalizeStatsRole(p.position || p.role) || "").toLowerCase();
      c.games++;
      if (m.win !== true) c.losses++;
      if (lane) c.lanes[lane] = (c.lanes[lane] || 0) + 1;
    });
  });
  const list = Object.values(by).filter((c) => c.games >= BAN_MIN_GAMES && c.losses / c.games > 0.5).map((c) => {
    c.lane = Object.keys(c.lanes).sort((a, b) => c.lanes[b] - c.lanes[a])[0] || "";
    c.meta = tierRowOf(c.id, c.lane);
    c.name = c.meta ? c.meta.name : lolChampionName(c.id);
    const lost = weighedRate(c.losses, c.games, c.meta ? c.meta.rate : 50, 20);
    c.value = (lost - 50) * (c.meta ? Math.max(1, c.meta.pick) : 1);
    return c;
  });
  return { games: counted, list: list.filter((c) => c.value > 0).sort((a, b) => b.value - a.value || b.losses - a.losses).slice(0, 5) };
}

// The player's own row among the participants of a game.
function matchOwnRow(m, puuid) {
  const parts = Array.isArray(m.participants) ? m.participants : [];
  return (
    parts.find((p) => puuid && p.puuid === puuid) ||
    parts.find((p) => Number(p.championId) === Number(m.championId) && (p.kills || 0) === (m.kills || 0) && (p.deaths || 0) === (m.deaths || 0)) ||
    null
  );
}

// Team mates met again and again. The client and Riot's API give an account different ids, so the name counts too.
function bestPartners(games, puuid) {
  const people = [], byId = new Map();
  let counted = 0;
  games.forEach((m) => {
    if (m.queue === "Arena") return; // its teams are not told apart
    const me = matchOwnRow(m, puuid);
    if (!me) return;
    counted++;
    m.participants.filter((p) => p !== me && p.teamId === me.teamId).forEach((p) => {
      const name = p.gameName || p.riotIdGameName || p.summonerName || "", tag = p.tagLine || p.riotIdTagline || "";
      const keys = [p.puuid, name && tag ? `${name}#${tag}`.toLowerCase() : ""].filter((k) => k && !/^0+(-0+)*$/.test(k));
      if (!name || !keys.length) return;
      let who = keys.map((k) => byId.get(k)).find(Boolean);
      if (!who) people.push((who = { name, tag, games: 0, wins: 0, champs: {} })); // newest first: the current name
      keys.forEach((k) => byId.set(k, who));
      who.games++;
      if (m.win === true) who.wins++;
      who.champs[p.championId] = (who.champs[p.championId] || 0) + 1;
    });
  });
  const list = people.filter((p) => p.games >= PARTNER_MIN_GAMES);
  list.forEach((p) => {
    p.rate = Math.round((p.wins / p.games) * 100);
    p.champ = Number(Object.keys(p.champs).sort((a, b) => p.champs[b] - p.champs[a])[0]) || 0;
  });
  return { games: counted, list: list.sort((a, b) => safeRate(b.wins, b.games) - safeRate(a.wins, a.games)).slice(0, 5) };
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------
const insightLaneName = (lane) => (TIER_LANES.find((l) => l[0] === lane) || ["", ""])[1];
const insightTier = (c) => (c.meta ? `<span class="ins-tier" title="OP.GG on this patch: ${tierPercent(c.meta.rate, 1)} win rate, picked in ${tierPercent(c.meta.pick)} of games">${tierBadge(c.meta.tier)}</span>` : "");

function insightRowHtml(c, big, small) {
  return `
    <button type="button" class="ins-row" onclick="openInsightChampion(${c.id})" title="Open ${escapeHtml(c.name)}">
      ${statsChampIconHtml(c.name, c.id, 34)}
      <span class="ins-who"><b>${escapeHtml(c.name)}</b><small>${insightLaneName(c.lane)}</small></span>
      <span class="ins-num"><b>${big}</b><small>${small}</small></span>
      ${insightTier(c)}
    </button>`;
}

function openInsightChampion(id) {
  const champ = lolChampionById(id);
  if (!champ) return;
  switchAppTab("wiki");
  switchWikiSubTab("champions");
  openChampionWikiModal(champ.id);
}

function insightCardHtml(title, sub, rows, empty) {
  return `<section class="ins-card"><h4>${title}</h4><p>${sub}</p>${rows || `<div class="ins-empty">${empty}</div>`}</section>`;
}

function insightsHtml(s, puuid) {
  requestTierList();
  const suit = championsThatSuit(s.games, profileMastery && profileMastery.list);
  const bans = banIdeas(s.games, puuid);
  const partners = bestPartners(s.games, puuid);
  const rated = (c) => insightRowHtml(c, winRateHtml(c), plural(c.games, "game"));
  const cards = [];

  if (s.games.some(isRiftMatch)) {
    const few = s.champions.some((c) => c.riftGames >= SUIT_MIN_GAMES) ? "None stands out so far." : `Shows up from ${SUIT_MIN_GAMES} games on a champion.`;
    cards.push(insightCardHtml("Champions that work", "Winning more than usual for the champion", suit.good.map(rated).join(""), few));
    cards.push(insightCardHtml("Champions that cost games", "Winning less than usual for the champion", suit.bad.map(rated).join(""), few));
    if (suit.next.length) {
      cards.push(insightCardHtml("Strong now, and known", "High on this patch, with mastery, but not in these games",
        suit.next.map((c) => insightRowHtml(c, tierPercent(c.meta.rate, 1), `${Math.round(c.points / 1000)}k mastery`)).join("")));
    }
    cards.push(insightCardHtml("Ban ideas", "Often lost to, strong on this patch and picked a lot",
      bans.list.map((c) => insightRowHtml(c, `<span class="wr-bad">${c.losses} of ${c.games}</span>`, "lost")).join(""),
      bans.games ? `Shows up from ${BAN_MIN_GAMES} games against the same champion.` : "These games do not say who was in them."));
  }
  if (partners.games) {
    cards.push(insightCardHtml("Win rate with friends", `Team mates in ${PARTNER_MIN_GAMES} games or more, best first`,
      partners.list.map((p) => `
        <button type="button" class="ins-row" data-name="${escapeHtml(p.name)}" data-tag="${escapeHtml(p.tag)}" onclick="openInsightPartner(this)" title="Open the profile of ${escapeHtml(p.name)}#${escapeHtml(p.tag)}">
          ${statsChampIconHtml(lolChampionName(p.champ), p.champ, 34)}
          <span class="ins-who"><b>${escapeHtml(p.name)}</b><small>mostly ${escapeHtml(lolChampionName(p.champ))}</small></span>
          <span class="ins-num"><b>${winRateHtml(p)}</b><small>${plural(p.games, "game")}</small></span>
        </button>`).join(""),
      "Nobody was on this team that often."));
  }
  if (!cards.length) return "";
  const source = TIER_LIST.lanes ? "Tiers and usual win rates by OP.GG, ranked from Emerald up." : "";
  return `<div class="stats-section-heading"><span>What these games say</span><small>${source}</small></div><div class="ins-grid">${cards.join("")}</div>`;
}

function openInsightPartner(el) {
  loadFavoriteProfile(el.dataset.name, el.dataset.tag, (currentProfileData && currentProfileData.region) || "");
}

// The tier list or the mastery came after the page was drawn.
function refreshInsights() {
  if (currentProfileSubTab === "stats" && currentProfileData) renderProfileStats();
}

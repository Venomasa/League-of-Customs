// ============================================================================
// League of Customs - Player Scouting (Porofessor-style)
// For every player in champ select / loading screen / live game:
// win rate on the champion they picked, main / OTP / first-time tags,
// win or loss streak, recent form, mastery and premade (duo) detection.
// Data: each player's last 50 games from the League client's own match history.
// ============================================================================

const SCOUT_STATE = {
  data: {}, // puuid -> { games: [...], platformId, mastery, fetchedAt, error }
  champOf: {}, // puuid -> championId currently picked
  roleOf: {}, // puuid -> role in this game, when the client says it
  teamOf: {}, // puuid -> "ally" | "enemy"
  asked: {}, // request number -> the players it asked for
  premadeOf: {}, // puuid -> group number (1, 2, ...)
  requestId: 0,
  queueId: 0, // queue being played (420 ranked solo, 450 ARAM...)
  pending: new Set(),
  tries: {}, // puuid -> answers without games in a row
  retryAt: {}, // puuid -> not before this time
  timer: null,
};

// The client often has nothing yet for somebody who just joined: it loads their history first.
const SCOUT_RETRY_MS = [2000, 4000, 8000, 15000, 30000, 60000];
const SCOUT_LOADING_TRIES = 4; // about half a minute, then it says there are no games but keeps looking

const SCOUT_TTL_MS = 3 * 60 * 1000;
const REMAKE_SECONDS = 240;
// g.r: Riot's own remake mark, sent by the client. The length is a safety net.
const isScoutRemake = (g) => g.r === true || Number(g.d) < REMAKE_SECONDS;

// Platform (EUW1, NA1...) -> region code used by the Profile page selector.
const PLATFORM_TO_REGION = {
  EUN1: "eune", EUW1: "euw", NA1: "na", KR: "kr", LA1: "lan", LA2: "las",
  OC1: "oce", TR1: "tr", RU: "ru", BR1: "br", JP1: "jp",
  ME1: "me", SG2: "sg", PH2: "ph", TH2: "th", TW2: "tw", VN2: "vn",
};

function scoutRegionFromPlatform(platformId) {
  return PLATFORM_TO_REGION[(platformId || "").toUpperCase()] || null;
}

// Best known region for this user: any scouted player's platform, else the Profile page selection.
function scoutCurrentRegion() {
  for (const k of Object.keys(SCOUT_STATE.data)) {
    const r = scoutRegionFromPlatform(SCOUT_STATE.data[k].platformId);
    if (r) return r;
  }
  if (typeof document !== "undefined") {
    const sel = document.getElementById("profRegionSelect");
    if (sel && sel.value) return sel.value;
  }
  return "eune";
}

// ---------------------------------------------------------------------------
// Analysis (pure functions; unit-tested with node)
// ---------------------------------------------------------------------------
// Queues that are comparable with the one being played. Ranked stats are judged on
// ranked games, ARAM on ARAM, normals on Summoner's Rift games.
// wider: what is compared next when there are too few games.
const MAYHEM_QUEUES = [2400, 2401, 2403, 2405, 2410, 2450];
const QUEUE_GROUPS = {
  ranked: { label: "Ranked", ids: [420, 440, 710], wider: "rift" },
  rift: { label: "SR", ids: [400, 420, 430, 440, 480, 490, 700, 710] },
  aram: { label: "ARAM", ids: [450, 100, 720], wider: "abyss" },
  mayhem: { label: "Mayhem", ids: MAYHEM_QUEUES, wider: "abyss" },
  abyss: { label: "ARAM", ids: [450, 100, 720].concat(MAYHEM_QUEUES) },
  arena: { label: "Arena", ids: [1700, 1704, 1710, 1740, 1750] },
  urf: { label: "URF", ids: [318, 900, 1010, 1900] },
};

function queueGroupFor(queueId) {
  const q = Number(queueId) || 0;
  return ["ranked", "rift", "aram", "mayhem", "arena", "urf"].find((g) => QUEUE_GROUPS[g].ids.includes(q)) || null;
}

// Averages per role: 82 Summoner's Rift games of 15 minutes and more (ranked and normal, December 2026).
// CS, damage to champions and vision score per minute, deaths in 30 minutes.
const ROLE_AVERAGES = {
  top: { cs: 6.8, dmg: 820, vis: 0.8, deaths: 6.6 },
  jungle: { cs: 6.5, dmg: 690, vis: 1.05, deaths: 6.5 },
  mid: { cs: 6.7, dmg: 860, vis: 0.75, deaths: 7.0 },
  adc: { cs: 7.2, dmg: 910, vis: 0.75, deaths: 7.3 },
  support: { cs: 1.3, dmg: 440, vis: 2.4, deaths: 7.6 },
};
const MIN_ROLE_GAMES = 8; // for averages; how much they may be off by chance decides the limits in scoutStyle

function scoutRole(name) {
  const r = String(name || "").toLowerCase();
  return { middle: "mid", bottom: "adc", bot: "adc", utility: "support" }[r] || (ROLE_AVERAGES[r] ? r : null);
}

// The role of a past game: certain from Smite, the role quest or the support item, else the champion's usual lane.
function scoutGameRole(g) {
  if (!Array.isArray(g.s) || !QUEUE_GROUPS.rift.ids.includes(Number(g.q))) return null;
  const champ = typeof lolChampionById === "function" ? lolChampionById(g.c) : null;
  return lolProvenRole({ questItem: g.qi, spells: g.s, items: g.it }) || scoutRole(champ && champ.lanes && champ.lanes[0]);
}

// { roles: [{ role, n, share }], role, offRole, averages } from Summoner's Rift games. playing: the role in this game.
function scoutRoles(games, playing) {
  const known = games.map((g) => ({ g, role: scoutGameRole(g) })).filter((x) => x.role);
  const count = {};
  known.forEach((x) => (count[x.role] = (count[x.role] || 0) + 1));
  const roles = Object.keys(count).map((role) => ({ role, n: count[role], share: count[role] / known.length })).sort((a, b) => b.n - a.n);
  const now = scoutRole(playing);
  const out = { roles, role: now || (roles[0] && roles[0].role) || null, offRole: false, averages: null };
  out.offRole = !!now && known.length >= 15 && (count[now] || 0) / known.length <= 0.1;
  const own = known.filter((x) => x.role === out.role && Number(x.g.d) >= 900).map((x) => x.g);
  if (own.length >= MIN_ROLE_GAMES) {
    const sum = (key) => own.reduce((s, g) => s + (Number(g[key]) || 0), 0);
    const minutes = sum("d") / 60;
    // Games from OP.GG have no vision score: vision is over the games that have one.
    const seen = own.filter((g) => g.vs != null);
    const visMinutes = seen.reduce((s, g) => s + (Number(g.d) || 0), 0) / 60;
    const vis = seen.length >= MIN_ROLE_GAMES ? seen.reduce((s, g) => s + (Number(g.vs) || 0), 0) / visMinutes : null;
    out.averages = { games: own.length, cs: sum("cs") / minutes, dmg: sum("dm") / minutes, vis, deaths: (sum("de") / minutes) * 30 };
  }
  return out;
}

// What stands out against the average of the role, the clearest first.
function scoutStyle(a) {
  if (!a || !a.averages) return [];
  const v = a.averages, base = ROLE_AVERAGES[a.role];
  const about = `average of ${v.games} games as ${a.role}, usual for the role: `;
  const list = [
    { over: v.cs / base.cs / 1.2, cls: "style", label: "HIGH CS", title: `${v.cs.toFixed(1)} CS per minute, ${about}${base.cs}` },
    { over: v.dmg / base.dmg / 1.3, cls: "style", label: "HIGH DAMAGE", title: `${Math.round(v.dmg)} damage to champions per minute, ${about}${base.dmg}` },
    v.vis == null ? null : { over: v.vis / base.vis / 1.35, cls: "style", label: "HIGH VISION", title: `${v.vis.toFixed(1)} vision score per minute, ${about}${base.vis}` },
    { over: base.deaths / Math.max(0.1, v.deaths) / 1.35, cls: "style", label: "FEW DEATHS", title: `${v.deaths.toFixed(1)} deaths in 30 minutes, ${about}${base.deaths}` },
    { over: v.deaths / base.deaths / 1.35, cls: "deaths", label: "MANY DEATHS", title: `${v.deaths.toFixed(1)} deaths in 30 minutes, ${about}${base.deaths}` },
  ];
  if (a.role === "support") list.shift(); // supports leave the CS to others
  return list.filter((t) => t && t.over >= 1).sort((x, y) => y.over - x.over).slice(0, 2);
}

// At least this many comparable games, otherwise fall back to every queue.
const MIN_QUEUE_SAMPLE = 6;
// Everybody is measured over the same number of games, so their win rates can be compared: the client gives
// about 20 recent games of other players, and 50 of yours.
const SCOUT_GAMES = 20;

function analyzeScout(games, championId, mastery, queueId, playing) {
  const all = (games || []).filter((g) => !isScoutRemake(g)).sort((a, b) => Number(b.t) - Number(a.t));
  let valid = all;
  let scope = "All";
  for (let group = queueGroupFor(queueId); group; group = QUEUE_GROUPS[group].wider) {
    const ids = QUEUE_GROUPS[group].ids;
    const same = all.filter((g) => ids.includes(Number(g.q)));
    if (same.length >= MIN_QUEUE_SAMPLE) {
      valid = same;
      scope = QUEUE_GROUPS[group].label;
      break;
    }
  }
  valid = valid.slice(0, SCOUT_GAMES); // newest first
  const n = valid.length;
  const out = {
    scope,
    recent: valid, // newest first, the games all of this is about
    games: n,
    wins: 0,
    winRate: null,
    streak: null,
    champGames: 0,
    champWins: 0,
    champWinRate: null,
    champKda: null,
    topChamps: [],
    mainShare: 0,
    isOtp: false,
    isMain: false,
    firstTime: false,
    daysSinceLast: null,
    masteryPoints: null,
    roles: [],
    role: null,
    offRole: false,
    averages: null,
  };
  if (mastery && championId && mastery[String(championId)] !== undefined) {
    out.masteryPoints = Number(mastery[String(championId)]) || 0;
  }
  if (!n) return out;

  out.wins = valid.filter((g) => g.w).length;
  out.winRate = out.wins / n;

  // Streak counted from the most recent game.
  const first = !!valid[0].w;
  let count = 0;
  for (const g of valid) {
    if (!!g.w === first) count++;
    else break;
  }
  out.streak = { win: first, count };

  const counts = {};
  valid.forEach((g) => (counts[g.c] = (counts[g.c] || 0) + 1));
  out.topChamps = Object.keys(counts)
    .map((c) => ({ c: Number(c), n: counts[c] }))
    .sort((a, b) => b.n - a.n)
    .slice(0, 3);
  out.mainShare = out.topChamps.length ? out.topChamps[0].n / n : 0;

  if (championId) {
    const onChamp = valid.filter((g) => Number(g.c) === Number(championId));
    out.champGames = onChamp.length;
    out.champWins = onChamp.filter((g) => g.w).length;
    if (onChamp.length) {
      out.champWinRate = out.champWins / onChamp.length;
      const k = onChamp.reduce((s, g) => s + Number(g.k || 0), 0);
      const d = onChamp.reduce((s, g) => s + Number(g.de || 0), 0);
      const a = onChamp.reduce((s, g) => s + Number(g.a || 0), 0);
      out.champKda = d === 0 ? k + a : (k + a) / d;
    }
    const top = out.topChamps[0];
    out.isOtp = !!top && top.c === Number(championId) && out.mainShare >= 0.6 && n >= 8;
    out.isMain = !out.isOtp && n >= 8 && out.champGames >= Math.max(3, Math.ceil(n * 0.3));
    // "First time" only when we have a real sample and no mastery says otherwise.
    out.firstTime = n >= 10 && out.champGames === 0 && (out.masteryPoints === null || out.masteryPoints < 10000);
  }

  // Roles and averages belong to Summoner's Rift.
  if ([null, "ranked", "rift"].includes(queueGroupFor(queueId))) Object.assign(out, scoutRoles(all, playing));

  // Inactivity is about the player, not the queue.
  out.daysSinceLast = (Date.now() - Number(all[0].t)) / 86400000;
  return out;
}

// Players on one team who shared a team in 2+ recent games and never played against each other are
// almost certainly queuing together. Checked against the players of real games: friends were never on
// opposite sides, while strangers at high ranks often meet, sometimes together and sometimes not.
// maxGroup: ranked solo allows two at most.
const isArenaQueue = (q) => Number(q) >= 1700 && Number(q) < 1800; // its team numbers do not say who played together

function detectPremades(teams, gamesByPuuid, maxGroup = 5) {
  const groupOf = {};
  let nextGroup = 1;
  for (const team of teams) {
    const members = team.filter((pu) => gamesByPuuid[pu] && gamesByPuuid[pu].length);
    const sideOf = {};
    // The client and OP.GG number the same game differently, and one player's list can have it from the one and
    // his friend's from the other: the same length and the same start make it one game.
    const ofOpgg = (id) => String(id).startsWith("opgg:"), known = [];
    const gameKey = (g) => {
      const same = known.find((k) => k.id === String(g.id) || (ofOpgg(k.id) !== ofOpgg(g.id) && k.d > 0 && Math.abs(k.d - Number(g.d)) <= 1 && Math.abs(k.t - Number(g.t)) <= 5 * 60000));
      if (same) return same.id;
      known.push({ id: String(g.id), d: Number(g.d), t: Number(g.t) });
      return String(g.id);
    };
    members.forEach((pu) => {
      sideOf[pu] = {};
      gamesByPuuid[pu].filter((g) => !isArenaQueue(g.q)).forEach((g) => (sideOf[pu][gameKey(g)] = g.tm));
    });
    const pairs = [];
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        const a = sideOf[members[i]], b = sideOf[members[j]];
        const shared = Object.keys(a).filter((id) => b[id] !== undefined);
        if (shared.length >= 2 && shared.every((id) => a[id] === b[id])) pairs.push({ a: members[i], b: members[j], games: shared.length });
      }
    }
    // The strongest pairs first, so a group that may not grow any more is the most likely one.
    const groups = members.map((pu) => [pu]);
    pairs.sort((x, y) => y.games - x.games).forEach((pair) => {
      const x = groups.find((g) => g.includes(pair.a)), y = groups.find((g) => g.includes(pair.b));
      if (x === y || x.length + y.length > maxGroup) return;
      x.push(...y);
      groups.splice(groups.indexOf(y), 1);
    });
    groups.filter((g) => g.length > 1).forEach((g) => {
      const id = nextGroup++;
      g.forEach((pu) => (groupOf[pu] = id));
    });
  }
  return groupOf;
}

function scoutTags(a) {
  const tags = [];
  if (!a || !a.games) return tags;
  if (a.offRole) tags.push({ cls: "offrole", label: "OFF ROLE", title: `Mostly plays ${a.roles.slice(0, 2).map((r) => `${r.role} (${Math.round(r.share * 100)}%)`).join(" and ")}` });
  if (a.isOtp) tags.push({ cls: "otp", label: "OTP", title: `Played this champion in ${Math.round(a.mainShare * 100)}% of the last ${a.games} games` });
  else if (a.isMain) tags.push({ cls: "main", label: "MAIN", title: `${a.champGames} of the last ${a.games} games on this champion` });
  if (a.firstTime) tags.push({ cls: "first", label: "FIRST TIME?", title: `Not played in the last ${a.games} games` });
  if (a.streak && a.streak.count >= 3) {
    tags.push(
      a.streak.win
        ? { cls: "hot", label: `${a.streak.count}W STREAK`, title: `Won the last ${a.streak.count} games` }
        : { cls: "cold", label: `${a.streak.count}L STREAK`, title: `Lost the last ${a.streak.count} games` },
    );
  }
  tags.push(...scoutStyle(a));
  if (a.daysSinceLast !== null && a.daysSinceLast > 21) {
    tags.push({ cls: "inactive", label: "INACTIVE", title: `Last game ${Math.round(a.daysSinceLast)} days ago` });
  }
  return tags;
}

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------
// Custom games and the practice tool have no queue: a game on Summoner's Rift is compared with those there.
function scoutQueueOf(data) {
  const q = Number(data.queueId) || 0;
  if (q > 0 || typeof lolMode !== "function") return q;
  return { rift: 400, aram: 450, mayhem: 2400 }[lolMode(q, data.modeId, data.mapId).group] || 0;
}

// The role a player has now. A lobby only knows what they would like to play, and modes without lanes have none.
function scoutPlayingRole(p, data) {
  if (!data || ["Lobby", "Matchmaking", "ReadyCheck"].includes(data.phase)) return "";
  if (typeof lolMode === "function" && !lolMode(data.queueId, data.modeId, data.mapId).lanes) return "";
  return p.assignedPosition || p.role || "";
}

function requestScouting(lobbyData) {
  if (!(typeof window !== "undefined" && window.chrome && window.chrome.webview)) return;
  if (!lobbyData) return;
  const allies = lobbyData.allies || [];
  const enemies = lobbyData.enemies || [];
  if (lobbyData.queueId !== undefined) SCOUT_STATE.queueId = scoutQueueOf(lobbyData);
  const before = SCOUT_STATE.teamOf;
  // Only the players who are here now, or a duo from the last game would show up in this one.
  SCOUT_STATE.teamOf = {};
  const remember = (p, side) => {
    if (!p || p.isBot || !p.puuid) return;
    SCOUT_STATE.champOf[p.puuid] = Number(p.championId) || 0;
    SCOUT_STATE.teamOf[p.puuid] = side;
    SCOUT_STATE.roleOf[p.puuid] = scoutPlayingRole(p, lobbyData);
    if (!before[p.puuid]) {
      // Joined just now, maybe for the second time: start over.
      delete SCOUT_STATE.tries[p.puuid];
      delete SCOUT_STATE.retryAt[p.puuid];
    }
  };
  allies.forEach((p) => remember(p, "ally"));
  enemies.forEach((p) => remember(p, "enemy"));
  recomputePremades();
  askForScouting();
}

// The client had no games for this player, but it is still being asked.
function isScoutLoading(puuid) {
  const d = SCOUT_STATE.data[puuid];
  if (d && !d.failed) return false;
  return SCOUT_STATE.pending.has(puuid) || (!!d && !!SCOUT_STATE.teamOf[puuid] && (SCOUT_STATE.tries[puuid] || 0) <= SCOUT_LOADING_TRIES);
}

// Asks for everyone here whose games are missing or old, and comes back for those the client had nothing for.
function askForScouting() {
  clearTimeout(SCOUT_STATE.timer);
  if (window._lcuLive && window._lcuPhase === "None") SCOUT_STATE.teamOf = {}; // the lobby is gone
  const now = Date.now();
  const here = Object.keys(SCOUT_STATE.teamOf).filter((pu) => !SCOUT_STATE.pending.has(pu));
  const want = here.filter((pu) => {
    const d = SCOUT_STATE.data[pu];
    if (SCOUT_STATE.retryAt[pu]) return now >= SCOUT_STATE.retryAt[pu];
    return !d || now - d.fetchedAt > SCOUT_TTL_MS;
  });
  // Also when what is here gets old: a quiet lobby sends no event, and right after a game the client may have
  // listed only the last game or two.
  const dueAt = (pu) => SCOUT_STATE.retryAt[pu] || (SCOUT_STATE.data[pu] ? SCOUT_STATE.data[pu].fetchedAt + SCOUT_TTL_MS : 0);
  const next = Math.min(...here.filter((pu) => !want.includes(pu) && dueAt(pu)).map(dueAt));
  if (Number.isFinite(next)) SCOUT_STATE.timer = setTimeout(askForScouting, Math.max(250, next - now));
  if (!want.length) return;
  want.forEach((pu) => SCOUT_STATE.pending.add(pu));
  SCOUT_STATE.requestId++;
  SCOUT_STATE.asked[SCOUT_STATE.requestId] = want;
  try {
    window.chrome.webview.postMessage("scout-players:" + JSON.stringify({ requestId: SCOUT_STATE.requestId, puuids: want }));
  } catch (e) {
    want.forEach((pu) => SCOUT_STATE.pending.delete(pu));
  }
}

// Both teams, for players whose names the game shows. It is an estimate from public match history.
function recomputePremades() {
  const sides = { ally: [], enemy: [] }, games = {};
  Object.keys(SCOUT_STATE.teamOf).forEach((pu) => {
    sides[SCOUT_STATE.teamOf[pu]].push(pu);
    if (SCOUT_STATE.data[pu]) games[pu] = SCOUT_STATE.data[pu].games || [];
  });
  SCOUT_STATE.premadeOf = detectPremades([sides.ally, sides.enemy], games, Number(SCOUT_STATE.queueId) === 420 ? 2 : 5);
}

function premadeSize(puuid) {
  const group = SCOUT_STATE.premadeOf[puuid];
  return group ? Object.keys(SCOUT_STATE.premadeOf).filter((pu) => SCOUT_STATE.premadeOf[pu] === group).length : 0;
}

function handleScoutMessage(data) {
  if (!data || data.scoutType !== "players") return;
  if (Number(data.queueId) > 0) SCOUT_STATE.queueId = Number(data.queueId);
  const now = Date.now();
  const players = (data.players || []).filter((p) => p && p.puuid);
  // Whoever is missing from the answer (no client, too slow) is asked for again too.
  (SCOUT_STATE.asked[data.requestId] || []).forEach((pu) => {
    SCOUT_STATE.pending.delete(pu);
    if (!players.some((p) => p.puuid === pu)) players.push({ puuid: pu, error: "The League client did not answer" });
  });
  delete SCOUT_STATE.asked[data.requestId];
  players.forEach((p) => {
    SCOUT_STATE.pending.delete(p.puuid);
    const old = SCOUT_STATE.data[p.puuid];
    // empty: the client listed no game at all. That is an answer for a new account, and "not yet" for most.
    const failed = !(p.games || []).length && !!(p.error || p.empty);
    if (failed) {
      const tries = (SCOUT_STATE.tries[p.puuid] = (SCOUT_STATE.tries[p.puuid] || 0) + 1);
      SCOUT_STATE.retryAt[p.puuid] = now + (SCOUT_RETRY_MS[tries - 1] || SCOUT_TTL_MS);
      if (old && !old.failed) return; // older games are better than none
    } else {
      delete SCOUT_STATE.tries[p.puuid];
      delete SCOUT_STATE.retryAt[p.puuid];
    }
    SCOUT_STATE.data[p.puuid] = {
      games: p.games || [],
      platformId: p.platformId || null,
      mastery: p.mastery || (old && old.mastery) || null, // not every answer has it
      filtered: Number(p.filtered) || 0, // recent games there were, all of them customs, ARAM: Mayhem or Brawl
      // From OP.GG: this season's solo and flex record with losses, and last season's rank. An answer without
      // OP.GG (it was slow) keeps what came before.
      ranked: p.ranked || (old && old.ranked) || null,
      lastSeason: p.lastSeason || (old && old.lastSeason) || null,
      error: p.error || null,
      failed,
      fetchedAt: now,
    };
  });
  askForScouting();
  recomputePremades();
  applyScoutingToCards();
  if (typeof pushOverlayModel === "function") pushOverlayModel();
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
function pctScout(v) {
  return v === null || v === undefined ? "-" : Math.round(v * 100) + "%";
}

function renderScoutRowHtml(puuid) {
  if (!puuid) return "";
  const d = SCOUT_STATE.data[puuid];
  if (isScoutLoading(puuid)) return `<span class="scout-loading">Scouting recent games...</span>`;
  if (!d) return "";
  if (d.error && !(d.games || []).length) return `<span class="scout-muted" title="${escapeHtml(d.error)}">Match history not loaded</span>`;
  const champId = SCOUT_STATE.champOf[puuid] || 0;
  const a = analyzeScout(d.games, champId, d.mastery, SCOUT_STATE.queueId, SCOUT_STATE.roleOf[puuid]);
  if (!a.games) {
    return d.filtered
      ? `<span class="scout-muted" title="The League client shows about 20 recent games of other players, and these were all customs, ARAM: Mayhem or Brawl, which are not counted">Only customs / Mayhem lately (${d.filtered} games)</span>`
      : `<span class="scout-muted">No recent games</span>`;
  }

  const parts = [];
  if (champId) {
    parts.push(
      a.champGames
        ? `<span class="scout-stat" title="${a.scope === "All" ? "All queues" : a.scope + " games"} in the last ${a.games} games">Champ: <b class="${winRateTone(a.champWinRate * 100, a.champGames)}">${pctScout(a.champWinRate)}</b> (${a.champGames}G${a.champKda !== null ? `, ${a.champKda.toFixed(1)} KDA` : ""})</span>`
        : `<span class="scout-stat" title="Last ${a.games} games">Champ: <b>0 games</b></span>`,
    );
  }
  parts.push(`<span class="scout-stat" title="Last ${a.games} ${a.scope === "All" ? "games (all queues)" : a.scope + " games"}, remakes excluded">${a.scope === "All" ? "Recent" : escapeHtml(a.scope)}: <b class="${winRateTone(a.winRate * 100, a.games)}">${pctScout(a.winRate)}</b> (${a.wins}W ${a.games - a.wins}L)</span>`);
  if (a.averages) parts.push(`<span class="scout-stat" title="Average of ${a.averages.games} games as ${a.role}">${a.role === "support" && a.averages.vis != null ? `Vision: <b>${a.averages.vis.toFixed(1)}</b>/min` : `CS: <b>${a.averages.cs.toFixed(1)}</b>/min`}</span>`);
  if (a.masteryPoints) parts.push(`<span class="scout-stat" title="Champion mastery points">${(a.masteryPoints / 1000).toFixed(a.masteryPoints >= 100000 ? 0 : 1)}k pts</span>`);

  const group = SCOUT_STATE.premadeOf[puuid];
  const tags = scoutTags(a);
  if (group) tags.unshift({ cls: `premade premade-${((group - 1) % 4) + 1}`, label: `PREMADE ${group}`, title: `Probably queued together (${premadeSize(puuid)} players): on the same team in 2+ recent games, never against each other` });
  const tagHtml = tags.map((t) => `<span class="scout-tag ${t.cls}" title="${escapeHtml(t.title)}">${escapeHtml(t.label)}</span>`).join("");

  const recent = a.recent
    .slice(0, 10)
    .map((g) => `<i class="${g.w ? "w" : "l"}"></i>`)
    .join("");

  return `${tagHtml}${parts.join("")}<span class="scout-form" title="Last 10 games (newest first)">${recent}</span>`;
}

function applyScoutingToCards() {
  if (typeof document === "undefined") return;
  document.querySelectorAll(".player-scout-row[data-puuid]").forEach((el) => {
    el.innerHTML = renderScoutRowHtml(el.getAttribute("data-puuid"));
  });
  // Point profile buttons at the player's real server once we know it.
  const region = scoutCurrentRegion();
  document.querySelectorAll(".btn-inspect-profile[data-region-auto]").forEach((btn) => btn.setAttribute("data-region", region));
}

if (typeof window !== "undefined") {
  window.requestScouting = requestScouting;
  window.handleScoutMessage = handleScoutMessage;
  window.renderScoutRowHtml = renderScoutRowHtml;
  window.applyScoutingToCards = applyScoutingToCards;
  window.scoutCurrentRegion = scoutCurrentRegion;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { SCOUT_GAMES, scoutRoles, scoutStyle, analyzeScout, detectPremades, scoutTags, scoutRegionFromPlatform, queueGroupFor };
}

// ============================================================================
// League of Customs - Profile statistics
// summarizeMatches() turns loaded games into numbers (pure, unit-tested);
// renderProfileStats() draws the Stats tab. The overview tab is in profile_overview.js.
// Rules: remakes never count, rates are totals divided by totals, Summoner's Rift
// numbers (CS, wards, playstyle) leave out ARAM and Arena, and small samples say so.
// ============================================================================

// Riot marks remakes itself (m.remake). Only games saved without that mark are judged by length:
// a remake is over within four minutes, while a team can already have surrendered a real game soon after.
const REMAKE_MAX_SECONDS = 240;
const PLAYSTYLE_MIN_GAMES = 10;
const STATS_ROLES = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"];

function matchSeconds(m) {
  return Number((m && (m.durationSec || m.gameDuration)) || 0);
}

// Unknown length (0) is not treated as a remake.
function isRemakeMatch(m) {
  if (m && typeof m.remake === "boolean") return m.remake;
  const s = matchSeconds(m);
  return s > 0 && s < REMAKE_MAX_SECONDS;
}

function isRiftMatch(m) {
  return !["ARAM", "ARAM: Mayhem", "Arena", "Co-op vs AI", "Other modes"].includes(m.queue) && m.map !== "Howling Abyss";
}

// "Other modes" is a group for the statistics; one game has a name.
function matchModeName(m) {
  return m.queue === "Other modes" && typeof lolMode === "function" ? lolMode(m.queueId, m.gameType).name : m.queue || "Normal";
}

const isBotMatch = (m) => m.queue === "Co-op vs AI";

function normalizeStatsRole(position) {
  const p = String(position || "").toUpperCase().trim();
  if (p === "MIDDLE") return "MID";
  if (p === "BOTTOM" || p === "BOT") return "ADC";
  if (p === "UTILITY" || p === "SUPP") return "SUPPORT";
  return STATS_ROLES.includes(p) ? p : null;
}

// Gives every player of a Summoner's Rift game a role where Riot's own is missing or cannot be trusted.
// read(p) -> { championId, spells, items, questItem, cs }, own: the row whose role is certain.
function fillTeamRoles(players, trusted, read, own, ownRole) {
  [100, 200].forEach((teamId) => {
    const team = players.filter((p) => p.teamId === teamId);
    const roles = team.map((p) => normalizeStatsRole(p.role || p.position));
    if (trusted && new Set(roles.filter(Boolean)).size === 5) return;
    // Without the summoner spells there is no telling who the jungler was.
    if (team.length !== 5 || !team.every((p) => (p.spells || []).length)) return;
    const found = lolAssignRoles(team.map((p) => Object.assign(read(p), { fixed: p === own ? ownRole : null })));
    if (found) team.forEach((p, i) => (p[p.role !== undefined ? "role" : "position"] = found[i].toUpperCase()));
  });
}

function fillMatchRoles(m) {
  if (!isRiftMatch(m) || m.queue === undefined) return;
  const fromClient = m.source === "client";
  const players = Array.isArray(m.participants) ? m.participants : [];
  const mine = players.find((p) => Number(p.championId) === Number(m.championId) && p.kills === m.kills && p.deaths === m.deaths && p.assists === m.assists);
  const known = fromClient ? null : normalizeStatsRole(m.position);
  if (players.length === 10) fillTeamRoles(players, !fromClient, (p) => p, mine, known && known.toLowerCase());
  if (!fromClient) return;
  const proven = lolProvenRole({ questItem: m.questItem, items: m.items, spells: [m.spell1Id, m.spell2Id] });
  m.position = (mine && normalizeStatsRole(mine.position)) || (proven || "").toUpperCase();
}

// Kills of the player's team in one game, or null when the players are not known.
function matchTeamKills(m, puuid) {
  const parts = Array.isArray(m.participants) ? m.participants : [];
  const me =
    parts.find((p) => puuid && p.puuid === puuid) ||
    parts.find(
      (p) => p.championName === m.championName && (p.kills || 0) === (m.kills || 0) && (p.deaths || 0) === (m.deaths || 0),
    );
  if (!me) return null;
  return parts.filter((p) => p.teamId === me.teamId).reduce((s, p) => s + (p.kills || 0), 0);
}

// Kill participation of one game in percent, or null when it can't be known.
function matchKillParticipation(m, puuid) {
  const given = typeof m.killParticipation === "number" ? m.killParticipation : m.kp;
  if (typeof given === "number" && !isNaN(given)) return given > 1 ? given : given * 100;
  const teamKills = matchTeamKills(m, puuid);
  return teamKills > 0 ? Math.min(100, (((m.kills || 0) + (m.assists || 0)) / teamKills) * 100) : null;
}

function emptyTally() {
  return {
    games: 0, wins: 0, kills: 0, deaths: 0, assists: 0, gold: 0,
    damage: 0, taken: 0, heal: 0,
    riftGames: 0, riftDeaths: 0, riftDamage: 0, riftMinutes: 0, riftCs: 0, riftCsTimed: 0, wards: 0, controlWards: 0,
  };
}

function addToTally(t, m) {
  const minutes = matchSeconds(m) / 60;
  t.games++;
  if (m.win === true) t.wins++;
  t.kills += m.kills || 0;
  t.deaths += m.deaths || 0;
  t.assists += m.assists || 0;
  t.gold += m.gold || 0;
  t.damage += m.damageDealt || 0;
  t.taken += m.damageTaken || 0;
  t.heal += m.heal || 0;
  if (!isRiftMatch(m)) return;
  t.riftGames++;
  t.riftDeaths += m.deaths || 0;
  t.riftCs += m.cs || 0;
  t.wards += m.wardsPlaced || 0;
  t.controlWards += m.controlWards || 0;
  if (minutes > 0) {
    // Only games of known length go into per-minute rates.
    t.riftMinutes += minutes;
    t.riftCsTimed += m.cs || 0;
    t.riftDamage += m.damageDealt || 0;
  }
}

function tallyWinRate(t) {
  return t.games ? Math.round((t.wins / t.games) * 100) : null;
}

function tallyKda(t) {
  if (!t.games) return "-";
  return t.deaths ? ((t.kills + t.assists) / t.deaths).toFixed(2) : "Perfect";
}

function tallyCsPerMin(t) {
  return t.riftMinutes ? t.riftCsTimed / t.riftMinutes : null;
}

// matches: newest first. Remakes are only counted in .remakes.
function summarizeMatches(matches, puuid) {
  const list = matches || [];
  // Games against bots are not counted next to real ones, only when they are all there is.
  const onlyBots = list.length > 0 && list.every(isBotMatch);
  const played = list.filter((m) => !isRemakeMatch(m));
  const real = onlyBots ? played : played.filter((m) => !isBotMatch(m));
  const out = {
    bots: played.length - real.length,
    total: emptyTally(),
    remakes: list.length - played.length,
    games: real,
    roles: {},
    roleGames: 0,
    champions: [],
    streak: { win: false, count: 0 },
    killParticipation: null,
    multiKills: { "Penta Kill": 0, "Quadra Kill": 0, "Triple Kill": 0, "Double Kill": 0 },
    mvps: null, // null: this source does not rank players
    bestDamage: null,
  };
  STATS_ROLES.forEach((r) => (out.roles[r] = emptyTally()));
  const champs = {};
  let kpOwn = 0, kpTeam = 0, kpKnown = false;

  real.forEach((m) => {
    addToTally(out.total, m);

    const role = isRiftMatch(m) ? normalizeStatsRole(m.position) : null;
    if (role) {
      addToTally(out.roles[role], m);
      out.roleGames++;
    }

    const name = m.championName || "Unknown";
    if (!champs[name]) champs[name] = Object.assign(emptyTally(), { name, id: m.championId });
    addToTally(champs[name], m);

    if (m.multiKill in out.multiKills) out.multiKills[m.multiKill]++;
    if (m.opScoreRank) out.mvps = (out.mvps || 0) + (m.opScoreRank === 1 ? 1 : 0);
    if ((m.damageDealt || 0) > (out.bestDamage ? out.bestDamage.damageDealt : 0)) out.bestDamage = m;

    const kp = matchKillParticipation(m, puuid);
    if (kp) {
      // A total like every other rate here (and on OP.GG): a 5-kill game weighs less than a 50-kill one.
      const own = (m.kills || 0) + (m.assists || 0);
      kpOwn += own;
      kpTeam += own / (kp / 100);
    } else if (kp === 0) {
      kpTeam += matchTeamKills(m, puuid) || 0;
    }
    if (kp !== null) kpKnown = true;
  });

  if (kpKnown) out.killParticipation = kpTeam ? Math.round((kpOwn / kpTeam) * 100) : 0;
  out.champions = Object.values(champs).sort((a, b) => b.games - a.games || b.wins - a.wins);
  if (real.length) {
    out.streak.win = real[0].win === true;
    while (out.streak.count < real.length && (real[out.streak.count].win === true) === out.streak.win) out.streak.count++;
  }
  return out;
}

// Playstyle labels, each backed by the number shown under it. Judged on Summoner's Rift only,
// and only once there are enough games for an average to mean something.
function playstyleBadges(s) {
  const t = s.total;
  if (t.riftGames < PLAYSTYLE_MIN_GAMES) return [];
  const badges = [];
  const add = (cls, title, sub) => badges.push({ cls, title, sub });

  const deaths = t.riftDeaths / t.riftGames;
  if (deaths <= 4) add("emerald", "Hard to kill", `${deaths.toFixed(1)} deaths per game`);

  const dpm = t.riftMinutes ? t.riftDamage / t.riftMinutes : 0;
  if (dpm >= 850) add("ruby", "High damage", `${Math.round(dpm)} damage per minute`);

  const cs = tallyCsPerMin(t) || 0;
  if (cs >= 7) add("gold", "Strong farmer", `${cs.toFixed(1)} CS per minute`);

  const wards = t.wards / t.riftGames, control = t.controlWards / t.riftGames;
  if (control >= 2 || wards >= 15) add("purple", "Vision player", `${wards.toFixed(1)} wards, ${control.toFixed(1)} control wards per game`);

  if (s.killParticipation !== null && s.killParticipation >= 60) add("cyan", "Team fighter", `In ${s.killParticipation}% of team kills`);

  const top = STATS_ROLES.slice().sort((a, b) => s.roles[b].games - s.roles[a].games)[0];
  const share = s.roleGames ? s.roles[top].games / s.roleGames : 0;
  if (share >= 0.5) add("cyan", `${STATS_ROLE_NAMES[top]} main`, `${Math.round(share * 100)}% of games`);

  const pentas = s.multiKills["Penta Kill"];
  if (pentas) add("ruby", pentas === 1 ? "Penta kill" : `${pentas} penta kills`, `In ${t.games} games`);
  return badges;
}

const STATS_ROLE_NAMES = { TOP: "Top", JUNGLE: "Jungle", MID: "Mid", ADC: "Bot", SUPPORT: "Support" };
const STATS_ROLE_ICON_KEYS = { TOP: "top", JUNGLE: "jungle", MID: "middle", ADC: "bottom", SUPPORT: "utility" };
const STATS_QUEUES = [
  ["SOLO", "Ranked Solo"], ["FLEX", "Ranked Flex"], ["FIVES", "Ranked 5s"], ["NORMAL", "Normal"], ["ARAM", "ARAM"], ["MAYHEM", "ARAM: Mayhem"], ["ARENA", "Arena"], ["OTHER", "Other modes"], ["BOTS", "Co-op vs AI"], ["CUSTOM", "Custom"],
];

const plural = (n, word) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
const perGame = (sum, games, digits) => (games ? (sum / games).toFixed(digits === undefined ? 1 : digits) : "-");
const wholePerGame = (sum, games) => (games ? Math.round(sum / games).toLocaleString("en-US") : "-");

// "62%" coloured by how much it says: grey under 5 games, neutral around 50%.
function winRateHtml(t) {
  const wr = tallyWinRate(t);
  if (wr === null) return "";
  const tone = winRateTone(wr, t.games);
  return `<span class="wr-${tone}"${tone === "few" ? ` title="Only ${plural(t.games, "game")}: too few to judge"` : ""}>${wr}%</span>`;
}

let currentStatsQueueFilter = "ALL";

function setStatsQueueFilter(qf) {
  currentStatsQueueFilter = qf;
  renderProfileStats();
}

function triggerStatsLoadMore() {
  loadMoreMatches(true);
}

function statsChampIconHtml(name, id, size) {
  const key = getChampionInternalKey(name);
  const dd = `https://ddragon.leagueoflegends.com/cdn/${getProfileDDragonVersion()}/img/champion/${key}.png`;
  return `<img class="stats-champ-icon" src="${getChampionIconUrl(name, id)}" alt="" width="${size}" height="${size}" onerror="this.onerror=null;this.src='${dd}'" />`;
}

function renderProfileStats() {
  const container = document.getElementById("profStatsContent");
  if (!container) return;
  renderProfileOverview();

  if (!allLoadedMatches.length) {
    container.innerHTML = `
      <div class="empty-page-container" style="padding:40px 20px;">
        <div class="empty-page-title">No games loaded</div>
        <div class="empty-page-sub">Search a player above to see their statistics.</div>
      </div>`;
    return;
  }

  const puuid = currentProfileData && currentProfileData.puuid;
  const everything = allLoadedMatches.filter((m) => !isRemakeMatch(m));
  const queueCount = (label) => everything.filter((m) => m.queue === label).length;
  const queue = STATS_QUEUES.find((q) => q[0] === currentStatsQueueFilter && queueCount(q[1]));
  if (!queue) currentStatsQueueFilter = "ALL"; // e.g. another player without games in that queue
  const s = summarizeMatches(queue ? allLoadedMatches.filter((m) => m.queue === queue[1]) : allLoadedMatches, puuid);
  const t = s.total;

  const pill = (id, label, count) =>
    `<button type="button" class="stats-filter-pill ${currentStatsQueueFilter === id ? "active" : ""}" onclick="setStatsQueueFilter('${id}')">${label} (${count})</button>`;
  const pills = STATS_QUEUES.filter((q) => queueCount(q[1])).map((q) => pill(q[0], q[1], queueCount(q[1])));

  const owner = currentProfileData && currentProfileData.gameName ? escapeHtml(currentProfileData.gameName) : "Player";
  const oldest = s.games.length ? matchTimeMs(s.games[s.games.length - 1]) : 0;
  const notes = [plural(t.games, "game")];
  if (oldest) notes.push("since " + new Date(oldest).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }));
  if (s.remakes) notes.push(`${plural(s.remakes, "remake")} not counted`);
  if (s.bots) notes.push(`${plural(s.bots, "bot game")} not counted`);

  const row = (label, value, hint) =>
    `<div class="stats-metric-row"${hint ? ` title="${escapeHtml(hint)}"` : ""}><span class="stats-metric-lbl">${label}</span><span class="stats-metric-val">${value}</span></div>`;

  const header = `
    <div class="stats-header-banner">
      <div>
        <div class="stats-header-title">${owner}</div>
        <div class="stats-header-sub">${notes.join(" &bull; ")}</div>
      </div>
      <div class="stats-header-actions">
        <div id="statsAutoIndicator" class="stats-auto-indicator" style="display:none;"></div>
        <button id="statsLoadMoreBtn" class="stats-load-more-btn" onclick="triggerStatsLoadMore()"></button>
      </div>
    </div>
    <div class="stats-filter-bar">${pill("ALL", "All queues", everything.length)}${pills.join("")}</div>`;

  if (!t.games) {
    container.innerHTML = `<div class="stats-container">${header}
      <div class="empty-page-container" style="padding:30px 20px;"><div class="empty-page-title">Only remakes so far</div>
      <div class="empty-page-sub">Load more games to see statistics.</div></div></div>`;
    refreshLoadMoreButtons();
    return;
  }

  // Recent form, oldest to newest
  const recent = s.games.slice(0, 15);
  const recentWins = recent.filter((m) => m.win === true).length;
  const form = recent
    .slice()
    .reverse()
    .map((m) => {
      const w = m.win === true;
      return `<div class="stats-streak-cell ${w ? "win" : "lose"}" title="${escapeHtml(m.championName || "")} &bull; ${m.kills || 0}/${m.deaths || 0}/${m.assists || 0}">${w ? "W" : "L"}</div>`;
    })
    .join("");
  const streak =
    s.streak.count >= 2
      ? `<span class="stats-streak-pill ${s.streak.win && s.streak.count >= 3 ? "fire" : ""}">${s.streak.count} ${s.streak.win ? "wins" : "losses"} in a row</span>`
      : "";

  // Playstyle
  let playstyle = "";
  const badges = playstyleBadges(s);
  if (badges.length) {
    playstyle = `<div class="stats-badges-container">${badges
      .map((b) => `<div class="stats-badge ${b.cls}"><div class="stats-badge-info"><span class="stats-badge-title">${b.title}</span><span class="stats-badge-sub">${b.sub}</span></div></div>`)
      .join("")}</div>`;
  } else if (t.riftGames && t.riftGames < PLAYSTYLE_MIN_GAMES) {
    playstyle = `<div class="stats-note">Playstyle shows after ${PLAYSTYLE_MIN_GAMES} Summoner's Rift games (${t.riftGames} so far).</div>`;
  }

  const wr = tallyWinRate(t);
  const mk = s.multiKills;
  const multi =
    [["Penta Kill", "penta"], ["Quadra Kill", "quadra"], ["Triple Kill", "triple"], ["Double Kill", "double"]]
      .filter((x) => mk[x[0]])
      .map((x) => `${mk[x[0]]} ${x[1]}`)
      .join(", ") || "None";
  const csm = tallyCsPerMin(t);
  const riftHint = "Summoner's Rift games only";

  const kpis = `
    <div class="stats-kpi-grid">
      <div class="stats-kpi-card">
        <div class="stats-kpi-title">Win rate</div>
        <div class="stats-kpi-main-val">${winRateHtml(t)}${winRateTone(wr, t.games) === "few" ? ` <small>few games</small>` : ""}</div>
        <div class="stats-meter-bg"><div class="stats-meter-fill wr-${winRateTone(wr, t.games)}" style="width:${wr}%;"></div></div>
        ${row("Wins / losses", `${t.wins} / ${t.games - t.wins}`)}
        ${s.killParticipation !== null ? row("Kill participation", s.killParticipation + "%", "Share of the team's kills with a kill or assist") : ""}
        ${s.mvps !== null ? row("MVP games", s.mvps) : ""}
      </div>
      <div class="stats-kpi-card">
        <div class="stats-kpi-title">KDA</div>
        <div class="stats-kpi-main-val">${tallyKda(t)}</div>
        ${row("Kills / deaths / assists", `${perGame(t.kills, t.games)} / ${perGame(t.deaths, t.games)} / ${perGame(t.assists, t.games)}`, "Average per game")}
        ${row("Multi-kills", multi, "Best multi-kill of each game")}
      </div>
      <div class="stats-kpi-card">
        <div class="stats-kpi-title">Damage per game</div>
        <div class="stats-kpi-main-val">${wholePerGame(t.damage, t.games)}</div>
        ${row("Taken", wholePerGame(t.taken, t.games))}
        ${row("Healing", wholePerGame(t.heal, t.games))}
        ${t.gold ? row("Damage per gold", (t.damage / t.gold).toFixed(2)) : ""}
        ${s.bestDamage ? row("Best game", `${Number(s.bestDamage.damageDealt).toLocaleString("en-US")} (${escapeHtml(s.bestDamage.championName || "")})`) : ""}
      </div>
      <div class="stats-kpi-card">
        <div class="stats-kpi-title">CS per minute</div>
        <div class="stats-kpi-main-val">${csm === null ? "-" : csm.toFixed(1)}</div>
        ${row("CS per game", wholePerGame(t.riftCs, t.riftGames), riftHint)}
        ${row("Wards per game", perGame(t.wards, t.riftGames), riftHint)}
        ${row("Control wards per game", perGame(t.controlWards, t.riftGames), riftHint)}
        ${row("Gold per game", wholePerGame(t.gold, t.games))}
        ${t.riftGames && t.riftGames < t.games ? `<div class="stats-kpi-sub">CS and wards: ${plural(t.riftGames, "Summoner's Rift game")}</div>` : ""}
      </div>
    </div>`;

  const roles = s.roleGames
    ? `<div class="stats-section-heading"><span>Roles</span></div>
      <div class="stats-roles-grid">${STATS_ROLES.map((r) => {
        const rt = s.roles[r];
        const icon = typeof ROLE_ICONS !== "undefined" ? ROLE_ICONS[STATS_ROLE_ICON_KEYS[r]] : "";
        return `
        <div class="stats-role-card ${rt.games ? "" : "is-empty"}">
          ${icon ? `<img class="stats-role-icon" src="${icon}" alt="" />` : ""}
          <div class="stats-role-info">
            <span class="stats-role-name">${STATS_ROLE_NAMES[r]}</span>
            <span class="stats-role-meta">${rt.games ? `${winRateHtml(rt)} in ${plural(rt.games, "game")} &bull; ${Math.round((rt.games / s.roleGames) * 100)}% of games` : "Not played"}</span>
          </div>
        </div>`;
      }).join("")}</div>`
    : "";

  const champRows = s.champions
    .map((c) => {
      const cs = tallyCsPerMin(c);
      return `
      <tr>
        <td><div class="stats-champ-cell">${statsChampIconHtml(c.name, c.id, 30)}<span>${escapeHtml(c.name)}</span></div></td>
        <td><b>${c.games}</b> <small>${Math.round((c.games / t.games) * 100)}%</small></td>
        <td><b>${winRateHtml(c)}</b> <small>${c.wins}W ${c.games - c.wins}L</small></td>
        <td><b>${tallyKda(c)}</b> <small>${perGame(c.kills, c.games)} / ${perGame(c.deaths, c.games)} / ${perGame(c.assists, c.games)}</small></td>
        <td>${wholePerGame(c.damage, c.games)}</td>
        <td>${wholePerGame(c.riftCs, c.riftGames)} <small>${cs === null ? "" : cs.toFixed(1) + "/min"}</small></td>
        <td>${wholePerGame(c.gold, c.games)}</td>
      </tr>`;
    })
    .join("");

  const summary = `
      <div class="stats-streak-banner">
        <div class="stats-streak-strip" title="Oldest to newest">${form}</div>
        <div class="stats-streak-meta"><span>Last ${recent.length}: ${recentWins}W ${recent.length - recentWins}L</span>${streak}</div>
      </div>
      ${playstyle}
      ${kpis}
      ${roles}`;
  const champions = `
      <div class="stats-champs-table-wrap">
        <table class="stats-champs-table">
          <thead><tr><th>Champion</th><th>Games</th><th>Win rate</th><th>KDA</th><th>Damage</th><th>CS</th><th>Gold</th></tr></thead>
          <tbody>${champRows}</tbody>
        </table>
      </div>
      <p class="stats-tab-note">Win rates under 5 games are grey: too few to judge.</p>`;
  const tabs = tabbed("stats", [
    ["summary", "Summary", summary, "stats-pane"],
    ["champions", `Champions <small>${s.champions.length}</small>`, champions, "stats-pane"],
    ["insights", "Insights", insightsHtml(s, puuid), "stats-pane"],
  ]);
  container.innerHTML = `<div class="stats-container">${header}${tabs.bar}${tabs.panes}</div>`;
  refreshLoadMoreButtons();
}

// ============================================================================
// League of Customs - Profile overview tab
// Answers at a glance: what rank, how the last games went, who and what they play.
// Numbers come from summarizeMatches() in profile_stats.js, so both tabs always agree.
// ============================================================================

const OVERVIEW_FORM_GAMES = 20;
const OVERVIEW_GAMES_SHOWN = 6;
const OVERVIEW_CHAMPS_SHOWN = 6;
// The banner shows the top of the splash art, where faces are. Akshan hangs upside down in his.
const SPLASH_FOCUS_Y = { Akshan: "52%" };
const APEX_TIERS = ["MASTER", "GRANDMASTER", "CHALLENGER"];

// null while loading, else { list: [{ id, name, level, points }], error, full }
// full: every champion, with lastPlayed / since / need / marks where the source has them (mastery_page.js).
let profileMastery = null;

function getMasteryCrestUrl(level) {
  const lvl = Math.max(1, Math.min(Number(level) || 1, 10));
  return `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default/mastery-${lvl}.png`;
}

// Riot shape ({ championId, championLevel, championPoints }) or championmastery.gg shape ({ id, name, level, points }).
function normalizeMastery(list) {
  return (Array.isArray(list) ? list : [])
    .map((m) => {
      const id = Number(m.championId || m.id) || 0;
      const champ = id && typeof lolChampionById === "function" ? lolChampionById(id) : null;
      const out = {
        id,
        name: champ ? champ.name : m.name || "Unknown",
        level: Number(m.championLevel || m.level) || 1,
        points: Number(m.championPoints || m.points) || 0,
      };
      if (Number(m.last) > 0) out.lastPlayed = Number(m.last);
      if (Number(m.need) > 0) Object.assign(out, { since: Number(m.since) || 0, need: Number(m.need) });
      if (Number(m.marksNeeded) > 0) Object.assign(out, { marks: Number(m.marks) || 0, marksNeeded: Number(m.marksNeeded) });
      return out;
    })
    .sort((a, b) => b.points - a.points);
}

function handleMasteryResult(data) {
  const p = currentProfileData;
  // An answer for a profile that is no longer open.
  if (p && data.gameName && String(data.gameName).toLowerCase() !== String(p.gameName || "").toLowerCase()) return;
  if (data.masteryType === "full") return handleFullMastery(data);
  if (profileMastery && profileMastery.full) return; // the page already has every champion
  profileMastery = { list: normalizeMastery(data.champions || data.mastery || data.masteries), error: data.error || "" };
  renderProfileOverview();
  renderMasteryPage();
  refreshInsights();
}

// "GOLD", 2 -> "Gold II". Master and above have no divisions.
function rankLabel(tier, division) {
  const t = String(tier || "").toUpperCase();
  if (!t || t === "UNRANKED" || t === "NONE") return "";
  const name = t[0] + t.slice(1).toLowerCase();
  const div = APEX_TIERS.includes(t) ? "" : ["", "I", "II", "III", "IV"][Number(division) || 0] || "";
  return div ? `${name} ${div}` : name;
}

function overviewRankHtml(label, tier, division, lp, wins, losses, known, history) {
  const rank = rankLabel(tier, division);
  const record = lolRankedRecord(wins, losses);
  const recordHtml = !record
    ? "No ranked games"
    : record.winRate === null
      ? `<span title="The client does not share this player's losses">${record.wins} wins</span>`
      : `${record.wins}W ${record.losses}L <b class="wr-${winRateTone(record.winRate, record.wins + record.losses)}">${record.winRate}%</b>`;
  return `
    <div class="ov-rank ${rank ? "" : "is-unranked"}">
      <img src="${lolRankCrestUrl(tier)}" alt="" width="54" height="54" />
      <div class="ov-rank-info">
        <span class="ov-rank-queue">${label}</span>
        <span class="ov-rank-tier">${rank || (known === false ? "Not loaded" : "Unranked")}${rank ? ` <small>${Number(lp) || 0} LP</small>` : ""}</span>
        <span class="ov-rank-record">${known === false && !record ? "Refresh to try again" : recordHtml}</span>
      </div>
    </div>${rank && history ? history : ""}`;
}

function overviewMasteryHtml() {
  if (!profileMastery) return `<div class="ov-empty">Loading mastery...</div>`;
  if (!profileMastery.list.length) return `<div class="ov-empty">${escapeHtml(profileMastery.error || "No mastery data found.")}</div>`;
  return profileMastery.list
    .slice(0, 6)
    .map(
      (c) => `
      <div class="ov-mastery">
        ${statsChampIconHtml(c.name, c.id, 34)}
        <span class="ov-mastery-name">${escapeHtml(c.name)}<small>${c.points.toLocaleString("en-US")} points</small></span>
        <span class="ov-mastery-level" title="Mastery level ${c.level}"><img src="${getMasteryCrestUrl(c.level)}" alt="" height="28" onerror="this.remove()" />${c.level}</span>
      </div>`,
    )
    .join("");
}

// Last games next to the average of every loaded game, once there is clearly more history than that.
function overviewFormHtml(recent, all) {
  const t = recent.total, base = all.total;
  const compare = base.games >= t.games * 2;
  const wr = tallyWinRate(t);
  const csm = tallyCsPerMin(t), baseCsm = tallyCsPerMin(base);
  const cell = (label, value, usual) => `
    <div class="ov-form-stat">
      <span class="ov-form-label">${label}</span>
      <span class="ov-form-value">${value}</span>
      ${compare && usual !== null ? `<span class="ov-form-usual">${usual} overall</span>` : ""}
    </div>`;
  const cells = [
    cell("Win rate", winRateHtml(t), tallyWinRate(base) + "%"),
    cell("KDA", tallyKda(t), tallyKda(base)),
  ];
  if (recent.killParticipation !== null) cells.push(cell("Kill participation", recent.killParticipation + "%", all.killParticipation + "%"));
  const rated = averageRating(recent.games), ratedAll = averageRating(all.games);
  if (rated.games >= 5) {
    cells.push(cell("Average score", `<span title="Out of 10, over ${plural(rated.games, "rated game")}">${rated.avg.toFixed(1)}</span>`, ratedAll.games >= rated.games * 2 ? ratedAll.avg.toFixed(1) : null));
  }
  if (csm !== null) cells.push(cell("CS per minute", csm.toFixed(1), baseCsm.toFixed(1)));

  const strip = recent.games
    .slice()
    .reverse()
    .map((m) => {
      const r = rated.games ? matchRating(m) : null;
      const bar = rated.games ? `<i class="ov-score-bar ${r ? pgScoreClass(r.score) : ""}" style="height:${r ? Math.max(2, Math.round(r.score * 3.4)) : 0}px"></i>` : "";
      return `<span class="ov-form-col" title="${escapeHtml(m.championName || "")} ${m.kills || 0}/${m.deaths || 0}/${m.assists || 0}${r ? `, score ${r.score.toFixed(1)} (#${r.rank})` : ""}">${bar}<span class="stats-streak-cell ${m.win === true ? "win" : "lose"}">${m.win === true ? "W" : "L"}</span></span>`;
    })
    .join("");
  const streak = all.streak.count >= 2 ? `<span class="ov-streak">${all.streak.count} ${all.streak.win ? "wins" : "losses"} in a row</span>` : "";
  return `
    <section class="ov-panel ov-form">
      <div class="ov-head"><h3>${t.games === 1 ? "Last game" : `Last ${t.games} games`}</h3><span>${t.wins}W ${t.games - t.wins}L</span></div>
      <div class="ov-form-stats">${cells.join("")}</div>
      <div class="ov-form-strip" aria-label="Oldest to newest; the bars are your scores">${strip}${streak}</div>
    </section>`;
}

// Riot profiles: counted from the loaded games. OP.GG profiles: OP.GG's own ranked season totals.
function overviewChampions(all) {
  if (isRiotProxyProfile() || !(currentProfileData.champions || []).length) {
    return {
      title: "Most played",
      note: all.total.games ? plural(all.total.games, "game") : "",
      list: all.champions.map((c) => ({ name: c.name, id: c.id, games: c.games, wr: tallyWinRate(c), kda: tallyKda(c) })),
    };
  }
  return {
    title: "Most played",
    note: "Ranked season",
    list: currentProfileData.champions.map((c) => ({ name: c.name, id: c.id, games: Number(c.play) || 0, wr: Math.round(c.winrate), kda: c.kda })),
  };
}

function overviewChampionsHtml(champs) {
  const rows = champs.list
    .slice(0, OVERVIEW_CHAMPS_SHOWN)
    .map((c) => {
      const tone = winRateTone(c.wr, c.games);
      return `
      <button type="button" class="ov-champ" data-champ="${escapeHtml(c.name)}" onclick="showChampionMatches(this.getAttribute('data-champ'))" title="Show the games on ${escapeHtml(c.name)}">
        ${statsChampIconHtml(c.name, c.id, 36)}
        <span class="ov-champ-name">${escapeHtml(c.name)}<small>${plural(c.games, "game")} &bull; ${escapeHtml(String(c.kda))} KDA</small></span>
        <span class="ov-champ-wr wr-${tone}"${tone === "few" ? ` title="Only ${plural(c.games, "game")}: too few to judge"` : ""}>
          <b>${c.wr}%</b><i><i style="width:${c.wr}%"></i></i>
        </span>
      </button>`;
    })
    .join("");
  return `
    <section class="ov-panel ov-champs">
      <div class="ov-head"><h3>${champs.title}</h3><span>${champs.note}</span><button type="button" onclick="switchProfileSubTab('stats')">All stats</button></div>
      ${rows ? `<div class="ov-champs-list">${rows}</div>` : `<div class="ov-empty">No games loaded yet.</div>`}
    </section>`;
}

function overviewGamesHtml() {
  const anyRated = allLoadedMatches.slice(0, OVERVIEW_GAMES_SHOWN).some(matchRating); // keeps the columns in line
  const rows = allLoadedMatches
    .slice(0, OVERVIEW_GAMES_SHOWN)
    .map((m, i) => {
      const r = matchResult(m);
      const role = isRiftMatch(m) ? normalizeStatsRole(m.position) : null;
      const icon = role && typeof ROLE_ICONS !== "undefined" ? ROLE_ICONS[STATS_ROLE_ICON_KEYS[role]] : "";
      const min = Math.round(matchSeconds(m) / 60);
      const sub = [escapeHtml(matchModeName(m)), min ? `${min} min` : "", matchTimeAgo(m)].filter(Boolean).join(" &bull; ");
      const rating = matchRating(m);
      const kda = m.deaths ? (((m.kills || 0) + (m.assists || 0)) / m.deaths).toFixed(1) + " KDA" : "Perfect KDA";
      return `
      <button type="button" class="ov-game ${r.cls}" onclick="openOverviewGame(${i})" title="Open match details">
        ${statsChampIconHtml(m.championName, m.championId, 36)}
        <span class="ov-game-main"><b>${r.label[0] + r.label.slice(1).toLowerCase()}</b><small>${sub}</small></span>
        ${icon ? `<img class="ov-game-role" src="${icon}" alt="${STATS_ROLE_NAMES[role]}" title="${STATS_ROLE_NAMES[role]}" />` : ""}
        ${rating ? `<span class="pg-score ${pgScoreClass(rating.score)}" title="Score out of 10 (#${rating.rank} of the game)">${rating.score.toFixed(1)}</span>` : anyRated ? `<span class="pg-score" style="visibility:hidden">0.0</span>` : ""}
        <span class="ov-game-kda"><b>${m.kills || 0} / ${m.deaths || 0} / ${m.assists || 0}</b><small>${r.cls === "remake" ? "Not counted" : kda}</small></span>
      </button>`;
    })
    .join("");
  return `
    <section class="ov-panel ov-games">
      <div class="ov-head"><h3>Latest games</h3><button type="button" onclick="openAllGames()">All games</button></div>
      ${rows || `<div class="ov-empty">No recent games found.</div>`}
    </section>`;
}

// Splash art of the champion they play most, and their main roles, in the profile header.
function renderProfileHeaderExtras(all) {
  const banner = document.getElementById("profHeaderBanner");
  const line = document.getElementById("profRolesLine");
  const top = all.champions[0] || (profileMastery && profileMastery.list[0]);
  const champ = top && typeof lolChampionById === "function" ? lolChampionById(top.id) : null;
  if (banner) {
    banner.style.setProperty(
      "--splash",
      champ ? `url("https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${String(champ.id).replace(/[^A-Za-z0-9]/g, "")}_0.jpg")` : "none",
    );
    banner.style.setProperty("--splash-y", (champ && SPLASH_FOCUS_Y[champ.id]) || "5%");
  }
  if (line) {
    const roles = STATS_ROLES.filter((r) => all.roleGames >= 5 && all.roles[r].games / all.roleGames >= 0.2)
      .sort((a, b) => all.roles[b].games - all.roles[a].games)
      .slice(0, 2)
      .map((r) => STATS_ROLE_NAMES[r]);
    line.textContent = roles.length ? `Plays ${roles.join(" and ")}` : "";
  }
}

function renderProfileOverview() {
  const box = document.getElementById("profOverviewContent");
  if (!box || !currentProfileData) return;
  const d = currentProfileData;
  const all = summarizeMatches(allLoadedMatches, d.puuid);
  const recent = summarizeMatches(all.games.slice(0, OVERVIEW_FORM_GAMES), d.puuid);
  renderProfileHeaderExtras(all);

  box.innerHTML = `
    <div class="ov-side">
      <section class="ov-panel ov-ranks">
        ${overviewRankHtml("Ranked Solo/Duo", d.soloTier, d.soloDivision, d.soloLP, d.soloWin, d.soloLose, d.ranksKnown, rankHistoryHtml(d.puuid, "solo"))}
        ${overviewRankHtml("Ranked Flex", d.flexTier, d.flexDivision, d.flexLP, d.flexWin, d.flexLose, d.ranksKnown, rankHistoryHtml(d.puuid, "flex"))}
      </section>
      <section class="ov-panel ov-masteries">
        <div class="ov-head"><h3>Mastery</h3>${profileMastery && profileMastery.list.length ? `<button type="button" onclick="openMasteryPage()">All champions</button>` : ""}</div>
        ${overviewMasteryHtml()}
      </section>
    </div>
    <div class="ov-main">
      ${recent.total.games ? overviewFormHtml(recent, all) : ""}
      <div class="ov-pair">
        ${overviewGamesHtml()}
        ${overviewChampionsHtml(overviewChampions(all))}
      </div>
    </div>`;
}

// ============================================================================
// League of Customs - Profile match history
// One row per game. A click opens the full scoreboard under the row; the numbers saved with the
// game show at once and the rest (levels, CS, runes, objectives) is filled in when it arrives.
// A number the app does not have is shown as "-", never as 0.
// ============================================================================

const MATCH_FIRST_PAGE = 10;
const MATCH_PAGE = 20;

const MATCH_VIEW = {
  queue: "ALL", // STATS_QUEUES id
  champ: "", // champion name
  openKey: "", // matchKey() of the open game
  details: {}, // matchKey -> { status: "loading" | "ready" | "failed", data }
  asked: "", // the last game asked for: an error answer does not say which game it is about
};

function matchKey(m) {
  return m.gameId || matchSignature(m);
}

function filteredMatches() {
  const queue = STATS_QUEUES.find((q) => q[0] === MATCH_VIEW.queue);
  return allLoadedMatches.filter((m) => (!queue || m.queue === queue[1]) && (!MATCH_VIEW.champ || m.championName === MATCH_VIEW.champ));
}

function resetMatchView() {
  Object.assign(MATCH_VIEW, { queue: "ALL", champ: "", openKey: "", details: {}, asked: "" });
}

function setMatchFilter(patch) {
  Object.assign(MATCH_VIEW, patch, { openKey: "" });
  visibleMatchesCount = MATCH_FIRST_PAGE;
  renderMatchCards();
}

// From a champion in the overview or the statistics: their games.
function showChampionMatches(name) {
  switchProfileSubTab("matches");
  setMatchFilter({ queue: "ALL", champ: name });
}

function renderMatchFilters() {
  const box = document.getElementById("profMatchFilters");
  if (!box) return;
  const count = (q) => allLoadedMatches.filter((m) => m.queue === q).length;
  const pill = (id, label, n) =>
    `<button type="button" class="stats-filter-pill ${MATCH_VIEW.queue === id ? "active" : ""}" onclick="setMatchFilter({ queue: '${id}' })">${label} (${n})</button>`;
  const champs = {};
  allLoadedMatches.forEach((m) => (champs[m.championName] = (champs[m.championName] || 0) + 1));
  const options = Object.keys(champs)
    .sort((a, b) => champs[b] - champs[a] || a.localeCompare(b))
    .map((c) => `<option value="${escapeHtml(c)}"${c === MATCH_VIEW.champ ? " selected" : ""}>${escapeHtml(c)} (${champs[c]})</option>`);
  box.innerHTML = `
    ${pill("ALL", "All", allLoadedMatches.length)}
    ${STATS_QUEUES.filter((q) => count(q[1])).map((q) => pill(q[0], q[1], count(q[1]))).join("")}
    <select class="mh-champ-filter" aria-label="Champion" onchange="setMatchFilter({ champ: this.value })">
      <option value="">All champions</option>${options.join("")}
    </select>`;
}

function updateMatchesSummaryPill() {
  const pill = document.getElementById("profMatchesSummaryPill");
  if (!pill) return;
  const s = summarizeMatches(filteredMatches());
  const parts = [];
  if (s.total.games) {
    parts.push(plural(s.total.games, "game"), `${s.total.wins}W ${s.total.games - s.total.wins}L (${tallyWinRate(s.total)}%)`, `${tallyKda(s.total)} KDA`);
  }
  if (s.remakes) parts.push(`${plural(s.remakes, "remake")} not counted`);
  pill.innerText = parts.join(" \u2022 ");
}

// ---------------------------------------------------------------------------
// Players of one game, whatever the source calls the fields. null = not known.
// ---------------------------------------------------------------------------
function matchPlayers(m, detail) {
  const num = (...v) => {
    const x = v.find((n) => typeof n === "number" && !isNaN(n));
    return x === undefined ? null : x;
  };
  const read = (p, teamId, win) => {
    const id = Number(p.championId || p.champId) || 0;
    return {
      name: p.gameName || p.riotIdGameName || p.summonerName || "Unknown",
      tag: p.tagLine || p.riotIdTagline || "",
      puuid: p.puuid || "",
      championId: id,
      champion: id ? lolChampionName(id) : p.championName || p.champName || "",
      role: normalizeStatsRole(p.position || p.teamPosition),
      teamId,
      win: !!win,
      k: p.kills || 0,
      d: p.deaths || 0,
      a: p.assists || 0,
      level: num(p.level, p.champLevel, p.championLevel),
      cs: num(p.cs, typeof p.totalMinionsKilled === "number" ? p.totalMinionsKilled + (p.neutralMinionsKilled || 0) : null),
      gold: num(p.gold, p.goldEarned),
      damage: num(p.damageDealt, p.totalDamageDealtToChampions),
      taken: num(p.damageTaken, p.totalDamageTaken),
      items: p.items || [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6],
      spells: (p.spells || [p.spell1Id || p.summoner1Id, p.spell2Id || p.summoner2Id]).map((s) => Number(s && typeof s === "object" ? s.id : s)).filter(Boolean),
      keystone: p.primaryRune || 0,
      subStyle: p.subRuneStyle || 0,
      mvp: p.opScoreRank === 1,
    };
  };
  let players = [];
  if (detail && Array.isArray(detail.teams) && detail.teams.length) {
    detail.teams.forEach((t) =>
      (t.participants || []).forEach((p) => players.push(read(p, String(t.key).toUpperCase() === "BLUE" ? 100 : 200, typeof p.win === "boolean" ? p.win : t.isWin))),
    );
  } else {
    players = (m.participants || []).map((p) => read(p, p.teamId, p.win));
  }
  // The profile's own row: by score, because old games keep the name the player had then.
  const mine = players.filter((p) => p.championId === Number(m.championId) && p.k === (m.kills || 0) && p.d === (m.deaths || 0) && p.a === (m.assists || 0));
  if (mine.length) {
    const me = mine[0];
    me.isMe = true;
    // The saved game knows these about its owner even before the details arrive.
    if (me.level === null) me.level = num(m.championLevel);
    if (me.cs === null) me.cs = num(m.cs);
    if (me.taken === null) me.taken = num(m.damageTaken);
    if (!me.spells.length) me.spells = [m.spell1Id, m.spell2Id].filter(Boolean);
    if (!me.keystone) Object.assign(me, { keystone: m.primaryRune || 0, subStyle: m.subRuneStyle || 0 });
    me.role = me.role || normalizeStatsRole(m.position);
  }
  return players;
}

function matchLoadoutHtml(spells, keystone, subStyle) {
  const ks = keystone ? lolRuneById(keystone) : null;
  const sub = subStyle ? lolRuneById(subStyle) : null;
  const img = (url, name, cls) => `<img${cls ? ` class="${cls}"` : ""} src="${url}" alt="" title="${escapeHtml(name)}">`;
  const spell = (id) => (lolSpellIconUrl(id) ? img(lolSpellIconUrl(id), (lolSpellById(id) || {}).name || "") : "<span></span>");
  return `<span class="pg-loadout">${spell(spells[0])}${spell(spells[1])}${ks ? img(lolRuneIconUrl(ks), ks.name, "pg-ks") : "<span></span>"}${sub ? img(lolRuneIconUrl(sub), sub.name, "pg-sub") : "<span></span>"}</span>`;
}

function matchItemsHtml(items) {
  let html = "";
  for (let i = 0; i < 7; i++) {
    const id = Number(items && items[i]) || 0;
    html += id
      ? `<img src="${lolItemIconUrl(id)}" alt="" data-item-tip="${id}" title="${escapeHtml(lolItemName(id))}" onerror="this.style.opacity='0.2'">`
      : `<span class="pg-item-empty"></span>`;
  }
  return html;
}

const matchNumber = (v) => (v === null || v === undefined ? "-" : Number(v).toLocaleString("en-US"));
const matchThousands = (v) => (v === null || v === undefined ? "-" : v >= 1000 ? (v / 1000).toFixed(1) + "k" : String(v));

// ---------------------------------------------------------------------------
// The open game
// ---------------------------------------------------------------------------
// cls: "win", "loss", "" (remake) or "all" (Arena: every player in one table, so no team share).
function matchTeamHtml(title, cls, players, all, objectives, minutes) {
  const maxDmg = Math.max(1, ...all.map((p) => p.damage || 0));
  const kills = players.reduce((s, p) => s + p.k, 0);
  const gold = players.reduce((s, p) => s + (p.gold || 0), 0);
  const order = players.every((p) => p.role) ? players.slice().sort((a, b) => STATS_ROLES.indexOf(a.role) - STATS_ROLES.indexOf(b.role)) : players;
  const rows = order.map((p) => {
    const known = p.name !== "Unknown" && p.tag;
    const name = `<span class="pg-name">${escapeHtml(p.name)}</span>`;
    return `
      <tr class="${p.isMe ? "pg-me" : ""}">
        <td><div class="pg-player">
          <img class="pg-champ" src="${lolChampionIconUrl(p.championId)}" alt="" title="${escapeHtml(p.champion)}">
          <span class="pg-lvl">${p.level || ""}</span>
          ${p.spells.length ? matchLoadoutHtml(p.spells, p.keystone, p.subStyle) : ""}
          <div class="pg-name-wrap">
            ${known && !p.isMe
              ? `<button type="button" class="mh-player-link" data-name="${escapeHtml(p.name)}" data-tag="${escapeHtml(p.tag)}" onclick="openMatchPlayer(this)" title="Open the profile of ${escapeHtml(p.name)}#${escapeHtml(p.tag)}">${name}</button>`
              : name}
            <span class="pg-role">${escapeHtml(p.champion)}${p.mvp ? " \u2022 MVP" : ""}</span>
          </div>
        </div></td>
        <td class="pg-kda"><b>${p.k}/${p.d}/${p.a}</b><small>${p.d ? ((p.k + p.a) / p.d).toFixed(2) : "Perfect"}${kills && cls !== "all" ? ` \u2022 ${Math.round(((p.k + p.a) / kills) * 100)}% KP` : ""}</small></td>
        <td class="pg-dmg"><span>${matchThousands(p.damage)}</span><i style="width:${Math.round(((p.damage || 0) / maxDmg) * 100)}%"></i></td>
        <td>${matchThousands(p.taken)}</td>
        <td>${matchNumber(p.cs)}${p.cs !== null && minutes ? `<small>${(p.cs / minutes).toFixed(1)}/m</small>` : ""}</td>
        <td>${matchThousands(p.gold)}</td>
        <td><div class="pg-items">${matchItemsHtml(p.items)}</div></td>
      </tr>`;
  });
  return `
    <div class="pg-team ${cls}">
      <div class="pg-team-head">${title} \u2022 ${kills} kills \u2022 ${matchThousands(gold)} gold${objectives}</div>
      <div class="pg-table-wrap"><table class="pg-table mh-table">
        <thead><tr><th>Player</th><th>KDA</th><th>Damage</th><th>Taken</th><th>CS</th><th>Gold</th><th>Items</th></tr></thead>
        <tbody>${rows.join("")}</tbody>
      </table></div>
    </div>`;
}

function matchBodyHtml(m) {
  const entry = MATCH_VIEW.details[matchKey(m)] || {};
  const players = matchPlayers(m, entry.data);
  const minutes = matchSeconds(m) / 60;
  const remake = isRemakeMatch(m);

  // What the rows above do not say. Only what this game's source reported.
  const fact = (label, value) => (value ? `<div class="mh-fact"><span>${label}</span><b>${value}</b></div>` : "");
  const facts = [
    fact("Damage", m.damageDealt && matchNumber(m.damageDealt)),
    fact("Damage per minute", m.damageDealt && minutes ? matchNumber(Math.round(m.damageDealt / minutes)) : ""),
    fact("Taken", m.damageTaken && matchNumber(m.damageTaken)),
    fact("Healing", m.heal && matchNumber(m.heal)),
    fact("Gold", m.gold && matchNumber(m.gold)),
    fact("Wards placed", isRiftMatch(m) && typeof m.wardsPlaced === "number" ? String(m.wardsPlaced) : ""),
    fact("Control wards", isRiftMatch(m) && typeof m.controlWards === "number" ? String(m.controlWards) : ""),
    fact("Best multi-kill", m.multiKill && escapeHtml(m.multiKill)),
  ].join("");

  const note =
    entry.status === "loading"
      ? `<p class="mh-note">Loading the full scoreboard...</p>`
      : entry.status === "failed"
        ? `<p class="mh-note">The full scoreboard could not be loaded.${players.length ? " These are the numbers saved with the game." : ""} <button type="button" onclick="requestMatchDetail('${escapeHtml(matchKey(m))}')">Try again</button></p>`
        : "";

  let teams = "";
  if (m.queue === "Arena") {
    // Many teams of two or three, which the sources do not tell apart: one list.
    if (players.length) teams = matchTeamHtml(`<b>All ${players.length} players</b>`, "all", players, players, "", minutes);
  } else {
    const me = players.find((p) => p.isMe);
    const mine = me ? me.teamId : 100;
    teams = [mine, mine === 100 ? 200 : 100]
      .map((id) => {
        const list = players.filter((p) => p.teamId === id);
        if (!list.length) return "";
        const t = ((entry.data && entry.data.teams) || []).find((x) => String(x.key).toUpperCase() === (id === 100 ? "BLUE" : "RED"));
        const obj = t && isRiftMatch(m) ? [[t.towerKills, "tower"], [t.dragonKills, "dragon"], [t.baronKills, "baron"]].filter((o) => o[0]).map((o) => ` \u2022 ${plural(o[0], o[1])}`).join("") : "";
        const result = remake ? "REMAKE" : list[0].win ? "VICTORY" : "DEFEAT";
        return matchTeamHtml(`<b>${result}</b> \u2022 ${id === 100 ? "Blue" : "Red"} side`, remake ? "" : list[0].win ? "win" : "loss", list, players, obj, minutes);
      })
      .join("");
  }
  return `${facts ? `<div class="mh-facts">${facts}</div>` : ""}${note}${teams}`;
}

function matchByKey(key) {
  return allLoadedMatches.find((m) => matchKey(m) === key);
}

function matchElement(key) {
  return Array.from(document.querySelectorAll(".mh-game")).find((el) => el.getAttribute("data-key") === key);
}

// Redraws only the open game, so the list does not jump.
function refreshMatchBody(key) {
  const m = matchByKey(key);
  const el = m && MATCH_VIEW.openKey === key ? matchElement(key) : null;
  if (el) el.querySelector(".mh-body").innerHTML = matchBodyHtml(m);
}

function requestMatchDetail(key) {
  const m = matchByKey(key);
  if (!m || !m.gameId || !currentProfileData || !window.chrome || !window.chrome.webview) return;
  MATCH_VIEW.details[key] = { status: "loading", data: null };
  MATCH_VIEW.asked = key;
  window.chrome.webview.postMessage(
    `get-game-detail:${m.gameId}|${m.createdAt || ""}|${currentProfileData.gameName}|${currentProfileData.tagLine}|${currentProfileData.region}`,
  );
  refreshMatchBody(key);
}

// The host's answer to get-game-detail. It may come after the player closed the game or opened another.
function handleGameDetail(data) {
  if (!data) return;
  const info = data.match && data.match.info;
  if (info && !(data.teams && data.teams.length)) {
    // An older proxy answers with Riot's own match object.
    const kills = (t, what) => (t.objectives && t.objectives[what] ? t.objectives[what].kills : 0);
    data.gameId = data.gameId || (data.match.metadata && data.match.metadata.matchId);
    data.teams = (info.teams || []).map((t) => ({
      key: t.teamId === 100 ? "BLUE" : "RED",
      isWin: !!t.win,
      towerKills: kills(t, "tower"),
      dragonKills: kills(t, "dragon"),
      baronKills: kills(t, "baron"),
      participants: (info.participants || [])
        .filter((p) => p.teamId === t.teamId)
        .map((p) => {
          const styles = (p.perks && p.perks.styles) || [];
          return Object.assign({}, p, {
            primaryRune: styles[0] && styles[0].selections && styles[0].selections[0] ? styles[0].selections[0].perk : 0,
            subRuneStyle: styles[1] ? styles[1].style : 0,
          });
        }),
    }));
  }
  const key = data.gameId || MATCH_VIEW.asked;
  const entry = MATCH_VIEW.details[key];
  if (!entry) return; // another profile's game
  const ok = !data.error && data.teams && data.teams.some((t) => (t.participants || []).length);
  if (!ok && entry.status !== "loading") return;
  MATCH_VIEW.details[key] = { status: ok ? "ready" : "failed", data: ok ? data : null };
  refreshMatchBody(key);
}

function toggleMatch(key) {
  const opening = MATCH_VIEW.openKey !== key;
  const m = matchByKey(key);
  document.querySelectorAll(".mh-game.open").forEach((el) => {
    el.classList.remove("open");
    el.querySelector(".mh-row").setAttribute("aria-expanded", "false");
    el.querySelector(".mh-body").innerHTML = "";
  });
  MATCH_VIEW.openKey = opening ? key : "";
  const el = opening && m ? matchElement(key) : null;
  if (!el) return;
  el.classList.add("open");
  el.querySelector(".mh-row").setAttribute("aria-expanded", "true");
  const entry = MATCH_VIEW.details[key];
  if (!entry || entry.status === "failed") requestMatchDetail(key);
  refreshMatchBody(key);
}

function onMatchRowKey(e, el) {
  if (e.target !== el || (e.key !== "Enter" && e.key !== " ")) return;
  e.preventDefault();
  el.click();
}

function openMatchPlayer(el) {
  loadFavoriteProfile(el.getAttribute("data-name"), el.getAttribute("data-tag"), currentProfileData && currentProfileData.region);
}

// From the overview: the same game, open, in the full list.
function openOverviewGame(idx) {
  const m = allLoadedMatches[idx];
  if (!m) return;
  switchProfileSubTab("matches");
  setMatchFilter({ queue: "ALL", champ: "" });
  toggleMatch(matchKey(m));
  const el = matchElement(matchKey(m));
  if (el && el.scrollIntoView) el.scrollIntoView({ block: "start" });
}

function openAllGames() {
  switchProfileSubTab("matches");
  setMatchFilter({ queue: "ALL", champ: "" });
}

// ---------------------------------------------------------------------------
// The list
// ---------------------------------------------------------------------------
function matchRowHtml(m) {
  const key = matchKey(m);
  const r = matchResult(m);
  const open = MATCH_VIEW.openKey === key;
  const k = m.kills || 0, d = m.deaths || 0, a = m.assists || 0;
  const sec = Math.round(matchSeconds(m));
  const kp = matchKillParticipation(m, currentProfileData && currentProfileData.puuid);
  const role = isRiftMatch(m) ? normalizeStatsRole(m.position) : null;
  const roleIcon = role && typeof ROLE_ICONS !== "undefined" ? ROLE_ICONS[STATS_ROLE_ICON_KEYS[role]] : "";
  const kdaNote = r.cls === "remake" ? "Not counted" : [(d ? ((k + a) / d).toFixed(2) : "Perfect") + " KDA", kp === null ? "" : Math.round(kp) + "% KP"].filter(Boolean).join(" \u2022 ");
  const csm = sec && isRiftMatch(m) ? ` (${((m.cs || 0) / (sec / 60)).toFixed(1)}/m)` : "";
  const extra = [m.opScoreRank === 1 ? "MVP" : "", m.multiKill || ""].filter(Boolean).map((t) => `<em>${escapeHtml(t)}</em>`).join("");
  const parts = m.queue === "Arena" ? [] : m.participants || [];
  const side = (id) => parts.filter((p) => p.teamId === id).slice(0, 5).map((p) => `<img src="${lolChampionIconUrl(p.championId)}" alt="" title="${escapeHtml((p.championName || "") + " - " + (p.gameName || ""))}" loading="lazy">`).join("");
  return `
    <article class="mh-game ${r.cls}${open ? " open" : ""}" data-key="${escapeHtml(key)}">
      <div class="mh-row" role="button" tabindex="0" aria-expanded="${open}" onclick="toggleMatch(this.parentElement.getAttribute('data-key'))" onkeydown="onMatchRowKey(event, this)">
        <div class="mh-result"><b>${r.label[0] + r.label.slice(1).toLowerCase()}</b><span>${escapeHtml(m.queue || "Normal")}</span><small>${[sec ? pgDuration(sec) : "", escapeHtml(matchTimeAgo(m))].filter(Boolean).join(" \u2022 ")}</small></div>
        <div class="mh-champ">
          <span class="mh-portrait"><img src="${lolChampionIconUrl(m.championId)}" alt="">${m.championLevel ? `<i>${m.championLevel}</i>` : ""}</span>
          ${matchLoadoutHtml([m.spell1Id, m.spell2Id], m.primaryRune, m.subRuneStyle)}
          <span class="mh-champ-name"><b>${escapeHtml(m.championName || "Unknown")}</b>${role ? `<small>${roleIcon ? `<img src="${roleIcon}" alt="">` : ""}${STATS_ROLE_NAMES[role]}</small>` : ""}</span>
        </div>
        <div class="mh-kda"><b>${k} / <u>${d}</u> / ${a}</b><small>${kdaNote}</small>${extra}</div>
        <div class="mh-nums"><span>${m.cs || 0} CS${csm}</span><small>${matchThousands(m.damageDealt || null)} damage</small></div>
        <div class="mh-items">${matchItemsHtml(m.items)}</div>
        <div class="mh-teams"><div>${side(100)}</div><div>${side(200)}</div></div>
        <svg class="mh-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
      </div>
      <div class="mh-body">${open ? matchBodyHtml(m) : ""}</div>
    </article>`;
}

function renderMatchCards() {
  const container = document.getElementById("profMatchesList");
  if (!container) return;
  renderMatchFilters();
  updateMatchesSummaryPill();
  const list = filteredMatches();
  container.innerHTML = list.length
    ? list.slice(0, visibleMatchesCount).map(matchRowHtml).join("")
    : `<div class="ov-empty">${allLoadedMatches.length ? "No loaded games match this filter." : "No recent games found for this player."}</div>`;
  const more = document.getElementById("profLoadMoreContainer");
  if (more) more.style.display = allLoadedMatches.length ? "block" : "none";
  refreshLoadMoreButtons();
}

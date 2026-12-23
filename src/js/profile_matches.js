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
  tab: "board", // what the open game shows: "board", "score", "time" or "map"
  details: {}, // matchKey -> { status: "loading" | "ready" | "failed", data }
  find: null, // a search by match ID: { id, status: "loading" | "found" | "failed", match }
  asked: "", // the last game asked for: an error answer does not say which game it is about
};

function matchKey(m) {
  return m.gameId || matchSignature(m);
}

function filteredMatches() {
  if (MATCH_VIEW.find) return MATCH_VIEW.find.match ? [MATCH_VIEW.find.match] : [];
  const queue = STATS_QUEUES.find((q) => q[0] === MATCH_VIEW.queue);
  return allLoadedMatches.filter((m) => (!queue || m.queue === queue[1]) && (!MATCH_VIEW.champ || m.championName === MATCH_VIEW.champ));
}

function resetMatchView() {
  Object.assign(MATCH_VIEW, { queue: "ALL", champ: "", openKey: "", details: {}, asked: "", find: null });
}

function setMatchFilter(patch) {
  Object.assign(MATCH_VIEW, { find: null }, patch, { openKey: "" });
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
      pid: num(p.participantId),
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
      vision: num(p.visionScore),
      objDmg: num(p.objectiveDamage, p.damageDealtToObjectives),
      questItem: num(p.questItem, p.roleBoundItem),
      runes: matchRunes(p),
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
    if (me.questItem === null) me.questItem = num(m.questItem);
    if (!me.runes) me.runes = m.runes || null;
    me.role = me.role || normalizeStatsRole(m.position);
  }
  if (players.length === 10 && isRiftMatch(m)) {
    const own = normalizeStatsRole(m.position);
    fillTeamRoles(players, !(detail && detail.source === "client"), (p) => p, mine[0], own && own.toLowerCase());
  }
  return players;
}

// { styles: [tree, tree], perks: [[id, number, number, number], ...], shards: [id, ...] } from the
// app's own format or from Riot's match object. null when the source only knew the keystone.
function matchRunes(p) {
  if (p.runes && Array.isArray(p.runes.perks) && p.runes.perks.length) return p.runes;
  const styles = p.perks && Array.isArray(p.perks.styles) ? p.perks.styles : [];
  if (!styles.length) return null;
  const s = p.perks.statPerks || {};
  return {
    styles: styles.map((x) => x.style),
    perks: styles.reduce((all, x) => all.concat((x.selections || []).map((r) => [r.perk, r.var1 || 0, r.var2 || 0, r.var3 || 0])), []),
    shards: [s.offense, s.flex, s.defense].filter(Boolean),
  };
}

// What each rune did in the game ("Total Damage Dealt: 1,204"). The sentences come from the game's own
// data and are kept per patch; without them the runes still show, only without their numbers.
const RUNE_STATS = { map: null, asked: false };

function loadRuneStats() {
  if (RUNE_STATS.map || RUNE_STATS.asked || typeof fetch !== "function") return;
  RUNE_STATS.asked = true;
  const patch = lolDdragonVersion();
  try {
    const saved = JSON.parse(localStorage.getItem("loc_rune_stats") || "null");
    if (saved && saved.map) RUNE_STATS.map = saved.map;
    if (saved && saved.patch === patch) return;
  } catch (e) {}
  fetch(`${CDRAGON_PLUGINS}/rcp-be-lol-game-data/global/default/v1/perks.json`)
    .then((r) => (r.ok ? r.json() : null))
    .then((list) => {
      if (!Array.isArray(list)) return;
      const map = {};
      list.forEach((r) => (map[r.id] = r.endOfGameStatDescs || []));
      RUNE_STATS.map = map;
      safeLocalStorageSet("loc_rune_stats", JSON.stringify({ patch, map }));
      if (MATCH_VIEW.openKey) refreshMatchBody(MATCH_VIEW.openKey);
    })
    .catch(() => {
      RUNE_STATS.asked = false; // offline: try again with the next game
    });
}

function runeStatText(perk) {
  const lines = (RUNE_STATS.map && RUNE_STATS.map[perk[0]]) || [];
  const out = [];
  lines.join("<br>").split(/<br>/i).forEach((line) => {
    const text = line.replace(/<[^>]*>/g, "").trim().replace(/^Total (\w)/i, (x, a) => a.toUpperCase());
    if (!/@eogvar\d@/.test(text)) return;
    const vars = (text.match(/@eogvar\d@/g) || []).map((v) => Number(perk[Number(v[7])]) || 0);
    if (vars.every((v) => !v)) return; // it did nothing, or the source has no number
    // Riot's text for Lethal Tempo repeats the uptime's seconds as its damage.
    if (perk[0] === 8008 && /^Damage/.test(text)) return;
    out.push(
      text
        .replace(/@eogvar(\d)@:@eogvar(\d)@/, (x, a, b) => `${perk[a] || 0}:${String(perk[b] || 0).padStart(2, "0")}`)
        .replace(/@eogvar(\d)@/g, (x, a) => Number(perk[a] || 0).toLocaleString("en-US")),
    );
  });
  return out.join(" \u2022 ");
}

function matchRunesHtml(me) {
  if (!me || (!me.runes && !me.keystone)) return "";
  const r = me.runes || { styles: [0, me.subStyle], perks: [[me.keystone]], shards: [] };
  const icon = (info) => `<img src="${lolRuneIconUrl(info)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`;
  const rows = (perks) =>
    perks
      .map((perk) => {
        const info = lolRuneById(perk[0]);
        if (!info) return "";
        const stat = runeStatText(perk);
        return `<li${perk === r.perks[0] ? ' class="mh-ks"' : ""}>${icon(info)}<span><b>${escapeHtml(info.name)}</b>${stat ? `<small title="${escapeHtml(stat)}">${escapeHtml(stat)}</small>` : ""}</span></li>`;
      })
      .join("");
  const tree = (id) => {
    const info = id ? lolRuneById(id) : null;
    return info ? `<h4>${icon(info)}${escapeHtml(info.name)}</h4>` : "";
  };
  const shards = (r.shards || []).map(lolRuneById).filter(Boolean);
  return `
    <div class="mh-runes">
      <div>${tree(r.styles[0])}<ul>${rows(r.perks.slice(0, 4))}</ul></div>
      <div>${tree(r.styles[1])}<ul>${rows(r.perks.slice(4, 6))}</ul>
        ${shards.length ? `<p class="mh-shards">${shards.map((s) => `<span>${icon(s)}${escapeHtml(s.name)}</span>`).join("")}</p>` : ""}
      </div>
    </div>`;
}

function matchLoadoutHtml(spells, keystone, subStyle) {
  const ks = keystone ? lolRuneById(keystone) : null;
  const sub = subStyle ? lolRuneById(subStyle) : null;
  const img = (url, name, cls) => `<img${cls ? ` class="${cls}"` : ""} src="${url}" alt="" title="${escapeHtml(name)}">`;
  const spell = (id) => (lolSpellIconUrl(id) ? img(lolSpellIconUrl(id), (lolSpellById(id) || {}).name || "") : "<span></span>");
  return `<span class="pg-loadout">${spell(spells[0])}${spell(spells[1])}${ks ? img(lolRuneIconUrl(ks), ks.name, "pg-ks") : "<span></span>"}${sub ? img(lolRuneIconUrl(sub), sub.name, "pg-sub") : "<span></span>"}</span>`;
}

// questItem: the role quest slot, shown after the trinket. Bot lane's boots move there after the quest.
function matchItemsHtml(items, questItem) {
  let html = "";
  for (let i = 0; i < 7; i++) {
    const id = Number(items && items[i]) || 0;
    html += id
      ? `<img src="${lolItemIconUrl(id)}" alt="" data-item-tip="${id}" title="${escapeHtml(lolItemName(id))}" onerror="this.style.opacity='0.2'">`
      : `<span class="pg-item-empty"></span>`;
  }
  const quest = Number(questItem) || 0;
  if (quest) {
    html += `<img class="mh-quest-item" src="${lolItemIconUrl(quest)}" alt="" data-item-tip="${quest}" title="Role quest slot: ${escapeHtml(lolItemName(quest))}" onerror="this.style.opacity='0.2'">`;
  }
  return html;
}

const matchNumber = (v) => (v === null || v === undefined ? "-" : Number(v).toLocaleString("en-US"));
const matchThousands = (v) => (v === null || v === undefined ? "-" : v >= 1000 ? (v / 1000).toFixed(1) + "k" : String(v));

// ---------------------------------------------------------------------------
// Rating: the same 0-10 score as the post-game report, so one game never gets two different grades
// ---------------------------------------------------------------------------
// Sets p.score, p.rank (1 = best of the game), p.badge (MVP: best of the winners, SVP: best of the
// losers) and p.lane. Needs the full scoreboard; see isRateable() for the games left out.
function rateMatchPlayers(m, players) {
  if (typeof analyzeGame !== "function" || !isRateable(m) || players.length < 4) return false;
  if (players.some((p) => p.damage === null || p.gold === null || p.cs === null)) return false;
  const list = players.map((p) => ({
    teamId: p.teamId, win: p.win, k: p.k, d: p.d, a: p.a, cs: p.cs, gold: p.gold, dmg: p.damage, taken: p.taken || 0,
    vision: p.vision || 0, objDmg: p.objDmg || 0, spells: p.spells, role: p.role ? p.role.toLowerCase() : null,
  }));
  if (isRiftMatch(m)) {
    [100, 200].forEach((id) => {
      // The client calls both bottom players "ADC" when it is not sure: the one with less CS supports.
      const bottom = list.filter((p) => p.teamId === id && p.role === "adc").sort((a, b) => a.cs - b.cs);
      if (bottom.length === 2 && !list.some((p) => p.teamId === id && p.role === "support")) bottom[0].role = "support";
    });
    inferRoles(list);
  }
  analyzeGame({ duration: matchSeconds(m), players: list }, "");
  list.forEach((r, i) => Object.assign(players[i], { score: r.score, rank: r.rank, badge: r.badge || "", lane: r.role, parts: r.parts }));
  return true;
}

const matchBadgeTitle = (p) =>
  p.badge === "MVP" ? "Best player of the winning team" : p.badge === "SVP" ? "Best player of the losing team" : "";

function matchScoreHtml(p) {
  if (typeof p.score !== "number") return "-";
  const rank = p.badge
    ? `<span class="pg-badge ${p.badge.toLowerCase()}" title="${matchBadgeTitle(p)} (#${p.rank} of the game)">${p.badge}</span>`
    : `<span class="pg-rank">#${p.rank}</span>`;
  return `<span class="pg-score ${pgScoreClass(p.score)}">${p.score.toFixed(1)}</span>${rank}`;
}

// Your score, and you next to the player on your lane in the other team.
function matchRatingHtml(m, players) {
  const me = players.find((p) => p.isMe);
  if (!me || typeof me.score !== "number") return "";
  const foe = isRiftMatch(m) && me.lane ? players.find((p) => p.teamId !== me.teamId && p.lane === me.lane) : null;
  const versus = (label, mine, theirs, show) => {
    if (mine === null || theirs === null) return "";
    const share = mine + theirs ? Math.round((mine / (mine + theirs)) * 100) : 50;
    return `<div class="mh-vs-row"><b class="${mine > theirs ? "up" : ""}">${show(mine)}</b><span>${label}<i style="--mine:${share}%"></i></span><b class="${theirs > mine ? "up" : ""}">${show(theirs)}</b></div>`;
  };
  const kda = (p) => (p.k + p.a) / Math.max(1, p.d);
  return `
    <div class="mh-rate">
      <div class="mh-rate-head">
        <span class="mh-ring ${pgScoreClass(me.score)}" style="--score:${(me.score * 10).toFixed(0)}%" title="Score from 0 to 10: KDA, kill participation, damage dealt and taken, vision, CS, deaths and objectives, compared with the other players of this game"><b>${me.score.toFixed(1)}</b></span>
        <span><b>${me.badge ? `<em class="pg-badge ${me.badge.toLowerCase()}">${me.badge}</em>` : ""}#${me.rank} of ${players.length}</b><small>${me.badge ? matchBadgeTitle(me) : "Rank in this game"}</small></span>
      </div>
      ${foe ? `
      <div class="mh-vs">
        <div class="mh-vs-names"><span><img src="${lolChampionIconUrl(me.championId)}" alt="">${escapeHtml(me.champion)}</span><span>${escapeHtml(foe.champion)}<img src="${lolChampionIconUrl(foe.championId)}" alt=""></span></div>
        ${versus("Score", me.score, foe.score, (v) => v.toFixed(1))}
        ${versus("KDA", kda(me), kda(foe), (v) => v.toFixed(2))}
        ${versus("Damage", me.damage, foe.damage, matchThousands)}
        ${versus("Gold", me.gold, foe.gold, matchThousands)}
        ${versus("CS", me.cs, foe.cs, String)}
      </div>` : ""}
    </div>`;
}

// ---------------------------------------------------------------------------
// The open game
// ---------------------------------------------------------------------------
// The client's own match history icons: two strips of seven, cut by position.
const MATCH_ICON_STRIPS = {
  objectives: `${CDRAGON_PLUGINS}/rcp-fe-lol-match-history/global/default/right_icons_grub.png`,
  stats: `${CDRAGON_PLUGINS}/rcp-fe-lol-match-history/global/default/icons.png`,
};
const MATCH_ICONS = {
  tower: ["objectives", 0], inhibitor: ["objectives", 1], baron: ["objectives", 2], dragon: ["objectives", 3],
  herald: ["objectives", 4], grub: ["objectives", 6], kills: ["stats", 0], cs: ["stats", 1], gold: ["stats", 2],
};

function matchIconHtml(name) {
  const [strip, n] = MATCH_ICONS[name];
  return `<i class="mh-icon" style="background-image:url('${MATCH_ICON_STRIPS[strip]}');background-position:0 ${((n / 6) * 100).toFixed(2)}%"></i>`;
}

// One picture per number of an open game: the game's own stat icons and wards.
const MATCH_FACT_ICONS = {
  damage: "ad", dpm: "tactical_damage", taken: "armor", heal: "hpregen", gold: "gold",
  vision: 3363, wards: 3340, control: 2055,
};

function matchFactIconUrl(name) {
  const icon = MATCH_FACT_ICONS[name];
  if (typeof icon === "number") return lolItemIconUrl(icon);
  const html = icon && typeof STAT_ICONS !== "undefined" ? STAT_ICONS[icon] : "";
  const m = /src="([^"]+)"/.exec(html || "");
  return m ? m[1] : "";
}

function matchFactIconHtml(name) {
  if (MATCH_ICONS[name] && !MATCH_FACT_ICONS[name]) return matchIconHtml(name);
  const url = matchFactIconUrl(name);
  return url ? `<img class="${typeof MATCH_FACT_ICONS[name] === "number" ? "is-item" : ""}" src="${url}" alt="" onerror="this.style.visibility='hidden'">` : `<i class="mh-icon"></i>`;
}

// [[icon, count, "9 towers"], ...] for one team's header.
function matchObjectives(t) {
  if (!t) return [];
  return [
    ["tower", t.towerKills, "tower"], ["inhibitor", t.inhibitorKills, "inhibitor"], ["dragon", t.dragonKills, "dragon"],
    ["baron", t.baronKills, "baron"], ["herald", t.heraldKills, "Rift Herald"], ["grub", t.grubKills, "Voidgrub"],
  ].filter((o) => o[1]).map((o) => [o[0], o[1], plural(o[1], o[2])]);
}

// ARAM and Arena have no wards: every player is at 0 there, so the column stays away.
const showsVision = (players) => players.some((p) => p.vision > 0);

// cls: "win", "loss", "" (remake) or "all" (Arena: every player in one table, so no team share).
function matchTeamHtml(title, cls, players, all, objectives, minutes, actions) {
  const rated = all.some((p) => typeof p.score === "number");
  const maxDmg = Math.max(1, ...all.map((p) => p.damage || 0));
  const maxTaken = Math.max(1, ...all.map((p) => p.taken || 0));
  const vision = showsVision(all);
  const kills = players.reduce((s, p) => s + p.k, 0);
  const gold = players.reduce((s, p) => s + (p.gold || 0), 0);
  const order = matchLaneOrder(players);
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
            <span class="pg-role">${escapeHtml(p.champion)}${p.mvp && !rated ? " \u2022 MVP" : ""}</span>
          </div>
        </div></td>
        ${rated ? `<td class="mh-score">${matchScoreHtml(p)}</td>` : ""}
        <td class="pg-kda"><b>${p.k}/${p.d}/${p.a}</b><small>${p.d ? ((p.k + p.a) / p.d).toFixed(2) : "Perfect"}${kills && cls !== "all" ? ` \u2022 ${Math.round(((p.k + p.a) / kills) * 100)}% KP` : ""}</small></td>
        <td class="pg-dmg"><span>${matchThousands(p.damage)}</span><i style="width:${Math.round(((p.damage || 0) / maxDmg) * 100)}%"></i></td>
        <td class="pg-dmg mh-taken"><span>${matchThousands(p.taken)}</span><i style="width:${Math.round(((p.taken || 0) / maxTaken) * 100)}%"></i></td>
        <td>${matchNumber(p.cs)}${p.cs !== null && minutes ? `<small>${(p.cs / minutes).toFixed(1)}/m</small>` : ""}</td>
        <td>${matchThousands(p.gold)}</td>
        ${vision ? `<td>${matchNumber(p.vision)}${p.vision !== null && minutes ? `<small>${(p.vision / minutes).toFixed(1)}/m</small>` : ""}</td>` : ""}
        <td><div class="pg-items">${matchItemsHtml(p.items, p.questItem)}</div></td>
      </tr>`;
  });
  return `
    <div class="pg-team ${cls}">
      <div class="pg-team-head mh-team-head"><span>${title}</span>${[["kills", kills, plural(kills, "kill")], ["gold", matchThousands(gold), "Gold"], ...objectives]
        .map((o) => `<span class="mh-obj" title="${o[2]}">${matchIconHtml(o[0])}${o[1]}</span>`)
        .join("")}${actions || ""}</div>
      <div class="pg-table-wrap"><table class="pg-table mh-table">
        <thead><tr><th class="c-player">Player</th>${rated ? `<th class="c-score">Score</th>` : ""}<th class="c-kda">KDA</th><th class="c-bar">Damage</th><th class="c-bar">Taken</th><th class="c-num">CS</th><th class="c-num">Gold</th>${vision ? `<th class="c-num">Vision</th>` : ""}<th class="c-items">Items</th></tr></thead>
        <tbody>${rows.join("")}</tbody>
      </table></div>
    </div>`;
}

// Top to support, when every lane is known.
function matchLaneOrder(players) {
  const lane = (p) => STATS_ROLES.indexOf(String(p.lane || p.role || "").toUpperCase());
  return players.every((p) => lane(p) >= 0) ? players.slice().sort((a, b) => lane(a) - lane(b)) : players;
}

// A saved game without the player list still knows its owner's runes.
function matchOwner(m) {
  return { runes: m.runes || null, keystone: m.primaryRune || 0, subStyle: m.subRuneStyle || 0 };
}

function matchBodyHtml(m) {
  const entry = MATCH_VIEW.details[matchKey(m)] || {};
  const players = matchPlayers(m, entry.data);
  const minutes = matchSeconds(m) / 60;
  const remake = isRemakeMatch(m);
  const rated = rateMatchPlayers(m, players);
  const me = players.find((p) => p.isMe);

  // What the rows above do not say. Only what this game's source reported.
  const fact = (icon, label, value) => (value ? `<div class="mh-fact">${matchFactIconHtml(icon)}<div><span>${label}</span><b>${value}</b></div></div>` : "");
  const facts = [
    fact("damage", "Damage", m.damageDealt && matchNumber(m.damageDealt)),
    fact("dpm", "Damage / min", m.damageDealt && minutes ? matchNumber(Math.round(m.damageDealt / minutes)) : ""),
    fact("taken", "Damage taken", m.damageTaken && matchNumber(m.damageTaken)),
    fact("heal", "Healing", m.heal && matchNumber(m.heal)),
    fact("gold", "Gold", m.gold && matchNumber(m.gold)),
    fact("vision", "Vision score", isRiftMatch(m) && me && typeof me.vision === "number" ? String(me.vision) : ""),
    fact("wards", "Wards placed", isRiftMatch(m) && typeof m.wardsPlaced === "number" ? String(m.wardsPlaced) : ""),
    fact("control", "Control wards", isRiftMatch(m) && typeof m.controlWards === "number" ? String(m.controlWards) : ""),
    fact("kills", "Best multi-kill", m.multiKill && escapeHtml(m.multiKill)),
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
    if (players.length) teams = matchTeamHtml(`<b>All ${players.length} players</b>`, "all", players, players, [], minutes, matchImageButtons(m, entry));
  } else {
    const mine = me ? me.teamId : 100;
    teams = [mine, mine === 100 ? 200 : 100]
      .map((id, i) => {
        const list = players.filter((p) => p.teamId === id);
        if (!list.length) return "";
        const t = ((entry.data && entry.data.teams) || []).find((x) => String(x.key).toUpperCase() === (id === 100 ? "BLUE" : "RED"));
        const obj = isRiftMatch(m) ? matchObjectives(t) : [];
        const result = remake ? "REMAKE" : list[0].win ? "VICTORY" : "DEFEAT";
        return matchTeamHtml(`<b>${result}</b> \u2022 ${id === 100 ? "Blue" : "Red"} side`, remake ? "" : list[0].win ? "win" : "loss", list, players, obj, minutes, i ? "" : matchImageButtons(m, entry));
      })
      .join("");
  }
  const runes = matchRunesHtml(me || matchOwner(m));
  const top = facts || runes ? `<div class="mh-top"><div class="mh-facts">${facts}</div>${matchRatingHtml(m, players)}${runes}</div>` : "";
  const full = entry.status === "ready" && m.queue !== "Arena";
  const tabs = full ? [["board", "Scoreboard"], rated ? ["score", "Why these scores"] : null, isRiotMatchId(m.gameId) ? ["time", "Timeline"] : null, isRiotMatchId(m.gameId) && KILL_MAPS[m.map || (isRiftMatch(m) ? "Summoner's Rift" : "")] ? ["map", "Kill map"] : null].filter(Boolean) : [];
  const tab = tabs.some((t) => t[0] === MATCH_VIEW.tab) ? MATCH_VIEW.tab : "board";
  const idButton = matchIdButton(m);
  const tabBar = tabs.length > 1 ? `<div class="mh-tabs" role="tablist">${tabs.map(([id, label]) => `<button type="button" role="tab" aria-selected="${id === tab}" class="${id === tab ? "active" : ""}" onclick="setMatchTab('${id}')">${label}</button>`).join("")}</div>` : "";
  const bar = tabBar || idButton ? `<div class="mh-bar">${tabBar}${replayButtonHtml(m)}${idButton}</div>` : "";
  const content = tab === "score" ? matchScoreBreakdownHtml(m, players) : tab === "time" || tab === "map" ? `<div class="mh-timeline">${tab === "map" ? killMapHtml(m, players) : matchTimelineHtml(m, players)}</div>` : teams;
  return `${top}${note}${bar}${content}`;
}

function setMatchTab(tab, again) {
  MATCH_VIEW.tab = tab;
  const m = matchByKey(MATCH_VIEW.openKey);
  if ((tab === "time" || tab === "map") && m && (again || !TIMELINES[m.gameId])) requestMatchTimeline(m);
  refreshMatchBody(MATCH_VIEW.openKey);
}

function matchByKey(key) {
  const found = MATCH_VIEW.find && MATCH_VIEW.find.match;
  const last = typeof POSTGAME_STATE !== "undefined" && POSTGAME_STATE.match; // shown in Current Lobby after a game
  return allLoadedMatches.find((m) => matchKey(m) === key) || [found, last].find((m) => m && matchKey(m) === key);
}

// Your last game may be in Current Lobby and in the profile at the same time.
const matchElements = (key) => Array.from(document.querySelectorAll(".mh-game")).filter((el) => el.getAttribute("data-key") === key);
const matchElement = (key) => matchElements(key).pop();

// Redraws only the open game, so the list does not jump.
function refreshMatchBody(key) {
  const m = matchByKey(key);
  if (m && MATCH_VIEW.openKey === key) matchElements(key).forEach((el) => (el.querySelector(".mh-body").innerHTML = matchBodyHtml(m)));
}

function requestMatchDetail(key) {
  const m = matchByKey(key);
  if (!m || !m.gameId || !currentProfileData || !window.chrome || !window.chrome.webview) return;
  MATCH_VIEW.details[key] = { status: "loading", data: null };
  askMatchDetail(key, m.createdAt || "");
  refreshMatchBody(key);
}

function askMatchDetail(id, createdAt) {
  if (!currentProfileData || !window.chrome || !window.chrome.webview) return;
  MATCH_VIEW.asked = id;
  window.chrome.webview.postMessage(`get-game-detail:${id}|${createdAt}|${currentProfileData.gameName}|${currentProfileData.tagLine}|${matchRegion(id)}`);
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
  // Riot's full match comes along with the Worker's answer; older Workers leave these two out of the short one.
  const raw = (data.rawMatch && data.rawMatch.info && data.rawMatch.info.participants) || [];
  if (raw.length) {
    const byId = new Map(raw.map((p) => [p.puuid, p]));
    (data.teams || []).forEach((t) =>
      (t.participants || []).forEach((p) => {
        const full = byId.get(p.puuid);
        if (!full) return;
        if (p.questItem === undefined) p.questItem = full.roleBoundItem;
        if (!p.runes) p.runes = matchRunes(full);
        p.visionScore = full.visionScore;
        p.objectiveDamage = full.damageDealtToObjectives;
        p.participantId = full.participantId;
        p.position = p.position || full.teamPosition;
      }),
    );
  }
  const rawInfo = raw.length ? data.rawMatch.info : null;
  if (rawInfo) {
    Object.assign(data, { queueId: rawInfo.queueId, gameMode: rawInfo.gameMode, mapId: rawInfo.mapId });
    data.remake = raw.some((p) => p.gameEndedInEarlySurrender);
    (data.teams || []).forEach((t) => {
      const full = (rawInfo.teams || []).find((x) => x.teamId === (String(t.key).toUpperCase() === "BLUE" ? 100 : 200));
      const kills = (what) => (full && full.objectives && full.objectives[what] ? full.objectives[what].kills : 0);
      Object.assign(t, { inhibitorKills: kills("inhibitor"), heraldKills: kills("riftHerald"), grubKills: kills("horde") });
    });
  }
  delete data.rawMatch;
  const key = data.gameId || MATCH_VIEW.asked;
  const entry = MATCH_VIEW.details[key];
  if (!entry) return; // another profile's game
  const ok = !data.error && data.teams && data.teams.some((t) => (t.participants || []).length);
  if (!ok && entry.status !== "loading") return;
  MATCH_VIEW.details[key] = { status: ok ? "ready" : "failed", data: ok ? data : null };
  if (MATCH_VIEW.find && MATCH_VIEW.find.id === key && MATCH_VIEW.find.status === "loading") return finishMatchSearch(ok ? data : null);
  if (ok) learnFromDetail(key, data);
  refreshMatchBody(key);
}

// Games saved by older versions miss the role quest slot and most runes: complete the row too.
function learnFromDetail(key, data) {
  const m = matchByKey(key);
  const me = m ? matchPlayers(m, data).find((p) => p.isMe) : null;
  if (!me) return;
  if (m.questItem === undefined && me.questItem !== null) m.questItem = me.questItem;
  if (!m.runes && me.runes) m.runes = me.runes;
  const before = isRemakeMatch(m) + m.queue;
  if (m.queueId === undefined && data.queueId !== undefined) m.queueId = data.queueId;
  if (m.remake === undefined && data.remake !== undefined) m.remake = data.remake;
  fillMatchChampionNames(m);
  if (isRemakeMatch(m) + m.queue !== before) {
    renderProfileStats();
    renderMatchCards();
  }
  const el = matchElement(key);
  if (el) el.querySelector(".mh-items").innerHTML = matchItemsHtml(m.items, m.questItem);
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
  MATCH_VIEW.tab = "board";
  const shown = opening && m ? matchElements(key) : [];
  if (!shown.length) return;
  loadRuneStats();
  shown.forEach((el) => {
    el.classList.add("open");
    el.querySelector(".mh-row").setAttribute("aria-expanded", "true");
  });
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
  if (el.closest("#postGamePanel")) switchAppTab("profile");
  loadFavoriteProfile(el.getAttribute("data-name"), el.getAttribute("data-tag"), matchRegion(MATCH_VIEW.openKey));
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
  const kp = matchKillParticipation(m, m.owner || (currentProfileData && currentProfileData.puuid));
  const role = isRiftMatch(m) ? normalizeStatsRole(m.position) : null;
  const roleIcon = role && typeof ROLE_ICONS !== "undefined" ? ROLE_ICONS[STATS_ROLE_ICON_KEYS[role]] : "";
  const kdaNote = r.cls === "remake" ? "Not counted" : [(d ? ((k + a) / d).toFixed(2) : "Perfect") + " KDA", kp === null ? "" : Math.round(kp) + "% KP"].filter(Boolean).join(" \u2022 ");
  const csm = sec && isRiftMatch(m) ? ` (${((m.cs || 0) / (sec / 60)).toFixed(1)}/m)` : "";
  const rating = matchRowRatingHtml(m);
  const extra = [m.opScoreRank === 1 && !rating ? "MVP" : "", m.multiKill || ""].filter(Boolean).map((t) => `<em>${escapeHtml(t)}</em>`).join("");
  const parts = m.queue === "Arena" ? [] : m.participants || [];
  const side = (id) => parts.filter((p) => p.teamId === id).slice(0, 5).map((p) => `<img src="${lolChampionIconUrl(p.championId)}" alt="" title="${escapeHtml((p.championName || "") + " - " + (p.gameName || ""))}" loading="lazy">`).join("");
  return `
    <article class="mh-game ${r.cls}${open ? " open" : ""}" data-key="${escapeHtml(key)}">
      <div class="mh-row" role="button" tabindex="0" aria-expanded="${open}" onclick="toggleMatch(this.parentElement.getAttribute('data-key'))" onkeydown="onMatchRowKey(event, this)">
        <div class="mh-result"><b>${r.label[0] + r.label.slice(1).toLowerCase()}</b><span>${escapeHtml(matchModeName(m))}</span><small>${[sec ? pgDuration(sec) : "", escapeHtml(matchTimeAgo(m))].filter(Boolean).join(" \u2022 ")}</small></div>
        <div class="mh-champ">
          <span class="mh-portrait"><img src="${lolChampionIconUrl(m.championId)}" alt="">${m.championLevel ? `<i>${m.championLevel}</i>` : ""}</span>
          ${matchLoadoutHtml([m.spell1Id, m.spell2Id], m.primaryRune, m.subRuneStyle)}
          <span class="mh-champ-name"><b>${escapeHtml(m.championName || "Unknown")}</b>${role ? `<small>${roleIcon ? `<img src="${roleIcon}" alt="">` : ""}${STATS_ROLE_NAMES[role]}</small>` : ""}</span>
        </div>
        <div class="mh-rating">${rating}</div>
        <div class="mh-kda"><b>${k} / <u>${d}</u> / ${a}</b><small>${kdaNote}</small>${extra}</div>
        <div class="mh-nums"><span>${m.cs || 0} CS${csm}</span><small>${matchThousands(m.damageDealt || null)} damage</small></div>
        <div class="mh-items">${matchItemsHtml(m.items, m.questItem)}</div>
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
  renderMatchFindNote();
  const list = filteredMatches();
  container.innerHTML = list.length
    ? list.slice(0, visibleMatchesCount).map(matchRowHtml).join("")
    : MATCH_VIEW.find
      ? ""
      : `<div class="ov-empty">${allLoadedMatches.length ? "No loaded games match this filter." : "No recent games found for this player."}</div>`;
  const more = document.getElementById("profLoadMoreContainer");
  if (more) more.style.display = allLoadedMatches.length && !MATCH_VIEW.find ? "block" : "none";
  refreshLoadMoreButtons();
  requestMatchRatings();
}

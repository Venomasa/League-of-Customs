// ============================================================================
// League of Customs - Post-Game Analysis
// After every game: full scoreboard, a 0-10
// performance score per player with MVP / SVP, your grade, comparison with your
// lane opponent and concrete tips from your own numbers.
// Data: LCU end-of-game stats block + match details from the client's history.
// ============================================================================

const POSTGAME_STATE = {
  requestId: 0,
  result: null, // analyzed game
  loading: false,
  error: null,
  retries: 0,
  hidden: false,
  lastGameId: 0,
};

const POSTGAME_HISTORY_KEY = "loc_postgame_history";
const ROLE_ORDER = ["top", "jungle", "mid", "adc", "support"];
const ROLE_LABEL = { top: "Top", jungle: "Jungle", mid: "Mid", adc: "ADC", support: "Support" };
// Expected CS per minute for a solid game, by role (lane minions + jungle camps).
const CSM_TARGET = { top: 7, jungle: 5.8, mid: 7.5, adc: 8, support: 0 };

// ---------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------
function num(v) {
  const n = Number(v);
  return isFinite(n) ? n : 0;
}

function pgPositionFrom(raw) {
  const p = String(raw || "").toUpperCase();
  if (p === "TOP") return "top";
  if (p === "JUNGLE") return "jungle";
  if (p === "MIDDLE" || p === "MID") return "mid";
  if (p === "BOTTOM" || p === "BOT" || p === "ADC" || p === "CARRY") return "adc";
  if (p === "UTILITY" || p === "SUPPORT") return "support";
  return null;
}

// Match details from /lol-match-history/v1/games/{id}
function normalizeMatchDetails(game) {
  if (!game || !Array.isArray(game.participants) || !game.participants.length) return null;
  const idents = {};
  (game.participantIdentities || []).forEach((pi) => {
    if (pi && pi.player) idents[pi.participantId] = pi.player;
  });
  const teamWin = {};
  (game.teams || []).forEach((t) => (teamWin[t.teamId] = t.win === "Win" || t.win === true));

  const players = game.participants.map((p) => {
    const st = p.stats || {};
    const id = idents[p.participantId] || {};
    return {
      puuid: id.puuid || "",
      name: id.gameName || id.summonerName || "Player",
      tag: id.tagLine || "",
      teamId: num(p.teamId),
      win: st.win !== undefined ? !!st.win : !!teamWin[p.teamId],
      championId: num(p.championId),
      spells: [num(p.spell1Id), num(p.spell2Id)],
      role: null, // the client's old lane guess is too often wrong, see lolAssignRoles()
      k: num(st.kills),
      d: num(st.deaths),
      a: num(st.assists),
      cs: num(st.totalMinionsKilled) + num(st.neutralMinionsKilled),
      gold: num(st.goldEarned),
      dmg: num(st.totalDamageDealtToChampions),
      taken: num(st.totalDamageTaken),
      vision: num(st.visionScore),
      wards: num(st.wardsPlaced),
      wardsKilled: num(st.wardsKilled),
      controlWards: num(st.visionWardsBoughtInGame),
      objDmg: num(st.damageDealtToObjectives),
      level: num(st.champLevel),
      items: [st.item0, st.item1, st.item2, st.item3, st.item4, st.item5, st.item6].map(num),
      questItem: num(st.roleBoundItem),
      keystone: num(st.perk0),
      subStyle: num(st.perkSubStyle),
    };
  });
  return {
    gameId: num(game.gameId),
    duration: num(game.gameDuration),
    queueId: num(game.queueId),
    gameMode: game.gameMode || "",
    createdAt: num(game.gameCreation),
    remake: earlySurrender(game.participants),
    players,
  };
}

// Riot's own remake mark (gameEndedInEarlySurrender); undefined when the client does not send it.
function earlySurrender(participants) {
  const marks = participants.map((p) => (p.stats || {}).gameEndedInEarlySurrender).filter((v) => typeof v === "boolean");
  return marks.length ? marks.some(Boolean) : undefined;
}

// End-of-game stats block from /lol-end-of-game/v1/eog-stats-block
function normalizeEog(eog) {
  if (!eog || !Array.isArray(eog.teams) || !eog.teams.length) return null;
  const players = [];
  eog.teams.forEach((t) => {
    (t.players || []).forEach((p) => {
      const st = p.stats || {};
      const items = Array.isArray(p.items) ? p.items.map(num) : [0, 1, 2, 3, 4, 5, 6].map((i) => num(st["ITEM" + i]));
      players.push({
        puuid: p.puuid || "",
        name: p.riotIdGameName || p.gameName || p.summonerName || "Player",
        tag: p.riotIdTagLine || p.tagLine || "",
        teamId: num(p.teamId || t.teamId),
        win: t.isWinningTeam !== undefined ? !!t.isWinningTeam : num(st.WIN) > 0,
        championId: num(p.championId),
        spells: [num(p.spell1Id), num(p.spell2Id)],
        role: pgPositionFrom(p.detectedTeamPosition) || pgPositionFrom(p.selectedPosition),
        k: num(st.CHAMPIONS_KILLED),
        d: num(st.NUM_DEATHS),
        a: num(st.ASSISTS),
        cs: num(st.MINIONS_KILLED) + num(st.NEUTRAL_MINIONS_KILLED),
        gold: num(st.GOLD_EARNED),
        dmg: num(st.TOTAL_DAMAGE_DEALT_TO_CHAMPIONS),
        taken: num(st.TOTAL_DAMAGE_TAKEN),
        vision: num(st.VISION_SCORE),
        wards: num(st.WARD_PLACED),
        wardsKilled: num(st.WARD_KILLED),
        controlWards: num(st.VISION_WARDS_BOUGHT_IN_GAME),
        objDmg: num(st.TOTAL_DAMAGE_DEALT_TO_OBJECTIVES || st.TOTAL_DAMAGE_DEALT_TO_BUILDINGS),
        level: num(st.LEVEL),
        items,
        keystone: num(st.PERK0 || p.perk0),
        subStyle: num(st.PERK_SUB_STYLE || p.perkSubStyle),
      });
    });
  });
  return {
    gameId: num(eog.gameId),
    duration: num(eog.gameLength),
    queueId: num(eog.queueId) || { RANKED_SOLO_5x5: 420, RANKED_FLEX_SR: 440, NORMAL: 400, ARAM_UNRANKED_5x5: 450 }[eog.queueType] || 0,
    gameMode: eog.gameMode || "",
    createdAt: Date.now(),
    remake: typeof eog.gameEndedInEarlySurrender === "boolean" ? eog.gameEndedInEarlySurrender : undefined,
    players,
  };
}

// Prefer full match details; take positions from the end-of-game block when it has them.
function mergeGameSources(eog, game) {
  const fromGame = normalizeMatchDetails(game);
  const fromEog = normalizeEog(eog);
  const base = fromGame || fromEog;
  if (!base) return null;
  if (fromGame && fromEog) {
    const eogByPuuid = {};
    fromEog.players.forEach((p) => p.puuid && (eogByPuuid[p.puuid] = p));
    fromGame.players.forEach((p) => {
      const e = eogByPuuid[p.puuid];
      if (e && e.role) p.role = e.role;
      if (e && !p.keystone && e.keystone) p.keystone = e.keystone;
      if (e && !p.subStyle && e.subStyle) p.subStyle = e.subStyle;
    });
  }
  if (lolMode(base.queueId, base.gameMode).lanes) inferRoles(base.players);
  else base.players.forEach((p) => (p.role = ""));
  return base;
}

// The end-of-game block names the positions; what is missing comes from the game itself.
function inferRoles(players) {
  [100, 200].forEach((teamId) => {
    const team = players.filter((p) => p.teamId === teamId);
    const known = team.map((p) => p.role).filter(Boolean);
    if (known.length === 5 && new Set(known).size === 5) return;
    const distinct = new Set(known).size === known.length;
    const roles = lolAssignRoles(team.map((p) => Object.assign({}, p, { fixed: distinct ? p.role : null })));
    team.forEach((p, i) => {
      if (roles) p.role = roles[i];
      else p.role = p.role || lolProvenRole(p);
    });
  });
}

// ---------------------------------------------------------------------------
// Analysis
// ---------------------------------------------------------------------------
function percentileRanks(values) {
  // 0 (worst) .. 1 (best); ties share the average rank.
  const n = values.length;
  if (n <= 1) return values.map(() => 0.5);
  const sorted = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const out = new Array(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && sorted[j + 1].v === sorted[i].v) j++;
    const rank = (i + j) / 2 / (n - 1);
    for (let k = i; k <= j; k++) out[sorted[k].i] = rank;
    i = j + 1;
  }
  return out;
}

// What the score is made of: [key, label, share for most roles, share for supports].
const SCORE_PARTS = [
  ["kda", "KDA", 0.24, 0.24],
  ["kp", "Kill part.", 0.18, 0.18],
  ["fight", "Damage", 0.2, 0.1],
  ["vision", "Vision", 0.08, 0.24],
  ["cs", "CS", 0.12, 0],
  ["deaths", "Few deaths", 0.12, 0.12],
  ["obj", "Objectives", 0.06, 0.12],
];

function analyzeGame(game, myPuuid) {
  if (!game || !game.players.length) return null;
  const mins = Math.max(1, game.duration / 60);
  const players = game.players;
  const teamTotals = {};
  players.forEach((p) => {
    const t = (teamTotals[p.teamId] = teamTotals[p.teamId] || { kills: 0, deaths: 0, dmg: 0, gold: 0 });
    t.kills += p.k;
    t.deaths += p.d;
    t.dmg += p.dmg;
    t.gold += p.gold;
  });

  players.forEach((p) => {
    const t = teamTotals[p.teamId];
    p.kda = (p.k + p.a) / Math.max(1, p.d);
    p.kp = t.kills ? (p.k + p.a) / t.kills : 0;
    p.dmgShare = t.dmg ? p.dmg / t.dmg : 0;
    p.goldShare = t.gold ? p.gold / t.gold : 0;
    p.csm = p.cs / mins;
    p.vpm = p.vision / mins;
    p.dpm = p.dmg / mins;
    p.isMe = !!myPuuid && p.puuid === myPuuid;
  });

  // Role-aware composite: supports are judged on vision instead of farm.
  const rKda = percentileRanks(players.map((p) => p.kda));
  const rKp = percentileRanks(players.map((p) => p.kp));
  const rDmg = percentileRanks(players.map((p) => p.dmgShare));
  const rVis = percentileRanks(players.map((p) => p.vpm));
  const rCs = percentileRanks(players.map((p) => p.csm));
  const rDeaths = percentileRanks(players.map((p) => -p.d));
  const rObj = percentileRanks(players.map((p) => p.objDmg));
  // Tanks do little damage: what a player absorbed for each death counts for a quarter of the fighting part.
  const tanked = players.some((p) => p.taken > 0);
  const rTank = percentileRanks(players.map((p) => (p.taken || 0) / Math.max(1, p.d)));
  const rFight = rDmg.map((r, i) => (tanked ? 0.75 * r + 0.25 * rTank[i] : r));
  players.forEach((p, i) => {
    const ranks = { kda: rKda, kp: rKp, fight: rFight, vision: rVis, cs: rCs, deaths: rDeaths, obj: rObj };
    p.parts = SCORE_PARTS.map(([key, label, share, supportShare]) => {
      const max = (p.role === "support" ? supportShare : share) * 9.5;
      return { key, label, max, got: max * ranks[key][i] };
    });
    p.score = Math.max(0, Math.min(10, p.parts.reduce((sum, part) => sum + part.got, 0) + (p.win ? 0.5 : 0)));
  });

  const winners = players.filter((p) => p.win).sort((a, b) => b.score - a.score);
  const losers = players.filter((p) => !p.win).sort((a, b) => b.score - a.score);
  if (winners[0]) winners[0].badge = "MVP";
  if (losers[0]) losers[0].badge = "SVP";
  const ranked = players.slice().sort((a, b) => b.score - a.score);
  ranked.forEach((p, i) => (p.rank = i + 1));

  const me = players.find((p) => p.isMe) || null;
  const opponent = me && me.role ? players.find((p) => p.teamId !== me.teamId && p.role === me.role) || null : null;

  return {
    gameId: game.gameId,
    duration: game.duration,
    queueId: game.queueId,
    gameMode: game.gameMode,
    createdAt: game.createdAt,
    remake: typeof game.remake === "boolean" ? game.remake : game.duration > 0 && game.duration < 240,
    players,
    me,
    opponent,
    grade: me ? gradeFor(me.score) : null,
    tips: me ? buildTips(me, opponent, mins, lolMode(game.queueId, game.gameMode).lanes) : [],
  };
}

function gradeFor(score) {
  if (score >= 8.5) return "S+";
  if (score >= 7.5) return "S";
  if (score >= 6.5) return "A";
  if (score >= 5) return "B";
  if (score >= 3.5) return "C";
  return "D";
}

function fmtK(n) {
  return Math.abs(n) >= 1000 ? (n / 1000).toFixed(1) + "k" : String(Math.round(n));
}

function signed(n, f) {
  return (n >= 0 ? "+" : "-") + (f ? f(Math.abs(n)) : Math.abs(Math.round(n)));
}

// lanes: false in ARAM and the like, where there is nothing to ward, no dragon and dying often is normal.
function buildTips(me, opp, mins, lanes = true) {
  const tips = [];
  const role = me.role;
  const sup = role === "support";

  // Farm
  const target = CSM_TARGET[role];
  if (!sup && target) {
    if (me.csm < target * 0.8) {
      const missed = Math.round((target - me.csm) * mins);
      tips.push({ type: "bad", text: `Farm: ${me.csm.toFixed(1)} CS/min. ${ROLE_LABEL[role]} target is ${target}+. That's ~${missed} missed CS (~${fmtK(missed * 21)} gold). Catch side waves between fights.` });
    } else if (me.csm >= target) {
      tips.push({ type: "good", text: `Farm: ${me.csm.toFixed(1)} CS/min, at or above the ${target} target for ${ROLE_LABEL[role]}.` });
    }
  }

  // Deaths
  const dp10 = (me.d / mins) * 10;
  if (!lanes) {
    if (dp10 <= 3 && mins >= 12) tips.push({ type: "good", text: `Only ${me.d} death${me.d === 1 ? "" : "s"} in ${Math.round(mins)} minutes. Great survival.` });
  } else if (me.d >= 8 || (me.d >= 5 && dp10 >= 3)) {
    tips.push({ type: "bad", text: `Deaths: ${me.d} (${dp10.toFixed(1)} per 10 min). Each death gives ~300 gold plus lost farm and XP. Ward before pushing and track the enemy jungler.` });
  } else if (me.d <= 2 && mins >= 20) {
    tips.push({ type: "good", text: `Only ${me.d} death${me.d === 1 ? "" : "s"} in ${Math.round(mins)} minutes. Great survival.` });
  }

  // Kill participation
  const kpLow = !lanes ? 0.5 : role === "top" ? 0.3 : 0.4;
  if (me.kp < kpLow && !lanes) {
    tips.push({ type: "bad", text: `Kill participation ${Math.round(me.kp * 100)}%. You were missing from many of your team's fights.` });
  } else if (me.kp < kpLow) {
    tips.push({ type: "bad", text: `Kill participation ${Math.round(me.kp * 100)}%. You were missing from most fights; group for dragons and Baron after your lane is pushed.` });
  } else if (me.kp >= (lanes ? 0.65 : 0.8)) {
    tips.push({ type: "good", text: `Kill participation ${Math.round(me.kp * 100)}%. You were part of almost every fight.` });
  }

  // Damage efficiency
  if (!sup && me.goldShare > 0) {
    const eff = me.dmgShare / me.goldShare;
    if (eff >= 1.25) tips.push({ type: "good", text: `Damage efficiency: ${Math.round(me.dmgShare * 100)}% of team damage on ${Math.round(me.goldShare * 100)}% of team gold.` });
    else if (eff < 0.7 && role !== "jungle") tips.push({ type: "bad", text: `Damage: ${Math.round(me.dmgShare * 100)}% of team damage on ${Math.round(me.goldShare * 100)}% of team gold. Look for more trades and fight positioning.` });
  }

  // Vision
  const vTarget = sup ? 1.8 : 0.6;
  if (!lanes) {
    // no wards there
  } else if (me.vpm < vTarget * 0.75) {
    tips.push({ type: "bad", text: `Vision score ${me.vision} (${me.vpm.toFixed(2)}/min, aim for ${vTarget}+).${me.controlWards === 0 ? " You bought 0 control wards; one per back is cheap insurance." : ""}` });
  } else if (me.controlWards === 0 && mins >= 15) {
    tips.push({ type: "bad", text: "You bought 0 control wards. One per back denies enemy vision around objectives." });
  } else if (me.vpm >= vTarget * 1.3) {
    tips.push({ type: "good", text: `Vision score ${me.vision} (${me.vpm.toFixed(2)}/min). Excellent map control.` });
  }

  // Lane opponent
  if (opp) {
    tips.push({
      type: me.gold >= opp.gold ? "good" : "info",
      text: `vs lane opponent: ${signed(me.gold - opp.gold, fmtK)} gold, ${signed(me.cs - opp.cs)} CS, ${signed(me.dmg - opp.dmg, fmtK)} damage, ${signed(me.vision - opp.vision)} vision.`,
      vs: true,
    });
  }
  return tips;
}

// ---------------------------------------------------------------------------
// History (local, for your trend)
// ---------------------------------------------------------------------------
function loadPostGameHistory() {
  try {
    const arr = JSON.parse(localStorage.getItem(POSTGAME_HISTORY_KEY) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

function recordPostGame(res) {
  if (!res || !res.me || res.remake || !res.gameId || typeof localStorage === "undefined") return;
  const hist = loadPostGameHistory().filter((h) => h.gameId !== res.gameId);
  hist.unshift({
    gameId: res.gameId,
    t: res.createdAt || Date.now(),
    c: res.me.championId,
    w: res.me.win,
    s: Math.round(res.me.score * 10) / 10,
    kda: Math.round(res.me.kda * 100) / 100,
    csm: Math.round(res.me.csm * 10) / 10,
  });
  try {
    localStorage.setItem(POSTGAME_HISTORY_KEY, JSON.stringify(hist.slice(0, 30)));
  } catch (e) {}
}

// ---------------------------------------------------------------------------
// Requests and LCU flow
// ---------------------------------------------------------------------------
function requestPostGame(gameId) {
  if (!(typeof window !== "undefined" && window.chrome && window.chrome.webview)) return;
  POSTGAME_STATE.requestId++;
  POSTGAME_STATE.loading = true;
  POSTGAME_STATE.error = null;
  POSTGAME_STATE.hidden = false;
  renderPostGamePanel();
  window.chrome.webview.postMessage("get-post-game:" + JSON.stringify({ requestId: POSTGAME_STATE.requestId, gameId: gameId || 0 }));
}

function onPostGamePhase(phase, prev) {
  if (phase === "EndOfGame" && prev !== "EndOfGame") {
    POSTGAME_STATE.retries = 0;
    // The end-of-game block appears a moment after the phase changes.
    setTimeout(() => requestPostGame(0), 1500);
  } else if (phase === "ChampSelect" || phase === "InProgress") {
    POSTGAME_STATE.hidden = true;
    renderPostGamePanel();
  }
}

function handlePostGameMessage(data) {
  if (!data || data.postGameType !== "game") return;
  if (Number(data.requestId) !== POSTGAME_STATE.requestId) return;
  POSTGAME_STATE.loading = false;
  const merged = mergeGameSources(data.eog, data.game);
  if (!merged) {
    POSTGAME_STATE.error = data.error || "No finished game found yet";
    renderPostGamePanel();
    return;
  }
  const res = analyzeGame(merged, data.myPuuid);
  POSTGAME_STATE.result = res;
  POSTGAME_STATE.lastGameId = res ? res.gameId : 0;
  recordPostGame(res);
  renderPostGamePanel();
  // Right after a game the full match details may not be in history yet: retry for them.
  if (!data.game && data.eog && POSTGAME_STATE.retries < 3) {
    POSTGAME_STATE.retries++;
    const gid = Number(data.gameId) || 0;
    setTimeout(() => {
      if (POSTGAME_STATE.lastGameId === gid && !POSTGAME_STATE.hidden) requestPostGame(gid);
    }, 10000);
  }
}

function closePostGamePanel() {
  POSTGAME_STATE.hidden = true;
  renderPostGamePanel();
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
function pgDuration(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function pgScoreClass(score) {
  return score >= 7.5 ? "great" : score >= 5 ? "ok" : "low";
}

function renderPgTeam(res, teamId) {
  const team = res.players.filter((p) => p.teamId === teamId).sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
  if (!team.length) return "";
  const win = team[0].win;
  const maxDmg = Math.max(1, ...res.players.map((p) => p.dmg));
  const kills = team.reduce((s, p) => s + p.k, 0);
  const gold = team.reduce((s, p) => s + p.gold, 0);
  const rows = team
    .map((p) => {
      const items = p.items
        .concat(p.questItem || [])
        .map((id) => (id ? `<img src="${lolItemIconUrl(id)}" alt="" data-item-tip="${id}" title="${escapeHtml(lolItemName(id))}" onerror="this.style.visibility='hidden'">` : `<span class="pg-item-empty"></span>`))
        .join("");
      const ks = p.keystone ? lolRuneById(p.keystone) : null;
      const sub = p.subStyle ? lolRuneById(p.subStyle) : null;
      const loadout = `
          <div class="pg-loadout">
            ${p.spells.map((sid) => (lolSpellIconUrl(sid) ? `<img src="${lolSpellIconUrl(sid)}" alt="" title="${escapeHtml((lolSpellById(sid) || {}).name || "")}">` : `<span></span>`)).join("")}
            ${ks ? `<img class="pg-ks" src="${lolRuneIconUrl(ks)}" alt="" title="${escapeHtml(ks.name)}">` : ""}
            ${sub ? `<img class="pg-sub" src="${lolRuneIconUrl(sub)}" alt="" title="${escapeHtml(sub.name)}">` : ""}
          </div>`;
      const roleIcon = lolPositionIconUrl(p.role);
      return `
      <tr class="${p.isMe ? "pg-me" : ""}">
        <td><div class="pg-player">
          <img class="pg-champ" src="${lolChampionIconUrl(p.championId)}" alt="" title="${escapeHtml(lolChampionName(p.championId))}">
          <span class="pg-lvl">${p.level || ""}</span>
          ${loadout}
          <div class="pg-name-wrap">
            <span class="pg-name" title="${escapeHtml(p.name)}${p.tag ? "#" + escapeHtml(p.tag) : ""}">${escapeHtml(p.name)}</span>
            <span class="pg-role">${roleIcon ? `<img src="${roleIcon}" alt="">` : ""}${escapeHtml(ROLE_LABEL[p.role] || "")}</span>
          </div>
        </div></td>
        <td><span class="pg-score ${pgScoreClass(p.score)}">${p.score.toFixed(1)}</span>${p.badge ? `<span class="pg-badge ${p.badge.toLowerCase()}">${p.badge}</span>` : `<span class="pg-rank">#${p.rank}</span>`}</td>
        <td class="pg-kda"><b>${p.k}/${p.d}/${p.a}</b><small>${p.d === 0 ? "Perfect" : p.kda.toFixed(2) + ":1"} • ${Math.round(p.kp * 100)}% KP</small></td>
        <td class="pg-dmg"><span>${fmtK(p.dmg)}</span><i style="width:${Math.round((p.dmg / maxDmg) * 100)}%"></i></td>
        <td>${p.cs}<small>${p.csm.toFixed(1)}/m</small></td>
        <td>${fmtK(p.gold)}</td>
        <td>${p.vision}<small>${p.controlWards} pink</small></td>
        <td class="pg-items">${items}</td>
      </tr>`;
    })
    .join("");
  return `
    <div class="pg-team ${win ? "win" : "loss"}">
      <div class="pg-team-head"><b>${win ? "VICTORY" : "DEFEAT"}</b> • ${teamId === 100 ? "Blue" : "Red"} side • ${kills} kills • ${fmtK(gold)} gold</div>
      <div class="pg-table-wrap"><table class="pg-table">
        <thead><tr><th>Player</th><th>Score</th><th>KDA</th><th>Damage</th><th>CS</th><th>Gold</th><th>Vision</th><th>Items</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </div>`;
}

function renderPgTrend() {
  const hist = loadPostGameHistory().slice(0, 10);
  if (hist.length < 2) return "";
  const avg = hist.reduce((s, h) => s + h.s, 0) / hist.length;
  const wins = hist.filter((h) => h.w).length;
  const csm = hist.reduce((s, h) => s + h.csm, 0) / hist.length;
  return `<div class="pg-trend" title="Games analyzed by League of Customs on this PC">Last ${hist.length} analyzed: <b>${wins}W ${hist.length - wins}L</b> • avg score <b>${avg.toFixed(1)}</b> • ${csm.toFixed(1)} CS/min</div>`;
}

function renderPostGamePanel() {
  if (typeof document === "undefined") return;
  const el = document.getElementById("postGamePanel");
  if (!el) return;
  const st = POSTGAME_STATE;
  if (st.hidden || (!st.loading && !st.result && !st.error)) {
    el.style.display = "none";
    el.innerHTML = "";
    return;
  }
  el.style.display = "";
  const closeBtn = `<button type="button" class="pg-close" onclick="closePostGamePanel()" title="Hide">&times;</button>`;
  if (st.loading && !st.result) {
    el.innerHTML = `${closeBtn}<div class="pg-loading">Analyzing your last game...</div>`;
    return;
  }
  if (!st.result) {
    el.innerHTML = `${closeBtn}<div class="pg-loading pg-error">${escapeHtml(st.error || "No game data")}</div>`;
    return;
  }
  const r = st.result;
  const me = r.me;
  const mode = lolMode(r.queueId, r.gameMode).name;
  const header = me
    ? `
      <div class="pg-hero ${me.win ? "win" : "loss"}">
        <img class="pg-hero-champ" src="${lolChampionIconUrl(me.championId)}" alt="">
        <div class="pg-hero-text">
          <div class="pg-result">${r.remake ? "REMAKE" : me.win ? "VICTORY" : "DEFEAT"} <span>${escapeHtml(mode)} • ${pgDuration(r.duration)}</span></div>
          <div class="pg-hero-sub">${escapeHtml(lolChampionName(me.championId))}${me.role ? " • " + ROLE_LABEL[me.role] : ""} • ${me.k}/${me.d}/${me.a} • ${me.cs} CS • ${fmtK(me.dmg)} damage</div>
          ${renderPgTrend()}
        </div>
        <div class="pg-grade grade-${r.grade.replace("+", "plus")}" title="Performance score ${me.score.toFixed(1)}/10, rank #${me.rank} of ${r.players.length}">
          <b>${r.grade}</b><span>${me.score.toFixed(1)} • #${me.rank}${me.badge ? " " + me.badge : ""}</span>
        </div>
      </div>`
    : `<div class="pg-hero"><div class="pg-hero-text"><div class="pg-result">POST GAME <span>${escapeHtml(mode)} • ${pgDuration(r.duration)}</span></div></div></div>`;
  const tips = r.remake
    ? `<div class="pg-tips"><div class="pg-tip info">Remake: stats are not analyzed.</div></div>`
    : r.tips.length
      ? `<div class="pg-tips">${r.tips.map((t) => `<div class="pg-tip ${t.type}">${escapeHtml(t.text)}</div>`).join("")}</div>`
      : "";
  const myTeam = me ? me.teamId : 100;
  el.innerHTML = `
    ${closeBtn}
    ${header}
    ${tips}
    ${renderPgTeam(r, myTeam)}
    ${renderPgTeam(r, myTeam === 100 ? 200 : 100)}`;
}

if (typeof window !== "undefined") {
  window.onPostGamePhase = onPostGamePhase;
  window.handlePostGameMessage = handlePostGameMessage;
  window.closePostGamePanel = closePostGamePanel;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { normalizeMatchDetails, normalizeEog, mergeGameSources, inferRoles, analyzeGame, gradeFor, percentileRanks, buildTips };
}

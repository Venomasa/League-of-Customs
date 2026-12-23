// ============================================================================
// League of Customs - Current Lobby & Live Match Intel Engine (v0.7.1)
// ============================================================================

let _currentLobbyData = null;
let _isLobbyAutoRefresh = true;
let _lobbyPollInterval = null;

// ----------------------------------------------------------------------------
// Live LCU events (pushed by the desktop host over the client's WebSocket)
// ----------------------------------------------------------------------------
window._lcuLive = false;        // true while the event socket is connected to the client
window._lcuPhase = "None";      // last gameflow phase (Lobby, ChampSelect, InProgress, ...)
let _lcuRefreshTimer = null;
let _lcuRefreshDue = 0;

const LCU_PHASE_LABELS = {
  None: "In Menu",
  Lobby: "In Lobby",
  Matchmaking: "In Queue",
  ReadyCheck: "Match Found",
  ChampSelect: "Champion Select",
  GameStart: "Loading Game",
  InProgress: "In Game",
  Reconnect: "Reconnecting",
  WaitingForStats: "Waiting for Stats",
  PreEndOfGame: "Game Ending",
  EndOfGame: "Post Game",
};

function isLobbyPageActive() {
  const page = document.getElementById("pageCurrentLobby");
  return !!(page && page.classList.contains("active"));
}

// Coalesce bursts of events into one scan (scans look up every player's rank). A scan that is already
// due sooner stays: champion select sends events non-stop and would push it back forever.
function scheduleLobbyRefresh(delayMs) {
  const wanted = isLobbyPageActive() || (typeof overlayNeedsLobby === "function" && overlayNeedsLobby());
  if (!_isLobbyAutoRefresh || !wanted) return;
  const due = Date.now() + delayMs;
  if (_lcuRefreshTimer && _lcuRefreshDue <= due) return;
  if (_lcuRefreshTimer) clearTimeout(_lcuRefreshTimer);
  _lcuRefreshDue = due;
  _lcuRefreshTimer = setTimeout(() => {
    _lcuRefreshTimer = null;
    fetchCurrentLobby(false);
  }, delayMs);
}

const GAME_PHASES = ["GameStart", "InProgress", "Reconnect"];

function forgetClientPhase() {
  window._lcuPhase = "None";
  if (typeof resetBuildState === "function") resetBuildState();
}

function handleLcuEvent(evt) {
  if (!evt || !evt.lcuEvent) return;

  if (evt.lcuEvent === "connection") {
    window._lcuLive = !!evt.connected;
    if (typeof onProfileLcuConnection === "function") onProfileLcuConnection(!!evt.connected);
    if (typeof askOverlayKeys === "function") askOverlayKeys();
    if (!evt.connected && GAME_PHASES.includes(window._lcuPhase)) {
      scheduleLobbyRefresh(4000); // often only a moment: the game goes on, and your build cannot be read again
    } else if (!evt.connected) {
      forgetClientPhase();
      if (isLobbyPageActive()) renderCurrentLobbyView({ status: "not_running" });
    } else {
      scheduleLobbyRefresh(300);
    }
    return;
  }

  if (evt.lcuEvent === "gameflow-phase") {
    const prev = window._lcuPhase;
    const phase = evt.value || "None";
    window._lcuPhase = phase;
    if (typeof onBuildImportPhase === "function") onBuildImportPhase(phase);
    if (typeof onPostGamePhase === "function") onPostGamePhase(phase, prev);
    if (typeof onProfileGamePhase === "function") onProfileGamePhase(phase, prev);
    if (typeof pushOverlayModel === "function") pushOverlayModel();

    const enteredMatch =
      (phase === "ChampSelect" && prev !== "ChampSelect") ||
      (phase === "InProgress" && prev !== "InProgress" && prev !== "GameStart") ||
      (phase === "EndOfGame" && prev !== "EndOfGame");
    const autoOpen = typeof APP_SETTINGS === "undefined" || APP_SETTINGS.autoOpenLobbyIntel !== false;

    if (enteredMatch && autoOpen && !isLobbyPageActive() && typeof switchAppTab === "function") {
      switchAppTab("currentlobby"); // switching tabs triggers its own scan
      if (typeof showToast === "function") {
        showToast(
          phase === "ChampSelect" ? "Champion select started: scouting players..."
          : phase === "EndOfGame" ? "Game over: analyzing your performance..."
          : "Game started: loading live match intel...");
      }
      return;
    }

    // Live game data needs a moment to appear after loading starts.
    scheduleLobbyRefresh(phase === "InProgress" || phase === "GameStart" ? 2500 : 400);
    return;
  }

  if (evt.lcuEvent === "champ-select-update" && typeof requestMyChampSelect === "function") requestMyChampSelect();
  if (evt.lcuEvent === "champ-select-update" || evt.lcuEvent === "lobby-update" || evt.lcuEvent === "champ-select-ended") {
    scheduleLobbyRefresh(1200);
  }
}
window.handleLcuEvent = handleLcuEvent;

// The client writes "", "NONE" or "NA" for a queue without a rank.
function normalizeTier(tier) {
  const t = String(tier || "").toUpperCase();
  return !t || t === "NONE" || t === "NA" ? "UNRANKED" : t;
}

// Get tier rank emblem styling, color, and formatted label
function getRankBadgeData(tier, division, lp) {
  const t = normalizeTier(tier);
  let color = "#8b949e";
  let tierClass = "rank-unranked";
  let tierLabel = t;

  if (t === "IRON") { color = "#9e9e9e"; tierClass = "rank-iron"; }
  else if (t === "BRONZE") { color = "#cd7f32"; tierClass = "rank-bronze"; }
  else if (t === "SILVER") { color = "#c0c0c0"; tierClass = "rank-silver"; }
  else if (t === "GOLD") { color = "#f5b041"; tierClass = "rank-gold"; }
  else if (t === "PLATINUM") { color = "#2ecc71"; tierClass = "rank-platinum"; }
  else if (t === "EMERALD") { color = "#00d48f"; tierClass = "rank-emerald"; }
  else if (t === "DIAMOND") { color = "#5dade2"; tierClass = "rank-diamond"; }
  else if (t === "MASTER") { color = "#af7ac5"; tierClass = "rank-master"; }
  else if (t === "GRANDMASTER") { color = "#ec7063"; tierClass = "rank-grandmaster"; }
  else if (t === "CHALLENGER") { color = "#f4d03f"; tierClass = "rank-challenger"; }
  else if (t === "BOT") { color = "#38bdf8"; tierClass = "rank-bot"; tierLabel = "BOT"; }

  let divText = (division && t !== "UNRANKED" && t !== "MASTER" && t !== "GRANDMASTER" && t !== "CHALLENGER" && t !== "BOT") ? ` ${division}` : "";
  let lpText = (lp !== undefined && lp !== null && lp > 0 && t !== "UNRANKED" && t !== "BOT") ? ` • ${lp} LP` : "";

  return {
    color,
    tierClass,
    tier: t,
    label: `${tierLabel}${divText}${lpText}`
  };
}

// Calculate team average tier rank and aggregate win rate with accurate division weighting
function calculateTeamAvgRank(players) {
  const avg = teamAverage(players);
  if (!avg) return null;
  const record = avg.winRate !== null ? ` • ${avg.winRate}% WR (${avg.wins}W ${avg.losses}L)` : "";
  if (!avg.ranked && players.some((p) => p.ranksKnown === false)) return "Ranks not loaded";
  if (!avg.ranked) return `Unranked Team${record}`;
  const part = avg.ranked < players.length ? ` (${avg.ranked}/${players.length} ranked)` : "";
  return `Avg Rank: ${avg.name}${part}${record}`;
}

// { name: "Gold II", ranked: players with a rank, wins, losses, winRate }
function teamAverage(players) {
  if (!players || players.length === 0 || players.every((p) => p.hiddenByGame)) return null;

  const TIER_BASE = {
    "IRON": 100,
    "BRONZE": 200,
    "SILVER": 300,
    "GOLD": 400,
    "PLATINUM": 500,
    "EMERALD": 600,
    "DIAMOND": 700,
    "MASTER": 850,
    "GRANDMASTER": 950,
    "CHALLENGER": 1050
  };

  const DIV_OFFSET = {
    "IV": 0, "4": 0,
    "III": 25, "3": 25,
    "II": 50, "2": 50,
    "I": 75, "1": 75
  };

  let totalScore = 0;
  let rankedCount = 0;
  let totalWins = 0;
  let totalLosses = 0;

  players.forEach(p => {
    // Determine effective tier and division (Solo preferred, Flex fallback if Solo is Unranked)
    let tier = (p.soloTier || "").toUpperCase();
    let div = (p.soloDivision || "").toUpperCase();
    let wins = p.soloWins || 0;
    let losses = p.soloLosses || 0;

    if ((!tier || tier === "UNRANKED" || tier === "BOT") && p.flexTier && p.flexTier !== "UNRANKED" && p.flexTier !== "BOT") {
      tier = p.flexTier.toUpperCase();
      div = (p.flexDivision || "").toUpperCase();
      wins = p.flexWins || 0;
      losses = p.flexLosses || 0;
    }

    if (tier && TIER_BASE[tier]) {
      let score = TIER_BASE[tier];
      if (DIV_OFFSET[div] !== undefined && tier !== "MASTER" && tier !== "GRANDMASTER" && tier !== "CHALLENGER") {
        score += DIV_OFFSET[div];
      }
      totalScore += score;
      rankedCount++;
    }

    // A record without its losses would push the team's win rate up.
    const record = lolRankedRecord(wins, losses);
    if (record && record.losses !== null) {
      totalWins += wins;
      totalLosses += losses;
    }
  });

  const totalGames = totalWins + totalLosses;
  const teamWr = totalGames > 0 ? Math.round((totalWins / totalGames) * 100) : null;
  const out = { name: "", ranked: rankedCount, wins: totalWins, losses: totalLosses, winRate: teamWr };
  if (!rankedCount) return out;

  const avgScore = totalScore / rankedCount;
  let resultTier = "Gold";
  let resultDiv = "";

  if (avgScore >= 1000) {
    resultTier = "Challenger";
  } else if (avgScore >= 900) {
    resultTier = "Grandmaster";
  } else if (avgScore >= 800) {
    resultTier = "Master";
  } else {
    const tiers = [
      { name: "Diamond", min: 700 },
      { name: "Emerald", min: 600 },
      { name: "Platinum", min: 500 },
      { name: "Gold", min: 400 },
      { name: "Silver", min: 300 },
      { name: "Bronze", min: 200 },
      { name: "Iron", min: 100 }
    ];

    for (let i = 0; i < tiers.length; i++) {
      const t = tiers[i];
      if (avgScore >= t.min) {
        resultTier = t.name;
        const remainder = avgScore - t.min;
        if (remainder >= 75) resultDiv = " I";
        else if (remainder >= 50) resultDiv = " II";
        else if (remainder >= 25) resultDiv = " III";
        else resultDiv = " IV";
        break;
      }
    }
  }

  out.name = resultTier + resultDiv;
  return out;
}

function fetchCurrentLobby(showLoader = true) {
  const refreshBtn = document.getElementById("btnRefreshLobby");
  if (refreshBtn && showLoader) {
    refreshBtn.disabled = true;
    refreshBtn.innerHTML = `<span class="spin-icon"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6"></path><path d="M1 20v-6h6"></path><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg></span> SCANNING...`;
  }

  const statusBadge = document.getElementById("lobbyIntelStatus");
  if (statusBadge && showLoader) {
    statusBadge.innerHTML = `<span class="lobby-badge status-loading"><span class="pulse-dot"></span>Scanning League Client...</span>`;
  }

  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage("get-current-lobby");
  } else {
    // Development fallback simulation
    setTimeout(() => {
      handleCurrentLobbyResult({
        status: "idle",
        phase: "None",
        gameMode: "Summoner's Rift",
        allies: [],
        enemies: []
      });
    }, 400);
  }
}

// What is being played, from the queue and mode the client names.
function lobbyMode(data) {
  if (!data) return null;
  // Without an answer from the client there is still the mode the game itself reports.
  const id = data.modeId || (/^[A-Z][A-Z0-9_]+$/.test(data.gameMode || "") ? data.gameMode : "");
  return id || Number(data.queueId) > 0 || data.mapId ? lolMode(data.queueId, id, data.mapId) : null;
}

// Arena has many small teams and the game only knows two sides: your team is who was with you in champion select.
let _arenaTeam = [];
function splitArenaTeams(data) {
  if (data.phase === "ChampSelect") _arenaTeam = (data.allies || []).map((p) => p.puuid).filter(Boolean);
  if (data.phase !== "InProgress") return;
  const everyone = (data.allies || []).concat(data.enemies || []);
  const mine = (p) => p.isMe || (p.puuid && _arenaTeam.includes(p.puuid));
  data.allies = everyone.filter(mine);
  data.enemies = everyone.filter((p) => !mine(p));
  Object.assign(data, { allyTeamName: "Your team", enemyTeamName: "Other players" });
}

// A player the last answer knew (who he is, his rank) and this one does not, because the client was slow
// for him this time, keeps what was known: same side, same champion, same game. Before, players went to
// "Rank ?" and "No recent games found" and back from one check to the next, a different one each time.
const KEPT_PLAYER_FIELDS = ["puuid", "summonerId", "gameName", "tagLine", "summonerName", "ranksKnown", "soloTier", "soloDivision", "soloLp", "soloWins", "soloLosses", "flexTier", "flexDivision", "flexLp", "flexWins", "flexLosses"];
function keepKnownPlayers(before, data) {
  if (!before || !data) return;
  // The same game: there is no game id here, but the champions of both teams tell it.
  const champs = (d) => (d.allies || []).concat(d.enemies || []).map((p) => Number(p.championId) || 0).filter((c) => c > 0);
  const now = champs(data), was = new Set(champs(before));
  if (now.length < 2 || now.filter((c) => was.has(c)).length < Math.max(2, now.length - 1)) return;
  ["allies", "enemies"].forEach((side) => {
    (data[side] || []).forEach((p) => {
      if (p.isBot || p.hiddenByGame || !(Number(p.championId) > 0)) return;
      const old = (before[side] || []).find((o) => Number(o.championId) === Number(p.championId) && !o.hiddenByGame);
      if (!old) return;
      const lostWho = !p.puuid && old.puuid;
      const lostRank = p.ranksKnown === false && old.ranksKnown !== false;
      if (!lostWho && !lostRank) return;
      KEPT_PLAYER_FIELDS.forEach((k) => {
        if (lostWho || k.startsWith("solo") || k.startsWith("flex") || k === "ranksKnown") if (old[k] !== undefined) p[k] = old[k];
      });
    });
  });
}

function handleCurrentLobbyResult(data) {
  const refreshBtn = document.getElementById("btnRefreshLobby");
  if (refreshBtn) {
    refreshBtn.disabled = false;
    refreshBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6"></path><path d="M1 20v-6h6"></path><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg> REFRESH`;
  }

  if (!data) return;
  (data.allies || []).concat(data.enemies || []).forEach((p) => {
    p.soloTier = normalizeTier(p.soloTier);
    p.flexTier = normalizeTier(p.flexTier);
    // A running game names the champion but gives no number, and icons and records need the number.
    if (!(Number(p.championId) > 0)) {
      const name = lobbyChampionName(p).toLowerCase();
      const champ = name && LOL_DATA.champions.find((c) => c.name.toLowerCase() === name);
      if (champ) p.championId = Number(champ.key);
    }
  });
  const mode = lobbyMode(data);
  if (mode) {
    data.modeName = /custom/i.test(data.gameMode || "") ? `Custom: ${mode.name}` : mode.name;
    if (mode.group === "arena") splitArenaTeams(data);
    // The client may still name a lane where there are none.
    if (!mode.lanes) (data.allies || []).concat(data.enemies || []).forEach((p) => !p.isBot && Object.assign(p, { role: "", assignedPosition: "" }));
  }
  keepKnownPlayers(_currentLobbyData, data);
  _currentLobbyData = data;
  renderCurrentLobbyView(data);
  if (typeof renderBuildPanel === "function") renderBuildPanel(); // what fits depends on the enemy picks
  keepGameFresh(data);
}

// The client sends no event when loading ends or while the game runs: look again until the game's own
// player list is there (names of the enemy team), then now and then for the scores on the open page.
let _gameLooks = 0; // for players still missing something in this game
function keepGameFresh(data) {
  if (!GAME_PHASES.includes(window._lcuPhase)) return;
  if (data.status === "not_running" && !window._lcuLive) return forgetClientPhase();
  const started = data.status === "active" && typeof data.gameTime === "number";
  if (!started) {
    _gameLooks = 0;
    return scheduleLobbyRefresh(4000);
  }
  // A player whose name or rank the client did not have in time: a few more looks, also for the overlay alone.
  const missing = (data.allies || []).concat(data.enemies || []).some((p) => !p.isBot && !p.hiddenByGame && (!p.puuid || p.ranksKnown === false));
  if (missing && _gameLooks < 8) {
    scheduleLobbyRefresh(_gameLooks++ < 4 ? 5000 : 10000);
  } else if (isLobbyPageActive()) scheduleLobbyRefresh(30000);
}

function renderCurrentLobbyView(data) {
  const statusBadge = document.getElementById("lobbyIntelStatus");
  const modeBadge = document.getElementById("lobbyModeBadge");
  const contentArea = document.getElementById("lobbyContentArea");
  const emptyState = document.getElementById("lobbyEmptyState");

  if (!contentArea) return;

  if (data.status === "not_running") {
    if (statusBadge) statusBadge.innerHTML = `<span class="lobby-badge status-disconnected"><span class="pulse-dot"></span>LoL Client Disconnected</span>`;
    if (modeBadge) modeBadge.style.display = "none";
    contentArea.style.display = "none";
    if (emptyState) {
      emptyState.style.display = "flex";
      emptyState.innerHTML = `
        <div class="lobby-empty-card">
          <div class="lobby-empty-icon">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--gold-2)" stroke-width="1.5" stroke-linecap="round">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="8" x2="12" y2="12"></line>
              <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
          </div>
          <div class="lobby-empty-title">LEAGUE CLIENT NOT RUNNING</div>
          <div class="lobby-empty-desc">
            Launch League of Legends and log into your account. League of Customs will automatically detect your active pre-game lobby, custom match, champion select, or live game!
          </div>
          <button class="btn btn-primary btn-sm" onclick="fetchCurrentLobby(true)" style="margin-top:16px;">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6"></path><path d="M1 20v-6h6"></path><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
            CHECK CONNECTION
          </button>
        </div>
      `;
    }
    return;
  }

  if (data.status === "idle") {
    if (statusBadge) statusBadge.innerHTML = `<span class="lobby-badge status-idle"><span class="pulse-dot"></span>Connected • ${LCU_PHASE_LABELS[window._lcuPhase] || "In Menu"}</span>`;
    if (modeBadge) modeBadge.style.display = "none";
    contentArea.style.display = "none";
    if (emptyState) {
      emptyState.style.display = "flex";
      emptyState.innerHTML = `
        <div class="lobby-empty-card">
          <div class="lobby-empty-icon">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--blue)" stroke-width="1.5" stroke-linecap="round">
              <rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect>
              <line x1="8" y1="21" x2="16" y2="21"></line>
              <line x1="12" y1="17" x2="12" y2="21"></line>
            </svg>
          </div>
          <div class="lobby-empty-title">NO ACTIVE MATCH OR LOBBY</div>
          <div class="lobby-empty-desc">
            League of Legends is connected. Create or join a Custom Game, enter Champion Select, or start an active match to inspect live player ranks, win rates, and tactical intel.
          </div>
          <button class="btn btn-primary btn-sm" onclick="fetchCurrentLobby(true)" style="margin-top:16px;">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6"></path><path d="M1 20v-6h6"></path><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
            SCAN NOW
          </button>
        </div>
      `;
    }
    return;
  }

  if (data.status === "error") {
    if (statusBadge) statusBadge.innerHTML = `<span class="lobby-badge status-disconnected"><span class="pulse-dot"></span>Not loaded</span>`;
    if (modeBadge) modeBadge.style.display = "none";
    contentArea.style.display = "none";
    if (emptyState) {
      emptyState.style.display = "flex";
      emptyState.innerHTML = `<div class="lobby-empty-card"><div class="lobby-empty-title">COULD NOT READ THE LEAGUE CLIENT</div><div class="lobby-empty-desc">${escapeHtml(data.message || "Try again in a moment.")}</div><button class="btn btn-primary btn-sm" onclick="fetchCurrentLobby(true)" style="margin-top:16px;">TRY AGAIN</button></div>`;
    }
    return;
  }

  // Active state: Pre-Game Lobby, ChampSelect, or InProgress
  if (emptyState) emptyState.style.display = "none";
  contentArea.style.display = "block";

  let phaseLabel = data.phase || "Active Lobby";
  let statusClass = "status-lobby";
  if (data.phase === "ChampSelect") {
    phaseLabel = "Champion Select";
    statusClass = "status-champselect";
  } else if (data.phase === "InProgress") {
    const mins = Math.floor((data.gameTime || 0) / 60);
    const secs = Math.floor((data.gameTime || 0) % 60);
    const timeStr = `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    phaseLabel = typeof data.gameTime === "number" ? `Live Match (${timeStr})` : "Game loading";
    statusClass = "status-ingame";
  } else if (data.phase === "Lobby" || data.phase === "Matchmaking" || data.phase === "ReadyCheck") {
    phaseLabel = data.phase === "Lobby" ? "Pre-Game Lobby" : data.phase;
    statusClass = "status-lobby";
  }

  if (statusBadge) {
    statusBadge.innerHTML = `<span class="lobby-badge ${statusClass}"><span class="pulse-dot"></span>${escapeHtml(phaseLabel)}</span>`;
  }

  if (modeBadge) {
    const mode = data.modeName || data.gameMode || "Custom Match";
    modeBadge.style.display = mode === phaseLabel ? "none" : "inline-flex";
    modeBadge.textContent = mode;
  }

  const allies = data.allies || [];
  const enemies = data.enemies || [];
  // While the game is loading there is no clock and there are no scores yet.
  const isLiveMatch = data.phase === "InProgress" && typeof data.gameTime === "number";

  // Render Ally Team
  const allyList = document.getElementById("lobbyAllyList");
  const allyTeamName = document.getElementById("lobbyAllyTeamName");
  const allyCount = document.getElementById("lobbyAllyCount");
  const allySummary = document.getElementById("lobbyAllySummary");

  if (allyTeamName) allyTeamName.textContent = data.allyTeamName || "YOUR TEAM (BLUE)";
  if (allyCount) allyCount.textContent = `${allies.length} ${allies.length === 1 ? 'Player' : 'Players'}`;
  if (allySummary) allySummary.textContent = calculateTeamAvgRank(allies) || "";

  if (allyList) {
    allyList.innerHTML = (allies.length > 0)
      ? allies.map(p => renderPlayerCard(p, "ally", isLiveMatch)).join("")
      : `<div class="lobby-player-empty">No players detected in this party / team</div>`;
  }

  // Render Enemy Team
  const enemyList = document.getElementById("lobbyEnemyList");
  const enemyTeamName = document.getElementById("lobbyEnemyTeamName");
  const enemyCount = document.getElementById("lobbyEnemyCount");
  const enemySummary = document.getElementById("lobbyEnemySummary");

  if (enemyTeamName) enemyTeamName.textContent = data.enemyTeamName || "ENEMY TEAM (RED)";
  if (enemyCount) enemyCount.textContent = `${enemies.length} ${enemies.length === 1 ? 'Player' : 'Players'}`;
  if (enemySummary) enemySummary.textContent = calculateTeamAvgRank(enemies) || "";

  if (enemyList) {
    enemyList.innerHTML = (enemies.length > 0)
      ? enemies.map(p => renderPlayerCard(p, "enemy", isLiveMatch)).join("")
      : `<div class="lobby-player-empty">No opponents detected (Solo party or lobby searching...)</div>`;
  }

  // Scout every player's recent games in the background; cards fill in as results arrive.
  if (typeof ensureBuildForGame === "function") ensureBuildForGame(data);
  if (typeof requestScouting === "function") {
    requestScouting(data);
    if (typeof applyScoutingToCards === "function") applyScoutingToCards();
  }
  if (typeof pushOverlayModel === "function") pushOverlayModel();
}

// ============================================================================
// PLAYER CARD RENDERER (HEXTECH DESIGN SYSTEM)
// ============================================================================

// The game reports some champions by their internal name ("Kaisa", "MonkeyKing").
function lobbyChampionName(p) {
  const raw = p.champion || p.championName || "";
  const byId = Number(p.championId) > 0 ? lolChampionById(p.championId) : null;
  if (byId) return byId.name;
  const list = (typeof LOL_DATA !== "undefined" && LOL_DATA.champions) || [];
  const found = raw && list.find((c) => String(c.id).toLowerCase() === raw.toLowerCase() || String(c.name).toLowerCase() === raw.toLowerCase());
  return found ? found.name : raw;
}

function renderPlayerCard(p, teamType, isLiveMatch) {
  const summonerName = p.summonerName || p.gameName || "Summoner";
  const tagLine = p.tagLine || "";
  const championName = lobbyChampionName(p) || (p.isBot ? "Bot" : _currentLobbyData && _currentLobbyData.phase === "ChampSelect" ? "Picking..." : "");
  const champIcon = getChampionIconUrl(championName, p.championId);
  const rank = getRankBadgeData(p.soloTier, p.soloDivision, p.soloLp);
  const rankFailed = p.ranksKnown === false;
  if (rankFailed) rank.label = "Rank not loaded";
  const flexRank = !["UNRANKED", "BOT"].includes(normalizeTier(p.flexTier)) ? `${p.flexTier} ${p.flexDivision || ''}` : null;

  // Role icon from lol_data.js
  const roleName = p.role || p.assignedPosition || "";
  const roleIconSrc = (typeof getRoleIcon === "function" && roleName && roleName !== "BOT" && !roleName.includes("/")) ? getRoleIcon(roleName) : null;

  // Win Rate calculation & styling (Solo or Flex fallback)
  let wrHtml = "";
  const soloRecord = lolRankedRecord(p.soloWins, p.soloLosses);
  const record = soloRecord || lolRankedRecord(p.flexWins, p.flexLosses);
  if (record) {
    const queue = soloRecord ? "Solo/Duo" : "Flex";
    const wr = record.winRate;
    wrHtml = wr === null
      ? `<span class="player-rank-wr wr-mid" title="Ranked ${queue}. The client does not share this player's losses."><span class="wr-record">${record.wins} ${soloRecord ? "" : "Flex "}wins</span></span>`
      : `
      <span class="player-rank-wr ${{ good: "wr-high", bad: "wr-low" }[winRateTone(wr, record.wins + record.losses)] || "wr-mid"}" title="Ranked ${queue} Win Rate">
        <span class="wr-pct">${wr}% ${soloRecord ? "" : "Flex "}WR</span>
        <span class="wr-record">(${record.wins}W ${record.losses}L)</span>
      </span>
    `;
  }

  // In-Game live match statistics
  let liveStatsHtml = "";
  if (isLiveMatch) {
    const kills = p.kills || 0;
    const deaths = p.deaths || 0;
    const assists = p.assists || 0;
    const kdaRatio = deaths === 0 ? ((kills + assists) > 0 ? "Perfect" : "") : ((kills + assists) / deaths).toFixed(2);
    const cs = p.cs || 0;
    const lvl = p.level || 1;
    const gameTimeMins = (_currentLobbyData && _currentLobbyData.gameTime) ? (_currentLobbyData.gameTime / 60) : 0;
    const csPerMin = gameTimeMins >= 1 ? ` (${(cs / gameTimeMins).toFixed(1)}/m)` : '';

    liveStatsHtml = `
      <div class="player-ingame-kda">
        <div class="kda-row-primary">
          <span class="kda-val" title="Kills / Deaths / Assists">${kills}/${deaths}/${assists}</span>
          ${kdaRatio ? `<span class="kda-ratio-pill" title="KDA ratio">${kdaRatio}</span>` : ''}
        </div>
        <div class="kda-row-secondary">
          <span class="cs-val" title="Creep Score">${cs} CS${csPerMin}</span>
          <span class="lvl-val" title="Champion Level">Lv.${lvl}</span>
        </div>
      </div>
    `;
  }

  // Card classes
  let cardClass = `lobby-player-card ${teamType}`;
  if (p.isMe) cardClass += " is-self";
  if (p.isBot) cardClass += " is-bot";

  const safeSummoner = escapeHtml(summonerName);
  const safeTag = escapeHtml(tagLine);

  return `
    <div class="${cardClass}" data-puuid="${escapeHtml(p.puuid || "")}">
      <div class="player-avatar-frame" title="${escapeHtml(championName)}">
        <img class="player-champ-icon" src="${champIcon}" alt="${escapeHtml(championName)}" onerror="this.src='assets/app.png'">
        ${roleIconSrc ? `<img class="player-role-badge-icon" src="${roleIconSrc}" alt="${escapeHtml(roleName)}" title="Role: ${escapeHtml(roleName)}">` : ''}
        ${p.isBot ? `<span class="player-role-badge">BOT</span>` : ''}
      </div>

      <div class="player-intel-info">
        <div class="player-identity-row">
          <span class="player-riot-id" title="${safeSummoner}#${safeTag}">
            <span class="name-text"${p.hiddenByGame ? ` title="The game hides this player"` : ""}>${safeSummoner}</span>${safeTag ? `<span class="tag-hash">#${safeTag}</span>` : ''}
          </span>
          ${p.isMe ? `<span class="player-self-tag">YOU</span>` : ''}
          ${p.isBot ? `<span class="player-bot-tag">${escapeHtml(p.role || 'BOT')}</span>` : ''}
          <span class="champ-label">${escapeHtml(championName)}</span>
        </div>

        <div class="player-rank-row">
          ${p.hiddenByGame ? `<span class="player-flex-badge">Rank not shown</span>` : `<span class="player-rank-pill ${rank.tierClass}"${rankFailed ? ` title="The League client did not answer. This does not mean the player is unranked."` : ""} style="border-color:${rank.color};color:${rank.color};">
            <img class="rank-crest" src="${lolRankCrestUrl(rank.tier)}" alt="" onerror="this.outerHTML='<span class=&quot;rank-gem&quot; style=&quot;background:${rank.color};&quot;></span>'">
            <span>${escapeHtml(rank.label)}</span>
          </span>`}
          ${wrHtml}
          ${flexRank ? `<span class="player-flex-badge" title="Ranked Flex">Flex: ${escapeHtml(flexRank)}</span>` : ''}
        </div>
        ${(!p.isBot && p.puuid && typeof renderScoutRowHtml === "function") ? `<div class="player-scout-row" data-puuid="${escapeHtml(p.puuid)}">${renderScoutRowHtml(p.puuid)}</div>` : ''}
      </div>

      <div class="player-card-actions">
        ${liveStatsHtml}
        ${p.hiddenByGame ? "" : !p.isBot ? `
          <button type="button" class="btn-inspect-profile" data-region-auto
            data-name="${safeSummoner}" data-tag="${safeTag}" data-region="${typeof scoutCurrentRegion === "function" ? scoutCurrentRegion() : "eune"}"
            onclick="inspectPlayerProfile(this.dataset.name, this.dataset.tag, this.dataset.region)"
            title="Inspect full match history and stats for ${safeSummoner}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
            <span>PROFILE</span>
          </button>
        ` : `
          <span class="bot-label-action">AI BOT</span>
        `}
      </div>
    </div>
  `;
}

function inspectPlayerProfile(summonerName, tagLine, region) {
  if (!summonerName) return;

  if (typeof switchAppTab === "function") {
    switchAppTab("profile");
  }

  const nameInput = document.getElementById("profNameInput");
  const tagInput = document.getElementById("profTagInput");
  const regionSelect = document.getElementById("profRegionSelect");

  if (nameInput) nameInput.value = summonerName;
  if (tagInput) tagInput.value = tagLine || "";
  if (regionSelect && region) regionSelect.value = region.toLowerCase();

  setTimeout(() => {
    if (typeof searchProfile === "function") {
      searchProfile(true);
    }
  }, 100);
}

function toggleLobbyAutoRefresh(enable) {
  _isLobbyAutoRefresh = enable;

  if (_lobbyPollInterval) {
    clearInterval(_lobbyPollInterval);
    _lobbyPollInterval = null;
  }

  if (enable) {
    if (typeof showToast === "function") showToast("Live Sync on: updates as soon as the League client changes");
    // Inside the desktop app, refreshes are driven by live client events (handleLcuEvent).
    // Timed polling is kept only for the standalone browser fallback.
    _lobbyPollInterval = setInterval(() => {
      if (window.chrome && window.chrome.webview) return;
      const page = document.getElementById("pageCurrentLobby");
      if (page && page.classList.contains("active")) {
        fetchCurrentLobby(false);
      }
    }, 5000);
  } else {
    if (typeof showToast === "function") showToast("Live Sync paused");
  }
}

function copyLobbyToDiscord() {
  if (!_currentLobbyData || (!_currentLobbyData.allies && !_currentLobbyData.enemies)) {
    if (typeof showToast === "function") showToast("No active match data to copy");
    return;
  }

  const allies = _currentLobbyData.allies || [];
  const enemies = _currentLobbyData.enemies || [];
  let text = `[LoC] **League of Customs - Live Match Intel** (${_currentLobbyData.modeName || _currentLobbyData.gameMode || 'Match'})\n\n`;

  const line = (p) => {
    const champ = lobbyChampionName(p) || "Champion";
    if (p.hiddenByGame) return `• ${champ}\n`;
    const record = lolRankedRecord(p.soloWins, p.soloLosses);
    const wr = record && record.winRate !== null ? ` [${record.winRate}% WR]` : "";
    const rank = p.ranksKnown === false ? "rank not loaded" : getRankBadgeData(p.soloTier, p.soloDivision, 0).label;
    return `• **${p.summonerName || p.gameName || "Summoner"}${p.tagLine ? `#${p.tagLine}` : ""}** - ${champ} (${rank}${wr})\n`;
  };
  const block = (title, list) => `**${title}:**\n${list.map(line).join("") || "• (None)\n"}`;
  text += block(_currentLobbyData.allyTeamName || "Your team", allies) + "\n" + block(_currentLobbyData.enemyTeamName || "Enemy team", enemies);

  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => {
      if (typeof showToast === "function") showToast("Lobby Intel copied to clipboard for Discord!");
    });
  }
}

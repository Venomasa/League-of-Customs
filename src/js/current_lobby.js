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

const LCU_PHASES_WITH_PLAYERS = ["Lobby", "Matchmaking", "ReadyCheck", "ChampSelect", "GameStart", "InProgress", "Reconnect"];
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

// Coalesce bursts of events into one scan (scans look up every player's rank).
function scheduleLobbyRefresh(delayMs) {
  if (!_isLobbyAutoRefresh || !isLobbyPageActive()) return;
  if (_lcuRefreshTimer) clearTimeout(_lcuRefreshTimer);
  _lcuRefreshTimer = setTimeout(() => {
    _lcuRefreshTimer = null;
    fetchCurrentLobby(false);
  }, delayMs);
}

function handleLcuEvent(evt) {
  if (!evt || !evt.lcuEvent) return;

  if (evt.lcuEvent === "connection") {
    window._lcuLive = !!evt.connected;
    if (!evt.connected) {
      window._lcuPhase = "None";
      if (typeof resetBuildState === "function") resetBuildState();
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

// Map champion name / id to local or CDN square icon
function getChampionIconUrl(champName, champId) {
  let name = champName;
  if ((!name || name === "None" || name === "Unknown" || name === "Picking...") && champId > 0 && window.LOL_DATA && window.LOL_DATA.champions) {
    const found = window.LOL_DATA.champions.find(c => c.key === champId || c.key === parseInt(champId, 10));
    if (found) name = found.id;
  }

  if (!name || name === "None" || name === "Unknown" || name === "Picking...") {
    return "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/profile-icons/29.jpg";
  }

  if (typeof getChampionInternalKey === "function") {
    name = getChampionInternalKey(name);
  } else {
    name = name.replace(/[^a-zA-Z0-9]/g, "");
    if (name.toLowerCase() === "wukong") name = "MonkeyKing";
    if (name.toLowerCase() === "renataglasc") name = "Renata";
    if (name.toLowerCase() === "nunuwillump") name = "Nunu";
  }

  const patch = (typeof LOL_DATA !== 'undefined' && LOL_DATA.version) ? LOL_DATA.version : ((window.lolData && window.lolData.latestPatch) ? window.lolData.latestPatch : "16.20.1");
  return `https://ddragon.leagueoflegends.com/cdn/${patch}/img/champion/${name}.png`;
}

// Get champion title or lore tagline
function getChampionTitle(champName, champId) {
  if (!champName && !champId) return "";
  if (window.LOL_DATA && window.LOL_DATA.champions) {
    const found = window.LOL_DATA.champions.find(c =>
      (champId > 0 && (c.key === champId || c.key === parseInt(champId, 10))) ||
      (champName && c.name && c.name.toLowerCase() === champName.toLowerCase()) ||
      (champName && c.id && c.id.toLowerCase() === champName.toLowerCase())
    );
    if (found && found.title) return found.title;
  }
  return "";
}

// Get tier rank emblem styling, color, and formatted label
function getRankBadgeData(tier, division, lp) {
  const t = (tier || "UNRANKED").toUpperCase();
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
  if (!players || players.length === 0) return null;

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

    totalWins += wins;
    totalLosses += losses;
  });

  const totalGames = totalWins + totalLosses;
  const teamWr = totalGames > 0 ? Math.round((totalWins / totalGames) * 100) : null;
  const wrString = teamWr !== null ? ` • ${teamWr}% WR (${totalWins}W ${totalLosses}L)` : '';

  if (rankedCount === 0) {
    return totalGames > 0 ? `Unranked Team${wrString}` : "Unranked Team";
  }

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

  return `Avg Rank: ${resultTier}${resultDiv}${wrString}`;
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

function handleCurrentLobbyResult(data) {
  const refreshBtn = document.getElementById("btnRefreshLobby");
  if (refreshBtn) {
    refreshBtn.disabled = false;
    refreshBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6"></path><path d="M1 20v-6h6"></path><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg> REFRESH`;
  }

  if (!data) return;
  _currentLobbyData = data;
  renderCurrentLobbyView(data);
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
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--gold-2)" stroke-width="1.5">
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
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--blue)" stroke-width="1.5">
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
    phaseLabel = `Live Match (${timeStr})`;
    statusClass = "status-ingame";
  } else if (data.phase === "Lobby" || data.phase === "Matchmaking" || data.phase === "ReadyCheck") {
    phaseLabel = data.phase === "Lobby" ? "Pre-Game Lobby" : data.phase;
    statusClass = "status-lobby";
  }

  if (statusBadge) {
    statusBadge.innerHTML = `<span class="lobby-badge ${statusClass}"><span class="pulse-dot"></span>${escapeHtml(phaseLabel)}</span>`;
  }

  if (modeBadge) {
    modeBadge.style.display = "inline-flex";
    modeBadge.textContent = data.gameMode || "Custom Match";
  }

  // Render AI Tactical Advisor
  renderTacticalAiAdvisor(data);

  const allies = data.allies || [];
  const enemies = data.enemies || [];
  const isLiveMatch = (data.phase === "InProgress");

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
  if (typeof requestScouting === "function") {
    requestScouting(data);
    if (typeof applyScoutingToCards === "function") applyScoutingToCards();
  }
  if (typeof pushOverlayModel === "function") pushOverlayModel();
}

// ============================================================================
// TACTICAL AI ADVISOR & WIN CONDITIONS ENGINE
// ============================================================================

function renderTacticalAiAdvisor(data) {
  const container = document.getElementById("lobbyAiAdvisorContainer");
  if (!container) return;

  const allies = data.allies || [];
  const enemies = data.enemies || [];

  if (allies.length === 0 && enemies.length === 0) {
    container.style.display = "none";
    return;
  }

  container.style.display = "block";

  // Damage Profile Calculation
  let enemyApCount = 0;
  let enemyAdCount = 0;
  const AP_CHAMPS = new Set([
    "Ahri", "Annie", "Anivia", "AurelionSol", "Aurora", "Azir", "Brand", "Cassiopeia",
    "Diana", "Ekko", "Elise", "Evelynn", "Fiddlesticks", "Fizz", "Galio", "Gragas",
    "Gwen", "Heimerdinger", "Hwei", "Kassadin", "Katarina", "Kayle", "Kennen",
    "LeBlanc", "Lillia", "Lissandra", "Lux", "Malzahar", "Mel", "Mordekaiser",
    "Morgana", "Neeko", "Nidalee", "Orianna", "Rumble", "Ryze", "Singed", "Swain",
    "Sylas", "Syndra", "Taliyah", "Teemo", "TwistedFate", "Veigar", "VelKoz", "Vex",
    "Viktor", "Vladimir", "Xerath", "Ziggs", "Zoe", "Zyra"
  ]);

  const hasEnemies = enemies.length > 0;
  const targetTeam = hasEnemies ? enemies : allies;
  let validChampCount = 0;
  let apCount = 0;
  let adCount = 0;

  targetTeam.forEach(p => {
    const champ = p.champion || p.championName || "";
    if (champ && champ !== "Picking..." && champ !== "None" && champ !== "Unknown") {
      validChampCount++;
      if (AP_CHAMPS.has(champ)) apCount++;
      else adCount++;
    }
  });

  const total = validChampCount || 1;
  const apPct = validChampCount > 0 ? Math.round((apCount / total) * 100) : 0;
  const adPct = validChampCount > 0 ? (100 - apPct) : 0;

  // Identify highest tier threat / carry
  let highestThreat = null;
  const TIER_WEIGHTS = { "CHALLENGER": 10, "GRANDMASTER": 9, "MASTER": 8, "DIAMOND": 7, "EMERALD": 6, "PLATINUM": 5, "GOLD": 4, "SILVER": 3, "BRONZE": 2, "IRON": 1 };
  let maxWeight = -1;

  targetTeam.forEach(p => {
    const tier = (p.soloTier || p.flexTier || "").toUpperCase();
    const w = TIER_WEIGHTS[tier] || 0;
    if (w > maxWeight) {
      maxWeight = w;
      highestThreat = p;
    }
  });

  const tips = [];
  if (validChampCount > 0) {
    if (hasEnemies) {
      if (apPct >= 60) {
        tips.push(`<span class="tip-dot dot-magic"></span> <b>Heavy Magic Threat (${apPct}% AP):</b> Prioritize Magic Resist early (Kaenic Rookern, Force of Nature, Maw of Malmortius, Abyssal Mask).`);
      } else if (adPct >= 70) {
        tips.push(`<span class="tip-dot dot-phys"></span> <b>Heavy Physical Threat (${adPct}% AD):</b> Armor stacking (Plated Steelcaps, Frozen Heart, Randuin's Omen, Thornmail) will yield massive effective HP.`);
      } else {
        tips.push(`<span class="tip-dot dot-hybrid"></span> <b>Balanced Damage Profile (${adPct}% AD / ${apPct}% AP):</b> Maintain hybrid defensive itemization and prioritize health scaling.`);
      }
    } else {
      if (adPct >= 80) {
        tips.push(`<span class="tip-dot dot-phys"></span> <b>Heavy Physical Composition (${adPct}% AD):</b> Your team is predominantly AD. Consider drafting magic damage to prevent enemy armor stacking.`);
      } else if (apPct >= 80) {
        tips.push(`<span class="tip-dot dot-magic"></span> <b>Heavy Magic Composition (${apPct}% AP):</b> Your team is predominantly AP. Consider adding physical DPS to counter early magic resist.`);
      } else {
        tips.push(`<span class="tip-dot dot-hybrid"></span> <b>Balanced Team Composition (${adPct}% AD / ${apPct}% AP):</b> Excellent mixed damage profile will prevent enemies from itemizing single-stat defenses.`);
      }
    }
  } else {
    tips.push(`<span class="tip-dot dot-objective"></span> <b>Draft in Progress:</b> Threat profiles and defensive advisories will automatically calibrate once champions are locked in.`);
  }

  if (highestThreat && maxWeight >= 4) {
    const threatName = highestThreat.summonerName || highestThreat.gameName || (hasEnemies ? "Enemy Carry" : "Team Carry");
    const threatChamp = highestThreat.champion || highestThreat.championName || "their champion";
    const tierName = highestThreat.soloTier || highestThreat.flexTier || "Ranked";
    const divName = highestThreat.soloDivision || highestThreat.flexDivision || "";
    const wr = highestThreat.soloWinRate || highestThreat.flexWinRate;

    if (hasEnemies) {
      tips.push(`<span class="tip-dot dot-threat"></span> <b>Priority Target:</b> <b>${escapeHtml(threatName)}</b> playing <b>${escapeHtml(threatChamp)}</b> is rated <b>${tierName} ${divName}</b>${wr ? ` (${wr}% WR)` : ''}. Focus crowd control and vision on this lane.`);
    } else {
      tips.push(`<span class="tip-dot dot-threat"></span> <b>Key Player / Anchor:</b> <b>${escapeHtml(threatName)}</b> playing <b>${escapeHtml(threatChamp)}</b> is rated <b>${tierName} ${divName}</b>${wr ? ` (${wr}% WR)` : ''}.`);
    }
  }

  if (data.phase === "InProgress") {
    tips.push(`<span class="tip-dot dot-objective"></span> <b>Objective Control:</b> Establish vision around Baron / Dragon pits 45s before spawn.`);
  } else {
    tips.push(`<span class="tip-dot dot-objective"></span> <b>Tactical Dynamic:</b> Draft adequate hard crowd control to counter dive threats and protect carries.`);
  }

  const profileLabel = hasEnemies ? "Enemy Damage Profile:" : "Ally Composition:";
  const ratioHtml = validChampCount > 0
    ? `
      <span class="dmg-lbl">${profileLabel}</span>
      <span class="dmg-ad">${adPct}% Physical</span>
      <div class="dmg-bar-wrap">
        <div class="dmg-bar-ad" style="width:${adPct}%;"></div>
        <div class="dmg-bar-ap" style="width:${apPct}%;"></div>
      </div>
      <span class="dmg-ap">${apPct}% Magic</span>
    `
    : `
      <span class="dmg-lbl">Damage Profile:</span>
      <span style="color:var(--grey-1);font-size:0.75rem;">Awaiting Picks</span>
    `;

  container.innerHTML = `
    <div class="lobby-ai-card">
      <div class="lobby-ai-hdr">
        <div class="lobby-ai-hdr-left">
          <span class="ai-spark-ico">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--gold-2)" stroke-width="2">
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
            </svg>
          </span>
          <span class="ai-title">TACTICAL AI MATCH ADVISOR</span>
          <span class="ai-badge-intel">LIVE INTEL</span>
        </div>
        <div class="lobby-ai-damage-ratio">
          ${ratioHtml}
        </div>
      </div>
      <div class="lobby-ai-body">
        <ul class="lobby-ai-tips-list">
          ${tips.map(t => `<li>${t}</li>`).join('')}
        </ul>
      </div>
    </div>
  `;
}

// ============================================================================
// PLAYER CARD RENDERER (HEXTECH DESIGN SYSTEM)
// ============================================================================

function renderPlayerCard(p, teamType, isLiveMatch) {
  const summonerName = p.summonerName || p.gameName || "Summoner";
  const tagLine = p.tagLine || "";
  const championName = p.champion || p.championName || (p.isBot ? "Bot" : "Picking...");
  const champTitle = getChampionTitle(championName, p.championId);
  const champIcon = getChampionIconUrl(championName, p.championId);
  const rank = getRankBadgeData(p.soloTier, p.soloDivision, p.soloLp);
  const flexRank = (p.flexTier && p.flexTier !== "UNRANKED" && p.flexTier !== "BOT") ? `${p.flexTier} ${p.flexDivision || ''}` : null;

  // Role icon from lol_data.js
  const roleName = p.role || p.assignedPosition || "";
  const roleIconSrc = (typeof getRoleIcon === "function" && roleName && roleName !== "BOT" && !roleName.includes("/")) ? getRoleIcon(roleName) : null;

  // Win Rate calculation & styling (Solo or Flex fallback)
  let wrHtml = "";
  const soloGames = (p.soloWins || 0) + (p.soloLosses || 0);
  if (soloGames > 0) {
    const wr = Math.round(((p.soloWins || 0) / soloGames) * 100);
    let wrClass = wr >= 55 ? "wr-high" : (wr < 50 ? "wr-low" : "wr-mid");
    wrHtml = `
      <span class="player-rank-wr ${wrClass}" title="Ranked Solo/Duo Win Rate">
        <span class="wr-pct">${wr}% WR</span>
        <span class="wr-record">(${p.soloWins}W ${p.soloLosses}L)</span>
      </span>
    `;
  } else {
    const flexGames = (p.flexWins || 0) + (p.flexLosses || 0);
    if (flexGames > 0) {
      const wr = Math.round(((p.flexWins || 0) / flexGames) * 100);
      let wrClass = wr >= 55 ? "wr-high" : (wr < 50 ? "wr-low" : "wr-mid");
      wrHtml = `
        <span class="player-rank-wr ${wrClass}" title="Ranked Flex Win Rate">
          <span class="wr-pct">${wr}% Flex WR</span>
          <span class="wr-record">(${p.flexWins}W ${p.flexLosses}L)</span>
        </span>
      `;
    }
  }

  // In-Game live match statistics
  let liveStatsHtml = "";
  if (isLiveMatch) {
    const kills = p.kills || 0;
    const deaths = p.deaths || 0;
    const assists = p.assists || 0;
    const kdaRatio = deaths === 0 ? ((kills + assists) > 0 ? "Perfect" : "0.0") : ((kills + assists) / deaths).toFixed(2);
    const cs = p.cs || 0;
    const lvl = p.level || 1;
    const gameTimeMins = (_currentLobbyData && _currentLobbyData.gameTime) ? (_currentLobbyData.gameTime / 60) : 0;
    const csPerMin = gameTimeMins >= 1 ? ` (${(cs / gameTimeMins).toFixed(1)}/m)` : '';

    liveStatsHtml = `
      <div class="player-ingame-kda">
        <div class="kda-row-primary">
          <span class="kda-val" title="Kills / Deaths / Assists">${kills}/${deaths}/${assists}</span>
          <span class="kda-ratio-pill" title="KDA Ratio">${kdaRatio}${kdaRatio !== 'Perfect' ? ':1' : ''}</span>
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
            <span class="name-text">${safeSummoner}</span>${safeTag ? `<span class="tag-hash">#${safeTag}</span>` : ''}
          </span>
          ${p.isMe ? `<span class="player-self-tag">YOU</span>` : ''}
          ${p.isBot ? `<span class="player-bot-tag">${escapeHtml(p.role || 'BOT')}</span>` : ''}
          ${(!p.isBot && roleName) ? `<span class="player-position-pill" title="Assigned Position">${escapeHtml(roleName)}</span>` : ''}
        </div>

        <div class="player-champion-title">
          <span class="champ-label">${escapeHtml(championName)}</span>${champTitle ? `<span class="champ-sub"> • ${escapeHtml(champTitle)}</span>` : ''}
        </div>

        <div class="player-rank-row">
          <span class="player-rank-pill ${rank.tierClass}" style="border-color:${rank.color};color:${rank.color};">
            <img class="rank-crest" src="${lolRankCrestUrl(p.soloTier)}" alt="" onerror="this.outerHTML='<span class=&quot;rank-gem&quot; style=&quot;background:${rank.color};&quot;></span>'">
            <span>${escapeHtml(rank.label)}</span>
          </span>
          ${wrHtml}
          ${flexRank ? `<span class="player-flex-badge" title="Ranked Flex">Flex: ${escapeHtml(flexRank)}</span>` : ''}
        </div>
        ${(!p.isBot && p.puuid && typeof renderScoutRowHtml === "function") ? `<div class="player-scout-row" data-puuid="${escapeHtml(p.puuid)}">${renderScoutRowHtml(p.puuid)}</div>` : ''}
      </div>

      <div class="player-card-actions">
        ${liveStatsHtml}
        ${p.hiddenByGame ? `<span class="bot-label-action" title="Riot hides teammates' names in ranked champion select">HIDDEN</span>` : !p.isBot ? `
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
  let text = `[LoC] **League of Customs - Live Match Intel** (${_currentLobbyData.gameMode || 'Match'})\n\n`;

  text += `[Blue Team] **${_currentLobbyData.allyTeamName || 'Blue Team'}:**\n`;
  if (allies.length === 0) text += `• (None)\n`;
  allies.forEach(p => {
    const name = p.summonerName || p.gameName || 'Summoner';
    const tag = p.tagLine ? `#${p.tagLine}` : '';
    const champ = p.champion || p.championName || 'Champ';
    const rank = `${p.soloTier || 'Unranked'} ${p.soloDivision || ''}`.trim();
    const wr = p.soloWinRate ? ` [${p.soloWinRate}% WR]` : '';
    text += `• **${name}${tag}** - ${champ} (${rank}${wr})\n`;
  });

  text += `\n[Red Team] **${_currentLobbyData.enemyTeamName || 'Red Team'}:**\n`;
  if (enemies.length === 0) text += `• (None)\n`;
  enemies.forEach(p => {
    const name = p.summonerName || p.gameName || 'Summoner';
    const tag = p.tagLine ? `#${p.tagLine}` : '';
    const champ = p.champion || p.championName || 'Champ';
    const rank = `${p.soloTier || 'Unranked'} ${p.soloDivision || ''}`.trim();
    const wr = p.soloWinRate ? ` [${p.soloWinRate}% WR]` : '';
    text += `• **${name}${tag}** - ${champ} (${rank}${wr})\n`;
  });

  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => {
      if (typeof showToast === "function") showToast("Lobby Intel copied to clipboard for Discord!");
    });
  }
}

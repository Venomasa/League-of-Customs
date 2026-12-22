// ============================================================================
// League of Customs - Champion Select Build Import
// When you pick a champion, fetch the most played / winning build from OP.GG
// (runes, summoner spells, items, skill order) and import it into the client.
// ============================================================================

const BUILD_STATE = {
  champId: 0,
  champKey: null, // OP.GG key, e.g. MONKEY_KING
  position: null, // top | jungle | mid | adc | support
  mode: null, // ranked | aram | urf
  locked: false,
  build: null,
  loading: false,
  error: null,
  requestId: 0,
  importedFor: null, // "<champKey>|<position>|<mode>" last auto/manual import
  importing: false,
  lastQueryAt: 0,
  queryTimer: null,
};

// ---------------------------------------------------------------------------
// OP.GG MCP text format parser
// The tool returns "class Name: field1,field2" schema lines followed by a
// positional constructor expression, e.g. Runes(8112,8100,"Domination",[...]).
// ---------------------------------------------------------------------------
function parseOpggToolText(text) {
  if (typeof text !== "string") throw new Error("No text");
  const schemas = {};
  const lines = text.split("\n");
  let bodyStart = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^class\s+(\w+):\s*(.*)$/);
    if (m) {
      schemas[m[1]] = m[2].split(",").map((s) => s.trim()).filter(Boolean);
      bodyStart = i + 1;
    } else if (lines[i].trim() && i > 0) {
      break;
    }
  }
  const src = lines.slice(bodyStart).join("\n").trim();
  let pos = 0;

  const ws = () => {
    while (pos < src.length && /\s/.test(src[pos])) pos++;
  };
  const expect = (ch) => {
    ws();
    if (src[pos] !== ch) throw new Error(`Expected '${ch}' at ${pos}`);
    pos++;
  };
  const parseList = (close) => {
    const out = [];
    ws();
    if (src[pos] === close) {
      pos++;
      return out;
    }
    for (;;) {
      out.push(parseValue());
      ws();
      if (src[pos] === ",") {
        pos++;
        continue;
      }
      if (src[pos] === close) {
        pos++;
        return out;
      }
      throw new Error(`Bad list at ${pos}`);
    }
  };
  const parseString = () => {
    const q = src[pos++];
    let s = "";
    while (pos < src.length && src[pos] !== q) {
      if (src[pos] === "\\") {
        const n = src[pos + 1];
        if (n === "n") s += "\n";
        else if (n === "t") s += "\t";
        else if (n === "u") {
          s += String.fromCharCode(parseInt(src.substr(pos + 2, 4), 16));
          pos += 4;
        } else s += n;
        pos += 2;
      } else {
        s += src[pos++];
      }
    }
    pos++;
    return s;
  };
  function parseValue() {
    ws();
    const c = src[pos];
    if (c === "[") {
      pos++;
      return parseList("]");
    }
    if (c === '"' || c === "'") return parseString();
    const num = src.slice(pos).match(/^-?\d+(\.\d+)?([eE][-+]?\d+)?/);
    if (num) {
      pos += num[0].length;
      return Number(num[0]);
    }
    const id = src.slice(pos).match(/^[A-Za-z_]\w*/);
    if (!id) throw new Error(`Unexpected '${c}' at ${pos}`);
    pos += id[0].length;
    const word = id[0];
    ws();
    if (src[pos] !== "(") {
      if (word === "true" || word === "True") return true;
      if (word === "false" || word === "False") return false;
      if (word === "null" || word === "None") return null;
      return word;
    }
    pos++;
    const args = parseList(")");
    const fields = schemas[word];
    if (!fields || fields.length !== args.length) return { _type: word, _args: args };
    const obj = { _type: word };
    fields.forEach((f, i) => (obj[f] = args[i]));
    return obj;
  }

  const value = parseValue();
  return value;
}

// ---------------------------------------------------------------------------
// Mapping helpers
// ---------------------------------------------------------------------------

// DDragon id (MonkeyKing, AurelionSol, Kaisa) -> OP.GG key (MONKEY_KING, AURELION_SOL, KAISA)
function opggChampionKey(champ) {
  if (!champ || !champ.id) return null;
  return String(champ.id)
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^A-Za-z0-9_]/g, "")
    .toUpperCase();
}

function lcuToOpggPosition(assigned, champ) {
  const map = { top: "top", jungle: "jungle", middle: "mid", bottom: "adc", utility: "support" };
  if (assigned && map[assigned.toLowerCase()]) return map[assigned.toLowerCase()];
  const laneMap = { Top: "top", Jungle: "jungle", Mid: "mid", ADC: "adc", Support: "support" };
  const lane = champ && champ.lanes && champ.lanes[0];
  return (lane && laneMap[lane]) || "mid";
}

function opggModeFromGameMode(gameMode, benchEnabled) {
  const gm = (gameMode || "").toUpperCase();
  if (gm === "CHERRY") return null; // Arena: its items and augments are not Summoner's Rift's
  if (gm === "ARAM" || benchEnabled) return "aram";
  if (gm === "URF" || gm === "ARURF") return "urf";
  return "ranked";
}

const POSITION_LABELS = { top: "Top", jungle: "Jungle", mid: "Mid", adc: "ADC", support: "Support" };

// Turn the parsed OP.GG tree into the build shape the UI and importer use.
function buildFromOpgg(root) {
  const data = root && root.data ? root.data : null;
  if (!data) throw new Error("Unexpected OP.GG response");
  const r = data.runes;
  if (!r || !r.primary_rune_ids || !r.secondary_rune_ids) throw new Error("No rune data for this champion yet");

  const names = {};
  const collect = (entry) => {
    if (!entry || !entry.ids) return [];
    (entry.ids || []).forEach((id, i) => {
      if (entry.ids_names && typeof entry.ids_names[i] === "string") names[id] = entry.ids_names[i];
    });
    return entry.ids.slice();
  };
  const dedupe = (ids) => ids.filter((id, i) => ids.indexOf(id) === i);

  const starter = dedupe(collect(data.starter_items));
  const boots = collect(data.boots);
  const core = collect(data.core_items);
  const situational = [];
  ["fourth_items", "fifth_items", "sixth_items"].forEach((k) => {
    (data[k] || []).slice(0, 3).forEach((e) => collect(e).forEach((id) => situational.push(id)));
  });
  const used = new Set([...core, ...boots]);
  const situ = dedupe(situational).filter((id) => !used.has(id)).slice(0, 8);

  const avg = data.summary && data.summary.average_stats ? data.summary.average_stats : {};
  const spells = data.summoner_spells && data.summoner_spells.ids ? data.summoner_spells.ids.slice(0, 2) : [];

  return {
    games: avg.play || 0,
    winRate: typeof avg.win_rate === "number" ? avg.win_rate : null,
    pickRate: typeof avg.pick_rate === "number" ? avg.pick_rate : null,
    banRate: typeof avg.ban_rate === "number" ? avg.ban_rate : null,
    tier: avg.tier || null,
    runes: {
      primaryTreeId: r.primary_page_id,
      secondaryTreeId: r.secondary_page_id,
      primary: r.primary_rune_ids.slice(0, 4),
      secondary: r.secondary_rune_ids.slice(0, 2),
      shards: (r.stat_mod_ids || []).slice(0, 3),
      winRate: r.play ? r.win / r.play : null,
      games: r.play || 0,
    },
    spells,
    starter,
    boots,
    core,
    situational: situ,
    coreGames: (data.core_items && data.core_items.play) || 0,
    skillOrder: data.skills && data.skills.order ? data.skills.order : [],
    skillMax: data.skill_masteries && data.skill_masteries.ids ? data.skill_masteries.ids : [],
    itemNames: names,
  };
}

// ---------------------------------------------------------------------------
// Flow: champ select events -> my selection -> OP.GG build -> (auto) import
// ---------------------------------------------------------------------------
function buildImportEnabled() {
  return typeof APP_SETTINGS === "undefined" || APP_SETTINGS.autoImportBuilds !== false;
}

// Called on every champ select change (throttled): ask the host what I'm playing.
function requestMyChampSelect() {
  if (!(window.chrome && window.chrome.webview)) return;
  const now = Date.now();
  const wait = Math.max(0, 1000 - (now - BUILD_STATE.lastQueryAt));
  if (BUILD_STATE.queryTimer) return;
  BUILD_STATE.queryTimer = setTimeout(() => {
    BUILD_STATE.queryTimer = null;
    BUILD_STATE.lastQueryAt = Date.now();
    try {
      window.chrome.webview.postMessage("get-my-champ-select");
    } catch (e) {}
  }, wait);
}

function onBuildImportPhase(phase) {
  if (phase === "ChampSelect") {
    requestMyChampSelect();
  } else if (phase !== "GameStart" && phase !== "InProgress") {
    // Leaving champ select (dodge, back to lobby): forget the pick so the next one imports again.
    if (phase === "Lobby" || phase === "None" || phase === "Matchmaking") resetBuildState();
  }
}

function resetBuildState() {
  BUILD_STATE.champId = 0;
  BUILD_STATE.champKey = null;
  BUILD_STATE.position = null;
  BUILD_STATE.mode = null;
  BUILD_STATE.locked = false;
  BUILD_STATE.build = null;
  BUILD_STATE.error = null;
  BUILD_STATE.importedFor = null;
  renderBuildPanel();
}

function buildStateKey() {
  return `${BUILD_STATE.champKey}|${BUILD_STATE.position}|${BUILD_STATE.mode}`;
}

function handleMyChampSelect(data) {
  if (!data || !data.inChampSelect) return;
  const champ = lolChampionById(data.championId);
  const mode = opggModeFromGameMode(data.gameMode, data.benchEnabled);
  if (!champ || !mode) {
    if (BUILD_STATE.champId) resetBuildState();
    return;
  }
  const key = opggChampionKey(champ);
  const position = mode === "ranked" ? lcuToOpggPosition(data.assignedPosition, champ) : "mid";
  const changed = key !== BUILD_STATE.champKey || position !== BUILD_STATE.position || mode !== BUILD_STATE.mode;

  BUILD_STATE.champId = Number(champ.key);
  BUILD_STATE.locked = !!data.locked;

  if (changed) {
    BUILD_STATE.champKey = key;
    BUILD_STATE.position = position;
    BUILD_STATE.mode = mode;
    fetchChampionBuild();
  } else {
    renderBuildPanel();
    maybeAutoImport();
  }
}

function fetchChampionBuild() {
  if (!BUILD_STATE.champKey) return;
  BUILD_STATE.build = null;
  BUILD_STATE.error = null;
  BUILD_STATE.loading = true;
  BUILD_STATE.requestId++;
  renderBuildPanel();
  const req = {
    requestId: BUILD_STATE.requestId,
    champion: BUILD_STATE.champKey,
    position: BUILD_STATE.position,
    mode: BUILD_STATE.mode,
  };
  try {
    window.chrome.webview.postMessage("get-champion-build:" + JSON.stringify(req));
  } catch (e) {
    BUILD_STATE.loading = false;
    BUILD_STATE.error = "Desktop bridge unavailable.";
    renderBuildPanel();
  }
}

function handleChampionBuild(data) {
  if (!data || Number(data.requestId) !== BUILD_STATE.requestId) return; // stale answer
  BUILD_STATE.loading = false;
  if (!data.ok) {
    BUILD_STATE.error = data.error || "Could not load build.";
    renderBuildPanel();
    return;
  }
  try {
    BUILD_STATE.build = buildFromOpgg(parseOpggToolText(data.text));
    BUILD_STATE.error = null;
  } catch (e) {
    BUILD_STATE.build = null;
    BUILD_STATE.error = "Could not read build data: " + e.message;
  }
  renderBuildPanel();
  maybeAutoImport();
}

// Import automatically once the pick is locked in (hovering only shows the build).
function maybeAutoImport() {
  if (!BUILD_STATE.build || !BUILD_STATE.locked || BUILD_STATE.importing) return;
  if (!buildImportEnabled()) return;
  if (BUILD_STATE.importedFor === buildStateKey()) return;
  importCurrentBuild(true);
}

function importCurrentBuild(isAuto) {
  const b = BUILD_STATE.build;
  const champ = lolChampionById(BUILD_STATE.champId);
  if (!b || !champ) {
    if (typeof showToast === "function") showToast("No build loaded yet.");
    return;
  }
  const blocks = [
    { type: "Starter Items", items: b.starter },
    { type: "Boots", items: b.boots },
    { type: "Core Build (most winning)", items: b.core },
    { type: "Situational", items: b.situational },
  ].filter((blk) => blk.items && blk.items.length);
  if (b.skillOrder.length) {
    blocks[0] = Object.assign({}, blocks[0], { type: `Starter Items | Skills: ${b.skillMax.join(" > ")}` });
  }

  const payload = {
    championName: champ.name,
    championId: Number(champ.key),
    primaryTreeId: b.runes.primaryTreeId,
    secondaryTreeId: b.runes.secondaryTreeId,
    selectedPerkIds: [...b.runes.primary, ...b.runes.secondary, ...b.runes.shards],
    spell1Id: b.spells[0] || 0,
    spell2Id: b.spells[1] || 0,
    starterId: b.starter[0] || 0,
    bootsId: b.boots[0] || 0,
    coreItemIds: b.core,
    itemBlocks: blocks,
    setTitle: `LoC: ${champ.name} ${POSITION_LABELS[BUILD_STATE.position] || ""} (OP.GG)`.trim(),
    skipHover: true,
    replacePageId: 0,
  };
  try {
    const saved = localStorage.getItem("loc_dedicated_rune_page_id");
    if (saved) payload.replacePageId = parseInt(saved, 10) || 0;
  } catch (e) {}

  BUILD_STATE.importing = true;
  BUILD_STATE.importedFor = buildStateKey(); // set before the reply so events can't double-import
  BUILD_STATE.lastImportAuto = !!isAuto;
  renderBuildPanel();
  try {
    window.chrome.webview.postMessage("import-build:" + JSON.stringify(payload));
  } catch (e) {
    BUILD_STATE.importing = false;
    BUILD_STATE.importedFor = null;
    renderBuildPanel();
  }
}

function handleBuildImportResult(data) {
  BUILD_STATE.importing = false;
  const champ = lolChampionById(BUILD_STATE.champId);
  const name = champ ? champ.name : "champion";
  if (data && data.success) {
    const extras = [];
    if (data.spellsInjected) extras.push("spells");
    if (data.itemSetInjected) extras.push("item set");
    if (typeof showToast === "function") {
      showToast(`${name} runes${extras.length ? ", " + extras.join(", ") : ""} imported`);
    }
    BUILD_STATE.importStatus = "ok";
  } else {
    BUILD_STATE.importedFor = null;
    BUILD_STATE.importStatus = "fail";
    if (typeof showToast === "function") showToast((data && (data.error || data.message)) || "Import failed");
  }
  renderBuildPanel();
}

function handleBuildImportMessage(data) {
  if (!data) return;
  if (data.buildType === "my-champ-select") handleMyChampSelect(data);
  else if (data.buildType === "champion-build") handleChampionBuild(data);
}
if (typeof window !== "undefined") {
  Object.assign(window, { handleBuildImportMessage, handleBuildImportResult, onBuildImportPhase, requestMyChampSelect });
}

// ---------------------------------------------------------------------------
// UI: recommended build card at the top of Current Lobby
// ---------------------------------------------------------------------------
function pct(v) {
  return typeof v === "number" ? (v * 100).toFixed(1) + "%" : "-";
}

// Fewer games than this and OP.GG's "best" build is mostly luck.
const MIN_BUILD_GAMES = 500;

function renderBuildPanel() {
  if (typeof pushOverlayModel === "function") pushOverlayModel();
  const panel = document.getElementById("buildImportPanel");
  if (!panel) return;
  const champ = lolChampionById(BUILD_STATE.champId);
  if (!champ) {
    panel.style.display = "none";
    panel.innerHTML = "";
    return;
  }
  panel.style.display = "block";
  const icon = lolChampionIconUrl(champ.key);
  const posLabel = BUILD_STATE.mode === "aram" ? "ARAM" : BUILD_STATE.mode === "urf" ? "URF" : POSITION_LABELS[BUILD_STATE.position] || "";
  const b = BUILD_STATE.build;

  let status = "";
  if (BUILD_STATE.importing) status = `<span class="bi-status busy">Importing...</span>`;
  else if (BUILD_STATE.importedFor === buildStateKey() && BUILD_STATE.importStatus === "ok") status = `<span class="bi-status ok">Imported to client</span>`;
  else if (!BUILD_STATE.locked) status = `<span class="bi-status">Hovering: imports when you lock in</span>`;

  const few = b && b.games < MIN_BUILD_GAMES;
  let body;
  if (BUILD_STATE.loading) {
    body = `<div class="bi-empty">Loading the best ${escapeHtml(champ.name)} build from OP.GG...</div>`;
  } else if (BUILD_STATE.error) {
    body = `<div class="bi-empty bi-error">${escapeHtml(BUILD_STATE.error)}
      <button class="btn btn-secondary btn-sm" onclick="fetchChampionBuild()">Retry</button></div>`;
  } else if (b) {
    const runeImg = (id, cls) => {
      const info = lolRuneById(id);
      const name = info ? info.name : String(id);
      return `<img class="bi-rune ${cls || ""}" src="${lolRuneIconUrl(info)}" alt="${escapeHtml(name)}" title="${escapeHtml(name)}">`;
    };
    const itemImg = (id) =>
      `<img class="bi-item" data-item-tip="${id}" src="${lolItemIconUrl(id)}" alt="${escapeHtml(lolItemName(id, b.itemNames))}" title="${escapeHtml(lolItemName(id, b.itemNames))}">`;
    const spellImg = (key) => {
      const sp = lolSpellById(key);
      return sp
        ? `<img class="bi-item" src="${lolSpellIconUrl(key)}" alt="${escapeHtml(sp.name)}" title="${escapeHtml(sp.name)}">`
        : "";
    };
    body = `
      ${few ? `<div class="bi-few">Only ${Number(b.games).toLocaleString()} games of ${escapeHtml(champ.name)} ${escapeHtml(posLabel)} on this patch, so treat this build as a hint.</div>` : ""}
      <div class="bi-grid">
        <div class="bi-section">
          <div class="bi-label">Runes <span class="bi-sub">${pct(b.runes.winRate)} WR, ${Number(b.runes.games).toLocaleString()} games</span></div>
          <div class="bi-row">${runeImg(b.runes.primary[0], "keystone")}${b.runes.primary.slice(1).map((id) => runeImg(id)).join("")}</div>
          <div class="bi-row">${runeImg(b.runes.secondaryTreeId, "tree")}${b.runes.secondary.map((id) => runeImg(id)).join("")}<span class="bi-gap"></span>${b.runes.shards.map((id) => runeImg(id, "shard")).join("")}</div>
        </div>
        <div class="bi-section">
          <div class="bi-label">Spells & Start</div>
          <div class="bi-row">${b.spells.map(spellImg).join("")}<span class="bi-gap"></span>${b.starter.map(itemImg).join("")}</div>
          ${b.skillMax.length ? `<div class="bi-skill">Max ${b.skillMax.map((s) => `<b>${escapeHtml(s)}</b>`).join(" &rsaquo; ")}</div>` : ""}
        </div>
        <div class="bi-section">
          <div class="bi-label">Core Build${b.coreGames ? ` <span class="bi-sub">${Number(b.coreGames).toLocaleString()} games</span>` : ""}</div>
          <div class="bi-row">${b.boots.map(itemImg).join("")}${b.core.map(itemImg).join("")}</div>
          ${b.situational.length ? `<div class="bi-label bi-label-sm">Situational</div><div class="bi-row">${b.situational.map(itemImg).join("")}</div>` : ""}
        </div>
      </div>`;
  } else {
    body = `<div class="bi-empty">Pick a champion to see its build.</div>`;
  }

  panel.innerHTML = `
    <div class="bi-header">
      <img class="bi-champ" src="${icon}" alt="${escapeHtml(champ.name)}">
      <div class="bi-title">
        <div class="bi-name">${escapeHtml(champ.name)} <span class="bi-pos">${escapeHtml(posLabel)}</span></div>
        <div class="bi-meta">${b ? `Win ${pct(b.winRate)} &bull; Pick ${pct(b.pickRate)} &bull; ${Number(b.games).toLocaleString()} games &bull; OP.GG` : "Recommended build"}</div>
      </div>
      <div class="bi-actions">
        ${status}
        <button class="btn btn-primary btn-sm" onclick="importCurrentBuild(false)" ${!b || BUILD_STATE.importing ? "disabled" : ""}>IMPORT BUILD</button>
      </div>
    </div>
    ${body}`;
}
if (typeof window !== "undefined") {
  Object.assign(window, { importCurrentBuild, fetchChampionBuild, resetBuildState });
}

// Node test hook (ignored in the app)
if (typeof module !== "undefined" && module.exports) {
  module.exports = { parseOpggToolText, buildFromOpgg, opggChampionKey, lcuToOpggPosition, opggModeFromGameMode };
}

// ============================================================================
// League of Customs - Champion Select Build Import
// When you pick a champion, fetch the most played / winning build from OP.GG
// (runes, summoner spells, items, skill order) and import it into the client.
// ============================================================================

const BUILD_STATE = {
  tries: 0, // failed answers in a row; it asks again by itself, see scheduleBuildRetry()
  retryTimer: null,
  lane: null, // the lane the build is for, when OP.GG has none for the lane you are in
  savedDays: null, // age of a saved build, shown while OP.GG does not answer
  champId: 0,
  champKey: null, // OP.GG key, e.g. MONKEY_KING
  position: null, // top | jungle | mid | adc | support
  mode: null, // ranked | aram: which OP.GG numbers are used
  gameMode: null, // what is really played, from lolMode()
  none: "", // why there is no build in this mode
  locked: false,
  build: null, // the build in use: one of variants
  variants: [], // [{ lane, build }]: the champion's build in your lane first, then those of other lanes it is played in
  variant: 0,
  own: null, // a build of your own that is chosen instead of them, see own_builds.js
  askedVariants: [],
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

// The written name -> OP.GG key: Wukong WUKONG, Kog'Maw KOGMAW, Nunu & Willump NUNU_WILLUMP, Aurelion Sol AURELION_SOL.
// Riot's ids (MonkeyKing, KogMaw, Nunu) only work for the build: the lane and partner tools refuse them.
function opggChampionKey(champ) {
  if (!champ || !champ.id) return null;
  if (champ.name) return String(champ.name).replace(/[^A-Za-z ]/g, "").trim().replace(/ +/g, "_").toUpperCase();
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

// The mode of champion select or a running game. Before the client names it, a bench of champions means ARAM.
function buildGameMode(data) {
  const id = data.modeId !== undefined ? data.modeId : data.gameMode;
  return lolMode(data.queueId, id || (data.benchEnabled && !data.mapId ? "ARAM" : ""), data.mapId);
}

// No build is shown or imported where the numbers would be those of another mode.
function buildNoneText(mode) {
  if (mode.group === "arena") return "No builds for Arena: Riot does not allow its win rates";
  return `No build statistics for ${mode.name}`;
}

const POSITION_LABELS = { top: "Top", jungle: "Jungle", mid: "Mid", adc: "ADC", support: "Support" };

// The lane, or the mode where there are none.
function buildModeLabel() {
  if (BUILD_STATE.mode === "aram") return "ARAM";
  return POSITION_LABELS[BUILD_STATE.lane || BUILD_STATE.position] || "";
}

// Modes without numbers of their own borrow those of the closest one, and it says so.
function buildBorrowedFrom() {
  const m = BUILD_STATE.gameMode;
  if (!m) return "";
  return m.group === "mayhem" ? "normal ARAM" : m.group === "special" ? "normal games" : "";
}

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

  // Win rate of this champion against the ones it meets most clearly well and badly.
  const counters = (list) =>
    (Array.isArray(list) ? list : [])
      .filter((c) => c && Number(c.champion_id) > 0 && Number(c.my_win_rate) > 0)
      .slice(0, 3)
      .map((c) => ({ id: Number(c.champion_id), rate: Math.round(Number(c.my_win_rate) * 100), games: Number(c.play) || 0 }));

  // Where the champion is played: [{ lane, games, share }], for builds of other styles (AP Malphite in mid).
  const lanes = ((data.summary && data.summary.positions) || [])
    .map((x) => ({ lane: pgRole(String(x.name || "").toLowerCase()), games: Number((x.stats || {}).play) || 0, share: Number((x.stats || {}).role_rate) || 0, winRate: Number((x.stats || {}).win_rate) || 0, pickRate: Number((x.stats || {}).pick_rate) || 0 }))
    .filter((x) => x.lane);

  return {
    lanes,
    champGames: avg.play || 0, // in every lane together, like the three rates below: see buildForLane
    good: counters(data.strong_counters),
    bad: counters(data.weak_counters),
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

// OP.GG's average_stats are those of the champion in all lanes together (185,432 games for Malphite support too).
// The games and win rate shown are the lane's own; a lane OP.GG does not list has only the games of its rune page.
function buildForLane(build, lane) {
  if (!build.lanes.length) return build;
  const own = build.lanes.find((l) => l.lane === lane);
  if (own && own.games) return Object.assign(build, { games: own.games, winRate: own.winRate || null, pickRate: own.pickRate || null });
  return Object.assign(build, { games: build.runes.games, winRate: build.runes.winRate, pickRate: null });
}

// ---------------------------------------------------------------------------
// Flow: champ select events -> my selection -> OP.GG build -> (auto) import
// ---------------------------------------------------------------------------
// By the button; by itself on lock-in only when the player switched that on in Settings.
function buildImportsItself() {
  return typeof APP_SETTINGS !== "undefined" && APP_SETTINGS.autoImportBuilds === true;
}

// Where the import stands: "" (not imported), "busy", "ok", "fail", or "full" (no free rune page).
function buildImportState() {
  if (BUILD_STATE.importing) return "busy";
  return BUILD_STATE.importedFor === buildStateKey() ? BUILD_STATE.importStatus || "" : "";
}

// "Runes, spells and items": what the client really took.
function buildImportedText() {
  const parts = BUILD_STATE.imported || [];
  const text = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0] || "runes";
  return text[0].toUpperCase() + text.slice(1);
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
  BUILD_STATE.gameMode = null;
  BUILD_STATE.none = "";
  BUILD_STATE.locked = false;
  BUILD_STATE.build = null;
  Object.assign(BUILD_STATE, { variants: [], variant: 0, own: null, askedVariants: [] });
  BUILD_STATE.error = null;
  BUILD_STATE.importedFor = null;
  BUILD_STATE.importStatus = "";
  BUILD_STATE.loading = false;
  BUILD_STATE.tries = 0;
  BUILD_STATE.lane = null;
  BUILD_STATE.savedDays = null;
  clearTimeout(BUILD_STATE.retryTimer);
  BUILD_STATE.requestId++; // an answer still on its way belongs to the old pick
  renderBuildPanel();
}

function buildStateKey() {
  const v = BUILD_STATE.variants[BUILD_STATE.variant], own = BUILD_STATE.own;
  if (own) return `${BUILD_STATE.champKey}|own ${own.id} ${own.at}`; // the same in every lane
  return `${BUILD_STATE.champKey}|${BUILD_STATE.position}|${BUILD_STATE.mode}${BUILD_STATE.variant && v ? `|${v.key || v.lane}` : ""}`;
}

function handleMyChampSelect(data) {
  if (!data || !data.inChampSelect) return;
  Object.assign(PICKS, { position: pgRole(data.assignedPosition), bans: data.bans || [], banning: !!data.banning, wanted: data.wanted || [] });
  const champ = lolChampionById(data.championId);
  const gameMode = buildGameMode(data);
  const mode = gameMode.build;
  if (!champ || !mode) {
    const none = mode ? "" : buildNoneText(gameMode);
    if (BUILD_STATE.champId || none !== BUILD_STATE.none) {
      resetBuildState();
      BUILD_STATE.none = none;
      renderBuildPanel();
    }
    return;
  }
  BUILD_STATE.gameMode = gameMode;
  BUILD_STATE.none = "";
  const key = opggChampionKey(champ);
  const position = mode === "ranked" ? lcuToOpggPosition(data.assignedPosition, champ) : "mid";
  const changed = key !== BUILD_STATE.champKey || position !== BUILD_STATE.position || mode !== BUILD_STATE.mode;

  BUILD_STATE.champId = Number(champ.key);
  BUILD_STATE.locked = !!data.locked;

  if (changed) {
    if (key !== BUILD_STATE.champKey) BUILD_STATE.own = null;
    BUILD_STATE.champKey = key;
    BUILD_STATE.position = position;
    BUILD_STATE.mode = mode;
    BUILD_STATE.lane = null;
    BUILD_STATE.tries = 0;
    if (!BUILD_STATE.own) showSentBuild();
    fetchChampionBuild();
  } else {
    renderBuildPanel();
    maybeAutoImport();
  }
}

// The app was opened during a game, or champion select was missed: the build for the champion you are on.
function ensureBuildForGame(data) {
  if (BUILD_STATE.champId || !data || /loading/i.test(data.gameMode || "") || !["GameStart", "InProgress", "Reconnect"].includes(data.phase)) return;
  const me = (data.allies || []).concat(data.enemies || []).find((p) => p.isMe);
  const champ = me && lolChampionById(me.championId);
  const gameMode = champ && buildGameMode(data);
  const mode = gameMode && gameMode.build;
  if (!mode) return;
  BUILD_STATE.gameMode = gameMode;
  BUILD_STATE.champId = Number(champ.key);
  BUILD_STATE.champKey = opggChampionKey(champ);
  BUILD_STATE.position = mode === "ranked" ? lcuToOpggPosition(me.assignedPosition || me.role, champ) : "mid";
  BUILD_STATE.mode = mode;
  BUILD_STATE.locked = false; // nothing to import any more
  showSentBuild();
  fetchChampionBuild();
}

const BUILD_RETRY_MS = [2000, 5000, 10000, 20000, 30000];

// OP.GG did not answer: ask again by itself, as long as the build is still of use.
function scheduleBuildRetry() {
  clearTimeout(BUILD_STATE.retryTimer);
  const asked = BUILD_STATE.requestId;
  const wait = BUILD_RETRY_MS[Math.min(BUILD_STATE.tries, BUILD_RETRY_MS.length) - 1];
  BUILD_STATE.retryTimer = setTimeout(() => {
    const phase = window._lcuPhase;
    if (asked !== BUILD_STATE.requestId || BUILD_STATE.loading) return;
    if (phase === "ChampSelect" || (["GameStart", "InProgress", "Reconnect"].includes(phase) && BUILD_STATE.tries < 10)) fetchChampionBuild();
  }, wait);
}

function fetchChampionBuild() {
  if (!BUILD_STATE.champKey) return;
  clearTimeout(BUILD_STATE.retryTimer);
  BUILD_STATE.build = null;
  Object.assign(BUILD_STATE, { variants: [], variant: 0, askedVariants: [] });
  keepOwnBuild();
  BUILD_STATE.error = null;
  BUILD_STATE.loading = true;
  BUILD_STATE.requestId++;
  renderBuildPanel();
  const req = {
    requestId: BUILD_STATE.requestId,
    champion: BUILD_STATE.champKey,
    position: BUILD_STATE.lane || BUILD_STATE.position,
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
  if (data.position !== (BUILD_STATE.lane || BUILD_STATE.position) && BUILD_STATE.askedVariants.includes(data.position)) {
    handleBuildVariant(data);
    return;
  }
  BUILD_STATE.loading = false;
  if (!data.ok) {
    BUILD_STATE.error = data.error || "Could not load build.";
    BUILD_STATE.tries++;
    scheduleBuildRetry();
    renderBuildPanel();
    return;
  }
  try {
    BUILD_STATE.build = buildFromOpgg(parseOpggToolText(data.text));
    if (BUILD_STATE.mode === "ranked") buildForLane(BUILD_STATE.build, data.position);
    BUILD_STATE.error = null;
    BUILD_STATE.tries = 0;
    BUILD_STATE.savedDays = data.savedDays === undefined ? null : Number(data.savedDays);
    askBuildVariants();
  } catch (e) {
    // An unusual lane has no numbers: take the champion's usual one instead.
    const usual = lcuToOpggPosition("", lolChampionById(BUILD_STATE.champId));
    if (BUILD_STATE.mode === "ranked" && !BUILD_STATE.lane && usual !== BUILD_STATE.position) {
      BUILD_STATE.lane = usual;
      fetchChampionBuild();
      return;
    }
    BUILD_STATE.build = null;
    BUILD_STATE.error = "Could not read build data: " + e.message;
    BUILD_STATE.tries++;
    scheduleBuildRetry();
  }
  keepOwnBuild();
  renderBuildPanel();
  maybeAutoImport();
}

// ---------------------------------------------------------------------------
// Builds of other styles. OP.GG gives one build per champion and lane, but a champion played in more than
// one lane is often built another way there: Malphite tank in top, AP in mid. Each lane with enough games
// is asked for; a build like one already there is left out (buildChoices). All from OP.GG's numbers of the
// current patch, so a new way to play shows up by itself once enough players build it.
// ---------------------------------------------------------------------------
const VARIANT_MIN_GAMES = 1000, VARIANT_MIN_SHARE = 0.04;

function askBuildVariants() {
  const b = BUILD_STATE.build, main = BUILD_STATE.lane || BUILD_STATE.position;
  Object.assign(BUILD_STATE, { variants: [{ lane: main, build: b }], variant: 0, askedVariants: [] });
  if (BUILD_STATE.mode !== "ranked" || !b) return;
  (b.lanes || []).filter((l) => l.lane !== main && l.games >= VARIANT_MIN_GAMES && l.share >= VARIANT_MIN_SHARE).slice(0, 3).forEach((l) => {
    BUILD_STATE.askedVariants.push(l.lane);
    try {
      window.chrome.webview.postMessage("get-champion-build:" + JSON.stringify({ requestId: BUILD_STATE.requestId, champion: BUILD_STATE.champKey, position: l.lane, mode: BUILD_STATE.mode }));
    } catch (e) {} // no bridge: the one build is enough
  });
}

function handleBuildVariant(data) {
  if (!data.ok || BUILD_STATE.variants.some((v) => v.lane === data.position)) return;
  try {
    BUILD_STATE.variants.push({ lane: data.position, build: buildForLane(buildFromOpgg(parseOpggToolText(data.text)), data.position) });
  } catch (e) {
    return; // no numbers for that lane
  }
  renderBuildPanel();
}

// AP, Tank, Crit... by the stats of its core items, from Riot's item list.
function buildStyle(b, facts) {
  const items = facts && b ? (b.core || []).map((id) => facts[id]).filter(Boolean) : [];
  if (!items.length) return "";
  const n = (k) => items.filter((x) => x[k]).length;
  const tank = items.filter((x) => !x.ap && !x.ad && (x.armor || x.mr || x.hp)).length;
  if (items.filter((x) => x.ap && !x.ad).length >= 2) return "AP"; // Guinsoo's Rageblade has both: on-hit, not AP
  if (tank >= 2) return "Tank";
  if (n("crit") >= 2) return "Crit";
  if (n("leth") >= 2) return "Lethality";
  if (n("as") >= 2) return "On-hit";
  if (n("ad") >= 2) return n("hp") >= 2 ? "Bruiser" : "AD";
  return "Mixed";
}

// The builds to choose from: [{ index, label, title, on, own }], empty when there is only one: OP.GG's, then your own.
function buildChoices() {
  const popular = popularBuildChoices(), own = ownBuildChoices();
  const pick = BUILD_STATE.variants.findIndex((v) => v.picked);
  if ((own.length || pick >= 0) && !popular.length && BUILD_STATE.variants.length) popular.push({ index: 0, label: "Popular", title: "The usual build on OP.GG", on: !BUILD_STATE.own && !BUILD_STATE.variant });
  if (pick >= 0) popular.splice(3, popular.length, { index: pick, label: "Your pick", title: "What you took from the popular builds", on: !BUILD_STATE.own && BUILD_STATE.variant === pick });
  return popular.concat(own);
}

// A build of the same style as one before it, or with two of the same core items, is left out.
function popularBuildChoices() {
  const facts = BUILD_STATE.variants.filter((v) => !v.picked).length > 1 ? itemFacts() : null;
  if (!facts) return []; // what kind of build each one is comes from Riot's item list, a moment later
  const kept = [];
  // Your lane first, then the others by how many play them: the order answers come in does not count.
  const order = BUILD_STATE.variants.map((v, index) => ({ v, index })).filter((x) => !x.v.picked);
  order.slice(1).sort((a, b) => (Number(b.v.build.games) || 0) - (Number(a.v.build.games) || 0) || a.v.lane.localeCompare(b.v.lane)).forEach((x, i) => (order[i + 1] = x));
  order.forEach(({ v, index }) => {
    const style = buildStyle(v.build, facts), core = (v.build.core || []).map(Number);
    const same = kept.some((k) => (style && k.style === style) || k.core.filter((id) => core.includes(id)).length >= 2);
    if (same && index !== BUILD_STATE.variant) return;
    const lane = POSITION_LABELS[v.lane] || v.lane;
    kept.push({
      index, style, core,
      label: index === 0 ? style || "Popular" : `${style || "Other"} · ${lane}`,
      title: `${index === 0 ? "The usual build" : `How ${lane} players build it`}, ${Number(v.build.games || 0).toLocaleString("en-US")} games`,
      on: index === BUILD_STATE.variant && !BUILD_STATE.own,
    });
  });
  return kept.length > 1 ? kept.map(({ index, label, title, on }) => ({ index, label, title, on })) : [];
}

// A build chosen from buildChoices. Locked in with import on lock-in switched on, it is imported too.
function chooseBuildVariant(value) {
  const own = ownBuildById(value), index = own ? 0 : Number(value), v = BUILD_STATE.variants[index];
  if (own ? BUILD_STATE.own && BUILD_STATE.own.id === own.id : !v || (index === BUILD_STATE.variant && !BUILD_STATE.own)) return;
  Object.assign(BUILD_STATE, { variant: index, own, build: v ? v.build : null });
  keepOwnBuild();
  renderBuildPanel();
  maybeAutoImport(true);
}

// Import automatically once the pick is locked in (hovering only shows the build).
// chosen: you have just taken this build, so it also replaces one you sent before.
function maybeAutoImport(chosen = false) {
  if (!BUILD_STATE.build || !BUILD_STATE.locked || BUILD_STATE.importing) return;
  if (!buildImportsItself()) return;
  if (BUILD_STATE.importedFor === buildStateKey()) return;
  if (!chosen && ownBuildSentFor(BUILD_STATE.champId)) return;
  importCurrentBuild(true);
}

// replacePageId: a rune page of the player's own that they chose to give up, when every slot is taken.
function importCurrentBuild(isAuto, replacePageId = 0) {
  const b = BUILD_STATE.build;
  const champ = lolChampionById(BUILD_STATE.champId);
  if (!b || !champ) {
    if (typeof showToast === "function") showToast("No build loaded yet.");
    return;
  }
  if (BUILD_STATE.own) return importOwnBuild(isAuto, replacePageId);
  const blocks = [
    { type: "Starter Items", items: b.starter },
    { type: "Boots", items: b.boots },
    { type: b.picked && b.picked.items ? "Core Build (popular)" : "Core Build (most winning)", items: b.core },
    { type: "Situational", items: b.situational },
  ].filter((blk) => blk.items && blk.items.length);
  if (b.skillOrder.length) {
    blocks[0] = Object.assign({}, blocks[0], { type: `Starter Items | Skills: ${b.skillMax.join(" > ")}` });
  }

  const spellbook = BUILD_STATE.gameMode && BUILD_STATE.gameMode.id === "ULTBOOK";
  const payload = {
    championName: champ.name,
    championId: Number(champ.key),
    primaryTreeId: b.runes.primaryTreeId,
    secondaryTreeId: b.runes.secondaryTreeId,
    selectedPerkIds: [...b.runes.primary, ...b.runes.secondary, ...b.runes.shards],
    // Ultimate Spellbook replaces the summoner spells.
    spell1Id: spellbook ? 0 : b.spells[0] || 0,
    spell2Id: spellbook ? 0 : b.spells[1] || 0,
    starterId: b.starter[0] || 0,
    bootsId: b.boots[0] || 0,
    coreItemIds: b.core,
    itemBlocks: blocks,
    setTitle: `LoC: ${champ.name} ${buildModeLabel()} (OP.GG)`,
    skipHover: true,
    replacePageId,
  };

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
    BUILD_STATE.imported = ["runes", data.spellsInjected && "spells", data.itemSetInjected && "items"].filter(Boolean);
    BUILD_STATE.importStatus = "ok";
    if (typeof BUILDER !== "undefined" && BUILDER.sent) BUILDER.sent.at = 0; // no longer the one in the client
    if (typeof showToast === "function") showToast(`${name}: ${buildImportedText().toLowerCase()} imported`);
  } else if (data && data.requiresPageSelection) {
    BUILD_STATE.importStatus = "full";
    // Asked for with the button: the answer is in the app's window. By itself the app never comes up in front.
    if (!BUILD_STATE.lastImportAuto) {
      openRunePageSelectModal(data.pages, data.championName, (id) => importCurrentBuild(false, id));
      window.chrome.webview.postMessage("show-window");
    }
  } else {
    BUILD_STATE.importStatus = "fail";
    if (typeof showToast === "function") showToast((data && (data.error || data.message)) || "Import failed");
  }
  renderBuildPanel();
}

function handleBuildImportMessage(data) {
  if (!data) return;
  if (data.buildType === "my-champ-select") handleMyChampSelect(data);
  else if (data.buildType === "champion-build") {
    if (Number(data.requestId) > BUILDER_ASK_FROM) handlePopularBuild(data);
    else handleChampionBuild(data);
  }
  else if (data.buildType === "popular-builds") (Number(data.requestId) > PICKS_ASK_FROM ? handlePopularPicks : handlePopularBuilds)(data);
  else if (data.buildType === "lane-matchups") handleLaneMatchups(data);
  else if (data.buildType === "tier-list") handleTierList(data);
  else if (data.buildType === "synergies" || data.buildType === "pro-games") handleChampionExtra(data);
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
  const lobby = typeof _currentLobbyData !== "undefined" && _currentLobbyData ? _currentLobbyData : {};
  const picks = counterPicksHtml(lobby);
  // The lobby is read again and again: only touch the page when something changed.
  const show = (html) => {
    if (panel._html === html) return;
    panel._html = html;
    panel.style.display = html ? "block" : "none";
    panel.innerHTML = html;
  };
  const champ = lolChampionById(BUILD_STATE.champId);
  if (!champ) return show(picks + (BUILD_STATE.none ? `<div class="bi-empty">${escapeHtml(BUILD_STATE.none)}</div>` : ""));
  const icon = lolChampionIconUrl(champ.key);
  const posLabel = buildModeLabel();
  const borrowed = buildBorrowedFrom();
  const b = BUILD_STATE.build;

  let status = "";
  const state = buildImportState();
  if (state === "busy") status = `<span class="bi-status busy">Importing...</span>`;
  else if (state === "ok") status = `<span class="bi-status ok">${buildImportedText()} imported</span>`;
  else if (state === "full") status = `<span class="bi-status">Your rune pages are full</span>`;
  else if (state === "fail") status = `<span class="bi-status">The import failed</span>`;
  else if (!BUILD_STATE.locked && buildImportsItself()) status = `<span class="bi-status">Imports when you lock in</span>`;

  const own = b && b.own;
  const few = b && !own && !b.picked && b.games < MIN_BUILD_GAMES;
  let body;
  if (BUILD_STATE.loading && !own) {
    body = `<div class="bi-empty">Loading the best ${escapeHtml(champ.name)} build from OP.GG...</div>`;
  } else if (BUILD_STATE.error && !own) {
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
      ${!own && BUILD_STATE.savedDays !== null ? `<div class="bi-few">OP.GG does not answer right now. This is the build saved ${BUILD_STATE.savedDays < 1 ? "today" : BUILD_STATE.savedDays === 1 ? "yesterday" : `${BUILD_STATE.savedDays} days ago`}.</div>` : ""}
      ${!own && borrowed ? `<div class="bi-few">There are no build statistics for ${escapeHtml(BUILD_STATE.gameMode.name)}. This is the build from ${borrowed}.</div>` : ""}
      ${few ? `<div class="bi-few">Only ${Number(b.games).toLocaleString()} games of ${escapeHtml(champ.name)} ${escapeHtml(posLabel)} on this patch, so treat this build as a hint.</div>` : ""}
      <div class="bi-grid">
        <div class="bi-section">
          <div class="bi-label">Runes${own ? "" : ` <span class="bi-sub">${pct(b.runes.winRate)} WR, ${Number(b.runes.games).toLocaleString()} games</span>`}</div>
          <div class="bi-row">${b.runes.primary.length ? runeImg(b.runes.primary[0], "keystone") : "None in this build"}${b.runes.primary.slice(1).map((id) => runeImg(id)).join("")}</div>
          <div class="bi-row">${b.runes.secondaryTreeId ? runeImg(b.runes.secondaryTreeId, "tree") : ""}${b.runes.secondary.map((id) => runeImg(id)).join("")}<span class="bi-gap"></span>${b.runes.shards.map((id) => runeImg(id, "shard")).join("")}</div>
        </div>
        <div class="bi-section">
          <div class="bi-label">${own ? "Skills of OP.GG's usual build" : "Spells & Start"}</div>
          <div class="bi-row">${b.spells.map(spellImg).join("")}<span class="bi-gap"></span>${b.starter.map(itemImg).join("")}</div>
          ${b.skillMax.length ? `<div class="bi-skill">Max ${b.skillMax.map((s) => `<b>${escapeHtml(s)}</b>`).join(" &rsaquo; ")}</div>` : ""}
        </div>
        <div class="bi-section">
          <div class="bi-label">${own ? "Items" : "Core Build"}${b.coreGames ? ` <span class="bi-sub">${Number(b.coreGames).toLocaleString()} games</span>` : ""}</div>
          <div class="bi-row">${(own ? b.order : b.boots.concat(b.core)).map(itemImg).join("")}</div>
          ${b.situational.length ? `<div class="bi-label bi-label-sm">Situational</div><div class="bi-row">${b.situational.map(itemImg).join("")}</div>` : ""}
        </div>
      </div>
      ${itemAdviceHtml(lobby.enemies)}
      ${BUILD_STATE.locked ? championExtrasFold(champ.id, BUILD_STATE.mode === "aram" ? "aram" : BUILD_STATE.lane || BUILD_STATE.position) : ""}`;
  } else {
    body = `<div class="bi-empty">Pick a champion to see its build.</div>`;
  }

  show(`
    <div class="bi-header">
      <img class="bi-champ" src="${icon}" alt="${escapeHtml(champ.name)}">
      <div class="bi-title">
        <div class="bi-name">${escapeHtml(champ.name)} <span class="bi-pos">${escapeHtml(posLabel)}</span></div>
        <div class="bi-meta">${own ? escapeHtml(ownBuildTitle(own)) : b && b.picked ? escapeHtml(popularPickTitle(b)) : b ? `Win ${pct(b.winRate)} &bull; Pick ${pct(b.pickRate)} &bull; ${Number(b.games).toLocaleString()} games &bull; OP.GG` : "Recommended build"}</div>
      </div>
      <div class="bi-actions">
        ${status}
        <button class="btn btn-primary btn-sm" onclick="importCurrentBuild(false)" ${!b || BUILD_STATE.importing ? "disabled" : ""}>IMPORT BUILD</button>
      </div>
    </div>
    ${picks}${buildChoicesHtml()}${body}`);
}

function buildChoicesHtml() {
  const list = BUILD_STATE.build || BUILD_STATE.error ? buildChoices() : [];
  if (!list.length) return "";
  return `<div class="bi-variants"><span class="bi-sub">Builds</span>${list
    .map((c) => `<button class="bi-variant${c.on ? " on" : ""}" title="${escapeHtml(c.title)}" onclick="chooseBuildVariant('${c.index}')">${escapeHtml(c.label)}</button>`)
    .join("")}</div>`;
}
if (typeof window !== "undefined") {
  Object.assign(window, { importCurrentBuild, fetchChampionBuild, resetBuildState, chooseBuildVariant });
}

// Node test hook (ignored in the app)
if (typeof module !== "undefined" && module.exports) {
  module.exports = { parseOpggToolText, buildFromOpgg, buildForLane, opggChampionKey, lcuToOpggPosition };
}

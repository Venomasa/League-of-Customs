// ============================================================================
// League of Customs - Settings > Overlay
// Which parts the overlay shows in each place, how it looks and its keys. The
// picture is drawn by the overlay itself, with example players.
// ============================================================================

const OVERLAY_PLACES = [
  ["game", "In game", "Shown from the loading screen on."],
  ["select", "Champion select", "Shown next to the League client while you pick."],
  ["lobby", "Lobby", "Shown next to the League client: your party before the game."],
];

// What the example can show in each place.
const OVERLAY_VIEWS_OF = Object.assign({}, OVERLAY_TABS, { select: OVERLAY_TABS.select.concat([["bans", "Banning"]]), game: OVERLAY_TABS.game.concat([["small", "While playing"]]) });

const OVS = { place: "game", tab: "teams", listening: null, previewId: 0, timer: null };

function setOverlaySetting(key, value) {
  APP_SETTINGS[key] = value;
  saveAppSettings();
  syncOverlaySettings();
  requestOverlayPreview();
}

function setOverlayPart(place, part, on) {
  const id = `${place}.${part}`;
  const hidden = (APP_SETTINGS.overlayHidden || []).filter((x) => x !== id);
  setOverlaySetting("overlayHidden", on ? hidden : hidden.concat(id));
}

function setOverlayPlace(place) {
  OVS.place = place;
  OVS.tab = (OVERLAY_VIEWS_OF[place][0] || [""])[0];
  renderOverlaySettings();
}

function setOverlayExample(tab) {
  OVS.tab = tab;
  renderOverlaySettings();
}

function ovsToggle(label, desc, checked, onchange) {
  return `<label class="stg-row is-toggle">
    <span class="stg-text"><span class="stg-label">${label}</span>${desc ? `<span class="stg-desc">${desc}</span>` : ""}</span>
    <span class="toggle-switch"><input type="checkbox" onchange="${onchange}" ${checked ? "checked" : ""} /><span class="toggle-slider"></span></span>
  </label>`;
}

function ovsRange(label, desc, key, min, max) {
  const value = Number(APP_SETTINGS[key]) || 100;
  return `<div class="stg-row">
    <div class="stg-text"><span class="stg-label">${label}</span><span class="stg-desc">${desc}</span></div>
    <div class="ovs-range"><input type="range" min="${min}" max="${max}" step="5" value="${value}" aria-label="${label}"
      oninput="this.nextElementSibling.textContent=this.value+'%'" onchange="setOverlaySetting('${key}', Number(this.value))" /><output>${value}%</output></div>
  </div>`;
}

function ovsKey(label, key) {
  return `<div class="stg-row">
    <div class="stg-text"><span class="stg-label">${label}</span></div>
    <button type="button" class="stg-btn ovs-key${OVS.listening === key ? " is-listening" : ""}" onclick="listenOverlayKey('${key}')">${OVS.listening === key ? "Press the keys..." : escapeHtml(overlayKeysInUse()[OVERLAY_KEY_SETTINGS.find((k) => k[1] === key)[0]] || "Not set")}</button>
  </div>`;
}

function renderOverlaySettings() {
  const set = (id, html) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  };
  const place = OVERLAY_PLACES.find((p) => p[0] === OVS.place);
  const setting = OVERLAY_SETTINGS[OVS.place];
  const on = APP_SETTINGS[setting] !== false;
  set("ovsPlaces", OVERLAY_PLACES.map(([id, label]) =>
    `<label><input type="radio" name="ovsPlace" onchange="setOverlayPlace('${id}')" ${id === OVS.place ? "checked" : ""} /><span>${label}</span></label>`).join(""));
  set("ovsViews", (on ? OVERLAY_VIEWS_OF[OVS.place] : []).map(([id, label]) =>
    `<label><input type="radio" name="ovsView" onchange="setOverlayExample('${id}')" ${id === OVS.tab ? "checked" : ""} /><span>${label}</span></label>`).join(""));
  const parts =
    ovsToggle(`Overlay: ${place[1].toLowerCase()}`, place[2], on, `setOverlaySetting('${setting}', this.checked); renderOverlaySettings()`) +
    `<div class="ovs-parts${on ? "" : " is-off"}">${OVERLAY_PARTS[OVS.place].map(([part, label, desc]) =>
      ovsToggle(label, desc, overlayShows(OVS.place, part), `setOverlayPart('${OVS.place}', '${part}', this.checked)`)).join("")}</div>`;
  const hide = Number(APP_SETTINGS.overlayAutoHide);
  const look =
    ovsRange("Size", "It also grows with the game's resolution.", "overlaySize", 70, 140) +
    ovsRange("Opacity", "Lower lets more of the game show through.", "overlayOpacity", 40, 100) +
    ovsToggle("Small while you play", "Once the game has loaded only the build stays: items and the skill for every level. The square in the title bar brings back the rest.",
      APP_SETTINGS.overlaySmall !== false, "setOverlaySetting('overlaySmall', this.checked)") +
    `<div class="stg-row">
      <div class="stg-text"><span class="stg-label">Hide in game after</span><span class="stg-desc">Bring it back with its key at any time.</span></div>
      <div class="stg-segment" role="radiogroup" aria-label="Hide in game after">${[[0, "Never"], [1, "1 min"], [3, "3 min"], [10, "10 min"]].map(([min, label]) =>
        `<label><input type="radio" name="ovsAutoHide" onchange="setOverlaySetting('overlayAutoHide', ${min})" ${hide === min ? "checked" : ""} /><span>${label}</span></label>`).join("")}</div>
    </div>`;
  const controls =
    ovsToggle("Use the mouse", "Drag the overlay by its title bar, fold it with the arrow, hide it with the X and open its tabs. Clicks go through the rest of it to the game.",
      APP_SETTINGS.overlayMouse !== false, "setOverlaySetting('overlayMouse', this.checked)") +
    ovsKey("Show or hide", "overlayHideKey") + ovsKey("Move, then press again (or click Lock) to lock", "overlayMoveKey") +
    ovsKey("Next tab (from the small one it opens the large one)", "overlayTabKey") + ovsKey("Small or large", "overlaySizeKey") +
    ovsToggle("Run the app as administrator", "Only needed when League runs as administrator: Windows then keeps the keys from other apps. Windows asks you each time the app opens.",
      OVERLAY_KEYS.always, "setRunAsAdmin(this.checked)");
  const card = (html) => `<div class="stg-card">${html}</div>`;
  const tabs = tabbed("overlay", [
    ["parts", "What it shows", card(parts)],
    ["look", "Look", card(look)],
    ["controls", "Move and hide in game", card(controls) + `<p class="stg-desc ovs-note">In game the overlay needs Borderless or Windowed mode. It follows Riot's overlay rules: only data from before the game, no timers or cooldowns, and nobody the game hides.</p>`],
  ]);
  set("ovsTabs", tabs.bar + tabs.panes);
  requestOverlayPreview();
}

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------
// What Windows allows: { blocked, admin, always }, from the host.
let OVERLAY_KEYS = {};

function askOverlayKeys() {
  try {
    window.chrome.webview.postMessage("get-overlay-keys");
  } catch (e) {}
}

function handleOverlayKeys(data) {
  const before = OVERLAY_KEYS.always;
  OVERLAY_KEYS = data;
  const note = document.getElementById("overlayKeysNote");
  if (note) {
    note.hidden = !data.blocked || !overlayOn("game");
    note.innerHTML = note.hidden ? "" : `<span>League runs as administrator, so Windows keeps the overlay keys from this app. The mouse still works on the overlay's title bar.</span>
      <button type="button" class="stg-btn" onclick="setRunAsAdmin(true)">Run as administrator</button>`;
  }
  const pane = document.getElementById("ovsTabs");
  if (pane && pane.innerHTML && before !== data.always) renderOverlaySettings();
}

function setRunAsAdmin(on) {
  OVERLAY_KEYS.always = null; // drawn again with the answer, also when Windows was told no
  try {
    window.chrome.webview.postMessage("run-as-admin:" + (on ? 1 : 0));
    if (!on && OVERLAY_KEYS.admin) showToast("The app opens normally from the next start");
  } catch (e) {}
}

const OVERLAY_PLAIN_KEYS = ["Insert", "Delete", "Home", "End", "PageUp", "PageDown"];

// The key of a keydown event as text ("Ctrl+Shift+Z"), "" while only Ctrl, Alt or Shift are down,
// null when it cannot be used. Reads the physical key, so it works with an Arabic layout too.
function overlayKeyText(e) {
  if (["Control", "Shift", "Alt", "Meta", "AltGraph"].includes(e.key)) return "";
  const m = /^(?:Key([A-Z])|Digit([0-9])|(F(?:[1-9]|1[0-2])))$/.exec(e.code || "");
  const name = m ? m[1] || m[2] || m[3] : OVERLAY_PLAIN_KEYS.includes(e.code) ? e.code : null;
  if (!name || e.metaKey) return null;
  if (m && !m[3] && !e.ctrlKey && !e.altKey) return null; // a bare letter is typed in chat and casts spells
  return [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", name].filter(Boolean).join("+");
}

function listenOverlayKey(key) {
  OVS.listening = OVS.listening === key ? null : key;
  renderOverlaySettings();
}

function onOverlayKeyDown(e) {
  if (!OVS.listening) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const key = OVS.listening;
  if (e.key !== "Escape") {
    const text = overlayKeyText(e);
    if (text === "") return;
    if (text === null) return showToast("Use Ctrl or Alt with a letter or number, or F1 to F12", "error");
    if (OVERLAY_KEY_SETTINGS.some(([, other]) => other !== key && APP_SETTINGS[other] === text)) return showToast("Another action already uses these keys", "error");
    setOverlaySetting(key, text);
  }
  OVS.listening = null;
  renderOverlaySettings();
}

// ---------------------------------------------------------------------------
// Preview
// ---------------------------------------------------------------------------
// tab: which one of OVERLAY_VIEWS_OF.
function overlayExampleModel(view, tab) {
  const show = (part) => overlayShows(view, part);
  const tag = (t, c) => ({ t, c: OVERLAY_TAG_COLORS[c] });
  const row = (id, name, tier, division, role, champWr, champGames, champKda, form, mains, tags, isMe) => ({
    champ: view === "lobby" ? "" : lolChampionName(id), name, isMe: !!isMe, games: 20, wr: champWr, champGames: view === "lobby" ? 0 : champGames, champWr, champKda, form, tags: tags || [],
    rank: `${tier} ${division}`, crest: overlayCrestUrl(tier), role: overlayRoleUrl(role),
    season: { Gold: "54% of 210 ranked · last season Gold IV", Silver: "49% of 96 ranked", Platinum: "52% of 340 ranked · last season Emerald IV", Emerald: "56% of 188 ranked", Diamond: "53% of 412 ranked · last season Diamond II" }[tier],
    roles: { TOP: ["TOP", "MIDDLE"], JUNGLE: ["JUNGLE"], MIDDLE: ["MIDDLE", "TOP"], BOTTOM: ["BOTTOM"], UTILITY: ["UTILITY", "MIDDLE"] }[role].map(overlayRoleUrl),
    average: { TOP: "6.9 CS/min", JUNGLE: "6.1 CS/min", MIDDLE: "7.4 CS/min", BOTTOM: "7.8 CS/min", UTILITY: "2.3 vision/min" }[role],
    spells: [4, { TOP: 12, JUNGLE: 11, MIDDLE: 14, BOTTOM: 7, UTILITY: 14 }[role]].map(lolSpellIconUrl),
    runes: ({ TOP: [8010, 8400], JUNGLE: [8010, 8300], MIDDLE: [8005, 8200], BOTTOM: [8008, 8300], UTILITY: [8439, 8300] }[role]).map((r) => lolRuneIconUrl(lolRuneById(r))),
    icon: view === "lobby" ? "" : lolChampionIconUrl(id), mains: view === "lobby" ? mains.map(lolChampionIconUrl) : [],
  });
  const allies = [
    row(122, "Example 1", "Gold", "II", "TOP", 58, 12, "2.4", "WWLWWLWL", [122, 86, 24]),
    row(64, "Example 2", "Silver", "I", "JUNGLE", 50, 8, "2.9", "LWLWWLLW", [64, 11, 121]),
    row(166, "You", "Gold", "III", "MIDDLE", 64, 14, "3.2", "WWWLWWLW", [166, 7, 103], [], true),
    row(222, "Example 3", "Platinum", "IV", "BOTTOM", 55, 11, "2.7", "WLWWLWLW", [222, 51, 81], [tag("DUO 1", "premade")]),
    row(412, "Example 4", "Gold", "I", "UTILITY", 47, 17, "3.0", "LLWWLWWL", [412, 53, 89], [tag("DUO 1", "premade")]),
  ];
  const enemies = [
    row(86, "Example 5", "Gold", "IV", "TOP", 44, 9, "1.9", "LWLLWLWL", [86, 122, 54]),
    row(121, "Example 6", "Emerald", "IV", "JUNGLE", 71, 14, "4.1", "WWWWLWWW", [121, 64, 107], [tag("8W", "hot"), tag("HIGH CS", "style")]),
    row(157, "Example 7", "Diamond", "IV", "MIDDLE", 61, 18, "2.8", "WLWWWLWL", [157, 777, 238], [tag("OTP", "otp"), tag("HIGH DAMAGE", "style")]),
    row(51, "Example 8", "Silver", "II", "BOTTOM", 50, 6, "2.2", "LWWLLWWL", [51, 222, 202], [tag("OFF ROLE", "offrole")]),
    row(99, "Example 9", "Gold", "II", "UTILITY", 53, 15, "3.4", "WLLWWWLW", [99, 101, 143]),
  ];
  const model = { view, title: { lobby: "Lobby", select: "Champion select", game: "" }[view], allies, enemies: view === "select" ? [] : enemies, build: null };
  if (view === "lobby") {
    Object.assign(model, { allyTitle: "Blue team", enemyTitle: "Red team" });
    if (!show("form")) allies.concat(enemies).forEach((r) => (r.form = ""));
    if (!show("mains")) allies.concat(enemies).forEach((r) => (r.mains = []));
    if (!show("season")) allies.concat(enemies).forEach((r) => (r.season = ""));
    if (!show("roles")) allies.concat(enemies).forEach((r) => (r.roles = []));
    if (!show("enemies")) Object.assign(model, { allyTitle: "Your party", enemies: [] });
    model.allies = allies.slice(1, 4);
    model.enemies = model.enemies.slice(0, 2);
    return overlayLobbyTab(model, tab, { ranked: true, champions: overlayExampleChampions, tiers: () => overlayExampleTiers(true) });
  }
  // The real function draws the build, from an example one.
  const saved = Object.assign({}, BUILD_STATE);
  try {
    Object.assign(BUILD_STATE, {
      champId: 166, champKey: "AKSHAN", position: "mid", lane: null, mode: "ranked", locked: false, importing: false, importedFor: null, savedDays: null, own: null, variants: [{ lane: "mid", build: null }], variant: 0,
      build: {
        games: 92092, runes: { primary: [8005, 8009, 9104, 8017], secondaryTreeId: 8200, secondary: [8233, 8236], shards: [5005, 5008, 5011] },
        spells: [4, 14], starter: [1055, 2003], boots: [3006], core: [6676, 3031, 3036], situational: [3094, 3026, 3072, 6672], skillMax: ["Q", "E", "W"],
        skillOrder: ["E", "Q", "Q", "W", "Q", "R", "Q", "E", "Q", "E", "R", "E", "E", "W", "W"],
        good: [{ id: 81, rate: 56 }, { id: 268, rate: 55 }, { id: 517, rate: 54 }], bad: [{ id: 157, rate: 42 }, { id: 115, rate: 43 }, { id: 8, rate: 44 }],
      },
    });
    model.build = overlayBuild(view, { enemies: view === "game" ? [{ championId: 157 }] : [] });
    if (model.build && view === "game" && show("lane")) model.build.lane = { me: lolChampionIconUrl(166), foe: lolChampionIconUrl(157), name: "Yasuo", rate: 42, games: "3,120 games" };
    if (view === "select") model.details = show("season");
    if (model.build && view === "select" && show("matchups")) model.build.picks = [{ icon: lolChampionIconUrl(157), rate: 42 }, { icon: lolChampionIconUrl(99), rate: 52 }];
  } finally {
    Object.assign(BUILD_STATE, saved);
  }
  if (model.build && show("versus")) {
    const items = (list) => list.map(([id, note]) => ({ icon: lolItemIconUrl(id), note }));
    Object.assign(model.build, { versusTitle: "Built against Yasuo, win rate", versus: items([[3006, "52%"], [3047, "53%"], [6676, "52%"], [3031, "55%"], [3036, "50%"]]), fits: items([[3033, "heal"], [3026, "AD"]]) });
  }
  if (view === "select" && tab === "bans" && show("bans")) {
    model.bans = [
      { title: "Bans: you lost to", list: [[238, "4 of 5"], [157, "5 of 7"], [84, "3 of 4"]].map(([id, note]) => ({ icon: lolChampionIconUrl(id), note })) },
      { title: "Hard for Akshan", list: [[517, 46], [115, 47], [8, 47]].map(([id, rate]) => ({ icon: lolChampionIconUrl(id), rate })) },
    ];
  } else if (view === "select" && show("suggest")) Object.assign(model, { suggestTitle: "Picks against Yasuo, probably your lane", suggest: [[166, 54, true], [90, 54], [127, 53], [80, 53], [4, 52]].map(([id, rate, here]) => ({ icon: lolChampionIconUrl(id), rate, here: !!here })) });
  if (show("damage")) Object.assign(model, { allyDamage: { p: 4, m: 1, x: 0 }, enemyDamage: { p: 3, m: 1, x: 1 } });
  if (view === "select") {
    if (model.build && show("record")) Object.assign(model.build, { mine: "your 14 games, 3.2 KDA", mineRate: 64, mineGames: 14 });
    allies.forEach((r) => Object.assign(r, { average: "", spells: [], runes: [] }));
    model.allies = show("players") ? allies.slice(3) : [];
    return overlaySelectTab(model, tab, { ranked: true, combos: overlayExampleCombos, tiers: overlayExampleTiers, matchups: () => overlayExampleMatchups([[157, 42, 3120], [99, 52, 1460]]) });
  }
  if (!show("labels")) allies.concat(enemies).forEach((r) => (r.tags = []));
  if (!show("loadout")) allies.concat(enemies).forEach((r) => (r.spells = r.runes = []));
  model.details = show("details");
  model.small = tab === "small";
  if (show("average")) Object.assign(model, { allyRank: "Average Gold II", enemyRank: "Average Platinum IV" });
  if (!show("allies")) Object.assign(model, { allies: [], allyDamage: null });
  if (!show("enemies")) Object.assign(model, { enemies: [], enemyDamage: null });
  return overlayGameTab(model, tab, true, () => overlayExampleMatchups([[157, 42, 3120], [99, 52, 1460]]));
}

function overlayExampleMatchups(picks) {
  const list = (title, rows, there) => overlayMatchupList(title, rows.map(([id, rate, games]) => ({ id, rate, games })), there);
  return [
    list("Their picks, your lane first", picks),
    list("Hardest for Akshan", [[157, 42, 3120], [115, 43, 940], [8, 44, 1210], [517, 46, 2050], [134, 47, 1730]], [157, 99]),
    list("Easiest for Akshan", [[81, 56, 1120], [268, 55, 980], [112, 54, 1640], [61, 53, 1410], [99, 52, 1460]], [157, 99]),
  ];
}

// Example numbers, like the players.
function overlayExampleCombos() {
  const line = (id, rate, games) => ({ icon: lolChampionIconUrl(id), name: lolChampionName(id), rate: pairIsClear({ rate, games }) ? rate : -1, cells: [`${rate}%`, String(games)] });
  return {
    lists: [{ title: "Akshan with your team", head: ["Win", "Games"], rows: [line(222, 55, 221), line(64, 59, 153), line(412, 55, 128), line(122, 48, 104)] }],
    groups: [{ title: "Mid picks that go with Lee Sin", list: [[166, 59], [103, 54], [517, 53], [134, 52]].map(([id, rate]) => ({ icon: lolChampionIconUrl(id), rate })) }],
  };
}

function overlayExampleChampions() {
  const rows = [[166, 14, 9, 3.2, 1], [103, 11, 6, 2.9, 0], [7, 8, 3, 2.1, 3], [61, 6, 4, 3.8, 2], [238, 4, 2, 2.4, 2]];
  return { lists: [{ title: "Last 43 games", head: ["Win", "KDA", "Games"], rows: rows.map(([id, games, wins, kda, tier]) => overlayChampionRow({ id, games, wins, kda }, tier)) }], note: "Tiers by OP.GG, on the usual lane" };
}

function overlayExampleTiers(lobby) {
  const rows = [[103, 0, 52.4, 11], [90, 0, 53.1, 6], [134, 1, 51.8, 9], [157, 1, 50.1, 24], [166, 1, 51.6, 4], [61, 2, 51.2, 3], [127, 2, 50.9, 5], [238, 2, 50.2, 31]];
  return {
    lanes: TIER_LANES.map(([id]) => ({ id, icon: overlayRoleUrl(id), on: id === "mid" })),
    lists: [{ title: lobby === true ? "Mid" : "Mid, still open", head: ["Win", "Ban"], rows: rows.map(([id, tier, rate, ban], i) => overlayTierRow({ id, tier, rate, ban, rank: i + 1, name: lolChampionName(id) }, [103, 166].includes(id), lobby !== true && id === 166)) }],
    note: "Emerald and up, OP.GG. Framed: you play it",
  };
}

function requestOverlayPreview() {
  const box = document.getElementById("ovsPreview");
  if (!box) return;
  if (APP_SETTINGS[OVERLAY_SETTINGS[OVS.place]] === false) {
    OVS.previewId++;
    box.innerHTML = "<p>The overlay is off here.</p>";
    return;
  }
  clearTimeout(OVS.timer);
  OVS.timer = setTimeout(() => {
    if (!(window.chrome && window.chrome.webview)) return;
    const keys = overlayKeysInUse();
    const hint = [["hideKey", "hide"], ["moveKey", "move"], ["tabKey", "tab"], ["sizeKey", "size"]].filter(([k]) => keys[k]).map(([k, label]) => `${keys[k]} ${label}`).join("   ");
    window.chrome.webview.postMessage("overlay-preview:" + JSON.stringify({ id: ++OVS.previewId, hint, model: overlayExampleModel(OVS.place, OVS.tab) }));
  }, 80);
}

function handleOverlayPreview(data) {
  const box = document.getElementById("ovsPreview");
  if (!box || data.overlayPreview !== OVS.previewId || !/^data:image\/png;base64,/.test(data.src)) return;
  const img = document.createElement("img");
  img.alt = "Example of the overlay";
  img.src = data.src;
  img.style.opacity = (Number(APP_SETTINGS.overlayOpacity) || 100) / 100;
  box.replaceChildren(img);
}

function sendOverlayCommand(command, done) {
  try {
    window.chrome.webview.postMessage(command);
    showToast(done, "success");
  } catch (e) {}
}

function showOverlayNow() {
  const active = typeof overlayView === "function" && overlayView();
  sendOverlayCommand("overlay-show", active ? "The overlay is back" : "It shows in your next lobby, champion select or game");
}

function resetOverlayPosition() {
  sendOverlayCommand("overlay-reset", "The overlay is back at its usual place");
}

if (typeof window !== "undefined") {
  window.addEventListener("keydown", onOverlayKeyDown, true);
  Object.assign(window, { askOverlayKeys, handleOverlayKeys, setRunAsAdmin, renderOverlaySettings, setOverlaySetting, setOverlayPart, setOverlayPlace, setOverlayExample, listenOverlayKey, handleOverlayPreview, showOverlayNow, resetOverlayPosition });
}

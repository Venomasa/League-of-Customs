// ============================================================================
// League of Customs - Builder tab: pick a champion, give it items, see its stats and ability damage.
// The numbers are in builder_calc.js and builder_data.js; runes and saved builds are in builder_runes.js,
// popular builds in builder_popular.js, build 1 next to build 2 in builder_compare.js.
// ============================================================================

const BUILDER_KEY = "loc_builder";
const BUILDER_BOOT_SLOT = 6; // the ADC quest's own slot
const BUILDER = {
  champ: "", any: false, // any: a build without a champion, for all of them
  level: 18, role: "none", stacks: false, builds: [[], []], open: 0, target: { hp: 2000, armor: 50, mr: 50 },
  runes: [], minutes: 30, // runes of each build; the game time some of them grow with
  picking: false, kind: "finished", stats: [], search: "", note: "", ready: false,
  saving: false, saveName: "", importing: null, sent: null,
};
const BUILDER_KINDS = [["finished", "Finished"], ["boots", "Boots"], ["parts", "Parts"], ["starter", "Starters"]];
const BUILDER_STAT_FILTERS = [
  ["ad", "Attack Damage", "ad", ["ad"]], ["ap", "Ability Power", "ap", ["ap"]], ["as", "Attack Speed", "as", ["as"]], ["crit", "Critical Strike", "crit", ["crit"]],
  ["pen", "Penetration", "lethality", ["lethality", "armorPen", "magicPen", "magicPenPct"]], ["haste", "Ability Haste", "haste", ["haste"]], ["hp", "Health", "health", ["hp"]],
  ["armor", "Armor", "armor", ["armor"]], ["mr", "Magic Resist", "mr", ["mr"]], ["mana", "Mana", "mana", ["mana", "manaRegenPct"]], ["vamp", "Life Steal and Omnivamp", "lifesteal", ["lifesteal", "omnivamp"]], ["ms", "Move Speed", "move", ["ms", "msPct"]],
];

let _championFiles = {}; // id -> readChampionFile()
let _championFileAsked = {};

// What Data Dragon leaves out of a champion's stats, from the game's own file. null = not reachable now.
function loadChampionFile(id) {
  if (_championFiles[id]) return Promise.resolve(_championFiles[id]);
  if (_championFileAsked[id]) return _championFileAsked[id];
  const name = String(id).toLowerCase();
  const path = `game/data/characters/${name}/${name}.bin.json`;
  const files = _championFiles, asked = _championFileAsked;
  return (asked[id] = fetchGameFile(gamePatchOf(WIKI_STATE.patch), path)
    .catch(() => fetchGameFile("latest", path)) // the folder of a new patch comes a little later
    .then((json) => (files[id] = readChampionFile(json, id)))
    .catch(() => null)
    .then((file) => {
      delete asked[id];
      return file;
    }));
}

const isChampionId = (id) => typeof id === "string" && /^[A-Za-z]{2,20}$/.test(id);
const builderChamp = () => (BUILDER.champ ? (WIKI_STATE.championsMap || {})[BUILDER.champ] || null : BUILDER.any ? ANY_CHAMPION : null);
const builderItem = (id) => (id && (WIKI_STATE.allItems || {})[id]) || null;
const builderItemKnown = (id) => !Object.keys(WIKI_STATE.allItems || {}).length || !!builderItem(id); // before the list is here nothing counts as gone
const builderIsBootsId = (id) => (builderItem(id) ? builderIsBoots(id) : isBootsItem(id));

// Which boots and Tear items turn into which others, worked out once for each patch's items.
let _builderLinks = {};
function builderLinks() {
  if (_builderLinks.of !== WIKI_STATE.allItems) _builderLinks = { of: WIKI_STATE.allItems, boots: builderQuestBoots(WIKI_STATE.allItems), full: builderFullItems(WIKI_STATE.allItems) };
  return _builderLinks;
}
const builderOwnBoots = (id) => (BUILDER.role === "mid" && builderLinks().boots[id]) || id;

function saveBuilder() {
  const { champ, any, level, role, stacks, builds, runes, minutes, open, target } = BUILDER;
  safeLocalStorageSet(BUILDER_KEY, JSON.stringify({ champ, any, level, role, stacks, builds, runes, minutes, open, target }));
}

function loadBuilder() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(BUILDER_KEY) || "null"); } catch (e) { s = null; }
  if (!s || typeof s !== "object") return;
  BUILDER.champ = isChampionId(s.champ) ? s.champ : "";
  BUILDER.any = !BUILDER.champ && s.any === true;
  BUILDER.role = BUILDER_ROLES[s.role] ? s.role : "none";
  BUILDER.level = clampNumber(s.level, 1, builderMaxLevel(), 18);
  BUILDER.stacks = !!s.stacks;
  BUILDER.builds = [0, 1].map((i) => builderItemIds((s.builds || [])[i]));
  BUILDER.runes = [0, 1].map((i) => cleanBuilderRunes((s.runes || [])[i]));
  BUILDER.minutes = clampNumber(s.minutes, 0, 60, 30);
  BUILDER.open = s.open === 1 ? 1 : 0;
  const t = s.target || {};
  BUILDER.target = { hp: clampNumber(t.hp, 1, 30000, 2000), armor: clampNumber(t.armor, 0, 2000, 50), mr: clampNumber(t.mr, 0, 2000, 50) };
}

function clampNumber(v, min, max, usual) {
  const n = Math.round(Number(v));
  return v === "" || v === null || !Number.isFinite(n) ? usual : Math.min(max, Math.max(min, n));
}

const builderMaxLevel = () => (BUILDER.role === "top" ? 20 : 18);

function initBuilder() {
  if (!BUILDER.ready) {
    BUILDER.ready = true;
    BUILDER.builds = [new Array(7).fill(null), new Array(7).fill(null)];
    BUILDER.runes = [noRunes(), noRunes()];
    loadBuilder();
  }
  initWiki(); // champions and items
  loadBuilderPatch();
  if (BUILDER.champ) askBuilderChampion();
  renderBuilder();
}

// The game's own numbers for the patch the app is on.
let _builderPatch = "";
function loadBuilderPatch() {
  if (_builderPatch !== WIKI_STATE.patch) {
    _builderPatch = WIKI_STATE.patch;
    _championFiles = {}; // the old patch's answers still on their way go to the old lists
    _championFileAsked = {};
    if (BUILDER.champ && builderChamp()) askBuilderChampion();
  }
  loadBuilderNumbers(WIKI_STATE.patch, () => refreshBuilder());
}

// Called when champions, items or a champion's ability page arrive.
function refreshBuilder(champId) {
  if (!champId && BUILD_STATE.own) { keepOwnBuild(); renderBuildPanel(); }
  if (!BUILDER.ready || _activeAppTab !== "builder" || (champId && champId !== BUILDER.champ)) return;
  if (!champId) loadBuilderPatch();
  if (champId && document.getElementById("builderResults")) renderBuilderResults();
  else renderBuilder();
}

function askBuilderChampion() {
  const id = BUILDER.champ, c = builderChamp();
  if (!id) return;
  loadChampionFile(id).then(() => refreshBuilder(id));
  if (!c) return;
  requestLiveWiki("champion", id, c.name);
  if (!WIKI_STATE.champDetailCache[id]) {
    fetch(`https://ddragon.leagueoflegends.com/cdn/${WIKI_STATE.patch}/data/en_US/champion/${id}.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!json || !json.data || !json.data[id]) return;
        WIKI_STATE.champDetailCache[id] = json.data[id];
        refreshBuilder(id);
      })
      .catch(() => {}); // only the ability icons are missing then
  }
}

// ---------------------------------------------------------------------------
// Changes
// ---------------------------------------------------------------------------
// "" is a build for any champion. Items and runes stay when the champion changes.
function pickBuilderChampion(id) {
  const changed = id !== BUILDER.champ;
  Object.assign(BUILDER, { champ: id, any: !id, picking: false, search: "", note: "" });
  if (changed) Object.assign(BUILDER, { saving: false, saveName: "" });
  saveBuilder();
  askBuilderChampion();
  renderBuilder();
}

function openBuilderPicker(on) {
  BUILDER.picking = on;
  BUILDER.search = "";
  renderBuilder();
  const box = document.getElementById("builderChampSearch");
  if (on && box) box.focus();
}

function setBuilderLevel(v) {
  BUILDER.level = clampNumber(v, 1, builderMaxLevel(), 18);
  saveBuilder();
  renderBuilderResults();
}

function setBuilderRole(role) {
  const before = BUILDER.role;
  BUILDER.role = role;
  BUILDER.note = "";
  BUILDER.level = role === "top" && BUILDER.level === 18 ? 20 : Math.min(BUILDER.level, builderMaxLevel());
  BUILDER.builds.forEach((b) => {
    if (role === "bot") {
      const i = b.findIndex((id, n) => n < 6 && builderIsBoots(id));
      if (i >= 0) { b[BUILDER_BOOT_SLOT] = b[i]; b[i] = null; }
    } else if (before === "bot" && b[BUILDER_BOOT_SLOT]) {
      const free = b.slice(0, 6).indexOf(null);
      if (free >= 0) b[free] = b[BUILDER_BOOT_SLOT];
      else BUILDER.note = "There was no free slot for the boots.";
      b[BUILDER_BOOT_SLOT] = null;
    }
  });
  saveBuilder();
  renderBuilder();
}

function builderIsBoots(id) {
  const it = builderItem(id);
  return !!it && it.shopCategory === "boots";
}

function addBuilderItem(id) {
  const b = BUILDER.builds[BUILDER.open], it = builderItem(id);
  if (!it) return;
  const problem = builderItemProblem(it, b.map(builderItem));
  const slot = BUILDER.role === "bot" && builderIsBoots(id) ? BUILDER_BOOT_SLOT : b.slice(0, 6).findIndex((x) => !x);
  BUILDER.note = problem || (slot < 0 ? "All six slots are full. Click an item above to take it out." : "");
  if (!BUILDER.note) b[slot] = String(id);
  saveBuilder();
  renderBuilderResults();
}

function removeBuilderItem(slot) {
  BUILDER.builds[BUILDER.open][slot] = null;
  BUILDER.note = "";
  saveBuilder();
  renderBuilderResults();
}

function clearBuilderItems() {
  BUILDER.builds[BUILDER.open] = new Array(7).fill(null);
  BUILDER.note = "";
  saveBuilder();
  renderBuilderResults();
}

function openBuilderBuild(i) {
  BUILDER.open = i;
  BUILDER.note = "";
  saveBuilder();
  renderBuilderResults();
}

function copyBuilderBuild(from = BUILDER.open) {
  BUILDER.builds[1 - from] = BUILDER.builds[from].slice();
  BUILDER.runes[1 - from] = cleanBuilderRunes(BUILDER.runes[from]);
  openBuilderBuild(1 - from);
}

function setBuilderStacks(on) {
  BUILDER.stacks = on;
  saveBuilder();
  renderBuilderResults();
}

function setBuilderTarget(key, value) {
  BUILDER.target[key] = clampNumber(value, key === "hp" ? 1 : 0, key === "hp" ? 30000 : 2000, BUILDER.target[key]);
  saveBuilder();
  renderBuilderResults();
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
function builderItemsOf(build) {
  return build.map((id) => builderItem(builderOwnBoots(id)));
}

function builderStatsOf(build, runes = builderRunes()) {
  const r = computeBuild(builderChamp(), _championFiles[BUILDER.champ] || null, builderItemsOf(build), {
    level: BUILDER.level, role: BUILDER.role, fullStacks: BUILDER.stacks, allItems: WIKI_STATE.allItems, runes: builderRuneList(runes), minutes: BUILDER.minutes,
  });
  r.gold = build.reduce((n, id) => n + ((builderItem(id) && builderItem(id).gold.total) || 0), 0); // the quest's boots cost nothing more
  return r;
}

const builderChampIcon = (id) => !id ? `${CDRAGON_PLUGINS}/rcp-be-lol-game-data/global/default/v1/champion-icons/-1.png` : `https://ddragon.leagueoflegends.com/cdn/${WIKI_STATE.patch}/img/champion/${id}.png`;

function renderBuilder() {
  const root = document.getElementById("builderRoot");
  if (!root) return;
  const c = builderChamp();
  if (!WIKI_STATE.champions.length || (!WIKI_STATE.items.length && !WIKI_STATE.itemsFailed)) {
    root.innerHTML = '<div class="bd-empty">Loading champions and items...</div>';
    return;
  }
  if (WIKI_STATE.itemsFailed || !WIKI_STATE.champions[0].stats) { // the saved list has names only
    root.innerHTML = '<div class="bd-empty">The Builder needs Riot\'s champion and item data, and it could not be loaded.<button type="button" class="bd-btn" onclick="retryBuilder()">Try again</button></div>';
    return;
  }
  if (!c || BUILDER.picking) {
    root.innerHTML = `
      <div class="bd-pick-head">
        <h2>Choose a champion</h2>
        <input type="search" id="builderChampSearch" class="bd-search" placeholder="Search champions" aria-label="Search champions" value="${escapeHtml(BUILDER.search)}" oninput="BUILDER.search=this.value;renderBuilderChampions()" onkeydown="if(event.key==='Enter'){const b=document.querySelector('#builderChampions button');if(b)b.click()}">
        ${c ? '<button type="button" class="bd-btn" onclick="openBuilderPicker(false)">Back</button>' : ""}
      </div>
      ${savedBuilds().length ? `<details class="bd-saved-list" ${(BUILDER.listOpen === undefined ? !c : BUILDER.listOpen) ? "open" : ""} ontoggle="BUILDER.listOpen=this.open"><summary>Saved builds (${savedBuilds().length})</summary>${savedBuildsHtml()}</details>` : ""}
      <div class="bd-champions" id="builderChampions"></div>`;
    renderBuilderChampions();
    return;
  }
  root.innerHTML = `
    <div class="bd-top">
      <button type="button" class="bd-champ" onclick="openBuilderPicker(true)" title="Choose another champion">
        <img src="${builderChampIcon(c.id)}" alt="" width="64" height="64">
        <span><b>${escapeHtml(c.name)}</b><small>${c.any ? "Choose a champion" : "Change champion"}</small></span>
      </button>
      <label class="bd-level"><span>Level <b id="builderLevel">${BUILDER.level}</b></span>
        <input type="range" min="1" max="${builderMaxLevel()}" value="${BUILDER.level}" oninput="setBuilderLevel(this.value)"></label>
      <div class="bd-role"><span>Role quest</span>
        <div class="bd-seg" role="group" aria-label="Role quest">${Object.keys(BUILDER_ROLES).map((r) => `<button type="button" class="${r === BUILDER.role ? "active" : ""}" aria-pressed="${r === BUILDER.role}" title="${BUILDER_ROLES[r].text}" onclick="setBuilderRole('${r}')">${BUILDER_ROLES[r].label}</button>`).join("")}</div>
      </div>
      <label class="bd-check" title="Items and runes that grow, at their most: Rod of Ages, Mejai's, Manamune as Muramana, Legend runes, Conqueror">
        <input type="checkbox" ${BUILDER.stacks ? "checked" : ""} onchange="setBuilderStacks(this.checked)"> Full stacks</label>
    </div>
    <div class="bd-cols">
      <div class="bd-left">
        <div id="builderBuild"></div>
        <div class="bd-shop">
          <div class="bd-shop-bar">
            <div class="bd-seg" role="group" aria-label="Kind of items">${BUILDER_KINDS.map(([id, label]) => `<button type="button" data-kind="${id}" onclick="setBuilderKind('${id}')">${label}</button>`).join("")}</div>
            <input type="search" class="bd-search" placeholder="Search items" aria-label="Search items" value="${escapeHtml(BUILDER.search)}" oninput="BUILDER.search=this.value;renderBuilderShop()">
          </div>
          <div class="bd-filters">${BUILDER_STAT_FILTERS.map(([id, label, icon]) => `<button type="button" data-stat="${id}" title="${label}" aria-label="${label}" onclick="toggleBuilderStat('${id}')">${STAT_ICONS[icon]}</button>`).join("")}</div>
          <div class="bd-items" id="builderShop"></div>
        </div>
      </div>
      <div class="bd-right" id="builderResults"></div>
    </div>`;
  renderBuilderShop();
  renderBuilderResults();
}

function retryBuilder() {
  WIKI_STATE.itemsFailed = false;
  WIKI_STATE.champions = [];
  loadWikiChampionsDirect();
  loadWikiItemsDirect();
  renderBuilder();
}

function renderBuilderChampions() {
  const box = document.getElementById("builderChampions");
  if (!box) return;
  const want = tierPlainName(BUILDER.search);
  const list = WIKI_STATE.champions.filter((c) => tierPlainName(c.name).includes(want) || tierPlainName(c.id).includes(want)).sort((a, b) => a.name.localeCompare(b.name));
  const any = want ? "" : `<button type="button" class="is-any" onclick="pickBuilderChampion('')" title="Items and runes only, to save and use on any champion"><img src="${builderChampIcon("")}" alt="" width="60" height="60"><span>Any champion</span></button>`;
  box.innerHTML = any + list.map((c) => `<button type="button" onclick="pickBuilderChampion('${c.id}')"><img src="${builderChampIcon(c.id)}" alt="" width="60" height="60" loading="lazy"><span>${escapeHtml(c.name)}</span></button>`).join("") || '<p class="bd-none">No champion has this name.</p>';
}

function setBuilderKind(kind) {
  BUILDER.kind = kind;
  renderBuilderShop();
}

function toggleBuilderStat(id) {
  BUILDER.stats = BUILDER.stats.includes(id) ? BUILDER.stats.filter((x) => x !== id) : [...BUILDER.stats, id];
  renderBuilderShop();
}

function builderShopItems() {
  const questBoots = Object.values(builderLinks().boots), want = tierPlainName(BUILDER.search);
  const kinds = { finished: ["legendary"], boots: ["boots"], parts: ["basic", "epic"], starter: ["starter"] }[BUILDER.kind];
  return WIKI_STATE.items.filter((it) => {
    if (it.shopCategory === "consumable" || questBoots.includes(it.id)) return false;
    if (want) return tierPlainName(builderPlain(it.name)).includes(want); // a name is looked for in every kind
    if (!kinds.includes(it.shopCategory)) return false;
    const sums = builderItemStats(it).sums;
    return BUILDER.stats.every((id) => BUILDER_STAT_FILTERS.find((f) => f[0] === id)[3].some((k) => sums[k]));
  }).sort((a, b) => (BUILDER.kind === "finished" ? b.gold.total - a.gold.total : a.gold.total - b.gold.total) || a.name.localeCompare(b.name));
}

function renderBuilderShop() {
  const box = document.getElementById("builderShop");
  if (!box) return;
  document.querySelectorAll("[data-kind]").forEach((b) => b.classList.toggle("active", b.dataset.kind === BUILDER.kind && !BUILDER.search));
  document.querySelectorAll(".bd-filters [data-stat]").forEach((b) => {
    b.classList.toggle("active", BUILDER.stats.includes(b.dataset.stat));
    b.setAttribute("aria-pressed", String(BUILDER.stats.includes(b.dataset.stat)));
  });
  box.innerHTML = builderShopItems().map((it) => `<button type="button" data-item-tip="${it.id}" aria-label="${escapeHtml(builderPlain(it.name))}" onclick="addBuilderItem('${it.id}')"><img src="${lolItemIconUrl(it.id)}" alt="" width="42" height="42" loading="lazy"><span>${it.gold.total}</span></button>`).join("") || '<p class="bd-none">No item matches.</p>';
}

function builderSlotHtml(build, i) {
  const id = builderOwnBoots(build[i]);
  if (!id) return `<span class="bd-slot${i === BUILDER_BOOT_SLOT ? " is-boots" : ""}" title="${i === BUILDER_BOOT_SLOT ? "Boots slot of the ADC quest" : "Empty slot"}"></span>`;
  const full = BUILDER.stacks && builderLinks().full[id] ? builderLinks().full[id].id : id;
  return `<button type="button" class="bd-slot${i === BUILDER_BOOT_SLOT ? " is-boots" : ""}" data-item-tip="${full}" aria-label="Remove ${escapeHtml(builderPlain(lolItemName(full)))}" onclick="removeBuilderItem(${i})"><img src="${lolItemIconUrl(full)}" alt="" width="48" height="48"></button>`;
}

const builderNum = (n, digits = 0) => (Math.round(n * 10 ** digits) / 10 ** digits).toLocaleString("en-US", { maximumFractionDigits: digits });

// [icon, label, key of the result, decimals, unit, bonus key]
const BUILDER_ROWS = [
  ["Attack", [["ad", "Attack Damage", "ad", 0, "", "bonusAd"], ["as", "Attack Speed", "attackSpeed", 3], ["crit", "Critical Chance", "crit", 0, "%"], ["crit", "Critical Damage", "critDamage", 0, "%"], ["lethality", "Lethality", "lethality", 0], ["lethality", "Armor Penetration", "armorPen", 0, "%"], ["range", "Attack Range", "range", 0]]],
  ["Abilities", [["ap", "Ability Power", "ap", 0], ["haste", "Ability Haste", "haste", 0], ["haste", "Shorter Cooldowns", "cooldownCut", 1, "%"], ["haste", "Q, W, E Haste on top", "basicHaste", 0], ["haste", "Ultimate Haste on top", "ultHaste", 0], ["mpen", "Magic Penetration", "magicPen", 0], ["mpen", "Magic Penetration %", "magicPenPct", 0, "%"], ["mana", "Mana", "mana", 0, "", "bonusMana"], ["manaregen", "Mana per 5 s", "manaRegen", 1]]],
  ["Defense", [["health", "Health", "hp", 0, "", "bonusHp"], ["armor", "Armor", "armor", 0, "", "bonusArmor"], ["mr", "Magic Resist", "mr", 0, "", "bonusMr"], ["hpregen", "Health per 5 s", "hpRegen", 1], ["armor", "Health vs physical", "physicalHp", 0], ["mr", "Health vs magic", "magicHp", 0]]],
  ["Other", [["move", "Move Speed", "ms", 0], ["lifesteal", "Life Steal", "lifesteal", 1, "%"], ["omnivamp", "Omnivamp", "omnivamp", 1, "%"], ["health", "Heal and Shield Power", "healPower", 0, "%"], ["mr", "Tenacity", "tenacity", 0, "%"]]],
];
// Without a champion: what the items and runes add
const BUILDER_ANY_ROWS = [
  ["Attack", [["ad", "Attack Damage", "bonusAd", 0], ["ad", "Adaptive Force", "adaptive", 0], ["as", "Attack Speed", "addedAs", 0, "%"], ["crit", "Critical Chance", "crit", 0, "%"], ["crit", "Critical Damage", "addedCritDamage", 0, "%"], ["lethality", "Lethality", "lethality", 0], ["lethality", "Armor Penetration", "armorPen", 0, "%"]]],
  ["Abilities", [["ap", "Ability Power", "ap", 0], ...BUILDER_ROWS[1][1].slice(1, -2), ["mana", "Mana", "bonusMana", 0], ["manaregen", "Base Mana Regen", "addedManaRegen", 0, "%"]]],
  ["Defense", [["health", "Health", "bonusHp", 0], ["armor", "Armor", "bonusArmor", 0], ["mr", "Magic Resist", "bonusMr", 0], ["hpregen", "Base Health Regen", "addedHpRegen", 0, "%"]]],
  ["Other", [["move", "Move Speed", "addedMs", 0], ["move", "Move Speed %", "addedMsPct", 1, "%"], ...BUILDER_ROWS[3][1].slice(1)]],
];
const BUILDER_ALWAYS = ["ad", "attackSpeed", "ap", "haste", "hp", "armor", "mr", "ms", "range", "physicalHp", "magicHp", "hpRegen"];

function builderRowShown(key, r, any) {
  if (key === "critDamage") return !!r.crit;
  return (any ? ["bonusAd", "ap", "bonusHp"] : BUILDER_ALWAYS).includes(key) || Math.abs(r[key]) > 0.001;
}

function builderStatsHtml(r) {
  const any = builderChamp().any;
  const boxes = (any ? BUILDER_ANY_ROWS : BUILDER_ROWS).map(([title, rows]) => {
    const shown = rows.filter((row) => builderRowShown(row[2], r, any));
    return !shown.length ? "" : `<section><h3>${title}</h3>${shown.map(([icon, label, key, digits, unit, bonus]) => `
      <div class="bd-stat"><span>${STAT_ICONS[icon]}${label}</span>
        <b>${any && r[key] > 0 ? "+" : ""}${builderNum(r[key], digits)}${unit || ""}${bonus && Math.abs(r[bonus]) >= 0.5 ? `<small title="From items, runes, quest and passives">${r[bonus] < 0 ? "\u2212" : "+"}${builderNum(Math.abs(r[bonus]))}</small>` : ""}</b></div>`).join("")}</section>`;
  });
  return `<div class="bd-stats"><div>${boxes[0]}${boxes[2]}</div><div>${boxes[1]}${boxes[3]}</div></div>
    ${any ? "" : `<div class="bd-dps"><span>Basic attack damage per second on a target with ${BUILDER.target.armor} armor</span><b>${builderNum(r.dpsRaw * damageTaken("physical", r, BUILDER.target))}</b></div>`}
    ${builderNotesHtml(r)}`;
}

function builderNotesHtml(r) {
  const c = builderChamp();
  const byItem = new Map();
  const byChampion = c.any ? r.notCounted.filter(({ item, name }) => (BUILDER_PASSIVES[item.id] || {}).base && BUILDER_PASSIVES[item.id].counted.includes(name)) : [];
  r.notCounted.filter((x) => !byChampion.includes(x)).forEach(({ item, name }) => byItem.set(item.id, { item, names: [...((byItem.get(item.id) || {}).names || []), name] }));
  const lines = [];
  const file = _championFiles[c.id], old = file && BUILDER_PASSIVE_READERS[c.id] && !file.passive;
  if (c.any) lines.push("This is what the items and runes add to any champion. Choose a champion to see its full stats and ability damage.");
  else if (!file) lines.push("Attack damage per level and the attack speed ratio are still missing: the game's champion file has not loaded.");
  if (r.championPassive) lines.push(`${escapeHtml(c.name)}'s passive, ${escapeHtml(r.championPassive)}, is counted.${old ? ` Its numbers are from patch ${toOfficialLeaguePatch(BUILDER_SAVED_NUMBERS.patch)}: the current file does not have them where the app looks.` : ""}`);
  else if (!c.any) lines.push(`${escapeHtml(c.name)}'s passive is not counted.`);
  if (r.fixedAttackSpeed) lines.push(`Items do not change ${escapeHtml(c.name)}'s attack speed.`);
  if (byChampion.length) lines.push(`Counted once there is a champion: ${byChampion.map(({ item, name }) => `<span data-item-tip="${item.id}">${escapeHtml(builderPlain(item.name))}</span> (${escapeHtml(name)})`).join("; ")}.`);
  if (byItem.size) lines.push(`Not counted from items: ${Array.from(byItem.values()).map(({ item, names }) => `<span data-item-tip="${item.id}">${escapeHtml(builderPlain(item.name))}</span> (${names.map((n) => escapeHtml(n)).join(", ")})`).join("; ")}.`);
  const runes = [...r.runesCounted, ...r.runesNotCounted].length;
  if (runes) lines.push(r.runesNotCounted.length ? `${r.runesCounted.length} of ${runes} runes are in these numbers: the Runes tab says which.` : "All the chosen runes are in these numbers.");
  lines.push(builderPatchText());
  return `<div class="bd-notes">${lines.map((l) => `<p>${l}</p>`).join("")}</div>`;
}

// Where the numbers are from, and what could not be brought up to date.
function builderPatchText() {
  const now = gamePatchOf(WIKI_STATE.patch), n = BUILDER_NUMBERS;
  const names = (ids) => ids.filter((id) => builderItem(id) && id !== "1206").map((id) => escapeHtml(builderPlain(builderItem(id).name))).join(", ");
  if (n.patch !== now) return n.loading ? "Reading the numbers of this patch from the game's files..." : `Stats are from patch ${toOfficialLeaguePatch(now)}. The numbers of a few passives are still from patch ${toOfficialLeaguePatch(n.patch)}: the game's newer files could not be loaded.`;
  return `Numbers of patch ${toOfficialLeaguePatch(now)}, from Riot's Data Dragon and the game's own files.${names(n.missing) ? ` Only the passives of ${names(n.missing)} are from patch ${toOfficialLeaguePatch(BUILDER_SAVED_NUMBERS.patch)}.` : ""}`;
}

function builderAbilitiesHtml(r) {
  const id = BUILDER.champ, t = BUILDER.target;
  const input = (key, label, icon) => `<label title="${label}">${STAT_ICONS[icon]}<input type="number" min="0" value="${t[key]}" aria-label="Target's ${label}" onchange="setBuilderTarget('${key}', this.value)"></label>`;
  const spells = (WIKI_STATE.champDetailCache[id] || {}).spells || [];
  const live = liveWikiEntry("champion", id);
  const groups = new Map();
  abilityRows(getChampionSkillsData(id), r, t).forEach((row) => {
    const k = row.key + row.name;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(row);
  });
  const value = (row) => {
    if (!row.damage) return `<td colspan="6" class="bd-formula">${escapeHtml(row.formula)}</td>`;
    if (row.damage.length > 6) return `<td colspan="6">${builderNum(row.damage[Math.min(BUILDER.level, row.damage.length) - 1])} <small>at level ${BUILDER.level}</small></td>`;
    const last = row.damage.length - 1;
    return row.damage.map((n, i) => `<td${i === last ? ` colspan="${6 - last}"` : ""}>${builderNum(n)}</td>`).join("");
  };
  const cards = Array.from(groups.values()).map((rows) => {
    const img = spells["QWER".indexOf(rows[0].key)];
    return `<section class="bd-spell"><h3>${img && img.image ? `<img src="https://ddragon.leagueoflegends.com/cdn/${WIKI_STATE.patch}/img/spell/${img.image.full}" alt="" width="30" height="30">` : ""}<kbd>${rows[0].key}</kbd>${escapeHtml(rows[0].name)}</h3>
      <table>${rows.map((row) => `<tr class="${row.type ? "is-" + row.type : ""}" title="${escapeHtml(row.formula)}"><th scope="row">${escapeHtml(row.label)}${row.damage && !row.type ? " <small>before resistances</small>" : ""}</th>${value(row)}</tr>`).join("")}</table></section>`;
  }).join("");
  const loading = live && live.status === "loading";
  const source = liveWikiData("champion", id) ? "" : loading ? '<p>Loading the current numbers from the official wiki...</p>' : cards ? "<p>These are saved ability numbers from patch 25.15: the official wiki could not be reached.</p>" : "";
  return `<div class="bd-target"><b>Target</b>${input("hp", "Health", "health")}${input("armor", "Armor", "armor")}${input("mr", "Magic Resist", "mr")}</div>
    ${loading ? "" : cards || '<p class="bd-none">The wiki lists no damage per rank for these abilities.</p>'}
    <div class="bd-notes">${source}<p>Damage of each rank on a target at full health, after its resistances and your penetration. Point at a line for its formula. Item and passive damage is not added.</p></div>`;
}

function renderBuilderResults() {
  const box = document.getElementById("builderResults"), top = document.getElementById("builderBuild");
  if (!box || !top || !builderChamp()) return;
  const anyChampion = builderChamp().any;
  const build = BUILDER.builds[BUILDER.open], results = BUILDER.builds.map((b, i) => builderStatsOf(b, BUILDER.runes[i])), r = results[BUILDER.open];
  const level = document.getElementById("builderLevel");
  if (level) level.textContent = BUILDER.level;
  const slots = BUILDER.role === "bot" ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4, 5];
  const any = build.some(Boolean) || builderRuneIds(builderRunes()).length;
  top.innerHTML = `
    <div class="bd-build">
      <div class="bd-build-bar">
        <div class="bd-seg" role="group" aria-label="Build">${[0, 1].map((i) => `<button type="button" class="${i === BUILDER.open ? "active" : ""}" aria-pressed="${i === BUILDER.open}" onclick="openBuilderBuild(${i})">Build ${i + 1}</button>`).join("")}</div>
        <span class="bd-gold">${STAT_ICONS.gold}${builderNum(r.gold)}</span>
        <span class="bd-actions">
          ${anyChampion ? "" : `<button type="button" class="bd-btn" id="builderPopular" aria-haspopup="dialog" onclick="askPopularBuild()">Popular builds</button>`}
          ${any ? `<button type="button" class="bd-btn" onclick="copyBuilderBuild()" title="Copy these items and runes to the other build, then change one and compare">Copy to build ${2 - BUILDER.open}</button><button type="button" class="bd-btn" onclick="clearBuilderItems()">Clear items</button>
          <button type="button" class="bd-btn is-main" onclick="openBuilderSave(true)">Save</button>
          <button type="button" class="bd-btn is-main" onclick="importBuilderBuild(currentBuilderBuild(''))" title="Send the runes and items to the League client" ${BUILDER.importing ? "disabled" : ""}>${BUILDER.importing ? "Importing..." : "Import to League"}</button>` : ""}
        </span>
      </div>
      ${BUILDER.saving && any ? `<form class="bd-save" onsubmit="event.preventDefault();saveBuilderBuild()"><input type="text" id="builderSaveName" class="bd-search" maxlength="40" aria-label="Name of the build" value="${escapeHtml(BUILDER.saveName)}" oninput="BUILDER.saveName=this.value"><button type="submit" class="bd-btn is-main">Save build</button><button type="button" class="bd-btn" onclick="openBuilderSave(false)">Cancel</button></form>` : ""}
      <div class="bd-slots">${slots.map((i) => builderSlotHtml(build, i)).join("")}</div>
      <p class="bd-note" role="status">${escapeHtml(BUILDER.note)}</p>
    </div>`;
  const tabs = tabbed("builder", [["stats", "Stats", builderStatsHtml(r)], ["abilities", "Ability damage", anyChampion ? "" : builderAbilitiesHtml(r)], ["runes", "Runes", builderRunesHtml(r)], ["compare", "Compare", builderCompareHtml(results)], ["saved", `Saved (${savedBuilds().length})`, savedBuildsHtml()]]);
  box.innerHTML = `${tabs.bar}${tabs.panes}`;
}

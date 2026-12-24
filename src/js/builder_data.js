// ============================================================================
// League of Customs - Builder: the numbers of the running patch
// Data Dragon has the item stats, the base stats and the rune texts. What it leaves out is read from the
// game's own files on CommunityDragon, in the folder of the same patch, once per patch and then kept.
// ============================================================================

// Where each number is in the game's item file: a named value, or a part of a named calculation.
const BUILDER_ITEM_SOURCES = {
  3003: { ap: ["APFromMana"] },
  3040: { ap: ["APFromMana"] },
  3004: { ad: ["BonusADFromMana", 0] },
  3042: { ad: ["BonusADFromMana", 0] },
  3119: { hp: ["BonusHPFromMana", 0] },
  3121: { hp: ["BonusHPFromMana", 0] },
  3053: { ad: ["ADtoAD"] },
  2517: { flat: ["{e4d9f16b}", 0], melee: ["{e4d9f16b}", 1], ranged: ["{87892572}", 1] },
  2526: { healPower: ["BonusHSPCalc", 0] },
  2530: { healPower: ["BonusHSPCalc", 0] },
  3170: { adaptive: ["MSAdaptiveRatio"] },
  1206: { share: ["BonusADAP"] }, // the mid quest's reward
};

// The same numbers as they were in this patch, for when the files cannot be reached.
const BUILDER_SAVED_NUMBERS = {
  patch: "16.24",
  items: {
    3003: { ap: 0.01 }, 3040: { ap: 0.02 }, 3004: { ad: 0.02 }, 3042: { ad: 0.02 }, 3119: { hp: 0.15 }, 3121: { hp: 0.15 }, 3053: { ad: 0.5 },
    2517: { flat: 5, melee: 0.13, ranged: 0.1 }, 2526: { healPower: 0.005 }, 2530: { healPower: 0.005 }, 3170: { adaptive: 0.05 }, 1206: { share: 0.08 },
  },
  // Items of one group cannot be owned together.
  groups: [
    ["3033", "3035", "3036", "3071", "3302", "6694"],
    ["1001", "3006", "3008", "3009", "3020", "3047", "3111", "3158", "3168", "3170", "3171", "3172", "3173", "3174", "3175"],
    ["3119", "3121"],
    ["2526", "2530"],
    ["3135", "3137", "3302", "4630", "8010"],
    ["3068", "6660", "6664"],
    ["1054", "1055", "1056", "1086", "1101", "1102", "1103", "1105", "1106", "1107", "1120", "3865", "3869", "3870", "3871", "3876", "3877"],
    ["2420", "2421"],
    ["3102", "3814", "4632"],
    ["2525", "3003", "3040", "3053", "3155", "3156", "6673"],
    ["3074", "3077", "3748", "6631", "6698"],
    ["2510", "3057", "3078", "3100", "3508", "3877", "6662"],
    ["3599", "3600"],
    ["2003", "2031"],
    ["3803", "6657"],
    ["2051", "3112", "3177", "3184"],
    ["3075", "3076"],
    ["2526", "3003", "3004", "3070", "3119"],
    ["1082", "3041"],
    ["3004", "3042"],
    ["3139", "3140"],
  ],
  shards: [[5008, 5005, 5007], [5008, 5010, 5001], [5011, 5013, 5001]],
  shardTexts: {
    5001: "+10-180 Health (based on level)", 5005: "+10% Attack Speed", 5007: "+8 Ability Haste", 5008: "+9 Adaptive Force",
    5010: "+2.5% Move Speed", 5011: "+65 Health", 5013: "+15% Tenacity and Slow Resist",
  },
};

// The numbers in use, and which of them the file of their own patch did not have.
const BUILDER_NUMBERS = { ...BUILDER_SAVED_NUMBERS, missing: [], asked: "", loading: false };
const BUILDER_NUMBERS_KEY = "loc_builder_numbers";
const BUILDER_NUMBERS_AGE = 2 * 86400000; // Riot also changes numbers in the middle of a patch

const cleanFloat = (x) => Math.round(x * 100000) / 100000; // 0.019999999552965164 -> 0.02
const formulaPart = (calculation, i) => ((calculation && calculation.mFormulaParts) || [])[i];

// The game's item file -> { items, groups, missing }, or null when it is something else.
function readItemFile(json) {
  const items = {}, missing = [];
  Object.keys(BUILDER_ITEM_SOURCES).forEach((id) => {
    const record = json && json["Items/" + id], found = {};
    Object.entries(BUILDER_ITEM_SOURCES[id]).forEach(([key, [name, part]]) => {
      let n;
      if (part === undefined) n = (((record && record.mDataValues) || []).find((v) => v.mName === name) || {}).mValue;
      else {
        const p = formulaPart(((record && record.mItemCalculations) || {})[name], part) || {};
        n = Number.isFinite(p.mCoefficient) ? p.mCoefficient : p.mNumber;
      }
      if (Number.isFinite(n)) found[key] = cleanFloat(n);
    });
    const whole = Object.keys(found).length === Object.keys(BUILDER_ITEM_SOURCES[id]).length;
    items[id] = whole ? found : BUILDER_SAVED_NUMBERS.items[id];
    if (!whole) missing.push(id);
  });
  const members = {};
  Object.keys(json || {}).forEach((key) => {
    const id = /^Items\/(\d{4})$/.exec(key);
    if (id) (json[key].mItemGroups || []).forEach((g) => (members[g] = members[g] || []).push(id[1]));
  });
  const groups = Object.keys(members).filter((g) => json[g] && json[g].mMaxGroupOwnable === 1 && members[g].length > 1).map((g) => members[g]);
  return groups.length ? { items, groups, missing } : null;
}

// Riot's lists of runes and rune trees -> the stat shards: which can be chosen in each row, and their texts.
function readShardFiles(perks, styles) {
  const rows = (((styles && styles.styles) || [])[0] || { slots: [] }).slots.filter((s) => s.type === "kStatMod").map((s) => s.perks);
  const shardTexts = {};
  rows.flat().forEach((id) => {
    const p = (Array.isArray(perks) ? perks : []).find((x) => x.id === id);
    if (p) shardTexts[id] = builderPlain(p.longDesc);
  });
  return rows.length === 3 && rows.flat().every((id) => shardTexts[id]) ? { shards: rows, shardTexts } : null;
}

const gamePatchOf = (version) => String(version || "").split(".").slice(0, 2).join(".");

function fetchGameFile(patch, path) {
  // no-cache: ask whether the kept copy is still the current one
  return fetch(`https://raw.communitydragon.org/${patch}/${path}`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
}

function useBuilderNumbers(n) {
  if (!n || !n.items || !Array.isArray(n.groups) || !Array.isArray(n.shards) || !n.shardTexts) return false;
  Object.assign(BUILDER_NUMBERS, { patch: n.patch, items: n.items, groups: n.groups, shards: n.shards, shardTexts: n.shardTexts, missing: n.missing || [] });
  return true;
}

// Called when the Builder opens and when the app moves to a new patch. done: draw the page again.
function loadBuilderNumbers(version, done) {
  const patch = gamePatchOf(version);
  if (!/^\d+\.\d+$/.test(patch) || BUILDER_NUMBERS.asked === patch) return;
  BUILDER_NUMBERS.asked = patch;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(BUILDER_NUMBERS_KEY) || "null"); } catch (e) {}
  useBuilderNumbers(saved);
  if (saved && saved.patch === patch && Date.now() - saved.at < BUILDER_NUMBERS_AGE) return;
  BUILDER_NUMBERS.loading = true;
  const lists = "plugins/rcp-be-lol-game-data/global/default/v1/";
  Promise.all([fetchGameFile(patch, "game/items.cdtb.bin.json"), fetchGameFile(patch, lists + "perks.json"), fetchGameFile(patch, lists + "perkstyles.json")])
    .then(([itemFile, perks, styles]) => {
      const items = readItemFile(itemFile), shards = readShardFiles(perks, styles);
      if (!items || !shards) throw new Error("the game files look different");
      if (BUILDER_NUMBERS.asked !== patch) return;
      const numbers = { patch, at: Date.now(), ...items, ...shards };
      useBuilderNumbers(numbers);
      safeLocalStorageSet(BUILDER_NUMBERS_KEY, JSON.stringify(numbers));
    })
    .catch(() => {
      if (BUILDER_NUMBERS.asked === patch) setTimeout(() => { if (BUILDER_NUMBERS.asked === patch) BUILDER_NUMBERS.asked = ""; }, 60000); // ask again later
    })
    .then(() => {
      BUILDER_NUMBERS.loading = false;
      done();
    });
}

// ---------------------------------------------------------------------------
// The game's champion file
// ---------------------------------------------------------------------------
// "4% at level 1, +1% per level, +2% from 10 on": the way the game writes a number that grows by level.
function readLevelSteps(part) {
  if (!part || !Number.isFinite(part.mLevel1Value)) return null;
  return {
    first: cleanFloat(part.mLevel1Value), per: cleanFloat(part.mInitialBonusPerLevel || 0),
    steps: (part.mBreakpoints || []).map((b) => [b.mLevel, Number.isFinite(b.mBonusPerLevelAtAndAfter) ? cleanFloat(b.mBonusPerLevelAtAndAfter) : null, cleanFloat(b.mAdditionalBonusAtThisLevel || 0)]),
  };
}

function levelStepsAt(s, level) {
  let n = s.first, per = s.per;
  for (let i = 2; i <= Math.min(level, 18); i++) {
    const step = s.steps.find((x) => x[0] === i);
    if (step && step[1] !== null) per = step[1];
    n += per + (step ? step[2] : 0);
  }
  return n;
}

// Champion -> [the spell its numbers are in, how to read them]
const BUILDER_PASSIVE_READERS = {
  Hecarim: ["HecarimPassive", (value, part) => ({ share: readLevelSteps((part("BonusAD", 0) || {}).mSubpart) })],
  Pyke: ["PykePassive", (value) => ({ hpPerAd: value("HPPerBAD") })],
  Rammus: ["RammusP", (value) => ({ armor: value("ArmorRatio"), mr: value("MagicResistRatio") })],
  Vladimir: ["VladimirBloodGorged", (value) => ({ hpPerAp: value("HPforAP"), hpFromAp: value("APRatioBonusHP") })],
  Jhin: ["JhinPassive", (value, part) => ({
    share: readLevelSteps(part("TotalADPercent", 0)), crit: (part("TotalADPercent", 1) || {}).mCoefficient, as: (part("TotalADPercent", 2) || {}).mCoefficient,
    critDamage: 1 - value("CritReductionPercent"), asPerLevel: value("PercentAttackSpeedPerLevel"),
  })],
  Yasuo: ["YasuoPassive", (value) => ({ critDamage: value("CritDamageMod"), critTimes: 1 + value("CritChanceMultiplier"), adPerCrit: value("YasuoCritToAD") / 100 })],
  Yone: ["YonePassive", (value) => ({ critDamage: value("CritDamageMod"), critTimes: 1 + value("CritChanceMultiplier"), adPerCrit: value("YoneCritToAD") / 100 })],
  Senna: ["SennaPassive", (value) => ({ critDamage: value("CritDamageMod") })],
  Zeri: ["ZeriQ", (value) => ({ attackSpeedCap: value("AttackSpeedCap") })],
};

function readChampionPassive(champ, json) {
  const [spell, read] = BUILDER_PASSIVE_READERS[champ] || [];
  const key = spell && Object.keys(json).find((k) => k.endsWith("/" + spell) && json[k] && json[k].mSpell);
  if (!key) return null;
  const s = json[key].mSpell;
  const value = (name) => ((((s.DataValues || []).find((v) => v.name === name) || {}).values) || [])[1]; // [0] is the ability before it is learned
  const got = read(value, (calculation, i) => formulaPart((s.mSpellCalculations || {})[calculation], i));
  Object.keys(got).forEach((k) => { if (typeof got[k] === "number") got[k] = cleanFloat(got[k]); });
  return Object.values(got).every((x) => (typeof x === "number" ? Number.isFinite(x) : !!x)) ? got : null;
}

// What Data Dragon does not have of a champion.
function readChampionFile(json, champ) {
  const key = Object.keys(json || {}).find((k) => /^Characters\/[^/]+\/CharacterRecords\/Root$/i.test(k));
  const r = key && json[key];
  const n = (x) => (x && typeof x === "object" ? x.baseValue : x);
  if (!r || !Number.isFinite(n(r.baseDamageModifiable))) return null;
  const round = (x) => Math.round(x * 1000) / 1000;
  return {
    adPerLevel: round(n(r.damagePerLevelModifiable) || 0), asRatio: round(n(r.attackSpeedRatioModifiable) || 0), critDamage: round(n(r.critDamageMultiplier) || 2),
    adaptiveAp: (r.mAdaptiveForceToAbilityPowerWeight || 0) >= 0.5, passive: readChampionPassive(champ, json),
  };
}

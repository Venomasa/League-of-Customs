// ============================================================================
// League of Customs - Builder: the numbers
// Base stats, item stats and rune texts are Riot's (Data Dragon). What Data Dragon leaves out comes from
// the game's own files (builder_data.js).
// Rules: https://wiki.leagueoflegends.com/en-us/Champion_statistic , /Attack_speed , /Movement_speed , /Armor_penetration
// ============================================================================

const BUILDER_ROLES = {
  none: { label: "None", text: "No role quest" },
  top: { label: "Top", text: "Level cap 20" },
  mid: { label: "Mid", text: "More bonus AD and AP, tier 3 boots" },
  bot: { label: "ADC", text: "Boots get their own slot" },
};

// "+45% Attack Speed" -> which sum it goes to
const BUILDER_STAT_NAMES = {
  "attack damage": "ad", "ability power": "ap", "health": "hp", "mana": "mana", "armor": "armor", "magic resist": "mr",
  "ability haste": "haste", "attack speed%": "as", "critical strike chance%": "crit", "critical strike damage%": "critDamage",
  "move speed": "ms", "move speed%": "msPct", "lethality": "lethality", "magic penetration": "magicPen",
  "base health regen%": "hpRegenPct", "base mana regen%": "manaRegenPct", "life steal%": "lifesteal", "omnivamp%": "omnivamp",
  "heal and shield power%": "healPower", "gold per 10 seconds": "gold10",
};
const BUILDER_PRODUCT_STATS = { "armor penetration%": "armorPen", "magic penetration%": "magicPenPct", "tenacity%": "tenacity" };

function builderPlain(html) {
  return String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function builderItemStats(item) {
  const sums = {}, unknown = [];
  extractItemStats(item || {}).forEach((s) => {
    const n = parseFloat(String(s.val).replace("+", ""));
    const key = s.name.trim().toLowerCase() + (/%/.test(s.val) ? "%" : "");
    const id = BUILDER_STAT_NAMES[key] || BUILDER_PRODUCT_STATS[key];
    if (!id || !Number.isFinite(n)) unknown.push(`${s.val} ${s.name}`);
    else sums[id] = (sums[id] || 0) + n;
  });
  return { sums, unknown };
}

// Growth is slower on the first levels than on the last ones.
function builderGrowth(perLevel, level) {
  const n = level - 1;
  return (perLevel || 0) * n * (0.7025 + 0.0175 * n);
}

function builderMoveSpeed(raw) {
  if (raw > 490) return 415 + 75 * 0.8 + (raw - 490) * 0.5;
  return raw > 415 ? 415 + (raw - 415) * 0.8 : raw;
}

// Passives that are plain stats: `t` is the item's own text, `n` its numbers from the game's item file.
// Each returns what it adds, from the sums before it; `counted` are the passive names it covers.
// base: needs the champion's own stats, or whether it is melee: not counted in a build for any champion.
// innate: stats the game counts as the item's own (Jack of All Trades).
const BUILDER_PASSIVES = {
  3089: { counted: ["Magical Opus"], first: true, add: (s, t) => ({ apPct: textNumber(t, /by (\d+)%/) }) },
  2501: { counted: ["Tyranny"], add: (s, t) => ({ ad: (s.bonusHp * textNumber(t, /([\d.]+)% of your bonus Health/i)) / 100 }) },
  4633: { counted: ["Void Infusion"], add: (s, t) => ({ ap: (s.bonusHp * textNumber(t, /([\d.]+)% of your bonus Health/i)) / 100 }) },
  3083: { counted: ["Warmog's Vitality"], first: true, add: (s, t) => ({ hp: (s.itemHp * textNumber(t, /([\d.]+)% of your Item Health/i)) / 100 }) },
  3003: { counted: ["Awe"], add: (s, t, n) => ({ ap: s.bonusMana * n.ap }) },
  3040: { counted: ["Awe"], add: (s, t, n) => ({ ap: s.bonusMana * n.ap }) },
  3004: { base: true, counted: ["Awe"], add: (s, t, n) => ({ ad: s.maxMana * n.ad }) },
  3042: { base: true, counted: ["Awe"], add: (s, t, n) => ({ ad: s.maxMana * n.ad }) },
  3119: { counted: ["Awe"], first: true, add: (s, t, n) => ({ hp: s.bonusMana * n.hp }) },
  3121: { counted: ["Awe"], first: true, add: (s, t, n) => ({ hp: s.bonusMana * n.hp }) },
  2526: { counted: ["Harmony"], add: (s, t, n) => ({ healPower: s.bonusMana * n.healPower }) },
  2530: { counted: ["Harmony"], add: (s, t, n) => ({ healPower: s.bonusMana * n.healPower }) },
  3053: { base: true, counted: ["The Claws that Catch"], innate: "ad", add: (s, t, n) => ({ ad: s.baseAd * n.ad }) },
  3170: { base: true, counted: ["Noxian Fervor"], add: (s, t, n) => ({ adaptiveMs: n.adaptive }) },
  2517: { base: true, counted: ["Famine"], last: true, add: (s, t, n) => ({ haste: n.flat + s.bonusAd * (s.ranged ? n.ranged : n.melee) }) },
  6621: { counted: ["First Light"], add: (s, t) => ({
    ap: (s.manaRegenPct / 100) * textNumber(t, /(\d+) Ability Power per/i),
    healPower: (s.manaRegenPct / 100) * textNumber(t, /([\d.]+)% Heal and Shield/i) }) },
  // Only with "full stacks"
  6657: { stacks: true, counted: ["Timeless"], first: true, add: (s, t) => {
    const n = textNumber(t, /up to (\d+) times/i);
    return { hp: n * textNumber(t, /(\d+) Health/i), mana: n * textNumber(t, /(\d+) Mana/i), ap: n * textNumber(t, /(\d+) Ability Power/i) };
  } },
  3032: { stacks: true, counted: ["Practice Makes Lethal"], innate: "crit", first: true, add: (s, t) => ({ crit: textNumber(t, /up to (\d+)%/i) }) },
  1082: { stacks: true, counted: ["Glory"], add: (s, t) => ({ ap: textNumber(t, /up to (\d+)/i) * textNumber(t, /(\d+) Ability Power per/i) }) },
  3041: { stacks: true, counted: ["Glory"], first: true, add: (s, t) => ({ ap: textNumber(t, /up to (\d+)/i) * textNumber(t, /(\d+) Ability Power per/i), msPct: textNumber(t, /(\d+)% Move Speed/i) }) },
  3008: { stacks: true, counted: ["Slay"], add: (s, t) => ({ omnivamp: textNumber(t, /Gain ([\d.]+)%/i) * textNumber(t, /up to (\d+) times/i) }) },
  3168: { stacks: true, counted: ["Slay"], add: (s, t) => ({ omnivamp: textNumber(t, /Gain ([\d.]+)%/i) * textNumber(t, /up to (\d+) times/i) }) },
};

// Champion passives that change these stats all the time. `p` are their numbers: `saved` here, replaced by the
// ones in the champion's current game file (readChampionPassive).
const BUILDER_CHAMPION_PASSIVES = {
  Hecarim: { name: "Warpath", saved: { share: { first: 0.12, per: 0, steps: [3, 6, 9, 12, 15, 18].map((l) => [l, null, 0.02]) } }, add: (s, p) => ({ ad: s.bonusMs * levelStepsAt(p.share, s.level) }) },
  Pyke: { name: "Gift of the Drowned Ones", saved: { hpPerAd: 14 }, add: (s, p) => ({ ad: s.bonusHp / p.hpPerAd, hp: -s.bonusHp }) },
  Rammus: { name: "Rolling Armordillo", saved: { armor: 0.15, mr: 0.15 }, add: (s, p) => ({ ad: p.armor * s.armor + p.mr * s.mr }) },
  Vladimir: { name: "Crimson Pact", saved: { hpPerAp: 30, hpFromAp: 1.6 }, add: (s, p) => ({ ap: s.bonusHp / p.hpPerAp, hp: p.hpFromAp * s.ap }) },
  Jhin: { name: "Whisper", saved: { share: { first: 0.04, per: 0.01, steps: [[10, 0.02, 0], [12, 0.04, 0]] }, crit: 0.35, as: 0.3, critDamage: 0.75, asPerLevel: 0.03 },
    adPct: (s, p) => 100 * levelStepsAt(p.share, s.level) + p.crit * s.crit + p.as * s.bonusAs },
  Yasuo: { name: "Way of the Wanderer", saved: { critDamage: 0.95, critTimes: 2, adPerCrit: 0.5 } },
  Yone: { name: "Way of the Hunter", saved: { critDamage: 0.95, critTimes: 2, adPerCrit: 0.5 } },
  Ashe: { name: "Frost Shot", saved: {}, critBase: 2 }, // her crits add nothing, but her crit chance raises every attack by as much
  // Only the rule for these: their stacks are not counted
  Senna: { saved: { critDamage: 0.8 } },
  Belveth: { saved: { attackSpeedCap: Infinity } },
  Zeri: { saved: { attackSpeedCap: 1.5 } },
};

// NaN when the text does not have it (Riot worded it differently): nothing is counted then, and the page says so.
function textNumber(text, re) {
  const m = re.exec(text);
  return m ? parseFloat(m[1]) : NaN;
}

// ---------------------------------------------------------------------------
// Runes: every number is read from the rune's own text (Data Dragon).
// first: health and mana, before what is worked out from them. last: shares of the finished stats.
// stacks: what "full stacks" adds. More than one rule is a list.
// ---------------------------------------------------------------------------
const byLevelRange = (t, re, level) => {
  const m = re.exec(t);
  return m ? parseFloat(m[1]) + ((parseFloat(m[2]) - parseFloat(m[1])) * (Math.min(level, 18) - 1)) / 17 : NaN;
};
const meleeOrRanged = (t, unit, ranged) => textNumber(t, new RegExp(ranged ? `([\\d.]+)${unit} Ranged\\]` : `\\[([\\d.]+)${unit} Melee`, "i"));

const BUILDER_RUNES = {
  // Stat shards
  5001: { first: true, add: (t, s) => ({ hp: byLevelRange(t, /([\d.]+)\s*-\s*([\d.]+) Health/i, s.level) }) },
  5005: { add: (t) => ({ as: textNumber(t, /([\d.]+)% Attack Speed/i) }) },
  5007: { add: (t) => ({ haste: textNumber(t, /([\d.]+) Ability Haste/i) }) },
  5008: { add: (t) => ({ adaptive: textNumber(t, /([\d.]+) Adaptive Force/i) }) },
  5010: { add: (t) => ({ msPct: textNumber(t, /([\d.]+)% Move Speed/i) }) },
  5011: { first: true, add: (t) => ({ hp: textNumber(t, /([\d.]+) Health/i) }) },
  5013: { add: (t) => ({ tenacity: textNumber(t, /([\d.]+)% Tenacity/i) }) },
  // Precision
  8008: { stacks: true, base: true, add: (t, s) => ({ as: meleeOrRanged(t, "%", s.ranged) * textNumber(t, /up to (\d+)/i) }) },
  8010: { stacks: true, add: (t, s) => ({ adaptive: byLevelRange(t, /([\d.]+)\s*-\s*([\d.]+) Adaptive Force per stack/i, s.level) * textNumber(t, /up to (\d+) times/i) }) },
  9104: [{ add: (t) => ({ as: textNumber(t, /Gain ([\d.]+)% attack speed/i) }) },
    { stacks: true, add: (t) => ({ as: textNumber(t, /additional ([\d.]+)%/i) * textNumber(t, /max (\d+) stacks/i) }) }],
  9105: { stacks: true, add: (t) => ({ basicHaste: textNumber(t, /([\d.]+) basic ability haste/i) * textNumber(t, /max (\d+) stacks/i) }) },
  9103: { stacks: true, first: true, add: (t) => ({ lifesteal: textNumber(t, /([\d.]+)% Life Steal/i) * textNumber(t, /max (\d+) stacks/i), hp: textNumber(t, /gain ([\d.]+) max health/i) }) },
  // Domination
  8106: [{ add: (t) => ({ ultHaste: textNumber(t, /gains ([\d.]+) Ability Haste/i) }) },
    { stacks: true, add: (t) => ({ ultHaste: 5 * textNumber(t, /additional ([\d.]+) Ability Haste per/i) }) }], // one stack for each of 5 enemies
  // Sorcery
  8226: { stacks: true, first: true, add: (t) => ({ mana: textNumber(t, /up to ([\d.]+) mana/i) }) },
  8210: { add: (t, s) => ({ haste: [...t.matchAll(/Level (\d+): \+([\d.]+) Ability Haste/gi)].reduce((n, m) => (Number.isNaN(n) ? 0 : n) + (s.level >= Number(m[1]) ? parseFloat(m[2]) : 0), NaN) }) },
  8234: { last: true, add: (t, s) => {
    // The 7% goes to the percent bonuses only when the others are over 5% (wiki, Celerity).
    const more = textNumber(t, /([\d.]+)% more effective/i) / 100, own = textNumber(t, /gain ([\d.]+)% Move Speed/i);
    return { ms: s.flatMs * more, msPct: own + (s.msPct > 5 ? (s.msPct + own) * more : 0) };
  } },
  8233: { add: (t, s) => {
    const low = textNumber(t, /or ([\d.]+) Ability Power at level 1/i), high = textNumber(t, /up to [\d.]+ Attack Damage or ([\d.]+) Ability Power/i);
    return { adaptive: low + ((high - low) * (Math.min(s.level, 18) - 1)) / 17 };
  } },
  8236: { time: true, add: (t, s) => ({ adaptive: s.minutes < 10 ? 0 : textNumber(t, new RegExp(`\\b${Math.floor(s.minutes / 10) * 10} min\\s*:\\s*\\+\\s*([\\d.]+) AP`, "i")) }) },
  // Resolve
  8429: { time: true, base: true, last: true, add: (t, s) => {
    const on = s.minutes >= textNumber(t, /After (\d+) min/i) ? 1 : 0, share = textNumber(t, /Magic Resist by ([\d.]+)%/i) / 100;
    const armor = textNumber(t, /\+([\d.]+) Armor/i), mr = textNumber(t, /\+([\d.]+) Magic Resist/i);
    return { armor: on * (armor + (s.armor + armor) * share), mr: on * (mr + (s.mr + mr) * share) };
  } },
  8451: [{ stacks: true, first: true, add: (t) => ({ hp: (textNumber(t, /absorbed (\d+)/i) / textNumber(t, /for every (\d+)/i)) * textNumber(t, /gaining ([\d.]+) maximum health/i) }) },
    { stacks: true, first: true, share: true, base: true, add: (t, s) => ({ hp: (s.maxHp * textNumber(t, /additional ([\d.]+)% maximum health/i)) / 100 }) }],
  8453: { add: (t) => ({ healPower: textNumber(t, /Gain ([\d.]+)% Heal and Shield Power/i) }) },
  // Inspiration
  8304: { add: (t, s) => ({ ms: s.boots ? textNumber(t, /additional ([\d.]+) Move Speed/i) : 0 }) },
  8345: { stacks: true, first: true, add: (t) => ({ hp: Math.floor(textNumber(t, /until (\d+) min/i) / textNumber(t, /every (\d+) mins/i)) * textNumber(t, /max health by ([\d.]+)/i) }) },
  8316: { add: (t, s) => {
    const m = /Gain ([\d.]+) or ([\d.]+) bonus Adaptive Force at (\d+) and (\d+) stacks/i.exec(t) || [];
    return { haste: s.itemStats * textNumber(t, /grants you ([\d.]+) Ability Haste/i), adaptive: !m[1] ? NaN : s.itemStats >= Number(m[4]) ? Number(m[2]) : s.itemStats >= Number(m[3]) ? Number(m[1]) : 0 };
  } },
};
const builderRuneRules = (id) => [].concat(BUILDER_RUNES[id] || []);
const allNumbers = (o) => Object.values(o).every(Number.isFinite);

function builderPassiveText(item) {
  return builderPlain(String((item && item.description) || "").replace(/<stats>.*?<\/stats>/is, ""));
}

// A build without a champion: only what the items and runes themselves add.
const ANY_CHAMPION = { id: "", name: "Any champion", partype: "Mana", stats: {}, any: true };

// champ: { id, stats, partype } of Data Dragon, or ANY_CHAMPION. game: readChampionFile()'s answer, or null while it is not known.
// opts: { level, role, fullStacks, allItems, runes: [{ id, name, text }], minutes }
function computeBuild(champ, game, items, opts) {
  const st = champ.stats || {};
  const level = opts.level, g = game || {};
  const usesMana = /mana/i.test(champ.partype || "");
  const upgrades = opts.fullStacks ? builderFullItems(opts.allItems) : {};
  const full = items.filter(Boolean).map((i) => upgrades[i.id] || i);
  const add = {}, product = { armorPen: 1, magicPenPct: 1, tenacity: 1 }, notCounted = [], runesCounted = [], runesNotCounted = [];
  const v = (k) => add[k] || 0;
  const plus = (o) => Object.keys(o).forEach((k) => {
    if (product[k] !== undefined) product[k] *= 1 - o[k] / 100; // these multiply
    else if (usesMana || (k !== "mana" && k !== "manaRegenPct")) add[k] = v(k) + o[k];
  });

  const itemStats = new Set();
  full.forEach((item) => {
    const { sums, unknown } = builderItemStats(item);
    Object.keys(sums).forEach((k) => itemStats.add(k));
    if ((BUILDER_PASSIVES[item.id] || {}).innate) itemStats.add(BUILDER_PASSIVES[item.id].innate);
    plus(sums);
    unknown.forEach((u) => notCounted.push({ item, name: u }));
  });
  const itemHp = v("hp");

  const base = {
    hp: (st.hp || 0) + builderGrowth(st.hpperlevel, level),
    mana: usesMana ? (st.mp || 0) + builderGrowth(st.mpperlevel, level) : 0,
    ad: (st.attackdamage || 0) + builderGrowth(g.adPerLevel || st.attackdamageperlevel, level),
    armor: (st.armor || 0) + builderGrowth(st.armorperlevel, level),
    mr: (st.spellblock || 0) + builderGrowth(st.spellblockperlevel, level),
    hpRegen: (st.hpregen || 0) + builderGrowth(st.hpregenperlevel, level),
    manaRegen: usesMana ? (st.mpregen || 0) + builderGrowth(st.mpregenperlevel, level) : 0,
    ms: st.movespeed || 0,
  };
  const ranged = (st.attackrange || 0) >= 325;
  const moveSpeed = () => builderMoveSpeed((base.ms + v("ms")) * (1 + v("msPct") / 100));

  const itemsDone = new Set();
  const runItems = (phase) => full.forEach((item) => {
    const p = BUILDER_PASSIVES[item.id];
    if (!p || (p.base && champ.any) || (p.stacks && !opts.fullStacks) || (p.first ? 0 : p.last ? 2 : 1) !== phase) return;
    const got = p.add({
      itemHp, bonusHp: v("hp"), bonusMana: v("mana"), maxMana: base.mana + v("mana"), baseAd: base.ad, bonusAd: v("ad"), manaRegenPct: v("manaRegenPct"), ranged,
    }, builderPassiveText(item), BUILDER_NUMBERS.items[item.id] || {});
    if (!allNumbers(got)) return;
    itemsDone.add(item);
    plus(got);
  });

  // Adaptive force goes to whichever of the two is higher already; on a draw the champion decides.
  const plusAdaptive = () => {
    const ap = v("ap") * (1 + v("apPct") / 100), force = v("adaptive");
    if (champ.any && ap === v("ad")) return; // it stays adaptive force
    add.adaptive = 0;
    if (force) plus(ap > v("ad") || (ap === v("ad") && g.adaptiveAp) ? { ap: force } : { ad: 0.6 * force });
  };

  const runes = opts.runes || [], runeState = {};
  const runRunes = (phase) => runes.forEach((rune, at) => builderRuneRules(rune.id).forEach((rule) => {
    if ((rule.first ? (rule.share ? 1 : 0) : rule.last ? 3 : 2) !== phase) return;
    const got = (rule.stacks && !opts.fullStacks) || (rule.base && champ.any) ? null : rule.add(rune.text, {
      level, ranged, minutes: opts.minutes || 0, maxHp: base.hp + v("hp"), armor: base.armor + v("armor"), mr: base.mr + v("mr"),
      flatMs: v("ms"), msPct: v("msPct"), itemStats: itemStats.size, boots: full.some((i) => i.shopCategory === "boots"),
    });
    if (!got || !allNumbers(got)) return;
    runeState[at] = true;
    plus(got);
  }));

  runItems(0);
  runRunes(0);
  runRunes(1);
  runItems(1);
  runRunes(2);
  runRunes(3);
  plusAdaptive();
  if (v("adaptiveMs")) { // after every other source of move speed
    plus({ adaptive: moveSpeed() * v("adaptiveMs") });
    plusAdaptive();
  }
  runes.forEach((rune, at) => (runeState[at] ? runesCounted : runesNotCounted).push(rune));

  const own = BUILDER_CHAMPION_PASSIVES[champ.id] || { saved: {} };
  const p = { ...own.saved, ...(g.passive || {}) };
  const quest = opts.role === "mid" ? BUILDER_NUMBERS.items[1206].share : 0;
  plus({ apPct: 100 * quest });
  if (own.add) {
    plus(own.add({
      level, bonusHp: v("hp"), armor: base.armor + v("armor"), mr: base.mr + v("mr"), ap: v("ap") * (1 + v("apPct") / 100), bonusMs: moveSpeed() - base.ms,
    }, p));
  }
  plus({ ad: v("ad") * quest });
  runItems(2);

  full.forEach((item) => {
    const counted = itemsDone.has(item) ? BUILDER_PASSIVES[item.id].counted : [];
    new Set(riotItemEffects(item.description).map((e) => e.name)).forEach((name) => { if (name && !counted.includes(name)) notCounted.push({ item, name }); });
  });

  const bonusAs = v("as") + builderGrowth(st.attackspeedperlevel, level);
  const ratio = game && Number.isFinite(game.asRatio) ? game.asRatio : st.attackspeed || 0.625;
  // Jhin: items never change it, his levels do (by the same growth).
  const attackSpeed = ratio === 0 ? (st.attackspeed || 0.625) * (1 + builderGrowth(p.asPerLevel || 0, level)) : Math.min(p.attackSpeedCap || 3, (st.attackspeed || 0.625) + (ratio * bonusAs) / 100);
  const critSum = v("crit") * (p.critTimes || 1);
  const crit = Math.min(100, critSum);
  if (p.adPerCrit) plus({ ad: Math.max(0, critSum - 100) * p.adPerCrit });
  if (own.adPct) plus({ ad: ((base.ad + v("ad")) * own.adPct({ level, crit, bonusAs }, p)) / 100 });
  const critDamage = ((own.critBase || g.critDamage || 2) * 100 + v("critDamage")) * (p.critDamage || 1);
  const ad = base.ad + v("ad"), ap = v("ap") * (1 + v("apPct") / 100);
  const hp = base.hp + v("hp"), armor = base.armor + v("armor"), mr = base.mr + v("mr");
  return {
    level, notCounted, usesMana, runesCounted, runesNotCounted,
    gold: items.filter(Boolean).reduce((n, i) => n + ((i.gold && i.gold.total) || 0), 0),
    hp, bonusHp: v("hp"), mana: base.mana + v("mana"), bonusMana: v("mana"),
    ad, baseAd: base.ad, bonusAd: v("ad"), ap, adaptive: v("adaptive"),
    addedAs: v("as"), addedCritDamage: v("critDamage"), addedMs: v("ms"), addedMsPct: v("msPct"), addedHpRegen: v("hpRegenPct"), addedManaRegen: v("manaRegenPct"),
    armor, bonusArmor: v("armor"), mr, bonusMr: v("mr"),
    attackSpeed, bonusAs, fixedAttackSpeed: ratio === 0, crit, critDamage,
    haste: v("haste"), cooldownCut: (100 * v("haste")) / (100 + v("haste")), basicHaste: v("basicHaste"), ultHaste: v("ultHaste"),
    lethality: v("lethality"), armorPen: 100 * (1 - product.armorPen), magicPen: v("magicPen"), magicPenPct: 100 * (1 - product.magicPenPct),
    lifesteal: v("lifesteal"), omnivamp: v("omnivamp"), healPower: v("healPower"), tenacity: 100 * (1 - product.tenacity),
    championPassive: own.name || "",
    ms: moveSpeed(), range: st.attackrange || 0,
    hpRegen: base.hpRegen * (1 + v("hpRegenPct") / 100), manaRegen: base.manaRegen * (1 + v("manaRegenPct") / 100),
    physicalHp: (hp * (100 + armor)) / 100, magicHp: (hp * (100 + mr)) / 100,
    dpsRaw: ad * (1 + (crit / 100) * (critDamage / 100 - 1)) * attackSpeed,
  };
}

// Item -> what it turns into when it is full (Tear items), from Data Dragon's own link between the two.
function builderFullItems(allItems) {
  const out = {}, list = Object.entries(allItems || {});
  const goesOn = new Set(list.map(([, it]) => String(it.specialRecipe))); // the support item changes twice, and gives other stats each time
  list.forEach(([id, it]) => {
    const from = allItems[it.specialRecipe];
    if (id.length === 4 && from && it.inStore === false && from.inStore !== false && !goesOn.has(id)) out[it.specialRecipe] = it;
  });
  return out;
}

// Boots -> their tier 3 pair, which only the mid quest gives.
function builderQuestBoots(allItems) {
  const out = {};
  Object.entries(allItems || {}).forEach(([id, it]) => {
    const from = (it.from || [])[0], own = allItems[from];
    if (id.length === 4 && it.from && it.from.length === 1 && own && (own.from || []).length && (own.tags || []).includes("Boots") && own.inStore !== false && (it.maps || {})["11"]) out[from] = id;
  });
  return out;
}

// How much of the damage gets through: percent penetration first, then the flat part.
function damageTaken(type, build, target) {
  if (type === "true") return 1;
  const isMagic = type === "magic";
  const start = isMagic ? target.mr : target.armor;
  let r = start;
  if (r > 0) r = Math.max(0, r * (1 - (isMagic ? build.magicPenPct : build.armorPen) / 100) - (isMagic ? build.magicPen : build.lethality));
  return r >= 0 ? 100 / (100 + r) : 2 - 100 / (100 - r);
}

// "45 / 75 / 105" or "12.5%" -> [45, 75, 105]
function rankNumbers(text) {
  const m = /^\d[\d.]*%?(?:\s*\/\s*\d[\d.]*%?)*$/.exec(String(text).trim());
  return m ? String(text).split("/").map((x) => parseFloat(x)) : null;
}

const BUILDER_RATIO_UNITS = [
  [/^AP$/i, (b) => b.ap], [/^bonus AD$/i, (b) => b.bonusAd], [/^AD$/i, (b) => b.ad],
  [/^bonus health$/i, (b) => b.bonusHp], [/^(?:max(?:imum)? )?health$/i, (b) => b.hp],
  [/^bonus armor$/i, (b) => b.bonusArmor], [/^(?:total )?armor$/i, (b) => b.armor],
  [/^bonus (?:magic resist(?:ance)?|MR)$/i, (b) => b.bonusMr], [/^(?:total )?(?:magic resist(?:ance)?|MR)$/i, (b) => b.mr],
  [/^bonus mana$/i, (b) => b.bonusMana], [/^max(?:imum)? mana$/i, (b) => b.mana],
];

function ratioUnit(text) {
  const unit = text.replace(/^of\s+/i, "").replace(/^(?:his|her|their|its|(?!the\s+target)(?:[A-Z][\w'. ]*?)'s?)\s+/, "").trim();
  const hit = BUILDER_RATIO_UNITS.find(([re]) => re.test(unit));
  return hit ? hit[1] : null;
}

const TARGET_HEALTH = /^(?:of\s+)?(?:the\s+)?target'?s\s+(max(?:imum)?|current|missing)\s+health$/i;

// The damage of one line of an ability at every rank, before resistances. null = the app cannot work it out.
// The target is at full health, so "missing health" adds nothing.
function abilityDamage(val, build, target) {
  const text = String(val || "").replace(/\u2013/g, "-");
  const v = splitRankValue(text);
  const base = v.ranks ? rankNumbers(v.ranks.join(" / ")) : v.text ? rankNumbers(v.text) : [0];
  if (!base || (v.ranks && v.text)) return null;
  if (/%/.test(v.ranks ? v.ranks.join("") : v.text)) return null;
  const parts = [base];
  let share = null; // percent of the target's health
  const extra = []; // "+3% per 100 AP" beside it
  for (const raw of v.ratios) {
    const nested = [];
    const flat = raw.replace(/^\+\s*/, "").replace(/\(\s*\+\s*([\d./\s%]+?)\s+per\s+(\d+)%?\s+([^()]+)\)/gi, (m, n, per, unit) => { nested.push([n, per, unit]); return " "; }).replace(/\s+/g, " ").trim();
    const m = /^(\d[\d.]*%?(?:\s*\/\s*\d[\d.]*%?)*)\s*(.*)$/.exec(flat);
    if (!m || /[()]/.test(flat) || !/%/.test(m[1])) return null;
    const nums = rankNumbers(m[1]);
    const per = /^per\s+(\d+)\s+(.+)$/i.exec(m[2]);
    if (!nums) return null;
    if (per) { extra.push([nums, Number(per[1]), per[2]]); continue; }
    let pct = [nums];
    for (const [n, step, unit] of nested) {
      const f = ratioUnit(unit), k = rankNumbers(n);
      if (!f || !k) return null;
      pct.push(k.map((x) => (x * f(build)) / Number(step)));
    }
    const hp = TARGET_HEALTH.exec(m[2]);
    if (hp) {
      if (share) return null;
      share = { pct, missing: /missing/i.test(hp[1]) };
    } else {
      const f = ratioUnit(m[2]);
      if (!f) return null;
      pct.forEach((p) => parts.push(p.map((x) => (x * f(build)) / 100)));
    }
  }
  if (extra.length && !share) return null;
  for (const [nums, step, unit] of extra) {
    const f = ratioUnit(unit);
    if (!f) return null;
    share.pct.push(nums.map((x) => (x * f(build)) / step));
  }
  if (share && !share.missing) share.pct.forEach((p) => parts.push(p.map((x) => (x * target.hp) / 100)));
  const ranks = Math.max(...parts.map((p) => p.length));
  if (parts.some((p) => p.length !== 1 && p.length !== ranks)) return null;
  return Array.from({ length: ranks }, (_, i) => parts.reduce((n, p) => n + (p.length === 1 ? p[0] : p[i]), 0));
}

const BUILDER_SKIP_ROWS = /minion|monster|champion damage$|turret|structure|reduction|reduced damage|modifier|attack damage$|mitigated|damage cap$|outgoing|with infinity edge|increase$|effectiveness|critical|transmission|stored|threshold/i;

function damageTypeOf(label, ability) {
  const named = /\b(physical|magic|true)\b/i.exec(label);
  if (/mixed/i.test(label)) return null;
  if (named) return named[1].toLowerCase();
  const html = (ability.effects || []).map((e) => e.html || e.desc || "").join(" ");
  const kinds = ["physical", "magic", "true"].filter((k) => new RegExp(`\\b${k} damage`, "i").test(builderPlain(html)));
  return kinds.length === 1 ? kinds[0] : null;
}

// Every damage line of Q, W, E and R: [{ key, name, label, type, formula, damage: [per rank] | null }]
function abilityRows(abilities, build, target) {
  const rows = [];
  ["Q", "W", "E", "R"].forEach((key) => ((abilities && abilities[key]) || []).forEach((ab) => {
    const seen = new Set();
    (ab.effects || []).forEach((e) => (e.leveling || []).forEach((r) => {
      if (!/damage/i.test(r.label) || BUILDER_SKIP_ROWS.test(r.label) || seen.has(r.label + r.val)) return;
      seen.add(r.label + r.val);
      const type = damageTypeOf(r.label, ab);
      const raw = abilityDamage(r.val, build, target);
      const cut = type ? damageTaken(type, build, target) : 1;
      rows.push({ key, name: ab.name, label: r.label, type, formula: r.val, damage: raw && raw.map((x) => x * cut) });
    }));
  }));
  return rows;
}

// Why an item cannot be added, or "".
function builderItemProblem(item, others) {
  const own = others.filter(Boolean), id = String(item.id), name = (i) => builderPlain(i.name);
  for (const ids of BUILDER_NUMBERS.groups) {
    const other = ids.includes(id) && own.find((o) => ids.includes(String(o.id)));
    if (!other) continue;
    if (item.shopCategory === "boots" && other.shopCategory === "boots") return "You can only have one pair of boots";
    return String(other.id) === id ? `You already have ${name(item)}` : `${name(item)} cannot be owned together with ${name(other)}`;
  }
  if (item.shopCategory === "legendary" && own.some((o) => String(o.id) === id)) return `You already have ${name(item)}`;
  return "";
}

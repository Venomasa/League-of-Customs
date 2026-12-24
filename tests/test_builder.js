// The Builder's numbers: levels, items, stat passives, penetration and ability damage.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const ctx = loadScripts(["lol_data.js", "wiki_calc_data.js", "wiki_live.js", "wiki_tooltip.js", "wiki.js", "builder_data.js", "builder_calc.js"]);
const plain = (x) => JSON.parse(JSON.stringify(x));
const near = (a, b, msg, by = 0.05) => assert.ok(Math.abs(a - b) <= by, `${msg}: ${a}, expected ${b}`);

// Real items of patch 16.24.1, as Data Dragon writes them.
const item = (id, name, stats, rest = "", total = 3000) => ({
  id: String(id), name, gold: { total }, shopCategory: "legendary",
  description: `<mainText><stats>${stats.map(([v, n]) => `<attention>${v}</attention> ${n}`).join("<br>")}</stats><br><br>${rest}</mainText>`,
});
const passive = (name, text) => `<passive>${name}</passive><br>${text}<br><br>`;
const RABADON = item(3089, "Rabadon's Deathcap", [["130", "Ability Power"]], passive("Magical Opus", "Increases your total <scaleAP>Ability Power</scaleAP> by <scaleAP>30%</scaleAP>."), 3500);
const STERAK = item(3053, "Sterak's Gage", [["400", "Health"], ["20%", "Tenacity"]], passive("The Claws that Catch", "Gain bonus <scaleAD>Attack Damage</scaleAD>.") + passive("Lifeline", "Shield."), 3200);
const MANAMUNE = item(3004, "Manamune", [["35", "Attack Damage"], ["500", "Mana"], ["15", "Ability Haste"]], passive("Awe", "Gain bonus Attack Damage.") + passive("Manaflow", "Transforms into Muramana."), 2900);
const MURAMANA = { ...item(3042, "Muramana", [["35", "Attack Damage"], ["1000", "Mana"], ["15", "Ability Haste"]], passive("Awe", "Gain 2% max Mana as bonus Attack Damage."), 2900), specialRecipe: 3004, inStore: false };
const VOID = item(3135, "Void Staff", [["95", "Ability Power"], ["40%", "Magic Penetration"]]);
const SORC = { ...item(3020, "Sorcerer's Shoes", [["12", "Magic Penetration"], ["45", "Move Speed"]], "", 1100), shopCategory: "boots", from: ["1001"], tags: ["Boots"] };
const SWIFT = { ...item(3009, "Boots of Swiftness", [["55", "Move Speed"]], "", 1000), shopCategory: "boots" };
const IE = item(3031, "Infinity Edge", [["75", "Attack Damage"], ["25%", "Critical Strike Chance"], ["30%", "Critical Strike Damage"]], "", 3500);
const ROA = item(6657, "Rod of Ages", [["45", "Ability Power"], ["400", "Health"], ["400", "Mana"]], passive("Timeless", "This item gains 10 Health, 30 Mana and 3 Ability Power every 60 seconds up to 10 times."), 2600);

const AHRI = { id: "Ahri", partype: "Mana", stats: { hp: 590, hpperlevel: 104, mp: 418, mpperlevel: 25, movespeed: 330, armor: 21, armorperlevel: 4.2, spellblock: 30, spellblockperlevel: 1.3, attackrange: 550, hpregen: 2.5, hpregenperlevel: 0.6, mpregen: 8, mpregenperlevel: 0.8, attackdamage: 53, attackdamageperlevel: 0, attackspeedperlevel: 2.2, attackspeed: 0.668 } };
const AHRI_FILE = { adPerLevel: 3, asRatio: 0.625, critDamage: 2 };
const build = (items, o = {}, champ = AHRI, game = AHRI_FILE) => ctx.computeBuild(champ, game, items, { level: 18, role: "none", fullStacks: false, allItems: { 3004: MANAMUNE, 3042: MURAMANA }, ...o });

// Levels: at 18 the whole growth is there 17 times, on the way less of it.
near(build([]).hp, 590 + 104 * 17, "health at level 18");
near(build([], { level: 1 }).hp, 590, "health at level 1");
near(build([], { level: 2 }).hp, 590 + 104 * 0.72, "the first level gives 72%");
near(build([]).ad, 53 + 3 * 17, "attack damage per level, which Data Dragon writes as 0");
near(build([]).attackSpeed, 0.668 + 0.625 * 0.022 * 17, "attack speed uses its own ratio", 0.001);
assert.ok(build([], { level: 20 }).hp > build([]).hp, "the top quest goes to level 20");

// Items and their stat passives
near(build([RABADON]).ap, 169, "Rabadon's alone gives 169 (its wiki page)");
near(build([RABADON, VOID]).ap, (130 + 95) * 1.3, "and it counts the other items");
near(build([RABADON], { role: "mid" }).ap, 130 * 1.38, "with the mid quest's 8%");
near(build([STERAK]).bonusAd, (53 + 51) * 0.5, "Sterak's: half of the base attack damage");
near(build([MANAMUNE]).bonusAd, 35 + (418 + 25 * 17 + 500) * 0.02, "Manamune");
near(build([MANAMUNE], { fullStacks: true }).bonusAd, 35 + (418 + 25 * 17 + 1000) * 0.02, "at full stacks it is Muramana");
assert.strictEqual(build([MANAMUNE], { fullStacks: true }).gold, 2900);
near(build([ROA]).bonusHp, 400, "Rod of Ages, new");
near(build([ROA], { fullStacks: true }).bonusHp, 500, "Rod of Ages, grown");
near(build([ROA], { fullStacks: true }).ap, 75, "Rod of Ages, grown");
near(build([MANAMUNE]).cooldownCut, 100 * 15 / 115, "ability haste to shorter cooldowns");
near(build([IE]).critDamage, 230, "Infinity Edge");
near(build([SWIFT]).ms, 385, "move speed under the cap");
near(ctx.builderMoveSpeed(500), 415 + 60 + 5, "move speed over both caps");
// What is not in the numbers is named.
assert.deepStrictEqual(plain(build([STERAK]).notCounted.map((x) => x.name)), ["Lifeline"]);
assert.deepStrictEqual(plain(build([ROA]).notCounted.map((x) => x.name)), ["Timeless"]);
assert.strictEqual(build([ROA], { fullStacks: true }).notCounted.length, 0);
// No mana, no bonus from it
const GAREN = { ...AHRI, id: "Garen", partype: "None" };
assert.strictEqual(build([MANAMUNE], {}, GAREN).bonusAd, 35);
assert.strictEqual(build([MANAMUNE], {}, GAREN).mana, 0);

// Champions whose passive changes the stats
const as = (id, items, o, game = AHRI_FILE) => build(items, o, { ...AHRI, id }, game);
near(as("Yasuo", [IE]).crit, 50, "Yasuo's crit is doubled");
near(as("Yasuo", [IE]).critDamage, 230 * 0.95, "and hits for less");
near(as("Yasuo", [IE, IE, IE]).bonusAd, 225 + 25, "crit over 100% becomes attack damage");
near(as("Pyke", [STERAK]).hp, 590 + 104 * 17, "Pyke gets no health from items");
near(as("Pyke", [STERAK]).bonusAd, 52 + 400 / 14, "but attack damage");
const jhin = (o) => as("Jhin", [], o, { adPerLevel: 4.4, asRatio: 0, critDamage: 2 });
const jhinPct = (level) => 100 * (jhin({ level }).ad / jhin({ level }).baseAd - 1);
[[1, 4], [9, 12], [10, 14], [11, 16], [12, 20], [18, 44]].forEach(([level, pct]) => near(jhinPct(level) - 0.3 * jhin({ level }).bonusAs, pct, `Jhin's passive at level ${level}`));

near(as("Ashe", [IE], {}, { adPerLevel: 3, asRatio: 0.658, critDamage: 1 }).critDamage, 230, "Ashe's crit chance is worth as much as anyone's");
near(as("Senna", [IE]).critDamage, 184, "Senna's crits hit for less");
const FAST = item(9999, "Much attack speed", [["400%", "Attack Speed"]]);
near(build([FAST]).attackSpeed, 3, "attack speed stops at 3", 0.001);
near(as("Zeri", [FAST]).attackSpeed, 1.5, "Zeri's at 1.5", 0.001);
assert.ok(as("Belveth", [FAST]).attackSpeed > 3, "Bel'Veth's does not stop");

// Damage after resistances
const target = { hp: 2000, armor: 100, mr: 100 };
near(ctx.damageTaken("magic", build([]), target), 0.5, "100 magic resist halves it", 0.001);
near(ctx.damageTaken("magic", build([VOID, SORC]), target), 100 / 148, "40% first, then 12", 0.001);
near(ctx.damageTaken("physical", build([VOID]), target), 0.5, "magic penetration does nothing for armor", 0.001);
assert.strictEqual(ctx.damageTaken("true", build([]), target), 1);
near(ctx.damageTaken("magic", build([]), { ...target, mr: -100 }), 1.5, "negative resist", 0.001);
near(ctx.damageTaken("magic", build([SORC]), { ...target, mr: 5 }), 1, "flat penetration stops at 0", 0.001);

// Ability lines, as the wiki writes them
const b = { ap: 200, ad: 150, bonusAd: 50, hp: 3000, bonusHp: 1000, mana: 1000, bonusMana: 500, armor: 100, bonusArmor: 40, mr: 80, bonusMr: 30 };
const dmg = (t) => { const x = ctx.abilityDamage(t, b, target); return x && plain(x).map((n) => Math.round(n * 100) / 100); };
assert.deepStrictEqual(dmg("45 / 75 / 105 (+ 70% bonus AD)"), [80, 110, 140]);
assert.deepStrictEqual(dmg("60 / 90 (+ 50 / 60% AP)"), [160, 210]);
assert.deepStrictEqual(dmg("(+ 40 / 50% AD)"), [60, 75]);
assert.deepStrictEqual(dmg("10 (+ 4% (+ 2% per 100 AP) of target's maximum health)"), [170]);
assert.deepStrictEqual(dmg("(+ 4 / 5%  of target's current health) (+ 3% per 100 AP)"), [200, 220]);
assert.deepStrictEqual(dmg("100 (+ 10% of target's missing health)"), [100], "the target is at full health");
assert.deepStrictEqual(dmg("20 (+ 10% of his bonus health)"), [120]);
assert.deepStrictEqual(dmg("20 (+ 11% of Zac's maximum health)"), [350]);
["35 / 55 (+ 100% of Siphoning Strike stacks)", "200 (+ 40% of primary target's bonus health)", "60 / 110 40 / 100 (+ 100% AP)", "1.7 per Soul collected", "20 (+ 30% bonus movement speed)"].forEach((t) =>
  assert.strictEqual(dmg(t), null, "not guessed: " + t));

const rows = plain(ctx.abilityRows({ Q: [{ name: "Orb", effects: [{ html: "x", leveling: [
  { label: "Magic Damage", val: "40 / 65 (+ 50% AP)" }, { label: "Magic Damage", val: "40 / 65 (+ 50% AP)" }, { label: "Minion Damage", val: "10 / 20" }, { label: "Slow", val: "20 / 30%" },
] }] }] }, { ...b, armorPen: 0, lethality: 0, magicPen: 0, magicPenPct: 0 }, target));
assert.strictEqual(rows.length, 1, "each damage line once, champions only");
assert.deepStrictEqual(rows[0].damage, [70, 82.5]);
// Every champion's saved lines read as numbers or not at all
let read = 0, left = 0;
for (const id of Object.keys(vm.runInContext("WIKI_CHAMPION_SKILLS", ctx))) {
  ctx.abilityRows(ctx.getChampionSkillsData(id), { ...b, armorPen: 0, lethality: 0, magicPen: 0, magicPenPct: 0 }, target).forEach((r) => {
    if (!r.damage) { left++; return; }
    read++;
    assert.ok(r.damage.every((n) => n >= 0 && n < 8000), `${id} ${r.key} ${r.label}: ${r.damage}`);
  });
}
assert.ok(read > 900 && left < 60, `${read} lines read, ${left} left as text`);

assert.deepStrictEqual(Object.entries(plain(ctx.builderFullItems({ 3004: MANAMUNE, 3042: MURAMANA, 3865: {}, 3866: { specialRecipe: 3865, inStore: false }, 3867: { specialRecipe: 3866, inStore: false } }))).map(([a, b]) => [a, b.id]), [["3004", "3042"]]);

// What the shop refuses
assert.match(ctx.builderItemProblem(SWIFT, [SORC]), /one pair of boots/);
assert.match(ctx.builderItemProblem(MANAMUNE, [{ ...MURAMANA, id: "3119", name: "Winter's Approach" }]), /Manamune cannot be owned together with Winter's Approach/);
assert.match(ctx.builderItemProblem(IE, [IE]), /already have/);
assert.strictEqual(ctx.builderItemProblem(IE, [SORC, null, VOID]), "");

// The game's champion file
assert.deepStrictEqual(plain(ctx.readChampionFile({ "Characters/Jhin/CharacterRecords/Root": { baseDamageModifiable: { baseValue: 61 }, damagePerLevelModifiable: { baseValue: 4.400000095367432 }, attackSpeedRatioModifiable: { baseValue: 0 }, critDamageMultiplier: { baseValue: 2 } } })), { adPerLevel: 4.4, asRatio: 0, critDamage: 2, adaptiveAp: false, passive: null });
assert.strictEqual(ctx.readChampionFile({ "Characters/Senna/CharacterRecords/Root": { baseDamageModifiable: { baseValue: 50 }, critDamageMultiplier: 2 } }).adPerLevel, 0, "Senna's never grows");
assert.strictEqual(ctx.readChampionFile({}), null);
// A champion's passive follows its file: Yasuo's crits as they would be after a change
const yasuo = (values) => ctx.readChampionFile({
  "Characters/Yasuo/CharacterRecords/Root": { baseDamageModifiable: { baseValue: 60 }, damagePerLevelModifiable: { baseValue: 3 }, attackSpeedRatioModifiable: { baseValue: 0.67 } },
  "Characters/Yasuo/Spells/YasuoPassiveAbility/YasuoPassive": { mSpell: { DataValues: Object.entries(values).map(([name, x]) => ({ name, values: [x, x] })) } },
}, "Yasuo");
near(as("Yasuo", [IE], {}, yasuo({ CritDamageMod: 0.9, CritChanceMultiplier: 1, YasuoCritToAD: 40 })).critDamage, 207, "the file's number is used");
assert.strictEqual(yasuo({ CritDamageMod: 0.9 }).passive, null, "half of the numbers is none of them");
near(as("Yasuo", [IE], {}, yasuo({ CritDamageMod: 0.9 })).critDamage, 230 * 0.95, "and the saved ones stay");
const steps = plain(ctx.readLevelSteps({ mLevel1Value: 0.03999999910593033, mInitialBonusPerLevel: 0.009999999776482582, mBreakpoints: [{ mLevel: 10, mBonusPerLevelAtAndAfter: 0.019999999552965164 }, { mLevel: 12, mBonusPerLevelAtAndAfter: 0.03999999910593033 }] }));
assert.deepStrictEqual(steps, plain(vm.runInContext("BUILDER_CHAMPION_PASSIVES.Jhin.saved.share", ctx)));

// The game's item file: numbers, and which items cannot be owned together
const gameItems = (awe) => ({
  "Items/3004": { mItemGroups: ["Items/ItemGroups/TearItems", "Items/ItemGroups/Default"], mItemCalculations: { BonusADFromMana: { mFormulaParts: [{ mCoefficient: awe }] } } },
  "Items/3119": { mItemGroups: ["Items/ItemGroups/TearItems", "Items/ItemGroups/Default"] },
  "Items/223004": { mItemGroups: ["Items/ItemGroups/TearItems"] }, // another mode's
  "Items/3053": { mDataValues: [{ mName: "ADtoAD", mValue: 0.44999998807907104 }] },
  "Items/ItemGroups/TearItems": { mMaxGroupOwnable: 1 }, "Items/ItemGroups/Default": {},
});
const fromFile = plain(ctx.readItemFile(gameItems(0.02500000037252903)));
assert.deepStrictEqual([fromFile.items[3004], fromFile.items[3053]], [{ ad: 0.025 }, { ad: 0.45 }]);
assert.deepStrictEqual(fromFile.groups, [["3004", "3119"]]);
assert.ok(fromFile.missing.includes("3040") && !fromFile.missing.includes("3004"), "what the file does not have is named");
assert.strictEqual(fromFile.items[3040].ap, 0.02, "and keeps its saved number");
assert.strictEqual(ctx.readItemFile({}), null);
const shardFiles = (text) => plain(ctx.readShardFiles([{ id: 5008, longDesc: `+${text} <b>Adaptive Force</b>` }], { styles: [{ slots: [{ type: "kKeyStone", perks: [1] }, ...[1, 2, 3].map(() => ({ type: "kStatMod", perks: [5008] }))] }] }));
assert.deepStrictEqual(shardFiles(10), { shards: [[5008], [5008], [5008]], shardTexts: { 5008: "+10 Adaptive Force" } });

// Runes, in Riot's own words of patch 26.24
const RUNES = {
  5001: "+10-180 Health (based on level)", 5005: "+10% Attack Speed", 5008: "+9 Adaptive Force", 5010: "+2.5% Move Speed", 5011: "+65 Health", 5013: "+15% Tenacity and Slow Resist",
  8008: "Attacking an enemy champion grants you [6% Melee || 4% Ranged] Attack Speed for 6 seconds, up to 6. At max stacks, deal damage.",
  8010: "Basic attacks grant 2 stacks of Conqueror for 5s, gaining 1.8-4 Adaptive Force per stack. Stacks up to 12 times.",
  9104: "Gain 3% attack speed plus an additional 1.5% for every Legend stack ( max 10 stacks ).", 9105: "Gain 1.5 basic ability haste for every Legend stack ( max 10 stacks ).",
  8210: "Gain bonuses upon reaching the following levels: Level 5: +5 Ability Haste Level 8: +5 Ability Haste Level 11: On Champion takedown, reduce the remaining cooldown of basic abilities by 20%.",
  8226: "Hitting an enemy champion with an ability permanently increases your maximum mana by 25, up to 250 mana.", 8233: "While above 70% health, gain an adaptive bonus of up to 18 Attack Damage or 30 Ability Power (based on level). Grants 1.8 Attack Damage or 3 Ability Power at level 1.",
  8234: "All movement bonuses are 7% more effective on you and gain 1% Move Speed .", 8236: "Every 10 min gain AP or AD, adaptive . 10 min : + 8 AP or 5 AD 20 min : + 24 AP or 14 AD 30 min : + 48 AP or 29 AD",
  8316: "For each different stat gained from items, gain one Jack stack. Each stack grants you 1 Ability Haste . Gain 8 or 20 bonus Adaptive Force at 5 and 10 stacks, respectively.",
  8429: "After 12 min gain +8 Armor and +8 Magic Resist and increase your Armor and Magic Resist by 3%.", 8112: "Hitting a champion with 3 separate attacks deals bonus adaptive damage.",
  8451: "Absorb life essence, permanently gaining 3 maximum health for every 8. When you've absorbed 120 monsters or enemy minions, gain an additional 3.5% maximum health.",
};
const withRunes = (ids, items = [], o = {}, champ, game) => build(items, { runes: ids.map((id) => ({ id, name: String(id), text: RUNES[id] })), minutes: 30, ...o }, champ, game);
const MAGE = { ...AHRI_FILE, adaptiveAp: true };
near(withRunes([5008], [], {}, AHRI, MAGE).ap, 9, "adaptive force is ability power for Ahri");
near(withRunes([5008]).bonusAd, 5.4, "or 0.6 attack damage each for others");
near(withRunes([5008], [VOID]).ap, 104, "or whatever the items give more of");
near(withRunes([5008], [VOID, RABADON]).ap, (225 + 9) * 1.3, "Rabadon's counts it");
near(withRunes([5001, 5011]).bonusHp, 245, "health shards at 18");
near(withRunes([5001], [], { level: 1 }).bonusHp, 10, "and at 1");
near(withRunes([5013], [STERAK]).tenacity, 100 * (1 - 0.8 * 0.85), "tenacity multiplies");
near(withRunes([9104]).bonusAs, 2.2 * 17 + 3, "Alacrity without stacks");
near(withRunes([9104], [], { fullStacks: true }).bonusAs, 2.2 * 17 + 18, "and with them");
near(withRunes([8008], [], { fullStacks: true }).bonusAs, 2.2 * 17 + 24, "Lethal Tempo is less for ranged champions");
near(withRunes([8008], [], { fullStacks: true }, { ...AHRI, stats: { ...AHRI.stats, attackrange: 175 } }).bonusAs, 2.2 * 17 + 36, "than for melee ones");
near(withRunes([8010], [], { fullStacks: true }, AHRI, MAGE).ap, 48, "Conqueror");
near(withRunes([9105], [], { fullStacks: true }).basicHaste, 15, "Legend: Haste is not for the ultimate");
assert.strictEqual(withRunes([9105], [], { fullStacks: true }).haste, 0);
assert.deepStrictEqual([4, 5, 8].map((level) => withRunes([8210], [], { level }).haste), [0, 5, 10], "Transcendence");
near(withRunes([8226], [MANAMUNE], { fullStacks: true }).bonusAd, 35 + (418 + 425 + 1250) * 0.02, "Manamune counts Manaflow Band's mana");
assert.strictEqual(withRunes([8226], [], { fullStacks: true }, GAREN).mana, 0);
near(withRunes([8233], [], { level: 1 }, AHRI, MAGE).ap, 3, "Absolute Focus at 1");
near(withRunes([8233], [], {}, AHRI, MAGE).ap, 30, "and 18");
near(withRunes([8234], [SWIFT]).ms, ctx.builderMoveSpeed((330 + 55 * 1.07) * 1.01), "Celerity");
near(withRunes([8236], [], { minutes: 20 }, AHRI, MAGE).ap, 24, "Gathering Storm at 20 minutes");
near(withRunes([8429]).bonusArmor, 8 + (21 + 4.2 * 17 + 8) * 0.03, "Conditioning");
assert.strictEqual(withRunes([8429], [], { minutes: 10 }).bonusArmor, 0, "not before 12 minutes");
near(withRunes([8451], [], { fullStacks: true }).bonusHp, 45 + (590 + 104 * 17 + 45) * 0.035, "Overgrowth");
near(withRunes([8316], [STERAK, MANAMUNE]).haste, 15 + 5, "Jack of All Trades: health, tenacity, mana, haste and attack damage");
near(withRunes([8316], [STERAK, MANAMUNE]).bonusAd, 35 + (418 + 425 + 500) * 0.02 + 52 + 4.8, "and 8 adaptive force for five stats");
const told = withRunes([8112, 9105, 5005]);
assert.deepStrictEqual([plain(told.runesCounted.map((r) => r.id)), plain(told.runesNotCounted.map((r) => r.id))], [[5005], [8112, 9105]], "what is not counted is named");
const reworded = build([], { runes: [{ id: 5005, name: "x", text: "Quicker attacks" }] });
assert.deepStrictEqual([reworded.bonusAs.toFixed(1), reworded.runesNotCounted.length], ["37.4", 1], "a text the app cannot read counts nothing");

// The page: slots, quests and the popular build
const els = {}, sent = [], toasts = [];
const el = (id) => (els[id] = els[id] || { id, innerHTML: "", textContent: "", style: {}, querySelectorAll: () => [], focus() {}, select() {}, classList: { toggle() {} } });
const asked = [];
const page = loadScripts(["lol_data.js", "lol_assets.js", "wiki_calc_data.js", "wiki_live.js", "wiki_tooltip.js", "build_import.js", "own_builds.js", "popular_picks.js", "matchups.js", "tier_list.js", "wiki.js", "builder_data.js", "builder_calc.js", "builder_runes.js", "builder_popular.js", "builder_compare.js", "builder.js"], { globals: {
  chrome: { webview: { postMessage: (m) => sent.push(m), addEventListener() {} } }, _activeAppTab: "builder",
  toOfficialLeaguePatch: (v) => { const [a, b] = v.split("."); return `${Number(a) + 10}.${b}`; }, // app.js
  showToast: (t) => toasts.push(t), confirm: () => true,
  fetch: (url) => { asked.push(url); return Promise.reject(new Error("offline")); },
  setTimeout: () => 0, // the wiki page never comes here
  document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} },
} });
const run = (code) => vm.runInContext(code, page);
run("initBuilder()");
assert.match(els.builderRoot.innerHTML, /Loading champions and items/);
page.fill = (champs, items) => { run("WIKI_STATE").championsMap = champs; run("WIKI_STATE").champions = Object.values(champs); run("WIKI_STATE").allItems = items; run("WIKI_STATE").items = Object.values(items).filter((i) => i.id !== "3042"); };
const QUEST_SORC = { ...item(3175, "Spellslinger's Shoes", [["18", "Magic Penetration"], ["45", "Move Speed"]], "", 1100), shopCategory: "boots", from: ["3020"], maps: { 11: true } };
const all = {};
[RABADON, STERAK, MANAMUNE, MURAMANA, VOID, SORC, SWIFT, IE, ROA, QUEST_SORC].forEach((i) => { all[i.id] = i; });
page.fill({ Ahri: { ...AHRI, name: "Ahri" }, Garen: { ...GAREN, name: "Garen" } }, all);
run("refreshBuilder()");
assert.match(els.builderRoot.innerHTML, /Choose a champion/);
run("pickBuilderChampion('Ahri'); addBuilderItem('3089'); addBuilderItem('3020'); addBuilderItem('3009')");
assert.deepStrictEqual(plain(run("BUILDER.builds[0]")), ["3089", "3020", null, null, null, null, null]);
assert.match(els.builderBuild.innerHTML, /one pair of boots/);
const magicPen = () => run("builderStatsOf(BUILDER.builds[0]).magicPen");
assert.strictEqual(magicPen(), 12);
run("setBuilderRole('mid')");
assert.strictEqual(magicPen(), 18, "the mid quest upgrades the boots");
assert.strictEqual(run("builderStatsOf(BUILDER.builds[0]).gold"), 4600, "for no more gold");
run("setBuilderRole('bot')");
assert.deepStrictEqual(plain(run("BUILDER.builds[0]")), ["3089", null, null, null, null, null, "3020"], "the ADC quest gives boots their own slot");
run("setBuilderRole('top')");
assert.strictEqual(run("BUILDER.level"), 20);
assert.strictEqual(run("BUILDER.builds[0][1]"), "3020", "and they come back to a free one");
run("setBuilderRole('none')");
assert.strictEqual(run("BUILDER.level"), 18);
// The popular builds come in a window; nothing changes before one is chosen
const before = plain(run("BUILDER.builds[0]"));
sent.length = 0;
run("askPopularBuild()");
const popular = els.popularBuildsModal;
const lastAsk = (name) => { const m = sent[sent.length - 1]; assert.ok(m.startsWith(name), m); return JSON.parse(m.slice(name.length)); };
let ask = lastAsk("get-popular-builds:");
assert.deepStrictEqual([ask.champion, ask.position, ask.opponent], ["AHRI", "mid", "SYNDRA"], "never against itself");
assert.match(popular.innerHTML, /Loading the builds/);
const PAGE_A = [8200, 8300, 8214, 8226, 8210, 8236, 8304, 8345, 5008, 5008, 5011], PAGE_B = [8200, 8300, 8214, 8226, 8234, 8236, 8304, 8345, 5008, 5008, 5011];
const POPULAR_ANSWER = { buildType: "popular-builds", champion: "AHRI", position: "mid", ok: true, against: [], lanes: [["mid", 900], ["support", 50]],
  paths: [[[3089, 3135, 3031], 300, 160], [[3089, 3031, 3135], 200, 110], [[3089, 3135, 6657], 250, 120], [[3089, 3135, 3031, 6657], 60, 40], [[3089, 3135, 6657, 3042], 5, 1], [[3031, 6657, 3042], 3, 3], [[3089, 9999, 3031], 900, 900]],
  boots: [[[3020], 500, 260], [[3009], 20, 9]], runes: [[PAGE_B, 100, 60], [PAGE_A, 400, 200]] };
const answer = (extra = {}) => page.handleBuildImportMessage({ ...POPULAR_ANSWER, requestId: lastAsk("get-popular-builds:").requestId, ...extra });
answer({ requestId: ask.requestId - 1 });
assert.strictEqual(run("POPULAR.loading"), true, "an old answer changes nothing");
run("WIKI_STATE.runes = []");
answer();
const choices = plain(run("POPULAR.list"));
assert.deepStrictEqual(choices.builds.map((b) => [b.items.join(), b.games, b.wins]), [["3089,3135,3031", 500, 270], ["3089,3135,6657", 250, 120]], "another order is the same build; an item that left the game and a handful of games are left out");
assert.deepStrictEqual(choices.builds[0].later, ["6657", "3004"], "bought after the three, then with two of them");
assert.deepStrictEqual([choices.boots.length, choices.runes.length, choices.runes[0].games, choices.runes[0].runes.primary[2]], [2, 1, 500, 8210], "one page for each keystone and second tree: the most played");
assert.match(popular.innerHTML, /54\.0% won/);
assert.match(popular.innerHTML, /Support/);
assert.deepStrictEqual(plain(run("BUILDER.builds[0]")), before, "still nothing changed");
run("pickPopular('build', 1); usePopularBuild(1)");
assert.deepStrictEqual([run("BUILDER.open"), plain(run("BUILDER.builds[1]"))], [1, ["3089", "3135", "6657", "3020", "3004", "3031", null]]);
assert.deepStrictEqual([popular.innerHTML, popular.style.display], ["", "none"]);
assert.deepStrictEqual(plain(run("BUILDER.builds[0]")), before, "the other build stays");

// Compare: the difference is what build 2 has more or less of
assert.match(els.builderResults.innerHTML, /Build 2 has/);
const apOf = (i) => Math.round(run(`builderStatsOf(BUILDER.builds[${i}], BUILDER.runes[${i}]).ap`));
const apRow = /Ability Power<\/span><\/th><td class="([^"]*)">([\d,]+)<\/td><td class="([^"]*)">([\d,]+)<\/td><td class="([^"]*)">\+([\d,]+)</.exec(els.builderResults.innerHTML);
assert.deepStrictEqual([apRow[1], Number(apRow[2]), apRow[3], Number(apRow[4]), apRow[5], Number(apRow[6])], ["", apOf(0), "is-best", apOf(1), "is-up", apOf(1) - apOf(0)]);
run("openBuilderBuild(0)");
assert.match(els.builderResults.innerHTML, /Ability Power<\/span><\/th><td class="">/, "whichever build is open");
run("clearBuilderItems()");
assert.match(els.builderResults.innerHTML, /Build 1 is empty/);
run("copyBuilderBuild(1)");
assert.deepStrictEqual([run("BUILDER.open"), run("BUILDER.builds[0][2]")], [0, "6657"]);
assert.match(els.builderResults.innerHTML, /class="is-same">same/);
run("BUILDER.builds = [['3089', '3020', null, null, null, null, null], new Array(7).fill(null)]; BUILDER.runes = [noRunes(), noRunes()]; openBuilderBuild(0)");

// With the ADC quest the boots go to their own slot
run("setBuilderRole('bot'); askPopularBuild()");
assert.strictEqual(lastAsk("get-popular-builds:").position, "adc");
answer();
run("usePopularBuild(0)");
assert.deepStrictEqual(plain(run("BUILDER.builds[0]")), ["3089", "3135", "3031", "6657", "3004", null, "3020"]);
run("setBuilderRole('none')");

// No lists: OP.GG's single build, and if that fails too it says so. A closed window takes no answer.
run("askPopularBuild()");
answer({ ok: false });
ask = lastAsk("get-champion-build:");
assert.deepStrictEqual([ask.champion, ask.position, ask.mode], ["AHRI", "mid", "ranked"]);
const single = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "opgg_ahri_mid.json"), "utf8")).result.content[0].text.replace(/\b(3118|6655)\b/g, "3089");
page.handleBuildImportMessage({ buildType: "champion-build", requestId: ask.requestId, position: "mid", ok: true, text: single });
assert.deepStrictEqual([run("POPULAR.list.builds.length"), run("POPULAR.list.runes.length"), run("POPULAR.list.builds[0].items[0]")], [1, 1, "3089"]);
run("askPopularLane('mid')");
answer({ ok: true, paths: [] });
page.handleBuildImportMessage({ buildType: "champion-build", requestId: lastAsk("get-champion-build:").requestId, position: "mid", ok: false, error: "x" });
assert.match(popular.innerHTML, /OP\.GG has no builds for Mid right now/);
run("askPopularLane('mid'); closePopularBuilds()");
const late = lastAsk("get-popular-builds:").requestId;
page.handleBuildImportMessage({ ...POPULAR_ANSWER, requestId: late });
assert.deepStrictEqual([run("POPULAR.list"), popular.innerHTML], [null, ""]);
assert.strictEqual(run("BUILD_STATE.build"), null, "champion select's build is not touched");
run("BUILDER.builds = [['3089', '3020', null, null, null, null, null], new Array(7).fill(null)]; BUILDER.runes = [noRunes(), noRunes()]; openBuilderBuild(0)");

// Without a champion: only what the items and runes add
const free = (ids, items = [], o = {}) => withRunes(ids, items, o, vm.runInContext("ANY_CHAMPION", ctx), null);
const bare = free([5005, 5011, 8429], [IE, STERAK, SWIFT]);
assert.deepStrictEqual([bare.bonusAd, bare.bonusHp, bare.addedAs, bare.addedMs, bare.addedCritDamage, bare.crit, bare.bonusArmor], [75, 465, 10, 55, 30, 25, 0]);
assert.ok(bare.notCounted.some((x) => x.name === "The Claws that Catch"), "half of whose attack damage? It waits for a champion");
assert.deepStrictEqual(plain(bare.runesNotCounted.map((r) => r.id)), [8429]);
assert.strictEqual(free([5008]).adaptive, 9, "adaptive force has no side yet");
assert.deepStrictEqual([free([5008], [VOID]).ap, free([5008], [VOID]).adaptive], [104, 0], "until the items decide");
assert.strictEqual(free([], [MANAMUNE]).bonusMana, 500);

// Runes, saved builds and the League client
const rune = (id) => ({ id, name: "Rune " + id, icon: "a.png", longDesc: RUNES[id] || "x" });
page.TREES = [[8200, [[8214], [8226], [8210, 8234], [8236]]], [8300, [[8369], [8304], [8345], [8316]]]].map(([id, rows]) => ({ id, name: "T" + id, icon: "t.png", slots: rows.map((r) => ({ runes: r.map(rune) })) }));
run("WIKI_STATE.runes = TREES");
run("pickRuneTree(8200); [8214, 8226, 8210, 8236].forEach((id, i) => pickRune(id, i)); pickRuneTree(8300, true); pickSecondRune(8304); pickSecondRune(8345); pickSecondRune(8316)");
assert.deepStrictEqual(plain(run("builderRunes().secondary")), [8345, 8316], "a third rune replaces the older one");
run("importBuilderBuild(currentBuilderBuild(''))");
let out = JSON.parse(sent.pop().slice("import-builder:".length));
assert.deepStrictEqual([out.selectedPerkIds, out.itemBlocks.map((x) => x.type)], [[], ["Build", "Boots"]], "without the shards only the items are sent");
page.handleBuilderImport({ success: true, itemSetInjected: true });
assert.match(toasts.pop(), /items imported\. The runes are not complete/);
run("pickShard(5008, 0); pickShard(5010, 1); pickShard(5011, 2); openBuilderSave(true)");
assert.strictEqual(run("BUILDER.saveName"), "Ahri 1");
run("BUILDER.saveName = '  My   <Ahri> '; saveBuilderBuild()");
const savedList = () => JSON.parse(run("localStorage.getItem('loc_builder_saved')"));
assert.deepStrictEqual([savedList().length, savedList()[0].name, savedList()[0].runes.shards], [1, "My <Ahri>", [5008, 5010, 5011]]);
assert.ok(!els.builderResults.innerHTML.includes("<Ahri>"), "names are text, not HTML");
run("setBuilderLevel(11); openBuilderSave(true); saveBuilderBuild()");
assert.deepStrictEqual([savedList().length, savedList()[0].level], [1, 11], "the same name again updates the build");
run("clearBuilderItems(); clearBuilderRunes(); pickBuilderChampion('Garen')");
run(`openSavedBuild('${savedList()[0].id}')`);
assert.deepStrictEqual([run("BUILDER.champ"), run("BUILDER.level"), run("BUILDER.builds[0][0]"), run("builderRunes().primary[0]")], ["Ahri", 11, "3089", 8214], "opening brings everything back");
run(`importSavedBuild('${savedList()[0].id}')`);
out = JSON.parse(sent.pop().slice("import-builder:".length));
assert.deepStrictEqual([out.championName, out.championId, out.primaryTreeId, out.secondaryTreeId, out.selectedPerkIds, out.skipHover, out.setTitle], ["Ahri", 103, 8200, 8300, [8214, 8226, 8210, 8236, 8345, 8316, 5008, 5010, 5011], true, "LoC: My <Ahri>"]);
run("BUILDER.sent = null");
assert.strictEqual(page.ownBuildSentFor(103), false);
page.handleBuilderImport({ success: true, runesInjected: true, itemSetInjected: true });
assert.match(toasts.pop(), /runes and items imported$/);
assert.strictEqual(page.ownBuildSentFor(103), true, "import on lock-in leaves this build alone");
assert.strictEqual(page.ownBuildSentFor(1), false);
run("renderBuildPanel = () => {}");
const auto = (champId) => {
  sent.length = 0;
  page.SELECT = { champId, champKey: "AHRI", locked: true, importing: false, importedFor: null, build: { runes: { primary: [], secondary: [], shards: [] }, spells: [], starter: [], boots: [], core: [], situational: [], skillOrder: [] } };
  run("var APP_SETTINGS = { autoImportBuilds: true }; Object.assign(BUILD_STATE, SELECT); maybeAutoImport()");
  return sent.filter((m) => m.startsWith("import-build:")).length;
};
assert.deepStrictEqual([auto(103), auto(1)], [0, 1], "asked by the champion's number, as champion select has it");
run("Object.assign(BUILD_STATE, { build: null, importing: false, champId: 0 })");
run(`importSavedBuild('${savedList()[0].id}')`);
page.handleBuilderImport({ success: false, error: "League client is not running" });
assert.strictEqual(toasts.pop(), "League client is not running");
assert.strictEqual(run("BUILD_STATE.importing"), false, "champion select's own import is not touched");
run(`deleteSavedBuild('${savedList()[0].id}')`);
assert.strictEqual(savedList().length, 0);
// A build for any champion: saved without one, used on whoever is open
run("pickBuilderChampion(''); setBuilderRole('mid'); clearBuilderItems(); addBuilderItem('3089'); addBuilderItem('3020'); BUILDER.saveName = 'Burst'; saveBuilderBuild()");
assert.deepStrictEqual([savedList()[0].champ, savedList()[0].role], ["", "mid"]);
assert.ok(!/Popular builds/.test(els.builderBuild.innerHTML) && !/Ability damage/.test(els.builderResults.innerHTML), "nothing that needs a champion is offered");
assert.match(els.builderResults.innerHTML, /add to any champion/);
run("saveBuilder(); BUILDER.any = false; loadBuilder()");
assert.strictEqual(run("builderChamp().any"), true, "it is still open the next time");
run("setBuilderRole('none'); clearBuilderItems(); clearBuilderRunes(); pickBuilderChampion('Garen'); setBuilderLevel(9)");
assert.match(els.builderResults.innerHTML, /Use on Garen/);
run(`openSavedBuild('${savedList()[0].id}', true)`);
assert.deepStrictEqual([run("BUILDER.champ"), run("BUILDER.level"), run("BUILDER.role"), run("BUILDER.builds[0][0]")], ["Garen", 9, "mid", "3089"], "the champion and level stay");
assert.ok(!/Use on Ahri/.test(els.builderResults.innerHTML));
run("saveBuilderBuild()");
assert.deepStrictEqual(savedList().map((b) => b.champ).sort(), ["", "Garen"], "saved again it is Garen's, and the first one stays");
run("pickBuilderChampion('Ahri')");
assert.deepStrictEqual(run("BUILDER.builds[0][0]"), "3089", "another champion keeps the items");
sent.length = 0;
run("importBuilderBuild(savedBuilds().find((b) => !b.champ))");
out = JSON.parse(sent.pop().slice("import-builder:".length));
assert.deepStrictEqual([out.championName, out.championId, out.setTitle], ["Burst", 0, "LoC: Burst"]);
page.handleBuilderImport({ success: true, itemSetInjected: true });
assert.match(toasts.pop(), /^Burst: items imported$/);
assert.deepStrictEqual([auto(103), auto(1)], [0, 0], "import on lock-in leaves it alone for every champion");
run("Object.assign(BUILD_STATE, { build: null, importing: false, champId: 0 }); setBuilderRole('none')");
// A rune that has left the game is not sent, and opening the build says so
page.OLD = { id: "old", name: "Old", champ: "Ahri", items: ["3089"], runes: { primaryTreeId: 8200, secondaryTreeId: 8300, primary: [8214, 9999, 8210, 8236], secondary: [8345, 8316], shards: [5008, 5010, 5011] } };
run("localStorage.setItem('loc_builder_saved', JSON.stringify([OLD])); importSavedBuild('old')");
assert.deepStrictEqual(JSON.parse(sent.pop().slice("import-builder:".length)).selectedPerkIds, []);
page.handleBuilderImport({ success: true, itemSetInjected: true });
run("openSavedBuild('old')");
assert.match(els.builderBuild.innerHTML, /1 rune of this build left the game/);
assert.deepStrictEqual(plain(run("builderRunes().primary")), [8214, 0, 8210, 8236]);
// Damaged saved data does not stop the page
run("localStorage.setItem('loc_builder_saved', '[{\"id\":\"x\"},{\"id\":\"y\",\"champ\":\"Ahri\",\"items\":\"no\",\"runes\":5}, null]')");
assert.strictEqual(run("savedBuilds().length"), 1);

// The numbers belong to the patch the app is on.
assert.ok(asked.some((u) => u.includes("/16.24/game/items.cdtb.bin.json")), "asked for in the folder of its own patch");
asked.length = 0;
run("WIKI_STATE.patch = '17.1.1'; refreshBuilder()");
assert.ok(asked.some((u) => u.includes("/17.1/game/items.cdtb.bin.json")) && asked.some((u) => u.includes("/17.1/game/data/characters/ahri/")), "and again after a new patch");
assert.match(els.builderResults.innerHTML, /Reading the numbers of this patch/);
setImmediate(() => setImmediate(() => {
  assert.match(els.builderResults.innerHTML, /still from patch 26\.24/, "offline, the page says which patch they are from");
  run("useBuilderNumbers({ ...BUILDER_SAVED_NUMBERS, patch: '17.1', items: { ...BUILDER_SAVED_NUMBERS.items, 1206: { share: 0.1 } } }); BUILDER.stacks = false; clearBuilderRunes(); setBuilderRole('mid')");
  near(run("builderStatsOf(['3089', null, null, null, null, null, null]).ap"), 130 * 1.4, "a new number of the mid quest is used");
}));

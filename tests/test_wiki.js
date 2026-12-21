// Wiki text formatting and item helpers (wiki.js).
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const ctx = loadScripts(["lol_data.js", "wiki_calc_data.js", "wiki.js"]);
// Values made inside the vm have their own Array prototype; compare plain copies.
const plain = (x) => JSON.parse(JSON.stringify(x));

// Riot markup -> styled HTML
const md = ctx.formatRiotMarkup("<mainText><stats><attention>40</attention> Attack Damage</stats><br><passive>Spellblade</passive>Deals <physicalDamage>100 physical damage</physicalDamage> (+ 60% AD).<br><br><br><br>End</mainText>");
assert.ok(md.includes('<span class="hex-attention">40</span>'));
assert.ok(md.includes("hex-badge-passive") && md.includes("Spellblade"));
assert.ok(md.includes('<span class="hex-phys">'));
assert.ok(md.includes('<span class="hex-scale-ad"><b>(+ 60% AD)</b></span>'), "AD ratio coloured as AD");
assert.ok(!/(<br>\s*){3,}/.test(md), "no more than two line breaks in a row");
assert.ok(!md.includes("mainText"));
assert.ok(!md.startsWith("<br>") && !md.endsWith("<br>"));
assert.strictEqual(ctx.formatRiotMarkup(""), "");
assert.strictEqual(ctx.formatRiotMarkup(null), "");
// Stat icons are added in text only, never inside tag attributes.
const inj = ctx.injectStatIconsIntoText('<span title="Armor">Gain Armor</span>');
assert.ok(inj.startsWith('<span title="Armor">'), "attribute untouched");
assert.ok(inj.includes("hex-stat-armor"));

// Ability rank values
const lv = ctx.formatCalcLevelingVal("60/95/130/165/200 + 70/70/70/70/70% AP");
assert.ok(lv.includes('<b class="hex-num hex-effect-num">60/95/130/165/200</b>'));
assert.ok(lv.includes("hex-scale-ap") && lv.includes("(+70% AP)"), "equal ratios collapse to one value: " + lv);
assert.strictEqual(ctx.formatCalcLevelingVal(""), "");

// Stat names -> keys
const keys = { "Attack Damage": "ad", "Ability Power": "ap", Lethality: "lethality", "Armor Penetration": "lethality",
  "Magic Penetration": "mpen", Armor: "armor", "Magic Resist": "mr", "Health Regen": "health", Health: "health",
  "Mana Regen": "mana", "Attack Speed": "as", "Critical Strike Chance": "crit", "Ability Haste": "haste",
  "Life Steal": "lifesteal", Omnivamp: "omnivamp", "Move Speed": "move", Tenacity: "misc" };
for (const [name, key] of Object.entries(keys)) assert.strictEqual(ctx.getStatKeyByName(name), key, name);
assert.strictEqual(ctx.getStatKeyByName(undefined), "misc");

// Item stats from the description, then from raw stats when the description has none.
const stats = ctx.extractItemStats({ description: "<mainText><stats><attention>45</attention> Attack Damage<br><attention>25%</attention> Critical Strike Chance<br><attention>45</attention> attack damage</stats></mainText>" });
assert.deepStrictEqual(plain(stats.map((s) => [s.val, s.name, s.key])), [["+45", "Attack Damage", "ad"], ["+25%", "Critical Strike Chance", "crit"]], "values get +, duplicates dropped");
const raw = ctx.extractItemStats({ description: "", stats: { FlatHPPoolMod: 400, FlatCritChanceMod: 0.25, PercentAttackSpeedMod: 0.35 } });
assert.deepStrictEqual(plain(raw.map((s) => s.val)), ["+400", "+25%", "+35%"]);
assert.deepStrictEqual(Array.from(ctx.extractItemStats({})), []);

// Item roles
const roles = (item) => Array.from(ctx.determineItemRoles(item)).sort();
assert.ok(roles({ name: "Infinity Edge", tags: ["Damage", "CriticalStrike"], stats: { FlatPhysicalDamageMod: 65 } }).includes("marksman"));
assert.ok(roles({ name: "Rabadon's Deathcap", tags: ["SpellDamage"], stats: { FlatMagicDamageMod: 130 } }).includes("mage"));
assert.ok(roles({ name: "Youmuu's Ghostblade", tags: ["Damage", "ArmorPenetration"] }).includes("assassin"));
assert.ok(roles({ name: "Thornmail", tags: ["Health", "Armor"], stats: { FlatHPPoolMod: 150, FlatArmorMod: 75 } }).includes("tank"));
assert.ok(roles({ name: "Locket of the Iron Solari", tags: ["Aura"] }).includes("support"));
assert.ok(!roles({ name: "Rabadon's Deathcap", tags: ["SpellDamage"] }).includes("marksman"));

// Prices
assert.strictEqual(ctx.formatTreeNodePrice(null), "");
const price = ctx.formatTreeNodePrice({ gold: { total: 3400, base: 625 }, from: ["1038"] });
assert.ok(price.includes("3,400") && price.includes("625") && price.includes("tree-combine-tag"));
assert.ok(!ctx.formatTreeNodePrice({ gold: { total: 300 } }).includes("tree-combine-tag"));

// The bundled ability calculator data is loaded and well-formed.
const skills = vm.runInContext("WIKI_CHAMPION_SKILLS", ctx);
const effects = vm.runInContext("WIKI_ITEM_EFFECTS", ctx);
assert.ok(Object.keys(skills).length > 100, "skills cover the roster");
assert.ok(Object.keys(effects).length > 50, "item effects present");
for (const [c, v] of Object.entries(skills)) assert.ok(v && typeof v === "object", "entry for " + c);
console.log("wiki: ok");

// Wiki text formatting and item helpers (wiki.js).
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const ctx = loadScripts(["lol_data.js", "wiki_calc_data.js", "wiki_live.js", "wiki_tooltip.js", "wiki.js"]);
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
assert.ok(Object.keys(skills).length > 100, "skills cover the roster");
for (const [c, v] of Object.entries(skills)) assert.ok(v && typeof v === "object", "entry for " + c);
// Saved ability texts read like the current ones.
assert.strictEqual(ctx.tidySavedText("At[ 100 stacks ][ 5900 units ]he heals for 125 : 600 (based on level)."), "At 100 stacks (or 5900 units) he heals for 125 \u2013 600 (based on level).");
for (const c of Object.keys(skills)) for (const forms of Object.values(ctx.getChampionSkillsData(c)))
  for (const f of forms) for (const e of f.effects || []) assert.ok(!/\]\s*\[/.test(e.desc), c + ": " + e.desc);

// Built-in data is replaced once Riot's can be loaded, also when the patch is the same.
const same = vm.runInContext("WIKI_STATE.patch", ctx);
vm.runInContext("WIKI_STATE.champions=[{id:'Ahri'}]", ctx);
ctx.syncWikiToNewPatch(same);
assert.strictEqual(vm.runInContext("WIKI_STATE.champions.length", ctx), 1, "current data stays");
vm.runInContext("WIKI_STATE.offline=true", ctx);
ctx.window.chrome = ctx.chrome = { webview: { postMessage() {} } };
ctx.syncWikiToNewPatch(same);
assert.strictEqual(vm.runInContext("WIKI_STATE.champions.length", ctx), 0, "offline data is asked for again");
console.log("wiki: ok");

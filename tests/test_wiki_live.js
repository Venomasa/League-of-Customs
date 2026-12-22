// Reading ability and item numbers from the official wiki page (wiki_live.js).
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const sent = [];
const chrome = { webview: { postMessage: (m) => sent.push(m), addEventListener() {} } };
const ctx = loadScripts(["lol_data.js", "wiki_calc_data.js", "wiki_live.js", "wiki_tooltip.js", "wiki.js"], { globals: { chrome } });
const plain = (x) => JSON.parse(JSON.stringify(x));
const run = (code) => vm.runInContext(code, ctx);
run('WIKI_STATE.patch = "16.24.1"');

// Which ability a block belongs to
assert.strictEqual(ctx.wikiSkillSlot("skill skill_innate", null), "P");
assert.strictEqual(ctx.wikiSkillSlot("skill skill_q", "P"), "Q");
assert.strictEqual(ctx.wikiSkillSlot("skill skill_wqwe", "Q"), "W", "Hwei");
assert.strictEqual(ctx.wikiSkillSlot("skill skill_aphelios", "Q"), "Q", "Aphelios' weapons stay with Q");

// Numbers per rank
assert.strictEqual(ctx.wikiNumberList("9 / 8 / 7 / 6 / 5"), "9 / 8 / 7 / 6 / 5");
assert.strictEqual(ctx.wikiNumberList("60 / 65 / 70 Mana"), "60 / 65 / 70");
assert.strictEqual(ctx.wikiNumberList("10 \u2013 8 (based on level)"), "10 \u2013 8");
assert.strictEqual(ctx.wikiNumberList("10 Moonlight + 60 Mana"), "", "two costs are not one number");
assert.strictEqual(ctx.wikiNumberList(undefined), "");

// Rank values and ratios
assert.deepStrictEqual(plain(ctx.splitRankValue("15 / 30 (+ 100% AD) (+ 20 / 25% bonus AD)")), { ranks: ["15", "30"], text: "", ratios: ["+100% AD", "+20 / 25% bonus AD"] });
assert.deepStrictEqual(plain(ctx.splitRankValue("5 / 6 / 7% of his maximum health")), { ranks: ["5%", "6%", "7%"], text: "of his maximum health", ratios: [] });
assert.deepStrictEqual(plain(ctx.splitRankValue("30 (+ 5% (+ 2% per 100 AP) bonus health)")), { ranks: null, text: "30", ratios: ["+5% (+ 2% per 100 AP) bonus health"] });
assert.strictEqual(ctx.ratioClass("+4% of bonus health"), "hex-scale-hp");
assert.strictEqual(ctx.ratioClass("+10% bonus magic resistance"), "hex-scale-mr");

// Each number is shown once: in the sentence that names it, or in the table.
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const tip = ctx.abilityTooltipHtml({ img: "x.png", key: "Q", name: "Avengerang", cooldown: "9 / 8", cost: "60 Mana" }, [{
  name: "Avengerang",
  effects: [{ html: 'Deals <span class="hex-phys">physical damage</span>.', leveling: [{ label: "Physical Damage", val: "45 / 75 (+ 70% bonus AD)" }, { label: "Slow", val: "20 / 30%" }] }],
}]);
assert.ok(text(tip).includes("Deals 45 / 75 (+70% bonus AD) physical damage"), text(tip));
assert.strictEqual(tip.split("45").length, 2, "not repeated in the table");
assert.ok(/<th scope="row">Slow<\/th><td class="gt-num">20%<\/td><td class="gt-num">30%<\/td>/.test(tip));
assert.ok(!tip.includes("gt-form-head"), "one ability does not repeat its name");
// No numbers at all: Riot's own sentence
assert.ok(ctx.abilityTooltipHtml({ img: "", key: "W", name: "New" }, null, "Dashes forward.").includes("Dashes forward."));

// Items
const fx = ctx.riotItemEffects("<mainText><stats>x</stats><passive>Spellblade</passive><br>Hits.<br><active>Time Stop</active><br>Stasis.</mainText>");
assert.deepStrictEqual(plain(fx), [{ active: false, name: "Spellblade", html: "Hits." }, { active: true, name: "Time Stop", html: "Stasis." }]);
const item = text(ctx.itemEffectsHtml([{ active: true, name: "Time Stop", html: "Stasis (120 second cooldown)." }]));
assert.ok(item.includes("Active - Time Stop") && item.includes("120s") && item.endsWith("Stasis."), item);

// Runes: cooldown beside the name, "Label: number" lines in the table, client-only values left out.
const rune = ctx.readRuneText("Deals bonus <lol-uikit-tooltipped-keyword key='LinkTooltip_Description_AdaptiveDmg'><font color='#48C4B7'>adaptive damage</font></lol-uikit-tooltipped-keyword> (first swap is @f3@ seconds).<br><br>Damage: 70 - 240 (+0.1 bonus AD, +0.05 AP) damage.<br>Cooldown: 35s (resets to 1.0s on takedown)<br><rules>Ranged only.</rules>");
assert.deepStrictEqual(plain(rune), {
  cooldown: "35s",
  lines: ['Deals bonus <span class="hex-adaptive">adaptive damage</span>.'],
  rows: [{ label: "Damage", html: "70 - 240 (+0.1 bonus AD, +0.05 AP)" }],
  notes: ["Ranged only.", "Cooldown resets to 1.0s on takedown."],
});
assert.strictEqual(ctx.readRuneText("Cooldown: 75 - 40 seconds").cooldown, "75 - 40 seconds");
assert.deepStrictEqual(plain(ctx.readRuneText("Cooldown: 20s. Goes on hold in combat.").lines), ["Goes on hold in combat."]);
assert.deepStrictEqual(plain(ctx.readRuneText("Grants [6% Melee || 4% Ranged] speed.").lines), ["Grants 6% (ranged: 4%) speed."]);
const card = ctx.runeCardHtml({ name: "Electrocute", longDesc: "Damage: 70 (+0.1 bonus AD, +0.05 AP)" }, "a.png", "b.png");
assert.ok(ctx.runeCardHtml({ name: "Absorb Life", longDesc: "Killing a target heals you for @Heal@.", shortDesc: "Killing a target heals you." }, "", "").includes("<p>Killing a target heals you.</p>"));
assert.ok(card.includes('<span class="hex-scale-ad">+0.1 bonus AD</span>') && card.includes('<span class="hex-scale-ap">+0.05 AP</span>'), "each scaling has its colour");

// Item card on hover: items the shop does not list still have one; an unknown item keeps its plain title.
const hoverEl = (id, title) => ({ attrs: { "data-item-tip": id, title }, getAttribute(k) { return this.attrs[k]; }, hasAttribute(k) { return this.attrs[k] !== undefined; }, removeAttribute(k) { delete this.attrs[k]; }, getBoundingClientRect: () => ({ left: 0, right: 30, top: 0 }) });
ctx.processItemsData({ 3340: { name: "Stealth Ward", gold: { total: 0, purchasable: true }, maps: {}, description: "<mainText><active>Active</active><br>Places a ward.</mainText>" } });
const ward = hoverEl("3340", "Stealth Ward"), gone = hoverEl("99999", "Item 99999");
ctx.showItemHover(ward);
ctx.showItemHover(gone);
assert.strictEqual(ward.attrs.title, undefined, "the card replaces the plain title");
assert.strictEqual(gone.attrs.title, "Item 99999");
const wardCard = ctx.itemCardHtml({ id: "3340", name: "Stealth Ward", gold: { total: 0 }, description: "<mainText><active>Active</active><br>Places a ward.</mainText>" });
assert.ok(wardCard.includes("<h4>Active</h4>") && !wardCard.includes("Sells for"));

// Old bundled numbers are labelled until the page arrives; the page then wins.
const old = ctx.getChampionSkillsData("Akshan", "Q");
assert.ok(old && old.length, "bundled fallback");
ctx.requestLiveWiki("champion", "Akshan", "Akshan");
ctx.requestLiveWiki("champion", "Akshan", "Akshan");
assert.deepStrictEqual(sent, ["get-wiki-page:champion:Akshan:16.24.1:Akshan"], "asked once");
assert.ok(ctx.liveWikiNoteHtml("champion", "Akshan", "Akshan").includes("Loading"));
const live = plain(ctx.buildWikiAbility("Avengerang", { cooldown: "9 / 8 / 7 / 6 / 5", cost: "60 Mana" }, [{ html: "x", leveling: [] }]));
run(`Object.assign(LIVE_WIKI["champion:Akshan"], { status: "ok", patch: "16.23.1", data: { Q: [${JSON.stringify(live)}] } })`);
assert.strictEqual(ctx.getChampionSkillsData("Akshan", "Q")[0].cooldown, "9 / 8 / 7 / 6 / 5");
assert.strictEqual(ctx.getChampionSkillsData("Akshan", "W"), null, "old and new numbers are never mixed");
const note = ctx.liveWikiNoteHtml("champion", "Akshan", "Kai'Sa");
assert.ok(note.includes("CC BY-SA") && note.includes("Kai%27Sa") && note.includes("saved on patch"));

// A failed page is not requested again on every redraw, but a new patch asks at once.
ctx.requestLiveWiki("item", "3157", "Zhonya's Hourglass");
ctx.handleLiveWikiPage({ kind: "item", id: "3157", success: false, html: "" });
ctx.requestLiveWiki("item", "3157", "Zhonya's Hourglass");
assert.strictEqual(sent.length, 2);
assert.strictEqual(ctx.liveWikiData("item", "3157"), null);
run('WIKI_STATE.patch = "16.25.1"');
ctx.requestLiveWiki("item", "3157", "Zhonya's Hourglass");
assert.strictEqual(sent.length, 3);
assert.ok(ctx.liveWikiNoteHtml("champion", "Ahri", "Ahri").includes("25.15"));
console.log("wiki live: ok");
process.exit(0); // the unanswered-request timers are still waiting

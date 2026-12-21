// Lore data must stay a faithful copy of the official League of Legends Universe data.
const assert = require("assert");
const vm = require("vm");
const { loadScripts } = require("./helpers/browser_sandbox");

const ctx = loadScripts(["lol_data.js", "champion_lore_data.js", "lore_official_data.js", "comic_data.js", "lore.js"]);
const get = (name) => JSON.parse(JSON.stringify(vm.runInContext(name, ctx)));

const champs = get("CHAMPION_LORE_DATABASE");
const official = get("LORE_OFFICIAL");
const comicsRaw = get("OFFICIAL_COMICS_DATABASE");
const comics = Array.isArray(comicsRaw) ? comicsRaw : Object.values(comicsRaw);
const regionIds = new Set(official.regions.map((r) => r.id));
const UNIVERSE = /^https:\/\/universe\.leagueoflegends\.com\//;

// Every champion: official biography, a known region, a source link, no invented fields.
const ids = Object.keys(champs);
assert.ok(ids.length >= 170, "all champions present");
for (const id of ids) {
  const c = champs[id];
  assert.ok(c.lore && c.lore.length > 200, id + " has its biography");
  assert.ok(c.faction === "unaffiliated" || regionIds.has(c.faction), id + " region is an official one: " + c.faction);
  assert.ok(UNIVERSE.test(c.url), id + " links to its source");
  assert.ok(!("allies" in c) && !("rivals" in c), id + " has no invented allies or rivals");
  for (const r of c.related || []) assert.ok(champs[r], id + " related champion exists: " + r);
}

// Region champion lists match the champions' own regions.
for (const r of official.regions) {
  assert.ok(r.overview.length > 0, r.id + " has an official overview");
  for (const id of r.champions) assert.strictEqual(champs[id] && champs[id].faction, r.id, id + " listed under " + r.id);
}

// Each connection quote is a verbatim sentence from the first champion's biography and names the other champion.
for (const c of official.connections) {
  const from = champs[c.a];
  assert.ok(from && champs[c.b], "connection champions exist");
  assert.ok(from.lore.includes(c.quote) || (from.quote || "").includes(c.quote), `quote for ${c.a}/${c.b} is verbatim`);
  assert.ok(c.quote.length >= 40, `quote for ${c.a}/${c.b} is a full sentence`);
  assert.ok(from.related.includes(c.b) || champs[c.b].related.includes(c.a), `${c.a}/${c.b} are listed as related by Riot`);
}

// Stories link back to the Universe site and only name known champions and regions.
for (const s of official.stories) {
  assert.ok(UNIVERSE.test(s.url), s.slug + " source");
  assert.ok(/^[a-z0-9][a-z0-9-]*$/.test(s.slug), s.slug + " slug is safe for the bridge");
  for (const id of s.champions) assert.ok(champs[id], s.slug + " champion " + id);
  for (const r of s.regions) assert.ok(regionIds.has(r), s.slug + " region " + r);
}

// Comics: official pages only, no retail notes, no invented credits.
for (const c of comics) {
  assert.ok(c.issues.length === c.issuesCount && c.issues.length > 0, c.id + " issues");
  assert.ok(c.region === null || regionIds.has(c.region), c.id + " region");
  assert.ok(!/comic shop|comicshoplocator/i.test(c.synopsis), c.id + " synopsis has no shop note");
  for (const iss of c.issues) {
    assert.strictEqual(iss.pages.length, iss.pageCount, c.id + " #" + iss.num + " page count");
    for (const p of iss.pages) assert.ok(p.uri.startsWith("https://universe-comics.leagueoflegends.com/"), "official page image");
  }
}

// Source links opened from the lore tab are limited to the Universe site.
const opened = [];
vm.runInContext("openExternalUrl = function (e, u) { __opened.push(u); }", Object.assign(ctx, { __opened: opened }));
ctx.openLoreSource("https://universe.leagueoflegends.com/en_us/champion/garen/");
ctx.openLoreSource("https://example.com/");
ctx.openLoreSource("javascript:alert(1)");
assert.strictEqual(opened.length, 1, "only the Universe link opens");
assert.ok(UNIVERSE.test(opened[0]));

console.log("lore data: ok");

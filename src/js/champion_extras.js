// ============================================================================
// League of Customs - Partners and professional games of a champion
// Shown on the champion's page in the Wiki and under the build in Current Lobby.
// Partners are OP.GG's numbers; professional games come from Leaguepedia (CC BY-SA).
// ============================================================================

const SYNERGY_MIN_GAMES = 100;
const SYNERGY_LANES = { top: ["jungle"], jungle: ["mid", "support"], mid: ["jungle"], adc: ["support"], support: ["adc"] };
const EXTRAS = {}; // "synergy AHRI mid jungle" or "pro Ahri" -> { status: "loading" | "ready" | "failed", list, at, stale }
const EXTRAS_RETRY = 60000;

function requestExtra(key, message) {
  const e = EXTRAS[key];
  if (e && (e.status !== "failed" || Date.now() - e.askedAt < EXTRAS_RETRY)) return e;
  if (!(window.chrome && window.chrome.webview)) return null;
  window.chrome.webview.postMessage(message);
  return (EXTRAS[key] = { status: "loading", askedAt: Date.now() });
}

function handleChampionExtra(data) {
  const pro = data.buildType === "pro-games";
  const key = pro ? `pro ${data.key}` : `synergy ${data.champion} ${data.lane} ${data.partner}`;
  let list = null, all = [];
  try {
    if (data.ok) list = pro ? parseProGames(data.text) : topPartners((all = parseSynergies(data.text)));
  } catch (e) {
    console.warn("Champion extras:", e);
  }
  EXTRAS[key] = { status: list ? "ready" : "failed", list: list || [], all, at: Number(data.at) || 0, stale: !!data.stale, askedAt: Date.now() };
  document.querySelectorAll("[data-champion-extras]").forEach((el) => (el.innerHTML = championExtrasHtml(el.dataset.championExtras, el.dataset.lane)));
  if (!pro && typeof pushOverlayModel === "function") pushOverlayModel();
}

// ---------------------------------------------------------------------------
// Partners
// ---------------------------------------------------------------------------
// OP.GG gives the ten most common champions of the partner lane.
function parseSynergies(text) {
  const rows = ((parseOpggToolText(text) || {}).data || {}).synergies || [];
  return rows
    .filter((r) => r.synergy_champion_id > 0 && r.play >= SYNERGY_MIN_GAMES && lolChampionById(r.synergy_champion_id))
    .map((r) => ({ id: r.synergy_champion_id, games: r.play, rate: (r.win / r.play) * 100, low: safeRate(r.win, r.play) }));
}

const topPartners = (rows) => rows.filter((r) => r.rate > 50).sort((a, b) => b.low - a.low).slice(0, 6);

function requestPartners(champ, lane, partner) {
  const key = opggChampionKey(champ);
  return requestExtra(`synergy ${key} ${lane} ${partner}`, "get-synergies:" + JSON.stringify({ champion: key, lane, partner, patch: LOL_DATA.version || "" }));
}

function synergiesHtml(champ, lane) {
  return (SYNERGY_LANES[lane] || []).map((partner) => {
    const e = requestPartners(champ, lane, partner);
    if (!e || (e.status === "ready" && !e.list.length)) return "";
    const body = e.status === "loading" ? `<span class="cx-note">Loading...</span>`
      : e.status === "failed" ? `<span class="cx-note">OP.GG does not answer right now.</span>`
      : e.list.map((c) => `
        <span class="cx-mate" title="${escapeHtml(champ.name)} with ${escapeHtml(lolChampionName(c.id))}: ${c.rate.toFixed(1)}% of ${c.games.toLocaleString("en-US")} games won">
          <img src="${lolChampionIconUrl(c.id)}" alt="${escapeHtml(lolChampionName(c.id))}" width="38" height="38"><b>${c.rate.toFixed(0)}%</b><small>${c.games.toLocaleString("en-US")} games</small></span>`).join("");
    return `<div class="cx-line"><span class="cx-lane">${POSITION_LABELS[partner]}</span>${body}</div>`;
  }).join("");
}

// ---------------------------------------------------------------------------
// Professional games
// ---------------------------------------------------------------------------
const plainName = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const withoutNote = (s) => String(s || "").replace(/\s*\([^)]*\)\s*$/, ""); // "Viper (Park Do-hyeon)"

// Leaguepedia writes names, the app's pictures go by number.
function lolByName(kind, name) {
  const want = plainName(name);
  const lists = {
    rune: () => (LOL_DATA.runes || []).flatMap((t) => [...(t.keystones || []), ...(t.slots || []).flat()]),
    spell: () => LOL_DATA.spells || [],
    // The full list has components too. Special modes repeat an item under a higher number.
    item: () => [...(LOL_DATA.items || []), ...(LOL_DATA.boots || []), ...Object.entries(WIKI_STATE.allItems || {}).map(([id, i]) => ({ id: Number(id), name: i.name })).sort((a, b) => a.id - b.id)],
  };
  return want ? lists[kind]().find((x) => plainName(x.name) === want) || null : null;
}

function parseProGames(text) {
  const rows = (JSON.parse(text).cargoquery || []).map((r) => r.title);
  return rows.map((r) => ({
    player: withoutNote(r.player), team: withoutNote(r.team), versus: withoutNote(r.versus), win: r.win === "Yes",
    kda: `${r.k} / ${r.d} / ${r.a}`, date: Date.parse(String(r.date).replace(" ", "T") + "Z"), event: r.event || "", patch: r.patch || "", role: r.role || "",
    runes: String(r.runes || "").split(","), tree: r.tree || "", spells: String(r.spells || "").split(","),
    // What was left at the end: wards and potions are not part of a build.
    items: String(r.items || "").split(";").filter((n) => n && !/ward|potion|elixir|biscuit/i.test(n)),
  }));
}

function proGamesHtml(champ) {
  const e = requestExtra(`pro ${champ.id}`, "get-pro-games:" + JSON.stringify({ name: champ.name, key: champ.id }));
  if (!e) return "";
  if (e.status === "loading") return `<span class="cx-note">Loading...</span>`;
  if (e.status === "failed") return `<span class="cx-note">Leaguepedia does not answer right now.</span>`;
  if (!e.list.length) return `<span class="cx-note">Nobody played ${escapeHtml(champ.name)} in the top leagues within a year.</span>`;
  const icon = (kind, name, url) => {
    const x = lolByName(kind, name);
    return x ? `<img src="${url(x)}" alt="${escapeHtml(x.name)}" title="${escapeHtml(x.name)}"${kind === "item" ? ` data-item-tip="${x.id}"` : ""} width="28" height="28" loading="lazy">` : "";
  };
  return e.list.map((g) => `
    <div class="cx-pro ${g.win ? "win" : "loss"}">
      <span class="cx-who"><b>${escapeHtml(g.player)}</b><small>${escapeHtml(g.team)} against ${escapeHtml(g.versus)}</small></span>
      <span class="cx-score"><b>${g.kda}</b><small>${g.win ? "Won" : "Lost"}, ${escapeHtml(g.role)}</small></span>
      <span class="cx-icons">${icon("rune", g.runes[0], lolRuneIconUrl)}${g.spells.map((n) => icon("spell", n, (x) => lolSpellIconUrl(x.key || x.id))).join("")}</span>
      <span class="cx-icons cx-items">${g.items.map((n) => icon("item", n, (x) => lolItemIconUrl(x.id))).join("") || `<small class="cx-note">Items not recorded</small>`}</span>
      <span class="cx-when"><b>${escapeHtml(g.event)}</b><small>${isNaN(g.date) ? "" : new Date(g.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}, patch ${escapeHtml(g.patch)}</small></span>
    </div>`).join("");
}

// ---------------------------------------------------------------------------
// slug: Data Dragon id. lane: "" on the champion's page, which takes its usual one.
function championExtrasHtml(slug, lane) {
  const champ = (LOL_DATA.champions || []).find((c) => c.id === slug);
  if (!champ) return "";
  const on = lane === "aram" ? "" : lane || lcuToOpggPosition("", champ);
  const mates = on ? synergiesHtml(champ, on) : "";
  const pro = proGamesHtml(champ);
  return `
    ${mates ? `<div class="cx-part"><h4>Plays well with <small>${POSITION_LABELS[on]}, win rate together, OP.GG</small></h4>${mates}</div>` : ""}
    ${pro ? `<div class="cx-part"><h4>Professional games <small>Latest in the top leagues, from <a href="https://lol.fandom.com" onclick="openExternalUrl(event, this.href)">Leaguepedia</a> (CC BY-SA)</small></h4>${pro}</div>` : ""}`;
}

const championExtrasBox = (slug, lane) => `<div class="cx-box" data-champion-extras="${slug}" data-lane="${lane || ""}">${championExtrasHtml(slug, lane)}</div>`;

// In Current Lobby the teams come first: the same box, folded, and asked for when it is opened.
let championExtrasOpen = false;
function championExtrasFold(slug, lane) {
  return `<details class="cx-fold" ${championExtrasOpen ? "open" : ""} ontoggle="toggleChampionExtras(this, '${slug}', '${lane || ""}')">
    <summary>${lane === "aram" ? "Professional games" : "Partners and professional games"}</summary>${championExtrasOpen ? championExtrasBox(slug, lane) : ""}</details>`;
}
function toggleChampionExtras(el, slug, lane) {
  championExtrasOpen = el.open;
  if (el.open && !el.querySelector(".cx-box")) el.insertAdjacentHTML("beforeend", championExtrasBox(slug, lane));
}

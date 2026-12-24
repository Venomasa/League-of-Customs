// ============================================================================
// League of Customs - Builder: the window with a champion's popular builds. Items, boots and runes are chosen
// one by one, as OP.GG counts them, then put in build 1 or build 2.
// ============================================================================

const BUILDER_ASK_FROM = 900000; // champion select counts its own requests from 1
const BUILDER_OPGG_LANES = { top: "top", mid: "mid", bot: "adc" };
// OP.GG has more than one build only on its pages about an opponent. The host starts at one of these and finds the common ones there.
const POPULAR_FIRST = { top: ["AATROX", "JAX"], jungle: ["LEE_SIN", "VI"], mid: ["AHRI", "SYNDRA"], adc: ["JINX", "CAITLYN"], support: ["THRESH", "NAUTILUS"] };
const POPULAR = { open: false, lane: "", askId: 0, loading: false, error: "", list: null, build: 0, boots: 0, runes: 0, from: null };

function lolChampionBySlug(slug) {
  return (LOL_DATA.champions || []).find((c) => c.id === slug) || builderChamp();
}

function askPopularBuild() {
  const champ = lolChampionBySlug(BUILDER.champ);
  if (!champ || champ.any) return;
  POPULAR.open = true;
  POPULAR.from = document.activeElement;
  askPopularLane(BUILDER_OPGG_LANES[BUILDER.role] || lcuToOpggPosition("", champ));
  const box = document.getElementById("popularCard");
  if (box) box.focus();
}

function closePopularBuilds() {
  if (!POPULAR.open) return;
  Object.assign(POPULAR, { open: false, loading: false, askId: POPULAR.askId + 1 });
  renderPopularBuilds();
  const back = document.getElementById("builderPopular") || POPULAR.from; // the page may have been drawn again
  if (back && back.focus) back.focus();
}

function askPopularLane(lane) {
  const key = opggChampionKey(lolChampionBySlug(BUILDER.champ));
  Object.assign(POPULAR, { lane, askId: POPULAR.askId + 1, loading: true, error: "", list: null, build: 0, boots: 0, runes: 0 });
  postPopular("get-popular-builds:", { champion: key, position: lane, opponent: POPULAR_FIRST[lane].find((x) => x !== key) });
  renderPopularBuilds();
}

function postPopular(message, req) {
  try {
    window.chrome.webview.postMessage(message + JSON.stringify({ requestId: BUILDER_ASK_FROM + POPULAR.askId, ...req }));
  } catch (e) {
    Object.assign(POPULAR, { loading: false, error: "The builds could not be loaded." });
  }
}

// The shop's id of an item: Muramana and the quest's boots are built as Manamune and plain boots.
function builderPlainId(id) {
  const { boots, full } = builderLinks();
  return Object.keys(full).find((k) => full[k].id === String(id)) || Object.keys(boots).find((k) => boots[k] === String(id)) || String(id);
}

// data: { paths: [[ids in the order they were bought, games, wins]], boots, runes: [[main tree, second tree, 4 + 2 + 3 ids], ...] }
// -> { builds: [{ items, later, games, wins }], boots: [{ id, games }], runes: [{ runes, games, wins }] }, the most played first.
function popularChoices(data) {
  const paths = data.paths.map(([ids, games, wins]) => ({ ids: ids.map(builderPlainId), games, wins })).filter((p) => p.ids.length >= 3 && p.ids.every(builderItem));
  const sums = (list, keyOf, make) => {
    const all = new Map();
    list.forEach((x) => {
      const key = keyOf(x), sum = all.get(key) || all.set(key, { ...make(x), games: 0, wins: 0, best: 0 }).get(key);
      if (x.games > sum.best) Object.assign(sum, make(x), { best: x.games }); // shown as its most played form
      sum.games += x.games;
      sum.wins += x.wins;
    });
    return Array.from(all.values()).sort((a, b) => b.games - a.games);
  };
  const some = (list, n) => list.filter((x, i) => !i || (x.games >= 10 && x.games >= list[0].games * 0.02)).slice(0, n);
  const first = (p) => p.ids.slice(0, 3);
  const setOf = (p) => first(p).sort().join("-"); // the same three in another order are the same build
  const builds = some(sums(paths.filter((p) => p.ids.length === 3), setOf, (p) => ({ items: p.ids })), 8);
  builds.forEach((b) => { b.later = popularLater(b.items, paths, first); });
  const boots = some(sums(data.boots.map(([ids, games, wins]) => ({ id: builderPlainId(ids[0]), games, wins })).filter((x) => builderIsBoots(x.id)), (x) => x.id, (x) => ({ id: x.id })), 4);
  const pages = data.runes.map(([ids, games, wins]) => ({ runes: cleanBuilderRunes({ primaryTreeId: ids[0], secondaryTreeId: ids[1], primary: ids.slice(2, 6), secondary: ids.slice(6, 8), shards: ids.slice(8, 11) }), games, wins }))
    .filter((p) => !builderTrees().length || builderRunesDone(p.runes));
  const runes = some(sums(pages, (p) => `${p.runes.primary[0]}-${p.runes.secondaryTreeId}`, (p) => ({ runes: p.runes })), 6);
  return { builds, boots, runes };
}

// What was bought after these three; where few games got that far, what goes along with two of them.
function popularLater(items, paths, first) {
  const shared = (p) => first(p).filter((id) => items.includes(id)).length;
  const count = (list) => {
    const n = {};
    list.forEach((p) => p.ids.forEach((id) => { if (!items.includes(id)) n[id] = (n[id] || 0) + p.games; }));
    return Object.keys(n).sort((a, b) => n[b] - n[a]);
  };
  return Array.from(new Set([...count(paths.filter((p) => p.ids.length > 3 && shared(p) === 3)), ...count(paths.filter((p) => shared(p) === 2))])).slice(0, 12); // some cannot be owned together
}

function handlePopularBuilds(data) {
  if (!POPULAR.open || !POPULAR.loading || Number(data.requestId) !== BUILDER_ASK_FROM + POPULAR.askId) return; // closed, or another lane by now
  let list = null;
  try {
    if (data.ok) list = { ...popularChoices(data), against: data.against || [], days: data.savedDays || 0, lanes: (data.lanes || []).map(([name, games]) => ({ lane: pgRole(name), games })).filter((x) => POSITION_LABELS[x.lane]) };
  } catch (e) {}
  if (list && list.builds.length && list.runes.length) Object.assign(POPULAR, { loading: false, list });
  else postPopular("get-champion-build:", { champion: data.champion, position: data.position, mode: "ranked" }); // its one build is better than none
  renderPopularBuilds();
}

// The single build of OP.GG's champion page, when it has no lists.
function handlePopularBuild(data) {
  if (!POPULAR.open || !POPULAR.loading || Number(data.requestId) !== BUILDER_ASK_FROM + POPULAR.askId) return;
  POPULAR.loading = false;
  try {
    if (!data.ok) throw new Error(data.error || "");
    const b = buildFromOpgg(parseOpggToolText(data.text));
    const items = b.core.map(builderPlainId).filter(builderItem);
    if (!items.length) throw new Error("");
    POPULAR.list = {
      builds: [{ items, later: b.situational.map(builderPlainId).filter(builderItem), games: b.coreGames, wins: 0 }],
      boots: b.boots.slice(0, 1).map((id) => ({ id: builderPlainId(id), games: 0 })),
      runes: [{ runes: cleanBuilderRunes(b.runes), games: b.runes.games, wins: Math.round((b.runes.winRate || 0) * b.runes.games) }],
      against: [], days: data.savedDays || 0, lanes: b.lanes.map((x) => ({ lane: x.lane, games: x.games })),
    };
  } catch (e) {
    POPULAR.error = `OP.GG has no builds for ${POSITION_LABELS[POPULAR.lane]} right now.`;
  }
  renderPopularBuilds();
}

function pickPopular(kind, i) {
  POPULAR[kind] = i;
  renderPopularBuilds();
  const on = document.querySelector(`#popularCard [data-pick="${kind}:${i}"]`);
  if (on) on.focus();
}

// The chosen items in the slots: the three, the boots, then what is bought later.
function popularSlots() {
  const { list, build, boots } = POPULAR, b = list.builds[build], slots = new Array(7).fill(null);
  [...b.items, ...(list.boots[boots] ? [list.boots[boots].id] : []), ...b.later].forEach((id) => {
    const it = builderItem(id);
    if (!it || builderItemProblem(it, slots.map(builderItem))) return;
    const slot = BUILDER.role === "bot" && builderIsBoots(id) ? BUILDER_BOOT_SLOT : slots.slice(0, 6).indexOf(null);
    if (slot >= 0) slots[slot] = id;
  });
  return slots;
}

function usePopularBuild(to) {
  if (!POPULAR.list) return;
  BUILDER.builds[to] = popularSlots();
  BUILDER.runes[to] = cleanBuilderRunes(POPULAR.list.runes[POPULAR.runes].runes);
  Object.assign(BUILDER, { open: to, saving: false, note: `Build ${to + 1} is now a popular ${POSITION_LABELS[POPULAR.lane]} build from OP.GG.${builderHasBuild(1 - to) ? " Open Compare to see it next to the other one." : ""}` });
  saveBuilder();
  renderBuilder();
  closePopularBuilds();
}

// A win rate of few games says little, so it is left out.
const popularRate = (x) => `${x.games ? `<span><b>${builderNum(x.games)}</b> games</span>` : ""}${x.wins && x.games >= 100 ? `<span>${(x.wins / x.games * 100).toFixed(1)}% won</span>` : ""}`;

function renderPopularBuilds() {
  const modal = document.getElementById("popularBuildsModal");
  if (!modal) return;
  modal.style.display = POPULAR.open ? "flex" : "none";
  if (!POPULAR.open) { modal.innerHTML = ""; return; }
  const c = builderChamp(), list = POPULAR.list;
  const scroll = Array.from(modal.querySelectorAll(".bd-pop-body, .bd-pop-list")).map((x) => x.scrollTop);
  const icon = (id) => `<img src="${lolItemIconUrl(id)}" alt="${escapeHtml(builderPlain(lolItemName(id)))}" data-item-tip="${id}">`;
  const runeIcon = (id, cls = "") => { const r = builderRuneById(id); return r ? `<img class="${cls}" src="${lolRuneIconUrl(r)}" alt="${escapeHtml(r.name)}" data-rune-tip="${id}">` : ""; };
  const row = (kind, i, html, cls = "") => `<button type="button" role="radio" data-pick="${kind}:${i}" aria-checked="${POPULAR[kind] === i}" class="bd-pop-row ${cls}${POPULAR[kind] === i ? " active" : ""}" onclick="pickPopular('${kind}', ${i})">${html}</button>`;
  const lanes = (POPULAR.lanes && POPULAR.lanes.champ === BUILDER.champ ? POPULAR.lanes.list : []);
  if (list && list.lanes.length) POPULAR.lanes = { champ: BUILDER.champ, list: list.lanes };
  const shownLanes = list && list.lanes.length ? list.lanes : lanes;
  const laneIds = Array.from(new Set([...shownLanes.map((x) => x.lane), POPULAR.lane]));
  const names = (list ? list.against : []).map((id) => (LOL_DATA.champions || []).find((x) => Number(x.key) === Number(id))).filter(Boolean).map((x) => x.name);
  const slots = list ? popularSlots().filter(Boolean) : [];
  modal.innerHTML = `
    <div class="loc-modal-card bd-pop bd-root" id="popularCard" role="dialog" aria-modal="true" aria-label="Popular builds" tabindex="-1" onclick="event.stopPropagation()">
      <div class="loc-modal-header"><div class="loc-modal-title-row"><img src="${builderChampIcon(c.id)}" alt="" width="34" height="34"><span class="loc-modal-title">${escapeHtml(c.name)}: popular builds</span></div>
        <button type="button" class="loc-modal-close-btn" onclick="closePopularBuilds()" title="Close" aria-label="Close">&times;</button></div>
      <div class="bd-pop-lanes"><div class="bd-seg" role="group" aria-label="Lane">${laneIds.map((l) => `<button type="button" class="${l === POPULAR.lane ? "active" : ""}" aria-pressed="${l === POPULAR.lane}" onclick="askPopularLane('${l}')">${POSITION_LABELS[l]}</button>`).join("")}</div></div>
      <div class="bd-pop-body">${POPULAR.loading ? '<p class="bd-none" role="status">Loading the builds from OP.GG...</p>' : POPULAR.error ? `<p class="bd-none" role="status">${escapeHtml(POPULAR.error)}</p><button type="button" class="bd-btn" onclick="askPopularLane('${POPULAR.lane}')">Try again</button>` : `
        <section><h3>Items</h3><div class="bd-pop-list" role="radiogroup" aria-label="Items">${list.builds.map((b, i) => row("build", i, `<span class="bd-pop-icons">${b.items.map(icon).join("")}</span><small>${popularRate(b)}</small>`)).join("")}</div></section>
        <section><h3>Runes</h3><div class="bd-pop-list" role="radiogroup" aria-label="Runes">${list.runes.map((p, i) => row("runes", i, `<span class="bd-pop-icons is-runes">${p.runes.primary.map((id, n) => runeIcon(id, n ? "" : "is-key")).join("")}<i></i>${p.runes.secondary.map((id) => runeIcon(id)).join("")}</span><small>${popularRate(p)}</small>`)).join("")}</div>
          ${list.boots.length ? `<h3>Boots</h3><div class="bd-pop-boots" role="radiogroup" aria-label="Boots">${list.boots.map((x, i) => row("boots", i, `${icon(x.id)}<small>${x.games ? `<b>${builderNum(x.games)}</b>` : ""}</small>`, "is-boots")).join("")}</div>` : ""}</section>`}</div>
      ${list ? `<div class="bd-pop-foot"><div><span class="bd-pop-icons">${slots.map(icon).join("")}</span>
          <p>${names.length ? `Ranked games against ${names.join(", ")}: the opponents ${escapeHtml(c.name)} meets most in this lane. ` : ""}Items, boots and runes are counted apart. The later items are those usually bought with the first three.${list.days ? ` OP.GG does not answer now: saved ${list.days} day${list.days > 1 ? "s" : ""} ago.` : ""}</p></div>
        <span class="bd-actions">${[0, 1].map((i) => `<button type="button" class="bd-btn${i === BUILDER.open ? " is-main" : ""}" onclick="usePopularBuild(${i})">${builderHasBuild(i) ? "Replace" : "Put in"} build ${i + 1}</button>`).join("")}</span></div>` : ""}
    </div>`;
  modal.querySelectorAll(".bd-pop-body, .bd-pop-list").forEach((x, i) => { x.scrollTop = scroll[i] || 0; });
}

if (typeof document !== "undefined") document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePopularBuilds(); });

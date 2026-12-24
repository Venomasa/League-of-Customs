// ============================================================================
// League of Customs - More popular builds on the overlay's Build tab in champion select: the item paths and rune
// pages of the Builder's popular builds. One of each can be taken; the rest stays as in OP.GG's usual build.
// ============================================================================

const PICKS_ASK_FROM = 950000; // the Builder's window counts its requests from BUILDER_ASK_FROM
const PICK_ROWS = { items: 5, runes: 4 };
const POPULAR_PICKS = { open: false, key: "", askId: 0, loading: false, error: "", data: null, list: null, items: null, runes: null };

const popularPicksLane = () => BUILD_STATE.lane || BUILD_STATE.position;
const popularPicksKey = () => `${BUILD_STATE.champKey}|${popularPicksLane()}`;
const popularPicksOpen = () => POPULAR_PICKS.open && POPULAR_PICKS.key === popularPicksKey();
// OP.GG has these lists for the lanes of ranked games only.
const popularPicksOffered = () => BUILD_STATE.mode === "ranked" && !!BUILD_STATE.build && BUILD_STATE.variants.length > 0;

function togglePopularPicks() {
  const s = POPULAR_PICKS, key = popularPicksKey();
  if (popularPicksOpen()) return void (s.open = false);
  if (!popularPicksOffered()) return;
  s.open = true;
  if (s.key === key && (s.data || s.loading)) return;
  Object.assign(s, { key, askId: s.askId + 1, loading: true, error: "", data: null, list: null, items: null, runes: null });
  if (!Object.keys(WIKI_STATE.allItems || {}).length) initWiki();
  const champion = BUILD_STATE.champKey, position = popularPicksLane();
  try {
    window.chrome.webview.postMessage("get-popular-builds:" + JSON.stringify({ requestId: PICKS_ASK_FROM + s.askId, champion, position, opponent: POPULAR_FIRST[position].find((x) => x !== champion) }));
  } catch (e) {
    Object.assign(s, { loading: false, error: "The builds could not be loaded" });
  }
}

function handlePopularPicks(data) {
  const s = POPULAR_PICKS;
  if (!s.loading || Number(data.requestId) !== PICKS_ASK_FROM + s.askId) return;
  Object.assign(s, { loading: false, data: data.ok ? data : null, error: data.ok ? "" : "OP.GG has no more builds here right now" });
  renderBuildPanel();
}

// The lists, once the patch's items are here too; null before that.
function popularPicksList() {
  const s = POPULAR_PICKS;
  if (!s.list && s.data && Object.keys(WIKI_STATE.allItems || {}).length) {
    try {
      const { builds, runes } = popularChoices(s.data);
      s.list = { items: builds.slice(0, PICK_ROWS.items), runes: runes.slice(0, PICK_ROWS.runes) };
    } catch (e) {}
    if (!s.list || !s.list.items.length) Object.assign(s, { data: null, list: null, error: "OP.GG has no more builds here right now" });
  }
  return s.list;
}

// OP.GG's usual build with the items or runes that were taken.
function popularPickShape(items, runes) {
  const usual = BUILD_STATE.variants[0].build, build = { ...usual, picked: { items: !!items, runes: !!runes } };
  if (items) {
    const core = items.items.map(Number), later = items.later.filter((id) => !builderIsBootsId(id)).map(Number);
    Object.assign(build, { core, situational: later.filter((id) => !core.includes(id)).slice(0, 5), coreGames: items.games });
  }
  if (runes) build.runes = { ...runes.runes, winRate: runes.games ? runes.wins / runes.games : null, games: runes.games };
  const counted = items || runes;
  return Object.assign(build, { games: counted.games, winRate: counted.games ? counted.wins / counted.games : null, pickRate: null });
}

// kind: "items" or "runes". The one that is on goes off again.
function takePopularPick(kind, index) {
  const s = POPULAR_PICKS, list = popularPicksOpen() ? popularPicksList() : null;
  if (!list || !PICK_ROWS[kind] || !list[kind][index]) return;
  if (!popularPickOn()) Object.assign(s, { items: null, runes: null }); // another build was chosen since
  s[kind] = s[kind] === index ? null : index;
  if (s.items === null && s.runes === null) return chooseBuildVariant(0);
  const pick = { lane: popularPicksLane(), key: `pick ${s.items} ${s.runes}`, picked: true, build: popularPickShape(list.items[s.items], list.runes[s.runes]) };
  const at = BUILD_STATE.variants.findIndex((v) => v.picked), index2 = at >= 0 ? at : BUILD_STATE.variants.length;
  BUILD_STATE.variants[index2] = pick;
  Object.assign(BUILD_STATE, { variant: index2, own: null, build: pick.build });
  renderBuildPanel();
  maybeAutoImport(true);
}

function popularPickOn() {
  const v = BUILD_STATE.variants[BUILD_STATE.variant];
  return !BUILD_STATE.own && !!v && !!v.picked;
}

const popularPickTitle = (b) => `OP.GG: ${Number(b.games || 0).toLocaleString("en-US")} games with these ${b.picked.items ? "items" : "runes"}`;

// What the overlay draws: { label, open, note, sections: [{ title, rows: [{ icons, note, on, id }] }] }, null where there is nothing to choose.
function overlayPopularPicks() {
  if (!popularPicksOffered()) return null;
  const s = POPULAR_PICKS, out = { label: "More popular builds", open: popularPicksOpen(), note: "", sections: [] };
  if (!out.open) return out;
  const list = popularPicksList(), on = popularPickOn();
  if (!list) return Object.assign(out, { note: s.error || "Loading the builds from OP.GG..." });
  // A win rate of few games says little, so it is left out.
  const note = (x) => `${x.games.toLocaleString("en-US")} games${x.games >= 100 ? ` · ${(x.wins / x.games * 100).toFixed(1)}%` : ""}`;
  const section = (kind, title, icons) => ({ title, rows: list[kind].map((x, i) => ({ id: `${kind}:${i}`, icons: icons(x), note: note(x), on: on && s[kind] === i })) });
  const rune = (id) => lolRuneIconUrl(lolRuneById(id));
  if (overlayShows("select", "items")) out.sections.push(section("items", "Items, games and win rate", (x) => x.items.map(lolItemIconUrl)));
  if (overlayShows("select", "runes")) out.sections.push(section("runes", "Runes, games and win rate", (x) => [x.runes.primary[0], x.runes.secondaryTreeId, ...x.runes.secondary].map(rune)));
  return out;
}

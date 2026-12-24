// ============================================================================
// League of Customs - Your own builds in champion select: those saved in the Builder for this champion or for any,
// and the one you have just sent. They stand next to OP.GG's builds on the overlay and in Current Lobby.
// ============================================================================

const OWN_SENT_MS = 20 * 60000; // for this long the build you sent is the one shown and kept

// Import on lock-in leaves a champion alone that just got a build of your own. One for any champion counts for all.
function ownBuildSentFor(champId) {
  return typeof BUILDER !== "undefined" && !!BUILDER.sent && (!BUILDER.sent.champId || BUILDER.sent.champId === Number(champId)) && Date.now() - BUILDER.sent.at < OWN_SENT_MS;
}

const sameOwnBuild = (a, b) => JSON.stringify([a.items, a.runes]) === JSON.stringify([b.items, b.runes]);

// This champion's, then those for any champion. One you sent without saving it comes first.
function ownBuildsFor(champId) {
  const champ = typeof savedBuilds === "function" ? lolChampionById(champId) : null;
  if (!champ) return [];
  const list = savedBuilds().filter((b) => (b.champ === champ.id || !b.champ) && (b.items.some(Boolean) || builderRuneIds(b.runes).length)).sort((a, b) => (b.champ ? 1 : 0) - (a.champ ? 1 : 0));
  const { build, champId: sentTo } = BUILDER.sent || {};
  if (build && (!sentTo || sentTo === Number(champId))) {
    if (!list.some((b) => sameOwnBuild(b, build))) list.unshift({ ...build, id: "sent", at: 0, name: build.name || "Your build" });
  }
  // What has left the game can only be told with the item and rune lists of the patch.
  if (list.length && !Object.keys(WIKI_STATE.allItems || {}).length) initWiki();
  return list;
}

// In the order of the slots; the ADC quest's boots, which have their own slot, come second.
function ownBuildItems(b) {
  const items = b.items.slice(0, BUILDER_BOOT_SLOT).filter((id) => id && builderItemKnown(id));
  const boots = b.items[BUILDER_BOOT_SLOT];
  if (boots && builderItemKnown(boots)) items.splice(1, 0, boots);
  return items.map(Number);
}

// The same shape as buildFromOpgg(). A build of your own has no games, spells or starting items; the skills and the
// champion's matchups are those of OP.GG's usual build.
function ownBuildShape(b) {
  const usual = (BUILD_STATE.variants[0] || {}).build || {}, items = ownBuildItems(b), boots = items.filter((id) => builderIsBootsId(id));
  return {
    own: b, order: items, lanes: usual.lanes || [], good: usual.good || [], bad: usual.bad || [],
    games: 0, winRate: null, pickRate: null, runes: { ...b.runes, primary: b.runes.primary.filter(Boolean), secondary: b.runes.secondary.filter(Boolean), shards: b.runes.shards.filter(Boolean), winRate: null, games: 0 },
    spells: [], starter: [], boots: boots.slice(0, 1), core: items.filter((id) => !boots.includes(id)), situational: [], coreGames: 0,
    skillOrder: usual.skillOrder || [], skillMax: usual.skillMax || [], itemNames: {},
  };
}

// After anything that sets BUILD_STATE.build: the build of your own that is chosen stays the one in use.
function keepOwnBuild() {
  if (BUILD_STATE.own) BUILD_STATE.build = ownBuildShape(BUILD_STATE.own);
}

// The champion was picked, or a build was sent for it: that build is shown, as imported.
function showSentBuild() {
  if (!BUILD_STATE.champId || !ownBuildSentFor(BUILD_STATE.champId) || !BUILDER.sent.build) return;
  BUILD_STATE.own = ownBuildsFor(BUILD_STATE.champId).find((b) => sameOwnBuild(b, BUILDER.sent.build)) || null;
  Object.assign(BUILD_STATE, { variant: 0, importedFor: buildStateKey(), importStatus: "ok", imported: BUILDER.sent.parts });
  keepOwnBuild();
}

// The buttons: like those of buildChoices().
function ownBuildChoices() {
  const list = ownBuildsFor(BUILD_STATE.champId), own = BUILD_STATE.own;
  if (own && !list.some((b) => b.id === own.id)) list.unshift(own); // deleted meanwhile
  return list.map((b) => ({ index: `o:${b.id}`, label: b.name, title: b.champ ? "Your own build for this champion" : "Your own build for any champion", on: !!own && own.id === b.id, own: true }));
}

const ownBuildTitle = (b) => (b.name === "Your build" ? b.name : `Your build: ${b.name}`);

function ownBuildById(value) {
  return ownBuildsFor(BUILD_STATE.champId).find((b) => `o:${b.id}` === value) || null;
}

const ownBuildParts = (b) => [builderRunesDone(b.runes) && "runes", ownBuildItems(b).length && "items"].filter(Boolean);

function importOwnBuild(isAuto, replacePageId) {
  Object.assign(BUILD_STATE, { importing: true, importedFor: buildStateKey(), lastImportAuto: !!isAuto });
  if (!importBuilderBuild(BUILD_STATE.own, replacePageId, lolChampionById(BUILD_STATE.champId))) Object.assign(BUILD_STATE, { importing: false, importStatus: "fail" });
  renderBuildPanel();
}

// The client's answer to importOwnBuild().
function ownBuildImported(data, parts) {
  Object.assign(BUILD_STATE, { importing: false, imported: parts, importStatus: data.success ? "ok" : data.requiresPageSelection ? "full" : "fail" });
  // Asked for with the button: the answer is in the app's window. By itself the app never comes up in front.
  if (data.requiresPageSelection && !BUILD_STATE.lastImportAuto) {
    openRunePageSelectModal(data.pages, data.championName, (id) => importCurrentBuild(false, id));
    window.chrome.webview.postMessage("show-window");
  }
  renderBuildPanel();
}

// Saved again, or saved after it was sent: the chosen build follows.
function ownBuildSaved(b) {
  const own = BUILD_STATE.own;
  if (!own || (own.id !== b.id && !(own.id === "sent" && sameOwnBuild(own, b)))) {
    if (BUILD_STATE.champId) renderBuildPanel(); // a new choice
    return;
  }
  const imported = BUILD_STATE.importedFor === buildStateKey() && sameOwnBuild(own, b);
  BUILD_STATE.own = b;
  if (imported) BUILD_STATE.importedFor = buildStateKey();
  keepOwnBuild();
  renderBuildPanel();
}

// ============================================================================
// League of Customs - Builder: the Runes tab, saved builds, and sending a build to the League client.
// ============================================================================

const BUILDER_SAVED_KEY = "loc_builder_saved";
const noRunes = () => ({ primaryTreeId: 0, secondaryTreeId: 0, primary: [0, 0, 0, 0], secondary: [0, 0], shards: [0, 0, 0] });
const builderRunes = () => BUILDER.runes[BUILDER.open];

// Riot's trees, or the app's saved list of them, as { id, name, icon, rows: [[rune]] }; the first row is the keystones.
function builderTrees() {
  return (WIKI_STATE.runes || []).map((t) => ({
    id: t.id, name: t.name, icon: t.icon,
    rows: t.keystones ? [t.keystones, ...(t.slots || [])] : (t.slots || []).map((s) => s.runes),
  }));
}
const builderTree = (id) => builderTrees().find((t) => t.id === id);

function builderRuneById(id) {
  if (BUILDER_NUMBERS.shardTexts[id]) {
    const text = BUILDER_NUMBERS.shardTexts[id];
    return { id, name: text.replace(/\s*\(based on level\)/i, ""), text, icon: (lolRuneById(id) || {}).icon };
  }
  for (const t of builderTrees()) for (const row of t.rows) for (const r of row) if (r.id === id) return { ...r, text: builderPlain(r.longDesc) };
  return null;
}

const builderRuneIds = (r) => [...r.primary, ...r.secondary, ...r.shards].filter(Boolean);
const builderRuneList = (r) => builderRuneIds(r).map(builderRuneById).filter(Boolean);
const builderRunesDone = (r) => (builderTrees().length ? builderRuneList(r) : builderRuneIds(r)).length === 9; // all nine, and all still in the game

function cleanBuilderRunes(r) {
  const ids = (list, n) => Array.from({ length: n }, (_, i) => (Array.isArray(list) && Number.isInteger(list[i]) && list[i] > 0 ? list[i] : 0));
  if (!r || typeof r !== "object") return noRunes();
  const [[primaryTreeId], [secondaryTreeId]] = [ids([r.primaryTreeId], 1), ids([r.secondaryTreeId], 1)];
  return { primaryTreeId, secondaryTreeId, primary: ids(r.primary, 4), secondary: ids(r.secondary, 2), shards: ids(r.shards, 3) };
}

// ---------------------------------------------------------------------------
// Choosing runes
// ---------------------------------------------------------------------------
function runesChanged() {
  BUILDER.note = "";
  saveBuilder();
  renderBuilderResults();
}

function pickRuneTree(id, second) {
  const r = builderRunes();
  if (second) {
    if (r.secondaryTreeId !== id) Object.assign(r, { secondaryTreeId: id, secondary: [0, 0] });
  } else if (r.primaryTreeId !== id) {
    Object.assign(r, { primaryTreeId: id, primary: [0, 0, 0, 0] });
    if (r.secondaryTreeId === id) Object.assign(r, { secondaryTreeId: 0, secondary: [0, 0] });
  }
  runesChanged();
}

// The chosen rune again takes it out.
function pickRune(id, row) {
  const r = builderRunes();
  r.primary[row] = r.primary[row] === id ? 0 : id;
  runesChanged();
}

// Two runes of two different rows: a third one replaces the older.
function pickSecondRune(id) {
  const r = builderRunes(), t = builderTree(r.secondaryTreeId);
  const rowOf = (x) => t.rows.findIndex((row) => row.some((y) => y.id === x));
  const kept = r.secondary.filter((x) => x && x !== id && rowOf(x) !== rowOf(id));
  const next = r.secondary.includes(id) ? kept : [...kept.slice(-1), id];
  r.secondary = [next[0] || 0, next[1] || 0];
  runesChanged();
}

function pickShard(id, row) {
  const r = builderRunes();
  r.shards[row] = r.shards[row] === id ? 0 : id;
  runesChanged();
}

function clearBuilderRunes() {
  BUILDER.runes[BUILDER.open] = noRunes();
  runesChanged();
}

function setBuilderMinutes(v) {
  BUILDER.minutes = clampNumber(v, 0, 60, 30);
  saveBuilder();
  renderBuilderResults();
}

function builderRunesHtml(result) {
  const r = builderRunes(), trees = builderTrees();
  if (!trees.length) return '<p class="bd-none">Loading the runes...</p>';
  const button = (rune, on, click) => `<button type="button" class="${on ? "active" : ""}" aria-pressed="${on}" data-rune-tip="${rune.id}" aria-label="${escapeHtml(rune.name)}" onclick="${click}"><img src="${lolRuneIconUrl(rune)}" alt="" loading="lazy"></button>`;
  const treeBar = (chosen, second) => `<div class="bd-trees" role="group" aria-label="${second ? "Second tree" : "Main tree"}">${trees.filter((t) => !second || t.id !== r.primaryTreeId).map((t) =>
    `<button type="button" class="${t.id === chosen ? "active" : ""}" aria-pressed="${t.id === chosen}" title="${escapeHtml(t.name)}" aria-label="${escapeHtml(t.name)}" onclick="pickRuneTree(${t.id}, ${!!second})"><img src="${lolRuneIconUrl(t)}" alt=""></button>`).join("")}</div>`;
  const main = builderTree(r.primaryTreeId), second = builderTree(r.secondaryTreeId);
  const rows = (list, on, click) => list.map((row, i) => `<div class="bd-rune-row">${row.map((x) => button(x, on(x.id, i), click(x.id, i))).join("")}</div>`).join("");
  const shards = BUILDER_NUMBERS.shards.map((row) => row.map(builderRuneById).filter(Boolean));
  const timed = builderRuneIds(r).some((id) => builderRuneRules(id).some((x) => x.time));
  const names = (list) => [...new Set(list.map((x) => x.name))].map((n) => escapeHtml(n) + (list.filter((x) => x.name === n).length > 1 ? " (twice)" : "")).join(", ");
  const later = result.runesNotCounted.filter((x) => !BUILDER.stacks && !(builderChamp().any && builderRuneRules(x.id).every((y) => y.base)) && builderRuneRules(x.id).some((y) => y.stacks));
  const byChampion = builderChamp().any ? result.runesNotCounted.filter((x) => builderRuneRules(x.id).length && builderRuneRules(x.id).every((y) => y.base)) : [];
  const never = result.runesNotCounted.filter((x) => !later.includes(x) && !byChampion.includes(x));
  const partly = BUILDER.stacks ? [] : result.runesCounted.filter((x) => builderRuneRules(x.id).some((y) => y.stacks));
  return `<div class="bd-runes">
      <div class="bd-tree is-main"><h3>${main ? escapeHtml(main.name) : "Main tree"}</h3>${treeBar(r.primaryTreeId)}
        ${main ? rows(main.rows, (id, i) => r.primary[i] === id, (id, i) => `pickRune(${id}, ${i})`) : '<p class="bd-none">Choose a tree to see its runes.</p>'}</div>
      <div class="bd-tree"><h3>${second ? escapeHtml(second.name) : "Second tree"}</h3>${treeBar(r.secondaryTreeId, true)}
        ${second ? rows(second.rows.slice(1), (id) => r.secondary.includes(id), (id) => `pickSecondRune(${id})`) : '<p class="bd-none">Choose a tree to see its runes.</p>'}
        <div class="bd-shards">${rows(shards, (id, i) => r.shards[i] === id, (id, i) => `pickShard(${id}, ${i})`)}</div></div>
    </div>
    <div class="bd-rune-bar">
      ${timed ? `<label>Game time <select onchange="setBuilderMinutes(this.value)" aria-label="Game time">${[0, 10, 20, 30, 40, 50, 60].map((m) => `<option value="${m}" ${m === BUILDER.minutes ? "selected" : ""}>${m} min</option>`).join("")}</select></label>` : ""}
      ${builderRuneIds(r).length ? '<button type="button" class="bd-btn" onclick="clearBuilderRunes()">Clear runes</button>' : ""}
    </div>
    <div class="bd-notes">
      ${result.runesCounted.length ? `<p>In the stats: ${names(result.runesCounted)}.</p>` : ""}
      ${later.length || partly.length ? `<p>Turn on "Full stacks" to count ${names(later.concat(partly))}${partly.length && !later.length ? " in full" : ""}.</p>` : ""}
      ${byChampion.length ? `<p>Counted once there is a champion: ${names(byChampion)}.</p>` : ""}
      ${never.length ? `<p>Not in the stats, because they do damage, heal, or work only for a moment: ${names(never)}.</p>` : ""}
    </div>`;
}

// ---------------------------------------------------------------------------
// Saved builds: kept on this computer until they are deleted.
// ---------------------------------------------------------------------------
function savedBuilds() {
  let list = null;
  try { list = JSON.parse(localStorage.getItem(BUILDER_SAVED_KEY) || "[]"); } catch (e) {}
  return (Array.isArray(list) ? list : []).filter((b) => b && b.id && (b.champ === "" || isChampionId(b.champ))).map((b) => ({ ...builderRecord(b), id: String(b.id).replace(/\W/g, ""), at: Number(b.at) || 0 }));
}

const builderItemIds = (b) => Array.from({ length: 7 }, (_, i) => (Array.isArray(b) && /^\d{4}$/.test(b[i]) ? String(b[i]) : null));
const builderRecord = (b) => ({
  name: String(b.name || "").slice(0, 40), champ: b.champ, role: BUILDER_ROLES[b.role] ? b.role : "none", level: clampNumber(b.level, 1, 20, 18), stacks: !!b.stacks,
  minutes: clampNumber(b.minutes, 0, 60, 30), items: builderItemIds(b.items), runes: cleanBuilderRunes(b.runes),
});

function currentBuilderBuild(name) {
  return builderRecord({ ...BUILDER, name, items: BUILDER.builds[BUILDER.open], runes: builderRunes() });
}

function openBuilderSave(on) {
  BUILDER.saving = on;
  BUILDER.note = "";
  if (on && !BUILDER.saveName) {
    const taken = savedBuilds().filter((b) => b.champ === BUILDER.champ).map((b) => b.name);
    const role = BUILDER.role === "none" ? "" : ` ${BUILDER_ROLES[BUILDER.role].label}`;
    for (let n = 1; !BUILDER.saveName || taken.includes(BUILDER.saveName); n++) BUILDER.saveName = `${builderChamp().name}${role} ${n}`;
  }
  renderBuilderResults();
  const box = document.getElementById("builderSaveName");
  if (on && box) { box.focus(); box.select(); }
}

function saveBuilderBuild() {
  const name = BUILDER.saveName.trim().replace(/\s+/g, " ").slice(0, 40);
  if (!name) { BUILDER.note = "Write a name for the build."; return renderBuilderResults(); }
  const list = savedBuilds(), same = list.findIndex((b) => b.champ === BUILDER.champ && b.name.toLowerCase() === name.toLowerCase());
  const build = { ...currentBuilderBuild(name), id: same >= 0 ? list[same].id : Date.now().toString(36), at: Date.now() };
  if (same >= 0) list.splice(same, 1);
  if (!safeLocalStorageSet(BUILDER_SAVED_KEY, JSON.stringify([build, ...list]))) BUILDER.note = "The build could not be saved: the app's storage is full.";
  else Object.assign(BUILDER, { saving: false, saveName: name, note: `${same >= 0 ? "Updated" : "Saved"} "${name}". It is in the Saved tab.` });
  ownBuildSaved(savedBuilds().find((b) => b.id === build.id) || build);
  renderBuilderResults();
}

function deleteSavedBuild(id) {
  const b = savedBuilds().find((x) => x.id === id);
  if (!b || !confirm(`Delete the saved build "${b.name}"?`)) return;
  safeLocalStorageSet(BUILDER_SAVED_KEY, JSON.stringify(savedBuilds().filter((x) => x.id !== id)));
  if (BUILDER.saveName === b.name) BUILDER.saveName = "";
  refreshBuilder();
}

// Puts a saved build in the open one of the two. keep: for the champion that is open now, whoever it was saved for.
function openSavedBuild(id, keep) {
  const b = savedBuilds().find((x) => x.id === id);
  if (!b) return;
  if (b.role !== BUILDER.role) setBuilderRole(b.role);
  const gone = b.items.filter((x) => x && !builderItem(x));
  BUILDER.builds[BUILDER.open] = b.items.map((x) => (gone.includes(x) ? null : x));
  const known = (x) => (x && builderRuneById(x) ? x : 0), r = b.runes, goneRunes = builderTrees().length ? builderRuneIds(r).filter((x) => !known(x)).length : 0;
  BUILDER.runes[BUILDER.open] = goneRunes ? { ...r, primary: r.primary.map(known), secondary: r.secondary.map(known), shards: r.shards.map(known) } : r;
  const level = BUILDER.level;
  pickBuilderChampion(keep ? BUILDER.champ : b.champ);
  Object.assign(BUILDER, { level: keep ? level : b.level, stacks: b.stacks, minutes: b.minutes, saving: false, saveName: b.name, note: gone.length + goneRunes ? `${[gone.length && `${gone.length} item${gone.length > 1 ? "s" : ""}`, goneRunes && `${goneRunes} rune${goneRunes > 1 ? "s" : ""}`].filter(Boolean).join(" and ")} of this build left the game since you saved it.` : "" });
  saveBuilder();
  renderBuilder();
}

function savedBuildsHtml() {
  const list = savedBuilds(), here = BUILDER.picking ? null : builderChamp();
  return list.map((b) => {
    const c = !b.champ ? ANY_CHAMPION : (WIKI_STATE.championsMap || {})[b.champ] || { name: b.champ }, key = b.runes.primary[0] && builderRuneById(b.runes.primary[0]);
    const facts = [c.name, `level ${b.level}`, b.role === "none" ? "" : `${BUILDER_ROLES[b.role].label} quest`].filter(Boolean).join(", ");
    return `<article class="bd-saved">
      <img class="bd-saved-champ" src="${builderChampIcon(b.champ)}" alt="" width="44" height="44">
      <div><b>${escapeHtml(b.name)}</b><small>${escapeHtml(facts)}</small>
        <span class="bd-saved-items">${key ? `<img src="${lolRuneIconUrl(key)}" alt="${escapeHtml(key.name)}" data-rune-tip="${key.id}">` : ""}${b.items.filter(Boolean).map((id) => `<img src="${lolItemIconUrl(id)}" alt="${escapeHtml(builderPlain(lolItemName(id)))}" data-item-tip="${id}">`).join("")}</span></div>
      <span class="bd-actions"><button type="button" class="bd-btn" onclick="openSavedBuild('${b.id}')">Open</button>${here && !here.any && here.id !== b.champ ? `<button type="button" class="bd-btn" onclick="openSavedBuild('${b.id}', true)" title="Put these items and runes on ${escapeHtml(here.name)}">Use on ${escapeHtml(here.name)}</button>` : ""}<button type="button" class="bd-btn" onclick="importSavedBuild('${b.id}')" ${BUILDER.importing ? "disabled" : ""}>Import to League</button><button type="button" class="bd-btn is-quiet" onclick="deleteSavedBuild('${b.id}')">Delete</button></span>
    </article>`;
  }).join("") || '<p class="bd-none">Nothing saved yet. Build something and press Save.</p>';
}

// ---------------------------------------------------------------------------
// Sending a build to the League client: its rune page and an item set. Nothing is picked or locked in.
// ---------------------------------------------------------------------------
function importSavedBuild(id) {
  importBuilderBuild(savedBuilds().find((x) => x.id === id));
}

const builderBuildChampion = (b) => (b.champ ? lolChampionBySlug(b.champ) : { name: b.name || ANY_CHAMPION.name, key: 0 });

// pickedFor: the champion in champion select, when it is sent from there. True once it is on its way.
function importBuilderBuild(b, replacePageId = 0, pickedFor = null) {
  if (!b || BUILDER.importing) return false;
  const champ = pickedFor || builderBuildChampion(b), withRunes = builderRunesDone(b.runes);
  const items = b.items.filter((id) => id && builderItemKnown(id)), boots = items.filter(builderIsBootsId);
  if (!items.length && !withRunes) {
    showToast(builderRuneIds(b.runes).length ? "Some runes are missing: choose all of them and the three stat shards." : "This build is empty.");
    return false;
  }
  const payload = {
    championName: b.champ || !b.name ? champ.name : b.name, championId: Number(champ.key) || 0,
    primaryTreeId: b.runes.primaryTreeId, secondaryTreeId: b.runes.secondaryTreeId, selectedPerkIds: withRunes ? builderRuneIds(b.runes) : [],
    spell1Id: 0, spell2Id: 0, starterId: 0, bootsId: Number(boots[0]) || 0, coreItemIds: items.map(Number),
    itemBlocks: [{ type: "Build", items: items.filter((id) => !boots.includes(id)).map(Number) }, { type: "Boots", items: boots.map(Number) }].filter((x) => x.items.length),
    setTitle: `LoC: ${b.name || champ.name}`, skipHover: true, replacePageId,
  };
  Object.assign(BUILDER, { importing: b, importingFor: pickedFor });
  try {
    window.chrome.webview.postMessage("import-builder:" + JSON.stringify(payload));
  } catch (e) {
    BUILDER.importing = null;
    showToast("Only available in the desktop app");
  }
  refreshBuilder();
  return !!BUILDER.importing;
}

function handleBuilderImport(data) {
  const b = BUILDER.importing, pickedFor = BUILDER.importingFor;
  Object.assign(BUILDER, { importing: null, importingFor: null });
  refreshBuilder();
  if (!b) return;
  const parts = [data.runesInjected && "runes", data.itemSetInjected && "items"].filter(Boolean);
  if (data.success) {
    const champ = pickedFor || builderBuildChampion(b), sent = parts.join(" and ");
    BUILDER.sent = { champId: Number(champ.key), at: Date.now(), build: b, parts };
    if (!pickedFor && window._lcuPhase === "ChampSelect" && ownBuildSentFor(BUILD_STATE.champId)) { showSentBuild(); renderBuildPanel(); }
    const half = !builderRunesDone(b.runes) && builderRuneIds(b.runes).length ? ". The runes are not complete, so they were left out" : data.runesInjected && b.items.some(Boolean) && !data.itemSetInjected ? ". The items could not be sent" : "";
    showToast(`${b.name || champ.name}: ${sent} imported${half}`);
  } else if (pickedFor && data.requiresPageSelection) {} // ownBuildImported() asks
  else if (data.requiresPageSelection) openRunePageSelectModal(data.pages, data.championName, (id) => importBuilderBuild(b, id));
  else showToast(data.error || data.message || "Import failed");
  if (pickedFor) ownBuildImported(data, parts);
}

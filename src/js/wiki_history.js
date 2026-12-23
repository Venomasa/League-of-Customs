// ============================================================================
// League of Customs - Patch history of a champion or an item
// What every patch changed, from the official wiki (MainForm.LiveWiki.cs downloads and trims the page).
// It stands in the champion page and under the item card. Nothing here judges a change as a buff or a
// nerf: the wiki does not say it, and the words "increased" and "reduced" do not tell it.
// ============================================================================

const ITEM_HISTORY_MARK = "<!--history-->"; // the host puts it between an item's box and its history
const PATCH_HISTORY_VIEW = {}; // "history:Ahri" -> { all, looks, name }: what the user opened there

function patchHistoryView(kind, id) {
  const key = kind + ":" + id;
  return PATCH_HISTORY_VIEW[key] || (PATCH_HISTORY_VIEW[key] = { all: false, looks: false, name: "" });
}

// ---------------------------------------------------------------- reading

// "V25.24 - December 17th Hotfix" -> { patch: "25.24", note: "December 17th Hotfix" }; "May 15, 2009 Patch" has no number.
function readPatchTitle(text) {
  const title = String(text || "").replace(/\s+/g, " ").trim();
  const m = /^V(\d+(?:\.\w+)+)\s*[-\u2013\u2014]?\s*(.*)$/.exec(title);
  if (!m) return { patch: "", note: title.replace(/ Patch$/, "") };
  const note = m[2].replace(/^\((.*)\)$/, "$1").replace(/\.$/, "");
  // Riot wrote 25.05 in 2025 and writes 26.5 since 2026, the wiki always two digits.
  const two = /^(\d+)\.0(\d)$/.exec(m[1]);
  return { patch: two && Number(two[1]) >= 26 ? `${two[1]}.${two[2]}` : m[1], note };
}

// One line and the lines under it. looks = it is about a skin, not about how the champion plays.
function readPatchChange(li) {
  const under = [];
  let html = "", looks = false;
  li.childNodes.forEach((n) => {
    if (n.nodeType === 3) html += escapeHtml(n.nodeValue);
    else if (n.nodeType !== 1) return;
    else if (n.tagName === "UL") under.push(...readPatchChanges(n));
    else if (n.tagName === "S") looks = true;
    else html += n.tagName === "EM" ? `<em>${escapeHtml(n.textContent)}</em>` : escapeHtml(n.textContent);
  });
  html = html.replace(/\s+/g, " ").trim();
  return { html, looks, under };
}

function readPatchChanges(ul) {
  return Array.from(ul.children).filter((n) => n.tagName === "LI").map(readPatchChange).filter((c) => c.html || c.under.length);
}

// [{ patch, note, version, changes }] as the wiki orders them, newest first.
// version = the heading over it when the champion was remade ("Current version", "First rework").
function readPatchHistory(body) {
  const out = [];
  let version = "";
  body.querySelectorAll("h2, dt, dl + ul, ul + ul").forEach((n) => {
    if (n.closest("li")) return;
    if (n.tagName === "H2") version = n.textContent.trim();
    else if (n.tagName === "DT") out.push(Object.assign(readPatchTitle(n.textContent), { version, changes: [] }));
    else if (out.length) out[out.length - 1].changes.push(...readPatchChanges(n));
  });
  return out.filter((p) => p.changes.length);
}

// ---------------------------------------------------------------- drawing

// The new value stands out: "reduced to <b>9 / 8 / 7</b> from 10 / 9 / 8".
function patchChangeText(html) {
  return html.replace(/\b(increased|decreased|reduced|changed|adjusted|raised|lowered) to (.+?) from /gi, "$1 to <b>$2</b> from ");
}

// The champion's ability with this name today, for its icon.
function patchAbility(champId, name) {
  const c = WIKI_STATE.champDetailCache[champId];
  if (!c) return null;
  const base = `https://ddragon.leagueoflegends.com/cdn/${WIKI_STATE.patch}/img/`;
  if (c.passive && c.passive.image && escapeHtml(c.passive.name) === name) return { key: "P", img: base + "passive/" + c.passive.image.full };
  const i = (c.spells || []).findIndex((s) => escapeHtml(s.name) === name);
  return i < 0 || !c.spells[i].image ? null : { key: "QWER"[i] || "", img: base + "spell/" + c.spells[i].image.full };
}

function patchChangeHtml(change, champId) {
  if (!change.under.length) return `<li>${patchChangeText(change.html)}</li>`;
  const list = `<ul>${change.under.map((u) => patchChangeHtml(u, "")).join("")}</ul>`;
  if (/[.:]$/.test(change.html)) return `<li>${patchChangeText(change.html)}${list}</li>`;
  const ability = champId ? patchAbility(champId, change.html) : null;
  const icon = ability ? `<img src="${ability.img}" alt="" width="20" height="20" loading="lazy" onerror="this.remove()">` : "";
  return `<li class="ph-group"><span class="ph-what">${icon}${change.html}${ability && ability.key ? ` <kbd>${ability.key}</kbd>` : ""}</span>${list}</li>`;
}

function patchNumbers(patch) {
  const m = /^(\d+)\.(\d+)[a-z]?$/.exec(patch || "");
  return m ? [Number(m[1]), Number(m[2])] : null;
}

function comparePatches(a, b) {
  const x = patchNumbers(a), y = patchNumbers(b);
  return x && y ? x[0] - y[0] || x[1] - y[1] : null;
}

// Riot's own notes of that patch, when the Patch Notes page lists them.
function patchNotesOf(patch) {
  if (!patch || typeof _patchesList === "undefined") return null;
  return _patchesList.find((p) => p.patch === patch || comparePatches(p.patch, patch) === 0) || null;
}

function openPatchNotesOf(patch) {
  const notes = patchNotesOf(patch);
  if (!notes) return;
  closeChampionWikiModal();
  switchAppTab("patches");
  selectPatch(notes.url);
}

function patchEntryHtml(p, champId) {
  const live = comparePatches(p.patch, toOfficialLeaguePatch(WIKI_STATE.patch));
  const notes = patchNotesOf(p.patch);
  const label = p.patch ? "Patch " + escapeHtml(p.patch) : escapeHtml(p.note);
  const tag = live === 0 ? `<span class="ph-tag">Live now</span>` : live > 0 ? `<span class="ph-tag is-next">Not live yet</span>` : "";
  const date = notes && notes.date ? formatPatchDate(notes.date) : "";
  return `
    <div class="ph-entry">
      <div class="ph-patch">
        ${notes ? `<button type="button" onclick="openPatchNotesOf('${escapeHtml(p.patch)}')" title="Open Riot's notes of this patch">${label}</button>` : `<b>${label}</b>`}
        ${tag}
        ${p.patch && p.note ? `<small>${escapeHtml(p.note)}</small>` : ""}
        ${date ? `<small>${escapeHtml(date)}</small>` : ""}
      </div>
      <ul class="ph-changes">${p.changes.map((c) => patchChangeHtml(c, champId)).join("")}</ul>
    </div>`;
}

function patchHistoryHtml(kind, id) {
  const e = liveWikiEntry(kind, id);
  if (!e || e.status === "loading") return `<div class="wiki-source-note">Loading patch history...</div>`;
  if (!e.history) {
    return `<div class="wiki-source-note is-old">The patch history could not be loaded. <button type="button" class="ph-link" onclick="retryPatchHistory('${kind}','${id}')">Try again</button></div>`;
  }
  const view = patchHistoryView(kind, id);
  const lookCount = e.history.filter((p) => p.changes.some((c) => c.looks)).length;
  const shown = view.looks ? e.history : e.history.map((p) => Object.assign({}, p, { changes: p.changes.filter((c) => !c.looks) })).filter((p) => p.changes.length);
  const first = kind === "item" ? 3 : 5;
  const entries = view.all ? shown : shown.slice(0, first);
  const last = shown.find((p) => p.patch && !(comparePatches(p.patch, toOfficialLeaguePatch(WIKI_STATE.patch)) > 0));
  const url = "https://wiki.leagueoflegends.com/en-us/" + encodeURIComponent(wikiPageName(view.name).replace(/ /g, "_")).replace(/'/g, "%27") + (kind === "item" ? "#Patch_History" : "/Patch_history");
  const old = e.patch && e.patch !== WIKI_STATE.patch ? `, saved on patch ${escapeHtml(toOfficialLeaguePatch(e.patch))}` : "";
  let version = entries.length ? entries[0].version : "";
  const rows = entries.map((p) => {
    const split = p.version !== version ? `<div class="ph-version">${escapeHtml(p.version)}</div>` : "";
    version = p.version;
    return split + patchEntryHtml(p, kind === "history" ? id : "");
  });
  return `
    <div class="ph-head">
      <span>${last ? `Last changed in patch <b>${escapeHtml(last.patch)}</b>, ${shown.length} ${shown.length === 1 ? "update" : "updates"} so far` : shown.length ? `${shown.length} updates` : "The wiki lists no changes."}</span>
      ${lookCount ? `<label><input type="checkbox" ${view.looks ? "checked" : ""} onchange="setPatchHistoryView('${kind}','${id}',{looks:this.checked})"> Skin changes</label>` : ""}
    </div>
    ${rows.join("")}
    ${shown.length > first ? `<button type="button" class="ph-more" onclick="setPatchHistoryView('${kind}','${id}',{all:${!view.all}})">${view.all ? "Show fewer" : `Show older (${shown.length - first})`}</button>` : ""}
    <div class="wiki-source-note ph-source">From the <a href="${url}" onclick="openExternalUrl(event, this.href)">League of Legends Wiki</a> (CC BY-SA)${old}</div>`;
}

function patchHistoryBoxHtml(kind, id, name) {
  patchHistoryView(kind, id).name = name;
  const title = kind === "item" ? `<div class="lolshop-builds-into-label">PATCH HISTORY</div>` : "";
  return `<div class="ph-box${kind === "item" ? " is-narrow" : ""}">${title}<div data-patch-history="${kind}:${id}">${patchHistoryHtml(kind, id)}</div></div>`;
}

function refreshPatchHistory(kind, id) {
  document.querySelectorAll(`[data-patch-history="${kind}:${id}"]`).forEach((box) => { box.innerHTML = patchHistoryHtml(kind, id); });
}

function setPatchHistoryView(kind, id, change) {
  Object.assign(patchHistoryView(kind, id), change);
  refreshPatchHistory(kind, id);
  const box = document.querySelector(`[data-patch-history="${kind}:${id}"]`);
  if (change.all === false && box) box.scrollIntoView({ block: "nearest" });
}

function retryPatchHistory(kind, id) {
  delete LIVE_WIKI[kind + ":" + id];
  requestLiveWiki(kind, id, patchHistoryView(kind, id).name);
  refreshPatchHistory(kind, id);
}

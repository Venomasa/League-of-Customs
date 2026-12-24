// ============================================================================
// League of Customs - Current ability and item numbers
// The host downloads the official wiki article of the champion or item that is open
// (MainForm.LiveWiki.cs); this file reads the numbers out of it as plain text.
// ============================================================================

const WIKI_SAVED_PATCH = "25.15"; // patch of the ability numbers bundled in wiki_calc_data.js

// "champion:Ahri" -> { status: "loading" | "ok" | "failed", patch, data }
const LIVE_WIKI = {};
const LIVE_WIKI_RETRY_MS = 60000; // a failed page is not asked for again right away
const LIVE_WIKI_TIMEOUT_MS = 30000;

function liveWikiEntry(kind, id) {
  return LIVE_WIKI[kind + ":" + id] || null;
}

function liveWikiData(kind, id) {
  const e = liveWikiEntry(kind, id);
  return e && e.status === "ok" ? e.data : null;
}

// Riot writes "Blade of The Ruined King", the wiki "Blade of the Ruined King". Every other name is the same.
function wikiPageName(name) {
  return String(name || "").replace(/ of The /, " of the ");
}

function requestLiveWiki(kind, id, name) {
  const e = liveWikiEntry(kind, id);
  if (e && e.wanted === WIKI_STATE.patch && (e.status !== "failed" || Date.now() - e.at < LIVE_WIKI_RETRY_MS)) return;
  const hasHost = !!(window.chrome && window.chrome.webview);
  LIVE_WIKI[kind + ":" + id] = { status: hasHost ? "loading" : "failed", wanted: WIKI_STATE.patch, at: Date.now(), patch: "", data: null };
  if (!hasHost) return;
  window.chrome.webview.postMessage(`get-wiki-page:${kind}:${id}:${WIKI_STATE.patch}:${wikiPageName(name)}`);
  const asked = LIVE_WIKI[kind + ":" + id];
  setTimeout(() => {
    if (LIVE_WIKI[kind + ":" + id] === asked && asked.status === "loading") handleLiveWikiPage({ kind, id, success: false });
  }, LIVE_WIKI_TIMEOUT_MS);
}

function handleLiveWikiPage(msg) {
  const e = liveWikiEntry(msg.kind, msg.id);
  if (!e) return;
  if (msg.passedBy) {
    // Another item was opened before this one's turn. It is asked for again when it is opened again.
    delete LIVE_WIKI[msg.kind + ":" + msg.id];
    if (String(LOL_SHOP_STATE.selectedItemId) === String(msg.id)) renderShopRightPane();
    return;
  }
  let data = null;
  let history = null;
  if (msg.success && msg.html) {
    try {
      const read = (html) => new DOMParser().parseFromString(html, "text/html");
      const parts = msg.html.split(ITEM_HISTORY_MARK);
      const doc = read(msg.kind === "item" ? parts[0] : msg.html);
      if (msg.kind === "champion") data = readWikiAbilities(doc);
      else if (msg.kind === "history") history = readPatchHistory(doc.body);
      else {
        data = readWikiItem(doc, msg.id);
        history = parts.length > 1 && isWikiItemPage(doc, msg.id) ? readPatchHistory(read(parts[1]).body) : [];
      }
    } catch (err) {
      console.warn("Wiki page could not be read:", err);
    }
  }
  e.status = data || history ? "ok" : "failed";
  e.at = Date.now();
  e.patch = msg.patch || "";
  e.data = data;
  e.history = history;
  if (msg.kind === "champion") {
    refreshWikiSpells(msg.id);
    if (typeof refreshBuilder === "function") refreshBuilder(msg.id);
  }
  else if (msg.kind === "history") refreshPatchHistory(msg.kind, msg.id);
  else if (String(LOL_SHOP_STATE.selectedItemId) === String(msg.id)) renderShopRightPane();
}

function wikiRawText(node) {
  return (node ? node.textContent : "").replace(/\s+/g, " ").trim();
}

// For values wiki.js puts straight into HTML. Names and labels are escaped there, so they stay raw.
function wikiNodeText(node) {
  return wikiRawText(node)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// The wiki colours its text like the game does.
const WIKI_COLORS = {
  "#ff8c34": "hex-phys", "#00b0f0": "hex-mag", "#f9966b": "hex-true",
  orange: "hex-scale-ad", "#7a6dff": "hex-scale-ap", "#21b053": "hex-scale-hp", "#0099cc": "hex-scale-mana",
  yellow: "hex-scale-armor", "#00ffff": "hex-scale-mr", tomato: "hex-scale-lethality",
  "#9fff4d": "hex-speed", "#f5ee99": "hex-as", orangered: "hex-crit", "#b4814c": "hex-crit",
  "#cc2051": "hex-lifesteal", "#7adecd": "hex-haste",
};
const WIKI_KEYWORDS = /^(slow|stun|root|knock|airborne|silenc|charm|fear|flee|sleep|drows|suppress|taunt|stasis|untargetable|invulnerable|invisib|camouflag|ground|immobiliz|reveal|blind|polymorph|on-hit|grievous|shield|heal|ghost|cripple|disarm)/i;

// The text of a node as HTML made only of our own tags: colours, italics and line breaks
// (the wiki's bold on every champion name and "bonus" is left out, the game has none).
function wikiRichHtml(node) {
  const walk = (n) => {
    if (n.nodeType === 3) return escapeHtml(n.nodeValue.replace(/\s+/g, " "));
    if (n.nodeType !== 1) return "";
    if (n.tagName === "BR") return "<br>";
    const inner = Array.from(n.childNodes).map(walk).join("");
    if (!inner.trim()) return inner;
    if (n.tagName === "LI") return "<br>\u2022 " + inner;
    if (n.tagName === "I") return `<i>${inner}</i>`;
    const cls = WIKI_COLORS[(n.getAttribute("data-c") || "").toLowerCase()];
    if (cls) return `<span class="${cls}">${inner}</span>`;
    if (n.classList.contains("template_sbc")) return `<span class="gt-lead">${inner}</span>`;
    if (n.classList.contains("glossary") && WIKI_KEYWORDS.test(n.textContent.trim())) return `<span class="hex-status">${inner}</span>`;
    return inner;
  };
  if (!node) return "";
  return Array.from(node.childNodes).map(walk).join("")
    .replace(/\s+/g, " ")
    .replace(/(?:\s*<br>\s*)+/g, "<br>")
    .replace(/^(?:\s|<br>)+|(?:\s|<br>)+$/g, "");
}

// A value the site flips between two forms becomes "A (or B)".
function flattenWikiMarkup(doc) {
  doc.querySelectorAll(".flipText1, .flipText2").forEach((n) => {
    const text = n.textContent.replace(/[\u300c\u300d]/g, "").trim();
    n.textContent = n.classList.contains("flipText1") ? " " + text + " " : "(or " + text + ") ";
  });
}

// skill_innate -> P, skill_q / skill_qqwe -> Q. Others (Aphelios' weapons) belong to the ability before them.
function wikiSkillSlot(className, previous) {
  const m = /skill_([a-z]+)/.exec(className || "");
  if (!m) return previous;
  if (m[1] === "innate") return "P";
  return "qwer".includes(m[1][0]) ? m[1][0].toUpperCase() : previous;
}

// "9 / 8 / 7", "60 / 65 Mana" or "10 \u2013 8 (based on level)" -> the numbers; anything else -> "".
function wikiNumberList(text) {
  const m = /^(\d[\d.]*(?:\s*[\/\u2013]\s*\d[\d.]*)*)(?:\s+[A-Za-z ]+|\s+\(based on level\))?$/.exec(text || "");
  return m ? m[1] : "";
}

function buildWikiAbility(name, stats, rows) {
  const cooldownText = stats["cooldown"] || stats["static cooldown"] || stats["recharge"] || "";
  const costText = stats["cost"] || "";
  return {
    name,
    cooldown: wikiNumberList(cooldownText),
    cost: wikiNumberList(costText),
    cooldownText,
    costText,
    range: stats["target range"] || stats["range"] || "",
    effects: rows,
  };
}

function readWikiAbilities(doc) {
  const out = {};
  const seen = new Set();
  let slot = null;
  flattenWikiMarkup(doc);
  doc.querySelectorAll(".ability-info-container").forEach((box) => {
    const skill = box.closest(".skill");
    slot = wikiSkillSlot(skill && skill.className, slot);
    const name = wikiRawText(box.querySelector(".ability-info-stats__ability"));
    if (!slot || !name) return;

    const stats = {};
    box.querySelectorAll(".ability-info-stats__stat").forEach((s) => {
      const label = wikiNodeText(s.querySelector(".ability-info-stats__stat-label")).replace(/:$/, "").toLowerCase();
      if (label && !(label in stats)) stats[label] = wikiNodeText(s.querySelector(".ability-info-stats__stat-value"));
    });
    const rows = Array.from(box.querySelectorAll(".ability-info-content .ability-info-row"))
      .map((r) => {
        const leveling = [];
        r.querySelectorAll(".ability-info-stats dt").forEach((dt) => {
          const dd = dt.nextElementSibling;
          const val = dd && dd.tagName === "DD" ? wikiNodeText(dd) : "";
          if (val) leveling.push({ label: wikiRawText(dt).replace(/:$/, ""), val });
        });
        return { html: wikiRichHtml(r.querySelector(".ability-info-description")), leveling };
      })
      .filter((r) => r.html || r.leveling.length);

    const ability = buildWikiAbility(name, stats, rows);
    const key = slot + JSON.stringify(ability); // forms repeat their shared passive
    if (!rows.length || seen.has(key)) return;
    seen.add(key);
    (out[slot] = out[slot] || []).push(ability);
  });
  return out.Q && out.R ? out : null;
}

// The box must be for this very item id.
function isWikiItemPage(doc, id) {
  const idRow = Array.from(doc.querySelectorAll(".infobox .infobox-data-row")).find((r) => wikiNodeText(r.querySelector(".infobox-data-label")) === "ID");
  return !!idRow && wikiNodeText(idRow.querySelector(".infobox-data-value")).split(/[^\d]+/).includes(String(id));
}

// Passives and actives from the item box.
function readWikiItem(doc, id) {
  if (!isWikiItemPage(doc, id)) return null;
  const box = doc.querySelector(".infobox");
  flattenWikiMarkup(box);
  const out = { passives: [], actives: [] };
  box.querySelectorAll(".infobox-header").forEach((h) => {
    const list = { passive: out.passives, active: out.actives }[wikiNodeText(h).toLowerCase()];
    const section = h.nextElementSibling;
    if (!list || !section) return;
    section.querySelectorAll(".infobox-data-value").forEach((v) => {
      // "Unique - Spellblade:" is a lead of its own; the rest is the effect.
      const lead = v.querySelector(".template_sbc");
      const isLead = lead && v.textContent.trim().startsWith(lead.textContent.trim()) && /:$/.test(lead.textContent.trim());
      const name = isLead ? wikiNodeText(lead).replace(/:$/, "").replace(/^(Unique|Active|Passive|Consume)\s*[\u2013-]?\s*/i, "") : "";
      if (isLead) lead.remove();
      const html = wikiRichHtml(v);
      if (html) list.push({ name, html, active: list === out.actives });
    });
  });
  return out.passives.length || out.actives.length ? out : null;
}

// One line that says where the numbers come from and how old they are.
function liveWikiNoteHtml(kind, id, name) {
  const e = liveWikiEntry(kind, id);
  const official = (p) => (typeof toOfficialLeaguePatch === "function" ? toOfficialLeaguePatch(p) : p);
  if (e && e.status === "ok" && e.data) {
    const url = "https://wiki.leagueoflegends.com/en-us/" + encodeURIComponent(wikiPageName(name).replace(/ /g, "_")).replace(/'/g, "%27");
    const old = e.patch && e.patch !== WIKI_STATE.patch ? `, saved on patch ${escapeHtml(official(e.patch))}` : "";
    return `<div class="wiki-source-note">Numbers from the <a href="${url}" onclick="openExternalUrl(event, this.href)">League of Legends Wiki</a> (CC BY-SA)${old}</div>`;
  }
  if (kind === "item") return "";
  if (e && e.status === "loading") return `<div class="wiki-source-note">Loading current numbers...</div>`;
  return `<div class="wiki-source-note is-old">Current numbers could not be loaded. Damage and ratios below are from patch ${WIKI_SAVED_PATCH} and may be wrong.</div>`;
}

// ============================================================================
// League of Customs - In-game style tooltips for abilities, items and runes (Wiki tab)
// Every number appears once: inside the sentence when the text names it, otherwise in the
// rank table below. Styles are the .gt-* block in style.css.
// ============================================================================

// "45 / 75 (+ 70% bonus AD)" -> { ranks: ["45","75"], text: "", ratios: ["+70% bonus AD"] }
function splitRankValue(val) {
  const ratios = [];
  const rest = String(val || "")
    .replace(/\(\s*\+((?:[^()]|\([^()]*\))*)\)/g, (m, inside) => {
      ratios.push("+" + inside.trim());
      return " ";
    })
    .replace(/\s+/g, " ")
    .trim();
  const m = /^(\d[\d.]*%?(?:\s*\/\s*\d[\d.]*%?)+)\s*(.*)$/.exec(rest);
  if (!m) return { ranks: null, text: rest, ratios };
  let ranks = m[1].split("/").map((x) => x.trim());
  if (ranks[ranks.length - 1].endsWith("%")) ranks = ranks.map((x) => x.replace(/%?$/, "%"));
  return { ranks, text: m[2], ratios };
}

function ratioClass(text) {
  const t = String(text).toLowerCase();
  if (/\bap\b|ability power/.test(t)) return "hex-scale-ap";
  if (/\bad\b|attack damage/.test(t)) return "hex-scale-ad";
  if (/health|\bhp\b/.test(t)) return "hex-scale-hp";
  if (/magic resist|\bmr\b/.test(t)) return "hex-scale-mr";
  if (/armor/.test(t)) return "hex-scale-armor";
  if (/mana/.test(t)) return "hex-scale-mana";
  return "";
}

function ratiosHtml(ratios) {
  return ratios.map((r) => `<span class="gt-ratio ${ratioClass(r)}">(${r})</span>`).join(" ");
}

// "deals physical damage" + the row "Physical Damage: 45 / 75 ..." -> the number goes into the sentence.
function inlineDamage(html, rows, used) {
  return html.replace(/<span class="(hex-(?:phys|mag|true))">((?:(?!<\/span>).)*)<\/span>/g, (m, cls, inner) => {
    const name = inner.replace(/<[^>]+>/g, "").trim().toLowerCase();
    const row = rows.find((r) => !used.has(r) && r.label.toLowerCase() === name);
    if (!row) return m;
    used.add(row);
    const v = splitRankValue(row.val);
    const amount = [v.ranks ? v.ranks.join(" / ") : "", v.text].filter(Boolean).join(" ");
    return `<span class="${cls}">${amount}</span> ${ratiosHtml(v.ratios)} <span class="${cls}">${inner}</span>`;
  });
}

function rankTableHtml(rows, isPassive) {
  if (!rows.length) return "";
  const parsed = rows.map((r) => ({ label: r.label, v: splitRankValue(r.val) }));
  const cols = Math.max(1, ...parsed.map((r) => (r.v.ranks ? r.v.ranks.length : 1)));
  const body = parsed.map(({ label, v }) => {
    const extra = [v.ranks ? v.text : "", ratiosHtml(v.ratios)].filter(Boolean).join(" ");
    let cells;
    if (v.ranks && v.ranks.length === cols) cells = v.ranks.map((n) => `<td class="gt-num">${n}</td>`).join("");
    else cells = `<td class="gt-num gt-wide" colspan="${cols}">${v.ranks ? v.ranks.join(" / ") : v.text}</td>`;
    return `<tr><th scope="row">${escapeHtml(label)}</th>${cells}<td class="gt-extra">${extra}</td></tr>`;
  });
  const head = cols > 1 && !isPassive
    ? `<thead><tr><th scope="col">Rank</th>${Array.from({ length: cols }, (_, i) => `<th scope="col">${i + 1}</th>`).join("")}<th></th></tr></thead>`
    : "";
  return `<table class="gt-ranks">${head}<tbody>${body.join("")}</tbody></table>`;
}

function gtFactsHtml(facts) {
  const list = facts.filter((f) => f && f.value);
  if (!list.length) return "";
  return `<div class="gt-facts">${list.map((f) => `<span title="${f.title}">${f.icon}${f.value}</span>`).join("")}</div>`;
}

// The bundled (offline) texts are plain; give them the colours the live ones have.
function plainAbilityHtml(desc) {
  const marked = String(desc || "").replace(/\b(?:bonus )?(physical|magic|true) damage\b/gi, (m, kind) => {
    const tag = kind.toLowerCase() + "Damage";
    return `<${tag}>${m}</${tag}>`;
  });
  return formatRiotMarkup(marked).replace(/^((?:Active|Passive|Innate|Recast|First Cast|Second Cast)[^:<]{0,30}:)/, '<span class="gt-lead">$1</span>');
}

// One ability slot. head: { img, key, name, cooldown, cost, range }, abilities: getChampionSkillsData(...)
function abilityTooltipHtml(head, abilities, riotText) {
  const isPassive = head.key === "P";
  const facts = (cooldown, cost, range) => gtFactsHtml([
    { title: "Cost", icon: STAT_ICONS.mana, value: cost },
    { title: "Cooldown in seconds", icon: STAT_ICONS.haste, value: cooldown },
    { title: "Range", icon: STAT_ICONS.range, value: range },
  ]);

  const list = abilities || [];
  const forms = list.map((ab, i) => {
    const rows = [];
    const paragraphs = (ab.effects || []).map((eff) => {
      const used = new Set();
      const text = eff.html ? inlineDamage(eff.html, eff.leveling || [], used) : plainAbilityHtml(eff.desc);
      (eff.leveling || []).forEach((r) => {
        if (!used.has(r) && !rows.some((x) => x.label === r.label && x.val === r.val)) rows.push(r);
      });
      const isNote = /^<i>(?:(?!<\/i>).)*<\/i>\.?$/.test(text);
      return text ? `<p${isNote ? ' class="gt-note"' : ""}>${text}</p>` : "";
    });
    const showName = list.length > 1 && ab.name.toLowerCase() !== head.name.toLowerCase();
    return `
      <section class="gt-form">
        ${showName ? `<div class="gt-form-head"><h4>${escapeHtml(ab.name)}</h4>${i > 0 ? facts(ab.cooldownText, ab.costText, ab.range) : ""}</div>` : ""}
        ${paragraphs.join("")}
        ${rankTableHtml(rows, isPassive)}
      </section>`;
  });

  return `
    <div class="gt">
      <header class="gt-head">
        <img src="${head.img}" alt="" onerror="this.src='assets/app.png'">
        <div class="gt-title"><h3>${escapeHtml(head.name)}</h3><span>${isPassive ? "Passive" : "Ability " + head.key}</span></div>
        ${facts(head.cooldown, head.cost, head.range)}
      </header>
      ${forms.join("") || `<section class="gt-form"><p>${formatRiotMarkup(riotText || "")}</p></section>`}
    </div>`;
}

// Passives and actives from Riot's own item text, for items the wiki has not answered for.
function riotItemEffects(desc) {
  const out = [];
  const re = /<(passive|active)>(.*?)<\/\1>(.*?)(?=<(?:passive|active)>|<rules>|<\/mainText>|$)/gis;
  let m;
  while ((m = re.exec(desc || ""))) {
    out.push({ active: m[1].toLowerCase() === "active", name: m[2].replace(/<[^>]+>/g, "").trim(), html: formatRiotMarkup(m[3]) });
  }
  return out;
}

function itemEffectsHtml(effects) {
  return effects.map((e) => {
    // A plain "(120 second cooldown)" moves next to the name, as in the game's shop.
    let cooldown = "";
    const html = e.html.replace(/\s*\((\d[\d.]*) seconds? cooldown\)/i, (m, s) => {
      cooldown = s + "s";
      return "";
    });
    const name = [e.active ? "Active" : "", /^active$/i.test(e.name) ? "" : e.name].filter(Boolean).join(" - ") || "Passive";
    return `
      <section class="gt-form">
        <div class="gt-form-head"><h4>${name}</h4>${gtFactsHtml([{ title: "Cooldown", icon: STAT_ICONS.haste, value: cooldown }])}</div>
        <p>${html}</p>
      </section>`;
  }).join("");
}

function itemStatsHtml(stats) {
  if (!stats.length) return "";
  return `<ul class="gt-stats">${stats.map((s) => `<li>${s.icon}<b>${s.val.replace(/^\+/, "")}</b> ${s.name}</li>`).join("")}</ul>`;
}

// The whole item card: used by the shop's side panel and by the hover tooltip.
function itemCardHtml(item) {
  const gold = item.gold || {};
  const total = gold.total || 0;
  const sell = gold.sell || Math.round(total * 0.7);
  let desc = (item.description || "").replace(/<stats>.*?<\/stats>/is, "").trim();
  if (!desc.replace(/<[^>]+>/g, "").trim()) desc = item.plaintext || "";

  const live = liveWikiData("item", String(item.id));
  const effects = live ? [...live.passives, ...live.actives] : riotItemEffects(desc);
  const rules = (desc.match(/<rules>.*?<\/rules>/gis) || [])
    .map((r) => `<p class="gt-note">${formatRiotMarkup(r.replace(/<\/?rules>/gi, ""))}</p>`).join("");
  let body = "";
  if (effects.length) body = itemEffectsHtml(effects) + (rules ? `<section class="gt-form">${rules}</section>` : "");
  // Items without a passive or active (potions, wards): Riot's text as it is.
  else if (desc) body = `<section class="gt-form"><p>${formatRiotMarkup(desc)}</p></section>`;

  return `
    <div class="gt gt-item">
      <header class="gt-head">
        <img src="https://ddragon.leagueoflegends.com/cdn/${WIKI_STATE.patch}/img/item/${item.id}.png" alt="" onerror="this.src='assets/app.png'">
        <div class="gt-title">
          <h3>${item.name.replace(/<[^>]+>/g, " ").trim()}</h3>
          ${total ? `<span class="gt-gold">${LOL_SHOP_GOLD_SVG}${total.toLocaleString()} <small>Sells for ${sell.toLocaleString()}</small></span>` : ""}
        </div>
      </header>
      ${itemStatsHtml(extractItemStats(item))}
      ${body}
    </div>`;
}

// Hovering an item anywhere in the app ([data-item-tip="<id>"]) shows its card, like in the game.
// An element outside the shop also has a plain title with the name: it stays when there is no card
// (an item removed from the game, or no connection) and goes away once the card replaces it.
let _itemHoverEl = null;

function showItemHover(el) {
  _itemHoverEl = el;
  const id = el.getAttribute("data-item-tip");
  if (!Object.keys(WIKI_STATE.allItems).length) initWiki(); // not loaded at startup: refreshItemHover() runs when it arrives
  const rune = el.hasAttribute("data-rune-tip") ? builderRuneById(Number(el.getAttribute("data-rune-tip"))) : null;
  const item = rune ? null : WIKI_STATE.allItems[id] || (el.hasAttribute("title") ? null : findShopItem(id));
  let box = document.getElementById("gtHover");
  if (!item && !rune) {
    if (box) box.style.display = "none";
    return;
  }
  if (!box) {
    box = document.createElement("div");
    box.id = "gtHover";
    document.body.appendChild(box);
  }
  el.removeAttribute("title");
  box.innerHTML = rune ? runeCardHtml({ ...rune, longDesc: rune.longDesc || rune.text }, lolRuneIconUrl(rune), "") : itemCardHtml(item);
  box.style.display = "block";
  const at = el.getBoundingClientRect();
  const w = box.offsetWidth;
  const h = box.offsetHeight;
  const left = at.right + 10 + w <= window.innerWidth - 8 ? at.right + 10 : at.left - 10 - w;
  box.style.left = Math.max(8, left) + "px";
  box.style.top = Math.max(8, Math.min(at.top, window.innerHeight - h - 8)) + "px";
}

function refreshItemHover() {
  if (_itemHoverEl && _itemHoverEl.isConnected) showItemHover(_itemHoverEl);
}

function hideItemHover() {
  _itemHoverEl = null;
  const box = document.getElementById("gtHover");
  if (box) box.style.display = "none";
}

document.addEventListener("mouseover", (e) => {
  const el = e.target && e.target.closest ? e.target.closest("[data-item-tip], [data-rune-tip]") : null;
  if (!el) hideItemHover();
  else if (el !== _itemHoverEl) showItemHover(el);
});
document.addEventListener("click", hideItemHover);
document.addEventListener("scroll", hideItemHover, true);

// "+0.1 bonus AD, +5% AP" -> each scaling in its own colour
function colorScalings(html) {
  return html.replace(/\+\s?\d[\d.]*%?(?:\s(?:per|of|\d[\d.]*%?|your|their|bonus|max|maximum))*\s(?:AD|AP|Attack Damage|Ability Power|Armor|Magic Resist|Health|HP|Mana)\b/gi,
    (m) => `<span class="${ratioClass(m)}">${m}</span>`);
}

// "(first swap is @f3@ seconds)": a value Riot fills in only inside the client.
const RUNE_BLANK = /\s*\([^()]*@[^@\s]+@[^()]*\)/g;

// Riot's rune text -> { cooldown, lines, rows, notes }. "Cooldown: 20s" goes next to the name and
// "Damage: 70 - 240" into the table.
function readRuneText(text) {
  const clean = String(text || "")
    .replace(/<\/?(?:lol-uikit-tooltipped-keyword|font|statGood|scaleLevel|hr)\b[^>]*>/gi, "")
    .replace(/\badaptive(?: damage| force)?\b/gi, '<span class="hex-adaptive">$&</span>')
    .replace(/\[([^[\]|]+?)\s*Melee\s*\|\|\s*([^[\]|]+?)\s*Ranged\s*\]/gi, "$1 (ranged: $2)")
    .replace(/<keywordMajor>(.*?)<\/keywordMajor>|<b>(.*?)<\/b>/gi, (m, a, b) => `<span class="hex-status">${a || b}</span>`)
    .replace(/<(\/?)truedamage>/gi, "<$1trueDamage>")
    .replace(RUNE_BLANK, "")
    .replace(/<li>/gi, "<br>\u2022 ").replace(/<\/li>|<\/?ul>/gi, "");

  const out = { cooldown: "", lines: [], rows: [], notes: [] };
  const split = (s) => s.split(/<br\s*\/?>/i).map((x) => x.trim()).filter(Boolean);
  const body = clean.replace(/<rules>(.*?)<\/rules>/gis, (m, r) => {
    out.notes.push(...split(r));
    return "<br>";
  });
  split(body).forEach((line) => {
    const cd = /^Cooldown:\s*(\d[^(]*?(?:seconds|s)\b)(?!\s*-)\s*(\([^()]*\))?\.?\s*(.*)$/i.exec(line);
    const row = /^([A-Z][A-Za-z' -]{2,30}):\s*(\+?\d.*)$/.exec(line);
    if (cd && !out.cooldown) {
      out.cooldown = cd[1];
      if (cd[2]) out.notes.push("Cooldown " + cd[2].slice(1, -1) + ".");
      if (cd[3]) out.lines.push(cd[3]);
    } else if (row) out.rows.push({ label: row[1], html: row[2].replace(/\s*\bdamage\.?$/i, "").replace(/\.$/, "") });
    else if (/^<i>'.*'?<\/i>$/.test(line)) out.notes.push(line);
    else out.lines.push(line);
  });
  return out;
}

function runeCardHtml(rune, iconUrl, fallbackIcon) {
  // A blank in the middle of a sentence ("heals you for @HealAmount@") cannot be cut out: use the short text.
  const long = rune.longDesc || "";
  const r = readRuneText(long && !/@[^@\s]+@/.test(long.replace(RUNE_BLANK, "")) ? long : rune.shortDesc || long);
  const show = (s) => colorScalings(formatRiotMarkup(s));
  const rows = r.rows.map((x) => `<tr><th scope="row">${x.label}</th><td>${show(x.html)}</td></tr>`).join("");
  return `
    <article class="gt gt-rune">
      <header class="gt-head">
        <img src="${iconUrl}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${fallbackIcon}'">
        <div class="gt-title"><h3>${rune.name}</h3></div>
        ${gtFactsHtml([{ title: "Cooldown", icon: STAT_ICONS.haste, value: r.cooldown }])}
      </header>
      <section class="gt-form">
        ${r.lines.map((l) => `<p>${show(l)}</p>`).join("")}
        ${r.notes.map((n) => `<p class="gt-note">${show(n)}</p>`).join("")}
        ${rows ? `<table class="gt-ranks gt-pairs"><tbody>${rows}</tbody></table>` : ""}
      </section>
    </article>`;
}

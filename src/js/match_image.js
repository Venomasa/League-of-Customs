// ============================================================================
// League of Customs - A match as an image
// Draws an open game (result, rating, runes, both scoreboards) on a canvas at
// twice its size and hands the PNG to the host, which saves it or puts it on
// the clipboard. Drawn apart from the page, so the window size does not matter.
// ============================================================================

const MATCH_IMAGE = {
  busy: false,
  width: 1200, scale: 2, pad: 28, header: 238, rowHeight: 46,
  gold: "#c89b3c", text: "#f0e6d2", dim: "#a09b8c", win: "#3ddc97", loss: "#e06c75", none: "#c8aa6e",
};

// Save / copy buttons in the open game. Only once its scoreboard is complete.
function matchImageButtons(m, entry) {
  if (!entry || entry.status !== "ready") return "";
  const key = escapeHtml(matchKey(m));
  return `<span class="mh-image-actions">
    <button type="button" onclick="exportMatchImage('${key}', 'save')">Save as image</button>
    <button type="button" onclick="exportMatchImage('${key}', 'copy')" title="Copy the image, to paste it in Discord or WhatsApp">Copy image</button>
  </span>`;
}

// Everything the image shows, worked out before any drawing (unit-tested).
function matchImageModel(m, data) {
  const players = matchPlayers(m, data);
  const rated = rateMatchPlayers(m, players);
  const me = players.find((p) => p.isMe) || null;
  const minutes = matchSeconds(m) / 60;
  const remake = isRemakeMatch(m);
  const tone = (win) => (remake ? "none" : win ? "win" : "loss");
  const teamKills = (id) => players.filter((p) => p.teamId === id).reduce((s, p) => s + p.k, 0);
  const team = (title, list, cls, detail) => ({
    title, tone: cls, players: matchLaneOrder(list),
    kills: list.reduce((s, p) => s + p.k, 0),
    gold: list.reduce((s, p) => s + (p.gold || 0), 0),
    objectives: isRiftMatch(m) ? matchObjectives(detail) : [],
  });
  let teams;
  if (m.queue === "Arena") {
    teams = [team(`All ${players.length} players`, players, "none", null)];
  } else {
    const mine = me ? me.teamId : 100;
    teams = [mine, mine === 100 ? 200 : 100]
      .map((id) => {
        const list = players.filter((p) => p.teamId === id);
        const side = id === 100 ? "Blue" : "Red";
        const detail = ((data && data.teams) || []).find((t) => String(t.key).toUpperCase() === side.toUpperCase());
        return list.length ? team(`${remake ? "REMAKE" : list[0].win ? "VICTORY" : "DEFEAT"} \u2022 ${side} side`, list, tone(list[0].win), detail) : null;
      })
      .filter(Boolean);
  }
  const sec = Math.round(matchSeconds(m));
  const kp = me && teamKills(me.teamId) ? Math.round(((me.k + me.a) / teamKills(me.teamId)) * 100) + "%" : null;
  const time = matchTimeMs(m);
  const facts = [
    ["", "KDA", `${m.kills || 0} / ${m.deaths || 0} / ${m.assists || 0}`],
    ["kills", "Kill part.", m.queue === "Arena" ? null : kp],
    ["damage", "Damage", m.damageDealt ? matchThousands(m.damageDealt) : null],
    ["taken", "Taken", m.damageTaken ? matchThousands(m.damageTaken) : null],
    ["cs", "CS", isRiftMatch(m) && m.cs ? `${m.cs} (${minutes ? (m.cs / minutes).toFixed(1) : "-"}/m)` : null],
    ["gold", "Gold", m.gold ? matchThousands(m.gold) : null],
    ["vision", "Vision", isRiftMatch(m) && me && typeof me.vision === "number" ? String(me.vision) : null],
  ].filter((f) => f[2] !== null);
  // A game found by its ID may be seen by somebody else than the open profile.
  const profile = m.viewedAs ? { gameName: m.viewedAs.name, tagLine: m.viewedAs.tag } : typeof currentProfileData !== "undefined" ? currentProfileData : null;
  return {
    result: remake ? "REMAKE" : m.win ? "VICTORY" : "DEFEAT", tone: tone(m.win),
    owner: { name: (profile && profile.gameName) || (me && me.name) || "", tag: (profile && profile.tagLine) || (me && me.tag) || "" },
    championId: Number(m.championId) || 0, champion: m.championName || "",
    vision: showsVision(players),
    meta: [matchModeName(m), `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`, time ? new Date(time).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : ""].filter(Boolean).join(" \u2022 "),
    matchId: isRiotMatchId(m.gameId) ? m.gameId : "",
    rated, me, facts, teams, minutes, total: players.length,
    runes: (me && me.runes) || m.runes || null,
    maxDamage: Math.max(1, ...players.map((p) => p.damage || 0)),
    maxTaken: Math.max(1, ...players.map((p) => p.taken || 0)),
    fileName: `${m.championName || "match"} ${m.kills || 0}-${m.deaths || 0}-${m.assists || 0} ${time ? new Date(time).toISOString().slice(0, 10) : ""}`.replace(/[^\w .-]/g, "").trim(),
  };
}

function matchImageHeight(model) {
  const M = MATCH_IMAGE;
  return M.header + model.teams.reduce((h, t) => h + 72 + t.players.length * M.rowHeight, 0) + 46;
}

// Loads what it can: a missing icon leaves a gap, it does not stop the image.
function loadMatchImages(urls) {
  const map = new Map();
  const one = (url) =>
    new Promise((done) => {
      const img = new Image();
      const timer = setTimeout(done, 9000);
      img.crossOrigin = "anonymous"; // or the canvas could not be read back
      img.onload = () => {
        clearTimeout(timer);
        map.set(url, img);
        done();
      };
      img.onerror = () => {
        clearTimeout(timer);
        done();
      };
      img.src = url;
    });
  return Promise.all(Array.from(new Set(urls.filter(Boolean))).map(one)).then(() => map);
}

// The champion's splash art, with the champion in the middle
const matchArtUrl = (id) => {
  const champ = lolChampionById(id);
  // Riot named the files of this one champion differently
  const file = champ && champ.id === "Fiddlesticks" ? "FiddleSticks" : champ && champ.id;
  return champ ? `${DDRAGON_CDN}/img/champion/centered/${file}_0.jpg` : "";
};
const runeUrl = (id) => {
  const info = id ? lolRuneById(id) : null;
  return info ? lolRuneIconUrl(info) : "";
};

function matchImageUrls(model) {
  const urls = [matchArtUrl(model.championId), lolChampionIconUrl(model.championId), ...Object.values(MATCH_ICON_STRIPS), ...model.facts.map((f) => matchFactIconUrl(f[0]))];
  model.teams.forEach((t) =>
    t.players.forEach((p) => {
      urls.push(lolChampionIconUrl(p.championId), runeUrl(p.keystone), runeUrl(p.subStyle), ...p.spells.map(lolSpellIconUrl));
      (p.items || []).concat(p.questItem || 0).forEach((id) => Number(id) && urls.push(lolItemIconUrl(id)));
    }),
  );
  if (model.runes) model.runes.styles.concat(model.runes.perks.map((r) => r[0]), model.runes.shards || []).forEach((id) => urls.push(runeUrl(id)));
  return urls;
}

function drawMatchImage(model, images) {
  const M = MATCH_IMAGE;
  const W = M.width, H = matchImageHeight(model), P = M.pad, R = W - P;
  const canvas = document.createElement("canvas");
  canvas.width = W * M.scale;
  canvas.height = H * M.scale;
  const c = canvas.getContext("2d");
  c.scale(M.scale, M.scale);
  c.imageSmoothingQuality = "high";
  c.textBaseline = "alphabetic";
  c.direction = "ltr"; // Arabic names are still shaped right to left inside their own text

  const SANS = "'Nunito Sans', 'Segoe UI', sans-serif", SERIF = "'Cinzel', Georgia, serif";
  const text = (s, x, y, size, color, o = {}) => {
    c.font = `${o.weight || 600} ${size}px ${o.serif ? SERIF : SANS}`;
    c.fillStyle = color;
    c.textAlign = o.align || "left";
    let out = String(s);
    if (o.max && c.measureText(out).width > o.max) {
      while (out.length > 1 && c.measureText(out + "\u2026").width > o.max) out = out.slice(0, -1);
      out += "\u2026";
    }
    c.fillText(out, x, y);
    return c.measureText(out).width;
  };
  const icon = (url, x, y, size, border) => {
    const img = images.get(url);
    if (img) c.drawImage(img, x, y, size, size);
    if (border) {
      c.strokeStyle = border;
      c.lineWidth = 1;
      c.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
    }
  };
  const strip = (name, x, y, size) => {
    const [file, n] = MATCH_ICONS[name];
    const img = images.get(MATCH_ICON_STRIPS[file]);
    if (img) c.drawImage(img, 0, (img.height / 7) * n, img.width, img.height / 7, x, y, size, size);
  };
  const scoreColor = (s) => ({ great: "#f5c542", ok: "#4fc3f7", low: M.dim })[pgScoreClass(s)];
  const badge = (name, x, y) => {
    c.font = `900 10px ${SANS}`;
    const w = c.measureText(name).width + 10;
    c.fillStyle = name === "MVP" ? "#f5c542" : "#9575cd";
    c.fillRect(x, y - 11, w, 14);
    text(name, x + 5, y, 10, name === "MVP" ? "#01090f" : "#ffffff", { weight: 900 });
    return w;
  };

  // Background, with the champion's own splash art behind the header
  c.fillStyle = "#010a13";
  c.fillRect(0, 0, W, H);
  const splash = images.get(matchArtUrl(model.championId));
  if (splash) {
    // The champion stands between the name and the rating, where nothing is written over the face
    const w = 720, k = splash.width / w, middle = 440;
    c.drawImage(splash, 0, splash.height * 0.05, splash.width, Math.min(M.header * k, splash.height * 0.95), middle - w / 2, 0, w, M.header);
  }
  const side = c.createLinearGradient(0, 0, W, 0);
  [[0, 1], [80 / W, 1], [230 / W, 0.78], [310 / W, 0.5], [370 / W, 0.18], [500 / W, 0.12], [600 / W, 0.55], [720 / W, 0.9], [800 / W, 1], [1, 1]].forEach(([at, a]) => side.addColorStop(at, `rgba(1,10,19,${a})`));
  c.fillStyle = side;
  c.fillRect(0, 0, W, M.header);
  // Darker under the numbers, whatever the splash art shows there
  const floor = c.createLinearGradient(0, 130, 0, M.header);
  floor.addColorStop(0, "rgba(1,10,19,0)");
  floor.addColorStop(0.3, "rgba(1,10,19,.62)");
  floor.addColorStop(1, "rgba(1,10,19,.88)");
  c.fillStyle = floor;
  c.fillRect(0, 130, W, M.header - 130);
  c.fillStyle = M[model.tone];
  c.fillRect(0, 0, 5, M.header);
  c.fillStyle = "rgba(200,155,60,.5)";
  c.fillRect(0, M.header - 1, W, 1);

  // Who, what, when
  icon(lolChampionIconUrl(model.championId), P, 30, 92, M.gold);
  text(model.result, P + 110, 60, 30, M[model.tone], { serif: true, weight: 900 });
  text(model.meta, P + 110, 84, 14, "#c9c3b1");
  const nameWidth = text(model.owner.name, P + 110, 113, 19, M.text, { weight: 800, max: 230 });
  if (model.owner.tag) text("#" + model.owner.tag, P + 110 + nameWidth + 6, 113, 14, M.dim, { max: 90 });
  const me = model.me;
  if (model.rated && me) {
    const x = 560, y = 76, color = scoreColor(me.score);
    c.lineWidth = 6;
    c.strokeStyle = "rgba(255,255,255,.12)";
    c.fillStyle = "rgba(1,10,19,.78)"; // readable on any splash art
    c.beginPath();
    c.arc(x, y, 36, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.strokeStyle = color;
    c.beginPath();
    c.arc(x, y, 36, -Math.PI / 2, -Math.PI / 2 + (me.score / 10) * Math.PI * 2);
    c.stroke();
    text(me.score.toFixed(1), x, y + 9, 25, color, { weight: 900, align: "center" });
    text(`#${me.rank} of ${model.total}`, x + 50, y + (me.badge ? 14 : 6), 16, M.text, { weight: 800 });
    if (me.badge) badge(me.badge, x + 50, y - 6);
  }
  const step = Math.min(112, 640 / Math.max(1, model.facts.length));
  let fx = P;
  model.facts.forEach(([name, label, value]) => {
    let lx = fx;
    if (images.get(matchFactIconUrl(name))) icon(matchFactIconUrl(name), fx, 156, 15);
    else if (MATCH_ICONS[name]) strip(name, fx, 156, 15);
    else lx -= 19;
    const labelEnd = lx + 19 + text(label, lx + 19, 168, 12.5, "#c9c3b1") - fx;
    const w = Math.max(labelEnd, text(value, fx, 192, 18, M.text, { weight: 800 }));
    fx += Math.max(step - 14, w + 18);
  });

  // Runes, with what each one did
  if (model.runes) {
    const r = model.runes;
    const tree = (id, x) => {
      const info = id ? lolRuneById(id) : null;
      if (!info) return;
      icon(runeUrl(id), x + 5, 20, 18);
      text(info.name, x + 36, 34, 14, M.gold, { weight: 800 });
    };
    const perk = (row, x, y, big) => {
      const info = lolRuneById(row[0]);
      if (!info) return;
      icon(runeUrl(row[0]), big ? x : x + 2, big ? y : y + 2, big ? 30 : 26);
      const stat = runeStatText(row);
      text(info.name, x + 36, y + (stat ? 14 : 20), 14, M.text, { weight: 800, max: 190 });
      if (stat) text(stat, x + 36, y + 29, 11.5, M.dim, { max: 194 });
    };
    tree(r.styles[0], 716);
    r.perks.slice(0, 4).forEach((row, i) => perk(row, 716, 44 + i * 44, i === 0));
    tree(r.styles[1], 954);
    r.perks.slice(4, 6).forEach((row, i) => perk(row, 954, 44 + i * 44, false));
    (r.shards || []).forEach((id, i) => {
      const info = lolRuneById(id);
      if (!info) return;
      icon(runeUrl(id), 960, 136 + i * 24, 18);
      text(info.name, 990, 150 + i * 24, 12.5, M.dim, { max: 180 });
    });
  }

  // Scoreboards
  const X = model.rated ? { score: 306, kda: 400, dmg: 508, taken: 600, cs: 692, gold: 758 } : { kda: 330, dmg: 470, taken: 575, cs: 680, gold: 752 };
  if (model.vision) X.vision = 824;
  const barWidth = 78;
  const itemSize = 33, itemGap = 4, itemsX = R - 8 * itemSize - 7 * itemGap;
  let y = M.header;
  model.teams.forEach((t) => {
    let x = P + text(t.title, P, y + 30, 16, M[t.tone], { weight: 900 }) + 20;
    [["kills", t.kills], ["gold", matchThousands(t.gold)], ...t.objectives].forEach((o) => {
      strip(o[0], x, y + 16, 18);
      x += 23 + text(o[1], x + 23, y + 30, 14, M.text, { weight: 700 }) + 16;
    });
    const heads = [["Player", P], ["Score", X.score], ["KDA", X.kda], ["Damage", X.dmg], ["Taken", X.taken], ["CS", X.cs], ["Gold", X.gold], ["Vision", X.vision], ["Items", itemsX]];
    heads.forEach(([label, at]) => at && text(label, at, y + 56, 11.5, M.gold, { serif: true, weight: 700 }));
    y += 64;
    t.players.forEach((p) => {
      const h = M.rowHeight;
      c.fillStyle = p.isMe ? "rgba(200,155,60,.17)" : t.tone === "win" ? "rgba(61,220,151,.05)" : t.tone === "loss" ? "rgba(224,108,117,.05)" : "rgba(255,255,255,.03)";
      c.fillRect(P - 8, y, W - 2 * P + 16, h - 2);
      if (p.isMe) {
        c.strokeStyle = "rgba(200,155,60,.6)";
        c.lineWidth = 1;
        c.strokeRect(P - 7.5, y + 0.5, W - 2 * P + 15, h - 3);
      }
      icon(lolChampionIconUrl(p.championId), P, y + 4, 36, "rgba(200,155,60,.4)");
      if (p.level) {
        c.fillStyle = "rgba(1,10,19,.85)";
        c.fillRect(P + 20, y + 27, 16, 13);
        text(p.level, P + 28, y + 37, 10.5, M.text, { weight: 800, align: "center" });
      }
      p.spells.slice(0, 2).forEach((id, i) => icon(lolSpellIconUrl(id), P + 42, y + 4 + i * 19, 17));
      icon(runeUrl(p.keystone), P + 61, y + 4, 17);
      icon(runeUrl(p.subStyle), P + 63, y + 25, 13);
      text(p.name, P + 88, y + 19, 14.5, M.text, { weight: 800, max: 178 });
      text(p.champion, P + 88, y + 35, 12, M.dim, { max: 178 });
      if (model.rated) {
        const w = text(p.score.toFixed(1), X.score, y + 27, 16, scoreColor(p.score), { weight: 900 });
        if (p.badge) badge(p.badge, X.score + w + 8, y + 26);
        else text("#" + p.rank, X.score + w + 8, y + 27, 12, M.dim);
      }
      text(`${p.k} / ${p.d} / ${p.a}`, X.kda, y + 19, 14.5, M.text, { weight: 800 });
      const ratio = p.d ? ((p.k + p.a) / p.d).toFixed(2) : "Perfect";
      text(ratio + (t.kills && model.teams.length > 1 ? ` \u2022 ${Math.round(((p.k + p.a) / t.kills) * 100)}% KP` : ""), X.kda, y + 35, 12, M.dim);
      const amount = (value, max, x, color) => {
        text(matchThousands(value), x, y + 21, 14, M.text, { weight: 700 });
        c.fillStyle = "rgba(255,255,255,.08)";
        c.fillRect(x, y + 29, barWidth, 5);
        c.fillStyle = color;
        c.fillRect(x, y + 29, Math.round(((value || 0) / max) * barWidth), 5);
      };
      amount(p.damage, model.maxDamage, X.dmg, "#e2826b");
      amount(p.taken, model.maxTaken, X.taken, "#6fa3d0");
      text(matchNumber(p.cs), X.cs, y + 19, 14, M.text, { weight: 700 });
      if (p.cs !== null && model.minutes) text((p.cs / model.minutes).toFixed(1) + "/m", X.cs, y + 35, 12, M.dim);
      text(matchThousands(p.gold), X.gold, y + 27, 14, M.text, { weight: 700 });
      if (model.vision) {
        text(matchNumber(p.vision), X.vision, y + 19, 14, M.text, { weight: 700 });
        if (p.vision !== null && model.minutes) text((p.vision / model.minutes).toFixed(1) + "/m", X.vision, y + 35, 12, M.dim);
      }
      for (let i = 0; i < 8; i++) {
        const id = Number(i === 7 ? p.questItem : p.items && p.items[i]) || 0;
        const ix = itemsX + i * (itemSize + itemGap);
        if (i === 7 && !id) break;
        c.fillStyle = "rgba(255,255,255,.05)";
        c.fillRect(ix, y + 5, itemSize, itemSize);
        if (id) icon(lolItemIconUrl(id), ix, y + 5, itemSize, i === 7 ? "#0ac8b9" : "rgba(200,155,60,.3)");
      }
      y += h;
    });
    y += 8;
  });

  const brand = text("LEAGUE OF CUSTOMS", P, H - 17, 13, M.gold, { serif: true, weight: 900 });
  if (model.matchId) text(`Match ID ${model.matchId}`, P + brand + 18, H - 17, 11.5, "rgba(160,155,140,.6)"); // faint, but readable
  if (model.rated) text("Score: 0 to 10 within this game. MVP: best of the winners. SVP: best of the losers.", R, H - 17, 11.5, M.dim, { align: "right" });
  c.strokeStyle = "rgba(200,155,60,.55)";
  c.lineWidth = 2;
  c.strokeRect(1, 1, W - 2, H - 2);
  return canvas;
}

async function renderMatchImage(m, data) {
  const model = matchImageModel(m, data);
  const fonts = document.fonts && document.fonts.load
    ? Promise.all(["900 30px Cinzel", "700 12px Cinzel", "600 14px 'Nunito Sans'", "700 14px 'Nunito Sans'", "800 14px 'Nunito Sans'", "900 14px 'Nunito Sans'"].map((f) => document.fonts.load(f))).catch(() => {})
    : null;
  const [images] = await Promise.all([loadMatchImages(matchImageUrls(model)), fonts]);
  return { model, canvas: drawMatchImage(model, images) };
}

async function exportMatchImage(key, action) {
  const m = matchByKey(key);
  const entry = MATCH_VIEW.details[key];
  if (!m || !entry || entry.status !== "ready" || MATCH_IMAGE.busy) return;
  MATCH_IMAGE.busy = true;
  showToast("Drawing the match...");
  try {
    const { model, canvas } = await renderMatchImage(m, entry.data);
    const png = canvas.toDataURL("image/png").split(",")[1];
    window.chrome.webview.postMessage(`match-image:${action}|${model.fileName}|${png}`);
  } catch (e) {
    showToast("The image could not be made");
    console.error("match image", e);
  }
  MATCH_IMAGE.busy = false;
}

function handleMatchImageResult(data) {
  const text = { saved: `Saved: ${data.file || ""}`, copied: "Image copied. Paste it anywhere.", failed: "The image could not be saved" }[data.matchImageType];
  if (text) showToast(text); // "cancelled" says nothing
}

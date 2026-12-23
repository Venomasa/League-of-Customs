// ============================================================================
// League of Customs - A game minute by minute
// Gold lead, you against your lane opponent, item purchases and skill order. Works from Riot's
// timeline, which the League client and the Worker send in the same shape. Asked for only when
// the Timeline tab of a game is opened.
// ============================================================================

const TIMELINES = {}; // gameId -> { status: "loading" | "ready" | "failed", frames }
const TIMELINE_CHART = { w: 1000, h: 200, left: 46, right: 8, top: 26, bottom: 22 };

function requestMatchTimeline(m) {
  if (!m || !window.chrome || !window.chrome.webview) return;
  TIMELINES[m.gameId] = { status: "loading", frames: null };
  window.chrome.webview.postMessage(`get-match-timeline:${m.gameId}|${matchRegion(m.gameId)}`);
}

function handleMatchTimeline(data) {
  const entry = TIMELINES[data.gameId];
  if (!entry) return;
  const ok = Array.isArray(data.frames) && data.frames.length > 1;
  Object.assign(entry, { status: ok ? "ready" : "failed", frames: ok ? data.frames : null });
  if (MATCH_VIEW.tab === "time" || MATCH_VIEW.tab === "map") refreshMatchBody(data.gameId);
}

const clockText = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

// Everything the tab shows, worked out before any drawing (unit-tested).
// players: matchPlayers() of the full scoreboard, already rated so their lanes are known.
function matchTimelineModel(frames, players, rift) {
  const me = players.find((p) => p.isMe) || null;
  const mine = me ? me.teamId : 100;
  const id = (p) => p.pid || players.indexOf(p) + 1;
  const teamOf = new Map(players.map((p) => [id(p), p.teamId]));
  const foe = rift && me && me.lane ? players.find((p) => p.teamId !== mine && p.lane === me.lane) || null : null;

  const of = (frame, p) => {
    const f = p && frame.participantFrames && frame.participantFrames[id(p)];
    return f ? { gold: f.totalGold || 0, cs: (f.minionsKilled || 0) + (f.jungleMinionsKilled || 0), xp: f.xp || 0 } : null;
  };
  const lead = frames.map((frame) => {
    let gold = 0;
    players.forEach((p) => {
      const f = of(frame, p);
      if (f) gold += p.teamId === mine ? f.gold : -f.gold;
    });
    const a = of(frame, me), b = of(frame, foe);
    return { t: frame.timestamp || 0, gold, lane: a && b ? { gold: a.gold - b.gold, cs: a.cs - b.cs, xp: a.xp - b.xp } : null };
  });

  const events = frames.reduce((all, f) => all.concat(f.events || []), []).sort((a, b) => a.timestamp - b.timestamp);
  const NAMES = { DRAGON: ["dragon", "Dragon"], BARON_NASHOR: ["baron", "Baron"], RIFTHERALD: ["herald", "Rift Herald"], HORDE: ["grub", "Voidgrub"] };
  const objectives = [];
  events.forEach((e) => {
    let icon, label, team;
    if (e.type === "ELITE_MONSTER_KILL" && NAMES[e.monsterType]) {
      [icon, label] = NAMES[e.monsterType];
      team = e.killerTeamId || teamOf.get(e.killerId);
    } else if (e.type === "BUILDING_KILL" && e.buildingType === "INHIBITOR_BUILDING") {
      [icon, label] = ["inhibitor", "Inhibitor"];
      team = e.teamId === 100 ? 200 : 100; // the event names the team that lost it
    }
    if (team !== 100 && team !== 200) return;
    // Voidgrubs die together: one mark for the group.
    const last = objectives[objectives.length - 1];
    if (last && last.icon === "grub" && icon === "grub" && last.mine === (team === mine) && e.timestamp - last.t < 90000) last.count++;
    else objectives.push({ t: e.timestamp, icon, label, mine: team === mine, count: 1 });
  });

  // Purchases, without the ones taken back with Undo, grouped by visit to the shop.
  const bought = [];
  const own = me ? id(me) : 0;
  events.filter((e) => e.participantId === own).forEach((e) => {
    if (e.type === "ITEM_PURCHASED" && e.itemId) bought.push({ t: e.timestamp, id: e.itemId });
    if (e.type === "ITEM_UNDO" && e.beforeId && !e.afterId) {
      for (let i = bought.length - 1; i >= 0; i--) {
        if (bought[i].id === e.beforeId) {
          bought.splice(i, 1);
          break;
        }
      }
    }
  });
  const visits = [];
  bought.forEach((b) => {
    const last = visits[visits.length - 1];
    if (last && b.t - last.end < 40000) {
      last.items.push(b.id);
      last.end = b.t;
    } else visits.push({ t: b.t, end: b.t, items: [b.id] });
  });
  const skills = events.filter((e) => e.participantId === own && e.type === "SKILL_LEVEL_UP" && e.levelUpType !== "EVOLVE" && e.skillSlot >= 1 && e.skillSlot <= 4).map((e) => e.skillSlot).slice(0, 18);

  const at = (min) => lead.find((x) => Math.round(x.t / 60000) === min);
  const end = lead[lead.length - 1];
  const rows = [5, 10, 15, 20, 25, 30, 35, 40].map((min) => ({ label: `${min}:00`, x: at(min) })).filter((r) => r.x && r.x !== end);
  rows.push({ label: `End (${clockText(end.t)})`, x: end });
  return { lead, objectives, visits, skills, rows, me, foe, end: end.t };
}

const signedNumber = (v) => (v > 0 ? "+" : v < 0 ? "\u2212" : "") + Math.abs(v).toLocaleString("en-US");

function goldChartHtml(model) {
  const C = TIMELINE_CHART;
  const peak = Math.max(1000, ...model.lead.map((x) => Math.abs(x.gold)));
  const step = [1000, 2000, 5000, 10000, 20000].find((s) => peak / s <= 2.5) || 50000;
  const max = Math.max(peak, step);
  const x = (t) => C.left + (t / model.end) * (C.w - C.left - C.right);
  const y = (g) => C.top + ((max - g) / (2 * max)) * (C.h - C.top - C.bottom);
  const line = model.lead.map((p) => `${x(p.t).toFixed(1)},${y(p.gold).toFixed(1)}`).join(" L");
  const zero = y(0).toFixed(1);
  const area = `M${C.left},${zero} L${line} L${x(model.end).toFixed(1)},${zero} Z`;
  const grid = [];
  for (let g = -Math.floor(max / step) * step; g <= max; g += step) {
    grid.push(`<line x1="${C.left}" x2="${C.w - C.right}" y1="${y(g).toFixed(1)}" y2="${y(g).toFixed(1)}" class="${g ? "" : "zero"}"/><text x="${C.left - 7}" y="${(y(g) + 4).toFixed(1)}" text-anchor="end">${g ? (g > 0 ? "+" : "\u2212") + Math.abs(g) / 1000 + "k" : "0"}</text>`);
  }
  const every = model.end > 10 * 60000 ? 5 : 2;
  const ticks = [];
  for (let min = 0; min * 60000 <= model.end; min += every) ticks.push(`<text x="${x(min * 60000).toFixed(1)}" y="${C.h - 6}" text-anchor="middle">${min}m</text>`);
  const marks = model.objectives.map((o) => `<span class="mh-tl-mark ${o.mine ? "mine" : "theirs"}" style="left:${((x(o.t) / C.w) * 100).toFixed(2)}%" title="${o.label}${o.count > 1 ? ` x${o.count}` : ""}, ${o.mine ? "your team" : "enemy team"}, ${clockText(o.t)}">${matchIconHtml(o.icon)}</span>`).join("");
  return `
    <div class="mh-tl-legend"><span class="mine">Your team ahead</span><span class="theirs">Enemy team ahead</span><small>Objectives: your team's on top, the enemy's at the bottom</small></div>
    <div class="mh-tl-chart" data-end="${model.end}" data-lead="${model.lead.map((p) => `${p.t}:${p.gold}`).join(",")}" onpointermove="timelineHover(event, this)" onpointerleave="timelineHover(null, this)">
      <svg viewBox="0 0 ${C.w} ${C.h}" role="img" aria-label="Gold lead of your team over time. The table below has the numbers.">
        <defs>
          <clipPath id="tlUp"><rect x="0" y="0" width="${C.w}" height="${zero}"/></clipPath>
          <clipPath id="tlDown"><rect x="0" y="${zero}" width="${C.w}" height="${C.h}"/></clipPath>
        </defs>
        <g class="grid">${grid.join("")}${ticks.join("")}</g>
        <g clip-path="url(#tlUp)" class="mine"><path class="area" d="${area}"/><path class="line" d="M${line}"/></g>
        <g clip-path="url(#tlDown)" class="theirs"><path class="area" d="${area}"/><path class="line" d="M${line}"/></g>
      </svg>
      ${marks}<i class="mh-tl-cross"></i><span class="mh-tl-tip"></span>
    </div>`;
}

// Crosshair that snaps to the nearest minute.
function timelineHover(e, el) {
  const cross = el.querySelector(".mh-tl-cross"), tip = el.querySelector(".mh-tl-tip");
  cross.style.display = tip.style.display = e ? "block" : "none";
  if (!e) return;
  const C = TIMELINE_CHART, box = el.getBoundingClientRect();
  const end = Number(el.dataset.end);
  const t = (((e.clientX - box.left) / box.width) * C.w - C.left) / (C.w - C.left - C.right) * end;
  const points = el.dataset.lead.split(",").map((p) => p.split(":").map(Number));
  const [at, gold] = points.reduce((best, p) => (Math.abs(p[0] - t) < Math.abs(best[0] - t) ? p : best));
  const left = ((C.left + (at / end) * (C.w - C.left - C.right)) / C.w) * 100;
  cross.style.left = left + "%";
  tip.style.left = left + "%";
  tip.classList.toggle("flip", left > 75);
  tip.textContent = `${signedNumber(gold)} gold at ${clockText(at)}`;
}

// What to say while there is no timeline, or "".
function timelineWaitHtml(m) {
  const entry = TIMELINES[m.gameId];
  if (!entry || entry.status === "loading") return `<p class="mh-note">Loading the timeline...</p>`;
  if (entry.status === "failed") return `<p class="mh-note">The timeline of this game could not be loaded. It works while the League client is open on the same server. <button type="button" onclick="setMatchTab('${MATCH_VIEW.tab}', true)">Try again</button></p>`;
  return "";
}

// ---------------------------------------------------------------------------
// Kill map: where and when you killed, helped and died
// ---------------------------------------------------------------------------
// Riot's map pictures and the corners of the game world they show.
const KILL_MAPS = {
  "Summoner's Rift": { id: 11, x: [-120, 14870], y: [-120, 14980] },
  "Howling Abyss": { id: 12, x: [-28, 12849], y: [-19, 12858] },
};
const KILL_MAP = { who: "me", from: 0, to: 0 }; // to: minute, 0 is the end
const KILL_PHASES = [["All", 0, 0], ["0 to 14 min", 0, 14], ["14 to 25 min", 14, 25], ["After 25 min", 25, 0]];

// who: "me", or "team" for every kill. -> [{ t, x, y, kind: "kill" | "assist" | "death", killer, victim }], x and y in percent.
function killMapModel(frames, players, map, who) {
  const byId = new Map(players.map((p, i) => [p.pid || i + 1, p]));
  const me = players.find((p) => p.isMe);
  const place = (v, [from, to]) => Math.max(0, Math.min(100, ((v - from) / (to - from)) * 100));
  const out = [];
  frames.forEach((f) => (f.events || []).forEach((e) => {
    const at = e.position;
    if (e.type !== "CHAMPION_KILL" || !at || typeof at.x !== "number") return;
    const victim = byId.get(e.victimId), killer = byId.get(e.killerId) || null; // no killer: a tower or minions
    if (!victim || !me) return;
    let kind = "";
    if (who === "team") kind = victim.teamId === me.teamId ? "death" : "kill";
    else if (victim === me) kind = "death";
    else if (killer === me) kind = "kill";
    else if ((e.assistingParticipantIds || []).some((id) => byId.get(id) === me)) kind = "assist";
    if (kind) out.push({ t: e.timestamp, x: place(at.x, map.x), y: 100 - place(at.y, map.y), kind, killer, victim });
  }));
  return out.sort((a, b) => a.t - b.t);
}

function setKillMap(change) {
  Object.assign(KILL_MAP, change);
  refreshMatchBody(MATCH_VIEW.openKey);
}

function killMapHtml(m, players) {
  const wait = timelineWaitHtml(m);
  if (wait) return wait;
  const map = KILL_MAPS[m.map] || KILL_MAPS["Summoner's Rift"];
  const { frames } = TIMELINES[m.gameId];
  const all = killMapModel(frames, players, map, KILL_MAP.who);
  if (!killMapModel(frames, players, map, "team").length) {
    return `<p class="mh-note">${players.some((p) => p.k) ? "This timeline came without the places of the kills. They are there while the League client is open on the same server." : "Nobody was killed in this game."}</p>`;
  }
  const end = frames[frames.length - 1].timestamp / 60000;
  const phases = KILL_PHASES.filter(([, from]) => from < end);
  const now = phases.find(([, from, to]) => from === KILL_MAP.from && to === KILL_MAP.to) || phases[0];
  const shown = all.filter((k) => k.t >= now[1] * 60000 && (!now[2] || k.t < now[2] * 60000));
  const mine = KILL_MAP.who === "me";
  const words = { kill: mine ? "Kills" : "Enemy deaths", assist: "Assists", death: mine ? "Deaths" : "Deaths of your team" };
  const text = (k) => `${clockText(k.t)}: ${k.killer ? k.killer.champion : "A tower or minions"} killed ${k.victim.champion}`;
  const pill = (on, click, label) => `<button type="button" class="${on ? "active" : ""}" aria-pressed="${on}" onclick="setKillMap(${click})">${label}</button>`;
  const dots = shown.map((k) => `<i class="km-dot is-${k.kind}" style="left:${k.x.toFixed(1)}%;top:${k.y.toFixed(1)}%" title="${escapeHtml(text(k))}"></i>`).join("");
  const list = shown.map((k) => {
    const other = mine && k.kind === "kill" ? k.victim : mine && k.kind === "death" ? k.killer : k.victim;
    const what = { kill: mine ? "killed" : "enemy died:", assist: "helped kill", death: mine ? "died to" : "team lost" }[k.kind];
    return `<li class="is-${k.kind}"><b>${clockText(k.t)}</b><i class="km-dot is-${k.kind}"></i><span>${what} ${escapeHtml(other ? other.champion : "a tower or minions")}</span></li>`;
  }).join("");
  return `
    <div class="km-bar">
      <div class="km-pills">${pill(mine, "{who:'me'}", "You")}${pill(!mine, "{who:'team'}", "Both teams")}</div>
      <div class="km-pills">${phases.map((p) => pill(p === now, `{from:${p[1]},to:${p[2]}}`, p[0])).join("")}</div>
    </div>
    <div class="km-body">
      <div class="km-map"><img src="${DDRAGON_CDN}/${lolDdragonVersion()}/img/map/map${map.id}.png" alt="Map of ${escapeHtml(m.map || "Summoner's Rift")}">${dots}</div>
      <div class="km-side">
        <div class="km-legend">${["kill", "assist", "death"].filter((k) => mine || k !== "assist").map((k) => `<span><i class="km-dot is-${k}"></i>${words[k]} <b>${shown.filter((x) => x.kind === k).length}</b></span>`).join("")}</div>
        ${list ? `<ol class="km-list">${list}</ol>` : `<p class="mh-note">Nothing in this part of the game.</p>`}
      </div>
    </div>`;
}

function matchTimelineHtml(m, players) {
  const wait = timelineWaitHtml(m);
  if (wait) return wait;
  const entry = TIMELINES[m.gameId];
  const model = matchTimelineModel(entry.frames, players, isRiftMatch(m));
  const num = (v) => `<td class="${v > 0 ? "up" : v < 0 ? "down" : ""}">${signedNumber(v)}</td>`;
  const foe = model.foe;
  const table = `
    <table class="pg-table mh-tl-table"><thead><tr><th>Time</th><th>Team gold</th>${foe ? `<th>Your gold</th><th>Your CS</th><th>Your XP</th>` : ""}</tr></thead>
    <tbody>${model.rows.map((r) => `<tr><td>${r.label}</td>${num(r.x.gold)}${foe ? (r.x.lane ? num(r.x.lane.gold) + num(r.x.lane.cs) + num(r.x.lane.xp) : "<td>-</td><td>-</td><td>-</td>") : ""}</tr>`).join("")}</tbody></table>`;
  const visits = model.visits.map((v) => {
    const counts = new Map();
    v.items.forEach((id) => counts.set(id, (counts.get(id) || 0) + 1));
    return `<div class="mh-tl-visit"><div>${Array.from(counts).map(([id, n]) => `<span><img src="${lolItemIconUrl(id)}" alt="" data-item-tip="${id}" title="${escapeHtml(lolItemName(id))}" onerror="this.style.opacity='0.2'">${n > 1 ? `<b>${n}</b>` : ""}</span>`).join("")}</div><small>${clockText(v.t)}</small></div>`;
  }).join("");
  const skills = model.skills.length
    ? `<section><h4>Skill order</h4><div class="mh-tl-skills">${["Q", "W", "E", "R"].map((key, i) => `<b>${key}</b>${Array.from({ length: 18 }, (_, level) => (model.skills[level] === i + 1 ? `<span class="on">${level + 1}</span>` : "<span></span>")).join("")}`).join("")}</div></section>`
    : "";
  return `
    <section><h4>Gold lead</h4>${goldChartHtml(model)}</section>
    <div class="mh-tl-pair">
      <section><h4>${foe ? `Leads (you against ${escapeHtml(foe.champion)})` : "Leads"}</h4>${table}</section>
      ${skills}
    </div>
    ${visits ? `<section><h4>Your purchases</h4><div class="mh-tl-visits">${visits}</div></section>` : ""}`;
}

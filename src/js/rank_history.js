// ============================================================================
// League of Customs - Rank over time
// Riot only tells a player's rank right now, so the app writes it down each time a profile is
// loaded and the rank has changed. The line starts on the day the app first saw the player.
// ============================================================================

const RANK_HISTORY_KEY = "loc_rank_history";
const RANK_HISTORY_PLAYERS = 25;
const RANK_HISTORY_POINTS = 300;
const RANK_LADDER = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND"];

// LP counted from Iron IV 0 LP. Master and above share one ladder. null when unranked.
function rankPoints(tier, division, lp) {
  const t = String(tier || "").toUpperCase();
  const points = Number(lp) || 0;
  if (APEX_TIERS.includes(t)) return RANK_LADDER.length * 400 + points;
  const i = RANK_LADDER.indexOf(t);
  const div = Number(division) || { I: 1, II: 2, III: 3, IV: 4 }[String(division || "").toUpperCase()];
  return i < 0 || !div ? null : i * 400 + (4 - div) * 100 + points;
}

function loadRankHistory() {
  try {
    const all = JSON.parse(localStorage.getItem(RANK_HISTORY_KEY) || "{}");
    return all && typeof all === "object" && !Array.isArray(all) ? all : {};
  } catch (e) {
    return {};
  }
}

// Only for an answer that was just loaded, never for a profile shown from the cache.
function recordRankHistory(d, now) {
  if (!d || !d.puuid || d.ranksKnown === false) return;
  const all = loadRankHistory();
  const mine = all[d.puuid] || { solo: [], flex: [] };
  let changed = false;
  [["solo", d.soloTier, d.soloDivision, d.soloLP], ["flex", d.flexTier, d.flexDivision, d.flexLP]].forEach(([q, tier, division, lp]) => {
    if (rankPoints(tier, division, lp) === null) return;
    const list = mine[q];
    const last = list[list.length - 1];
    const t = String(tier).toUpperCase(), n = Number(lp) || 0;
    if (last && last[1] === t && String(last[2]) === String(division) && last[3] === n) return;
    list.push([now || Date.now(), t, division, n]);
    if (list.length > RANK_HISTORY_POINTS) list.shift();
    changed = true;
  });
  if (!changed) return;
  delete all[d.puuid]; // the newest player goes last, the longest untouched is dropped first
  all[d.puuid] = mine;
  const ids = Object.keys(all);
  ids.slice(0, Math.max(0, ids.length - RANK_HISTORY_PLAYERS)).forEach((id) => delete all[id]);
  safeLocalStorageSet(RANK_HISTORY_KEY, JSON.stringify(all));
}

function rankHistoryHtml(puuid, queue) {
  const list = ((loadRankHistory()[puuid] || {})[queue] || []).map(([t, tier, division, lp]) => ({ t, points: rankPoints(tier, division, lp), text: `${rankLabel(tier, division)} ${lp} LP` }));
  if (list.length < 2) return "";
  const W = 240, H = 46, pad = 6;
  const first = list[0], last = list[list.length - 1];
  const lo = Math.min(...list.map((p) => p.points)), hi = Math.max(...list.map((p) => p.points));
  const x = (i) => pad + (i / (list.length - 1)) * (W - 2 * pad);
  const y = (p) => pad + ((hi - p) / Math.max(1, hi - lo)) * (H - 2 * pad);
  const diff = last.points - first.points;
  const day = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const gap = (W - 2 * pad) / (list.length - 1);
  return `
    <div class="ov-lp">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${list.length} ranks seen, from ${first.text} to ${last.text}">
        <polyline points="${list.map((p, i) => `${x(i).toFixed(1)},${y(p.points).toFixed(1)}`).join(" ")}"/>
        <circle cx="${x(list.length - 1).toFixed(1)}" cy="${y(last.points).toFixed(1)}" r="4"/>
        ${list.map((p, i) => `<rect x="${(x(i) - gap / 2).toFixed(1)}" y="0" width="${gap.toFixed(1)}" height="${H}"><title>${p.text}, ${day(p.t)}</title></rect>`).join("")}
      </svg>
      <small title="First seen: ${first.text}">${diff ? `${diff > 0 ? "+" : "\u2212"}${Math.abs(diff)} LP` : "Same LP"} since ${day(first.t)}</small>
    </div>`;
}

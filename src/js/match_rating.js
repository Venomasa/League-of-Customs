// ============================================================================
// League of Customs - Ratings in the match list, and what each rating is made of
// The formula itself is analyzeGame() in post_game.js. A saved game can be rated once all ten
// players' CS, vision and damage taken are known; games saved by older versions get them here.
// ============================================================================

const RATING_BATCH = 20; // games completed per request
const RATING_RECENT = 20; // newest games rated even when they are not on screen: the average needs them

const RATING_MIN_SECONDS = 300;

const MATCH_RATINGS = {
  known: new WeakMap(), // match -> its rating
  tried: new Set(), // game ids asked for in this session
  busy: false,
};

const hasRatingData = (m) => Array.isArray(m.participants) && m.participants.length >= 4 && m.participants.every((p) => typeof p.visionScore === "number");
// Remakes, Arena and games given up in the first minutes say nothing about how somebody played.
const isRateable = (m) => m.queue !== "Arena" && !isBotMatch(m) && !isRemakeMatch(m) && !(matchSeconds(m) > 0 && matchSeconds(m) < RATING_MIN_SECONDS);

// { score, rank, badge, total } of the profile's owner in a saved game, or null.
function matchRating(m) {
  if (MATCH_RATINGS.known.has(m)) return MATCH_RATINGS.known.get(m);
  if (!isRateable(m) || !hasRatingData(m)) return null;
  const players = matchPlayers(m, null);
  const me = rateMatchPlayers(m, players) ? players.find((p) => p.isMe) : null;
  const rating = me ? { score: me.score, rank: me.rank, badge: me.badge, total: players.length } : null;
  MATCH_RATINGS.known.set(m, rating);
  return rating;
}

function matchRowRatingHtml(m) {
  const r = matchRating(m);
  if (!r) return "";
  return `<span class="pg-score ${pgScoreClass(r.score)}" title="Score from 0 to 10, #${r.rank} of ${r.total} in this game">${r.score.toFixed(1)}</span>${r.badge ? `<span class="pg-badge ${r.badge.toLowerCase()}">${r.badge}</span>` : `<span class="pg-rank">#${r.rank}</span>`}`;
}

// { games, avg } over the games that have a rating.
function averageRating(matches) {
  const scores = matches.map(matchRating).filter(Boolean).map((r) => r.score);
  return { games: scores.length, avg: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null };
}

// Asks the host for the players' missing numbers of the games on screen and the newest ones.
function requestMatchRatings() {
  if (MATCH_RATINGS.busy || !isRiotProxyProfile() || !window.chrome || !window.chrome.webview) return;
  const wanted = filteredMatches().slice(0, visibleMatchesCount).concat(allLoadedMatches.slice(0, RATING_RECENT));
  const ids = Array.from(new Set(wanted.filter((m) => /^[A-Z0-9]{2,6}_\d{5,15}$/.test(m.gameId || "") && isRateable(m) && !hasRatingData(m) && !MATCH_RATINGS.tried.has(m.gameId)).map((m) => m.gameId))).slice(0, RATING_BATCH);
  if (!ids.length) return;
  MATCH_RATINGS.busy = true;
  ids.forEach((id) => MATCH_RATINGS.tried.add(id));
  window.chrome.webview.postMessage(`get-match-players:${currentProfileData.region}|${currentProfileData.puuid}|${ids.join(",")}`);
}

function handleMatchPlayers(data) {
  MATCH_RATINGS.busy = false;
  if (isRiotProxyProfile() && data.puuid === currentProfileData.puuid && (data.matches || []).length) {
    mergeLoadedMatches(data.matches);
    data.matches.forEach((m) => {
      const el = matchElement(m.gameId);
      const game = matchByKey(m.gameId);
      if (el && game) el.querySelector(".mh-rating").innerHTML = matchRowRatingHtml(game);
    });
    renderProfileOverview();
  }
  // The next batch, or the profile opened meanwhile. Riot allows a limited number of requests per minute.
  setTimeout(requestMatchRatings, 1500);
}

// ---------------------------------------------------------------------------
// What the scores of one game are made of
// ---------------------------------------------------------------------------
// The value behind each part, for the tooltip.
function scorePartValue(key, p, team, minutes) {
  const kills = team.reduce((s, x) => s + x.k, 0);
  const damage = team.reduce((s, x) => s + (x.damage || 0), 0);
  return {
    kda: () => `${p.d ? ((p.k + p.a) / p.d).toFixed(2) : "Perfect"} KDA`,
    kp: () => `In ${kills ? Math.round(((p.k + p.a) / kills) * 100) : 0}% of the team's kills`,
    fight: () => `${damage ? Math.round(((p.damage || 0) / damage) * 100) : 0}% of the team's damage, ${matchThousands(Math.round((p.taken || 0) / Math.max(1, p.d)))} damage taken per death`,
    vision: () => (p.vision === null ? "Vision score not known" : `Vision score ${p.vision}`),
    cs: () => `${p.cs} CS${minutes ? ` (${(p.cs / minutes).toFixed(1)}/m)` : ""}`,
    deaths: () => plural(p.d, "death"),
    obj: () => (p.objDmg === null ? "Objective damage not known" : `${matchThousands(p.objDmg)} damage to objectives and towers`),
  }[key]();
}

// Why the badge went to this player and not to the next best of the same team.
function badgeReason(players, badge) {
  const best = players.find((p) => p.badge === badge);
  const next = best && players.filter((p) => p.teamId === best.teamId && p !== best).sort((a, b) => b.score - a.score)[0];
  if (!next) return null;
  const diffs = best.parts
    .map((part, i) => ({ label: part.label, by: part.got - next.parts[i].got }))
    .filter((d) => Math.abs(d.by) >= 0.1)
    .sort((a, b) => Math.abs(b.by) - Math.abs(a.by));
  return { badge, best, next, ahead: diffs.filter((d) => d.by > 0).slice(0, 4), behind: diffs.filter((d) => d.by < 0).slice(0, 3) };
}

function matchScoreBreakdownHtml(m, players) {
  if (!players.some((p) => p.parts)) return `<p class="mh-note">This game is not rated.</p>`;
  const minutes = matchSeconds(m) / 60;
  const list = (diffs) => diffs.map((d) => `${d.label} ${d.by > 0 ? "+" : "\u2212"}${Math.abs(d.by).toFixed(1)}`).join(", ");
  const reasons = ["MVP", "SVP"].map((b) => badgeReason(players, b)).filter(Boolean).map((r) => `
    <p><span class="pg-badge ${r.badge.toLowerCase()}">${r.badge}</span> <b>${escapeHtml(r.best.champion)}</b> ${r.best.score.toFixed(1)}, ahead of <b>${escapeHtml(r.next.champion)}</b> ${r.next.score.toFixed(1)}.
    ${r.ahead.length ? `More points for ${list(r.ahead)}.` : ""} ${r.behind.length ? `Fewer for ${list(r.behind)}.` : ""}</p>`).join("");
  const rows = players.slice().sort((a, b) => a.rank - b.rank).map((p) => {
    const team = players.filter((x) => x.teamId === p.teamId);
    const cells = p.parts.map((part) => part.max
      ? `<td title="${escapeHtml(scorePartValue(part.key, p, team, minutes))}"><span>${part.got.toFixed(1)}<small> / ${part.max.toFixed(1)}</small></span><i class="mh-part"><i style="width:${Math.round((part.got / part.max) * 100)}%"></i></i></td>`
      : `<td title="Not counted for supports">-</td>`).join("");
    return `<tr class="${p.isMe ? "pg-me" : ""} ${p.win ? "win" : "loss"}">
      <td><div class="pg-player"><img class="pg-champ" src="${lolChampionIconUrl(p.championId)}" alt=""><div class="pg-name-wrap"><span class="pg-name">${escapeHtml(p.champion)}</span><span class="pg-role">${escapeHtml(p.name)}</span></div></div></td>
      <td class="mh-score">${matchScoreHtml(p)}</td>${cells}<td>${p.win ? "+0.5" : "-"}</td></tr>`;
  }).join("");
  return `
    <div class="mh-why">${reasons}</div>
    <div class="pg-table-wrap"><table class="pg-table mh-breakdown">
      <thead><tr><th>Player</th><th>Score</th>${players[0].parts.map((p) => `<th>${p.label}</th>`).join("")}<th>Win</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <p class="mh-note">Each part compares the ten players of this game: the best gets all its points, the worst none. Supports are judged more on vision and objectives, less on damage, and not on CS. Hover a cell for the number behind it.</p>`;
}

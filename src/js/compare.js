// ============================================================================
// League of Customs - Two players side by side (Profile > menu > Compare)
// Both are judged by the same number of their latest Summoner's Rift games, counted
// by the same code as the Stats tab. The profile on screen stays open behind it.
// ============================================================================

const COMPARE = { asked: "", other: null, error: "", loading: false };
const COMPARE_MIN_GAMES = 5;

function openCompare() {
  if (!currentProfileData) return;
  Object.assign(COMPARE, { asked: "", other: null, error: "", loading: false });
  const region = document.getElementById("compareRegion");
  region.innerHTML = document.getElementById("profRegionSelect").innerHTML;
  region.value = String(currentProfileData.region || "eune").toLowerCase();
  document.getElementById("compareName").value = "";
  document.getElementById("compareModal").style.display = "flex";
  document.getElementById("profDropdownMenu").style.display = "none";
  drawCompare();
  document.getElementById("compareName").focus();
}

function closeCompare() {
  document.getElementById("compareModal").style.display = "none";
  COMPARE.asked = "";
}

const samePlayer = (a, b) => ["gameName", "tagLine", "region"].every((k) => String(a[k] || "").toLowerCase() === String(b[k] || "").toLowerCase());

function submitCompare() {
  const text = document.getElementById("compareName").value.trim();
  const cut = text.lastIndexOf("#");
  if (cut < 1 || !text.slice(cut + 1).trim() || text.includes("|")) {
    COMPARE.error = "Write the name with its tag, like Name#EUW.";
    return drawCompare();
  }
  compareWith(text.slice(0, cut).trim(), text.slice(cut + 1).trim(), document.getElementById("compareRegion").value);
}

function compareWith(name, tag, region) {
  const player = { gameName: name, tagLine: tag, region };
  Object.assign(COMPARE, { other: null, error: "", loading: false });
  if (samePlayer(player, currentProfileData)) {
    COMPARE.error = "That is the player already open.";
    return drawCompare();
  }
  if (!(window.chrome && window.chrome.webview)) COMPARE.error = "Players can only be loaded in the desktop app.";
  else {
    COMPARE.loading = true;
    COMPARE.asked = `${name}|${tag}|${region}`;
    window.chrome.webview.postMessage("get-compare-profile:" + COMPARE.asked);
  }
  drawCompare();
}

function handleCompare(data) {
  if (data.asked !== COMPARE.asked) return; // closed, or somebody else by now
  COMPARE.loading = false;
  const p = data.profile;
  if (!p || p.error || !p.gameName) COMPARE.error = (p && p.error) || "This player could not be loaded.";
  else COMPARE.other = Object.assign(p, { matches: (p.matches || []).map(fillMatchChampionNames).filter((m) => m && !isCustomMatch(m)) });
  drawCompare();
}

// Games of both: ids of one source are the same for everybody in the game.
function compareTogether(a, b) {
  const theirs = new Map(b.map((m) => [m.gameId, m]));
  const both = a.filter((m) => m.gameId && theirs.has(m.gameId) && !isRemakeMatch(m) && m.queue !== "Arena");
  const team = both.filter((m) => m.win === theirs.get(m.gameId).win);
  return { team: team.length, wins: team.filter((m) => m.win === true).length, against: both.length - team.length, beat: both.filter((m) => m.win === true && theirs.get(m.gameId).win !== true).length };
}

// a, b: { profile, matches }. -> rows [label, text A, text B, 1 when A is better, -1 when B, 0]
function compareModel(a, b) {
  const rift = (list) => summarizeMatches(list, "").games.filter(isRiftMatch);
  const ga = rift(a.matches), gb = rift(b.matches);
  const n = Math.min(ga.length, gb.length, 50);
  const sa = summarizeMatches(ga.slice(0, n), a.profile.puuid), sb = summarizeMatches(gb.slice(0, n), b.profile.puuid);
  const better = (x, y) => (x === null || y === null || isNaN(x) || isNaN(y) || x === y ? 0 : x > y ? 1 : -1);
  const rows = [];
  const rank = (p, q) => {
    const label = rankLabel(p[q + "Tier"], p[q + "Division"]);
    const order = label ? rankPoints(p[q + "Tier"], p[q + "Division"], p[q + "LP"]) : -1;
    return { text: label ? `${label}, ${Number(p[q + "LP"]) || 0} LP` : "Unranked", order };
  };
  [["Ranked Solo/Duo", "solo"], ["Ranked Flex", "flex"]].forEach(([label, q]) => {
    const x = rank(a.profile, q), y = rank(b.profile, q);
    if (x.order >= 0 || y.order >= 0) rows.push([label, x.text, y.text, better(x.order, y.order)]);
  });
  if (n >= COMPARE_MIN_GAMES) {
    const add = (label, of, text) => {
      const x = of(sa), y = of(sb);
      if (x === null && y === null) return;
      rows.push([label, x === null ? "-" : text(x), y === null ? "-" : text(y), better(x, y)]);
    };
    const perMin = (key) => (s) => (s.total.riftMinutes ? s.total[key] / s.total.riftMinutes : null);
    const one = (v) => v.toFixed(1);
    add("Win rate", (s) => tallyWinRate(s.total), (v) => v + "%");
    add("KDA", (s) => (s.total.kills + s.total.assists) / Math.max(1, s.total.deaths), (v) => v.toFixed(2));
    add("Kill participation", (s) => s.killParticipation, (v) => v + "%");
    add("Damage / min", perMin("riftDamage"), (v) => Math.round(v).toLocaleString("en-US"));
    add("CS / min", (s) => tallyCsPerMin(s.total), one);
    add("Control wards per game", (s) => s.total.controlWards / n, one);
    const deaths = [sa, sb].map((s) => s.total.deaths / n);
    rows.push(["Deaths per game", one(deaths[0]), one(deaths[1]), better(deaths[1], deaths[0])]);
  }
  return { n, rows, champs: [sa.champions.slice(0, 5), sb.champions.slice(0, 5)], together: compareTogether(a.matches, b.matches) };
}

function drawCompare() {
  const box = document.getElementById("compareBody");
  const me = currentProfileData;
  if (!box || !me) return;
  const saved = getFavoriteProfiles().concat(_lcuMe ? [{ name: _lcuMe.gameName, tag: _lcuMe.tagLine, region: _lcuMe.region }] : [])
    .filter((f, i, all) => f.name && !samePlayer({ gameName: f.name, tagLine: f.tag, region: f.region }, me) && all.findIndex((x) => x.name === f.name && x.tag === f.tag) === i);
  document.getElementById("compareSaved").innerHTML = saved.slice(0, 8).map((f) => `
    <button type="button" data-name="${escapeHtml(f.name)}" data-tag="${escapeHtml(f.tag)}" data-region="${escapeHtml(String(f.region || "eune").toLowerCase())}" onclick="compareWith(this.dataset.name, this.dataset.tag, this.dataset.region)">${escapeHtml(f.name)}</button>`).join("");
  if (COMPARE.loading) return void (box.innerHTML = `<p class="cmp-note">Loading the player...</p>`);
  if (COMPARE.error) return void (box.innerHTML = `<p class="cmp-note is-error">${escapeHtml(COMPARE.error)}</p>`);
  if (!COMPARE.other) return void (box.innerHTML = `<p class="cmp-note">Write a player's name and tag${saved.length ? ", or choose one of the saved" : ""}.</p>`);

  const c = compareModel({ profile: me, matches: allLoadedMatches }, { profile: COMPARE.other, matches: COMPARE.other.matches });
  const head = (p) => `<div class="cmp-player"><img src="${escapeHtml(p.iconUrl || "")}" alt="" onerror="this.style.visibility='hidden'"><b>${escapeHtml(p.gameName)}</b><small>#${escapeHtml(p.tagLine)}${p.level ? `, level ${p.level}` : ""}</small></div>`;
  const champs = (list) => list.map((x) => `<span class="cmp-champ" title="${escapeHtml(x.name)}">${statsChampIconHtml(x.name, x.id, 34)}<b>${winRateHtml(x)}</b><small>${x.games}</small></span>`).join("");
  const t = c.together;
  const met = [t.team ? `${plural(t.team, "game")} in the same team, ${t.wins} won` : "", t.against ? `${plural(t.against, "game")} against each other, ${escapeHtml(me.gameName)} won ${t.beat}` : ""].filter(Boolean).join(". ");
  box.innerHTML = `
    <div class="cmp-head">${head(me)}<span>vs</span>${head(COMPARE.other)}</div>
    <div class="cmp-rows">${c.rows.map(([label, x, y, who]) => `<b class="${who > 0 ? "is-better" : ""}">${x}</b><span>${label}</span><b class="${who < 0 ? "is-better" : ""}">${y}</b>`).join("")}</div>
    ${c.n >= COMPARE_MIN_GAMES ? `<div class="cmp-champs"><div>${champs(c.champs[0])}</div><span>Most played</span><div>${champs(c.champs[1])}</div></div>` : ""}
    <p class="cmp-note">${c.n >= COMPARE_MIN_GAMES ? `The last ${c.n} Summoner's Rift games of each.` : `Fewer than ${COMPARE_MIN_GAMES} Summoner's Rift games of one of them are loaded, so only the ranks are compared.`}${met ? ` ${met}.` : ""}</p>`;
}

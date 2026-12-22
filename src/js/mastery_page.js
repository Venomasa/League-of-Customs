// ============================================================================
// League of Customs - Champion mastery page (Profile > Overview > All champions)
// The overview shows the six best. This page asks for the whole list once:
// from the League client when it is open, else Riot's API or championmastery.gg.
// ============================================================================

const MASTERY_VIEW = { search: "", role: "All", sort: "points", missing: false, loading: false, error: "" };
const MASTERY_ROLES = ["All", "Assassin", "Fighter", "Mage", "Marksman", "Support", "Tank"];
const MASTERY_SORTS = {
  points: { label: "Most points", by: (a, b) => b.points - a.points },
  level: { label: "Highest level", by: (a, b) => b.level - a.level || b.points - a.points },
  recent: { label: "Last played", by: (a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0) || b.points - a.points },
  next: { label: "Closest to next level", by: (a, b) => masteryProgress(b) - masteryProgress(a) || b.points - a.points },
  name: { label: "Name", by: (a, b) => a.name.localeCompare(b.name) },
};

// 0 to 1 towards the next level, -1 when the source did not say.
function masteryProgress(c) {
  return c.need > 0 ? Math.max(0, Math.min(1, c.since / c.need)) : -1;
}

function masteryTotals(list) {
  return {
    points: list.reduce((s, c) => s + c.points, 0),
    score: list.reduce((s, c) => s + c.level, 0), // the client calls this the mastery score
    champions: list.length,
    ten: list.filter((c) => c.level >= 10).length,
  };
}

function openMasteryPage() {
  if (!currentProfileData) return;
  Object.assign(MASTERY_VIEW, { search: "", role: "All", sort: "points", missing: false });
  switchProfileSubTab("mastery");
  if (!profileMastery || !profileMastery.full) requestFullMastery();
  renderMasteryPage();
  const page = document.getElementById("pageProfile");
  if (page) page.scrollTop = 0;
  window.scrollTo(0, 0);
}

function requestFullMastery() {
  const p = currentProfileData;
  if (!p || !(window.chrome && window.chrome.webview)) return;
  MASTERY_VIEW.loading = true;
  MASTERY_VIEW.error = "";
  window.chrome.webview.postMessage(
    "get-mastery-full:" + JSON.stringify({ puuid: p.puuid || "", name: p.gameName || "", tag: p.tagLine || "", region: p.region || "" }),
  );
}

function retryFullMastery() {
  requestFullMastery();
  renderMasteryPage();
}

// Called for every new profile.
function resetMasteryPage() {
  MASTERY_VIEW.loading = false;
  MASTERY_VIEW.error = "";
  if (currentProfileSubTab === "mastery") switchProfileSubTab("overview");
}

function handleFullMastery(data) {
  const p = currentProfileData;
  if (!p || String(data.gameName || "").toLowerCase() !== String(p.gameName || "").toLowerCase()) return;
  if (data.tagLine && String(data.tagLine).toLowerCase() !== String(p.tagLine || "").toLowerCase()) return;
  MASTERY_VIEW.loading = false;
  const list = normalizeMastery(data.champions);
  if (list.length) profileMastery = { list, error: "", full: true };
  else MASTERY_VIEW.error = data.error || "The full list could not be loaded.";
  renderProfileOverview();
  renderMasteryPage();
}

function masteryAgo(ms) {
  if (!ms) return "";
  const days = Math.floor((Date.now() - ms) / 86400000);
  if (days < 1) return "Today";
  if (days < 31) return days === 1 ? "Yesterday" : `${days} days ago`;
  if (days < 365) return plural(Math.floor(days / 30.4), "month") + " ago";
  return plural(Math.floor(days / 365), "year") + " ago";
}

function masteryNumber(n) {
  return Number(n).toLocaleString("en-US");
}

// 11,503,000 -> "11.5M"
function masteryShort(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 1 : 2) + "M";
  return n >= 1e4 ? Math.round(n / 1000) + "k" : masteryNumber(n);
}

function masteryBarHtml(c) {
  const done = masteryProgress(c);
  if (done < 0) return "";
  const ready = done >= 1;
  const text = ready
    ? c.marksNeeded ? `${Math.min(c.marks, c.marksNeeded)} of ${plural(c.marksNeeded, "mark")}` : "Needs marks"
    : `${masteryNumber(c.need - c.since)} to level ${c.level + 1}`;
  const title = ready
    ? "Enough points for the next level. It also needs Marks of Mastery, earned with good grades."
    : `${masteryNumber(c.since)} of ${masteryNumber(c.need)} points`;
  return `<span class="mp-bar ${ready ? "is-ready" : ""}" title="${title}"><i><i style="width:${Math.round(done * 100)}%"></i></i><small>${text}</small></span>`;
}

function masteryTopHtml(list) {
  return list
    .slice(0, 3)
    .map((c, i) => {
      const champ = lolChampionById(c.id);
      const key = champ ? String(champ.id).replace(/[^A-Za-z0-9]/g, "") : "";
      return `
      <article class="mp-top mp-top-${i + 1}"${key ? ` style="--art:url('https://ddragon.leagueoflegends.com/cdn/img/champion/centered/${key}_0.jpg')"` : ""}>
        <img class="mp-crest" src="${getMasteryCrestUrl(c.level)}" alt="" onerror="this.remove()" />
        <div class="mp-top-text">
          <h4>${escapeHtml(c.name)}</h4>
          <span><b>Level ${c.level}</b>${masteryNumber(c.points)} points</span>
          ${masteryBarHtml(c)}
          ${c.lastPlayed ? `<small class="mp-when">Played ${masteryAgo(c.lastPlayed).toLowerCase()}</small>` : ""}
        </div>
      </article>`;
    })
    .join("");
}

function masteryCardHtml(c) {
  if (!c.points) {
    return `<div class="mp-card is-missing">${statsChampIconHtml(c.name, c.id, 48)}<span class="mp-card-main"><b>${escapeHtml(c.name)}</b><small>Not played yet</small></span></div>`;
  }
  return `
    <div class="mp-card">
      ${statsChampIconHtml(c.name, c.id, 48)}
      <span class="mp-card-main">
        <b>${escapeHtml(c.name)}</b>
        <small>${masteryNumber(c.points)} points</small>
      </span>
      <span class="mp-card-side">
        <span class="mp-level" title="Mastery level ${c.level}"><img src="${getMasteryCrestUrl(c.level)}" alt="" height="30" loading="lazy" onerror="this.remove()" /><b>${c.level}</b></span>
        ${c.lastPlayed ? `<small title="Last played ${new Date(c.lastPlayed).toLocaleDateString("en-GB")}">${masteryAgo(c.lastPlayed)}</small>` : ""}
      </span>
      ${masteryBarHtml(c)}
    </div>`;
}

// Champions of the roster without any points.
function masteryMissing(list) {
  const have = new Set(list.map((c) => c.id));
  return LOL_DATA.champions
    .filter((c) => !have.has(Number(c.key)))
    .map((c) => ({ id: Number(c.key), name: c.name, level: 0, points: 0 }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function filteredMastery(list) {
  const q = MASTERY_VIEW.search.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  const pool = MASTERY_VIEW.missing ? masteryMissing(list) : list.slice().sort(MASTERY_SORTS[MASTERY_VIEW.sort].by);
  return pool.filter((c) => {
    if (q && !c.name.toLowerCase().replace(/[^a-z0-9]/g, "").includes(q)) return false;
    if (MASTERY_VIEW.role === "All") return true;
    const champ = lolChampionById(c.id);
    return !!champ && (champ.roles || []).includes(MASTERY_VIEW.role);
  });
}

function setMasteryView(change) {
  Object.assign(MASTERY_VIEW, change);
  renderMasteryList();
}

// Only the list: typing in the search box must not lose the cursor.
function renderMasteryList() {
  const box = document.getElementById("masteryList");
  if (!box || !profileMastery) return;
  const rows = filteredMastery(profileMastery.list);
  box.innerHTML = rows.length ? rows.map(masteryCardHtml).join("") : `<div class="ov-empty">No champion matches.</div>`;
  const count = document.getElementById("masteryCount");
  if (count) count.textContent = plural(rows.length, "champion");
  document.querySelectorAll("#masteryRoles button").forEach((b) => b.classList.toggle("active", b.dataset.role === MASTERY_VIEW.role));
  const missing = document.getElementById("masteryMissing");
  if (missing) missing.classList.toggle("active", MASTERY_VIEW.missing);
  const sort = document.getElementById("masterySort");
  if (sort) sort.disabled = MASTERY_VIEW.missing;
}

function renderMasteryPage() {
  const box = document.getElementById("profMasteryContent");
  if (!box || !currentProfileData || currentProfileSubTab !== "mastery") return;
  const list = (profileMastery && profileMastery.list) || [];
  const full = !!(profileMastery && profileMastery.full);
  const head = `
    <div class="mp-head">
      <button type="button" class="mp-back" onclick="switchProfileSubTab('overview')"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>Overview</button>
      <h3>Champion mastery</h3>
    </div>`;
  if (!list.length) {
    box.innerHTML = head + `<div class="mp-note">${MASTERY_VIEW.loading || !profileMastery ? "Loading mastery..." : escapeHtml(MASTERY_VIEW.error || profileMastery.error || "No mastery data found.")}</div>`;
    return;
  }
  const t = masteryTotals(list);
  const stat = (label, value, title) => `<div class="mp-stat"${title ? ` title="${title}"` : ""}><b>${value}</b><span>${label}</span></div>`;
  let note = "";
  if (!full) {
    note = MASTERY_VIEW.loading
      ? `<div class="mp-note">Showing the top ${list.length}. Loading the rest...</div>`
      : `<div class="mp-note">Showing the top ${list.length} only. ${escapeHtml(MASTERY_VIEW.error)} <button type="button" onclick="retryFullMastery()">Try again</button></div>`;
  }
  box.innerHTML = `
    ${head}
    <div class="mp-tops">${masteryTopHtml(list)}</div>
    ${full ? `<div class="mp-stats">
      ${stat("Total points", masteryShort(t.points), masteryNumber(t.points))}
      ${stat("Mastery score", masteryNumber(t.score), "All mastery levels added up")}
      ${stat("Champions played", `${t.champions}<small> / ${Math.max(LOL_DATA.champions.length, t.champions)}</small>`)}
      ${stat("Level 10 or higher", t.ten)}
    </div>` : ""}
    ${note}
    <div class="mp-tools">
      <input type="search" id="masterySearch" placeholder="Search champions" aria-label="Search champions" autocomplete="off" spellcheck="false" value="${escapeHtml(MASTERY_VIEW.search)}" oninput="setMasteryView({ search: this.value })" />
      <div class="mp-roles" id="masteryRoles">${MASTERY_ROLES.map((r) => `<button type="button" data-role="${r}" onclick="setMasteryView({ role: '${r}' })">${r}</button>`).join("")}</div>
      ${full ? `<button type="button" class="mp-toggle" id="masteryMissing" onclick="setMasteryView({ missing: !MASTERY_VIEW.missing })">Not played</button>` : ""}
      <span id="masteryCount"></span>
      <select id="masterySort" class="mp-sort" aria-label="Sort by" onchange="setMasteryView({ sort: this.value })">${Object.keys(MASTERY_SORTS).map((k) => `<option value="${k}"${k === MASTERY_VIEW.sort ? " selected" : ""}>${MASTERY_SORTS[k].label}</option>`).join("")}</select>
    </div>
    <div class="mp-list" id="masteryList"></div>`;
  renderMasteryList();
}

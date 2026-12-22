// ============================================================================
// League of Customs - Find a game by its match ID
// Accepts "EUN1_4043165277" or only the number. A game that is not in the loaded list is
// fetched and shown alone; it never joins the list, so it cannot change the statistics.
// ============================================================================

const MATCH_PLATFORMS = {
  EUN1: "eune", EUW1: "euw", NA1: "na", KR: "kr", LA1: "lan", LA2: "las", OC1: "oce", TR1: "tr", RU: "ru",
  BR1: "br", JP1: "jp", ME1: "me", SG2: "sg", TW2: "tw", VN2: "vn", PH2: "sg", TH2: "sg",
};

const isRiotMatchId = (id) => /^[A-Z0-9]{2,6}_\d{5,15}$/.test(id || "");

// The game's own server; it can differ from the profile's.
function matchRegion(id) {
  return MATCH_PLATFORMS[String(id || "").split("_")[0]] || (currentProfileData && currentProfileData.region) || "";
}

// What the user typed -> a full match ID, or "". Images show it as "Match ID EUN1_...".
function parseMatchId(text, region) {
  const clean = String(text || "").toUpperCase();
  const full = clean.match(/\b([A-Z]{2,4}\d?)[_\s-]+(\d{5,15})\b/);
  if (full && MATCH_PLATFORMS[full[1]]) return `${full[1]}_${full[2]}`;
  const number = clean.match(/^[^\dA-Z]*(\d{5,15})\s*$/);
  const platform = Object.keys(MATCH_PLATFORMS).find((p) => MATCH_PLATFORMS[p] === String(region || "").toLowerCase());
  return number && platform ? `${platform}_${number[1]}` : "";
}

function matchQueueName(queueId, mode, mapId) {
  return lolQueueLabel(queueId, mode, mapId);
}

// A full scoreboard -> the same shape as a game of the list, seen by the profile's player when they
// played in it, else by the first winner (viewedAs).
function matchFromDetail(id, data, profile) {
  const queue = matchQueueName(data.queueId, data.gameMode, data.mapId);
  const rows = matchPlayers({ participants: [], queue }, data);
  if (!rows.length) return null;
  const same = (a, b) => !!a && String(a).toLowerCase() === String(b || "").toLowerCase();
  const own = profile && (rows.find((p) => p.puuid && p.puuid === profile.puuid) || rows.find((p) => same(p.name, profile.gameName) && same(p.tag, profile.tagLine)));
  const me = own || rows.find((p) => p.win) || rows[0];
  const m = {
    gameId: id,
    createdAt: data.gameCreation ? new Date(data.gameCreation).toISOString() : "",
    durationSec: data.gameDuration || 0,
    queue,
    queueId: data.queueId,
    gameType: data.gameMode || "CLASSIC",
    map: data.mapId === 12 ? "Howling Abyss" : "Summoner's Rift",
    win: me.win,
    championId: me.championId, championName: me.champion, championLevel: me.level, position: me.role || "",
    kills: me.k, deaths: me.d, assists: me.a, cs: me.cs || 0, gold: me.gold || 0, damageDealt: me.damage || 0, damageTaken: me.taken || 0,
    items: me.items, spell1Id: me.spells[0], spell2Id: me.spells[1], primaryRune: me.keystone, subRuneStyle: me.subStyle,
    participants: rows.map((p) => ({
      gameName: p.name, tagLine: p.tag, puuid: p.puuid, championId: p.championId, championName: p.champion, teamId: p.teamId, win: p.win,
      kills: p.k, deaths: p.d, assists: p.a, totalDamageDealtToChampions: p.damage || 0, goldEarned: p.gold || 0, items: p.items, position: p.role || "",
      ...Object.fromEntries([["cs", p.cs], ["damageTaken", p.taken], ["visionScore", p.vision], ["objectiveDamage", p.objDmg], ["questItem", p.questItem]].filter((x) => x[1] !== null)),
    })),
  };
  if (typeof data.remake === "boolean") m.remake = data.remake;
  if (me.questItem !== null) m.questItem = me.questItem;
  if (me.runes) m.runes = me.runes;
  if (!own) m.viewedAs = { name: me.name, tag: me.tag };
  return m;
}

function findMatch(e) {
  if (e) e.preventDefault();
  const input = document.getElementById("matchIdInput");
  const typed = input ? input.value.trim() : "";
  if (!typed) return clearMatchSearch();
  const id = parseMatchId(typed, currentProfileData && currentProfileData.region);
  if (!id) return showToast("That is not a match ID. Example: EUN1_4043165277");
  const loaded = allLoadedMatches.find((m) => m.gameId === id);
  setMatchFilter({ queue: "ALL", champ: "", find: { id, status: loaded ? "found" : "loading", match: loaded || null } });
  if (loaded) return toggleMatch(id);
  MATCH_VIEW.details[id] = { status: "loading", data: null };
  askMatchDetail(id, "");
}

function finishMatchSearch(data) {
  const find = MATCH_VIEW.find;
  find.match = data ? matchFromDetail(find.id, data, currentProfileData) : null;
  find.status = find.match ? "found" : "failed";
  if (find.match) fillMatchChampionNames(find.match);
  if (find.match && isCustomMatch(find.match) && (find.match.viewedAs || !ownsProfile(currentProfileData))) {
    find.match = null;
    find.status = "private";
  }
  renderMatchCards();
  if (find.match) toggleMatch(find.id);
}

function clearMatchSearch() {
  const input = document.getElementById("matchIdInput");
  if (input) input.value = "";
  if (MATCH_VIEW.find) setMatchFilter({});
}

function renderMatchFindNote() {
  const box = document.getElementById("matchFindNote");
  if (!box) return;
  const find = MATCH_VIEW.find;
  box.style.display = find ? "flex" : "none";
  if (!find) return;
  const seen = find.match && find.match.viewedAs;
  const text = find.status === "loading"
    ? `Looking for ${find.id}...`
    : find.status === "failed"
      ? `No game was found with the ID ${find.id}.`
      : find.status === "private"
      ? `${find.id} is a custom game of other players. Riot only lets apps show those to the players themselves.`
      : seen
        ? `${find.id}: this player was not in it, so it is shown as ${seen.name} played it.`
        : `Showing ${find.id}.`;
  box.innerHTML = `<span>${escapeHtml(text)}</span><button type="button" onclick="clearMatchSearch()">Show all games</button>`;
}

// The ID in the open game: a click copies it.
function matchIdButton(m) {
  if (!isRiotMatchId(m.gameId)) return "";
  return `<button type="button" class="mh-id" onclick="copyContact('${m.gameId}', 'Match ID copied')" title="Copy the match ID">ID ${m.gameId}</button>`;
}

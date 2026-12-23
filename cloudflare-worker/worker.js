/**
 * League of Customs — Cloudflare Worker Proxy for Riot Games API
 * Secure, Serverless, Edge-Cached Proxy for League of Customs Desktop Companion
 * 
 * Instructions:
 * 1. Deploy this Worker to Cloudflare (Workers & Pages).
 * 2. Add an encrypted secret named `RIOT_API_KEY` in Settings -> Variables and Secrets.
 * 3. Copy your worker URL (e.g. https://league-of-customs-proxy.your-subdomain.workers.dev)
 *    and paste it into League of Customs Settings.
 */

// Region and Route Mappings
const PLATFORM_ROUTES = {
  eune: "eun1",
  eun1: "eun1",
  euw: "euw1",
  euw1: "euw1",
  na: "na1",
  na1: "na1",
  kr: "kr",
  br: "br1",
  br1: "br1",
  lan: "la1",
  la1: "la1",
  las: "la2",
  la2: "la2",
  oce: "oc1",
  oc1: "oc1",
  tr: "tr1",
  tr1: "tr1",
  ru: "ru",
  jp: "jp1",
  jp1: "jp1",
  me: "me1",
  me1: "me1",
  ph: "ph2",
  ph2: "ph2",
  sg: "sg2",
  sg2: "sg2",
  th: "th2",
  th2: "th2",
  tw: "tw2",
  tw2: "tw2",
  vn: "vn2",
  vn2: "vn2"
};

const REGIONAL_ROUTES = {
  eun1: "europe",
  euw1: "europe",
  tr1: "europe",
  ru: "europe",
  me1: "europe",
  na1: "americas",
  br1: "americas",
  la1: "americas",
  la2: "americas",
  oc1: "americas",
  kr: "asia",
  jp1: "asia",
  ph2: "sea",
  sg2: "sea",
  th2: "sea",
  tw2: "sea",
  vn2: "sea"
};

const TIER_VALUES = {
  IRON: 0,
  BRONZE: 400,
  SILVER: 800,
  GOLD: 1200,
  PLATINUM: 1600,
  EMERALD: 2000,
  DIAMOND: 2400,
  MASTER: 2800,
  GRANDMASTER: 3100,
  CHALLENGER: 3400
};

const DIVISION_VALUES = {
  IV: 0,
  III: 100,
  II: 200,
  I: 300,
  "4": 0,
  "3": 100,
  "2": 200,
  "1": 300
};

// LEGACY shared token. It ships inside every old copy of the desktop app, so it is public.
// New clients register once (POST /api/register) and get their own signed install token,
// which is rate-limited on its own and can be revoked. Turn the shared token off with the
// Worker variable LEGACY_TOKEN_DISABLED = "1" once old app versions are gone.
// Set CLIENT_SECRET_TOKEN as a Worker secret to rotate it without editing code.
const CLIENT_SECRET_TOKEN = "loc_secure_tok_9b2f41d7e8";

// Install tokens look like "<installId>.<signature>". The installId is 32 hex chars chosen by
// the client; the signature is HMAC-SHA256(INSTALL_TOKEN_SECRET, installId) in base64url.
const INSTALL_ID_RE = /^[a-f0-9]{32}$/;
const INSTALL_TOKEN_RE = /^([a-f0-9]{32})\.([A-Za-z0-9_-]{43})$/;

let _hmacKeyPromise = null;
let _hmacKeySecret = null;
function getHmacKey(secret) {
  if (!_hmacKeyPromise || _hmacKeySecret !== secret) {
    _hmacKeySecret = secret;
    _hmacKeyPromise = crypto.subtle.importKey(
      "raw", new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]
    );
  }
  return _hmacKeyPromise;
}

function toBase64Url(bytes) {
  let bin = "";
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text) {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function signInstallId(installId, secret) {
  const key = await getHmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(installId));
  return installId + "." + toBase64Url(sig);
}

// Returns the installId when the token is valid, otherwise null. crypto.subtle.verify
// compares in constant time.
async function verifyInstallToken(token, secret) {
  if (!token || !secret) return null;
  const m = INSTALL_TOKEN_RE.exec(token);
  if (!m) return null;
  try {
    const key = await getHmacKey(secret);
    const ok = await crypto.subtle.verify("HMAC", key, fromBase64Url(m[2]), new TextEncoder().encode(m[1]));
    return ok ? m[1] : null;
  } catch {
    return null;
  }
}

function isRevokedInstall(installId, env) {
  const list = String(env.REVOKED_INSTALLS || "");
  if (!list) return false;
  return list.split(",").some(x => x.trim() === installId);
}

// The desktop app calls this Worker from native code, so browsers never need CORS access.
// Leaving CORS closed stops random websites from spending the Riot API quota.
const CORS_HEADERS = {};

// Edge-cache lifetimes (seconds) for Riot responses. Finished matches never change.
const RIOT_CACHE_TTL = {
  match: 7 * 24 * 3600,
  matchIds: 120,
  account: 3600,
  summoner: 600,
  league: 120,
  mastery: 600,
  spectator: 15,
  other: 60
};

function riotCacheTtl(endpointUrl) {
  if (/\/lol\/match\/v5\/matches\/[A-Z0-9]+_\d+(\/timeline)?$/i.test(endpointUrl)) return RIOT_CACHE_TTL.match;
  if (endpointUrl.includes("/matches/by-puuid/")) return RIOT_CACHE_TTL.matchIds;
  if (endpointUrl.includes("/riot/account/")) return RIOT_CACHE_TTL.account;
  if (endpointUrl.includes("/summoner/")) return RIOT_CACHE_TTL.summoner;
  if (endpointUrl.includes("/league/")) return RIOT_CACHE_TTL.league;
  if (endpointUrl.includes("champion-mastery")) return RIOT_CACHE_TTL.mastery;
  if (endpointUrl.includes("/spectator/")) return RIOT_CACHE_TTL.spectator;
  return RIOT_CACHE_TTL.other;
}

async function limitWith(binding, key) {
  // Optional Cloudflare rate-limit bindings (see wrangler.toml). Skipped when not configured.
  if (!binding || typeof binding.limit !== "function") return false;
  try {
    const { success } = await binding.limit({ key });
    return !success;
  } catch {
    return false;
  }
}

function clientIp(request) {
  return request.headers.get("CF-Connecting-IP") || "unknown";
}

// Every caller is limited per IP. Install-token callers are also limited per install, so one
// leaked token cannot burn the whole quota, and it can be revoked with REVOKED_INSTALLS.
async function isRateLimited(request, env, installId) {
  if (await limitWith(env.RATE_LIMITER, "ip:" + clientIp(request))) return true;
  if (installId && await limitWith(env.INSTALL_LIMITER, "install:" + installId)) return true;
  return false;
}

async function handleRegister(request, env) {
  if (request.method !== "POST") return jsonResponse({ error: "Use POST." }, 405);
  if (!env.INSTALL_TOKEN_SECRET) {
    // Registration is off until the secret exists; old clients keep using the legacy token.
    return jsonResponse({ error: "Install registration is not enabled on this Worker." }, 404);
  }
  if (await limitWith(env.REGISTER_LIMITER, "reg:" + clientIp(request))) {
    return jsonResponse({ error: "Too many registrations. Try again later." }, 429);
  }
  let body = null;
  try { body = await request.json(); } catch {}
  const installId = body && typeof body.installId === "string" ? body.installId.toLowerCase() : "";
  if (!INSTALL_ID_RE.test(installId)) return jsonResponse({ error: "Invalid installId." }, 400);
  if (isRevokedInstall(installId, env)) return jsonResponse({ error: "This install is blocked." }, 403);
  return jsonResponse({ token: await signInstallId(installId, env.INSTALL_TOKEN_SECRET) });
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname.toLowerCase();

    // Health check
    if (path === "/" || path === "/api/health") {
      const hasKey = !!env.RIOT_API_KEY && env.RIOT_API_KEY.length > 5;
      return jsonResponse({
        status: "ok",
        service: "League of Customs Riot Proxy",
        version: "1.7.0",
        matchIds: true,
        questItems: true,
        remakes: true,
        ratings: true,
        timelines: true,
        riotKeyConfigured: hasKey,
        authRequired: true,
        installRegistration: !!env.INSTALL_TOKEN_SECRET
      });
    }

    if (!env.RIOT_API_KEY) {
      return jsonResponse({
        error: "RIOT_API_KEY secret is not configured in this Cloudflare Worker. Please add it in Cloudflare dashboard."
      }, 500);
    }

    if (path === "/api/register") {
      return await handleRegister(request, env);
    }

    // Every data endpoint needs a valid install token or, while it is still allowed, the legacy token.
    if (path.startsWith("/api/")) {
      const installToken = request.headers.get("X-Customs-Install");
      const installId = await verifyInstallToken(installToken, env.INSTALL_TOKEN_SECRET);
      let authorized = false;
      if (installId) {
        if (isRevokedInstall(installId, env)) {
          return jsonResponse({ error: "This install is blocked." }, 403);
        }
        authorized = true;
      } else if (env.LEGACY_TOKEN_DISABLED !== "1") {
        const expectedToken = env.CLIENT_SECRET_TOKEN || CLIENT_SECRET_TOKEN;
        const providedToken = request.headers.get("X-Customs-Token") || url.searchParams.get("token");
        authorized = providedToken === expectedToken;
      }
      if (!authorized) {
        return jsonResponse({
          error: "Unauthorized: Access restricted to authorized League of Customs clients."
        }, 403);
      }
      if (await isRateLimited(request, env, installId)) {
        return jsonResponse({ error: "Too many requests. Please wait a minute and try again." }, 429);
      }
    }

    try {
      if (path === "/api/profile") {
        return await handleProfile(url, env, ctx);
      } else if (path === "/api/matches") {
        return await handleMatches(url, env, ctx);
      } else if (path === "/api/match-ids") {
        return await handleMatchIds(url, env, ctx);
      } else if (path === "/api/match-detail") {
        return await handleMatchDetail(url, env, ctx);
      } else if (path === "/api/match-timeline") {
        return await handleMatchTimeline(url, env);
      } else if (path === "/api/mastery") {
        return await handleMastery(url, env, ctx);
      } else if (path === "/api/lobby-ranks") {
        return await handleLobbyRanks(request, env, ctx);
      } else {
        return jsonResponse({ error: "Endpoint not found: " + path }, 404);
      }
    } catch (err) {
      return jsonResponse({ error: err.message || "Internal Worker Error" }, 500);
    }
  }
};

// Values from the query string end up inside Riot API paths. Accept only the real
// formats so nobody can walk to other Riot endpoints with this worker's API key.
const PUUID_RE = /^[A-Za-z0-9_-]{40,100}$/;
const MATCH_ID_RE = /^[A-Z0-9]{2,6}_\d{5,15}$/;

function clampInt(raw, def, min, max) {
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, n));
}

function jsonResponse(data, status = 200, cacheSeconds = 0) {
  const headers = {
    ...CORS_HEADERS,
    "Content-Type": "application/json; charset=utf-8"
  };
  if (cacheSeconds > 0) {
    headers["Cache-Control"] = `public, max-age=${cacheSeconds}`;
  } else {
    headers["Cache-Control"] = "no-store, no-cache, must-revalidate";
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function resolveRoutes(regionRaw) {
  const norm = (regionRaw || "eun1").toLowerCase().trim();
  const platform = PLATFORM_ROUTES[norm] || "eun1";
  const regional = REGIONAL_ROUTES[platform] || "europe";
  return { platform, regional };
}

async function riotFetch(endpointUrl, apiKey, retries = 2) {
  // Serve from the Cloudflare edge cache first; the cache key is the Riot URL only (never the API key).
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const cacheKey = new Request(endpointUrl, { method: "GET" });
  if (cache) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) return await hit.json();
    } catch {}
  }
  const data = await riotFetchUncached(endpointUrl, apiKey, retries);
  if (cache && data !== null && data !== undefined) {
    try {
      await cache.put(cacheKey, new Response(JSON.stringify(data), {
        headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${riotCacheTtl(endpointUrl)}` }
      }));
    } catch {}
  }
  return data;
}

async function riotFetchUncached(endpointUrl, apiKey, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const resp = await fetch(endpointUrl, {
      headers: {
        "X-Riot-Token": apiKey,
        "User-Agent": "LeagueOfCustoms/1.0"
      }
    });
    if (resp.status === 429 && attempt < retries) {
      const retryAfterSec = parseInt(resp.headers.get("Retry-After") || "1", 10);
      await new Promise(r => setTimeout(r, (retryAfterSec + 0.3) * 1000));
      continue;
    }
    if (!resp.ok) {
      let errorDetail = `Riot API Error (${resp.status})`;
      try {
        const errJson = await resp.json();
        if (errJson && errJson.status && errJson.status.message) {
          errorDetail = `${errJson.status.message} (${resp.status})`;
        }
      } catch {}
      const error = new Error(errorDetail);
      error.status = resp.status;
      throw error;
    }
    return await resp.json();
  }
}

/**
 * Calculates MMR score based on Tier, Division, and LP
 */
function calculateMmrScore(tier, division, lp) {
  const t = (tier || "UNRANKED").toUpperCase();
  if (t === "UNRANKED") return 600; // Average Silver/Bronze baseline
  const base = TIER_VALUES[t] !== undefined ? TIER_VALUES[t] : 800;
  const divVal = DIVISION_VALUES[division] !== undefined ? DIVISION_VALUES[division] : 0;
  const lpVal = Math.max(0, Math.min(100, parseInt(lp, 10) || 0));
  return base + divVal + lpVal;
}

/**
 * Handler for /api/profile
 */
async function handleProfile(url, env, ctx) {
  const name = url.searchParams.get("name");
  const tag = url.searchParams.get("tag");
  const regionRaw = url.searchParams.get("region") || "eune";

  if (!name || !tag) {
    return jsonResponse({ error: "Missing required query parameters: 'name' and 'tag'" }, 400);
  }

  const { platform, regional } = resolveRoutes(regionRaw);

  // 1. Fetch Account-V1 by Riot ID
  const accountUrl = `https://${regional}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`;
  let account;
  try {
    account = await riotFetch(accountUrl, env.RIOT_API_KEY);
  } catch (e) {
    if (e.status === 404) {
      return jsonResponse({ error: `Summoner ${name}#${tag} was not found on Riot servers.` }, 404);
    }
    throw e;
  }

  const puuid = account.puuid;

  // 2. Parallel fetch: Summoner-V4, League-V4, Champion-Mastery-V4, Match-V5 IDs
  const summonerUrl = `https://${platform}.api.riotgames.com/lol/summoner/v4/summoners/by-puuid/${puuid}`;
  const masteryUrl = `https://${platform}.api.riotgames.com/lol/champion-mastery/v4/champion-masteries/by-puuid/${puuid}/top?count=6`;
  const matchIdsUrl = `https://${regional}.api.riotgames.com/lol/match/v5/matches/by-puuid/${puuid}/ids?start=0&count=20`;

  const [summonerRes, masteryRes, matchIdsRes] = await Promise.allSettled([
    riotFetch(summonerUrl, env.RIOT_API_KEY),
    riotFetch(masteryUrl, env.RIOT_API_KEY),
    riotFetch(matchIdsUrl, env.RIOT_API_KEY)
  ]);

  const summoner = summonerRes.status === "fulfilled" ? summonerRes.value : { summonerLevel: 0, profileIconId: 1 };
  const masteries = masteryRes.status === "fulfilled" ? masteryRes.value : [];
  const matchIds = matchIdsRes.status === "fulfilled" ? matchIdsRes.value : [];

  // Fetch League-V4 by summonerId or puuid
  let leagueEntries = null; // null = no answer, which is not the same as unranked
  try {
    const leagueUrl = summoner.id
      ? `https://${platform}.api.riotgames.com/lol/league/v4/entries/by-summoner/${summoner.id}`
      : `https://${platform}.api.riotgames.com/lol/league/v4/entries/by-puuid/${puuid}`;
    leagueEntries = await riotFetch(leagueUrl, env.RIOT_API_KEY);
  } catch {}

  // Parse Solo and Flex ranks
  let soloTier = "UNRANKED", soloDivision = 0, soloLp = 0, soloWin = 0, soloLose = 0;
  let flexTier = "UNRANKED", flexDivision = 0, flexLp = 0, flexWin = 0, flexLose = 0;

  if (Array.isArray(leagueEntries)) {
    for (const entry of leagueEntries) {
      if (entry.queueType === "RANKED_SOLO_5x5") {
        soloTier = entry.tier || "UNRANKED";
        soloDivision = parseRomanDivision(entry.rank);
        soloLp = entry.leaguePoints || 0;
        soloWin = entry.wins || 0;
        soloLose = entry.losses || 0;
      } else if (entry.queueType === "RANKED_FLEX_SR") {
        flexTier = entry.tier || "UNRANKED";
        flexDivision = parseRomanDivision(entry.rank);
        flexLp = entry.leaguePoints || 0;
        flexWin = entry.wins || 0;
        flexLose = entry.losses || 0;
      }
    }
  }

  // 3. Fetch match details in 2 batches of 10 to respect Riot's 20 req/sec development rate limit
  const matchResults = [];
  for (let i = 0; i < matchIds.length; i += 10) {
    const slice = matchIds.slice(i, i + 10);
    const sliceResults = await Promise.all(
      slice.map(mId => riotFetch(`https://${regional}.api.riotgames.com/lol/match/v5/matches/${mId}`, env.RIOT_API_KEY).catch(() => null))
    );
    matchResults.push(...sliceResults);
  }

  const formattedMatches = [];
  const champStatsMap = {};

  for (const match of matchResults) {
    const fmt = formatMatch(match, puuid);
    if (!fmt) continue;
    formattedMatches.push(fmt);

    // Track champ aggregated stats
    if (!champStatsMap[fmt.championName]) {
      champStatsMap[fmt.championName] = { name: fmt.championName, id: fmt.championId, play: 0, wins: 0, kills: 0, deaths: 0, assists: 0 };
    }
    champStatsMap[fmt.championName].play++;
    if (fmt.win) champStatsMap[fmt.championName].wins++;
    champStatsMap[fmt.championName].kills += fmt.kills;
    champStatsMap[fmt.championName].deaths += fmt.deaths;
    champStatsMap[fmt.championName].assists += fmt.assists;
  }

  // Format champion pool
  const championList = Object.values(champStatsMap)
    .map(c => ({
      name: c.name,
      id: c.id,
      play: c.play,
      winrate: Math.round((c.wins / c.play) * 100),
      kda: c.deaths === 0 ? (c.kills + c.assists).toFixed(2) : ((c.kills + c.assists) / c.deaths).toFixed(2)
    }))
    .sort((a, b) => b.play - a.play)
    .slice(0, 5);

  const iconUrl = `https://ddragon.leagueoflegends.com/cdn/16.18.1/img/profileicon/${summoner.profileIconId || 1}.png`;
  const soloMedalUrl = soloTier !== "UNRANKED" ? `https://opgg-static.akamaized.net/images/medals_new/${soloTier.toLowerCase()}.png` : "";
  const flexMedalUrl = flexTier !== "UNRANKED" ? `https://opgg-static.akamaized.net/images/medals_new/${flexTier.toLowerCase()}.png` : "";

  return jsonResponse({
    profileType: "riot_proxy",
    gameName: account.gameName,
    tagLine: account.tagLine,
    puuid: puuid,
    region: regionRaw,
    level: summoner.summonerLevel || 0,
    ranksKnown: Array.isArray(leagueEntries),
    iconUrl: iconUrl,
    soloTier: soloTier,
    soloDivision: soloDivision,
    soloLP: soloLp,
    soloMedalUrl: soloMedalUrl,
    soloWin: soloWin,
    soloLose: soloLose,
    flexTier: flexTier,
    flexDivision: flexDivision,
    flexLP: flexLp,
    flexMedalUrl: flexMedalUrl,
    flexWin: flexWin,
    flexLose: flexLose,
    champions: championList,
    matches: formattedMatches,
    masteries: masteries.map(m => ({
      championId: m.championId,
      championLevel: m.championLevel,
      championPoints: m.championPoints
    }))
  }, 200, Array.isArray(leagueEntries) && matchIdsRes.status === "fulfilled" ? 180 : 0); // 3 minutes; a partial answer is not kept
}

/**
 * A player's runes: the two trees, each rune with its three end-of-game numbers, and the stat shards.
 */
function runesOf(p) {
  const styles = (p.perks && p.perks.styles) || [];
  if (!styles.length) return null;
  const shards = p.perks.statPerks || {};
  return {
    styles: styles.map(s => s.style),
    perks: styles.flatMap(s => (s.selections || []).map(x => [x.perk, x.var1 || 0, x.var2 || 0, x.var3 || 0])),
    shards: [shards.offense, shards.flex, shards.defense].filter(Boolean)
  };
}

/**
 * Normalizes a single match object for the frontend
 */
function formatMatch(match, puuid) {
  if (!match || !match.info) return null;
  const info = match.info;
  const participant = (info.participants || []).find(p => p.puuid === puuid);
  if (!participant) return null;

  const win = !!participant.win;
  const kills = participant.kills || 0;
  const deaths = participant.deaths || 0;
  const assists = participant.assists || 0;
  const champName = participant.championName || "Unknown";
  const champId = participant.championId;

  // Build participant list for scoreboard
  const participantsList = (info.participants || []).map(p => ({
    gameName: p.riotIdGameName || p.summonerName || "Unknown",
    tagLine: p.riotIdTagline || "",
    championId: p.championId,
    championName: p.championName,
    teamId: p.teamId,
    win: p.win,
    kills: p.kills,
    deaths: p.deaths,
    assists: p.assists,
    totalDamageDealtToChampions: p.totalDamageDealtToChampions || 0,
    goldEarned: p.goldEarned || 0,
    items: [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6],
    // What the app needs to rate all ten players
    position: p.teamPosition || p.individualPosition || "",
    cs: (p.totalMinionsKilled || 0) + (p.neutralMinionsKilled || 0),
    damageTaken: p.totalDamageTaken || 0,
    visionScore: p.visionScore || 0,
    objectiveDamage: p.damageDealtToObjectives || 0,
    spells: [p.summoner1Id, p.summoner2Id],
    questItem: p.roleBoundItem || 0 // the role quest slot: bot lane's boots after the quest
  }));

  const durMin = Math.floor((info.gameDuration || 0) / 60);
  const durSec = (info.gameDuration || 0) % 60;
  const durStr = `${durMin}m ${durSec}s`;

  let timeAgoStr = "";
  if (info.gameCreation) {
    const diffMs = Date.now() - info.gameCreation;
    const dMin = Math.floor(diffMs / 60000);
    const dHours = Math.floor(dMin / 60);
    const dDays = Math.floor(dHours / 24);
    if (dDays > 0) timeAgoStr = `${dDays}d ago`;
    else if (dHours > 0) timeAgoStr = `${dHours}h ago`;
    else if (dMin > 0) timeAgoStr = `${dMin}m ago`;
    else timeAgoStr = "Just now";
  }

  let queueLabel = "Normal";
  if (info.queueId === 420) queueLabel = "Ranked Solo";
  else if (info.queueId === 440) queueLabel = "Ranked Flex";
  else if (info.queueId === 710) queueLabel = "Ranked 5s";
  else if (info.queueId === 450) queueLabel = "ARAM";
  else if (info.queueId === 1700 || info.gameMode === "CHERRY") queueLabel = "Arena";
  else if (info.queueId === 0) queueLabel = "Custom";
  else if (info.gameMode === "ARAM" || info.mapId === 12) queueLabel = "ARAM";

  const pMinions = (participant.totalMinionsKilled || 0) + (participant.neutralMinionsKilled || 0);
  const pDurationSec = info.gameDuration || 0;
  const pDurationMin = pDurationSec / 60;
  const pCsPerMin = pDurationMin > 0 ? Number((pMinions / pDurationMin).toFixed(1)) : 0;

  // Normalize position to TOP, JUNGLE, MID, ADC, SUPPORT
  let pPos = (participant.teamPosition || participant.individualPosition || "").toUpperCase().trim();
  if (pPos === "MIDDLE") pPos = "MID";
  else if (pPos === "BOTTOM" || pPos === "BOT") pPos = "ADC";
  else if (pPos === "UTILITY") pPos = "SUPPORT";

  let multiKillStr = "";
  if (participant.pentaKills > 0) multiKillStr = "Penta Kill";
  else if (participant.quadraKills > 0) multiKillStr = "Quadra Kill";
  else if (participant.tripleKills > 0) multiKillStr = "Triple Kill";
  else if (participant.doubleKills > 0) multiKillStr = "Double Kill";

  return {
    gameId: match.metadata ? match.metadata.matchId : String(info.gameId),
    createdAt: new Date(info.gameCreation).toISOString(),
    map: info.mapId === 12 ? "Howling Abyss" : "Summoner's Rift",
    gameType: info.gameMode || "CLASSIC",
    queue: queueLabel,
    queueId: info.queueId || 0,
    remake: !!participant.gameEndedInEarlySurrender, // Riot's own mark; the length alone cannot tell
    duration: durStr,
    durationSec: pDurationSec,
    timeAgo: timeAgoStr,
    championLevel: participant.champLevel || 1,
    gameDuration: pDurationSec,
    win: win,
    championId: champId,
    championName: champName,
    position: pPos,
    kills: kills,
    deaths: deaths,
    assists: assists,
    kda: deaths === 0 ? "PERFECT" : ((kills + assists) / deaths).toFixed(2),
    cs: pMinions,
    laneCs: participant.totalMinionsKilled || 0,
    jungleCs: participant.neutralMinionsKilled || 0,
    csPerMin: pCsPerMin,
    gold: participant.goldEarned || 0,
    damageDealt: participant.totalDamageDealtToChampions || 0,
    damageTaken: participant.totalDamageTaken || 0,
    heal: participant.totalHeal || 0,
    wardsPlaced: participant.wardsPlaced || 0,
    controlWards: participant.visionWardsBoughtInGame || participant.detectorWardsPlaced || 0,
    multiKill: multiKillStr,
    items: [participant.item0, participant.item1, participant.item2, participant.item3, participant.item4, participant.item5, participant.item6],
    questItem: participant.roleBoundItem || 0,
    runes: runesOf(participant),
    spell1Id: participant.summoner1Id,
    spell2Id: participant.summoner2Id,
    primaryRune: participant.perks && participant.perks.styles && participant.perks.styles[0] && participant.perks.styles[0].selections[0] ? participant.perks.styles[0].selections[0].perk : 0,
    subRuneStyle: participant.perks && participant.perks.styles && participant.perks.styles[1] ? participant.perks.styles[1].style : 0,
    participants: participantsList
  };
}

/**
 * Handler for /api/match-ids: one Riot call returns up to 100 match ids, newest first.
 * The app keeps finished matches on disk, so it only asks /api/matches for ids it does not have.
 */
async function handleMatchIds(url, env, ctx) {
  const puuid = url.searchParams.get("puuid");
  const regionRaw = url.searchParams.get("region") || "eune";
  const start = clampInt(url.searchParams.get("start"), 0, 0, 2000);
  const count = clampInt(url.searchParams.get("count"), 100, 1, 100);
  if (!puuid) return jsonResponse({ error: "Missing 'puuid' query parameter" }, 400);
  if (!PUUID_RE.test(puuid)) return jsonResponse({ error: "Invalid 'puuid'" }, 400);

  const { regional } = resolveRoutes(regionRaw);
  const ids = await riotFetch(`https://${regional}.api.riotgames.com/lol/match/v5/matches/by-puuid/${puuid}/ids?start=${start}&count=${count}`, env.RIOT_API_KEY);
  return jsonResponse({ start, count, questItems: true, remakes: true, ratings: true, ids: Array.isArray(ids) ? ids : [] }, 200, 60);
}

/**
 * Handler for /api/matches.
 * - ids=EUN1_1,EUN1_2 (up to 20): those exact matches.
 * - start/count (older clients): a page of the history.
 * Matches Riot could not return right now are listed in "failed" instead of silently disappearing,
 * and "nextStart" tells the client where the next page begins.
 */
async function handleMatches(url, env, ctx) {
  const puuid = url.searchParams.get("puuid");
  const regionRaw = url.searchParams.get("region") || "eune";
  const idsParam = url.searchParams.get("ids");

  if (!puuid) return jsonResponse({ error: "Missing 'puuid' query parameter" }, 400);
  if (!PUUID_RE.test(puuid)) return jsonResponse({ error: "Invalid 'puuid'" }, 400);

  const { regional } = resolveRoutes(regionRaw);
  let matchIds, start = null;
  if (idsParam) {
    matchIds = idsParam.split(",").map(x => x.trim()).filter(x => MATCH_ID_RE.test(x)).slice(0, 20);
    if (!matchIds.length) return jsonResponse({ error: "Invalid 'ids'" }, 400);
  } else {
    start = clampInt(url.searchParams.get("start"), 0, 0, 2000);
    const count = clampInt(url.searchParams.get("count"), 20, 1, 20);
    matchIds = await riotFetch(`https://${regional}.api.riotgames.com/lol/match/v5/matches/by-puuid/${puuid}/ids?start=${start}&count=${count}`, env.RIOT_API_KEY);
    if (!Array.isArray(matchIds)) matchIds = [];
  }

  const matchResults = [];
  for (let i = 0; i < matchIds.length; i += 10) {
    if (i > 0) {
      await new Promise(r => setTimeout(r, 250));
    }
    const slice = matchIds.slice(i, i + 10);
    const sliceResults = await Promise.all(
      slice.map(mId => riotFetch(`https://${regional}.api.riotgames.com/lol/match/v5/matches/${mId}`, env.RIOT_API_KEY).catch(() => null))
    );
    matchResults.push(...sliceResults);
  }

  const formattedMatches = [];
  const failed = [];
  matchResults.forEach((m, i) => {
    const f = formatMatch(m, puuid);
    if (f) formattedMatches.push(f);
    else if (!m) failed.push(matchIds[i]);
  });

  const body = { moreMatchesType: "riot_proxy", matches: formattedMatches, ids: matchIds, failed };
  if (start !== null) body.nextStart = start + matchIds.length;
  // A page with failures must not be cached at the edge, or the gap would stick for 5 minutes.
  return jsonResponse(body, 200, failed.length ? 0 : 300);
}

/**
 * Handler for /api/match-detail
 */
async function handleMatchDetail(url, env, ctx) {
  const matchId = url.searchParams.get("matchId");
  const regionRaw = url.searchParams.get("region") || "eune";
  if (!matchId) return jsonResponse({ error: "Missing 'matchId' parameter" }, 400);
  if (!MATCH_ID_RE.test(matchId)) return jsonResponse({ error: "Invalid 'matchId'" }, 400);

  const { regional } = resolveRoutes(regionRaw);

  let match;
  try {
    match = await riotFetch(`https://${regional}.api.riotgames.com/lol/match/v5/matches/${matchId}`, env.RIOT_API_KEY);
  } catch (e) {
    if (e.status === 404) return jsonResponse({ error: "Match not found" }, 404);
    throw e;
  }

  if (!match || !match.info) return jsonResponse({ error: "Match not found" }, 404);

  const teams = (match.info.teams || []).map(t => {
    const isBlue = t.teamId === 100;
    const teamParticipants = (match.info.participants || [])
      .filter(p => p.teamId === t.teamId)
      .map(p => ({
        gameName: p.riotIdGameName || p.summonerName || "Unknown",
        tagLine: p.riotIdTagline || "",
        puuid: p.puuid,
        champId: p.championId,
        champName: p.championName,
        level: p.champLevel || 1,
        kills: p.kills || 0,
        deaths: p.deaths || 0,
        assists: p.assists || 0,
        kda: p.deaths === 0 ? "Perfect" : ((p.kills + p.assists) / p.deaths).toFixed(2),
        cs: (p.totalMinionsKilled || 0) + (p.neutralMinionsKilled || 0),
        gold: p.goldEarned || 0,
        damageDealt: p.totalDamageDealtToChampions || 0,
        damageTaken: p.totalDamageTaken || 0,
        heal: p.totalHeal || 0,
        items: [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6],
        questItem: p.roleBoundItem || 0,
        runes: runesOf(p),
        spells: [p.summoner1Id, p.summoner2Id],
        primaryRune: p.perks?.styles?.[0]?.selections?.[0]?.perk || 0,
        subRuneStyle: p.perks?.styles?.[1]?.style || 0
      }));

    return {
      key: isBlue ? "BLUE" : "RED",
      isWin: !!t.win,
      teamKills: teamParticipants.reduce((sum, p) => sum + p.kills, 0),
      towerKills: t.objectives?.tower?.kills || 0,
      dragonKills: t.objectives?.dragon?.kills || 0,
      baronKills: t.objectives?.baron?.kills || 0,
      gold: teamParticipants.reduce((sum, p) => sum + p.gold, 0),
      participants: teamParticipants
    };
  });

  return jsonResponse({
    gameDetailType: "riot_proxy",
    gameId: matchId,
    gameDuration: match.info.gameDuration,
    gameCreation: match.info.gameCreation,
    teams: teams,
    rawMatch: match
  }, 200, 86400); // Completed matches never change, cache for 24h
}

const TIMELINE_EVENTS = {
  CHAMPION_KILL: ["killerId", "victimId", "assistingParticipantIds", "position"],
  ITEM_PURCHASED: ["participantId", "itemId"],
  ITEM_UNDO: ["participantId", "beforeId", "afterId"],
  SKILL_LEVEL_UP: ["participantId", "skillSlot", "levelUpType"],
  ELITE_MONSTER_KILL: ["killerId", "killerTeamId", "monsterType"],
  BUILDING_KILL: ["killerId", "teamId", "buildingType"]
};

/**
 * Handler for /api/match-timeline: Riot's timeline with only what the app shows (the full one is over 1 MB).
 */
async function handleMatchTimeline(url, env) {
  const matchId = url.searchParams.get("matchId");
  if (!matchId || !MATCH_ID_RE.test(matchId)) return jsonResponse({ error: "Invalid 'matchId'" }, 400);
  const { regional } = resolveRoutes(url.searchParams.get("region") || "eune");
  let timeline;
  try {
    timeline = await riotFetch(`https://${regional}.api.riotgames.com/lol/match/v5/matches/${matchId}/timeline`, env.RIOT_API_KEY);
  } catch (e) {
    if (e.status === 404) return jsonResponse({ error: "Timeline not found" }, 404);
    throw e;
  }
  const pick = (from, keys) => Object.fromEntries(keys.filter(k => from[k] !== undefined).map(k => [k, from[k]]));
  const frames = ((timeline && timeline.info && timeline.info.frames) || []).map(f => ({
    timestamp: f.timestamp,
    participantFrames: Object.fromEntries(Object.entries(f.participantFrames || {})
      .map(([id, p]) => [id, pick(p, ["totalGold", "minionsKilled", "jungleMinionsKilled", "xp"])])),
    events: (f.events || []).filter(e => TIMELINE_EVENTS[e.type]).map(e => pick(e, ["type", "timestamp", ...TIMELINE_EVENTS[e.type]]))
  }));
  return jsonResponse({ matchTimelineType: "timeline", gameId: matchId, frames }, 200, frames.length ? 86400 : 0);
}

/**
 * Handler for /api/mastery
 */
async function handleMastery(url, env, ctx) {
  const puuid = url.searchParams.get("puuid");
  const regionRaw = url.searchParams.get("region") || "eune";
  if (!puuid) return jsonResponse({ error: "Missing 'puuid' parameter" }, 400);
  if (!PUUID_RE.test(puuid)) return jsonResponse({ error: "Invalid 'puuid'" }, 400);

  const { platform } = resolveRoutes(regionRaw);
  const masteries = await riotFetch(`https://${platform}.api.riotgames.com/lol/champion-mastery/v4/champion-masteries/by-puuid/${puuid}`, env.RIOT_API_KEY);

  // Every champion, cut down to what the mastery page shows.
  const list = (Array.isArray(masteries) ? masteries : []).map((m) => ({
    championId: m.championId,
    championLevel: m.championLevel,
    championPoints: m.championPoints,
    championPointsSinceLastLevel: m.championPointsSinceLastLevel,
    championPointsUntilNextLevel: m.championPointsUntilNextLevel,
    lastPlayTime: m.lastPlayTime,
    tokensEarned: m.tokensEarned,
    markRequiredForNextLevel: m.markRequiredForNextLevel
  }));
  return jsonResponse({ all: true, masteries: list }, 200, 600);
}

/**
 * Handler for POST /api/lobby-ranks
 * Fetches ranks and MMR scores for multiple players concurrently
 */
async function handleLobbyRanks(request, env, ctx) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const regionRaw = body.region || "eune";
  const players = Array.isArray(body.players) ? body.players : [];

  if (players.length === 0) {
    return jsonResponse({ players: [] });
  }

  const { platform, regional } = resolveRoutes(regionRaw);

  // Process up to 10 players concurrently
  const playerPromises = players.slice(0, 10).map(async (p) => {
    const rawName = p.gameName || p.name || "";
    const rawTag = p.tagLine || p.tag || "";
    if (!rawName) return null;

    try {
      // 1. Account-V1
      let puuid = p.puuid;
      let gameName = rawName;
      let tagLine = rawTag;

      if (!puuid && rawTag) {
        const acc = await riotFetch(
          `https://${regional}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(rawName)}/${encodeURIComponent(rawTag)}`,
          env.RIOT_API_KEY
        );
        puuid = acc.puuid;
        gameName = acc.gameName;
        tagLine = acc.tagLine;
      }

      if (!puuid) {
        return {
          gameName: rawName,
          tagLine: rawTag,
          soloTier: "UNRANKED",
          soloDivision: 0,
          soloLP: 0,
          ranksKnown: false,
          mmrScore: calculateMmrScore("UNRANKED", 0, 0)
        };
      }

      // 2. League entries
      const entries = await riotFetch(
        `https://${platform}.api.riotgames.com/lol/league/v4/entries/by-puuid/${puuid}`,
        env.RIOT_API_KEY
      );

      let soloTier = "UNRANKED", soloDiv = 0, soloLp = 0;
      let flexTier = "UNRANKED", flexDiv = 0, flexLp = 0;

      if (Array.isArray(entries)) {
        for (const e of entries) {
          if (e.queueType === "RANKED_SOLO_5x5") {
            soloTier = e.tier || "UNRANKED";
            soloDiv = parseRomanDivision(e.rank);
            soloLp = e.leaguePoints || 0;
          } else if (e.queueType === "RANKED_FLEX_SR") {
            flexTier = e.tier || "UNRANKED";
            flexDiv = parseRomanDivision(e.rank);
            flexLp = e.leaguePoints || 0;
          }
        }
      }

      const effectiveTier = soloTier !== "UNRANKED" ? soloTier : flexTier;
      const effectiveDiv = soloTier !== "UNRANKED" ? soloDiv : flexDiv;
      const effectiveLp = soloTier !== "UNRANKED" ? soloLp : flexLp;
      const mmrScore = calculateMmrScore(effectiveTier, effectiveDiv, effectiveLp);

      return {
        gameName: gameName,
        tagLine: tagLine,
        puuid: puuid,
        soloTier: soloTier,
        soloDivision: soloDiv,
        soloLP: soloLp,
        flexTier: flexTier,
        flexDivision: flexDiv,
        flexLP: flexLp,
        mmrScore: mmrScore,
        rankLabel: soloTier !== "UNRANKED" ? `${soloTier} ${soloDiv}` : (flexTier !== "UNRANKED" ? `${flexTier} ${flexDiv}` : "UNRANKED")
      };
    } catch (err) {
      return {
        gameName: rawName,
        tagLine: rawTag,
        soloTier: "UNRANKED",
        soloDivision: 0,
        soloLP: 0,
        ranksKnown: false,
        mmrScore: calculateMmrScore("UNRANKED", 0, 0),
        error: err.message
      };
    }
  });

  const resolvedPlayers = (await Promise.all(playerPromises)).filter(Boolean);
  return jsonResponse({ players: resolvedPlayers }, 200, resolvedPlayers.some(p => p.ranksKnown === false) ? 0 : 180);
}

function parseRomanDivision(divStr) {
  if (!divStr) return 0;
  const s = String(divStr).toUpperCase().trim();
  if (s === "I" || s === "1") return 1;
  if (s === "II" || s === "2") return 2;
  if (s === "III" || s === "3") return 3;
  if (s === "IV" || s === "4") return 4;
  return 0;
}

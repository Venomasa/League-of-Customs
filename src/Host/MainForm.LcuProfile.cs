// Profiles, match history and match details read from the League client while it is open.
// Only read-only GET requests to the local client (the same data its own profile page shows),
// so nothing is changed in the client or the game. It saves the Riot API proxy most requests:
// whatever the client cannot answer (another region, a player it cannot find, games older than
// the client keeps) still goes to the proxy as before.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace LoLRandomizer
{
    public partial class MainForm
    {
        private class LcuSession
        {
            public int Port;
            public string Auth, Puuid, GameName, TagLine, Region, PlatformId;
            public string Id; // Riot's API has another puuid for the same account; everything outside the client goes by that one
            public int Level, IconId;
            public DateTime At;
            public string Base { get { return "https://127.0.0.1:" + Port; } }
        }

        private static LcuSession _lcuSessionCache;
        private static readonly object _lcuSessionLock = new object();
        private const int LcuPageSize = 20;

        private static readonly Dictionary<string, string> LcuPlatformRegions = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { "EUN1", "eune" }, { "EUW1", "euw" }, { "NA1", "na" }, { "KR", "kr" }, { "LA1", "lan" }, { "LA2", "las" },
            { "OC1", "oce" }, { "TR1", "tr" }, { "RU", "ru" }, { "BR1", "br" }, { "JP1", "jp" },
            { "ME1", "me" }, { "SG2", "sg" }, { "PH2", "ph" }, { "TH2", "th" }, { "TW2", "tw" }, { "VN2", "vn" }
        };

        internal static string LcuRegionFromPlatform(string platformId)
        {
            string r;
            return !string.IsNullOrEmpty(platformId) && LcuPlatformRegions.TryGetValue(platformId.Trim(), out r) ? r : null;
        }

        // ---- small readers for the client's loosely typed JSON ----
        private static long LcuLong(Dictionary<string, object> d, string key)
        {
            if (d == null || !d.ContainsKey(key) || d[key] == null) return 0;
            try { return Convert.ToInt64(d[key]); } catch { return 0; }
        }

        private static int LcuInt(Dictionary<string, object> d, string key)
        {
            long v = LcuLong(d, key);
            return v > int.MaxValue || v < int.MinValue ? 0 : (int)v;
        }

        private static string LcuStr(Dictionary<string, object> d, string key)
        {
            return d != null && d.ContainsKey(key) && d[key] != null ? Convert.ToString(d[key]) : "";
        }

        private static bool LcuBool(Dictionary<string, object> d, string key)
        {
            if (d == null || !d.ContainsKey(key) || d[key] == null) return false;
            if (d[key] is bool) return (bool)d[key];
            string s = Convert.ToString(d[key]);
            return s.Equals("true", StringComparison.OrdinalIgnoreCase) || s.Equals("Win", StringComparison.OrdinalIgnoreCase);
        }

        private static Dictionary<string, object> LcuDict(Dictionary<string, object> d, string key)
        {
            return d != null && d.ContainsKey(key) ? d[key] as Dictionary<string, object> : null;
        }

        private static System.Collections.ArrayList LcuList(Dictionary<string, object> d, string key)
        {
            return d != null && d.ContainsKey(key) ? d[key] as System.Collections.ArrayList : null;
        }

        private static Dictionary<string, object> LcuGetDict(LcuSession s, string path, int timeoutMs)
        {
            string json = LcuGet(s.Base + path, s.Auth, timeoutMs);
            if (string.IsNullOrEmpty(json) || !json.TrimStart().StartsWith("{")) return null;
            try { return NewBigSerializer().Deserialize<Dictionary<string, object>>(json); }
            catch { return null; }
        }

        // The logged-in account and its region, or null when the client is closed or still logging in.
        private static LcuSession GetLcuSession()
        {
            int port; string auth;
            try { if (!TryGetLcuAuth(out port, out auth)) return null; }
            catch { return null; }
            lock (_lcuSessionLock)
            {
                var c = _lcuSessionCache;
                if (c != null && c.Port == port && c.Auth == auth && (DateTime.UtcNow - c.At).TotalMinutes < 5) return c;
            }
            var s = new LcuSession { Port = port, Auth = auth, At = DateTime.UtcNow };
            var me = LcuGetDict(s, "/lol-summoner/v1/current-summoner", 2500);
            if (me == null) return null;
            s.Puuid = LcuStr(me, "puuid");
            s.GameName = LcuStr(me, "gameName");
            s.TagLine = LcuStr(me, "tagLine");
            s.Level = LcuInt(me, "summonerLevel");
            s.IconId = LcuInt(me, "profileIconId");
            if (!ClientPuuidRe.IsMatch(s.Puuid) || s.GameName.Length == 0) return null;

            string platform = LcuGet(s.Base + "/lol-platform-config/v1/namespaces/LoginDataPacket/platformId", auth, 2000);
            platform = (platform ?? "").Trim().Trim('"');
            if (LcuRegionFromPlatform(platform) == null)
            {
                var mh = LcuGetDict(s, "/lol-match-history/v1/products/lol/" + Uri.EscapeDataString(s.Puuid) + "/matches?begIndex=0&endIndex=1", 5000);
                platform = LcuStr(mh, "platformId");
            }
            s.PlatformId = platform;
            s.Region = LcuRegionFromPlatform(platform);
            if (s.Region == null) return null;
            s.Id = AccountId(s);
            lock (_lcuSessionLock) _lcuSessionCache = s;
            return s;
        }

        // ---- bridge: get-lcu-me (the profile page opens your own profile from this) ----
        private void HandleLcuMeRequest()
        {
            Task.Run(() =>
            {
                var s = GetLcuSession();
                var ser = new JavaScriptSerializer();
                if (s == null)
                {
                    PostToWeb(ser.Serialize(new Dictionary<string, object> { { "lcuMeType", "none" } }));
                    return;
                }
                PostToWeb(ser.Serialize(new Dictionary<string, object> {
                    { "lcuMeType", "me" }, { "gameName", s.GameName }, { "tagLine", s.TagLine },
                    { "puuid", s.Id }, { "region", s.Region }
                }));
            });
        }

        private static string LcuTimeAgo(long creationMs)
        {
            if (creationMs <= 0) return "";
            var diff = DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddMilliseconds(creationMs);
            if (diff.TotalDays >= 1) return (int)diff.TotalDays + "d ago";
            if (diff.TotalHours >= 1) return (int)diff.TotalHours + "h ago";
            if (diff.TotalMinutes >= 1) return (int)diff.TotalMinutes + "m ago";
            return "Just now";
        }

        private static string LcuQueueLabel(int queueId, int mapId, string gameMode)
        {
            if (queueId == 420) return "Ranked Solo";
            if (queueId == 440) return "Ranked Flex";
            if (queueId == 710) return "Ranked 5s";
            if (queueId == 450) return "ARAM";
            if (IsMayhemQueue(queueId) || gameMode.StartsWith("KIWI")) return "ARAM: Mayhem";
            if ((queueId >= 1700 && queueId < 1800) || gameMode == "CHERRY") return "Arena";
            if (queueId == 0) return "Custom";
            if (gameMode == "ARAM" || mapId == 12) return "ARAM";
            return "Normal";
        }

        // Positions are left empty: the client only has an old lane guess that is wrong for every third player.
        // The page works them out from the role quest, Smite, items and CS (lolAssignRoles in lol_assets.js).
        private static List<object> LcuItems(Dictionary<string, object> st)
        {
            var items = new List<object>();
            for (int i = 0; i <= 6; i++) items.Add(LcuInt(st, "item" + i));
            return items;
        }

        // The role quest slot (bot lane's boots move there after the quest). Not one of item0-item6.
        // Left out when the client does not report it, so "unknown" is not saved as "empty".
        private static Dictionary<string, object> WithQuestItem(Dictionary<string, object> target, Dictionary<string, object> st)
        {
            if (st != null && st.ContainsKey("roleBoundItem")) target["questItem"] = LcuInt(st, "roleBoundItem");
            return target;
        }

        // Riot's own remake mark; left out when the client does not report it.
        private static Dictionary<string, object> WithRemake(Dictionary<string, object> target, Dictionary<string, object> st)
        {
            if (st != null && st.ContainsKey("gameEndedInEarlySurrender")) target["remake"] = LcuBool(st, "gameEndedInEarlySurrender");
            return target;
        }

        // Both trees and each rune with its three end-of-game numbers. The client does not report stat shards.
        private static Dictionary<string, object> LcuRunes(Dictionary<string, object> st)
        {
            var perks = new List<object>();
            for (int i = 0; i < 6; i++)
            {
                int id = LcuInt(st, "perk" + i);
                if (id > 0) perks.Add(new List<object> { id, LcuInt(st, "perk" + i + "Var1"), LcuInt(st, "perk" + i + "Var2"), LcuInt(st, "perk" + i + "Var3") });
            }
            if (perks.Count == 0) return null;
            return new Dictionary<string, object> {
                { "styles", new List<object> { LcuInt(st, "perkPrimaryStyle"), LcuInt(st, "perkSubStyle") } },
                { "perks", perks }, { "shards", new List<object>() }
            };
        }

        // A client game (list entry or full detail) in the same shape as the Worker's formatMatch.
        // puuid: the player in the client's own numbering, id: how the app knows them.
        private static Dictionary<string, object> FormatLcuGame(Dictionary<string, object> g, string puuid, string id, out bool full)
        {
            full = false;
            var parts = LcuList(g, "participants");
            if (g == null || parts == null || parts.Count == 0) return null;
            var idents = LcuList(g, "participantIdentities");
            var players = new Dictionary<int, Dictionary<string, object>>();
            int myPid = -1;
            if (idents != null)
            {
                foreach (var o in idents)
                {
                    var idd = o as Dictionary<string, object>;
                    var pl = LcuDict(idd, "player");
                    if (pl == null) continue;
                    int pid = LcuInt(idd, "participantId");
                    players[pid] = pl;
                    if (LcuStr(pl, "puuid") == puuid) myPid = pid;
                }
            }
            Dictionary<string, object> me = null;
            foreach (var o in parts)
            {
                var pd = o as Dictionary<string, object>;
                if (pd != null && LcuInt(pd, "participantId") == myPid) me = pd;
            }
            if (me == null && parts.Count == 1) me = parts[0] as Dictionary<string, object>;
            var st = LcuDict(me, "stats");
            if (me == null || st == null) return null;

            string platform = LcuStr(g, "platformId");
            long gameId = LcuLong(g, "gameId");
            if (gameId <= 0 || LcuRegionFromPlatform(platform) == null) return null;
            long creation = LcuLong(g, "gameCreation");
            int dur = LcuInt(g, "gameDuration");
            if (dur > 20000) dur /= 1000; // very old clients reported milliseconds
            int queueId = LcuInt(g, "queueId"), mapId = LcuInt(g, "mapId");
            string gameMode = LcuStr(g, "gameMode");

            int kills = LcuInt(st, "kills"), deaths = LcuInt(st, "deaths"), assists = LcuInt(st, "assists");
            int lane = LcuInt(st, "totalMinionsKilled"), jungle = LcuInt(st, "neutralMinionsKilled");
            double minutes = dur / 60.0;
            int champId = LcuInt(me, "championId");
            string multi = LcuInt(st, "pentaKills") > 0 ? "Penta Kill" : LcuInt(st, "quadraKills") > 0 ? "Quadra Kill"
                : LcuInt(st, "tripleKills") > 0 ? "Triple Kill" : LcuInt(st, "doubleKills") > 0 ? "Double Kill" : "";

            var plist = new List<object>();
            if (parts.Count > 1)
            {
                full = true;
                foreach (var o in parts)
                {
                    var pd = o as Dictionary<string, object>;
                    var ps = LcuDict(pd, "stats");
                    if (pd == null || ps == null) continue;
                    Dictionary<string, object> pl;
                    players.TryGetValue(LcuInt(pd, "participantId"), out pl);
                    string pName = LcuStr(pl, "gameName");
                    if (pName.Length == 0) pName = LcuStr(pl, "summonerName");
                    int pc = LcuInt(pd, "championId");
                    plist.Add(WithQuestItem(new Dictionary<string, object> {
                        { "gameName", pName.Length > 0 ? pName : "Unknown" }, { "tagLine", LcuStr(pl, "tagLine") },
                        { "puuid", LcuStr(pl, "puuid") == puuid ? id : LcuStr(pl, "puuid") },
                        { "championId", pc }, { "championName", ResolveChampionNameFromId(pc) },
                        { "teamId", LcuInt(pd, "teamId") }, { "win", LcuBool(ps, "win") },
                        { "kills", LcuInt(ps, "kills") }, { "deaths", LcuInt(ps, "deaths") }, { "assists", LcuInt(ps, "assists") },
                        { "totalDamageDealtToChampions", LcuInt(ps, "totalDamageDealtToChampions") },
                        { "goldEarned", LcuInt(ps, "goldEarned") }, { "items", LcuItems(ps) },
                        { "position", "" }, { "cs", LcuInt(ps, "totalMinionsKilled") + LcuInt(ps, "neutralMinionsKilled") },
                        { "damageTaken", LcuInt(ps, "totalDamageTaken") }, { "visionScore", LcuInt(ps, "visionScore") },
                        { "objectiveDamage", LcuInt(ps, "damageDealtToObjectives") },
                        { "spells", new List<object> { LcuInt(pd, "spell1Id"), LcuInt(pd, "spell2Id") } }
                    }, ps));
                }
            }

            return WithRemake(WithQuestItem(new Dictionary<string, object> {
                { "gameId", platform.ToUpperInvariant() + "_" + gameId },
                { "createdAt", new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddMilliseconds(creation).ToString("yyyy-MM-ddTHH:mm:ss.fffZ") },
                { "map", mapId == 12 ? "Howling Abyss" : mapId == 30 ? "Arena" : mapId == 453 ? "Classic Rift" : "Summoner's Rift" },
                { "gameType", gameMode.Length > 0 ? gameMode : "CLASSIC" },
                { "queue", LcuQueueLabel(queueId, mapId, gameMode) },
                { "queueId", queueId },
                { "duration", (dur / 60) + "m " + (dur % 60) + "s" },
                { "durationSec", dur }, { "gameDuration", dur },
                { "timeAgo", LcuTimeAgo(creation) },
                { "championLevel", Math.Max(1, LcuInt(st, "champLevel")) },
                { "win", LcuBool(st, "win") },
                { "championId", champId }, { "championName", ResolveChampionNameFromId(champId) },
                { "position", "" },
                { "kills", kills }, { "deaths", deaths }, { "assists", assists },
                { "kda", deaths == 0 ? "PERFECT" : ((kills + assists) / (double)deaths).ToString("0.00", System.Globalization.CultureInfo.InvariantCulture) },
                { "cs", lane + jungle }, { "laneCs", lane }, { "jungleCs", jungle },
                { "csPerMin", minutes > 0 ? Math.Round((lane + jungle) / minutes, 1) : 0 },
                { "gold", LcuInt(st, "goldEarned") },
                { "damageDealt", LcuInt(st, "totalDamageDealtToChampions") },
                { "damageTaken", LcuInt(st, "totalDamageTaken") },
                { "heal", LcuInt(st, "totalHeal") },
                { "wardsPlaced", LcuInt(st, "wardsPlaced") },
                { "controlWards", LcuInt(st, "visionWardsBoughtInGame") },
                { "multiKill", multi },
                { "items", LcuItems(st) },
                { "spell1Id", LcuInt(me, "spell1Id") }, { "spell2Id", LcuInt(me, "spell2Id") },
                { "primaryRune", LcuInt(st, "perk0") }, { "subRuneStyle", LcuInt(st, "perkSubStyle") },
                { "runes", LcuRunes(st) },
                { "participants", plist },
                { "source", "client" }
            }, st), st);
        }

        // One page of your own history from the client, newest first. Games already on disk are
        // reused; the rest get their full detail (all ten players) and are saved. Null when the
        // client has no history; listed = how many games the client returned.
        private static List<Dictionary<string, object>> LcuMatchPage(LcuSession s, int start, out int listed, out int failed)
        {
            listed = failed = 0;
            var root = LcuGetDict(s, "/lol-match-history/v1/products/lol/" + Uri.EscapeDataString(s.Puuid) +
                "/matches?begIndex=" + start + "&endIndex=" + (start + LcuPageSize), 8000);
            var wrap = LcuDict(root, "games");
            var games = LcuList(wrap, "games");
            if (games == null) return null;
            string platform = LcuStr(root, "platformId");
            listed = games.Count;

            var store = LoadMatchStore(s.Id);
            var page = new Dictionary<string, object>[games.Count];
            var missing = new List<int>();
            for (int i = 0; i < games.Count; i++)
            {
                var g = games[i] as Dictionary<string, object>;
                if (g == null) continue;
                if (LcuStr(g, "platformId").Length == 0 && platform.Length > 0) g["platformId"] = platform;
                string id = LcuStr(g, "platformId").ToUpperInvariant() + "_" + LcuLong(g, "gameId");
                Dictionary<string, object> stored;
                if (store.TryGetValue(id, out stored)) page[i] = stored;
                // Games saved with less than the client knows are read again: it costs nothing here.
                if (stored == null || MatchDataLevel(stored) < 3) missing.Add(i);
            }

            var fresh = new List<Dictionary<string, object>>();
            var po = new ParallelOptions { MaxDegreeOfParallelism = 4 };
            Parallel.ForEach(missing, po, i =>
            {
                var listGame = (Dictionary<string, object>)games[i];
                bool full = false;
                Dictionary<string, object> m = null;
                try
                {
                    var detail = LcuGetDict(s, "/lol-match-history/v1/games/" + LcuLong(listGame, "gameId"), 6000);
                    if (detail != null)
                    {
                        if (LcuStr(detail, "platformId").Length == 0) detail["platformId"] = listGame["platformId"];
                        m = FormatLcuGame(detail, s.Puuid, s.Id, out full);
                    }
                    if (m == null) m = FormatLcuGame(listGame, s.Puuid, s.Id, out full);
                }
                catch (Exception ex) { AppLog.Swallowed(ex); }
                if (m == null || (page[i] != null && !full)) return; // a saved game beats a short list entry
                page[i] = m;
                // Also without the other players: nobody but the client has ARAM: Mayhem games, and not for long.
                lock (fresh) fresh.Add(m);
            });
            if (fresh.Count > 0) SaveMatchesToStore(s.Id, fresh);
            failed = page.Count(m => m == null);
            return page.Where(m => m != null).ToList();
        }

        private static Dictionary<string, object> LcuRankedFields(LcuSession s, string puuid)
        {
            var f = new Dictionary<string, object> {
                { "soloTier", "UNRANKED" }, { "soloDivision", 0 }, { "soloLP", 0 }, { "soloWin", 0 }, { "soloLose", 0 },
                { "flexTier", "UNRANKED" }, { "flexDivision", 0 }, { "flexLP", 0 }, { "flexWin", 0 }, { "flexLose", 0 }
            };
            var root = LcuGetDict(s, "/lol-ranked/v1/ranked-stats/" + Uri.EscapeDataString(puuid), 4000);
            var queues = LcuList(root, "queues");
            f["ranksKnown"] = queues != null;
            if (queues == null) return f;
            foreach (var o in queues)
            {
                var q = o as Dictionary<string, object>;
                string type = LcuStr(q, "queueType");
                string pre = type == "RANKED_SOLO_5x5" ? "solo" : type == "RANKED_FLEX_SR" ? "flex" : null;
                if (pre == null) continue;
                string tier = LcuStr(q, "tier").ToUpperInvariant();
                if (tier.Length == 0 || tier == "NONE") continue;
                string div = LcuStr(q, "division").ToUpperInvariant();
                f[pre + "Tier"] = tier;
                f[pre + "Division"] = div == "I" ? 1 : div == "II" ? 2 : div == "III" ? 3 : div == "IV" ? 4 : 0;
                f[pre + "LP"] = LcuInt(q, "leaguePoints");
                f[pre + "Win"] = LcuInt(q, "wins");
                f[pre + "Lose"] = LcuInt(q, "losses");
                f[pre + "MedalUrl"] = "https://opgg-static.akamaized.net/images/medals_new/" + tier.ToLowerInvariant() + ".png";
            }
            return f;
        }

        // max: how many of the best champions. The full list also carries progress and last play time.
        private static List<object> LcuMasteries(LcuSession s, string puuid, bool isMe, int max)
        {
            string path = isMe ? "/lol-champion-mastery/v1/local-player/champion-mastery"
                               : "/lol-champion-mastery/v1/" + Uri.EscapeDataString(puuid) + "/champion-mastery";
            string json = LcuGet(s.Base + path, s.Auth, 4000);
            var result = new List<object>();
            if (string.IsNullOrEmpty(json) || !json.TrimStart().StartsWith("[")) return result;
            try
            {
                var list = NewBigSerializer().Deserialize<System.Collections.ArrayList>(json);
                foreach (var m in list.OfType<Dictionary<string, object>>().OrderByDescending(m => LcuLong(m, "championPoints")).Take(max))
                {
                    if (LcuLong(m, "championPoints") <= 0) continue;
                    result.Add(MasteryEntry(m));
                }
            }
            catch (Exception ex) { AppLog.Swallowed(ex); }
            return result;
        }

        // ---- get-profile:<name>|<tag>|<region> from the client; null = ask the proxy instead ----
        private static string TryLcuProfileJson(string paramStr)
        {
            string[] p = (paramStr ?? "").Split('|');
            if (p.Length < 3) return null;
            string name = p[0].Trim(), tag = p[1].Trim().TrimStart('#'), region = p[2].Trim().ToLowerInvariant();
            var s = GetLcuSession();
            if (s == null || s.Region != region) return null;

            // Only your own: the client knows other players by another puuid than Riot's API, which has the rest of their games.
            if (!string.Equals(name, s.GameName, StringComparison.OrdinalIgnoreCase) || !string.Equals(tag, s.TagLine, StringComparison.OrdinalIgnoreCase)) return null;
            string gameName = s.GameName, tagLine = s.TagLine;
            int level = s.Level, icon = s.IconId;
            int listed, failed;
            var matches = LcuMatchPage(s, 0, out listed, out failed);
            // Right after the login the client lists nothing yet. The page asks for the new games again later.
            if (matches == null || listed == 0) return null;

            var champs = matches
                .GroupBy(m => Convert.ToInt32(m["championId"]))
                .Select(grp =>
                {
                    int k = grp.Sum(m => Convert.ToInt32(m["kills"])), d = grp.Sum(m => Convert.ToInt32(m["deaths"])), a = grp.Sum(m => Convert.ToInt32(m["assists"]));
                    int wins = grp.Count(m => (bool)m["win"]);
                    return new Dictionary<string, object> {
                        { "name", ResolveChampionNameFromId(grp.Key) }, { "id", grp.Key }, { "play", grp.Count() },
                        { "winrate", (int)Math.Round(100.0 * wins / grp.Count()) },
                        { "kda", (d == 0 ? (double)(k + a) : (k + a) / (double)d).ToString("0.00", System.Globalization.CultureInfo.InvariantCulture) }
                    };
                })
                .OrderByDescending(c => (int)c["play"]).Take(5).Cast<object>().ToList();

            var profile = new Dictionary<string, object> {
                { "profileType", "riot_proxy" }, { "source", "client" },
                { "gameName", gameName }, { "tagLine", tagLine }, { "puuid", s.Id }, { "region", region },
                { "level", Math.Max(1, level) },
                { "iconUrl", "https://ddragon.leagueoflegends.com/cdn/" + _latestVerifiedLeaguePatch + "/img/profileicon/" + Math.Max(1, icon) + ".png" },
                { "soloMedalUrl", "" }, { "flexMedalUrl", "" },
                { "champions", champs }, { "matches", matches },
                { "masteries", LcuMasteries(s, s.Puuid, true, 6) }
            };
            foreach (var kv in LcuRankedFields(s, s.Puuid)) profile[kv.Key] = kv.Value;
            return NewBigSerializer().Serialize(profile);
        }

        // ---- load more from the client; null when it has nothing more (the proxy takes over) ----
        private static readonly object _clientWalkLock = new object();
        private static readonly HashSet<string> _clientWalk = new HashSet<string>(); // games of the pages before, in this walk
        private static string _clientWalkOf = "";
        private static int _clientWalkAt;

        // Past its oldest game the client may repeat games instead of listing none. Without this the
        // button would go round in the same games and never reach the older ones at Riot.
        private static bool IsRepeatedClientPage(string puuid, int start, List<Dictionary<string, object>> matches)
        {
            lock (_clientWalkLock)
            {
                if (_clientWalkOf != puuid || start <= _clientWalkAt) _clientWalk.Clear();
                _clientWalkOf = puuid;
                _clientWalkAt = start;
                int before = _clientWalk.Count;
                foreach (var m in matches) _clientWalk.Add(LcuStr(m, "gameId"));
                return matches.Count > 0 && _clientWalk.Count == before;
            }
        }

        private static string TryLcuMatchPageJson(JavaScriptSerializer ser, string region, string puuid, int start)
        {
            var s = GetLcuSession();
            if (s == null || s.Region != region || (puuid != s.Id && puuid != s.Puuid)) return null;
            int listed, failed;
            var matches = LcuMatchPage(s, start, out listed, out failed);
            if (matches == null || listed == 0 || IsRepeatedClientPage(puuid, start, matches)) return null;
            return ser.Serialize(new Dictionary<string, object> {
                { "matchPageType", "page" }, { "puuid", puuid }, { "start", start }, { "nextStart", start + listed },
                { "done", false }, { "failed", failed }, { "fromDisk", 0 }, { "downloaded", matches.Count },
                { "source", "client" }, { "matches", matches }
            });
        }

        // ---- get-game-detail:<matchId>|<createdAt>|<name>|<tag>|<region> from the client ----
        private static string TryLcuGameDetailJson(string paramStr)
        {
            string[] p = (paramStr ?? "").Split('|');
            if (p.Length < 5) return null;
            var m = Regex.Match(p[0].Trim(), @"^([A-Z0-9]{2,6})_(\d{5,15})$");
            if (!m.Success) return null;
            var s = GetLcuSession();
            if (s == null || !string.Equals(m.Groups[1].Value, s.PlatformId, StringComparison.OrdinalIgnoreCase)) return null;
            var detail = LcuGameDetail(LcuGetDict(s, "/lol-match-history/v1/games/" + m.Groups[2].Value, 6000), p[0].Trim());
            return detail == null ? null : NewBigSerializer().Serialize(detail);
        }

        private static Dictionary<string, object> LcuGameDetail(Dictionary<string, object> g, string id)
        {
            var parts = LcuList(g, "participants");
            if (parts == null || parts.Count < 2) return null;

            var players = new Dictionary<int, Dictionary<string, object>>();
            var idents = LcuList(g, "participantIdentities");
            if (idents != null)
                foreach (var o in idents.OfType<Dictionary<string, object>>())
                {
                    var pl = LcuDict(o, "player");
                    if (pl != null) players[LcuInt(o, "participantId")] = pl;
                }
            var teamsRaw = LcuList(g, "teams");
            var teams = new List<object>();
            foreach (int teamId in new[] { 100, 200 })
            {
                var tp = new List<Dictionary<string, object>>();
                foreach (var pd in parts.OfType<Dictionary<string, object>>().Where(x => LcuInt(x, "teamId") == teamId))
                {
                    var st = LcuDict(pd, "stats") ?? new Dictionary<string, object>();
                    Dictionary<string, object> pl;
                    players.TryGetValue(LcuInt(pd, "participantId"), out pl);
                    string pName = LcuStr(pl, "gameName");
                    if (pName.Length == 0) pName = LcuStr(pl, "summonerName");
                    int k = LcuInt(st, "kills"), d = LcuInt(st, "deaths"), a = LcuInt(st, "assists");
                    int cid = LcuInt(pd, "championId");
                    tp.Add(WithQuestItem(new Dictionary<string, object> {
                        { "gameName", pName.Length > 0 ? pName : "Unknown" }, { "tagLine", LcuStr(pl, "tagLine") }, { "puuid", LcuStr(pl, "puuid") },
                        { "champId", cid }, { "champName", ResolveChampionNameFromId(cid) }, { "level", Math.Max(1, LcuInt(st, "champLevel")) },
                        { "kills", k }, { "deaths", d }, { "assists", a },
                        { "kda", d == 0 ? "Perfect" : ((k + a) / (double)d).ToString("0.00", System.Globalization.CultureInfo.InvariantCulture) },
                        { "cs", LcuInt(st, "totalMinionsKilled") + LcuInt(st, "neutralMinionsKilled") },
                        { "gold", LcuInt(st, "goldEarned") }, { "damageDealt", LcuInt(st, "totalDamageDealtToChampions") },
                        { "damageTaken", LcuInt(st, "totalDamageTaken") }, { "heal", LcuInt(st, "totalHeal") },
                        { "visionScore", LcuInt(st, "visionScore") }, { "objectiveDamage", LcuInt(st, "damageDealtToObjectives") },
                        { "position", "" }, { "participantId", LcuInt(pd, "participantId") },
                        { "items", LcuItems(st) }, { "spells", new List<object> { LcuInt(pd, "spell1Id"), LcuInt(pd, "spell2Id") } },
                        { "primaryRune", LcuInt(st, "perk0") }, { "subRuneStyle", LcuInt(st, "perkSubStyle") },
                        { "runes", LcuRunes(st) }
                    }, st));
                }
                var tr = teamsRaw == null ? null : teamsRaw.OfType<Dictionary<string, object>>().FirstOrDefault(x => LcuInt(x, "teamId") == teamId);
                teams.Add(new Dictionary<string, object> {
                    { "key", teamId == 100 ? "BLUE" : "RED" },
                    { "isWin", tr != null ? LcuBool(tr, "win") : tp.Count > 0 && LcuBool(LcuDict(parts.OfType<Dictionary<string, object>>().First(x => LcuInt(x, "teamId") == teamId), "stats"), "win") },
                    { "teamKills", tp.Sum(x => (int)x["kills"]) },
                    { "towerKills", LcuInt(tr, "towerKills") }, { "dragonKills", LcuInt(tr, "dragonKills") }, { "baronKills", LcuInt(tr, "baronKills") },
                    { "inhibitorKills", LcuInt(tr, "inhibitorKills") }, { "heraldKills", LcuInt(tr, "riftHeraldKills") }, { "grubKills", LcuInt(tr, "hordeKills") },
                    { "gold", tp.Sum(x => (int)x["gold"]) },
                    { "participants", tp }
                });
            }
            int dur = LcuInt(g, "gameDuration");
            return new Dictionary<string, object> {
                { "gameDetailType", "riot_proxy" }, { "source", "client" }, { "gameId", id },
                { "gameDuration", dur }, { "gameCreation", LcuLong(g, "gameCreation") }, { "teams", teams },
                { "queueId", LcuInt(g, "queueId") }, { "mapId", LcuInt(g, "mapId") }, { "gameMode", LcuStr(g, "gameMode") }
            };
        }
    }
}

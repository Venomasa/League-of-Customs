// Current lobby, champ select and live match data.
// Part of MainForm; see src/LeagueOfCustoms.cs for fields shared by all parts.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace LoLRandomizer
{
    public partial class MainForm
    {
        #region Currently Lobby & Live Match Architecture (v0.7.1)

        internal static string LcuGet(string url, string authHeader, int timeoutMs = 3000)
        {
            try
            {
                HttpWebRequest r = (HttpWebRequest)WebRequest.Create(url);
                r.Method = "GET";
                r.Headers["Authorization"] = "Basic " + authHeader;
                r.ServerCertificateValidationCallback = delegate { return true; };
                r.Timeout = timeoutMs;
                using (var resp = (HttpWebResponse)r.GetResponse())
                using (var sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    return sr.ReadToEnd();
                }
            }
            catch { return null; }
        }

        private static void EnsureChampionIdMap()
        {
            if (_champIdToName != null && _champIdToName.Count > 0) return;
            lock (_champIdLock)
            {
                if (_champIdToName != null && _champIdToName.Count > 0) return;
                _champIdToName = ReadChampionIdMap();
            }
        }

        private static readonly object _champIdLock = new object();

        // Built completely before anyone sees it: games are read on several threads at once.
        private static Dictionary<int, string> ReadChampionIdMap()
        {
            var map = new Dictionary<int, string>();
            try
            {
                string wikiDir = GetWikiCacheDir();
                string[] files = Directory.Exists(wikiDir) ? Directory.GetFiles(wikiDir, "champions_*.json") : new string[0];
                string champFile = files.OrderByDescending(f => File.GetLastWriteTimeUtc(f)).FirstOrDefault(); // one per patch: the newest knows every champion
                if (champFile != null && File.Exists(champFile))
                {
                    string json = File.ReadAllText(champFile, Encoding.UTF8);
                    var ser = new JavaScriptSerializer();
                    var dict = ser.Deserialize<Dictionary<string, object>>(json);
                    if (dict != null && dict.ContainsKey("data") && dict["data"] is Dictionary<string, object>)
                    {
                        var data = (Dictionary<string, object>)dict["data"];
                        foreach (var kvp in data)
                        {
                            var cInfo = kvp.Value as Dictionary<string, object>;
                            if (cInfo != null && cInfo.ContainsKey("key") && cInfo.ContainsKey("name"))
                            {
                                int cid = 0;
                                if (int.TryParse(cInfo["key"].ToString(), out cid))
                                {
                                    map[cid] = cInfo["name"].ToString();
                                }
                            }
                        }
                    }
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

            // Fallback: parse champion data from local frontend JS files
            if (map.Count == 0)
            {
                try
                {
                    string[] jsCandidates = new[]
                    {
                        Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "src", "js", "lol_data.js"),
                        Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "js", "lol_data.js"),
                        Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "src", "index.html"),
                        Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "index.html")
                    };
                    foreach (var path in jsCandidates)
                    {
                        if (File.Exists(path))
                        {
                            string content = File.ReadAllText(path, Encoding.UTF8);
                            var matches = Regex.Matches(content, @"""id""\s*:\s*""([^""]+)""\s*,\s*""name""\s*:\s*""([^""]+)""(?:(?!\}).)*?""key""\s*:\s*(\d+)");
                            foreach (Match m in matches)
                            {
                                int cid = int.Parse(m.Groups[3].Value);
                                if (!map.ContainsKey(cid))
                                {
                                    map[cid] = m.Groups[2].Value;
                                }
                            }
                            if (map.Count > 0) break;
                        }
                    }
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            }
            return map;
        }

        private static string ResolveChampionNameFromId(int id)
        {
            if (id <= 0) return "";
            EnsureChampionIdMap();
            // The Classic modes have their own copy of each old champion: Ahri is 103, and 60103 there.
            if (id > 60000 && id < 62000) id -= 60000;
            if (_champIdToName != null && _champIdToName.ContainsKey(id)) return _champIdToName[id];
            return "";
        }

        private static string GetCurrentSummonerPuuid(int lcuPort, string auth, JavaScriptSerializer serializer)
        {
            try
            {
                string resp = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-summoner/v1/current-summoner", auth, 2000);
                if (!string.IsNullOrEmpty(resp) && resp.StartsWith("{"))
                {
                    var dict = serializer.Deserialize<Dictionary<string, object>>(resp);
                    if (dict != null && dict.ContainsKey("puuid") && dict["puuid"] != null)
                    {
                        return dict["puuid"].ToString();
                    }
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            return "";
        }

        public static string GetCurrentLobbyJson()
        {
            var serializer = new JavaScriptSerializer();
            serializer.MaxJsonLength = 20971520;
            try
            {
                string lockfile = FindLockfile();
                if (string.IsNullOrEmpty(lockfile))
                {
                    return serializer.Serialize(new Dictionary<string, object>
                    {
                        { "lobbyType", "current-lobby-data" },
                        { "status", "not_running" },
                        { "phase", "None" },
                        { "message", "League of Legends client is not running." }
                    });
                }

                string lockContent;
                using (var fs = new FileStream(lockfile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                using (var sr = new StreamReader(fs, Encoding.UTF8))
                {
                    lockContent = sr.ReadToEnd();
                }

                string[] parts = lockContent.Split(new char[] { ':' }, 5);
                if (parts.Length < 5)
                {
                    return serializer.Serialize(new Dictionary<string, object>
                    {
                        { "lobbyType", "current-lobby-data" },
                        { "status", "error" },
                        { "phase", "None" },
                        { "message", "Invalid LoL client lockfile format." }
                    });
                }

                int lcuPort = int.Parse(parts[2].Trim());
                string lcuPass = parts[3].Trim();
                string auth = Convert.ToBase64String(Encoding.ASCII.GetBytes("riot:" + lcuPass));

                string currentPuuid = GetCurrentSummonerPuuid(lcuPort, auth, serializer);

                string phase = "None";
                bool answered = false;
                try
                {
                    string phaseResp = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-gameflow/v1/gameflow-phase", auth);
                    if (!string.IsNullOrEmpty(phaseResp))
                    {
                        phase = phaseResp.Trim().Trim('"');
                        answered = true;
                    }
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

                // Only when the client says so: busy loading the game it may not answer, and that is no end of the game.
                if (answered) if (phase == "None" || phase == "EndOfGame" || phase == "PreEndOfGame" || phase == "WaitingForStats") ForgetShown();

                if (phase == "InProgress" || phase == "GameStart" || phase == "Reconnect")
                {
                    var liveData = TryGetLiveClientData(lcuPort, auth, currentPuuid, serializer);
                    if (liveData != null)
                    {
                        return ActiveLobbyJson(liveData, "InProgress", lcuPort, auth, serializer);
                    }
                }

                if (phase == "ChampSelect")
                {
                    var csData = TryGetChampSelectData(lcuPort, auth, currentPuuid, serializer);
                    if (csData != null)
                    {
                        return ActiveLobbyJson(csData, "ChampSelect", lcuPort, auth, serializer);
                    }
                }

                if (phase == "Lobby" || phase == "Matchmaking" || phase == "ReadyCheck")
                {
                    var lobbyData = TryGetLobbyData(lcuPort, auth, phase, currentPuuid, serializer);
                    if (lobbyData != null)
                    {
                        return ActiveLobbyJson(lobbyData, phase, lcuPort, auth, serializer);
                    }
                }

                // If phase is "None" or unhandled, perform liveness probe on active match, champ select, or lobby
                var probeLive = TryGetLiveClientData(lcuPort, auth, currentPuuid, serializer);
                if (probeLive != null && HasPlayers(probeLive))
                {
                    return ActiveLobbyJson(probeLive, "InProgress", lcuPort, auth, serializer);
                }

                var probeCs = TryGetChampSelectData(lcuPort, auth, currentPuuid, serializer);
                if (probeCs != null && HasPlayers(probeCs))
                {
                    return ActiveLobbyJson(probeCs, "ChampSelect", lcuPort, auth, serializer);
                }

                var probeLobby = TryGetLobbyData(lcuPort, auth, "Lobby", currentPuuid, serializer);
                if (probeLobby != null && HasPlayers(probeLobby))
                {
                    return ActiveLobbyJson(probeLobby, "Lobby", lcuPort, auth, serializer);
                }

                return serializer.Serialize(new Dictionary<string, object>
                {
                    { "lobbyType", "current-lobby-data" },
                    { "status", "idle" },
                    { "phase", phase },
                    { "message", "League Client is connected in menu (" + phase + "). Join a lobby or match to see live intel." }
                });
            }
            catch (Exception ex)
            {
                return serializer.Serialize(new Dictionary<string, object>
                {
                    { "lobbyType", "current-lobby-data" },
                    { "status", "error" },
                    { "phase", "Error" },
                    // The file the client leaves is gone while it closes or starts: no path of it on the page.
                    { "message", ex is System.IO.IOException ? "The League client is closing or still starting." : "The League client did not answer: " + ex.Message }
                });
            }
        }

        // The queue, mode and map go with it: ARAM: Mayhem is not Summoner's Rift, and the page has to know.
        private static string ActiveLobbyJson(Dictionary<string, object> data, string phase, int lcuPort, string auth, JavaScriptSerializer serializer)
        {
            data["lobbyType"] = "current-lobby-data";
            data["status"] = "active";
            data["phase"] = phase;
            if (!data.ContainsKey("modeId")) AddMode(data, "https://127.0.0.1:" + lcuPort, auth, serializer);
            return serializer.Serialize(data);
        }

        private static void AddMode(Dictionary<string, object> data, string client, string auth, JavaScriptSerializer serializer)
        {
            try
            {
                string json = LcuGet(client + "/lol-gameflow/v1/session", auth, 2500);
                if (string.IsNullOrEmpty(json) || !json.StartsWith("{")) return;
                var session = serializer.Deserialize<Dictionary<string, object>>(json);
                var queue = LcuDict(LcuDict(session, "gameData"), "queue");
                var map = LcuDict(session, "map");
                string mode = LcuStr(queue, "gameMode");
                data["queueId"] = LcuInt(queue, "id");
                data["modeId"] = mode.Length > 0 ? mode : LcuStr(map, "gameMode");
                data["mapId"] = LcuInt(queue, "mapId") > 0 ? LcuInt(queue, "mapId") : LcuInt(map, "id");
            }
            catch (Exception ex) { AppLog.Swallowed(ex); }
        }

        private static bool HasPlayers(Dictionary<string, object> data)
        {
            if (data == null) return false;
            if (data.ContainsKey("allies") && data["allies"] is System.Collections.IEnumerable)
            {
                var allies = (System.Collections.IEnumerable)data["allies"];
                foreach (var a in allies) return true;
            }
            if (data.ContainsKey("enemies") && data["enemies"] is System.Collections.IEnumerable)
            {
                var enemies = (System.Collections.IEnumerable)data["enemies"];
                foreach (var e in enemies) return true;
            }
            return false;
        }

        // Name and rank of each player, kept for a while. Every scan of a lobby, champion select or game used to
        // ask the client again for all ten players; while a game loads it is slow to answer, and a player whose
        // answer came late showed "Rank ?" or was loaded again, then the next scan had him back.
        private static readonly Dictionary<string, KeyValuePair<DateTime, Dictionary<string, object>>> _intelCache =
            new Dictionary<string, KeyValuePair<DateTime, Dictionary<string, object>>>();
        private const double IntelFreshMinutes = 3, IntelKeepMinutes = 30;

        private static Dictionary<string, object> ResolvePlayerIntel(string lcuPort, string auth, string puuid, string summonerId, string knownName, string championName, int championId, string teamId, string currentPuuid, string role, JavaScriptSerializer serializer)
        {
            KeyValuePair<DateTime, Dictionary<string, object>> hit = default(KeyValuePair<DateTime, Dictionary<string, object>>);
            bool cached = false;
            if (!string.IsNullOrEmpty(puuid))
                lock (_intelCache) cached = _intelCache.TryGetValue(puuid, out hit);
            if (cached && (DateTime.UtcNow - hit.Key).TotalMinutes < IntelFreshMinutes)
                return FromCache(hit.Value, puuid, summonerId, championName, championId, teamId, currentPuuid, role);

            var fresh = ResolvePlayerIntelFresh(lcuPort, auth, puuid, summonerId, knownName, championName, championId, teamId, currentPuuid, role, serializer);
            string pu = Convert.ToString(fresh["puuid"]);
            if (pu.Length == 0) return fresh;
            bool known = fresh["ranksKnown"] is bool && (bool)fresh["ranksKnown"] && Convert.ToString(fresh["gameName"]) != "Summoner";
            lock (_intelCache)
            {
                if (known)
                {
                    foreach (string old in _intelCache.Where(p => (DateTime.UtcNow - p.Value.Key).TotalMinutes >= IntelKeepMinutes).Select(p => p.Key).ToList()) _intelCache.Remove(old);
                    _intelCache[pu] = new KeyValuePair<DateTime, Dictionary<string, object>>(DateTime.UtcNow, new Dictionary<string, object>(fresh));
                    return fresh;
                }
                // No answer this time: what was known a little earlier is better than "Rank ?".
                if (_intelCache.TryGetValue(pu, out hit) && (DateTime.UtcNow - hit.Key).TotalMinutes < IntelKeepMinutes)
                    return FromCache(hit.Value, pu, summonerId, championName, championId, teamId, currentPuuid, role);
            }
            return fresh;
        }

        // The player as kept, with what belongs to this lobby or game: team, champion and lane.
        private static Dictionary<string, object> FromCache(Dictionary<string, object> kept, string puuid, string summonerId, string championName, int championId, string teamId, string currentPuuid, string role)
        {
            var p = new Dictionary<string, object>(kept);
            p["team"] = teamId;
            p["championId"] = championId;
            p["champion"] = p["championName"] = championName ?? "";
            p["role"] = p["assignedPosition"] = role ?? "";
            if (!string.IsNullOrEmpty(summonerId)) p["summonerId"] = summonerId;
            p["isBot"] = false;
            p["isMe"] = !string.IsNullOrEmpty(currentPuuid) && puuid == currentPuuid;
            return p;
        }

        private static Dictionary<string, object> ResolvePlayerIntelFresh(string lcuPort, string auth, string puuid, string summonerId, string knownName, string championName, int championId, string teamId, string currentPuuid, string role, JavaScriptSerializer serializer)
        {
            var player = new Dictionary<string, object>();
            string gameName = "";
            string tagLine = "";

            if (!string.IsNullOrEmpty(puuid))
            {
                try
                {
                    string sResp = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-summoner/v2/summoners/puuid/" + puuid, auth);
                    if (string.IsNullOrEmpty(sResp) || !sResp.StartsWith("{"))
                    {
                        sResp = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-summoner/v1/summoners/by-puuid/" + puuid, auth);
                    }
                    if (!string.IsNullOrEmpty(sResp) && sResp.StartsWith("{"))
                    {
                        var sDict = serializer.Deserialize<Dictionary<string, object>>(sResp);
                        if (sDict != null)
                        {
                            if (sDict.ContainsKey("gameName") && sDict["gameName"] != null) gameName = sDict["gameName"].ToString();
                            if (sDict.ContainsKey("tagLine") && sDict["tagLine"] != null) tagLine = sDict["tagLine"].ToString();
                            if (string.IsNullOrEmpty(gameName) && sDict.ContainsKey("displayName") && sDict["displayName"] != null) gameName = sDict["displayName"].ToString();
                        }
                    }
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            }

            if (string.IsNullOrEmpty(gameName) && !string.IsNullOrEmpty(summonerId) && summonerId != "0")
            {
                try
                {
                    string sResp = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-summoner/v1/summoners/" + summonerId, auth);
                    if (!string.IsNullOrEmpty(sResp) && sResp.StartsWith("{"))
                    {
                        var sDict = serializer.Deserialize<Dictionary<string, object>>(sResp);
                        if (sDict != null)
                        {
                            if (string.IsNullOrEmpty(puuid) && sDict.ContainsKey("puuid") && sDict["puuid"] != null)
                            {
                                puuid = sDict["puuid"].ToString();
                            }
                            if (sDict.ContainsKey("gameName") && sDict["gameName"] != null) gameName = sDict["gameName"].ToString();
                            if (sDict.ContainsKey("tagLine") && sDict["tagLine"] != null) tagLine = sDict["tagLine"].ToString();
                            if (string.IsNullOrEmpty(gameName) && sDict.ContainsKey("displayName") && sDict["displayName"] != null) gameName = sDict["displayName"].ToString();
                        }
                    }
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            }

            if (string.IsNullOrEmpty(gameName) && !string.IsNullOrEmpty(knownName))
            {
                if (knownName.Contains("#"))
                {
                    string[] nParts = knownName.Split(new char[] { '#' }, 2);
                    gameName = nParts[0].Trim();
                    tagLine = nParts[1].Trim();
                }
                else
                {
                    gameName = knownName.Trim();
                }

                // Without an id, only the full Riot ID finds the right player: a name alone can belong to many.
                if (string.IsNullOrEmpty(puuid) && !string.IsNullOrEmpty(gameName) && !string.IsNullOrEmpty(tagLine))
                {
                    try
                    {
                        string sResp = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-summoner/v1/summoners?name=" + Uri.EscapeDataString(gameName + "#" + tagLine), auth);
                        if (!string.IsNullOrEmpty(sResp) && sResp.StartsWith("{"))
                        {
                            var sDict = serializer.Deserialize<Dictionary<string, object>>(sResp);
                            if (sDict != null)
                            {
                                if (sDict.ContainsKey("puuid") && sDict["puuid"] != null) puuid = sDict["puuid"].ToString();
                            }
                        }
                    }
                    catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                }
            }

            if (string.IsNullOrEmpty(gameName)) gameName = "Summoner";

            player["summonerName"] = gameName;
            player["gameName"] = gameName;
            player["tagLine"] = tagLine;
            player["puuid"] = puuid ?? "";
            player["summonerId"] = summonerId ?? "";
            player["team"] = teamId;
            player["championId"] = championId;
            player["champion"] = championName ?? "";
            player["championName"] = championName ?? "";
            player["role"] = role ?? "";
            player["assignedPosition"] = role ?? "";
            player["isBot"] = false;
            player["isMe"] = (!string.IsNullOrEmpty(currentPuuid) && !string.IsNullOrEmpty(puuid) && puuid == currentPuuid);

            bool ranksKnown = false; // false = no answer, which is not the same as unranked
            string soloTier = "UNRANKED";
            string soloDivision = "";
            int soloLp = 0;
            int soloWins = 0;
            int soloLosses = 0;
            int soloWinRate = 0;

            string flexTier = "UNRANKED";
            string flexDivision = "";
            int flexLp = 0;
            int flexWins = 0;
            int flexLosses = 0;
            int flexWinRate = 0;

            if (!string.IsNullOrEmpty(puuid))
            {
                try
                {
                    string rResp = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-ranked/v1/ranked-stats/" + puuid, auth);
                    if (!string.IsNullOrEmpty(rResp) && rResp.StartsWith("{"))
                    {
                        var rDict = serializer.Deserialize<Dictionary<string, object>>(rResp);
                        if (rDict != null)
                        {
                            ranksKnown = rDict.ContainsKey("queues") || rDict.ContainsKey("queueMap");
                            // 1. Array format: rDict["queues"]
                            if (rDict.ContainsKey("queues") && rDict["queues"] is System.Collections.ArrayList)
                            {
                                var queues = (System.Collections.ArrayList)rDict["queues"];
                                foreach (var qObj in queues)
                                {
                                    var q = qObj as Dictionary<string, object>;
                                    if (q == null || !q.ContainsKey("queueType") || q["queueType"] == null) continue;
                                    string qType = q["queueType"].ToString();

                                    if (qType == "RANKED_SOLO_5x5")
                                    {
                                        if (q.ContainsKey("tier") && q["tier"] != null) soloTier = q["tier"].ToString().ToUpperInvariant();
                                        if (q.ContainsKey("division") && q["division"] != null) soloDivision = q["division"].ToString().ToUpperInvariant();
                                        if (q.ContainsKey("leaguePoints") && q["leaguePoints"] != null) int.TryParse(q["leaguePoints"].ToString(), out soloLp);
                                        if (q.ContainsKey("wins") && q["wins"] != null) int.TryParse(q["wins"].ToString(), out soloWins);
                                        if (q.ContainsKey("losses") && q["losses"] != null) int.TryParse(q["losses"].ToString(), out soloLosses);
                                        int totalGames = soloWins + soloLosses;
                                        if (totalGames > 0) soloWinRate = (int)Math.Round((double)soloWins / totalGames * 100.0);
                                    }
                                    else if (qType == "RANKED_FLEX_SR")
                                    {
                                        if (q.ContainsKey("tier") && q["tier"] != null) flexTier = q["tier"].ToString().ToUpperInvariant();
                                        if (q.ContainsKey("division") && q["division"] != null) flexDivision = q["division"].ToString().ToUpperInvariant();
                                        if (q.ContainsKey("leaguePoints") && q["leaguePoints"] != null) int.TryParse(q["leaguePoints"].ToString(), out flexLp);
                                        if (q.ContainsKey("wins") && q["wins"] != null) int.TryParse(q["wins"].ToString(), out flexWins);
                                        if (q.ContainsKey("losses") && q["losses"] != null) int.TryParse(q["losses"].ToString(), out flexLosses);
                                        int totalFlex = flexWins + flexLosses;
                                        if (totalFlex > 0) flexWinRate = (int)Math.Round((double)flexWins / totalFlex * 100.0);
                                    }
                                }
                            }

                            // 2. Dictionary format: rDict["queueMap"]
                            if (soloTier == "UNRANKED" && rDict.ContainsKey("queueMap") && rDict["queueMap"] is Dictionary<string, object>)
                            {
                                var qMap = (Dictionary<string, object>)rDict["queueMap"];
                                if (qMap.ContainsKey("RANKED_SOLO_5x5") && qMap["RANKED_SOLO_5x5"] is Dictionary<string, object>)
                                {
                                    var q = (Dictionary<string, object>)qMap["RANKED_SOLO_5x5"];
                                    if (q.ContainsKey("tier") && q["tier"] != null) soloTier = q["tier"].ToString().ToUpperInvariant();
                                    if (q.ContainsKey("division") && q["division"] != null) soloDivision = q["division"].ToString().ToUpperInvariant();
                                    if (q.ContainsKey("leaguePoints") && q["leaguePoints"] != null) int.TryParse(q["leaguePoints"].ToString(), out soloLp);
                                    if (q.ContainsKey("wins") && q["wins"] != null) int.TryParse(q["wins"].ToString(), out soloWins);
                                    if (q.ContainsKey("losses") && q["losses"] != null) int.TryParse(q["losses"].ToString(), out soloLosses);
                                    int totalGames = soloWins + soloLosses;
                                    if (totalGames > 0) soloWinRate = (int)Math.Round((double)soloWins / totalGames * 100.0);
                                }
                                if (flexTier == "UNRANKED" && qMap.ContainsKey("RANKED_FLEX_SR") && qMap["RANKED_FLEX_SR"] is Dictionary<string, object>)
                                {
                                    var q = (Dictionary<string, object>)qMap["RANKED_FLEX_SR"];
                                    if (q.ContainsKey("tier") && q["tier"] != null) flexTier = q["tier"].ToString().ToUpperInvariant();
                                    if (q.ContainsKey("division") && q["division"] != null) flexDivision = q["division"].ToString().ToUpperInvariant();
                                    if (q.ContainsKey("leaguePoints") && q["leaguePoints"] != null) int.TryParse(q["leaguePoints"].ToString(), out flexLp);
                                    if (q.ContainsKey("wins") && q["wins"] != null) int.TryParse(q["wins"].ToString(), out flexWins);
                                    if (q.ContainsKey("losses") && q["losses"] != null) int.TryParse(q["losses"].ToString(), out flexLosses);
                                    int totalFlex = flexWins + flexLosses;
                                    if (totalFlex > 0) flexWinRate = (int)Math.Round((double)flexWins / totalFlex * 100.0);
                                }
                            }
                        }
                    }
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            }

            player["ranksKnown"] = ranksKnown;
            player["soloTier"] = soloTier;
            player["soloDivision"] = (soloTier != "UNRANKED" && soloTier != "MASTER" && soloTier != "GRANDMASTER" && soloTier != "CHALLENGER") ? soloDivision : "";
            player["soloLp"] = soloLp;
            player["soloWins"] = soloWins;
            player["soloLosses"] = soloLosses;
            player["soloWinRate"] = soloWinRate;

            player["flexTier"] = flexTier;
            player["flexDivision"] = (flexTier != "UNRANKED" && flexTier != "MASTER" && flexTier != "GRANDMASTER" && flexTier != "CHALLENGER") ? flexDivision : "";
            player["flexLp"] = flexLp;
            player["flexWins"] = flexWins;
            player["flexLosses"] = flexLosses;
            player["flexWinRate"] = flexWinRate;

            return player;
        }

        private static Dictionary<string, object> TryGetLiveClientData(int lcuPort, string auth, string currentPuuid, JavaScriptSerializer serializer)
        {
            try
            {
                string json = null;
                try
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create("https://127.0.0.1:2999/liveclientdata/allgamedata");
                    req.Method = "GET";
                    req.ServerCertificateValidationCallback = delegate { return true; };
                    req.Timeout = 2000;
                    using (var resp = (HttpWebResponse)req.GetResponse())
                    using (var sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                    {
                        json = sr.ReadToEnd();
                    }
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

                if (string.IsNullOrEmpty(json))
                {
                    string gfJson = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-gameflow/v1/session", auth, 3000);
                    if (!string.IsNullOrEmpty(gfJson) && gfJson.StartsWith("{"))
                    {
                        return ParseGameflowSession(gfJson, lcuPort, auth, currentPuuid, serializer);
                    }
                    return null;
                }

                var liveDict = serializer.Deserialize<Dictionary<string, object>>(json);
                if (liveDict == null || !liveDict.ContainsKey("allPlayers")) return null;

                var allPlayersList = liveDict["allPlayers"] as System.Collections.ArrayList;
                if (allPlayersList == null || allPlayersList.Count == 0) return null;

                string activePlayerName = "";
                if (liveDict.ContainsKey("activePlayer") && liveDict["activePlayer"] is Dictionary<string, object>)
                {
                    var ap = (Dictionary<string, object>)liveDict["activePlayer"];
                    activePlayerName = LiveName(ap);
                }

                // Query LCU gameflow session to build name -> puuid map for accurate ranked stats
                var nameToPuuid = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                var nameToSid = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                try
                {
                    string gfJson = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-gameflow/v1/session", auth, 2500);
                    if (!string.IsNullOrEmpty(gfJson) && gfJson.StartsWith("{"))
                    {
                        var gf = serializer.Deserialize<Dictionary<string, object>>(gfJson);
                        if (gf != null && gf.ContainsKey("gameData") && gf["gameData"] is Dictionary<string, object>)
                        {
                            var gd = (Dictionary<string, object>)gf["gameData"];
                            // The session leaves summonerName empty now (seen in a live game: all ten), so the Riot
                            // IDs are asked for by puuid: all at once, and remembered for the whole game.
                            var ids = new Dictionary<string, System.Threading.Tasks.Task<string[]>>();
                            foreach (string tKey in new[] { "teamOne", "teamTwo" })
                                foreach (var pm in (LcuList(gd, tKey) ?? new System.Collections.ArrayList()).OfType<Dictionary<string, object>>())
                                {
                                    string pu = LcuStr(pm, "puuid");
                                    if (pu.Length > 0 && !ids.ContainsKey(pu) && LcuStr(pm, "gameName").Length == 0 && LcuStr(pm, "nameVisibilityType") != "HIDDEN")
                                        ids[pu] = System.Threading.Tasks.Task.Run(() => GameRiotId(lcuPort, auth, pu));
                                }
                            System.Threading.Tasks.Task.WaitAll(ids.Values.ToArray(), 4000);
                            foreach (string tKey in new[] { "teamOne", "teamTwo" })
                            {
                                if (gd.ContainsKey(tKey) && gd[tKey] is System.Collections.ArrayList)
                                {
                                    foreach (var pObj in (System.Collections.ArrayList)gd[tKey])
                                    {
                                        var pm = pObj as Dictionary<string, object>;
                                        if (pm == null) continue;
                                        string pPuuid = pm.ContainsKey("puuid") && pm["puuid"] != null ? pm["puuid"].ToString() : "";
                                        string pSid = pm.ContainsKey("summonerId") && pm["summonerId"] != null ? pm["summonerId"].ToString() : "";
                                        string pName = pm.ContainsKey("summonerName") && pm["summonerName"] != null ? pm["summonerName"].ToString() : "";
                                        string pGameName = pm.ContainsKey("gameName") && pm["gameName"] != null ? pm["gameName"].ToString() : "";

                                        string pTag = LcuStr(pm, "tagLine");
                                        if (ids.ContainsKey(pPuuid) && ids[pPuuid].Status == System.Threading.Tasks.TaskStatus.RanToCompletion)
                                        {
                                            pGameName = ids[pPuuid].Result[0];
                                            pTag = ids[pPuuid].Result[1];
                                        }
                                        // Two players can share a name; without the tag neither of them can be told apart.
                                        foreach (string known in new[] { pName, pGameName, pGameName.Length > 0 ? pGameName + "#" + pTag : "" }.Distinct())
                                        {
                                            if (known.Length == 0) continue;
                                            bool shared = nameToPuuid.ContainsKey(known) && nameToPuuid[known] != pPuuid;
                                            nameToPuuid[known] = shared ? "" : pPuuid;
                                            nameToSid[known] = shared ? "" : pSid;
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

                string myTeam = "ORDER";
                foreach (var pObj in allPlayersList)
                {
                    var p = pObj as Dictionary<string, object>;
                    if (p != null && LiveName(p).Length > 0)
                    {
                        if (LiveName(p) == activePlayerName && p.ContainsKey("team"))
                        {
                            myTeam = p["team"].ToString();
                            break;
                        }
                    }
                }

                var allies = new List<object>();
                var enemies = new List<object>();

                // Each player is looked up at the same time as the others; the order of the game stays.
                Func<Dictionary<string, object>, Dictionary<string, object>> one = (p) =>
                {
                    string sName = LiveName(p);
                    if (sName.Length == 0) sName = "Player";
                    string cleanName = sName.Split('#')[0].Trim();
                    string champName = p.ContainsKey("championName") && p["championName"] != null ? p["championName"].ToString() : "";
                    // championName is in the language of the game; the raw name always ends with the champion's id.
                    string shownChamp = champName;
                    string rawChamp = LcuStr(p, "rawChampionName");
                    int rawAt = rawChamp.LastIndexOf('_');
                    if (rawAt >= 0 && rawAt < rawChamp.Length - 1) champName = rawChamp.Substring(rawAt + 1);
                    bool isBot = p.ContainsKey("isBot") && p["isBot"] is bool && (bool)p["isBot"];
                    // The game writes the champion instead of the name for players who hide theirs.
                    // Riot policy: do not look them up.
                    bool hiddenByGame = !isBot && sName != activePlayerName &&
                        (cleanName.Length == 0 || cleanName == "Player" || string.Equals(cleanName, shownChamp, StringComparison.OrdinalIgnoreCase) || string.Equals(cleanName, champName, StringComparison.OrdinalIgnoreCase));
                    string team = p.ContainsKey("team") && p["team"] != null ? p["team"].ToString() : "ORDER";
                    int level = 1;
                    if (p.ContainsKey("level") && p["level"] != null) int.TryParse(p["level"].ToString(), out level);

                    string livePosition = p.ContainsKey("position") && p["position"] != null ? p["position"].ToString() : "";
                    if (livePosition == "NONE" || livePosition == "INVALID") livePosition = "";

                    int kills = 0, deaths = 0, assists = 0, cs = 0;
                    if (p.ContainsKey("scores") && p["scores"] is Dictionary<string, object>)
                    {
                        var sc = (Dictionary<string, object>)p["scores"];
                        if (sc.ContainsKey("kills") && sc["kills"] != null) int.TryParse(sc["kills"].ToString(), out kills);
                        if (sc.ContainsKey("deaths") && sc["deaths"] != null) int.TryParse(sc["deaths"].ToString(), out deaths);
                        if (sc.ContainsKey("assists") && sc["assists"] != null) int.TryParse(sc["assists"].ToString(), out assists);
                        if (sc.ContainsKey("creepScore") && sc["creepScore"] != null) int.TryParse(sc["creepScore"].ToString(), out cs);
                    }

                    string resolvedPuuid = "";
                    string resolvedSid = "";
                    if (nameToPuuid.ContainsKey(sName)) resolvedPuuid = nameToPuuid[sName];
                    else if (nameToPuuid.ContainsKey(cleanName)) resolvedPuuid = nameToPuuid[cleanName];
                    // The session did not answer this time: who had this name earlier in the game still has it.
                    if (resolvedPuuid.Length == 0) resolvedPuuid = RememberedPuuid(sName, cleanName);

                    if (nameToSid.ContainsKey(sName)) resolvedSid = nameToSid[sName];
                    else if (nameToSid.ContainsKey(cleanName)) resolvedSid = nameToSid[cleanName];

                    if (hiddenByGame || isBot) { resolvedPuuid = ""; resolvedSid = ""; }
                    var intel = ResolvePlayerIntel(lcuPort.ToString(), auth, resolvedPuuid, resolvedSid, hiddenByGame || isBot ? "" : sName, champName, 0, team, currentPuuid, livePosition, NewSerializer());
                    if (hiddenByGame) MarkHidden(intel);
                    AddLoadout(intel, p);
                    if (isBot)
                    {
                        intel["isBot"] = true;
                        intel["summonerName"] = intel["gameName"] = shownChamp + " Bot";
                        intel["soloTier"] = "BOT";
                        intel["ranksKnown"] = true;
                    }
                    intel["level"] = level;
                    intel["kills"] = kills;
                    intel["deaths"] = deaths;
                    intel["assists"] = assists;
                    intel["cs"] = cs;
                    if (sName == activePlayerName) intel["isMe"] = true;

                    intel["teamLabel"] = team == myTeam ? "Allies" : "Enemies";
                    return intel;
                };
                var tasks = allPlayersList.OfType<Dictionary<string, object>>().Select(p => System.Threading.Tasks.Task.Run(() => one(p))).ToList();
                // A lookup gives up by itself after a few seconds; a player is never left out of his team for being slow.
                try { System.Threading.Tasks.Task.WaitAll(tasks.Select(t => (System.Threading.Tasks.Task)t).ToArray(), 20000); }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                foreach (var t in tasks)
                {
                    if (t.Status != System.Threading.Tasks.TaskStatus.RanToCompletion || t.Result == null) { AppLog.Warn("lobby", "A player of the game could not be read in time."); continue; }
                    if (Convert.ToString(t.Result["teamLabel"]) == "Allies") allies.Add(t.Result); else enemies.Add(t.Result);
                }

                string gameMode = "Live Game";
                int gameTime = 0;
                if (liveDict.ContainsKey("gameData") && liveDict["gameData"] is Dictionary<string, object>)
                {
                    var gd = (Dictionary<string, object>)liveDict["gameData"];
                    if (gd.ContainsKey("gameMode") && gd["gameMode"] != null) gameMode = gd["gameMode"].ToString();
                    if (gd.ContainsKey("gameTime") && gd["gameTime"] != null)
                    {
                        double gt = 0;
                        if (double.TryParse(gd["gameTime"].ToString(), out gt)) gameTime = (int)gt;
                    }
                }

                var result = new Dictionary<string, object>
                {
                    { "gameMode", gameMode },
                    { "gameTime", gameTime },
                    { "allies", allies },
                    { "enemies", enemies },
                    { "allyTeamName", myTeam == "ORDER" ? "Blue Team (Order)" : "Red Team (Chaos)" },
                    { "enemyTeamName", myTeam == "ORDER" ? "Red Team (Chaos)" : "Blue Team (Order)" }
                };
                return result;
            }
            catch { return null; }
        }

        // Riot policy: a player the game hides is never identified.
        private static void MarkHidden(Dictionary<string, object> intel)
        {
            intel["summonerName"] = "Hidden by Riot";
            intel["gameName"] = "Hidden by Riot";
            intel["tagLine"] = "";
            intel["puuid"] = "";
            intel["hiddenByGame"] = true;
        }

        // Players whose names were shown to you in this lobby or champion select. While the game loads, the client
        // knows all ten players but not who hides their name, so nobody else is looked up before the game lists them.
        private static volatile HashSet<string> _shownPlayers = new HashSet<string>();

        // Champion select of a blind or custom game shows no other team, and must not make the loading screen
        // forget the players the lobby showed: the names seen stay until the game is over.
        private static void RememberShown(HashSet<string> shown)
        {
            var all = new HashSet<string>(_shownPlayers);
            all.UnionWith(shown);
            _shownPlayers = all;
        }

        private static void ForgetShown()
        {
            if (_shownPlayers.Count > 0) _shownPlayers = new HashSet<string>();
            lock (_gameNames) { _gameNames.Clear(); _gameIds.Clear(); }
        }

        // Riot ID -> puuid of the players of this game, from one scan to the next. Before, a player whose name
        // could not be matched in one scan had no puuid there: "Rank ?" and no games, back in the next one.
        private static readonly Dictionary<string, string> _gameNames = new Dictionary<string, string>();
        private static readonly Dictionary<string, string[]> _gameIds = new Dictionary<string, string[]>(); // the other way round

        // { name, tag }, empty when the client does not answer.
        private static string[] GameRiotId(int lcuPort, string auth, string puuid)
        {
            string[] id;
            lock (_gameNames) if (_gameIds.TryGetValue(puuid, out id)) return id;
            id = new[] { "", "" };
            KeyValuePair<DateTime, Dictionary<string, object>> hit;
            bool cached;
            lock (_intelCache) cached = _intelCache.TryGetValue(puuid, out hit);
            if (cached) id = new[] { LcuStr(hit.Value, "gameName"), LcuStr(hit.Value, "tagLine") };
            if (id[0].Length == 0 || id[0] == "Summoner")
            {
                id = new[] { "", "" };
                try
                {
                    string s = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-summoner/v2/summoners/puuid/" + puuid, auth, 2500);
                    var d = string.IsNullOrEmpty(s) || !s.StartsWith("{") ? null : NewSerializer().Deserialize<Dictionary<string, object>>(s);
                    id = new[] { LcuStr(d, "gameName"), LcuStr(d, "tagLine") };
                }
                catch (Exception ex) { AppLog.Swallowed(ex); }
            }
            if (id[0].Length == 0) return id;
            lock (_gameNames)
            {
                _gameIds[puuid] = id;
                // Two players with the same name: only the tag tells them apart.
                string other;
                _gameNames[id[0]] = _gameNames.TryGetValue(id[0], out other) && other != puuid ? "" : puuid;
                if (id[1].Length > 0) _gameNames[id[0] + "#" + id[1]] = puuid;
            }
            return id;
        }

        private static string RememberedPuuid(string name, string clean)
        {
            string pu;
            lock (_gameNames)
            {
                if (_gameNames.TryGetValue(name, out pu)) return pu;
                if (_gameNames.TryGetValue(clean, out pu)) return pu;
            }
            return "";
        }

        // The loading screen shows the names the game does not hide; the session says so for each player when it knows.
        private static bool IsShownByGame(Dictionary<string, object> member)
        {
            string v = LcuStr(member, "nameVisibilityType");
            return v.Length > 0 && v != "HIDDEN";
        }

        private static bool IsHiddenByGame(Dictionary<string, object> member, string puuid, string currentPuuid)
        {
            return LcuStr(member, "nameVisibilityType") == "HIDDEN" && !(puuid != "" && puuid == currentPuuid);
        }

        private static readonly KeyValuePair<string, int>[] SummonerSpellIds = new[] {
            Spell("SummonerFlash", 4), Spell("SummonerDot", 14), Spell("SummonerTeleport", 12), Spell("SummonerSmite", 11), Spell("SummonerHeal", 7), Spell("SummonerExhaust", 3),
            Spell("SummonerBarrier", 21), Spell("SummonerBoost", 1), Spell("SummonerHaste", 6), Spell("SummonerMana", 13), Spell("SummonerSnowball", 32)
        };
        private static KeyValuePair<string, int> Spell(string name, int id) { return new KeyValuePair<string, int>(name, id); }

        // Summoner spells and runes as the loading screen and the scoreboard show them. Never their cooldowns.
        private static void AddLoadout(Dictionary<string, object> intel, Dictionary<string, object> player)
        {
            var spells = LcuDict(player, "summonerSpells");
            var ids = new List<int>();
            foreach (string slot in new[] { "summonerSpellOne", "summonerSpellTwo" })
            {
                string raw = LcuStr(LcuDict(spells, slot), "rawDisplayName");
                int id = SummonerSpellIds.FirstOrDefault(s => raw.IndexOf(s.Key, StringComparison.OrdinalIgnoreCase) >= 0).Value;
                if (id > 0) ids.Add(id);
            }
            if (ids.Count > 0) intel["spells"] = ids;
            var runes = LcuDict(player, "runes");
            int keystone = LcuInt(LcuDict(runes, "keystone"), "id");
            if (keystone > 0) intel["runes"] = new[] { keystone, LcuInt(LcuDict(runes, "secondaryRuneTree"), "id") };
            // Not the items: what the enemies buy during the game is live information, and Riot does not allow an
            // overlay to use that (only what is known before the game).
        }

        // The game's own data names players by Riot ID now; older versions wrote summonerName. An empty name
        // made a player look hidden by the game, and he was shown without rank or games.
        private static string LiveName(Dictionary<string, object> p)
        {
            string name = LcuStr(p, "summonerName");
            if (name.Length > 0) return name;
            name = LcuStr(p, "riotId");
            if (name.Length > 0) return name;
            string game = LcuStr(p, "riotIdGameName"), tag = LcuStr(p, "riotIdTagLine");
            return game.Length > 0 ? (tag.Length > 0 ? game + "#" + tag : game) : "";
        }

        private static JavaScriptSerializer NewSerializer()
        {
            var ser = new JavaScriptSerializer();
            ser.MaxJsonLength = 20971520;
            return ser;
        }

        private static Dictionary<string, object> ParseGameflowSession(string gfJson, int lcuPort, string auth, string currentPuuid, JavaScriptSerializer serializer)
        {
            try
            {
                var gf = serializer.Deserialize<Dictionary<string, object>>(gfJson);
                if (gf == null || !gf.ContainsKey("gameData")) return null;
                // The session keeps the old teams after the game ends: only treat it as live while a game runs.
                string gfPhase = gf.ContainsKey("phase") && gf["phase"] != null ? gf["phase"].ToString() : "";
                if (gfPhase != "GameStart" && gfPhase != "InProgress" && gfPhase != "Reconnect") return null;
                var gd = gf["gameData"] as Dictionary<string, object>;
                if (gd == null) return null;

                var sides = new Dictionary<string, List<object>>();
                string mySide = "teamOne";
                // All ten are looked up at once: one after the other they took up to a minute while the client loads the game.
                var lookups = new List<Tuple<List<object>, System.Threading.Tasks.Task<Dictionary<string, object>>, Func<Dictionary<string, object>>>>();
                foreach (string key in new[] { "teamOne", "teamTwo" })
                {
                    bool blue = key == "teamOne";
                    var side = sides[key] = new List<object>();
                    var members = LcuList(gd, key);
                    if (members == null) continue;
                    foreach (var m in members.OfType<Dictionary<string, object>>())
                    {
                        string puuid = LcuStr(m, "puuid");
                        bool isMe = puuid.Length > 0 && puuid == currentPuuid;
                        if (isMe) mySide = key;
                        bool hiddenByGame = IsHiddenByGame(m, puuid, currentPuuid);
                        bool notShownYet = !hiddenByGame && !isMe && !_shownPlayers.Contains(puuid) && !IsShownByGame(m);
                        if (hiddenByGame || notShownYet) puuid = "";
                        int champId = LcuInt(m, "championId");
                        string champName = ResolveChampionNameFromId(champId), teamId = blue ? "100" : "200", label = blue ? "Blue Team" : "Red Team";
                        // The same champion can be on both teams in some modes; then there is no telling whose spells these are.
                        var picks = (LcuList(gd, "playerChampionSelections") ?? new System.Collections.ArrayList()).OfType<Dictionary<string, object>>().Where(x => champId > 0 && LcuInt(x, "championId") == champId).ToList();
                        int[] spells = picks.Count == 1 ? new[] { LcuInt(picks[0], "spell1Id"), LcuInt(picks[0], "spell2Id") } : null;
                        string lookUp = puuid;
                        bool hide = hiddenByGame || notShownYet, waiting = notShownYet;
                        // Without an id nothing is asked of the client: the champion, the team and the spells.
                        Func<string, Dictionary<string, object>> make = (who) =>
                        {
                            var intel = ResolvePlayerIntel(lcuPort.ToString(), auth, who, "", "", champName, champId, teamId, currentPuuid, "", NewSerializer());
                            if (hide) MarkHidden(intel);
                            if (waiting) intel["summonerName"] = intel["gameName"] = "Loading...";
                            intel["teamLabel"] = label;
                            if (spells != null) intel["spells"] = spells;
                            return intel;
                        };
                        var task = System.Threading.Tasks.Task.Run(() => make(lookUp));
                        lookups.Add(Tuple.Create(side, task, (Func<Dictionary<string, object>>)(() => make(""))));
                    }
                }
                try { System.Threading.Tasks.Task.WaitAll(lookups.Select(l => (System.Threading.Tasks.Task)l.Item2).ToArray(), 12000); }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                // Too slow or failed: the player stays on the team with what the game itself said, and the next scan tries again.
                foreach (var l in lookups)
                    l.Item1.Add(l.Item2.Status == System.Threading.Tasks.TaskStatus.RanToCompletion && l.Item2.Result != null ? l.Item2.Result : l.Item3());

                bool iAmBlue = mySide == "teamOne";
                var queue = LcuDict(gd, "queue");
                string mode = LcuStr(queue, "shortName");
                if (mode.Length == 0) mode = LcuStr(queue, "name");
                return new Dictionary<string, object>
                {
                    { "gameMode", mode.Length > 0 ? mode : "Game loading" },
                    { "mapName", "" },
                    { "allies", sides[mySide] },
                    { "enemies", sides[iAmBlue ? "teamTwo" : "teamOne"] },
                    { "allyTeamName", iAmBlue ? "Blue Team" : "Red Team" },
                    { "enemyTeamName", iAmBlue ? "Red Team" : "Blue Team" }
                };
            }
            catch { return null; }
        }

        private static Dictionary<string, object> TryGetChampSelectData(int lcuPort, string auth, string currentPuuid, JavaScriptSerializer serializer)
        {
            try
            {
                string csJson = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-champ-select/v1/session", auth, 3000);
                if (string.IsNullOrEmpty(csJson) || !csJson.StartsWith("{")) return null;

                var csDict = serializer.Deserialize<Dictionary<string, object>>(csJson);
                if (csDict == null) return null;
                var shown = new HashSet<string>();

                var allies = new List<object>();
                var enemies = new List<object>();

                if (csDict.ContainsKey("myTeam") && csDict["myTeam"] is System.Collections.ArrayList)
                {
                    var myTeamList = (System.Collections.ArrayList)csDict["myTeam"];
                    foreach (var item in myTeamList)
                    {
                        var m = item as Dictionary<string, object>;
                        if (m == null) continue;

                        string sid = m.ContainsKey("summonerId") && m["summonerId"] != null ? m["summonerId"].ToString() : "";
                        string puid = m.ContainsKey("puuid") && m["puuid"] != null ? m["puuid"].ToString() : "";
                        // Riot policy: never identify players the game deliberately hides (ranked champ select).
                        bool hiddenByGame = IsHiddenByGame(m, puid, currentPuuid);
                        if (hiddenByGame) { puid = ""; sid = ""; }
                        else if (puid.Length > 0) shown.Add(puid);
                        int champId = 0;
                        if (m.ContainsKey("championId") && m["championId"] != null) int.TryParse(m["championId"].ToString(), out champId);
                        if (champId == 0 && m.ContainsKey("championPickIntent") && m["championPickIntent"] != null)
                        {
                            int.TryParse(m["championPickIntent"].ToString(), out champId);
                        }

                        string champName = ResolveChampionNameFromId(champId);
                        string role = m.ContainsKey("assignedPosition") && m["assignedPosition"] != null ? m["assignedPosition"].ToString() : "";

                        var intel = ResolvePlayerIntel(lcuPort.ToString(), auth, puid, sid, "", champName, champId, "100", currentPuuid, role, serializer);
                        if (hiddenByGame) MarkHidden(intel);
                        intel["teamLabel"] = "Allies";
                        allies.Add(intel);
                    }
                }

                if (csDict.ContainsKey("theirTeam") && csDict["theirTeam"] is System.Collections.ArrayList)
                {
                    var theirTeamList = (System.Collections.ArrayList)csDict["theirTeam"];
                    foreach (var item in theirTeamList)
                    {
                        var m = item as Dictionary<string, object>;
                        if (m == null) continue;

                        string sid = m.ContainsKey("summonerId") && m["summonerId"] != null ? m["summonerId"].ToString() : "";
                        string puid = m.ContainsKey("puuid") && m["puuid"] != null ? m["puuid"].ToString() : "";
                        // Riot policy: never identify players the game deliberately hides (ranked champ select).
                        bool hiddenByGame = IsHiddenByGame(m, puid, currentPuuid);
                        if (hiddenByGame) { puid = ""; sid = ""; }
                        else if (puid.Length > 0) shown.Add(puid);
                        int champId = 0;
                        if (m.ContainsKey("championId") && m["championId"] != null) int.TryParse(m["championId"].ToString(), out champId);
                        if (champId == 0 && m.ContainsKey("championPickIntent") && m["championPickIntent"] != null)
                        {
                            int.TryParse(m["championPickIntent"].ToString(), out champId);
                        }

                        string champName = ResolveChampionNameFromId(champId);
                        string role = m.ContainsKey("assignedPosition") && m["assignedPosition"] != null ? m["assignedPosition"].ToString() : "";

                        var intel = ResolvePlayerIntel(lcuPort.ToString(), auth, puid, sid, "", champName, champId, "200", currentPuuid, role, serializer);
                        if (hiddenByGame || (puid.Length == 0 && !LcuBool(m, "isBot"))) MarkHidden(intel);
                        intel["teamLabel"] = "Enemies";
                        enemies.Add(intel);
                    }
                }

                RememberShown(shown);
                var result = new Dictionary<string, object>
                {
                    { "gameMode", "Champion Select" },
                    { "mapName", "Summoner's Rift" },
                    { "allies", allies },
                    { "enemies", enemies },
                    { "allyTeamName", "Your team" },
                    { "enemyTeamName", "Enemy team" }
                };
                return result;
            }
            catch { return null; }
        }

        private static Dictionary<string, object> TryGetLobbyData(int lcuPort, string auth, string phase, string currentPuuid, JavaScriptSerializer serializer)
        {
            try
            {
                string lobbyJson = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-lobby/v2/lobby", auth, 3000);
                if (string.IsNullOrEmpty(lobbyJson) || !lobbyJson.StartsWith("{")) return null;

                var lDict = serializer.Deserialize<Dictionary<string, object>>(lobbyJson);
                if (lDict == null) return null;

                var allies = new List<object>();
                var enemies = new List<object>();
                var processedKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                var shown = new HashSet<string>();

                bool isCustom = false;
                string gameMode = "Lobby";
                var config = LcuDict(lDict, "gameConfig");
                if (lDict.ContainsKey("gameConfig") && lDict["gameConfig"] is Dictionary<string, object>)
                {
                    var gc = (Dictionary<string, object>)lDict["gameConfig"];
                    if (gc.ContainsKey("isCustom") && gc["isCustom"] != null) isCustom = Convert.ToBoolean(gc["isCustom"]);
                    if (gc.ContainsKey("gameMode") && gc["gameMode"] != null) gameMode = gc["gameMode"].ToString();
                }

                // 1. Process customGame teams (teamOne / teamTwo) if present in custom match
                if (isCustom && lDict.ContainsKey("customGame") && lDict["customGame"] is Dictionary<string, object>)
                {
                    var cg = (Dictionary<string, object>)lDict["customGame"];
                    foreach (var teamPair in new[] { new { Key = "teamOne", TeamId = 100 }, new { Key = "teamTwo", TeamId = 200 } })
                    {
                        if (cg.ContainsKey(teamPair.Key) && cg[teamPair.Key] is System.Collections.ArrayList)
                        {
                            var tList = (System.Collections.ArrayList)cg[teamPair.Key];
                            foreach (var item in tList)
                            {
                                var m = item as Dictionary<string, object>;
                                if (m == null) continue;

                                bool isBot = false;
                                if (m.ContainsKey("isBot") && m["isBot"] != null) isBot = Convert.ToBoolean(m["isBot"]);

                                int botChampId = 0;
                                if (m.ContainsKey("botChampionId") && m["botChampionId"] != null) int.TryParse(m["botChampionId"].ToString(), out botChampId);
                                if (botChampId == 0 && m.ContainsKey("championId") && m["championId"] != null) int.TryParse(m["championId"].ToString(), out botChampId);

                                string champName = ResolveChampionNameFromId(botChampId);

                                if (isBot || botChampId > 0)
                                {
                                    string botDiff = (m.ContainsKey("botDifficulty") && m["botDifficulty"] != null) ? m["botDifficulty"].ToString() : "BOT";
                                    string botName = (m.ContainsKey("name") && m["name"] != null) ? m["name"].ToString() : (champName + " Bot");

                                    var botIntel = new Dictionary<string, object>
                                    {
                                        { "summonerName", botName },
                                        { "gameName", botName },
                                        { "tagLine", "BOT" },
                                        { "puuid", "bot_" + botChampId + "_" + teamPair.TeamId },
                                        { "summonerId", "" },
                                        { "team", teamPair.TeamId.ToString() },
                                        { "teamLabel", teamPair.TeamId == 100 ? "Team 1 (Blue)" : "Team 2 (Red)" },
                                        { "championId", botChampId },
                                        { "champion", champName },
                                        { "championName", champName },
                                        { "role", botDiff },
                                        { "assignedPosition", botDiff },
                                        { "isBot", true },
                                        { "isMe", false },
                                        { "soloTier", "BOT" },
                                        { "soloDivision", botDiff },
                                        { "soloLp", 0 },
                                        { "soloWins", 0 },
                                        { "soloLosses", 0 },
                                        { "soloWinRate", 0 },
                                        { "flexTier", "UNRANKED" },
                                        { "flexDivision", "" },
                                        { "flexLp", 0 }
                                    };

                                    processedKeys.Add("bot_" + botName + "_" + teamPair.TeamId);
                                    if (teamPair.TeamId == 200) enemies.Add(botIntel);
                                    else allies.Add(botIntel);
                                }
                            }
                        }
                    }
                }

                // 2. Process lobby members
                if (lDict.ContainsKey("members") && lDict["members"] is System.Collections.ArrayList)
                {
                    var members = (System.Collections.ArrayList)lDict["members"];
                    foreach (var item in members)
                    {
                        var m = item as Dictionary<string, object>;
                        if (m == null) continue;

                        string sid = m.ContainsKey("summonerId") && m["summonerId"] != null ? m["summonerId"].ToString() : "";
                        string puid = m.ContainsKey("puuid") && m["puuid"] != null ? m["puuid"].ToString() : "";
                        int teamId = 100;
                        if (m.ContainsKey("teamId") && m["teamId"] != null) int.TryParse(m["teamId"].ToString(), out teamId);

                        bool isBot = false;
                        if (m.ContainsKey("isBot") && m["isBot"] != null) isBot = Convert.ToBoolean(m["isBot"]);

                        int botChampId = 0;
                        if (m.ContainsKey("botChampionId") && m["botChampionId"] != null) int.TryParse(m["botChampionId"].ToString(), out botChampId);
                        string champName = ResolveChampionNameFromId(botChampId);

                        string rolePreference = "";
                        string pos1 = (m.ContainsKey("firstPositionPreference") && m["firstPositionPreference"] != null) ? m["firstPositionPreference"].ToString() : "";
                        string pos2 = (m.ContainsKey("secondPositionPreference") && m["secondPositionPreference"] != null) ? m["secondPositionPreference"].ToString() : "";
                        if (!string.IsNullOrEmpty(pos1) && pos1 != "UNSELECTED")
                        {
                            rolePreference = (!string.IsNullOrEmpty(pos2) && pos2 != "UNSELECTED") ? (pos1 + "/" + pos2) : pos1;
                        }

                        string memberKey = (!string.IsNullOrEmpty(puid) ? puid : (!string.IsNullOrEmpty(sid) ? sid : champName)) + "_" + teamId;
                        if (processedKeys.Contains(memberKey)) continue;
                        processedKeys.Add(memberKey);

                        if (isBot || (isCustom && botChampId > 0 && string.IsNullOrEmpty(puid)))
                        {
                            string botDiff = (m.ContainsKey("botDifficulty") && m["botDifficulty"] != null) ? m["botDifficulty"].ToString() : "BOT";
                            string botName = champName + " Bot";
                            var botIntel = new Dictionary<string, object>
                            {
                                { "summonerName", botName },
                                { "gameName", botName },
                                { "tagLine", "BOT" },
                                { "puuid", memberKey },
                                { "summonerId", sid },
                                { "team", teamId.ToString() },
                                { "teamLabel", teamId == 200 ? "Team 2 (Red)" : "Team 1 (Blue)" },
                                { "championId", botChampId },
                                { "champion", champName },
                                { "championName", champName },
                                { "role", botDiff },
                                { "assignedPosition", botDiff },
                                { "isBot", true },
                                { "isMe", false },
                                { "soloTier", "BOT" },
                                { "soloDivision", botDiff },
                                { "soloLp", 0 },
                                { "soloWins", 0 },
                                { "soloLosses", 0 },
                                { "soloWinRate", 0 },
                                { "flexTier", "UNRANKED" },
                                { "flexDivision", "" },
                                { "flexLp", 0 }
                            };
                            if (isCustom && teamId == 200) enemies.Add(botIntel);
                            else allies.Add(botIntel);
                        }
                        else
                        {
                            if (puid.Length > 0) shown.Add(puid);
                            var intel = ResolvePlayerIntel(lcuPort.ToString(), auth, puid, sid, ResolveMemberName(m), champName, botChampId, teamId.ToString(), currentPuuid, rolePreference, serializer);

                            if (isCustom && teamId == 200)
                            {
                                intel["teamLabel"] = "Team 2 (Red)";
                                enemies.Add(intel);
                            }
                            else
                            {
                                intel["teamLabel"] = isCustom ? "Team 1 (Blue)" : "Party Members";
                                allies.Add(intel);
                            }
                        }
                    }
                }

                RememberShown(shown);
                var result = new Dictionary<string, object>
                {
                    { "gameMode", isCustom ? "Custom Game Lobby" : (gameMode + " Lobby") },
                    { "queueId", LcuInt(config, "queueId") }, { "modeId", LcuStr(config, "gameMode") }, { "mapId", LcuInt(config, "mapId") },
                    { "mapName", isCustom ? "Custom Match" : gameMode },
                    { "allies", allies },
                    { "enemies", enemies },
                    { "allyTeamName", isCustom ? "Team 1 (Blue)" : "Party Members" },
                    { "enemyTeamName", isCustom ? "Team 2 (Red)" : "Opponents (Searching...)" }
                };
                return result;
            }
            catch { return null; }
        }

        #endregion
    }
}

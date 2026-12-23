using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace LoLRandomizer
{
    public partial class MainForm
    {
        // ------------------------------------------------------------------
        // Player scouting (Porofessor-style): last 20 games per player, read
        // from the League client's own match history (no external API, no quota).
        // ------------------------------------------------------------------

        internal static bool TryGetLcuAuth(out int port, out string authToken)
        {
            port = 0; authToken = null;
            string lockfile = FindLockfile();
            if (string.IsNullOrEmpty(lockfile)) return false;
            string lockContent;
            using (var fs = new FileStream(lockfile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
            using (var sr = new StreamReader(fs, Encoding.UTF8)) { lockContent = sr.ReadToEnd(); }
            string[] parts = lockContent.Split(new char[] { ':' }, 5);
            if (parts.Length < 4 || !int.TryParse(parts[2].Trim(), out port)) return false;
            authToken = Convert.ToBase64String(Encoding.ASCII.GetBytes("riot:" + parts[3].Trim()));
            return true;
        }

        private static readonly Dictionary<string, KeyValuePair<DateTime, Dictionary<string, object>>> _scoutCache =
            new Dictionary<string, KeyValuePair<DateTime, Dictionary<string, object>>>();

        private static Dictionary<string, object> ScoutOnePlayer(int port, string authToken, string puuid, bool isMe)
        {
            lock (_scoutCache)
            {
                KeyValuePair<DateTime, Dictionary<string, object>> hit;
                if (_scoutCache.TryGetValue(puuid, out hit) && (DateTime.UtcNow - hit.Key).TotalMinutes < 3) return hit.Value;
            }

            var ser = new JavaScriptSerializer();
            ser.MaxJsonLength = 20971520;
            var result = new Dictionary<string, object> { { "puuid", puuid } };
            var rows = new List<object>();
            string mh = LcuGet("https://127.0.0.1:" + port + "/lol-match-history/v1/products/lol/" + Uri.EscapeDataString(puuid) + "/matches?begIndex=0&endIndex=49", authToken, 8000);
            if (string.IsNullOrEmpty(mh))
            {
                result["error"] = "Match history unavailable";
                return result;
            }
            var root = ser.Deserialize<Dictionary<string, object>>(mh);
            if (root != null && root.ContainsKey("platformId") && root["platformId"] != null) result["platformId"] = root["platformId"].ToString();
            var gamesWrap = root != null && root.ContainsKey("games") ? root["games"] as Dictionary<string, object> : null;
            var games = gamesWrap != null && gamesWrap.ContainsKey("games") ? gamesWrap["games"] as System.Collections.ArrayList : null;
            if (games == null || games.Count == 0)
            {
                // Usually somebody who just joined: the client has not loaded their history yet. Never kept, the page asks again.
                result["empty"] = true;
                result["games"] = rows;
                return result;
            }
            foreach (var gObj in games)
            {
                var g = gObj as Dictionary<string, object>;
                if (g == null) continue;
                var parts = g.ContainsKey("participants") ? g["participants"] as System.Collections.ArrayList : null;
                if (parts == null || parts.Count == 0) continue;

                // The list endpoint only includes the requested player; still match by identity when present.
                Dictionary<string, object> me = parts[0] as Dictionary<string, object>;
                var ids = g.ContainsKey("participantIdentities") ? g["participantIdentities"] as System.Collections.ArrayList : null;
                if (ids != null && parts.Count > 1)
                {
                    foreach (var idObj in ids)
                    {
                        var idDict = idObj as Dictionary<string, object>;
                        var pl = idDict != null && idDict.ContainsKey("player") ? idDict["player"] as Dictionary<string, object> : null;
                        if (pl != null && pl.ContainsKey("puuid") && Convert.ToString(pl["puuid"]) == puuid)
                        {
                            int pid = Convert.ToInt32(idDict["participantId"]);
                            foreach (var pObj in parts)
                            {
                                var pd = pObj as Dictionary<string, object>;
                                if (pd != null && pd.ContainsKey("participantId") && Convert.ToInt32(pd["participantId"]) == pid) me = pd;
                            }
                        }
                    }
                }
                if (me == null) continue;
                var st = me.ContainsKey("stats") ? me["stats"] as Dictionary<string, object> : null;
                if (st == null) continue;
                int queue = LcuInt(g, "queueId");
                if (queue == 0) continue; // custom games say little, and Riot asks not to show those of others
                if (!isMe && IsMayhemQueue(queue)) continue; // Riot keeps these private: they are not in its API either
                string mode = LcuStr(g, "gameMode");
                if (mode == "JADE" || mode == "BRAWL" || (queue >= 4300 && queue < 4400)) continue; // no statistics about League Classic and Brawl
                rows.Add(new Dictionary<string, object>
                {
                    { "id", g.ContainsKey("gameId") ? g["gameId"] : 0 },
                    { "t", g.ContainsKey("gameCreation") ? g["gameCreation"] : 0 },
                    { "d", g.ContainsKey("gameDuration") ? g["gameDuration"] : 0 },
                    { "q", g.ContainsKey("queueId") ? g["queueId"] : 0 },
                    { "c", me.ContainsKey("championId") ? me["championId"] : 0 },
                    { "tm", me.ContainsKey("teamId") ? me["teamId"] : 0 },
                    { "r", LcuBool(st, "gameEndedInEarlySurrender") },
                    { "w", st.ContainsKey("win") && Convert.ToBoolean(st["win"]) },
                    { "k", st.ContainsKey("kills") ? st["kills"] : 0 },
                    { "de", st.ContainsKey("deaths") ? st["deaths"] : 0 },
                    { "a", st.ContainsKey("assists") ? st["assists"] : 0 },
                    { "cs", LcuInt(st, "totalMinionsKilled") + LcuInt(st, "neutralMinionsKilled") },
                    { "dm", LcuInt(st, "totalDamageDealtToChampions") },
                    { "vs", LcuInt(st, "visionScore") },
                    // What tells the role of a game: Smite, the role quest, the support item.
                    { "s", new[] { LcuInt(me, "spell1Id"), LcuInt(me, "spell2Id") } },
                    { "qi", LcuInt(st, "roleBoundItem") },
                    { "it", LcuItems(st) }
                });
            }
            result["games"] = rows;

            // Champion mastery (best effort; not every client build exposes it for other players).
            try
            {
                string ms = LcuGet("https://127.0.0.1:" + port + "/lol-champion-mastery/v1/" + Uri.EscapeDataString(puuid) + "/champion-mastery", authToken, 4000);
                if (!string.IsNullOrEmpty(ms) && ms.TrimStart().StartsWith("["))
                {
                    var list = ser.Deserialize<System.Collections.ArrayList>(ms);
                    var mastery = new Dictionary<string, object>();
                    foreach (var mObj in list)
                    {
                        var md = mObj as Dictionary<string, object>;
                        if (md == null || !md.ContainsKey("championId")) continue;
                        mastery[Convert.ToString(md["championId"])] = md.ContainsKey("championPoints") ? md["championPoints"] : 0;
                    }
                    result["mastery"] = mastery;
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

            lock (_scoutCache)
            {
                // The app may run for days: nobody's games stay longer than they are used.
                foreach (string old in _scoutCache.Where(p => (DateTime.UtcNow - p.Value.Key).TotalMinutes >= 3).Select(p => p.Key).ToList()) _scoutCache.Remove(old);
                _scoutCache[puuid] = new KeyValuePair<DateTime, Dictionary<string, object>>(DateTime.UtcNow, result);
            }
            return result;
        }

        public static string ScoutPlayersJson(string payloadJson)
        {
            var ser = new JavaScriptSerializer();
            ser.MaxJsonLength = 20971520;
            var res = new Dictionary<string, object> { { "scoutType", "players" } };
            try
            {
                var req = ser.Deserialize<Dictionary<string, object>>(payloadJson) ?? new Dictionary<string, object>();
                res["requestId"] = req.ContainsKey("requestId") ? req["requestId"] : 0;
                var puuids = new List<string>();
                if (req.ContainsKey("puuids") && req["puuids"] is System.Collections.ArrayList)
                {
                    foreach (var o in (System.Collections.ArrayList)req["puuids"])
                    {
                        string pu = Convert.ToString(o);
                        if (!string.IsNullOrEmpty(pu) && Regex.IsMatch(pu, "^[A-Za-z0-9_-]{20,100}$") && !puuids.Contains(pu)) puuids.Add(pu);
                    }
                }
                int port; string authToken;
                if (puuids.Count == 0 || !TryGetLcuAuth(out port, out authToken))
                {
                    res["players"] = new List<object>();
                    return ser.Serialize(res);
                }
                string myPuuid = GetCurrentSummonerPuuid(port, authToken, ser);
                // Up to 10 players, fetched in parallel.
                var tasks = new List<Task<Dictionary<string, object>>>();
                foreach (string pu in puuids.GetRange(0, Math.Min(10, puuids.Count)))
                {
                    string cp = pu;
                    tasks.Add(Task.Run(() =>
                    {
                        try { return ScoutOnePlayer(port, authToken, cp, cp == myPuuid); }
                        catch (Exception ex) { return new Dictionary<string, object> { { "puuid", cp }, { "error", ex.Message } }; }
                    }));
                }
                Task.WaitAll(tasks.ToArray(), 20000);
                var players = new List<object>();
                foreach (var tk in tasks) if (tk.IsCompleted && !tk.IsFaulted) players.Add(tk.Result);
                res["players"] = players;
                // Queue of the current lobby / game, so stats can be compared like for like.
                try
                {
                    string gf = LcuGet("https://127.0.0.1:" + port + "/lol-gameflow/v1/session", authToken, 3000);
                    var gfObj = string.IsNullOrEmpty(gf) ? null : ser.Deserialize<Dictionary<string, object>>(gf);
                    var gd = gfObj != null && gfObj.ContainsKey("gameData") ? gfObj["gameData"] as Dictionary<string, object> : null;
                    var q = gd != null && gd.ContainsKey("queue") ? gd["queue"] as Dictionary<string, object> : null;
                    if (q != null && q.ContainsKey("id") && q["id"] != null) res["queueId"] = Convert.ToInt32(q["id"]);
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            }
            catch (Exception ex)
            {
                res["error"] = ex.Message;
            }
            return ser.Serialize(res);
        }
    }
}

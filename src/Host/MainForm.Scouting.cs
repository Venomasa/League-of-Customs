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

        // late: when given, the client's games come back at once and OP.GG's are sent to it as soon as they are in,
        // player by player. Without it, OP.GG is waited for.
        private static Dictionary<string, object> ScoutOnePlayer(int port, string authToken, string puuid, bool isMe, Action<Dictionary<string, object>> late = null)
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
            // For other players the client gives its last 20 games or so, whatever range is asked (tried on a live
            // client: begIndex and endIndex change nothing). Its first answer often fails while it fetches them, so
            // it is asked a second time before the page is told to come back later.
            // OP.GG at the same time: its 20 games fill in what the client leaves out (see MainForm.ScoutOpgg.cs).
            var opggTask = Task.Run(() => ScoutFromOpgg(port, authToken, puuid, isMe));
            var games = new System.Collections.ArrayList();
            bool answered = false;
            for (int attempt = 0; attempt < 2 && !answered; attempt++)
            {
                if (attempt > 0) Thread.Sleep(600);
                string mh = LcuGet("https://127.0.0.1:" + port + "/lol-match-history/v1/products/lol/" + Uri.EscapeDataString(puuid) + "/matches?begIndex=0&endIndex=49", authToken, 8000);
                if (string.IsNullOrEmpty(mh)) continue;
                var root = ser.Deserialize<Dictionary<string, object>>(mh);
                answered = root != null;
                if (root != null && root.ContainsKey("platformId") && root["platformId"] != null) result["platformId"] = root["platformId"].ToString();
                var gamesWrap = root != null && root.ContainsKey("games") ? root["games"] as Dictionary<string, object> : null;
                var page = gamesWrap != null && gamesWrap.ContainsKey("games") ? gamesWrap["games"] as System.Collections.ArrayList : null;
                if (page != null) games = page;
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
                if (!IsUsableScoutGame(g, isMe)) continue;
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
            int counted = rows.Count;
            var clientRows = rows;
            Dictionary<string, object> mastery = ScoutMastery(port, authToken, puuid, ser);
            Func<OpggScout, Dictionary<string, object>> build = op =>
            {
                var opgg = op.Rows;
                var r = new Dictionary<string, object> { { "puuid", puuid } };
                if (op.Ranked != null) r["ranked"] = op.Ranked;
                if (op.LastSeason != null) r["lastSeason"] = op.LastSeason;
                if (result.ContainsKey("platformId")) r["platformId"] = result["platformId"];
                if (mastery != null) r["mastery"] = mastery;
                // Right after a game the client may list only the last game or two (seen on a live client: 2 games,
                // where it had listed 50 an hour before). The games seen earlier are kept with the new ones.
                var all = KeptScoutRows(puuid, MergeScoutRows(clientRows, opgg));
                if (all.Count == 0)
                {
                    // No game from anywhere. Not kept: the page asks again later.
                    if (!answered) { r["error"] = "Match history unavailable"; return r; }
                    // Usually somebody who just joined: the client has not loaded their history yet.
                    if (games.Count == 0) { r["empty"] = true; r["games"] = all; return r; }
                    // Every recent game was a custom, ARAM: Mayhem or Brawl game: an answer, not a failure, and the page says why.
                    r["filtered"] = games.Count;
                }
                r["games"] = all;
                r["sources"] = new Dictionary<string, object> { { "client", counted }, { "opgg", opgg.Count } };
                return r;
            };

            // OP.GG answers in two or three seconds, sometimes not at all: the client's games are not held back
            // for it, unless it is quick (or already known from a little earlier).
            var found = new OpggScout();
            bool opggDone = false;
            try { opggDone = opggTask.Wait(late == null ? 8000 : 1200); if (opggDone) found = opggTask.Result; }
            catch (Exception ex) { AppLog.Swallowed(ex); opggDone = true; }
            var now = build(found);
            KeepScout(puuid, now);
            if (!opggDone && late != null)
            {
                opggTask.ContinueWith(t =>
                {
                    try
                    {
                        if (t.Status != TaskStatus.RanToCompletion || t.Result == null || !t.Result.Any) return;
                        var later = build(t.Result);
                        KeepScout(puuid, later);
                        late(later);
                    }
                    catch (Exception ex) { AppLog.Swallowed(ex); }
                });
            }
            return now;
        }

        // Kept for three minutes, unless there was nothing: then the page asks again sooner.
        private static void KeepScout(string puuid, Dictionary<string, object> result)
        {
            if (result.ContainsKey("error") || result.ContainsKey("empty")) return;
            lock (_scoutCache)
            {
                // The app may run for days: nobody's games stay longer than they are used.
                foreach (string old in _scoutCache.Where(p => (DateTime.UtcNow - p.Value.Key).TotalMinutes >= 3).Select(p => p.Key).ToList()) _scoutCache.Remove(old);
                _scoutCache[puuid] = new KeyValuePair<DateTime, Dictionary<string, object>>(DateTime.UtcNow, result);
            }
        }

        // Champion mastery (best effort; not every client build exposes it for other players).
        private static Dictionary<string, object> ScoutMastery(int port, string authToken, string puuid, JavaScriptSerializer ser)
        {
            try
            {
                string ms = LcuGet("https://127.0.0.1:" + port + "/lol-champion-mastery/v1/" + Uri.EscapeDataString(puuid) + "/champion-mastery", authToken, 4000);
                if (string.IsNullOrEmpty(ms) || !ms.TrimStart().StartsWith("[")) return null;
                var mastery = new Dictionary<string, object>();
                foreach (var mObj in ser.Deserialize<System.Collections.ArrayList>(ms))
                {
                    var md = mObj as Dictionary<string, object>;
                    if (md == null || !md.ContainsKey("championId")) continue;
                    mastery[Convert.ToString(md["championId"])] = md.ContainsKey("championPoints") ? md["championPoints"] : 0;
                }
                return mastery;
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); return null; }
        }

        private static string _scoutRegion, _scoutRegionAuth;
        private static readonly object _scoutRegionLock = new object();
        private static DateTime _scoutRegionFailed = DateTime.MinValue;

        // OP.GG's name for the server this client is on. The client's password changes with every start of it, so a
        // change of account is noticed.
        private static string ScoutRegion(int port, string auth, JavaScriptSerializer ser)
        {
            lock (_scoutRegionLock)
            {
                if (_scoutRegionAuth == auth) return _scoutRegion;
                if ((DateTime.UtcNow - _scoutRegionFailed).TotalSeconds < 5) return null; // ten players wait here: ask once
                try
                {
                    var rl = ser.Deserialize<Dictionary<string, object>>(LcuGet("https://127.0.0.1:" + port + "/riotclient/region-locale", auth, 4000) ?? "{}");
                    string r = LcuStr(rl, "region").Trim();
                    if (r.Length == 0) { _scoutRegionFailed = DateTime.UtcNow; return null; }
                    _scoutRegion = LcuRegionFromPlatform(r) ?? r.ToLowerInvariant(); // "EUNE", but "LA1", "OC1" or "ME1" elsewhere
                    _scoutRegionAuth = auth;
                    return _scoutRegion;
                }
                catch (Exception ex) { AppLog.Swallowed(ex); _scoutRegionFailed = DateTime.UtcNow; return null; }
            }
        }

        // OP.GG's games of a player the client can name. Lobby players are on the server of this client.
        private static OpggScout ScoutFromOpgg(int port, string auth, string puuid, bool isMe)
        {
            var ser = new JavaScriptSerializer();
            string name, tag;
            if (!ScoutRiotId(port, auth, puuid, ser, out name, out tag)) return new OpggScout();
            string region = ScoutRegion(port, auth, ser);
            if (string.IsNullOrEmpty(region)) return new OpggScout();
            return OpggScoutFor(puuid, name, tag, region, isMe);
        }

        // The scouted games of each player, kept on disk (cache\profiles\scout): the newest 50, for 60 days,
        // of the last 400 players met.
        private static readonly object _scoutStoreLock = new object();
        private const int ScoutKeep = 50;
        private const double ScoutKeepDays = 60;
        private const int ScoutKeepPlayers = 400;
        private static bool _scoutTidied;

        // Once per start: the files of players not met for 60 days, and the oldest beyond 400.
        private static void TidyScoutFiles(string dir)
        {
            if (_scoutTidied) return;
            _scoutTidied = true;
            int n = 0;
            foreach (var f in new DirectoryInfo(dir).GetFiles("*.json").OrderByDescending(x => x.LastWriteTimeUtc))
            {
                if (++n <= ScoutKeepPlayers && (DateTime.UtcNow - f.LastWriteTimeUtc).TotalDays < ScoutKeepDays) continue;
                try { f.Delete(); } catch (Exception ex) { AppLog.Swallowed(ex); }
            }
        }

        // fresh: this answer's games, merged into what was kept and saved; null only reads what was kept.
        private static List<object> KeptScoutRows(string puuid, List<object> fresh)
        {
            var result = fresh ?? new List<object>();
            try
            {
                if (!Regex.IsMatch(puuid ?? "", "^[A-Za-z0-9_-]{20,100}$")) return result;
                string dir = Path.Combine(GetProfilesCacheDir(), "scout");
                string path = Path.Combine(dir, puuid + ".json");
                var ser = new JavaScriptSerializer { MaxJsonLength = 20971520 };
                var byId = new Dictionary<string, object>();
                lock (_scoutStoreLock)
                {
                    if (File.Exists(path))
                    {
                        var old = ser.Deserialize<System.Collections.ArrayList>(File.ReadAllText(path, Encoding.UTF8));
                        if (old != null)
                            foreach (var o in old)
                            {
                                var d = o as Dictionary<string, object>;
                                if (d != null && d.ContainsKey("id")) byId[Convert.ToString(d["id"])] = d;
                            }
                    }
                    if (fresh != null) foreach (var o in fresh) { var d = o as Dictionary<string, object>; if (d != null && d.ContainsKey("id")) byId[Convert.ToString(d["id"])] = d; }
                    long oldest = (long)(DateTime.UtcNow.AddDays(-ScoutKeepDays) - new DateTime(1970, 1, 1)).TotalMilliseconds;
                    Func<object, long> time = o => { try { return Convert.ToInt64(((Dictionary<string, object>)o)["t"]); } catch { return 0; } };
                    Func<object, bool> fromOpgg = o => Convert.ToString(((Dictionary<string, object>)o).ContainsKey("src") ? ((Dictionary<string, object>)o)["src"] : "") == "opgg";
                    var recent = byId.Values.Where(o => time(o) >= oldest).ToList();
                    var merged = MergeScoutRows(recent.Where(o => !fromOpgg(o)).ToList(), recent.Where(fromOpgg).ToList()).Take(ScoutKeep).ToList();
                    if (fresh != null && fresh.Count > 0)
                    {
                        Directory.CreateDirectory(dir);
                        string tmp = path + ".tmp";
                        File.WriteAllText(tmp, ser.Serialize(merged), new UTF8Encoding(false));
                        if (File.Exists(path)) File.Replace(tmp, path, null); else File.Move(tmp, path);
                        TidyScoutFiles(dir);
                    }
                    return merged;
                }
            }
            catch (Exception ex) { AppLog.Swallowed(ex); return result; }
        }

        private static bool IsUsableScoutGame(Dictionary<string, object> g, bool isMe)
        {
            int queue = LcuInt(g, "queueId");
            if (queue == 0) return false; // custom games say little, and Riot asks not to show those of others
            if (!isMe && IsMayhemQueue(queue)) return false; // Riot keeps these private: they are not in its API either
            string mode = LcuStr(g, "gameMode");
            if (mode == "JADE" || mode == "BRAWL" || (queue >= 4300 && queue < 4400)) return false; // no statistics about League Classic and Brawl
            return true;
        }

        public static string ScoutPlayersJson(string payloadJson)
        {
            return ScoutPlayersJson(payloadJson, null);
        }

        // post: sends the answer itself, then one more for each player whose OP.GG games come in later.
        // Those wait until the first answer is out, so they never get to the page before it and get overwritten.
        public static string ScoutPlayersJson(string payloadJson, Action<string> post)
        {
            var firstSent = new ManualResetEventSlim(false);
            Action<Dictionary<string, object>> late = null;
            if (post != null)
                late = player =>
                {
                    firstSent.Wait(30000);
                    post(new JavaScriptSerializer { MaxJsonLength = 20971520 }.Serialize(new Dictionary<string, object> {
                        { "scoutType", "players" }, { "requestId", 0 }, { "late", true }, { "players", new List<object> { player } } }));
                };
            string first = ScoutPlayersFirst(payloadJson, late);
            if (post != null) { post(first); firstSent.Set(); }
            return first;
        }

        private static string ScoutPlayersFirst(string payloadJson, Action<Dictionary<string, object>> late)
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
                        try { return ScoutOnePlayer(port, authToken, cp, cp == myPuuid, late); }
                        catch (Exception ex) { return new Dictionary<string, object> { { "puuid", cp }, { "error", ex.Message } }; }
                    }));
                }
                Task.WaitAll(tasks.ToArray(), 22000); // two tries of 8 s each, and the mastery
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

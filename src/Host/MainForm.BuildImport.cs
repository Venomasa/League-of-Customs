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
        // Champ select build import (OP.GG stats -> runes, spells, item set)
        // ------------------------------------------------------------------

        // Reads only what the build importer needs from the local player's champ select slot.
        public static string GetMyChampSelectJson()
        {
            var ser = new JavaScriptSerializer();
            ser.MaxJsonLength = 20971520;
            var result = new Dictionary<string, object> { { "buildType", "my-champ-select" }, { "inChampSelect", false } };
            try
            {
                string lockfile = FindLockfile();
                if (string.IsNullOrEmpty(lockfile)) return ser.Serialize(result);
                string lockContent;
                using (var fs = new FileStream(lockfile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                using (var sr = new StreamReader(fs, Encoding.UTF8)) { lockContent = sr.ReadToEnd(); }
                string[] parts = lockContent.Split(new char[] { ':' }, 5);
                if (parts.Length < 4) return ser.Serialize(result);
                string port = parts[2].Trim();
                string auth = Convert.ToBase64String(Encoding.ASCII.GetBytes("riot:" + parts[3].Trim()));

                string csJson = LcuGet("https://127.0.0.1:" + port + "/lol-champ-select/v1/session", auth, 3000);
                if (string.IsNullOrEmpty(csJson)) return ser.Serialize(result);
                var cs = ser.Deserialize<Dictionary<string, object>>(csJson);
                if (cs == null || !cs.ContainsKey("localPlayerCellId")) return ser.Serialize(result);
                int localCell = Convert.ToInt32(cs["localPlayerCellId"]);
                result["inChampSelect"] = true;
                result["benchEnabled"] = cs.ContainsKey("benchEnabled") && Convert.ToBoolean(cs["benchEnabled"]);

                int championId = 0, intentId = 0;
                string assigned = "";
                var wanted = new List<object>(); // what the teammates picked or show they want
                if (cs.ContainsKey("myTeam") && cs["myTeam"] is System.Collections.ArrayList)
                {
                    foreach (var mObj in (System.Collections.ArrayList)cs["myTeam"])
                    {
                        var m = mObj as Dictionary<string, object>;
                        if (m == null || !m.ContainsKey("cellId")) continue;
                        if (Convert.ToInt32(m["cellId"]) != localCell)
                        {
                            long wants = LcuLong(m, "championId") > 0 ? LcuLong(m, "championId") : LcuLong(m, "championPickIntent");
                            if (wants > 0) wanted.Add(wants);
                            continue;
                        }
                        if (m.ContainsKey("championId")) championId = Convert.ToInt32(m["championId"]);
                        if (m.ContainsKey("championPickIntent")) intentId = Convert.ToInt32(m["championPickIntent"]);
                        if (m.ContainsKey("assignedPosition") && m["assignedPosition"] != null) assigned = m["assignedPosition"].ToString();
                    }
                }

                // Locked in = my pick action is completed (ARAM / blind picks have no pick action: champion set means locked).
                bool locked = championId > 0, banning = false; // banning: your own ban is still to come
                if (cs.ContainsKey("actions") && cs["actions"] is System.Collections.ArrayList)
                {
                    foreach (var gObj in (System.Collections.ArrayList)cs["actions"])
                    {
                        var g = gObj as System.Collections.ArrayList;
                        if (g == null) continue;
                        foreach (var aObj in g)
                        {
                            var a = aObj as Dictionary<string, object>;
                            if (a == null) continue;
                            if (a.ContainsKey("actorCellId") && Convert.ToInt32(a["actorCellId"]) == localCell && LcuStr(a, "type") == "ban" &&
                                !(a.ContainsKey("completed") && Convert.ToBoolean(a["completed"]))) banning = true;
                            if (a.ContainsKey("actorCellId") && Convert.ToInt32(a["actorCellId"]) == localCell &&
                                a.ContainsKey("type") && Convert.ToString(a["type"]) == "pick")
                            {
                                locked = a.ContainsKey("completed") && Convert.ToBoolean(a["completed"]);
                            }
                        }
                    }
                }

                var bans = LcuDict(cs, "bans");
                var banned = new List<object>();
                foreach (string side in new[] { "myTeamBans", "theirTeamBans" })
                    foreach (var id in LcuList(bans, side) ?? new System.Collections.ArrayList()) banned.Add(id);
                result["bans"] = banned;
                result["banning"] = banning;
                result["wanted"] = wanted;

                AddMode(result, "https://127.0.0.1:" + port, auth, ser);

                result["championId"] = championId > 0 ? championId : intentId;
                result["locked"] = championId > 0 && locked;
                result["hovering"] = championId == 0 && intentId > 0;
                result["assignedPosition"] = assigned;
            }
            catch (Exception ex)
            {
                result["error"] = ex.Message;
            }
            return ser.Serialize(result);
        }

        private static readonly Dictionary<string, KeyValuePair<DateTime, string>> _buildCache = new Dictionary<string, KeyValuePair<DateTime, string>>();

        // Fetches OP.GG champion stats for one champion/position/mode. The raw tool text is parsed in JS.
        public static string FetchChampionBuildJson(string paramJson)
        {
            var ser = new JavaScriptSerializer();
            var req = ser.Deserialize<Dictionary<string, object>>(paramJson) ?? new Dictionary<string, object>();
            string champion = req.ContainsKey("champion") ? Convert.ToString(req["champion"]) : "";
            string position = req.ContainsKey("position") ? Convert.ToString(req["position"]) : "mid";
            string mode = req.ContainsKey("mode") ? Convert.ToString(req["mode"]) : "ranked";
            var res = new Dictionary<string, object>
            {
                { "buildType", "champion-build" },
                { "requestId", req.ContainsKey("requestId") ? req["requestId"] : 0 },
                { "champion", champion }, { "position", position }, { "mode", mode }
            };
            if (!Regex.IsMatch(champion, "^[A-Z0-9_]{2,40}$") || !Regex.IsMatch(position, "^(top|mid|jungle|adc|support)$") || !Regex.IsMatch(mode, "^(ranked|flex|aram|urf|nexus_blitz)$"))
            {
                res["ok"] = false; res["error"] = "Invalid build request.";
                return ser.Serialize(res);
            }

            string cacheKey = champion + "|" + position + "|" + mode;
            string savedFile = Path.Combine(GetWikiCacheDir(), "build_" + champion + "_" + position + "_" + mode + ".txt");
            lock (_buildCache)
            {
                KeyValuePair<DateTime, string> hit;
                if (_buildCache.TryGetValue(cacheKey, out hit) && (DateTime.UtcNow - hit.Key).TotalMinutes < 30)
                {
                    res["ok"] = true; res["text"] = hit.Value; res["cached"] = true;
                    return ser.Serialize(res);
                }
            }

            try
            {
                var args = new Dictionary<string, object>
                {
                    { "champion", champion },
                    { "position", position },
                    { "game_mode", mode },
                    { "desired_output_fields", new List<object>
                        {
                            "data.summary.average_stats.{play,win_rate,pick_rate,ban_rate,kda,tier,rank}",
                            "data.summary.positions[].name",
                            "data.summary.positions[].stats.{play,role_rate,win_rate,pick_rate}",
                            "data.runes.{id,primary_page_id,primary_page_name,primary_rune_ids[],primary_rune_names[],secondary_page_id,secondary_page_name,secondary_rune_ids[],secondary_rune_names[],stat_mod_ids[],stat_mod_names[],play,win,pick_rate}",
                            "data.summoner_spells.{ids[],ids_names[],play,win,pick_rate}",
                            "data.starter_items.{ids[],ids_names[],play,win,pick_rate}",
                            "data.boots.{ids[],ids_names[],play,win,pick_rate}",
                            "data.core_items.{ids[],ids_names[],play,win,pick_rate}",
                            "data.fourth_items[].{ids[],ids_names[],play,win,pick_rate}",
                            "data.fifth_items[].{ids[],ids_names[],play,win,pick_rate}",
                            "data.sixth_items[].{ids[],ids_names[],play,win,pick_rate}",
                            "data.skills.{order[],play,win,pick_rate}",
                            "data.skill_masteries.{ids[],play,win,pick_rate}",
                            "data.strong_counters[].{champion_id,champion_name,play,my_win_rate}",
                            "data.weak_counters[].{champion_id,champion_name,play,my_win_rate}"
                        }
                    }
                };
                string raw;
                try { raw = PostOpggJsonRpc("lol_get_champion_analysis", args, 7000); }
                catch (WebException) { raw = PostOpggJsonRpc("lol_get_champion_analysis", args, 12000); } // usually only a slow first connection
                string text = null;
                if (!string.IsNullOrEmpty(raw))
                {
                    var rpc = ser.Deserialize<Dictionary<string, object>>(OpggAnswer(raw));
                    var result = rpc != null && rpc.ContainsKey("result") ? rpc["result"] as Dictionary<string, object> : null;
                    var content = result != null && result.ContainsKey("content") ? result["content"] as System.Collections.ArrayList : null;
                    if (content != null && content.Count > 0)
                    {
                        var first = content[0] as Dictionary<string, object>;
                        if (first != null && first.ContainsKey("text")) text = Convert.ToString(first["text"]);
                    }
                    if (text == null && rpc != null && rpc.ContainsKey("error"))
                    {
                        var err = rpc["error"] as Dictionary<string, object>;
                        return BuildFailure(ser, res, savedFile, err != null && err.ContainsKey("message") ? Convert.ToString(err["message"]) : "OP.GG error");
                    }
                }
                // A real answer starts with its field names; anything else is an error in words.
                if (string.IsNullOrEmpty(text) || !text.TrimStart().StartsWith("class ")) return BuildFailure(ser, res, savedFile, "OP.GG sent no build data.");
                try { File.WriteAllText(savedFile, text, new UTF8Encoding(false)); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                lock (_buildCache) { _buildCache[cacheKey] = new KeyValuePair<DateTime, string>(DateTime.UtcNow, text); }
                res["ok"] = true; res["text"] = text;
            }
            catch (Exception ex)
            {
                return BuildFailure(ser, res, savedFile, "Could not reach OP.GG: " + ex.Message);
            }
            return ser.Serialize(res);
        }

        // The answer may come framed as server-sent events: the data line has it.
        private static string OpggAnswer(string raw)
        {
            if (!raw.TrimStart().StartsWith("{"))
                foreach (string line in raw.Split('\n'))
                    if (line.StartsWith("data:")) return line.Substring(5).Trim();
            return raw;
        }

        // [[id, games, wins], ...] of single items or champions.
        private static List<int[]> OpggCounts(System.Collections.ArrayList list, Func<Dictionary<string, object>, int> id)
        {
            return (list ?? new System.Collections.ArrayList()).OfType<Dictionary<string, object>>()
                .Select(x => new[] { id(x), LcuInt(x, "play"), LcuInt(x, "win") }).Where(x => x[0] > 0 && x[1] > 0).ToList();
        }

        // A champion against everybody it meets in this lane: { list: [[championId, games, wins], ...] }.
        // OP.GG sends it along with its page about one opponent, so that one has to be named.
        // With versus also what is built against that opponent: { items, boots } in the same form.
        public static string FetchLaneMatchupsJson(string paramJson)
        {
            var ser = NewBigSerializer();
            var req = ser.Deserialize<Dictionary<string, object>>(paramJson) ?? new Dictionary<string, object>();
            string champion = LcuStr(req, "champion"), opponent = LcuStr(req, "opponent"), position = LcuStr(req, "position");
            bool versus = LcuBool(req, "versus");
            var res = new Dictionary<string, object> { { "buildType", "lane-matchups" }, { "champion", champion }, { "position", position }, { "opponent", opponent }, { "versus", versus }, { "ok", false } };
            if (!Regex.IsMatch(champion, "^[A-Z0-9_]{2,40}$") || !Regex.IsMatch(opponent, "^[A-Z0-9_]{2,40}$") || !Regex.IsMatch(position, "^(top|mid|jungle|adc|support)$")) return ser.Serialize(res);
            string file = Path.Combine(GetWikiCacheDir(), (versus ? "versus_" + champion + "_" + opponent : "matchups_" + champion) + "_" + position + ".json");
            try
            {
                var saved = new FileInfo(file);
                if (saved.Exists && (DateTime.UtcNow - saved.LastWriteTimeUtc).TotalHours < 12) return File.ReadAllText(file, Encoding.UTF8);
            }
            catch (Exception ex) { AppLog.Swallowed(ex); }
            try
            {
                var rpc = ser.Deserialize<Dictionary<string, object>>(OpggAnswer(PostOpggJsonRpc("lol_get_lane_matchup_guide", new Dictionary<string, object> {
                    { "my_champion", champion }, { "opponent_champion", opponent }, { "position", position }
                }, 15000)));
                var content = LcuList(LcuDict(rpc, "result"), "content");
                string text = content != null && content.Count > 0 ? LcuStr(content[0] as Dictionary<string, object>, "text") : "";
                var data = text.StartsWith("{") ? LcuDict(ser.Deserialize<Dictionary<string, object>>(text), "data") : null;
                var counters = OpggCounts(LcuList(data, "counters"), c => LcuInt(c, "champion_id"));
                if (counters.Count > 0)
                {
                    res["list"] = counters;
                    if (versus)
                    {
                        Func<Dictionary<string, object>, int> only = x => { var ids = LcuList(x, "ids"); return ids != null && ids.Count == 1 ? Convert.ToInt32(ids[0]) : 0; };
                        res["items"] = OpggCounts(LcuList(data, "last_items"), only);
                        res["boots"] = OpggCounts(LcuList(data, "boots"), only);
                    }
                    res["ok"] = true;
                    File.WriteAllText(file, ser.Serialize(res), new UTF8Encoding(false));
                }
            }
            catch (Exception ex) { AppLog.Swallowed(ex); }
            return ser.Serialize(res);
        }

        // What a champion builds in a lane, more than one way: { paths, boots, runes: [[id, ...], games, wins], lanes, against }.
        // OP.GG has such lists only for games against a named opponent, so those of the five it meets most are added up.
        public static string FetchPopularBuildsJson(string paramJson)
        {
            var ser = NewBigSerializer();
            var req = ser.Deserialize<Dictionary<string, object>>(paramJson) ?? new Dictionary<string, object>();
            string champion = LcuStr(req, "champion"), position = LcuStr(req, "position"), start = LcuStr(req, "opponent");
            int requestId = LcuInt(req, "requestId");
            var res = new Dictionary<string, object> { { "buildType", "popular-builds" }, { "requestId", requestId }, { "champion", champion }, { "position", position }, { "ok", false } };
            if (!Regex.IsMatch(champion, "^[A-Z0-9_]{2,40}$") || !Regex.IsMatch(start, "^[A-Z0-9_]{2,40}$") || !Regex.IsMatch(position, "^(top|mid|jungle|adc|support)$")) return ser.Serialize(res);
            string file = Path.Combine(GetWikiCacheDir(), "popular_" + champion + "_" + position + ".json");
            Func<double, string> saved = hours =>
            {
                try
                {
                    var info = new FileInfo(file);
                    double age = info.Exists ? (DateTime.UtcNow - info.LastWriteTimeUtc).TotalHours : double.MaxValue;
                    if (age > hours) return null;
                    var old = ser.Deserialize<Dictionary<string, object>>(File.ReadAllText(file, Encoding.UTF8));
                    old["requestId"] = requestId;
                    if (age > 24) old["savedDays"] = (int)(age / 24);
                    return ser.Serialize(old);
                }
                catch (Exception ex) { AppLog.Swallowed(ex); return null; }
            };
            string fresh = saved(12);
            if (fresh != null) return fresh;
            try
            {
                var first = OpggMatchup(champion, start, position);
                var often = (LcuList(first, "counters") ?? new System.Collections.ArrayList()).OfType<Dictionary<string, object>>()
                    .Where(c => LcuInt(c, "play") > 0).OrderByDescending(c => LcuInt(c, "play")).Take(5).ToList();
                if (often.Count == 0) throw new InvalidDataException("no opponents listed");
                var asked = often.Select(c => Task.Run(() =>
                {
                    string key = OpggKey(LcuStr(c, "champion_name"));
                    if (key == start) return first;
                    try { return OpggMatchup(champion, key, position); }
                    catch (Exception ex) { AppLog.Swallowed(ex); return null; }
                })).ToArray();
                Task.WaitAll(asked);
                var paths = new Dictionary<string, object[]>(); var boots = new Dictionary<string, object[]>(); var runes = new Dictionary<string, object[]>();
                var against = new List<object>();
                for (int i = 0; i < asked.Length; i++)
                {
                    var data = asked[i].Result;
                    if (data == null) continue;
                    against.Add(LcuInt(often[i], "champion_id"));
                    foreach (var depth in (LcuList(data, "combination_items") ?? new System.Collections.ArrayList()).OfType<Dictionary<string, object>>())
                        AddOpggCounts(paths, LcuList(depth, "items"), x => OpggIds(x, "ids"), 3);
                    AddOpggCounts(boots, LcuList(data, "boots"), x => OpggIds(x, "ids"), 1);
                    foreach (var page in (LcuList(data, "rune_pages") ?? new System.Collections.ArrayList()).OfType<Dictionary<string, object>>())
                        AddOpggCounts(runes, LcuList(page, "builds"), x =>
                            new[] { LcuInt(x, "primary_page_id"), LcuInt(x, "secondary_page_id") }.Concat(OpggIds(x, "primary_rune_ids")).Concat(OpggIds(x, "secondary_rune_ids")).Concat(OpggIds(x, "stat_mod_ids")).ToArray(), 11);
                }
                if (paths.Count == 0 || runes.Count == 0) throw new InvalidDataException("no item paths or rune pages");
                res["paths"] = paths.Values; res["boots"] = boots.Values; res["runes"] = runes.Values; res["against"] = against;
                res["lanes"] = (LcuList(LcuDict(first, "summary"), "positions") ?? new System.Collections.ArrayList()).OfType<Dictionary<string, object>>()
                    .Select(p => new object[] { LcuStr(p, "name").ToLowerInvariant(), LcuInt(LcuDict(p, "stats"), "play") }).ToList();
                res["ok"] = true;
                string text = ser.Serialize(res);
                if (against.Count == often.Count) File.WriteAllText(file, text, new UTF8Encoding(false));
                return text;
            }
            catch (Exception ex)
            {
                AppLog.Warn("build", "popular " + champion + " " + position + ": " + ex.Message);
                return saved(24 * 30) ?? ser.Serialize(res);
            }
        }

        private static Dictionary<string, object> OpggMatchup(string champion, string opponent, string position)
        {
            var ser = NewBigSerializer();
            var rpc = ser.Deserialize<Dictionary<string, object>>(OpggAnswer(PostOpggJsonRpc("lol_get_lane_matchup_guide", new Dictionary<string, object> {
                { "my_champion", champion }, { "opponent_champion", opponent }, { "position", position }
            }, 12000)));
            var content = LcuList(LcuDict(rpc, "result"), "content");
            string text = content != null && content.Count > 0 ? LcuStr(content[0] as Dictionary<string, object>, "text") : "";
            var data = text.StartsWith("{") ? LcuDict(ser.Deserialize<Dictionary<string, object>>(text), "data") : null;
            if (data == null) throw new InvalidDataException("no data against " + opponent);
            return data;
        }

        // "Dr. Mundo" -> DR_MUNDO, like opggChampionKey() of the page.
        private static string OpggKey(string name)
        {
            return Regex.Replace(Regex.Replace(name ?? "", "[^A-Za-z ]", "").Trim(), " +", "_").ToUpperInvariant();
        }

        private static int[] OpggIds(Dictionary<string, object> entry, string key)
        {
            return (LcuList(entry, key) ?? new System.Collections.ArrayList()).OfType<int>().ToArray();
        }

        // Adds [ids, games, wins] of the lists that are at least this long; the same ids in the same order are one entry.
        private static void AddOpggCounts(Dictionary<string, object[]> sums, System.Collections.ArrayList list, Func<Dictionary<string, object>, int[]> ids, int least)
        {
            foreach (var x in (list ?? new System.Collections.ArrayList()).OfType<Dictionary<string, object>>())
            {
                int[] all = ids(x);
                if (all.Length < least || LcuInt(x, "play") <= 0) continue;
                string key = string.Join("-", all);
                object[] sum;
                if (!sums.TryGetValue(key, out sum)) sums[key] = sum = new object[] { all, 0, 0 };
                sum[1] = (int)sum[1] + LcuInt(x, "play");
                sum[2] = (int)sum[2] + LcuInt(x, "win");
            }
        }

        // OP.GG did not answer: the last build it gave for this champion and lane, up to a month old, is better than none.
        private static string BuildFailure(JavaScriptSerializer ser, Dictionary<string, object> res, string savedFile, string error)
        {
            AppLog.Warn("build", res["champion"] + " " + res["position"] + " " + res["mode"] + ": " + error);
            res["ok"] = false;
            res["error"] = error;
            try
            {
                var file = new FileInfo(savedFile);
                if (file.Exists && (DateTime.UtcNow - file.LastWriteTimeUtc).TotalDays < 30)
                {
                    res["text"] = File.ReadAllText(savedFile, Encoding.UTF8);
                    res["ok"] = true;
                    res["savedDays"] = (int)(DateTime.UtcNow - file.LastWriteTimeUtc).TotalDays;
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            return ser.Serialize(res);
        }
    }
}

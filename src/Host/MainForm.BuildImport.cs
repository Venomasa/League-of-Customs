using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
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
                if (cs.ContainsKey("myTeam") && cs["myTeam"] is System.Collections.ArrayList)
                {
                    foreach (var mObj in (System.Collections.ArrayList)cs["myTeam"])
                    {
                        var m = mObj as Dictionary<string, object>;
                        if (m == null || !m.ContainsKey("cellId") || Convert.ToInt32(m["cellId"]) != localCell) continue;
                        if (m.ContainsKey("championId")) championId = Convert.ToInt32(m["championId"]);
                        if (m.ContainsKey("championPickIntent")) intentId = Convert.ToInt32(m["championPickIntent"]);
                        if (m.ContainsKey("assignedPosition") && m["assignedPosition"] != null) assigned = m["assignedPosition"].ToString();
                    }
                }

                // Locked in = my pick action is completed (ARAM / blind picks have no pick action: champion set means locked).
                bool locked = championId > 0;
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
                            if (a.ContainsKey("actorCellId") && Convert.ToInt32(a["actorCellId"]) == localCell &&
                                a.ContainsKey("type") && Convert.ToString(a["type"]) == "pick")
                            {
                                locked = a.ContainsKey("completed") && Convert.ToBoolean(a["completed"]);
                            }
                        }
                    }
                }

                string gameMode = "";
                try
                {
                    string gf = LcuGet("https://127.0.0.1:" + port + "/lol-gameflow/v1/session", auth, 2500);
                    if (!string.IsNullOrEmpty(gf))
                    {
                        var gfo = ser.Deserialize<Dictionary<string, object>>(gf);
                        var gd = gfo != null && gfo.ContainsKey("gameData") ? gfo["gameData"] as Dictionary<string, object> : null;
                        var q = gd != null && gd.ContainsKey("queue") ? gd["queue"] as Dictionary<string, object> : null;
                        if (q != null)
                        {
                            if (q.ContainsKey("gameMode")) gameMode = Convert.ToString(q["gameMode"]);
                            if (q.ContainsKey("id")) result["queueId"] = Convert.ToInt32(q["id"]);
                        }
                    }
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

                result["championId"] = championId > 0 ? championId : intentId;
                result["locked"] = championId > 0 && locked;
                result["hovering"] = championId == 0 && intentId > 0;
                result["assignedPosition"] = assigned;
                result["gameMode"] = gameMode;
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
                    if (!raw.TrimStart().StartsWith("{"))
                    {
                        // Server-sent events framing: take the data line.
                        foreach (string line in raw.Split('\n'))
                            if (line.StartsWith("data:")) { raw = line.Substring(5).Trim(); break; }
                    }
                    var rpc = ser.Deserialize<Dictionary<string, object>>(raw);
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

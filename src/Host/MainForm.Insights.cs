// Answers kept on disk (tier list, partners, professional games), the other player of a comparison, and replays.
// Part of MainForm; see src/LeagueOfCustoms.cs for fields shared by all parts.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace LoLRandomizer
{
    public partial class MainForm
    {
        private static double NowMs() { return (DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalMilliseconds; }

        // The answer of a web source with "ok", "text" and "at", used again until it is too old or a new patch is out.
        // While the source does not answer, the last one is used, marked as stale. fetch returns null for a useless answer.
        private static string SavedAnswer(string fileName, string patch, double hours, Dictionary<string, object> head, string source, Func<string> fetch)
        {
            var ser = NewBigSerializer();
            string file = Path.Combine(GetWikiCacheDir(), fileName);
            Dictionary<string, object> saved = null;
            try
            {
                if (File.Exists(file)) saved = ser.Deserialize<Dictionary<string, object>>(File.ReadAllText(file, Encoding.UTF8));
                if (saved != null && LcuStr(saved, "text").Length == 0) saved = null;
            }
            catch (Exception ex) { AppLog.Swallowed(ex); }
            if (saved != null && LcuStr(saved, "patch") == patch && NowMs() - Convert.ToDouble(saved["at"]) < hours * 3600 * 1000) return ser.Serialize(saved);

            var res = new Dictionary<string, object>(head);
            string error = source + " has no numbers for this right now.";
            try
            {
                string text = fetch();
                if (text != null)
                {
                    res["ok"] = true;
                    res["patch"] = patch;
                    res["at"] = (long)NowMs();
                    res["text"] = text;
                    string json = ser.Serialize(res);
                    try { File.WriteAllText(file, json, new UTF8Encoding(false)); } catch (Exception ex) { AppLog.Swallowed(ex); }
                    return json;
                }
            }
            catch (Exception ex) { error = "Could not reach " + source + ": " + ex.Message; }
            AppLog.Warn("source", fileName + ": " + error);
            if (saved != null)
            {
                saved["stale"] = true;
                return ser.Serialize(saved);
            }
            res["ok"] = false;
            res["error"] = error;
            return ser.Serialize(res);
        }

        // The text of an OP.GG tool's answer; it is parsed on the page.
        private static string OpggToolText(string tool, Dictionary<string, object> arguments)
        {
            var rpc = NewBigSerializer().Deserialize<Dictionary<string, object>>(OpggAnswer(PostOpggJsonRpc(tool, arguments, 15000)));
            var content = LcuList(LcuDict(rpc, "result"), "content");
            return content != null && content.Count > 0 ? LcuStr(content[0] as Dictionary<string, object>, "text") : "";
        }

        // OP.GG's champion tiers of every lane, ranked from Emerald up.
        public static string FetchTierListJson(string patch)
        {
            const string fields = "].{champion,play,win,pick_rate,ban_rate,kda,tier,rank,rank_prev_patch}";
            return SavedAnswer("tier_list.json", patch, 6, new Dictionary<string, object> { { "buildType", "tier-list" } }, "OP.GG", () =>
            {
                string text = OpggToolText("lol_list_lane_meta_champions", new Dictionary<string, object> {
                    { "position", "all" },
                    { "desired_output_fields", new[] { "top", "jungle", "mid", "adc", "support" }.Select(p => "data.positions." + p + "[" + fields).ToList() }
                });
                return text.StartsWith("class ") && text.Length > 4000 ? text : null; // a new patch may start with a short list, an error is shorter
            });
        }

        // Champions of the partner lane next to this champion. { champion: OP.GG's key, lane, partner, patch }
        public static string FetchSynergiesJson(string paramJson)
        {
            var req = NewBigSerializer().Deserialize<Dictionary<string, object>>(paramJson) ?? new Dictionary<string, object>();
            string champion = LcuStr(req, "champion"), lane = LcuStr(req, "lane"), partner = LcuStr(req, "partner");
            if (!Regex.IsMatch(champion, "^[A-Z_]{2,30}$") || !Regex.IsMatch(lane, "^[a-z]{3,8}$") || !Regex.IsMatch(partner, "^[a-z]{3,8}$")) return null;
            var head = new Dictionary<string, object> { { "buildType", "synergies" }, { "champion", champion }, { "lane", lane }, { "partner", partner } };
            return SavedAnswer("synergy_" + champion + "_" + lane + "_" + partner + ".json", LcuStr(req, "patch"), 24, head, "OP.GG", () =>
            {
                string text = OpggToolText("lol_get_champion_synergies", new Dictionary<string, object> {
                    { "champion", champion }, { "my_position", lane }, { "synergy_position", partner },
                    { "desired_output_fields", new[] { "data.synergies[].{synergy_champion_id,play,win}" } }
                });
                return text.StartsWith("class ") || text.Trim() == "[]" ? text : null; // []: nobody plays the champion there
            });
        }

        // The latest games on a champion in the top professional leagues, from Leaguepedia. Its text is under CC BY-SA:
        // the page names it as the source. { champion: name, key }
        public static string FetchProGamesJson(string paramJson)
        {
            var req = NewBigSerializer().Deserialize<Dictionary<string, object>>(paramJson) ?? new Dictionary<string, object>();
            string name = LcuStr(req, "name"), key = LcuStr(req, "key");
            if (!Regex.IsMatch(name, "^[A-Za-z.'& ]{2,30}$") || !Regex.IsMatch(key, "^[A-Za-z0-9]{2,30}$")) return null;
            var head = new Dictionary<string, object> { { "buildType", "pro-games" }, { "key", key } };
            return SavedAnswer("pro_" + key + ".json", "", 12, head, "Leaguepedia", () =>
            {
                var q = new Dictionary<string, string> {
                    { "action", "cargoquery" }, { "format", "json" }, { "limit", "8" },
                    { "tables", "ScoreboardPlayers=SP,ScoreboardGames=SG,Tournaments=T" },
                    { "join_on", "SP.GameId=SG.GameId,SG.OverviewPage=T.OverviewPage" },
                    { "fields", "SP.Link=player,SP.Team=team,SP.TeamVs=versus,SP.Kills=k,SP.Deaths=d,SP.Assists=a,SP.Items=items,SP.Runes=runes,SP.SecondaryTree=tree,SP.SummonerSpells=spells,SP.PlayerWin=win,SP.DateTime_UTC=date,SP.IngameRole=role,SG.Tournament=event,SG.Patch=patch" },
                    { "where", "SP.Champion=\"" + name + "\" AND T.TournamentLevel=\"Primary\" AND SP.DateTime_UTC>\"" + DateTime.UtcNow.AddYears(-1).ToString("yyyy-MM-dd") + "\"" },
                    { "order_by", "SP.DateTime_UTC DESC" }
                };
                var http = (HttpWebRequest)WebRequest.Create("https://lol.fandom.com/api.php?" + string.Join("&", q.Select(p => p.Key + "=" + Uri.EscapeDataString(p.Value))));
                http.UserAgent = "LeagueOfCustoms/0.8";
                http.Timeout = 15000;
                http.Proxy = null;
                using (var resp = http.GetResponse())
                using (var reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    string text = reader.ReadToEnd();
                    return text.Contains("\"cargoquery\"") ? text : null; // else an error, like too many requests
                }
            });
        }

        // ---- bridge: get-profile and get-compare-profile:<name>|<tag>|<region> ----
        // The League client first (no proxy request when it can answer), then the proxy, then OP.GG.
        private string LoadProfileJson(string paramStr)
        {
            string json = null;
            try { json = TryLcuProfileJson(paramStr); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            if (json == null && _useProxy && !string.IsNullOrEmpty(_proxyUrl))
            {
                try { json = FetchProxyProfileJson(paramStr); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            }
            if (string.IsNullOrEmpty(json) || json.Contains("\"error\"")) return FetchOpggProfileJson(paramStr);
            NoteApiAccount(json);
            StoreMatchesFromProfileJson(json);
            return json;
        }

        // ---- bridge: replay:<state|download|watch>|<matchId> ----
        // Replays belong to the League client: it says whether there is one, keeps it and plays it.
        private void HandleReplayRequest(string paramStr)
        {
            Task.Run(() =>
            {
                string[] parts = (paramStr ?? "").Split('|');
                string action = parts[0], id = parts.Length > 1 ? parts[1] : "";
                var res = new Dictionary<string, object> { { "replayType", "state" }, { "gameId", id }, { "state", "client" }, { "progress", 0 } };
                try
                {
                    var m = Regex.Match(id, @"^([A-Z0-9]{2,6})_(\d{5,15})$");
                    var s = m.Success ? GetLcuSession() : null;
                    if (s != null && string.Equals(m.Groups[1].Value, s.PlatformId, StringComparison.OrdinalIgnoreCase))
                    {
                        string game = m.Groups[2].Value;
                        string failed = action == "state" ? null : LcuPost(s, "/lol-replays/v1/rofls/" + game + "/" + (action == "watch" ? "watch" : "download"), "{\"componentType\":\"replay-button_match-history\"}");
                        if (failed != null) AppLog.Warn("replay", failed);
                        var data = ReplayMetadata(s, game);
                        string state = LcuStr(data, "state");
                        res["state"] = failed != null ? "error" : state.Length > 0 ? state : "missingOrExpired";
                        res["progress"] = LcuInt(data, "downloadProgress");
                    }
                }
                catch (Exception ex)
                {
                    AppLog.Swallowed(ex);
                    res["state"] = "error";
                }
                PostToWeb(NewBigSerializer().Serialize(res));
            });
        }

        // The client only knows the replays of games it has shown itself; the others are introduced to it first.
        private static Dictionary<string, object> ReplayMetadata(LcuSession s, string game)
        {
            string path = "/lol-replays/v1/metadata/" + game;
            var data = LcuGetDict(s, path, 4000);
            if (data != null) return data;
            var g = LcuGetDict(s, "/lol-match-history/v1/games/" + game, 8000);
            if (g == null || LcuStr(g, "gameVersion").Length == 0) return null;
            LcuPost(s, "/lol-replays/v2/metadata/" + game + "/create", new JavaScriptSerializer().Serialize(new Dictionary<string, object> {
                { "gameVersion", LcuStr(g, "gameVersion") }, { "gameType", LcuStr(g, "gameType") }, { "queueId", LcuInt(g, "queueId") },
                { "gameEnd", LcuLong(g, "gameCreation") + LcuLong(g, "gameDuration") * 1000 }
            }));
            return LcuGetDict(s, path, 4000);
        }

        // null when it went well, else the client's error.
        private static string LcuPost(LcuSession s, string path, string body)
        {
            string login = Encoding.ASCII.GetString(Convert.FromBase64String(s.Auth.Substring(s.Auth.LastIndexOf(' ') + 1)));
            string answer = LcuRequest(s.Port, login.Substring(login.IndexOf(':') + 1), "POST", path, body);
            return answer != null && answer.StartsWith("ERROR:") ? answer : null;
        }
    }
}

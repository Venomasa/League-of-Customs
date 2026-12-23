// Recent games of a lobby player from OP.GG, merged with the League client's own.
// The client gives its newest 20 games or so of another player, sometimes only the last one or two right
// after a game, and sometimes nothing. OP.GG gives 20 games in one call, but only as of the last time
// somebody looked the player up there: it can be a day behind. Together the newest games come from the
// client and the older ones from OP.GG, and a game both have is counted once.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Web.Script.Serialization;

namespace LoLRandomizer
{
    public partial class MainForm
    {
        private static readonly Dictionary<string, KeyValuePair<DateTime, OpggScout>> _opggScoutCache =
            new Dictionary<string, KeyValuePair<DateTime, OpggScout>>();
        private const double OpggScoutMinutes = 15, OpggScoutFailedMinutes = 2;

        // What OP.GG knows of a player: his last 20 games, his ranked record this season (wins and losses, which
        // the client does not tell for other players), and his rank last season.
        internal sealed class OpggScout
        {
            public List<object> Rows = new List<object>();
            public Dictionary<string, object> Ranked;     // solo / flex: tier, division, lp, w, l
            public Dictionary<string, object> LastSeason; // tier, division, queue
            public bool Complete;                          // both the games and the profile came
            public bool Any { get { return Rows.Count > 0 || Ranked != null || LastSeason != null; } }
        }

        // OP.GG's names for queues, as the client numbers them. Others (bots, events) are left out.
        private static readonly Dictionary<string, int> OpggQueues = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase)
        {
            { "SOLORANKED", 420 }, { "FLEXRANKED", 440 }, { "NORMAL", 400 }, { "BLIND", 430 }, { "QUICKPLAY", 480 },
            { "SWIFTPLAY", 480 }, { "CLASH", 700 }, { "ARAM", 450 }, { "ARENA", 1700 }, { "URF", 900 }
        };

        // Riot ID of a player, from the client.
        private static bool ScoutRiotId(int port, string auth, string puuid, JavaScriptSerializer ser, out string name, out string tag)
        {
            name = tag = "";
            try
            {
                string s = LcuGet("https://127.0.0.1:" + port + "/lol-summoner/v2/summoners/puuid/" + Uri.EscapeDataString(puuid), auth, 4000);
                if (string.IsNullOrEmpty(s) || !s.StartsWith("{")) return false;
                var d = ser.Deserialize<Dictionary<string, object>>(s);
                name = LcuStr(d, "gameName");
                tag = LcuStr(d, "tagLine");
            }
            catch (Exception ex) { AppLog.Swallowed(ex); }
            return name.Length > 0 && tag.Length > 0;
        }

        // The player on OP.GG: games and profile asked at the same time. Nothing in it when OP.GG does not know
        // him or does not answer; that, or only half an answer, is asked for again two minutes later.
        private static OpggScout OpggScoutFor(string puuid, string name, string tag, string region, bool isMe)
        {
            // The page asks again while the first request still runs: that one answers both.
            System.Threading.Tasks.TaskCompletionSource<OpggScout> mine = null;
            System.Threading.Tasks.Task<OpggScout> running;
            lock (_opggScoutCache)
            {
                KeyValuePair<DateTime, OpggScout> hit;
                if (_opggScoutCache.TryGetValue(puuid, out hit))
                {
                    double age = (DateTime.UtcNow - hit.Key).TotalMinutes;
                    if (age < (hit.Value.Complete ? OpggScoutMinutes : OpggScoutFailedMinutes)) return hit.Value;
                }
                if (!_opggScoutRunning.TryGetValue(puuid, out running))
                {
                    mine = new System.Threading.Tasks.TaskCompletionSource<OpggScout>();
                    _opggScoutRunning[puuid] = mine.Task;
                }
            }
            if (mine == null) return running.Wait(15000) ? running.Result : new OpggScout();
            var found = new OpggScout();
            try { AskOpggScout(found, name, tag, region, isMe); }
            finally
            {
                lock (_opggScoutCache)
                {
                    foreach (string old in _opggScoutCache.Where(p => (DateTime.UtcNow - p.Value.Key).TotalMinutes >= OpggScoutMinutes).Select(p => p.Key).ToList()) _opggScoutCache.Remove(old);
                    _opggScoutCache[puuid] = new KeyValuePair<DateTime, OpggScout>(DateTime.UtcNow, found);
                    _opggScoutRunning.Remove(puuid);
                }
                mine.SetResult(found);
            }
            return found;
        }

        private static readonly Dictionary<string, System.Threading.Tasks.Task<OpggScout>> _opggScoutRunning = new Dictionary<string, System.Threading.Tasks.Task<OpggScout>>();

        private static void AskOpggScout(OpggScout found, string name, string tag, string region, bool isMe)
        {
            bool games = false;
            var profile = System.Threading.Tasks.Task.Run(() => OpggProfile(name, tag, region));
            try
            {
                string raw = PostOpggJsonRpc("lol_list_summoner_matches", new Dictionary<string, object> {
                    { "game_name", name }, { "tag_line", tag }, { "region", region }, { "limit", 20 },
                    { "desired_output_fields", new[] { "data.game_history" } }, { "client_app", "LeagueOfCustoms" }
                }, 6000);
                string text = OpggResultText(raw);
                var parsed = text == null ? null : OpggToon.Parse(text);
                var history = OpggPath(parsed, "data", "game_history") as IList;
                games = history != null;
                if (games)
                    foreach (var o in history)
                    {
                        var row = OpggScoutRow(o as Dictionary<string, object>, name, isMe);
                        if (row != null) found.Rows.Add(row);
                    }
            }
            catch (Exception ex) { AppLog.Warn("scouting", "OP.GG games not read: " + ex.Message); }
            try
            {
                if (profile.Wait(6500) && profile.Result != null)
                {
                    found.Ranked = OpggRanked(profile.Result);
                    found.LastSeason = OpggLastSeason(profile.Result);
                    found.Complete = games;
                }
            }
            catch (Exception ex) { AppLog.Swallowed(ex); }
        }

        private static object OpggProfile(string name, string tag, string region)
        {
            try
            {
                string raw = PostOpggJsonRpc("lol_get_summoner_profile", new Dictionary<string, object> {
                    { "game_name", name }, { "tag_line", tag }, { "region", region }, { "client_app", "LeagueOfCustoms" },
                    { "desired_output_fields", new[] {
                        "data.summoner.league_stats[].{game_type,win,lose}",
                        "data.summoner.league_stats[].tier_info.{tier,division,lp}",
                        "data.summoner.previous_season_tiers[].season_id",
                        "data.summoner.previous_season_tiers[].rank_entries[].game_type",
                        "data.summoner.previous_season_tiers[].rank_entries[].rank_info.{tier,division,lp}",
                        "data.summoner.previous_seasons[].season_id",
                        "data.summoner.previous_seasons[].tier_info.{tier,division,lp}" } }
                }, 6000);
                string text = OpggResultText(raw);
                return text == null ? null : OpggPath(OpggToon.Parse(text), "data", "summoner");
            }
            catch (Exception ex) { AppLog.Warn("scouting", "OP.GG profile not read: " + ex.Message); return null; }
        }

        private static Dictionary<string, object> OpggTier(object info)
        {
            string tier = Convert.ToString(OpggPath(info, "tier"));
            if (tier.Length == 0) return null;
            return new Dictionary<string, object> { { "tier", tier.ToUpperInvariant() }, { "division", OpggLong(OpggPath(info, "division")) }, { "lp", OpggLong(OpggPath(info, "lp")) } };
        }

        // This season's solo and flex record, as OP.GG has it; only the queues with games.
        internal static Dictionary<string, object> OpggRanked(object summoner)
        {
            var stats = OpggPath(summoner, "league_stats") as IList;
            if (stats == null) return null;
            var ranked = new Dictionary<string, object>();
            foreach (var o in stats)
            {
                string type = Convert.ToString(OpggPath(o, "game_type")).ToUpperInvariant();
                string key = type == "SOLORANKED" ? "solo" : type == "FLEXRANKED" ? "flex" : null;
                long w = OpggLong(OpggPath(o, "win")), l = OpggLong(OpggPath(o, "lose"));
                if (key == null || w + l == 0) continue;
                var q = OpggTier(OpggPath(o, "tier_info")) ?? new Dictionary<string, object>();
                q["w"] = w;
                q["l"] = l;
                ranked[key] = q;
            }
            return ranked.Count > 0 ? ranked : null;
        }

        // The rank the player ended last season with: solo, else flex. Seasons are OP.GG's own numbers, the
        // highest is the last one.
        internal static Dictionary<string, object> OpggLastSeason(object summoner)
        {
            var tiers = OpggPath(summoner, "previous_season_tiers") as IList;
            if (tiers != null && tiers.Count > 0)
            {
                var last = tiers.Cast<object>().OrderByDescending(x => OpggLong(OpggPath(x, "season_id"))).First();
                var entries = OpggPath(last, "rank_entries") as IList;
                if (entries != null)
                    foreach (string type in new[] { "SOLORANKED", "FLEXRANKED" })
                        foreach (var e in entries)
                        {
                            if (Convert.ToString(OpggPath(e, "game_type")).ToUpperInvariant() != type) continue;
                            var t = OpggTier(OpggPath(e, "rank_info"));
                            if (t == null) continue;
                            t["queue"] = type == "SOLORANKED" ? "solo" : "flex";
                            t["season"] = OpggLong(OpggPath(last, "season_id"));
                            return t;
                        }
            }
            var seasons = OpggPath(summoner, "previous_seasons") as IList;
            if (seasons != null && seasons.Count > 0)
            {
                var last = seasons.Cast<object>().OrderByDescending(x => OpggLong(OpggPath(x, "season_id"))).First();
                var tier = OpggTier(OpggPath(last, "tier_info"));
                if (tier != null) { tier["season"] = OpggLong(OpggPath(last, "season_id")); return tier; }
            }
            return null;
        }

        // result.content[0].text of an MCP answer, or null for an error.
        private static string OpggResultText(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return null;
            var j = new JavaScriptSerializer { MaxJsonLength = 20971520 }.Deserialize<Dictionary<string, object>>(OpggAnswer(raw));
            var result = j != null && j.ContainsKey("result") ? j["result"] as Dictionary<string, object> : null;
            var content = result != null && result.ContainsKey("content") ? result["content"] as IList : null;
            if (content == null) return null;
            foreach (var c in content)
            {
                var d = c as Dictionary<string, object>;
                if (d != null && d["text"] is string) return (string)d["text"];
            }
            return null;
        }

        private static object OpggPath(object o, params string[] keys)
        {
            foreach (string k in keys)
            {
                var d = o as Dictionary<string, object>;
                if (d == null || !d.ContainsKey(k)) return null;
                o = d[k];
            }
            return o;
        }

        // One OP.GG game as a scouting row, the same fields the client's games give (no vision score).
        internal static Dictionary<string, object> OpggScoutRow(Dictionary<string, object> g, string name, bool isMe)
        {
            if (g == null) return null;
            int queue;
            if (!OpggQueues.TryGetValue(Convert.ToString(OpggPath(g, "game_type")), out queue)) return null;
            DateTimeOffset ended;
            if (!DateTimeOffset.TryParse(Convert.ToString(OpggPath(g, "created_at")), CultureInfo.InvariantCulture, DateTimeStyles.None, out ended)) return null;
            long seconds = OpggLong(OpggPath(g, "game_length_second"));
            var players = OpggPath(g, "participants") as IList;
            if (players == null || players.Count == 0) return null;
            // Only the player asked for is listed; by name when there are more.
            var p = players[0] as Dictionary<string, object>;
            foreach (var o in players)
            {
                var d = o as Dictionary<string, object>;
                if (d != null && string.Equals(Convert.ToString(OpggPath(d, "summoner", "game_name")), name, StringComparison.OrdinalIgnoreCase)) { p = d; break; }
            }
            var st = p == null ? null : OpggPath(p, "stats") as Dictionary<string, object>;
            if (st == null) return null;
            string result = Convert.ToString(OpggPath(st, "result")).ToUpperInvariant();
            if (result != "WIN" && result != "LOSE" && result != "REMAKE") return null;
            // OP.GG gives the time a game ended; the client the time it started.
            long started = ended.ToUnixTimeMilliseconds() - seconds * 1000;
            var items = new List<int>();
            var list = OpggPath(p, "items") as IList;
            if (list != null) foreach (var i in list) items.Add((int)OpggLong(i));
            var spells = new List<int>();
            var sp = OpggPath(p, "spells") as IList;
            if (sp != null) foreach (var s in sp) spells.Add((int)OpggLong(s));
            while (spells.Count < 2) spells.Add(0);
            return new Dictionary<string, object>
            {
                { "id", "opgg:" + Convert.ToString(OpggPath(g, "id")) },
                { "t", started },
                { "d", seconds },
                { "q", queue },
                { "c", OpggLong(OpggPath(p, "champion_id")) },
                { "tm", Convert.ToString(OpggPath(p, "team_key")) == "RED" ? 200 : 100 },
                { "r", result == "REMAKE" },
                { "w", result == "WIN" },
                { "k", OpggLong(st["kill"]) },
                { "de", OpggLong(st["death"]) },
                { "a", OpggLong(st["assist"]) },
                { "cs", OpggLong(OpggPath(st, "minion_kill")) + OpggLong(OpggPath(st, "neutral_minion_kill")) },
                { "dm", OpggLong(OpggPath(st, "total_damage_dealt_to_champions")) },
                { "s", spells.Take(2).ToArray() },
                { "qi", OpggLong(OpggPath(p, "role_bound_item")) },
                { "it", items },
                { "src", "opgg" }
            };
        }

        private static long OpggLong(object o)
        {
            if (o == null) return 0;
            try { return Convert.ToInt64(o, CultureInfo.InvariantCulture); } catch { return 0; }
        }

        // Games of both, newest first. A game both have is the client's: it is exact and has the vision score.
        // Same champion, started within five minutes of each other, is the same game.
        internal static List<object> MergeScoutRows(List<object> client, List<object> opgg)
        {
            var all = new List<object>(client);
            Func<object, Dictionary<string, object>> d = o => (Dictionary<string, object>)o;
            foreach (var o in opgg)
            {
                long t = OpggLong(d(o)["t"]), c = OpggLong(d(o)["c"]);
                bool same = client.Any(x => OpggLong(d(x)["c"]) == c && Math.Abs(OpggLong(d(x)["t"]) - t) <= 5 * 60 * 1000);
                if (!same) all.Add(o);
            }
            return all.OrderByDescending(o => OpggLong(d(o)["t"])).ToList();
        }
    }

    // OP.GG's MCP answers in a compact text: "class Name: field,field" lines, then values written as
    // Name(value, value), [list], "text", numbers, null, true and false. Read into dictionaries by field name.
    internal sealed class OpggToon
    {
        private readonly string _s;
        private int _i;
        private readonly Dictionary<string, string[]> _classes = new Dictionary<string, string[]>();

        private OpggToon(string s) { _s = s; }

        public static object Parse(string text)
        {
            var p = new OpggToon(text ?? "");
            var body = new StringBuilder();
            foreach (string line in p._s.Split('\n'))
            {
                string l = line.TrimEnd('\r');
                if (l.StartsWith("class ") && l.IndexOf(':') > 6)
                {
                    int c = l.IndexOf(':');
                    p._classes[l.Substring(6, c - 6).Trim()] = l.Substring(c + 1).Split(',').Select(f => f.Trim()).ToArray();
                }
                else body.Append(l).Append('\n');
            }
            var q = new OpggToon(body.ToString().Trim());
            foreach (var kv in p._classes) q._classes[kv.Key] = kv.Value;
            return q._s.Length == 0 ? null : q.Value();
        }

        private void Space() { while (_i < _s.Length && char.IsWhiteSpace(_s[_i])) _i++; }

        private object Value()
        {
            Space();
            if (_i >= _s.Length) throw new FormatException("end of text");
            char ch = _s[_i];
            if (ch == '"') return Text();
            if (ch == '[')
            {
                _i++;
                var list = new List<object>();
                Space();
                if (_s[_i] == ']') { _i++; return list; }
                while (true)
                {
                    list.Add(Value());
                    Space();
                    if (_s[_i] == ',') { _i++; continue; }
                    if (_s[_i] == ']') { _i++; return list; }
                    throw new FormatException("list at " + _i);
                }
            }
            int start = _i;
            while (_i < _s.Length && (char.IsLetterOrDigit(_s[_i]) || _s[_i] == '_' || _s[_i] == '.' || _s[_i] == '-' || _s[_i] == '+')) _i++;
            string word = _s.Substring(start, _i - start);
            if (_i < _s.Length && _s[_i] == '(')
            {
                _i++;
                var args = new List<object>();
                Space();
                if (_s[_i] != ')')
                    while (true)
                    {
                        args.Add(Value());
                        Space();
                        if (_s[_i] == ',') { _i++; continue; }
                        if (_s[_i] == ')') break;
                        throw new FormatException("arguments at " + _i);
                    }
                _i++;
                string[] fields;
                if (!_classes.TryGetValue(word, out fields)) _classes.TryGetValue(word.TrimEnd('0', '1', '2', '3', '4', '5', '6', '7', '8', '9'), out fields);
                if (fields == null) return args;
                var d = new Dictionary<string, object>();
                for (int k = 0; k < fields.Length && k < args.Count; k++) d[fields[k]] = args[k];
                return d;
            }
            if (word == "null" || word == "None") return null;
            if (word == "true" || word == "True") return true;
            if (word == "false" || word == "False") return false;
            double n;
            if (double.TryParse(word, NumberStyles.Float, CultureInfo.InvariantCulture, out n)) return n % 1 == 0 && Math.Abs(n) < 9e15 ? (object)(long)n : n;
            if (word.Length == 0) throw new FormatException("value at " + _i);
            return word;
        }

        private string Text()
        {
            var b = new StringBuilder();
            _i++; // opening quote
            while (_i < _s.Length && _s[_i] != '"')
            {
                char ch = _s[_i++];
                if (ch != '\\' || _i >= _s.Length) { b.Append(ch); continue; }
                char e = _s[_i++];
                switch (e)
                {
                    case 'n': b.Append('\n'); break;
                    case 't': b.Append('\t'); break;
                    case 'r': b.Append('\r'); break;
                    case 'u':
                        if (_i + 4 <= _s.Length) { b.Append((char)Convert.ToInt32(_s.Substring(_i, 4), 16)); _i += 4; }
                        break;
                    default: b.Append(e); break;
                }
            }
            _i++; // closing quote
            return b.ToString();
        }
    }
}

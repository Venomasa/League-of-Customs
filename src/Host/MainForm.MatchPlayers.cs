// The numbers a saved game misses to rate all ten players, and a game's timeline.
// Both ask the League client first (free, no rate limit) and then the proxy.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace LoLRandomizer
{
    public partial class MainForm
    {
        private const int MatchPlayersPerRequest = 20;

        // ---- bridge: get-match-players:<region>|<puuid>|<id>,<id>,... ----
        private void HandleMatchPlayersRequest(string paramStr)
        {
            Task.Run(() =>
            {
                string[] parts = (paramStr ?? "").Split('|');
                string puuid = parts.Length > 1 ? parts[1].Trim() : "";
                var done = new List<Dictionary<string, object>>();
                try
                {
                    string region = parts[0].Trim().ToLowerInvariant();
                    if (parts.Length == 3 && PuuidRe.IsMatch(puuid) && Regex.IsMatch(region, "^[a-z0-9]{2,5}$"))
                        done = CompleteMatchPlayers(region, puuid, parts[2].Split(','));
                }
                catch (Exception ex) { AppLog.Swallowed(ex); }
                PostToWeb(NewBigSerializer().Serialize(new Dictionary<string, object> {
                    { "matchPlayersType", "players" }, { "puuid", puuid }, { "matches", done }
                }));
            });
        }

        private static List<Dictionary<string, object>> CompleteMatchPlayers(string region, string puuid, IEnumerable<string> ids)
        {
            var store = LoadMatchStore(puuid);
            var wanted = ids.Select(x => x.Trim()).Where(x => RiotMatchIdRe.IsMatch(x) && store.ContainsKey(x)).Distinct().Take(MatchPlayersPerRequest).ToList();
            var done = new List<Dictionary<string, object>>();
            Parallel.ForEach(wanted.Where(id => !HasRatingData(store[id])), new ParallelOptions { MaxDegreeOfParallelism = 4 }, id =>
            {
                try
                {
                    string request = id + "||||" + region;
                    string json = null;
                    try { json = TryLcuGameDetailJson(request); } catch (Exception ex) { AppLog.Swallowed(ex); }
                    if (json == null && _useProxy) json = FetchProxyGameDetailJson(request);
                    if (json == null) return;
                    var detail = DetailPlayers(NewBigSerializer().Deserialize<Dictionary<string, object>>(json));
                    if (AddRatingData(store[id], detail)) lock (done) done.Add(store[id]);
                }
                catch (Exception ex) { AppLog.Swallowed(ex); }
            });
            if (done.Count > 0) SaveMatchesToStore(puuid, done);
            done.AddRange(wanted.Select(id => store[id]).Where(m => HasRatingData(m) && !done.Contains(m)));
            return done;
        }

        // The players of a full scoreboard, from Riot's own match object when the answer has it.
        private static List<Dictionary<string, object>> DetailPlayers(Dictionary<string, object> root)
        {
            var raw = LcuList(LcuDict(LcuDict(root, "rawMatch"), "info"), "participants");
            if (raw != null)
                return raw.OfType<Dictionary<string, object>>().Select(p => new Dictionary<string, object> {
                    { "championId", LcuInt(p, "championId") }, { "kills", LcuInt(p, "kills") }, { "deaths", LcuInt(p, "deaths") }, { "assists", LcuInt(p, "assists") },
                    { "position", LcuStr(p, "teamPosition") }, { "cs", LcuInt(p, "totalMinionsKilled") + LcuInt(p, "neutralMinionsKilled") },
                    { "damageTaken", LcuInt(p, "totalDamageTaken") }, { "visionScore", LcuInt(p, "visionScore") },
                    { "objectiveDamage", LcuInt(p, "damageDealtToObjectives") },
                    { "spells", new List<object> { LcuInt(p, "summoner1Id"), LcuInt(p, "summoner2Id") } }
                }).ToList();

            var players = new List<Dictionary<string, object>>();
            var teams = LcuList(root, "teams");
            if (teams == null) return players;
            foreach (var t in teams.OfType<Dictionary<string, object>>())
            {
                var list = LcuList(t, "participants");
                if (list == null) continue;
                foreach (var p in list.OfType<Dictionary<string, object>>())
                {
                    if (!p.ContainsKey("visionScore")) continue; // an answer without the number cannot rate anybody
                    var one = new Dictionary<string, object> { { "championId", LcuInt(p, "champId") } };
                    foreach (string key in new[] { "kills", "deaths", "assists", "position", "cs", "damageTaken", "visionScore", "objectiveDamage", "spells" })
                        if (p.ContainsKey(key)) one[key] = p[key];
                    players.Add(one);
                }
            }
            return players;
        }

        // All players or none: a rating compares them with each other.
        private static bool AddRatingData(Dictionary<string, object> match, List<Dictionary<string, object>> detail)
        {
            var saved = MatchParticipants(match);
            if (saved.Count < 2 || detail.Count != saved.Count) return false;
            var pairs = new List<KeyValuePair<Dictionary<string, object>, Dictionary<string, object>>>();
            var left = new List<Dictionary<string, object>>(detail);
            foreach (var p in saved)
            {
                var full = left.FirstOrDefault(x => new[] { "championId", "kills", "deaths", "assists" }.All(k => LcuInt(x, k) == LcuInt(p, k)));
                if (full == null) return false;
                left.Remove(full);
                pairs.Add(new KeyValuePair<Dictionary<string, object>, Dictionary<string, object>>(p, full));
            }
            foreach (var pair in pairs)
                foreach (var kv in pair.Value) pair.Key[kv.Key] = kv.Value;
            return true;
        }

        // ---- bridge: get-match-timeline:<matchId>|<region> ----
        private void HandleMatchTimelineRequest(string paramStr)
        {
            Task.Run(() =>
            {
                string[] parts = (paramStr ?? "").Split('|');
                string id = parts[0].Trim();
                string json = null;
                try { json = TryLcuTimelineJson(id); } catch (Exception ex) { AppLog.Swallowed(ex); }
                try
                {
                    string region = parts.Length > 1 ? parts[1].Trim().ToLowerInvariant() : "";
                    if (json == null && _useProxy && !string.IsNullOrEmpty(_proxyUrl) && RiotMatchIdRe.IsMatch(id) && Regex.IsMatch(region, "^[a-z0-9]{2,5}$"))
                    {
                        string answer = ProxyGetJson("/api/match-timeline?matchId=" + id + "&region=" + region, 20000);
                        if (answer.Contains("\"matchTimelineType\"")) json = answer;
                    }
                }
                catch (Exception ex) { AppLog.Swallowed(ex); } // also the 404 of a Worker older than 1.5
                PostToWeb(json ?? NewBigSerializer().Serialize(new Dictionary<string, object> { { "matchTimelineType", "error" }, { "gameId", id } }));
            });
        }

        private static string TryLcuTimelineJson(string id)
        {
            var m = Regex.Match(id, @"^([A-Z0-9]{2,6})_(\d{5,15})$");
            var s = m.Success ? GetLcuSession() : null;
            if (s == null || !string.Equals(m.Groups[1].Value, s.PlatformId, StringComparison.OrdinalIgnoreCase)) return null;
            var frames = LcuList(LcuGetDict(s, "/lol-match-history/v1/game-timelines/" + m.Groups[2].Value, 8000), "frames");
            if (frames == null || frames.Count < 2) return null;
            return NewBigSerializer().Serialize(new Dictionary<string, object> { { "matchTimelineType", "timeline" }, { "gameId", id }, { "source", "client" }, { "frames", frames } });
        }
    }
}

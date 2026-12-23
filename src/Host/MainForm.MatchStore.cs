// Match history kept on disk, one file per player (profiles\matches\<puuid>.json).
// A finished match never changes, so once a match is saved it is never downloaded again:
// reopening a profile shows every saved game at once, and "load more" only asks Riot for
// games that are not on disk yet. Paging follows Riot's own match list (match ids), so a
// failed download leaves a gap that is retried next time instead of shifting every later page.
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
        private static readonly object _matchStoreLock = new object();
        private static readonly Regex RiotMatchIdRe = new Regex(@"^[A-Z0-9]{2,6}_\d{5,15}$", RegexOptions.Compiled);
        private static readonly Regex PuuidRe = new Regex(@"^[A-Za-z0-9_-]{40,100}$", RegexOptions.Compiled);
        private static readonly Regex ClientPuuidRe = new Regex(@"^[A-Za-z0-9_-]{36,100}$", RegexOptions.Compiled); // the client's own are shorter
        private const int MatchStorePerPlayerCap = 1500;      // newest games kept per player
        private const long MatchStoreTotalCapBytes = 200L * 1024 * 1024;
        private const int MatchPageIdsBatch = 100;            // ids asked from Riot per page
        private const int AfterClientStart = 1000000;         // page positions from here on count in Riot's list, before it in the client's
        private const int MatchPageMaxDownloads = 20;         // match downloads per page
        private static bool _proxyHasMatchIds = true;         // false once the Worker answers 404 (older Worker)

        private static JavaScriptSerializer NewBigSerializer()
        {
            var ser = new JavaScriptSerializer();
            ser.MaxJsonLength = int.MaxValue;
            return ser;
        }

        private static string GetMatchStoreDir()
        {
            string dir = Path.Combine(GetProfilesCacheDir(), "matches");
            if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
            return dir;
        }

        private static string GetMatchStorePath(string puuid)
        {
            if (string.IsNullOrEmpty(puuid) || !ClientPuuidRe.IsMatch(puuid)) return null;
            return Path.Combine(GetMatchStoreDir(), puuid + ".json");
        }

        // id -> match, as the Worker formats it (gameId is the Riot match id).
        private static Dictionary<string, Dictionary<string, object>> LoadMatchStore(string puuid)
        {
            var result = new Dictionary<string, Dictionary<string, object>>();
            string path = GetMatchStorePath(puuid);
            if (path == null || !File.Exists(path)) return result;
            try
            {
                string text;
                lock (_matchStoreLock) text = File.ReadAllText(path, Encoding.UTF8); // never while it is being replaced
                var root = NewBigSerializer().Deserialize<Dictionary<string, object>>(text);
                var list = root != null && root.ContainsKey("matches") ? root["matches"] as System.Collections.IEnumerable : null;
                if (list == null) return result;
                foreach (var item in list)
                {
                    var m = item as Dictionary<string, object>;
                    string id = m != null && m.ContainsKey("gameId") && m["gameId"] != null ? m["gameId"].ToString() : null;
                    if (id != null && RiotMatchIdRe.IsMatch(id)) result[id] = m;
                }
            }
            catch (Exception ex) { AppLog.Swallowed(ex); }
            return result;
        }

        private static DateTime MatchTime(Dictionary<string, object> m)
        {
            DateTime t;
            object v = m.ContainsKey("createdAt") ? m["createdAt"] : null;
            if (v != null && DateTime.TryParse(v.ToString(), null, System.Globalization.DateTimeStyles.AdjustToUniversal, out t)) return t;
            return DateTime.MinValue;
        }

        private static List<Dictionary<string, object>> SortedNewestFirst(IEnumerable<Dictionary<string, object>> matches)
        {
            return matches.OrderByDescending(MatchTime).ToList();
        }

        // What a saved game knows. Older ones miss the role quest slot (and with it most bot laners' boots), the full
        // runes, their exact queue, Riot's remake mark and what is needed to rate all players; the more complete copy always wins.
        private static int MatchDataLevel(Dictionary<string, object> m)
        {
            if (m == null) return 0;
            return (m.ContainsKey("questItem") ? 1 : 0) + (m.ContainsKey("remake") ? 1 : 0) + (HasRatingData(m) ? 1 : 0);
        }

        private static List<Dictionary<string, object>> MatchParticipants(Dictionary<string, object> m)
        {
            var list = m != null && m.ContainsKey("participants") ? m["participants"] as System.Collections.IEnumerable : null;
            return list == null ? new List<Dictionary<string, object>>() : list.OfType<Dictionary<string, object>>().ToList();
        }

        private static bool HasRatingData(Dictionary<string, object> m)
        {
            var players = MatchParticipants(m);
            return players.Count > 1 && players.All(p => p.ContainsKey("visionScore"));
        }

        // Adds matches to the player's file. Only real Riot matches that include this player are kept.
        private static void SaveMatchesToStore(string puuid, IEnumerable<Dictionary<string, object>> matches)
        {
            string path = GetMatchStorePath(puuid);
            if (path == null || !CacheProfilesEnabled()) return;
            lock (_matchStoreLock)
            {
                var store = LoadMatchStore(puuid);
                bool changed = false;
                foreach (var m in matches)
                {
                    if (m == null || !m.ContainsKey("gameId") || m["gameId"] == null) continue;
                    string id = m["gameId"].ToString();
                    if (!RiotMatchIdRe.IsMatch(id)) continue;
                    Dictionary<string, object> old;
                    if (store.TryGetValue(id, out old) && MatchDataLevel(m) <= MatchDataLevel(old)) continue;
                    store[id] = m;
                    changed = true;
                }
                if (!changed) return;
                var list = SortedNewestFirst(store.Values);
                if (list.Count > MatchStorePerPlayerCap) list = list.GetRange(0, MatchStorePerPlayerCap);
                var root = new Dictionary<string, object> { { "version", 1 }, { "puuid", puuid }, { "matches", list } };
                try
                {
                    string tmp = path + ".tmp";
                    File.WriteAllText(tmp, NewBigSerializer().Serialize(root), new UTF8Encoding(false));
                    if (File.Exists(path)) File.Replace(tmp, path, null); // in one step: there is always a whole file
                    else File.Move(tmp, path);
                }
                catch (Exception ex) { AppLog.Swallowed(ex); }
            }
            TrimMatchStore();
        }

        private static bool CacheProfilesEnabled()
        {
            try { EnsureCacheSettingsLoaded(); return _cacheSettings == null || _cacheSettings.cacheProfiles; }
            catch (Exception ex) { AppLog.Swallowed(ex); return true; }
        }

        // Keeps the whole match store under its size cap, dropping the players looked at longest ago.
        private static void TrimMatchStore()
        {
            try
            {
                var files = new DirectoryInfo(GetMatchStoreDir()).GetFiles("*.json")
                    .OrderByDescending(f => f.LastWriteTimeUtc).ToList();
                long total = 0;
                foreach (var f in files)
                {
                    total += f.Length;
                    if (total > MatchStoreTotalCapBytes) { try { f.Delete(); } catch (Exception ex) { AppLog.Swallowed(ex); } }
                }
            }
            catch (Exception ex) { AppLog.Swallowed(ex); }
        }

        // Saves the matches that came with a Riot-proxy profile.
        private static void StoreMatchesFromProfileJson(string profileJson)
        {
            if (string.IsNullOrEmpty(profileJson) || profileJson.IndexOf("\"riot_proxy\"", StringComparison.Ordinal) < 0) return;
            try
            {
                var root = NewBigSerializer().Deserialize<Dictionary<string, object>>(profileJson);
                if (root == null || !root.ContainsKey("puuid") || root["puuid"] == null) return;
                var list = root.ContainsKey("matches") ? root["matches"] as System.Collections.IEnumerable : null;
                if (list == null) return;
                SaveMatchesToStore(root["puuid"].ToString(), list.OfType<Dictionary<string, object>>());
            }
            catch (Exception ex) { AppLog.Swallowed(ex); }
        }

        // ---- bridge: get-stored-matches:<puuid> ----
        private void HandleStoredMatchesRequest(string puuid)
        {
            puuid = (puuid ?? "").Trim();
            Task.Run(() =>
            {
                var ser = NewBigSerializer();
                var matches = ClientPuuidRe.IsMatch(puuid) ? SortedNewestFirst(LoadMatchStore(puuid).Values) : new List<Dictionary<string, object>>();
                PostToWeb(ser.Serialize(new Dictionary<string, object> {
                    { "storedMatchesType", "stored" }, { "puuid", puuid }, { "matches", matches }
                }));
            });
        }

        // ---- bridge: get-match-page:<region>|<puuid>|<start> ----
        private void HandleMatchPageRequest(string paramStr)
        {
            Task.Run(() =>
            {
                string json;
                try { json = BuildMatchPageJson(paramStr); }
                catch (Exception ex)
                {
                    AppLog.Swallowed(ex);
                    json = NewBigSerializer().Serialize(new Dictionary<string, object> {
                        { "matchPageType", "error" },
                        { "error", "Riot did not answer. Try again in a moment." }
                    });
                }
                // The page only takes the answer it waits for.
                PostToWeb("{\"request\":" + NewBigSerializer().Serialize(paramStr) + "," + json.Substring(1));
            });
        }

        private static string ProxyGetJson(string pathAndQuery, int timeoutMs)
        {
            string url = _proxyUrl.TrimEnd('/') + pathAndQuery;
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = "GET";
            req.UserAgent = "LeagueOfCustoms/0.8";
            req.Timeout = timeoutMs;
            req.Proxy = null;
            ProxyAuth.Apply(req, _proxyUrl);
            using (HttpWebResponse resp = ProxyAuth.GetResponse(req, _proxyUrl))
            using (Stream stream = resp.GetResponseStream())
            using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
            {
                return reader.ReadToEnd();
            }
        }

        private static bool IsHttpStatus(Exception ex, HttpStatusCode code)
        {
            var we = ex as WebException;
            var r = we != null ? we.Response as HttpWebResponse : null;
            return r != null && r.StatusCode == code;
        }

        private static List<Dictionary<string, object>> MatchesOf(Dictionary<string, object> root)
        {
            var list = root != null && root.ContainsKey("matches") ? root["matches"] as System.Collections.IEnumerable : null;
            return list == null ? new List<Dictionary<string, object>>() : list.OfType<Dictionary<string, object>>().ToList();
        }

        private static string BuildMatchPageJson(string paramStr)
        {
            var ser = NewBigSerializer();
            string[] parts = (paramStr ?? "").Split('|');
            string region = parts.Length > 0 ? parts[0].Trim().ToLowerInvariant() : "";
            string puuid = parts.Length > 1 ? parts[1].Trim() : "";
            int start = 0;
            if (parts.Length > 2) int.TryParse(parts[2].Trim(), out start);
            if (start < 0) start = 0;
            if (!ClientPuuidRe.IsMatch(puuid) || !Regex.IsMatch(region, "^[a-z0-9]{2,5}$"))
                throw new ArgumentException("Invalid match page request.");
            // The League client answers first while it has games for this range; then the proxy.
            // Riot leaves some games out that the client has, so its list is walked from its own beginning.
            bool afterClient = start >= AfterClientStart;
            if (!afterClient)
            {
                string fromClient = null;
                try { fromClient = TryLcuMatchPageJson(ser, region, puuid, start); } catch (Exception ex) { AppLog.Swallowed(ex); }
                if (fromClient != null) return fromClient;
                afterClient = start > 0 && IsMyAccount(puuid);
                if (afterClient) start = AfterClientStart;
            }
            int offset = afterClient ? AfterClientStart : 0;
            start -= offset;
            string asked = puuid; // the page knows the profile by this one
            puuid = ApiPuuid(puuid);
            var session = PuuidRe.IsMatch(puuid) ? null : GetLcuSession();
            if (session != null && session.Puuid == puuid) puuid = AccountId(session); // ask again
            if (!PuuidRe.IsMatch(puuid)) // the proxy did not answer when your account was looked up
                return ser.Serialize(new Dictionary<string, object> { { "matchPageType", "error" }, { "error", "The Riot API proxy does not answer. Try again in a moment." } });
            if (!_useProxy || string.IsNullOrEmpty(_proxyUrl))
                return ser.Serialize(new Dictionary<string, object> { { "matchPageType", "error" }, { "error", "Turn on the Riot API proxy in Settings to load more games." } });

            string q = "?puuid=" + Uri.EscapeDataString(puuid) + "&region=" + Uri.EscapeDataString(region);
            var store = LoadMatchStore(puuid);

            // 1) Riot's list of match ids for this page (one request for up to 100 games).
            List<string> ids = null;
            int sendsLevel = 0; // what this Worker reports: 1 the role quest slot, 2 also the remake mark, 3 also the rating numbers
            if (_proxyHasMatchIds)
            {
                try
                {
                    var idsRoot = ser.Deserialize<Dictionary<string, object>>(ProxyGetJson("/api/match-ids" + q + "&start=" + start + "&count=" + MatchPageIdsBatch, 15000));
                    var arr = idsRoot != null && idsRoot.ContainsKey("ids") ? idsRoot["ids"] as System.Collections.IEnumerable : null;
                    if (idsRoot != null) sendsLevel = (idsRoot.ContainsKey("questItems") ? 1 : 0) + (idsRoot.ContainsKey("remakes") ? 1 : 0) + (idsRoot.ContainsKey("ratings") ? 1 : 0);
                    if (arr != null) ids = arr.Cast<object>().Select(x => x == null ? "" : x.ToString()).Where(x => RiotMatchIdRe.IsMatch(x)).ToList();
                }
                catch (Exception ex)
                {
                    if (IsHttpStatus(ex, HttpStatusCode.NotFound)) _proxyHasMatchIds = false; // older Worker
                    else throw;
                }
            }

            if (ids == null) return BuildLegacyMatchPageJson(ser, q, asked, puuid, start, offset, store);

            // 2) Walk the ids in Riot's order: saved games are free, others are downloaded (at most 20 per page).
            var toFetch = new List<string>();
            int consumed = 0;
            foreach (string id in ids)
            {
                if (!store.ContainsKey(id))
                {
                    if (toFetch.Count >= MatchPageMaxDownloads) break;
                    toFetch.Add(id);
                }
                consumed++;
            }

            // Room left in this page: refresh games that were saved with less than this Worker reports.
            var wanted = new List<string>(toFetch);
            if (sendsLevel > 0)
                wanted.AddRange(ids.Take(consumed).Where(id => store.ContainsKey(id) && MatchDataLevel(store[id]) < sendsLevel).Take(MatchPageMaxDownloads - toFetch.Count));

            var fetched = new Dictionary<string, Dictionary<string, object>>();
            if (wanted.Count > 0)
            {
                var root = ser.Deserialize<Dictionary<string, object>>(ProxyGetJson("/api/matches" + q + "&ids=" + string.Join(",", wanted), 45000));
                foreach (var m in MatchesOf(root))
                {
                    string id = m.ContainsKey("gameId") && m["gameId"] != null ? m["gameId"].ToString() : "";
                    if (RiotMatchIdRe.IsMatch(id)) fetched[id] = m;
                }
                SaveMatchesToStore(puuid, fetched.Values);
            }

            var page = new List<Dictionary<string, object>>();
            int firstGap = -1;
            for (int i = 0; i < consumed; i++)
            {
                string id = ids[i];
                Dictionary<string, object> m;
                if (fetched.TryGetValue(id, out m) || store.TryGetValue(id, out m)) page.Add(m);
                else if (firstGap < 0) firstGap = i;
            }
            // Games Riot could not return right now: the next page starts at the first gap, so they are retried.
            int failed = toFetch.Count(id => !fetched.ContainsKey(id));
            // A gap at the very front would stop paging forever (a match Riot can no longer return),
            // so only stop at a gap after at least one good game.
            int nextStart = firstGap > 0 ? start + firstGap : start + consumed;
            bool done = failed == 0 && consumed == ids.Count && ids.Count < MatchPageIdsBatch;
            if (failed > 0 && page.Count == 0)
            {
                return ser.Serialize(new Dictionary<string, object> { { "matchPageType", "error" }, { "error", "Riot is busy right now. Try again in a minute." } });
            }

            return ser.Serialize(new Dictionary<string, object> {
                { "matchPageType", "page" }, { "puuid", asked }, { "start", start + offset }, { "nextStart", nextStart + offset },
                { "done", done }, { "failed", failed }, { "fromDisk", page.Count - (toFetch.Count - failed) }, { "downloaded", toFetch.Count - failed },
                { "matches", page }
            });
        }

        // Older Worker without /api/match-ids: page by start/count. The cursor moves by the page size
        // (not by how many games came back), so a failed download can never make pages overlap.
        private static string BuildLegacyMatchPageJson(JavaScriptSerializer ser, string q, string asked, string puuid, int start, int offset, Dictionary<string, Dictionary<string, object>> store)
        {
            var root = ser.Deserialize<Dictionary<string, object>>(ProxyGetJson("/api/matches" + q + "&start=" + start + "&count=20", 45000));
            var matches = MatchesOf(root);
            SaveMatchesToStore(puuid, matches);
            int nextStart = start + 20;
            if (root != null && root.ContainsKey("nextStart")) int.TryParse(root["nextStart"].ToString(), out nextStart);
            return ser.Serialize(new Dictionary<string, object> {
                { "matchPageType", "page" }, { "puuid", asked }, { "start", start + offset }, { "nextStart", nextStart + offset },
                { "done", matches.Count == 0 }, { "failed", 0 }, { "fromDisk", 0 }, { "downloaded", matches.Count },
                { "matches", matches }
            });
        }
    }
}

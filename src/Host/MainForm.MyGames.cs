// Your own games and account. The League client numbers accounts differently from Riot's API, so the two
// puuids of an account are kept next to each other: without that the app would take you for two players,
// and the games only the client knows (ARAM: Mayhem is not in Riot's API) would be missing from your profile.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace LoLRandomizer
{
    public partial class MainForm
    {
        private static readonly object _accountsLock = new object();
        private static readonly object _accountLookupLock = new object();
        private const int MyGamesPages = 5; // how far back games played without the app are looked for

        // ARAM: Mayhem and its variants.
        private static bool IsMayhemQueue(int queueId) { return (queueId >= 2400 && queueId < 2500) || queueId == 3240 || queueId == 3270 || queueId == 3280; }

        private static string AccountsPath() { return Path.Combine(GetProfilesCacheDir(), "accounts.json"); }

        // One entry per account the client was signed in to: { client, api, name, tag, region }.
        private static List<Dictionary<string, object>> LoadAccounts()
        {
            try
            {
                if (File.Exists(AccountsPath()))
                    return (NewBigSerializer().Deserialize<System.Collections.ArrayList>(File.ReadAllText(AccountsPath(), Encoding.UTF8)) ?? new System.Collections.ArrayList())
                        .OfType<Dictionary<string, object>>().ToList();
            }
            catch (Exception ex) { AppLog.Swallowed(ex); }
            return new List<Dictionary<string, object>>();
        }

        private static void SaveAccount(List<Dictionary<string, object>> accounts, Dictionary<string, object> account)
        {
            accounts.Remove(account);
            accounts.Insert(0, account);
            try { File.WriteAllText(AccountsPath(), NewBigSerializer().Serialize(accounts.Take(20).ToList()), new UTF8Encoding(false)); }
            catch (Exception ex) { AppLog.Swallowed(ex); }
        }

        // The puuid the app uses for the account in the client: the one of Riot's API once it is known.
        private static string AccountId(LcuSession s)
        {
            lock (_accountsLock)
            {
                var accounts = LoadAccounts();
                var a = accounts.FirstOrDefault(x => LcuStr(x, "client") == s.Puuid) ?? new Dictionary<string, object> { { "client", s.Puuid }, { "api", "" } };
                a["name"] = s.GameName; a["tag"] = s.TagLine; a["region"] = s.Region;
                SaveAccount(accounts, a);
                if (LcuStr(a, "api").Length > 0) return LcuStr(a, "api");
            }
            // One lookup for everybody who asks at the same time, and only once for each account.
            lock (_accountLookupLock)
            {
                try { if (KnownApiPuuid(s).Length == 0 && _useProxy && !string.IsNullOrEmpty(_proxyUrl)) NoteApiAccount(FetchProxyProfileJson(s.GameName + "|" + s.TagLine + "|" + s.Region)); }
                catch (Exception ex) { AppLog.Swallowed(ex); }
            }
            string api = KnownApiPuuid(s);
            return api.Length > 0 ? api : s.Puuid;
        }

        private static string KnownApiPuuid(LcuSession s)
        {
            lock (_accountsLock) return LcuStr(LoadAccounts().FirstOrDefault(x => LcuStr(x, "client") == s.Puuid), "api");
        }

        // A profile from Riot's API: when it is one of your accounts, remember its puuid there.
        private static void NoteApiAccount(string profileJson)
        {
            if (string.IsNullOrEmpty(profileJson)) return;
            try
            {
                var p = NewBigSerializer().Deserialize<Dictionary<string, object>>(profileJson);
                string api = LcuStr(p, "puuid");
                if (!PuuidRe.IsMatch(api) || LcuStr(p, "source") == "client") return;
                string from;
                lock (_accountsLock)
                {
                    var accounts = LoadAccounts();
                    var a = accounts.FirstOrDefault(x => LcuStr(x, "region") == LcuStr(p, "region").ToLowerInvariant()
                        && string.Equals(LcuStr(x, "name"), LcuStr(p, "gameName"), StringComparison.OrdinalIgnoreCase)
                        && string.Equals(LcuStr(x, "tag"), LcuStr(p, "tagLine"), StringComparison.OrdinalIgnoreCase));
                    if (a == null || LcuStr(a, "api") == api) return;
                    // It also changes when the proxy gets another API key.
                    from = LcuStr(a, "api").Length > 0 ? LcuStr(a, "api") : LcuStr(a, "client");
                    a["api"] = api;
                    SaveAccount(accounts, a);
                }
                lock (_lcuSessionLock) _lcuSessionCache = null;
                if (from != api) SaveMatchesToStore(api, LoadMatchStore(from).Values);
            }
            catch (Exception ex) { AppLog.Swallowed(ex); }
        }

        // The puuid Riot's API knows, for a profile that was opened while the proxy did not answer.
        private static string ApiPuuid(string puuid)
        {
            lock (_accountsLock)
            {
                string api = LcuStr(LoadAccounts().FirstOrDefault(a => LcuStr(a, "client") == puuid), "api");
                return api.Length > 0 ? api : puuid;
            }
        }

        private static bool IsMyAccount(string puuid)
        {
            lock (_accountsLock) return LoadAccounts().Any(a => LcuStr(a, "api") == puuid || LcuStr(a, "client") == puuid);
        }

        private static volatile string _myGamesReadFor = ""; // account whose whole list was read since the app opened

        // ---- bridge: get-my-games: your newest games from the client, saved to disk on the way ----
        // The whole list once, for what was played without the app; after that only back to the games saved already.
        private void HandleMyGamesRequest()
        {
            Task.Run(() =>
            {
                var answer = new Dictionary<string, object> { { "myGamesType", "none" } };
                try
                {
                    var s = GetLcuSession();
                    if (s != null)
                    {
                        bool whole = _myGamesReadFor != s.Id;
                        var known = new HashSet<string>(LoadMatchStore(s.Id).Keys);
                        var games = new List<Dictionary<string, object>>();
                        for (int i = 0, start = 0; i < MyGamesPages; i++)
                        {
                            int listed, failed;
                            var page = LcuMatchPage(s, start, out listed, out failed);
                            if (page == null || listed == 0) break;
                            var have = new HashSet<string>(games.Select(m => LcuStr(m, "gameId")));
                            page.RemoveAll(m => have.Contains(LcuStr(m, "gameId")));
                            if (page.Count == 0 && games.Count > 0) break; // the client repeats itself after its oldest game
                            games.AddRange(page);
                            start += listed;
                            if (!whole && page.Any(m => known.Contains(LcuStr(m, "gameId")))) break;
                        }
                        if (games.Count > 0) _myGamesReadFor = s.Id;
                        answer = new Dictionary<string, object> {
                            { "myGamesType", "games" }, { "gameName", s.GameName }, { "tagLine", s.TagLine }, { "region", s.Region },
                            { "puuid", s.Id }, { "matches", games }
                        };
                    }
                }
                catch (Exception ex) { AppLog.Swallowed(ex); }
                PostToWeb(NewBigSerializer().Serialize(answer));
            });
        }
    }
}

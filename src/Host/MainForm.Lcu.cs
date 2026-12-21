// League client (LCU) access: lockfile, requests, lobby members, loadout injection.
// Part of MainForm; see src/LeagueOfCustoms.cs for fields shared by all parts.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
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
        public static string GetLobbyMembersJson()
        {
            var serializer = new JavaScriptSerializer();
            try
            {
                string lockfile = FindLockfile();
                if (string.IsNullOrEmpty(lockfile))
                {
                    return serializer.Serialize(new { error = "League Client lockfile not found. Make sure League is running and you are logged in." });
                }

                // Read lockfile with ReadWrite sharing â€” League Client holds it open
                string lockContent;
                using (var fs = new FileStream(lockfile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                using (var sr = new StreamReader(fs, Encoding.UTF8))
                {
                    lockContent = sr.ReadToEnd();
                }

                // Format: name:pid:port:password:protocol
                // Split with limit 5 so any colons inside the password don't shift indices
                string[] parts = lockContent.Split(new char[]{':'}, 5);
                if (parts.Length < 5)
                {
                    return serializer.Serialize(new { error = "Invalid lockfile format." });
                }

                int lcuPort = int.Parse(parts[2].Trim());
                // Trim trailing whitespace/newlines that ReadToEnd can leave on the last field
                string lcuPass = parts[3].Trim();

                string uri = "https://127.0.0.1:" + lcuPort + "/lol-lobby/v2/lobby";
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(uri);
                req.Method = "GET";
                string auth = Convert.ToBase64String(Encoding.ASCII.GetBytes("riot:" + lcuPass));
                req.Headers["Authorization"] = "Basic " + auth;
                req.ServerCertificateValidationCallback = delegate { return true; };
                req.Timeout = 4000;

                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    string body = reader.ReadToEnd();
                    var dict = serializer.Deserialize<Dictionary<string, object>>(body);
                    var members = new List<string>();

                    if (dict.ContainsKey("members") && dict["members"] is System.Collections.ArrayList)
                    {
                        var list = (System.Collections.ArrayList)dict["members"];
                        foreach (object item in list)
                        {
                            if (!(item is Dictionary<string, object>)) continue;
                            var m = (Dictionary<string, object>)item;

                            // Step 1: try fields the LCU puts directly on the member (older clients)
                            string displayName = ResolveMemberName(m);

                            // Step 2: if still unknown, call /lol-summoner/v1/summoners/{id}
                            //         The modern LCU moved identity fields off the lobby member object
                            if (displayName == null)
                            {
                                string sid = m.ContainsKey("summonerId") && m["summonerId"] != null ? m["summonerId"].ToString() : "";
                                string puid = m.ContainsKey("puuid") && m["puuid"] != null ? m["puuid"].ToString() : "";

                                if (!string.IsNullOrEmpty(sid) && sid != "0")
                                    displayName = FetchSummonerName("https://127.0.0.1:" + lcuPort + "/lol-summoner/v1/summoners/" + sid, auth, serializer);

                                if (displayName == null && !string.IsNullOrEmpty(puid))
                                    displayName = FetchSummonerName("https://127.0.0.1:" + lcuPort + "/lol-summoner/v2/summoners/puuid/" + puid, auth, serializer);
                            }

                            members.Add(displayName ?? "Unknown");
                        }
                    }

                    return serializer.Serialize(new { players = members, count = members.Count });
                }
            }
            catch (WebException wex)
            {
                HttpWebResponse hResp = wex.Response as HttpWebResponse;
                if (hResp != null && hResp.StatusCode == HttpStatusCode.NotFound)
                {
                    return serializer.Serialize(new { error = "Not in a lobby. Open or create a custom game lobby in the LoL client first." });
                }
                return serializer.Serialize(new { error = "LCU API error: " + wex.Message });
            }
            catch (Exception ex)
            {
                return serializer.Serialize(new { error = "LCU error: " + ex.Message });
            }
        }

        // Try all known name fields that different LCU versions put directly on a lobby member object.
        // Returns null if none found (caller should then query the summoner endpoint).
        private static string ResolveMemberName(Dictionary<string, object> m)
        {
            string[] nameFields = new[] { "summonerName", "gameName", "riotIdGameName", "displayName", "name" };
            string[] tagFields  = new[] { "tagLine", "riotIdTagLine", "gameTag" };

            foreach (string nf in nameFields)
            {
                if (!m.ContainsKey(nf) || m[nf] == null) continue;
                string name = m[nf].ToString().Trim();
                if (string.IsNullOrEmpty(name)) continue;

                // Try to find a matching tag
                string tag = "";
                foreach (string tf in tagFields)
                {
                    if (m.ContainsKey(tf) && m[tf] != null)
                    {
                        tag = m[tf].ToString().Trim();
                        if (!string.IsNullOrEmpty(tag)) break;
                    }
                }
                return string.IsNullOrEmpty(tag) ? name : (name + " #" + tag);
            }
            return null;
        }

        // Calls a LCU summoner endpoint and extracts gameName+tagLine (or displayName / summonerName).
        private static string FetchSummonerName(string url, string authHeader, JavaScriptSerializer serializer)
        {
            try
            {
                HttpWebRequest r = (HttpWebRequest)WebRequest.Create(url);
                r.Method = "GET";
                r.Headers["Authorization"] = "Basic " + authHeader;
                r.ServerCertificateValidationCallback = delegate { return true; };
                r.Timeout = 3000;
                using (var resp = (HttpWebResponse)r.GetResponse())
                using (var sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    var d = serializer.Deserialize<Dictionary<string, object>>(sr.ReadToEnd());
                    // Prefer gameName+tagLine, fall back to displayName / summonerName
                    string gName = d.ContainsKey("gameName")     && d["gameName"]     != null ? d["gameName"].ToString().Trim()     : "";
                    string tag   = d.ContainsKey("tagLine")      && d["tagLine"]      != null ? d["tagLine"].ToString().Trim()      : "";
                    if (!string.IsNullOrEmpty(gName))
                        return string.IsNullOrEmpty(tag) ? gName : (gName + " #" + tag);

                    string disp = d.ContainsKey("displayName")   && d["displayName"]  != null ? d["displayName"].ToString().Trim()  : "";
                    if (!string.IsNullOrEmpty(disp)) return disp;

                    string sName = d.ContainsKey("summonerName") && d["summonerName"] != null ? d["summonerName"].ToString().Trim() : "";
                    if (!string.IsNullOrEmpty(sName)) return sName;
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            return null;
        }

        // P/Invoke: QueryFullProcessImageName works with PROCESS_QUERY_LIMITED_INFORMATION
        // which does NOT require admin rights, unlike MainModule.FileName
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, int dwProcessId);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool QueryFullProcessImageName(IntPtr hProcess, int dwFlags, StringBuilder lpExeName, ref int lpdwSize);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool CloseHandle(IntPtr hObject);

        private const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

        private static string GetProcessPath(int pid)
        {
            IntPtr handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
            if (handle == IntPtr.Zero) return null;
            try
            {
                var sb = new StringBuilder(1024);
                int size = sb.Capacity;
                return QueryFullProcessImageName(handle, 0, sb, ref size) ? sb.ToString() : null;
            }
            finally { CloseHandle(handle); }
        }

        public static string LcuRequest(int port, string password, string method, string endpoint, string jsonBody = null)
        {
            try
            {
                string uri = "https://127.0.0.1:" + port + endpoint;
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(uri);
                req.Method = method;
                string auth = Convert.ToBase64String(Encoding.ASCII.GetBytes("riot:" + password));
                req.Headers["Authorization"] = "Basic " + auth;
                req.ServerCertificateValidationCallback = delegate { return true; };
                req.Timeout = 4000;

                if (!string.IsNullOrEmpty(jsonBody) && (method == "POST" || method == "PUT" || method == "PATCH"))
                {
                    req.ContentType = "application/json";
                    byte[] bytes = Encoding.UTF8.GetBytes(jsonBody);
                    req.ContentLength = bytes.Length;
                    using (var stream = req.GetRequestStream())
                    {
                        stream.Write(bytes, 0, bytes.Length);
                    }
                }

                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    return reader.ReadToEnd();
                }
            }
            catch (WebException wex)
            {
                if (wex.Response != null)
                {
                    using (var reader = new StreamReader(wex.Response.GetResponseStream(), Encoding.UTF8))
                    {
                        return "ERROR:" + ((HttpWebResponse)wex.Response).StatusCode + ":" + reader.ReadToEnd();
                    }
                }
                return "ERROR:" + wex.Message;
            }
            catch (Exception ex)
            {
                return "ERROR:" + ex.Message;
            }
        }

private static readonly Dictionary<string, int> _championNumericMap = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase)
        {
            { "aatrox", 266 },
            { "ahri", 103 },
            { "akali", 84 },
            { "akshan", 166 },
            { "alistar", 12 },
            { "ambessa", 799 },
            { "amumu", 32 },
            { "anivia", 34 },
            { "annie", 1 },
            { "aphelios", 523 },
            { "ashe", 22 },
            { "aurelion sol", 136 },
            { "aurelionsol", 136 },
            { "aurora", 893 },
            { "azir", 268 },
            { "bard", 432 },
            { "bel'veth", 200 },
            { "belveth", 200 },
            { "blitzcrank", 53 },
            { "brand", 63 },
            { "braum", 201 },
            { "briar", 233 },
            { "caitlyn", 51 },
            { "camille", 164 },
            { "cassiopeia", 69 },
            { "cho'gath", 31 },
            { "chogath", 31 },
            { "corki", 42 },
            { "darius", 122 },
            { "diana", 131 },
            { "dr. mundo", 36 },
            { "draven", 119 },
            { "drmundo", 36 },
            { "ekko", 245 },
            { "elise", 60 },
            { "evelynn", 28 },
            { "ezreal", 81 },
            { "fiddlesticks", 9 },
            { "fiora", 114 },
            { "fizz", 105 },
            { "galio", 3 },
            { "gangplank", 41 },
            { "garen", 86 },
            { "gnar", 150 },
            { "gragas", 79 },
            { "graves", 104 },
            { "gwen", 887 },
            { "hecarim", 120 },
            { "heimerdinger", 74 },
            { "hwei", 910 },
            { "illaoi", 420 },
            { "irelia", 39 },
            { "ivern", 427 },
            { "janna", 40 },
            { "jarvan iv", 59 },
            { "jarvaniv", 59 },
            { "jax", 24 },
            { "jayce", 126 },
            { "jhin", 202 },
            { "jinx", 222 },
            { "k'sante", 897 },
            { "kai'sa", 145 },
            { "kaisa", 145 },
            { "kalista", 429 },
            { "karma", 43 },
            { "karthus", 30 },
            { "kassadin", 38 },
            { "katarina", 55 },
            { "kayle", 10 },
            { "kayn", 141 },
            { "kennen", 85 },
            { "kha'zix", 121 },
            { "khazix", 121 },
            { "kindred", 203 },
            { "kled", 240 },
            { "kog'maw", 96 },
            { "kogmaw", 96 },
            { "ksante", 897 },
            { "leblanc", 7 },
            { "lee sin", 64 },
            { "leesin", 64 },
            { "leona", 89 },
            { "lillia", 876 },
            { "lissandra", 127 },
            { "locke", 805 },
            { "lucian", 236 },
            { "lulu", 117 },
            { "lux", 99 },
            { "malphite", 54 },
            { "malzahar", 90 },
            { "maokai", 57 },
            { "master yi", 11 },
            { "masteryi", 11 },
            { "mel", 800 },
            { "milio", 902 },
            { "miss fortune", 21 },
            { "missfortune", 21 },
            { "monkeyking", 62 },
            { "mordekaiser", 82 },
            { "morgana", 25 },
            { "naafiri", 950 },
            { "nami", 267 },
            { "nasus", 75 },
            { "nautilus", 111 },
            { "neeko", 518 },
            { "nidalee", 76 },
            { "nilah", 895 },
            { "nocturne", 56 },
            { "nunu", 20 },
            { "nunu & willump", 20 },
            { "olaf", 2 },
            { "orianna", 61 },
            { "ornn", 516 },
            { "pantheon", 80 },
            { "poppy", 78 },
            { "pyke", 555 },
            { "qiyana", 246 },
            { "quinn", 133 },
            { "rakan", 497 },
            { "rammus", 33 },
            { "rek'sai", 421 },
            { "reksai", 421 },
            { "rell", 526 },
            { "renata", 888 },
            { "renata glasc", 888 },
            { "renekton", 58 },
            { "rengar", 107 },
            { "riven", 92 },
            { "rumble", 68 },
            { "ryze", 13 },
            { "samira", 360 },
            { "sejuani", 113 },
            { "senna", 235 },
            { "seraphine", 147 },
            { "sett", 875 },
            { "shaco", 35 },
            { "shen", 98 },
            { "shyvana", 102 },
            { "singed", 27 },
            { "sion", 14 },
            { "sivir", 15 },
            { "skarner", 72 },
            { "smolder", 901 },
            { "sona", 37 },
            { "soraka", 16 },
            { "swain", 50 },
            { "sylas", 517 },
            { "syndra", 134 },
            { "tahm kench", 223 },
            { "tahmkench", 223 },
            { "taliyah", 163 },
            { "talon", 91 },
            { "taric", 44 },
            { "teemo", 17 },
            { "thresh", 412 },
            { "tristana", 18 },
            { "trundle", 48 },
            { "tryndamere", 23 },
            { "twisted fate", 4 },
            { "twistedfate", 4 },
            { "twitch", 29 },
            { "udyr", 77 },
            { "urgot", 6 },
            { "varus", 110 },
            { "vayne", 67 },
            { "veigar", 45 },
            { "vel'koz", 161 },
            { "velkoz", 161 },
            { "vex", 711 },
            { "vi", 254 },
            { "viego", 234 },
            { "viktor", 112 },
            { "vladimir", 8 },
            { "volibear", 106 },
            { "warwick", 19 },
            { "wukong", 62 },
            { "xayah", 498 },
            { "xerath", 101 },
            { "xin zhao", 5 },
            { "xinzhao", 5 },
            { "yasuo", 157 },
            { "yone", 777 },
            { "yorick", 83 },
            { "yunara", 804 },
            { "yuumi", 350 },
            { "zaahen", 904 },
            { "zac", 154 },
            { "zed", 238 },
            { "zeri", 221 },
            { "ziggs", 115 },
            { "zilean", 26 },
            { "zoe", 142 },
            { "zyra", 143 },
        };

        public static string InjectSoloLoadoutJson(string jsonPayload)
        {
            var serializer = new JavaScriptSerializer();
            try
            {
                string lockfile = FindLockfile();
                if (string.IsNullOrEmpty(lockfile))
                {
                    return serializer.Serialize(new
                    {
                        injectType = "solo-loadout",
                        success = false,
                        error = "League Client lockfile not found. Make sure League of Legends is running and you are logged in."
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
                    return serializer.Serialize(new
                    {
                        injectType = "solo-loadout",
                        success = false,
                        error = "Invalid League Client lockfile format."
                    });
                }

                int lcuPort = int.Parse(parts[2].Trim());
                string lcuPass = parts[3].Trim();

                var payload = serializer.Deserialize<Dictionary<string, object>>(jsonPayload);
                if (payload == null)
                {
                    return serializer.Serialize(new
                    {
                        injectType = "solo-loadout",
                        success = false,
                        error = "Empty or invalid loadout payload."
                    });
                }

                string champName = payload.ContainsKey("championName") ? payload["championName"].ToString() : "Champion";
                int primaryTreeId = payload.ContainsKey("primaryTreeId") ? Convert.ToInt32(payload["primaryTreeId"]) : 8100;
                int secondaryTreeId = payload.ContainsKey("secondaryTreeId") ? Convert.ToInt32(payload["secondaryTreeId"]) : 8200;

                var selectedPerkIds = new List<int>();
                if (payload.ContainsKey("selectedPerkIds") && payload["selectedPerkIds"] is System.Collections.ArrayList)
                {
                    foreach (var p in (System.Collections.ArrayList)payload["selectedPerkIds"])
                    {
                        selectedPerkIds.Add(Convert.ToInt32(p));
                    }
                }

                int starterId = payload.ContainsKey("starterId") ? Convert.ToInt32(payload["starterId"]) : 0;
                int bootsId = payload.ContainsKey("bootsId") ? Convert.ToInt32(payload["bootsId"]) : 0;
                var coreItemIds = new List<int>();
                if (payload.ContainsKey("coreItemIds") && payload["coreItemIds"] is System.Collections.ArrayList)
                {
                    foreach (var it in (System.Collections.ArrayList)payload["coreItemIds"])
                    {
                        coreItemIds.Add(Convert.ToInt32(it));
                    }
                }

                int spell1Id = payload.ContainsKey("spell1Id") ? Convert.ToInt32(payload["spell1Id"]) : 0;
                int spell2Id = payload.ContainsKey("spell2Id") ? Convert.ToInt32(payload["spell2Id"]) : 0;
                int replacePageId = payload.ContainsKey("replacePageId") ? Convert.ToInt32(payload["replacePageId"]) : 0;
                // Build import (champ select) options: keep the player's pick untouched, use stat-based
                // item blocks and a custom item set title.
                bool skipHover = payload.ContainsKey("skipHover") && Convert.ToBoolean(payload["skipHover"]);
                string setTitle = payload.ContainsKey("setTitle") && payload["setTitle"] != null ? payload["setTitle"].ToString() : null;
                List<object> customBlocks = null;
                if (payload.ContainsKey("itemBlocks") && payload["itemBlocks"] is System.Collections.ArrayList)
                {
                    customBlocks = new List<object>();
                    foreach (var bObj in (System.Collections.ArrayList)payload["itemBlocks"])
                    {
                        var bDict = bObj as Dictionary<string, object>;
                        if (bDict == null || !(bDict.ContainsKey("items") && bDict["items"] is System.Collections.ArrayList)) continue;
                        var blockItems = new List<object>();
                        foreach (var idObj in (System.Collections.ArrayList)bDict["items"])
                        {
                            int bid;
                            if (int.TryParse(Convert.ToString(idObj), out bid) && bid > 0)
                                blockItems.Add(new Dictionary<string, object> { { "id", bid.ToString() }, { "count", 1 } });
                        }
                        if (blockItems.Count == 0) continue;
                        customBlocks.Add(new Dictionary<string, object>
                        {
                            { "type", bDict.ContainsKey("type") ? Convert.ToString(bDict["type"]) : "Items" },
                            { "recMath", false },
                            { "items", blockItems }
                        });
                    }
                    if (customBlocks.Count == 0) customBlocks = null;
                }

                int champNumericId = 0;
                if (payload.ContainsKey("championId"))
                {
                    int.TryParse(payload["championId"].ToString(), out champNumericId);
                }
                if (champNumericId <= 0)
                {
                    string normChamp = champName.Trim().ToLowerInvariant();
                    if (_championNumericMap.ContainsKey(normChamp))
                    {
                        champNumericId = _championNumericMap[normChamp];
                    }
                    else if (_championNumericMap.ContainsKey(champName))
                    {
                        champNumericId = _championNumericMap[champName];
                    }
                }

                // --- 1. RUNES (PERKS) INJECTION & SMART SINGLE-PAGE MANAGEMENT ---
                bool runesSuccess = false;
                // Sanitize champion name for LCU perk page name: alphanumeric and space only, no special symbols/punctuation
                string cleanChamp = Regex.Replace(Regex.Replace(champName ?? "Custom", @"[^a-zA-Z0-9 ]", ""), @"\s+", " ").Trim();
                if (string.IsNullOrWhiteSpace(cleanChamp)) cleanChamp = "Custom";
                string runePageName = "LoC - " + cleanChamp;
                if (runePageName.Length > 25)
                {
                    runePageName = runePageName.Substring(0, 25).Trim();
                }

                int targetPageId = -1;
                string pagesJson = LcuRequest(lcuPort, lcuPass, "GET", "/lol-perks/v1/pages");
                
                if (!pagesJson.StartsWith("ERROR:"))
                {
                    var pages = serializer.Deserialize<object>(pagesJson) as System.Collections.ArrayList;
                    var locPageIds = new List<int>();
                    var deletablePagesList = new List<Dictionary<string, object>>();
                    int safeSwitchPageId = -1;
                    int anyOtherPageId = -1;
                    bool replacePageExistsInClient = false;

                    if (pages != null)
                    {
                        foreach (var pObj in pages)
                        {
                            var pDict = pObj as Dictionary<string, object>;
                            if (pDict != null)
                            {
                                string pName = pDict.ContainsKey("name") ? pDict["name"].ToString() : "";
                                int pid = pDict.ContainsKey("id") ? Convert.ToInt32(pDict["id"]) : -1;
                                bool isDel = pDict.ContainsKey("isDeletable") && Convert.ToBoolean(pDict["isDeletable"]);

                                if (pid == replacePageId && replacePageId > 0)
                                {
                                    replacePageExistsInClient = true;
                                }

                                // Non-deletable Riot pre-made default pages (e.g. 50-54) are the safest to switch to
                                if (!isDel && pid > 0 && safeSwitchPageId < 0)
                                {
                                    safeSwitchPageId = pid;
                                }
                                else if (pid > 0 && anyOtherPageId < 0)
                                {
                                    anyOtherPageId = pid;
                                }

                                bool isLoc = pName.StartsWith("LoC", StringComparison.OrdinalIgnoreCase) || 
                                             pName.StartsWith("League of Customs", StringComparison.OrdinalIgnoreCase) ||
                                             pName.IndexOf("League of Customs", StringComparison.OrdinalIgnoreCase) >= 0;

                                if (isLoc && isDel)
                                {
                                    locPageIds.Add(pid);
                                }
                                else if (isDel)
                                {
                                    deletablePagesList.Add(new Dictionary<string, object>
                                    {
                                        { "id", pid },
                                        { "name", pName },
                                        { "primaryStyleId", pDict.ContainsKey("primaryStyleId") ? pDict["primaryStyleId"] : 0 },
                                        { "subStyleId", pDict.ContainsKey("subStyleId") ? pDict["subStyleId"] : 0 },
                                        { "current", pDict.ContainsKey("current") && Convert.ToBoolean(pDict["current"]) },
                                        { "isActive", pDict.ContainsKey("isActive") && Convert.ToBoolean(pDict["isActive"]) }
                                    });
                                }
                            }
                        }
                    }

                    if (!replacePageExistsInClient)
                    {
                        replacePageId = 0;
                    }

                    // Helper to build clean perk payload (LCU accepts only valid settable fields)
                    Func<Dictionary<string, object>> makePayload = () =>
                    {
                        return new Dictionary<string, object>
                        {
                            { "name", runePageName },
                            { "primaryStyleId", primaryTreeId },
                            { "subStyleId", secondaryTreeId },
                            { "selectedPerkIds", selectedPerkIds },
                            { "current", true }
                        };
                    };

                    // Helper to safely switch away from a page before deleting it
                    Action<int> switchAwayFrom = (pageToDel) =>
                    {
                        int targetSwitch = safeSwitchPageId;
                        if (targetSwitch <= 0 || targetSwitch == pageToDel)
                        {
                            targetSwitch = (anyOtherPageId > 0 && anyOtherPageId != pageToDel) ? anyOtherPageId : -1;
                        }
                        if (targetSwitch > 0 && targetSwitch != pageToDel)
                        {
                            try { LcuRequest(lcuPort, lcuPass, "PUT", "/lol-perks/v1/currentpage", targetSwitch.ToString()); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                        }
                    };

                    // Case A: User explicitly picked a page to replace from modal or saved ID
                    if (replacePageId > 0)
                    {
                        string putRes = LcuRequest(lcuPort, lcuPass, "PUT", "/lol-perks/v1/pages/" + replacePageId, serializer.Serialize(makePayload()));
                        if (!putRes.StartsWith("ERROR:"))
                        {
                            targetPageId = replacePageId;
                            runesSuccess = true;
                        }
                        else
                        {
                            // If PUT failed, safely switch away before deleting, then recreate
                            switchAwayFrom(replacePageId);
                            LcuRequest(lcuPort, lcuPass, "DELETE", "/lol-perks/v1/pages/" + replacePageId);
                            string postRes = LcuRequest(lcuPort, lcuPass, "POST", "/lol-perks/v1/pages", serializer.Serialize(makePayload()));
                            if (!postRes.StartsWith("ERROR:"))
                            {
                                var postObj = serializer.Deserialize<Dictionary<string, object>>(postRes);
                                if (postObj != null && postObj.ContainsKey("id"))
                                {
                                    targetPageId = Convert.ToInt32(postObj["id"]);
                                }
                                runesSuccess = true;
                            }
                        }

                        // Clean up any other leftover LoC pages
                        for (int i = 0; i < locPageIds.Count; i++)
                        {
                            if (locPageIds[i] != targetPageId)
                            {
                                try 
                                { 
                                    switchAwayFrom(locPageIds[i]);
                                    LcuRequest(lcuPort, lcuPass, "DELETE", "/lol-perks/v1/pages/" + locPageIds[i]); 
                                } 
                                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                            }
                        }
                    }
                    // Case B: Reusing existing LoC page (guarantees strictly ONE LoC page)
                    else if (locPageIds.Count > 0)
                    {
                        int mainLocId = locPageIds[0];
                        string putRes = LcuRequest(lcuPort, lcuPass, "PUT", "/lol-perks/v1/pages/" + mainLocId, serializer.Serialize(makePayload()));
                        if (!putRes.StartsWith("ERROR:"))
                        {
                            targetPageId = mainLocId;
                            runesSuccess = true;
                        }
                        else
                        {
                            // If PUT failed, safely switch away before deleting
                            switchAwayFrom(mainLocId);
                            LcuRequest(lcuPort, lcuPass, "DELETE", "/lol-perks/v1/pages/" + mainLocId);
                            string postRes = LcuRequest(lcuPort, lcuPass, "POST", "/lol-perks/v1/pages", serializer.Serialize(makePayload()));
                            if (!postRes.StartsWith("ERROR:"))
                            {
                                var postObj = serializer.Deserialize<Dictionary<string, object>>(postRes);
                                if (postObj != null && postObj.ContainsKey("id"))
                                {
                                    targetPageId = Convert.ToInt32(postObj["id"]);
                                }
                                runesSuccess = true;
                            }
                        }

                        // Clean up any extra duplicate LoC pages if any were created previously
                        for (int i = 1; i < locPageIds.Count; i++)
                        {
                            try 
                            { 
                                switchAwayFrom(locPageIds[i]);
                                LcuRequest(lcuPort, lcuPass, "DELETE", "/lol-perks/v1/pages/" + locPageIds[i]); 
                            } 
                            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                        }
                    }
                    // Case C: No LoC page exists yet and no replacement chosen
                    else
                    {
                        string postRes = LcuRequest(lcuPort, lcuPass, "POST", "/lol-perks/v1/pages", serializer.Serialize(makePayload()));
                        if (!postRes.StartsWith("ERROR:"))
                        {
                            var postObj = serializer.Deserialize<Dictionary<string, object>>(postRes);
                            if (postObj != null && postObj.ContainsKey("id"))
                            {
                                targetPageId = Convert.ToInt32(postObj["id"]);
                            }
                            runesSuccess = true;
                        }
                        else
                        {
                            // Slots are full! Prompt user with modal
                            if (deletablePagesList.Count > 0)
                            {
                                return serializer.Serialize(new
                                {
                                    injectType = "solo-loadout",
                                    success = false,
                                    requiresPageSelection = true,
                                    championName = champName,
                                    pages = deletablePagesList,
                                    message = "All rune page slots are full. Choose an existing page to replace."
                                });
                            }
                            else
                            {
                                return serializer.Serialize(new
                                {
                                    injectType = "solo-loadout",
                                    success = false,
                                    error = "Rune pages are full and no custom pages could be found to replace."
                                });
                            }
                        }
                    }

                    // Force activate the injected rune page in the client
                    if (targetPageId > 0 && runesSuccess)
                    {
                        try { LcuRequest(lcuPort, lcuPass, "PUT", "/lol-perks/v1/currentpage", targetPageId.ToString()); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                    }
                }

                // --- 2. BUILD (ITEM SET) INJECTION & SINGLE SET GUARANTEE ---
                bool itemSetSuccess = false;
                var starterAndBoots = new List<object>();
                if (starterId > 0) starterAndBoots.Add(new Dictionary<string, object> { { "id", starterId.ToString() }, { "count", 1 } });
                if (bootsId > 0) starterAndBoots.Add(new Dictionary<string, object> { { "id", bootsId.ToString() }, { "count", 1 } });

                var coreBuild = new List<object>();
                foreach (var itId in coreItemIds)
                {
                    if (itId > 0) coreBuild.Add(new Dictionary<string, object> { { "id", itId.ToString() }, { "count", 1 } });
                }

                List<object> itemSetBlocks = customBlocks ?? new List<object>
                {
                    new Dictionary<string, object>
                    {
                        { "type", "Starter & Boots" },
                        { "recMath", false },
                        { "items", starterAndBoots }
                    },
                    new Dictionary<string, object>
                    {
                        { "type", "Randomized Core Build" },
                        { "recMath", false },
                        { "items", coreBuild }
                    }
                };
                string itemSetTitle = !string.IsNullOrEmpty(setTitle) ? setTitle : "League of Customs: " + champName;

                // 2.A LCU API Item Set (Overwrites any previous LoC item set)
                try
                {
                    string curSummJson = LcuRequest(lcuPort, lcuPass, "GET", "/lol-summoner/v1/current-summoner");
                    if (!curSummJson.StartsWith("ERROR:"))
                    {
                        var summDict = serializer.Deserialize<Dictionary<string, object>>(curSummJson);
                        long summonerId = summDict.ContainsKey("summonerId") ? Convert.ToInt64(summDict["summonerId"]) : 0;
                        long accountId = summDict.ContainsKey("accountId") ? Convert.ToInt64(summDict["accountId"]) : 0;

                        if (summonerId > 0)
                        {
                            string setsJson = LcuRequest(lcuPort, lcuPass, "GET", "/lol-item-sets/v1/item-sets/" + summonerId + "/sets");
                            var setsObj = serializer.Deserialize<Dictionary<string, object>>(setsJson);
                            var itemSetsList = new List<object>();

                            if (setsObj != null && setsObj.ContainsKey("itemSets") && setsObj["itemSets"] is System.Collections.ArrayList)
                            {
                                var rawSets = (System.Collections.ArrayList)setsObj["itemSets"];
                                foreach (var setItem in rawSets)
                                {
                                    var setDict = setItem as Dictionary<string, object>;
                                    if (setDict != null)
                                    {
                                        string title = setDict.ContainsKey("title") ? setDict["title"].ToString() : "";
                                        if (!title.StartsWith("LoC") && !title.StartsWith("League of Customs"))
                                        {
                                            itemSetsList.Add(setDict);
                                        }
                                    }
                                }
                            }

                            var newLocSet = new Dictionary<string, object>
                            {
                                { "title", itemSetTitle },
                                { "type", "custom" },
                                { "map", "any" },
                                { "mode", "any" },
                                { "priority", true },
                                { "sortrank", 0 },
                                { "blocks", itemSetBlocks }
                            };

                            itemSetsList.Add(newLocSet);

                            long nowUnix = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
                            var putSetsPayload = new Dictionary<string, object>
                            {
                                { "accountId", accountId },
                                { "itemSets", itemSetsList },
                                { "timestamp", nowUnix }
                            };

                            string putSetsRes = LcuRequest(lcuPort, lcuPass, "PUT", "/lol-item-sets/v1/item-sets/" + summonerId + "/sets", serializer.Serialize(putSetsPayload));
                            if (!putSetsRes.StartsWith("ERROR:"))
                            {
                                itemSetSuccess = true;
                            }
                            else
                            {
                                string postSetsRes = LcuRequest(lcuPort, lcuPass, "POST", "/lol-item-sets/v1/item-sets/" + summonerId + "/sets", serializer.Serialize(putSetsPayload));
                                if (!postSetsRes.StartsWith("ERROR:")) itemSetSuccess = true;
                            }
                        }
                    }
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

                // 2.B Disk-based In-game Shop Config: Clean previous LoC files and write fresh
                try
                {
                    string leagueDir = Path.GetDirectoryName(lockfile);
                    string champsConfigDir = Path.Combine(leagueDir, "Config", "Champions");
                    if (Directory.Exists(champsConfigDir))
                    {
                        string[] oldLocFiles = Directory.GetFiles(champsConfigDir, "LoC*.json", SearchOption.AllDirectories);
                        foreach (var oldF in oldLocFiles)
                        {
                            try { File.Delete(oldF); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                        }
                        string[] oldLocFiles2 = Directory.GetFiles(champsConfigDir, "LeagueOfCustoms*.json", SearchOption.AllDirectories);
                        foreach (var oldF in oldLocFiles2)
                        {
                            try { File.Delete(oldF); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                        }

                        string champKey = champName;
                        if (champName == "Wukong") champKey = "MonkeyKing";
                        else if (champName == "Renata Glasc") champKey = "Renata";
                        else if (champName == "Nunu & Willump") champKey = "Nunu";
                        else if (champName == "Cho'Gath") champKey = "Chogath";
                        else if (champName == "Kai'Sa") champKey = "Kaisa";
                        else if (champName == "Kha'Zix") champKey = "Khazix";
                        else if (champName == "Kog'Maw") champKey = "KogMaw";
                        else if (champName == "LeBlanc") champKey = "Leblanc";
                        else if (champName == "Vel'Koz") champKey = "Velkoz";
                        else if (champName == "Bel'Veth") champKey = "Belveth";
                        else if (champName == "K'Sante") champKey = "KSante";
                        else champKey = System.Text.RegularExpressions.Regex.Replace(champName, @"[^a-zA-Z0-9]", "");

                        string champRecDir = Path.Combine(champsConfigDir, champKey, "Recommended");
                        Directory.CreateDirectory(champRecDir);
                        string newRecFilePath = Path.Combine(champRecDir, "LeagueOfCustoms.json");

                        var recPayload = new Dictionary<string, object>
                        {
                            { "title", itemSetTitle },
                            { "champion", champKey },
                            { "type", "custom" },
                            { "map", "any" },
                            { "mode", "any" },
                            { "priority", true },
                            { "blocks", itemSetBlocks }
                        };

                        File.WriteAllText(newRecFilePath, serializer.Serialize(recPayload), Encoding.UTF8);
                        itemSetSuccess = true;
                    }
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

                // --- 3. CHAMP SELECT (AUTO HOVER/SELECT CHAMPION & SPELLS) ---
                bool spellsSuccess = false;
                bool champHovered = false;
                bool inChampSelect = false;

                try
                {
                    string csSession = LcuRequest(lcuPort, lcuPass, "GET", "/lol-champ-select/v1/session");
                    if (!csSession.StartsWith("ERROR:"))
                    {
                        inChampSelect = true;
                        var csObj = serializer.Deserialize<Dictionary<string, object>>(csSession);
                        if (csObj != null)
                        {
                            int localCellId = csObj.ContainsKey("localPlayerCellId") ? Convert.ToInt32(csObj["localPlayerCellId"]) : -1;

                            // 3.A Hover / Select Champion if pick action is active and not yet completed
                            if (!skipHover && champNumericId > 0 && localCellId >= 0 && csObj.ContainsKey("actions") && csObj["actions"] is System.Collections.ArrayList)
                            {
                                var actionGroups = (System.Collections.ArrayList)csObj["actions"];
                                int targetActionId = -1;

                                foreach (var groupObj in actionGroups)
                                {
                                    var groupList = groupObj as System.Collections.ArrayList;
                                    if (groupList == null) continue;

                                    foreach (var actObj in groupList)
                                    {
                                        var actDict = actObj as Dictionary<string, object>;
                                        if (actDict == null) continue;

                                        int actorCellId = actDict.ContainsKey("actorCellId") ? Convert.ToInt32(actDict["actorCellId"]) : -1;
                                        string actType = actDict.ContainsKey("type") ? actDict["type"].ToString() : "";
                                        bool completed = actDict.ContainsKey("completed") && Convert.ToBoolean(actDict["completed"]);

                                        if (actorCellId == localCellId && actType.Equals("pick", StringComparison.OrdinalIgnoreCase) && !completed)
                                        {
                                            targetActionId = actDict.ContainsKey("id") ? Convert.ToInt32(actDict["id"]) : -1;
                                            break;
                                        }
                                    }
                                    if (targetActionId > 0) break;
                                }

                                if (targetActionId > 0)
                                {
                                    var hoverPayload = new Dictionary<string, object>
                                    {
                                        { "championId", champNumericId },
                                        { "completed", false } // Keeps pick uncompleted so player locks in manually
                                    };
                                    string actRes = LcuRequest(lcuPort, lcuPass, "PATCH", "/lol-champ-select/v1/session/actions/" + targetActionId, serializer.Serialize(hoverPayload));
                                    if (!actRes.StartsWith("ERROR:"))
                                    {
                                        champHovered = true;
                                    }
                                }
                            }

                            // 3.B Summoner Spells
                            if (spell1Id > 0 && spell2Id > 0)
                            {
                                // Keep Flash on the key the player already uses (D or F).
                                try
                                {
                                    if (csObj.ContainsKey("myTeam") && csObj["myTeam"] is System.Collections.ArrayList)
                                    {
                                        foreach (var mObj in (System.Collections.ArrayList)csObj["myTeam"])
                                        {
                                            var mDict = mObj as Dictionary<string, object>;
                                            if (mDict == null || !mDict.ContainsKey("cellId") || Convert.ToInt32(mDict["cellId"]) != localCellId) continue;
                                            int curS1 = mDict.ContainsKey("spell1Id") ? Convert.ToInt32(mDict["spell1Id"]) : 0;
                                            int curS2 = mDict.ContainsKey("spell2Id") ? Convert.ToInt32(mDict["spell2Id"]) : 0;
                                            bool flashOnF = curS2 == 4 && curS1 != 4;
                                            bool flashOnD = curS1 == 4 && curS2 != 4;
                                            if ((flashOnF && spell1Id == 4) || (flashOnD && spell2Id == 4))
                                            {
                                                int tmp = spell1Id; spell1Id = spell2Id; spell2Id = tmp;
                                            }
                                        }
                                    }
                                }
                                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

                                var spellPayload = new Dictionary<string, object>
                                {
                                    { "spell1Id", spell1Id },
                                    { "spell2Id", spell2Id }
                                };
                                string patchRes = LcuRequest(lcuPort, lcuPass, "PATCH", "/lol-champ-select/v1/session/my-selection", serializer.Serialize(spellPayload));
                                if (!patchRes.StartsWith("ERROR:"))
                                {
                                    spellsSuccess = true;
                                }
                            }
                        }
                    }
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

                return serializer.Serialize(new
                {
                    injectType = "solo-loadout",
                    success = runesSuccess,
                    championName = champName,
                    pageId = targetPageId,
                    runesInjected = runesSuccess,
                    runePageName = runePageName,
                    itemSetInjected = itemSetSuccess,
                    spellsInjected = spellsSuccess,
                    champHovered = champHovered,
                    inChampSelect = inChampSelect,
                    message = runesSuccess ? ("Successfully injected " + champName + " loadout into League Client.") : ("Failed to inject rune page into League Client.")
                });
            }
            catch (Exception ex)
            {
                return serializer.Serialize(new
                {
                    injectType = "solo-loadout",
                    success = false,
                    error = "Failed to inject loadout: " + ex.Message
                });
            }
        }

        private static string _lastLockfilePath = null;

        internal static bool IsLeagueClientRunning()
        {
            try
            {
                foreach (string n in new[] { "LeagueClientUx", "LeagueClient" })
                {
                    Process[] procs = Process.GetProcessesByName(n);
                    bool any = procs.Length > 0;
                    foreach (Process pr in procs) { try { pr.Dispose(); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); } }
                    if (any) return true;
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            return false;
        }

        internal static string FindLockfile()
        {
            // The lockfile only exists while the client runs. Without this check every
            // lobby refresh with League closed walked every fixed drive (slow, disk-heavy).
            if (!IsLeagueClientRunning()) return null;
            string cached = _lastLockfilePath;
            if (cached != null && File.Exists(cached)) return cached;
            string found = FindLockfileUncached();
            if (found != null) _lastLockfilePath = found;
            return found;
        }

        private static string FindLockfileUncached()
        {
            // 1. Ask the running LeagueClient process directly for its exe path.
            //    QueryFullProcessImageName only needs PROCESS_QUERY_LIMITED_INFORMATION
            //    so it works without elevation on any x64 process.
            string[] procNames = new[] { "LeagueClient", "LeagueClientUx" };
            foreach (string procName in procNames)
            {
                try
                {
                    Process[] procs = Process.GetProcessesByName(procName);
                    if (procs.Length == 0) continue;

                    // QueryFullProcessImageName â€” preferred, no admin required
                    string exePath = GetProcessPath(procs[0].Id);
                    if (!string.IsNullOrEmpty(exePath))
                    {
                        string lf = Path.Combine(Path.GetDirectoryName(exePath), "lockfile");
                        if (File.Exists(lf)) return lf;
                    }

                    // MainModule fallback (works when same bitness or running as admin)
                    try
                    {
                        string lf = Path.Combine(Path.GetDirectoryName(procs[0].MainModule.FileName), "lockfile");
                        if (File.Exists(lf)) return lf;
                    }
                    catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            }

            // 2. Registry â€” Riot writes the install Location here at install time
            try
            {
                string[] regKeys = new string[]
                {
                    @"SOFTWARE\WOW6432Node\Riot Games, Inc\League of Legends",
                    @"SOFTWARE\Riot Games, Inc\League of Legends"
                };
                foreach (string regKey in regKeys)
                {
                    using (var key = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(regKey))
                    {
                        if (key == null) continue;
                        object loc = key.GetValue("Location");
                        if (loc != null)
                        {
                            string lf = Path.Combine(loc.ToString(), "lockfile");
                            if (File.Exists(lf)) return lf;
                        }
                    }
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

            // 3. True filesystem scan â€” no hardcoded sub-paths.
            //    Walk every fixed drive, recursing into each top-level folder
            //    and any subfolder named "Riot*" or containing "Riot" in its name,
            //    looking for a directory named "League of Legends" that holds a lockfile.
            try
            {
                foreach (System.IO.DriveInfo drive in System.IO.DriveInfo.GetDrives())
                {
                    if (!drive.IsReady || drive.DriveType != System.IO.DriveType.Fixed) continue;
                    string found = ScanDriveForLockfile(drive.RootDirectory.FullName, 0);
                    if (found != null) return found;
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

            return null;
        }

        // Recursively walks directories looking for "League of Legends\lockfile"
        // Depth-limited to avoid hanging on huge drives.
        private static string ScanDriveForLockfile(string dir, int depth)
        {
            if (depth > 4) return null;
            try
            {
                // If this directory IS the League of Legends folder, check for lockfile
                if (string.Equals(Path.GetFileName(dir), "League of Legends", StringComparison.OrdinalIgnoreCase))
                {
                    string lf = Path.Combine(dir, "lockfile");
                    if (File.Exists(lf)) return lf;
                }

                foreach (string sub in Directory.GetDirectories(dir))
                {
                    string name = Path.GetFileName(sub);
                    // Only recurse into folders that could plausibly contain the game
                    if (depth == 0 ||
                        name.IndexOf("Riot", StringComparison.OrdinalIgnoreCase) >= 0 ||
                        name.IndexOf("League", StringComparison.OrdinalIgnoreCase) >= 0 ||
                        name.Equals("Games", StringComparison.OrdinalIgnoreCase) ||
                        name.Equals("Apps", StringComparison.OrdinalIgnoreCase) ||
                        name.Equals("Program Files", StringComparison.OrdinalIgnoreCase) ||
                        name.Equals("Program Files (x86)", StringComparison.OrdinalIgnoreCase))
                    {
                        string found = ScanDriveForLockfile(sub, depth + 1);
                        if (found != null) return found;
                    }
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            return null;
        }
    }
}

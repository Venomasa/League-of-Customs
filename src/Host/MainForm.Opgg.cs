// OP.GG profile, match and mastery lookups.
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
        // Timeout only covers the start of an answer. One that stops halfway would be waited for five minutes.
        internal const int StalledAfterMs = 20000;

        private static string PostOpggJsonRpc(string toolName, Dictionary<string, object> arguments, int timeoutMs = 15000)
        {
            var serializer = new JavaScriptSerializer();
            var rpcParams = new Dictionary<string, object>
            {
                { "name", toolName },
                { "arguments", arguments }
            };

            var rpcRequest = new Dictionary<string, object>
            {
                { "jsonrpc", "2.0" },
                { "id", 1 },
                { "method", "tools/call" },
                { "params", rpcParams }
            };

            string reqBody = serializer.Serialize(rpcRequest);
            byte[] bodyBytes = Encoding.UTF8.GetBytes(reqBody);

            HttpWebRequest request = (HttpWebRequest)WebRequest.Create("https://mcp-api.op.gg/mcp");
            request.Method = "POST";
            request.ContentType = "application/json";
            request.UserAgent = "LeagueOfCustoms/0.8";
            request.Timeout = timeoutMs;
            request.ReadWriteTimeout = StalledAfterMs;
            request.Proxy = null;
            request.ServicePoint.Expect100Continue = false;
            request.KeepAlive = true;
            request.ContentLength = bodyBytes.Length;

            using (Stream stream = request.GetRequestStream())
            {
                stream.Write(bodyBytes, 0, bodyBytes.Length);
            }

            using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
            using (StreamReader reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
            {
                return reader.ReadToEnd();
            }
        }

        public static string FetchOpggProfileJson(string paramStr)
        {
            var serializer = new JavaScriptSerializer();
            try
            {
                if (string.IsNullOrEmpty(paramStr))
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "profileType", "opgg" },
                        { "error", "Missing search parameters." }
                    });
                }

                string[] parts = paramStr.Split('|');
                if (parts.Length < 3)
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "profileType", "opgg" },
                        { "error", "Invalid format. Expected: Name|Tag|Region" }
                    });
                }

                string gameName = parts[0].Trim();
                string tagLine = parts[1].Trim().TrimStart('#');
                string region = parts[2].Trim().ToLowerInvariant();

                if (string.IsNullOrEmpty(gameName) || string.IsNullOrEmpty(tagLine))
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "profileType", "opgg" },
                        { "error", "Please provide both Game Name and Tagline." }
                    });
                }

                // Run summoner profile and match history in parallel to cut search time in half
                string mRespText = null;
                var profileTask = Task.Run(() =>
                {
                    try
                    {
                        return PostOpggJsonRpc("lol_get_summoner_profile", new Dictionary<string, object> {
                            { "game_name", gameName },
                            { "tag_line", tagLine },
                            { "region", region }
                        }, 15000);
                    }
                    catch (Exception ex)
                    {
                        return "ERROR:" + ex.Message;
                    }
                });

                var matchesTask = Task.Run(() =>
                {
                    try
                    {
                        return PostOpggJsonRpc("lol_list_summoner_matches", new Dictionary<string, object> {
                            { "game_name", gameName },
                            { "tag_line", tagLine },
                            { "region", region },
                            { "limit", 20 }
                        }, 15000);
                    }
                    catch
                    {
                        return null;
                    }
                });

                Task.WaitAll(profileTask, matchesTask);

                string responseText = profileTask.Result;
                mRespText = matchesTask.Result;

                if (string.IsNullOrEmpty(responseText) || responseText.StartsWith("ERROR:"))
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "profileType", "opgg" },
                        { "error", responseText != null && responseText.StartsWith("ERROR:") ? responseText.Substring(6) : "Empty response from OP.GG API." }
                    });
                }

                // Check for JSON-RPC error
                if (responseText.IndexOf("\"error\"", StringComparison.OrdinalIgnoreCase) >= 0 &&
                    responseText.IndexOf("\"result\"", StringComparison.OrdinalIgnoreCase) < 0)
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "profileType", "opgg" },
                        { "error", "Summoner not found on OP.GG in region '" + region.ToUpperInvariant() + "'." }
                    });
                }

                // Extract content[0].text
                string text = null;
                Match textMatch = Regex.Match(responseText, "\"text\"\\s*:\\s*\"(.*?)(?<!\\\\)\"", RegexOptions.Singleline);
                if (textMatch.Success)
                {
                    text = Regex.Unescape(textMatch.Groups[1].Value);
                }
                else
                {
                    text = responseText;
                }

                if (text.IndexOf("Summoner(", StringComparison.OrdinalIgnoreCase) < 0)
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "profileType", "opgg" },
                        { "error", "Could not retrieve summoner profile. Please check name and tag." }
                    });
                }

                // 1. Summoner Info
                string foundName = gameName;
                string foundTag = tagLine;
                string iconUrl = "https://opgg-static.akamaized.net/meta/images/profile_icons/profileIcon1.jpg";
                int level = 1;

                Match sumMatch = Regex.Match(text, @"Summoner\([^,]+,[^,]+,[^,]+,[^,]+,""([^""]+)"",""([^""]+)"",(?:null|""[^""]*""),""[^""]*"",""[^""]*"",""([^""]+)"",(\d+)");
                if (sumMatch.Success)
                {
                    foundName = sumMatch.Groups[1].Value;
                    foundTag = sumMatch.Groups[2].Value;
                    iconUrl = sumMatch.Groups[3].Value;
                    int.TryParse(sumMatch.Groups[4].Value, out level);
                }
                else
                {
                    Match iconMatch = Regex.Match(text, @"https://opgg-static\.akamaized\.net/meta/images/profile_icons/[^""\s,)]+");
                    if (iconMatch.Success) iconUrl = iconMatch.Value;
                }

                // 2. Solo Ranked Info
                string soloTier = "UNRANKED";
                int soloDivision = 0;
                int soloLp = 0;
                string soloMedalUrl = "https://opgg-static.akamaized.net/images/medals_new/default_unranked.svg";
                int soloWin = 0;
                int soloLose = 0;

                Match soloMatch = Regex.Match(text, @"LeagueStat\(""SOLORANKED"",TierInfo\(([^)]+)\),(\d+)?,?(\d+)?");
                if (soloMatch.Success)
                {
                    string inner = soloMatch.Groups[1].Value;
                    string[] tParts = inner.Split(',');
                    if (tParts.Length > 0 && !string.IsNullOrEmpty(tParts[0]) && tParts[0].Trim() != "null")
                    {
                        soloTier = tParts[0].Replace("\"", "").Trim();
                    }
                    if (tParts.Length > 1) int.TryParse(tParts[1].Trim(), out soloDivision);
                    if (tParts.Length > 2) int.TryParse(tParts[2].Trim(), out soloLp);
                    if (tParts.Length > 4 && tParts[4].Contains("http"))
                    {
                        soloMedalUrl = tParts[4].Replace("\"", "").Trim();
                    }
                    if (soloMatch.Groups[2].Success) int.TryParse(soloMatch.Groups[2].Value, out soloWin);
                    if (soloMatch.Groups[3].Success) int.TryParse(soloMatch.Groups[3].Value, out soloLose);
                }

                // 3. Flex Ranked Info
                string flexTier = "UNRANKED";
                int flexDivision = 0;
                int flexLp = 0;
                string flexMedalUrl = "https://opgg-static.akamaized.net/images/medals_new/default_unranked.svg";
                int flexWin = 0;
                int flexLose = 0;

                Match flexMatch = Regex.Match(text, @"LeagueStat\(""FLEXRANKED"",TierInfo\(([^)]+)\),(\d+)?,?(\d+)?");
                if (flexMatch.Success)
                {
                    string inner = flexMatch.Groups[1].Value;
                    string[] tParts = inner.Split(',');
                    if (tParts.Length > 0 && !string.IsNullOrEmpty(tParts[0]) && tParts[0].Trim() != "null")
                    {
                        flexTier = tParts[0].Replace("\"", "").Trim();
                    }
                    if (tParts.Length > 1) int.TryParse(tParts[1].Trim(), out flexDivision);
                    if (tParts.Length > 2) int.TryParse(tParts[2].Trim(), out flexLp);
                    if (tParts.Length > 4 && tParts[4].Contains("http"))
                    {
                        flexMedalUrl = tParts[4].Replace("\"", "").Trim();
                    }
                    if (flexMatch.Groups[2].Success) int.TryParse(flexMatch.Groups[2].Value, out flexWin);
                    if (flexMatch.Groups[3].Success) int.TryParse(flexMatch.Groups[3].Value, out flexLose);
                }

                // 4. Most Champions (Top 7)
                MatchCollection champMatches = Regex.Matches(text, @"ChampionStat\((\d+),(\d+),(\d+),(\d+),(\d+),(\d+),(\d+),(\d+),[^)]*?""([^""]+)""\)");
                var champList = new List<Dictionary<string, object>>();
                int count = 0;
                foreach (Match cm in champMatches)
                {
                    if (count >= 7) break;
                    string cId = cm.Groups[1].Value;
                    int cPlay = 0; int.TryParse(cm.Groups[2].Value, out cPlay);
                    int cWin = 0; int.TryParse(cm.Groups[3].Value, out cWin);
                    int cLose = 0; int.TryParse(cm.Groups[4].Value, out cLose);
                    int cKill = 0; int.TryParse(cm.Groups[6].Value, out cKill);
                    int cDeath = 0; int.TryParse(cm.Groups[7].Value, out cDeath);
                    int cAssist = 0; int.TryParse(cm.Groups[8].Value, out cAssist);
                    string cName = cm.Groups[9].Value;

                    double cWinrate = cPlay > 0 ? Math.Round((double)cWin / cPlay * 100.0, 1) : 0;
                    double kda = cDeath > 0 ? Math.Round((double)(cKill + cAssist) / cDeath, 2) : Math.Round((double)(cKill + cAssist), 2);

                    var champObj = new Dictionary<string, object>
                    {
                        { "id", cId },
                        { "name", cName },
                        { "play", cPlay },
                        { "win", cWin },
                        { "lose", cLose },
                        { "winrate", cWinrate },
                        { "kills", cKill },
                        { "deaths", cDeath },
                        { "assists", cAssist },
                        { "kda", kda }
                    };
                    champList.Add(champObj);
                    count++;
                }

                var result = new Dictionary<string, object>
                {
                    { "profileType", "opgg" },
                    { "gameName", foundName },
                    { "tagLine", foundTag },
                    { "region", region },
                    { "level", level },
                    { "iconUrl", iconUrl },
                    { "soloTier", soloTier },
                    { "soloDivision", soloDivision },
                    { "soloLP", soloLp },
                    { "soloMedalUrl", soloMedalUrl },
                    { "soloWin", soloWin },
                    { "soloLose", soloLose },
                    { "flexTier", flexTier },
                    { "flexDivision", flexDivision },
                    { "flexLP", flexLp },
                    { "flexMedalUrl", flexMedalUrl },
                    { "flexWin", flexWin },
                    { "flexLose", flexLose },
                    { "champions", champList }
                };

                // 5. Recent Matches via lol_list_summoner_matches (fetched concurrently in parallel)
                var matchesList = new List<Dictionary<string, object>>();
                try
                {
                    if (!string.IsNullOrEmpty(mRespText))
                    {
                        string unescapedMatches = null;
                        try
                        {
                            var mJsonObj = serializer.Deserialize<Dictionary<string, object>>(mRespText);
                            if (mJsonObj != null && mJsonObj.ContainsKey("result"))
                            {
                                var mResultDict = mJsonObj["result"] as Dictionary<string, object>;
                                if (mResultDict != null && mResultDict.ContainsKey("content"))
                                {
                                    var cList = mResultDict["content"] as System.Collections.IEnumerable;
                                    if (cList != null)
                                    {
                                        foreach (var itm in cList)
                                        {
                                            var dict = itm as Dictionary<string, object>;
                                            if (dict != null && dict.ContainsKey("text"))
                                            {
                                                unescapedMatches = dict["text"] as string;
                                                break;
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

                        if (string.IsNullOrEmpty(unescapedMatches))
                        {
                            Match mTextMatch = Regex.Match(mRespText, "\"text\"\\s*:\\s*\"(.*?)(?<!\\\\)\"", RegexOptions.Singleline);
                            if (mTextMatch.Success)
                            {
                                unescapedMatches = Regex.Unescape(mTextMatch.Groups[1].Value);
                            }
                            else
                            {
                                unescapedMatches = mRespText;
                            }
                        }

                        string[] gameBlocks = unescapedMatches.Split(new string[] { "GameHistory(" }, StringSplitOptions.RemoveEmptyEntries);
                        int mCount = 0;
                        for (int i = 1; i < gameBlocks.Length && mCount < 20; i++)
                        {
                            string g = gameBlocks[i];
                            var hMatch = Regex.Match(g, @"^""([^""]*)"",\s*""([^""]*)"",\s*""([^""]*)"",\s*""([^""]*)"",\s*(\d+)");
                            if (!hMatch.Success) continue;
                            string gameId = hMatch.Groups[1].Value;
                            string createdAt = hMatch.Groups[2].Value;
                            string gMap = hMatch.Groups[3].Value;
                            string gType = hMatch.Groups[4].Value;
                            int duration = 0; int.TryParse(hMatch.Groups[5].Value, out duration);

                            var pMatch = Regex.Match(g, @"Participant\d*\(Summoner\d*\([^)]*\),\s*(\d+),\s*""([^""]*)"",\s*""([^""]*)"",\s*""([^""]*)"",\s*\[([^\]]*)\],\s*\[([^\]]*)\]");
                            if (pMatch.Success)
                            {
                                string mChampId = pMatch.Groups[1].Value;
                                string mChampName = pMatch.Groups[2].Value;
                                string mTeam = pMatch.Groups[3].Value;
                                string mPos = pMatch.Groups[4].Value;
                                string itemIdsStr = pMatch.Groups[5].Value;
                                string itemNamesStr = pMatch.Groups[6].Value;

                                var runeMatch = Regex.Match(g, @"Rune\d*\((\d+),\s*(\d+),\s*(\d+)\)");
                                var runesArr = new List<int>();
                                if (runeMatch.Success)
                                {
                                    int r1, r2, r3;
                                    if (int.TryParse(runeMatch.Groups[1].Value, out r1)) runesArr.Add(r1);
                                    if (int.TryParse(runeMatch.Groups[2].Value, out r2)) runesArr.Add(r2);
                                    if (int.TryParse(runeMatch.Groups[3].Value, out r3)) runesArr.Add(r3);
                                }

                                var spellsMatch = Regex.Match(g, @"Rune\d*\([^)]*\),\s*\[([^\]]*)\]");
                                var spellsArr = new List<int>();
                                if (spellsMatch.Success)
                                {
                                    foreach (var rawSp in spellsMatch.Groups[1].Value.Split(','))
                                    {
                                        int spVal;
                                        if (int.TryParse(rawSp.Trim(), out spVal)) spellsArr.Add(spVal);
                                    }
                                }

                                var statsMatch = Regex.Match(g, @"Stats\d*\(([^\[]+)");
                                int mLevel = 1, mDmgTaken = 0, mDmgDealt = 0, critDamage = 0, timeCCing = 0, controlWards = 0, wardsPlaced = 0;
                                int mKills = 0, mDeaths = 0, mAssists = 0, multiKill = 0, killingSpree = 0, laneCs = 0, jungleCs = 0, gold = 0, heal = 0;
                                string resultStr = "UNKNOWN";
                                double opScore = 0;
                                int opScoreRank = 0;

                                if (statsMatch.Success)
                                {
                                    string[] sParts = statsMatch.Groups[1].Value.Split(',');
                                    for (int sIdx = 0; sIdx < sParts.Length; sIdx++) sParts[sIdx] = sParts[sIdx].Trim().Trim('"');

                                    if (sParts.Length > 0) int.TryParse(sParts[0], out mLevel);
                                    if (sParts.Length > 1) int.TryParse(sParts[1], out mDmgTaken);
                                    if (sParts.Length > 2) int.TryParse(sParts[2], out mDmgDealt);
                                    if (sParts.Length > 3) int.TryParse(sParts[3], out critDamage);
                                    if (sParts.Length > 4) int.TryParse(sParts[4], out timeCCing);
                                    if (sParts.Length > 5) int.TryParse(sParts[5], out controlWards);
                                    if (sParts.Length > 6) int.TryParse(sParts[6], out wardsPlaced);
                                    if (sParts.Length > 7) int.TryParse(sParts[7], out mKills);
                                    if (sParts.Length > 8) int.TryParse(sParts[8], out mDeaths);
                                    if (sParts.Length > 9) int.TryParse(sParts[9], out mAssists);
                                    if (sParts.Length > 10) int.TryParse(sParts[10], out multiKill);
                                    if (sParts.Length > 11) int.TryParse(sParts[11], out killingSpree);
                                    if (sParts.Length > 12) int.TryParse(sParts[12], out laneCs);
                                    if (sParts.Length > 15) int.TryParse(sParts[15], out jungleCs);
                                    if (sParts.Length > 16) int.TryParse(sParts[16], out gold);
                                    if (sParts.Length > 17) int.TryParse(sParts[17], out heal);
                                    if (sParts.Length > 18) resultStr = sParts[18];
                                    if (sParts.Length > 19) double.TryParse(sParts[19], System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out opScore);
                                    if (sParts.Length > 20) int.TryParse(sParts[20], out opScoreRank);
                                }

                                var itemsArr = new List<int>();
                                foreach (var rawId in itemIdsStr.Split(','))
                                {
                                    int itemIdVal;
                                    if (int.TryParse(rawId.Trim(), out itemIdVal)) itemsArr.Add(itemIdVal);
                                }

                                var itemNamesArr = new List<string>();
                                foreach (var rawName in itemNamesStr.Split(','))
                                {
                                    string trimmed = rawName.Trim().Trim('"');
                                    if (!string.IsNullOrEmpty(trimmed)) itemNamesArr.Add(trimmed);
                                }

                                var trinketMatch = Regex.Match(g, @"\),\s*(\d+)\s*\)\s*\]");
                                if (trinketMatch.Success)
                                {
                                    int trinketId;
                                    if (int.TryParse(trinketMatch.Groups[1].Value, out trinketId) && trinketId > 0 && itemsArr.Count <= 6)
                                    {
                                        itemsArr.Add(trinketId);
                                        itemNamesArr.Add("Trinket #" + trinketId);
                                    }
                                }

                                double mKda = mDeaths > 0 ? Math.Round((double)(mKills + mAssists) / mDeaths, 2) : Math.Round((double)(mKills + mAssists), 2);
                                int totalCs = laneCs + jungleCs;
                                double csPerMin = duration > 0 ? Math.Round((double)totalCs / (duration / 60.0), 1) : 0;

                                string multiKillStr = multiKill >= 5 ? "Penta Kill" :
                                                      multiKill == 4 ? "Quadra Kill" :
                                                      multiKill == 3 ? "Triple Kill" :
                                                      multiKill == 2 ? "Double Kill" : "";

                                // Format duration as mm:ss
                                string durationStr = string.Format("{0}:{1:D2}", duration / 60, duration % 60);

                                // Compute timeAgo from createdAt ISO string
                                string timeAgoStr = "";
                                DateTime parsedDt;
                                if (DateTime.TryParse(createdAt, null, System.Globalization.DateTimeStyles.RoundtripKind, out parsedDt))
                                {
                                    TimeSpan ago = DateTime.UtcNow - parsedDt.ToUniversalTime();
                                    if (ago.TotalMinutes < 60)
                                        timeAgoStr = string.Format("{0}m ago", (int)ago.TotalMinutes);
                                    else if (ago.TotalHours < 24)
                                        timeAgoStr = string.Format("{0}h ago", (int)ago.TotalHours);
                                    else
                                        timeAgoStr = string.Format("{0}d ago", (int)ago.TotalDays);
                                }

                                // Format queue label
                                string queueLabel = gType == "SOLORANKED" ? "Ranked Solo" :
                                                    gType == "FLEXRANKED" ? "Ranked Flex" :
                                                    gType == "ARAM" ? "ARAM" :
                                                    gType == "NORMAL" ? "Normal" : gType;

                                var matchObj = new Dictionary<string, object>
                                {
                                    { "gameId", gameId },
                                    { "createdAt", createdAt },
                                    { "queue", queueLabel },
                                    { "duration", durationStr },
                                    { "durationSec", duration },
                                    { "timeAgo", timeAgoStr },
                                    { "championId", mChampId },
                                    { "championName", mChampName },
                                    { "championLevel", mLevel },
                                    { "team", mTeam },
                                    { "position", mPos },
                                    { "kills", mKills },
                                    { "deaths", mDeaths },
                                    { "assists", mAssists },
                                    { "kda", mKda },
                                    { "cs", totalCs },
                                    { "laneCs", laneCs },
                                    { "jungleCs", jungleCs },
                                    { "csPerMin", csPerMin },
                                    { "gold", gold },
                                    { "damageDealt", mDmgDealt },
                                    { "damageTaken", mDmgTaken },
                                    { "heal", heal },
                                    { "wardsPlaced", wardsPlaced },
                                    { "controlWards", controlWards },
                                    { "ccDuration", timeCCing },
                                    { "multiKill", multiKillStr },
                                    { "killingSpree", killingSpree },
                                    { "critDamage", critDamage },
                                    { "opScore", opScore },
                                    { "opScoreRank", opScoreRank },
                                    { "runes", runesArr },
                                    { "spells", spellsArr },
                                    { "win", resultStr == "WIN" },
                                    { "items", itemsArr },
                                    { "itemNames", itemNamesArr }
                                };
                                matchesList.Add(matchObj);
                                mCount++;
                            }
                        }
                    }
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

                result["matches"] = matchesList;

                return serializer.Serialize(result);
            }
            catch (Exception ex)
            {
                return serializer.Serialize(new Dictionary<string, object> {
                    { "profileType", "opgg" },
                    { "error", "Network or OP.GG API error: " + ex.Message }
                });
            }
        }

        public static string FetchGameDetailJson(string paramStr)
        {
            var serializer = new JavaScriptSerializer();
            try
            {
                string[] parts = paramStr.Split('|');
                if (parts.Length < 5)
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "gameDetailType", "opgg" },
                        { "error", "Invalid arguments for game detail" }
                    });
                }
                string gameId = parts[0].Trim();
                string createdAt = parts[1].Trim();
                string gameName = parts[2].Trim();
                string tagLine = parts[3].Trim();
                string region = parts[4].Trim().ToLowerInvariant();

                string safeGameId = Regex.Replace(gameId, @"[^a-zA-Z0-9_\-]", "_");
                string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                string cacheDir = Path.Combine(localAppData, "LeagueOfCustoms", "cache", "scoreboards");
                string cacheFile = Path.Combine(cacheDir, safeGameId + ".json");

                try
                {
                    if (File.Exists(cacheFile))
                    {
                        string cachedJson = File.ReadAllText(cacheFile, Encoding.UTF8);
                        if (!string.IsNullOrEmpty(cachedJson) && cachedJson.Contains("\"gameDetailType\""))
                        {
                            return cachedJson;
                        }
                    }
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

                var args = new Dictionary<string, object>
                {
                    { "region", region },
                    { "game_id", gameId },
                    { "created_at", createdAt },
                    { "game_name", gameName },
                    { "tag_line", tagLine }
                };
                string responseText = PostOpggJsonRpc("lol_get_summoner_game_detail", args, 15000);

                string dslText = null;
                try
                {
                    var resp = serializer.Deserialize<Dictionary<string, object>>(responseText);
                    var resultObj = resp != null && resp.ContainsKey("result") ? resp["result"] as Dictionary<string, object> : null;
                    var content = resultObj != null && resultObj.ContainsKey("content") ? resultObj["content"] as System.Collections.IEnumerable : null;
                    if (content != null)
                        foreach (var itm in content)
                        {
                            var d = itm as Dictionary<string, object>;
                            if (d != null && d.ContainsKey("text")) { dslText = d["text"] as string; break; }
                        }
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                if (string.IsNullOrEmpty(dslText))
                {
                    Match tm = Regex.Match(responseText, "\"text\"\\s*:\\s*\"(.*?)(?<!\\\\)\"", RegexOptions.Singleline);
                    if (tm.Success) dslText = Regex.Unescape(tm.Groups[1].Value);
                    else dslText = responseText;
                }

                var teams = new List<Dictionary<string, object>>();
                string[] teamBlocks = Regex.Split(dslText, @"Team\d*\(""(BLUE|RED)"",\s*GameStat\d*\(([^)]+)\)");
                for (int i = 1; i < teamBlocks.Length; i += 3)
                {
                    string teamKey = teamBlocks[i];
                    string gameStatStr = teamBlocks[i + 1];
                    string body = teamBlocks[i + 2];

                    string[] gsParts = gameStatStr.Split(',');
                    for (int gIdx = 0; gIdx < gsParts.Length; gIdx++) gsParts[gIdx] = gsParts[gIdx].Trim().Trim('"');

                    bool isWin = gsParts.Length > 0 && gsParts[0] == "true";
                    int teamKills = 0; if (gsParts.Length > 1) int.TryParse(gsParts[1], out teamKills);
                    int teamDragons = 0; if (gsParts.Length > 5) int.TryParse(gsParts[5], out teamDragons);
                    int teamBarons = 0; if (gsParts.Length > 6) int.TryParse(gsParts[6], out teamBarons);
                    int teamTowers = 0; if (gsParts.Length > 7) int.TryParse(gsParts[7], out teamTowers);
                    int teamGold = 0; if (gsParts.Length > 10) int.TryParse(gsParts[10], out teamGold);

                    string[] pBlocks = Regex.Split(body, @"Participant\d*\(");
                    var participants = new List<Dictionary<string, object>>();
                    for (int j = 1; j < pBlocks.Length; j++)
                    {
                        string pb = pBlocks[j];
                        var sumMatch = Regex.Match(pb, @"Summoner\d*\([^,]+,\s*""([^""]*)"",\s*""([^""]*)""");
                        var champMatch = Regex.Match(pb, @"(\d+),\s*""([^""]*)"",\s*""([^""]*)"",\s*""([^""]*)"",\s*\[([^\]]*)\],\s*\[([^\]]*)\]");
                        var runeMatch = Regex.Match(pb, @"Rune\d*\((\d+),\s*(\d+),\s*(\d+)\)");
                        var spellsMatch = Regex.Match(pb, @"Rune\d*\([^)]*\),\s*\[([^\]]*)\]");
                        var statsMatch = Regex.Match(pb, @"Stats\d*\(([^\[]+)");

                        if (champMatch.Success && statsMatch.Success)
                        {
                            string pGameName = sumMatch.Success ? sumMatch.Groups[1].Value : "Unknown";
                            string pTagLine = sumMatch.Success ? sumMatch.Groups[2].Value : "";
                            string pChampId = champMatch.Groups[1].Value;
                            string pChampName = champMatch.Groups[2].Value;
                            string pTeam = champMatch.Groups[3].Value;
                            string pPos = champMatch.Groups[4].Value;
                            string itemIdsStr = champMatch.Groups[5].Value;
                            string itemNamesStr = champMatch.Groups[6].Value;

                            var itemsArr = new List<int>();
                            foreach (var rawId in itemIdsStr.Split(',')) { int v; if (int.TryParse(rawId.Trim(), out v)) itemsArr.Add(v); }
                            var itemNamesArr = new List<string>();
                            foreach (var rawN in itemNamesStr.Split(',')) { string t = rawN.Trim().Trim('"'); if (!string.IsNullOrEmpty(t)) itemNamesArr.Add(t); }

                            var pTrinketMatch = Regex.Match(pb, @"\),\s*(\d+)\s*\)");
                            if (pTrinketMatch.Success)
                            {
                                int trinketId;
                                if (int.TryParse(pTrinketMatch.Groups[1].Value, out trinketId) && trinketId > 0 && itemsArr.Count <= 6)
                                {
                                    itemsArr.Add(trinketId);
                                    itemNamesArr.Add("Trinket #" + trinketId);
                                }
                            }

                            var spellsArr = new List<int>();
                            if (spellsMatch.Success) foreach (var rawSp in spellsMatch.Groups[1].Value.Split(',')) { int spVal; if (int.TryParse(rawSp.Trim(), out spVal)) spellsArr.Add(spVal); }

                            string[] sParts = statsMatch.Groups[1].Value.Split(',');
                            for (int sIdx = 0; sIdx < sParts.Length; sIdx++) sParts[sIdx] = sParts[sIdx].Trim().Trim('"');
                            int pLevel = 1, pDmgTaken = 0, pDmgDealt = 0, pControlWards = 0, pWards = 0;
                            int pKills = 0, pDeaths = 0, pAssists = 0, pMultiKill = 0, pKillingSpree = 0;
                            int pLaneCs = 0, pJungleCs = 0, pGold = 0, pHeal = 0;
                            string pResult = "UNKNOWN"; double pOpScore = 0; int pOpScoreRank = 0;

                            if (sParts.Length > 0) int.TryParse(sParts[0], out pLevel);
                            if (sParts.Length > 1) int.TryParse(sParts[1], out pDmgTaken);
                            if (sParts.Length > 2) int.TryParse(sParts[2], out pDmgDealt);
                            if (sParts.Length > 5) int.TryParse(sParts[5], out pControlWards);
                            if (sParts.Length > 6) int.TryParse(sParts[6], out pWards);
                            if (sParts.Length > 7) int.TryParse(sParts[7], out pKills);
                            if (sParts.Length > 8) int.TryParse(sParts[8], out pDeaths);
                            if (sParts.Length > 9) int.TryParse(sParts[9], out pAssists);
                            if (sParts.Length > 10) int.TryParse(sParts[10], out pMultiKill);
                            if (sParts.Length > 11) int.TryParse(sParts[11], out pKillingSpree);
                            if (sParts.Length > 12) int.TryParse(sParts[12], out pLaneCs);
                            if (sParts.Length > 15) int.TryParse(sParts[15], out pJungleCs);
                            if (sParts.Length > 16) int.TryParse(sParts[16], out pGold);
                            if (sParts.Length > 17) int.TryParse(sParts[17], out pHeal);
                            if (sParts.Length > 18) pResult = sParts[18];
                            if (sParts.Length > 19) double.TryParse(sParts[19], System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out pOpScore);
                            if (sParts.Length > 20) int.TryParse(sParts[20], out pOpScoreRank);

                            double pKda = pDeaths > 0 ? Math.Round((double)(pKills + pAssists) / pDeaths, 2) : Math.Round((double)(pKills + pAssists), 2);

                            participants.Add(new Dictionary<string, object>
                            {
                                { "gameName", pGameName },
                                { "tagLine", pTagLine },
                                { "championId", pChampId },
                                { "championName", pChampName },
                                { "team", pTeam },
                                { "position", pPos },
                                { "level", pLevel },
                                { "kills", pKills },
                                { "deaths", pDeaths },
                                { "assists", pAssists },
                                { "kda", pKda },
                                { "damageDealt", pDmgDealt },
                                { "damageTaken", pDmgTaken },
                                { "heal", pHeal },
                                { "cs", pLaneCs + pJungleCs },
                                { "gold", pGold },
                                { "items", itemsArr },
                                { "itemNames", itemNamesArr },
                                { "spells", spellsArr },
                                { "opScore", pOpScore },
                                { "opScoreRank", pOpScoreRank },
                                { "win", pResult == "WIN" }
                            });
                        }
                    }

                    teams.Add(new Dictionary<string, object>
                    {
                        { "key", teamKey },
                        { "isWin", isWin },
                        { "teamKills", teamKills },
                        { "towerKills", teamTowers },
                        { "dragonKills", teamDragons },
                        { "baronKills", teamBarons },
                        { "gold", teamGold },
                        { "participants", participants }
                    });
                }

                string resultJson = serializer.Serialize(new Dictionary<string, object>
                {
                    { "gameDetailType", "opgg" },
                    { "gameId", gameId },
                    { "profileGameName", gameName },
                    { "profileTagLine", tagLine },
                    { "teams", teams }
                });

                try
                {
                    if (!string.IsNullOrEmpty(cacheDir) && !Directory.Exists(cacheDir))
                    {
                        Directory.CreateDirectory(cacheDir);
                    }
                    if (!string.IsNullOrEmpty(cacheFile))
                    {
                        File.WriteAllText(cacheFile, resultJson, Encoding.UTF8);
                    }
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

                return resultJson;
            }
            catch (Exception ex)
            {
                return serializer.Serialize(new Dictionary<string, object> {
                    { "gameDetailType", "opgg" },
                    { "error", "Game detail error: " + ex.Message }
                });
            }
        }

        public static string FetchMoreMatchesJson(string paramStr)
        {
            var serializer = new JavaScriptSerializer();
            try
            {
                string[] parts = paramStr.Split('|');
                if (parts.Length < 4)
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "moreMatchesType", "opgg" },
                        { "error", "Invalid arguments" }
                    });
                }
                string gameName = parts[0].Trim();
                string tagLine = parts[1].Trim().TrimStart('#');
                string region = parts[2].Trim().ToLowerInvariant();
                string endedAt = parts[3].Trim();

                var matchesArgs = new Dictionary<string, object>
                {
                    { "game_name", gameName },
                    { "tag_line", tagLine },
                    { "region", region },
                    { "limit", 20 }
                };
                if (!string.IsNullOrEmpty(endedAt))
                {
                    matchesArgs["ended_at"] = endedAt;
                }

                string mRespText = PostOpggJsonRpc("lol_list_summoner_matches", matchesArgs, 15000);

                string unescapedMatches = null;
                try
                {
                    var mJsonObj = serializer.Deserialize<Dictionary<string, object>>(mRespText);
                    if (mJsonObj != null && mJsonObj.ContainsKey("result"))
                    {
                        var mResultDict = mJsonObj["result"] as Dictionary<string, object>;
                        if (mResultDict != null && mResultDict.ContainsKey("content"))
                        {
                            var cList = mResultDict["content"] as System.Collections.IEnumerable;
                            if (cList != null)
                                foreach (var itm in cList)
                                {
                                    var dict = itm as Dictionary<string, object>;
                                    if (dict != null && dict.ContainsKey("text")) { unescapedMatches = dict["text"] as string; break; }
                                }
                        }
                    }
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                if (string.IsNullOrEmpty(unescapedMatches))
                {
                    Match mTextMatch = Regex.Match(mRespText, "\"text\"\\s*:\\s*\"(.*?)(?<!\\\\)\"", RegexOptions.Singleline);
                    if (mTextMatch.Success) unescapedMatches = Regex.Unescape(mTextMatch.Groups[1].Value);
                    else unescapedMatches = mRespText;
                }

                var matchesList = new List<Dictionary<string, object>>();
                string[] gameBlocks = unescapedMatches.Split(new string[] { "GameHistory(" }, StringSplitOptions.RemoveEmptyEntries);
                int mCount = 0;
                for (int i = 1; i < gameBlocks.Length && mCount < 20; i++)
                {
                    string g = gameBlocks[i];
                    var hMatch = Regex.Match(g, @"^""([^""]*)"",\s*""([^""]*)"",\s*""([^""]*)"",\s*""([^""]*)"",\s*(\d+)");
                    if (!hMatch.Success) continue;
                    string mGameId = hMatch.Groups[1].Value;
                    string mCreatedAt = hMatch.Groups[2].Value;
                    string gMap = hMatch.Groups[3].Value;
                    string gType = hMatch.Groups[4].Value;
                    int duration = 0; int.TryParse(hMatch.Groups[5].Value, out duration);

                    var pMatch = Regex.Match(g, @"Participant\d*\(Summoner\d*\([^)]*\),\s*(\d+),\s*""([^""]*)"",\s*""([^""]*)"",\s*""([^""]*)"",\s*\[([^\]]*)\],\s*\[([^\]]*)\]");
                    if (!pMatch.Success) continue;

                    string mChampId = pMatch.Groups[1].Value;
                    string mChampName = pMatch.Groups[2].Value;
                    string mTeam = pMatch.Groups[3].Value;
                    string mPos = pMatch.Groups[4].Value;
                    string itemIdsStr = pMatch.Groups[5].Value;
                    string itemNamesStr = pMatch.Groups[6].Value;

                    var runeMatch = Regex.Match(g, @"Rune\d*\((\d+),\s*(\d+),\s*(\d+)\)");
                    var runesArr = new List<int>();
                    if (runeMatch.Success) { int r1,r2,r3; if(int.TryParse(runeMatch.Groups[1].Value,out r1))runesArr.Add(r1); if(int.TryParse(runeMatch.Groups[2].Value,out r2))runesArr.Add(r2); if(int.TryParse(runeMatch.Groups[3].Value,out r3))runesArr.Add(r3); }

                    var spellsMatch = Regex.Match(g, @"Rune\d*\([^)]*\),\s*\[([^\]]*)\]");
                    var spellsArr = new List<int>();
                    if (spellsMatch.Success) foreach (var rawSp in spellsMatch.Groups[1].Value.Split(',')) { int spVal; if (int.TryParse(rawSp.Trim(), out spVal)) spellsArr.Add(spVal); }

                    var statsMatch = Regex.Match(g, @"Stats\d*\(([^\[]+)");
                    int mLevel=1,mDmgTaken=0,mDmgDealt=0,critDamage=0,timeCCing=0,controlWards=0,wardsPlaced=0;
                    int mKills=0,mDeaths=0,mAssists=0,multiKill=0,killingSpree=0,laneCs=0,jungleCs=0,gold=0,heal=0;
                    string resultStr="UNKNOWN"; double opScore=0; int opScoreRank=0;
                    if (statsMatch.Success)
                    {
                        string[] sParts = statsMatch.Groups[1].Value.Split(',');
                        for (int sIdx=0;sIdx<sParts.Length;sIdx++) sParts[sIdx]=sParts[sIdx].Trim().Trim('"');
                        if(sParts.Length>0)int.TryParse(sParts[0],out mLevel);
                        if(sParts.Length>1)int.TryParse(sParts[1],out mDmgTaken);
                        if(sParts.Length>2)int.TryParse(sParts[2],out mDmgDealt);
                        if(sParts.Length>3)int.TryParse(sParts[3],out critDamage);
                        if(sParts.Length>4)int.TryParse(sParts[4],out timeCCing);
                        if(sParts.Length>5)int.TryParse(sParts[5],out controlWards);
                        if(sParts.Length>6)int.TryParse(sParts[6],out wardsPlaced);
                        if(sParts.Length>7)int.TryParse(sParts[7],out mKills);
                        if(sParts.Length>8)int.TryParse(sParts[8],out mDeaths);
                        if(sParts.Length>9)int.TryParse(sParts[9],out mAssists);
                        if(sParts.Length>10)int.TryParse(sParts[10],out multiKill);
                        if(sParts.Length>11)int.TryParse(sParts[11],out killingSpree);
                        if(sParts.Length>12)int.TryParse(sParts[12],out laneCs);
                        if(sParts.Length>15)int.TryParse(sParts[15],out jungleCs);
                        if(sParts.Length>16)int.TryParse(sParts[16],out gold);
                        if(sParts.Length>17)int.TryParse(sParts[17],out heal);
                        if(sParts.Length>18)resultStr=sParts[18];
                        if(sParts.Length>19)double.TryParse(sParts[19],System.Globalization.NumberStyles.Any,System.Globalization.CultureInfo.InvariantCulture,out opScore);
                        if(sParts.Length>20)int.TryParse(sParts[20],out opScoreRank);
                    }

                    var itemsArr = new List<int>();
                    foreach (var rawId in itemIdsStr.Split(',')) { int v; if(int.TryParse(rawId.Trim(),out v)) itemsArr.Add(v); }
                    var itemNamesArr = new List<string>();
                    foreach (var rawName in itemNamesStr.Split(',')) { string t=rawName.Trim().Trim('"'); if(!string.IsNullOrEmpty(t)) itemNamesArr.Add(t); }

                    var trinketMatch = Regex.Match(g, @"\),\s*(\d+)\s*\)\s*\]");
                    if (trinketMatch.Success)
                    {
                        int trinketId;
                        if (int.TryParse(trinketMatch.Groups[1].Value, out trinketId) && trinketId > 0 && itemsArr.Count <= 6)
                        {
                            itemsArr.Add(trinketId);
                            itemNamesArr.Add("Trinket #" + trinketId);
                        }
                    }

                    double mKda = mDeaths>0 ? Math.Round((double)(mKills+mAssists)/mDeaths,2) : Math.Round((double)(mKills+mAssists),2);
                    int totalCs = laneCs+jungleCs;
                    double csPerMin = duration>0 ? Math.Round((double)totalCs/(duration/60.0),1) : 0;
                    string multiKillStr = multiKill>=5?"Penta Kill":multiKill==4?"Quadra Kill":multiKill==3?"Triple Kill":multiKill==2?"Double Kill":"";
                    string durationStr = string.Format("{0}:{1:D2}",duration/60,duration%60);
                    string timeAgoStr="";
                    DateTime parsedDt;
                    if(DateTime.TryParse(mCreatedAt,null,System.Globalization.DateTimeStyles.RoundtripKind,out parsedDt))
                    {
                        TimeSpan ago=DateTime.UtcNow-parsedDt.ToUniversalTime();
                        if(ago.TotalMinutes<60) timeAgoStr=string.Format("{0}m ago",(int)ago.TotalMinutes);
                        else if(ago.TotalHours<24) timeAgoStr=string.Format("{0}h ago",(int)ago.TotalHours);
                        else timeAgoStr=string.Format("{0}d ago",(int)ago.TotalDays);
                    }
                    string queueLabel=gType=="SOLORANKED"?"Ranked Solo":gType=="FLEXRANKED"?"Ranked Flex":gType=="ARAM"?"ARAM":gType=="NORMAL"?"Normal":gType;

                    matchesList.Add(new Dictionary<string, object>
                    {
                        {"gameId",mGameId},{"createdAt",mCreatedAt},{"queue",queueLabel},
                        {"duration",durationStr},{"durationSec",duration},{"timeAgo",timeAgoStr},
                        {"championId",mChampId},{"championName",mChampName},{"championLevel",mLevel},{"team",mTeam},{"position",mPos},
                        {"kills",mKills},{"deaths",mDeaths},{"assists",mAssists},{"kda",mKda},
                        {"cs",totalCs},{"laneCs",laneCs},{"jungleCs",jungleCs},{"csPerMin",csPerMin},
                        {"gold",gold},{"damageDealt",mDmgDealt},{"damageTaken",mDmgTaken},{"heal",heal},
                        {"wardsPlaced",wardsPlaced},{"controlWards",controlWards},{"ccDuration",timeCCing},
                        {"multiKill",multiKillStr},{"killingSpree",killingSpree},{"critDamage",critDamage},
                        {"opScore",opScore},{"opScoreRank",opScoreRank},{"runes",runesArr},
                        {"spells",spellsArr},{"win",resultStr=="WIN"},{"items",itemsArr},{"itemNames",itemNamesArr}
                    });
                    mCount++;
                }

                return serializer.Serialize(new Dictionary<string, object>
                {
                    { "moreMatchesType", "opgg" },
                    { "matches", matchesList }
                });
            }
            catch (Exception ex)
            {
                return serializer.Serialize(new Dictionary<string, object> {
                    { "moreMatchesType", "opgg" },
                    { "error", "More matches error: " + ex.Message }
                });
            }
        }

        public static string FetchMasteryJson(string paramStr)
        {
            var serializer = new JavaScriptSerializer();
            try
            {
                string[] parts = paramStr.Split('|');
                if (parts.Length < 3)
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "masteryType", "championmastery" },
                        { "error", "Invalid arguments for mastery search" }
                    });
                }

                string gameName = parts[0].Trim();
                string tagLine = parts[1].Trim();
                string region = parts[2].Trim().ToUpperInvariant();

                string riotIdEscaped = Uri.EscapeDataString(gameName + "#" + tagLine);
                string url = "https://championmastery.gg/player?riotId=" + riotIdEscaped + "&region=" + region;

                HttpWebRequest request = (HttpWebRequest)WebRequest.Create(url);
                request.Method = "GET";
                request.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
                request.Timeout = 12000;
                request.Proxy = null;
                request.ServicePoint.Expect100Continue = false;

                string html = "";
                using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
                using (Stream stream = response.GetResponseStream())
                using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
                {
                    html = reader.ReadToEnd();
                }

                // One table row per champion: name, level, points, last played, progress to the next level.
                var regex = new Regex(@"<a class=""internalLink"" href=""/champion\?champion=(\d+)"">([^<]+)</a></td><td>(\d+)</td><td[^>]*data-value=""(\d+)""(.*?)</tr>", RegexOptions.IgnoreCase | RegexOptions.Singleline);
                var matches = regex.Matches(html);

                var champList = new List<Dictionary<string, object>>();
                foreach (Match m in matches)
                {
                    string cId = m.Groups[1].Value;
                    string cName = m.Groups[2].Value;
                    int cLevel = 0; int.TryParse(m.Groups[3].Value, out cLevel);
                    long cPoints = 0; long.TryParse(m.Groups[4].Value, out cPoints);

                    var entry = new Dictionary<string, object>
                    {
                        { "id", cId },
                        { "name", cName },
                        { "level", cLevel },
                        { "points", cPoints }
                    };
                    long last, since, need;
                    var played = Regex.Match(m.Groups[5].Value, @"data-format-time=""(\d+)""");
                    if (played.Success && long.TryParse(played.Groups[1].Value, out last)) entry["last"] = last;
                    var progress = Regex.Match(m.Groups[5].Value, @"title=""(\d+)/(\d+) Points");
                    if (progress.Success && long.TryParse(progress.Groups[1].Value, out since) && long.TryParse(progress.Groups[2].Value, out need))
                    {
                        entry["since"] = since;
                        entry["need"] = need;
                    }
                    champList.Add(entry);
                }

                var result = new Dictionary<string, object>
                {
                    { "masteryType", "championmastery" },
                    { "gameName", gameName },
                    { "tagLine", tagLine },
                    { "region", region },
                    { "champions", champList }
                };

                return serializer.Serialize(result);
            }
            catch (Exception ex)
            {
                return serializer.Serialize(new Dictionary<string, object> {
                    { "masteryType", "championmastery" },
                    { "error", "Could not fetch mastery data: " + ex.Message }
                });
            }
        }
    }
}

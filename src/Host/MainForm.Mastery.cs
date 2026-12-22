using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Web.Script.Serialization;

namespace LoLRandomizer
{
    // Every champion's mastery for the mastery page. Sources, first answer wins:
    // the open League client, Riot's API through the Worker, championmastery.gg.
    public partial class MainForm
    {
        // Riot's field names (client and API are the same) -> what the page reads.
        private static Dictionary<string, object> MasteryEntry(Dictionary<string, object> m)
        {
            long since = LcuLong(m, "championPointsSinceLastLevel"), until = LcuLong(m, "championPointsUntilNextLevel");
            var e = new Dictionary<string, object> {
                { "championId", LcuInt(m, "championId") }, { "championLevel", LcuInt(m, "championLevel") },
                { "championPoints", LcuLong(m, "championPoints") }
            };
            long last = LcuLong(m, "lastPlayTime");
            if (last > 0) e["last"] = last;
            // "Until" goes below zero when the points are there but the marks are not.
            if (since >= 0 && since + until > 0) { e["since"] = since; e["need"] = since + until; }
            int marksNeeded = LcuInt(m, "markRequiredForNextLevel");
            if (marksNeeded > 0) { e["marksNeeded"] = marksNeeded; e["marks"] = LcuInt(m, "tokensEarned"); }
            return e;
        }

        // request: { puuid, name, tag, region }
        private static string GetFullMasteryJson(string request)
        {
            var ser = NewBigSerializer();
            string name = "", tag = "", region = "", puuid = "";
            object champions = null;
            string error = "";
            try
            {
                var r = ser.Deserialize<Dictionary<string, object>>(request) ?? new Dictionary<string, object>();
                name = LcuStr(r, "name"); tag = LcuStr(r, "tag"); puuid = LcuStr(r, "puuid");
                region = LcuStr(r, "region").ToLowerInvariant();

                var s = GetLcuSession();
                if (s != null && s.Region == region)
                {
                    bool isMe = string.Equals(name, s.GameName, StringComparison.OrdinalIgnoreCase) && string.Equals(tag, s.TagLine, StringComparison.OrdinalIgnoreCase);
                    if (isMe)
                    {
                        var list = LcuMasteries(s, s.Puuid, true, int.MaxValue);
                        if (list.Count > 0) champions = list;
                    }
                }
                if (champions == null && _useProxy && !string.IsNullOrEmpty(_proxyUrl) && PuuidRe.IsMatch(puuid)) champions = ProxyFullMastery(ser, region, puuid);
                if (champions == null)
                {
                    var site = ser.Deserialize<Dictionary<string, object>>(FetchMasteryJson(name + "|" + tag + "|" + region));
                    var rows = site != null && site.ContainsKey("champions") ? site["champions"] as System.Collections.ArrayList : null;
                    if (rows != null && rows.Count > 0) champions = rows;
                    else error = "The mastery sources did not answer.";
                }
            }
            catch (Exception ex)
            {
                AppLog.Swallowed(ex);
                error = "The full list could not be loaded.";
            }
            return ser.Serialize(new Dictionary<string, object> {
                { "masteryType", "full" }, { "gameName", name }, { "tagLine", tag }, { "champions", champions ?? new List<object>() }, { "error", error }
            });
        }

        // null when the Worker failed, or is an older one that only knows the best ten.
        private static List<object> ProxyFullMastery(JavaScriptSerializer ser, string region, string puuid)
        {
            try
            {
                string url = _proxyUrl.TrimEnd('/') + "/api/mastery?region=" + Uri.EscapeDataString(region) + "&puuid=" + Uri.EscapeDataString(puuid);
                var req = (HttpWebRequest)WebRequest.Create(url);
                req.UserAgent = "LeagueOfCustoms/1.0";
                req.Timeout = 12000;
                req.Proxy = null;
                ProxyAuth.Apply(req, _proxyUrl);
                using (var resp = ProxyAuth.GetResponse(req, _proxyUrl))
                using (var reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    var d = ser.Deserialize<Dictionary<string, object>>(reader.ReadToEnd());
                    if (d == null || !d.ContainsKey("all") || !d.ContainsKey("masteries")) return null;
                    var rows = d["masteries"] as System.Collections.ArrayList;
                    if (rows == null || rows.Count == 0) return null;
                    return rows.OfType<Dictionary<string, object>>().Select(MasteryEntry).Cast<object>().ToList();
                }
            }
            catch (Exception ex) { AppLog.Swallowed(ex); return null; }
        }
    }
}

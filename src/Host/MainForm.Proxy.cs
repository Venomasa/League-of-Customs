// Cloudflare Worker proxy (Riot API) settings and requests.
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
        private static void LoadProxySettings()
        {
            try
            {
                string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                string userFile = Path.Combine(localAppData, "LeagueOfCustoms", "user_data.json");
                if (!File.Exists(userFile))
                {
                    string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                    userFile = Path.Combine(appData, "LeagueOfCustoms", "user_data.json");
                }
                if (File.Exists(userFile))
                {
                    string json = File.ReadAllText(userFile, Encoding.UTF8);
                    UpdateProxySettingsFromJson(json);
                }
                if (string.IsNullOrEmpty(_proxyUrl))
                {
                    _proxyUrl = DEFAULT_PROXY_URL;
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        private static void UpdateProxySettingsFromJson(string json)
        {
            try
            {
                if (string.IsNullOrEmpty(json)) return;
                var serializer = new JavaScriptSerializer();
                var dict = serializer.Deserialize<Dictionary<string, object>>(json);
                if (dict != null)
                {
                    if (dict.ContainsKey("proxyUrl") && dict["proxyUrl"] != null)
                    {
                        string pUrl = dict["proxyUrl"].ToString().Trim();
                        _proxyUrl = string.IsNullOrEmpty(pUrl) ? DEFAULT_PROXY_URL : pUrl;
                    }
                    if (dict.ContainsKey("useProxy") && dict["useProxy"] != null)
                    {
                        bool val;
                        if (bool.TryParse(dict["useProxy"].ToString(), out val))
                        {
                            _useProxy = val;
                        }
                    }
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        public static string TestProxyConnection(string workerUrl)
        {
            var serializer = new JavaScriptSerializer();
            try
            {
                if (string.IsNullOrEmpty(workerUrl))
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "testProxyResult", false },
                        { "error", "Worker URL cannot be empty." }
                    });
                }
                string cleanUrl = workerUrl.Trim().TrimEnd('/');
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(cleanUrl + "/api/health");
                req.Method = "GET";
                req.UserAgent = "LeagueOfCustoms/1.0";
                req.Timeout = 8000;
                req.Proxy = null;
                ProxyAuth.Apply(req, cleanUrl);

                using (HttpWebResponse resp = ProxyAuth.GetResponse(req, cleanUrl))
                using (Stream stream = resp.GetResponseStream())
                using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
                {
                    string respText = reader.ReadToEnd();
                    var dict = serializer.Deserialize<Dictionary<string, object>>(respText);
                    if (dict == null) dict = new Dictionary<string, object>();
                    dict["testProxyResult"] = true;
                    dict["installToken"] = ProxyAuth.HasToken(cleanUrl);
                    return serializer.Serialize(dict);
                }
            }
            catch (Exception ex)
            {
                return serializer.Serialize(new Dictionary<string, object> {
                    { "testProxyResult", false },
                    { "error", ex.Message }
                });
            }
        }

        public static string FetchProxyProfileJson(string paramStr)
        {
            if (string.IsNullOrEmpty(_proxyUrl)) return null;
            string[] parts = paramStr.Split('|');
            if (parts.Length < 3) return null;
            string gameName = parts[0].Trim();
            string tagLine = parts[1].Trim().TrimStart('#');
            string region = parts[2].Trim().ToLowerInvariant();

            string url = _proxyUrl.TrimEnd('/') + "/api/profile?region=" + Uri.EscapeDataString(region) +
                         "&name=" + Uri.EscapeDataString(gameName) +
                         "&tag=" + Uri.EscapeDataString(tagLine);

            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = "GET";
            req.UserAgent = "LeagueOfCustoms/1.0";
            req.Timeout = 15000;
            req.Proxy = null;
            ProxyAuth.Apply(req, _proxyUrl);

            using (HttpWebResponse resp = ProxyAuth.GetResponse(req, _proxyUrl))
            using (Stream stream = resp.GetResponseStream())
            using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
            {
                string json = reader.ReadToEnd();
                if (!string.IsNullOrEmpty(json) && (json.Contains("\"gameName\"") || json.Contains("\"puuid\"")))
                {
                    return json;
                }
            }
            return null;
        }

        public static string FetchProxyMasteryJson(string paramStr)
        {
            if (string.IsNullOrEmpty(_proxyUrl)) return null;
            string[] parts = paramStr.Split('|');
            if (parts.Length < 3) return null;
            string gameName = parts[0].Trim();
            string tagLine = parts[1].Trim().TrimStart('#');
            string region = parts[2].Trim().ToLowerInvariant();

            string url = _proxyUrl.TrimEnd('/') + "/api/profile?region=" + Uri.EscapeDataString(region) +
                         "&name=" + Uri.EscapeDataString(gameName) +
                         "&tag=" + Uri.EscapeDataString(tagLine);

            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = "GET";
            req.UserAgent = "LeagueOfCustoms/1.0";
            req.Timeout = 15000;
            req.Proxy = null;
            ProxyAuth.Apply(req, _proxyUrl);

            using (HttpWebResponse resp = ProxyAuth.GetResponse(req, _proxyUrl))
            using (Stream stream = resp.GetResponseStream())
            using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
            {
                string json = reader.ReadToEnd();
                var serializer = new JavaScriptSerializer();
                var dict = serializer.Deserialize<Dictionary<string, object>>(json);
                if (dict != null && dict.ContainsKey("masteries"))
                {
                    var resDict = new Dictionary<string, object>
                    {
                        { "masteryType", "championmastery" },
                        { "gameName", gameName },
                        { "tagLine", tagLine },
                        { "region", region },
                        { "mastery", dict["masteries"] }
                    };
                    return serializer.Serialize(resDict);
                }
            }
            return null;
        }

        public static string FetchProxyGameDetailJson(string paramStr)
        {
            if (string.IsNullOrEmpty(_proxyUrl)) return null;
            string[] parts = paramStr.Split('|');
            if (parts.Length < 5) return null;
            string gameId = parts[0].Trim();
            string region = parts[4].Trim().ToLowerInvariant();

            string url = _proxyUrl.TrimEnd('/') + "/api/match-detail?region=" + Uri.EscapeDataString(region) +
                         "&matchId=" + Uri.EscapeDataString(gameId);

            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = "GET";
            req.UserAgent = "LeagueOfCustoms/1.0";
            req.Timeout = 15000;
            req.Proxy = null;
            ProxyAuth.Apply(req, _proxyUrl);

            using (HttpWebResponse resp = ProxyAuth.GetResponse(req, _proxyUrl))
            using (Stream stream = resp.GetResponseStream())
            using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
            {
                string json = reader.ReadToEnd();
                if (!string.IsNullOrEmpty(json) && (json.Contains("\"match\"") || json.Contains("\"teams\"") || json.Contains("\"gameDetailType\"")))
                {
                    return json;
                }
            }
            return null;
        }

        public static string FetchProxyMoreMatchesJson(string paramStr)
        {
            if (string.IsNullOrEmpty(_proxyUrl)) return null;
            string[] parts = paramStr.Split('|');
            if (parts.Length < 3) return null;
            string region = parts[2].Trim().ToLowerInvariant();
            string puuid = parts.Length > 4 ? parts[4].Trim() : "";
            int offset = 0;
            if (parts.Length > 5) int.TryParse(parts[5].Trim(), out offset);

            if (string.IsNullOrEmpty(puuid)) return null;

            string url = _proxyUrl.TrimEnd('/') + "/api/matches?puuid=" + Uri.EscapeDataString(puuid) +
                         "&region=" + Uri.EscapeDataString(region) +
                         "&start=" + offset +
                         "&count=20";

            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = "GET";
            req.UserAgent = "LeagueOfCustoms/1.0";
            req.Timeout = 15000;
            req.Proxy = null;
            ProxyAuth.Apply(req, _proxyUrl);

            using (HttpWebResponse resp = ProxyAuth.GetResponse(req, _proxyUrl))
            using (Stream stream = resp.GetResponseStream())
            using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
            {
                string json = reader.ReadToEnd();
                if (!string.IsNullOrEmpty(json) && json.Contains("\"matches\""))
                {
                    return json;
                }
            }
            return null;
        }

        public static string FetchProxyLobbyRanks(string jsonPayload)
        {
            var serializer = new JavaScriptSerializer();
            if (string.IsNullOrEmpty(_proxyUrl))
            {
                return serializer.Serialize(new Dictionary<string, object> {
                    { "lobbyRanksType", "lobby-ranks-result" },
                    { "players", new List<object>() }
                });
            }

            try
            {
                string url = _proxyUrl.TrimEnd('/') + "/api/lobby-ranks";
                byte[] bodyBytes = Encoding.UTF8.GetBytes(jsonPayload);

                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = "POST";
                req.ContentType = "application/json; charset=utf-8";
                req.UserAgent = "LeagueOfCustoms/1.0";
                req.Timeout = 15000;
                req.Proxy = null;
                req.ContentLength = bodyBytes.Length;
                ProxyAuth.Apply(req, _proxyUrl);

                using (Stream s = req.GetRequestStream())
                {
                    s.Write(bodyBytes, 0, bodyBytes.Length);
                }

                using (HttpWebResponse resp = ProxyAuth.GetResponse(req, _proxyUrl))
                using (Stream stream = resp.GetResponseStream())
                using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
                {
                    string respJson = reader.ReadToEnd();
                    var dict = serializer.Deserialize<Dictionary<string, object>>(respJson);
                    if (dict != null)
                    {
                        dict["lobbyRanksType"] = "lobby-ranks-result";
                        return serializer.Serialize(dict);
                    }
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

            return serializer.Serialize(new Dictionary<string, object> {
                { "lobbyRanksType", "lobby-ranks-result" },
                { "players", new List<object>() }
            });
        }
    }
}

// Wiki data downloads (Data Dragon / Community Dragon).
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
        #region Hextech Wiki Backend Helpers

        private static string DownloadHttpString(string url, int timeoutMs)
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = "GET";
            req.UserAgent = "LeagueOfCustoms/0.8";
            req.Timeout = timeoutMs;
            req.ReadWriteTimeout = StalledAfterMs;
            req.Proxy = null;
            using (var resp = (HttpWebResponse)req.GetResponse())
            using (var stream = resp.GetResponseStream())
            using (var sr = new StreamReader(stream, Encoding.UTF8))
            {
                return sr.ReadToEnd();
            }
        }

        private static string FetchWikiChampionsJson(string patchVer)
        {
            try
            {
                if (string.IsNullOrEmpty(patchVer)) patchVer = string.IsNullOrEmpty(_latestVerifiedLeaguePatch) ? "16.20.1" : _latestVerifiedLeaguePatch;
                string cacheFile = Path.Combine(GetWikiCacheDir(), "champions_" + patchVer + ".json");
                if (File.Exists(cacheFile))
                {
                    var fi = new FileInfo(cacheFile);
                    if (fi.Length > 20) return File.ReadAllText(cacheFile, Encoding.UTF8);
                    try { File.Delete(cacheFile); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                }
                string url = "https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/data/en_US/champion.json";
                string content = DownloadHttpString(url, 7000);
                if (!string.IsNullOrEmpty(content) && content.StartsWith("{"))
                {
                    try { File.WriteAllText(cacheFile, content, Utf8NoBom); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                    return content;
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            return "{}";
        }

        private static string FetchWikiChampionDetailJson(string champId, string patchVer)
        {
            try
            {
                if (string.IsNullOrEmpty(patchVer)) patchVer = string.IsNullOrEmpty(_latestVerifiedLeaguePatch) ? "16.20.1" : _latestVerifiedLeaguePatch;
                string cacheFile = Path.Combine(GetWikiCacheDir(), "champ_" + champId + "_" + patchVer + ".json");
                if (File.Exists(cacheFile))
                {
                    var fi = new FileInfo(cacheFile);
                    if (fi.Length > 20) return File.ReadAllText(cacheFile, Encoding.UTF8);
                    try { File.Delete(cacheFile); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                }
                string url = "https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/data/en_US/champion/" + champId + ".json";
                string content = DownloadHttpString(url, 7000);
                if (!string.IsNullOrEmpty(content) && content.StartsWith("{"))
                {
                    try { File.WriteAllText(cacheFile, content, Utf8NoBom); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                    return content;
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            return "{}";
        }

        private static string FetchWikiItemsJson(string patchVer)
        {
            try
            {
                if (string.IsNullOrEmpty(patchVer)) patchVer = string.IsNullOrEmpty(_latestVerifiedLeaguePatch) ? "16.20.1" : _latestVerifiedLeaguePatch;
                string cacheFile = Path.Combine(GetWikiCacheDir(), "items_" + patchVer + ".json");
                if (File.Exists(cacheFile))
                {
                    var fi = new FileInfo(cacheFile);
                    if (fi.Length > 20) return File.ReadAllText(cacheFile, Encoding.UTF8);
                    try { File.Delete(cacheFile); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                }
                string url = "https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/data/en_US/item.json";
                string content = DownloadHttpString(url, 7000);
                if (!string.IsNullOrEmpty(content) && content.StartsWith("{"))
                {
                    try { File.WriteAllText(cacheFile, content, Utf8NoBom); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                    return content;
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            return "{}";
        }

        private static string FetchWikiRunesJson(string patchVer)
        {
            try
            {
                if (string.IsNullOrEmpty(patchVer)) patchVer = string.IsNullOrEmpty(_latestVerifiedLeaguePatch) ? "16.20.1" : _latestVerifiedLeaguePatch;
                string cacheFile = Path.Combine(GetWikiCacheDir(), "runes_" + patchVer + ".json");
                if (File.Exists(cacheFile))
                {
                    var fi = new FileInfo(cacheFile);
                    if (fi.Length > 20) return File.ReadAllText(cacheFile, Encoding.UTF8);
                    try { File.Delete(cacheFile); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                }
                string url = "https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/data/en_US/runesReforged.json";
                string content = DownloadHttpString(url, 7000);
                if (!string.IsNullOrEmpty(content) && (content.StartsWith("[") || content.StartsWith("{")))
                {
                    try { File.WriteAllText(cacheFile, content, Utf8NoBom); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                    return content;
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            return "[]";
        }

        #endregion
    }
}

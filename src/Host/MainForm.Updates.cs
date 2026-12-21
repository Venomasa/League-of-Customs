// App updater checks and patch notes.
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
        private static string VerifyDownloadedInstaller(string path, long expectedSize, string digest)
        {
            try
            {
                FileInfo fi = new FileInfo(path);
                if (!fi.Exists) return "Update file is missing after download.";
                if (expectedSize > 0 && fi.Length != expectedSize) return "Update download is incomplete (size mismatch). Please try again.";
                if (!string.IsNullOrEmpty(digest) && digest.StartsWith("sha256:", StringComparison.OrdinalIgnoreCase))
                {
                    string expected = digest.Substring(7).Trim().ToLowerInvariant();
                    string actual;
                    using (var sha = System.Security.Cryptography.SHA256.Create())
                    using (var fs = File.OpenRead(path))
                    {
                        actual = BitConverter.ToString(sha.ComputeHash(fs)).Replace("-", "").ToLowerInvariant();
                    }
                    if (actual != expected) return "Update file failed its integrity check (SHA-256 mismatch) and was deleted.";
                }
                return null;
            }
            catch (Exception ex)
            {
                return "Could not verify update file: " + ex.Message;
            }
        }

        private static bool IsNewerVersion(string latestTag, string currentVersion)
        {
            if (string.IsNullOrEmpty(latestTag)) return false;
            string cleanLatest = latestTag.TrimStart('v', 'V').Trim();
            string cleanCurrent = currentVersion.TrimStart('v', 'V').Trim();

            string[] latestParts = cleanLatest.Split('.');
            string[] currentParts = cleanCurrent.Split('.');

            int maxLen = Math.Max(latestParts.Length, currentParts.Length);
            for (int i = 0; i < maxLen; i++)
            {
                int lVal = 0, cVal = 0;
                if (i < latestParts.Length) int.TryParse(latestParts[i], out lVal);
                if (i < currentParts.Length) int.TryParse(currentParts[i], out cVal);

                if (lVal > cVal) return true;
                if (lVal < cVal) return false;
            }
            return false;
        }

        public static string FetchPatchNotesListJson(bool force = false)
        {
            var serializer = new JavaScriptSerializer();
            serializer.MaxJsonLength = 20971520;
            string cacheDir = GetPatchesCacheDir();
            string cacheFile = Path.Combine(cacheDir, "patch_list.json");

            // Instant cache return if file is younger than 4 hours and not forced
            if (!force && File.Exists(cacheFile))
            {
                try
                {
                    var fileInfo = new FileInfo(cacheFile);
                    if (fileInfo.Length > 0 && (DateTime.UtcNow - fileInfo.LastWriteTimeUtc).TotalHours < 4)
                    {
                        return File.ReadAllText(cacheFile, Encoding.UTF8);
                    }
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            }

            try
            {
                HttpWebRequest request = (HttpWebRequest)WebRequest.Create("https://www.leagueoflegends.com/en-us/news/game-updates/");
                request.Method = "GET";
                request.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
                request.Timeout = 8000;
                request.Proxy = null;
                request.ServicePoint.Expect100Continue = false;

                string html = null;
                using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
                using (Stream stream = response.GetResponseStream())
                using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
                {
                    html = reader.ReadToEnd();
                }

                if (!string.IsNullOrEmpty(html))
                {
                    Match nextDataMatch = Regex.Match(html, @"<script id=""__NEXT_DATA__""[^>]*>(.*?)</script>", RegexOptions.Singleline);
                    if (nextDataMatch.Success)
                    {
                        var nextJson = serializer.Deserialize<Dictionary<string, object>>(nextDataMatch.Groups[1].Value);
                        if (nextJson != null && nextJson.ContainsKey("props"))
                        {
                            var props = nextJson["props"] as Dictionary<string, object>;
                            var pageProps = props != null && props.ContainsKey("pageProps") ? props["pageProps"] as Dictionary<string, object> : null;
                            var page = pageProps != null && pageProps.ContainsKey("page") ? pageProps["page"] as Dictionary<string, object> : null;
                            var blades = page != null && page.ContainsKey("blades") ? page["blades"] as System.Collections.ArrayList : null;

                            if (blades != null)
                            {
                                var patchList = new List<Dictionary<string, object>>();
                                foreach (var bObj in blades)
                                {
                                    var blade = bObj as Dictionary<string, object>;
                                    if (blade != null && blade.ContainsKey("items") && blade["items"] is System.Collections.ArrayList)
                                    {
                                        var items = blade["items"] as System.Collections.ArrayList;
                                        foreach (var itm in items)
                                        {
                                            var item = itm as Dictionary<string, object>;
                                            if (item == null) continue;
                                            string title = item.ContainsKey("title") && item["title"] != null ? item["title"].ToString() : "";
                                            string titleLower = title.ToLowerInvariant();
                                            if (titleLower.Contains("patch") && titleLower.Contains("notes") && !titleLower.Contains("tft"))
                                            {
                                                string date = item.ContainsKey("publishedAt") && item["publishedAt"] != null ? item["publishedAt"].ToString() : "";
                                                string descText = "";
                                                if (item.ContainsKey("description") && item["description"] != null)
                                                {
                                                    if (item["description"] is string) descText = item["description"].ToString();
                                                    else if (item["description"] is Dictionary<string, object>)
                                                    {
                                                        var dDict = item["description"] as Dictionary<string, object>;
                                                        if (dDict.ContainsKey("body")) descText = dDict["body"].ToString();
                                                        else if (dDict.ContainsKey("text")) descText = dDict["text"].ToString();
                                                    }
                                                }

                                                string imgUrl = "";
                                                if (item.ContainsKey("media") && item["media"] is Dictionary<string, object>)
                                                {
                                                    var m = item["media"] as Dictionary<string, object>;
                                                    if (m.ContainsKey("url") && m["url"] != null) imgUrl = m["url"].ToString();
                                                }
                                                if (string.IsNullOrEmpty(imgUrl) && item.ContainsKey("imageMedia") && item["imageMedia"] is Dictionary<string, object>)
                                                {
                                                    var m = item["imageMedia"] as Dictionary<string, object>;
                                                    if (m.ContainsKey("url") && m["url"] != null) imgUrl = m["url"].ToString();
                                                }

                                                if (!string.IsNullOrEmpty(imgUrl) && imgUrl.Contains("cmsassets.rgpub.io/sanity/images/"))
                                                {
                                                    string cleanImg = imgUrl.Split('?')[0];
                                                    imgUrl = cleanImg + "?w=120&h=86&fit=crop&fm=webp&q=70";
                                                }

                                                string articleUrl = "";
                                                if (item.ContainsKey("action") && item["action"] is Dictionary<string, object>)
                                                {
                                                    var act = item["action"] as Dictionary<string, object>;
                                                    if (act.ContainsKey("payload") && act["payload"] is Dictionary<string, object>)
                                                    {
                                                        var pld = act["payload"] as Dictionary<string, object>;
                                                        if (pld.ContainsKey("url") && pld["url"] != null) articleUrl = pld["url"].ToString();
                                                    }
                                                }

                                                string patchNum = "";
                                                Match pMatch = Regex.Match(title, @"patch\s+([0-9\.]+)", RegexOptions.IgnoreCase);
                                                if (pMatch.Success) patchNum = pMatch.Groups[1].Value;

                                                patchList.Add(new Dictionary<string, object>
                                                {
                                                    { "title", title },
                                                    { "patch", patchNum },
                                                    { "date", date },
                                                    { "desc", descText },
                                                    { "image", imgUrl },
                                                    { "url", articleUrl }
                                                });
                                            }
                                        }
                                        break;
                                    }
                                }

                                if (patchList.Count > 0)
                                {
                                    var res = new Dictionary<string, object>
                                    {
                                        { "patchNotesType", "patch-list" },
                                        { "success", true },
                                        { "patches", patchList }
                                    };
                                    string jsonOut = serializer.Serialize(res);
                                    try { File.WriteAllText(cacheFile, jsonOut, Utf8NoBom); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                                    return jsonOut;
                                }
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                if (File.Exists(cacheFile))
                {
                    try { return File.ReadAllText(cacheFile, Encoding.UTF8); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                }
                return serializer.Serialize(new Dictionary<string, object>
                {
                    { "patchNotesType", "patch-list" },
                    { "success", false },
                    { "error", "Failed to fetch patch list: " + ex.Message }
                });
            }

            if (File.Exists(cacheFile))
            {
                try { return File.ReadAllText(cacheFile, Encoding.UTF8); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            }

            return serializer.Serialize(new Dictionary<string, object>
            {
                { "patchNotesType", "patch-list" },
                { "success", false },
                { "error", "No patch notes found." }
            });
        }

        public static string FetchPatchDetailJson(string articleUrl)
        {
            var serializer = new JavaScriptSerializer();
            serializer.MaxJsonLength = 20971520;
            string cacheDir = GetPatchesCacheDir();

            string safeId = Regex.Replace(articleUrl, @"[^a-zA-Z0-9_\-]", "_");
            string cacheFile = Path.Combine(cacheDir, safeId + ".json");

            if (File.Exists(cacheFile))
            {
                try { return File.ReadAllText(cacheFile, Encoding.UTF8); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            }

            try
            {
                string fullUrl = articleUrl;
                if (!fullUrl.StartsWith("http", StringComparison.OrdinalIgnoreCase))
                {
                    fullUrl = "https://www.leagueoflegends.com" + (articleUrl.StartsWith("/") ? "" : "/") + articleUrl;
                }

                HttpWebRequest request = (HttpWebRequest)WebRequest.Create(fullUrl);
                request.Method = "GET";
                request.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
                request.Timeout = 12000;
                request.Proxy = null;
                request.ServicePoint.Expect100Continue = false;

                string html = null;
                using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
                using (Stream stream = response.GetResponseStream())
                using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
                {
                    html = reader.ReadToEnd();
                }

                if (!string.IsNullOrEmpty(html))
                {
                    Match nextDataMatch = Regex.Match(html, @"<script id=""__NEXT_DATA__""[^>]*>(.*?)</script>", RegexOptions.Singleline);
                    if (nextDataMatch.Success)
                    {
                        var nextJson = serializer.Deserialize<Dictionary<string, object>>(nextDataMatch.Groups[1].Value);
                        if (nextJson != null && nextJson.ContainsKey("props"))
                        {
                            var props = nextJson["props"] as Dictionary<string, object>;
                            var pageProps = props != null && props.ContainsKey("pageProps") ? props["pageProps"] as Dictionary<string, object> : null;
                            var page = pageProps != null && pageProps.ContainsKey("page") ? pageProps["page"] as Dictionary<string, object> : null;
                            string pageTitle = page != null && page.ContainsKey("title") && page["title"] != null ? page["title"].ToString() : "";
                            var blades = page != null && page.ContainsKey("blades") ? page["blades"] as System.Collections.ArrayList : null;

                            string bodyHtml = "";
                            string heroImg = "";
                            if (blades != null)
                            {
                                foreach (var bObj in blades)
                                {
                                    var blade = bObj as Dictionary<string, object>;
                                    if (blade == null) continue;
                                    string bType = blade.ContainsKey("type") && blade["type"] != null ? blade["type"].ToString() : "";
                                    if (bType == "patchNotesRichText" && blade.ContainsKey("richText") && blade["richText"] is Dictionary<string, object>)
                                    {
                                        var rt = blade["richText"] as Dictionary<string, object>;
                                        if (rt.ContainsKey("body") && rt["body"] != null)
                                        {
                                            bodyHtml = rt["body"].ToString();
                                        }
                                    }
                                    else if (bType == "articleMasthead" && blade.ContainsKey("media") && blade["media"] is Dictionary<string, object>)
                                    {
                                        var m = blade["media"] as Dictionary<string, object>;
                                        if (m.ContainsKey("url") && m["url"] != null) heroImg = m["url"].ToString();
                                    }
                                }
                            }

                            if (!string.IsNullOrEmpty(bodyHtml))
                            {
                                var res = new Dictionary<string, object>
                                {
                                    { "patchNotesType", "patch-detail" },
                                    { "success", true },
                                    { "url", articleUrl },
                                    { "fullUrl", fullUrl },
                                    { "title", pageTitle },
                                    { "heroImage", heroImg },
                                    { "bodyHtml", bodyHtml }
                                };
                                string jsonOut = serializer.Serialize(res);
                                try { File.WriteAllText(cacheFile, jsonOut, Encoding.UTF8); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                                return jsonOut;
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                return serializer.Serialize(new Dictionary<string, object>
                {
                    { "patchNotesType", "patch-detail" },
                    { "success", false },
                    { "url", articleUrl },
                    { "error", "Failed to load patch detail: " + ex.Message }
                });
            }

            return serializer.Serialize(new Dictionary<string, object>
            {
                { "patchNotesType", "patch-detail" },
                { "success", false },
                { "url", articleUrl },
                { "error", "Patch notes content not found." }
            });
        }
    }
}

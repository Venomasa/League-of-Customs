// Cache folders, image cache and the offline wiki downloader.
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
                #region Cache & Storage Architecture (v0.7.1)

        public class CacheSettings
        {
            public bool cacheWiki = true;
            public bool cachePatches = true;
            public bool cacheProfiles = true;
            public bool cacheImages = true;
            public bool persistentOffline = true;
            public string customCacheDir = "";
        }

        private static CacheSettings _cacheSettings = new CacheSettings();
        private static bool _cacheSettingsLoaded = false;
        private static volatile bool _isDownloadingOfflineWiki = false;
        private static volatile bool _cancelOfflineWiki = false;
        private static Dictionary<int, string> _champIdToName = null;

        public static void EnsureCacheSettingsLoaded()
        {
            if (_cacheSettingsLoaded) return;
            lock (_cacheRootLock)
            {
                if (_cacheSettingsLoaded) return;
                LoadCacheSettings();
                _cacheSettingsLoaded = true; // only now: another thread must not read the defaults
            }
        }

        private static readonly object _cacheRootLock = new object();
        private static string _defaultCacheRoot;

        private static void LoadCacheSettings()
        {
            try
            {
                string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                string confFile = Path.Combine(localAppData, "LeagueOfCustoms", "cache_config.json");
                if (File.Exists(confFile))
                {
                    string json = File.ReadAllText(confFile, Encoding.UTF8);
                    var ser = new JavaScriptSerializer();
                    var d = ser.Deserialize<Dictionary<string, object>>(json);
                    if (d != null)
                    {
                        if (d.ContainsKey("cacheWiki")) _cacheSettings.cacheWiki = Convert.ToBoolean(d["cacheWiki"]);
                        if (d.ContainsKey("cachePatches")) _cacheSettings.cachePatches = Convert.ToBoolean(d["cachePatches"]);
                        if (d.ContainsKey("cacheProfiles")) _cacheSettings.cacheProfiles = Convert.ToBoolean(d["cacheProfiles"]);
                        if (d.ContainsKey("cacheImages")) _cacheSettings.cacheImages = Convert.ToBoolean(d["cacheImages"]);
                        if (d.ContainsKey("persistentOffline")) _cacheSettings.persistentOffline = Convert.ToBoolean(d["persistentOffline"]);
                        if (d.ContainsKey("customCacheDir") && d["customCacheDir"] != null) _cacheSettings.customCacheDir = d["customCacheDir"].ToString();
                    }
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        public static void SaveCacheSettings()
        {
            try
            {
                string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                string dir = Path.Combine(localAppData, "LeagueOfCustoms");
                if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
                string confFile = Path.Combine(dir, "cache_config.json");
                var ser = new JavaScriptSerializer();
                File.WriteAllText(confFile, ser.Serialize(_cacheSettings), Encoding.UTF8);
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        public static string GetCacheRootDir()
        {
            EnsureCacheSettingsLoaded();
            if (!string.IsNullOrEmpty(_cacheSettings.customCacheDir))
            {
                try
                {
                    if (!Directory.Exists(_cacheSettings.customCacheDir))
                        Directory.CreateDirectory(_cacheSettings.customCacheDir);
                    return _cacheSettings.customCacheDir;
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            }

            // Tested once. Two threads testing at the same time blocked each other's file, and one of
            // them then used the fallback folder: saved games were split over two places.
            lock (_cacheRootLock)
            {
                if (_defaultCacheRoot == null) _defaultCacheRoot = FindDefaultCacheRoot();
                if (!Directory.Exists(_defaultCacheRoot)) Directory.CreateDirectory(_defaultCacheRoot);
                return _defaultCacheRoot;
            }
        }

        private static string FindDefaultCacheRoot()
        {
            string appDir = AppDomain.CurrentDomain.BaseDirectory;
            string defaultPath = Path.Combine(appDir, "cache");
            try
            {
                if (!Directory.Exists(defaultPath)) Directory.CreateDirectory(defaultPath);
                string testFile = Path.Combine(defaultPath, ".write_test");
                File.WriteAllText(testFile, "ok");
                File.Delete(testFile);
                return defaultPath;
            }
            catch
            {
                string fallback = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LeagueOfCustoms", "cache");
                if (!Directory.Exists(fallback)) Directory.CreateDirectory(fallback);
                return fallback;
            }
        }

        public static string GetWikiCacheDir()
        {
            string dir = Path.Combine(GetCacheRootDir(), "wiki");
            if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
            return dir;
        }

        public static string GetPatchesCacheDir()
        {
            string dir = Path.Combine(GetCacheRootDir(), "patches");
            if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
            return dir;
        }

        public static string GetProfilesCacheDir()
        {
            string dir = Path.Combine(GetCacheRootDir(), "profiles");
            if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
            return dir;
        }

        public static string GetImagesCacheDir()
        {
            string dir = Path.Combine(GetCacheRootDir(), "images");
            if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
            return dir;
        }

        private static string GetLocalImageCachePath(string uri)
        {
            string imgDir = GetImagesCacheDir();
            Uri u = new Uri(uri);
            string cleanHost = u.Host.Replace('.', '_');
            string path = u.AbsolutePath.TrimStart('/');
            // Riot's CMS sends any size of the same path (?w=800...): one file per size, or the small
            // copy would be shown in place of the full image.
            if (u.Host == "cmsassets.rgpub.io") path = SizedImagePath(path, u.Query);
            string combined = Path.GetFullPath(Path.Combine(imgDir, cleanHost, path.Replace('/', Path.DirectorySeparatorChar)));
            // Never read or write outside the image cache folder.
            string root = Path.GetFullPath(imgDir).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            if (!combined.StartsWith(root, StringComparison.OrdinalIgnoreCase)) return null;
            return combined;
        }

        // "a/b.jpg" + "?w=800&fm=webp" -> "a/b~w_800_fm_webp.webp"; no query -> "a/b~full.jpg"
        private static string SizedImagePath(string path, string query)
        {
            string ext = Path.GetExtension(path);
            Match format = Regex.Match(query, @"[?&]fm=(\w+)");
            string size = Regex.Replace(query.TrimStart('?'), @"[^\w]+", "_");
            if (size.Length > 80) size = size.Substring(0, 80);
            return path.Substring(0, path.Length - ext.Length) + "~" + (size == "" ? "full" : size) + (format.Success ? "." + format.Groups[1].Value : ext);
        }

        private static void CacheImageLocally(string uri, string localFile)
        {
            if (File.Exists(localFile) && new FileInfo(localFile).Length > 0) return;
            try
            {
                string dir = Path.GetDirectoryName(localFile);
                if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
                using (var wc = new WebClient())
                {
                    wc.Headers.Add("User-Agent", "LeagueOfCustoms/0.8");
                    wc.Proxy = null;
                    string tempFile = localFile + ".tmp";
                    wc.DownloadFile(new Uri(uri), tempFile);
                    if (File.Exists(tempFile))
                    {
                        if (File.Exists(localFile)) File.Delete(localFile);
                        File.Move(tempFile, localFile);
                    }
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        // A page with a hundred new icons must not take the thread pool: everything else the page asks for
        // waited until they were all saved. A few threads of their own work through the list, newest first.
        private const int ImageSavers = 4, TrimAfter = 500;
        private static readonly LinkedList<KeyValuePair<string, string>> _imagesToSave = new LinkedList<KeyValuePair<string, string>>();
        private static readonly HashSet<string> _imagesQueued = new HashSet<string>();
        private static int _imageSaversRunning, _imagesSaved;

        private static void SaveImageLater(string uri, string localFile)
        {
            lock (_imagesToSave)
            {
                if (!_imagesQueued.Add(localFile)) return;
                _imagesToSave.AddFirst(new KeyValuePair<string, string>(uri, localFile));
                if (_imageSaversRunning >= ImageSavers) return;
                _imageSaversRunning++;
            }
            new Thread(SaveImages) { IsBackground = true, Name = "image cache" }.Start();
        }

        private static void SaveImages()
        {
            while (true)
            {
                KeyValuePair<string, string> next;
                lock (_imagesToSave)
                {
                    if (_imagesToSave.Count == 0) { _imageSaversRunning--; return; }
                    next = _imagesToSave.First.Value;
                    _imagesToSave.RemoveFirst();
                }
                try { CacheImageLocally(next.Key, next.Value); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                lock (_imagesToSave) _imagesQueued.Remove(next.Value);
                if (Interlocked.Increment(ref _imagesSaved) % TrimAfter == 0) TrimImageCache(); // the app may run for days
            }
        }

        private void OnWebResourceRequested(object sender, CoreWebView2WebResourceRequestedEventArgs e)
        {
            try
            {
                EnsureCacheSettingsLoaded();
                if (!_cacheSettings.cacheImages) return;
                string uri = e.Request.Uri;
                if (string.IsNullOrEmpty(uri)) return;

                string localFile = GetLocalImageCachePath(uri);
                if (localFile == null) return;
                if (File.Exists(localFile))
                {
                    var fi = new FileInfo(localFile);
                    if (fi.Length > 0)
                    {
                        // Read the file off the UI thread; build the response back on it.
                        var deferral = e.GetDeferral();
                        var args = e;
                        ThreadPool.QueueUserWorkItem(delegate
                        {
                            byte[] data = null;
                            try { data = File.ReadAllBytes(localFile); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                            try
                            {
                                this.BeginInvoke((Action)delegate
                                {
                                    try
                                    {
                                        if (data != null && data.Length > 0 && _webView != null && _webView.CoreWebView2 != null)
                                        {
                                            string ext = Path.GetExtension(localFile).ToLowerInvariant();
                                            string mime = "image/png";
                                            if (ext == ".jpg" || ext == ".jpeg") mime = "image/jpeg";
                                            else if (ext == ".webp") mime = "image/webp";
                                            else if (ext == ".svg") mime = "image/svg+xml";
                                            else if (ext == ".gif") mime = "image/gif";
                                            args.Response = _webView.CoreWebView2.Environment.CreateWebResourceResponse(
                                                new MemoryStream(data), 200, "OK",
                                                "Content-Type: " + mime + "\r\nAccess-Control-Allow-Origin: *\r\nCache-Control: public, max-age=31536000");
                                        }
                                    }
                                    catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                                    finally { deferral.Complete(); }
                                });
                            }
                            catch { try { deferral.Complete(); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); } }
                        });
                        return;
                    }
                }

                // If not cached, queue background download so next time it's instant & offline
                SaveImageLater(uri, localFile);
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        // The image cache only grows as you browse (1,400+ files after a few sessions).
        // Keep it under a cap by deleting the oldest downloads first; runs once per launch.
        private const long ImageCacheMaxBytes = 300L * 1024 * 1024;

        private static void TrimImageCache()
        {
            try
            {
                string dir = GetImagesCacheDir();
                if (!Directory.Exists(dir)) return;
                var files = new DirectoryInfo(dir).GetFiles("*", SearchOption.AllDirectories);
                long total = 0;
                foreach (var f in files) total += f.Length;
                if (total <= ImageCacheMaxBytes) return;
                Array.Sort(files, delegate (FileInfo a, FileInfo b) { return a.LastWriteTimeUtc.CompareTo(b.LastWriteTimeUtc); });
                long target = ImageCacheMaxBytes * 8 / 10;
                foreach (var f in files)
                {
                    if (total <= target) break;
                    try { long len = f.Length; f.Delete(); total -= len; } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        private static void GetDirStats(string path, out long totalBytes, out int fileCount)
        {
            totalBytes = 0;
            fileCount = 0;
            if (!Directory.Exists(path)) return;
            try
            {
                DirectoryInfo di = new DirectoryInfo(path);
                foreach (var fi in di.GetFiles("*", SearchOption.AllDirectories))
                {
                    totalBytes += fi.Length;
                    fileCount++;
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        private static void PurgeDirectory(string path)
        {
            if (!Directory.Exists(path)) return;
            try
            {
                foreach (var f in Directory.GetFiles(path))
                {
                    try { File.Delete(f); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                }
                foreach (var d in Directory.GetDirectories(path))
                {
                    try { Directory.Delete(d, true); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        private void SendWikiDownloadProgress(string statusText, int current, int total, int percent, string patch)
        {
            try
            {
                var d = new Dictionary<string, object>
                {
                    { "cacheType", "wiki-download-progress" },
                    { "status", statusText },
                    { "current", current },
                    { "total", total },
                    { "percent", percent },
                    { "patch", patch }
                };
                var ser = new JavaScriptSerializer();
                string json = ser.Serialize(d);
                PostToWeb(json);
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        private void RunOfflineWikiDownloader()
        {
            if (_isDownloadingOfflineWiki) return;
            _isDownloadingOfflineWiki = true;
            _cancelOfflineWiki = false;

            ThreadPool.QueueUserWorkItem(delegate
            {
                var ser = new JavaScriptSerializer();
                ser.MaxJsonLength = 20971520;
                try
                {
                    string patchVer = "16.18.1";
                    try
                    {
                        string versionsText = DownloadHttpString("https://ddragon.leagueoflegends.com/api/versions.json", 7000);
                        if (!string.IsNullOrEmpty(versionsText) && versionsText.StartsWith("["))
                        {
                            var vArr = ser.Deserialize<object[]>(versionsText);
                            if (vArr != null && vArr.Length > 0) patchVer = vArr[0].ToString();
                        }
                    }
                    catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

                    SendWikiDownloadProgress("Connecting to Riot Data Dragon (Patch " + patchVer + ")...", 0, 100, 2, patchVer);
                    string wikiDir = GetWikiCacheDir();

                    // 1. Items
                    SendWikiDownloadProgress("Downloading complete items armory...", 1, 100, 5, patchVer);
                    try
                    {
                        string itemsText = DownloadHttpString("https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/data/en_US/item.json", 9000);
                        if (!string.IsNullOrEmpty(itemsText) && itemsText.StartsWith("{"))
                        {
                            File.WriteAllText(Path.Combine(wikiDir, "items_" + patchVer + ".json"), itemsText, Encoding.UTF8);
                        }
                    }
                    catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

                    if (_cancelOfflineWiki) { _isDownloadingOfflineWiki = false; return; }

                    // 2. Runes
                    SendWikiDownloadProgress("Downloading runes reforged specifications...", 2, 100, 8, patchVer);
                    try
                    {
                        string runesText = DownloadHttpString("https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/data/en_US/runesReforged.json", 9000);
                        if (!string.IsNullOrEmpty(runesText) && runesText.StartsWith("["))
                        {
                            File.WriteAllText(Path.Combine(wikiDir, "runes_" + patchVer + ".json"), runesText, Encoding.UTF8);
                        }
                    }
                    catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

                    if (_cancelOfflineWiki) { _isDownloadingOfflineWiki = false; return; }

                    // 3. Spells
                    SendWikiDownloadProgress("Downloading summoner spells...", 3, 100, 10, patchVer);
                    try
                    {
                        string spellsText = DownloadHttpString("https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/data/en_US/summoner.json", 9000);
                        if (!string.IsNullOrEmpty(spellsText) && spellsText.StartsWith("{"))
                        {
                            File.WriteAllText(Path.Combine(wikiDir, "spells_" + patchVer + ".json"), spellsText, Encoding.UTF8);
                        }
                    }
                    catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

                    if (_cancelOfflineWiki) { _isDownloadingOfflineWiki = false; return; }

                    // 4. Champions
                    SendWikiDownloadProgress("Fetching champion catalog...", 4, 100, 12, patchVer);
                    List<string> champIds = new List<string>();
                    try
                    {
                        string champListText = DownloadHttpString("https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/data/en_US/champion.json", 9000);
                        if (!string.IsNullOrEmpty(champListText) && champListText.StartsWith("{"))
                        {
                            File.WriteAllText(Path.Combine(wikiDir, "champions_" + patchVer + ".json"), champListText, Encoding.UTF8);
                            var cDict = ser.Deserialize<Dictionary<string, object>>(champListText);
                            if (cDict != null && cDict.ContainsKey("data") && cDict["data"] is Dictionary<string, object>)
                            {
                                var d = (Dictionary<string, object>)cDict["data"];
                                foreach (var k in d.Keys) champIds.Add(k);
                            }
                        }
                    }
                    catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

                    int totalChamps = champIds.Count > 0 ? champIds.Count : 168;

                    for (int i = 0; i < champIds.Count; i++)
                    {
                        if (_cancelOfflineWiki) break;
                        string cid = champIds[i];
                        string targetFile = Path.Combine(wikiDir, "champ_" + cid + "_" + patchVer + ".json");
                        if (!File.Exists(targetFile) || new FileInfo(targetFile).Length < 20)
                        {
                            try
                            {
                                string detailText = DownloadHttpString("https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/data/en_US/champion/" + cid + ".json", 8000);
                                if (!string.IsNullOrEmpty(detailText) && detailText.StartsWith("{"))
                                {
                                    File.WriteAllText(targetFile, detailText, Encoding.UTF8);
                                }
                            }
                            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                        }

                        if (_cacheSettings.cacheImages)
                        {
                            try
                            {
                                string imgUrl = "https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/img/champion/" + cid + ".png";
                                string imgPath = GetLocalImageCachePath(imgUrl);
                                if (imgPath != null && !File.Exists(imgPath))
                                {
                                    CacheImageLocally(imgUrl, imgPath);
                                }
                            }
                            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                        }

                        int percent = 12 + (int)((double)(i + 1) / totalChamps * 88.0);
                        SendWikiDownloadProgress("Ingested " + cid + " (" + (i + 1) + "/" + totalChamps + ")", i + 1, totalChamps, percent, patchVer);
                        Thread.Sleep(12);
                    }

                    var completeDict = new Dictionary<string, object>
                    {
                        { "cacheType", "wiki-download-complete" },
                        { "success", !_cancelOfflineWiki },
                        { "totalChampions", totalChamps },
                        { "patch", patchVer }
                    };
                    string compJson = ser.Serialize(completeDict);
                    PostToWeb(compJson);
                }
                catch (Exception ex)
                {
                    var errDict = new Dictionary<string, object>
                    {
                        { "cacheType", "wiki-download-complete" },
                        { "success", false },
                        { "error", ex.Message }
                    };
                    string errJson = ser.Serialize(errDict);
                    PostToWeb(errJson);
                }
                finally
                {
                    _isDownloadingOfflineWiki = false;
                }
            });
        }

        #endregion
    }
}

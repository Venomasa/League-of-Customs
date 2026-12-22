// Handles messages from the page (the JS <-> C# bridge).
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
        private bool IsAppPageUri(string uri)
        {
            if (string.IsNullOrEmpty(uri)) return false;
            if (_appPageIsString && (uri == "about:blank" || uri.StartsWith("data:text/html", StringComparison.OrdinalIgnoreCase))) return true;
            if (_appPageUri == null) return false;
            string bare = uri;
            int cut = bare.IndexOfAny(new[] { '#', '?' });
            if (cut >= 0) bare = bare.Substring(0, cut);
            return string.Equals(bare, _appPageUri, StringComparison.OrdinalIgnoreCase);
        }

        private void OnWebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            try
            {
                // Only the app's own page may drive the native bridge.
                if (!IsAppPageUri(e.Source)) return;
                string msg = e.TryGetWebMessageAsString();
                if (string.IsNullOrEmpty(msg)) return;

                if (msg.StartsWith("overlay-update:"))
                {
                    EnsureOverlay().SetModel(msg.Substring("overlay-update:".Length));
                }
                else if (msg == "overlay-enabled:true" || msg == "overlay-enabled:false")
                {
                    EnsureOverlay().SetEnabled(msg.EndsWith("true"));
                }
                else if (msg.StartsWith("get-post-game:"))
                {
                    string pgReq = msg.Substring("get-post-game:".Length);
                    Task.Run(() => PostToWeb(GetPostGameJson(pgReq)));
                }
                else if (msg.StartsWith("scout-players:"))
                {
                    string scoutReq = msg.Substring("scout-players:".Length);
                    Task.Run(() => PostToWeb(ScoutPlayersJson(scoutReq)));
                }
                else if (msg == "get-my-champ-select")
                {
                    Task.Run(() => PostToWeb(GetMyChampSelectJson()));
                }
                else if (msg.StartsWith("get-champion-build:"))
                {
                    string buildReq = msg.Substring("get-champion-build:".Length);
                    Task.Run(() => PostToWeb(FetchChampionBuildJson(buildReq)));
                }
                else if (msg.StartsWith("import-build:"))
                {
                    string importPayload = msg.Substring("import-build:".Length);
                    Task.Run(() =>
                    {
                        string json = InjectSoloLoadoutJson(importPayload);
                        PostToWeb(json.Replace("\"injectType\":\"solo-loadout\"", "\"injectType\":\"build-import\""));
                    });
                }
                else if (msg == "lcu-events-subscribe")
                {
                    if (_lcuEvents == null)
                    {
                        _lcuEvents = new LcuEventSocket(PostToWeb, OnLcuPhaseChanged);
                        _lcuEvents.Start();
                    }
                    else
                    {
                        _lcuEvents.RepostState();
                    }
                }
                else if (msg == "minimize")
                {
                    this.WindowState = FormWindowState.Minimized;
                }
                else if (msg == "close")
                {
                    this.Close();
                    Application.Exit();
                }
                else if (msg == "drag")
                {
                    ReleaseCapture();
                    SendMessage(this.Handle, WM_NCLBUTTONDOWN, HT_CAPTION, 0);
                }
                else if (msg.StartsWith("open-url:"))
                {
                    string url = msg.Substring("open-url:".Length).Trim();
                    if (IsSafeWebUrl(url))
                    {
                        try
                        {
                            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
                        }
                        catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                    }
                }
                else if (msg.StartsWith("copy-clipboard:"))
                {
                    string text = msg.Substring("copy-clipboard:".Length);
                    try
                    {
                        Clipboard.SetText(text);
                    }
                    catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                }
                else if (msg.StartsWith("download-image:"))
                {
                    string payload = msg.Substring("download-image:".Length);
                    ThreadPool.QueueUserWorkItem(delegate
                    {
                        try
                        {
                            string url = payload;
                            string filename = "download.png";
                            if (payload.StartsWith("{"))
                            {
                                var ser = new JavaScriptSerializer();
                                var dict = ser.Deserialize<Dictionary<string, string>>(payload);
                                if (dict.ContainsKey("url")) url = dict["url"];
                                if (dict.ContainsKey("filename")) filename = dict["filename"];
                            }
                            else if (payload.Contains("|"))
                            {
                                var parts = payload.Split(new char[] { '|' }, 2);
                                url = parts[0];
                                if (parts.Length > 1) filename = parts[1];
                            }

                            if (!IsSafeWebUrl(url))
                            {
                                throw new InvalidOperationException("Only http(s) image links can be downloaded.");
                            }

                            foreach (char c in Path.GetInvalidFileNameChars())
                            {
                                filename = filename.Replace(c, '_');
                            }
                            if (string.IsNullOrWhiteSpace(filename)) filename = "image.png";
                            // Only ever save images: never let the page drop an .exe/.bat/.lnk into Downloads.
                            string wantExt = (Path.GetExtension(filename) ?? "").ToLowerInvariant();
                            if (Array.IndexOf(new[] { ".png", ".jpg", ".jpeg", ".webp", ".gif" }, wantExt) < 0)
                            {
                                filename = Path.GetFileNameWithoutExtension(filename) + ".png";
                            }

                            string downloadsFolder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
                            if (!Directory.Exists(downloadsFolder))
                            {
                                downloadsFolder = Path.GetTempPath();
                            }

                            string savePath = Path.Combine(downloadsFolder, filename);
                            int counter = 1;
                            string baseName = Path.GetFileNameWithoutExtension(filename);
                            string ext = Path.GetExtension(filename);
                            if (string.IsNullOrEmpty(ext)) ext = ".png";
                            while (File.Exists(savePath))
                            {
                                savePath = Path.Combine(downloadsFolder, string.Format("{0} ({1}){2}", baseName, counter, ext));
                                counter++;
                            }

                            using (var wc = new WebClient())
                            {
                                wc.Headers.Add("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
                                wc.DownloadFile(new Uri(url), savePath);
                            }

                            var resDict = new Dictionary<string, object>
                            {
                                { "type", "image-downloaded" },
                                { "success", true },
                                { "path", savePath },
                                { "filename", Path.GetFileName(savePath) }
                            };
                            var serializer = new JavaScriptSerializer();
                            PostToWeb(serializer.Serialize(resDict));
                        }
                        catch (Exception ex)
                        {
                            var resDict = new Dictionary<string, object>
                            {
                                { "type", "image-downloaded" },
                                { "success", false },
                                { "error", ex.Message }
                            };
                            var serializer = new JavaScriptSerializer();
                            PostToWeb(serializer.Serialize(resDict));
                        }
                    });
                }
                else if (msg == "read-clipboard")
                {
                    try
                    {
                        string clipText = "";
                        this.Invoke((Action)delegate
                        {
                            try
                            {
                                if (Clipboard.ContainsText()) clipText = Clipboard.GetText();
                            }
                            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                        });
                        var ser = new JavaScriptSerializer();
                        var dict = new Dictionary<string, object>
                        {
                            { "clipboardType", "clipboard-text" },
                            { "text", clipText }
                        };
                        _webView.CoreWebView2.PostWebMessageAsString(ser.Serialize(dict));
                    }
                    catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                }
                else if (msg.StartsWith("save-user-data:"))
                {
                    string jsonPayload = msg.Substring("save-user-data:".Length);
                    Task.Run(() =>
                    {
                        try
                        {
                            UpdateProxySettingsFromJson(jsonPayload);
                            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                            string locFolder = Path.Combine(appData, "LeagueOfCustoms");
                            if (!Directory.Exists(locFolder)) Directory.CreateDirectory(locFolder);
                            string filePath = Path.Combine(locFolder, "user_data.json");
                            // Saves can overlap (several quick setting changes): serialize them and write
                            // through a temp file so a crash never leaves a half-written user_data.json.
                            lock (_userDataLock)
                            {
                                string tmpPath = filePath + ".tmp";
                                File.WriteAllText(tmpPath, jsonPayload, Encoding.UTF8);
                                if (File.Exists(filePath)) File.Replace(tmpPath, filePath, null);
                                else File.Move(tmpPath, filePath);
                            }
                        }
                        catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                    });
                }
                else if (msg == "load-user-data")
                {
                    Task.Run(() =>
                    {
                        try
                        {
                            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                            string filePath = Path.Combine(appData, "LeagueOfCustoms", "user_data.json");
                            string json = File.Exists(filePath) ? File.ReadAllText(filePath, Encoding.UTF8) : "{}";
                            var resDict = new Dictionary<string, object>
                            {
                                { "userDataType", "user-data-loaded" },
                                { "data", json }
                            };
                            var ser = new JavaScriptSerializer();
                            string responseMsg = ser.Serialize(resDict);
                            PostToWeb(responseMsg);
                        }
                        catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                    });
                }
                else if (msg == "sync-live-data" || msg.StartsWith("sync-live-data:") || msg == "force-resync-cache" || msg.StartsWith("force-resync-cache:"))
                {
                    bool force = msg.StartsWith("force-resync-cache");
                    Task.Run(() =>
                    {
                        try
                        {
                            string currentVer = string.IsNullOrEmpty(_latestVerifiedLeaguePatch) ? "16.20.1" : _latestVerifiedLeaguePatch;
                            if (msg.StartsWith("sync-live-data:"))
                            {
                                currentVer = msg.Substring("sync-live-data:".Length).Trim();
                            }
                            else if (msg.StartsWith("force-resync-cache:"))
                            {
                                currentVer = msg.Substring("force-resync-cache:".Length).Trim();
                            }

                            string cacheFolder = GetWikiCacheDir();
                            if (force)
                            {
                                try
                                {
                                    if (Directory.Exists(cacheFolder))
                                    {
                                        foreach (var f in Directory.GetFiles(cacheFolder, "*.json"))
                                        {
                                            try { File.Delete(f); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                                        }
                                    }
                                }
                                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                            }

                            // 1. Fetch latest patch version directly via .NET HttpWebRequest (no CORS)
                            HttpWebRequest req = (HttpWebRequest)WebRequest.Create("https://ddragon.leagueoflegends.com/api/versions.json");
                            req.Method = "GET";
                            req.UserAgent = "LeagueOfCustoms/0.8";
                            req.Timeout = 7000;
                            req.Proxy = null;
                            string versionsText = "";
                            using (var resp = (HttpWebResponse)req.GetResponse())
                            using (var stream = resp.GetResponseStream())
                            using (var sr = new StreamReader(stream, Encoding.UTF8))
                            {
                                versionsText = sr.ReadToEnd();
                            }

                            var ser = new JavaScriptSerializer();
                            ser.MaxJsonLength = 20971520;
                            var versions = ser.Deserialize<object[]>(versionsText);
                            string latestPatch = (versions != null && versions.Length > 0) ? versions[0].ToString() : currentVer;
                            _latestVerifiedLeaguePatch = latestPatch;

                            var result = new Dictionary<string, object>
                            {
                                { "syncType", "live-data-sync" },
                                { "success", true },
                                { "latestPatch", latestPatch },
                                { "patchChanged", latestPatch != currentVer },
                                { "forced", force }
                            };

                            // 2. Fetch or load Items
                            string itemFile = Path.Combine(cacheFolder, "items_" + latestPatch + ".json");
                            if (!File.Exists(itemFile) || force || latestPatch != currentVer)
                            {
                                try
                                {
                                    string itemsText = DownloadHttpString("https://ddragon.leagueoflegends.com/cdn/" + latestPatch + "/data/en_US/item.json", 8000);
                                    if (!string.IsNullOrEmpty(itemsText) && itemsText.StartsWith("{"))
                                    {
                                        try { File.WriteAllText(itemFile, itemsText, Utf8NoBom); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                                        var itemDict = ser.Deserialize<Dictionary<string, object>>(itemsText);
                                        if (itemDict != null && itemDict.ContainsKey("data")) result["itemsData"] = itemDict["data"];
                                    }
                                }
                                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                            }
                            else if (File.Exists(itemFile))
                            {
                                try
                                {
                                    string itemsText = File.ReadAllText(itemFile, Encoding.UTF8);
                                    var itemDict = ser.Deserialize<Dictionary<string, object>>(itemsText);
                                    if (itemDict != null && itemDict.ContainsKey("data")) result["itemsData"] = itemDict["data"];
                                }
                                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                            }

                            // 3. Fetch or load Champions
                            string champFile = Path.Combine(cacheFolder, "champions_" + latestPatch + ".json");
                            if (!File.Exists(champFile) || force || latestPatch != currentVer)
                            {
                                try
                                {
                                    string champText = DownloadHttpString("https://ddragon.leagueoflegends.com/cdn/" + latestPatch + "/data/en_US/champion.json", 8000);
                                    if (!string.IsNullOrEmpty(champText) && champText.StartsWith("{"))
                                    {
                                        try { File.WriteAllText(champFile, champText, Utf8NoBom); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                                        var champDict = ser.Deserialize<Dictionary<string, object>>(champText);
                                        if (champDict != null && champDict.ContainsKey("data")) result["championsData"] = champDict["data"];
                                    }
                                }
                                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                            }
                            else if (File.Exists(champFile))
                            {
                                try
                                {
                                    string champText = File.ReadAllText(champFile, Encoding.UTF8);
                                    var champDict = ser.Deserialize<Dictionary<string, object>>(champText);
                                    if (champDict != null && champDict.ContainsKey("data")) result["championsData"] = champDict["data"];
                                }
                                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                            }

                            // 4. Fetch or load Runes
                            string runesFile = Path.Combine(cacheFolder, "runes_" + latestPatch + ".json");
                            if (!File.Exists(runesFile) || force || latestPatch != currentVer)
                            {
                                try
                                {
                                    string runesText = DownloadHttpString("https://ddragon.leagueoflegends.com/cdn/" + latestPatch + "/data/en_US/runesReforged.json", 8000);
                                    if (!string.IsNullOrEmpty(runesText) && runesText.StartsWith("["))
                                    {
                                        try { File.WriteAllText(runesFile, runesText, Utf8NoBom); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                                        var runesObj = ser.Deserialize<object[]>(runesText);
                                        if (runesObj != null) result["runesData"] = runesObj;
                                    }
                                }
                                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                            }
                            else if (File.Exists(runesFile))
                            {
                                try
                                {
                                    string runesText = File.ReadAllText(runesFile, Encoding.UTF8);
                                    var runesObj = ser.Deserialize<object[]>(runesText);
                                    if (runesObj != null) result["runesData"] = runesObj;
                                }
                                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                            }

                            // 5. Fetch or load Summoner Spells
                            string spellsFile = Path.Combine(cacheFolder, "spells_" + latestPatch + ".json");
                            if (!File.Exists(spellsFile) || force || latestPatch != currentVer)
                            {
                                try
                                {
                                    string spellsText = DownloadHttpString("https://ddragon.leagueoflegends.com/cdn/" + latestPatch + "/data/en_US/summoner.json", 8000);
                                    if (!string.IsNullOrEmpty(spellsText) && spellsText.StartsWith("{"))
                                    {
                                        try { File.WriteAllText(spellsFile, spellsText, Utf8NoBom); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                                        var spellsDict = ser.Deserialize<Dictionary<string, object>>(spellsText);
                                        if (spellsDict != null && spellsDict.ContainsKey("data")) result["spellsData"] = spellsDict["data"];
                                    }
                                }
                                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                            }
                            else if (File.Exists(spellsFile))
                            {
                                try
                                {
                                    string spellsText = File.ReadAllText(spellsFile, Encoding.UTF8);
                                    var spellsDict = ser.Deserialize<Dictionary<string, object>>(spellsText);
                                    if (spellsDict != null && spellsDict.ContainsKey("data")) result["spellsData"] = spellsDict["data"];
                                }
                                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                            }

                            string json = ser.Serialize(result);
                            PostToWeb(json);
                        }
                        catch (Exception ex)
                        {
                            var errResult = new Dictionary<string, object>
                            {
                                { "syncType", "live-data-sync" },
                                { "success", false },
                                { "error", ex.Message },
                                { "forced", force }
                            };
                            var ser = new JavaScriptSerializer();
                            string errJson = ser.Serialize(errResult);
                            PostToWeb(errJson);
                        }
                    });
                }
                else if (msg == "check-auto-update" || msg == "check-github-update")
                {
                    Task.Run(() =>
                    {
                        try
                        {
                            HttpWebRequest req = (HttpWebRequest)WebRequest.Create("https://api.github.com/repos/Venomasa/League-of-Customs/releases/latest");
                            req.Method = "GET";
                            req.UserAgent = "LeagueOfCustoms/0.8";
                            req.Timeout = 4000;
                            req.Proxy = null;
                            string respText = "";
                            using (var resp = (HttpWebResponse)req.GetResponse())
                            using (var stream = resp.GetResponseStream())
                            using (var sr = new StreamReader(stream, Encoding.UTF8))
                            {
                                respText = sr.ReadToEnd();
                            }
                            var ser = new JavaScriptSerializer();
                            var dict = ser.Deserialize<Dictionary<string, object>>(respText);
                            string tagName = dict.ContainsKey("tag_name") ? dict["tag_name"].ToString() : "";
                            string currentAppVersion = AppVersionTag;

                            bool hasNewer = IsNewerVersion(tagName, currentAppVersion);
                            if (!hasNewer)
                            {
                                var upToDateRes = new Dictionary<string, object>
                                {
                                    { "autoUpdate", false },
                                    { "status", "up-to-date" },
                                    { "currentVersion", currentAppVersion },
                                    { "latestTag", tagName }
                                };
                                string json = ser.Serialize(upToDateRes);
                                PostToWeb(json);
                                return;
                            }

                            // A newer version is available! Find the installer (.exe) asset
                            string downloadUrl = "";
                            string assetName = "";
                            long assetSize = 0;
                            string assetDigest = "";

                            if (dict.ContainsKey("assets") && dict["assets"] is System.Collections.IEnumerable)
                            {
                                var assetsList = (System.Collections.IEnumerable)dict["assets"];
                                foreach (var item in assetsList)
                                {
                                    var assetDict = item as Dictionary<string, object>;
                                    if (assetDict != null)
                                    {
                                        string name = assetDict.ContainsKey("name") ? assetDict["name"].ToString() : "";
                                        if (name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
                                        {
                                            assetName = name;
                                            downloadUrl = assetDict.ContainsKey("browser_download_url") ? assetDict["browser_download_url"].ToString() : "";
                                            if (assetDict.ContainsKey("size")) long.TryParse(assetDict["size"].ToString(), out assetSize);
                                            if (assetDict.ContainsKey("digest") && assetDict["digest"] != null) assetDigest = assetDict["digest"].ToString();
                                            break;
                                        }
                                    }
                                }
                            }

                            // Only accept installers served over HTTPS straight from this repository's GitHub releases.
                            Uri dlUri;
                            if (!string.IsNullOrEmpty(downloadUrl) &&
                                (!Uri.TryCreate(downloadUrl, UriKind.Absolute, out dlUri) || dlUri.Scheme != Uri.UriSchemeHttps ||
                                 !dlUri.Host.Equals("github.com", StringComparison.OrdinalIgnoreCase) ||
                                 !dlUri.AbsolutePath.StartsWith("/Venomasa/League-of-Customs/releases/download/", StringComparison.OrdinalIgnoreCase)))
                            {
                                downloadUrl = "";
                            }

                            if (string.IsNullOrEmpty(downloadUrl))
                            {
                                var noExeRes = new Dictionary<string, object>
                                {
                                    { "autoUpdate", false },
                                    { "status", "no-installer-asset" },
                                    { "latestTag", tagName }
                                };
                                string json = ser.Serialize(noExeRes);
                                PostToWeb(json);
                                return;
                            }

                            // Post "found" event to WebView
                            var foundRes = new Dictionary<string, object>
                            {
                                { "autoUpdate", true },
                                { "status", "found" },
                                { "version", tagName },
                                { "assetName", assetName },
                                { "size", assetSize }
                            };
                            string foundJson = ser.Serialize(foundRes);
                            PostToWeb(foundJson);

                            // Begin streaming download to temp file
                            string tempSetupPath = Path.Combine(Path.GetTempPath(), "LoC_Update_" + tagName + "_" + (string.IsNullOrEmpty(assetName) ? "Setup.exe" : assetName));
                            var wc = new WebClient();
                            wc.Headers.Add("User-Agent", "LeagueOfCustoms/0.8");
                            wc.DownloadProgressChanged += (s, ev) =>
                            {
                                var progRes = new Dictionary<string, object>
                                {
                                    { "autoUpdate", true },
                                    { "status", "downloading" },
                                    { "version", tagName },
                                    { "progress", ev.ProgressPercentage },
                                    { "bytesReceived", ev.BytesReceived },
                                    { "totalBytes", ev.TotalBytesToReceive }
                                };
                                string progJson = ser.Serialize(progRes);
                                PostToWeb(progJson);
                            };

                            wc.DownloadFileCompleted += (s, ev) =>
                            {
                                try
                                {
                                    if (ev.Error != null)
                                    {
                                        var errRes = new Dictionary<string, object>
                                        {
                                            { "autoUpdate", false },
                                            { "status", "error" },
                                            { "error", ev.Error.Message }
                                        };
                                        string errJson = ser.Serialize(errRes);
                                        PostToWeb(errJson);
                                        return;
                                    }

                                    // Verify the download before running it: size must match, and SHA-256 must
                                    // match GitHub's published asset digest whenever GitHub provides one.
                                    string verifyError = VerifyDownloadedInstaller(tempSetupPath, assetSize, assetDigest);
                                    if (verifyError != null)
                                    {
                                        try { File.Delete(tempSetupPath); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                                        PostToWeb(ser.Serialize(new Dictionary<string, object>
                                        {
                                            { "autoUpdate", false },
                                            { "status", "error" },
                                            { "error", verifyError }
                                        }));
                                        return;
                                    }

                                    // Successfully downloaded!
                                    var readyRes = new Dictionary<string, object>
                                    {
                                        { "autoUpdate", true },
                                        { "status", "installing" },
                                        { "version", tagName }
                                    };
                                    string readyJson = ser.Serialize(readyRes);
                                    PostToWeb(readyJson);

                                    // Launch downloaded setup in silent mode, pointing to current application base directory
                                    try
                                    {
                                        string currentDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
                                        string args = string.Format("/SILENT /DIR=\"{0}\"", currentDir);
                                        Process.Start(new ProcessStartInfo
                                        {
                                            FileName = tempSetupPath,
                                            Arguments = args,
                                            UseShellExecute = true
                                        });

                                        Thread.Sleep(500);
                                        Application.Exit();
                                    }
                                    catch (Exception launchEx)
                                    {
                                        var lErrRes = new Dictionary<string, object>
                                        {
                                            { "autoUpdate", false },
                                            { "status", "error" },
                                            { "error", "Failed to launch installer: " + launchEx.Message }
                                        };
                                        string lErrJson = ser.Serialize(lErrRes);
                                        PostToWeb(lErrJson);
                                    }
                                }
                                finally
                                {
                                    try { wc.Dispose(); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                                }
                            };

                            wc.DownloadFileAsync(new Uri(downloadUrl), tempSetupPath);
                        }
                        catch (Exception ex)
                        {
                            var ser = new JavaScriptSerializer();
                            string jsonRes = ser.Serialize(new Dictionary<string, object>
                            {
                                { "autoUpdate", false },
                                { "status", "error" },
                                { "error", ex.Message }
                            });
                            PostToWeb(jsonRes);
                        }
                    });
                }
                else if (msg.StartsWith("test-proxy-connection:"))
                {
                    string testUrl = msg.Substring("test-proxy-connection:".Length);
                    Task.Run(() =>
                    {
                        string res = TestProxyConnection(testUrl);
                        PostToWeb(res);
                    });
                }
                else if (msg.StartsWith("get-lobby-ranks:"))
                {
                    string payload = msg.Substring("get-lobby-ranks:".Length);
                    Task.Run(() =>
                    {
                        string res = FetchProxyLobbyRanks(payload);
                        PostToWeb(res);
                    });
                }
                else if (msg.StartsWith("get-profile:"))
                {
                    string paramStr = msg.Substring("get-profile:".Length);
                    Task.Run(() =>
                    {
                        // The League client first (no proxy request when it can answer), then the proxy.
                        string json = null;
                        try { json = TryLcuProfileJson(paramStr); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                        if (json == null && _useProxy && !string.IsNullOrEmpty(_proxyUrl))
                        {
                            try { json = FetchProxyProfileJson(paramStr); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                        }
                        if (string.IsNullOrEmpty(json) || json.Contains("\"error\""))
                        {
                            json = FetchOpggProfileJson(paramStr);
                        }
                        else
                        {
                            StoreMatchesFromProfileJson(json);
                        }
                        PostToWeb(json);
                    });
                }
                else if (msg.StartsWith("get-mastery:"))
                {
                    string paramStr = msg.Substring("get-mastery:".Length);
                    Task.Run(() =>
                    {
                        string json = null;
                        if (_useProxy && !string.IsNullOrEmpty(_proxyUrl))
                        {
                            try { json = FetchProxyMasteryJson(paramStr); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                        }
                        if (string.IsNullOrEmpty(json) || json.Contains("\"error\""))
                        {
                            json = FetchMasteryJson(paramStr);
                        }
                        PostToWeb(json);
                    });
                }
                else if (msg.StartsWith("get-game-detail:"))
                {
                    string paramStr = msg.Substring("get-game-detail:".Length);
                    Task.Run(() =>
                    {
                        string json = null;
                        try { json = TryLcuGameDetailJson(paramStr); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                        if (json == null && _useProxy && !string.IsNullOrEmpty(_proxyUrl))
                        {
                            try { json = FetchProxyGameDetailJson(paramStr); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                        }
                        if (string.IsNullOrEmpty(json) || json.Contains("\"error\""))
                        {
                            json = FetchGameDetailJson(paramStr);
                        }
                        PostToWeb(json);
                    });
                }
                else if (msg.StartsWith("prefetch-game-detail:"))
                {
                    string paramStr = msg.Substring("prefetch-game-detail:".Length);
                    Task.Run(() =>
                    {
                        try
                        {
                            // The client answers details instantly when asked; nothing to warm up.
                            var lcu = GetLcuSession();
                            if (lcu != null && paramStr.StartsWith(lcu.PlatformId + "_", StringComparison.OrdinalIgnoreCase)) return;
                            if (_useProxy && !string.IsNullOrEmpty(_proxyUrl))
                            {
                                FetchProxyGameDetailJson(paramStr);
                            }
                            else
                            {
                                FetchGameDetailJson(paramStr);
                            }
                        }
                        catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                    });
                }
                else if (msg == "get-lcu-me")
                {
                    HandleLcuMeRequest();
                }
                else if (msg.StartsWith("get-stored-matches:"))
                {
                    HandleStoredMatchesRequest(msg.Substring("get-stored-matches:".Length));
                }
                else if (msg.StartsWith("get-match-page:"))
                {
                    HandleMatchPageRequest(msg.Substring("get-match-page:".Length));
                }
                else if (msg.StartsWith("get-more-matches:"))
                {
                    string paramStr = msg.Substring("get-more-matches:".Length);
                    Task.Run(() =>
                    {
                        string json = null;
                        if (_useProxy && !string.IsNullOrEmpty(_proxyUrl))
                        {
                            try { json = FetchProxyMoreMatchesJson(paramStr); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                        }
                        if (string.IsNullOrEmpty(json) || json.Contains("\"error\""))
                        {
                            json = FetchMoreMatchesJson(paramStr);
                        }
                        PostToWeb(json);
                    });
                }
                else if (msg.StartsWith("inject-solo-loadout:"))
                {
                    string payloadJson = msg.Substring("inject-solo-loadout:".Length);
                    Task.Run(() =>
                    {
                        string json = InjectSoloLoadoutJson(payloadJson);
                        PostToWeb(json);
                    });
                }
                else if (msg == "get-lobby")
                {
                    Task.Run(() =>
                    {
                        string json = GetLobbyMembersJson();
                        PostToWeb(json);
                    });
                }
                else if (msg == "get-current-lobby")
                {
                    Task.Run(() =>
                    {
                        string json = GetCurrentLobbyJson();
                        PostToWeb(json);
                    });
                }
                else if (msg == "get-cache-config")
                {
                    Task.Run(() =>
                    {
                        EnsureCacheSettingsLoaded();
                        var ser = new JavaScriptSerializer();
                        var dict = new Dictionary<string, object>
                        {
                            { "cacheType", "cache-config-loaded" },
                            { "cacheDir", GetCacheRootDir() },
                            { "isDefault", string.IsNullOrEmpty(_cacheSettings.customCacheDir) },
                            { "config", _cacheSettings }
                        };
                        string json = ser.Serialize(dict);
                        PostToWeb(json);
                    });
                }
                else if (msg.StartsWith("save-cache-config:"))
                {
                    string payload = msg.Substring("save-cache-config:".Length);
                    Task.Run(() =>
                    {
                        try
                        {
                            var ser = new JavaScriptSerializer();
                            var dict = ser.Deserialize<Dictionary<string, object>>(payload);
                            if (dict != null)
                            {
                                if (dict.ContainsKey("cacheWiki")) _cacheSettings.cacheWiki = Convert.ToBoolean(dict["cacheWiki"]);
                                if (dict.ContainsKey("cachePatches")) _cacheSettings.cachePatches = Convert.ToBoolean(dict["cachePatches"]);
                                if (dict.ContainsKey("cacheProfiles")) _cacheSettings.cacheProfiles = Convert.ToBoolean(dict["cacheProfiles"]);
                                if (dict.ContainsKey("cacheImages")) _cacheSettings.cacheImages = Convert.ToBoolean(dict["cacheImages"]);
                                if (dict.ContainsKey("persistentOffline")) _cacheSettings.persistentOffline = Convert.ToBoolean(dict["persistentOffline"]);
                                if (dict.ContainsKey("customCacheDir") && dict["customCacheDir"] != null) _cacheSettings.customCacheDir = dict["customCacheDir"].ToString();
                                SaveCacheSettings();
                            }
                        }
                        catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                    });
                }
                else if (msg == "browse-cache-dir")
                {
                    this.Invoke((Action)delegate
                    {
                        try
                        {
                            using (var fbd = new FolderBrowserDialog())
                            {
                                fbd.Description = "Select League of Customs Cache Directory";
                                fbd.SelectedPath = GetCacheRootDir();
                                if (fbd.ShowDialog(this) == DialogResult.OK && !string.IsNullOrEmpty(fbd.SelectedPath))
                                {
                                    _cacheSettings.customCacheDir = fbd.SelectedPath;
                                    SaveCacheSettings();
                                    var ser = new JavaScriptSerializer();
                                    var dict = new Dictionary<string, object>
                                    {
                                        { "cacheType", "cache-dir-changed" },
                                        { "path", fbd.SelectedPath },
                                        { "isDefault", false },
                                        { "success", true }
                                    };
                                    _webView.CoreWebView2.PostWebMessageAsString(ser.Serialize(dict));
                                }
                            }
                        }
                        catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                    });
                }
                else if (msg.StartsWith("set-cache-dir:"))
                {
                    string targetPath = msg.Substring("set-cache-dir:".Length).Trim();
                    Task.Run(() =>
                    {
                        try
                        {
                            if (!string.IsNullOrEmpty(targetPath))
                            {
                                if (!Directory.Exists(targetPath)) Directory.CreateDirectory(targetPath);
                                _cacheSettings.customCacheDir = targetPath;
                                SaveCacheSettings();
                            }
                            var ser = new JavaScriptSerializer();
                            var dict = new Dictionary<string, object>
                            {
                                { "cacheType", "cache-dir-changed" },
                                { "path", GetCacheRootDir() },
                                { "isDefault", string.IsNullOrEmpty(_cacheSettings.customCacheDir) },
                                { "success", true }
                            };
                            string json = ser.Serialize(dict);
                            PostToWeb(json);
                        }
                        catch (Exception ex)
                        {
                            var ser = new JavaScriptSerializer();
                            var dict = new Dictionary<string, object>
                            {
                                { "cacheType", "cache-dir-changed" },
                                { "success", false },
                                { "error", ex.Message }
                            };
                            string json = ser.Serialize(dict);
                            PostToWeb(json);
                        }
                    });
                }
                else if (msg == "reset-cache-dir")
                {
                    Task.Run(() =>
                    {
                        _cacheSettings.customCacheDir = "";
                        SaveCacheSettings();
                        string defPath = GetCacheRootDir();
                        var ser = new JavaScriptSerializer();
                        var dict = new Dictionary<string, object>
                        {
                            { "cacheType", "cache-dir-changed" },
                            { "path", defPath },
                            { "isDefault", true },
                            { "success", true }
                        };
                        string json = ser.Serialize(dict);
                        PostToWeb(json);
                    });
                }
                else if (msg == "open-cache-dir")
                {
                    Task.Run(() =>
                    {
                        try
                        {
                            string root = GetCacheRootDir();
                            if (!Directory.Exists(root)) Directory.CreateDirectory(root);
                            Process.Start(new ProcessStartInfo("explorer.exe", root) { UseShellExecute = true });
                        }
                        catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                    });
                }
                else if (msg == "open-log-dir")
                {
                    Task.Run(() =>
                    {
                        try
                        {
                            Directory.CreateDirectory(AppLog.LogDirectory);
                            Process.Start(new ProcessStartInfo("explorer.exe", AppLog.LogDirectory) { UseShellExecute = true });
                        }
                        catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                    });
                }
                else if (msg.StartsWith("log-js-error:"))
                {
                    AppLog.FromWeb(msg.Substring("log-js-error:".Length));
                }
                else if (msg == "get-cache-stats")
                {
                    Task.Run(() =>
                    {
                        try
                        {
                            string root = GetCacheRootDir();
                            long wikiBytes = 0; int wikiFiles = 0;
                            long patchesBytes = 0; int patchesFiles = 0;
                            long profilesBytes = 0; int profilesFiles = 0;
                            long imagesBytes = 0; int imagesFiles = 0;

                            GetDirStats(GetWikiCacheDir(), out wikiBytes, out wikiFiles);
                            GetDirStats(GetPatchesCacheDir(), out patchesBytes, out patchesFiles);
                            GetDirStats(GetProfilesCacheDir(), out profilesBytes, out profilesFiles);
                            GetDirStats(GetImagesCacheDir(), out imagesBytes, out imagesFiles);

                            long totalBytes = wikiBytes + patchesBytes + profilesBytes + imagesBytes;
                            int totalFiles = wikiFiles + patchesFiles + profilesFiles + imagesFiles;

                            var res = new Dictionary<string, object>
                            {
                                { "cacheType", "cache-stats-result" },
                                { "cacheDir", root },
                                { "isDefault", string.IsNullOrEmpty(_cacheSettings.customCacheDir) },
                                { "totalBytes", totalBytes },
                                { "totalFiles", totalFiles },
                                { "wikiBytes", wikiBytes },
                                { "wikiFiles", wikiFiles },
                                { "patchesBytes", patchesBytes },
                                { "patchesFiles", patchesFiles },
                                { "profilesBytes", profilesBytes },
                                { "profilesFiles", profilesFiles },
                                { "imagesBytes", imagesBytes },
                                { "imagesFiles", imagesFiles },
                                { "config", _cacheSettings }
                            };

                            var ser = new JavaScriptSerializer();
                            string json = ser.Serialize(res);
                            PostToWeb(json);
                        }
                        catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                    });
                }
                else if (msg.StartsWith("clear-cache-data:"))
                {
                    string target = msg.Substring("clear-cache-data:".Length).Trim().ToLowerInvariant();
                    Task.Run(() =>
                    {
                        try
                        {
                            if (target == "all" || target == "wiki") PurgeDirectory(GetWikiCacheDir());
                            if (target == "all" || target == "patches") PurgeDirectory(GetPatchesCacheDir());
                            if (target == "all" || target == "profiles") PurgeDirectory(GetProfilesCacheDir());
                            if (target == "all" || target == "images") PurgeDirectory(GetImagesCacheDir());

                            var ser = new JavaScriptSerializer();
                            var dict = new Dictionary<string, object>
                            {
                                { "cacheType", "cache-cleared" },
                                { "target", target },
                                { "success", true }
                            };
                            string json = ser.Serialize(dict);
                            PostToWeb(json);
                        }
                        catch (Exception ex)
                        {
                            var ser = new JavaScriptSerializer();
                            var dict = new Dictionary<string, object>
                            {
                                { "cacheType", "cache-cleared" },
                                { "target", target },
                                { "success", false },
                                { "error", ex.Message }
                            };
                            string json = ser.Serialize(dict);
                            PostToWeb(json);
                        }
                    });
                }
                else if (msg == "download-offline-wiki")
                {
                    RunOfflineWikiDownloader();
                }
                else if (msg == "cancel-offline-wiki")
                {
                    _cancelOfflineWiki = true;
                }
                else if (msg == "get-patch-notes-list" || msg.StartsWith("get-patch-notes-list"))
                {
                    bool force = msg.Contains("force");
                    Task.Run(() =>
                    {
                        string json = FetchPatchNotesListJson(force);
                        PostToWeb(json);
                    });
                }
                else if (msg.StartsWith("get-universe-story:"))
                {
                    HandleUniverseStoryRequest(msg.Substring("get-universe-story:".Length));
                }
                else if (msg.StartsWith("get-patch-detail:"))
                {
                    string articleUrl = msg.Substring("get-patch-detail:".Length);
                    Task.Run(() =>
                    {
                        string json = FetchPatchDetailJson(articleUrl);
                        PostToWeb(json);
                    });
                }
                else if (msg.StartsWith("save-user-data:"))
                {
                    string payload = msg.Substring("save-user-data:".Length);
                    Task.Run(() =>
                    {
                        try
                        {
                            UpdateProxySettingsFromJson(payload);
                            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                            string userDir = Path.Combine(localAppData, "LeagueOfCustoms");
                            if (!Directory.Exists(userDir)) Directory.CreateDirectory(userDir);
                            string userFile = Path.Combine(userDir, "user_data.json");
                            File.WriteAllText(userFile, payload, Utf8NoBom);
                        }
                        catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                    });
                }
                else if (msg == "load-user-data")
                {
                    Task.Run(() =>
                    {
                        try
                        {
                            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                            string userFile = Path.Combine(localAppData, "LeagueOfCustoms", "user_data.json");
                            if (File.Exists(userFile))
                            {
                                string data = File.ReadAllText(userFile, Encoding.UTF8);
                                var ser = new JavaScriptSerializer();
                                string respJson = ser.Serialize(new Dictionary<string, object>
                                {
                                    { "userDataType", "user-data-loaded" },
                                    { "data", data }
                                });
                                PostToWeb(respJson);
                            }
                        }
                        catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                    });
                }
                else if (msg.StartsWith("get-wiki-champions"))
                {
                    string defaultPatch = string.IsNullOrEmpty(_latestVerifiedLeaguePatch) ? "16.20.1" : _latestVerifiedLeaguePatch;
                    string patch = msg.Contains(":") ? msg.Substring(msg.IndexOf(':') + 1).Trim() : defaultPatch;
                    if (string.IsNullOrEmpty(patch)) patch = defaultPatch;
                    Task.Run(() =>
                    {
                        string json = FetchWikiChampionsJson(patch);
                        bool ok = !string.IsNullOrEmpty(json) && json.Trim() != "{}" && json.Length > 20;
                        string response = "{\"wikiType\":\"champions\",\"success\":" + (ok ? "true" : "false") + ",\"patch\":\"" + patch + "\",\"data\":" + (ok ? json : "{}") + "}";
                        PostToWeb(response);
                    });
                }
                else if (msg.StartsWith("get-wiki-page:"))
                {
                    string pageParams = msg.Substring("get-wiki-page:".Length);
                    Task.Run(() => PostToWeb(LiveWikiPageJson(pageParams)));
                }
                else if (msg.StartsWith("get-wiki-champion-detail:"))
                {
                    string rest = msg.Substring("get-wiki-champion-detail:".Length);
                    string champId = rest;
                    string defaultPatch = string.IsNullOrEmpty(_latestVerifiedLeaguePatch) ? "16.20.1" : _latestVerifiedLeaguePatch;
                    string patch = defaultPatch;
                    if (rest.Contains(":"))
                    {
                        string[] parts = rest.Split(':');
                        champId = parts[0].Trim();
                        if (parts.Length > 1 && !string.IsNullOrEmpty(parts[1].Trim())) patch = parts[1].Trim();
                    }
                    Task.Run(() =>
                    {
                        string json = FetchWikiChampionDetailJson(champId, patch);
                        bool ok = !string.IsNullOrEmpty(json) && json.Trim() != "{}" && json.Length > 20;
                        string response = "{\"wikiType\":\"champion-detail\",\"success\":" + (ok ? "true" : "false") + ",\"champId\":\"" + champId + "\",\"data\":" + (ok ? json : "{}") + "}";
                        PostToWeb(response);
                    });
                }
                else if (msg.StartsWith("get-wiki-items"))
                {
                    string defaultPatch = string.IsNullOrEmpty(_latestVerifiedLeaguePatch) ? "16.20.1" : _latestVerifiedLeaguePatch;
                    string patch = msg.Contains(":") ? msg.Substring(msg.IndexOf(':') + 1).Trim() : defaultPatch;
                    if (string.IsNullOrEmpty(patch)) patch = defaultPatch;
                    Task.Run(() =>
                    {
                        string json = FetchWikiItemsJson(patch);
                        bool ok = !string.IsNullOrEmpty(json) && json.Trim() != "{}" && json.Length > 20;
                        string response = "{\"wikiType\":\"items\",\"success\":" + (ok ? "true" : "false") + ",\"patch\":\"" + patch + "\",\"data\":" + (ok ? json : "{}") + "}";
                        PostToWeb(response);
                    });
                }
                else if (msg.StartsWith("get-wiki-runes"))
                {
                    string defaultPatch = string.IsNullOrEmpty(_latestVerifiedLeaguePatch) ? "16.20.1" : _latestVerifiedLeaguePatch;
                    string patch = msg.Contains(":") ? msg.Substring(msg.IndexOf(':') + 1).Trim() : defaultPatch;
                    if (string.IsNullOrEmpty(patch)) patch = defaultPatch;
                    Task.Run(() =>
                    {
                        string json = FetchWikiRunesJson(patch);
                        bool ok = !string.IsNullOrEmpty(json) && json.Trim() != "[]" && json.Length > 20;
                        string response = "{\"wikiType\":\"runes\",\"success\":" + (ok ? "true" : "false") + ",\"patch\":\"" + patch + "\",\"data\":" + (ok ? json : "[]") + "}";
                        PostToWeb(response);
                    });
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }
    }
}

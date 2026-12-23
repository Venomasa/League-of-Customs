// AppUpdater: finds a newer release on GitHub, downloads its installer, verifies it and runs it.
// Downloading never interrupts anyone: the page decides when Install() is called (see src/js/app_update.js).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace LoLRandomizer
{
    internal class AppUpdater
    {
        private const string LatestReleaseUrl = "https://api.github.com/repos/Venomasa/League-of-Customs/releases/latest";
        private const string DownloadPathPrefix = "/Venomasa/League-of-Customs/releases/download/";
        private const string FilePrefix = "LoC_Update_";

        private readonly string _current;       // "v0.8.1"
        private readonly string _markerFile;    // the last version an install was started for
        private readonly Action<Dictionary<string, object>> _post;
        private int _busy;

        private readonly object _readyLock = new object();
        private string _readyFile, _readyTag, _readyDigest;
        private long _readySize;

        public AppUpdater(string currentVersion, string markerFile, Action<Dictionary<string, object>> post)
        {
            _current = currentVersion;
            _markerFile = markerFile;
            _post = post;
        }

        private void Post(string status, string version, string error = null, int progress = 0, bool tried = false)
        {
            var d = new Dictionary<string, object> { { "autoUpdate", true }, { "status", status }, { "version", version }, { "progress", progress } };
            if (error != null) d["error"] = error;
            if (tried) d["tried"] = true;
            _post(d);
        }

        // Blocks until the check, and the download if there is one, are over. One at a time.
        public void Check()
        {
            if (Interlocked.Exchange(ref _busy, 1) == 1) return; // the running one reports
            try
            {
                CheckCore();
            }
            catch (Exception ex)
            {
                AppLog.Warn("update", "check failed: " + ex.Message);
                Post("error", "", ex.Message);
            }
            finally
            {
                Interlocked.Exchange(ref _busy, 0);
            }
        }

        private void CheckCore()
        {
            var release = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(DownloadText(LatestReleaseUrl));
            string tag = Text(release, "tag_name");
            if (!IsNewerVersion(tag, _current))
            {
                DeleteOldInstallers(null);
                Post("up-to-date", _current);
                return;
            }

            // The installer writes its own copy of src over this one: work that is not published yet would be gone.
            if (IsSourceFolder(AppDomain.CurrentDomain.BaseDirectory))
            {
                Post("source", tag);
                return;
            }

            string url, digest;
            long size;
            if (!FindInstaller(release, out url, out size, out digest))
            {
                Post("error", tag, "the release has no installer");
                return;
            }

            string file = Path.Combine(Path.GetTempPath(), FilePrefix + Regex.Replace(tag, @"[^\w.\-]", "") + ".exe");
            if (!File.Exists(file) || VerifyDownloadedInstaller(file, size, digest) != null)
            {
                AppLog.Info("update", _current + " -> " + tag + ": downloading");
                Post("downloading", tag);
                Download(url, file, tag);
                string problem = VerifyDownloadedInstaller(file, size, digest);
                if (problem != null)
                {
                    try { File.Delete(file); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                    AppLog.Warn("update", problem);
                    Post("error", tag, problem);
                    return;
                }
            }
            DeleteOldInstallers(file);
            lock (_readyLock)
            {
                _readyFile = file;
                _readyTag = tag;
                _readySize = size;
                _readyDigest = digest;
            }
            Post("ready", tag, null, 100, LastAttempt() == tag);
        }

        // Starts the downloaded installer; the caller then closes the app. The installer opens the new version.
        public bool Install(Action<string, string> launch)
        {
            string file, tag, digest;
            long size;
            lock (_readyLock)
            {
                file = _readyFile;
                tag = _readyTag;
                digest = _readyDigest;
                size = _readySize;
            }
            if (file == null) return false;
            string problem = VerifyDownloadedInstaller(file, size, digest); // it waited in the temp folder
            if (problem == null)
            {
                try
                {
                    File.WriteAllText(_markerFile, tag);
                    Post("installing", tag, null, 100);
                    AppLog.Info("update", "installing " + tag);
                    launch(file, "/SILENT /DIR=\"" + AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\') + "\"");
                    return true;
                }
                catch (Exception ex) { problem = "The installer did not start: " + ex.Message; }
            }
            AppLog.Warn("update", problem);
            Post("error", tag, problem);
            return false;
        }

        public static bool IsSourceFolder(string dir)
        {
            string git = Path.Combine(dir, ".git");
            return Directory.Exists(git) || File.Exists(git); // a file in a worktree
        }

        // Without this, an install that fails would run again at every start.
        private string LastAttempt()
        {
            try { return File.Exists(_markerFile) ? File.ReadAllText(_markerFile).Trim() : ""; }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); return ""; }
        }

        private static string Text(Dictionary<string, object> d, string key)
        {
            object v;
            return d.TryGetValue(key, out v) && v != null ? v.ToString() : "";
        }

        private static string DownloadText(string url)
        {
            var req = (HttpWebRequest)WebRequest.Create(url);
            req.UserAgent = "LeagueOfCustoms/0.8";
            req.Timeout = 10000;
            req.Proxy = null;
            using (var resp = (HttpWebResponse)req.GetResponse())
            using (var sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                return sr.ReadToEnd();
        }

        private void Download(string url, string file, string tag)
        {
            using (var wc = new WebClient())
            {
                wc.Headers.Add("User-Agent", "LeagueOfCustoms/0.8");
                wc.Proxy = null;
                int last = 0;
                wc.DownloadProgressChanged += (s, ev) =>
                {
                    if (ev.ProgressPercentage <= last) return;
                    last = ev.ProgressPercentage;
                    Post("downloading", tag, null, last);
                };
                var task = wc.DownloadFileTaskAsync(new Uri(url), file);
                try
                {
                    if (task.Wait(TimeSpan.FromMinutes(15))) return;
                }
                catch (AggregateException ex) { throw ex.InnerException; }
                wc.CancelAsync();
                throw new TimeoutException("the download took too long");
            }
        }

        private static void DeleteOldInstallers(string keep)
        {
            try
            {
                foreach (string f in Directory.GetFiles(Path.GetTempPath(), FilePrefix + "*.exe"))
                {
                    if (string.Equals(f, keep, StringComparison.OrdinalIgnoreCase)) continue;
                    try { File.Delete(f); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        // Only installers served over HTTPS straight from this repository's GitHub releases.
        public static bool FindInstaller(Dictionary<string, object> release, out string url, out long size, out string digest)
        {
            url = "";
            digest = "";
            size = 0;
            object assets;
            if (!release.TryGetValue("assets", out assets) || !(assets is System.Collections.IEnumerable)) return false;
            foreach (object item in (System.Collections.IEnumerable)assets)
            {
                var asset = item as Dictionary<string, object>;
                if (asset == null || !Text(asset, "name").EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) continue;
                Uri u;
                if (!Uri.TryCreate(Text(asset, "browser_download_url"), UriKind.Absolute, out u) || u.Scheme != Uri.UriSchemeHttps ||
                    !u.Host.Equals("github.com", StringComparison.OrdinalIgnoreCase) ||
                    !u.AbsolutePath.StartsWith(DownloadPathPrefix, StringComparison.OrdinalIgnoreCase)) return false;
                url = u.AbsoluteUri;
                digest = Text(asset, "digest");
                long.TryParse(Text(asset, "size"), out size);
                return true;
            }
            return false;
        }

        public static string VerifyDownloadedInstaller(string path, long expectedSize, string digest)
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

        public static bool IsNewerVersion(string latestTag, string currentVersion)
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
    }
}

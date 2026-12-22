// Ability and item numbers from the official League of Legends Wiki (wiki.leagueoflegends.com).
// Only the article the user opens is downloaded, at most one per second, and it is kept on disk.
// The site's api.php is closed to automated clients (robots.txt); article pages are open to them
// and licensed CC BY-SA, so the page shows a link back to the source.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace LoLRandomizer
{
    public partial class MainForm
    {
        private const string LIVE_WIKI_BASE = "https://wiki.leagueoflegends.com/en-us/";
        private const int LIVE_WIKI_FRESH_DAYS = 3; // editors keep correcting numbers after a patch
        private static readonly object _liveWikiGate = new object();
        private static DateTime _liveWikiLastRequest = DateTime.MinValue;

        // get-wiki-page:<champion|item>:<id>:<patch>:<name>
        private static string LiveWikiPageJson(string paramStr)
        {
            string[] p = (paramStr ?? "").Split(new[] { ':' }, 4);
            string kind = p[0], id = p.Length > 1 ? p[1] : "", patch = p.Length > 2 ? p[2] : "", name = p.Length > 3 ? p[3].Trim() : "";
            string html = null, usedPatch = patch;
            bool valid = (kind == "champion" || kind == "item") && Regex.IsMatch(id, @"^[A-Za-z0-9]{1,30}$")
                && Regex.IsMatch(patch, @"^[0-9.]{3,12}$") && Regex.IsMatch(name, @"^[\p{L}0-9 .,'&!()\-]{1,60}$");
            if (valid)
            {
                string prefix = "live_" + kind + "_" + id + "_";
                string file = Path.Combine(GetWikiCacheDir(), prefix + patch + ".html");
                lock (_liveWikiGate)
                {
                    var fi = new FileInfo(file);
                    if (fi.Exists && fi.Length > 200 && (DateTime.UtcNow - fi.LastWriteTimeUtc).TotalDays < LIVE_WIKI_FRESH_DAYS)
                    {
                        html = File.ReadAllText(file, Encoding.UTF8);
                    }
                    else
                    {
                        try
                        {
                            html = TrimLiveWikiPage(kind, DownloadLiveWikiPage(name));
                            if (html != null) File.WriteAllText(file, html, Utf8NoBom);
                        }
                        catch (Exception ex) { AppLog.Swallowed(ex); }
                    }
                    if (html == null) html = ReadSavedLiveWikiPage(prefix, out usedPatch);
                    else DeleteOlderLiveWikiPages(prefix, file);
                }
            }
            var ser = new JavaScriptSerializer();
            ser.MaxJsonLength = 20971520;
            return ser.Serialize(new Dictionary<string, object> {
                { "wikiType", "live-page" }, { "kind", kind }, { "id", id }, { "success", html != null },
                { "patch", usedPatch ?? "" }, { "html", html ?? "" }
            });
        }

        private static string DownloadLiveWikiPage(string name)
        {
            double wait = 1000 - (DateTime.UtcNow - _liveWikiLastRequest).TotalMilliseconds;
            if (wait > 0) Thread.Sleep((int)Math.Min(1000, wait));
            _liveWikiLastRequest = DateTime.UtcNow;

            var req = (HttpWebRequest)WebRequest.Create(LIVE_WIKI_BASE + Uri.EscapeDataString(name.Replace(' ', '_')));
            req.UserAgent = "LeagueOfCustoms/0.8";
            req.Timeout = 12000;
            req.ReadWriteTimeout = 12000;
            req.Proxy = null;
            req.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
            using (var resp = (HttpWebResponse)req.GetResponse())
            using (var sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
            {
                return sr.ReadToEnd();
            }
        }

        // Keeps the ability list or the item box, without images, scripts and layout styles. null = not such a page.
        private static string TrimLiveWikiPage(string kind, string html)
        {
            if (string.IsNullOrEmpty(html)) return null;
            html = html.Replace("&#95;", "_");
            string first = kind == "champion" ? "<div class=\"skill skill_" : "<div class=\"infobox";
            string last = kind == "champion" ? "class=\"ability-info-container\"" : first;
            int start = html.IndexOf(first, StringComparison.Ordinal);
            int tail = html.LastIndexOf(last, StringComparison.Ordinal);
            if (start < 0 || tail < start) return null;
            int end = html.IndexOf("<h2", tail, StringComparison.Ordinal);
            string part = html.Substring(start, (end < 0 ? html.Length : end) - start);
            part = Regex.Replace(part, @"<(script|style)\b.*?</\1>", "", RegexOptions.Singleline | RegexOptions.IgnoreCase);
            part = Regex.Replace(part, @"<img\b[^>]*>", "", RegexOptions.IgnoreCase);
            part = Regex.Replace(part, @"\s(href|title|data-[a-z-]+)=""[^""]*""", "");
            // The text colours are the game's own (damage types, stats); wiki_live.js maps them to classes.
            part = Regex.Replace(part, @"\sstyle=""(?:[^""]*[; ])?color:\s*(#?\w+)[^""]*""", " data-c=\"$1\"");
            return Regex.Replace(part, @"\sstyle=""[^""]*""", "");
        }

        // Offline: the newest saved copy, whatever its patch.
        private static string ReadSavedLiveWikiPage(string prefix, out string patch)
        {
            patch = "";
            try
            {
                var f = new DirectoryInfo(GetWikiCacheDir()).GetFiles(prefix + "*.html").OrderByDescending(x => x.LastWriteTimeUtc).FirstOrDefault();
                if (f == null) return null;
                patch = Path.GetFileNameWithoutExtension(f.Name).Substring(prefix.Length);
                return File.ReadAllText(f.FullName, Encoding.UTF8);
            }
            catch (Exception ex) { AppLog.Swallowed(ex); return null; }
        }

        private static void DeleteOlderLiveWikiPages(string prefix, string keep)
        {
            try
            {
                foreach (var f in Directory.GetFiles(GetWikiCacheDir(), prefix + "*.html"))
                    if (!string.Equals(f, keep, StringComparison.OrdinalIgnoreCase)) File.Delete(f);
            }
            catch (Exception ex) { AppLog.Swallowed(ex); }
        }
    }
}

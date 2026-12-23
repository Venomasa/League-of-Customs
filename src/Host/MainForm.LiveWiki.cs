// Ability and item numbers, and what every patch changed, from the official League of Legends Wiki (wiki.leagueoflegends.com).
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
        private static volatile string _liveWikiNewestItem = ""; // items the user only passed by are not downloaded

        private const string ITEM_HISTORY_MARK = "<!--history-->"; // what follows it in a saved item page is its patch history

        // get-wiki-page:<champion|history|item>:<id>:<patch>:<name>, history = what each patch changed on a champion
        private static string LiveWikiPageJson(string paramStr)
        {
            string[] p = (paramStr ?? "").Split(new[] { ':' }, 4);
            string kind = p[0], id = p.Length > 1 ? p[1] : "", patch = p.Length > 2 ? p[2] : "", name = p.Length > 3 ? p[3].Trim() : "";
            string html = null, usedPatch = patch;
            bool valid = (kind == "champion" || kind == "history" || kind == "item") && Regex.IsMatch(id, @"^[A-Za-z0-9]{1,30}$")
                && Regex.IsMatch(patch, @"^[0-9.]{3,12}$") && Regex.IsMatch(name, @"^[\p{L}0-9 .,'&!()\-]{1,60}$");
            bool passedBy = false;
            if (valid)
            {
                if (kind == "item") _liveWikiNewestItem = id;
                string prefix = "live_" + kind + "_" + id + "_";
                string file = Path.Combine(GetWikiCacheDir(), prefix + patch + ".html");
                lock (_liveWikiGate)
                {
                    var fi = new FileInfo(file);
                    if (fi.Exists && fi.Length > 200 && (DateTime.UtcNow - fi.LastWriteTimeUtc).TotalDays < LIVE_WIKI_FRESH_DAYS)
                    {
                        html = File.ReadAllText(file, Encoding.UTF8);
                        if (kind == "item" && !html.Contains(ITEM_HISTORY_MARK)) html = null; // saved before the history was kept
                    }
                    passedBy = html == null && kind == "item" && _liveWikiNewestItem != id;
                    if (html == null && !passedBy)
                    {
                        try
                        {
                            html = TrimLiveWikiPage(kind, DownloadLiveWikiPage(name, kind == "history" ? "/Patch_history" : ""));
                            if (html != null) File.WriteAllText(file, html, Utf8NoBom);
                        }
                        catch (Exception ex) { AppLog.Swallowed(ex); }
                    }
                    if (passedBy) usedPatch = "";
                    else if (html == null) html = ReadSavedLiveWikiPage(prefix, out usedPatch);
                    else DeleteOlderLiveWikiPages(prefix, file);
                }
            }
            var ser = new JavaScriptSerializer();
            ser.MaxJsonLength = 20971520;
            return ser.Serialize(new Dictionary<string, object> {
                { "wikiType", "live-page" }, { "kind", kind }, { "id", id }, { "success", html != null }, { "passedBy", passedBy },
                { "patch", usedPatch ?? "" }, { "html", html ?? "" }
            });
        }

        // The site now and then leaves a request without an answer; asking again usually works at once.
        private static string DownloadLiveWikiPage(string name, string subPage)
        {
            try { return RequestLiveWikiPage(name, subPage); }
            catch (WebException ex)
            {
                if (ex.Status != WebExceptionStatus.Timeout) throw;
                return RequestLiveWikiPage(name, subPage);
            }
        }

        private static string RequestLiveWikiPage(string name, string subPage)
        {
            double wait = 1000 - (DateTime.UtcNow - _liveWikiLastRequest).TotalMilliseconds;
            if (wait > 0) Thread.Sleep((int)Math.Min(1000, wait));
            _liveWikiLastRequest = DateTime.UtcNow;

            var req = (HttpWebRequest)WebRequest.Create(LIVE_WIKI_BASE + Uri.EscapeDataString(name.Replace(' ', '_')) + subPage);
            req.UserAgent = "LeagueOfCustoms/0.8";
            req.Timeout = 8000;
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
            if (kind == "history") return TrimPatchHistory(html, html.IndexOf("<dl><dt>", StringComparison.Ordinal), html.LastIndexOf("id=\"References\"", StringComparison.Ordinal));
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
            part = Regex.Replace(part, @"\sstyle=""[^""]*""", "");
            if (kind != "item") return part;
            int history = html.IndexOf("id=\"Patch_History\"", StringComparison.OrdinalIgnoreCase);
            int historyEnd = history < 0 ? -1 : html.IndexOf("<h2", history, StringComparison.Ordinal);
            return part + ITEM_HISTORY_MARK + (TrimPatchHistory(html, history < 0 ? -1 : html.IndexOf("<dl><dt>", history, StringComparison.Ordinal), historyEnd < 0 ? html.Length : historyEnd) ?? "");
        }

        // Keeps the headings, patch names and nested lists. A skin's icon stays as an empty <s>, so the page can
        // tell a new look from a change to the game; the wiki's small caps ("Bug Fix:") stay as <em>.
        private static string TrimPatchHistory(string html, int start, int end)
        {
            if (start < 0 || end <= start) return null;
            int heading = html.LastIndexOf("<h2", start, StringComparison.Ordinal);
            if (heading > 0 && !html.Substring(heading, start - heading).Contains("<p>") && html.IndexOf("Patch_History", heading, start - heading, StringComparison.OrdinalIgnoreCase) < 0) start = heading;
            string part = html.Substring(start, end - start);
            int cut = part.LastIndexOf("<h2", StringComparison.Ordinal);
            if (cut > 0 && part.IndexOf("<dt>", cut, StringComparison.Ordinal) < 0) part = part.Substring(0, cut);
            part = Regex.Replace(part, @"<span class=""mw-editsection"">.*?\]</span></span>", "", RegexOptions.Singleline);
            part = Regex.Replace(part, @"<(sup|style|script)\b.*?</\1>", "", RegexOptions.Singleline);
            part = Regex.Replace(part, @"<span class=""[^""]*\btemplate_sbc\b[^""]*"">(.*?)</span>", m => "<em>" + Regex.Replace(m.Groups[1].Value, "<[^>]+>", "") + "</em>", RegexOptions.Singleline);
            part = Regex.Replace(part, @"<span class=""[^""]*\bskin-icon\b[^>]*>", "<s></s>");
            part = Regex.Replace(part, @"<(/?)(\w+)[^>]*>", m =>
            {
                string tag = m.Groups[2].Value.ToLowerInvariant();
                if (tag == "br" || tag == "p") return " ";
                return Regex.IsMatch(tag, "^(h2|dl|dt|ul|li|em|s)$") ? "<" + m.Groups[1].Value + tag + ">" : "";
            });
            return Regex.Replace(part, @"\s+", " ").Trim();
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

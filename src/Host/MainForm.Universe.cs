// Official League of Legends Universe stories (universe.leagueoflegends.com), read in the Lore tab.
// Only story slugs are accepted, the host is fixed, and each story is cached on disk after the first read.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace LoLRandomizer
{
    public partial class MainForm
    {
        private static readonly Regex UniverseSlugRe = new Regex("^[a-z0-9][a-z0-9-]{0,99}$", RegexOptions.Compiled);

        private void HandleUniverseStoryRequest(string slug)
        {
            slug = (slug ?? "").Trim().ToLowerInvariant();
            Task.Run(() =>
            {
                string result;
                try
                {
                    if (!UniverseSlugRe.IsMatch(slug)) throw new ArgumentException("Invalid story id.");
                    string raw = LoadUniverseStoryJson(slug);
                    result = "{\"universeStoryType\":\"story\",\"slug\":" + new JavaScriptSerializer().Serialize(slug) + ",\"story\":" + raw + "}";
                }
                catch (Exception ex)
                {
                    AppLog.Swallowed(ex);
                    var ser = new JavaScriptSerializer();
                    result = ser.Serialize(new Dictionary<string, object> {
                        { "universeStoryType", "error" },
                        { "slug", slug },
                        { "error", "Could not load this story. Check your connection and try again." }
                    });
                }
                PostToWeb(result);
            });
        }

        private static string LoadUniverseStoryJson(string slug)
        {
            string dir = Path.Combine(GetCacheRootDir(), "universe-stories");
            string file = Path.Combine(dir, slug + ".json");
            if (File.Exists(file))
            {
                string cached = File.ReadAllText(file, Encoding.UTF8);
                if (IsValidStoryJson(cached)) return cached;
            }
            string raw = DownloadHttpString("https://universe-meeps.leagueoflegends.com/v1/en_us/story/" + slug + "/index.json", 15000);
            if (!IsValidStoryJson(raw)) throw new InvalidDataException("Unexpected story data.");
            try
            {
                Directory.CreateDirectory(dir);
                File.WriteAllText(file, raw, Encoding.UTF8);
            }
            catch (Exception ex) { AppLog.Swallowed(ex); }
            return raw;
        }

        private static bool IsValidStoryJson(string raw)
        {
            if (string.IsNullOrEmpty(raw) || raw.Length > 4 * 1024 * 1024) return false;
            try
            {
                var ser = new JavaScriptSerializer();
                ser.MaxJsonLength = int.MaxValue;
                var dict = ser.Deserialize<Dictionary<string, object>>(raw);
                return dict != null && dict.ContainsKey("story");
            }
            catch
            {
                return false;
            }
        }
    }
}

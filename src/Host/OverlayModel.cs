using System;
using System.Collections;
using System.Collections.Generic;
using System.Drawing;
using System.Web.Script.Serialization;

namespace LoLRandomizer
{
    internal class OverlayTag { public string Text = ""; public Color Color; }

    internal class OverlayRow
    {
        public string Champ = "", Name = "", Rank = "", Icon = "", Crest = "", Role = "", ChampKda = "", Form = "";
        public bool IsMe, Hidden, Loading;
        public int Games, ChampGames;
        public int WinRate = -1, ChampWinRate = -1;
        public List<string> Mains = new List<string>();
        public List<OverlayTag> Tags = new List<OverlayTag>();
    }

    // How many champions of a team deal mostly physical, magic or mixed damage.
    internal class OverlayDamage
    {
        public int Physical, Magic, Mixed;
        public int Total { get { return Physical + Magic + Mixed; } }
    }

    // A champion the pick does well or badly against. Here: that champion is on the enemy team.
    internal class OverlayMatchup { public string Icon = ""; public int Rate; public bool Here; }

    internal class OverlayBuild
    {
        public string Champ = "", Icon = "", Role = "", Source = "", Status = "", Tree = "", Boots = "";
        public bool Done;
        public List<string> Runes = new List<string>(), Second = new List<string>(), Shards = new List<string>();
        public List<string> Spells = new List<string>(), Start = new List<string>(), Core = new List<string>(), Options = new List<string>();
        public List<string> Skills = new List<string>(), Order = new List<string>();
        public string Mine = "";    // the player's own record on the pick
        public int MineRate = -1, MineGames;
        public List<OverlayMatchup> Good = new List<OverlayMatchup>(), Bad = new List<OverlayMatchup>();
        public bool HasItems { get { return Start.Count + Core.Count + Options.Count + Skills.Count > 0; } }
    }

    // What the page (overlay.js) wants on screen. View: "lobby", "select" or "game".
    internal class OverlayModel
    {
        public string View = "", Title = "", Note = "";
        public string AllyTitle = "Your team", EnemyTitle = "Enemy team";
        public List<OverlayRow> Allies = new List<OverlayRow>(), Enemies = new List<OverlayRow>();
        public OverlayDamage AllyDamage, EnemyDamage;
        public OverlayBuild Build;

        public bool IsEmpty { get { return Allies.Count + Enemies.Count == 0 && Build == null && AllyDamage == null && EnemyDamage == null && Note.Length == 0; } }

        public static OverlayModel Parse(string json)
        {
            var root = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(json);
            if (root == null) return null;
            var m = new OverlayModel();
            m.View = Str(root, "view", 10);
            m.Title = Str(root, "title", 40);
            m.Note = Str(root, "note", 90);
            if (Str(root, "allyTitle", 24).Length > 0) m.AllyTitle = Str(root, "allyTitle", 24);
            if (Str(root, "enemyTitle", 24).Length > 0) m.EnemyTitle = Str(root, "enemyTitle", 24);
            m.Allies = Rows(root, "allies");
            m.Enemies = Rows(root, "enemies");
            m.AllyDamage = Damage(root, "allyDamage");
            m.EnemyDamage = Damage(root, "enemyDamage");
            var b = root.ContainsKey("build") ? root["build"] as Dictionary<string, object> : null;
            if (b != null)
            {
                m.Build = new OverlayBuild {
                    Champ = Str(b, "champ", 18), Icon = Str(b, "icon", 300), Role = Str(b, "role", 12), Source = Str(b, "source", 50),
                    Status = Str(b, "status", 60), Done = Flag(b, "done"), Tree = Str(b, "tree", 300), Boots = Str(b, "boots", 300),
                    Runes = Strings(b, "runes", 4, 300), Second = Strings(b, "second", 2, 300), Shards = Strings(b, "shards", 3, 300),
                    Spells = Strings(b, "spells", 2, 300), Start = Strings(b, "start", 3, 300), Core = Strings(b, "core", 4, 300),
                    Options = Strings(b, "options", 5, 300), Skills = Strings(b, "skills", 3, 1), Order = Strings(b, "order", 18, 1),
                    Mine = Str(b, "mine", 50), MineRate = Num(b, "mineRate", -1), MineGames = Math.Max(0, Num(b, "mineGames", 0)),
                    Good = Matchups(b, "good"), Bad = Matchups(b, "bad")
                };
            }
            return m;
        }

        public IEnumerable<string> IconUrls()
        {
            foreach (var list in new[] { Allies, Enemies })
                foreach (var r in list)
                {
                    yield return r.Icon; yield return r.Crest; yield return r.Role;
                    foreach (var u in r.Mains) yield return u;
                }
            if (Build == null) yield break;
            yield return Build.Icon; yield return Build.Tree; yield return Build.Boots;
            foreach (var list in new[] { Build.Runes, Build.Second, Build.Shards, Build.Spells, Build.Start, Build.Core, Build.Options })
                foreach (var u in list) yield return u;
            foreach (var list in new[] { Build.Good, Build.Bad })
                foreach (var x in list) yield return x.Icon;
        }

        private static List<OverlayMatchup> Matchups(Dictionary<string, object> b, string key)
        {
            var result = new List<OverlayMatchup>();
            var list = b.ContainsKey(key) ? b[key] as ArrayList : null;
            if (list == null) return result;
            foreach (var o in list)
            {
                var d = o as Dictionary<string, object>;
                if (d != null && result.Count < 3) result.Add(new OverlayMatchup { Icon = Str(d, "icon", 300), Rate = Num(d, "rate", 0), Here = Flag(d, "here") });
            }
            return result;
        }

        private static List<OverlayRow> Rows(Dictionary<string, object> root, string key)
        {
            var rows = new List<OverlayRow>();
            var list = root.ContainsKey(key) ? root[key] as ArrayList : null;
            if (list == null) return rows;
            foreach (var o in list)
            {
                var d = o as Dictionary<string, object>;
                if (d == null) continue;
                var r = new OverlayRow {
                    Champ = Str(d, "champ", 16), Icon = Str(d, "icon", 300), Crest = Str(d, "crest", 300), Role = Str(d, "role", 300),
                    Name = Str(d, "name", 18), Rank = Str(d, "rank", 20), IsMe = Flag(d, "isMe"), Hidden = Flag(d, "hidden"), Loading = Flag(d, "loading"),
                    Games = Math.Max(0, Num(d, "games", 0)), ChampGames = Math.Max(0, Num(d, "champGames", 0)),
                    WinRate = Num(d, "wr", -1), ChampWinRate = Num(d, "champWr", -1), ChampKda = Str(d, "champKda", 6),
                    Form = Str(d, "form", 10), Mains = Strings(d, "mains", 3, 300)
                };
                var tags = d.ContainsKey("tags") ? d["tags"] as ArrayList : null;
                if (tags != null)
                {
                    foreach (var to in tags)
                    {
                        var td = to as Dictionary<string, object>;
                        if (td == null || r.Tags.Count >= 2) continue;
                        Color c = OverlayPainter.Text;
                        try { if (Str(td, "c", 9).Length > 0) c = ColorTranslator.FromHtml(Str(td, "c", 9)); } catch (Exception ex) { AppLog.Swallowed(ex); }
                        r.Tags.Add(new OverlayTag { Text = Str(td, "t", 10), Color = c });
                    }
                }
                rows.Add(r);
                if (rows.Count >= 5) break;
            }
            return rows;
        }

        private static OverlayDamage Damage(Dictionary<string, object> root, string key)
        {
            var d = root.ContainsKey(key) ? root[key] as Dictionary<string, object> : null;
            if (d == null) return null;
            var r = new OverlayDamage { Physical = Few(d, "p"), Magic = Few(d, "m"), Mixed = Few(d, "x") };
            return r.Total > 0 ? r : null;
        }

        private static int Few(Dictionary<string, object> d, string key) { return Math.Max(0, Math.Min(5, Num(d, key, 0))); }

        private static List<string> Strings(Dictionary<string, object> d, string key, int maxItems, int maxLength)
        {
            var result = new List<string>();
            var list = d.ContainsKey(key) ? d[key] as ArrayList : null;
            if (list == null) return result;
            foreach (var s in list)
            {
                string t = Clip(Convert.ToString(s), maxLength);
                if (t.Length > 0 && result.Count < maxItems) result.Add(t);
            }
            return result;
        }

        private static string Str(Dictionary<string, object> d, string key, int max)
        {
            return d.ContainsKey(key) && d[key] != null ? Clip(Convert.ToString(d[key]), max) : "";
        }

        private static int Num(Dictionary<string, object> d, string key, int fallback)
        {
            if (!d.ContainsKey(key) || d[key] == null) return fallback;
            try { return Convert.ToInt32(d[key]); } catch { return fallback; }
        }

        private static bool Flag(Dictionary<string, object> d, string key)
        {
            return d.ContainsKey(key) && d[key] is bool && (bool)d[key];
        }

        private static string Clip(string s, int max)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Length <= max ? s : max < 2 ? s.Substring(0, max) : s.Substring(0, max - 1) + "…";
        }
    }
}

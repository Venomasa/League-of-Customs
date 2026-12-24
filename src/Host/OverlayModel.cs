using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Drawing;
using System.Web.Script.Serialization;

namespace LoLRandomizer
{
    internal class OverlayTag { public string Text = ""; public Color Color; }

    internal class OverlayRow
    {
        public string Champ = "", Name = "", Rank = "", Icon = "", Crest = "", Role = "", ChampKda = "", Form = "";
        public string Season = "", Average = "", Mastery = ""; // ranked games this season, per minute numbers, points on this champion
        public string Note = ""; // instead of the record: an enemy pick in champion select, whose player the game hides
        public bool IsMe, Hidden, Loading;
        public int Games, ChampGames;
        public int WinRate = -1, ChampWinRate = -1;
        public List<string> Mains = new List<string>(), Roles = new List<string>(), Spells = new List<string>(), Runes = new List<string>();
        public List<OverlayTag> Tags = new List<OverlayTag>();
    }

    // How many champions of a team deal mostly physical, magic or mixed damage.
    internal class OverlayDamage
    {
        public int Physical, Magic, Mixed;
        public int Total { get { return Physical + Magic + Mixed; } }
    }

    // A champion or an item with a win rate, or with a few words (Note) in its place.
    // Here: marked with a frame, such as a champion that is on the enemy team.
    internal class OverlayMatchup { public string Icon = "", Note = ""; public int Rate; public bool Here; }

    internal class OverlayBuild
    {
        public string Champ = "", Icon = "", Role = "", Source = "", Status = "", Tree = "", Boots = "";
        public bool Done, Press;    // Status is a button (Press), what it does is done
        public List<string> Runes = new List<string>(), Second = new List<string>(), Shards = new List<string>();
        public List<string> Spells = new List<string>(), Start = new List<string>(), Core = new List<string>(), Options = new List<string>();
        public List<string> Skills = new List<string>(), Order = new List<string>();
        public List<OverlayTab> Variants = new List<OverlayTab>(); // builds of other styles to choose from, in champion select
        public List<OverlayStep> Path = new List<OverlayStep>(); // the order to buy in, with what each item is built from
        public OverlayMore More;
        public string OptionsTitle = "Then pick what fits";
        public string PathTitle = ""; // "Build path · vs AP, heal" when the enemy picks changed it
        public string Mine = "";    // the player's own record on the pick
        public int MineRate = -1, MineGames;
        public bool HasItems { get { return Start.Count + Core.Count + Options.Count + Skills.Count > 0; } }
    }

    // One item of the build path and the items it is built from.
    internal class OverlayStep { public string Icon = ""; public List<string> Parts = new List<string>(); }

    // The popular builds to choose from, under one button of the Build tab: open, they stand in place of the build.
    internal class OverlayPick { public string Id = "", Note = ""; public bool On; public List<string> Icons = new List<string>(); }

    internal class OverlayPickList { public string Title = ""; public List<OverlayPick> Rows = new List<OverlayPick>(); }

    internal class OverlayMore { public string Label = "", Note = ""; public bool Open; public List<OverlayPickList> Sections = new List<OverlayPickList>(); }

    // A tab, or with an Icon a lane to choose. On: the open one.
    internal class OverlayTab { public string Id = "", Label = "", Icon = ""; public bool On, Own; }

    // Champions or items in a row, with a title. Tone: "good", "bad" or by each win rate.
    internal class OverlayGroup { public string Title = "", Tone = ""; public List<OverlayMatchup> List = new List<OverlayMatchup>(); }

    // A table of champions: number, icon, name, tier, up to three columns. Here: framed. Me: the player's pick.
    internal class OverlayLine
    {
        public string Icon = "", Name = "", Badge = "";
        public Color BadgeColor;
        public int Number, Rate = -1;
        public bool Here, Me;
        public List<string> Cells = new List<string>();
    }

    internal class OverlayList { public string Title = ""; public List<string> Head = new List<string>(); public List<OverlayLine> Rows = new List<OverlayLine>(); }

    // What the page (overlay.js) wants on screen. View: "lobby", "select" or "game".
    internal class OverlayModel
    {
        public string View = "", Title = "", Note = "";
        public string AllyTitle = "Your team", EnemyTitle = "Enemy team";
        public string AllyRank = "", EnemyRank = ""; // average of the team
        public string SuggestTitle = "";
        public List<OverlayMatchup> Suggest = new List<OverlayMatchup>(); // champions to pick
        public bool Details; // a third line for every player
        public List<OverlayRow> Allies = new List<OverlayRow>(), Enemies = new List<OverlayRow>();
        public OverlayDamage AllyDamage, EnemyDamage;
        public OverlayBuild Build;
        public OverlayBuild Strip; // in game: what stays of the build once the game has loaded
        public int Teams;    // in game: how many stand side by side, so every tab is as wide
        public bool Playing; // the game has loaded
        public bool Small;   // only in the settings: the example as it looks from then on
        public List<OverlayTab> Tabs = new List<OverlayTab>(), Lanes = new List<OverlayTab>();
        public List<OverlayGroup> Groups = new List<OverlayGroup>();
        public List<OverlayList> Lists = new List<OverlayList>();
        public List<OverlayGroup> Bans = new List<OverlayGroup>(); // champion select, until your ban is in
        public Dictionary<string, string> Names = new Dictionary<string, string>(); // of the pictures, by their address

        public bool IsEmpty { get { return Allies.Count + Enemies.Count == 0 && Build == null && AllyDamage == null && EnemyDamage == null && Note.Length == 0 && Suggest.Count + Bans.Count + Groups.Count + Lists.Count == 0; } }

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
            m.AllyRank = Str(root, "allyRank", 28);
            m.EnemyRank = Str(root, "enemyRank", 28);
            m.Details = Flag(root, "details");
            m.SuggestTitle = Str(root, "suggestTitle", 46);
            m.Suggest = Matchups(root, "suggest", 7);
            m.Allies = Rows(root, "allies");
            m.Enemies = Rows(root, "enemies");
            m.AllyDamage = Damage(root, "allyDamage");
            m.EnemyDamage = Damage(root, "enemyDamage");
            m.Teams = Num(root, "teams", 0);
            m.Playing = Flag(root, "playing");
            m.Small = Flag(root, "small");
            m.Tabs = TabList(root, "tabs");
            m.Lanes = TabList(root, "lanes");
            foreach (var d in Objects(root, "groups", 6)) m.Groups.Add(new OverlayGroup { Title = Str(d, "title", 46), Tone = Str(d, "tone", 4), List = Matchups(d, "list", 7) });
            foreach (var d in Objects(root, "bans", 2)) m.Bans.Add(new OverlayGroup { Title = Str(d, "title", 40), List = Matchups(d, "list", 6) });
            var names = root.ContainsKey("names") ? root["names"] as Dictionary<string, object> : null;
            if (names != null) foreach (var url in names.Keys) m.Names[Clip(url, 300)] = Str(names, url, 40);
            foreach (var d in Objects(root, "lists", 3))
            {
                var list = new OverlayList { Title = Str(d, "title", 40), Head = Strings(d, "head", 3, 8) };
                foreach (var r in Objects(d, "rows", 24)) // tier list: 20, and your pick from further down
                    list.Rows.Add(new OverlayLine {
                        Icon = Str(r, "icon", 300), Name = Str(r, "name", 18), Badge = Str(r, "badge", 3), BadgeColor = ColorOf(r, "color"), Number = Num(r, "n", 0),
                        Rate = Num(r, "rate", -1), Here = Flag(r, "here"), Me = Flag(r, "me"), Cells = Cells(r)
                    });
                m.Lists.Add(list);
            }
            m.Build = BuildOf(root, "build");
            m.Strip = BuildOf(root, "strip");
            return m;
        }

        public IEnumerable<string> IconUrls()
        {
            foreach (var list in new[] { Allies, Enemies })
                foreach (var r in list)
                {
                    yield return r.Icon; yield return r.Crest; yield return r.Role;
                    foreach (var icons in new[] { r.Mains, r.Roles, r.Spells, r.Runes })
                        foreach (var u in icons) yield return u;
                }
            foreach (var x in Suggest) yield return x.Icon;
            foreach (var x in Lanes) yield return x.Icon;
            foreach (var g in Bans) foreach (var x in g.List) yield return x.Icon;
            foreach (var g in Groups) foreach (var x in g.List) yield return x.Icon;
            foreach (var l in Lists) foreach (var x in l.Rows) yield return x.Icon;
            foreach (var b in new[] { Build, Strip })
            {
                if (b == null) continue;
                yield return b.Icon; yield return b.Tree; yield return b.Boots;
                foreach (var list in new[] { b.Runes, b.Second, b.Shards, b.Spells, b.Start, b.Core, b.Options })
                    foreach (var u in list) yield return u;
                if (b.More != null) foreach (var s in b.More.Sections) foreach (var r in s.Rows) foreach (var u in r.Icons) yield return u;
                foreach (var step in b.Path) { yield return step.Icon; foreach (var u in step.Parts) yield return u; }
            }
        }

        private static OverlayBuild BuildOf(Dictionary<string, object> root, string key)
        {
            var b = root.ContainsKey(key) ? root[key] as Dictionary<string, object> : null;
            if (b == null) return null;
            return new OverlayBuild {
                Champ = Str(b, "champ", 18), Icon = Str(b, "icon", 300), Role = Str(b, "role", 12), Source = Str(b, "source", 50),
                Status = Str(b, "status", 60), Done = Flag(b, "done"), Press = Flag(b, "press"), Tree = Str(b, "tree", 300), Boots = Str(b, "boots", 300),
                Runes = Strings(b, "runes", 4, 300), Second = Strings(b, "second", 2, 300), Shards = Strings(b, "shards", 3, 300),
                Spells = Strings(b, "spells", 2, 300), Start = Strings(b, "start", 3, 300), Core = Strings(b, "core", 4, 300),
                Options = Strings(b, "options", 5, 300), Skills = Strings(b, "skills", 3, 1), Order = Strings(b, "order", 18, 1),
                Mine = Str(b, "mine", 50), MineRate = Num(b, "mineRate", -1), MineGames = Math.Max(0, Num(b, "mineGames", 0)),
                Variants = TabList(b, "variants", 7), More = MoreOf(b),
                PathTitle = Str(b, "pathTitle", 60), OptionsTitle = Str(b, "optionsTitle", 20).Length > 0 ? Str(b, "optionsTitle", 20) : "Then pick what fits",
                Path = Objects(b, "path", 5).Select(d => new OverlayStep { Icon = Str(d, "icon", 300), Parts = Strings(d, "parts", 3, 300) }).Where(x => x.Icon.Length > 0).ToList()
            };
        }

        private static OverlayMore MoreOf(Dictionary<string, object> build)
        {
            var d = build.ContainsKey("more") ? build["more"] as Dictionary<string, object> : null;
            if (d == null) return null;
            return new OverlayMore {
                Label = Str(d, "label", 30), Note = Str(d, "note", 60), Open = Flag(d, "open"),
                Sections = Objects(d, "sections", 2).Select(s => new OverlayPickList {
                    Title = Str(s, "title", 40),
                    Rows = Objects(s, "rows", 5).Select(r => new OverlayPick { Id = Str(r, "id", 12), Note = Str(r, "note", 24), On = Flag(r, "on"), Icons = Strings(r, "icons", 4, 300) }).ToList()
                }).ToList()
            };
        }

        private static IEnumerable<Dictionary<string, object>> Objects(Dictionary<string, object> root, string key, int max)
        {
            var list = root.ContainsKey(key) ? root[key] as ArrayList : null;
            if (list == null) yield break;
            foreach (var o in list)
            {
                var d = o as Dictionary<string, object>;
                if (d == null) continue;
                if (max-- <= 0) yield break;
                yield return d;
            }
        }

        private static List<OverlayTab> TabList(Dictionary<string, object> root, string key, int max = 5)
        {
            var result = new List<OverlayTab>();
            foreach (var d in Objects(root, key, max)) result.Add(new OverlayTab { Own = Flag(d, "own"), Id = Str(d, "id", 12), Label = Str(d, "label", 24), Icon = Str(d, "icon", 300), On = Flag(d, "on") });
            return result;
        }

        // Unlike Strings an empty one keeps its column.
        private static List<string> Cells(Dictionary<string, object> d)
        {
            var result = new List<string>();
            var list = d.ContainsKey("cells") ? d["cells"] as ArrayList : null;
            if (list != null) foreach (var s in list) if (result.Count < 3) result.Add(Clip(Convert.ToString(s), 8));
            return result;
        }

        private static Color ColorOf(Dictionary<string, object> d, string key)
        {
            try { if (Str(d, key, 9).Length > 0) return ColorTranslator.FromHtml(Str(d, key, 9)); } catch (Exception ex) { AppLog.Swallowed(ex); }
            return OverlayPainter.Text;
        }

        private static List<OverlayMatchup> Matchups(Dictionary<string, object> b, string key, int max)
        {
            var result = new List<OverlayMatchup>();
            var list = b.ContainsKey(key) ? b[key] as ArrayList : null;
            if (list == null) return result;
            foreach (var o in list)
            {
                var d = o as Dictionary<string, object>;
                if (d != null && result.Count < max) result.Add(new OverlayMatchup { Icon = Str(d, "icon", 300), Rate = Num(d, "rate", 0), Here = Flag(d, "here"), Note = Str(d, "note", 8) });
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
                    Form = Str(d, "form", 10), Mains = Strings(d, "mains", 3, 300),
                    Season = Str(d, "season", 64), Note = Str(d, "note", 80), Average = Str(d, "average", 18), Mastery = Str(d, "mastery", 16),
                    Roles = Strings(d, "roles", 2, 300), Spells = Strings(d, "spells", 2, 300), Runes = Strings(d, "runes", 2, 300)
                };
                var tags = d.ContainsKey("tags") ? d["tags"] as ArrayList : null;
                if (tags != null)
                {
                    foreach (var to in tags)
                    {
                        var td = to as Dictionary<string, object>;
                        if (td == null || r.Tags.Count >= 3) continue;
                        r.Tags.Add(new OverlayTag { Text = Str(td, "t", 12), Color = ColorOf(td, "c") });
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

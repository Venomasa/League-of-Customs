using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;

namespace LoLRandomizer
{
    // Where the title bar and its buttons are, in pixels of the picture.
    internal struct OverlayButtons { public Rectangle Header, Fold, Close; }

    // Draws the overlay into a bitmap with real transparency. Sizes are for a 1080p game or a 1280x720 client;
    // the window scales them. Knows nothing about windows, so it can be tested by saving the picture.
    internal class OverlayPainter : IDisposable
    {
        public static readonly Color Text = Color.FromArgb(240, 230, 210);
        private static readonly Color Gold = Color.FromArgb(200, 170, 110);
        private static readonly Color GoldLine = Color.FromArgb(120, 90, 40);
        private static readonly Color Muted = Color.FromArgb(163, 160, 148);
        private static readonly Color Blue = Color.FromArgb(79, 195, 247);
        private static readonly Color Red = Color.FromArgb(232, 96, 106);
        private static readonly Color Green = Color.FromArgb(61, 220, 151);
        private static readonly Color Physical = Color.FromArgb(226, 140, 74);
        private static readonly Color Magic = Color.FromArgb(122, 142, 255);
        private static readonly Color Mixed = Color.FromArgb(205, 200, 185);
        private static readonly Color SkillQ = Color.FromArgb(79, 195, 247), SkillW = Color.FromArgb(61, 220, 151);
        private static readonly Color SkillE = Color.FromArgb(242, 166, 90), SkillR = Color.FromArgb(232, 96, 106);

        public const int GameWidth = 660, SideWidth = 304;
        private const int Shadow = 8, HeaderH = 32, Pad = 12;

        private readonly Font _title = Px("Segoe UI Semibold", 13), _name = Px("Segoe UI Semibold", 14), _body = Px("Segoe UI", 12);
        private readonly Font _strong = Px("Segoe UI Semibold", 12), _small = Px("Segoe UI", 11), _tag = Px("Segoe UI Semibold", 10);
        private static readonly StringFormat Tight = MakeFormat(false), TightEllipsis = MakeFormat(true);

        private Graphics _g;

        private static Font Px(string family, float size) { return new Font(family, size, FontStyle.Regular, GraphicsUnit.Pixel); }

        private static StringFormat MakeFormat(bool ellipsis)
        {
            var f = new StringFormat(StringFormat.GenericTypographic);
            f.FormatFlags |= StringFormatFlags.NoWrap | StringFormatFlags.MeasureTrailingSpaces;
            if (ellipsis) f.Trimming = StringTrimming.EllipsisCharacter;
            return f;
        }

        // The result includes a soft shadow of ShadowSize(scale) pixels on every side.
        public static int ShadowSize(float scale) { return (int)Math.Ceiling(Shadow * scale); }

        // collapsed: only the title bar. hint: small text on the right of the title (the hotkeys in game).
        public Bitmap Render(OverlayModel m, float scale, bool collapsed, bool moving, string hint, out OverlayButtons buttons)
        {
            bool game = m.View == "game";
            int width = collapsed ? 212 : IsWide(m) ? GameWidth : SideWidth;
            int height;
            using (var probe = new Bitmap(1, 1, PixelFormat.Format32bppPArgb))
            using (_g = Graphics.FromImage(probe))
            {
                _g.TextRenderingHint = TextRenderingHint.AntiAlias;
                height = collapsed ? HeaderH : Content(m, width);
            }

            int s = ShadowSize(scale);
            var bmp = new Bitmap((int)Math.Ceiling(width * scale) + s * 2, (int)Math.Ceiling(height * scale) + s * 2, PixelFormat.Format32bppPArgb);
            using (_g = Graphics.FromImage(bmp))
            {
                _g.SmoothingMode = SmoothingMode.AntiAlias;
                _g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                _g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                _g.TextRenderingHint = TextRenderingHint.AntiAlias;
                _g.TranslateTransform(s, s);
                _g.ScaleTransform(scale, scale);
                Panel(width, height, moving);
                Header(m, width, collapsed, moving, hint, game);
                if (!collapsed) Content(m, width);
            }
            _g = null;
            int bh = (int)(HeaderH * scale), bw = (int)(28 * scale);
            buttons = new OverlayButtons {
                Header = new Rectangle(s, s, (int)(width * scale), bh),
                Fold = new Rectangle(s + (int)((width - 58) * scale), s, bw, bh),
                Close = new Rectangle(s + (int)((width - 30) * scale), s, bw, bh)
            };
            return bmp;
        }

        private void Panel(int w, int h, bool moving)
        {
            for (int i = Shadow; i > 0; i--)
                using (var path = Rounded(-i, -i + 2, w + i * 2, h + i * 2 - 2, 6 + i))
                using (var b = new SolidBrush(Color.FromArgb(9, 0, 0, 0))) _g.FillPath(b, path);
            using (var path = Rounded(0, 0, w, h, 6))
            using (var bg = new LinearGradientBrush(new Rectangle(0, 0, w, Math.Max(1, h)), Color.FromArgb(244, 14, 23, 34), Color.FromArgb(244, 6, 11, 18), 90f))
                _g.FillPath(bg, path);
            using (var path = Rounded(.5f, .5f, w - 1, h - 1, 6))
            using (var pen = new Pen(moving ? Text : GoldLine, moving ? 1.6f : 1f))
            {
                if (moving) pen.DashStyle = DashStyle.Dash;
                _g.DrawPath(pen, path);
            }
        }

        private void Header(OverlayModel m, int w, bool collapsed, bool moving, string hint, bool game)
        {
            // The app's mark: a small gold diamond.
            var c = new PointF(Pad + 5, HeaderH / 2f);
            using (var b = new SolidBrush(Gold)) _g.FillPolygon(b, new[] { new PointF(c.X, c.Y - 5), new PointF(c.X + 5, c.Y), new PointF(c.X, c.Y + 5), new PointF(c.X - 5, c.Y) });
            Write(m.Title.Length > 0 ? m.Title : "League of Customs", _title, Text, Pad + 17, 8);
            string title = m.Title.Length > 0 ? m.Title : "League of Customs";
            float room = w - 66 - (Pad + 17 + Width(title, _title) + 14);
            if (game && !collapsed && Width(hint, _small) <= room) WriteRight(hint, _small, moving ? Text : Muted, w - 66, 9);
            using (var p = new Pen(Gold, 1.8f) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
            {
                float x = w - 44, y = HeaderH / 2f + (collapsed ? -2 : 2), d = collapsed ? 4 : -4;
                _g.DrawLines(p, new[] { new PointF(x - 4.5f, y), new PointF(x, y + d), new PointF(x + 4.5f, y) });
                x = w - 17; y = HeaderH / 2f;
                _g.DrawLine(p, x - 4, y - 4, x + 4, y + 4);
                _g.DrawLine(p, x + 4, y - 4, x - 4, y + 4);
            }
            if (!collapsed) Line(1, HeaderH, w - 1, Color.FromArgb(70, GoldLine));
        }

        // In game both teams stand side by side. With one of them, or only the build, a narrow column is enough.
        private static bool IsWide(OverlayModel m) { return m.View == "game" && m.Allies.Count > 0 && m.Enemies.Count > 0; }

        // Returns the height of the whole panel.
        private int Content(OverlayModel m, int w)
        {
            int y = HeaderH + 8;
            if (IsWide(m))
            {
                int col = (w - Pad * 3) / 2;
                int a = Team(m.Allies, m.AllyTitle, m.AllyDamage, Blue, Pad, y, col), b = Team(m.Enemies, m.EnemyTitle, m.EnemyDamage, Red, Pad * 2 + col, y, col);
                y = Math.Max(a, b);
                if (m.Build != null) y = GameBuild(m.Build, y + 4, w);
                return y + 8;
            }
            if (m.View == "lobby")
            {
                if (m.Allies.Count > 0) y = Party(m.Allies, m.AllyTitle, Blue, y, w);
                if (m.Enemies.Count > 0) y = Party(m.Enemies, m.EnemyTitle, Red, y + 6, w);
                if (m.Note.Length > 0) y = NoteLine(m.Note, y, w);
                return y + 6;
            }
            if (m.Build != null) y = SideBuild(m.Build, y, w);
            if (m.Note.Length > 0) y = NoteLine(m.Note, y, w);
            bool select = m.View == "select";
            if (ShowsTeam(m.Allies, m.AllyDamage)) y = Team(select ? Known(m.Allies) : m.Allies, m.AllyTitle, m.AllyDamage, Blue, Pad, y + 2, w - Pad * 2);
            if (ShowsTeam(m.Enemies, m.EnemyDamage)) y = Team(select ? Known(m.Enemies) : m.Enemies, m.EnemyTitle, m.EnemyDamage, Red, Pad, y + 6, w - Pad * 2);
            return y + 8;
        }

        private static bool ShowsTeam(List<OverlayRow> rows, OverlayDamage damage) { return damage != null || Known(rows).Count > 0; }

        // Champion select: the client already shows the picks. A row is only worth its space with a player behind it.
        private static List<OverlayRow> Known(List<OverlayRow> rows)
        {
            return rows.FindAll(r => !r.Hidden && (r.Rank.Length > 0 || r.Games > 0));
        }

        private int NoteLine(string note, int y, int w)
        {
            WriteIn(note, _body, Muted, Pad, y, w - Pad * 2);
            return y + 22;
        }

        // ---- teams ----
        private int Team(List<OverlayRow> rows, string title, OverlayDamage damage, Color accent, int x, int y, int w)
        {
            using (var b = new SolidBrush(accent)) _g.FillRectangle(b, x, y + 3, 3, 11);
            Write(title, _strong, accent, x + 9, y);
            if (damage != null)
            {
                y += 20;
                int dx = x, n = 0, gap = 3, seg = (w - gap * 4) / 5;
                foreach (var part in new[] { new { N = damage.Physical, C = Physical }, new { N = damage.Magic, C = Magic }, new { N = damage.Mixed, C = Mixed } })
                    for (int i = 0; i < part.N && n < 5; i++, n++, dx += seg + gap) Fill(part.C, dx, y, seg, 5, 2);
                for (; n < 5; n++, dx += seg + gap) Fill(Color.FromArgb(26, 255, 255, 255), dx, y, seg, 5, 2);
                y += 10;
                float tx = x;
                tx = Legend(damage.Physical, "physical", Physical, tx, y);
                tx = Legend(damage.Magic, "magic", Magic, tx, y);
                Legend(damage.Mixed, "mixed", Mixed, tx, y);
            }
            y += 21;
            for (int i = 0; i < rows.Count; i++, y += 48) PlayerRow(rows[i], x, y, w, accent, i > 0);
            return y;
        }

        private float Legend(int n, string label, Color c, float x, float y)
        {
            if (n == 0) return x;
            Fill(c, x, y + 4, 7, 7, 3);
            string t = n + " " + label;
            Write(t, _small, Muted, x + 11, y);
            return x + 11 + Width(t, _small) + 14;
        }

        private void PlayerRow(OverlayRow r, int x, int y, int w, Color accent, bool line)
        {
            if (line) Line(x, y - 1, x + w, Color.FromArgb(18, 255, 255, 255));
            if (r.IsMe) Fill(Color.FromArgb(24, 200, 170, 110), x, y + 1, w, 45, 4);
            Icon(r.Icon, x + 4, y + 5, 36, 4, GoldLine);
            if (r.Role.Length > 0) RoleBadge(r.Role, x + 28, y + 29);
            float tx = x + 50, right = x + w - 4;

            // Line 1: champion, player, rank.
            float rank = right;
            if (r.Rank.Length > 0)
            {
                rank -= Width(r.Rank, _body);
                Write(r.Rank, _body, Gold, rank, y + 5);
                var crest = OverlayIcons.Get(r.Crest);
                if (crest != null) { rank -= 23; _g.DrawImage(crest, rank, y + 5, 17, 17); }
            }
            string who = r.IsMe ? "You" : r.Name;
            if (r.Champ.Length == 0) WriteIn(who, _name, Text, tx, y + 3, rank - tx - 6); // nothing picked yet
            else
            {
                Write(r.Champ, _name, Text, tx, y + 3);
                float nx = tx + Width(r.Champ, _name) + 7;
                WriteIn(who, _body, Muted, nx, y + 5, rank - nx - 6);
            }

            // Line 2: the record on this champion, tags on the right.
            float ly = y + 25, tagX = right;
            for (int i = r.Tags.Count - 1; i >= 0; i--)
            {
                float tw = Width(r.Tags[i].Text, _tag) + 10;
                tagX -= tw;
                Fill(Color.FromArgb(40, r.Tags[i].Color), tagX, ly + 1, tw, 15, 3);
                Write(r.Tags[i].Text, _tag, r.Tags[i].Color, tagX + 5, ly + 2);
                tagX -= 4;
            }
            if (r.Hidden) Write("Name hidden by the game", _body, Muted, tx, ly);
            else if (r.ChampGames > 0 && r.ChampWinRate >= 0)
            {
                float sx = RateBar(r.ChampWinRate, r.ChampGames, tx, ly);
                string games = r.ChampGames + (r.ChampGames == 1 ? " game" : " games"), kda = r.ChampKda.Length > 0 ? ", " + r.ChampKda + " KDA" : "";
                WriteIn(Width(games + kda, _body) < tagX - sx - 4 ? games + kda : games, _body, Muted, sx, ly, tagX - sx - 4);
            }
            else if (r.Loading) Write("Loading recent games...", _body, Muted, tx, ly);
            else if (r.Games > 0 && r.Champ.Length == 0)
            {
                float sx = RateBar(r.WinRate, r.Games, tx, ly);
                WriteIn("last " + r.Games + (r.Games == 1 ? " game" : " games"), _body, Muted, sx, ly, tagX - sx - 4);
            }
            else if (r.Games > 0)
            {
                string games = r.Games + (r.Games == 1 ? " game" : " games"), text = "Not played in the last " + games;
                WriteIn(Width(text, _body) < tagX - tx - 4 ? text : "0 of " + games, _body, Muted, tx, ly, tagX - tx - 4);
            }
            else WriteIn("No recent games found", _body, Muted, tx, ly, tagX - tx - 4);
        }

        private float RateBar(int rate, int games, float x, float y)
        {
            Color c = RateColor(rate, games);
            Fill(Color.FromArgb(34, 255, 255, 255), x, y + 6, 38, 5, 2);
            if (rate > 0) Fill(c, x, y + 6, Math.Max(4, 38f * Math.Min(100, rate) / 100f), 5, 2);
            Write(rate + "%", _strong, c, x + 44, y);
            return x + 44 + Width(rate + "%", _strong) + 7;
        }

        private static Color RateColor(int rate, int games)
        {
            if (games < 5) return Text; // too few games to call it good or bad
            return rate >= 55 ? Green : rate <= 45 ? Red : Text;
        }

        // Lobby: no champions yet, so the player comes first.
        private int Party(List<OverlayRow> rows, string title, Color accent, int y, int w)
        {
            using (var b = new SolidBrush(accent)) _g.FillRectangle(b, Pad, y + 3, 3, 11);
            Write(title, _strong, accent, Pad + 9, y);
            y += 22;
            for (int i = 0; i < rows.Count; i++, y += 56)
            {
                var r = rows[i];
                int x = Pad, right = w - Pad;
                if (i > 0) Line(x, y - 1, right, Color.FromArgb(18, 255, 255, 255));
                if (r.IsMe) Fill(Color.FromArgb(24, 200, 170, 110), x, y + 1, w - Pad * 2, 53, 4);
                var crest = OverlayIcons.Get(r.Crest.Length > 0 ? r.Crest : r.Icon);
                if (crest != null) _g.DrawImage(crest, x + 6, y + 10, 34, 34);
                float mx = right - 4;
                for (int k = r.Mains.Count - 1; k >= 0; k--) { mx -= 24; Icon(r.Mains[k], mx, y + 6, 22, 3, GoldLine); }
                WriteIn(r.Name.Length > 0 ? r.Name : r.Champ, _name, Text, x + 50, y + 3, mx - x - 56);
                WriteIn(r.Rank, _body, Gold, x + 50, y + 20, mx - x - 56);
                if (r.Games > 0 && r.WinRate >= 0)
                {
                    float fx = x + 50;
                    foreach (char g in r.Form) { Fill(g == 'W' ? Green : Red, fx, y + 41, 7, 7, 2); fx += 9; }
                    string t = r.WinRate + "%";
                    Write(t, _strong, RateColor(r.WinRate, r.Games), fx + 5, y + 36);
                    Write("of " + r.Games + (r.Games == 1 ? " game" : " games"), _body, Muted, fx + 5 + Width(t, _strong) + 5, y + 36);
                }
                else if (r.Loading) Write("Loading recent games...", _body, Muted, x + 50, y + 36);
                else if (r.Rank != "Bot") Write("No recent games found", _body, Muted, x + 50, y + 36);
            }
            return y;
        }

        // ---- builds ----
        private int SideBuild(OverlayBuild b, int y, int w)
        {
            Icon(b.Icon, Pad, y, 42, 4, GoldLine);
            Write(b.Champ, _name, Text, Pad + 52, y + 2);
            if (b.Role.Length > 0) Write(b.Role, _body, Muted, Pad + 52 + Width(b.Champ, _name) + 7, y + 4);
            WriteIn(b.Source, _small, Muted, Pad + 52, y + 22, w - Pad * 2 - 52);
            y += 50;
            if (b.Mine.Length > 0)
            {
                float mx = Pad;
                if (b.MineRate >= 0) mx = RateBar(b.MineRate, b.MineGames, mx, y);
                WriteIn(b.Mine, _body, Muted, mx, y, w - Pad - mx);
                y += 24;
            }
            if (b.Runes.Count > 0)
            {
                float x = Pad;
                Icon(b.Runes[0], x, y, 36, 0, Color.Empty); x += 42;
                for (int i = 1; i < b.Runes.Count; i++) { Icon(b.Runes[i], x, y + 7, 22, 0, Color.Empty); x += 26; }
                x += 8;
                using (var p = new Pen(Color.FromArgb(40, 255, 255, 255))) _g.DrawLine(p, x - 4, y + 8, x - 4, y + 28);
                x += 4;
                if (b.Tree.Length > 0) { Icon(b.Tree, x, y + 9, 18, 0, Color.Empty); x += 24; }
                foreach (var u in b.Second) { Icon(u, x, y + 7, 22, 0, Color.Empty); x += 26; }
                x += 5;
                foreach (var u in b.Shards) { Icon(u, x, y + 11, 14, 0, Color.Empty); x += 17; }
                y += 44;
            }
            if (b.Spells.Count + b.Start.Count > 0)
            {
                float x = Pad;
                if (b.Spells.Count > 0) x = Group("Spells", b.Spells, "", x, y, 28) + 18;
                if (b.Start.Count > 0) Group("Start", b.Start, "", x, y, 28);
                y += 52;
            }
            if (b.Core.Count > 0) { Group("Core", b.Core, b.Boots, Pad, y, 28); y += 52; }
            if (b.Options.Count > 0) { Group("Then pick what fits", b.Options, "", Pad, y, 28); y += 52; }
            if (b.Skills.Count > 0) { MaxOrder(b.Skills, Pad, y); y += 28; }
            if (b.Order.Count >= 6) y = Levels(b.Order, Pad, y, w - Pad * 2);
            y = Matchups(b, y, w);
            if (b.Status.Length > 0)
            {
                Fill(b.Done ? Color.FromArgb(30, Green) : Color.FromArgb(16, 255, 255, 255), Pad, y, w - Pad * 2, 24, 4);
                WriteIn(b.Status, _body, b.Done ? Green : Muted, Pad + 9, y + 4, w - Pad * 2 - 18);
                y += 32;
            }
            Line(Pad, y, w - Pad, Color.FromArgb(24, 255, 255, 255));
            return y + 6;
        }

        private int GameBuild(OverlayBuild b, int y, int w)
        {
            Line(Pad, y, w - Pad, Color.FromArgb(70, GoldLine));
            y += 9;
            float x = Pad;
            if (b.Start.Count > 0) x = Group("Start", b.Start, "", x, y, 28) + 20;
            if (b.Core.Count > 0) x = Group("Core", b.Core, b.Boots, x, y, 28) + 20;
            if (b.Options.Count > 0) Group("Then pick what fits", b.Options, "", x, y, 28);
            if (b.Skills.Count > 0)
            {
                float room = Width("Max", _body) + 6 + b.Skills.Count * 24 + (b.Skills.Count - 1) * 12;
                MaxOrder(b.Skills, w - Pad - room, y + 20);
            }
            if (b.HasItems) y += 54;
            if (b.Order.Count >= 6) y = Levels(b.Order, Pad, y, w - Pad * 2);
            return Matchups(b, y, w);
        }

        // Which skill at every level.
        private int Levels(List<string> order, int x, int y, int w)
        {
            float gap = w > 400 ? 4 : 2, cell = (w + gap) / 18f;
            for (int i = 0; i < order.Count; i++)
            {
                float cx = x + i * cell;
                Color c = order[i] == "Q" ? SkillQ : order[i] == "W" ? SkillW : order[i] == "E" ? SkillE : SkillR;
                Fill(Color.FromArgb(38, c), cx, y, cell - gap, 20, 3);
                Write(order[i], _strong, c, cx + (cell - gap - Width(order[i], _strong)) / 2, y + 2);
                string lv = (i + 1).ToString();
                Write(lv, _tag, Muted, cx + (cell - gap - Width(lv, _tag)) / 2, y + 22);
            }
            return y + 40;
        }

        // Win rate of the pick against the champions it meets most clearly well or badly.
        private int Matchups(OverlayBuild b, int y, int w)
        {
            if (b.Good.Count + b.Bad.Count == 0) return y;
            float x = Pad;
            if (b.Good.Count > 0) { MatchupGroup("Good against", b.Good, Green, x, y); x += w > 400 ? 150 : (w - Pad * 2) / 2f; }
            if (b.Bad.Count > 0) MatchupGroup("Hard against", b.Bad, Red, x, y);
            return y + 66;
        }

        private void MatchupGroup(string label, List<OverlayMatchup> list, Color c, float x, float y)
        {
            Write(label, _small, Muted, x, y);
            foreach (var m in list)
            {
                Icon(m.Icon, x, y + 17, 30, 3, GoldLine);
                if (m.Here) // on the enemy team right now
                    using (var path = Rounded(x - 1, y + 16, 32, 32, 4))
                    using (var p = new Pen(c, 2f)) _g.DrawPath(p, path);
                string t = m.Rate + "%";
                Write(t, _tag, c, x + (30 - Width(t, _tag)) / 2, y + 49);
                x += 40;
            }
        }

        // A small label with icons below it. first: boots, in front of the others.
        private float Group(string label, List<string> icons, string first, float x, float y, int size)
        {
            Write(label, _small, Muted, x, y);
            float start = x;
            if (first.Length > 0) { Icon(first, x, y + 17, size, 3, GoldLine); x += size + 4; }
            foreach (var u in icons) { Icon(u, x, y + 17, size, 3, GoldLine); x += size + 4; }
            return Math.Max(x - 4, start + Width(label, _small));
        }

        private void MaxOrder(List<string> skills, float x, float y)
        {
            Write("Max", _body, Muted, x, y + 2);
            x += Width("Max", _body) + 6;
            for (int i = 0; i < skills.Count; i++)
            {
                Color c = skills[i] == "Q" ? SkillQ : skills[i] == "W" ? SkillW : skills[i] == "E" ? SkillE : SkillR;
                Fill(Color.FromArgb(38, c), x, y, 22, 21, 3);
                Write(skills[i], _strong, c, x + (22 - Width(skills[i], _strong)) / 2, y + 2);
                x += 24;
                if (i < skills.Count - 1)
                {
                    using (var p = new Pen(Muted, 1.4f)) _g.DrawLines(p, new[] { new PointF(x + 2, y + 7), new PointF(x + 6, y + 10.5f), new PointF(x + 2, y + 14) });
                    x += 12;
                }
            }
        }

        // ---- small pieces ----
        private void RoleBadge(string url, float x, float y)
        {
            var img = OverlayIcons.Get(url);
            if (img == null) return;
            Fill(Color.FromArgb(235, 8, 13, 20), x, y, 16, 16, 8);
            _g.DrawImage(img, x + 3, y + 3, 10, 10);
        }

        private void Icon(string url, float x, float y, float size, float radius, Color frame)
        {
            var img = OverlayIcons.Get(url);
            if (radius <= 0) // runes: no frame, no placeholder
            {
                if (img != null) _g.DrawImage(img, x, y, size, size);
                return;
            }
            using (var path = Rounded(x, y, size, size, radius))
            {
                if (img == null) using (var b = new SolidBrush(Color.FromArgb(22, 255, 255, 255))) _g.FillPath(b, path);
                else
                    using (var b = new TextureBrush(img, WrapMode.Clamp))
                    {
                        b.TranslateTransform(x, y);
                        b.ScaleTransform(size / img.Width, size / img.Height);
                        _g.FillPath(b, path);
                    }
                using (var p = new Pen(frame)) _g.DrawPath(p, path);
            }
        }

        private void Fill(Color c, float x, float y, float w, float h, float radius)
        {
            using (var path = Rounded(x, y, w, h, Math.Min(radius, Math.Min(w, h) / 2)))
            using (var b = new SolidBrush(c)) _g.FillPath(b, path);
        }

        private void Line(float x1, float y, float x2, Color c)
        {
            using (var p = new Pen(c)) _g.DrawLine(p, x1, y + .5f, x2, y + .5f);
        }

        private float Width(string s, Font f) { return s.Length == 0 ? 0 : _g.MeasureString(s, f, PointF.Empty, Tight).Width; }

        private void Write(string s, Font f, Color c, float x, float y)
        {
            using (var b = new SolidBrush(c)) _g.DrawString(s, f, b, x, y, Tight);
        }

        private void WriteRight(string s, Font f, Color c, float right, float y) { Write(s, f, c, right - Width(s, f), y); }

        // Cut with an ellipsis when it does not fit.
        private void WriteIn(string s, Font f, Color c, float x, float y, float w)
        {
            if (s.Length == 0 || w < 14) return;
            using (var b = new SolidBrush(c)) _g.DrawString(s, f, b, new RectangleF(x, y, w, f.Size * 1.6f), TightEllipsis);
        }

        private static GraphicsPath Rounded(float x, float y, float w, float h, float r)
        {
            var path = new GraphicsPath();
            float d = r * 2;
            if (d < .5f) { path.AddRectangle(new RectangleF(x, y, w, h)); return path; }
            path.AddArc(x, y, d, d, 180, 90);
            path.AddArc(x + w - d, y, d, d, 270, 90);
            path.AddArc(x + w - d, y + h - d, d, d, 0, 90);
            path.AddArc(x, y + h - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        // The picture for the settings page, as a data address. done: every icon was there.
        public static string Preview(OverlayModel m, string hint, out bool done)
        {
            done = true;
            foreach (var u in m.IconUrls()) if (u.Length > 0 && OverlayIcons.Get(u) == null) done = false;
            OverlayButtons buttons;
            using (var painter = new OverlayPainter())
            using (var bmp = painter.Render(m, 1f, false, false, hint, out buttons))
            using (var stream = new System.IO.MemoryStream())
            {
                bmp.Save(stream, ImageFormat.Png);
                return "data:image/png;base64," + Convert.ToBase64String(stream.ToArray());
            }
        }

        public void Dispose()
        {
            foreach (var f in new[] { _title, _name, _body, _strong, _small, _tag }) f.Dispose();
        }
    }
}

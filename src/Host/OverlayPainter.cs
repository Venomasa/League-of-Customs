using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;

namespace LoLRandomizer
{
    // Full, only the build as a strip (in game), or only the title bar.
    internal enum OverlayLook { Full, Small, Folded }

    // Something in the panel to press: "import", "tab", "lane", "variant", "popular" or "pick" with its id.
    internal struct OverlaySpot { public RectangleF Area; public string Action, Value; }

    // A picture whose name shows while the mouse is on it.
    internal class OverlayTip { public RectangleF Area; public string Text; }

    // Where the title bar and the buttons are, in pixels of the picture. Resize: empty when there is none.
    internal class OverlayButtons
    {
        public Rectangle Header, Fold, Close, Resize, Tabs, Lock; // Lock: only while it is being moved in game
        public List<OverlaySpot> Spots = new List<OverlaySpot>();
        public List<OverlayTip> Tips = new List<OverlayTip>();

        public OverlayTip TipAt(Point p) { return Tips.FindLast(t => t.Area.Contains(p)); }

        public OverlaySpot? SpotAt(Point p)
        {
            foreach (var s in Spots) if (s.Area.Contains(p)) return s;
            return null;
        }
    }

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

        public const int GameWidth = 780, SideWidth = 304, SmallWidth = 312;
        private const int Shadow = 8, HeaderH = 32, Pad = 12, DetailRow = 65;

        private readonly Font _title = Px("Segoe UI Semibold", 13), _name = Px("Segoe UI Semibold", 14), _body = Px("Segoe UI", 12);
        private readonly Font _strong = Px("Segoe UI Semibold", 12), _small = Px("Segoe UI", 11), _tag = Px("Segoe UI Semibold", 10);
        private static readonly StringFormat Tight = MakeFormat(false), TightEllipsis = MakeFormat(true);

        private Graphics _g;
        private readonly List<OverlaySpot> _spots = new List<OverlaySpot>(); // at scale 1
        private readonly List<OverlayTip> _tips = new List<OverlayTip>(); // the same
        private Dictionary<string, string> _names = new Dictionary<string, string>();
        public Point? Mouse; // on the picture: the name of what is under it is drawn too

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

        // The size at scale 1, without the shadow.
        public Size Measure(OverlayModel m, OverlayLook look)
        {
            if (look == OverlayLook.Folded) return new Size(212, HeaderH);
            int width = look == OverlayLook.Small ? SmallWidth : WidthOf(m);
            using (var probe = new Bitmap(1, 1, PixelFormat.Format32bppPArgb))
            using (_g = Graphics.FromImage(probe))
            {
                _g.TextRenderingHint = TextRenderingHint.AntiAlias;
                return new Size(width, look == OverlayLook.Small ? SmallBuild(m.Strip) : Content(m, width));
            }
        }

        // Whether there is enough of a build for the strip.
        public static bool HasSmall(OverlayModel m) { return m.View == "game" && m.Strip != null && (m.Strip.HasItems || m.Strip.Order.Count >= 6); }

        // hint: small text on the right of the title (the hotkeys in game).
        public Bitmap Render(OverlayModel m, float scale, OverlayLook look, bool moving, string hint, out OverlayButtons buttons)
        {
            bool game = m.View == "game";
            bool collapsed = look == OverlayLook.Folded, resize = !collapsed && HasSmall(m);
            var full = Measure(m, look);
            _spots.Clear();
            _tips.Clear();
            _names = m.Names;
            int width = full.Width, height = full.Height;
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
                Header(m, width, look, resize, moving, hint, game);
                if (look == OverlayLook.Small) SmallBuild(m.Strip);
                else if (!collapsed) Content(m, width);
                if (Mouse != null)
                {
                    var at = new PointF((Mouse.Value.X - s) / scale, (Mouse.Value.Y - s) / scale);
                    var tip = _tips.FindLast(t => t.Area.Contains(at));
                    if (tip != null) NameTag(tip, width, height);
                }
            }
            _g = null;
            int bh = (int)(HeaderH * scale), bw = (int)(28 * scale);
            buttons = new OverlayButtons {
                Header = new Rectangle(s, s, (int)(width * scale), bh),
                Fold = new Rectangle(s + (int)((width - 58) * scale), s, bw, bh),
                Close = new Rectangle(s + (int)((width - 30) * scale), s, bw, bh),
                Resize = resize ? new Rectangle(s + (int)((width - 86) * scale), s, bw, bh) : Rectangle.Empty,
                Lock = _lock.IsEmpty ? Rectangle.Empty : Rectangle.Round(new RectangleF(s + _lock.X * scale, s + _lock.Y * scale, _lock.Width * scale, _lock.Height * scale))
            };
            foreach (var p in _spots) buttons.Spots.Add(new OverlaySpot { Action = p.Action, Value = p.Value, Area = new RectangleF(s + p.Area.X * scale, s + p.Area.Y * scale, p.Area.Width * scale, p.Area.Height * scale) });
            foreach (var t in _tips) buttons.Tips.Add(new OverlayTip { Text = t.Text, Area = new RectangleF(s + t.Area.X * scale, s + t.Area.Y * scale, t.Area.Width * scale, t.Area.Height * scale) });
            foreach (var p in buttons.Spots)
                if (p.Action == "tab") buttons.Tabs = buttons.Tabs.IsEmpty ? Rectangle.Truncate(p.Area) : Rectangle.Union(buttons.Tabs, Rectangle.Truncate(p.Area));
            return bmp;
        }

        // Above the picture, or under it at the top of the panel; always inside the panel.
        private void NameTag(OverlayTip tip, int w, int h)
        {
            const int high = 22;
            float tw = Math.Min(Width(tip.Text, _body) + 16, w - 12);
            float x = Math.Max(6, Math.Min(w - 6 - tw, tip.Area.X + (tip.Area.Width - tw) / 2)), y = tip.Area.Y - high - 3;
            if (y < HeaderH + 2) y = Math.Min(h - high - 2, tip.Area.Bottom + 3);
            Fill(Color.FromArgb(252, 3, 8, 14), x, y, tw, high, 4);
            using (var path = Rounded(x, y, tw, high, 4))
            using (var pen = new Pen(Gold)) _g.DrawPath(pen, path);
            WriteIn(tip.Text, _body, Text, x + 8, y + 3, tw - 14);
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

        private RectangleF _lock; // the Lock button of the last header, at scale 1

        private void Header(OverlayModel m, int w, OverlayLook look, bool resize, bool moving, string hint, bool game)
        {
            bool collapsed = look == OverlayLook.Folded;
            int side = resize ? 94 : 66;
            // While it is being moved in game: a button to lock it where it is, so the key is not the only way.
            _lock = RectangleF.Empty;
            if (moving && game)
            {
                const string label = "Lock";
                float lw = Width(label, _strong) + 20, lx = w - side - lw;
                _lock = new RectangleF(lx, 5, lw, HeaderH - 10);
                Fill(Gold, lx, 5, lw, HeaderH - 10, 4);
                Write(label, _strong, Color.FromArgb(16, 20, 26), lx + 10, 8);
                side += (int)lw + 8;
            }
            // The app's mark: a small gold diamond.
            var c = new PointF(Pad + 5, HeaderH / 2f);
            using (var b = new SolidBrush(Gold)) _g.FillPolygon(b, new[] { new PointF(c.X, c.Y - 5), new PointF(c.X + 5, c.Y), new PointF(c.X, c.Y + 5), new PointF(c.X - 5, c.Y) });
            string title = m.Title.Length > 0 ? m.Title : "League of Customs";
            float titleRoom = w - side - (Pad + 17) - 6;
            // "Champion select: Ranked Solo/Duo" is too long: the mode alone, not a cut name.
            int colon = title.IndexOf(": ");
            if (colon > 0 && Width(title, _title) > titleRoom) title = title.Substring(colon + 2);
            WriteIn(title, _title, Text, Pad + 17, 8, titleRoom);
            float room = w - side - (Pad + 17 + Width(title, _title) + 14);
            // As many of the keys as there is room for, the first ones first.
            for (int cut; Width(hint, _small) > room && (cut = hint.LastIndexOf("   ")) > 0; ) hint = hint.Substring(0, cut);
            if (game && !collapsed && Width(hint, _small) <= room) WriteRight(hint, _small, moving ? Text : Muted, w - side, 9);
            using (var p = new Pen(Gold, 1.8f) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
            {
                if (resize) // a large window, or a strip
                {
                    bool grow = look == OverlayLook.Small;
                    using (var box = Rounded(w - 77, HeaderH / 2f - (grow ? 5 : 3), 11, grow ? 10 : 6, 1.5f))
                    using (var thin = new Pen(Gold, 1.5f)) _g.DrawPath(thin, box);
                }
                float x = w - 44, y = HeaderH / 2f + (collapsed ? -2 : 2), d = collapsed ? 4 : -4;
                _g.DrawLines(p, new[] { new PointF(x - 4.5f, y), new PointF(x, y + d), new PointF(x + 4.5f, y) });
                x = w - 17; y = HeaderH / 2f;
                _g.DrawLine(p, x - 4, y - 4, x + 4, y + 4);
                _g.DrawLine(p, x + 4, y - 4, x - 4, y + 4);
            }
            if (!collapsed) Line(1, HeaderH, w - 1, Color.FromArgb(70, GoldLine));
        }

        // In game both teams stand side by side, and the other tabs are as wide. With one of them, or only the build, a narrow column is enough.
        private static int WidthOf(OverlayModel m)
        {
            if (m.View == "game" && m.Teams > 1) return GameWidth;
            return m.View == "game" && m.Teams == 1 ? (GameWidth + Pad) / 2 : SideWidth; // one team as wide as in the big one
        }

        private static bool IsWide(OverlayModel m) { return m.View == "game" && m.Allies.Count > 0 && m.Enemies.Count > 0; }

        // Returns the height of the whole panel.
        private int Content(OverlayModel m, int w)
        {
            int y = HeaderH + 8;
            if (m.Tabs.Count > 1) y = Tabs(m.Tabs, y - 8, w) + 9;
            if (m.Lanes.Count > 0) y = Lanes(m.Lanes, y, w);
            if (IsWide(m))
            {
                int col = (w - Pad * 3) / 2;
                int a = Team(m, false, m.Allies, Pad, y, col), b = Team(m, true, m.Enemies, Pad * 2 + col, y, col);
                return Math.Max(a, b) + 8;
            }
            if (m.View == "lobby")
            {
                foreach (var l in m.Lists) y = Table(l, y, w);
                if (m.Allies.Count > 0) y = Party(m.Allies, m.AllyTitle, Blue, y, w);
                if (m.Enemies.Count > 0) y = Party(m.Enemies, m.EnemyTitle, Red, y + 6, w);
                if (m.Note.Length > 0) y = NoteLine(m.Note, y, w);
                return y + 6;
            }
            y = Groups(m.Bans, y, w);
            if (m.Suggest.Count > 0) { MatchupGroup(m.SuggestTitle, m.Suggest, Color.Empty, Pad, y); y += 70; }
            if (m.Build != null) y = w >= GameWidth ? GameBuild(m.Build, y, w) : SideBuild(m.Build, y, w);
            y = Groups(m.Groups, y, w);
            if (w >= GameWidth && m.Lists.Count > 1) y = SideBySide(m.Lists, y, w);
            else foreach (var l in m.Lists) y = Table(l, y, w);
            if (m.Note.Length > 0) y = NoteLine(m.Note, y, w);
            bool select = m.View == "select";
            if (ShowsTeam(m.Allies, m.AllyDamage)) y = Team(m, false, select ? Known(m.Allies) : m.Allies, Pad, y + 2, w - Pad * 2);
            if (ShowsTeam(m.Enemies, m.EnemyDamage)) y = Team(m, true, select ? Known(m.Enemies) : m.Enemies, Pad, y + 6, w - Pad * 2);
            return y + 8;
        }

        // ---- tabs, groups and tables of champion select ----
        private int Tabs(List<OverlayTab> tabs, int y, int w)
        {
            const int h = 27;
            float pad = 0, x = 4, room = Math.Min(w, 330) - 8;
            foreach (var t in tabs) pad += Width(t.Label, _strong);
            pad = (room - pad) / tabs.Count; // the longer word gets the wider tab
            foreach (var t in tabs)
            {
                float tw = Width(t.Label, _strong) + pad;
                if (t.On) Fill(Gold, x + pad / 2 - 4, y + h - 2, tw - pad + 8, 2, 1);
                Write(t.Label, _strong, t.On ? Text : Muted, x + pad / 2, y + 6);
                _spots.Add(new OverlaySpot { Area = new RectangleF(x, y, tw, h), Action = "tab", Value = t.Id });
                x += tw;
            }
            Line(1, y + h, w - 1, Color.FromArgb(70, GoldLine));
            return y + h;
        }

        private int Lanes(List<OverlayTab> lanes, int y, int w)
        {
            const int gap = 4, h = 26;
            float cell = (w - Pad * 2 + gap) / (float)lanes.Count;
            for (int i = 0; i < lanes.Count; i++)
            {
                float x = Pad + i * cell;
                Fill(lanes[i].On ? Color.FromArgb(60, Gold) : Color.FromArgb(14, 255, 255, 255), x, y, cell - gap, h, 4);
                var img = OverlayIcons.Get(lanes[i].Icon);
                if (img != null) _g.DrawImage(img, x + (cell - gap - 16) / 2, y + 5, 16, 16);
                _spots.Add(new OverlaySpot { Area = new RectangleF(x, y, cell, h), Action = "lane", Value = lanes[i].Id });
            }
            return y + h + 8;
        }

        // Next to each other as long as there is room.
        private int Groups(List<OverlayGroup> groups, int y, int w)
        {
            float x = Pad;
            for (int i = 0; i < groups.Count; i++)
            {
                var g = groups[i];
                float gw = Math.Max(g.List.Count * 40 - 10, Width(g.Title, _small));
                if (i > 0 && x + gw > w - Pad + 1) { x = Pad; y += 70; }
                MatchupGroup(g.Title, g.List, g.Tone == "good" ? Green : g.Tone == "bad" ? Red : Color.Empty, x, y);
                x += gw + 18;
            }
            return groups.Count > 0 ? y + 70 : y;
        }

        private int SideBySide(List<OverlayList> lists, int y, int w)
        {
            int cell = (w - Pad) / lists.Count, bottom = y;
            for (int i = 0; i < lists.Count; i++) bottom = Math.Max(bottom, Table(lists[i], y, cell + Pad, i * cell));
            return bottom;
        }

        private int Table(OverlayList l, int y, int w, int left = 0)
        {
            const int row = 27;
            int col = l.Head.Count > 2 ? 43 : 52;
            float right = left + w - Pad;
            WriteIn(l.Title, _small, Muted, left + Pad, y, right - left - Pad - l.Head.Count * col);
            for (int c = 0; c < l.Head.Count; c++) WriteRight(l.Head[c], _small, Muted, right - 4 - (l.Head.Count - 1 - c) * col, y);
            y += 18;
            bool numbers = l.Rows.Exists(r => r.Number > 0), badges = l.Rows.Exists(r => r.Badge.Length > 0);
            foreach (var r in l.Rows)
            {
                Fill(r.Me ? Color.FromArgb(34, Gold) : Color.FromArgb(9, 255, 255, 255), left + Pad, y, w - Pad * 2, row - 2, 3);
                float x = left + Pad + 4;
                if (numbers) { string n = r.Number.ToString(); Write(n, _small, Muted, x + (16 - Width(n, _small)) / 2, y + 5); x += 21; }
                Icon(r.Icon, x, y + 2, 21, 3, r.Here ? Text : GoldLine, false);
                if (r.Here)
                    using (var path = Rounded(x - .5f, y + 1.5f, 22, 22, 3))
                    using (var p = new Pen(Gold, 2f)) _g.DrawPath(p, path);
                x += 29;
                float end = right - 4 - l.Head.Count * col;
                if (badges)
                {
                    if (r.Badge.Length > 0)
                    {
                        Fill(r.BadgeColor, end - 14, y + 5, 22, 15, 3);
                        Write(r.Badge, _tag, Color.FromArgb(16, 20, 26), end - 3 - Width(r.Badge, _tag) / 2, y + 6);
                    }
                    end -= 18;
                }
                WriteIn(r.Name, _strong, r.Me ? Gold : Text, x, y + 4, end - x);
                for (int c = 0; c < r.Cells.Count; c++)
                    WriteRight(r.Cells[c], c == 0 ? _strong : _body, c == 0 && r.Rate >= 0 ? LaneColor(r.Rate) : Muted, right - 4 - (r.Cells.Count - 1 - c) * col, y + 4);
                y += row;
            }
            return y + 7;
        }

        private static bool ShowsTeam(List<OverlayRow> rows, OverlayDamage damage) { return damage != null || Known(rows).Count > 0; }

        // Champion select: the client already shows the picks. A row is only worth its space with a player behind it.
        private static List<OverlayRow> Known(List<OverlayRow> rows)
        {
            return rows.FindAll(r => r.Note.Length > 0 || (!r.Hidden && (r.Rank.Length > 0 || r.Games > 0)));
        }

        private int NoteLine(string note, int y, int w)
        {
            WriteIn(note, _body, Muted, Pad, y, w - Pad * 2);
            return y + 22;
        }

        // ---- teams ----
        private int Team(OverlayModel m, bool enemy, List<OverlayRow> rows, int x, int y, int w)
        {
            var damage = enemy ? m.EnemyDamage : m.AllyDamage;
            Color accent = enemy ? Red : Blue;
            string title = enemy ? m.EnemyTitle : m.AllyTitle, rank = enemy ? m.EnemyRank : m.AllyRank;
            if (rank.Length > 0) WriteRight(rank, _body, Muted, x + w - 4, y);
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
            for (int i = 0; i < rows.Count; i++, y += m.Details ? DetailRow : 48) PlayerRow(rows[i], x, y, w, m.Details, i > 0);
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

        private void PlayerRow(OverlayRow r, int x, int y, int w, bool details, bool line)
        {
            if (line) Line(x, y - 1, x + w, Color.FromArgb(18, 255, 255, 255));
            if (r.IsMe) Fill(Color.FromArgb(24, 200, 170, 110), x, y + 1, w, details ? DetailRow - 3 : 45, 4);
            int size = details ? 44 : 36;
            Icon(r.Icon, x + 4, y + (details ? 9 : 5), size, 4, GoldLine, false);
            if (r.Role.Length > 0) RoleBadge(r.Role, x + size - 8, y + size - (details ? 3 : 7));
            float tx = x + size + 14, right = x + w - 4;
            if (r.Spells.Count + r.Runes.Count > 0)
            {
                // Spells, then the keystone and the second tree, like on the loading screen.
                float ix = tx - 5, iy = y + (details ? 11 : 6);
                for (int i = 0; i < r.Spells.Count; i++) Icon(r.Spells[i], ix, iy + i * 20, 18, 3, GoldLine);
                if (r.Spells.Count > 0) ix += 21;
                if (r.Runes.Count > 0) { Icon(r.Runes[0], ix - 1, iy - 1, 20, 0, Color.Empty); ix += 21; }
                if (r.Runes.Count > 1) Icon(r.Runes[1], ix - 18, iy + 22, 14, 0, Color.Empty);
                tx = ix + 5;
            }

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

            // Line 2: the record on this champion. Recent form on the right, or the tags when there is no third line.
            float ly = y + (details ? 24 : 25), tagX = right;
            if (details)
            {
                if (r.Form.Length > 0 && r.Champ.Length > 0)
                {
                    tagX = right - r.Form.Length * 9 + 2;
                    for (int i = 0; i < r.Form.Length; i++) Fill(r.Form[i] == 'W' ? Green : Red, tagX + i * 9, ly + 5, 7, 7, 2);
                    tagX -= 6;
                }
                ThirdLine(r, tx, y + 44, right);
            }
            else tagX = Tags(r, tx + 104, ly, right);
            if (r.Note.Length > 0) WriteIn(r.Note, _body, Muted, tx, ly, tagX - tx - 4);
            else if (r.Hidden) Write("Name hidden by the game", _body, Muted, tx, ly);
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
                string games = r.Games + (r.Games == 1 ? " game" : " games");
                WriteIn(Fitting(tagX - tx - 4, r.Mastery.Length > 0 ? "Not in the last " + games + ", " + r.Mastery : "", "Not played in the last " + games, "Not in last " + r.Games), _body, Muted, tx, ly, tagX - tx - 4);
            }
            else WriteIn("No recent games found", _body, Muted, tx, ly, tagX - tx - 4);
        }

        // The first text that fits.
        private string Fitting(float w, params string[] texts)
        {
            foreach (string s in texts) if (s.Length > 0 && Width(s, _body) < w) return s;
            return texts[texts.Length - 1];
        }

        // Tags against the right edge, the most important first, as many as there is room for. Returns where they start.
        private float Tags(OverlayRow r, float left, float y, float right)
        {
            int n = 0;
            float room = right - left, used = 0;
            while (n < r.Tags.Count && used + Width(r.Tags[n].Text, _tag) + 14 <= room) used += Width(r.Tags[n++].Text, _tag) + 14;
            float x = right - Math.Max(0, used - 4);
            for (int i = 0; i < n; i++)
            {
                float w = Width(r.Tags[i].Text, _tag) + 10;
                Fill(Color.FromArgb(40, r.Tags[i].Color), x, y + 1, w, 15, 3);
                Write(r.Tags[i].Text, _tag, r.Tags[i].Color, x + 5, y + 2);
                x += w + 4;
            }
            return right - used;
        }

        // Main roles, ranked season, CS or vision, and the tags.
        private void ThirdLine(OverlayRow r, float x, float y, float right)
        {
            if (r.Hidden) return;
            foreach (string role in r.Roles)
            {
                var img = OverlayIcons.Get(role);
                if (img != null) _g.DrawImage(img, x, y + 1, 14, 14);
                x += 18;
            }
            if (r.Roles.Count > 0) x += 3;
            // The numbers may cost the third tag, never the first two.
            float average = r.Average.Length > 0 ? Width(r.Average, _small) + 10 : 0, two = 0;
            for (int i = 0; i < r.Tags.Count && i < 2; i++) two += Width(r.Tags[i].Text, _tag) + 14;
            // "50% of 221 ranked · last season Gold I", else "50% of 221 · was Gold I", else this season alone.
            int dot = r.Season.IndexOf(" · ");
            string seasonText = dot > 0 ? r.Season.Substring(0, dot) : r.Season;
            if (dot > 0)
                foreach (string s in new[] { r.Season, r.Season.Replace(" ranked", "").Replace("last season", "was") })
                    if (Width(s, _small) + 10 + average + two <= right - x) { seasonText = s; break; }
            float season = seasonText.Length > 0 ? Width(seasonText, _small) + 10 : 0;
            float end = Tags(r, x + season + (two <= right - x - season - average ? average : 0), y, right);
            if (seasonText.Length > 0) { WriteIn(seasonText, _small, Muted, x, y + 1, end - x); x += season; }
            if (r.Average.Length > 0 && Width(r.Average, _small) <= end - x) Write(r.Average, _small, Muted, x, y + 1);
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
                float sx = x + 50 + Width(r.Rank, _body) + 8;
                string season = FitSeason(r.Season, mx - sx - 4);
                if (season.Length > 0) Write(season, _small, Muted, sx, y + 21);
                float rx = right - 4;
                for (int k = r.Roles.Count - 1; k >= 0; k--)
                {
                    var role = OverlayIcons.Get(r.Roles[k]);
                    rx -= 18;
                    if (role != null) _g.DrawImage(role, rx, y + 36, 14, 14);
                }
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

        // "50% of 221 ranked" next to the rank and the mains does not always fit: then "50% of 221", then "50%".
        // Before, the whole line went missing, so one player had his ranked record and the next none.
        private string FitSeason(string season, float room)
        {
            if (season.Length == 0) return "";
            var tries = new List<string> { season };
            // "50% of 221 ranked · last season Silver I", then "50% of 221 · was Silver I", then without last season.
            int dot = season.IndexOf(" · ");
            if (dot > 0)
            {
                tries.Add(season.Replace(" ranked", "").Replace("last season", "was"));
                season = season.Substring(0, dot);
                tries.Add(season);
            }
            if (season.EndsWith(" ranked")) tries.Add(season.Substring(0, season.Length - 7));
            if (season.EndsWith(" ranked wins")) tries.Add(season.Substring(0, season.Length - 12) + "W");
            int pct = season.IndexOf("% ");
            if (pct > 0) tries.Add(season.Substring(0, pct + 1));
            foreach (var t in tries) if (Width(t, _small) <= room) return t;
            return "";
        }

        // ---- builds ----
        private int SideBuild(OverlayBuild b, int y, int w)
        {
            Icon(b.Icon, Pad, y, 42, 4, GoldLine, false);
            Write(b.Champ, _name, Text, Pad + 52, y + 2);
            if (b.Role.Length > 0) Write(b.Role, _body, Muted, Pad + 52 + Width(b.Champ, _name) + 7, y + 4);
            WriteIn(b.Source, _small, Muted, Pad + 52, y + 22, w - Pad * 2 - 52);
            y += 50;
            if (b.Variants.Count > 1 || b.Variants.Exists(t => t.Own)) y = Variants(b.Variants, y, w);
            if (b.More != null && b.More.Label.Length > 0) y = MoreButton(b.More, y, w);
            if (b.Status.Length > 0) y = ImportBar(b, y, w);
            if (b.More != null && b.More.Open) return MoreList(b.More, y, w);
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
            if (b.Path.Count > 0) { PathGroup(b.Path, b.PathTitle, Pad, y, 28, w - Pad * 2); y += PathHeight(b.Path, 28); }
            else if (b.Core.Count > 0) { Group("Core", b.Core, b.Boots, Pad, y, 28); y += 52; }
            if (b.Options.Count > 0) { Group(b.OptionsTitle, b.Options, "", Pad, y, 28); y += 52; }
            if (b.Skills.Count > 0) { MaxOrder(b.Skills, Pad, y); y += 28; }
            if (b.Order.Count >= 6) y = Levels(b.Order, Pad, y, w - Pad * 2);
            Line(Pad, y, w - Pad, Color.FromArgb(24, 255, 255, 255));
            return y + 6;
        }

        // The builds of other styles, side by side: the chosen one in gold. A click takes that one.
        // Your own builds go under OP.GG's when they do not all fit in one row.
        private int Variants(List<OverlayTab> list, int y, int w)
        {
            if (list.Count > 3 && list.Exists(t => t.Own) && list.Exists(t => !t.Own))
                return Variants(list.FindAll(t => t.Own), Variants(list.FindAll(t => !t.Own), y, w) - 3, w);
            const int gap = 5, h = 24;
            float cell = (w - Pad * 2 + gap) / (float)list.Count;
            for (int i = 0; i < list.Count; i++)
            {
                float x = Pad + i * cell;
                Fill(list[i].On ? Color.FromArgb(60, Gold) : Color.FromArgb(14, 255, 255, 255), x, y, cell - gap, h, 4);
                float tw = Math.Min(Width(list[i].Label, _body), cell - gap - 8);
                WriteIn(list[i].Label, _body, list[i].On ? Text : Muted, x + (cell - gap - tw) / 2, y + 4, tw + 2);
                _spots.Add(new OverlaySpot { Area = new RectangleF(x, y, cell, h), Action = "variant", Value = list[i].Id });
            }
            return y + h + 8;
        }

        // Opens and closes the list of popular builds.
        private int MoreButton(OverlayMore m, int y, int w)
        {
            const int h = 24;
            Fill(m.Open ? Color.FromArgb(60, Gold) : Color.FromArgb(14, 255, 255, 255), Pad, y, w - Pad * 2, h, 4);
            float tw = Width(m.Label, _body), x = (w - tw - 14) / 2, cy = y + h / 2f, d = m.Open ? -2.5f : 2.5f;
            Write(m.Label, _body, m.Open ? Text : Muted, x, y + 4);
            using (var p = new Pen(m.Open ? Text : Muted, 1.4f)) _g.DrawLines(p, new[] { new PointF(x + tw + 6, cy - d / 2), new PointF(x + tw + 10, cy + d), new PointF(x + tw + 14, cy - d / 2) });
            _spots.Add(new OverlaySpot { Area = new RectangleF(Pad, y, w - Pad * 2, h), Action = "popular", Value = "" });
            return y + h + 8;
        }

        private int MoreList(OverlayMore m, int y, int w)
        {
            const int row = 30;
            if (m.Note.Length > 0) y = NoteLine(m.Note, y, w);
            foreach (var s in m.Sections)
            {
                Write(s.Title, _small, Muted, Pad, y);
                y += 17;
                foreach (var r in s.Rows)
                {
                    Fill(r.On ? Color.FromArgb(60, Gold) : Color.FromArgb(9, 255, 255, 255), Pad, y, w - Pad * 2, row - 2, 3);
                    float x = Pad + 4;
                    foreach (var u in r.Icons) { Icon(u, x, y + 2, 24, r.Id.StartsWith("runes") ? 0 : 3, GoldLine); x += 28; }
                    WriteRight(r.Note, _small, r.On ? Text : Muted, w - Pad - 6, y + 6);
                    _spots.Add(new OverlaySpot { Area = new RectangleF(Pad, y, w - Pad * 2, row), Action = "pick", Value = r.Id });
                    y += row;
                }
                y += 6;
            }
            return y;
        }

        // The import button; once it is done it says so in green, and can still be pressed.
        private int ImportBar(OverlayBuild b, int y, int w)
        {
            const int h = 30;
            bool gold = b.Press && !b.Done;
            Fill(b.Done ? Color.FromArgb(34, Green) : gold ? Gold : Color.FromArgb(20, 255, 255, 255), Pad, y, w - Pad * 2, h, 4);
            float tw = Math.Min(Width(b.Status, _strong), w - Pad * 2 - 16);
            WriteIn(b.Status, _strong, b.Done ? Green : gold ? Color.FromArgb(16, 20, 26) : Muted, (w - tw) / 2, y + 7, tw + 2);
            if (b.Press) _spots.Add(new OverlaySpot { Area = new RectangleF(Pad, y, w - Pad * 2, h), Action = "import", Value = "" });
            return y + h + 9;
        }

        // While playing: what to buy and which skill, as small as it can be read. Returns the height of the panel.
        private int SmallBuild(OverlayBuild b)
        {
            int y = HeaderH + 8;
            float x = Pad;
            if (b.Path.Count > 0)
            {
                // The path takes the row of the core items; what fits comes under it.
                PathGroup(b.Path, b.PathTitle, x, y, 24, SmallWidth - Pad * 2);
                y += PathHeight(b.Path, 24) - 3;
                if (b.Options.Count > 0) { Group(b.OptionsTitle, b.Options, "", x, y, 24); y += 49; }
            }
            else
            {
                if (b.Core.Count > 0) x = Group("Core", b.Core, b.Boots, x, y, 24) + 14;
                if (b.Options.Count > 0) Group(b.OptionsTitle, b.Options, "", x, y, 24);
                if (b.Core.Count + b.Options.Count > 0) y += 49;
            }
            if (b.Order.Count >= 6) y = Levels(b.Order, Pad, y, SmallWidth - Pad * 2);
            else if (b.Skills.Count > 0) { MaxOrder(b.Skills, Pad, y); y += 28; }
            return y + 4;
        }

        private int GameBuild(OverlayBuild b, int y, int w)
        {
            float x = Pad;
            if (b.Start.Count > 0) x = Group("Start", b.Start, "", x, y, 28) + 20;
            if (b.Path.Count > 0) x = PathGroup(b.Path, b.PathTitle, x, y, 28, 300) + 20;
            else if (b.Core.Count > 0) x = Group("Core", b.Core, b.Boots, x, y, 28) + 20;
            if (b.Options.Count > 0) Group(b.OptionsTitle, b.Options, "", x, y, 28);
            if (b.Skills.Count > 0)
            {
                float room = Width("Max", _body) + 6 + b.Skills.Count * 24 + (b.Skills.Count - 1) * 12;
                MaxOrder(b.Skills, w - Pad - room, y + 20);
            }
            if (b.HasItems) y += Math.Max(54, PathHeight(b.Path, 28) + 2);
            if (b.Order.Count >= 6) y = Levels(b.Order, Pad, y, w - Pad * 2);
            return y;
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

        // Thousands of games: a few percent already count.
        private static Color LaneColor(int rate) { return rate >= 52 ? Green : rate <= 48 ? Red : Text; }

        // c: one color for all of them, or none to go by each win rate.
        private void MatchupGroup(string label, List<OverlayMatchup> list, Color all, float x, float y)
        {
            Write(label, _small, Muted, x, y);
            foreach (var m in list)
            {
                Color c = all.IsEmpty ? LaneColor(m.Rate) : all;
                Icon(m.Icon, x, y + 17, 30, 3, GoldLine);
                if (m.Here) // on the enemy team right now
                    using (var path = Rounded(x - 1, y + 16, 32, 32, 4))
                    using (var p = new Pen(c, 2f)) _g.DrawPath(p, path);
                string t = m.Note.Length > 0 ? m.Note : m.Rate + "%";
                if (m.Note.Length > 0) c = Gold;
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

        // The build path: numbered items in the order to buy them, each with what it is built from under it.
        private const int PartSize = 14, PartGap = 2, StepGap = 14;

        private static float StepWidth(OverlayStep step, int size)
        {
            return Math.Max(size, step.Parts.Count * (PartSize + PartGap) - PartGap);
        }

        private static int PathHeight(List<OverlayStep> path, int size)
        {
            if (path.Count == 0) return 0;
            bool parts = path.Exists(p => p.Parts.Count > 0);
            return 17 + size + (parts ? 3 + PartSize : 0) + 7;
        }

        private float PathGroup(List<OverlayStep> path, string title, float x, float y, int size, float room)
        {
            // Five items with three parts each are a little wider than the column: then the arrows move closer.
            float gap = StepGap, items = 0;
            foreach (var step in path) items += StepWidth(step, size);
            if (path.Count > 1) gap = Math.Max(8, Math.Min(StepGap, (room - items) / (path.Count - 1)));
            if (string.IsNullOrEmpty(title)) title = "Build path";
            WriteIn(title, _small, title == "Build path" ? Muted : Gold, x, y, room);
            float start = x;
            for (int i = 0; i < path.Count; i++)
            {
                var step = path[i];
                float sw = StepWidth(step, size), ix = x + (sw - size) / 2;
                Icon(step.Icon, ix, y + 17, size, 3, GoldLine);
                // Its number in the corner.
                string n = (i + 1).ToString();
                float nw = Width(n, _tag) + 6;
                Fill(Color.FromArgb(230, 6, 11, 18), ix - 2, y + 15, nw, 13, 3);
                Write(n, _tag, Gold, ix + 1, y + 15);
                float px = x + (sw - (step.Parts.Count * (PartSize + PartGap) - PartGap)) / 2;
                foreach (var u in step.Parts) { Icon(u, px, y + 17 + size + 3, PartSize, 2, Color.Empty); px += PartSize + PartGap; }
                x += sw;
                if (i < path.Count - 1)
                {
                    float cy = y + 17 + size / 2f, cx = x + gap / 2f - 2;
                    using (var p = new Pen(Muted, 1.4f)) _g.DrawLines(p, new[] { new PointF(cx, cy - 3.5f), new PointF(cx + 3.5f, cy), new PointF(cx, cy + 3.5f) });
                    x += gap;
                }
            }
            return Math.Max(x, start + Math.Min(room, Width(title, _small)));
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

        // named: false where its name is written next to it.
        private void Icon(string url, float x, float y, float size, float radius, Color frame, bool named = true)
        {
            string name;
            if (named && url.Length > 0 && _names.TryGetValue(url, out name)) _tips.Add(new OverlayTip { Area = new RectangleF(x, y, size, size), Text = name });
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
            using (var bmp = painter.Render(m, 1f, m.Small && HasSmall(m) ? OverlayLook.Small : OverlayLook.Full, false, hint, out buttons))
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

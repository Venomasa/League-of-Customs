using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace LoLRandomizer
{
    // ======================================================================
    // In-game overlay (Riot policy: only static data available before the game:
    // player scouting and your build. No timers, no live enemy information.)
    // Never takes focus and lets clicks through to the game, visible only while the
    // League game window is in front.
    //   Ctrl+Shift+Z  show / hide          (Ctrl+Alt+Z if another app owns it)
    //   Ctrl+Shift+X  unlock to drag it, press again to lock (Ctrl+Alt+X)
    // The position is kept per screen size ratio, so it stays put between games.
    // ======================================================================
    internal class GameOverlayForm : Form
    {
        [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
        [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hWnd, out OverlayRect r);
        [DllImport("user32.dll")] private static extern bool RegisterHotKey(IntPtr hWnd, int id, uint mods, uint vk);
        [DllImport("user32.dll")] private static extern bool UnregisterHotKey(IntPtr hWnd, int id);
        [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr hWnd, int cmd);
        [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
        [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hWnd);
        [DllImport("user32.dll")] private static extern int GetWindowLong(IntPtr hWnd, int index);
        [DllImport("user32.dll")] private static extern int SetWindowLong(IntPtr hWnd, int index, int value);

        [StructLayout(LayoutKind.Sequential)]
        private struct OverlayRect { public int Left, Top, Right, Bottom; }

        private class OverlayTag { public string Text; public Color Color; }
        private class OverlayRow
        {
            public string Champ = "", Name = "", Rank = "", Icon = "", Crest = "";
            public bool IsMe, Hidden;
            public int Games, ChampGames;
            public int WinRate = -1, ChampWinRate = -1;
            public string ChampKda = "";
            public List<OverlayTag> Tags = new List<OverlayTag>();
        }

        private const int HotkeyHideId = 0x4C4F;
        private const int HotkeyMoveId = 0x4C50;
        private const uint ModCtrl = 0x2, ModShift = 0x4, ModAlt = 0x1, ModNoRepeat = 0x4000;
        private const int BaseWidth = 720;
        private const int HeaderH = 28, TitleH = 20, RowH = 46, BuildH = 44, Pad = 10;
        private static readonly IntPtr HwndTopmost = new IntPtr(-1);

        private static readonly Color KeyColor = Color.FromArgb(255, 0, 255);
        private static readonly Color PanelColor = Color.FromArgb(9, 14, 22);
        private static readonly Color RowColor = Color.FromArgb(16, 24, 35);
        private static readonly Color MeRowColor = Color.FromArgb(30, 32, 26);
        private static readonly Color Gold = Color.FromArgb(240, 230, 210);
        private static readonly Color GoldDim = Color.FromArgb(200, 155, 60);
        private static readonly Color Grey = Color.FromArgb(150, 146, 132);
        private static readonly Color Blue = Color.FromArgb(79, 195, 247);
        private static readonly Color Red = Color.FromArgb(232, 96, 106);
        private static readonly Color Green = Color.FromArgb(61, 220, 151);
        private static readonly Color Orange = Color.FromArgb(242, 166, 90);

        private readonly System.Windows.Forms.Timer _timer;
        private readonly Font _fontChamp = new Font("Segoe UI", 9.75f, FontStyle.Bold);
        private readonly Font _font = new Font("Segoe UI", 8.25f, FontStyle.Regular);
        private readonly Font _fontBold = new Font("Segoe UI", 8.25f, FontStyle.Bold);
        private readonly Font _fontSmall = new Font("Segoe UI", 7f, FontStyle.Bold);
        private static readonly StringFormat OneLine = new StringFormat(StringFormatFlags.NoWrap) { Trimming = StringTrimming.EllipsisCharacter };
        private readonly string _gameProcessName;
        private List<OverlayRow> _allies = new List<OverlayRow>();
        private List<OverlayRow> _enemies = new List<OverlayRow>();
        private string _buildChamp = "", _buildKeystone = "";
        private List<string> _buildSkills = new List<string>();
        private List<string> _buildItems = new List<string>();
        private string _buildBoots = "";
        private bool _enabled = true;
        private string _phase = "None";
        private bool _userVisible = true;
        private bool _userToggled = false;
        private DateTime _gameStartUtc = DateTime.MinValue;
        private string _hideKeyLabel = "", _moveKeyLabel = "";
        private bool _moveMode = false;
        private bool _dragging = false;
        private Point _dragStartCursor, _dragStartLocation;
        private float _scale = 1f;
        private double _posX = 0.012, _posY = 0.10; // top-left corner as a share of the game window

        // Shown automatically for the loading screen and first minutes; the hotkey brings it back any time.
        private const int AutoHideSeconds = 180;

        public GameOverlayForm()
        {
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            // Do NOT set TopMost: WinForms applies it with SetWindowPos without SWP_NOACTIVATE, which
            // makes this window steal keyboard focus from the game. WS_EX_TOPMOST in CreateParams instead.
            StartPosition = FormStartPosition.Manual;
            BackColor = KeyColor;
            TransparencyKey = KeyColor;
            Opacity = 0.94;
            DoubleBuffered = true;
            Size = new Size(BaseWidth, 120);
            Text = "League of Customs Overlay";
            string testProc = Environment.GetEnvironmentVariable("LOC_OVERLAY_TEST_PROCESS");
            _gameProcessName = string.IsNullOrEmpty(testProc) ? "League of Legends" : testProc;
            LoadPosition();
            IntPtr forceHandle = Handle; // create the window now so the hotkeys work before the first show
            _timer = new System.Windows.Forms.Timer();
            _timer.Interval = 400;
            _timer.Tick += delegate { UpdateVisibility(); };
            // Only polls the game window while a game is running (see SetPhase).
        }

        protected override bool ShowWithoutActivation { get { return true; } }

        protected override CreateParams CreateParams
        {
            get
            {
                var cp = base.CreateParams;
                // TOOLWINDOW | NOACTIVATE | TOPMOST | TRANSPARENT (click-through) | LAYERED
                cp.ExStyle |= 0x80 | 0x08000000 | 0x8 | 0x20 | 0x80000;
                return cp;
            }
        }

        // ---- hotkeys: the usual combination, or a fallback when another app already owns it ----
        private string RegisterWithFallback(int id, uint vk, string keyName)
        {
            if (RegisterHotKey(Handle, id, ModCtrl | ModShift | ModNoRepeat, vk)) return "Ctrl+Shift+" + keyName;
            if (RegisterHotKey(Handle, id, ModCtrl | ModAlt | ModNoRepeat, vk)) return "Ctrl+Alt+" + keyName;
            AppLog.Warn("overlay", "Could not register a hotkey for " + keyName + ": another program uses it.");
            return "";
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            _hideKeyLabel = RegisterWithFallback(HotkeyHideId, 0x5A, "Z");
            _moveKeyLabel = RegisterWithFallback(HotkeyMoveId, 0x58, "X");
        }

        protected override void OnHandleDestroyed(EventArgs e)
        {
            if (_hideKeyLabel.Length > 0) UnregisterHotKey(Handle, HotkeyHideId);
            if (_moveKeyLabel.Length > 0) UnregisterHotKey(Handle, HotkeyMoveId);
            base.OnHandleDestroyed(e);
        }

        protected override void WndProc(ref Message m)
        {
            const int WM_HOTKEY = 0x0312, WM_MOUSEACTIVATE = 0x0021, MA_NOACTIVATE = 3;
            if (m.Msg == WM_MOUSEACTIVATE)
            {
                m.Result = new IntPtr(MA_NOACTIVATE); // dragging must never take focus from the game
                return;
            }
            if (m.Msg == WM_HOTKEY)
            {
                int id = m.WParam.ToInt32();
                if (id == HotkeyHideId)
                {
                    bool shown = _userVisible && IsWindowVisible(Handle);
                    _userVisible = !shown;
                    _userToggled = true;
                    if (shown && _moveMode) SetMoveMode(false);
                    UpdateVisibility();
                    return;
                }
                if (id == HotkeyMoveId)
                {
                    SetMoveMode(!_moveMode);
                    return;
                }
            }
            base.WndProc(ref m);
        }

        // ---- move mode: clicks reach the overlay so it can be dragged; locked again afterwards ----
        private void SetMoveMode(bool on)
        {
            _moveMode = on;
            _dragging = false;
            if (on)
            {
                _userVisible = true;
                _userToggled = true;
            }
            try
            {
                int ex = GetWindowLong(Handle, -20);
                ex = on ? ex & ~0x20 : ex | 0x20;
                SetWindowLong(Handle, -20, ex);
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            if (!on) SavePosition();
            Invalidate();
            UpdateVisibility();
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (!_moveMode || e.Button != MouseButtons.Left) return;
            _dragging = true;
            _dragStartCursor = Cursor.Position;
            _dragStartLocation = Location;
            Capture = true;
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            if (!_dragging) return;
            var c = Cursor.Position;
            int x = _dragStartLocation.X + c.X - _dragStartCursor.X;
            int y = _dragStartLocation.Y + c.Y - _dragStartCursor.Y;
            SetWindowPos(Handle, HwndTopmost, x, y, 0, 0, 0x0001 | 0x0010); // SWP_NOSIZE | SWP_NOACTIVATE
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            if (!_dragging) return;
            _dragging = false;
            Capture = false;
            Rectangle game;
            if (TryGetGameWindow(out game))
            {
                _posX = Math.Max(0, Math.Min(0.95, (Left - game.Left) / (double)game.Width));
                _posY = Math.Max(0, Math.Min(0.95, (Top - game.Top) / (double)game.Height));
            }
            SavePosition();
        }

        private static string PositionFile
        {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LeagueOfCustoms", "overlay.json"); }
        }

        private void LoadPosition()
        {
            try
            {
                if (!File.Exists(PositionFile)) return;
                var d = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(PositionFile, Encoding.UTF8));
                if (d == null) return;
                double x, y;
                if (d.ContainsKey("x") && double.TryParse(Convert.ToString(d["x"], System.Globalization.CultureInfo.InvariantCulture), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out x) && x >= 0 && x <= 0.95) _posX = x;
                if (d.ContainsKey("y") && double.TryParse(Convert.ToString(d["y"], System.Globalization.CultureInfo.InvariantCulture), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out y) && y >= 0 && y <= 0.95) _posY = y;
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        private void SavePosition()
        {
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(PositionFile));
                string json = new JavaScriptSerializer().Serialize(new Dictionary<string, object> { { "x", Math.Round(_posX, 4) }, { "y", Math.Round(_posY, 4) } });
                File.WriteAllText(PositionFile, json, new UTF8Encoding(false));
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        public void SetEnabled(bool enabled)
        {
            _enabled = enabled;
            if (!enabled && _moveMode) SetMoveMode(false);
            UpdateVisibility();
        }

        public void SetPhase(string phase)
        {
            bool inGame = IsInGamePhase(phase);
            bool wasInGame = IsInGamePhase(_phase);
            if (inGame && !wasInGame)
            {
                _gameStartUtc = DateTime.UtcNow;
                _userVisible = true;
                _userToggled = false;
            }
            _phase = phase ?? "None";
            if (!inGame && _moveMode) SetMoveMode(false);
            UpdateVisibility();
            if (inGame) _timer.Start(); else _timer.Stop();
        }

        private static bool IsInGamePhase(string phase)
        {
            return phase == "GameStart" || phase == "InProgress" || phase == "Reconnect";
        }

        // ---- model from the page (overlay.js) ----
        private static string Str(Dictionary<string, object> d, string key, int max)
        {
            return d != null && d.ContainsKey(key) && d[key] != null ? Clip(Convert.ToString(d[key]), max) : "";
        }

        private static int Num(Dictionary<string, object> d, string key, int fallback)
        {
            if (d == null || !d.ContainsKey(key) || d[key] == null) return fallback;
            try { return Convert.ToInt32(d[key]); } catch { return fallback; }
        }

        private static bool Flag(Dictionary<string, object> d, string key)
        {
            return d != null && d.ContainsKey(key) && d[key] is bool && (bool)d[key];
        }

        public void SetModel(string json)
        {
            try
            {
                var ser = new JavaScriptSerializer();
                var root = ser.Deserialize<Dictionary<string, object>>(json);
                if (root == null) return;
                _allies = ParseRows(root.ContainsKey("allies") ? root["allies"] as System.Collections.ArrayList : null);
                _enemies = ParseRows(root.ContainsKey("enemies") ? root["enemies"] as System.Collections.ArrayList : null);
                var b = root.ContainsKey("build") ? root["build"] as Dictionary<string, object> : null;
                _buildChamp = Str(b, "champ", 18);
                _buildKeystone = Str(b, "keystone", 300);
                _buildBoots = Str(b, "boots", 300);
                _buildSkills = new List<string>();
                _buildItems = new List<string>();
                var skills = b != null && b.ContainsKey("skills") ? b["skills"] as System.Collections.ArrayList : null;
                if (skills != null) foreach (var s in skills) { if (_buildSkills.Count < 3) _buildSkills.Add(Clip(Convert.ToString(s), 1)); }
                var items = b != null && b.ContainsKey("items") ? b["items"] as System.Collections.ArrayList : null;
                if (items != null) foreach (var s in items) { if (_buildItems.Count < 6) _buildItems.Add(Convert.ToString(s)); }
                ApplySize();
                WarmIcons();
                Invalidate();
                UpdateVisibility();
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        // The model arrives in champion select: download the icons now so they are ready in game.
        private void WarmIcons()
        {
            foreach (var r in _allies) { GetIcon(r.Icon); GetIcon(r.Crest); }
            foreach (var r in _enemies) { GetIcon(r.Icon); GetIcon(r.Crest); }
            GetIcon(_buildKeystone);
            GetIcon(_buildBoots);
            foreach (var u in _buildItems) GetIcon(u);
        }

        private bool HasBuild { get { return _buildItems.Count > 0 || _buildSkills.Count > 0; } }

        private Size BaseSize
        {
            get
            {
                int rows = Math.Max(_allies.Count, _enemies.Count);
                return new Size(BaseWidth, HeaderH + TitleH + rows * RowH + (HasBuild ? BuildH : 0) + Pad);
            }
        }

        private void ApplySize()
        {
            var bs = BaseSize;
            var size = new Size((int)Math.Ceiling(bs.Width * _scale), (int)Math.Ceiling(bs.Height * _scale));
            if (Size != size) Size = size;
        }

        // ---- League icons (champion icons, rank crests, items, runes): downloaded once, cached on disk ----
        private static readonly Dictionary<string, Image> _icons = new Dictionary<string, Image>();
        private static readonly HashSet<string> _iconsLoading = new HashSet<string>();

        private static bool IsAllowedIconUrl(string url)
        {
            Uri u;
            if (!Uri.TryCreate(url, UriKind.Absolute, out u) || u.Scheme != Uri.UriSchemeHttps) return false;
            if (u.Host != "raw.communitydragon.org" && u.Host != "ddragon.leagueoflegends.com") return false;
            return u.AbsolutePath.EndsWith(".png", StringComparison.OrdinalIgnoreCase);
        }

        private Image GetIcon(string url)
        {
            if (string.IsNullOrEmpty(url) || !IsAllowedIconUrl(url)) return null;
            lock (_icons)
            {
                Image img;
                if (_icons.TryGetValue(url, out img)) return img;
                if (_iconsLoading.Contains(url)) return null;
                _iconsLoading.Add(url);
            }
            Task.Run(() =>
            {
                Image loaded = null;
                try { loaded = LoadIcon(url); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                lock (_icons)
                {
                    _icons[url] = loaded;
                    _iconsLoading.Remove(url);
                }
                try { if (!IsDisposed && IsHandleCreated) BeginInvoke((Action)Invalidate); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            });
            return null;
        }

        private static Image LoadIcon(string url)
        {
            string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LeagueOfCustoms", "overlay_icons");
            Directory.CreateDirectory(dir);
            string name;
            using (var sha = System.Security.Cryptography.SHA1.Create())
                name = BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(url))).Replace("-", "").ToLowerInvariant();
            string file = Path.Combine(dir, name + ".png");
            byte[] bytes;
            if (File.Exists(file)) bytes = File.ReadAllBytes(file);
            else
            {
                using (var wc = new WebClient()) bytes = wc.DownloadData(url);
                if (bytes.Length == 0 || bytes.Length > 2000000) return null;
                File.WriteAllBytes(file, bytes);
            }
            using (var ms = new MemoryStream(bytes))
            using (var src = Image.FromStream(ms))
            using (var work = FitInto(src, new RectangleF(0, 0, src.Width, src.Height), 256))
            {
                // Trim transparent margins (ranked emblems are mostly empty space), then keep a 64x64 copy.
                return FitInto(work, OpaqueBounds(work), 64);
            }
        }

        private static Bitmap FitInto(Image src, RectangleF srcRect, int size)
        {
            var bmp = new Bitmap(size, size);
            using (var g = Graphics.FromImage(bmp))
            {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                float scale = Math.Min(size / srcRect.Width, size / srcRect.Height);
                float w = srcRect.Width * scale, h = srcRect.Height * scale;
                g.DrawImage(src, new RectangleF((size - w) / 2, (size - h) / 2, w, h), srcRect, GraphicsUnit.Pixel);
            }
            return bmp;
        }

        private static RectangleF OpaqueBounds(Bitmap bmp)
        {
            int minX = bmp.Width, minY = bmp.Height, maxX = -1, maxY = -1;
            for (int y = 0; y < bmp.Height; y++)
                for (int x = 0; x < bmp.Width; x++)
                    if (bmp.GetPixel(x, y).A > 24)
                    {
                        if (x < minX) minX = x;
                        if (x > maxX) maxX = x;
                        if (y < minY) minY = y;
                        if (y > maxY) maxY = y;
                    }
            if (maxX < minX || maxY < minY) return new RectangleF(0, 0, bmp.Width, bmp.Height);
            return new RectangleF(minX, minY, maxX - minX + 1, maxY - minY + 1);
        }

        private static string Clip(string s, int max)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Length <= max ? s : s.Substring(0, max - 1) + "…";
        }

        private static List<OverlayRow> ParseRows(System.Collections.ArrayList list)
        {
            var rows = new List<OverlayRow>();
            if (list == null) return rows;
            foreach (var o in list)
            {
                var d = o as Dictionary<string, object>;
                if (d == null) continue;
                var r = new OverlayRow();
                r.Champ = Str(d, "champ", 16);
                r.Icon = Str(d, "icon", 300);
                r.Crest = Str(d, "crest", 300);
                r.Name = Str(d, "name", 18);
                r.Rank = Str(d, "rank", 16);
                r.IsMe = Flag(d, "isMe");
                r.Hidden = Flag(d, "hidden");
                r.Games = Math.Max(0, Num(d, "games", 0));
                r.ChampGames = Math.Max(0, Num(d, "champGames", 0));
                r.WinRate = Num(d, "wr", -1);
                r.ChampWinRate = Num(d, "champWr", -1);
                r.ChampKda = Str(d, "champKda", 6);
                var tags = d.ContainsKey("tags") ? d["tags"] as System.Collections.ArrayList : null;
                if (tags != null)
                {
                    foreach (var to in tags)
                    {
                        var td = to as Dictionary<string, object>;
                        if (td == null || !td.ContainsKey("t")) continue;
                        Color c = Gold;
                        try { if (td.ContainsKey("c") && td["c"] != null) c = ColorTranslator.FromHtml(td["c"].ToString()); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                        if (c.ToArgb() == KeyColor.ToArgb()) c = Gold;
                        r.Tags.Add(new OverlayTag { Text = Clip(Convert.ToString(td["t"]), 10), Color = c });
                        if (r.Tags.Count >= 2) break;
                    }
                }
                rows.Add(r);
                if (rows.Count >= 5) break;
            }
            return rows;
        }

        private bool TryGetGameWindow(out Rectangle rect)
        {
            rect = Rectangle.Empty;
            try
            {
                IntPtr fg = GetForegroundWindow();
                if (fg == IntPtr.Zero) return false;
                uint pid;
                GetWindowThreadProcessId(fg, out pid);
                if (pid == 0) return false;
                using (var p = Process.GetProcessById((int)pid))
                {
                    if (!string.Equals(p.ProcessName, _gameProcessName, StringComparison.OrdinalIgnoreCase)) return false;
                }
                OverlayRect r;
                if (!GetWindowRect(fg, out r)) return false;
                rect = Rectangle.FromLTRB(r.Left, r.Top, r.Right, r.Bottom);
                return rect.Width > 200 && rect.Height > 200;
            }
            catch { return false; }
        }

        private void UpdateVisibility()
        {
            try
            {
                bool inGame = IsInGamePhase(_phase);
                if (inGame && !_userToggled && _userVisible && (DateTime.UtcNow - _gameStartUtc).TotalSeconds > AutoHideSeconds)
                {
                    _userVisible = false;
                }
                Rectangle game;
                bool want = _enabled && inGame && _userVisible && (_allies.Count + _enemies.Count) > 0 && TryGetGameWindow(out game);
                if (want)
                {
                    TryGetGameWindow(out game);
                    // Same look on every resolution: 1080p is the reference size.
                    float scale = Math.Max(0.75f, Math.Min(1.6f, game.Height / 1080f));
                    if (Math.Abs(scale - _scale) > 0.01f)
                    {
                        _scale = scale;
                        ApplySize();
                        Invalidate();
                    }
                    if (_dragging) return;
                    int x = game.Left + (int)(_posX * game.Width);
                    int y = game.Top + (int)(_posY * game.Height);
                    x = Math.Max(game.Left, Math.Min(game.Right - Width, x));
                    y = Math.Max(game.Top, Math.Min(game.Bottom - Height, y));
                    var loc = new Point(x, y);
                    // HWND_TOPMOST, SWP_NOACTIVATE | SWP_SHOWWINDOW: show above the game without taking focus.
                    if (!IsWindowVisible(Handle) || Location != loc)
                    {
                        SetWindowPos(Handle, HwndTopmost, loc.X, loc.Y, Width, Height, 0x0010 | 0x0040);
                        Invalidate();
                    }
                }
                else if (IsWindowVisible(Handle) && !_dragging)
                {
                    ShowWindow(Handle, 0); // SW_HIDE
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        // ---- drawing (in 1080p units; scaled to the game window) ----
        private static Color WinRateColor(int wr, int games)
        {
            if (wr < 0 || games < 5) return Gold; // too few games to call it good or bad
            if (wr >= 55) return Green;
            if (wr <= 45) return Red;
            return Gold;
        }

        private void DrawIcon(Graphics g, string url, float x, float y, float size, Color frame)
        {
            var img = GetIcon(url);
            if (img != null) g.DrawImage(img, x, y, size, size);
            else using (var ph = new SolidBrush(Color.FromArgb(30, 38, 50))) g.FillRectangle(ph, x, y, size, size);
            using (var pen = new Pen(frame)) g.DrawRectangle(pen, x, y, size, size);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            // No antialiasing on shapes: edge pixels blended with the transparency key would show as a pink fringe.
            g.SmoothingMode = SmoothingMode.None;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
            g.ScaleTransform(_scale, _scale);
            var bs = BaseSize;
            var panel = new Rectangle(0, 0, bs.Width - 1, bs.Height - 1);
            using (var path = RoundedRect(panel, 6))
            using (var bg = new SolidBrush(PanelColor))
            using (var border = new Pen(_moveMode ? Gold : Color.FromArgb(110, 84, 38), _moveMode ? 2f : 1f))
            {
                if (_moveMode) border.DashStyle = DashStyle.Dash;
                g.FillPath(bg, path);
                g.DrawPath(border, path);
            }

            using (var gold = new SolidBrush(GoldDim))
            using (var grey = new SolidBrush(Grey))
            using (var bright = new SolidBrush(Gold))
            {
                g.DrawString("LEAGUE OF CUSTOMS", _fontSmall, gold, Pad + 2, 8);
                string hint;
                if (_moveMode) hint = "Drag to move  •  " + (_moveKeyLabel.Length > 0 ? _moveKeyLabel : "the move key") + " to lock";
                else
                {
                    var parts = new List<string>();
                    if (_hideKeyLabel.Length > 0) parts.Add(_hideKeyLabel + " hide");
                    if (_moveKeyLabel.Length > 0) parts.Add(_moveKeyLabel + " move");
                    hint = parts.Count > 0 ? string.Join("   ", parts.ToArray()) : "Turn it off in Settings > Gameplay";
                }
                var hs = g.MeasureString(hint, _fontSmall);
                g.DrawString(hint, _fontSmall, _moveMode ? bright : grey, bs.Width - hs.Width - Pad, 8);
            }

            int colW = (bs.Width - Pad * 3) / 2;
            int top = HeaderH;
            DrawColumn(g, _allies, Pad, top, colW, Blue, "YOUR TEAM");
            DrawColumn(g, _enemies, Pad * 2 + colW, top, colW, Red, "ENEMY TEAM");

            if (HasBuild) DrawBuild(g, top + TitleH + Math.Max(_allies.Count, _enemies.Count) * RowH + 4, bs.Width);
        }

        private void DrawColumn(Graphics g, List<OverlayRow> rows, int x, int y, int w, Color accent, string title)
        {
            using (var acc = new SolidBrush(accent))
            {
                g.FillRectangle(acc, x, y + 5, 3, 10);
                g.DrawString(title, _fontSmall, acc, x + 8, y + 3);
            }
            int ry = y + TitleH;
            foreach (var r in rows)
            {
                DrawRow(g, r, x, ry, w, accent);
                ry += RowH;
            }
        }

        private void DrawRow(Graphics g, OverlayRow r, int x, int y, int w, Color accent)
        {
            using (var bg = new SolidBrush(r.IsMe ? MeRowColor : RowColor)) g.FillRectangle(bg, x, y, w, RowH - 4);
            using (var acc = new SolidBrush(accent)) g.FillRectangle(acc, x, y, 2, RowH - 4);

            DrawIcon(g, r.Icon, x + 7, y + 4, 34, Color.FromArgb(90, 70, 35));
            float tx = x + 48;
            float right = x + w - 6;

            using (var gold = new SolidBrush(Gold))
            using (var grey = new SolidBrush(Grey))
            using (var dim = new SolidBrush(GoldDim))
            {
                // Line 1: champion, player, rank.
                g.DrawString(r.Champ, _fontChamp, gold, tx, y + 3);
                float cw = g.MeasureString(r.Champ, _fontChamp).Width;
                string rank = r.Hidden ? "" : r.Rank;
                float rw = rank.Length > 0 ? g.MeasureString(rank, _font).Width : 0;
                if (rank.Length > 0)
                {
                    g.DrawString(rank, _font, dim, right - rw, y + 5);
                    var crest = GetIcon(r.Crest);
                    if (crest != null) g.DrawImage(crest, right - rw - 18, y + 4, 16, 16);
                }
                string who = r.IsMe ? "You" : r.Name;
                float nameRoom = right - rw - 22 - (tx + cw + 4);
                if (who.Length > 0 && nameRoom > 20)
                    g.DrawString(who, _font, grey, new RectangleF(tx + cw + 2, y + 5, nameRoom, 15), OneLine);

                // Line 2: how they do on this champion, then tags on the right.
                float ly = y + 23;
                float tagX = right;
                for (int i = r.Tags.Count - 1; i >= 0; i--)
                {
                    var tag = r.Tags[i];
                    var ts = g.MeasureString(tag.Text, _fontSmall);
                    tagX -= ts.Width + 4;
                    using (var tb = new SolidBrush(tag.Color))
                    using (var tp = new Pen(tag.Color))
                    {
                        g.DrawRectangle(tp, tagX, ly + 1, ts.Width + 2, 14);
                        g.DrawString(tag.Text, _fontSmall, tb, tagX + 1, ly + 1.5f);
                    }
                    tagX -= 3;
                }

                float sx = tx;
                if (r.Hidden)
                {
                    g.DrawString("Hidden by the game", _font, grey, sx, ly);
                }
                else if (r.ChampGames > 0 && r.ChampWinRate >= 0)
                {
                    Color c = WinRateColor(r.ChampWinRate, r.ChampGames);
                    // Small win-rate bar.
                    using (var track = new SolidBrush(Color.FromArgb(40, 48, 60))) g.FillRectangle(track, sx, ly + 6, 36, 5);
                    using (var fill = new SolidBrush(c)) g.FillRectangle(fill, sx, ly + 6, 36f * Math.Min(100, r.ChampWinRate) / 100f, 5);
                    sx += 40;
                    string wr = r.ChampWinRate + "%";
                    using (var cb = new SolidBrush(c)) g.DrawString(wr, _fontBold, cb, sx, ly);
                    sx += g.MeasureString(wr, _fontBold).Width;
                    string more = r.ChampGames + (r.ChampGames == 1 ? " game" : " games") + (r.ChampKda.Length > 0 ? "  •  " + r.ChampKda + " KDA" : "");
                    if (r.ChampGames < 5) more += "  •  few games";
                    g.DrawString(more, _font, grey, new RectangleF(sx, ly + 0.5f, Math.Max(10, tagX - sx - 4), 15), OneLine);
                }
                else if (r.Games > 0)
                {
                    string txt = "New on this champ (0 of " + r.Games + ")" + (r.WinRate >= 0 ? "  •  " + r.WinRate + "% overall" : "");
                    using (var ob = new SolidBrush(Orange))
                        g.DrawString(txt, _font, ob, new RectangleF(sx, ly + 0.5f, Math.Max(10, tagX - sx - 4), 15), OneLine);
                }
                else
                {
                    g.DrawString("No recent games found", _font, grey, sx, ly);
                }
            }
        }

        private void DrawBuild(Graphics g, int y, int width)
        {
            using (var line = new Pen(Color.FromArgb(44, 54, 66)))
                g.DrawLine(line, Pad, y - 2, width - Pad, y - 2);
            using (var dim = new SolidBrush(GoldDim))
            using (var gold = new SolidBrush(Gold))
            using (var grey = new SolidBrush(Grey))
            {
                float x = Pad + 2;
                g.DrawString("YOUR BUILD", _fontSmall, dim, x, y + 12);
                x += g.MeasureString("YOUR BUILD", _fontSmall).Width + 6;
                if (_buildChamp.Length > 0)
                {
                    g.DrawString(_buildChamp, _fontBold, gold, x, y + 10);
                    x += g.MeasureString(_buildChamp, _fontBold).Width + 10;
                }
                if (_buildKeystone.Length > 0)
                {
                    var ks = GetIcon(_buildKeystone);
                    if (ks != null) g.DrawImage(ks, x, y + 4, 28, 28);
                    x += 36;
                }
                if (_buildSkills.Count > 0)
                {
                    g.DrawString("Max", _font, grey, x, y + 11);
                    x += g.MeasureString("Max", _font).Width + 2;
                    for (int i = 0; i < _buildSkills.Count; i++)
                    {
                        using (var box = new SolidBrush(Color.FromArgb(28, 38, 52))) g.FillRectangle(box, x, y + 8, 20, 20);
                        using (var pen = new Pen(GoldDim)) g.DrawRectangle(pen, x, y + 8, 20, 20);
                        var ls = g.MeasureString(_buildSkills[i], _fontBold);
                        g.DrawString(_buildSkills[i], _fontBold, gold, x + (20 - ls.Width) / 2 + 1, y + 10);
                        x += 22;
                        if (i < _buildSkills.Count - 1) { g.DrawString("›", _fontBold, grey, x, y + 9); x += 10; }
                    }
                    x += 12;
                }
                foreach (var item in _buildItems)
                {
                    DrawIcon(g, item, x, y + 4, 28, Color.FromArgb(90, 70, 35));
                    x += 32;
                }
                if (_buildBoots.Length > 0)
                {
                    x += 6;
                    DrawIcon(g, _buildBoots, x, y + 4, 28, Color.FromArgb(70, 80, 90));
                }
            }
        }

        private static GraphicsPath RoundedRect(Rectangle r, int radius)
        {
            var path = new GraphicsPath();
            int d = radius * 2;
            path.AddArc(r.X, r.Y, d, d, 180, 90);
            path.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            path.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _timer.Stop();
                _timer.Dispose();
                _fontChamp.Dispose();
                _font.Dispose();
                _fontBold.Dispose();
                _fontSmall.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}

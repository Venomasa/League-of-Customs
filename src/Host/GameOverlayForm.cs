using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace LoLRandomizer
{
    // ======================================================================
    // In-game overlay (Riot policy: only static data available before the game:
    // player scouting and your build. No timers, no live enemy information.)
    // Click-through, never takes focus, visible only while the League game
    // window is in the foreground. Ctrl+Shift+Z shows / hides it.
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

        [StructLayout(LayoutKind.Sequential)]
        private struct OverlayRect { public int Left, Top, Right, Bottom; }

        private class OverlayTag { public string Text; public Color Color; }
        private class OverlayRow
        {
            public string Champ = "", Name = "", Rank = "", Stat = "", Icon = "", Crest = "";
            public List<OverlayTag> Tags = new List<OverlayTag>();
        }

        private const int HotkeyId = 0x4C4F;
        private const int PanelWidth = 760;
        private const int RowHeight = 38;
        private static readonly Color KeyColor = Color.FromArgb(255, 0, 255);
        private static readonly Color PanelColor = Color.FromArgb(10, 16, 26);
        private static readonly Color Gold = Color.FromArgb(240, 230, 210);
        private static readonly Color GoldDim = Color.FromArgb(200, 155, 60);
        private static readonly Color Grey = Color.FromArgb(160, 155, 140);
        private static readonly Color Blue = Color.FromArgb(79, 195, 247);
        private static readonly Color Red = Color.FromArgb(224, 108, 117);

        private readonly System.Windows.Forms.Timer _timer;
        private readonly Font _fontBold = new Font("Segoe UI", 9.5f, FontStyle.Bold);
        private readonly Font _font = new Font("Segoe UI", 8.5f, FontStyle.Regular);
        private readonly Font _fontSmall = new Font("Segoe UI", 7.5f, FontStyle.Bold);
        private readonly string _gameProcessName;
        private List<OverlayRow> _allies = new List<OverlayRow>();
        private List<OverlayRow> _enemies = new List<OverlayRow>();
        private string _build = "";
        private bool _enabled = true;
        private string _phase = "None";
        private bool _userVisible = true;
        private bool _userToggled = false;
        private DateTime _gameStartUtc = DateTime.MinValue;
        private bool _hotkeyRegistered = false;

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
            Opacity = 0.93;
            DoubleBuffered = true;
            Size = new Size(PanelWidth, 120);
            Text = "League of Customs Overlay";
            string testProc = Environment.GetEnvironmentVariable("LOC_OVERLAY_TEST_PROCESS");
            _gameProcessName = string.IsNullOrEmpty(testProc) ? "League of Legends" : testProc;
            IntPtr forceHandle = Handle; // create the window now so the hotkey works before the first show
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

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            // Ctrl+Shift+Z, no auto-repeat
            _hotkeyRegistered = RegisterHotKey(Handle, HotkeyId, 0x2 | 0x4 | 0x4000, 0x5A);
        }

        protected override void OnHandleDestroyed(EventArgs e)
        {
            if (_hotkeyRegistered) UnregisterHotKey(Handle, HotkeyId);
            base.OnHandleDestroyed(e);
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == 0x0312 && m.WParam.ToInt32() == HotkeyId)
            {
                _userVisible = !(_userVisible && IsWindowVisible(Handle));
                _userToggled = true;
                UpdateVisibility();
                return;
            }
            base.WndProc(ref m);
        }

        public void SetEnabled(bool enabled)
        {
            _enabled = enabled;
            UpdateVisibility();
        }

        public void SetPhase(string phase)
        {
            bool inGame = phase == "GameStart" || phase == "InProgress" || phase == "Reconnect";
            bool wasInGame = _phase == "GameStart" || _phase == "InProgress" || _phase == "Reconnect";
            if (inGame && !wasInGame)
            {
                _gameStartUtc = DateTime.UtcNow;
                _userVisible = true;
                _userToggled = false;
            }
            _phase = phase ?? "None";
            UpdateVisibility();
            if (inGame) _timer.Start(); else _timer.Stop();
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
                _build = root.ContainsKey("build") && root["build"] != null ? Clip(root["build"].ToString(), 140) : "";
                int rows = Math.Max(_allies.Count, _enemies.Count);
                int h = 34 + rows * RowHeight + (_build.Length > 0 ? 26 : 0) + 8;
                if (Height != h) Height = h;
                Invalidate();
                UpdateVisibility();
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        // ---- League icons (champion icons, rank crests): downloaded once, cached on disk ----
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
                g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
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
                r.Champ = d.ContainsKey("champ") && d["champ"] != null ? Clip(d["champ"].ToString(), 18) : "";
                r.Icon = d.ContainsKey("icon") && d["icon"] != null ? d["icon"].ToString() : "";
                r.Crest = d.ContainsKey("crest") && d["crest"] != null ? d["crest"].ToString() : "";
                r.Name = d.ContainsKey("name") && d["name"] != null ? Clip(d["name"].ToString(), 18) : "";
                r.Rank = d.ContainsKey("rank") && d["rank"] != null ? Clip(d["rank"].ToString(), 16) : "";
                r.Stat = d.ContainsKey("stat") && d["stat"] != null ? Clip(d["stat"].ToString(), 44) : "";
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
                        r.Tags.Add(new OverlayTag { Text = Clip(Convert.ToString(td["t"]), 14), Color = c });
                        if (r.Tags.Count >= 3) break;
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
                bool inGame = _phase == "GameStart" || _phase == "InProgress" || _phase == "Reconnect";
                if (inGame && !_userToggled && _userVisible && (DateTime.UtcNow - _gameStartUtc).TotalSeconds > AutoHideSeconds)
                {
                    _userVisible = false;
                }
                Rectangle game;
                bool want = _enabled && inGame && _userVisible && (_allies.Count + _enemies.Count) > 0 && TryGetGameWindow(out game);
                if (want)
                {
                    TryGetGameWindow(out game);
                    // Top-left, below the in-game top bar; clear of minimap, abilities and the scoreboard.
                    var loc = new Point(game.Left + Math.Max(12, game.Width / 80), game.Top + (int)(game.Height * 0.10));
                    // HWND_TOPMOST, SWP_NOACTIVATE | SWP_SHOWWINDOW: show above the game without taking focus.
                    if (!IsWindowVisible(Handle) || Location != loc)
                    {
                        SetWindowPos(Handle, new IntPtr(-1), loc.X, loc.Y, Width, Height, 0x0010 | 0x0040);
                        Invalidate();
                    }
                }
                else if (IsWindowVisible(Handle))
                {
                    ShowWindow(Handle, 0); // SW_HIDE
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            // No antialiasing: edge pixels blended with the transparency key would show as a pink fringe.
            g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.None;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
            var panel = new Rectangle(0, 0, Width - 1, Height - 1);
            using (var path = RoundedRect(panel, 6))
            using (var bg = new SolidBrush(PanelColor))
            using (var border = new Pen(Color.FromArgb(120, 90, 40)))
            {
                g.FillPath(bg, path);
                g.DrawPath(border, path);
            }

            using (var gold = new SolidBrush(GoldDim))
            using (var grey = new SolidBrush(Grey))
            {
                g.DrawString("LEAGUE OF CUSTOMS", _fontSmall, gold, 12, 8);
                string hint = "Pre-game intel  •  Ctrl+Shift+Z to hide";
                var hs = g.MeasureString(hint, _fontSmall);
                g.DrawString(hint, _fontSmall, grey, Width - hs.Width - 12, 8);
            }

            int colW = (Width - 36) / 2;
            DrawColumn(g, _allies, 12, 30, colW, Blue, "YOUR TEAM");
            DrawColumn(g, _enemies, 24 + colW, 30, colW, Red, "ENEMIES");

            if (_build.Length > 0)
            {
                int y = 34 + Math.Max(_allies.Count, _enemies.Count) * RowHeight + 2;
                using (var line = new Pen(Color.FromArgb(50, 60, 70)))
                    g.DrawLine(line, 12, y - 2, Width - 12, y - 2);
                using (var gold = new SolidBrush(GoldDim))
                using (var txt = new SolidBrush(Gold))
                {
                    g.DrawString("BUILD", _fontSmall, gold, 12, y + 4);
                    g.DrawString(_build, _font, txt, new RectangleF(58, y + 2, Width - 70, 20));
                }
            }
        }

        private void DrawColumn(Graphics g, List<OverlayRow> rows, int x, int y, int w, Color accent, string title)
        {
            using (var acc = new SolidBrush(accent))
                g.FillRectangle(acc, x, y + 4, 3, Math.Max(0, rows.Count * RowHeight - 6));
            int ry = y;
            using (var champBrush = new SolidBrush(Gold))
            using (var nameBrush = new SolidBrush(Grey))
            using (var rankBrush = new SolidBrush(GoldDim))
            {
                foreach (var r in rows)
                {
                    int cx = x + 10;
                    var champIcon = GetIcon(r.Icon);
                    var oldMode = g.InterpolationMode;
                    g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                    if (champIcon != null) g.DrawImage(champIcon, cx, ry + 1, 32, 32);
                    else using (var ph = new SolidBrush(Color.FromArgb(30, 38, 50))) g.FillRectangle(ph, cx, ry + 1, 32, 32);
                    using (var frame = new Pen(Color.FromArgb(90, 70, 35))) g.DrawRectangle(frame, cx, ry + 1, 32, 32);
                    g.InterpolationMode = oldMode;
                    cx += 40;
                    g.DrawString(r.Champ, _fontBold, champBrush, cx, ry);
                    float cw = g.MeasureString(r.Champ, _fontBold).Width;
                    g.DrawString(r.Name, _font, nameBrush, new RectangleF(cx + cw, ry + 1.5f, Math.Max(10, w - (cx - x) - cw - 112), 16));
                    var rs = g.MeasureString(r.Rank, _font);
                    g.DrawString(r.Rank, _font, rankBrush, x + w - rs.Width, ry + 1.5f);
                    var crest = GetIcon(r.Crest);
                    if (crest != null)
                    {
                        var oldMode2 = g.InterpolationMode;
                        g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                        g.DrawImage(crest, x + w - rs.Width - 19, ry + 1, 18, 18);
                        g.InterpolationMode = oldMode2;
                    }

                    float tx = cx;
                    foreach (var tag in r.Tags)
                    {
                        var ts = g.MeasureString(tag.Text, _fontSmall);
                        using (var tb = new SolidBrush(tag.Color))
                        using (var tp = new Pen(tag.Color))
                        {
                            g.DrawRectangle(tp, tx, ry + 19, ts.Width + 2, 14);
                            g.DrawString(tag.Text, _fontSmall, tb, tx + 1, ry + 19.5f);
                        }
                        tx += ts.Width + 7;
                    }
                    g.DrawString(r.Stat, _font, nameBrush, new RectangleF(tx, ry + 18, x + w - tx, 16));
                    ry += RowHeight;
                }
            }
        }

        private static System.Drawing.Drawing2D.GraphicsPath RoundedRect(Rectangle r, int radius)
        {
            var path = new System.Drawing.Drawing2D.GraphicsPath();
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
                _fontBold.Dispose();
                _font.Dispose();
                _fontSmall.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}

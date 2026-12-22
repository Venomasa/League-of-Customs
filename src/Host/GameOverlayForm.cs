using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace LoLRandomizer
{
    // ======================================================================
    // The overlay window, in three places:
    //   lobby            next to the client: your party, or both teams of a custom game
    //   champion select  next to the client: the build for your pick, damage of both teams
    //   in game          on top of the game: both teams and your build, for the first minutes
    // Riot policy: only static data that was available before the game. No timers, no cooldowns, no live
    // enemy information, nobody the game hides, and it never presses anything for the player.
    // It is a normal window of its own: nothing is injected and the game's memory is not read.
    // It never takes the keyboard focus. In game clicks go through it; next to the client it has a
    // title bar to drag it and an arrow to fold it.
    //   Ctrl+Shift+Z  show / hide in game  (Ctrl+Alt+Z if another app owns it)
    //   Ctrl+Shift+X  unlock to drag it, press again to lock (Ctrl+Alt+X)
    // ======================================================================
    internal class GameOverlayForm : Form
    {
        [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr hWnd, uint flags);
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
        [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hWnd, out OverlayRect r);
        [DllImport("user32.dll")] private static extern bool RegisterHotKey(IntPtr hWnd, int id, uint mods, uint vk);
        [DllImport("user32.dll")] private static extern bool UnregisterHotKey(IntPtr hWnd, int id);
        [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr hWnd, int cmd);
        [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
        [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hWnd);
        [DllImport("user32.dll")] private static extern int GetWindowLong(IntPtr hWnd, int index);
        [DllImport("user32.dll")] private static extern int SetWindowLong(IntPtr hWnd, int index, int value);
        [DllImport("user32.dll", SetLastError = true)] private static extern bool UpdateLayeredWindow(IntPtr hWnd, IntPtr dstDc, IntPtr dst, ref OverlaySize size, IntPtr srcDc, ref OverlayPoint src, int key, ref OverlayBlend blend, int flags);
        [DllImport("user32.dll")] private static extern IntPtr GetDC(IntPtr hWnd);
        [DllImport("user32.dll")] private static extern int ReleaseDC(IntPtr hWnd, IntPtr dc);
        [DllImport("gdi32.dll")] private static extern IntPtr CreateCompatibleDC(IntPtr dc);
        [DllImport("gdi32.dll")] private static extern bool DeleteDC(IntPtr dc);
        [DllImport("gdi32.dll")] private static extern IntPtr SelectObject(IntPtr dc, IntPtr obj);
        [DllImport("gdi32.dll")] private static extern bool DeleteObject(IntPtr obj);

        [StructLayout(LayoutKind.Sequential)]
        private struct OverlayRect { public int Left, Top, Right, Bottom; }
        [StructLayout(LayoutKind.Sequential)]
        private struct OverlaySize { public int Width, Height; }
        [StructLayout(LayoutKind.Sequential)]
        private struct OverlayPoint { public int X, Y; }
        [StructLayout(LayoutKind.Sequential, Pack = 1)]
        private struct OverlayBlend { public byte Op, Flags, Alpha, Format; }

        private const int HotkeyHideId = 0x4C4F, HotkeyMoveId = 0x4C50;
        private const uint ModCtrl = 0x2, ModShift = 0x4, ModAlt = 0x1, ModNoRepeat = 0x4000;
        private const int DockGap = 6, SnapDistance = 18;
        private static readonly IntPtr HwndTopmost = new IntPtr(-1);

        private readonly System.Windows.Forms.Timer _timer;
        private readonly OverlayPainter _painter = new OverlayPainter();
        private readonly string _gameProcessName, _clientProcessName;

        private OverlayModel _model = new OverlayModel();
        private bool _inLobby = true, _inSelect = true, _inGame = true; // settings
        private string _phase = "None", _view = "";
        private Size _size = new Size(1, 1);
        private Rectangle _button = Rectangle.Empty;
        private bool _dirty = true, _drawnCollapsed;
        private float _scale = 1f;

        // In game
        private bool _userVisible = true, _userToggled;
        private DateTime _gameStartUtc = DateTime.MinValue;
        private string _hideKeyLabel = "", _moveKeyLabel = "";
        private bool _moveMode;
        private double _posX = 0.012, _posY = 0.10; // top-left corner as a share of the game window

        // Next to the client
        private bool? _collapsed;    // null: folded only when there is no room next to the client
        private Point? _clientPos;   // where the user dragged it, from the client's top left corner
        private Rectangle _target;   // the game or client window it belongs to

        private bool _pressed, _dragging;
        private Point _dragStartCursor, _dragStartLocation;

        // Shown automatically for the loading screen and first minutes; the hotkey brings it back any time.
        private const int AutoHideSeconds = 180;

        public GameOverlayForm()
        {
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            // Do NOT set TopMost: WinForms applies it with SetWindowPos without SWP_NOACTIVATE, which
            // makes this window steal keyboard focus from the game. WS_EX_TOPMOST in CreateParams instead.
            StartPosition = FormStartPosition.Manual;
            Text = "League of Customs Overlay";
            _gameProcessName = Environment.GetEnvironmentVariable("LOC_OVERLAY_TEST_PROCESS") ?? "League of Legends";
            _clientProcessName = Environment.GetEnvironmentVariable("LOC_OVERLAY_TEST_CLIENT") ?? "LeagueClientUx";
            LoadPosition();
            IntPtr forceHandle = Handle;
            OverlayIcons.Loaded += OnIconLoaded;
            _timer = new System.Windows.Forms.Timer();
            _timer.Interval = 250;
            _timer.Tick += delegate { UpdateVisibility(); };
            // Only looks at the foreground window in a lobby, champion select or game (see SetPhase).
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

        // ---- hotkeys: only while a game runs, so other programs keep Ctrl+Shift+Z the rest of the time ----
        private string RegisterWithFallback(int id, uint vk, string keyName)
        {
            if (RegisterHotKey(Handle, id, ModCtrl | ModShift | ModNoRepeat, vk)) return "Ctrl+Shift+" + keyName;
            if (RegisterHotKey(Handle, id, ModCtrl | ModAlt | ModNoRepeat, vk)) return "Ctrl+Alt+" + keyName;
            AppLog.Warn("overlay", "Could not register a hotkey for " + keyName + ": another program uses it.");
            return "";
        }

        private void SetHotkeys(bool on)
        {
            if (on && _hideKeyLabel.Length == 0 && _moveKeyLabel.Length == 0)
            {
                _hideKeyLabel = RegisterWithFallback(HotkeyHideId, 0x5A, "Z");
                _moveKeyLabel = RegisterWithFallback(HotkeyMoveId, 0x58, "X");
                _dirty = true;
            }
            else if (!on)
            {
                if (_hideKeyLabel.Length > 0) UnregisterHotKey(Handle, HotkeyHideId);
                if (_moveKeyLabel.Length > 0) UnregisterHotKey(Handle, HotkeyMoveId);
                _hideKeyLabel = _moveKeyLabel = "";
            }
        }

        protected override void OnHandleDestroyed(EventArgs e)
        {
            SetHotkeys(false);
            base.OnHandleDestroyed(e);
        }

        protected override void WndProc(ref Message m)
        {
            const int WM_HOTKEY = 0x0312, WM_MOUSEACTIVATE = 0x0021, MA_NOACTIVATE = 3;
            if (m.Msg == WM_MOUSEACTIVATE)
            {
                m.Result = new IntPtr(MA_NOACTIVATE); // clicks and drags must never take focus from the game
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

        private void SetClickThrough(bool on)
        {
            int ex = GetWindowLong(Handle, -20), want = on ? ex | 0x20 : ex & ~0x20;
            if (want != ex) SetWindowLong(Handle, -20, want);
        }

        // ---- in game: clicks reach the overlay only while it is being moved ----
        private void SetMoveMode(bool on)
        {
            _moveMode = on;
            _pressed = _dragging = false;
            if (on)
            {
                _userVisible = true;
                _userToggled = true;
            }
            else SavePosition();
            _dirty = true;
            UpdateVisibility();
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button != MouseButtons.Left || (_view == "game" && !_moveMode)) return;
            _pressed = true;
            _dragStartCursor = Cursor.Position;
            _dragStartLocation = Location;
            Capture = true;
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            var c = Cursor.Position;
            Cursor = _view != "game" && !_dragging && (_drawnCollapsed || _button.Contains(e.Location)) ? Cursors.Hand : Cursors.Default;
            if (!_pressed) return;
            if (!_dragging && Math.Abs(c.X - _dragStartCursor.X) + Math.Abs(c.Y - _dragStartCursor.Y) < 5) return;
            _dragging = true;
            SetWindowPos(Handle, HwndTopmost, _dragStartLocation.X + c.X - _dragStartCursor.X, _dragStartLocation.Y + c.Y - _dragStartCursor.Y, 0, 0, 0x0001 | 0x0010); // NOSIZE | NOACTIVATE
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            if (!_pressed) return;
            bool dragged = _dragging;
            _pressed = _dragging = false;
            Capture = false;
            if (_view == "game")
            {
                if (dragged && _target.Width > 0)
                {
                    int s = OverlayPainter.ShadowSize(_scale);
                    _posX = Math.Max(0, Math.Min(0.95, (Left + s - _target.Left) / (double)_target.Width));
                    _posY = Math.Max(0, Math.Min(0.95, (Top + s - _target.Top) / (double)_target.Height));
                }
            }
            else if (dragged)
            {
                // Dropped back at its own place: follow the client again.
                bool room;
                var home = DockPosition(_target, _size, out room);
                if (Math.Abs(home.X - Left) < SnapDistance && Math.Abs(home.Y - Top) < SnapDistance) _clientPos = null;
                else _clientPos = new Point(Left - _target.Left, Top - _target.Top);
            }
            else if (_drawnCollapsed || _button.Contains(e.Location))
            {
                _collapsed = !_drawnCollapsed;
                _dirty = true;
            }
            else return;
            SavePosition();
            UpdateVisibility();
        }

        // ---- position, kept between games ----
        private static string PositionFile
        {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LeagueOfCustoms", "overlay.json"); }
        }

        private static double? Number(Dictionary<string, object> d, string key, double min, double max)
        {
            if (!d.ContainsKey(key) || d[key] == null) return null;
            try
            {
                double v = Convert.ToDouble(d[key], System.Globalization.CultureInfo.InvariantCulture);
                return v >= min && v <= max ? v : (double?)null;
            }
            catch { return null; }
        }

        private void LoadPosition()
        {
            try
            {
                if (!File.Exists(PositionFile)) return;
                var d = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(PositionFile, Encoding.UTF8));
                if (d == null) return;
                _posX = Number(d, "x", 0, 0.95) ?? _posX;
                _posY = Number(d, "y", 0, 0.95) ?? _posY;
                double? cx = Number(d, "clientX", -9000, 9000), cy = Number(d, "clientY", -9000, 9000);
                if (cx != null && cy != null) _clientPos = new Point((int)cx, (int)cy);
                if (d.ContainsKey("folded") && d["folded"] is bool) _collapsed = (bool)d["folded"];
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        private void SavePosition()
        {
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(PositionFile));
                var d = new Dictionary<string, object> { { "x", Math.Round(_posX, 4) }, { "y", Math.Round(_posY, 4) } };
                if (_clientPos != null) { d["clientX"] = _clientPos.Value.X; d["clientY"] = _clientPos.Value.Y; }
                if (_collapsed != null) d["folded"] = _collapsed.Value;
                File.WriteAllText(PositionFile, new JavaScriptSerializer().Serialize(d), new UTF8Encoding(false));
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        // ---- input from the app ----
        public void SetPlaces(bool lobby, bool select, bool game)
        {
            _inLobby = lobby;
            _inSelect = select;
            _inGame = game;
            ApplyPhase();
        }

        private static string ViewOf(string phase)
        {
            switch (phase)
            {
                case "Lobby": case "Matchmaking": case "ReadyCheck": return "lobby";
                case "ChampSelect": return "select";
                case "GameStart": case "InProgress": case "Reconnect": return "game";
                default: return "";
            }
        }

        public void SetPhase(string phase)
        {
            string before = ViewOf(_phase);
            _phase = phase ?? "None";
            if (ViewOf(_phase) == "game" && before != "game")
            {
                _gameStartUtc = DateTime.UtcNow;
                _userVisible = true;
                _userToggled = false;
            }
            ApplyPhase();
        }

        private void ApplyPhase()
        {
            string view = ViewOf(_phase);
            if ((view == "lobby" && !_inLobby) || (view == "select" && !_inSelect) || (view == "game" && !_inGame)) view = "";
            if (view != _view)
            {
                _view = view;
                _dirty = true;
                _pressed = _dragging = false;
            }
            if (view != "game" && _moveMode) SetMoveMode(false);
            SetHotkeys(view == "game");
            UpdateVisibility();
            if (view.Length > 0) _timer.Start(); else _timer.Stop();
        }

        public void SetModel(string json)
        {
            try
            {
                var m = OverlayModel.Parse(json);
                if (m == null) return;
                _model = m;
                foreach (var url in m.IconUrls()) OverlayIcons.Get(url); // load them before they are on screen
                _dirty = true;
                UpdateVisibility();
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        private void OnIconLoaded()
        {
            // The timer redraws, so ten icons arriving together cost one drawing.
            _dirty = true;
        }

        // ---- where it goes ----
        private bool TryGetTarget(out Rectangle rect)
        {
            rect = Rectangle.Empty;
            try
            {
                IntPtr fg = GetForegroundWindow();
                if (fg == IntPtr.Zero) return false;
                uint pid;
                GetWindowThreadProcessId(fg, out pid);
                if (pid == 0) return false;
                string want = _view == "game" ? _gameProcessName : _clientProcessName;
                using (var p = Process.GetProcessById((int)pid))
                    if (!string.Equals(p.ProcessName, want, StringComparison.OrdinalIgnoreCase)) return false;
                if (_view != "game")
                {
                    IntPtr root = GetAncestor(fg, 2); // GA_ROOT
                    if (root != IntPtr.Zero) fg = root;
                }
                OverlayRect r;
                if (!GetWindowRect(fg, out r)) return false;
                rect = Rectangle.FromLTRB(r.Left, r.Top, r.Right, r.Bottom);
                return rect.Width > 200 && rect.Height > 200;
            }
            catch { return false; }
        }

        // Right of the client, else left of it, else a small bar above it (room = false).
        private Point DockPosition(Rectangle client, Size size, out bool room)
        {
            int s = OverlayPainter.ShadowSize(_scale), w = size.Width - s * 2, h = size.Height - s * 2;
            var screen = Screen.FromRectangle(client).WorkingArea;
            int full = (int)(OverlayPainter.SideWidth * _scale);
            int y = Math.Max(screen.Top, Math.Min(client.Top, screen.Bottom - h));
            room = true;
            if (client.Right + DockGap + full <= screen.Right) return new Point(client.Right + DockGap - s, y - s);
            if (client.Left - DockGap - full >= screen.Left) return new Point(client.Left - DockGap - w - s, y - s);
            room = false;
            int bar = (int)(32 * _scale);
            int top = client.Top - bar - DockGap >= screen.Top ? client.Top - bar - DockGap : screen.Top;
            return new Point(Math.Min(client.Right, screen.Right) - w - s, Math.Max(screen.Top, Math.Min(top, screen.Bottom - h)) - s);
        }

        private bool HasContent()
        {
            if (_model.IsEmpty) return false;
            // Data of the phase before is never shown: the page sends a new model for each view.
            return _model.View == _view;
        }

        private void UpdateVisibility()
        {
            try
            {
                if (_view == "game" && !_userToggled && _userVisible && (DateTime.UtcNow - _gameStartUtc).TotalSeconds > AutoHideSeconds) _userVisible = false;
                Rectangle target = Rectangle.Empty;
                bool want = _view.Length > 0 && HasContent() && (_view != "game" || _userVisible) && TryGetTarget(out target);
                if (!want)
                {
                    if (IsWindowVisible(Handle) && !_pressed) ShowWindow(Handle, 0); // SW_HIDE
                    return;
                }
                _target = target;
                if (_pressed) return;

                // Same look on every resolution.
                float scale = _view == "game" ? Math.Max(0.75f, Math.Min(1.6f, target.Height / 1080f)) : Math.Max(0.9f, Math.Min(1.15f, target.Height / 720f));
                if (Math.Abs(scale - _scale) > 0.01f) { _scale = scale; _dirty = true; }
                SetClickThrough(_view == "game" && !_moveMode);

                bool room;
                DockPosition(target, _size, out room);
                bool collapsed = _view != "game" && (_collapsed ?? (!room && _clientPos == null));
                if (collapsed != _drawnCollapsed) _dirty = true;
                if (_dirty) Draw(collapsed);

                Point loc;
                int s = OverlayPainter.ShadowSize(_scale);
                if (_view == "game")
                {
                    loc = new Point(
                        Math.Max(target.Left, Math.Min(target.Right - _size.Width + s * 2, target.Left + (int)(_posX * target.Width))) - s,
                        Math.Max(target.Top, Math.Min(target.Bottom - _size.Height + s * 2, target.Top + (int)(_posY * target.Height))) - s);
                }
                else if (_clientPos == null) loc = DockPosition(target, _size, out room);
                else
                {
                    // Where the user put it, but never off the screens.
                    loc = new Point(target.Left + _clientPos.Value.X, target.Top + _clientPos.Value.Y);
                    var area = Screen.FromPoint(new Point(loc.X + _size.Width / 2, loc.Y + 24)).WorkingArea;
                    loc = new Point(
                        Math.Max(area.Left - s, Math.Min(area.Right - _size.Width + s, loc.X)),
                        Math.Max(area.Top - s, Math.Min(area.Bottom - _size.Height + s, loc.Y)));
                }
                // HWND_TOPMOST, NOSIZE | NOACTIVATE | SHOWWINDOW: show above the game without taking focus.
                if (!IsWindowVisible(Handle) || Location != loc) SetWindowPos(Handle, HwndTopmost, loc.X, loc.Y, 0, 0, 0x0001 | 0x0010 | 0x0040);
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        private string Hint()
        {
            if (_moveMode) return "Drag to move, then " + (_moveKeyLabel.Length > 0 ? _moveKeyLabel : "the move key") + " to lock";
            var parts = new List<string>();
            if (_hideKeyLabel.Length > 0) parts.Add(_hideKeyLabel + " hide");
            if (_moveKeyLabel.Length > 0) parts.Add(_moveKeyLabel + " move");
            return parts.Count > 0 ? string.Join("     ", parts.ToArray()) : "Turn it off in Settings";
        }

        // Hands the picture, with its own transparency, to Windows. Nothing is painted between two changes.
        private void Draw(bool collapsed)
        {
            _dirty = false;
            using (var bmp = _painter.Render(_model, _scale, collapsed, _moveMode, Hint(), out _button))
            {
                _drawnCollapsed = collapsed;
                _size = bmp.Size;
                IntPtr screen = GetDC(IntPtr.Zero), dc = CreateCompatibleDC(screen), hbmp = IntPtr.Zero, old = IntPtr.Zero;
                try
                {
                    hbmp = bmp.GetHbitmap(Color.FromArgb(0));
                    old = SelectObject(dc, hbmp);
                    var size = new OverlaySize { Width = bmp.Width, Height = bmp.Height };
                    var src = new OverlayPoint();
                    var blend = new OverlayBlend { Op = 0, Flags = 0, Alpha = 255, Format = 1 };
                    if (!UpdateLayeredWindow(Handle, screen, IntPtr.Zero, ref size, dc, ref src, 0, ref blend, 2))
                        AppLog.Warn("overlay", "Could not draw the overlay (error " + Marshal.GetLastWin32Error() + ").");
                }
                finally
                {
                    if (old != IntPtr.Zero) SelectObject(dc, old);
                    if (hbmp != IntPtr.Zero) DeleteObject(hbmp);
                    DeleteDC(dc);
                    ReleaseDC(IntPtr.Zero, screen);
                }
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                OverlayIcons.Loaded -= OnIconLoaded;
                _timer.Stop();
                _timer.Dispose();
                _painter.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}

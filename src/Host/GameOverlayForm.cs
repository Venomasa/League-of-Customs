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
    //   in game          on top of the game: both teams and your build
    // Riot policy: only static data that was available before the game. No timers, no cooldowns, no live
    // enemy information, nobody the game hides, and it never plays for the player. Its buttons, in
    // champion select, import the build the overlay shows and open its tabs (Pressed).
    // It is a normal window of its own: nothing is injected and the game's memory is not read.
    // It never takes the keyboard focus. Drag it by its title bar, fold it with the arrow, close it with the X.
    // Once the game has loaded it is only a strip with the build, until its button brings back the rest.
    // In game only the title bar and the tabs take clicks (OverlayOptions.Mouse); they go through the rest.
    // Four keys do the same in game: hide, move, next tab, small or large (OverlayOptions). League does not
    // always let a registered hotkey through, so the state of those keys is looked at as well.
    // Next to the client the name of an item, rune or champion shows while the mouse is on it.
    // ======================================================================
    internal class GameOverlayForm : Form
    {
        [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr hWnd, uint flags);
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
        [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hWnd, out OverlayRect r);
        [DllImport("user32.dll")] private static extern bool RegisterHotKey(IntPtr hWnd, int id, uint mods, uint vk);
        [DllImport("user32.dll")] private static extern bool UnregisterHotKey(IntPtr hWnd, int id);
        [DllImport("user32.dll")] private static extern short GetAsyncKeyState(int vk);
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

        private const int HotkeyHideId = 0x4C4F, HotkeyMoveId = 0x4C50, HotkeyTabId = 0x4C51, HotkeySizeId = 0x4C52;
        private const uint ModNoRepeat = 0x4000;
        private const int DockGap = 6, SnapDistance = 18;
        private static readonly IntPtr HwndTopmost = new IntPtr(-1);

        private readonly System.Windows.Forms.Timer _timer, _inputTimer;
        private readonly OverlayPainter _painter = new OverlayPainter();
        private readonly string _gameProcessName, _clientProcessName;

        private OverlayModel _model = new OverlayModel();
        private OverlayOptions _options = new OverlayOptions();
        private string _phase = "None", _view = "";
        private Size _size = new Size(1, 1), _full; // drawn, and at scale 1
        private OverlayButtons _buttons = new OverlayButtons();
        private bool _dirty = true;
        private OverlayLook _look; // drawn
        private float _scale = 1f;

        // In game
        private bool _userVisible = true, _userToggled;
        private DateTime _gameStartUtc = DateTime.MinValue;
        private bool _keysOn, _gameInFront, _gameFolded;
        private bool _keysBlocked;   // League runs as administrator and this app does not: no key press arrives
        private readonly KeyWatch[] _keys =
        {
            new KeyWatch(HotkeyHideId, "Hide", o => o.HideKey), new KeyWatch(HotkeyMoveId, "Move", o => o.MoveKey),
            new KeyWatch(HotkeyTabId, "Tab", o => o.TabKey) { OnlyInFront = true }, new KeyWatch(HotkeySizeId, "Size", o => o.SizeKey) { OnlyInFront = true }
        };
        private bool _moveMode;
        private bool? _gameSmall;    // null: small once the game has loaded
        private const double StartX = 0.012, StartY = 0.10;
        private double _posX = StartX, _posY = StartY; // top-left corner as a share of the game window

        // Next to the client
        private bool _closed;        // the X; back with the next phase
        private bool? _collapsed;    // null: folded only when there is no room next to the client
        private Point? _clientPos;   // where the user dragged it, from the client's top left corner
        private Rectangle _target;   // the game or client window it belongs to

        public Action<string, string> Pressed; // what (OverlaySpot.Action) and which one
        private bool _pressed, _dragging;
        private Point _dragStartCursor, _dragStartLocation;

        // One of the keys. A press can arrive twice, as a hotkey and as a changed key state: it counts once.
        private class KeyWatch
        {
            public readonly int Id;
            public readonly string Name;
            public bool OnlyInFront;
            public readonly Func<OverlayOptions, OverlayKey> Of; // null: no key for it
            public bool Registered, Noted;
            public int HotkeyAt = Environment.TickCount - 5000, StateAt = Environment.TickCount - 5000;
            public KeyWatch(int id, string name, Func<OverlayOptions, OverlayKey> of) { Id = id; Name = name; Of = of; }
        }
        private const int SamePressMs = 400;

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
            _inputTimer = new System.Windows.Forms.Timer();
            _inputTimer.Interval = 30;
            _inputTimer.Tick += delegate { WatchInput(); };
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

        // ---- keys: only while a game runs, so other programs keep them the rest of the time ----
        private void SetHotkeys(bool on)
        {
            if (on == _keysOn) return;
            _keysOn = on;
            if (!on)
            {
                foreach (var k in _keys)
                {
                    if (k.Registered) UnregisterHotKey(Handle, k.Id);
                    k.Registered = k.Noted = false;
                }
                _codesDown.Clear();
                _inputTimer.Stop();
                return;
            }
            var said = new List<string>();
            foreach (var k in _keys)
            {
                var key = k.Of(_options);
                bool later = k.OnlyInFront && !_gameInFront;
                k.Registered = key != null && !later && RegisterHotKey(Handle, k.Id, key.Mods | ModNoRepeat, key.Code);
                said.Add(k.Name.ToLowerInvariant() + " " + (key == null ? "none" : key.Label + (k.Registered || later ? "" : " (used by another program)")));
            }
            AppLog.Info("overlay", "Game: " + string.Join(", ", said.ToArray()));
            _keysBlocked = ProcessRights.LeagueKeepsKeys();
            if (_keysBlocked) AppLog.Warn("overlay", "League runs as administrator and this app does not, so Windows keeps the overlay keys from it.");
            _dirty = true;
            // What was typed before the game is still marked as "pressed since the last look": that is no key press now.
            foreach (var k in _keys) if (k.Of(_options) != null) WasPressed((int)k.Of(_options).Code);
            foreach (int code in new[] { 0x10, 0x11, 0x12 }) WasPressed(code);
            _ctrlBefore = _shiftBefore = _altBefore = false;
            _inputTimer.Start();
        }

        // Next tab and size are of no use while another window is in front: there the keys stay that program's own.
        private void SetFrontKeys(bool front)
        {
            foreach (var k in _keys)
            {
                var key = k.Of(_options);
                if (!k.OnlyInFront || key == null || k.Registered == front) continue;
                if (front) k.Registered = RegisterHotKey(Handle, k.Id, key.Mods | ModNoRepeat, key.Code);
                else { UnregisterHotKey(Handle, k.Id); k.Registered = false; }
            }
        }

        private static bool IsDown(int vk) { return (GetAsyncKeyState(vk) & 0x8000) != 0; }

        // Also a press that came and went since the last look.
        private static bool WasPressed(int vk) { return (GetAsyncKeyState(vk) & 0x8001) != 0; }

        // Ctrl, Shift and Alt at the last look. A quick tap of Ctrl+Alt+X can let go of Ctrl or Alt before the
        // next look, while X still counts as pressed: a modifier held at the last look still counts.
        private bool _ctrlBefore, _shiftBefore, _altBefore;
        private readonly HashSet<int> _codesDown = new HashSet<int>(); // the letters (or F keys) held at the last look

        private readonly Dictionary<uint, bool> _codesNow = new Dictionary<uint, bool>(); // pressed since the last look

        // Every 30 ms while a game runs.
        private void WatchInput()
        {
            try
            {
                // A press is the letter going down, with exactly the modifiers held at that moment. Letting go of Alt
                // before X after Ctrl+Alt+X is no press of Ctrl+X. Two actions can use the same letter, and the
                // "pressed since the last look" bit is gone after the first read: each letter is read once, and
                // before the modifiers, which are pressed first.
                _codesNow.Clear();
                foreach (var k in _keys)
                {
                    var key = k.Of(_options);
                    if (key != null && !_codesNow.ContainsKey(key.Code)) _codesNow[key.Code] = NewPress((int)key.Code);
                }
                bool ctrl = WasPressed(0x11) || _ctrlBefore, shift = WasPressed(0x10) || _shiftBefore, alt = WasPressed(0x12) || _altBefore;
                _ctrlBefore = IsDown(0x11); _shiftBefore = IsDown(0x10); _altBefore = IsDown(0x12);
                foreach (var k in _keys)
                {
                    var key = k.Of(_options);
                    if (key != null && _codesNow[key.Code] && key.Held(ctrl, shift, alt)) StatePress(k);
                }
                UpdateClickThrough();
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        private bool NewPress(int code)
        {
            bool pressed = WasPressed(code), before = _codesDown.Contains(code);
            if (IsDown(code)) _codesDown.Add(code); else _codesDown.Remove(code);
            return pressed && !before;
        }

        private void StatePress(KeyWatch watch)
        {
            if (!_gameInFront) { AppLog.Info("overlay", "A key press while the game was not in front: ignored."); return; }
            if (Environment.TickCount - watch.HotkeyAt < SamePressMs) return;
            watch.StateAt = Environment.TickCount;
            NoteKey(watch, "key state");
            OnKey(watch.Id);
        }

        // Once per game and key, so a report shows which way they arrive.
        private void NoteKey(KeyWatch watch, string way)
        {
            if (watch.Noted) return;
            watch.Noted = true;
            AppLog.Info("overlay", watch.Name + " key arrived as " + way + ".");
        }

        private void OnKey(int id)
        {
            if (id == HotkeyTabId || id == HotkeySizeId)
            {
                // They change what is on screen, so there has to be something, and the game in front.
                if (!_gameInFront || !IsWindowVisible(Handle)) return;
                if (id == HotkeySizeId) ToggleSize(); else NextTab();
                return;
            }
            AppLog.Info("overlay", (id == HotkeyMoveId ? "Move" : "Hide") + " key: " + (id == HotkeyMoveId ? (_moveMode ? "locking" : "moving") : "show/hide") + ".");
            if (id == HotkeyMoveId) SetMoveMode(!_moveMode);
            else SetShown(!(_userVisible && IsWindowVisible(Handle)));
        }

        // Small or large, like the button. Folded to its title bar it opens first.
        private void ToggleSize()
        {
            if (_look == OverlayLook.Folded) Unfold();
            else if (OverlayPainter.HasSmall(_model)) _gameSmall = _look != OverlayLook.Small;
            _dirty = true;
            UpdateVisibility();
        }

        // The tab after the open one, the first after the last. The small one and the title bar have no tabs: all of it comes first.
        private void NextTab()
        {
            if (_look != OverlayLook.Full)
            {
                Unfold();
                _gameSmall = false;
                _dirty = true;
                UpdateVisibility();
                return;
            }
            var tabs = _model.Tabs;
            if (tabs.Count < 2 || Pressed == null) return;
            Pressed("tab", tabs[(tabs.FindIndex(t => t.On) + 1) % tabs.Count].Id);
        }

        private void Unfold()
        {
            if (!_gameFolded) return;
            _gameFolded = false;
            SavePosition();
        }

        private void SetShown(bool on)
        {
            _userVisible = on;
            _userToggled = true;
            _closed = !on;
            if (!on && _moveMode) SetMoveMode(false);
            UpdateVisibility();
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
                var watch = Array.Find(_keys, k => k.Id == id);
                if (watch != null)
                {
                    if (Environment.TickCount - watch.StateAt < SamePressMs) return;
                    watch.HotkeyAt = Environment.TickCount;
                    NoteKey(watch, "hotkey");
                    OnKey(id);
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

        // What takes clicks in game: the title bar and the tabs under it.
        private bool OnBar(Point p) { return _buttons.Header.Contains(p) || _buttons.Tabs.Contains(p); }

        // In game clicks reach the title bar and the tabs, and all of it while it is being moved.
        // A button that is already held belongs to the game: dragging the camera over the bar changes nothing.
        // And only once the mouse rests on the bar: passing over it while playing (moving the camera at the edge
        // of the screen, clicking to walk) used to land on the overlay, every few seconds in a live game.
        private DateTime _overBarSince = DateTime.MinValue;
        private const int RestOnBarMs = 350;

        private void UpdateClickThrough()
        {
            if (_pressed) return;
            bool through = false;
            if (_view == "game" && !_moveMode)
            {
                bool now = (GetWindowLong(Handle, -20) & 0x20) != 0;
                bool held = IsDown(1) || IsDown(2) || IsDown(4);
                var at = new Point(Cursor.Position.X - Left, Cursor.Position.Y - Top);
                bool over = _options.Mouse && IsWindowVisible(Handle) && OnBar(at);
                if (!over || (now && held)) _overBarSince = DateTime.MinValue;
                else if (_overBarSince == DateTime.MinValue) _overBarSince = DateTime.UtcNow;
                bool rested = over && _overBarSince != DateTime.MinValue && (DateTime.UtcNow - _overBarSince).TotalMilliseconds >= RestOnBarMs;
                // The top row of the screen moves the camera: never the overlay's.
                bool edge = Cursor.Position.Y <= _target.Top + 1;
                through = !rested || edge || (now && held);
            }
            SetClickThrough(through);
        }

        private void SetMoveMode(bool on)
        {
            if (on != _moveMode) AppLog.Info("overlay", on ? "Move mode on." : "Locked at " + Math.Round(_posX, 3) + ", " + Math.Round(_posY, 3) + ".");
            _moveMode = on;
            _pressed = _dragging = false;
            if (on)
            {
                _userVisible = true;
                _userToggled = true;
                _closed = false;
            }
            else SavePosition();
            _dirty = true;
            UpdateVisibility();
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button != MouseButtons.Left || (_view == "game" && !_moveMode && !OnBar(e.Location))) return;
            _pressed = true;
            _dragStartCursor = Cursor.Position;
            _dragStartLocation = Location;
            Capture = true;
        }

        // The name of the picture under the mouse. Not in game, where the mouse belongs to the game.
        private string _tip = "";

        private void ShowName(Point? at)
        {
            var tip = at == null || _view == "game" ? null : _buttons.TipAt(at.Value);
            string now = tip == null ? "" : tip.Text + tip.Area;
            if (now == _tip) return;
            _tip = now;
            _painter.Mouse = tip == null ? null : at;
            _dirty = true;
            UpdateVisibility();
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            ShowName(null);
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            if (!_pressed) ShowName(e.Location);
            var c = Cursor.Position;
            bool onButton = _buttons.Lock.Contains(e.Location) || _buttons.Fold.Contains(e.Location) || _buttons.Close.Contains(e.Location) || _buttons.Resize.Contains(e.Location) || _buttons.SpotAt(e.Location) != null;
            bool movable = _moveMode || (_view != "game" && _buttons.Header.Contains(e.Location));
            Cursor = !_dragging && onButton ? Cursors.Hand : _dragging || movable ? Cursors.SizeAll : Cursors.Default;
            if (!_pressed) return;
            // Locked in game: the title bar and the tabs still take clicks, but only the move mode moves it.
            if (_view == "game" && !_moveMode) return;
            if (!_dragging && Math.Abs(c.X - _dragStartCursor.X) + Math.Abs(c.Y - _dragStartCursor.Y) < 5) return;
            _dragging = true;
            SetWindowPos(Handle, HwndTopmost, _dragStartLocation.X + c.X - _dragStartCursor.X, _dragStartLocation.Y + c.Y - _dragStartCursor.Y, 0, 0, 0x0001 | 0x0010); // NOSIZE | NOACTIVATE
        }

        // Another window took the mouse in the middle of a drag: keep it where it is.
        protected override void OnMouseCaptureChanged(EventArgs e)
        {
            base.OnMouseCaptureChanged(e);
            if (!_pressed || Capture) return;
            bool dragged = _dragging;
            _pressed = _dragging = false;
            if (dragged) KeepDraggedPosition();
        }

        private void KeepDraggedPosition()
        {
            if (_view == "game")
            {
                if (_target.Width <= 0) return;
                int s = OverlayPainter.ShadowSize(_scale);
                _posX = Math.Max(0, Math.Min(0.95, (Left + s - _target.Left) / (double)_target.Width));
                _posY = Math.Max(0, Math.Min(0.95, (Top + s - _target.Top) / (double)_target.Height));
            }
            else
            {
                // Dropped back at its own place: follow the client again.
                bool room;
                var home = DockPosition(_target, _size, out room);
                if (Math.Abs(home.X - Left) < SnapDistance && Math.Abs(home.Y - Top) < SnapDistance) _clientPos = null;
                else _clientPos = new Point(Left - _target.Left, Top - _target.Top);
            }
            SavePosition();
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            // While moving, a right click anywhere locks it too.
            if (e.Button == MouseButtons.Right && _moveMode && !_dragging) { SetMoveMode(false); return; }
            if (!_pressed) return;
            bool dragged = _dragging;
            _pressed = _dragging = false;
            Capture = false;
            var spot = _buttons.SpotAt(e.Location);
            if (_view == "game" && (dragged || _moveMode)) AppLog.Info("overlay", "Click " + (dragged ? "and drag " : "") + "in game" + (_moveMode ? " while moving" : "") + (_buttons.Lock.Contains(e.Location) ? " on Lock" : "") + ".");
            if (dragged) KeepDraggedPosition();
            else if (_moveMode && _buttons.Lock.Contains(e.Location)) { SetMoveMode(false); return; }
            else if (_buttons.Close.Contains(e.Location)) { SetShown(false); return; }
            else if (spot != null) { if (Pressed != null) Pressed(spot.Value.Action, spot.Value.Value); return; }
            else if (_buttons.Resize.Contains(e.Location)) { _gameSmall = _look != OverlayLook.Small; _dirty = true; }
            else if (_buttons.Fold.Contains(e.Location) || (_look == OverlayLook.Folded && _buttons.Header.Contains(e.Location)))
            {
                bool fold = _look != OverlayLook.Folded;
                if (_view == "game") _gameFolded = fold; else _collapsed = fold;
                _dirty = true;
                SavePosition();
            }
            else return;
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
                if (d.ContainsKey("gameFolded") && d["gameFolded"] is bool) _gameFolded = (bool)d["gameFolded"];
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
                if (_gameFolded) d["gameFolded"] = true;
                File.WriteAllText(PositionFile, new JavaScriptSerializer().Serialize(d), new UTF8Encoding(false));
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        private static string LabelOf(OverlayKey key) { return key == null ? "" : key.Label; }

        // ---- input from the app ----
        public void SetOptions(OverlayOptions options)
        {
            bool newKeys = Array.Exists(_keys, k => LabelOf(k.Of(options)) != LabelOf(k.Of(_options)));
            _options = options;
            _dirty = true;
            if (newKeys) SetHotkeys(false); // ApplyPhase takes the new ones
            ApplyPhase();
        }

        // From the settings page: bring it back, or put it back where it started.
        public void ShowNow()
        {
            _gameFolded = false;
            _collapsed = null;
            _dirty = true;
            SetShown(true);
        }

        public void ResetPosition()
        {
            _posX = StartX;
            _posY = StartY;
            _clientPos = null;
            SavePosition();
            ShowNow();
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
                _gameSmall = null;
            }
            ApplyPhase();
        }

        private void ApplyPhase()
        {
            string view = ViewOf(_phase);
            if ((view == "lobby" && !_options.Lobby) || (view == "select" && !_options.Select) || (view == "game" && !_options.Game)) view = "";
            if (view != _view)
            {
                _view = view;
                _dirty = true;
                _pressed = _dragging = false;
                _closed = false;
                _gameInFront = false;
                _tip = "";
                _painter.Mouse = null;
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
                if (_view == "game" && !_userToggled && _userVisible && _options.AutoHideMinutes > 0 && (DateTime.UtcNow - _gameStartUtc).TotalMinutes > _options.AutoHideMinutes) _userVisible = false;
                Rectangle target = Rectangle.Empty;
                bool inFront = _view.Length > 0 && TryGetTarget(out target);
                bool wasInFront = _gameInFront;
                _gameInFront = inFront && _view == "game";
                if (_keysOn && _gameInFront != wasInFront) SetFrontKeys(_gameInFront);
                bool want = inFront && HasContent() && (_view == "game" ? _userVisible : !_closed);
                if (!want)
                {
                    if (IsWindowVisible(Handle) && !_pressed) ShowWindow(Handle, 0); // SW_HIDE
                    return;
                }
                _target = target;
                if (_pressed) return;

                // Same look on every resolution.
                float scale = _view == "game" ? Math.Max(0.75f, Math.Min(1.6f, target.Height / 1080f)) : Math.Max(0.9f, Math.Min(1.15f, target.Height / 720f));
                scale *= _options.Scale;
                UpdateClickThrough();

                bool room;
                DockPosition(target, _size, out room);
                bool collapsed = _view == "game" ? _gameFolded && !_moveMode : _collapsed ?? (!room && _clientPos == null);
                var look = collapsed ? OverlayLook.Folded
                    : _view == "game" && (_gameSmall ?? (_options.Small && _model.Playing)) && OverlayPainter.HasSmall(_model) ? OverlayLook.Small : OverlayLook.Full;
                if (look != _look) _dirty = true;
                // Never larger than the game, or the screen next to the client.
                if (_dirty) _full = _painter.Measure(_model, look);
                var space = _view == "game" ? target.Size : Screen.FromRectangle(target).WorkingArea.Size;
                scale = Math.Max(0.5f, Math.Min(scale, Math.Min(space.Width / (float)_full.Width, space.Height / (float)_full.Height)));
                if (Math.Abs(scale - _scale) > 0.004f) { _scale = scale; _dirty = true; }
                if (_dirty) Draw(look);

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
            if (_keysBlocked && !_moveMode) return "Keys off: League runs as administrator";
            if (_moveMode) return "Drag, then Lock or " + _options.MoveKey.Label;
            var parts = new List<string>(); // as in the settings' example (overlay_settings.js)
            foreach (var k in _keys) if (k.Of(_options) != null) parts.Add(k.Of(_options).Label + " " + k.Name.ToLowerInvariant());
            return string.Join("   ", parts.ToArray());
        }

        // Hands the picture, with its own transparency, to Windows. Nothing is painted between two changes.
        private void Draw(OverlayLook look)
        {
            _dirty = false;
            using (var bmp = _painter.Render(_model, _scale, look, _moveMode, Hint(), out _buttons))
            {
                _look = look;
                _size = bmp.Size;
                IntPtr screen = GetDC(IntPtr.Zero), dc = CreateCompatibleDC(screen), hbmp = IntPtr.Zero, old = IntPtr.Zero;
                try
                {
                    hbmp = bmp.GetHbitmap(Color.FromArgb(0));
                    old = SelectObject(dc, hbmp);
                    var size = new OverlaySize { Width = bmp.Width, Height = bmp.Height };
                    var src = new OverlayPoint();
                    var blend = new OverlayBlend { Op = 0, Flags = 0, Alpha = (byte)(_moveMode ? 255 : Math.Round(255 * _options.Opacity)), Format = 1 };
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
                _inputTimer.Stop();
                _inputTimer.Dispose();
                _painter.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}

// Windowed full screen: the window covers one whole screen, taskbar included, and stays a normal window,
// so Alt+Tab, the overlay and other programs work as before.
// Part of MainForm; see src/LeagueOfCustoms.cs for fields shared by all parts.
using System;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace LoLRandomizer
{
    public partial class MainForm
    {
        private const int WM_DISPLAYCHANGE = 0x7E;
        // The pages are made for a window of about this size. On a larger screen they are drawn larger.
        private const double PageWidth = 1440, PageHeight = 800;

        private bool _fullScreen;
        private Rectangle _windowBounds;      // where the window was before
        private DateTime _lastTitlePress = DateTime.MinValue;
        private Point _lastTitlePoint;

        [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int w, int h, uint flags);

        // A strip around the page that belongs to the window: Windows resizes by it (see WndProc).
        private const int EdgeWidth = 5;
        private void KeepEdges()
        {
            this.Padding = new Padding(_fullScreen ? 0 : EdgeWidth);
        }

        // Without a frame of its own Windows neither starts resizing at an edge nor shows its arrows, so both are asked for here.
        private bool OnEdge(ref Message m)
        {
            int edge = m.Msg == WM_NCLBUTTONDOWN ? (int)m.WParam : m.Msg == 0x20 /* WM_SETCURSOR */ ? (int)m.LParam & 0xFFFF : 0;
            if (_fullScreen || edge < HTLEFT || edge > HTBOTTOMRIGHT) return false;
            if (m.Msg == WM_NCLBUTTONDOWN)
            {
                m.WParam = (IntPtr)(0xF000 + edge - HTLEFT + 1); // SC_SIZE and the side: left is 1, bottom right is 8
                m.Msg = 0x112; // WM_SYSCOMMAND
                base.WndProc(ref m);
                return true;
            }
            Cursor.Current = edge == HTLEFT || edge == HTRIGHT ? Cursors.SizeWE
                : edge == HTTOP || edge == HTBOTTOM ? Cursors.SizeNS
                : edge == HTTOPLEFT || edge == HTBOTTOMRIGHT ? Cursors.SizeNWSE : Cursors.SizeNESW;
            m.Result = (IntPtr)1;
            return true;
        }

        // The file holds the name of the screen; no file = a normal window.
        private static string FullScreenFile { get { return BackgroundFile("full_screen.txt"); } }

        // At the start, before the window is shown.
        private void RestoreFullScreen()
        {
            try
            {
                if (!File.Exists(FullScreenFile)) return;
                string name = File.ReadAllText(FullScreenFile).Trim();
                Screen screen = Screen.AllScreens.FirstOrDefault(s => s.DeviceName == name) ?? Screen.PrimaryScreen;
                Rectangle free = screen.WorkingArea;
                _windowBounds = new Rectangle(free.X + Math.Max(0, (free.Width - this.Width) / 2), free.Y + Math.Max(0, (free.Height - this.Height) / 2), this.Width, this.Height);
                _fullScreen = true;
                KeepEdges();
                this.StartPosition = FormStartPosition.Manual;
                this.Bounds = screen.Bounds;
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        private void SetFullScreen(bool on)
        {
            if (on != _fullScreen)
            {
                Screen screen = Screen.FromControl(this);
                if (on) _windowBounds = this.Bounds;
                _fullScreen = on;
                KeepEdges();
                this.Bounds = on ? screen.Bounds : _windowBounds;
                try
                {
                    if (on) File.WriteAllText(FullScreenFile, screen.DeviceName);
                    else File.Delete(FullScreenFile);
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                FitPage();
            }
            TellPageFullScreen();
        }

        private void FitPage()
        {
            if (_webView == null || _webView.CoreWebView2 == null) return;
            double zoom = _fullScreen ? Math.Min(this.Width / PageWidth, this.Height / PageHeight) : 1;
            _webView.ZoomFactor = Math.Max(1, Math.Floor(zoom * 20) / 20);
        }

        private void TellPageFullScreen()
        {
            PostToWeb(_fullScreen ? "{\"fullScreen\":true}" : "{\"fullScreen\":false}");
        }

        // A screen was added, removed or got another resolution.
        private void OnScreensChanged()
        {
            if (!_fullScreen) return;
            this.Bounds = Screen.FromControl(this).Bounds;
            FitPage();
        }

        // Pressing the title bar moves the window; pressing it twice switches, like the title bar of other programs.
        private void OnTitlePress()
        {
            Point at = Cursor.Position;
            Size near = SystemInformation.DoubleClickSize;
            bool twice = (DateTime.UtcNow - _lastTitlePress).TotalMilliseconds < SystemInformation.DoubleClickTime
                && Math.Abs(at.X - _lastTitlePoint.X) <= near.Width && Math.Abs(at.Y - _lastTitlePoint.Y) <= near.Height;
            _lastTitlePress = twice ? DateTime.MinValue : DateTime.UtcNow;
            _lastTitlePoint = at;
            if (twice) { SetFullScreen(!_fullScreen); return; }
            if (_fullScreen) return;
            ReleaseCapture();
            SendMessage(this.Handle, WM_NCLBUTTONDOWN, HT_CAPTION, 0);
        }

        // The window came up by itself: it must not cover the League client that has just opened.
        private void StayBehind()
        {
            IntPtr front = GetForegroundWindow();
            if (_fullScreen && front != IntPtr.Zero && front != this.Handle) SetWindowPos(this.Handle, front, 0, 0, 0, 0, 0x13); // no move, no size, no focus
        }
    }
}

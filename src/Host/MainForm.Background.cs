// Running next to the clock: closing the window hides it, one copy runs at a time, start with Windows,
// and the window comes back when the League client opens.
// Part of MainForm; see src/LeagueOfCustoms.cs for fields shared by all parts.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

namespace LoLRandomizer
{
    // The first copy keeps the mutex. A later one asks it to show its window and ends.
    internal static class SingleInstance
    {
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int RegisterWindowMessage(string name);
        [DllImport("user32.dll")] private static extern bool PostMessage(IntPtr window, int msg, IntPtr w, IntPtr l);
        [DllImport("user32.dll")] private static extern bool AllowSetForegroundWindow(int pid);
        [DllImport("user32.dll")] private static extern bool ChangeWindowMessageFilterEx(IntPtr window, int msg, int action, IntPtr info);

        // Developer-only: LOC_INSTANCE gives a copy under test its own name.
        private static readonly string Name = "LeagueOfCustoms" + Environment.GetEnvironmentVariable("LOC_INSTANCE");
        public static readonly int ShowMessage = RegisterWindowMessage(Name + ".Show");
        private static Mutex _mutex;

        // False: another copy runs already. wait: how long that copy may take to end.
        public static bool Take(int wait)
        {
            try
            {
                var mutex = new Mutex(false, "Local\\" + Name);
                bool got;
                try { got = mutex.WaitOne(wait); }
                catch (AbandonedMutexException) { got = true; } // the other copy crashed
                if (got) _mutex = mutex;
                else mutex.Dispose();
                return got;
            }
            catch (UnauthorizedAccessException) { return false; } // it runs as administrator
        }

        // Before this copy ends, so that opening the app again right away works. Same thread as Take().
        public static void Release()
        {
            if (_mutex == null) return;
            try { _mutex.ReleaseMutex(); _mutex.Dispose(); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            _mutex = null;
        }

        public static void ShowOther()
        {
            AllowSetForegroundWindow(-1);
            PostMessage((IntPtr)0xFFFF, ShowMessage, IntPtr.Zero, IntPtr.Zero); // to every top level window, hidden ones too
        }

        // Windows keeps messages of normal programs away from one that runs as administrator.
        public static void Accept(IntPtr window)
        {
            try { ChangeWindowMessageFilterEx(window, ShowMessage, 1, IntPtr.Zero); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }
    }

    // "Start with Windows", kept where Windows has it, so the switch always shows the truth.
    internal static class AutoStart
    {
        public const string BackgroundArg = "--background";
        private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string ApprovedKey = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"; // Task Manager, Startup
        private const string ValueName = "LeagueOfCustoms";

        private static string Command { get { return "\"" + Application.ExecutablePath + "\" " + BackgroundArg; } }

        public static bool On
        {
            get
            {
                using (var run = Registry.CurrentUser.OpenSubKey(RunKey))
                using (var approved = Registry.CurrentUser.OpenSubKey(ApprovedKey))
                {
                    if (run == null || !(run.GetValue(ValueName) is string)) return false;
                    var state = approved != null ? approved.GetValue(ValueName) as byte[] : null;
                    return state == null || state.Length == 0 || (state[0] & 1) == 0; // odd: switched off in Task Manager
                }
            }
        }

        public static void Set(bool on)
        {
            using (var run = Registry.CurrentUser.CreateSubKey(RunKey))
            {
                if (on) run.SetValue(ValueName, Command);
                else run.DeleteValue(ValueName, false);
            }
            using (var approved = Registry.CurrentUser.OpenSubKey(ApprovedKey, true))
                if (approved != null) approved.DeleteValue(ValueName, false);
        }

        // The portable copy was moved: Windows would start a file that is gone.
        public static void Repair()
        {
            using (var run = Registry.CurrentUser.OpenSubKey(RunKey, true))
            {
                string command = run != null ? run.GetValue(ValueName) as string : null;
                if (string.IsNullOrEmpty(command)) return;
                string file = command.Split(new[] { '"' }, StringSplitOptions.RemoveEmptyEntries)[0];
                if (!File.Exists(file)) run.SetValue(ValueName, Command);
            }
        }
    }

    public partial class MainForm
    {
        private NotifyIcon _tray;
        private bool _startHidden;     // no window at the start
        private bool _hidden;          // running next to the clock
        private bool _quitting;
        private bool _quietShow;       // show the window without taking the keyboard
        private bool _closeToTray;     // off until the page sent the settings: without a page, closing must end the app
        private bool _showWithLeague;
        private int _shownForClient;   // process id of the League client the window came up for

        private static string BackgroundFile(string name)
        {
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LeagueOfCustoms", name);
        }

        // Started by Windows, or after an update that was installed while the window was hidden.
        private static bool WantsHiddenStart(string[] args)
        {
            if (Array.IndexOf(args, AutoStart.BackgroundArg) >= 0) return true;
            try
            {
                var marker = new FileInfo(BackgroundFile("start_hidden.txt"));
                if (!marker.Exists) return false;
                bool fresh = (DateTime.UtcNow - marker.LastWriteTimeUtc).TotalMinutes < 5;
                marker.Delete();
                return fresh;
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); return false; }
        }

        // UI thread, at the start.
        private void SetUpBackground()
        {
            var menu = new ContextMenuStrip();
            var open = new ToolStripMenuItem("Open League of Customs", null, delegate { ShowAgain(true); });
            open.Font = new Font(open.Font, FontStyle.Bold);
            menu.Items.Add(open);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(new ToolStripMenuItem("Quit", null, delegate { Quit(); }));
            _tray = new NotifyIcon { Icon = this.Icon, Text = this.Text, ContextMenuStrip = menu };
            _tray.MouseClick += delegate (object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) ShowAgain(true); };
            _tray.BalloonTipClicked += delegate { ShowAgain(true); };

            _startHidden = WantsHiddenStart(Environment.GetCommandLineArgs());
            if (_startHidden) { _hidden = true; _tray.Visible = true; }
            try { AutoStart.Repair(); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        // Application.Run shows the window. Started in the background it only gets its handle.
        protected override void SetVisibleCore(bool value)
        {
            if (_startHidden && value)
            {
                _startHidden = false;
                if (!this.IsHandleCreated) CreateHandle();
                value = false;
            }
            base.SetVisibleCore(value);
        }

        protected override bool ShowWithoutActivation { get { return _quietShow; } }

        private void HideToTray()
        {
            _hidden = true;
            _tray.Visible = true;
            this.Hide();
            TellPageHidden();
            try
            {
                string told = BackgroundFile("tray_hint_shown.txt");
                if (File.Exists(told)) return;
                File.WriteAllText(told, "");
                _tray.ShowBalloonTip(8000, "Still running", "League of Customs waits here for your next game. Right-click the icon to quit, or change this in Settings.", ToolTipIcon.None);
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        private void ShowAgain(bool activate)
        {
            _hidden = _startHidden = false;
            _quietShow = !activate;
            try
            {
                this.Show();
                if (this.WindowState == FormWindowState.Minimized) this.WindowState = FormWindowState.Normal;
                if (activate) { this.Activate(); SetForegroundWindow(this.Handle); }
                else StayBehind();
            }
            finally { _quietShow = false; }
            _tray.Visible = false;
            TellPageHidden();
        }

        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr window);

        private void Quit()
        {
            _quitting = true;
            Application.Exit();
        }

        // The page installs an update by itself while nobody looks at it.
        private void TellPageHidden()
        {
            PostToWeb(_hidden ? "{\"appHidden\":true}" : "{\"appHidden\":false}");
        }

        // True: the window hides and the app stays. Only when the user closes it, not when Windows shuts down.
        private bool StaysInBackground(FormClosingEventArgs e)
        {
            if (_quitting || !_closeToTray || e.CloseReason != CloseReason.UserClosing) return false;
            e.Cancel = true;
            HideToTray();
            return true;
        }

        private void EndBackground()
        {
            if (_tray != null) { _tray.Visible = false; _tray.Dispose(); }
            SingleInstance.Release();
        }

        // The League client opened. Once per client: a window closed again stays closed until the next one.
        private void OnLeagueClient(int pid)
        {
            if (!_isRunning || this.IsDisposed || !this.IsHandleCreated) return;
            try
            {
                this.BeginInvoke((Action)delegate
                {
                    if (pid == _shownForClient) return;
                    _shownForClient = pid;
                    if (_hidden && _showWithLeague && !GameRuns()) ShowAgain(false);
                });
            }
            catch (InvalidOperationException) { }
        }

        private static bool GameRuns()
        {
            var games = System.Diagnostics.Process.GetProcessesByName("League of Legends");
            foreach (var g in games) g.Dispose();
            return games.Length > 0;
        }

        // Without its browser the window stays empty for good, and next to the clock nobody would notice.
        private readonly List<DateTime> _failures = new List<DateTime>();

        private void OnBrowserFailed(object sender, CoreWebView2ProcessFailedEventArgs e)
        {
            AppLog.Warn("browser", "Process failed: " + e.ProcessFailedKind + " " + e.Reason);
            bool page = e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited;
            if (!page && e.ProcessFailedKind != CoreWebView2ProcessFailedKind.BrowserProcessExited) return;
            _failures.RemoveAll(t => (DateTime.UtcNow - t).TotalMinutes > 10);
            _failures.Add(DateTime.UtcNow);
            if (_failures.Count > 3) return;
            try
            {
                if (page) { _webView.CoreWebView2.Reload(); return; }
                using (System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(Application.ExecutablePath, ProcessRights.RestartArg + " " + System.Diagnostics.Process.GetCurrentProcess().Id + (_hidden ? " " + AutoStart.BackgroundArg : "")) { UseShellExecute = false })) { }
                Quit();
            }
            catch (Exception ex) { AppLog.Error("browser", ex); }
        }

        private void SetAppOptions(string json)
        {
            var d = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(json);
            _closeToTray = LcuBool(d, "closeToTray");
            _showWithLeague = LcuBool(d, "showWithLeague");
            if (_hidden) TellPageHidden();
        }

        private void SendAutoStart(string error)
        {
            bool on = false;
            try { on = AutoStart.On; } catch (Exception ex) { error = ex.Message; }
            PostToWeb(new JavaScriptSerializer().Serialize(new Dictionary<string, object> { { "autoStart", true }, { "on", on }, { "error", error } }));
        }

        private void SetAutoStart(bool on)
        {
            string error = null;
            try { AutoStart.Set(on); }
            catch (Exception ex) { AppLog.Error("autostart", ex); error = ex.Message; }
            SendAutoStart(error);
        }
    }
}

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("League of Customs")]
[assembly: AssemblyDescription("League of Customs - Companion & Custom Match Team Randomizer")]
[assembly: AssemblyConfiguration("")]
[assembly: AssemblyCompany("Venomasa")]
[assembly: AssemblyProduct("League of Customs")]
[assembly: AssemblyCopyright("Copyright آ© Venomasa 2026")]
[assembly: AssemblyTrademark("")]
[assembly: AssemblyCulture("")]
[assembly: ComVisible(false)]
[assembly: AssemblyVersion("0.7.1.0")]
[assembly: AssemblyFileVersion("0.7.1.0")]

namespace LoLRandomizer
{
    static class Program
    {
        [DllImport("shell32.dll", SetLastError = true)]
        private static extern void SetCurrentProcessExplicitAppUserModelID([MarshalAs(UnmanagedType.LPWStr)] string AppID);

        [STAThread]
        static void Main()
        {
            try
            {
                SetCurrentProcessExplicitAppUserModelID("Venomasa.LeagueOfCustoms");
            }
            catch { }

            AppDomain.CurrentDomain.UnhandledException += delegate (object s, UnhandledExceptionEventArgs e)
            {
                try { File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "crash.log"), e.ExceptionObject != null ? e.ExceptionObject.ToString() : "Unknown crash"); } catch { }
            };
            Application.ThreadException += delegate (object s, System.Threading.ThreadExceptionEventArgs e)
            {
                try { File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "crash.log"), e.Exception != null ? e.Exception.ToString() : "Unknown thread exception"); } catch { }
            };
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            try
            {
                Application.Run(new MainForm());
            }
            catch (Exception ex)
            {
                try { File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "crash.log"), ex.ToString()); } catch { }
            }
        }
    }

    public class MainForm : Form
    {
        [DllImport("user32.dll")]
        public static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        public static extern IntPtr SendMessage(IntPtr hWnd, int Msg, int wParam, int lParam);

        private const int WM_NCLBUTTONDOWN = 0xA1;
        private const int HT_CAPTION = 0x2;

        private const int WM_NCHITTEST = 0x84;
        private const int HTBORDER = 18;
        private const int HTBOTTOM = 15;
        private const int HTBOTTOMLEFT = 16;
        private const int HTBOTTOMRIGHT = 17;
        private const int HTLEFT = 10;
        private const int HTRIGHT = 11;
        private const int HTTOP = 12;
        private const int HTTOPLEFT = 13;
        private const int HTTOPRIGHT = 14;

        private WebView2 _webView;
        private HttpListener _fallbackListener;
        private volatile bool _isRunning = true;
        private byte[] _embeddedHtml = null;
        public const string DEFAULT_PROXY_URL = "https://league-of-customs-proxy.sniperasa8.workers.dev/";
        public const string CUSTOMS_CLIENT_TOKEN = "loc_secure_tok_9b2f41d7e8";
        private static string _proxyUrl = DEFAULT_PROXY_URL;
        private static bool _useProxy = true;
        private static readonly UTF8Encoding Utf8NoBom = new UTF8Encoding(false);
        private static string _latestVerifiedLeaguePatch = "16.20.1";
        private const int FALLBACK_HTTP_PORT = 9137;
        private static readonly object _userDataLock = new object();
        private LcuEventSocket _lcuEvents;
        private GameOverlayForm _overlay;

        // UI thread only.
        private GameOverlayForm EnsureOverlay()
        {
            if (_overlay == null || _overlay.IsDisposed) _overlay = new GameOverlayForm();
            return _overlay;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct FLASHWINFO
        {
            public uint cbSize;
            public IntPtr hwnd;
            public uint dwFlags;
            public uint uCount;
            public uint dwTimeout;
        }

        [DllImport("user32.dll")]
        private static extern bool FlashWindowEx(ref FLASHWINFO pwfi);

        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();

        // Flash the taskbar button (until the window is focused) when champ select starts,
        // so the lobby intel is one click away, like Porofessor's pop-up.
        private void OnLcuPhaseChanged(string phase)
        {
            if (_isRunning && !this.IsDisposed && this.IsHandleCreated)
            {
                try
                {
                    string p = phase;
                    this.BeginInvoke((Action)delegate { try { EnsureOverlay().SetPhase(p); } catch { } });
                }
                catch (InvalidOperationException) { }
            }
            if (phase != "ChampSelect") return;
            if (!_isRunning || this.IsDisposed || !this.IsHandleCreated) return;
            try
            {
                this.BeginInvoke((Action)delegate
                {
                    try
                    {
                        if (GetForegroundWindow() == this.Handle) return;
                        var fi = new FLASHWINFO();
                        fi.cbSize = (uint)Marshal.SizeOf(typeof(FLASHWINFO));
                        fi.hwnd = this.Handle;
                        fi.dwFlags = 0x3 | 0xC; // FLASHW_ALL | FLASHW_TIMERNOFG
                        fi.uCount = 5;
                        fi.dwTimeout = 0;
                        FlashWindowEx(ref fi);
                    }
                    catch { }
                });
            }
            catch (InvalidOperationException) { }
        }

        public static string AppVersionTag
        {
            get
            {
                Version v = Assembly.GetExecutingAssembly().GetName().Version;
                return "v" + v.Major + "." + v.Minor + "." + v.Build;
            }
        }

        public static bool IsLoopbackHost(string host)
        {
            if (string.IsNullOrEmpty(host)) return false;
            return host == "127.0.0.1" || host.Equals("localhost", StringComparison.OrdinalIgnoreCase) || host == "[::1]" || host == "::1";
        }

        // Only absolute http(s) URLs may be handed to the Windows shell; anything else
        // (file:, UNC paths, exe paths, custom protocols) could launch programs.
        public static bool IsSafeWebUrl(string url)
        {
            if (string.IsNullOrEmpty(url)) return false;
            Uri u;
            if (!Uri.TryCreate(url.Trim(), UriKind.Absolute, out u)) return false;
            return u.Scheme == Uri.UriSchemeHttps || u.Scheme == Uri.UriSchemeHttp;
        }

        // Posts a message to the page from any thread without throwing when the window is closing.
        private void PostToWeb(string json)
        {
            if (json == null || !_isRunning || this.IsDisposed || this.Disposing || !this.IsHandleCreated) return;
            try
            {
                this.BeginInvoke((Action)delegate
                {
                    try
                    {
                        if (_webView != null && _webView.CoreWebView2 != null) _webView.CoreWebView2.PostWebMessageAsString(json);
                    }
                    catch { }
                });
            }
            catch (InvalidOperationException) { }
        }

        public MainForm()
        {
            LoadProxySettings();
            // Only the local League client (self-signed cert on 127.0.0.1) may bypass TLS validation.
            // Every remote host (GitHub updates, Riot, proxy, op.gg) keeps full certificate checks.
            ServicePointManager.ServerCertificateValidationCallback = delegate (object sender, System.Security.Cryptography.X509Certificates.X509Certificate cert, System.Security.Cryptography.X509Certificates.X509Chain chain, System.Net.Security.SslPolicyErrors errors)
            {
                if (errors == System.Net.Security.SslPolicyErrors.None) return true;
                HttpWebRequest hr = sender as HttpWebRequest;
                return hr != null && IsLoopbackHost(hr.RequestUri.Host);
            };
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
            ServicePointManager.DefaultConnectionLimit = 64;
            ServicePointManager.Expect100Continue = false;

            try
            {
                ServicePoint sp = ServicePointManager.FindServicePoint(new Uri("https://mcp-api.op.gg/mcp"));
                sp.ConnectionLeaseTimeout = 120000;
                sp.MaxIdleTime = 120000;
            }
            catch { }

            this.Text = "League of Customs " + AppVersionTag;
            this.FormBorderStyle = FormBorderStyle.None;
            this.StartPosition = FormStartPosition.CenterScreen;
            this.Size = new Size(1260, 860);
            this.MinimumSize = new Size(960, 680);
            this.BackColor = Color.FromArgb(1, 10, 19);
            this.ShowIcon = true;

            try
            {
                // 1. First extract high-res icon directly from compiled executable resources
                this.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch { }

            if (this.Icon == null)
            {
                try
                {
                    string iconPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "assets", "app.ico");
                    if (!File.Exists(iconPath))
                    {
                        iconPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "app.ico");
                    }
                    if (File.Exists(iconPath))
                    {
                        this.Icon = new Icon(iconPath);
                    }
                }
                catch { }
            }

            LoadEmbeddedHtml();

            _webView = new WebView2();
            _webView.Dock = DockStyle.Fill;
            _webView.DefaultBackgroundColor = Color.FromArgb(1, 10, 19);
            this.Controls.Add(_webView);

            StartFallbackHttpServer();

            InitializeWebViewAsync();
        }

        [DllImport("user32.dll", EntryPoint = "SendMessage", CharSet = CharSet.Auto)]
        private static extern IntPtr SendMessageIcon(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

        private const uint WM_SETICON = 0x0080;
        private const int ICON_SMALL = 0;
        private const int ICON_BIG = 1;

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            if (this.Icon != null)
            {
                try
                {
                    SendMessageIcon(this.Handle, WM_SETICON, (IntPtr)ICON_SMALL, this.Icon.Handle);
                    SendMessageIcon(this.Handle, WM_SETICON, (IntPtr)ICON_BIG, this.Icon.Handle);
                }
                catch { }
            }
        }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.Style |= 0x00020000; // WS_MINIMIZEBOX
                cp.Style |= 0x00080000; // WS_SYSMENU
                return cp;
            }
        }

        protected override void WndProc(ref Message m)
        {
            base.WndProc(ref m);

            // Allow border resizing on borderless form
            if (m.Msg == WM_NCHITTEST && (int)m.Result == 1) // HTCLIENT
            {
                Point p = this.PointToClient(new Point(m.LParam.ToInt32()));
                int border = 8;

                if (p.X < border && p.Y < border) m.Result = (IntPtr)HTTOPLEFT;
                else if (p.X > this.ClientSize.Width - border && p.Y < border) m.Result = (IntPtr)HTTOPRIGHT;
                else if (p.X < border && p.Y > this.ClientSize.Height - border) m.Result = (IntPtr)HTBOTTOMLEFT;
                else if (p.X > this.ClientSize.Width - border && p.Y > this.ClientSize.Height - border) m.Result = (IntPtr)HTBOTTOMRIGHT;
                else if (p.X < border) m.Result = (IntPtr)HTLEFT;
                else if (p.X > this.ClientSize.Width - border) m.Result = (IntPtr)HTRIGHT;
                else if (p.Y < border) m.Result = (IntPtr)HTTOP;
                else if (p.Y > this.ClientSize.Height - border) m.Result = (IntPtr)HTBOTTOM;
            }
        }

        private async void InitializeWebViewAsync()
        {
            try
            {
                string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                string appFolder = Path.Combine(localAppData, "LeagueOfCustoms");
                if (!Directory.Exists(appFolder)) Directory.CreateDirectory(appFolder);
                string userDataFolder = Path.Combine(appFolder, "WebView2Data");

                var options = new CoreWebView2EnvironmentOptions();
                options.AdditionalBrowserArguments = "--disable-background-timer-throttling=false --disable-renderer-backgrounding=false";
                // Developer-only: LOC_REMOTE_DEBUG_PORT=9333 exposes DevTools on 127.0.0.1 for automated UI tests.
                string debugPort = Environment.GetEnvironmentVariable("LOC_REMOTE_DEBUG_PORT");
                int dbgPort;
                if (!string.IsNullOrEmpty(debugPort) && int.TryParse(debugPort, out dbgPort) && dbgPort > 1024 && dbgPort < 65536)
                {
                    options.AdditionalBrowserArguments += " --remote-debugging-address=127.0.0.1 --remote-debugging-port=" + dbgPort;
                }
                var env = await CoreWebView2Environment.CreateAsync(null, userDataFolder, options);
                await _webView.EnsureCoreWebView2Async(env);

                _webView.CoreWebView2.Settings.IsStatusBarEnabled = false;
                _webView.CoreWebView2.Settings.AreDevToolsEnabled = true;
                _webView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
                _webView.CoreWebView2.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Low;

                // v0.7.1: Image asset local disk caching filter
                try
                {
                    _webView.CoreWebView2.AddWebResourceRequestedFilter("https://ddragon.leagueoflegends.com/cdn/*", CoreWebView2WebResourceContext.Image);
                    _webView.CoreWebView2.AddWebResourceRequestedFilter("https://raw.communitydragon.org/*", CoreWebView2WebResourceContext.Image);
                    _webView.CoreWebView2.AddWebResourceRequestedFilter("https://cmsassets.rgpub.io/*", CoreWebView2WebResourceContext.Image);
                    _webView.CoreWebView2.WebResourceRequested += OnWebResourceRequested;
                }
                catch { }

                _webView.CoreWebView2.PermissionRequested += delegate (object s, CoreWebView2PermissionRequestedEventArgs args)
                {
                    if (args.PermissionKind == CoreWebView2PermissionKind.ClipboardRead)
                    {
                        args.State = CoreWebView2PermissionState.Allow;
                        args.Handled = true;
                    }
                };

                _webView.CoreWebView2.NewWindowRequested += delegate (object s, CoreWebView2NewWindowRequestedEventArgs args)
                {
                    args.Handled = true;
                    try
                    {
                        string uri = args.Uri ?? "";
                        if (Regex.IsMatch(uri, @"\.(png|jpe?g|webp|gif|svg)($|\?)", RegexOptions.IgnoreCase) || uri.Contains("cmsassets.rgpub.io") || uri.Contains("images.contentstack.io"))
                        {
                            var ser = new JavaScriptSerializer();
                            var dict = new Dictionary<string, object>
                            {
                                { "lightboxType", "open-image" },
                                { "url", uri }
                            };
                            PostToWeb(ser.Serialize(dict));
                            return;
                        }
                        if (IsSafeWebUrl(uri))
                        {
                            Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true });
                        }
                    }
                    catch { }
                };

                _webView.CoreWebView2.WebMessageReceived += OnWebMessageReceived;

                string localPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "src", "index.html");
                if (!File.Exists(localPath))
                {
                    localPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "index.html");
                }

                // Ensure disk HTML in AppData is always refreshed from latest embedded binary
                string diskHtmlPath = Path.Combine(appFolder, "index.html");
                if (_embeddedHtml != null && _embeddedHtml.Length > 0)
                {
                    try
                    {
                        File.WriteAllBytes(diskHtmlPath, _embeddedHtml);
                        if (!File.Exists(localPath))
                        {
                            localPath = diskHtmlPath;
                        }
                    }
                    catch { }
                }

                if (File.Exists(localPath))
                {
                    _webView.CoreWebView2.Navigate(new Uri(localPath).AbsoluteUri);
                }
                else if (_embeddedHtml != null && _embeddedHtml.Length > 0)
                {
                    string html = Encoding.UTF8.GetString(_embeddedHtml);
                    _webView.CoreWebView2.NavigateToString(html);
                }
                else
                {
                    _webView.CoreWebView2.NavigateToString("<html><body style='background:#010a13;color:#f0e6d3;font-family:sans-serif;'><h3>League of Customs: index.html not found.</h3></body></html>");
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show("Failed to initialize WebView2: " + ex.Message, "League of Customs", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private void OnWebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            try
            {
                string msg = e.TryGetWebMessageAsString();
                if (string.IsNullOrEmpty(msg)) return;

                if (msg.StartsWith("overlay-update:"))
                {
                    EnsureOverlay().SetModel(msg.Substring("overlay-update:".Length));
                }
                else if (msg == "overlay-enabled:true" || msg == "overlay-enabled:false")
                {
                    EnsureOverlay().SetEnabled(msg.EndsWith("true"));
                }
                else if (msg.StartsWith("get-post-game:"))
                {
                    string pgReq = msg.Substring("get-post-game:".Length);
                    Task.Run(() => PostToWeb(GetPostGameJson(pgReq)));
                }
                else if (msg.StartsWith("scout-players:"))
                {
                    string scoutReq = msg.Substring("scout-players:".Length);
                    Task.Run(() => PostToWeb(ScoutPlayersJson(scoutReq)));
                }
                else if (msg == "get-my-champ-select")
                {
                    Task.Run(() => PostToWeb(GetMyChampSelectJson()));
                }
                else if (msg.StartsWith("get-champion-build:"))
                {
                    string buildReq = msg.Substring("get-champion-build:".Length);
                    Task.Run(() => PostToWeb(FetchChampionBuildJson(buildReq)));
                }
                else if (msg.StartsWith("import-build:"))
                {
                    string importPayload = msg.Substring("import-build:".Length);
                    Task.Run(() =>
                    {
                        string json = InjectSoloLoadoutJson(importPayload);
                        PostToWeb(json.Replace("\"injectType\":\"solo-loadout\"", "\"injectType\":\"build-import\""));
                    });
                }
                else if (msg == "lcu-events-subscribe")
                {
                    if (_lcuEvents == null)
                    {
                        _lcuEvents = new LcuEventSocket(PostToWeb, OnLcuPhaseChanged);
                        _lcuEvents.Start();
                    }
                    else
                    {
                        _lcuEvents.RepostState();
                    }
                }
                else if (msg == "minimize")
                {
                    this.WindowState = FormWindowState.Minimized;
                }
                else if (msg == "close")
                {
                    this.Close();
                    Application.Exit();
                }
                else if (msg == "drag")
                {
                    ReleaseCapture();
                    SendMessage(this.Handle, WM_NCLBUTTONDOWN, HT_CAPTION, 0);
                }
                else if (msg.StartsWith("open-url:"))
                {
                    string url = msg.Substring("open-url:".Length).Trim();
                    if (IsSafeWebUrl(url))
                    {
                        try
                        {
                            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
                        }
                        catch { }
                    }
                }
                else if (msg.StartsWith("copy-clipboard:"))
                {
                    string text = msg.Substring("copy-clipboard:".Length);
                    try
                    {
                        Clipboard.SetText(text);
                    }
                    catch { }
                }
                else if (msg.StartsWith("download-image:"))
                {
                    string payload = msg.Substring("download-image:".Length);
                    ThreadPool.QueueUserWorkItem(delegate
                    {
                        try
                        {
                            string url = payload;
                            string filename = "download.png";
                            if (payload.StartsWith("{"))
                            {
                                var ser = new JavaScriptSerializer();
                                var dict = ser.Deserialize<Dictionary<string, string>>(payload);
                                if (dict.ContainsKey("url")) url = dict["url"];
                                if (dict.ContainsKey("filename")) filename = dict["filename"];
                            }
                            else if (payload.Contains("|"))
                            {
                                var parts = payload.Split(new char[] { '|' }, 2);
                                url = parts[0];
                                if (parts.Length > 1) filename = parts[1];
                            }

                            if (!IsSafeWebUrl(url))
                            {
                                throw new InvalidOperationException("Only http(s) image links can be downloaded.");
                            }

                            foreach (char c in Path.GetInvalidFileNameChars())
                            {
                                filename = filename.Replace(c, '_');
                            }
                            if (string.IsNullOrWhiteSpace(filename)) filename = "image.png";

                            string downloadsFolder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
                            if (!Directory.Exists(downloadsFolder))
                            {
                                downloadsFolder = Path.GetTempPath();
                            }

                            string savePath = Path.Combine(downloadsFolder, filename);
                            int counter = 1;
                            string baseName = Path.GetFileNameWithoutExtension(filename);
                            string ext = Path.GetExtension(filename);
                            if (string.IsNullOrEmpty(ext)) ext = ".png";
                            while (File.Exists(savePath))
                            {
                                savePath = Path.Combine(downloadsFolder, string.Format("{0} ({1}){2}", baseName, counter, ext));
                                counter++;
                            }

                            using (var wc = new WebClient())
                            {
                                wc.Headers.Add("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
                                wc.DownloadFile(new Uri(url), savePath);
                            }

                            var resDict = new Dictionary<string, object>
                            {
                                { "type", "image-downloaded" },
                                { "success", true },
                                { "path", savePath },
                                { "filename", Path.GetFileName(savePath) }
                            };
                            var serializer = new JavaScriptSerializer();
                            PostToWeb(serializer.Serialize(resDict));
                        }
                        catch (Exception ex)
                        {
                            var resDict = new Dictionary<string, object>
                            {
                                { "type", "image-downloaded" },
                                { "success", false },
                                { "error", ex.Message }
                            };
                            var serializer = new JavaScriptSerializer();
                            PostToWeb(serializer.Serialize(resDict));
                        }
                    });
                }
                else if (msg == "read-clipboard")
                {
                    try
                    {
                        string clipText = "";
                        this.Invoke((Action)delegate
                        {
                            try
                            {
                                if (Clipboard.ContainsText()) clipText = Clipboard.GetText();
                            }
                            catch { }
                        });
                        var ser = new JavaScriptSerializer();
                        var dict = new Dictionary<string, object>
                        {
                            { "clipboardType", "clipboard-text" },
                            { "text", clipText }
                        };
                        _webView.CoreWebView2.PostWebMessageAsString(ser.Serialize(dict));
                    }
                    catch { }
                }
                else if (msg.StartsWith("save-user-data:"))
                {
                    string jsonPayload = msg.Substring("save-user-data:".Length);
                    Task.Run(() =>
                    {
                        try
                        {
                            UpdateProxySettingsFromJson(jsonPayload);
                            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                            string locFolder = Path.Combine(appData, "LeagueOfCustoms");
                            if (!Directory.Exists(locFolder)) Directory.CreateDirectory(locFolder);
                            string filePath = Path.Combine(locFolder, "user_data.json");
                            // Saves can overlap (several quick setting changes): serialize them and write
                            // through a temp file so a crash never leaves a half-written user_data.json.
                            lock (_userDataLock)
                            {
                                string tmpPath = filePath + ".tmp";
                                File.WriteAllText(tmpPath, jsonPayload, Encoding.UTF8);
                                if (File.Exists(filePath)) File.Replace(tmpPath, filePath, null);
                                else File.Move(tmpPath, filePath);
                            }
                        }
                        catch { }
                    });
                }
                else if (msg == "load-user-data")
                {
                    Task.Run(() =>
                    {
                        try
                        {
                            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                            string filePath = Path.Combine(appData, "LeagueOfCustoms", "user_data.json");
                            string json = File.Exists(filePath) ? File.ReadAllText(filePath, Encoding.UTF8) : "{}";
                            var resDict = new Dictionary<string, object>
                            {
                                { "userDataType", "user-data-loaded" },
                                { "data", json }
                            };
                            var ser = new JavaScriptSerializer();
                            string responseMsg = ser.Serialize(resDict);
                            PostToWeb(responseMsg);
                        }
                        catch { }
                    });
                }
                else if (msg == "sync-live-data" || msg.StartsWith("sync-live-data:") || msg == "force-resync-cache" || msg.StartsWith("force-resync-cache:"))
                {
                    bool force = msg.StartsWith("force-resync-cache");
                    Task.Run(() =>
                    {
                        try
                        {
                            string currentVer = string.IsNullOrEmpty(_latestVerifiedLeaguePatch) ? "16.20.1" : _latestVerifiedLeaguePatch;
                            if (msg.StartsWith("sync-live-data:"))
                            {
                                currentVer = msg.Substring("sync-live-data:".Length).Trim();
                            }
                            else if (msg.StartsWith("force-resync-cache:"))
                            {
                                currentVer = msg.Substring("force-resync-cache:".Length).Trim();
                            }

                            string cacheFolder = GetWikiCacheDir();
                            if (force)
                            {
                                try
                                {
                                    if (Directory.Exists(cacheFolder))
                                    {
                                        foreach (var f in Directory.GetFiles(cacheFolder, "*.json"))
                                        {
                                            try { File.Delete(f); } catch { }
                                        }
                                    }
                                }
                                catch { }
                            }

                            // 1. Fetch latest patch version directly via .NET HttpWebRequest (no CORS)
                            HttpWebRequest req = (HttpWebRequest)WebRequest.Create("https://ddragon.leagueoflegends.com/api/versions.json");
                            req.Method = "GET";
                            req.UserAgent = "LeagueOfCustoms/0.7";
                            req.Timeout = 7000;
                            req.Proxy = null;
                            string versionsText = "";
                            using (var resp = (HttpWebResponse)req.GetResponse())
                            using (var stream = resp.GetResponseStream())
                            using (var sr = new StreamReader(stream, Encoding.UTF8))
                            {
                                versionsText = sr.ReadToEnd();
                            }

                            var ser = new JavaScriptSerializer();
                            ser.MaxJsonLength = 20971520;
                            var versions = ser.Deserialize<object[]>(versionsText);
                            string latestPatch = (versions != null && versions.Length > 0) ? versions[0].ToString() : currentVer;
                            _latestVerifiedLeaguePatch = latestPatch;

                            var result = new Dictionary<string, object>
                            {
                                { "syncType", "live-data-sync" },
                                { "success", true },
                                { "latestPatch", latestPatch },
                                { "patchChanged", latestPatch != currentVer },
                                { "forced", force }
                            };

                            // 2. Fetch or load Items
                            string itemFile = Path.Combine(cacheFolder, "items_" + latestPatch + ".json");
                            if (!File.Exists(itemFile) || force || latestPatch != currentVer)
                            {
                                try
                                {
                                    string itemsText = DownloadHttpString("https://ddragon.leagueoflegends.com/cdn/" + latestPatch + "/data/en_US/item.json", 8000);
                                    if (!string.IsNullOrEmpty(itemsText) && itemsText.StartsWith("{"))
                                    {
                                        try { File.WriteAllText(itemFile, itemsText, Utf8NoBom); } catch { }
                                        var itemDict = ser.Deserialize<Dictionary<string, object>>(itemsText);
                                        if (itemDict != null && itemDict.ContainsKey("data")) result["itemsData"] = itemDict["data"];
                                    }
                                }
                                catch { }
                            }
                            else if (File.Exists(itemFile))
                            {
                                try
                                {
                                    string itemsText = File.ReadAllText(itemFile, Encoding.UTF8);
                                    var itemDict = ser.Deserialize<Dictionary<string, object>>(itemsText);
                                    if (itemDict != null && itemDict.ContainsKey("data")) result["itemsData"] = itemDict["data"];
                                }
                                catch { }
                            }

                            // 3. Fetch or load Champions
                            string champFile = Path.Combine(cacheFolder, "champions_" + latestPatch + ".json");
                            if (!File.Exists(champFile) || force || latestPatch != currentVer)
                            {
                                try
                                {
                                    string champText = DownloadHttpString("https://ddragon.leagueoflegends.com/cdn/" + latestPatch + "/data/en_US/champion.json", 8000);
                                    if (!string.IsNullOrEmpty(champText) && champText.StartsWith("{"))
                                    {
                                        try { File.WriteAllText(champFile, champText, Utf8NoBom); } catch { }
                                        var champDict = ser.Deserialize<Dictionary<string, object>>(champText);
                                        if (champDict != null && champDict.ContainsKey("data")) result["championsData"] = champDict["data"];
                                    }
                                }
                                catch { }
                            }
                            else if (File.Exists(champFile))
                            {
                                try
                                {
                                    string champText = File.ReadAllText(champFile, Encoding.UTF8);
                                    var champDict = ser.Deserialize<Dictionary<string, object>>(champText);
                                    if (champDict != null && champDict.ContainsKey("data")) result["championsData"] = champDict["data"];
                                }
                                catch { }
                            }

                            // 4. Fetch or load Runes
                            string runesFile = Path.Combine(cacheFolder, "runes_" + latestPatch + ".json");
                            if (!File.Exists(runesFile) || force || latestPatch != currentVer)
                            {
                                try
                                {
                                    string runesText = DownloadHttpString("https://ddragon.leagueoflegends.com/cdn/" + latestPatch + "/data/en_US/runesReforged.json", 8000);
                                    if (!string.IsNullOrEmpty(runesText) && runesText.StartsWith("["))
                                    {
                                        try { File.WriteAllText(runesFile, runesText, Utf8NoBom); } catch { }
                                        var runesObj = ser.Deserialize<object[]>(runesText);
                                        if (runesObj != null) result["runesData"] = runesObj;
                                    }
                                }
                                catch { }
                            }
                            else if (File.Exists(runesFile))
                            {
                                try
                                {
                                    string runesText = File.ReadAllText(runesFile, Encoding.UTF8);
                                    var runesObj = ser.Deserialize<object[]>(runesText);
                                    if (runesObj != null) result["runesData"] = runesObj;
                                }
                                catch { }
                            }

                            // 5. Fetch or load Summoner Spells
                            string spellsFile = Path.Combine(cacheFolder, "spells_" + latestPatch + ".json");
                            if (!File.Exists(spellsFile) || force || latestPatch != currentVer)
                            {
                                try
                                {
                                    string spellsText = DownloadHttpString("https://ddragon.leagueoflegends.com/cdn/" + latestPatch + "/data/en_US/summoner.json", 8000);
                                    if (!string.IsNullOrEmpty(spellsText) && spellsText.StartsWith("{"))
                                    {
                                        try { File.WriteAllText(spellsFile, spellsText, Utf8NoBom); } catch { }
                                        var spellsDict = ser.Deserialize<Dictionary<string, object>>(spellsText);
                                        if (spellsDict != null && spellsDict.ContainsKey("data")) result["spellsData"] = spellsDict["data"];
                                    }
                                }
                                catch { }
                            }
                            else if (File.Exists(spellsFile))
                            {
                                try
                                {
                                    string spellsText = File.ReadAllText(spellsFile, Encoding.UTF8);
                                    var spellsDict = ser.Deserialize<Dictionary<string, object>>(spellsText);
                                    if (spellsDict != null && spellsDict.ContainsKey("data")) result["spellsData"] = spellsDict["data"];
                                }
                                catch { }
                            }

                            string json = ser.Serialize(result);
                            PostToWeb(json);
                        }
                        catch (Exception ex)
                        {
                            var errResult = new Dictionary<string, object>
                            {
                                { "syncType", "live-data-sync" },
                                { "success", false },
                                { "error", ex.Message },
                                { "forced", force }
                            };
                            var ser = new JavaScriptSerializer();
                            string errJson = ser.Serialize(errResult);
                            PostToWeb(errJson);
                        }
                    });
                }
                else if (msg == "check-auto-update" || msg == "check-github-update")
                {
                    Task.Run(() =>
                    {
                        try
                        {
                            HttpWebRequest req = (HttpWebRequest)WebRequest.Create("https://api.github.com/repos/Venomasa/League-of-Customs/releases/latest");
                            req.Method = "GET";
                            req.UserAgent = "LeagueOfCustoms/0.7";
                            req.Timeout = 4000;
                            req.Proxy = null;
                            string respText = "";
                            using (var resp = (HttpWebResponse)req.GetResponse())
                            using (var stream = resp.GetResponseStream())
                            using (var sr = new StreamReader(stream, Encoding.UTF8))
                            {
                                respText = sr.ReadToEnd();
                            }
                            var ser = new JavaScriptSerializer();
                            var dict = ser.Deserialize<Dictionary<string, object>>(respText);
                            string tagName = dict.ContainsKey("tag_name") ? dict["tag_name"].ToString() : "";
                            string currentAppVersion = AppVersionTag;

                            bool hasNewer = IsNewerVersion(tagName, currentAppVersion);
                            if (!hasNewer)
                            {
                                var upToDateRes = new Dictionary<string, object>
                                {
                                    { "autoUpdate", false },
                                    { "status", "up-to-date" },
                                    { "currentVersion", currentAppVersion },
                                    { "latestTag", tagName }
                                };
                                string json = ser.Serialize(upToDateRes);
                                PostToWeb(json);
                                return;
                            }

                            // A newer version is available! Find the installer (.exe) asset
                            string downloadUrl = "";
                            string assetName = "";
                            long assetSize = 0;
                            string assetDigest = "";

                            if (dict.ContainsKey("assets") && dict["assets"] is System.Collections.IEnumerable)
                            {
                                var assetsList = (System.Collections.IEnumerable)dict["assets"];
                                foreach (var item in assetsList)
                                {
                                    var assetDict = item as Dictionary<string, object>;
                                    if (assetDict != null)
                                    {
                                        string name = assetDict.ContainsKey("name") ? assetDict["name"].ToString() : "";
                                        if (name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
                                        {
                                            assetName = name;
                                            downloadUrl = assetDict.ContainsKey("browser_download_url") ? assetDict["browser_download_url"].ToString() : "";
                                            if (assetDict.ContainsKey("size")) long.TryParse(assetDict["size"].ToString(), out assetSize);
                                            if (assetDict.ContainsKey("digest") && assetDict["digest"] != null) assetDigest = assetDict["digest"].ToString();
                                            break;
                                        }
                                    }
                                }
                            }

                            // Only accept installers served over HTTPS straight from this repository's GitHub releases.
                            Uri dlUri;
                            if (!string.IsNullOrEmpty(downloadUrl) &&
                                (!Uri.TryCreate(downloadUrl, UriKind.Absolute, out dlUri) || dlUri.Scheme != Uri.UriSchemeHttps ||
                                 !dlUri.Host.Equals("github.com", StringComparison.OrdinalIgnoreCase) ||
                                 !dlUri.AbsolutePath.StartsWith("/Venomasa/League-of-Customs/releases/download/", StringComparison.OrdinalIgnoreCase)))
                            {
                                downloadUrl = "";
                            }

                            if (string.IsNullOrEmpty(downloadUrl))
                            {
                                var noExeRes = new Dictionary<string, object>
                                {
                                    { "autoUpdate", false },
                                    { "status", "no-installer-asset" },
                                    { "latestTag", tagName }
                                };
                                string json = ser.Serialize(noExeRes);
                                PostToWeb(json);
                                return;
                            }

                            // Post "found" event to WebView
                            var foundRes = new Dictionary<string, object>
                            {
                                { "autoUpdate", true },
                                { "status", "found" },
                                { "version", tagName },
                                { "assetName", assetName },
                                { "size", assetSize }
                            };
                            string foundJson = ser.Serialize(foundRes);
                            PostToWeb(foundJson);

                            // Begin streaming download to temp file
                            string tempSetupPath = Path.Combine(Path.GetTempPath(), "LoC_Update_" + tagName + "_" + (string.IsNullOrEmpty(assetName) ? "Setup.exe" : assetName));
                            var wc = new WebClient();
                            wc.Headers.Add("User-Agent", "LeagueOfCustoms/0.7");
                            wc.DownloadProgressChanged += (s, ev) =>
                            {
                                var progRes = new Dictionary<string, object>
                                {
                                    { "autoUpdate", true },
                                    { "status", "downloading" },
                                    { "version", tagName },
                                    { "progress", ev.ProgressPercentage },
                                    { "bytesReceived", ev.BytesReceived },
                                    { "totalBytes", ev.TotalBytesToReceive }
                                };
                                string progJson = ser.Serialize(progRes);
                                PostToWeb(progJson);
                            };

                            wc.DownloadFileCompleted += (s, ev) =>
                            {
                                try
                                {
                                    if (ev.Error != null)
                                    {
                                        var errRes = new Dictionary<string, object>
                                        {
                                            { "autoUpdate", false },
                                            { "status", "error" },
                                            { "error", ev.Error.Message }
                                        };
                                        string errJson = ser.Serialize(errRes);
                                        PostToWeb(errJson);
                                        return;
                                    }

                                    // Verify the download before running it: size must match, and SHA-256 must
                                    // match GitHub's published asset digest whenever GitHub provides one.
                                    string verifyError = VerifyDownloadedInstaller(tempSetupPath, assetSize, assetDigest);
                                    if (verifyError != null)
                                    {
                                        try { File.Delete(tempSetupPath); } catch { }
                                        PostToWeb(ser.Serialize(new Dictionary<string, object>
                                        {
                                            { "autoUpdate", false },
                                            { "status", "error" },
                                            { "error", verifyError }
                                        }));
                                        return;
                                    }

                                    // Successfully downloaded!
                                    var readyRes = new Dictionary<string, object>
                                    {
                                        { "autoUpdate", true },
                                        { "status", "installing" },
                                        { "version", tagName }
                                    };
                                    string readyJson = ser.Serialize(readyRes);
                                    PostToWeb(readyJson);

                                    // Launch downloaded setup in silent mode, pointing to current application base directory
                                    try
                                    {
                                        string currentDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
                                        string args = string.Format("/SILENT /DIR=\"{0}\"", currentDir);
                                        Process.Start(new ProcessStartInfo
                                        {
                                            FileName = tempSetupPath,
                                            Arguments = args,
                                            UseShellExecute = true
                                        });

                                        Thread.Sleep(500);
                                        Application.Exit();
                                    }
                                    catch (Exception launchEx)
                                    {
                                        var lErrRes = new Dictionary<string, object>
                                        {
                                            { "autoUpdate", false },
                                            { "status", "error" },
                                            { "error", "Failed to launch installer: " + launchEx.Message }
                                        };
                                        string lErrJson = ser.Serialize(lErrRes);
                                        PostToWeb(lErrJson);
                                    }
                                }
                                finally
                                {
                                    try { wc.Dispose(); } catch { }
                                }
                            };

                            wc.DownloadFileAsync(new Uri(downloadUrl), tempSetupPath);
                        }
                        catch (Exception ex)
                        {
                            var ser = new JavaScriptSerializer();
                            string jsonRes = ser.Serialize(new Dictionary<string, object>
                            {
                                { "autoUpdate", false },
                                { "status", "error" },
                                { "error", ex.Message }
                            });
                            PostToWeb(jsonRes);
                        }
                    });
                }
                else if (msg.StartsWith("test-proxy-connection:"))
                {
                    string testUrl = msg.Substring("test-proxy-connection:".Length);
                    Task.Run(() =>
                    {
                        string res = TestProxyConnection(testUrl);
                        PostToWeb(res);
                    });
                }
                else if (msg.StartsWith("get-lobby-ranks:"))
                {
                    string payload = msg.Substring("get-lobby-ranks:".Length);
                    Task.Run(() =>
                    {
                        string res = FetchProxyLobbyRanks(payload);
                        PostToWeb(res);
                    });
                }
                else if (msg.StartsWith("get-profile:"))
                {
                    string paramStr = msg.Substring("get-profile:".Length);
                    Task.Run(() =>
                    {
                        string json = null;
                        if (_useProxy && !string.IsNullOrEmpty(_proxyUrl))
                        {
                            try { json = FetchProxyProfileJson(paramStr); } catch { }
                        }
                        if (string.IsNullOrEmpty(json) || json.Contains("\"error\""))
                        {
                            json = FetchOpggProfileJson(paramStr);
                        }
                        PostToWeb(json);
                    });
                }
                else if (msg.StartsWith("get-mastery:"))
                {
                    string paramStr = msg.Substring("get-mastery:".Length);
                    Task.Run(() =>
                    {
                        string json = null;
                        if (_useProxy && !string.IsNullOrEmpty(_proxyUrl))
                        {
                            try { json = FetchProxyMasteryJson(paramStr); } catch { }
                        }
                        if (string.IsNullOrEmpty(json) || json.Contains("\"error\""))
                        {
                            json = FetchMasteryJson(paramStr);
                        }
                        PostToWeb(json);
                    });
                }
                else if (msg.StartsWith("get-game-detail:"))
                {
                    string paramStr = msg.Substring("get-game-detail:".Length);
                    Task.Run(() =>
                    {
                        string json = null;
                        if (_useProxy && !string.IsNullOrEmpty(_proxyUrl))
                        {
                            try { json = FetchProxyGameDetailJson(paramStr); } catch { }
                        }
                        if (string.IsNullOrEmpty(json) || json.Contains("\"error\""))
                        {
                            json = FetchGameDetailJson(paramStr);
                        }
                        PostToWeb(json);
                    });
                }
                else if (msg.StartsWith("prefetch-game-detail:"))
                {
                    string paramStr = msg.Substring("prefetch-game-detail:".Length);
                    Task.Run(() =>
                    {
                        try
                        {
                            if (_useProxy && !string.IsNullOrEmpty(_proxyUrl))
                            {
                                FetchProxyGameDetailJson(paramStr);
                            }
                            else
                            {
                                FetchGameDetailJson(paramStr);
                            }
                        }
                        catch { }
                    });
                }
                else if (msg.StartsWith("get-more-matches:"))
                {
                    string paramStr = msg.Substring("get-more-matches:".Length);
                    Task.Run(() =>
                    {
                        string json = null;
                        if (_useProxy && !string.IsNullOrEmpty(_proxyUrl))
                        {
                            try { json = FetchProxyMoreMatchesJson(paramStr); } catch { }
                        }
                        if (string.IsNullOrEmpty(json) || json.Contains("\"error\""))
                        {
                            json = FetchMoreMatchesJson(paramStr);
                        }
                        PostToWeb(json);
                    });
                }
                else if (msg.StartsWith("inject-solo-loadout:"))
                {
                    string payloadJson = msg.Substring("inject-solo-loadout:".Length);
                    Task.Run(() =>
                    {
                        string json = InjectSoloLoadoutJson(payloadJson);
                        PostToWeb(json);
                    });
                }
                else if (msg == "get-lobby")
                {
                    Task.Run(() =>
                    {
                        string json = GetLobbyMembersJson();
                        PostToWeb(json);
                    });
                }
                else if (msg == "get-current-lobby")
                {
                    Task.Run(() =>
                    {
                        string json = GetCurrentLobbyJson();
                        PostToWeb(json);
                    });
                }
                else if (msg == "get-cache-config")
                {
                    Task.Run(() =>
                    {
                        EnsureCacheSettingsLoaded();
                        var ser = new JavaScriptSerializer();
                        var dict = new Dictionary<string, object>
                        {
                            { "cacheType", "cache-config-loaded" },
                            { "cacheDir", GetCacheRootDir() },
                            { "isDefault", string.IsNullOrEmpty(_cacheSettings.customCacheDir) },
                            { "config", _cacheSettings }
                        };
                        string json = ser.Serialize(dict);
                        PostToWeb(json);
                    });
                }
                else if (msg.StartsWith("save-cache-config:"))
                {
                    string payload = msg.Substring("save-cache-config:".Length);
                    Task.Run(() =>
                    {
                        try
                        {
                            var ser = new JavaScriptSerializer();
                            var dict = ser.Deserialize<Dictionary<string, object>>(payload);
                            if (dict != null)
                            {
                                if (dict.ContainsKey("cacheWiki")) _cacheSettings.cacheWiki = Convert.ToBoolean(dict["cacheWiki"]);
                                if (dict.ContainsKey("cachePatches")) _cacheSettings.cachePatches = Convert.ToBoolean(dict["cachePatches"]);
                                if (dict.ContainsKey("cacheProfiles")) _cacheSettings.cacheProfiles = Convert.ToBoolean(dict["cacheProfiles"]);
                                if (dict.ContainsKey("cacheImages")) _cacheSettings.cacheImages = Convert.ToBoolean(dict["cacheImages"]);
                                if (dict.ContainsKey("persistentOffline")) _cacheSettings.persistentOffline = Convert.ToBoolean(dict["persistentOffline"]);
                                if (dict.ContainsKey("customCacheDir") && dict["customCacheDir"] != null) _cacheSettings.customCacheDir = dict["customCacheDir"].ToString();
                                SaveCacheSettings();
                            }
                        }
                        catch { }
                    });
                }
                else if (msg == "browse-cache-dir")
                {
                    this.Invoke((Action)delegate
                    {
                        try
                        {
                            using (var fbd = new FolderBrowserDialog())
                            {
                                fbd.Description = "Select League of Customs Cache Directory";
                                fbd.SelectedPath = GetCacheRootDir();
                                if (fbd.ShowDialog(this) == DialogResult.OK && !string.IsNullOrEmpty(fbd.SelectedPath))
                                {
                                    _cacheSettings.customCacheDir = fbd.SelectedPath;
                                    SaveCacheSettings();
                                    var ser = new JavaScriptSerializer();
                                    var dict = new Dictionary<string, object>
                                    {
                                        { "cacheType", "cache-dir-changed" },
                                        { "path", fbd.SelectedPath },
                                        { "isDefault", false },
                                        { "success", true }
                                    };
                                    _webView.CoreWebView2.PostWebMessageAsString(ser.Serialize(dict));
                                }
                            }
                        }
                        catch { }
                    });
                }
                else if (msg.StartsWith("set-cache-dir:"))
                {
                    string targetPath = msg.Substring("set-cache-dir:".Length).Trim();
                    Task.Run(() =>
                    {
                        try
                        {
                            if (!string.IsNullOrEmpty(targetPath))
                            {
                                if (!Directory.Exists(targetPath)) Directory.CreateDirectory(targetPath);
                                _cacheSettings.customCacheDir = targetPath;
                                SaveCacheSettings();
                            }
                            var ser = new JavaScriptSerializer();
                            var dict = new Dictionary<string, object>
                            {
                                { "cacheType", "cache-dir-changed" },
                                { "path", GetCacheRootDir() },
                                { "isDefault", string.IsNullOrEmpty(_cacheSettings.customCacheDir) },
                                { "success", true }
                            };
                            string json = ser.Serialize(dict);
                            PostToWeb(json);
                        }
                        catch (Exception ex)
                        {
                            var ser = new JavaScriptSerializer();
                            var dict = new Dictionary<string, object>
                            {
                                { "cacheType", "cache-dir-changed" },
                                { "success", false },
                                { "error", ex.Message }
                            };
                            string json = ser.Serialize(dict);
                            PostToWeb(json);
                        }
                    });
                }
                else if (msg == "reset-cache-dir")
                {
                    Task.Run(() =>
                    {
                        _cacheSettings.customCacheDir = "";
                        SaveCacheSettings();
                        string defPath = GetCacheRootDir();
                        var ser = new JavaScriptSerializer();
                        var dict = new Dictionary<string, object>
                        {
                            { "cacheType", "cache-dir-changed" },
                            { "path", defPath },
                            { "isDefault", true },
                            { "success", true }
                        };
                        string json = ser.Serialize(dict);
                        PostToWeb(json);
                    });
                }
                else if (msg == "open-cache-dir")
                {
                    Task.Run(() =>
                    {
                        try
                        {
                            string root = GetCacheRootDir();
                            if (!Directory.Exists(root)) Directory.CreateDirectory(root);
                            Process.Start(new ProcessStartInfo("explorer.exe", root) { UseShellExecute = true });
                        }
                        catch { }
                    });
                }
                else if (msg == "get-cache-stats")
                {
                    Task.Run(() =>
                    {
                        try
                        {
                            string root = GetCacheRootDir();
                            long wikiBytes = 0; int wikiFiles = 0;
                            long patchesBytes = 0; int patchesFiles = 0;
                            long profilesBytes = 0; int profilesFiles = 0;
                            long imagesBytes = 0; int imagesFiles = 0;

                            GetDirStats(GetWikiCacheDir(), out wikiBytes, out wikiFiles);
                            GetDirStats(GetPatchesCacheDir(), out patchesBytes, out patchesFiles);
                            GetDirStats(GetProfilesCacheDir(), out profilesBytes, out profilesFiles);
                            GetDirStats(GetImagesCacheDir(), out imagesBytes, out imagesFiles);

                            long totalBytes = wikiBytes + patchesBytes + profilesBytes + imagesBytes;
                            int totalFiles = wikiFiles + patchesFiles + profilesFiles + imagesFiles;

                            var res = new Dictionary<string, object>
                            {
                                { "cacheType", "cache-stats-result" },
                                { "cacheDir", root },
                                { "isDefault", string.IsNullOrEmpty(_cacheSettings.customCacheDir) },
                                { "totalBytes", totalBytes },
                                { "totalFiles", totalFiles },
                                { "wikiBytes", wikiBytes },
                                { "wikiFiles", wikiFiles },
                                { "patchesBytes", patchesBytes },
                                { "patchesFiles", patchesFiles },
                                { "profilesBytes", profilesBytes },
                                { "profilesFiles", profilesFiles },
                                { "imagesBytes", imagesBytes },
                                { "imagesFiles", imagesFiles },
                                { "config", _cacheSettings }
                            };

                            var ser = new JavaScriptSerializer();
                            string json = ser.Serialize(res);
                            PostToWeb(json);
                        }
                        catch { }
                    });
                }
                else if (msg.StartsWith("clear-cache-data:"))
                {
                    string target = msg.Substring("clear-cache-data:".Length).Trim().ToLowerInvariant();
                    Task.Run(() =>
                    {
                        try
                        {
                            if (target == "all" || target == "wiki") PurgeDirectory(GetWikiCacheDir());
                            if (target == "all" || target == "patches") PurgeDirectory(GetPatchesCacheDir());
                            if (target == "all" || target == "profiles") PurgeDirectory(GetProfilesCacheDir());
                            if (target == "all" || target == "images") PurgeDirectory(GetImagesCacheDir());

                            var ser = new JavaScriptSerializer();
                            var dict = new Dictionary<string, object>
                            {
                                { "cacheType", "cache-cleared" },
                                { "target", target },
                                { "success", true }
                            };
                            string json = ser.Serialize(dict);
                            PostToWeb(json);
                        }
                        catch (Exception ex)
                        {
                            var ser = new JavaScriptSerializer();
                            var dict = new Dictionary<string, object>
                            {
                                { "cacheType", "cache-cleared" },
                                { "target", target },
                                { "success", false },
                                { "error", ex.Message }
                            };
                            string json = ser.Serialize(dict);
                            PostToWeb(json);
                        }
                    });
                }
                else if (msg == "download-offline-wiki")
                {
                    RunOfflineWikiDownloader();
                }
                else if (msg == "cancel-offline-wiki")
                {
                    _cancelOfflineWiki = true;
                }
                else if (msg == "get-patch-notes-list" || msg.StartsWith("get-patch-notes-list"))
                {
                    bool force = msg.Contains("force");
                    Task.Run(() =>
                    {
                        string json = FetchPatchNotesListJson(force);
                        PostToWeb(json);
                    });
                }
                else if (msg.StartsWith("get-patch-detail:"))
                {
                    string articleUrl = msg.Substring("get-patch-detail:".Length);
                    Task.Run(() =>
                    {
                        string json = FetchPatchDetailJson(articleUrl);
                        PostToWeb(json);
                    });
                }
                else if (msg.StartsWith("save-user-data:"))
                {
                    string payload = msg.Substring("save-user-data:".Length);
                    Task.Run(() =>
                    {
                        try
                        {
                            UpdateProxySettingsFromJson(payload);
                            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                            string userDir = Path.Combine(localAppData, "LeagueOfCustoms");
                            if (!Directory.Exists(userDir)) Directory.CreateDirectory(userDir);
                            string userFile = Path.Combine(userDir, "user_data.json");
                            File.WriteAllText(userFile, payload, Utf8NoBom);
                        }
                        catch { }
                    });
                }
                else if (msg == "load-user-data")
                {
                    Task.Run(() =>
                    {
                        try
                        {
                            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                            string userFile = Path.Combine(localAppData, "LeagueOfCustoms", "user_data.json");
                            if (File.Exists(userFile))
                            {
                                string data = File.ReadAllText(userFile, Encoding.UTF8);
                                var ser = new JavaScriptSerializer();
                                string respJson = ser.Serialize(new Dictionary<string, object>
                                {
                                    { "userDataType", "user-data-loaded" },
                                    { "data", data }
                                });
                                PostToWeb(respJson);
                            }
                        }
                        catch { }
                    });
                }
                else if (msg.StartsWith("get-wiki-champions"))
                {
                    string defaultPatch = string.IsNullOrEmpty(_latestVerifiedLeaguePatch) ? "16.20.1" : _latestVerifiedLeaguePatch;
                    string patch = msg.Contains(":") ? msg.Substring(msg.IndexOf(':') + 1).Trim() : defaultPatch;
                    if (string.IsNullOrEmpty(patch)) patch = defaultPatch;
                    Task.Run(() =>
                    {
                        string json = FetchWikiChampionsJson(patch);
                        bool ok = !string.IsNullOrEmpty(json) && json.Trim() != "{}" && json.Length > 20;
                        string response = "{\"wikiType\":\"champions\",\"success\":" + (ok ? "true" : "false") + ",\"patch\":\"" + patch + "\",\"data\":" + (ok ? json : "{}") + "}";
                        PostToWeb(response);
                    });
                }
                else if (msg.StartsWith("get-wiki-champion-detail:"))
                {
                    string rest = msg.Substring("get-wiki-champion-detail:".Length);
                    string champId = rest;
                    string defaultPatch = string.IsNullOrEmpty(_latestVerifiedLeaguePatch) ? "16.20.1" : _latestVerifiedLeaguePatch;
                    string patch = defaultPatch;
                    if (rest.Contains(":"))
                    {
                        string[] parts = rest.Split(':');
                        champId = parts[0].Trim();
                        if (parts.Length > 1 && !string.IsNullOrEmpty(parts[1].Trim())) patch = parts[1].Trim();
                    }
                    Task.Run(() =>
                    {
                        string json = FetchWikiChampionDetailJson(champId, patch);
                        bool ok = !string.IsNullOrEmpty(json) && json.Trim() != "{}" && json.Length > 20;
                        string response = "{\"wikiType\":\"champion-detail\",\"success\":" + (ok ? "true" : "false") + ",\"champId\":\"" + champId + "\",\"data\":" + (ok ? json : "{}") + "}";
                        PostToWeb(response);
                    });
                }
                else if (msg.StartsWith("get-wiki-items"))
                {
                    string defaultPatch = string.IsNullOrEmpty(_latestVerifiedLeaguePatch) ? "16.20.1" : _latestVerifiedLeaguePatch;
                    string patch = msg.Contains(":") ? msg.Substring(msg.IndexOf(':') + 1).Trim() : defaultPatch;
                    if (string.IsNullOrEmpty(patch)) patch = defaultPatch;
                    Task.Run(() =>
                    {
                        string json = FetchWikiItemsJson(patch);
                        bool ok = !string.IsNullOrEmpty(json) && json.Trim() != "{}" && json.Length > 20;
                        string response = "{\"wikiType\":\"items\",\"success\":" + (ok ? "true" : "false") + ",\"patch\":\"" + patch + "\",\"data\":" + (ok ? json : "{}") + "}";
                        PostToWeb(response);
                    });
                }
                else if (msg.StartsWith("get-wiki-runes"))
                {
                    string defaultPatch = string.IsNullOrEmpty(_latestVerifiedLeaguePatch) ? "16.20.1" : _latestVerifiedLeaguePatch;
                    string patch = msg.Contains(":") ? msg.Substring(msg.IndexOf(':') + 1).Trim() : defaultPatch;
                    if (string.IsNullOrEmpty(patch)) patch = defaultPatch;
                    Task.Run(() =>
                    {
                        string json = FetchWikiRunesJson(patch);
                        bool ok = !string.IsNullOrEmpty(json) && json.Trim() != "[]" && json.Length > 20;
                        string response = "{\"wikiType\":\"runes\",\"success\":" + (ok ? "true" : "false") + ",\"patch\":\"" + patch + "\",\"data\":" + (ok ? json : "[]") + "}";
                        PostToWeb(response);
                    });
                }
            }
            catch { }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            _isRunning = false;
            try { if (_lcuEvents != null) _lcuEvents.Stop(); } catch { }
            try { if (_overlay != null && !_overlay.IsDisposed) _overlay.Dispose(); } catch { }
            try
            {
                if (_fallbackListener != null && _fallbackListener.IsListening)
                {
                    _fallbackListener.Stop();
                    _fallbackListener.Close();
                }
            }
            catch { }
            base.OnFormClosing(e);
        }

        private void StartFallbackHttpServer()
        {
            try
            {
                _fallbackListener = new HttpListener();
                _fallbackListener.Prefixes.Add("http://127.0.0.1:9137/");
                _fallbackListener.Start();

                ThreadPool.QueueUserWorkItem(delegate
                {
                    while (_isRunning && _fallbackListener != null && _fallbackListener.IsListening)
                    {
                        try
                        {
                            var ctx = _fallbackListener.GetContext();
                            ThreadPool.QueueUserWorkItem(ProcessFallbackRequest, ctx);
                        }
                        catch
                        {
                            if (!_isRunning) break;
                        }
                    }
                });
            }
            catch { }
        }

        private void ProcessFallbackRequest(object state)
        {
            HttpListenerContext ctx = (HttpListenerContext)state;
            try
            {
                var req = ctx.Request;
                var res = ctx.Response;

                // No CORS: only the page this server itself serves may call it. Any other website
                // open in the user's browser is refused, so it cannot read lobby members or inject runes.
                string origin = req.Headers["Origin"];
                string selfOrigin = "http://127.0.0.1:" + FALLBACK_HTTP_PORT;
                bool sameOrigin = string.IsNullOrEmpty(origin) || origin.Equals(selfOrigin, StringComparison.OrdinalIgnoreCase);
                string fetchSite = req.Headers["Sec-Fetch-Site"];
                if (!string.IsNullOrEmpty(fetchSite) && fetchSite != "same-origin" && fetchSite != "none") sameOrigin = false;

                if (req.HttpMethod == "OPTIONS" || !sameOrigin)
                {
                    res.StatusCode = 403;
                    res.Close();
                    return;
                }

                string path = req.Url.AbsolutePath.ToLowerInvariant();

                if (path == "/inject-solo-loadout" && req.HttpMethod != "POST")
                {
                    res.StatusCode = 405;
                    res.Close();
                    return;
                }

                if (path == "/lobby-members")
                {
                    string json = GetLobbyMembersJson();
                    byte[] buf = Encoding.UTF8.GetBytes(json);
                    res.ContentType = "application/json; charset=utf-8";
                    res.ContentLength64 = buf.Length;
                    res.OutputStream.Write(buf, 0, buf.Length);
                    res.Close();
                    return;
                }

                if (path == "/inject-solo-loadout")
                {
                    string reqBody = "";
                    using (var rdr = new StreamReader(req.InputStream, req.ContentEncoding))
                    {
                        reqBody = rdr.ReadToEnd();
                    }
                    string json = InjectSoloLoadoutJson(reqBody);
                    byte[] buf = Encoding.UTF8.GetBytes(json);
                    res.ContentType = "application/json; charset=utf-8";
                    res.ContentLength64 = buf.Length;
                    res.OutputStream.Write(buf, 0, buf.Length);
                    res.Close();
                    return;
                }

                // Serve index.html if requested
                byte[] html = GetHtmlBytes();
                res.ContentType = "text/html; charset=utf-8";
                res.ContentLength64 = html.Length;
                res.OutputStream.Write(html, 0, html.Length);
                res.Close();
            }
            catch { }
        }

        private byte[] GetHtmlBytes()
        {
            string localPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "index.html");
            if (File.Exists(localPath))
            {
                try { return File.ReadAllBytes(localPath); } catch { }
            }
            return _embeddedHtml != null ? _embeddedHtml : Encoding.UTF8.GetBytes("<html><body>index.html not found</body></html>");
        }

        private void LoadEmbeddedHtml()
        {
            try
            {
                var asm = Assembly.GetExecutingAssembly();
                using (Stream s = asm.GetManifestResourceStream("index.html"))
                {
                    if (s != null)
                    {
                        using (MemoryStream ms = new MemoryStream())
                        {
                            s.CopyTo(ms);
                            _embeddedHtml = ms.ToArray();
                        }
                    }
                }
            }
            catch { }
        }

        public static string GetLobbyMembersJson()
        {
            var serializer = new JavaScriptSerializer();
            try
            {
                string lockfile = FindLockfile();
                if (string.IsNullOrEmpty(lockfile))
                {
                    return serializer.Serialize(new { error = "League Client lockfile not found. Make sure League is running and you are logged in." });
                }

                // Read lockfile with ReadWrite sharing â€” League Client holds it open
                string lockContent;
                using (var fs = new FileStream(lockfile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                using (var sr = new StreamReader(fs, Encoding.UTF8))
                {
                    lockContent = sr.ReadToEnd();
                }

                // Format: name:pid:port:password:protocol
                // Split with limit 5 so any colons inside the password don't shift indices
                string[] parts = lockContent.Split(new char[]{':'}, 5);
                if (parts.Length < 5)
                {
                    return serializer.Serialize(new { error = "Invalid lockfile format." });
                }

                int lcuPort = int.Parse(parts[2].Trim());
                // Trim trailing whitespace/newlines that ReadToEnd can leave on the last field
                string lcuPass = parts[3].Trim();

                string uri = "https://127.0.0.1:" + lcuPort + "/lol-lobby/v2/lobby";
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(uri);
                req.Method = "GET";
                string auth = Convert.ToBase64String(Encoding.ASCII.GetBytes("riot:" + lcuPass));
                req.Headers["Authorization"] = "Basic " + auth;
                req.ServerCertificateValidationCallback = delegate { return true; };
                req.Timeout = 4000;

                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    string body = reader.ReadToEnd();
                    var dict = serializer.Deserialize<Dictionary<string, object>>(body);
                    var members = new List<string>();

                    if (dict.ContainsKey("members") && dict["members"] is System.Collections.ArrayList)
                    {
                        var list = (System.Collections.ArrayList)dict["members"];
                        foreach (object item in list)
                        {
                            if (!(item is Dictionary<string, object>)) continue;
                            var m = (Dictionary<string, object>)item;

                            // Step 1: try fields the LCU puts directly on the member (older clients)
                            string displayName = ResolveMemberName(m);

                            // Step 2: if still unknown, call /lol-summoner/v1/summoners/{id}
                            //         The modern LCU moved identity fields off the lobby member object
                            if (displayName == null)
                            {
                                string sid = m.ContainsKey("summonerId") && m["summonerId"] != null ? m["summonerId"].ToString() : "";
                                string puid = m.ContainsKey("puuid") && m["puuid"] != null ? m["puuid"].ToString() : "";

                                if (!string.IsNullOrEmpty(sid) && sid != "0")
                                    displayName = FetchSummonerName("https://127.0.0.1:" + lcuPort + "/lol-summoner/v1/summoners/" + sid, auth, serializer);

                                if (displayName == null && !string.IsNullOrEmpty(puid))
                                    displayName = FetchSummonerName("https://127.0.0.1:" + lcuPort + "/lol-summoner/v2/summoners/puuid/" + puid, auth, serializer);
                            }

                            members.Add(displayName ?? "Unknown");
                        }
                    }

                    return serializer.Serialize(new { players = members, count = members.Count });
                }
            }
            catch (WebException wex)
            {
                HttpWebResponse hResp = wex.Response as HttpWebResponse;
                if (hResp != null && hResp.StatusCode == HttpStatusCode.NotFound)
                {
                    return serializer.Serialize(new { error = "Not in a lobby. Open or create a custom game lobby in the LoL client first." });
                }
                return serializer.Serialize(new { error = "LCU API error: " + wex.Message });
            }
            catch (Exception ex)
            {
                return serializer.Serialize(new { error = "LCU error: " + ex.Message });
            }
        }

        // Try all known name fields that different LCU versions put directly on a lobby member object.
        // Returns null if none found (caller should then query the summoner endpoint).
        private static string ResolveMemberName(Dictionary<string, object> m)
        {
            string[] nameFields = new[] { "summonerName", "gameName", "riotIdGameName", "displayName", "name" };
            string[] tagFields  = new[] { "tagLine", "riotIdTagLine", "gameTag" };

            foreach (string nf in nameFields)
            {
                if (!m.ContainsKey(nf) || m[nf] == null) continue;
                string name = m[nf].ToString().Trim();
                if (string.IsNullOrEmpty(name)) continue;

                // Try to find a matching tag
                string tag = "";
                foreach (string tf in tagFields)
                {
                    if (m.ContainsKey(tf) && m[tf] != null)
                    {
                        tag = m[tf].ToString().Trim();
                        if (!string.IsNullOrEmpty(tag)) break;
                    }
                }
                return string.IsNullOrEmpty(tag) ? name : (name + " #" + tag);
            }
            return null;
        }

        // Calls a LCU summoner endpoint and extracts gameName+tagLine (or displayName / summonerName).
        private static string FetchSummonerName(string url, string authHeader, JavaScriptSerializer serializer)
        {
            try
            {
                HttpWebRequest r = (HttpWebRequest)WebRequest.Create(url);
                r.Method = "GET";
                r.Headers["Authorization"] = "Basic " + authHeader;
                r.ServerCertificateValidationCallback = delegate { return true; };
                r.Timeout = 3000;
                using (var resp = (HttpWebResponse)r.GetResponse())
                using (var sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    var d = serializer.Deserialize<Dictionary<string, object>>(sr.ReadToEnd());
                    // Prefer gameName+tagLine, fall back to displayName / summonerName
                    string gName = d.ContainsKey("gameName")     && d["gameName"]     != null ? d["gameName"].ToString().Trim()     : "";
                    string tag   = d.ContainsKey("tagLine")      && d["tagLine"]      != null ? d["tagLine"].ToString().Trim()      : "";
                    if (!string.IsNullOrEmpty(gName))
                        return string.IsNullOrEmpty(tag) ? gName : (gName + " #" + tag);

                    string disp = d.ContainsKey("displayName")   && d["displayName"]  != null ? d["displayName"].ToString().Trim()  : "";
                    if (!string.IsNullOrEmpty(disp)) return disp;

                    string sName = d.ContainsKey("summonerName") && d["summonerName"] != null ? d["summonerName"].ToString().Trim() : "";
                    if (!string.IsNullOrEmpty(sName)) return sName;
                }
            }
            catch { }
            return null;
        }

        // P/Invoke: QueryFullProcessImageName works with PROCESS_QUERY_LIMITED_INFORMATION
        // which does NOT require admin rights, unlike MainModule.FileName
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, int dwProcessId);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool QueryFullProcessImageName(IntPtr hProcess, int dwFlags, StringBuilder lpExeName, ref int lpdwSize);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool CloseHandle(IntPtr hObject);

        private const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

        private static string GetProcessPath(int pid)
        {
            IntPtr handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
            if (handle == IntPtr.Zero) return null;
            try
            {
                var sb = new StringBuilder(1024);
                int size = sb.Capacity;
                return QueryFullProcessImageName(handle, 0, sb, ref size) ? sb.ToString() : null;
            }
            finally { CloseHandle(handle); }
        }

        public static string LcuRequest(int port, string password, string method, string endpoint, string jsonBody = null)
        {
            try
            {
                string uri = "https://127.0.0.1:" + port + endpoint;
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(uri);
                req.Method = method;
                string auth = Convert.ToBase64String(Encoding.ASCII.GetBytes("riot:" + password));
                req.Headers["Authorization"] = "Basic " + auth;
                req.ServerCertificateValidationCallback = delegate { return true; };
                req.Timeout = 4000;

                if (!string.IsNullOrEmpty(jsonBody) && (method == "POST" || method == "PUT" || method == "PATCH"))
                {
                    req.ContentType = "application/json";
                    byte[] bytes = Encoding.UTF8.GetBytes(jsonBody);
                    req.ContentLength = bytes.Length;
                    using (var stream = req.GetRequestStream())
                    {
                        stream.Write(bytes, 0, bytes.Length);
                    }
                }

                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    return reader.ReadToEnd();
                }
            }
            catch (WebException wex)
            {
                if (wex.Response != null)
                {
                    using (var reader = new StreamReader(wex.Response.GetResponseStream(), Encoding.UTF8))
                    {
                        return "ERROR:" + ((HttpWebResponse)wex.Response).StatusCode + ":" + reader.ReadToEnd();
                    }
                }
                return "ERROR:" + wex.Message;
            }
            catch (Exception ex)
            {
                return "ERROR:" + ex.Message;
            }
        }

private static readonly Dictionary<string, int> _championNumericMap = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase)
        {
            { "aatrox", 266 },
            { "ahri", 103 },
            { "akali", 84 },
            { "akshan", 166 },
            { "alistar", 12 },
            { "ambessa", 799 },
            { "amumu", 32 },
            { "anivia", 34 },
            { "annie", 1 },
            { "aphelios", 523 },
            { "ashe", 22 },
            { "aurelion sol", 136 },
            { "aurelionsol", 136 },
            { "aurora", 893 },
            { "azir", 268 },
            { "bard", 432 },
            { "bel'veth", 200 },
            { "belveth", 200 },
            { "blitzcrank", 53 },
            { "brand", 63 },
            { "braum", 201 },
            { "briar", 233 },
            { "caitlyn", 51 },
            { "camille", 164 },
            { "cassiopeia", 69 },
            { "cho'gath", 31 },
            { "chogath", 31 },
            { "corki", 42 },
            { "darius", 122 },
            { "diana", 131 },
            { "dr. mundo", 36 },
            { "draven", 119 },
            { "drmundo", 36 },
            { "ekko", 245 },
            { "elise", 60 },
            { "evelynn", 28 },
            { "ezreal", 81 },
            { "fiddlesticks", 9 },
            { "fiora", 114 },
            { "fizz", 105 },
            { "galio", 3 },
            { "gangplank", 41 },
            { "garen", 86 },
            { "gnar", 150 },
            { "gragas", 79 },
            { "graves", 104 },
            { "gwen", 887 },
            { "hecarim", 120 },
            { "heimerdinger", 74 },
            { "hwei", 910 },
            { "illaoi", 420 },
            { "irelia", 39 },
            { "ivern", 427 },
            { "janna", 40 },
            { "jarvan iv", 59 },
            { "jarvaniv", 59 },
            { "jax", 24 },
            { "jayce", 126 },
            { "jhin", 202 },
            { "jinx", 222 },
            { "k'sante", 897 },
            { "kai'sa", 145 },
            { "kaisa", 145 },
            { "kalista", 429 },
            { "karma", 43 },
            { "karthus", 30 },
            { "kassadin", 38 },
            { "katarina", 55 },
            { "kayle", 10 },
            { "kayn", 141 },
            { "kennen", 85 },
            { "kha'zix", 121 },
            { "khazix", 121 },
            { "kindred", 203 },
            { "kled", 240 },
            { "kog'maw", 96 },
            { "kogmaw", 96 },
            { "ksante", 897 },
            { "leblanc", 7 },
            { "lee sin", 64 },
            { "leesin", 64 },
            { "leona", 89 },
            { "lillia", 876 },
            { "lissandra", 127 },
            { "locke", 805 },
            { "lucian", 236 },
            { "lulu", 117 },
            { "lux", 99 },
            { "malphite", 54 },
            { "malzahar", 90 },
            { "maokai", 57 },
            { "master yi", 11 },
            { "masteryi", 11 },
            { "mel", 800 },
            { "milio", 902 },
            { "miss fortune", 21 },
            { "missfortune", 21 },
            { "monkeyking", 62 },
            { "mordekaiser", 82 },
            { "morgana", 25 },
            { "naafiri", 950 },
            { "nami", 267 },
            { "nasus", 75 },
            { "nautilus", 111 },
            { "neeko", 518 },
            { "nidalee", 76 },
            { "nilah", 895 },
            { "nocturne", 56 },
            { "nunu", 20 },
            { "nunu & willump", 20 },
            { "olaf", 2 },
            { "orianna", 61 },
            { "ornn", 516 },
            { "pantheon", 80 },
            { "poppy", 78 },
            { "pyke", 555 },
            { "qiyana", 246 },
            { "quinn", 133 },
            { "rakan", 497 },
            { "rammus", 33 },
            { "rek'sai", 421 },
            { "reksai", 421 },
            { "rell", 526 },
            { "renata", 888 },
            { "renata glasc", 888 },
            { "renekton", 58 },
            { "rengar", 107 },
            { "riven", 92 },
            { "rumble", 68 },
            { "ryze", 13 },
            { "samira", 360 },
            { "sejuani", 113 },
            { "senna", 235 },
            { "seraphine", 147 },
            { "sett", 875 },
            { "shaco", 35 },
            { "shen", 98 },
            { "shyvana", 102 },
            { "singed", 27 },
            { "sion", 14 },
            { "sivir", 15 },
            { "skarner", 72 },
            { "smolder", 901 },
            { "sona", 37 },
            { "soraka", 16 },
            { "swain", 50 },
            { "sylas", 517 },
            { "syndra", 134 },
            { "tahm kench", 223 },
            { "tahmkench", 223 },
            { "taliyah", 163 },
            { "talon", 91 },
            { "taric", 44 },
            { "teemo", 17 },
            { "thresh", 412 },
            { "tristana", 18 },
            { "trundle", 48 },
            { "tryndamere", 23 },
            { "twisted fate", 4 },
            { "twistedfate", 4 },
            { "twitch", 29 },
            { "udyr", 77 },
            { "urgot", 6 },
            { "varus", 110 },
            { "vayne", 67 },
            { "veigar", 45 },
            { "vel'koz", 161 },
            { "velkoz", 161 },
            { "vex", 711 },
            { "vi", 254 },
            { "viego", 234 },
            { "viktor", 112 },
            { "vladimir", 8 },
            { "volibear", 106 },
            { "warwick", 19 },
            { "wukong", 62 },
            { "xayah", 498 },
            { "xerath", 101 },
            { "xin zhao", 5 },
            { "xinzhao", 5 },
            { "yasuo", 157 },
            { "yone", 777 },
            { "yorick", 83 },
            { "yunara", 804 },
            { "yuumi", 350 },
            { "zaahen", 904 },
            { "zac", 154 },
            { "zed", 238 },
            { "zeri", 221 },
            { "ziggs", 115 },
            { "zilean", 26 },
            { "zoe", 142 },
            { "zyra", 143 },
        };

        public static string InjectSoloLoadoutJson(string jsonPayload)
        {
            var serializer = new JavaScriptSerializer();
            try
            {
                string lockfile = FindLockfile();
                if (string.IsNullOrEmpty(lockfile))
                {
                    return serializer.Serialize(new
                    {
                        injectType = "solo-loadout",
                        success = false,
                        error = "League Client lockfile not found. Make sure League of Legends is running and you are logged in."
                    });
                }

                string lockContent;
                using (var fs = new FileStream(lockfile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                using (var sr = new StreamReader(fs, Encoding.UTF8))
                {
                    lockContent = sr.ReadToEnd();
                }

                string[] parts = lockContent.Split(new char[] { ':' }, 5);
                if (parts.Length < 5)
                {
                    return serializer.Serialize(new
                    {
                        injectType = "solo-loadout",
                        success = false,
                        error = "Invalid League Client lockfile format."
                    });
                }

                int lcuPort = int.Parse(parts[2].Trim());
                string lcuPass = parts[3].Trim();

                var payload = serializer.Deserialize<Dictionary<string, object>>(jsonPayload);
                if (payload == null)
                {
                    return serializer.Serialize(new
                    {
                        injectType = "solo-loadout",
                        success = false,
                        error = "Empty or invalid loadout payload."
                    });
                }

                string champName = payload.ContainsKey("championName") ? payload["championName"].ToString() : "Champion";
                int primaryTreeId = payload.ContainsKey("primaryTreeId") ? Convert.ToInt32(payload["primaryTreeId"]) : 8100;
                int secondaryTreeId = payload.ContainsKey("secondaryTreeId") ? Convert.ToInt32(payload["secondaryTreeId"]) : 8200;

                var selectedPerkIds = new List<int>();
                if (payload.ContainsKey("selectedPerkIds") && payload["selectedPerkIds"] is System.Collections.ArrayList)
                {
                    foreach (var p in (System.Collections.ArrayList)payload["selectedPerkIds"])
                    {
                        selectedPerkIds.Add(Convert.ToInt32(p));
                    }
                }

                int starterId = payload.ContainsKey("starterId") ? Convert.ToInt32(payload["starterId"]) : 0;
                int bootsId = payload.ContainsKey("bootsId") ? Convert.ToInt32(payload["bootsId"]) : 0;
                var coreItemIds = new List<int>();
                if (payload.ContainsKey("coreItemIds") && payload["coreItemIds"] is System.Collections.ArrayList)
                {
                    foreach (var it in (System.Collections.ArrayList)payload["coreItemIds"])
                    {
                        coreItemIds.Add(Convert.ToInt32(it));
                    }
                }

                int spell1Id = payload.ContainsKey("spell1Id") ? Convert.ToInt32(payload["spell1Id"]) : 0;
                int spell2Id = payload.ContainsKey("spell2Id") ? Convert.ToInt32(payload["spell2Id"]) : 0;
                int replacePageId = payload.ContainsKey("replacePageId") ? Convert.ToInt32(payload["replacePageId"]) : 0;
                // Build import (champ select) options: keep the player's pick untouched, use stat-based
                // item blocks and a custom item set title.
                bool skipHover = payload.ContainsKey("skipHover") && Convert.ToBoolean(payload["skipHover"]);
                string setTitle = payload.ContainsKey("setTitle") && payload["setTitle"] != null ? payload["setTitle"].ToString() : null;
                List<object> customBlocks = null;
                if (payload.ContainsKey("itemBlocks") && payload["itemBlocks"] is System.Collections.ArrayList)
                {
                    customBlocks = new List<object>();
                    foreach (var bObj in (System.Collections.ArrayList)payload["itemBlocks"])
                    {
                        var bDict = bObj as Dictionary<string, object>;
                        if (bDict == null || !(bDict.ContainsKey("items") && bDict["items"] is System.Collections.ArrayList)) continue;
                        var blockItems = new List<object>();
                        foreach (var idObj in (System.Collections.ArrayList)bDict["items"])
                        {
                            int bid;
                            if (int.TryParse(Convert.ToString(idObj), out bid) && bid > 0)
                                blockItems.Add(new Dictionary<string, object> { { "id", bid.ToString() }, { "count", 1 } });
                        }
                        if (blockItems.Count == 0) continue;
                        customBlocks.Add(new Dictionary<string, object>
                        {
                            { "type", bDict.ContainsKey("type") ? Convert.ToString(bDict["type"]) : "Items" },
                            { "recMath", false },
                            { "items", blockItems }
                        });
                    }
                    if (customBlocks.Count == 0) customBlocks = null;
                }

                int champNumericId = 0;
                if (payload.ContainsKey("championId"))
                {
                    int.TryParse(payload["championId"].ToString(), out champNumericId);
                }
                if (champNumericId <= 0)
                {
                    string normChamp = champName.Trim().ToLowerInvariant();
                    if (_championNumericMap.ContainsKey(normChamp))
                    {
                        champNumericId = _championNumericMap[normChamp];
                    }
                    else if (_championNumericMap.ContainsKey(champName))
                    {
                        champNumericId = _championNumericMap[champName];
                    }
                }

                // --- 1. RUNES (PERKS) INJECTION & SMART SINGLE-PAGE MANAGEMENT ---
                bool runesSuccess = false;
                // Sanitize champion name for LCU perk page name: alphanumeric and space only, no special symbols/punctuation
                string cleanChamp = Regex.Replace(Regex.Replace(champName ?? "Custom", @"[^a-zA-Z0-9 ]", ""), @"\s+", " ").Trim();
                if (string.IsNullOrWhiteSpace(cleanChamp)) cleanChamp = "Custom";
                string runePageName = "LoC - " + cleanChamp;
                if (runePageName.Length > 25)
                {
                    runePageName = runePageName.Substring(0, 25).Trim();
                }

                int targetPageId = -1;
                string pagesJson = LcuRequest(lcuPort, lcuPass, "GET", "/lol-perks/v1/pages");
                
                if (!pagesJson.StartsWith("ERROR:"))
                {
                    var pages = serializer.Deserialize<object>(pagesJson) as System.Collections.ArrayList;
                    var locPageIds = new List<int>();
                    var deletablePagesList = new List<Dictionary<string, object>>();
                    int safeSwitchPageId = -1;
                    int anyOtherPageId = -1;
                    bool replacePageExistsInClient = false;

                    if (pages != null)
                    {
                        foreach (var pObj in pages)
                        {
                            var pDict = pObj as Dictionary<string, object>;
                            if (pDict != null)
                            {
                                string pName = pDict.ContainsKey("name") ? pDict["name"].ToString() : "";
                                int pid = pDict.ContainsKey("id") ? Convert.ToInt32(pDict["id"]) : -1;
                                bool isDel = pDict.ContainsKey("isDeletable") && Convert.ToBoolean(pDict["isDeletable"]);

                                if (pid == replacePageId && replacePageId > 0)
                                {
                                    replacePageExistsInClient = true;
                                }

                                // Non-deletable Riot pre-made default pages (e.g. 50-54) are the safest to switch to
                                if (!isDel && pid > 0 && safeSwitchPageId < 0)
                                {
                                    safeSwitchPageId = pid;
                                }
                                else if (pid > 0 && anyOtherPageId < 0)
                                {
                                    anyOtherPageId = pid;
                                }

                                bool isLoc = pName.StartsWith("LoC", StringComparison.OrdinalIgnoreCase) || 
                                             pName.StartsWith("League of Customs", StringComparison.OrdinalIgnoreCase) ||
                                             pName.IndexOf("League of Customs", StringComparison.OrdinalIgnoreCase) >= 0;

                                if (isLoc && isDel)
                                {
                                    locPageIds.Add(pid);
                                }
                                else if (isDel)
                                {
                                    deletablePagesList.Add(new Dictionary<string, object>
                                    {
                                        { "id", pid },
                                        { "name", pName },
                                        { "primaryStyleId", pDict.ContainsKey("primaryStyleId") ? pDict["primaryStyleId"] : 0 },
                                        { "subStyleId", pDict.ContainsKey("subStyleId") ? pDict["subStyleId"] : 0 },
                                        { "current", pDict.ContainsKey("current") && Convert.ToBoolean(pDict["current"]) },
                                        { "isActive", pDict.ContainsKey("isActive") && Convert.ToBoolean(pDict["isActive"]) }
                                    });
                                }
                            }
                        }
                    }

                    if (!replacePageExistsInClient)
                    {
                        replacePageId = 0;
                    }

                    // Helper to build clean perk payload (LCU accepts only valid settable fields)
                    Func<Dictionary<string, object>> makePayload = () =>
                    {
                        return new Dictionary<string, object>
                        {
                            { "name", runePageName },
                            { "primaryStyleId", primaryTreeId },
                            { "subStyleId", secondaryTreeId },
                            { "selectedPerkIds", selectedPerkIds },
                            { "current", true }
                        };
                    };

                    // Helper to safely switch away from a page before deleting it
                    Action<int> switchAwayFrom = (pageToDel) =>
                    {
                        int targetSwitch = safeSwitchPageId;
                        if (targetSwitch <= 0 || targetSwitch == pageToDel)
                        {
                            targetSwitch = (anyOtherPageId > 0 && anyOtherPageId != pageToDel) ? anyOtherPageId : -1;
                        }
                        if (targetSwitch > 0 && targetSwitch != pageToDel)
                        {
                            try { LcuRequest(lcuPort, lcuPass, "PUT", "/lol-perks/v1/currentpage", targetSwitch.ToString()); } catch { }
                        }
                    };

                    // Case A: User explicitly picked a page to replace from modal or saved ID
                    if (replacePageId > 0)
                    {
                        string putRes = LcuRequest(lcuPort, lcuPass, "PUT", "/lol-perks/v1/pages/" + replacePageId, serializer.Serialize(makePayload()));
                        if (!putRes.StartsWith("ERROR:"))
                        {
                            targetPageId = replacePageId;
                            runesSuccess = true;
                        }
                        else
                        {
                            // If PUT failed, safely switch away before deleting, then recreate
                            switchAwayFrom(replacePageId);
                            LcuRequest(lcuPort, lcuPass, "DELETE", "/lol-perks/v1/pages/" + replacePageId);
                            string postRes = LcuRequest(lcuPort, lcuPass, "POST", "/lol-perks/v1/pages", serializer.Serialize(makePayload()));
                            if (!postRes.StartsWith("ERROR:"))
                            {
                                var postObj = serializer.Deserialize<Dictionary<string, object>>(postRes);
                                if (postObj != null && postObj.ContainsKey("id"))
                                {
                                    targetPageId = Convert.ToInt32(postObj["id"]);
                                }
                                runesSuccess = true;
                            }
                        }

                        // Clean up any other leftover LoC pages
                        for (int i = 0; i < locPageIds.Count; i++)
                        {
                            if (locPageIds[i] != targetPageId)
                            {
                                try 
                                { 
                                    switchAwayFrom(locPageIds[i]);
                                    LcuRequest(lcuPort, lcuPass, "DELETE", "/lol-perks/v1/pages/" + locPageIds[i]); 
                                } 
                                catch { }
                            }
                        }
                    }
                    // Case B: Reusing existing LoC page (guarantees strictly ONE LoC page)
                    else if (locPageIds.Count > 0)
                    {
                        int mainLocId = locPageIds[0];
                        string putRes = LcuRequest(lcuPort, lcuPass, "PUT", "/lol-perks/v1/pages/" + mainLocId, serializer.Serialize(makePayload()));
                        if (!putRes.StartsWith("ERROR:"))
                        {
                            targetPageId = mainLocId;
                            runesSuccess = true;
                        }
                        else
                        {
                            // If PUT failed, safely switch away before deleting
                            switchAwayFrom(mainLocId);
                            LcuRequest(lcuPort, lcuPass, "DELETE", "/lol-perks/v1/pages/" + mainLocId);
                            string postRes = LcuRequest(lcuPort, lcuPass, "POST", "/lol-perks/v1/pages", serializer.Serialize(makePayload()));
                            if (!postRes.StartsWith("ERROR:"))
                            {
                                var postObj = serializer.Deserialize<Dictionary<string, object>>(postRes);
                                if (postObj != null && postObj.ContainsKey("id"))
                                {
                                    targetPageId = Convert.ToInt32(postObj["id"]);
                                }
                                runesSuccess = true;
                            }
                        }

                        // Clean up any extra duplicate LoC pages if any were created previously
                        for (int i = 1; i < locPageIds.Count; i++)
                        {
                            try 
                            { 
                                switchAwayFrom(locPageIds[i]);
                                LcuRequest(lcuPort, lcuPass, "DELETE", "/lol-perks/v1/pages/" + locPageIds[i]); 
                            } 
                            catch { }
                        }
                    }
                    // Case C: No LoC page exists yet and no replacement chosen
                    else
                    {
                        string postRes = LcuRequest(lcuPort, lcuPass, "POST", "/lol-perks/v1/pages", serializer.Serialize(makePayload()));
                        if (!postRes.StartsWith("ERROR:"))
                        {
                            var postObj = serializer.Deserialize<Dictionary<string, object>>(postRes);
                            if (postObj != null && postObj.ContainsKey("id"))
                            {
                                targetPageId = Convert.ToInt32(postObj["id"]);
                            }
                            runesSuccess = true;
                        }
                        else
                        {
                            // Slots are full! Prompt user with modal
                            if (deletablePagesList.Count > 0)
                            {
                                return serializer.Serialize(new
                                {
                                    injectType = "solo-loadout",
                                    success = false,
                                    requiresPageSelection = true,
                                    championName = champName,
                                    pages = deletablePagesList,
                                    message = "All rune page slots are full. Choose an existing page to replace."
                                });
                            }
                            else
                            {
                                return serializer.Serialize(new
                                {
                                    injectType = "solo-loadout",
                                    success = false,
                                    error = "Rune pages are full and no custom pages could be found to replace."
                                });
                            }
                        }
                    }

                    // Force activate the injected rune page in the client
                    if (targetPageId > 0 && runesSuccess)
                    {
                        try { LcuRequest(lcuPort, lcuPass, "PUT", "/lol-perks/v1/currentpage", targetPageId.ToString()); } catch { }
                    }
                }

                // --- 2. BUILD (ITEM SET) INJECTION & SINGLE SET GUARANTEE ---
                bool itemSetSuccess = false;
                var starterAndBoots = new List<object>();
                if (starterId > 0) starterAndBoots.Add(new Dictionary<string, object> { { "id", starterId.ToString() }, { "count", 1 } });
                if (bootsId > 0) starterAndBoots.Add(new Dictionary<string, object> { { "id", bootsId.ToString() }, { "count", 1 } });

                var coreBuild = new List<object>();
                foreach (var itId in coreItemIds)
                {
                    if (itId > 0) coreBuild.Add(new Dictionary<string, object> { { "id", itId.ToString() }, { "count", 1 } });
                }

                List<object> itemSetBlocks = customBlocks ?? new List<object>
                {
                    new Dictionary<string, object>
                    {
                        { "type", "Starter & Boots" },
                        { "recMath", false },
                        { "items", starterAndBoots }
                    },
                    new Dictionary<string, object>
                    {
                        { "type", "Randomized Core Build" },
                        { "recMath", false },
                        { "items", coreBuild }
                    }
                };
                string itemSetTitle = !string.IsNullOrEmpty(setTitle) ? setTitle : "League of Customs: " + champName;

                // 2.A LCU API Item Set (Overwrites any previous LoC item set)
                try
                {
                    string curSummJson = LcuRequest(lcuPort, lcuPass, "GET", "/lol-summoner/v1/current-summoner");
                    if (!curSummJson.StartsWith("ERROR:"))
                    {
                        var summDict = serializer.Deserialize<Dictionary<string, object>>(curSummJson);
                        long summonerId = summDict.ContainsKey("summonerId") ? Convert.ToInt64(summDict["summonerId"]) : 0;
                        long accountId = summDict.ContainsKey("accountId") ? Convert.ToInt64(summDict["accountId"]) : 0;

                        if (summonerId > 0)
                        {
                            string setsJson = LcuRequest(lcuPort, lcuPass, "GET", "/lol-item-sets/v1/item-sets/" + summonerId + "/sets");
                            var setsObj = serializer.Deserialize<Dictionary<string, object>>(setsJson);
                            var itemSetsList = new List<object>();

                            if (setsObj != null && setsObj.ContainsKey("itemSets") && setsObj["itemSets"] is System.Collections.ArrayList)
                            {
                                var rawSets = (System.Collections.ArrayList)setsObj["itemSets"];
                                foreach (var setItem in rawSets)
                                {
                                    var setDict = setItem as Dictionary<string, object>;
                                    if (setDict != null)
                                    {
                                        string title = setDict.ContainsKey("title") ? setDict["title"].ToString() : "";
                                        if (!title.StartsWith("LoC") && !title.StartsWith("League of Customs"))
                                        {
                                            itemSetsList.Add(setDict);
                                        }
                                    }
                                }
                            }

                            var newLocSet = new Dictionary<string, object>
                            {
                                { "title", itemSetTitle },
                                { "type", "custom" },
                                { "map", "any" },
                                { "mode", "any" },
                                { "priority", true },
                                { "sortrank", 0 },
                                { "blocks", itemSetBlocks }
                            };

                            itemSetsList.Add(newLocSet);

                            long nowUnix = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
                            var putSetsPayload = new Dictionary<string, object>
                            {
                                { "accountId", accountId },
                                { "itemSets", itemSetsList },
                                { "timestamp", nowUnix }
                            };

                            string putSetsRes = LcuRequest(lcuPort, lcuPass, "PUT", "/lol-item-sets/v1/item-sets/" + summonerId + "/sets", serializer.Serialize(putSetsPayload));
                            if (!putSetsRes.StartsWith("ERROR:"))
                            {
                                itemSetSuccess = true;
                            }
                            else
                            {
                                string postSetsRes = LcuRequest(lcuPort, lcuPass, "POST", "/lol-item-sets/v1/item-sets/" + summonerId + "/sets", serializer.Serialize(putSetsPayload));
                                if (!postSetsRes.StartsWith("ERROR:")) itemSetSuccess = true;
                            }
                        }
                    }
                }
                catch { }

                // 2.B Disk-based In-game Shop Config: Clean previous LoC files and write fresh
                try
                {
                    string leagueDir = Path.GetDirectoryName(lockfile);
                    string champsConfigDir = Path.Combine(leagueDir, "Config", "Champions");
                    if (Directory.Exists(champsConfigDir))
                    {
                        string[] oldLocFiles = Directory.GetFiles(champsConfigDir, "LoC*.json", SearchOption.AllDirectories);
                        foreach (var oldF in oldLocFiles)
                        {
                            try { File.Delete(oldF); } catch { }
                        }
                        string[] oldLocFiles2 = Directory.GetFiles(champsConfigDir, "LeagueOfCustoms*.json", SearchOption.AllDirectories);
                        foreach (var oldF in oldLocFiles2)
                        {
                            try { File.Delete(oldF); } catch { }
                        }

                        string champKey = champName;
                        if (champName == "Wukong") champKey = "MonkeyKing";
                        else if (champName == "Renata Glasc") champKey = "Renata";
                        else if (champName == "Nunu & Willump") champKey = "Nunu";
                        else if (champName == "Cho'Gath") champKey = "Chogath";
                        else if (champName == "Kai'Sa") champKey = "Kaisa";
                        else if (champName == "Kha'Zix") champKey = "Khazix";
                        else if (champName == "Kog'Maw") champKey = "KogMaw";
                        else if (champName == "LeBlanc") champKey = "Leblanc";
                        else if (champName == "Vel'Koz") champKey = "Velkoz";
                        else if (champName == "Bel'Veth") champKey = "Belveth";
                        else if (champName == "K'Sante") champKey = "KSante";
                        else champKey = System.Text.RegularExpressions.Regex.Replace(champName, @"[^a-zA-Z0-9]", "");

                        string champRecDir = Path.Combine(champsConfigDir, champKey, "Recommended");
                        Directory.CreateDirectory(champRecDir);
                        string newRecFilePath = Path.Combine(champRecDir, "LeagueOfCustoms.json");

                        var recPayload = new Dictionary<string, object>
                        {
                            { "title", itemSetTitle },
                            { "champion", champKey },
                            { "type", "custom" },
                            { "map", "any" },
                            { "mode", "any" },
                            { "priority", true },
                            { "blocks", itemSetBlocks }
                        };

                        File.WriteAllText(newRecFilePath, serializer.Serialize(recPayload), Encoding.UTF8);
                        itemSetSuccess = true;
                    }
                }
                catch { }

                // --- 3. CHAMP SELECT (AUTO HOVER/SELECT CHAMPION & SPELLS) ---
                bool spellsSuccess = false;
                bool champHovered = false;
                bool inChampSelect = false;

                try
                {
                    string csSession = LcuRequest(lcuPort, lcuPass, "GET", "/lol-champ-select/v1/session");
                    if (!csSession.StartsWith("ERROR:"))
                    {
                        inChampSelect = true;
                        var csObj = serializer.Deserialize<Dictionary<string, object>>(csSession);
                        if (csObj != null)
                        {
                            int localCellId = csObj.ContainsKey("localPlayerCellId") ? Convert.ToInt32(csObj["localPlayerCellId"]) : -1;

                            // 3.A Hover / Select Champion if pick action is active and not yet completed
                            if (!skipHover && champNumericId > 0 && localCellId >= 0 && csObj.ContainsKey("actions") && csObj["actions"] is System.Collections.ArrayList)
                            {
                                var actionGroups = (System.Collections.ArrayList)csObj["actions"];
                                int targetActionId = -1;

                                foreach (var groupObj in actionGroups)
                                {
                                    var groupList = groupObj as System.Collections.ArrayList;
                                    if (groupList == null) continue;

                                    foreach (var actObj in groupList)
                                    {
                                        var actDict = actObj as Dictionary<string, object>;
                                        if (actDict == null) continue;

                                        int actorCellId = actDict.ContainsKey("actorCellId") ? Convert.ToInt32(actDict["actorCellId"]) : -1;
                                        string actType = actDict.ContainsKey("type") ? actDict["type"].ToString() : "";
                                        bool completed = actDict.ContainsKey("completed") && Convert.ToBoolean(actDict["completed"]);

                                        if (actorCellId == localCellId && actType.Equals("pick", StringComparison.OrdinalIgnoreCase) && !completed)
                                        {
                                            targetActionId = actDict.ContainsKey("id") ? Convert.ToInt32(actDict["id"]) : -1;
                                            break;
                                        }
                                    }
                                    if (targetActionId > 0) break;
                                }

                                if (targetActionId > 0)
                                {
                                    var hoverPayload = new Dictionary<string, object>
                                    {
                                        { "championId", champNumericId },
                                        { "completed", false } // Keeps pick uncompleted so player locks in manually
                                    };
                                    string actRes = LcuRequest(lcuPort, lcuPass, "PATCH", "/lol-champ-select/v1/session/actions/" + targetActionId, serializer.Serialize(hoverPayload));
                                    if (!actRes.StartsWith("ERROR:"))
                                    {
                                        champHovered = true;
                                    }
                                }
                            }

                            // 3.B Summoner Spells
                            if (spell1Id > 0 && spell2Id > 0)
                            {
                                // Keep Flash on the key the player already uses (D or F).
                                try
                                {
                                    if (csObj.ContainsKey("myTeam") && csObj["myTeam"] is System.Collections.ArrayList)
                                    {
                                        foreach (var mObj in (System.Collections.ArrayList)csObj["myTeam"])
                                        {
                                            var mDict = mObj as Dictionary<string, object>;
                                            if (mDict == null || !mDict.ContainsKey("cellId") || Convert.ToInt32(mDict["cellId"]) != localCellId) continue;
                                            int curS1 = mDict.ContainsKey("spell1Id") ? Convert.ToInt32(mDict["spell1Id"]) : 0;
                                            int curS2 = mDict.ContainsKey("spell2Id") ? Convert.ToInt32(mDict["spell2Id"]) : 0;
                                            bool flashOnF = curS2 == 4 && curS1 != 4;
                                            bool flashOnD = curS1 == 4 && curS2 != 4;
                                            if ((flashOnF && spell1Id == 4) || (flashOnD && spell2Id == 4))
                                            {
                                                int tmp = spell1Id; spell1Id = spell2Id; spell2Id = tmp;
                                            }
                                        }
                                    }
                                }
                                catch { }

                                var spellPayload = new Dictionary<string, object>
                                {
                                    { "spell1Id", spell1Id },
                                    { "spell2Id", spell2Id }
                                };
                                string patchRes = LcuRequest(lcuPort, lcuPass, "PATCH", "/lol-champ-select/v1/session/my-selection", serializer.Serialize(spellPayload));
                                if (!patchRes.StartsWith("ERROR:"))
                                {
                                    spellsSuccess = true;
                                }
                            }
                        }
                    }
                }
                catch { }

                return serializer.Serialize(new
                {
                    injectType = "solo-loadout",
                    success = runesSuccess,
                    championName = champName,
                    pageId = targetPageId,
                    runesInjected = runesSuccess,
                    runePageName = runePageName,
                    itemSetInjected = itemSetSuccess,
                    spellsInjected = spellsSuccess,
                    champHovered = champHovered,
                    inChampSelect = inChampSelect,
                    message = runesSuccess ? ("Successfully injected " + champName + " loadout into League Client.") : ("Failed to inject rune page into League Client.")
                });
            }
            catch (Exception ex)
            {
                return serializer.Serialize(new
                {
                    injectType = "solo-loadout",
                    success = false,
                    error = "Failed to inject loadout: " + ex.Message
                });
            }
        }

        // ------------------------------------------------------------------
        // Champ select build import (OP.GG stats -> runes, spells, item set)
        // ------------------------------------------------------------------

        // Reads only what the build importer needs from the local player's champ select slot.
        public static string GetMyChampSelectJson()
        {
            var ser = new JavaScriptSerializer();
            ser.MaxJsonLength = 20971520;
            var result = new Dictionary<string, object> { { "buildType", "my-champ-select" }, { "inChampSelect", false } };
            try
            {
                string lockfile = FindLockfile();
                if (string.IsNullOrEmpty(lockfile)) return ser.Serialize(result);
                string lockContent;
                using (var fs = new FileStream(lockfile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                using (var sr = new StreamReader(fs, Encoding.UTF8)) { lockContent = sr.ReadToEnd(); }
                string[] parts = lockContent.Split(new char[] { ':' }, 5);
                if (parts.Length < 4) return ser.Serialize(result);
                string port = parts[2].Trim();
                string auth = Convert.ToBase64String(Encoding.ASCII.GetBytes("riot:" + parts[3].Trim()));

                string csJson = LcuGet("https://127.0.0.1:" + port + "/lol-champ-select/v1/session", auth, 3000);
                if (string.IsNullOrEmpty(csJson)) return ser.Serialize(result);
                var cs = ser.Deserialize<Dictionary<string, object>>(csJson);
                if (cs == null || !cs.ContainsKey("localPlayerCellId")) return ser.Serialize(result);
                int localCell = Convert.ToInt32(cs["localPlayerCellId"]);
                result["inChampSelect"] = true;
                result["benchEnabled"] = cs.ContainsKey("benchEnabled") && Convert.ToBoolean(cs["benchEnabled"]);

                int championId = 0, intentId = 0;
                string assigned = "";
                if (cs.ContainsKey("myTeam") && cs["myTeam"] is System.Collections.ArrayList)
                {
                    foreach (var mObj in (System.Collections.ArrayList)cs["myTeam"])
                    {
                        var m = mObj as Dictionary<string, object>;
                        if (m == null || !m.ContainsKey("cellId") || Convert.ToInt32(m["cellId"]) != localCell) continue;
                        if (m.ContainsKey("championId")) championId = Convert.ToInt32(m["championId"]);
                        if (m.ContainsKey("championPickIntent")) intentId = Convert.ToInt32(m["championPickIntent"]);
                        if (m.ContainsKey("assignedPosition") && m["assignedPosition"] != null) assigned = m["assignedPosition"].ToString();
                    }
                }

                // Locked in = my pick action is completed (ARAM / blind picks have no pick action: champion set means locked).
                bool locked = championId > 0;
                if (cs.ContainsKey("actions") && cs["actions"] is System.Collections.ArrayList)
                {
                    foreach (var gObj in (System.Collections.ArrayList)cs["actions"])
                    {
                        var g = gObj as System.Collections.ArrayList;
                        if (g == null) continue;
                        foreach (var aObj in g)
                        {
                            var a = aObj as Dictionary<string, object>;
                            if (a == null) continue;
                            if (a.ContainsKey("actorCellId") && Convert.ToInt32(a["actorCellId"]) == localCell &&
                                a.ContainsKey("type") && Convert.ToString(a["type"]) == "pick")
                            {
                                locked = a.ContainsKey("completed") && Convert.ToBoolean(a["completed"]);
                            }
                        }
                    }
                }

                string gameMode = "";
                try
                {
                    string gf = LcuGet("https://127.0.0.1:" + port + "/lol-gameflow/v1/session", auth, 2500);
                    if (!string.IsNullOrEmpty(gf))
                    {
                        var gfo = ser.Deserialize<Dictionary<string, object>>(gf);
                        var gd = gfo != null && gfo.ContainsKey("gameData") ? gfo["gameData"] as Dictionary<string, object> : null;
                        var q = gd != null && gd.ContainsKey("queue") ? gd["queue"] as Dictionary<string, object> : null;
                        if (q != null)
                        {
                            if (q.ContainsKey("gameMode")) gameMode = Convert.ToString(q["gameMode"]);
                            if (q.ContainsKey("id")) result["queueId"] = Convert.ToInt32(q["id"]);
                        }
                    }
                }
                catch { }

                result["championId"] = championId > 0 ? championId : intentId;
                result["locked"] = championId > 0 && locked;
                result["hovering"] = championId == 0 && intentId > 0;
                result["assignedPosition"] = assigned;
                result["gameMode"] = gameMode;
            }
            catch (Exception ex)
            {
                result["error"] = ex.Message;
            }
            return ser.Serialize(result);
        }

        private static readonly Dictionary<string, KeyValuePair<DateTime, string>> _buildCache = new Dictionary<string, KeyValuePair<DateTime, string>>();

        // Fetches OP.GG champion stats for one champion/position/mode. The raw tool text is parsed in JS.
        public static string FetchChampionBuildJson(string paramJson)
        {
            var ser = new JavaScriptSerializer();
            var req = ser.Deserialize<Dictionary<string, object>>(paramJson) ?? new Dictionary<string, object>();
            string champion = req.ContainsKey("champion") ? Convert.ToString(req["champion"]) : "";
            string position = req.ContainsKey("position") ? Convert.ToString(req["position"]) : "mid";
            string mode = req.ContainsKey("mode") ? Convert.ToString(req["mode"]) : "ranked";
            var res = new Dictionary<string, object>
            {
                { "buildType", "champion-build" },
                { "requestId", req.ContainsKey("requestId") ? req["requestId"] : 0 },
                { "champion", champion }, { "position", position }, { "mode", mode }
            };
            if (!Regex.IsMatch(champion, "^[A-Z0-9_]{2,40}$") || !Regex.IsMatch(position, "^(top|mid|jungle|adc|support)$") || !Regex.IsMatch(mode, "^(ranked|flex|aram|urf|nexus_blitz)$"))
            {
                res["ok"] = false; res["error"] = "Invalid build request.";
                return ser.Serialize(res);
            }

            string cacheKey = champion + "|" + position + "|" + mode;
            lock (_buildCache)
            {
                KeyValuePair<DateTime, string> hit;
                if (_buildCache.TryGetValue(cacheKey, out hit) && (DateTime.UtcNow - hit.Key).TotalMinutes < 30)
                {
                    res["ok"] = true; res["text"] = hit.Value; res["cached"] = true;
                    return ser.Serialize(res);
                }
            }

            try
            {
                var args = new Dictionary<string, object>
                {
                    { "champion", champion },
                    { "position", position },
                    { "game_mode", mode },
                    { "desired_output_fields", new List<object>
                        {
                            "data.summary.average_stats.{play,win_rate,pick_rate,ban_rate,kda,tier,rank}",
                            "data.runes.{id,primary_page_id,primary_page_name,primary_rune_ids[],primary_rune_names[],secondary_page_id,secondary_page_name,secondary_rune_ids[],secondary_rune_names[],stat_mod_ids[],stat_mod_names[],play,win,pick_rate}",
                            "data.summoner_spells.{ids[],ids_names[],play,win,pick_rate}",
                            "data.starter_items.{ids[],ids_names[],play,win,pick_rate}",
                            "data.boots.{ids[],ids_names[],play,win,pick_rate}",
                            "data.core_items.{ids[],ids_names[],play,win,pick_rate}",
                            "data.fourth_items[].{ids[],ids_names[],play,win,pick_rate}",
                            "data.fifth_items[].{ids[],ids_names[],play,win,pick_rate}",
                            "data.sixth_items[].{ids[],ids_names[],play,win,pick_rate}",
                            "data.skills.{order[],play,win,pick_rate}",
                            "data.skill_masteries.{ids[],play,win,pick_rate}"
                        }
                    }
                };
                string raw = PostOpggJsonRpc("lol_get_champion_analysis", args, 15000);
                string text = null;
                if (!string.IsNullOrEmpty(raw))
                {
                    if (!raw.TrimStart().StartsWith("{"))
                    {
                        // Server-sent events framing: take the data line.
                        foreach (string line in raw.Split('\n'))
                            if (line.StartsWith("data:")) { raw = line.Substring(5).Trim(); break; }
                    }
                    var rpc = ser.Deserialize<Dictionary<string, object>>(raw);
                    var result = rpc != null && rpc.ContainsKey("result") ? rpc["result"] as Dictionary<string, object> : null;
                    var content = result != null && result.ContainsKey("content") ? result["content"] as System.Collections.ArrayList : null;
                    if (content != null && content.Count > 0)
                    {
                        var first = content[0] as Dictionary<string, object>;
                        if (first != null && first.ContainsKey("text")) text = Convert.ToString(first["text"]);
                    }
                    if (text == null && rpc != null && rpc.ContainsKey("error"))
                    {
                        var err = rpc["error"] as Dictionary<string, object>;
                        res["ok"] = false; res["error"] = err != null && err.ContainsKey("message") ? Convert.ToString(err["message"]) : "OP.GG error";
                        return ser.Serialize(res);
                    }
                }
                if (string.IsNullOrEmpty(text))
                {
                    res["ok"] = false; res["error"] = "No build data returned.";
                    return ser.Serialize(res);
                }
                lock (_buildCache) { _buildCache[cacheKey] = new KeyValuePair<DateTime, string>(DateTime.UtcNow, text); }
                res["ok"] = true; res["text"] = text;
            }
            catch (Exception ex)
            {
                res["ok"] = false; res["error"] = "Could not reach OP.GG: " + ex.Message;
            }
            return ser.Serialize(res);
        }

        // ------------------------------------------------------------------
        // Player scouting (Porofessor-style): last 20 games per player, read
        // from the League client's own match history (no external API, no quota).
        // ------------------------------------------------------------------

        internal static bool TryGetLcuAuth(out int port, out string authToken)
        {
            port = 0; authToken = null;
            string lockfile = FindLockfile();
            if (string.IsNullOrEmpty(lockfile)) return false;
            string lockContent;
            using (var fs = new FileStream(lockfile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
            using (var sr = new StreamReader(fs, Encoding.UTF8)) { lockContent = sr.ReadToEnd(); }
            string[] parts = lockContent.Split(new char[] { ':' }, 5);
            if (parts.Length < 4 || !int.TryParse(parts[2].Trim(), out port)) return false;
            authToken = Convert.ToBase64String(Encoding.ASCII.GetBytes("riot:" + parts[3].Trim()));
            return true;
        }

        private static readonly Dictionary<string, KeyValuePair<DateTime, Dictionary<string, object>>> _scoutCache =
            new Dictionary<string, KeyValuePair<DateTime, Dictionary<string, object>>>();

        private static Dictionary<string, object> ScoutOnePlayer(int port, string authToken, string puuid)
        {
            lock (_scoutCache)
            {
                KeyValuePair<DateTime, Dictionary<string, object>> hit;
                if (_scoutCache.TryGetValue(puuid, out hit) && (DateTime.UtcNow - hit.Key).TotalMinutes < 3) return hit.Value;
            }

            var ser = new JavaScriptSerializer();
            ser.MaxJsonLength = 20971520;
            var result = new Dictionary<string, object> { { "puuid", puuid } };
            var rows = new List<object>();
            string mh = LcuGet("https://127.0.0.1:" + port + "/lol-match-history/v1/products/lol/" + Uri.EscapeDataString(puuid) + "/matches?begIndex=0&endIndex=20", authToken, 6000);
            if (string.IsNullOrEmpty(mh))
            {
                result["error"] = "Match history unavailable";
                return result;
            }
            var root = ser.Deserialize<Dictionary<string, object>>(mh);
            if (root != null && root.ContainsKey("platformId") && root["platformId"] != null) result["platformId"] = root["platformId"].ToString();
            var gamesWrap = root != null && root.ContainsKey("games") ? root["games"] as Dictionary<string, object> : null;
            var games = gamesWrap != null && gamesWrap.ContainsKey("games") ? gamesWrap["games"] as System.Collections.ArrayList : null;
            if (games != null)
            {
                foreach (var gObj in games)
                {
                    var g = gObj as Dictionary<string, object>;
                    if (g == null) continue;
                    var parts = g.ContainsKey("participants") ? g["participants"] as System.Collections.ArrayList : null;
                    if (parts == null || parts.Count == 0) continue;

                    // The list endpoint only includes the requested player; still match by identity when present.
                    Dictionary<string, object> me = parts[0] as Dictionary<string, object>;
                    var ids = g.ContainsKey("participantIdentities") ? g["participantIdentities"] as System.Collections.ArrayList : null;
                    if (ids != null && parts.Count > 1)
                    {
                        foreach (var idObj in ids)
                        {
                            var idDict = idObj as Dictionary<string, object>;
                            var pl = idDict != null && idDict.ContainsKey("player") ? idDict["player"] as Dictionary<string, object> : null;
                            if (pl != null && pl.ContainsKey("puuid") && Convert.ToString(pl["puuid"]) == puuid)
                            {
                                int pid = Convert.ToInt32(idDict["participantId"]);
                                foreach (var pObj in parts)
                                {
                                    var pd = pObj as Dictionary<string, object>;
                                    if (pd != null && pd.ContainsKey("participantId") && Convert.ToInt32(pd["participantId"]) == pid) me = pd;
                                }
                            }
                        }
                    }
                    if (me == null) continue;
                    var st = me.ContainsKey("stats") ? me["stats"] as Dictionary<string, object> : null;
                    if (st == null) continue;
                    rows.Add(new Dictionary<string, object>
                    {
                        { "id", g.ContainsKey("gameId") ? g["gameId"] : 0 },
                        { "t", g.ContainsKey("gameCreation") ? g["gameCreation"] : 0 },
                        { "d", g.ContainsKey("gameDuration") ? g["gameDuration"] : 0 },
                        { "q", g.ContainsKey("queueId") ? g["queueId"] : 0 },
                        { "c", me.ContainsKey("championId") ? me["championId"] : 0 },
                        { "tm", me.ContainsKey("teamId") ? me["teamId"] : 0 },
                        { "w", st.ContainsKey("win") && Convert.ToBoolean(st["win"]) },
                        { "k", st.ContainsKey("kills") ? st["kills"] : 0 },
                        { "de", st.ContainsKey("deaths") ? st["deaths"] : 0 },
                        { "a", st.ContainsKey("assists") ? st["assists"] : 0 }
                    });
                }
            }
            result["games"] = rows;

            // Champion mastery (best effort; not every client build exposes it for other players).
            try
            {
                string ms = LcuGet("https://127.0.0.1:" + port + "/lol-champion-mastery/v1/" + Uri.EscapeDataString(puuid) + "/champion-mastery", authToken, 4000);
                if (!string.IsNullOrEmpty(ms) && ms.TrimStart().StartsWith("["))
                {
                    var list = ser.Deserialize<System.Collections.ArrayList>(ms);
                    var mastery = new Dictionary<string, object>();
                    foreach (var mObj in list)
                    {
                        var md = mObj as Dictionary<string, object>;
                        if (md == null || !md.ContainsKey("championId")) continue;
                        mastery[Convert.ToString(md["championId"])] = md.ContainsKey("championPoints") ? md["championPoints"] : 0;
                    }
                    result["mastery"] = mastery;
                }
            }
            catch { }

            lock (_scoutCache)
            {
                _scoutCache[puuid] = new KeyValuePair<DateTime, Dictionary<string, object>>(DateTime.UtcNow, result);
            }
            return result;
        }

        public static string ScoutPlayersJson(string payloadJson)
        {
            var ser = new JavaScriptSerializer();
            ser.MaxJsonLength = 20971520;
            var res = new Dictionary<string, object> { { "scoutType", "players" } };
            try
            {
                var req = ser.Deserialize<Dictionary<string, object>>(payloadJson) ?? new Dictionary<string, object>();
                res["requestId"] = req.ContainsKey("requestId") ? req["requestId"] : 0;
                var puuids = new List<string>();
                if (req.ContainsKey("puuids") && req["puuids"] is System.Collections.ArrayList)
                {
                    foreach (var o in (System.Collections.ArrayList)req["puuids"])
                    {
                        string pu = Convert.ToString(o);
                        if (!string.IsNullOrEmpty(pu) && Regex.IsMatch(pu, "^[A-Za-z0-9_-]{20,100}$") && !puuids.Contains(pu)) puuids.Add(pu);
                    }
                }
                int port; string authToken;
                if (puuids.Count == 0 || !TryGetLcuAuth(out port, out authToken))
                {
                    res["players"] = new List<object>();
                    return ser.Serialize(res);
                }
                // Up to 10 players, fetched in parallel.
                var tasks = new List<Task<Dictionary<string, object>>>();
                foreach (string pu in puuids.GetRange(0, Math.Min(10, puuids.Count)))
                {
                    string cp = pu;
                    tasks.Add(Task.Run(() =>
                    {
                        try { return ScoutOnePlayer(port, authToken, cp); }
                        catch (Exception ex) { return new Dictionary<string, object> { { "puuid", cp }, { "error", ex.Message } }; }
                    }));
                }
                Task.WaitAll(tasks.ToArray(), 20000);
                var players = new List<object>();
                foreach (var tk in tasks) if (tk.IsCompleted && !tk.IsFaulted) players.Add(tk.Result);
                res["players"] = players;
            }
            catch (Exception ex)
            {
                res["error"] = ex.Message;
            }
            return ser.Serialize(res);
        }

        // ------------------------------------------------------------------
        // Post-game analysis: end-of-game stats block (available right after a game)
        // plus the full match details from the client's match history.
        // gameId = 0 means "the game that just ended, or else my most recent game".
        // ------------------------------------------------------------------
        private static string JsonObjectOrNull(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "null";
            string trimmed = raw.Trim();
            return trimmed.StartsWith("{") && trimmed.EndsWith("}") ? trimmed : "null";
        }

        public static string GetPostGameJson(string payloadJson)
        {
            var ser = new JavaScriptSerializer();
            ser.MaxJsonLength = 20971520;
            long requestId = 0, gameId = 0;
            try
            {
                var req = ser.Deserialize<Dictionary<string, object>>(payloadJson ?? "{}") ?? new Dictionary<string, object>();
                if (req.ContainsKey("requestId") && req["requestId"] != null) long.TryParse(req["requestId"].ToString(), out requestId);
                if (req.ContainsKey("gameId") && req["gameId"] != null) long.TryParse(req["gameId"].ToString(), out gameId);
            }
            catch { }

            int port; string authToken;
            if (!TryGetLcuAuth(out port, out authToken))
            {
                return "{\"postGameType\":\"game\",\"requestId\":" + requestId + ",\"error\":\"League client is not running\"}";
            }
            string baseUrl = "https://127.0.0.1:" + port;

            string myPuuid = "";
            try
            {
                string me = LcuGet(baseUrl + "/lol-summoner/v1/current-summoner", authToken, 3000);
                var meObj = string.IsNullOrEmpty(me) ? null : ser.Deserialize<Dictionary<string, object>>(me);
                if (meObj != null && meObj.ContainsKey("puuid") && meObj["puuid"] != null) myPuuid = meObj["puuid"].ToString();
            }
            catch { }

            string eog = "null";
            if (gameId == 0)
            {
                eog = JsonObjectOrNull(LcuGet(baseUrl + "/lol-end-of-game/v1/eog-stats-block", authToken, 4000));
                if (eog != "null")
                {
                    var m = Regex.Match(eog, "\"gameId\"\\s*:\\s*(\\d+)");
                    if (m.Success) long.TryParse(m.Groups[1].Value, out gameId);
                }
            }
            if (gameId == 0 && !string.IsNullOrEmpty(myPuuid))
            {
                try
                {
                    string mh = LcuGet(baseUrl + "/lol-match-history/v1/products/lol/" + Uri.EscapeDataString(myPuuid) + "/matches?begIndex=0&endIndex=1", authToken, 6000);
                    var m = string.IsNullOrEmpty(mh) ? Match.Empty : Regex.Match(mh, "\"gameId\"\\s*:\\s*(\\d+)");
                    if (m.Success) long.TryParse(m.Groups[1].Value, out gameId);
                }
                catch { }
            }

            string game = gameId > 0 ? JsonObjectOrNull(LcuGet(baseUrl + "/lol-match-history/v1/games/" + gameId, authToken, 6000)) : "null";

            var sb = new StringBuilder();
            sb.Append("{\"postGameType\":\"game\",\"requestId\":").Append(requestId);
            sb.Append(",\"gameId\":").Append(gameId);
            sb.Append(",\"myPuuid\":").Append(ser.Serialize(myPuuid));
            sb.Append(",\"eog\":").Append(eog);
            sb.Append(",\"game\":").Append(game);
            if (eog == "null" && game == "null") sb.Append(",\"error\":\"No finished game found yet\"");
            sb.Append("}");
            return sb.ToString();
        }

        private static string _lastLockfilePath = null;

        internal static bool IsLeagueClientRunning()
        {
            try
            {
                foreach (string n in new[] { "LeagueClientUx", "LeagueClient" })
                {
                    Process[] procs = Process.GetProcessesByName(n);
                    bool any = procs.Length > 0;
                    foreach (Process pr in procs) { try { pr.Dispose(); } catch { } }
                    if (any) return true;
                }
            }
            catch { }
            return false;
        }

        internal static string FindLockfile()
        {
            // The lockfile only exists while the client runs. Without this check every
            // lobby refresh with League closed walked every fixed drive (slow, disk-heavy).
            if (!IsLeagueClientRunning()) return null;
            string cached = _lastLockfilePath;
            if (cached != null && File.Exists(cached)) return cached;
            string found = FindLockfileUncached();
            if (found != null) _lastLockfilePath = found;
            return found;
        }

        private static string FindLockfileUncached()
        {
            // 1. Ask the running LeagueClient process directly for its exe path.
            //    QueryFullProcessImageName only needs PROCESS_QUERY_LIMITED_INFORMATION
            //    so it works without elevation on any x64 process.
            string[] procNames = new[] { "LeagueClient", "LeagueClientUx" };
            foreach (string procName in procNames)
            {
                try
                {
                    Process[] procs = Process.GetProcessesByName(procName);
                    if (procs.Length == 0) continue;

                    // QueryFullProcessImageName â€” preferred, no admin required
                    string exePath = GetProcessPath(procs[0].Id);
                    if (!string.IsNullOrEmpty(exePath))
                    {
                        string lf = Path.Combine(Path.GetDirectoryName(exePath), "lockfile");
                        if (File.Exists(lf)) return lf;
                    }

                    // MainModule fallback (works when same bitness or running as admin)
                    try
                    {
                        string lf = Path.Combine(Path.GetDirectoryName(procs[0].MainModule.FileName), "lockfile");
                        if (File.Exists(lf)) return lf;
                    }
                    catch { }
                }
                catch { }
            }

            // 2. Registry â€” Riot writes the install Location here at install time
            try
            {
                string[] regKeys = new string[]
                {
                    @"SOFTWARE\WOW6432Node\Riot Games, Inc\League of Legends",
                    @"SOFTWARE\Riot Games, Inc\League of Legends"
                };
                foreach (string regKey in regKeys)
                {
                    using (var key = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(regKey))
                    {
                        if (key == null) continue;
                        object loc = key.GetValue("Location");
                        if (loc != null)
                        {
                            string lf = Path.Combine(loc.ToString(), "lockfile");
                            if (File.Exists(lf)) return lf;
                        }
                    }
                }
            }
            catch { }

            // 3. True filesystem scan â€” no hardcoded sub-paths.
            //    Walk every fixed drive, recursing into each top-level folder
            //    and any subfolder named "Riot*" or containing "Riot" in its name,
            //    looking for a directory named "League of Legends" that holds a lockfile.
            try
            {
                foreach (System.IO.DriveInfo drive in System.IO.DriveInfo.GetDrives())
                {
                    if (!drive.IsReady || drive.DriveType != System.IO.DriveType.Fixed) continue;
                    string found = ScanDriveForLockfile(drive.RootDirectory.FullName, 0);
                    if (found != null) return found;
                }
            }
            catch { }

            return null;
        }

        // Recursively walks directories looking for "League of Legends\lockfile"
        // Depth-limited to avoid hanging on huge drives.
        private static string ScanDriveForLockfile(string dir, int depth)
        {
            if (depth > 4) return null;
            try
            {
                // If this directory IS the League of Legends folder, check for lockfile
                if (string.Equals(Path.GetFileName(dir), "League of Legends", StringComparison.OrdinalIgnoreCase))
                {
                    string lf = Path.Combine(dir, "lockfile");
                    if (File.Exists(lf)) return lf;
                }

                foreach (string sub in Directory.GetDirectories(dir))
                {
                    string name = Path.GetFileName(sub);
                    // Only recurse into folders that could plausibly contain the game
                    if (depth == 0 ||
                        name.IndexOf("Riot", StringComparison.OrdinalIgnoreCase) >= 0 ||
                        name.IndexOf("League", StringComparison.OrdinalIgnoreCase) >= 0 ||
                        name.Equals("Games", StringComparison.OrdinalIgnoreCase) ||
                        name.Equals("Apps", StringComparison.OrdinalIgnoreCase) ||
                        name.Equals("Program Files", StringComparison.OrdinalIgnoreCase) ||
                        name.Equals("Program Files (x86)", StringComparison.OrdinalIgnoreCase))
                    {
                        string found = ScanDriveForLockfile(sub, depth + 1);
                        if (found != null) return found;
                    }
                }
            }
            catch { }
            return null;
        }

        private static string PostOpggJsonRpc(string toolName, Dictionary<string, object> arguments, int timeoutMs = 15000)
        {
            var serializer = new JavaScriptSerializer();
            var rpcParams = new Dictionary<string, object>
            {
                { "name", toolName },
                { "arguments", arguments }
            };

            var rpcRequest = new Dictionary<string, object>
            {
                { "jsonrpc", "2.0" },
                { "id", 1 },
                { "method", "tools/call" },
                { "params", rpcParams }
            };

            string reqBody = serializer.Serialize(rpcRequest);
            byte[] bodyBytes = Encoding.UTF8.GetBytes(reqBody);

            HttpWebRequest request = (HttpWebRequest)WebRequest.Create("https://mcp-api.op.gg/mcp");
            request.Method = "POST";
            request.ContentType = "application/json";
            request.UserAgent = "LeagueOfCustoms/0.7";
            request.Timeout = timeoutMs;
            request.Proxy = null;
            request.ServicePoint.Expect100Continue = false;
            request.KeepAlive = true;
            request.ContentLength = bodyBytes.Length;

            using (Stream stream = request.GetRequestStream())
            {
                stream.Write(bodyBytes, 0, bodyBytes.Length);
            }

            using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
            using (StreamReader reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
            {
                return reader.ReadToEnd();
            }
        }

        private static void LoadProxySettings()
        {
            try
            {
                string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                string userFile = Path.Combine(localAppData, "LeagueOfCustoms", "user_data.json");
                if (!File.Exists(userFile))
                {
                    string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                    userFile = Path.Combine(appData, "LeagueOfCustoms", "user_data.json");
                }
                if (File.Exists(userFile))
                {
                    string json = File.ReadAllText(userFile, Encoding.UTF8);
                    UpdateProxySettingsFromJson(json);
                }
                if (string.IsNullOrEmpty(_proxyUrl))
                {
                    _proxyUrl = DEFAULT_PROXY_URL;
                }
            }
            catch { }
        }

        private static void UpdateProxySettingsFromJson(string json)
        {
            try
            {
                if (string.IsNullOrEmpty(json)) return;
                var serializer = new JavaScriptSerializer();
                var dict = serializer.Deserialize<Dictionary<string, object>>(json);
                if (dict != null)
                {
                    if (dict.ContainsKey("proxyUrl") && dict["proxyUrl"] != null)
                    {
                        string pUrl = dict["proxyUrl"].ToString().Trim();
                        if (!string.IsNullOrEmpty(pUrl)) _proxyUrl = pUrl;
                    }
                    if (dict.ContainsKey("useProxy") && dict["useProxy"] != null)
                    {
                        bool val;
                        if (bool.TryParse(dict["useProxy"].ToString(), out val))
                        {
                            _useProxy = val;
                        }
                    }
                }
            }
            catch { }
        }

        public static string TestProxyConnection(string workerUrl)
        {
            var serializer = new JavaScriptSerializer();
            try
            {
                if (string.IsNullOrEmpty(workerUrl))
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "testProxyResult", false },
                        { "error", "Worker URL cannot be empty." }
                    });
                }
                string cleanUrl = workerUrl.Trim().TrimEnd('/');
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(cleanUrl + "/api/health");
                req.Method = "GET";
                req.UserAgent = "LeagueOfCustoms/1.0";
                req.Timeout = 8000;
                req.Proxy = null;
                req.Headers["X-Customs-Token"] = CUSTOMS_CLIENT_TOKEN;
                req.Headers["X-Customs-Client"] = "LeagueOfCustoms";

                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                using (Stream stream = resp.GetResponseStream())
                using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
                {
                    string respText = reader.ReadToEnd();
                    var dict = serializer.Deserialize<Dictionary<string, object>>(respText);
                    if (dict == null) dict = new Dictionary<string, object>();
                    dict["testProxyResult"] = true;
                    return serializer.Serialize(dict);
                }
            }
            catch (Exception ex)
            {
                return serializer.Serialize(new Dictionary<string, object> {
                    { "testProxyResult", false },
                    { "error", ex.Message }
                });
            }
        }

        public static string FetchProxyProfileJson(string paramStr)
        {
            if (string.IsNullOrEmpty(_proxyUrl)) return null;
            string[] parts = paramStr.Split('|');
            if (parts.Length < 3) return null;
            string gameName = parts[0].Trim();
            string tagLine = parts[1].Trim().TrimStart('#');
            string region = parts[2].Trim().ToLowerInvariant();

            string url = _proxyUrl.TrimEnd('/') + "/api/profile?region=" + Uri.EscapeDataString(region) +
                         "&name=" + Uri.EscapeDataString(gameName) +
                         "&tag=" + Uri.EscapeDataString(tagLine);

            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = "GET";
            req.UserAgent = "LeagueOfCustoms/1.0";
            req.Timeout = 15000;
            req.Proxy = null;
            req.Headers["X-Customs-Token"] = CUSTOMS_CLIENT_TOKEN;
            req.Headers["X-Customs-Client"] = "LeagueOfCustoms";

            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
            using (Stream stream = resp.GetResponseStream())
            using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
            {
                string json = reader.ReadToEnd();
                if (!string.IsNullOrEmpty(json) && (json.Contains("\"gameName\"") || json.Contains("\"puuid\"")))
                {
                    return json;
                }
            }
            return null;
        }

        public static string FetchProxyMasteryJson(string paramStr)
        {
            if (string.IsNullOrEmpty(_proxyUrl)) return null;
            string[] parts = paramStr.Split('|');
            if (parts.Length < 3) return null;
            string gameName = parts[0].Trim();
            string tagLine = parts[1].Trim().TrimStart('#');
            string region = parts[2].Trim().ToLowerInvariant();

            string url = _proxyUrl.TrimEnd('/') + "/api/profile?region=" + Uri.EscapeDataString(region) +
                         "&name=" + Uri.EscapeDataString(gameName) +
                         "&tag=" + Uri.EscapeDataString(tagLine);

            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = "GET";
            req.UserAgent = "LeagueOfCustoms/1.0";
            req.Timeout = 15000;
            req.Proxy = null;
            req.Headers["X-Customs-Token"] = CUSTOMS_CLIENT_TOKEN;
            req.Headers["X-Customs-Client"] = "LeagueOfCustoms";

            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
            using (Stream stream = resp.GetResponseStream())
            using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
            {
                string json = reader.ReadToEnd();
                var serializer = new JavaScriptSerializer();
                var dict = serializer.Deserialize<Dictionary<string, object>>(json);
                if (dict != null && dict.ContainsKey("masteries"))
                {
                    var resDict = new Dictionary<string, object>
                    {
                        { "masteryType", "championmastery" },
                        { "gameName", gameName },
                        { "tagLine", tagLine },
                        { "region", region },
                        { "mastery", dict["masteries"] }
                    };
                    return serializer.Serialize(resDict);
                }
            }
            return null;
        }

        public static string FetchProxyGameDetailJson(string paramStr)
        {
            if (string.IsNullOrEmpty(_proxyUrl)) return null;
            string[] parts = paramStr.Split('|');
            if (parts.Length < 5) return null;
            string gameId = parts[0].Trim();
            string region = parts[4].Trim().ToLowerInvariant();

            string url = _proxyUrl.TrimEnd('/') + "/api/match-detail?region=" + Uri.EscapeDataString(region) +
                         "&matchId=" + Uri.EscapeDataString(gameId);

            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = "GET";
            req.UserAgent = "LeagueOfCustoms/1.0";
            req.Timeout = 15000;
            req.Proxy = null;
            req.Headers["X-Customs-Token"] = CUSTOMS_CLIENT_TOKEN;
            req.Headers["X-Customs-Client"] = "LeagueOfCustoms";

            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
            using (Stream stream = resp.GetResponseStream())
            using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
            {
                string json = reader.ReadToEnd();
                if (!string.IsNullOrEmpty(json) && (json.Contains("\"match\"") || json.Contains("\"teams\"") || json.Contains("\"gameDetailType\"")))
                {
                    return json;
                }
            }
            return null;
        }

        public static string FetchProxyMoreMatchesJson(string paramStr)
        {
            if (string.IsNullOrEmpty(_proxyUrl)) return null;
            string[] parts = paramStr.Split('|');
            if (parts.Length < 3) return null;
            string region = parts[2].Trim().ToLowerInvariant();
            string puuid = parts.Length > 4 ? parts[4].Trim() : "";
            int offset = 0;
            if (parts.Length > 5) int.TryParse(parts[5].Trim(), out offset);

            if (string.IsNullOrEmpty(puuid)) return null;

            string url = _proxyUrl.TrimEnd('/') + "/api/matches?puuid=" + Uri.EscapeDataString(puuid) +
                         "&region=" + Uri.EscapeDataString(region) +
                         "&start=" + offset +
                         "&count=20";

            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = "GET";
            req.UserAgent = "LeagueOfCustoms/1.0";
            req.Timeout = 15000;
            req.Proxy = null;
            req.Headers["X-Customs-Token"] = CUSTOMS_CLIENT_TOKEN;
            req.Headers["X-Customs-Client"] = "LeagueOfCustoms";

            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
            using (Stream stream = resp.GetResponseStream())
            using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
            {
                string json = reader.ReadToEnd();
                if (!string.IsNullOrEmpty(json) && json.Contains("\"matches\""))
                {
                    return json;
                }
            }
            return null;
        }

        public static string FetchProxyLobbyRanks(string jsonPayload)
        {
            var serializer = new JavaScriptSerializer();
            if (string.IsNullOrEmpty(_proxyUrl))
            {
                return serializer.Serialize(new Dictionary<string, object> {
                    { "lobbyRanksType", "lobby-ranks-result" },
                    { "players", new List<object>() }
                });
            }

            try
            {
                string url = _proxyUrl.TrimEnd('/') + "/api/lobby-ranks";
                byte[] bodyBytes = Encoding.UTF8.GetBytes(jsonPayload);

                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = "POST";
                req.ContentType = "application/json; charset=utf-8";
                req.UserAgent = "LeagueOfCustoms/1.0";
                req.Timeout = 15000;
                req.Proxy = null;
                req.ContentLength = bodyBytes.Length;
                req.Headers["X-Customs-Token"] = CUSTOMS_CLIENT_TOKEN;
                req.Headers["X-Customs-Client"] = "LeagueOfCustoms";

                using (Stream s = req.GetRequestStream())
                {
                    s.Write(bodyBytes, 0, bodyBytes.Length);
                }

                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                using (Stream stream = resp.GetResponseStream())
                using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
                {
                    string respJson = reader.ReadToEnd();
                    var dict = serializer.Deserialize<Dictionary<string, object>>(respJson);
                    if (dict != null)
                    {
                        dict["lobbyRanksType"] = "lobby-ranks-result";
                        return serializer.Serialize(dict);
                    }
                }
            }
            catch { }

            return serializer.Serialize(new Dictionary<string, object> {
                { "lobbyRanksType", "lobby-ranks-result" },
                { "players", new List<object>() }
            });
        }

        public static string FetchOpggProfileJson(string paramStr)
        {
            var serializer = new JavaScriptSerializer();
            try
            {
                if (string.IsNullOrEmpty(paramStr))
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "profileType", "opgg" },
                        { "error", "Missing search parameters." }
                    });
                }

                string[] parts = paramStr.Split('|');
                if (parts.Length < 3)
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "profileType", "opgg" },
                        { "error", "Invalid format. Expected: Name|Tag|Region" }
                    });
                }

                string gameName = parts[0].Trim();
                string tagLine = parts[1].Trim().TrimStart('#');
                string region = parts[2].Trim().ToLowerInvariant();

                if (string.IsNullOrEmpty(gameName) || string.IsNullOrEmpty(tagLine))
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "profileType", "opgg" },
                        { "error", "Please provide both Game Name and Tagline." }
                    });
                }

                // Run summoner profile and match history in parallel to cut search time in half
                string mRespText = null;
                var profileTask = Task.Run(() =>
                {
                    try
                    {
                        return PostOpggJsonRpc("lol_get_summoner_profile", new Dictionary<string, object> {
                            { "game_name", gameName },
                            { "tag_line", tagLine },
                            { "region", region }
                        }, 15000);
                    }
                    catch (Exception ex)
                    {
                        return "ERROR:" + ex.Message;
                    }
                });

                var matchesTask = Task.Run(() =>
                {
                    try
                    {
                        return PostOpggJsonRpc("lol_list_summoner_matches", new Dictionary<string, object> {
                            { "game_name", gameName },
                            { "tag_line", tagLine },
                            { "region", region },
                            { "limit", 20 }
                        }, 15000);
                    }
                    catch
                    {
                        return null;
                    }
                });

                Task.WaitAll(profileTask, matchesTask);

                string responseText = profileTask.Result;
                mRespText = matchesTask.Result;

                if (string.IsNullOrEmpty(responseText) || responseText.StartsWith("ERROR:"))
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "profileType", "opgg" },
                        { "error", responseText != null && responseText.StartsWith("ERROR:") ? responseText.Substring(6) : "Empty response from OP.GG API." }
                    });
                }

                // Check for JSON-RPC error
                if (responseText.IndexOf("\"error\"", StringComparison.OrdinalIgnoreCase) >= 0 &&
                    responseText.IndexOf("\"result\"", StringComparison.OrdinalIgnoreCase) < 0)
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "profileType", "opgg" },
                        { "error", "Summoner not found on OP.GG in region '" + region.ToUpperInvariant() + "'." }
                    });
                }

                // Extract content[0].text
                string text = null;
                Match textMatch = Regex.Match(responseText, "\"text\"\\s*:\\s*\"(.*?)(?<!\\\\)\"", RegexOptions.Singleline);
                if (textMatch.Success)
                {
                    text = Regex.Unescape(textMatch.Groups[1].Value);
                }
                else
                {
                    text = responseText;
                }

                if (text.IndexOf("Summoner(", StringComparison.OrdinalIgnoreCase) < 0)
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "profileType", "opgg" },
                        { "error", "Could not retrieve summoner profile. Please check name and tag." }
                    });
                }

                // 1. Summoner Info
                string foundName = gameName;
                string foundTag = tagLine;
                string iconUrl = "https://opgg-static.akamaized.net/meta/images/profile_icons/profileIcon1.jpg";
                int level = 1;

                Match sumMatch = Regex.Match(text, @"Summoner\([^,]+,[^,]+,[^,]+,[^,]+,""([^""]+)"",""([^""]+)"",(?:null|""[^""]*""),""[^""]*"",""[^""]*"",""([^""]+)"",(\d+)");
                if (sumMatch.Success)
                {
                    foundName = sumMatch.Groups[1].Value;
                    foundTag = sumMatch.Groups[2].Value;
                    iconUrl = sumMatch.Groups[3].Value;
                    int.TryParse(sumMatch.Groups[4].Value, out level);
                }
                else
                {
                    Match iconMatch = Regex.Match(text, @"https://opgg-static\.akamaized\.net/meta/images/profile_icons/[^""\s,)]+");
                    if (iconMatch.Success) iconUrl = iconMatch.Value;
                }

                // 2. Solo Ranked Info
                string soloTier = "UNRANKED";
                int soloDivision = 0;
                int soloLp = 0;
                string soloMedalUrl = "https://opgg-static.akamaized.net/images/medals_new/default_unranked.svg";
                int soloWin = 0;
                int soloLose = 0;

                Match soloMatch = Regex.Match(text, @"LeagueStat\(""SOLORANKED"",TierInfo\(([^)]+)\),(\d+)?,?(\d+)?");
                if (soloMatch.Success)
                {
                    string inner = soloMatch.Groups[1].Value;
                    string[] tParts = inner.Split(',');
                    if (tParts.Length > 0 && !string.IsNullOrEmpty(tParts[0]) && tParts[0].Trim() != "null")
                    {
                        soloTier = tParts[0].Replace("\"", "").Trim();
                    }
                    if (tParts.Length > 1) int.TryParse(tParts[1].Trim(), out soloDivision);
                    if (tParts.Length > 2) int.TryParse(tParts[2].Trim(), out soloLp);
                    if (tParts.Length > 4 && tParts[4].Contains("http"))
                    {
                        soloMedalUrl = tParts[4].Replace("\"", "").Trim();
                    }
                    if (soloMatch.Groups[2].Success) int.TryParse(soloMatch.Groups[2].Value, out soloWin);
                    if (soloMatch.Groups[3].Success) int.TryParse(soloMatch.Groups[3].Value, out soloLose);
                }

                // 3. Flex Ranked Info
                string flexTier = "UNRANKED";
                int flexDivision = 0;
                int flexLp = 0;
                string flexMedalUrl = "https://opgg-static.akamaized.net/images/medals_new/default_unranked.svg";
                int flexWin = 0;
                int flexLose = 0;

                Match flexMatch = Regex.Match(text, @"LeagueStat\(""FLEXRANKED"",TierInfo\(([^)]+)\),(\d+)?,?(\d+)?");
                if (flexMatch.Success)
                {
                    string inner = flexMatch.Groups[1].Value;
                    string[] tParts = inner.Split(',');
                    if (tParts.Length > 0 && !string.IsNullOrEmpty(tParts[0]) && tParts[0].Trim() != "null")
                    {
                        flexTier = tParts[0].Replace("\"", "").Trim();
                    }
                    if (tParts.Length > 1) int.TryParse(tParts[1].Trim(), out flexDivision);
                    if (tParts.Length > 2) int.TryParse(tParts[2].Trim(), out flexLp);
                    if (tParts.Length > 4 && tParts[4].Contains("http"))
                    {
                        flexMedalUrl = tParts[4].Replace("\"", "").Trim();
                    }
                    if (flexMatch.Groups[2].Success) int.TryParse(flexMatch.Groups[2].Value, out flexWin);
                    if (flexMatch.Groups[3].Success) int.TryParse(flexMatch.Groups[3].Value, out flexLose);
                }

                // 4. Most Champions (Top 7)
                MatchCollection champMatches = Regex.Matches(text, @"ChampionStat\((\d+),(\d+),(\d+),(\d+),(\d+),(\d+),(\d+),(\d+),[^)]*?""([^""]+)""\)");
                var champList = new List<Dictionary<string, object>>();
                int count = 0;
                foreach (Match cm in champMatches)
                {
                    if (count >= 7) break;
                    string cId = cm.Groups[1].Value;
                    int cPlay = 0; int.TryParse(cm.Groups[2].Value, out cPlay);
                    int cWin = 0; int.TryParse(cm.Groups[3].Value, out cWin);
                    int cLose = 0; int.TryParse(cm.Groups[4].Value, out cLose);
                    int cKill = 0; int.TryParse(cm.Groups[6].Value, out cKill);
                    int cDeath = 0; int.TryParse(cm.Groups[7].Value, out cDeath);
                    int cAssist = 0; int.TryParse(cm.Groups[8].Value, out cAssist);
                    string cName = cm.Groups[9].Value;

                    double cWinrate = cPlay > 0 ? Math.Round((double)cWin / cPlay * 100.0, 1) : 0;
                    double kda = cDeath > 0 ? Math.Round((double)(cKill + cAssist) / cDeath, 2) : Math.Round((double)(cKill + cAssist), 2);

                    var champObj = new Dictionary<string, object>
                    {
                        { "id", cId },
                        { "name", cName },
                        { "play", cPlay },
                        { "win", cWin },
                        { "lose", cLose },
                        { "winrate", cWinrate },
                        { "kills", cKill },
                        { "deaths", cDeath },
                        { "assists", cAssist },
                        { "kda", kda }
                    };
                    champList.Add(champObj);
                    count++;
                }

                var result = new Dictionary<string, object>
                {
                    { "profileType", "opgg" },
                    { "gameName", foundName },
                    { "tagLine", foundTag },
                    { "region", region },
                    { "level", level },
                    { "iconUrl", iconUrl },
                    { "soloTier", soloTier },
                    { "soloDivision", soloDivision },
                    { "soloLP", soloLp },
                    { "soloMedalUrl", soloMedalUrl },
                    { "soloWin", soloWin },
                    { "soloLose", soloLose },
                    { "flexTier", flexTier },
                    { "flexDivision", flexDivision },
                    { "flexLP", flexLp },
                    { "flexMedalUrl", flexMedalUrl },
                    { "flexWin", flexWin },
                    { "flexLose", flexLose },
                    { "champions", champList }
                };

                // 5. Recent Matches via lol_list_summoner_matches (fetched concurrently in parallel)
                var matchesList = new List<Dictionary<string, object>>();
                try
                {
                    if (!string.IsNullOrEmpty(mRespText))
                    {
                        string unescapedMatches = null;
                        try
                        {
                            var mJsonObj = serializer.Deserialize<Dictionary<string, object>>(mRespText);
                            if (mJsonObj != null && mJsonObj.ContainsKey("result"))
                            {
                                var mResultDict = mJsonObj["result"] as Dictionary<string, object>;
                                if (mResultDict != null && mResultDict.ContainsKey("content"))
                                {
                                    var cList = mResultDict["content"] as System.Collections.IEnumerable;
                                    if (cList != null)
                                    {
                                        foreach (var itm in cList)
                                        {
                                            var dict = itm as Dictionary<string, object>;
                                            if (dict != null && dict.ContainsKey("text"))
                                            {
                                                unescapedMatches = dict["text"] as string;
                                                break;
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        catch { }

                        if (string.IsNullOrEmpty(unescapedMatches))
                        {
                            Match mTextMatch = Regex.Match(mRespText, "\"text\"\\s*:\\s*\"(.*?)(?<!\\\\)\"", RegexOptions.Singleline);
                            if (mTextMatch.Success)
                            {
                                unescapedMatches = Regex.Unescape(mTextMatch.Groups[1].Value);
                            }
                            else
                            {
                                unescapedMatches = mRespText;
                            }
                        }

                        string[] gameBlocks = unescapedMatches.Split(new string[] { "GameHistory(" }, StringSplitOptions.RemoveEmptyEntries);
                        int mCount = 0;
                        for (int i = 1; i < gameBlocks.Length && mCount < 20; i++)
                        {
                            string g = gameBlocks[i];
                            var hMatch = Regex.Match(g, @"^""([^""]*)"",\s*""([^""]*)"",\s*""([^""]*)"",\s*""([^""]*)"",\s*(\d+)");
                            if (!hMatch.Success) continue;
                            string gameId = hMatch.Groups[1].Value;
                            string createdAt = hMatch.Groups[2].Value;
                            string gMap = hMatch.Groups[3].Value;
                            string gType = hMatch.Groups[4].Value;
                            int duration = 0; int.TryParse(hMatch.Groups[5].Value, out duration);

                            var pMatch = Regex.Match(g, @"Participant\d*\(Summoner\d*\([^)]*\),\s*(\d+),\s*""([^""]*)"",\s*""([^""]*)"",\s*""([^""]*)"",\s*\[([^\]]*)\],\s*\[([^\]]*)\]");
                            if (pMatch.Success)
                            {
                                string mChampId = pMatch.Groups[1].Value;
                                string mChampName = pMatch.Groups[2].Value;
                                string mTeam = pMatch.Groups[3].Value;
                                string mPos = pMatch.Groups[4].Value;
                                string itemIdsStr = pMatch.Groups[5].Value;
                                string itemNamesStr = pMatch.Groups[6].Value;

                                var runeMatch = Regex.Match(g, @"Rune\d*\((\d+),\s*(\d+),\s*(\d+)\)");
                                var runesArr = new List<int>();
                                if (runeMatch.Success)
                                {
                                    int r1, r2, r3;
                                    if (int.TryParse(runeMatch.Groups[1].Value, out r1)) runesArr.Add(r1);
                                    if (int.TryParse(runeMatch.Groups[2].Value, out r2)) runesArr.Add(r2);
                                    if (int.TryParse(runeMatch.Groups[3].Value, out r3)) runesArr.Add(r3);
                                }

                                var spellsMatch = Regex.Match(g, @"Rune\d*\([^)]*\),\s*\[([^\]]*)\]");
                                var spellsArr = new List<int>();
                                if (spellsMatch.Success)
                                {
                                    foreach (var rawSp in spellsMatch.Groups[1].Value.Split(','))
                                    {
                                        int spVal;
                                        if (int.TryParse(rawSp.Trim(), out spVal)) spellsArr.Add(spVal);
                                    }
                                }

                                var statsMatch = Regex.Match(g, @"Stats\d*\(([^\[]+)");
                                int mLevel = 1, mDmgTaken = 0, mDmgDealt = 0, critDamage = 0, timeCCing = 0, controlWards = 0, wardsPlaced = 0;
                                int mKills = 0, mDeaths = 0, mAssists = 0, multiKill = 0, killingSpree = 0, laneCs = 0, jungleCs = 0, gold = 0, heal = 0;
                                string resultStr = "UNKNOWN";
                                double opScore = 0;
                                int opScoreRank = 0;

                                if (statsMatch.Success)
                                {
                                    string[] sParts = statsMatch.Groups[1].Value.Split(',');
                                    for (int sIdx = 0; sIdx < sParts.Length; sIdx++) sParts[sIdx] = sParts[sIdx].Trim().Trim('"');

                                    if (sParts.Length > 0) int.TryParse(sParts[0], out mLevel);
                                    if (sParts.Length > 1) int.TryParse(sParts[1], out mDmgTaken);
                                    if (sParts.Length > 2) int.TryParse(sParts[2], out mDmgDealt);
                                    if (sParts.Length > 3) int.TryParse(sParts[3], out critDamage);
                                    if (sParts.Length > 4) int.TryParse(sParts[4], out timeCCing);
                                    if (sParts.Length > 5) int.TryParse(sParts[5], out controlWards);
                                    if (sParts.Length > 6) int.TryParse(sParts[6], out wardsPlaced);
                                    if (sParts.Length > 7) int.TryParse(sParts[7], out mKills);
                                    if (sParts.Length > 8) int.TryParse(sParts[8], out mDeaths);
                                    if (sParts.Length > 9) int.TryParse(sParts[9], out mAssists);
                                    if (sParts.Length > 10) int.TryParse(sParts[10], out multiKill);
                                    if (sParts.Length > 11) int.TryParse(sParts[11], out killingSpree);
                                    if (sParts.Length > 12) int.TryParse(sParts[12], out laneCs);
                                    if (sParts.Length > 15) int.TryParse(sParts[15], out jungleCs);
                                    if (sParts.Length > 16) int.TryParse(sParts[16], out gold);
                                    if (sParts.Length > 17) int.TryParse(sParts[17], out heal);
                                    if (sParts.Length > 18) resultStr = sParts[18];
                                    if (sParts.Length > 19) double.TryParse(sParts[19], System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out opScore);
                                    if (sParts.Length > 20) int.TryParse(sParts[20], out opScoreRank);
                                }

                                var itemsArr = new List<int>();
                                foreach (var rawId in itemIdsStr.Split(','))
                                {
                                    int itemIdVal;
                                    if (int.TryParse(rawId.Trim(), out itemIdVal)) itemsArr.Add(itemIdVal);
                                }

                                var itemNamesArr = new List<string>();
                                foreach (var rawName in itemNamesStr.Split(','))
                                {
                                    string trimmed = rawName.Trim().Trim('"');
                                    if (!string.IsNullOrEmpty(trimmed)) itemNamesArr.Add(trimmed);
                                }

                                var trinketMatch = Regex.Match(g, @"\),\s*(\d+)\s*\)\s*\]");
                                if (trinketMatch.Success)
                                {
                                    int trinketId;
                                    if (int.TryParse(trinketMatch.Groups[1].Value, out trinketId) && trinketId > 0 && itemsArr.Count <= 6)
                                    {
                                        itemsArr.Add(trinketId);
                                        itemNamesArr.Add("Trinket #" + trinketId);
                                    }
                                }

                                double mKda = mDeaths > 0 ? Math.Round((double)(mKills + mAssists) / mDeaths, 2) : Math.Round((double)(mKills + mAssists), 2);
                                int totalCs = laneCs + jungleCs;
                                double csPerMin = duration > 0 ? Math.Round((double)totalCs / (duration / 60.0), 1) : 0;

                                string multiKillStr = multiKill >= 5 ? "Penta Kill" :
                                                      multiKill == 4 ? "Quadra Kill" :
                                                      multiKill == 3 ? "Triple Kill" :
                                                      multiKill == 2 ? "Double Kill" : "";

                                // Format duration as mm:ss
                                string durationStr = string.Format("{0}:{1:D2}", duration / 60, duration % 60);

                                // Compute timeAgo from createdAt ISO string
                                string timeAgoStr = "";
                                DateTime parsedDt;
                                if (DateTime.TryParse(createdAt, null, System.Globalization.DateTimeStyles.RoundtripKind, out parsedDt))
                                {
                                    TimeSpan ago = DateTime.UtcNow - parsedDt.ToUniversalTime();
                                    if (ago.TotalMinutes < 60)
                                        timeAgoStr = string.Format("{0}m ago", (int)ago.TotalMinutes);
                                    else if (ago.TotalHours < 24)
                                        timeAgoStr = string.Format("{0}h ago", (int)ago.TotalHours);
                                    else
                                        timeAgoStr = string.Format("{0}d ago", (int)ago.TotalDays);
                                }

                                // Format queue label
                                string queueLabel = gType == "SOLORANKED" ? "Ranked Solo" :
                                                    gType == "FLEXRANKED" ? "Ranked Flex" :
                                                    gType == "ARAM" ? "ARAM" :
                                                    gType == "NORMAL" ? "Normal" : gType;

                                var matchObj = new Dictionary<string, object>
                                {
                                    { "gameId", gameId },
                                    { "createdAt", createdAt },
                                    { "queue", queueLabel },
                                    { "duration", durationStr },
                                    { "durationSec", duration },
                                    { "timeAgo", timeAgoStr },
                                    { "championId", mChampId },
                                    { "championName", mChampName },
                                    { "championLevel", mLevel },
                                    { "team", mTeam },
                                    { "position", mPos },
                                    { "kills", mKills },
                                    { "deaths", mDeaths },
                                    { "assists", mAssists },
                                    { "kda", mKda },
                                    { "cs", totalCs },
                                    { "laneCs", laneCs },
                                    { "jungleCs", jungleCs },
                                    { "csPerMin", csPerMin },
                                    { "gold", gold },
                                    { "damageDealt", mDmgDealt },
                                    { "damageTaken", mDmgTaken },
                                    { "heal", heal },
                                    { "wardsPlaced", wardsPlaced },
                                    { "controlWards", controlWards },
                                    { "ccDuration", timeCCing },
                                    { "multiKill", multiKillStr },
                                    { "killingSpree", killingSpree },
                                    { "critDamage", critDamage },
                                    { "opScore", opScore },
                                    { "opScoreRank", opScoreRank },
                                    { "runes", runesArr },
                                    { "spells", spellsArr },
                                    { "win", resultStr == "WIN" },
                                    { "items", itemsArr },
                                    { "itemNames", itemNamesArr }
                                };
                                matchesList.Add(matchObj);
                                mCount++;
                            }
                        }
                    }
                }
                catch { }

                result["matches"] = matchesList;

                return serializer.Serialize(result);
            }
            catch (Exception ex)
            {
                return serializer.Serialize(new Dictionary<string, object> {
                    { "profileType", "opgg" },
                    { "error", "Network or OP.GG API error: " + ex.Message }
                });
            }
        }

        public static string FetchGameDetailJson(string paramStr)
        {
            var serializer = new JavaScriptSerializer();
            try
            {
                string[] parts = paramStr.Split('|');
                if (parts.Length < 5)
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "gameDetailType", "opgg" },
                        { "error", "Invalid arguments for game detail" }
                    });
                }
                string gameId = parts[0].Trim();
                string createdAt = parts[1].Trim();
                string gameName = parts[2].Trim();
                string tagLine = parts[3].Trim();
                string region = parts[4].Trim().ToLowerInvariant();

                string safeGameId = Regex.Replace(gameId, @"[^a-zA-Z0-9_\-]", "_");
                string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                string cacheDir = Path.Combine(localAppData, "LeagueOfCustoms", "cache", "scoreboards");
                string cacheFile = Path.Combine(cacheDir, safeGameId + ".json");

                try
                {
                    if (File.Exists(cacheFile))
                    {
                        string cachedJson = File.ReadAllText(cacheFile, Encoding.UTF8);
                        if (!string.IsNullOrEmpty(cachedJson) && cachedJson.Contains("\"gameDetailType\""))
                        {
                            return cachedJson;
                        }
                    }
                }
                catch { }

                var args = new Dictionary<string, object>
                {
                    { "region", region },
                    { "game_id", gameId },
                    { "created_at", createdAt },
                    { "game_name", gameName },
                    { "tag_line", tagLine }
                };
                string responseText = PostOpggJsonRpc("lol_get_summoner_game_detail", args, 15000);

                string dslText = null;
                try
                {
                    var resp = serializer.Deserialize<Dictionary<string, object>>(responseText);
                    var resultObj = resp != null && resp.ContainsKey("result") ? resp["result"] as Dictionary<string, object> : null;
                    var content = resultObj != null && resultObj.ContainsKey("content") ? resultObj["content"] as System.Collections.IEnumerable : null;
                    if (content != null)
                        foreach (var itm in content)
                        {
                            var d = itm as Dictionary<string, object>;
                            if (d != null && d.ContainsKey("text")) { dslText = d["text"] as string; break; }
                        }
                }
                catch { }
                if (string.IsNullOrEmpty(dslText))
                {
                    Match tm = Regex.Match(responseText, "\"text\"\\s*:\\s*\"(.*?)(?<!\\\\)\"", RegexOptions.Singleline);
                    if (tm.Success) dslText = Regex.Unescape(tm.Groups[1].Value);
                    else dslText = responseText;
                }

                var teams = new List<Dictionary<string, object>>();
                string[] teamBlocks = Regex.Split(dslText, @"Team\d*\(""(BLUE|RED)"",\s*GameStat\d*\(([^)]+)\)");
                for (int i = 1; i < teamBlocks.Length; i += 3)
                {
                    string teamKey = teamBlocks[i];
                    string gameStatStr = teamBlocks[i + 1];
                    string body = teamBlocks[i + 2];

                    string[] gsParts = gameStatStr.Split(',');
                    for (int gIdx = 0; gIdx < gsParts.Length; gIdx++) gsParts[gIdx] = gsParts[gIdx].Trim().Trim('"');

                    bool isWin = gsParts.Length > 0 && gsParts[0] == "true";
                    int teamKills = 0; if (gsParts.Length > 1) int.TryParse(gsParts[1], out teamKills);
                    int teamDragons = 0; if (gsParts.Length > 5) int.TryParse(gsParts[5], out teamDragons);
                    int teamBarons = 0; if (gsParts.Length > 6) int.TryParse(gsParts[6], out teamBarons);
                    int teamTowers = 0; if (gsParts.Length > 7) int.TryParse(gsParts[7], out teamTowers);
                    int teamGold = 0; if (gsParts.Length > 10) int.TryParse(gsParts[10], out teamGold);

                    string[] pBlocks = Regex.Split(body, @"Participant\d*\(");
                    var participants = new List<Dictionary<string, object>>();
                    for (int j = 1; j < pBlocks.Length; j++)
                    {
                        string pb = pBlocks[j];
                        var sumMatch = Regex.Match(pb, @"Summoner\d*\([^,]+,\s*""([^""]*)"",\s*""([^""]*)""");
                        var champMatch = Regex.Match(pb, @"(\d+),\s*""([^""]*)"",\s*""([^""]*)"",\s*""([^""]*)"",\s*\[([^\]]*)\],\s*\[([^\]]*)\]");
                        var runeMatch = Regex.Match(pb, @"Rune\d*\((\d+),\s*(\d+),\s*(\d+)\)");
                        var spellsMatch = Regex.Match(pb, @"Rune\d*\([^)]*\),\s*\[([^\]]*)\]");
                        var statsMatch = Regex.Match(pb, @"Stats\d*\(([^\[]+)");

                        if (champMatch.Success && statsMatch.Success)
                        {
                            string pGameName = sumMatch.Success ? sumMatch.Groups[1].Value : "Unknown";
                            string pTagLine = sumMatch.Success ? sumMatch.Groups[2].Value : "";
                            string pChampId = champMatch.Groups[1].Value;
                            string pChampName = champMatch.Groups[2].Value;
                            string pTeam = champMatch.Groups[3].Value;
                            string pPos = champMatch.Groups[4].Value;
                            string itemIdsStr = champMatch.Groups[5].Value;
                            string itemNamesStr = champMatch.Groups[6].Value;

                            var itemsArr = new List<int>();
                            foreach (var rawId in itemIdsStr.Split(',')) { int v; if (int.TryParse(rawId.Trim(), out v)) itemsArr.Add(v); }
                            var itemNamesArr = new List<string>();
                            foreach (var rawN in itemNamesStr.Split(',')) { string t = rawN.Trim().Trim('"'); if (!string.IsNullOrEmpty(t)) itemNamesArr.Add(t); }

                            var pTrinketMatch = Regex.Match(pb, @"\),\s*(\d+)\s*\)");
                            if (pTrinketMatch.Success)
                            {
                                int trinketId;
                                if (int.TryParse(pTrinketMatch.Groups[1].Value, out trinketId) && trinketId > 0 && itemsArr.Count <= 6)
                                {
                                    itemsArr.Add(trinketId);
                                    itemNamesArr.Add("Trinket #" + trinketId);
                                }
                            }

                            var spellsArr = new List<int>();
                            if (spellsMatch.Success) foreach (var rawSp in spellsMatch.Groups[1].Value.Split(',')) { int spVal; if (int.TryParse(rawSp.Trim(), out spVal)) spellsArr.Add(spVal); }

                            string[] sParts = statsMatch.Groups[1].Value.Split(',');
                            for (int sIdx = 0; sIdx < sParts.Length; sIdx++) sParts[sIdx] = sParts[sIdx].Trim().Trim('"');
                            int pLevel = 1, pDmgTaken = 0, pDmgDealt = 0, pControlWards = 0, pWards = 0;
                            int pKills = 0, pDeaths = 0, pAssists = 0, pMultiKill = 0, pKillingSpree = 0;
                            int pLaneCs = 0, pJungleCs = 0, pGold = 0, pHeal = 0;
                            string pResult = "UNKNOWN"; double pOpScore = 0; int pOpScoreRank = 0;

                            if (sParts.Length > 0) int.TryParse(sParts[0], out pLevel);
                            if (sParts.Length > 1) int.TryParse(sParts[1], out pDmgTaken);
                            if (sParts.Length > 2) int.TryParse(sParts[2], out pDmgDealt);
                            if (sParts.Length > 5) int.TryParse(sParts[5], out pControlWards);
                            if (sParts.Length > 6) int.TryParse(sParts[6], out pWards);
                            if (sParts.Length > 7) int.TryParse(sParts[7], out pKills);
                            if (sParts.Length > 8) int.TryParse(sParts[8], out pDeaths);
                            if (sParts.Length > 9) int.TryParse(sParts[9], out pAssists);
                            if (sParts.Length > 10) int.TryParse(sParts[10], out pMultiKill);
                            if (sParts.Length > 11) int.TryParse(sParts[11], out pKillingSpree);
                            if (sParts.Length > 12) int.TryParse(sParts[12], out pLaneCs);
                            if (sParts.Length > 15) int.TryParse(sParts[15], out pJungleCs);
                            if (sParts.Length > 16) int.TryParse(sParts[16], out pGold);
                            if (sParts.Length > 17) int.TryParse(sParts[17], out pHeal);
                            if (sParts.Length > 18) pResult = sParts[18];
                            if (sParts.Length > 19) double.TryParse(sParts[19], System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out pOpScore);
                            if (sParts.Length > 20) int.TryParse(sParts[20], out pOpScoreRank);

                            double pKda = pDeaths > 0 ? Math.Round((double)(pKills + pAssists) / pDeaths, 2) : Math.Round((double)(pKills + pAssists), 2);

                            participants.Add(new Dictionary<string, object>
                            {
                                { "gameName", pGameName },
                                { "tagLine", pTagLine },
                                { "championId", pChampId },
                                { "championName", pChampName },
                                { "team", pTeam },
                                { "position", pPos },
                                { "level", pLevel },
                                { "kills", pKills },
                                { "deaths", pDeaths },
                                { "assists", pAssists },
                                { "kda", pKda },
                                { "damageDealt", pDmgDealt },
                                { "damageTaken", pDmgTaken },
                                { "heal", pHeal },
                                { "cs", pLaneCs + pJungleCs },
                                { "gold", pGold },
                                { "items", itemsArr },
                                { "itemNames", itemNamesArr },
                                { "spells", spellsArr },
                                { "opScore", pOpScore },
                                { "opScoreRank", pOpScoreRank },
                                { "win", pResult == "WIN" }
                            });
                        }
                    }

                    teams.Add(new Dictionary<string, object>
                    {
                        { "key", teamKey },
                        { "isWin", isWin },
                        { "teamKills", teamKills },
                        { "towerKills", teamTowers },
                        { "dragonKills", teamDragons },
                        { "baronKills", teamBarons },
                        { "gold", teamGold },
                        { "participants", participants }
                    });
                }

                string resultJson = serializer.Serialize(new Dictionary<string, object>
                {
                    { "gameDetailType", "opgg" },
                    { "gameId", gameId },
                    { "profileGameName", gameName },
                    { "profileTagLine", tagLine },
                    { "teams", teams }
                });

                try
                {
                    if (!string.IsNullOrEmpty(cacheDir) && !Directory.Exists(cacheDir))
                    {
                        Directory.CreateDirectory(cacheDir);
                    }
                    if (!string.IsNullOrEmpty(cacheFile))
                    {
                        File.WriteAllText(cacheFile, resultJson, Encoding.UTF8);
                    }
                }
                catch { }

                return resultJson;
            }
            catch (Exception ex)
            {
                return serializer.Serialize(new Dictionary<string, object> {
                    { "gameDetailType", "opgg" },
                    { "error", "Game detail error: " + ex.Message }
                });
            }
        }

        public static string FetchMoreMatchesJson(string paramStr)
        {
            var serializer = new JavaScriptSerializer();
            try
            {
                string[] parts = paramStr.Split('|');
                if (parts.Length < 4)
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "moreMatchesType", "opgg" },
                        { "error", "Invalid arguments" }
                    });
                }
                string gameName = parts[0].Trim();
                string tagLine = parts[1].Trim().TrimStart('#');
                string region = parts[2].Trim().ToLowerInvariant();
                string endedAt = parts[3].Trim();

                var matchesArgs = new Dictionary<string, object>
                {
                    { "game_name", gameName },
                    { "tag_line", tagLine },
                    { "region", region },
                    { "limit", 20 }
                };
                if (!string.IsNullOrEmpty(endedAt))
                {
                    matchesArgs["ended_at"] = endedAt;
                }

                string mRespText = PostOpggJsonRpc("lol_list_summoner_matches", matchesArgs, 15000);

                string unescapedMatches = null;
                try
                {
                    var mJsonObj = serializer.Deserialize<Dictionary<string, object>>(mRespText);
                    if (mJsonObj != null && mJsonObj.ContainsKey("result"))
                    {
                        var mResultDict = mJsonObj["result"] as Dictionary<string, object>;
                        if (mResultDict != null && mResultDict.ContainsKey("content"))
                        {
                            var cList = mResultDict["content"] as System.Collections.IEnumerable;
                            if (cList != null)
                                foreach (var itm in cList)
                                {
                                    var dict = itm as Dictionary<string, object>;
                                    if (dict != null && dict.ContainsKey("text")) { unescapedMatches = dict["text"] as string; break; }
                                }
                        }
                    }
                }
                catch { }
                if (string.IsNullOrEmpty(unescapedMatches))
                {
                    Match mTextMatch = Regex.Match(mRespText, "\"text\"\\s*:\\s*\"(.*?)(?<!\\\\)\"", RegexOptions.Singleline);
                    if (mTextMatch.Success) unescapedMatches = Regex.Unescape(mTextMatch.Groups[1].Value);
                    else unescapedMatches = mRespText;
                }

                var matchesList = new List<Dictionary<string, object>>();
                string[] gameBlocks = unescapedMatches.Split(new string[] { "GameHistory(" }, StringSplitOptions.RemoveEmptyEntries);
                int mCount = 0;
                for (int i = 1; i < gameBlocks.Length && mCount < 20; i++)
                {
                    string g = gameBlocks[i];
                    var hMatch = Regex.Match(g, @"^""([^""]*)"",\s*""([^""]*)"",\s*""([^""]*)"",\s*""([^""]*)"",\s*(\d+)");
                    if (!hMatch.Success) continue;
                    string mGameId = hMatch.Groups[1].Value;
                    string mCreatedAt = hMatch.Groups[2].Value;
                    string gMap = hMatch.Groups[3].Value;
                    string gType = hMatch.Groups[4].Value;
                    int duration = 0; int.TryParse(hMatch.Groups[5].Value, out duration);

                    var pMatch = Regex.Match(g, @"Participant\d*\(Summoner\d*\([^)]*\),\s*(\d+),\s*""([^""]*)"",\s*""([^""]*)"",\s*""([^""]*)"",\s*\[([^\]]*)\],\s*\[([^\]]*)\]");
                    if (!pMatch.Success) continue;

                    string mChampId = pMatch.Groups[1].Value;
                    string mChampName = pMatch.Groups[2].Value;
                    string mTeam = pMatch.Groups[3].Value;
                    string mPos = pMatch.Groups[4].Value;
                    string itemIdsStr = pMatch.Groups[5].Value;
                    string itemNamesStr = pMatch.Groups[6].Value;

                    var runeMatch = Regex.Match(g, @"Rune\d*\((\d+),\s*(\d+),\s*(\d+)\)");
                    var runesArr = new List<int>();
                    if (runeMatch.Success) { int r1,r2,r3; if(int.TryParse(runeMatch.Groups[1].Value,out r1))runesArr.Add(r1); if(int.TryParse(runeMatch.Groups[2].Value,out r2))runesArr.Add(r2); if(int.TryParse(runeMatch.Groups[3].Value,out r3))runesArr.Add(r3); }

                    var spellsMatch = Regex.Match(g, @"Rune\d*\([^)]*\),\s*\[([^\]]*)\]");
                    var spellsArr = new List<int>();
                    if (spellsMatch.Success) foreach (var rawSp in spellsMatch.Groups[1].Value.Split(',')) { int spVal; if (int.TryParse(rawSp.Trim(), out spVal)) spellsArr.Add(spVal); }

                    var statsMatch = Regex.Match(g, @"Stats\d*\(([^\[]+)");
                    int mLevel=1,mDmgTaken=0,mDmgDealt=0,critDamage=0,timeCCing=0,controlWards=0,wardsPlaced=0;
                    int mKills=0,mDeaths=0,mAssists=0,multiKill=0,killingSpree=0,laneCs=0,jungleCs=0,gold=0,heal=0;
                    string resultStr="UNKNOWN"; double opScore=0; int opScoreRank=0;
                    if (statsMatch.Success)
                    {
                        string[] sParts = statsMatch.Groups[1].Value.Split(',');
                        for (int sIdx=0;sIdx<sParts.Length;sIdx++) sParts[sIdx]=sParts[sIdx].Trim().Trim('"');
                        if(sParts.Length>0)int.TryParse(sParts[0],out mLevel);
                        if(sParts.Length>1)int.TryParse(sParts[1],out mDmgTaken);
                        if(sParts.Length>2)int.TryParse(sParts[2],out mDmgDealt);
                        if(sParts.Length>3)int.TryParse(sParts[3],out critDamage);
                        if(sParts.Length>4)int.TryParse(sParts[4],out timeCCing);
                        if(sParts.Length>5)int.TryParse(sParts[5],out controlWards);
                        if(sParts.Length>6)int.TryParse(sParts[6],out wardsPlaced);
                        if(sParts.Length>7)int.TryParse(sParts[7],out mKills);
                        if(sParts.Length>8)int.TryParse(sParts[8],out mDeaths);
                        if(sParts.Length>9)int.TryParse(sParts[9],out mAssists);
                        if(sParts.Length>10)int.TryParse(sParts[10],out multiKill);
                        if(sParts.Length>11)int.TryParse(sParts[11],out killingSpree);
                        if(sParts.Length>12)int.TryParse(sParts[12],out laneCs);
                        if(sParts.Length>15)int.TryParse(sParts[15],out jungleCs);
                        if(sParts.Length>16)int.TryParse(sParts[16],out gold);
                        if(sParts.Length>17)int.TryParse(sParts[17],out heal);
                        if(sParts.Length>18)resultStr=sParts[18];
                        if(sParts.Length>19)double.TryParse(sParts[19],System.Globalization.NumberStyles.Any,System.Globalization.CultureInfo.InvariantCulture,out opScore);
                        if(sParts.Length>20)int.TryParse(sParts[20],out opScoreRank);
                    }

                    var itemsArr = new List<int>();
                    foreach (var rawId in itemIdsStr.Split(',')) { int v; if(int.TryParse(rawId.Trim(),out v)) itemsArr.Add(v); }
                    var itemNamesArr = new List<string>();
                    foreach (var rawName in itemNamesStr.Split(',')) { string t=rawName.Trim().Trim('"'); if(!string.IsNullOrEmpty(t)) itemNamesArr.Add(t); }

                    var trinketMatch = Regex.Match(g, @"\),\s*(\d+)\s*\)\s*\]");
                    if (trinketMatch.Success)
                    {
                        int trinketId;
                        if (int.TryParse(trinketMatch.Groups[1].Value, out trinketId) && trinketId > 0 && itemsArr.Count <= 6)
                        {
                            itemsArr.Add(trinketId);
                            itemNamesArr.Add("Trinket #" + trinketId);
                        }
                    }

                    double mKda = mDeaths>0 ? Math.Round((double)(mKills+mAssists)/mDeaths,2) : Math.Round((double)(mKills+mAssists),2);
                    int totalCs = laneCs+jungleCs;
                    double csPerMin = duration>0 ? Math.Round((double)totalCs/(duration/60.0),1) : 0;
                    string multiKillStr = multiKill>=5?"Penta Kill":multiKill==4?"Quadra Kill":multiKill==3?"Triple Kill":multiKill==2?"Double Kill":"";
                    string durationStr = string.Format("{0}:{1:D2}",duration/60,duration%60);
                    string timeAgoStr="";
                    DateTime parsedDt;
                    if(DateTime.TryParse(mCreatedAt,null,System.Globalization.DateTimeStyles.RoundtripKind,out parsedDt))
                    {
                        TimeSpan ago=DateTime.UtcNow-parsedDt.ToUniversalTime();
                        if(ago.TotalMinutes<60) timeAgoStr=string.Format("{0}m ago",(int)ago.TotalMinutes);
                        else if(ago.TotalHours<24) timeAgoStr=string.Format("{0}h ago",(int)ago.TotalHours);
                        else timeAgoStr=string.Format("{0}d ago",(int)ago.TotalDays);
                    }
                    string queueLabel=gType=="SOLORANKED"?"Ranked Solo":gType=="FLEXRANKED"?"Ranked Flex":gType=="ARAM"?"ARAM":gType=="NORMAL"?"Normal":gType;

                    matchesList.Add(new Dictionary<string, object>
                    {
                        {"gameId",mGameId},{"createdAt",mCreatedAt},{"queue",queueLabel},
                        {"duration",durationStr},{"durationSec",duration},{"timeAgo",timeAgoStr},
                        {"championId",mChampId},{"championName",mChampName},{"championLevel",mLevel},{"team",mTeam},{"position",mPos},
                        {"kills",mKills},{"deaths",mDeaths},{"assists",mAssists},{"kda",mKda},
                        {"cs",totalCs},{"laneCs",laneCs},{"jungleCs",jungleCs},{"csPerMin",csPerMin},
                        {"gold",gold},{"damageDealt",mDmgDealt},{"damageTaken",mDmgTaken},{"heal",heal},
                        {"wardsPlaced",wardsPlaced},{"controlWards",controlWards},{"ccDuration",timeCCing},
                        {"multiKill",multiKillStr},{"killingSpree",killingSpree},{"critDamage",critDamage},
                        {"opScore",opScore},{"opScoreRank",opScoreRank},{"runes",runesArr},
                        {"spells",spellsArr},{"win",resultStr=="WIN"},{"items",itemsArr},{"itemNames",itemNamesArr}
                    });
                    mCount++;
                }

                return serializer.Serialize(new Dictionary<string, object>
                {
                    { "moreMatchesType", "opgg" },
                    { "matches", matchesList }
                });
            }
            catch (Exception ex)
            {
                return serializer.Serialize(new Dictionary<string, object> {
                    { "moreMatchesType", "opgg" },
                    { "error", "More matches error: " + ex.Message }
                });
            }
        }

        public static string FetchMasteryJson(string paramStr)
        {
            var serializer = new JavaScriptSerializer();
            try
            {
                string[] parts = paramStr.Split('|');
                if (parts.Length < 3)
                {
                    return serializer.Serialize(new Dictionary<string, object> {
                        { "masteryType", "championmastery" },
                        { "error", "Invalid arguments for mastery search" }
                    });
                }

                string gameName = parts[0].Trim();
                string tagLine = parts[1].Trim();
                string region = parts[2].Trim().ToUpperInvariant();

                string riotIdEscaped = Uri.EscapeDataString(gameName + "#" + tagLine);
                string url = "https://championmastery.gg/player?riotId=" + riotIdEscaped + "&region=" + region;

                HttpWebRequest request = (HttpWebRequest)WebRequest.Create(url);
                request.Method = "GET";
                request.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
                request.Timeout = 12000;
                request.Proxy = null;
                request.ServicePoint.Expect100Continue = false;

                string html = "";
                using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
                using (Stream stream = response.GetResponseStream())
                using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
                {
                    html = reader.ReadToEnd();
                }

                var regex = new Regex(@"<a class=""internalLink"" href=""/champion\?champion=(\d+)"">([^<]+)</a></td><td>(\d+)</td><td[^>]*data-value=""(\d+)""", RegexOptions.IgnoreCase);
                var matches = regex.Matches(html);

                var champList = new List<Dictionary<string, object>>();
                int limit = 15;
                int count = 0;
                foreach (Match m in matches)
                {
                    if (count >= limit) break;
                    string cId = m.Groups[1].Value;
                    string cName = m.Groups[2].Value;
                    int cLevel = 0; int.TryParse(m.Groups[3].Value, out cLevel);
                    long cPoints = 0; long.TryParse(m.Groups[4].Value, out cPoints);

                    champList.Add(new Dictionary<string, object>
                    {
                        { "id", cId },
                        { "name", cName },
                        { "level", cLevel },
                        { "points", cPoints }
                    });
                    count++;
                }

                var result = new Dictionary<string, object>
                {
                    { "masteryType", "championmastery" },
                    { "gameName", gameName },
                    { "tagLine", tagLine },
                    { "region", region },
                    { "champions", champList }
                };

                return serializer.Serialize(result);
            }
            catch (Exception ex)
            {
                return serializer.Serialize(new Dictionary<string, object> {
                    { "masteryType", "championmastery" },
                    { "error", "Could not fetch mastery data: " + ex.Message }
                });
            }
        }

        private static string VerifyDownloadedInstaller(string path, long expectedSize, string digest)
        {
            try
            {
                FileInfo fi = new FileInfo(path);
                if (!fi.Exists) return "Update file is missing after download.";
                if (expectedSize > 0 && fi.Length != expectedSize) return "Update download is incomplete (size mismatch). Please try again.";
                if (!string.IsNullOrEmpty(digest) && digest.StartsWith("sha256:", StringComparison.OrdinalIgnoreCase))
                {
                    string expected = digest.Substring(7).Trim().ToLowerInvariant();
                    string actual;
                    using (var sha = System.Security.Cryptography.SHA256.Create())
                    using (var fs = File.OpenRead(path))
                    {
                        actual = BitConverter.ToString(sha.ComputeHash(fs)).Replace("-", "").ToLowerInvariant();
                    }
                    if (actual != expected) return "Update file failed its integrity check (SHA-256 mismatch) and was deleted.";
                }
                return null;
            }
            catch (Exception ex)
            {
                return "Could not verify update file: " + ex.Message;
            }
        }

        private static bool IsNewerVersion(string latestTag, string currentVersion)
        {
            if (string.IsNullOrEmpty(latestTag)) return false;
            string cleanLatest = latestTag.TrimStart('v', 'V').Trim();
            string cleanCurrent = currentVersion.TrimStart('v', 'V').Trim();

            string[] latestParts = cleanLatest.Split('.');
            string[] currentParts = cleanCurrent.Split('.');

            int maxLen = Math.Max(latestParts.Length, currentParts.Length);
            for (int i = 0; i < maxLen; i++)
            {
                int lVal = 0, cVal = 0;
                if (i < latestParts.Length) int.TryParse(latestParts[i], out lVal);
                if (i < currentParts.Length) int.TryParse(currentParts[i], out cVal);

                if (lVal > cVal) return true;
                if (lVal < cVal) return false;
            }
            return false;
        }

        public static string FetchPatchNotesListJson(bool force = false)
        {
            var serializer = new JavaScriptSerializer();
            serializer.MaxJsonLength = 20971520;
            string cacheDir = GetPatchesCacheDir();
            string cacheFile = Path.Combine(cacheDir, "patch_list.json");

            // Instant cache return if file is younger than 4 hours and not forced
            if (!force && File.Exists(cacheFile))
            {
                try
                {
                    var fileInfo = new FileInfo(cacheFile);
                    if (fileInfo.Length > 0 && (DateTime.UtcNow - fileInfo.LastWriteTimeUtc).TotalHours < 4)
                    {
                        return File.ReadAllText(cacheFile, Encoding.UTF8);
                    }
                }
                catch { }
            }

            try
            {
                HttpWebRequest request = (HttpWebRequest)WebRequest.Create("https://www.leagueoflegends.com/en-us/news/game-updates/");
                request.Method = "GET";
                request.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
                request.Timeout = 8000;
                request.Proxy = null;
                request.ServicePoint.Expect100Continue = false;

                string html = null;
                using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
                using (Stream stream = response.GetResponseStream())
                using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
                {
                    html = reader.ReadToEnd();
                }

                if (!string.IsNullOrEmpty(html))
                {
                    Match nextDataMatch = Regex.Match(html, @"<script id=""__NEXT_DATA__""[^>]*>(.*?)</script>", RegexOptions.Singleline);
                    if (nextDataMatch.Success)
                    {
                        var nextJson = serializer.Deserialize<Dictionary<string, object>>(nextDataMatch.Groups[1].Value);
                        if (nextJson != null && nextJson.ContainsKey("props"))
                        {
                            var props = nextJson["props"] as Dictionary<string, object>;
                            var pageProps = props != null && props.ContainsKey("pageProps") ? props["pageProps"] as Dictionary<string, object> : null;
                            var page = pageProps != null && pageProps.ContainsKey("page") ? pageProps["page"] as Dictionary<string, object> : null;
                            var blades = page != null && page.ContainsKey("blades") ? page["blades"] as System.Collections.ArrayList : null;

                            if (blades != null)
                            {
                                var patchList = new List<Dictionary<string, object>>();
                                foreach (var bObj in blades)
                                {
                                    var blade = bObj as Dictionary<string, object>;
                                    if (blade != null && blade.ContainsKey("items") && blade["items"] is System.Collections.ArrayList)
                                    {
                                        var items = blade["items"] as System.Collections.ArrayList;
                                        foreach (var itm in items)
                                        {
                                            var item = itm as Dictionary<string, object>;
                                            if (item == null) continue;
                                            string title = item.ContainsKey("title") && item["title"] != null ? item["title"].ToString() : "";
                                            string titleLower = title.ToLowerInvariant();
                                            if (titleLower.Contains("patch") && titleLower.Contains("notes") && !titleLower.Contains("tft"))
                                            {
                                                string date = item.ContainsKey("publishedAt") && item["publishedAt"] != null ? item["publishedAt"].ToString() : "";
                                                string descText = "";
                                                if (item.ContainsKey("description") && item["description"] != null)
                                                {
                                                    if (item["description"] is string) descText = item["description"].ToString();
                                                    else if (item["description"] is Dictionary<string, object>)
                                                    {
                                                        var dDict = item["description"] as Dictionary<string, object>;
                                                        if (dDict.ContainsKey("body")) descText = dDict["body"].ToString();
                                                        else if (dDict.ContainsKey("text")) descText = dDict["text"].ToString();
                                                    }
                                                }

                                                string imgUrl = "";
                                                if (item.ContainsKey("media") && item["media"] is Dictionary<string, object>)
                                                {
                                                    var m = item["media"] as Dictionary<string, object>;
                                                    if (m.ContainsKey("url") && m["url"] != null) imgUrl = m["url"].ToString();
                                                }
                                                if (string.IsNullOrEmpty(imgUrl) && item.ContainsKey("imageMedia") && item["imageMedia"] is Dictionary<string, object>)
                                                {
                                                    var m = item["imageMedia"] as Dictionary<string, object>;
                                                    if (m.ContainsKey("url") && m["url"] != null) imgUrl = m["url"].ToString();
                                                }

                                                if (!string.IsNullOrEmpty(imgUrl) && imgUrl.Contains("cmsassets.rgpub.io/sanity/images/"))
                                                {
                                                    string cleanImg = imgUrl.Split('?')[0];
                                                    imgUrl = cleanImg + "?w=120&h=86&fit=crop&fm=webp&q=70";
                                                }

                                                string articleUrl = "";
                                                if (item.ContainsKey("action") && item["action"] is Dictionary<string, object>)
                                                {
                                                    var act = item["action"] as Dictionary<string, object>;
                                                    if (act.ContainsKey("payload") && act["payload"] is Dictionary<string, object>)
                                                    {
                                                        var pld = act["payload"] as Dictionary<string, object>;
                                                        if (pld.ContainsKey("url") && pld["url"] != null) articleUrl = pld["url"].ToString();
                                                    }
                                                }

                                                string patchNum = "";
                                                Match pMatch = Regex.Match(title, @"patch\s+([0-9\.]+)", RegexOptions.IgnoreCase);
                                                if (pMatch.Success) patchNum = pMatch.Groups[1].Value;

                                                patchList.Add(new Dictionary<string, object>
                                                {
                                                    { "title", title },
                                                    { "patch", patchNum },
                                                    { "date", date },
                                                    { "desc", descText },
                                                    { "image", imgUrl },
                                                    { "url", articleUrl }
                                                });
                                            }
                                        }
                                        break;
                                    }
                                }

                                if (patchList.Count > 0)
                                {
                                    var res = new Dictionary<string, object>
                                    {
                                        { "patchNotesType", "patch-list" },
                                        { "success", true },
                                        { "patches", patchList }
                                    };
                                    string jsonOut = serializer.Serialize(res);
                                    try { File.WriteAllText(cacheFile, jsonOut, Utf8NoBom); } catch { }
                                    return jsonOut;
                                }
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                if (File.Exists(cacheFile))
                {
                    try { return File.ReadAllText(cacheFile, Encoding.UTF8); } catch { }
                }
                return serializer.Serialize(new Dictionary<string, object>
                {
                    { "patchNotesType", "patch-list" },
                    { "success", false },
                    { "error", "Failed to fetch patch list: " + ex.Message }
                });
            }

            if (File.Exists(cacheFile))
            {
                try { return File.ReadAllText(cacheFile, Encoding.UTF8); } catch { }
            }

            return serializer.Serialize(new Dictionary<string, object>
            {
                { "patchNotesType", "patch-list" },
                { "success", false },
                { "error", "No patch notes found." }
            });
        }

        public static string FetchPatchDetailJson(string articleUrl)
        {
            var serializer = new JavaScriptSerializer();
            serializer.MaxJsonLength = 20971520;
            string cacheDir = GetPatchesCacheDir();

            string safeId = Regex.Replace(articleUrl, @"[^a-zA-Z0-9_\-]", "_");
            string cacheFile = Path.Combine(cacheDir, safeId + ".json");

            if (File.Exists(cacheFile))
            {
                try { return File.ReadAllText(cacheFile, Encoding.UTF8); } catch { }
            }

            try
            {
                string fullUrl = articleUrl;
                if (!fullUrl.StartsWith("http", StringComparison.OrdinalIgnoreCase))
                {
                    fullUrl = "https://www.leagueoflegends.com" + (articleUrl.StartsWith("/") ? "" : "/") + articleUrl;
                }

                HttpWebRequest request = (HttpWebRequest)WebRequest.Create(fullUrl);
                request.Method = "GET";
                request.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
                request.Timeout = 12000;
                request.Proxy = null;
                request.ServicePoint.Expect100Continue = false;

                string html = null;
                using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
                using (Stream stream = response.GetResponseStream())
                using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
                {
                    html = reader.ReadToEnd();
                }

                if (!string.IsNullOrEmpty(html))
                {
                    Match nextDataMatch = Regex.Match(html, @"<script id=""__NEXT_DATA__""[^>]*>(.*?)</script>", RegexOptions.Singleline);
                    if (nextDataMatch.Success)
                    {
                        var nextJson = serializer.Deserialize<Dictionary<string, object>>(nextDataMatch.Groups[1].Value);
                        if (nextJson != null && nextJson.ContainsKey("props"))
                        {
                            var props = nextJson["props"] as Dictionary<string, object>;
                            var pageProps = props != null && props.ContainsKey("pageProps") ? props["pageProps"] as Dictionary<string, object> : null;
                            var page = pageProps != null && pageProps.ContainsKey("page") ? pageProps["page"] as Dictionary<string, object> : null;
                            string pageTitle = page != null && page.ContainsKey("title") && page["title"] != null ? page["title"].ToString() : "";
                            var blades = page != null && page.ContainsKey("blades") ? page["blades"] as System.Collections.ArrayList : null;

                            string bodyHtml = "";
                            string heroImg = "";
                            if (blades != null)
                            {
                                foreach (var bObj in blades)
                                {
                                    var blade = bObj as Dictionary<string, object>;
                                    if (blade == null) continue;
                                    string bType = blade.ContainsKey("type") && blade["type"] != null ? blade["type"].ToString() : "";
                                    if (bType == "patchNotesRichText" && blade.ContainsKey("richText") && blade["richText"] is Dictionary<string, object>)
                                    {
                                        var rt = blade["richText"] as Dictionary<string, object>;
                                        if (rt.ContainsKey("body") && rt["body"] != null)
                                        {
                                            bodyHtml = rt["body"].ToString();
                                        }
                                    }
                                    else if (bType == "articleMasthead" && blade.ContainsKey("media") && blade["media"] is Dictionary<string, object>)
                                    {
                                        var m = blade["media"] as Dictionary<string, object>;
                                        if (m.ContainsKey("url") && m["url"] != null) heroImg = m["url"].ToString();
                                    }
                                }
                            }

                            if (!string.IsNullOrEmpty(bodyHtml))
                            {
                                var res = new Dictionary<string, object>
                                {
                                    { "patchNotesType", "patch-detail" },
                                    { "success", true },
                                    { "url", articleUrl },
                                    { "fullUrl", fullUrl },
                                    { "title", pageTitle },
                                    { "heroImage", heroImg },
                                    { "bodyHtml", bodyHtml }
                                };
                                string jsonOut = serializer.Serialize(res);
                                try { File.WriteAllText(cacheFile, jsonOut, Encoding.UTF8); } catch { }
                                return jsonOut;
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                return serializer.Serialize(new Dictionary<string, object>
                {
                    { "patchNotesType", "patch-detail" },
                    { "success", false },
                    { "url", articleUrl },
                    { "error", "Failed to load patch detail: " + ex.Message }
                });
            }

            return serializer.Serialize(new Dictionary<string, object>
            {
                { "patchNotesType", "patch-detail" },
                { "success", false },
                { "url", articleUrl },
                { "error", "Patch notes content not found." }
            });
        }

                #region Cache & Storage Architecture (v0.7.1)

        public class CacheSettings
        {
            public bool cacheWiki = true;
            public bool cachePatches = true;
            public bool cacheProfiles = true;
            public bool cacheImages = true;
            public bool persistentOffline = true;
            public string customCacheDir = "";
        }

        private static CacheSettings _cacheSettings = new CacheSettings();
        private static bool _cacheSettingsLoaded = false;
        private static volatile bool _isDownloadingOfflineWiki = false;
        private static volatile bool _cancelOfflineWiki = false;
        private static Dictionary<int, string> _champIdToName = null;

        public static void EnsureCacheSettingsLoaded()
        {
            if (_cacheSettingsLoaded) return;
            _cacheSettingsLoaded = true;
            try
            {
                string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                string confFile = Path.Combine(localAppData, "LeagueOfCustoms", "cache_config.json");
                if (File.Exists(confFile))
                {
                    string json = File.ReadAllText(confFile, Encoding.UTF8);
                    var ser = new JavaScriptSerializer();
                    var d = ser.Deserialize<Dictionary<string, object>>(json);
                    if (d != null)
                    {
                        if (d.ContainsKey("cacheWiki")) _cacheSettings.cacheWiki = Convert.ToBoolean(d["cacheWiki"]);
                        if (d.ContainsKey("cachePatches")) _cacheSettings.cachePatches = Convert.ToBoolean(d["cachePatches"]);
                        if (d.ContainsKey("cacheProfiles")) _cacheSettings.cacheProfiles = Convert.ToBoolean(d["cacheProfiles"]);
                        if (d.ContainsKey("cacheImages")) _cacheSettings.cacheImages = Convert.ToBoolean(d["cacheImages"]);
                        if (d.ContainsKey("persistentOffline")) _cacheSettings.persistentOffline = Convert.ToBoolean(d["persistentOffline"]);
                        if (d.ContainsKey("customCacheDir") && d["customCacheDir"] != null) _cacheSettings.customCacheDir = d["customCacheDir"].ToString();
                    }
                }
            }
            catch { }
        }

        public static void SaveCacheSettings()
        {
            try
            {
                string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                string dir = Path.Combine(localAppData, "LeagueOfCustoms");
                if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
                string confFile = Path.Combine(dir, "cache_config.json");
                var ser = new JavaScriptSerializer();
                File.WriteAllText(confFile, ser.Serialize(_cacheSettings), Encoding.UTF8);
            }
            catch { }
        }

        public static string GetCacheRootDir()
        {
            EnsureCacheSettingsLoaded();
            if (!string.IsNullOrEmpty(_cacheSettings.customCacheDir))
            {
                try
                {
                    if (!Directory.Exists(_cacheSettings.customCacheDir))
                        Directory.CreateDirectory(_cacheSettings.customCacheDir);
                    return _cacheSettings.customCacheDir;
                }
                catch { }
            }

            string appDir = AppDomain.CurrentDomain.BaseDirectory;
            string defaultPath = Path.Combine(appDir, "cache");
            try
            {
                if (!Directory.Exists(defaultPath)) Directory.CreateDirectory(defaultPath);
                string testFile = Path.Combine(defaultPath, ".write_test");
                File.WriteAllText(testFile, "ok");
                File.Delete(testFile);
                return defaultPath;
            }
            catch
            {
                string fallback = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LeagueOfCustoms", "cache");
                if (!Directory.Exists(fallback)) Directory.CreateDirectory(fallback);
                return fallback;
            }
        }

        public static string GetWikiCacheDir()
        {
            string dir = Path.Combine(GetCacheRootDir(), "wiki");
            if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
            return dir;
        }

        public static string GetPatchesCacheDir()
        {
            string dir = Path.Combine(GetCacheRootDir(), "patches");
            if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
            return dir;
        }

        public static string GetProfilesCacheDir()
        {
            string dir = Path.Combine(GetCacheRootDir(), "profiles");
            if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
            return dir;
        }

        public static string GetImagesCacheDir()
        {
            string dir = Path.Combine(GetCacheRootDir(), "images");
            if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
            return dir;
        }

        private static string GetLocalImageCachePath(string uri)
        {
            string imgDir = GetImagesCacheDir();
            Uri u = new Uri(uri);
            string cleanHost = u.Host.Replace('.', '_');
            string path = u.AbsolutePath.TrimStart('/');
            string combined = Path.Combine(imgDir, cleanHost, path.Replace('/', Path.DirectorySeparatorChar));
            return combined;
        }

        private static void CacheImageLocally(string uri, string localFile)
        {
            if (File.Exists(localFile) && new FileInfo(localFile).Length > 0) return;
            try
            {
                string dir = Path.GetDirectoryName(localFile);
                if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
                using (var wc = new WebClient())
                {
                    wc.Headers.Add("User-Agent", "LeagueOfCustoms/0.7.1");
                    wc.Proxy = null;
                    string tempFile = localFile + ".tmp";
                    wc.DownloadFile(new Uri(uri), tempFile);
                    if (File.Exists(tempFile))
                    {
                        if (File.Exists(localFile)) File.Delete(localFile);
                        File.Move(tempFile, localFile);
                    }
                }
            }
            catch { }
        }

        private void OnWebResourceRequested(object sender, CoreWebView2WebResourceRequestedEventArgs e)
        {
            try
            {
                EnsureCacheSettingsLoaded();
                if (!_cacheSettings.cacheImages) return;
                string uri = e.Request.Uri;
                if (string.IsNullOrEmpty(uri)) return;

                string localFile = GetLocalImageCachePath(uri);
                if (File.Exists(localFile))
                {
                    var fi = new FileInfo(localFile);
                    if (fi.Length > 0)
                    {
                        var deferral = e.GetDeferral();
                        try
                        {
                            byte[] data = File.ReadAllBytes(localFile);
                            var ms = new MemoryStream(data);
                            string ext = Path.GetExtension(localFile).ToLowerInvariant();
                            string mime = "image/png";
                            if (ext == ".jpg" || ext == ".jpeg") mime = "image/jpeg";
                            else if (ext == ".webp") mime = "image/webp";
                            else if (ext == ".svg") mime = "image/svg+xml";
                            else if (ext == ".gif") mime = "image/gif";

                            e.Response = _webView.CoreWebView2.Environment.CreateWebResourceResponse(ms, 200, "OK", "Content-Type: " + mime + "\\r\\nAccess-Control-Allow-Origin: *\\r\\nCache-Control: public, max-age=31536000");
                        }
                        catch { }
                        finally
                        {
                            deferral.Complete();
                        }
                        return;
                    }
                }

                // If not cached, queue background download so next time it's instant & offline
                ThreadPool.QueueUserWorkItem(delegate
                {
                    try { CacheImageLocally(uri, localFile); } catch { }
                });
            }
            catch { }
        }

        private static void GetDirStats(string path, out long totalBytes, out int fileCount)
        {
            totalBytes = 0;
            fileCount = 0;
            if (!Directory.Exists(path)) return;
            try
            {
                DirectoryInfo di = new DirectoryInfo(path);
                foreach (var fi in di.GetFiles("*", SearchOption.AllDirectories))
                {
                    totalBytes += fi.Length;
                    fileCount++;
                }
            }
            catch { }
        }

        private static void PurgeDirectory(string path)
        {
            if (!Directory.Exists(path)) return;
            try
            {
                foreach (var f in Directory.GetFiles(path))
                {
                    try { File.Delete(f); } catch { }
                }
                foreach (var d in Directory.GetDirectories(path))
                {
                    try { Directory.Delete(d, true); } catch { }
                }
            }
            catch { }
        }

        private void SendWikiDownloadProgress(string statusText, int current, int total, int percent, string patch)
        {
            try
            {
                var d = new Dictionary<string, object>
                {
                    { "cacheType", "wiki-download-progress" },
                    { "status", statusText },
                    { "current", current },
                    { "total", total },
                    { "percent", percent },
                    { "patch", patch }
                };
                var ser = new JavaScriptSerializer();
                string json = ser.Serialize(d);
                PostToWeb(json);
            }
            catch { }
        }

        private void RunOfflineWikiDownloader()
        {
            if (_isDownloadingOfflineWiki) return;
            _isDownloadingOfflineWiki = true;
            _cancelOfflineWiki = false;

            ThreadPool.QueueUserWorkItem(delegate
            {
                var ser = new JavaScriptSerializer();
                ser.MaxJsonLength = 20971520;
                try
                {
                    string patchVer = "16.18.1";
                    try
                    {
                        string versionsText = DownloadHttpString("https://ddragon.leagueoflegends.com/api/versions.json", 7000);
                        if (!string.IsNullOrEmpty(versionsText) && versionsText.StartsWith("["))
                        {
                            var vArr = ser.Deserialize<object[]>(versionsText);
                            if (vArr != null && vArr.Length > 0) patchVer = vArr[0].ToString();
                        }
                    }
                    catch { }

                    SendWikiDownloadProgress("Connecting to Riot Data Dragon (Patch " + patchVer + ")...", 0, 100, 2, patchVer);
                    string wikiDir = GetWikiCacheDir();

                    // 1. Items
                    SendWikiDownloadProgress("Downloading complete items armory...", 1, 100, 5, patchVer);
                    try
                    {
                        string itemsText = DownloadHttpString("https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/data/en_US/item.json", 9000);
                        if (!string.IsNullOrEmpty(itemsText) && itemsText.StartsWith("{"))
                        {
                            File.WriteAllText(Path.Combine(wikiDir, "items_" + patchVer + ".json"), itemsText, Encoding.UTF8);
                        }
                    }
                    catch { }

                    if (_cancelOfflineWiki) { _isDownloadingOfflineWiki = false; return; }

                    // 2. Runes
                    SendWikiDownloadProgress("Downloading runes reforged specifications...", 2, 100, 8, patchVer);
                    try
                    {
                        string runesText = DownloadHttpString("https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/data/en_US/runesReforged.json", 9000);
                        if (!string.IsNullOrEmpty(runesText) && runesText.StartsWith("["))
                        {
                            File.WriteAllText(Path.Combine(wikiDir, "runes_" + patchVer + ".json"), runesText, Encoding.UTF8);
                        }
                    }
                    catch { }

                    if (_cancelOfflineWiki) { _isDownloadingOfflineWiki = false; return; }

                    // 3. Spells
                    SendWikiDownloadProgress("Downloading summoner spells...", 3, 100, 10, patchVer);
                    try
                    {
                        string spellsText = DownloadHttpString("https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/data/en_US/summoner.json", 9000);
                        if (!string.IsNullOrEmpty(spellsText) && spellsText.StartsWith("{"))
                        {
                            File.WriteAllText(Path.Combine(wikiDir, "spells_" + patchVer + ".json"), spellsText, Encoding.UTF8);
                        }
                    }
                    catch { }

                    if (_cancelOfflineWiki) { _isDownloadingOfflineWiki = false; return; }

                    // 4. Champions
                    SendWikiDownloadProgress("Fetching champion catalog...", 4, 100, 12, patchVer);
                    List<string> champIds = new List<string>();
                    try
                    {
                        string champListText = DownloadHttpString("https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/data/en_US/champion.json", 9000);
                        if (!string.IsNullOrEmpty(champListText) && champListText.StartsWith("{"))
                        {
                            File.WriteAllText(Path.Combine(wikiDir, "champions_" + patchVer + ".json"), champListText, Encoding.UTF8);
                            var cDict = ser.Deserialize<Dictionary<string, object>>(champListText);
                            if (cDict != null && cDict.ContainsKey("data") && cDict["data"] is Dictionary<string, object>)
                            {
                                var d = (Dictionary<string, object>)cDict["data"];
                                foreach (var k in d.Keys) champIds.Add(k);
                            }
                        }
                    }
                    catch { }

                    int totalChamps = champIds.Count > 0 ? champIds.Count : 168;

                    for (int i = 0; i < champIds.Count; i++)
                    {
                        if (_cancelOfflineWiki) break;
                        string cid = champIds[i];
                        string targetFile = Path.Combine(wikiDir, "champ_" + cid + "_" + patchVer + ".json");
                        if (!File.Exists(targetFile) || new FileInfo(targetFile).Length < 20)
                        {
                            try
                            {
                                string detailText = DownloadHttpString("https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/data/en_US/champion/" + cid + ".json", 8000);
                                if (!string.IsNullOrEmpty(detailText) && detailText.StartsWith("{"))
                                {
                                    File.WriteAllText(targetFile, detailText, Encoding.UTF8);
                                }
                            }
                            catch { }
                        }

                        if (_cacheSettings.cacheImages)
                        {
                            try
                            {
                                string imgUrl = "https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/img/champion/" + cid + ".png";
                                string imgPath = GetLocalImageCachePath(imgUrl);
                                if (!File.Exists(imgPath))
                                {
                                    CacheImageLocally(imgUrl, imgPath);
                                }
                            }
                            catch { }
                        }

                        int percent = 12 + (int)((double)(i + 1) / totalChamps * 88.0);
                        SendWikiDownloadProgress("Ingested " + cid + " (" + (i + 1) + "/" + totalChamps + ")", i + 1, totalChamps, percent, patchVer);
                        Thread.Sleep(12);
                    }

                    var completeDict = new Dictionary<string, object>
                    {
                        { "cacheType", "wiki-download-complete" },
                        { "success", !_cancelOfflineWiki },
                        { "totalChampions", totalChamps },
                        { "patch", patchVer }
                    };
                    string compJson = ser.Serialize(completeDict);
                    PostToWeb(compJson);
                }
                catch (Exception ex)
                {
                    var errDict = new Dictionary<string, object>
                    {
                        { "cacheType", "wiki-download-complete" },
                        { "success", false },
                        { "error", ex.Message }
                    };
                    string errJson = ser.Serialize(errDict);
                    PostToWeb(errJson);
                }
                finally
                {
                    _isDownloadingOfflineWiki = false;
                }
            });
        }

        #endregion

        #region Currently Lobby & Live Match Architecture (v0.7.1)

        internal static string LcuGet(string url, string authHeader, int timeoutMs = 3000)
        {
            try
            {
                HttpWebRequest r = (HttpWebRequest)WebRequest.Create(url);
                r.Method = "GET";
                r.Headers["Authorization"] = "Basic " + authHeader;
                r.ServerCertificateValidationCallback = delegate { return true; };
                r.Timeout = timeoutMs;
                using (var resp = (HttpWebResponse)r.GetResponse())
                using (var sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    return sr.ReadToEnd();
                }
            }
            catch { return null; }
        }

        private static void EnsureChampionIdMap()
        {
            if (_champIdToName != null && _champIdToName.Count > 0) return;
            _champIdToName = new Dictionary<int, string>();
            try
            {
                string wikiDir = GetWikiCacheDir();
                string[] files = Directory.Exists(wikiDir) ? Directory.GetFiles(wikiDir, "champions_*.json") : new string[0];
                string champFile = files.Length > 0 ? files[0] : null;
                if (champFile != null && File.Exists(champFile))
                {
                    string json = File.ReadAllText(champFile, Encoding.UTF8);
                    var ser = new JavaScriptSerializer();
                    var dict = ser.Deserialize<Dictionary<string, object>>(json);
                    if (dict != null && dict.ContainsKey("data") && dict["data"] is Dictionary<string, object>)
                    {
                        var data = (Dictionary<string, object>)dict["data"];
                        foreach (var kvp in data)
                        {
                            var cInfo = kvp.Value as Dictionary<string, object>;
                            if (cInfo != null && cInfo.ContainsKey("key") && cInfo.ContainsKey("name"))
                            {
                                int cid = 0;
                                if (int.TryParse(cInfo["key"].ToString(), out cid))
                                {
                                    _champIdToName[cid] = cInfo["name"].ToString();
                                }
                            }
                        }
                    }
                }
            }
            catch { }

            // Fallback: parse champion data from local frontend JS files
            if (_champIdToName.Count == 0)
            {
                try
                {
                    string[] jsCandidates = new[]
                    {
                        Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "src", "js", "lol_data.js"),
                        Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "js", "lol_data.js"),
                        Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "src", "index.html"),
                        Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "index.html")
                    };
                    foreach (var path in jsCandidates)
                    {
                        if (File.Exists(path))
                        {
                            string content = File.ReadAllText(path, Encoding.UTF8);
                            var matches = Regex.Matches(content, @"""id""\s*:\s*""([^""]+)""\s*,\s*""name""\s*:\s*""([^""]+)""(?:(?!\}).)*?""key""\s*:\s*(\d+)");
                            foreach (Match m in matches)
                            {
                                int cid = int.Parse(m.Groups[3].Value);
                                if (!_champIdToName.ContainsKey(cid))
                                {
                                    _champIdToName[cid] = m.Groups[2].Value;
                                }
                            }
                            if (_champIdToName.Count > 0) break;
                        }
                    }
                }
                catch { }
            }
        }

        private static string ResolveChampionNameFromId(int id)
        {
            if (id <= 0) return "";
            EnsureChampionIdMap();
            if (_champIdToName != null && _champIdToName.ContainsKey(id)) return _champIdToName[id];
            return "";
        }

        private static string GetCurrentSummonerPuuid(int lcuPort, string auth, JavaScriptSerializer serializer)
        {
            try
            {
                string resp = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-summoner/v1/current-summoner", auth, 2000);
                if (!string.IsNullOrEmpty(resp) && resp.StartsWith("{"))
                {
                    var dict = serializer.Deserialize<Dictionary<string, object>>(resp);
                    if (dict != null && dict.ContainsKey("puuid") && dict["puuid"] != null)
                    {
                        return dict["puuid"].ToString();
                    }
                }
            }
            catch { }
            return "";
        }

        public static string GetCurrentLobbyJson()
        {
            var serializer = new JavaScriptSerializer();
            serializer.MaxJsonLength = 20971520;
            try
            {
                string lockfile = FindLockfile();
                if (string.IsNullOrEmpty(lockfile))
                {
                    return serializer.Serialize(new Dictionary<string, object>
                    {
                        { "lobbyType", "current-lobby-data" },
                        { "status", "not_running" },
                        { "phase", "None" },
                        { "message", "League of Legends client is not running." }
                    });
                }

                string lockContent;
                using (var fs = new FileStream(lockfile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                using (var sr = new StreamReader(fs, Encoding.UTF8))
                {
                    lockContent = sr.ReadToEnd();
                }

                string[] parts = lockContent.Split(new char[] { ':' }, 5);
                if (parts.Length < 5)
                {
                    return serializer.Serialize(new Dictionary<string, object>
                    {
                        { "lobbyType", "current-lobby-data" },
                        { "status", "error" },
                        { "phase", "None" },
                        { "message", "Invalid LoL client lockfile format." }
                    });
                }

                int lcuPort = int.Parse(parts[2].Trim());
                string lcuPass = parts[3].Trim();
                string auth = Convert.ToBase64String(Encoding.ASCII.GetBytes("riot:" + lcuPass));

                string currentPuuid = GetCurrentSummonerPuuid(lcuPort, auth, serializer);

                string phase = "None";
                try
                {
                    string phaseResp = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-gameflow/v1/gameflow-phase", auth);
                    if (!string.IsNullOrEmpty(phaseResp))
                    {
                        phase = phaseResp.Trim().Trim('"');
                    }
                }
                catch { }

                if (phase == "InProgress" || phase == "GameStart" || phase == "Reconnect")
                {
                    var liveData = TryGetLiveClientData(lcuPort, auth, currentPuuid, serializer);
                    if (liveData != null)
                    {
                        liveData["lobbyType"] = "current-lobby-data";
                        liveData["status"] = "active";
                        liveData["phase"] = "InProgress";
                        return serializer.Serialize(liveData);
                    }
                }

                if (phase == "ChampSelect")
                {
                    var csData = TryGetChampSelectData(lcuPort, auth, currentPuuid, serializer);
                    if (csData != null)
                    {
                        csData["lobbyType"] = "current-lobby-data";
                        csData["status"] = "active";
                        csData["phase"] = "ChampSelect";
                        return serializer.Serialize(csData);
                    }
                }

                if (phase == "Lobby" || phase == "Matchmaking" || phase == "ReadyCheck")
                {
                    var lobbyData = TryGetLobbyData(lcuPort, auth, phase, currentPuuid, serializer);
                    if (lobbyData != null)
                    {
                        lobbyData["lobbyType"] = "current-lobby-data";
                        lobbyData["status"] = "active";
                        lobbyData["phase"] = phase;
                        return serializer.Serialize(lobbyData);
                    }
                }

                // If phase is "None" or unhandled, perform liveness probe on active match, champ select, or lobby
                var probeLive = TryGetLiveClientData(lcuPort, auth, currentPuuid, serializer);
                if (probeLive != null && HasPlayers(probeLive))
                {
                    probeLive["lobbyType"] = "current-lobby-data";
                    probeLive["status"] = "active";
                    probeLive["phase"] = "InProgress";
                    return serializer.Serialize(probeLive);
                }

                var probeCs = TryGetChampSelectData(lcuPort, auth, currentPuuid, serializer);
                if (probeCs != null && HasPlayers(probeCs))
                {
                    probeCs["lobbyType"] = "current-lobby-data";
                    probeCs["status"] = "active";
                    probeCs["phase"] = "ChampSelect";
                    return serializer.Serialize(probeCs);
                }

                var probeLobby = TryGetLobbyData(lcuPort, auth, "Lobby", currentPuuid, serializer);
                if (probeLobby != null && HasPlayers(probeLobby))
                {
                    probeLobby["lobbyType"] = "current-lobby-data";
                    probeLobby["status"] = "active";
                    probeLobby["phase"] = "Lobby";
                    return serializer.Serialize(probeLobby);
                }

                return serializer.Serialize(new Dictionary<string, object>
                {
                    { "lobbyType", "current-lobby-data" },
                    { "status", "idle" },
                    { "phase", phase },
                    { "message", "League Client is connected in menu (" + phase + "). Join a lobby or match to see live intel." }
                });
            }
            catch (Exception ex)
            {
                return serializer.Serialize(new Dictionary<string, object>
                {
                    { "lobbyType", "current-lobby-data" },
                    { "status", "error" },
                    { "phase", "Error" },
                    { "message", "Error connecting to League Client: " + ex.Message }
                });
            }
        }

        private static bool HasPlayers(Dictionary<string, object> data)
        {
            if (data == null) return false;
            if (data.ContainsKey("allies") && data["allies"] is System.Collections.IEnumerable)
            {
                var allies = (System.Collections.IEnumerable)data["allies"];
                foreach (var a in allies) return true;
            }
            if (data.ContainsKey("enemies") && data["enemies"] is System.Collections.IEnumerable)
            {
                var enemies = (System.Collections.IEnumerable)data["enemies"];
                foreach (var e in enemies) return true;
            }
            return false;
        }

        private static Dictionary<string, object> ResolvePlayerIntel(string lcuPort, string auth, string puuid, string summonerId, string knownName, string championName, int championId, string teamId, string currentPuuid, string role, JavaScriptSerializer serializer)
        {
            var player = new Dictionary<string, object>();
            string gameName = "";
            string tagLine = "";

            if (!string.IsNullOrEmpty(puuid))
            {
                try
                {
                    string sResp = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-summoner/v2/summoners/puuid/" + puuid, auth);
                    if (string.IsNullOrEmpty(sResp) || !sResp.StartsWith("{"))
                    {
                        sResp = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-summoner/v1/summoners/by-puuid/" + puuid, auth);
                    }
                    if (!string.IsNullOrEmpty(sResp) && sResp.StartsWith("{"))
                    {
                        var sDict = serializer.Deserialize<Dictionary<string, object>>(sResp);
                        if (sDict != null)
                        {
                            if (sDict.ContainsKey("gameName") && sDict["gameName"] != null) gameName = sDict["gameName"].ToString();
                            if (sDict.ContainsKey("tagLine") && sDict["tagLine"] != null) tagLine = sDict["tagLine"].ToString();
                            if (string.IsNullOrEmpty(gameName) && sDict.ContainsKey("displayName") && sDict["displayName"] != null) gameName = sDict["displayName"].ToString();
                        }
                    }
                }
                catch { }
            }

            if (string.IsNullOrEmpty(gameName) && !string.IsNullOrEmpty(summonerId) && summonerId != "0")
            {
                try
                {
                    string sResp = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-summoner/v1/summoners/" + summonerId, auth);
                    if (!string.IsNullOrEmpty(sResp) && sResp.StartsWith("{"))
                    {
                        var sDict = serializer.Deserialize<Dictionary<string, object>>(sResp);
                        if (sDict != null)
                        {
                            if (string.IsNullOrEmpty(puuid) && sDict.ContainsKey("puuid") && sDict["puuid"] != null)
                            {
                                puuid = sDict["puuid"].ToString();
                            }
                            if (sDict.ContainsKey("gameName") && sDict["gameName"] != null) gameName = sDict["gameName"].ToString();
                            if (sDict.ContainsKey("tagLine") && sDict["tagLine"] != null) tagLine = sDict["tagLine"].ToString();
                            if (string.IsNullOrEmpty(gameName) && sDict.ContainsKey("displayName") && sDict["displayName"] != null) gameName = sDict["displayName"].ToString();
                        }
                    }
                }
                catch { }
            }

            if (string.IsNullOrEmpty(gameName) && !string.IsNullOrEmpty(knownName))
            {
                if (knownName.Contains("#"))
                {
                    string[] nParts = knownName.Split(new char[] { '#' }, 2);
                    gameName = nParts[0].Trim();
                    tagLine = nParts[1].Trim();
                }
                else
                {
                    gameName = knownName.Trim();
                }

                // If puuid still missing, try looking up by known summoner name
                if (string.IsNullOrEmpty(puuid) && !string.IsNullOrEmpty(gameName))
                {
                    try
                    {
                        string sResp = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-summoner/v1/summoners?name=" + Uri.EscapeDataString(gameName), auth);
                        if (!string.IsNullOrEmpty(sResp) && sResp.StartsWith("{"))
                        {
                            var sDict = serializer.Deserialize<Dictionary<string, object>>(sResp);
                            if (sDict != null)
                            {
                                if (sDict.ContainsKey("puuid") && sDict["puuid"] != null) puuid = sDict["puuid"].ToString();
                                if (sDict.ContainsKey("tagLine") && sDict["tagLine"] != null && string.IsNullOrEmpty(tagLine)) tagLine = sDict["tagLine"].ToString();
                            }
                        }
                    }
                    catch { }
                }
            }

            if (string.IsNullOrEmpty(gameName)) gameName = "Summoner";

            player["summonerName"] = gameName;
            player["gameName"] = gameName;
            player["tagLine"] = tagLine;
            player["puuid"] = puuid ?? "";
            player["summonerId"] = summonerId ?? "";
            player["team"] = teamId;
            player["championId"] = championId;
            player["champion"] = championName ?? "";
            player["championName"] = championName ?? "";
            player["role"] = role ?? "";
            player["assignedPosition"] = role ?? "";
            player["isBot"] = false;
            player["isMe"] = (!string.IsNullOrEmpty(currentPuuid) && !string.IsNullOrEmpty(puuid) && puuid == currentPuuid);

            string soloTier = "UNRANKED";
            string soloDivision = "";
            int soloLp = 0;
            int soloWins = 0;
            int soloLosses = 0;
            int soloWinRate = 0;

            string flexTier = "UNRANKED";
            string flexDivision = "";
            int flexLp = 0;
            int flexWins = 0;
            int flexLosses = 0;
            int flexWinRate = 0;

            if (!string.IsNullOrEmpty(puuid))
            {
                try
                {
                    string rResp = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-ranked/v1/ranked-stats/" + puuid, auth);
                    if (!string.IsNullOrEmpty(rResp) && rResp.StartsWith("{"))
                    {
                        var rDict = serializer.Deserialize<Dictionary<string, object>>(rResp);
                        if (rDict != null)
                        {
                            // 1. Array format: rDict["queues"]
                            if (rDict.ContainsKey("queues") && rDict["queues"] is System.Collections.ArrayList)
                            {
                                var queues = (System.Collections.ArrayList)rDict["queues"];
                                foreach (var qObj in queues)
                                {
                                    var q = qObj as Dictionary<string, object>;
                                    if (q == null || !q.ContainsKey("queueType") || q["queueType"] == null) continue;
                                    string qType = q["queueType"].ToString();

                                    if (qType == "RANKED_SOLO_5x5")
                                    {
                                        if (q.ContainsKey("tier") && q["tier"] != null) soloTier = q["tier"].ToString().ToUpperInvariant();
                                        if (q.ContainsKey("division") && q["division"] != null) soloDivision = q["division"].ToString().ToUpperInvariant();
                                        if (q.ContainsKey("leaguePoints") && q["leaguePoints"] != null) int.TryParse(q["leaguePoints"].ToString(), out soloLp);
                                        if (q.ContainsKey("wins") && q["wins"] != null) int.TryParse(q["wins"].ToString(), out soloWins);
                                        if (q.ContainsKey("losses") && q["losses"] != null) int.TryParse(q["losses"].ToString(), out soloLosses);
                                        int totalGames = soloWins + soloLosses;
                                        if (totalGames > 0) soloWinRate = (int)Math.Round((double)soloWins / totalGames * 100.0);
                                    }
                                    else if (qType == "RANKED_FLEX_SR")
                                    {
                                        if (q.ContainsKey("tier") && q["tier"] != null) flexTier = q["tier"].ToString().ToUpperInvariant();
                                        if (q.ContainsKey("division") && q["division"] != null) flexDivision = q["division"].ToString().ToUpperInvariant();
                                        if (q.ContainsKey("leaguePoints") && q["leaguePoints"] != null) int.TryParse(q["leaguePoints"].ToString(), out flexLp);
                                        if (q.ContainsKey("wins") && q["wins"] != null) int.TryParse(q["wins"].ToString(), out flexWins);
                                        if (q.ContainsKey("losses") && q["losses"] != null) int.TryParse(q["losses"].ToString(), out flexLosses);
                                        int totalFlex = flexWins + flexLosses;
                                        if (totalFlex > 0) flexWinRate = (int)Math.Round((double)flexWins / totalFlex * 100.0);
                                    }
                                }
                            }

                            // 2. Dictionary format: rDict["queueMap"]
                            if (soloTier == "UNRANKED" && rDict.ContainsKey("queueMap") && rDict["queueMap"] is Dictionary<string, object>)
                            {
                                var qMap = (Dictionary<string, object>)rDict["queueMap"];
                                if (qMap.ContainsKey("RANKED_SOLO_5x5") && qMap["RANKED_SOLO_5x5"] is Dictionary<string, object>)
                                {
                                    var q = (Dictionary<string, object>)qMap["RANKED_SOLO_5x5"];
                                    if (q.ContainsKey("tier") && q["tier"] != null) soloTier = q["tier"].ToString().ToUpperInvariant();
                                    if (q.ContainsKey("division") && q["division"] != null) soloDivision = q["division"].ToString().ToUpperInvariant();
                                    if (q.ContainsKey("leaguePoints") && q["leaguePoints"] != null) int.TryParse(q["leaguePoints"].ToString(), out soloLp);
                                    if (q.ContainsKey("wins") && q["wins"] != null) int.TryParse(q["wins"].ToString(), out soloWins);
                                    if (q.ContainsKey("losses") && q["losses"] != null) int.TryParse(q["losses"].ToString(), out soloLosses);
                                    int totalGames = soloWins + soloLosses;
                                    if (totalGames > 0) soloWinRate = (int)Math.Round((double)soloWins / totalGames * 100.0);
                                }
                                if (flexTier == "UNRANKED" && qMap.ContainsKey("RANKED_FLEX_SR") && qMap["RANKED_FLEX_SR"] is Dictionary<string, object>)
                                {
                                    var q = (Dictionary<string, object>)qMap["RANKED_FLEX_SR"];
                                    if (q.ContainsKey("tier") && q["tier"] != null) flexTier = q["tier"].ToString().ToUpperInvariant();
                                    if (q.ContainsKey("division") && q["division"] != null) flexDivision = q["division"].ToString().ToUpperInvariant();
                                    if (q.ContainsKey("leaguePoints") && q["leaguePoints"] != null) int.TryParse(q["leaguePoints"].ToString(), out flexLp);
                                    if (q.ContainsKey("wins") && q["wins"] != null) int.TryParse(q["wins"].ToString(), out flexWins);
                                    if (q.ContainsKey("losses") && q["losses"] != null) int.TryParse(q["losses"].ToString(), out flexLosses);
                                    int totalFlex = flexWins + flexLosses;
                                    if (totalFlex > 0) flexWinRate = (int)Math.Round((double)flexWins / totalFlex * 100.0);
                                }
                            }
                        }
                    }
                }
                catch { }
            }

            player["soloTier"] = soloTier;
            player["soloDivision"] = (soloTier != "UNRANKED" && soloTier != "MASTER" && soloTier != "GRANDMASTER" && soloTier != "CHALLENGER") ? soloDivision : "";
            player["soloLp"] = soloLp;
            player["soloWins"] = soloWins;
            player["soloLosses"] = soloLosses;
            player["soloWinRate"] = soloWinRate;

            player["flexTier"] = flexTier;
            player["flexDivision"] = (flexTier != "UNRANKED" && flexTier != "MASTER" && flexTier != "GRANDMASTER" && flexTier != "CHALLENGER") ? flexDivision : "";
            player["flexLp"] = flexLp;
            player["flexWins"] = flexWins;
            player["flexLosses"] = flexLosses;
            player["flexWinRate"] = flexWinRate;

            return player;
        }

        private static Dictionary<string, object> TryGetLiveClientData(int lcuPort, string auth, string currentPuuid, JavaScriptSerializer serializer)
        {
            try
            {
                string json = null;
                try
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create("https://127.0.0.1:2999/liveclientdata/allgamedata");
                    req.Method = "GET";
                    req.ServerCertificateValidationCallback = delegate { return true; };
                    req.Timeout = 2000;
                    using (var resp = (HttpWebResponse)req.GetResponse())
                    using (var sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                    {
                        json = sr.ReadToEnd();
                    }
                }
                catch { }

                if (string.IsNullOrEmpty(json))
                {
                    string gfJson = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-gameflow/v1/session", auth, 3000);
                    if (!string.IsNullOrEmpty(gfJson) && gfJson.StartsWith("{"))
                    {
                        return ParseGameflowSession(gfJson, lcuPort, auth, currentPuuid, serializer);
                    }
                    return null;
                }

                var liveDict = serializer.Deserialize<Dictionary<string, object>>(json);
                if (liveDict == null || !liveDict.ContainsKey("allPlayers")) return null;

                var allPlayersList = liveDict["allPlayers"] as System.Collections.ArrayList;
                if (allPlayersList == null || allPlayersList.Count == 0) return null;

                string activePlayerName = "";
                if (liveDict.ContainsKey("activePlayer") && liveDict["activePlayer"] is Dictionary<string, object>)
                {
                    var ap = (Dictionary<string, object>)liveDict["activePlayer"];
                    if (ap.ContainsKey("summonerName") && ap["summonerName"] != null)
                        activePlayerName = ap["summonerName"].ToString();
                }

                // Query LCU gameflow session to build name -> puuid map for accurate ranked stats
                var nameToPuuid = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                var nameToSid = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                try
                {
                    string gfJson = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-gameflow/v1/session", auth, 2500);
                    if (!string.IsNullOrEmpty(gfJson) && gfJson.StartsWith("{"))
                    {
                        var gf = serializer.Deserialize<Dictionary<string, object>>(gfJson);
                        if (gf != null && gf.ContainsKey("gameData") && gf["gameData"] is Dictionary<string, object>)
                        {
                            var gd = (Dictionary<string, object>)gf["gameData"];
                            foreach (string tKey in new[] { "teamOne", "teamTwo" })
                            {
                                if (gd.ContainsKey(tKey) && gd[tKey] is System.Collections.ArrayList)
                                {
                                    foreach (var pObj in (System.Collections.ArrayList)gd[tKey])
                                    {
                                        var pm = pObj as Dictionary<string, object>;
                                        if (pm == null) continue;
                                        string pPuuid = pm.ContainsKey("puuid") && pm["puuid"] != null ? pm["puuid"].ToString() : "";
                                        string pSid = pm.ContainsKey("summonerId") && pm["summonerId"] != null ? pm["summonerId"].ToString() : "";
                                        string pName = pm.ContainsKey("summonerName") && pm["summonerName"] != null ? pm["summonerName"].ToString() : "";
                                        string pGameName = pm.ContainsKey("gameName") && pm["gameName"] != null ? pm["gameName"].ToString() : "";

                                        if (!string.IsNullOrEmpty(pName)) { nameToPuuid[pName] = pPuuid; nameToSid[pName] = pSid; }
                                        if (!string.IsNullOrEmpty(pGameName)) { nameToPuuid[pGameName] = pPuuid; nameToSid[pGameName] = pSid; }
                                    }
                                }
                            }
                        }
                    }
                }
                catch { }

                string myTeam = "ORDER";
                foreach (var pObj in allPlayersList)
                {
                    var p = pObj as Dictionary<string, object>;
                    if (p != null && p.ContainsKey("summonerName") && p["summonerName"] != null)
                    {
                        if (p["summonerName"].ToString() == activePlayerName && p.ContainsKey("team"))
                        {
                            myTeam = p["team"].ToString();
                            break;
                        }
                    }
                }

                var allies = new List<object>();
                var enemies = new List<object>();

                foreach (var pObj in allPlayersList)
                {
                    var p = pObj as Dictionary<string, object>;
                    if (p == null) continue;

                    string sName = p.ContainsKey("summonerName") && p["summonerName"] != null ? p["summonerName"].ToString() : "Player";
                    string champName = p.ContainsKey("championName") && p["championName"] != null ? p["championName"].ToString() : "";
                    string team = p.ContainsKey("team") && p["team"] != null ? p["team"].ToString() : "ORDER";
                    int level = 1;
                    if (p.ContainsKey("level") && p["level"] != null) int.TryParse(p["level"].ToString(), out level);

                    int kills = 0, deaths = 0, assists = 0, cs = 0;
                    if (p.ContainsKey("scores") && p["scores"] is Dictionary<string, object>)
                    {
                        var sc = (Dictionary<string, object>)p["scores"];
                        if (sc.ContainsKey("kills") && sc["kills"] != null) int.TryParse(sc["kills"].ToString(), out kills);
                        if (sc.ContainsKey("deaths") && sc["deaths"] != null) int.TryParse(sc["deaths"].ToString(), out deaths);
                        if (sc.ContainsKey("assists") && sc["assists"] != null) int.TryParse(sc["assists"].ToString(), out assists);
                        if (sc.ContainsKey("creepScore") && sc["creepScore"] != null) int.TryParse(sc["creepScore"].ToString(), out cs);
                    }

                    string resolvedPuuid = "";
                    string resolvedSid = "";
                    string cleanName = sName.Contains("#") ? sName.Split('#')[0] : sName;
                    if (nameToPuuid.ContainsKey(sName)) resolvedPuuid = nameToPuuid[sName];
                    else if (nameToPuuid.ContainsKey(cleanName)) resolvedPuuid = nameToPuuid[cleanName];

                    if (nameToSid.ContainsKey(sName)) resolvedSid = nameToSid[sName];
                    else if (nameToSid.ContainsKey(cleanName)) resolvedSid = nameToSid[cleanName];

                    var intel = ResolvePlayerIntel(lcuPort.ToString(), auth, resolvedPuuid, resolvedSid, sName, champName, 0, team, currentPuuid, "", serializer);
                    intel["level"] = level;
                    intel["kills"] = kills;
                    intel["deaths"] = deaths;
                    intel["assists"] = assists;
                    intel["cs"] = cs;
                    if (sName == activePlayerName) intel["isMe"] = true;

                    if (team == myTeam)
                    {
                        intel["teamLabel"] = "Allies";
                        allies.Add(intel);
                    }
                    else
                    {
                        intel["teamLabel"] = "Enemies";
                        enemies.Add(intel);
                    }
                }

                string gameMode = "Live Game";
                int gameTime = 0;
                if (liveDict.ContainsKey("gameData") && liveDict["gameData"] is Dictionary<string, object>)
                {
                    var gd = (Dictionary<string, object>)liveDict["gameData"];
                    if (gd.ContainsKey("gameMode") && gd["gameMode"] != null) gameMode = gd["gameMode"].ToString();
                    if (gd.ContainsKey("gameTime") && gd["gameTime"] != null)
                    {
                        double gt = 0;
                        if (double.TryParse(gd["gameTime"].ToString(), out gt)) gameTime = (int)gt;
                    }
                }

                var result = new Dictionary<string, object>
                {
                    { "gameMode", gameMode },
                    { "gameTime", gameTime },
                    { "mapName", (gameMode == "ARAM" ? "Howling Abyss" : "Summoner's Rift") },
                    { "allies", allies },
                    { "enemies", enemies },
                    { "allyTeamName", myTeam == "ORDER" ? "Blue Team (Order)" : "Red Team (Chaos)" },
                    { "enemyTeamName", myTeam == "ORDER" ? "Red Team (Chaos)" : "Blue Team (Order)" }
                };
                return result;
            }
            catch { return null; }
        }

        private static Dictionary<string, object> ParseGameflowSession(string gfJson, int lcuPort, string auth, string currentPuuid, JavaScriptSerializer serializer)
        {
            try
            {
                var gf = serializer.Deserialize<Dictionary<string, object>>(gfJson);
                if (gf == null || !gf.ContainsKey("gameData")) return null;
                // The session keeps the old teams after the game ends: only treat it as live while a game runs.
                string gfPhase = gf.ContainsKey("phase") && gf["phase"] != null ? gf["phase"].ToString() : "";
                if (gfPhase != "GameStart" && gfPhase != "InProgress" && gfPhase != "Reconnect") return null;
                var gd = gf["gameData"] as Dictionary<string, object>;
                if (gd == null) return null;

                var allies = new List<object>();
                var enemies = new List<object>();

                if (gd.ContainsKey("teamOne") && gd["teamOne"] is System.Collections.ArrayList)
                {
                    var t1 = (System.Collections.ArrayList)gd["teamOne"];
                    foreach (var item in t1)
                    {
                        var m = item as Dictionary<string, object>;
                        if (m == null) continue;
                        string sName = m.ContainsKey("summonerName") && m["summonerName"] != null ? m["summonerName"].ToString() : "";
                        string puuid = m.ContainsKey("puuid") && m["puuid"] != null ? m["puuid"].ToString() : "";
                        int champId = 0;
                        if (m.ContainsKey("championId") && m["championId"] != null) int.TryParse(m["championId"].ToString(), out champId);
                        string champName = ResolveChampionNameFromId(champId);
                        var intel = ResolvePlayerIntel(lcuPort.ToString(), auth, puuid, "", sName, champName, champId, "100", currentPuuid, "", serializer);
                        intel["teamLabel"] = "Blue Team";
                        allies.Add(intel);
                    }
                }

                if (gd.ContainsKey("teamTwo") && gd["teamTwo"] is System.Collections.ArrayList)
                {
                    var t2 = (System.Collections.ArrayList)gd["teamTwo"];
                    foreach (var item in t2)
                    {
                        var m = item as Dictionary<string, object>;
                        if (m == null) continue;
                        string sName = m.ContainsKey("summonerName") && m["summonerName"] != null ? m["summonerName"].ToString() : "";
                        string puuid = m.ContainsKey("puuid") && m["puuid"] != null ? m["puuid"].ToString() : "";
                        int champId = 0;
                        if (m.ContainsKey("championId") && m["championId"] != null) int.TryParse(m["championId"].ToString(), out champId);
                        string champName = ResolveChampionNameFromId(champId);
                        var intel = ResolvePlayerIntel(lcuPort.ToString(), auth, puuid, "", sName, champName, champId, "200", currentPuuid, "", serializer);
                        intel["teamLabel"] = "Red Team";
                        enemies.Add(intel);
                    }
                }

                return new Dictionary<string, object>
                {
                    { "gameMode", "Summoner's Rift" },
                    { "mapName", "Summoner's Rift" },
                    { "allies", allies },
                    { "enemies", enemies },
                    { "allyTeamName", "Blue Team" },
                    { "enemyTeamName", "Red Team" }
                };
            }
            catch { return null; }
        }

        private static Dictionary<string, object> TryGetChampSelectData(int lcuPort, string auth, string currentPuuid, JavaScriptSerializer serializer)
        {
            try
            {
                string csJson = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-champ-select/v1/session", auth, 3000);
                if (string.IsNullOrEmpty(csJson) || !csJson.StartsWith("{")) return null;

                var csDict = serializer.Deserialize<Dictionary<string, object>>(csJson);
                if (csDict == null) return null;

                var allies = new List<object>();
                var enemies = new List<object>();

                if (csDict.ContainsKey("myTeam") && csDict["myTeam"] is System.Collections.ArrayList)
                {
                    var myTeamList = (System.Collections.ArrayList)csDict["myTeam"];
                    foreach (var item in myTeamList)
                    {
                        var m = item as Dictionary<string, object>;
                        if (m == null) continue;

                        string sid = m.ContainsKey("summonerId") && m["summonerId"] != null ? m["summonerId"].ToString() : "";
                        string puid = m.ContainsKey("puuid") && m["puuid"] != null ? m["puuid"].ToString() : "";
                        // Riot policy: never identify players the game deliberately hides (ranked champ select).
                        bool hiddenByGame = m.ContainsKey("nameVisibilityType") && m["nameVisibilityType"] != null
                            && m["nameVisibilityType"].ToString() == "HIDDEN"
                            && !(puid != "" && puid == currentPuuid);
                        if (hiddenByGame) { puid = ""; sid = ""; }
                        int champId = 0;
                        if (m.ContainsKey("championId") && m["championId"] != null) int.TryParse(m["championId"].ToString(), out champId);
                        if (champId == 0 && m.ContainsKey("championPickIntent") && m["championPickIntent"] != null)
                        {
                            int.TryParse(m["championPickIntent"].ToString(), out champId);
                        }

                        string champName = ResolveChampionNameFromId(champId);
                        string role = m.ContainsKey("assignedPosition") && m["assignedPosition"] != null ? m["assignedPosition"].ToString() : "";

                        var intel = ResolvePlayerIntel(lcuPort.ToString(), auth, puid, sid, "", champName, champId, "100", currentPuuid, role, serializer);
                        if (hiddenByGame)
                        {
                            intel["summonerName"] = "Hidden by Riot";
                            intel["gameName"] = "Hidden by Riot";
                            intel["tagLine"] = "";
                            intel["puuid"] = "";
                            intel["hiddenByGame"] = true;
                        }
                        intel["teamLabel"] = "Allies";
                        allies.Add(intel);
                    }
                }

                if (csDict.ContainsKey("theirTeam") && csDict["theirTeam"] is System.Collections.ArrayList)
                {
                    var theirTeamList = (System.Collections.ArrayList)csDict["theirTeam"];
                    foreach (var item in theirTeamList)
                    {
                        var m = item as Dictionary<string, object>;
                        if (m == null) continue;

                        string sid = m.ContainsKey("summonerId") && m["summonerId"] != null ? m["summonerId"].ToString() : "";
                        string puid = m.ContainsKey("puuid") && m["puuid"] != null ? m["puuid"].ToString() : "";
                        // Riot policy: never identify players the game deliberately hides (ranked champ select).
                        bool hiddenByGame = m.ContainsKey("nameVisibilityType") && m["nameVisibilityType"] != null
                            && m["nameVisibilityType"].ToString() == "HIDDEN"
                            && !(puid != "" && puid == currentPuuid);
                        if (hiddenByGame) { puid = ""; sid = ""; }
                        int champId = 0;
                        if (m.ContainsKey("championId") && m["championId"] != null) int.TryParse(m["championId"].ToString(), out champId);
                        if (champId == 0 && m.ContainsKey("championPickIntent") && m["championPickIntent"] != null)
                        {
                            int.TryParse(m["championPickIntent"].ToString(), out champId);
                        }

                        string champName = ResolveChampionNameFromId(champId);
                        string role = m.ContainsKey("assignedPosition") && m["assignedPosition"] != null ? m["assignedPosition"].ToString() : "";

                        var intel = ResolvePlayerIntel(lcuPort.ToString(), auth, puid, sid, "", champName, champId, "200", currentPuuid, role, serializer);
                        if (hiddenByGame)
                        {
                            intel["summonerName"] = "Hidden by Riot";
                            intel["gameName"] = "Hidden by Riot";
                            intel["tagLine"] = "";
                            intel["puuid"] = "";
                            intel["hiddenByGame"] = true;
                        }
                        intel["teamLabel"] = "Enemies";
                        enemies.Add(intel);
                    }
                }

                var result = new Dictionary<string, object>
                {
                    { "gameMode", "Champion Select" },
                    { "mapName", "Summoner's Rift" },
                    { "allies", allies },
                    { "enemies", enemies },
                    { "allyTeamName", "Blue Team (Allies)" },
                    { "enemyTeamName", "Red Team (Enemies)" }
                };
                return result;
            }
            catch { return null; }
        }

        private static Dictionary<string, object> TryGetLobbyData(int lcuPort, string auth, string phase, string currentPuuid, JavaScriptSerializer serializer)
        {
            try
            {
                string lobbyJson = LcuGet("https://127.0.0.1:" + lcuPort + "/lol-lobby/v2/lobby", auth, 3000);
                if (string.IsNullOrEmpty(lobbyJson) || !lobbyJson.StartsWith("{")) return null;

                var lDict = serializer.Deserialize<Dictionary<string, object>>(lobbyJson);
                if (lDict == null) return null;

                var allies = new List<object>();
                var enemies = new List<object>();
                var processedKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

                bool isCustom = false;
                string gameMode = "Lobby";
                if (lDict.ContainsKey("gameConfig") && lDict["gameConfig"] is Dictionary<string, object>)
                {
                    var gc = (Dictionary<string, object>)lDict["gameConfig"];
                    if (gc.ContainsKey("isCustom") && gc["isCustom"] != null) isCustom = Convert.ToBoolean(gc["isCustom"]);
                    if (gc.ContainsKey("gameMode") && gc["gameMode"] != null) gameMode = gc["gameMode"].ToString();
                }

                // 1. Process customGame teams (teamOne / teamTwo) if present in custom match
                if (isCustom && lDict.ContainsKey("customGame") && lDict["customGame"] is Dictionary<string, object>)
                {
                    var cg = (Dictionary<string, object>)lDict["customGame"];
                    foreach (var teamPair in new[] { new { Key = "teamOne", TeamId = 100 }, new { Key = "teamTwo", TeamId = 200 } })
                    {
                        if (cg.ContainsKey(teamPair.Key) && cg[teamPair.Key] is System.Collections.ArrayList)
                        {
                            var tList = (System.Collections.ArrayList)cg[teamPair.Key];
                            foreach (var item in tList)
                            {
                                var m = item as Dictionary<string, object>;
                                if (m == null) continue;

                                bool isBot = false;
                                if (m.ContainsKey("isBot") && m["isBot"] != null) isBot = Convert.ToBoolean(m["isBot"]);

                                int botChampId = 0;
                                if (m.ContainsKey("botChampionId") && m["botChampionId"] != null) int.TryParse(m["botChampionId"].ToString(), out botChampId);
                                if (botChampId == 0 && m.ContainsKey("championId") && m["championId"] != null) int.TryParse(m["championId"].ToString(), out botChampId);

                                string champName = ResolveChampionNameFromId(botChampId);

                                if (isBot || botChampId > 0)
                                {
                                    string botDiff = (m.ContainsKey("botDifficulty") && m["botDifficulty"] != null) ? m["botDifficulty"].ToString() : "BOT";
                                    string botName = (m.ContainsKey("name") && m["name"] != null) ? m["name"].ToString() : (champName + " Bot");

                                    var botIntel = new Dictionary<string, object>
                                    {
                                        { "summonerName", botName },
                                        { "gameName", botName },
                                        { "tagLine", "BOT" },
                                        { "puuid", "bot_" + botChampId + "_" + teamPair.TeamId },
                                        { "summonerId", "" },
                                        { "team", teamPair.TeamId.ToString() },
                                        { "teamLabel", teamPair.TeamId == 100 ? "Team 1 (Blue)" : "Team 2 (Red)" },
                                        { "championId", botChampId },
                                        { "champion", champName },
                                        { "championName", champName },
                                        { "role", botDiff },
                                        { "assignedPosition", botDiff },
                                        { "isBot", true },
                                        { "isMe", false },
                                        { "soloTier", "BOT" },
                                        { "soloDivision", botDiff },
                                        { "soloLp", 0 },
                                        { "soloWins", 0 },
                                        { "soloLosses", 0 },
                                        { "soloWinRate", 0 },
                                        { "flexTier", "UNRANKED" },
                                        { "flexDivision", "" },
                                        { "flexLp", 0 }
                                    };

                                    processedKeys.Add("bot_" + botName + "_" + teamPair.TeamId);
                                    if (teamPair.TeamId == 200) enemies.Add(botIntel);
                                    else allies.Add(botIntel);
                                }
                            }
                        }
                    }
                }

                // 2. Process lobby members
                if (lDict.ContainsKey("members") && lDict["members"] is System.Collections.ArrayList)
                {
                    var members = (System.Collections.ArrayList)lDict["members"];
                    foreach (var item in members)
                    {
                        var m = item as Dictionary<string, object>;
                        if (m == null) continue;

                        string sid = m.ContainsKey("summonerId") && m["summonerId"] != null ? m["summonerId"].ToString() : "";
                        string puid = m.ContainsKey("puuid") && m["puuid"] != null ? m["puuid"].ToString() : "";
                        int teamId = 100;
                        if (m.ContainsKey("teamId") && m["teamId"] != null) int.TryParse(m["teamId"].ToString(), out teamId);

                        bool isBot = false;
                        if (m.ContainsKey("isBot") && m["isBot"] != null) isBot = Convert.ToBoolean(m["isBot"]);

                        int botChampId = 0;
                        if (m.ContainsKey("botChampionId") && m["botChampionId"] != null) int.TryParse(m["botChampionId"].ToString(), out botChampId);
                        string champName = ResolveChampionNameFromId(botChampId);

                        string rolePreference = "";
                        string pos1 = (m.ContainsKey("firstPositionPreference") && m["firstPositionPreference"] != null) ? m["firstPositionPreference"].ToString() : "";
                        string pos2 = (m.ContainsKey("secondPositionPreference") && m["secondPositionPreference"] != null) ? m["secondPositionPreference"].ToString() : "";
                        if (!string.IsNullOrEmpty(pos1) && pos1 != "UNSELECTED")
                        {
                            rolePreference = (!string.IsNullOrEmpty(pos2) && pos2 != "UNSELECTED") ? (pos1 + "/" + pos2) : pos1;
                        }

                        string memberKey = (!string.IsNullOrEmpty(puid) ? puid : (!string.IsNullOrEmpty(sid) ? sid : champName)) + "_" + teamId;
                        if (processedKeys.Contains(memberKey)) continue;
                        processedKeys.Add(memberKey);

                        if (isBot || (isCustom && botChampId > 0 && string.IsNullOrEmpty(puid)))
                        {
                            string botDiff = (m.ContainsKey("botDifficulty") && m["botDifficulty"] != null) ? m["botDifficulty"].ToString() : "BOT";
                            string botName = champName + " Bot";
                            var botIntel = new Dictionary<string, object>
                            {
                                { "summonerName", botName },
                                { "gameName", botName },
                                { "tagLine", "BOT" },
                                { "puuid", memberKey },
                                { "summonerId", sid },
                                { "team", teamId.ToString() },
                                { "teamLabel", teamId == 200 ? "Team 2 (Red)" : "Team 1 (Blue)" },
                                { "championId", botChampId },
                                { "champion", champName },
                                { "championName", champName },
                                { "role", botDiff },
                                { "assignedPosition", botDiff },
                                { "isBot", true },
                                { "isMe", false },
                                { "soloTier", "BOT" },
                                { "soloDivision", botDiff },
                                { "soloLp", 0 },
                                { "soloWins", 0 },
                                { "soloLosses", 0 },
                                { "soloWinRate", 0 },
                                { "flexTier", "UNRANKED" },
                                { "flexDivision", "" },
                                { "flexLp", 0 }
                            };
                            if (isCustom && teamId == 200) enemies.Add(botIntel);
                            else allies.Add(botIntel);
                        }
                        else
                        {
                            var intel = ResolvePlayerIntel(lcuPort.ToString(), auth, puid, sid, ResolveMemberName(m), champName, botChampId, teamId.ToString(), currentPuuid, rolePreference, serializer);

                            if (isCustom && teamId == 200)
                            {
                                intel["teamLabel"] = "Team 2 (Red)";
                                enemies.Add(intel);
                            }
                            else
                            {
                                intel["teamLabel"] = isCustom ? "Team 1 (Blue)" : "Party Members";
                                allies.Add(intel);
                            }
                        }
                    }
                }

                var result = new Dictionary<string, object>
                {
                    { "gameMode", isCustom ? "Custom Game Lobby" : (gameMode + " Lobby") },
                    { "mapName", isCustom ? "Custom Match" : gameMode },
                    { "allies", allies },
                    { "enemies", enemies },
                    { "allyTeamName", isCustom ? "Team 1 (Blue)" : "Party Members" },
                    { "enemyTeamName", isCustom ? "Team 2 (Red)" : "Opponents (Searching...)" }
                };
                return result;
            }
            catch { return null; }
        }

        #endregion


        #region Hextech Wiki Backend Helpers

        private static string DownloadHttpString(string url, int timeoutMs)
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = "GET";
            req.UserAgent = "LeagueOfCustoms/0.7";
            req.Timeout = timeoutMs;
            req.Proxy = null;
            using (var resp = (HttpWebResponse)req.GetResponse())
            using (var stream = resp.GetResponseStream())
            using (var sr = new StreamReader(stream, Encoding.UTF8))
            {
                return sr.ReadToEnd();
            }
        }

        private static string FetchWikiChampionsJson(string patchVer)
        {
            try
            {
                if (string.IsNullOrEmpty(patchVer)) patchVer = string.IsNullOrEmpty(_latestVerifiedLeaguePatch) ? "16.20.1" : _latestVerifiedLeaguePatch;
                string cacheFile = Path.Combine(GetWikiCacheDir(), "champions_" + patchVer + ".json");
                if (File.Exists(cacheFile))
                {
                    var fi = new FileInfo(cacheFile);
                    if (fi.Length > 20) return File.ReadAllText(cacheFile, Encoding.UTF8);
                    try { File.Delete(cacheFile); } catch { }
                }
                string url = "https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/data/en_US/champion.json";
                string content = DownloadHttpString(url, 7000);
                if (!string.IsNullOrEmpty(content) && content.StartsWith("{"))
                {
                    try { File.WriteAllText(cacheFile, content, Utf8NoBom); } catch { }
                    return content;
                }
            }
            catch { }
            return "{}";
        }

        private static string FetchWikiChampionDetailJson(string champId, string patchVer)
        {
            try
            {
                if (string.IsNullOrEmpty(patchVer)) patchVer = string.IsNullOrEmpty(_latestVerifiedLeaguePatch) ? "16.20.1" : _latestVerifiedLeaguePatch;
                string cacheFile = Path.Combine(GetWikiCacheDir(), "champ_" + champId + "_" + patchVer + ".json");
                if (File.Exists(cacheFile))
                {
                    var fi = new FileInfo(cacheFile);
                    if (fi.Length > 20) return File.ReadAllText(cacheFile, Encoding.UTF8);
                    try { File.Delete(cacheFile); } catch { }
                }
                string url = "https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/data/en_US/champion/" + champId + ".json";
                string content = DownloadHttpString(url, 7000);
                if (!string.IsNullOrEmpty(content) && content.StartsWith("{"))
                {
                    try { File.WriteAllText(cacheFile, content, Utf8NoBom); } catch { }
                    return content;
                }
            }
            catch { }
            return "{}";
        }

        private static string FetchWikiItemsJson(string patchVer)
        {
            try
            {
                if (string.IsNullOrEmpty(patchVer)) patchVer = string.IsNullOrEmpty(_latestVerifiedLeaguePatch) ? "16.20.1" : _latestVerifiedLeaguePatch;
                string cacheFile = Path.Combine(GetWikiCacheDir(), "items_" + patchVer + ".json");
                if (File.Exists(cacheFile))
                {
                    var fi = new FileInfo(cacheFile);
                    if (fi.Length > 20) return File.ReadAllText(cacheFile, Encoding.UTF8);
                    try { File.Delete(cacheFile); } catch { }
                }
                string url = "https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/data/en_US/item.json";
                string content = DownloadHttpString(url, 7000);
                if (!string.IsNullOrEmpty(content) && content.StartsWith("{"))
                {
                    try { File.WriteAllText(cacheFile, content, Utf8NoBom); } catch { }
                    return content;
                }
            }
            catch { }
            return "{}";
        }

        private static string FetchWikiRunesJson(string patchVer)
        {
            try
            {
                if (string.IsNullOrEmpty(patchVer)) patchVer = string.IsNullOrEmpty(_latestVerifiedLeaguePatch) ? "16.20.1" : _latestVerifiedLeaguePatch;
                string cacheFile = Path.Combine(GetWikiCacheDir(), "runes_" + patchVer + ".json");
                if (File.Exists(cacheFile))
                {
                    var fi = new FileInfo(cacheFile);
                    if (fi.Length > 20) return File.ReadAllText(cacheFile, Encoding.UTF8);
                    try { File.Delete(cacheFile); } catch { }
                }
                string url = "https://ddragon.leagueoflegends.com/cdn/" + patchVer + "/data/en_US/runesReforged.json";
                string content = DownloadHttpString(url, 7000);
                if (!string.IsNullOrEmpty(content) && (content.StartsWith("[") || content.StartsWith("{")))
                {
                    try { File.WriteAllText(cacheFile, content, Utf8NoBom); } catch { }
                    return content;
                }
            }
            catch { }
            return "[]";
        }

        #endregion
    }
    /// <summary>
    /// Live connection to the League client's event WebSocket (wss://127.0.0.1:port/).
    /// Pushes gameflow / lobby / champ-select changes to the page the moment they happen,
    /// instead of the page polling every few seconds.
    /// </summary>
    internal class LcuEventSocket
    {
        private readonly Action<string> _post;
        private readonly Action<string> _onPhase;
        private volatile bool _running;
        private Thread _thread;
        private System.Net.WebSockets.ClientWebSocket _ws;
        private readonly JavaScriptSerializer _ser = new JavaScriptSerializer();
        private bool _lastConnected = false;
        private string _lastPhase = null;
        private DateTime _lastChampSelectPost = DateTime.MinValue;
        private DateTime _lastLobbyPost = DateTime.MinValue;

        private static readonly string[] Subscriptions = new[]
        {
            "OnJsonApiEvent_lol-gameflow_v1_gameflow-phase",
            "OnJsonApiEvent_lol-champ-select_v1_session",
            "OnJsonApiEvent_lol-lobby_v2_lobby"
        };

        public LcuEventSocket(Action<string> post, Action<string> onPhase)
        {
            _post = post;
            _onPhase = onPhase;
            _ser.MaxJsonLength = 20971520;
        }

        public bool IsConnected { get { return _lastConnected; } }

        // Set LOC_DEBUG_LCU=1 to write connection diagnostics to %TEMP%\loc_lcu_events.log
        private static readonly bool DebugLog = Environment.GetEnvironmentVariable("LOC_DEBUG_LCU") == "1";
        private static void Log(string text)
        {
            if (!DebugLog) return;
            try { File.AppendAllText(Path.Combine(Path.GetTempPath(), "loc_lcu_events.log"), DateTime.Now.ToString("HH:mm:ss.fff") + " " + text + Environment.NewLine); } catch { }
        }

        public void Start()
        {
            if (_running) return;
            _running = true;
            _thread = new Thread(Run);
            _thread.IsBackground = true;
            _thread.Name = "LCU event socket";
            _thread.Start();
        }

        public void Stop()
        {
            _running = false;
            try
            {
                var ws = _ws;
                if (ws != null) ws.Abort();
            }
            catch { }
        }

        public void RepostState()
        {
            PostConnection(_lastConnected, true);
            if (_lastConnected && _lastPhase != null) PostEvent("gameflow-phase", _lastPhase);
        }

        private void Run()
        {
            while (_running)
            {
                try
                {
                    string lockfile = MainForm.FindLockfile();
                    if (string.IsNullOrEmpty(lockfile))
                    {
                        PostConnection(false, false);
                        SleepWhileRunning(3000);
                        continue;
                    }

                    string lockContent;
                    using (var fs = new FileStream(lockfile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                    using (var sr = new StreamReader(fs, Encoding.UTF8))
                    {
                        lockContent = sr.ReadToEnd();
                    }
                    string[] parts = lockContent.Split(new char[] { ':' }, 5);
                    int port;
                    if (parts.Length < 4 || !int.TryParse(parts[2], out port))
                    {
                        SleepWhileRunning(2000);
                        continue;
                    }
                    string password = parts[3];
                    string authToken = Convert.ToBase64String(Encoding.ASCII.GetBytes("riot:" + password));

                    RunSession(port, authToken);
                }
                catch (Exception ex) { Log("loop error: " + ex); }

                PostConnection(false, false);
                SleepWhileRunning(2000);
            }
        }

        // authToken is the base64 "riot:password" value (LcuGet adds the "Basic " prefix itself).
        private void RunSession(int port, string authToken)
        {
            string auth = "Basic " + authToken;
            using (var ws = new System.Net.WebSockets.ClientWebSocket())
            {
                _ws = ws;
                try
                {
                    ws.Options.SetRequestHeader("Authorization", auth);
                    ws.Options.KeepAliveInterval = TimeSpan.FromSeconds(20);
                    if (!ws.ConnectAsync(new Uri("wss://127.0.0.1:" + port + "/"), CancellationToken.None).Wait(6000)) return;
                    if (ws.State != System.Net.WebSockets.WebSocketState.Open) return;

                    foreach (string ev in Subscriptions)
                    {
                        byte[] sub = Encoding.UTF8.GetBytes("[5, \"" + ev + "\"]");
                        ws.SendAsync(new ArraySegment<byte>(sub), System.Net.WebSockets.WebSocketMessageType.Text, true, CancellationToken.None).Wait(3000);
                    }

                    PostConnection(true, false);

                    // Seed the current phase so the page is correct right after connecting.
                    try
                    {
                        string phaseJson = MainForm.LcuGet("https://127.0.0.1:" + port + "/lol-gameflow/v1/gameflow-phase", authToken, 2500);
                        if (!string.IsNullOrEmpty(phaseJson)) HandlePhase(phaseJson.Trim().Trim('"'));
                    }
                    catch { }

                    var buffer = new byte[64 * 1024];
                    var ms = new MemoryStream();
                    while (_running && ws.State == System.Net.WebSockets.WebSocketState.Open)
                    {
                        var recv = ws.ReceiveAsync(new ArraySegment<byte>(buffer), CancellationToken.None);
                        recv.Wait();
                        var res = recv.Result;
                        if (res.MessageType == System.Net.WebSockets.WebSocketMessageType.Close) break;
                        ms.Write(buffer, 0, res.Count);
                        if (!res.EndOfMessage) continue;

                        string text = Encoding.UTF8.GetString(ms.ToArray());
                        ms.SetLength(0);
                        if (text.Length > 0) HandleMessage(text);
                    }
                    Log("session ended, state=" + ws.State);
                }
                catch (Exception ex) { Log("session error: " + ex); }
                finally
                {
                    _ws = null;
                }
            }
        }

        private void HandleMessage(string text)
        {
            object[] arr;
            try { arr = _ser.Deserialize<object[]>(text); }
            catch { return; }
            if (arr == null || arr.Length < 3) return;
            if (Convert.ToInt32(arr[0]) != 8) return;

            string eventName = arr[1] as string ?? "";
            var payload = arr[2] as Dictionary<string, object>;
            if (payload == null) return;
            object data = payload.ContainsKey("data") ? payload["data"] : null;
            string eventType = payload.ContainsKey("eventType") ? Convert.ToString(payload["eventType"]) : "";

            if (eventName.EndsWith("gameflow-phase"))
            {
                HandlePhase(eventType == "Delete" ? "None" : Convert.ToString(data));
            }
            else if (eventName.EndsWith("champ-select_v1_session"))
            {
                if (eventType == "Delete") { PostEvent("champ-select-ended", null); return; }
                // Champ select fires many updates per second (hovers, timers): throttle.
                if ((DateTime.UtcNow - _lastChampSelectPost).TotalMilliseconds < 900) return;
                _lastChampSelectPost = DateTime.UtcNow;
                PostEvent("champ-select-update", null);
            }
            else if (eventName.EndsWith("lobby_v2_lobby"))
            {
                if ((DateTime.UtcNow - _lastLobbyPost).TotalMilliseconds < 700) return;
                _lastLobbyPost = DateTime.UtcNow;
                PostEvent("lobby-update", eventType == "Delete" ? "deleted" : "updated");
            }
        }

        private void HandlePhase(string phase)
        {
            if (string.IsNullOrEmpty(phase)) phase = "None";
            if (phase == _lastPhase) return;
            _lastPhase = phase;
            PostEvent("gameflow-phase", phase);
            try { if (_onPhase != null) _onPhase(phase); } catch { }
        }

        private void PostConnection(bool connected, bool force)
        {
            if (!force && connected == _lastConnected) return;
            _lastConnected = connected;
            if (!connected) _lastPhase = null;
            _post(_ser.Serialize(new Dictionary<string, object>
            {
                { "lcuEvent", "connection" },
                { "connected", connected }
            }));
        }

        private void PostEvent(string name, string value)
        {
            _post(_ser.Serialize(new Dictionary<string, object>
            {
                { "lcuEvent", name },
                { "value", value }
            }));
        }

        private void SleepWhileRunning(int ms)
        {
            int waited = 0;
            while (_running && waited < ms)
            {
                Thread.Sleep(200);
                waited += 200;
            }
        }
    }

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
            public string Champ = "", Name = "", Rank = "", Stat = "";
            public List<OverlayTag> Tags = new List<OverlayTag>();
        }

        private const int HotkeyId = 0x4C4F;
        private const int PanelWidth = 700;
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
            _timer.Start();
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
            catch { }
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
                        try { if (td.ContainsKey("c") && td["c"] != null) c = ColorTranslator.FromHtml(td["c"].ToString()); } catch { }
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
            catch { }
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
                    g.DrawString(r.Champ, _fontBold, champBrush, cx, ry);
                    float cw = g.MeasureString(r.Champ, _fontBold).Width;
                    g.DrawString(r.Name, _font, nameBrush, new RectangleF(cx + cw, ry + 1.5f, Math.Max(10, w - cw - 100), 16));
                    var rs = g.MeasureString(r.Rank, _font);
                    g.DrawString(r.Rank, _font, rankBrush, x + w - rs.Width, ry + 1.5f);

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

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
[assembly: AssemblyCopyright("Copyright © Venomasa 2026")]
[assembly: AssemblyTrademark("")]
[assembly: AssemblyCulture("")]
[assembly: ComVisible(false)]
[assembly: AssemblyVersion("0.9.2.0")]
[assembly: AssemblyFileVersion("0.9.2.0")]

namespace LoLRandomizer
{
    public partial class MainForm : Form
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
        private static int _userDataSaves;
        private LcuEventSocket _lcuEvents;
        private GameOverlayForm _overlay;

        // UI thread only.
        private GameOverlayForm EnsureOverlay()
        {
            if (_overlay == null || _overlay.IsDisposed)
            {
                _overlay = new GameOverlayForm();
                _overlay.Pressed = (action, value) => PostToWeb(new JavaScriptSerializer().Serialize(new Dictionary<string, object> { { "overlayAction", action }, { "value", value } }));
            }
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
                    this.BeginInvoke((Action)delegate { try { EnsureOverlay().SetPhase(p); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); } });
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
                    catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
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
                    catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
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
            // Most requests of the page wait for a server. With one thread per core the next ones stood in line.
            int workers, ports;
            ThreadPool.GetMinThreads(out workers, out ports);
            ThreadPool.SetMinThreads(Math.Max(workers, 32), ports);

            try
            {
                ServicePoint sp = ServicePointManager.FindServicePoint(new Uri("https://mcp-api.op.gg/mcp"));
                sp.ConnectionLeaseTimeout = 120000;
                sp.MaxIdleTime = 120000;
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

            _updater = CreateUpdater();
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
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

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
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            }

            LoadEmbeddedHtml();

            _webView = new WebView2();
            _webView.Dock = DockStyle.Fill;
            KeepEdges();
            _webView.DefaultBackgroundColor = Color.FromArgb(1, 10, 19);
            this.Controls.Add(_webView);

            StartFallbackHttpServer();
            SetUpBackground();
            RestoreFullScreen();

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
            SingleInstance.Accept(this.Handle);
            if (this.Icon != null)
            {
                try
                {
                    SendMessageIcon(this.Handle, WM_SETICON, (IntPtr)ICON_SMALL, this.Icon.Handle);
                    SendMessageIcon(this.Handle, WM_SETICON, (IntPtr)ICON_BIG, this.Icon.Handle);
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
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
            if (OnEdge(ref m)) return;
            base.WndProc(ref m);
            if (m.Msg == SingleInstance.ShowMessage && _tray != null) ShowAgain(true); // the app was opened a second time
            if (m.Msg == WM_DISPLAYCHANGE && this.IsHandleCreated) this.BeginInvoke((Action)OnScreensChanged);

            // Allow border resizing on borderless form
            if (m.Msg == WM_NCHITTEST && (int)m.Result == 1 && !_fullScreen) // HTCLIENT
            {
                Point p = this.PointToClient(new Point(m.LParam.ToInt32()));
                int border = 16; // only EdgeWidth of it is outside the page; the rest makes the corners easy to catch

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
                // DevTools (F12) only for development: LOC_DEVTOOLS=1 or the remote debug port.
                _webView.CoreWebView2.Settings.AreDevToolsEnabled =
                    Environment.GetEnvironmentVariable("LOC_DEVTOOLS") == "1" || !string.IsNullOrEmpty(debugPort);
                _webView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
                _webView.CoreWebView2.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Low;

                // v0.7.1: Image asset local disk caching filter
                try
                {
                    foreach (string host in ImageHosts)
                        _webView.CoreWebView2.AddWebResourceRequestedFilter("https://" + host + "/*", CoreWebView2WebResourceContext.Image);
                    _webView.CoreWebView2.WebResourceRequested += OnWebResourceRequested;
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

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
                            ProcessRights.OpenLink(uri);
                        }
                    }
                    catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                };

                _webView.CoreWebView2.WebMessageReceived += OnWebMessageReceived;
                _webView.CoreWebView2.ProcessFailed += OnBrowserFailed;
                ThreadPool.QueueUserWorkItem(delegate { TrimImageCache(); TrimWikiCache(); });

                // The window only ever shows the app's own page. Any other navigation (a stray
                // link, injected content, a redirect) opens in the default browser instead, so
                // no outside page can load here and reach the native bridge.
                _webView.CoreWebView2.NavigationStarting += delegate (object s, CoreWebView2NavigationStartingEventArgs args)
                {
                    string target = args.Uri ?? "";
                    if (IsAppPageUri(target)) return;
                    args.Cancel = true;
                    if (IsSafeWebUrl(target))
                    {
                        try { ProcessRights.OpenLink(target); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                    }
                };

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
                    catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                }

                if (File.Exists(localPath))
                {
                    _appPageUri = new Uri(localPath).AbsoluteUri;
                    _webView.CoreWebView2.Navigate(_appPageUri);
                }
                else if (_embeddedHtml != null && _embeddedHtml.Length > 0)
                {
                    string html = Encoding.UTF8.GetString(_embeddedHtml);
                    _appPageIsString = true;
                    _webView.CoreWebView2.NavigateToString(html);
                }
                else
                {
                    _appPageIsString = true;
                    _webView.CoreWebView2.NavigateToString("<html><body style='background:#010a13;color:#f0e6d3;font-family:sans-serif;'><h3>League of Customs: index.html not found.</h3></body></html>");
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show("Failed to initialize WebView2: " + ex.Message, "League of Customs", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        // The app's own page: a file URI (without #fragment or ?query), or the in-memory page.
        private string _appPageUri;
        private bool _appPageIsString;

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (StaysInBackground(e)) return;
            _isRunning = false;
            EndBackground();
            try { if (_lcuEvents != null) _lcuEvents.Stop(); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            try { if (_overlay != null && !_overlay.IsDisposed) _overlay.Dispose(); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            try
            {
                if (_fallbackListener != null && _fallbackListener.IsListening)
                {
                    _fallbackListener.Stop();
                    _fallbackListener.Close();
                }
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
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
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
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
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

        private byte[] GetHtmlBytes()
        {
            string localPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "index.html");
            if (File.Exists(localPath))
            {
                try { return File.ReadAllBytes(localPath); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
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
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
        }

    }
}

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
    /// <summary>
    /// Live connection to the League client's event WebSocket (wss://127.0.0.1:port/).
    /// Pushes gameflow / lobby / champ-select changes to the page the moment they happen,
    /// instead of the page polling every few seconds.
    /// </summary>
    internal class LcuEventSocket
    {
        private readonly Action<string> _post;
        private readonly Action<string> _onPhase;
        private readonly Action<int> _onClient; // process id of the client, at every connection
        private volatile bool _running;
        private Thread _thread;
        private System.Net.WebSockets.ClientWebSocket _ws;
        private readonly JavaScriptSerializer _ser = new JavaScriptSerializer();
        private bool _lastConnected = false;
        private string _lastPhase = null;
        private readonly Throttle _champSelect = new Throttle(900), _lobby = new Throttle(700);

        // Champ select and the lobby send many updates a second (hovers, timers, people joining): one is passed on at
        // a time. The last one of a burst, often your lock-in, still arrives a moment later.
        private class Throttle
        {
            private readonly int _ms;
            private DateTime _last = DateTime.MinValue;
            private int _waiting; // 1 while a held back update is on its way
            public Throttle(int ms) { _ms = ms; }

            public void Pass(Action post, Func<bool> stillWanted)
            {
                if ((DateTime.UtcNow - _last).TotalMilliseconds >= _ms)
                {
                    _last = DateTime.UtcNow;
                    post();
                    return;
                }
                if (Interlocked.Exchange(ref _waiting, 1) == 1) return;
                Task.Delay(_ms).ContinueWith(x =>
                {
                    Interlocked.Exchange(ref _waiting, 0);
                    _last = DateTime.UtcNow;
                    if (stillWanted()) post();
                });
            }
        }

        private static readonly string[] Subscriptions = new[]
        {
            "OnJsonApiEvent_lol-gameflow_v1_gameflow-phase",
            "OnJsonApiEvent_lol-champ-select_v1_session",
            "OnJsonApiEvent_lol-lobby_v2_lobby"
        };

        public LcuEventSocket(Action<string> post, Action<string> onPhase, Action<int> onClient)
        {
            _post = post;
            _onPhase = onPhase;
            _onClient = onClient;
            _ser.MaxJsonLength = 20971520;
        }

        public bool IsConnected { get { return _lastConnected; } }

        // Set LOC_DEBUG_LCU=1 to write connection diagnostics to %TEMP%\loc_lcu_events.log
        private static readonly bool DebugLog = Environment.GetEnvironmentVariable("LOC_DEBUG_LCU") == "1";
        private static void Log(string text)
        {
            if (!DebugLog) return;
            try { File.AppendAllText(Path.Combine(Path.GetTempPath(), "loc_lcu_events.log"), DateTime.Now.ToString("HH:mm:ss.fff") + " " + text + Environment.NewLine); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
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
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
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
                    int port, pid;
                    if (parts.Length < 4 || !int.TryParse(parts[2], out port))
                    {
                        SleepWhileRunning(2000);
                        continue;
                    }
                    string password = parts[3];
                    string authToken = Convert.ToBase64String(Encoding.ASCII.GetBytes("riot:" + password));

                    int.TryParse(parts[1], out pid);
                    RunSession(port, authToken, pid);
                }
                catch (Exception ex) { Log("loop error: " + ex); }

                PostConnection(false, false);
                SleepWhileRunning(2000);
            }
        }

        // authToken is the base64 "riot:password" value (LcuGet adds the "Basic " prefix itself).
        private void RunSession(int port, string authToken, int pid)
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
                    _onClient(pid);

                    // Seed the current phase so the page is correct right after connecting.
                    try
                    {
                        string phaseJson = MainForm.LcuGet("https://127.0.0.1:" + port + "/lol-gameflow/v1/gameflow-phase", authToken, 2500);
                        if (!string.IsNullOrEmpty(phaseJson)) HandlePhase(phaseJson.Trim().Trim('"'));
                    }
                    catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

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
                _champSelect.Pass(() => PostEvent("champ-select-update", null), () => _running && _lastPhase == "ChampSelect");
            }
            else if (eventName.EndsWith("lobby_v2_lobby"))
            {
                _lobby.Pass(() => PostEvent("lobby-update", null), () => _running && _lastConnected);
            }
        }

        private void HandlePhase(string phase)
        {
            if (string.IsNullOrEmpty(phase)) phase = "None";
            if (phase == _lastPhase) return;
            _lastPhase = phase;
            PostEvent("gameflow-phase", phase);
            try { if (_onPhase != null) _onPhase(phase); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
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
            _post(new JavaScriptSerializer().Serialize(new Dictionary<string, object>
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
}

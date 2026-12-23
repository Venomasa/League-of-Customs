// ProxyAuth: per-install tokens for the Cloudflare Worker proxy.
// The old shared token ships inside every copy of the app, so anyone can read it. Each install
// now registers once (POST /api/register) and keeps its own signed token, which the Worker can
// rate-limit and revoke on its own. The shared token is still sent so that Workers which were
// not redeployed yet keep working.
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Text;
using System.Web.Script.Serialization;

namespace LoLRandomizer
{
    internal static class ProxyAuth
    {
        private static readonly object _lock = new object();
        private static Dictionary<string, string> _tokens;
        // Proxy base -> time of the last failed registration, so a Worker without registration
        // (or no network) costs one quick try per 10 minutes, not one per request.
        private static readonly Dictionary<string, DateTime> _lastFailure = new Dictionary<string, DateTime>();
        private static readonly TimeSpan RetryAfter = TimeSpan.FromMinutes(10);

        private static string TokenFile
        {
            get
            {
                string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                return Path.Combine(Path.Combine(localAppData, "LeagueOfCustoms"), "proxy_tokens.json");
            }
        }

        private static string KeyFor(string proxyBase)
        {
            return (proxyBase ?? "").Trim().TrimEnd('/').ToLowerInvariant();
        }

        public static void Apply(HttpWebRequest req, string proxyBase)
        {
            req.ReadWriteTimeout = MainForm.StalledAfterMs;
            req.Headers["X-Customs-Token"] = MainForm.CUSTOMS_CLIENT_TOKEN;
            req.Headers["X-Customs-Client"] = "LeagueOfCustoms";
            string token = GetToken(proxyBase);
            if (!string.IsNullOrEmpty(token)) req.Headers["X-Customs-Install"] = token;
        }

        // Like req.GetResponse(), but forgets the install token when the Worker rejects it,
        // so the next request registers again (for example after the Worker secret was rotated).
        public static HttpWebResponse GetResponse(HttpWebRequest req, string proxyBase)
        {
            try
            {
                return (HttpWebResponse)req.GetResponse();
            }
            catch (WebException ex)
            {
                HttpWebResponse r = ex.Response as HttpWebResponse;
                if (r != null && r.StatusCode == HttpStatusCode.Forbidden && !string.IsNullOrEmpty(req.Headers["X-Customs-Install"]))
                {
                    Forget(proxyBase);
                    AppLog.Warn("ProxyAuth", "Worker rejected the install token; it will register again.");
                }
                throw;
            }
        }

        public static bool HasToken(string proxyBase)
        {
            return !string.IsNullOrEmpty(GetToken(proxyBase));
        }

        public static string GetToken(string proxyBase)
        {
            string key = KeyFor(proxyBase);
            if (key.Length == 0) return null;
            lock (_lock)
            {
                LoadLocked();
                string existing;
                if (_tokens.TryGetValue(key, out existing) && !string.IsNullOrEmpty(existing)) return existing;
                DateTime failedAt;
                if (_lastFailure.TryGetValue(key, out failedAt) && DateTime.UtcNow - failedAt < RetryAfter) return null;
            }

            string token = Register(key);
            lock (_lock)
            {
                if (string.IsNullOrEmpty(token))
                {
                    _lastFailure[key] = DateTime.UtcNow;
                    return null;
                }
                _tokens[key] = token;
                SaveLocked();
            }
            return token;
        }

        private static void Forget(string proxyBase)
        {
            string key = KeyFor(proxyBase);
            lock (_lock)
            {
                LoadLocked();
                if (_tokens.Remove(key)) SaveLocked();
            }
        }

        private static string Register(string key)
        {
            try
            {
                string installId = Guid.NewGuid().ToString("N");
                byte[] body = Encoding.UTF8.GetBytes("{\"installId\":\"" + installId + "\"}");
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(key + "/api/register");
                req.Method = "POST";
                req.ContentType = "application/json; charset=utf-8";
                req.UserAgent = "LeagueOfCustoms/1.0";
                req.Timeout = 8000;
                req.Proxy = null;
                req.ContentLength = body.Length;
                req.Headers["X-Customs-Client"] = "LeagueOfCustoms";
                // Older Workers check the shared token before routing; with it they answer 404.
                req.Headers["X-Customs-Token"] = MainForm.CUSTOMS_CLIENT_TOKEN;
                using (Stream s = req.GetRequestStream()) s.Write(body, 0, body.Length);
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                using (StreamReader reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    var dict = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(reader.ReadToEnd());
                    object tok;
                    if (dict != null && dict.TryGetValue("token", out tok) && tok is string && ((string)tok).StartsWith(installId + "."))
                    {
                        AppLog.Info("ProxyAuth", "Registered this install with the proxy.");
                        return (string)tok;
                    }
                }
            }
            catch (WebException ex)
            {
                HttpWebResponse r = ex.Response as HttpWebResponse;
                // 404 = an older Worker without registration: expected, keep using the shared token.
                if (r == null || r.StatusCode != HttpStatusCode.NotFound) AppLog.Swallowed(ex);
            }
            catch (Exception ex)
            {
                AppLog.Swallowed(ex);
            }
            return null;
        }

        private static void LoadLocked()
        {
            if (_tokens != null) return;
            _tokens = new Dictionary<string, string>();
            try
            {
                if (!File.Exists(TokenFile)) return;
                var loaded = new JavaScriptSerializer().Deserialize<Dictionary<string, string>>(File.ReadAllText(TokenFile, Encoding.UTF8));
                if (loaded != null) foreach (var kv in loaded) _tokens[KeyFor(kv.Key)] = kv.Value;
            }
            catch (Exception ex)
            {
                AppLog.Swallowed(ex);
            }
        }

        private static void SaveLocked()
        {
            try
            {
                string path = TokenFile;
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                string tmp = path + ".tmp";
                File.WriteAllText(tmp, new JavaScriptSerializer().Serialize(_tokens), Encoding.UTF8);
                if (File.Exists(path)) File.Replace(tmp, path, null);
                else File.Move(tmp, path);
            }
            catch (Exception ex)
            {
                AppLog.Swallowed(ex);
            }
        }
    }
}

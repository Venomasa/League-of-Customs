// AppLog: a small, thread-safe log file for the host.
// %LOCALAPPDATA%\LeagueOfCustoms\logs\app.log, rotated to app.old.log at 1 MB.
// Swallowed() replaces empty catch blocks: it records where the error happened, but each
// call site is written at most a few times per run so a failing poll loop cannot flood the file.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.CompilerServices;
using System.Text;

namespace LoLRandomizer
{
    internal static class AppLog
    {
        private const long MaxBytes = 1024 * 1024;
        private const int MaxPerSite = 3;
        private static readonly object _lock = new object();
        private static readonly Dictionary<string, int> _siteCounts = new Dictionary<string, int>();
        private static string _dir;
        private static bool _disabled;

        public static string LogDirectory
        {
            get
            {
                if (_dir == null)
                {
                    string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                    _dir = Path.Combine(Path.Combine(localAppData, "LeagueOfCustoms"), "logs");
                }
                return _dir;
            }
        }

        public static string LogPath { get { return Path.Combine(LogDirectory, "app.log"); } }

        public static void Info(string area, string message) { Write("INFO", area, message); }
        public static void Warn(string area, string message) { Write("WARN", area, message); }

        public static void Error(string area, Exception ex)
        {
            Write("ERROR", area, ex == null ? "(null exception)" : ex.ToString());
        }

        // Use in place of an empty catch block: catch (Exception ex) { AppLog.Swallowed(ex); }
        public static void Swallowed(Exception ex,
            [CallerMemberName] string member = "",
            [CallerFilePath] string file = "",
            [CallerLineNumber] int line = 0)
        {
            string site = Path.GetFileName(file) + ":" + line;
            int count;
            lock (_lock)
            {
                _siteCounts.TryGetValue(site, out count);
                count++;
                _siteCounts[site] = count;
            }
            if (count > MaxPerSite) return;
            string text = (ex == null ? "(unknown)" : ex.GetType().Name + ": " + OneLine(ex.Message));
            if (count == MaxPerSite) text += "  [further errors from this line are not logged this run]";
            Write("DEBUG", member + " @" + site, text);
        }

        // Called for the JS side (bridge command "log-js-error"); same per-message limit.
        public static void FromWeb(string message)
        {
            if (string.IsNullOrEmpty(message)) return;
            if (message.Length > 2000) message = message.Substring(0, 2000) + "...";
            string key = "web:" + (message.Length > 120 ? message.Substring(0, 120) : message);
            int count;
            lock (_lock)
            {
                _siteCounts.TryGetValue(key, out count);
                count++;
                _siteCounts[key] = count;
            }
            if (count > MaxPerSite) return;
            Write("JS", "web", message);
        }

        private static string OneLine(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Replace("\r", " ").Replace("\n", " ");
        }

        private static void Write(string level, string area, string message)
        {
            if (_disabled) return;
            string entry = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff") + " [" + level + "] " + area + ": " + message + Environment.NewLine;
            lock (_lock)
            {
                try
                {
                    Directory.CreateDirectory(LogDirectory);
                    string path = LogPath;
                    FileInfo fi = new FileInfo(path);
                    if (fi.Exists && fi.Length > MaxBytes)
                    {
                        string old = Path.Combine(LogDirectory, "app.old.log");
                        if (File.Exists(old)) File.Delete(old);
                        File.Move(path, old);
                    }
                    File.AppendAllText(path, entry, Encoding.UTF8);
                }
                catch (UnauthorizedAccessException)
                {
                    _disabled = true; // the folder is not writable; stop trying
                }
                catch (IOException)
                {
                    // another instance holds the file for a moment; drop this line
                }
            }
        }
    }
}

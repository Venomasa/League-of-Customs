using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace LoLRandomizer
{
    // Windows keeps every key press from a normal program while an administrator's window is in front.
    // When League runs as administrator, the overlay keys only work if this app does too. The user decides:
    // the app never asks for it by itself before it was switched on (overlay_settings.js).
    internal static class ProcessRights
    {
        [DllImport("kernel32.dll", SetLastError = true)] private static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
        [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
        [DllImport("advapi32.dll", SetLastError = true)] private static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
        [DllImport("advapi32.dll", SetLastError = true)] private static extern bool GetTokenInformation(IntPtr token, int kind, IntPtr data, int size, out int needed);
        [DllImport("advapi32.dll")] private static extern IntPtr GetSidSubAuthority(IntPtr sid, uint index);
        [DllImport("advapi32.dll")] private static extern IntPtr GetSidSubAuthorityCount(IntPtr sid);

        private const uint QueryLimited = 0x1000, TokenQuery = 0x8;
        private const int AccessDenied = 5, IntegrityLevel = 25, High = 0x3000;
        public const string RestartArg = "--restarted";

        private static readonly Lazy<bool> _elevated = new Lazy<bool>(() => LevelOf(Process.GetCurrentProcess().Id) >= High);
        public static bool Elevated { get { return _elevated.Value; } }

        // The integrity level of a program. One this app may not even ask about is above it. -1: not known.
        private static int LevelOf(int pid)
        {
            IntPtr process = OpenProcess(QueryLimited, false, pid), token = IntPtr.Zero, data = IntPtr.Zero;
            if (process == IntPtr.Zero) return Marshal.GetLastWin32Error() == AccessDenied ? High : -1;
            try
            {
                if (!OpenProcessToken(process, TokenQuery, out token)) return Marshal.GetLastWin32Error() == AccessDenied ? High : -1;
                int size;
                GetTokenInformation(token, IntegrityLevel, IntPtr.Zero, 0, out size);
                if (size <= 0) return -1;
                data = Marshal.AllocHGlobal(size);
                if (!GetTokenInformation(token, IntegrityLevel, data, size, out size)) return -1;
                IntPtr sid = Marshal.ReadIntPtr(data);
                return Marshal.ReadInt32(GetSidSubAuthority(sid, (uint)(Marshal.ReadByte(GetSidSubAuthorityCount(sid)) - 1)));
            }
            finally
            {
                if (data != IntPtr.Zero) Marshal.FreeHGlobal(data);
                if (token != IntPtr.Zero) CloseHandle(token);
                CloseHandle(process);
            }
        }

        // The client starts the game with its own rights, so the client is asked and the game is left alone.
        public static bool LeagueKeepsKeys()
        {
            if (Elevated) return false;
            string test = Environment.GetEnvironmentVariable("LOC_OVERLAY_TEST_CLIENT");
            foreach (string name in test != null ? new[] { test } : new[] { "LeagueClient", "LeagueClientUx" })
            {
                foreach (var p in Process.GetProcessesByName(name))
                    using (p) if (LevelOf(p.Id) >= High) return true;
            }
            return false;
        }

        // ---- running as administrator ----
        private static string FlagFile
        {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LeagueOfCustoms", "run_as_admin.txt"); }
        }

        public static bool Always { get { return File.Exists(FlagFile); } }

        public static void SetAlways(bool on)
        {
            if (!on) { File.Delete(FlagFile); return; }
            Directory.CreateDirectory(Path.GetDirectoryName(FlagFile));
            File.WriteAllText(FlagFile, "The app starts as administrator while this file is here (Settings, Overlay).");
        }

        // Starts the app again as administrator, after Windows asked the user. False: they said no.
        // The new one waits for the processes given: two copies cannot share the page's data folder.
        public static bool StartElevated(params int[] waitFor)
        {
            try
            {
                using (Process.Start(new ProcessStartInfo(Application.ExecutablePath, RestartArg + " " + string.Join(" ", waitFor) + (Environment.CommandLine.Contains(AutoStart.BackgroundArg) && waitFor.Length == 0 ? " " + AutoStart.BackgroundArg : "")) { UseShellExecute = true, Verb = "runas", WorkingDirectory = AppDomain.CurrentDomain.BaseDirectory })) { }
                return true;
            }
            catch (Win32Exception ex)
            {
                AppLog.Info("rights", "Not started as administrator: " + ex.Message);
                return false;
            }
        }

        // First thing at the start. True: another copy takes over, this one ends.
        public static bool HandOver(string[] args)
        {
            int at = Array.IndexOf(args, RestartArg);
            if (at < 0) return Always && !Elevated && StartElevated();
            for (int i = at + 1; i < args.Length; i++)
            {
                int pid;
                if (!int.TryParse(args[i], out pid)) continue;
                try { using (var p = Process.GetProcessById(pid)) p.WaitForExit(8000); }
                catch (ArgumentException) { } // already gone
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            }
            return false;
        }

        // Links open in the browser with the user's normal rights: the desktop starts it, not this app.
        public static void OpenLink(string url)
        {
            Uri uri;
            if (Elevated && Uri.TryCreate(url, UriKind.Absolute, out uri)) Process.Start(new ProcessStartInfo("explorer.exe", "\"" + uri.AbsoluteUri.Replace("\"", "%22") + "\"") { UseShellExecute = true });
            else Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
        }
    }
}

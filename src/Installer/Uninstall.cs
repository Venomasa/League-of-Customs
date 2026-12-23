using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("League of Customs Uninstaller")]
[assembly: AssemblyDescription("League of Customs Uninstaller")]
[assembly: AssemblyCompany("Venomasa")]
[assembly: AssemblyProduct("League of Customs")]
[assembly: AssemblyCopyright("Copyright © Venomasa 2026")]
[assembly: AssemblyVersion("0.8.8.0")]
[assembly: AssemblyFileVersion("0.8.8.0")]

namespace LeagueOfCustoms.Installer
{
    static class Uninstaller
    {
        // Kept beside the program by the app itself.
        static readonly string[] AppFolders = { @"cache\images", @"cache\patches", @"cache\profiles", @"cache\universe-stories", @"cache\wiki" };

        static bool HoldsSource(string dir)
        {
            string git = Path.Combine(dir, ".git");
            return Directory.Exists(git) || File.Exists(git);
        }

        // Only what the installer wrote (its list) and the app's own cache: the folder may hold other things.
        internal static void RemoveInstalledFiles(string dir)
        {
            string list = Path.Combine(dir, "installed_files.txt");
            if (HoldsSource(dir) || !File.Exists(list)) return;
            string root = Path.GetFullPath(dir).TrimEnd('\\') + "\\";
            var folders = new System.Collections.Generic.HashSet<string>(StringComparer.OrdinalIgnoreCase) { root + "cache" };
            foreach (string name in File.ReadAllLines(list))
            {
                if (name.Trim().Length == 0 || name.Equals("Uninstall.exe", StringComparison.OrdinalIgnoreCase)) continue;
                try
                {
                    string file = Path.GetFullPath(Path.Combine(dir, name));
                    if (!file.StartsWith(root, StringComparison.OrdinalIgnoreCase)) continue;
                    File.Delete(file);
                    for (string up = Path.GetDirectoryName(file); up.Length > root.Length; up = Path.GetDirectoryName(up)) folders.Add(up);
                }
                catch { }
            }
            try { File.Delete(Path.Combine(dir, "crash.log")); } catch { }
            foreach (string name in AppFolders)
            {
                try { if (Directory.Exists(Path.Combine(dir, name))) Directory.Delete(Path.Combine(dir, name), true); } catch { }
            }
            // Deepest first; a folder with something else in it stays.
            var deep = new System.Collections.Generic.List<string>(folders);
            deep.Sort((a, b) => b.Length.CompareTo(a.Length));
            foreach (string folder in deep)
            {
                try { if (Directory.Exists(folder)) Directory.Delete(folder, false); } catch { }
            }
        }

        [STAThread]
        static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            var result = MessageBox.Show(
                "Are you sure you want to uninstall League of Customs?",
                "Uninstall League of Customs",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Question);

            if (result != DialogResult.Yes) return;

            try
            {
                // Close running instance
                foreach (var p in Process.GetProcessesByName("LeagueOfCustoms"))
                {
                    try { p.Kill(); p.WaitForExit(3000); } catch { }
                }

                // Remove Desktop shortcut
                string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                string deskShortcut = Path.Combine(desktop, "League of Customs.lnk");
                if (File.Exists(deskShortcut)) File.Delete(deskShortcut);

                // Remove Start Menu shortcut
                string startMenu = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
                string appStartFolder = Path.Combine(startMenu, "League of Customs");
                if (Directory.Exists(appStartFolder))
                {
                    Directory.Delete(appStartFolder, true);
                }

                // Remove "Start with Windows"
                try
                {
                    using (var run = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true))
                        if (run != null) run.DeleteValue("LeagueOfCustoms", false);
                }
                catch { }

                // Remove registry entry
                try
                {
                    using (var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall", true))
                    {
                        if (key != null)
                        {
                            key.DeleteSubKeyTree("LeagueOfCustoms", false);
                        }
                    }
                }
                catch { }

                // The files of the app. This program still runs, so a command removes it after it closed, and the folder
                // only when nothing is left in it.
                string installDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
                RemoveInstalledFiles(installDir);

                MessageBox.Show(
                    "League of Customs has been successfully uninstalled from your computer.",
                    "Uninstall Complete",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information);

                if (!HoldsSource(installDir))
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = "cmd.exe",
                        Arguments = string.Format("/C timeout /t 1 /nobreak > NUL & del /q \"{0}\\Uninstall.exe\" & rd \"{0}\"", installDir),
                        WorkingDirectory = Path.GetTempPath(),
                        WindowStyle = ProcessWindowStyle.Hidden,
                        CreateNoWindow = true
                    });
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show("An error occurred during uninstallation: " + ex.Message, "Uninstall Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }
    }
}

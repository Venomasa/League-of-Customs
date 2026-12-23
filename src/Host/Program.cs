// Program entry point: crash logging and app start.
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

namespace LoLRandomizer
{
    static class Program
    {
        [DllImport("shell32.dll", SetLastError = true)]
        private static extern void SetCurrentProcessExplicitAppUserModelID([MarshalAs(UnmanagedType.LPWStr)] string AppID);

        // Two copies cannot share the page's data. The one that runs shows its window instead.
        private static bool OtherCopyRuns(string[] args, int wait)
        {
            if (SingleInstance.Take(wait)) return false;
            if (Array.IndexOf(args, AutoStart.BackgroundArg) < 0) SingleInstance.ShowOther();
            return true;
        }

        [STAThread]
        static void Main()
        {
            try
            {
                SetCurrentProcessExplicitAppUserModelID("Venomasa.LeagueOfCustoms");
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

            AppDomain.CurrentDomain.UnhandledException += delegate (object s, UnhandledExceptionEventArgs e)
            {
                AppLog.Error("UnhandledException", e.ExceptionObject as Exception);
                try { File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "crash.log"), e.ExceptionObject != null ? e.ExceptionObject.ToString() : "Unknown crash"); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            };
            Application.ThreadException += delegate (object s, System.Threading.ThreadExceptionEventArgs e)
            {
                AppLog.Error("ThreadException", e.Exception);
                try { File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "crash.log"), e.Exception != null ? e.Exception.ToString() : "Unknown thread exception"); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            };
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            string[] args = Environment.GetCommandLineArgs();
            bool restarted = Array.IndexOf(args, ProcessRights.RestartArg) >= 0;
            if (!restarted && OtherCopyRuns(args, 0)) return;
            SingleInstance.Release(); // the copy that Windows starts as administrator takes it
            try
            {
                if (ProcessRights.HandOver(args)) return;
            }
            catch (Exception ex) { AppLog.Error("rights", ex); }
            if (OtherCopyRuns(args, restarted ? 8000 : 1000)) return;
            try
            {
                Application.Run(new MainForm());
                SingleInstance.Release();
            }
            catch (Exception ex)
            {
                AppLog.Error("Main", ex);
                try { File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "crash.log"), ex.ToString()); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            }
        }
    }
}

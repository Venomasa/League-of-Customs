using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace LoLRandomizer
{
    // The picture of a match, drawn by the page (js/match_image.js): "save|name|png in base64" or "copy|...".
    public partial class MainForm
    {
        private static readonly byte[] PngSignature = { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A };
        private const int MatchImageMaxBytes = 40 * 1024 * 1024;

        private static byte[] ReadPng(string base64)
        {
            if (string.IsNullOrEmpty(base64) || base64.Length > MatchImageMaxBytes / 3 * 4) return null;
            byte[] png;
            try { png = Convert.FromBase64String(base64); } catch (FormatException) { return null; }
            if (png.Length < 100) return null;
            for (int i = 0; i < PngSignature.Length; i++) if (png[i] != PngSignature[i]) return null;
            return png;
        }

        private static string MatchImageFileName(string name)
        {
            string clean = Regex.Replace(name ?? "", @"[^\w .\-]", "").Trim(' ', '.');
            if (clean.Length > 80) clean = clean.Substring(0, 80);
            return (clean.Length > 0 ? clean : "match") + ".png";
        }

        private void HandleMatchImage(string payload)
        {
            var result = new Dictionary<string, object> { { "matchImageType", "failed" } };
            try
            {
                string[] parts = payload.Split(new[] { '|' }, 3);
                byte[] png = parts.Length == 3 ? ReadPng(parts[2]) : null;
                if (png != null && parts[0] == "copy")
                {
                    using (var ms = new MemoryStream(png))
                    using (var bmp = new Bitmap(ms))
                    {
                        var data = new DataObject();
                        data.SetData("PNG", false, new MemoryStream(png)); // Discord and browsers take this one
                        data.SetImage(bmp);
                        Clipboard.SetDataObject(data, true, 5, 100);
                    }
                    result["matchImageType"] = "copied";
                }
                else if (png != null && parts[0] == "save")
                {
                    using (var dlg = new SaveFileDialog())
                    {
                        dlg.Title = "Save match image";
                        dlg.Filter = "PNG image|*.png";
                        dlg.DefaultExt = "png";
                        dlg.FileName = MatchImageFileName(parts[1]);
                        dlg.InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.MyPictures);
                        if (dlg.ShowDialog(this) == DialogResult.OK)
                        {
                            File.WriteAllBytes(dlg.FileName, png);
                            result["matchImageType"] = "saved";
                            result["file"] = Path.GetFileName(dlg.FileName);
                        }
                        else result["matchImageType"] = "cancelled";
                    }
                }
            }
            catch (Exception ex) { AppLog.Swallowed(ex); }
            PostToWeb(new JavaScriptSerializer().Serialize(result));
        }
    }
}

using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace LoLRandomizer
{
    // League icons for the overlay (champions, rank crests, items, runes): downloaded once, cached on disk.
    internal static class OverlayIcons
    {
        public static event Action Loaded;

        private static readonly Dictionary<string, Image> _icons = new Dictionary<string, Image>();
        private static readonly HashSet<string> _iconsLoading = new HashSet<string>();

        private static bool IsAllowedIconUrl(string url)
        {
            Uri u;
            if (!Uri.TryCreate(url, UriKind.Absolute, out u) || u.Scheme != Uri.UriSchemeHttps) return false;
            if (u.Host != "raw.communitydragon.org" && u.Host != "ddragon.leagueoflegends.com") return false;
            return u.AbsolutePath.EndsWith(".png", StringComparison.OrdinalIgnoreCase) || IsSvg(url);
        }

        // Riot's rank crests: Emerald has no PNG. They are one-color shapes, which is all DrawSvg can read.
        private static bool IsSvg(string url)
        {
            return url.IndexOf("/ranked-mini-crests/", StringComparison.Ordinal) > 0 && url.EndsWith(".svg", StringComparison.OrdinalIgnoreCase);
        }

        // null while it is loading; Loaded is raised (on a worker thread) when it is there.
        public static Image Get(string url)
        {
            if (string.IsNullOrEmpty(url) || !IsAllowedIconUrl(url)) return null;
            lock (_icons)
            {
                Image img;
                if (_icons.TryGetValue(url, out img)) return img;
                if (_iconsLoading.Contains(url)) return null;
                _iconsLoading.Add(url);
            }
            Task.Run(() =>
            {
                Image loaded = null;
                try { loaded = LoadIcon(url); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
                lock (_icons)
                {
                    if (loaded != null) _icons[url] = loaded; // a failed one is asked for again at the next redraw
                    _iconsLoading.Remove(url);
                }
                var done = Loaded;
                if (loaded != null && done != null) try { done(); } catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            });
            return null;
        }

        private static Image LoadIcon(string url)
        {
            string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LeagueOfCustoms", "overlay_icons");
            Directory.CreateDirectory(dir);
            string name;
            using (var sha = System.Security.Cryptography.SHA1.Create())
                name = BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(url))).Replace("-", "").ToLowerInvariant();
            string file = Path.Combine(dir, name + ".png");
            byte[] bytes;
            if (File.Exists(file)) bytes = File.ReadAllBytes(file);
            else
            {
                using (var wc = new WebClient()) bytes = wc.DownloadData(url);
                if (bytes.Length == 0 || bytes.Length > 2000000) return null;
                File.WriteAllBytes(file, bytes);
            }
            using (var ms = new MemoryStream(bytes))
            using (var src = IsSvg(url) ? DrawSvg(Encoding.UTF8.GetString(bytes)) : Image.FromStream(ms))
            using (var work = FitInto(src, new RectangleF(0, 0, src.Width, src.Height), 256))
            {
                // Trim transparent margins (ranked emblems are mostly empty space), then keep a 64x64 copy.
                return FitInto(work, OpaqueBounds(work), 64);
            }
        }

        // Filled paths made of absolute M, L, H, V, C and Z commands.
        internal static Image DrawSvg(string svg)
        {
            var box = Regex.Match(svg, "viewBox=\"0 0 ([\\d.]+) ([\\d.]+)\"");
            if (!box.Success) throw new FormatException("No viewBox");
            var inv = CultureInfo.InvariantCulture;
            const int size = 256;
            float scale = size / Math.Max(float.Parse(box.Groups[1].Value, inv), float.Parse(box.Groups[2].Value, inv));
            var bmp = new Bitmap(size, size);
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.ScaleTransform(scale, scale);
                foreach (Match tag in Regex.Matches(svg, "<path\\b[^>]*>"))
                {
                    var fill = Regex.Match(tag.Value, "\\sfill=\"(#[0-9A-Fa-f]{6})\"");
                    var d = Regex.Match(tag.Value, "\\sd=\"([^\"]+)\"");
                    if (!fill.Success || !d.Success) throw new FormatException("Unknown path");
                    using (var path = new GraphicsPath(tag.Value.Contains("evenodd") ? FillMode.Alternate : FillMode.Winding))
                    using (var brush = new SolidBrush(ColorTranslator.FromHtml(fill.Groups[1].Value)))
                    {
                        AddPath(path, d.Groups[1].Value);
                        g.FillPath(brush, path);
                    }
                }
            }
            return bmp;
        }

        private static void AddPath(GraphicsPath path, string d)
        {
            var at = new PointF();
            foreach (Match part in Regex.Matches(d, "([A-Za-z])([^A-Za-z]*)"))
            {
                char command = part.Groups[1].Value[0];
                var n = new List<float>();
                foreach (Match x in Regex.Matches(part.Groups[2].Value, "-?(\\d+\\.?\\d*|\\.\\d+)")) n.Add(float.Parse(x.Value, CultureInfo.InvariantCulture));
                int step = command == 'C' ? 6 : command == 'M' || command == 'L' ? 2 : command == 'H' || command == 'V' ? 1 : command == 'Z' ? 0 : -1;
                if (step < 0) throw new FormatException("Unknown path command " + command);
                if (step == 0) { path.CloseFigure(); continue; }
                for (int i = 0; i + step <= n.Count; i += step)
                {
                    if (command == 'M' && i == 0) { path.StartFigure(); at = new PointF(n[0], n[1]); continue; }
                    var to = command == 'H' ? new PointF(n[i], at.Y) : command == 'V' ? new PointF(at.X, n[i]) : new PointF(n[i + step - 2], n[i + step - 1]);
                    if (command == 'C') path.AddBezier(at, new PointF(n[i], n[i + 1]), new PointF(n[i + 2], n[i + 3]), to);
                    else path.AddLine(at, to);
                    at = to;
                }
            }
        }

        private static Bitmap FitInto(Image src, RectangleF srcRect, int size)
        {
            var bmp = new Bitmap(size, size);
            using (var g = Graphics.FromImage(bmp))
            {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                float scale = Math.Min(size / srcRect.Width, size / srcRect.Height);
                float w = srcRect.Width * scale, h = srcRect.Height * scale;
                g.DrawImage(src, new RectangleF((size - w) / 2, (size - h) / 2, w, h), srcRect, GraphicsUnit.Pixel);
            }
            return bmp;
        }

        private static RectangleF OpaqueBounds(Bitmap bmp)
        {
            int minX = bmp.Width, minY = bmp.Height, maxX = -1, maxY = -1;
            for (int y = 0; y < bmp.Height; y++)
                for (int x = 0; x < bmp.Width; x++)
                    if (bmp.GetPixel(x, y).A > 24)
                    {
                        if (x < minX) minX = x;
                        if (x > maxX) maxX = x;
                        if (y < minY) minY = y;
                        if (y > maxY) maxY = y;
                    }
            if (maxX < minX || maxY < minY) return new RectangleF(0, 0, bmp.Width, bmp.Height);
            return new RectangleF(minX, minY, maxX - minX + 1, maxY - minY + 1);
        }
    }
}

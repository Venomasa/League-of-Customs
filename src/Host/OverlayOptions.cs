using System;
using System.Collections.Generic;
using System.Web.Script.Serialization;

namespace LoLRandomizer
{
    // A key the user chose, such as "Ctrl+Shift+Z" or "F9". The page checks it the same way (overlay_settings.js).
    internal class OverlayKey
    {
        public const uint Alt = 0x1, Ctrl = 0x2, Shift = 0x4;
        public uint Mods, Code;
        public string Label = "";

        // Exactly these modifiers are held: Ctrl+X is not Ctrl+Alt+X.
        public bool Held(bool ctrl, bool shift, bool alt)
        {
            return ctrl == ((Mods & Ctrl) != 0) && shift == ((Mods & Shift) != 0) && alt == ((Mods & Alt) != 0);
        }

        public static OverlayKey Parse(string text)
        {
            if (string.IsNullOrEmpty(text) || text.Length > 30) return null;
            var key = new OverlayKey();
            var names = new List<string>();
            foreach (string raw in text.Split('+'))
            {
                string part = raw.Trim();
                if (part == "Ctrl") key.Mods |= Ctrl;
                else if (part == "Alt") key.Mods |= Alt;
                else if (part == "Shift") key.Mods |= Shift;
                else if (key.Code == 0) { key.Code = CodeOf(part); if (key.Code == 0) return null; names.Add(part); }
                else return null;
            }
            if (key.Code == 0) return null;
            bool plain = (key.Code >= 0x30 && key.Code <= 0x5A);
            if (plain && (key.Mods & (Ctrl | Alt)) == 0) return null; // a bare letter is typed in chat and casts spells
            key.Label = ((key.Mods & Ctrl) != 0 ? "Ctrl+" : "") + ((key.Mods & Alt) != 0 ? "Alt+" : "") + ((key.Mods & Shift) != 0 ? "Shift+" : "") + names[0];
            return key;
        }

        private static uint CodeOf(string name)
        {
            if (name.Length == 1 && ((name[0] >= 'A' && name[0] <= 'Z') || (name[0] >= '0' && name[0] <= '9'))) return name[0];
            int n;
            if (name.Length >= 2 && name[0] == 'F' && int.TryParse(name.Substring(1), out n) && n >= 1 && n <= 12) return (uint)(0x6F + n);
            switch (name)
            {
                case "Insert": return 0x2D;
                case "Delete": return 0x2E;
                case "Home": return 0x24;
                case "End": return 0x23;
                case "PageUp": return 0x21;
                case "PageDown": return 0x22;
                default: return 0;
            }
        }
    }

    // The part of the overlay settings the window itself needs. What is shown is decided by the page.
    internal class OverlayOptions
    {
        public bool Lobby = true, Select = true, Game = true;
        public bool Mouse = true;          // in game: the title bar takes clicks
        public bool Small = true;          // in game: only the build once it has loaded
        public float Scale = 1f, Opacity = 1f;
        public int AutoHideMinutes = 0;    // 0: stays until it is hidden
        public OverlayKey HideKey = OverlayKey.Parse("Ctrl+Shift+Z"), MoveKey = OverlayKey.Parse("Ctrl+Shift+X");
        public OverlayKey TabKey, SizeKey; // null: none

        public static OverlayOptions Parse(string json)
        {
            var o = new OverlayOptions();
            var d = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(json);
            if (d == null) return o;
            o.Lobby = Flag(d, "lobby", true);
            o.Select = Flag(d, "select", true);
            o.Game = Flag(d, "game", true);
            o.Mouse = Flag(d, "mouse", true);
            o.Small = Flag(d, "small", true);
            o.Scale = Percent(d, "size", 70, 140);
            o.Opacity = Percent(d, "opacity", 40, 100);
            o.AutoHideMinutes = (int)Number(d, "autoHide", 0, 0, 60);
            o.HideKey = OverlayKey.Parse(d.ContainsKey("hideKey") ? Convert.ToString(d["hideKey"]) : "") ?? o.HideKey;
            o.MoveKey = OverlayKey.Parse(d.ContainsKey("moveKey") ? Convert.ToString(d["moveKey"]) : "") ?? o.MoveKey;
            o.TabKey = OverlayKey.Parse(d.ContainsKey("tabKey") ? Convert.ToString(d["tabKey"]) : "");
            o.SizeKey = OverlayKey.Parse(d.ContainsKey("sizeKey") ? Convert.ToString(d["sizeKey"]) : "");
            return o;
        }

        private static bool Flag(Dictionary<string, object> d, string key, bool fallback)
        {
            return d.ContainsKey(key) && d[key] is bool ? (bool)d[key] : fallback;
        }

        private static double Number(Dictionary<string, object> d, string key, double fallback, double min, double max)
        {
            if (!d.ContainsKey(key) || d[key] == null) return fallback;
            try { return Math.Max(min, Math.Min(max, Convert.ToDouble(d[key], System.Globalization.CultureInfo.InvariantCulture))); }
            catch { return fallback; }
        }

        private static float Percent(Dictionary<string, object> d, string key, int min, int max) { return (float)Number(d, key, 100, min, max) / 100f; }
    }
}

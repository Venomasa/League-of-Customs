using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Web.Script.Serialization;

namespace LoLRandomizer
{
    // The app keeps one rune page in the client and changes it for every import. Pages of its own that older
    // versions left behind are removed; a page of the player's is only touched when they chose it themselves.
    internal static class RunePages
    {
        internal class Result
        {
            public int PageId;              // 0: not imported
            public List<object> ToChoose;   // every slot is taken: the player's pages, one of them has to make way
            public string Error;
            public bool Ok { get { return PageId > 0; } }
        }

        // The app writes these names itself.
        internal static bool IsOurs(string name)
        {
            return name.StartsWith("LoC - ", StringComparison.OrdinalIgnoreCase) || name.StartsWith("League of Customs", StringComparison.OrdinalIgnoreCase);
        }

        // lcu: method, path, body -> the client's answer, or a text that starts with "ERROR:".
        // chosen: the page the player picked to replace, or 0.
        public static Result Import(Func<string, string, string, string> lcu, Dictionary<string, object> page, int chosen)
        {
            var ser = new JavaScriptSerializer { MaxJsonLength = 20971520 };
            string answer = lcu("GET", "/lol-perks/v1/pages", null);
            if (IsError(answer)) return new Result { Error = "The League client did not list your rune pages." };
            // As an ArrayList: Deserialize<object> gives an array for a list, which a cast to ArrayList turns into nothing.
            var pages = (ser.Deserialize<ArrayList>(answer) ?? new ArrayList()).OfType<Dictionary<string, object>>()
                .Where(p => Num(p, "id") > 0 && Flag(p, "isDeletable")).ToList();
            var ours = pages.Where(p => IsOurs(Str(p, "name"))).OrderByDescending(p => Flag(p, "current")).Select(p => Num(p, "id")).ToList();
            int target = pages.Any(p => Num(p, "id") == chosen) ? chosen : ours.FirstOrDefault();
            string body = ser.Serialize(page);

            int id = 0;
            if (target > 0)
            {
                if (!IsError(lcu("PUT", "/lol-perks/v1/pages/" + target, body))) id = target;
                else lcu("DELETE", "/lol-perks/v1/pages/" + target, null); // its slot is free for a new one
            }
            if (id == 0) id = Create(lcu, ser, body);
            // Full of old pages of this app: they make way.
            for (int i = 0; id == 0 && i < ours.Count; i++)
            {
                if (ours[i] == target) continue;
                lcu("DELETE", "/lol-perks/v1/pages/" + ours[i], null);
                id = Create(lcu, ser, body);
            }
            if (id == 0)
            {
                var others = pages.Where(p => !IsOurs(Str(p, "name"))).ToList();
                if (others.Count == 0 || target > 0) return new Result { Error = "The League client did not take the rune page." };
                return new Result {
                    ToChoose = others.Select(p => (object)new Dictionary<string, object> {
                        { "id", Num(p, "id") }, { "name", Str(p, "name") }, { "primaryStyleId", Num(p, "primaryStyleId") }, { "subStyleId", Num(p, "subStyleId") }, { "current", Flag(p, "current") }
                    }).ToList()
                };
            }
            lcu("PUT", "/lol-perks/v1/currentpage", id.ToString());
            foreach (int old in ours.Where(x => x != id && x != target)) lcu("DELETE", "/lol-perks/v1/pages/" + old, null);
            return new Result { PageId = id };
        }

        private static int Create(Func<string, string, string, string> lcu, JavaScriptSerializer ser, string body)
        {
            string answer = lcu("POST", "/lol-perks/v1/pages", body);
            if (IsError(answer)) return 0;
            try { return Num(ser.Deserialize<Dictionary<string, object>>(answer), "id"); }
            catch (Exception ex) { AppLog.Swallowed(ex); return 0; }
        }

        private static bool IsError(string answer) { return answer == null || answer.StartsWith("ERROR:"); }
        private static string Str(Dictionary<string, object> d, string key) { return d.ContainsKey(key) ? Convert.ToString(d[key]) : ""; }
        private static bool Flag(Dictionary<string, object> d, string key) { return d.ContainsKey(key) && d[key] is bool && (bool)d[key]; }
        private static int Num(Dictionary<string, object> d, string key)
        {
            int n;
            return d != null && d.ContainsKey(key) && int.TryParse(Convert.ToString(d[key]), out n) ? n : 0;
        }
    }
}

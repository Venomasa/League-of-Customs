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
    public partial class MainForm
    {
        // ------------------------------------------------------------------
        // Post-game analysis: end-of-game stats block (available right after a game)
        // plus the full match details from the client's match history.
        // gameId = 0 means "the game that just ended, or else my most recent game".
        // ------------------------------------------------------------------
        private static string JsonObjectOrNull(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "null";
            string trimmed = raw.Trim();
            return trimmed.StartsWith("{") && trimmed.EndsWith("}") ? trimmed : "null";
        }

        public static string GetPostGameJson(string payloadJson)
        {
            var ser = new JavaScriptSerializer();
            ser.MaxJsonLength = 20971520;
            long requestId = 0, gameId = 0;
            try
            {
                var req = ser.Deserialize<Dictionary<string, object>>(payloadJson ?? "{}") ?? new Dictionary<string, object>();
                if (req.ContainsKey("requestId") && req["requestId"] != null) long.TryParse(req["requestId"].ToString(), out requestId);
                if (req.ContainsKey("gameId") && req["gameId"] != null) long.TryParse(req["gameId"].ToString(), out gameId);
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

            int port; string authToken;
            if (!TryGetLcuAuth(out port, out authToken))
            {
                return "{\"postGameType\":\"game\",\"requestId\":" + requestId + ",\"error\":\"League client is not running\"}";
            }
            string baseUrl = "https://127.0.0.1:" + port;

            string myPuuid = "";
            try
            {
                string me = LcuGet(baseUrl + "/lol-summoner/v1/current-summoner", authToken, 3000);
                var meObj = string.IsNullOrEmpty(me) ? null : ser.Deserialize<Dictionary<string, object>>(me);
                if (meObj != null && meObj.ContainsKey("puuid") && meObj["puuid"] != null) myPuuid = meObj["puuid"].ToString();
            }
            catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }

            string eog = "null";
            if (gameId == 0)
            {
                eog = JsonObjectOrNull(LcuGet(baseUrl + "/lol-end-of-game/v1/eog-stats-block", authToken, 4000));
                if (eog != "null")
                {
                    var m = Regex.Match(eog, "\"gameId\"\\s*:\\s*(\\d+)");
                    if (m.Success) long.TryParse(m.Groups[1].Value, out gameId);
                }
            }
            if (gameId == 0 && !string.IsNullOrEmpty(myPuuid))
            {
                try
                {
                    string mh = LcuGet(baseUrl + "/lol-match-history/v1/products/lol/" + Uri.EscapeDataString(myPuuid) + "/matches?begIndex=0&endIndex=1", authToken, 6000);
                    var m = string.IsNullOrEmpty(mh) ? Match.Empty : Regex.Match(mh, "\"gameId\"\\s*:\\s*(\\d+)");
                    if (m.Success) long.TryParse(m.Groups[1].Value, out gameId);
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); }
            }

            string game = gameId > 0 ? JsonObjectOrNull(LcuGet(baseUrl + "/lol-match-history/v1/games/" + gameId, authToken, 6000)) : "null";

            var sb = new StringBuilder();
            sb.Append("{\"postGameType\":\"game\",\"requestId\":").Append(requestId);
            sb.Append(",\"gameId\":").Append(gameId);
            sb.Append(",\"myPuuid\":").Append(ser.Serialize(myPuuid));
            sb.Append(",\"eog\":").Append(eog);
            sb.Append(",\"game\":").Append(game);
            if (eog == "null" && game == "null") sb.Append(",\"error\":\"No finished game found yet\"");
            sb.Append("}");
            return sb.ToString();
        }
    }
}

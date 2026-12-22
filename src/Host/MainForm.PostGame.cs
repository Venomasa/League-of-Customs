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
        private static long _runningGameId; // the game played last, noted when it started

        // ---- bridge: note-running-game (sent when a game starts) ----
        private static void NoteRunningGame()
        {
            Interlocked.Exchange(ref _runningGameId, 0); // never mistake the game before for this one
            var s = GetLcuSession();
            if (s != null) Interlocked.Exchange(ref _runningGameId, SessionGameId(s));
        }

        private static long SessionGameId(LcuSession s)
        {
            return LcuLong(LcuDict(LcuGetDict(s, "/lol-gameflow/v1/session", 3000), "gameData"), "gameId");
        }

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

            var s = GetLcuSession();
            if (s == null) return "{\"postGameType\":\"game\",\"requestId\":" + requestId + ",\"error\":\"League client is not running\"}";

            if (gameId == 0) gameId = Interlocked.Read(ref _runningGameId);
            if (gameId == 0) gameId = SessionGameId(s);
            string eog = JsonObjectOrNull(LcuGet(s.Base + "/lol-end-of-game/v1/eog-stats-block", s.Auth, 4000));
            if (eog != "null")
            {
                long eogId;
                var m = Regex.Match(eog, "\"gameId\"\\s*:\\s*(\\d+)");
                long.TryParse(m.Groups[1].Value, out eogId);
                if (gameId == 0) gameId = eogId;
                else if (eogId != gameId) eog = "null"; // still the block of an earlier game
            }
            if (gameId == 0)
            {
                string mh = LcuGet(s.Base + "/lol-match-history/v1/products/lol/" + Uri.EscapeDataString(s.Puuid) + "/matches?begIndex=0&endIndex=1", s.Auth, 6000);
                var m = string.IsNullOrEmpty(mh) ? Match.Empty : Regex.Match(mh, "\"gameId\"\\s*:\\s*(\\d+)");
                if (m.Success) long.TryParse(m.Groups[1].Value, out gameId);
            }

            // Asked for by its number: the client's list of games lags behind.
            string game = gameId > 0 ? JsonObjectOrNull(LcuGet(s.Base + "/lol-match-history/v1/games/" + gameId, s.Auth, 6000)) : "null";
            string match = "null", detail = "null";
            if (game != "null")
            {
                try
                {
                    var g = NewBigSerializer().Deserialize<Dictionary<string, object>>(game);
                    if (LcuStr(g, "platformId").Length == 0) g["platformId"] = s.PlatformId;
                    bool full;
                    var row = FormatLcuGame(g, s.Puuid, s.Id, out full);
                    if (row != null && full)
                    {
                        SaveMatchesToStore(s.Id, new[] { row });
                        match = NewBigSerializer().Serialize(row);
                        detail = NewBigSerializer().Serialize(LcuGameDetail(g, LcuStr(row, "gameId")));
                    }
                    else game = "null";
                }
                catch (Exception swallowEx) { AppLog.Swallowed(swallowEx); game = "null"; }
            }

            var sb = new StringBuilder();
            sb.Append("{\"postGameType\":\"game\",\"requestId\":").Append(requestId);
            sb.Append(",\"gameId\":").Append(gameId);
            sb.Append(",\"myPuuid\":").Append(ser.Serialize(s.Puuid));
            sb.Append(",\"myId\":").Append(ser.Serialize(s.Id));
            sb.Append(",\"gameName\":").Append(ser.Serialize(s.GameName));
            sb.Append(",\"tagLine\":").Append(ser.Serialize(s.TagLine));
            sb.Append(",\"region\":").Append(ser.Serialize(s.Region));
            sb.Append(",\"platform\":").Append(ser.Serialize((s.PlatformId ?? "").ToUpperInvariant()));
            sb.Append(",\"match\":").Append(match);
            sb.Append(",\"detail\":").Append(detail);
            sb.Append(",\"eog\":").Append(eog);
            sb.Append(",\"game\":").Append(game);
            if (eog == "null" && game == "null") sb.Append(",\"error\":\"No finished game found yet\"");
            sb.Append("}");
            return sb.ToString();
        }
    }
}

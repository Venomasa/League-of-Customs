// ============================================================================
// League of Customs - Replays (button in the details of a game)
// The League client has them, downloads them and plays them; the app only asks it to.
// Riot keeps replays of the current patch, and only on the server the game was played on.
// ============================================================================

const REPLAYS = {}; // gameId -> { state, progress, asked }
const REPLAY_MAX_DAYS = 30;
const REPLAY_TEXT = {
  download: ["Download replay", "download"], retryDownload: ["Download replay", "download"], watch: ["Watch replay", "watch"],
  checking: ["Checking the replay..."], found: ["Checking the replay..."],
  incompatible: ["Replay is from an older patch"], missingOrExpired: ["No replay any more"], lost: ["No replay any more"], unsupported: ["No replay for this mode"],
  error: ["Replay failed, try again", "state"],
};

function askReplay(gameId, action) {
  const r = (REPLAYS[gameId] = REPLAYS[gameId] || { state: "checking", progress: 0 });
  r.asked = Date.now();
  if (window.chrome && window.chrome.webview) window.chrome.webview.postMessage(`replay:${action}|${gameId}`);
}

function replayButtonHtml(m) {
  if (!isRiotMatchId(m.gameId) || Date.now() - matchTimeMs(m) > REPLAY_MAX_DAYS * 864e5) return "";
  return `<span class="mh-replay" data-replay="${m.gameId}">${replayInnerHtml(m.gameId)}</span>`;
}

function replayInnerHtml(id) {
  if (!_lcuMe) return `<button type="button" disabled title="The League client downloads and plays replays">Replay: open the League client</button>`;
  if (matchRegion(id) !== _lcuMe.region) return ""; // another server
  const r = REPLAYS[id];
  // Also when the client was closed the last time.
  if (!r || (r.state === "client" && Date.now() - r.asked > 10000)) askReplay(id, "state");
  const { state, progress } = REPLAYS[id];
  if (state === "downloading") return `<button type="button" disabled>Downloading ${Math.min(100, progress || 0)}%</button>`;
  const [text, action] = REPLAY_TEXT[state] || REPLAY_TEXT.checking;
  return `<button type="button" ${action ? `class="can" onclick="pressReplay('${id}', '${action}')"` : "disabled"}>${text}</button>`;
}

function pressReplay(id, action) {
  if (action === "download") REPLAYS[id] = { state: "downloading", progress: 0 };
  if (action === "watch") showToast("The League client opens the replay");
  askReplay(id, action);
  drawReplayButton(id);
}

function drawReplayButton(id) {
  document.querySelectorAll(`[data-replay="${id}"]`).forEach((el) => (el.innerHTML = replayInnerHtml(id)));
}

function handleReplay(data) {
  const id = data.gameId;
  if (!REPLAYS[id]) return;
  Object.assign(REPLAYS[id], { state: data.state, progress: Number(data.progress) || 0 });
  drawReplayButton(id);
  // Ask again while something is going on, also when the game was closed on the page: then once it is opened.
  if (["checking", "found", "downloading"].includes(data.state)) {
    clearTimeout(REPLAYS[id].timer);
    REPLAYS[id].timer = setTimeout(() => {
      if (document.querySelector(`[data-replay="${id}"]`)) askReplay(id, "state");
      else delete REPLAYS[id];
    }, 1200);
  }
}

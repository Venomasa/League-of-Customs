// ===================================================================
// LEAGUE OF CUSTOMS - BACK ONLINE
// The app often starts before the network does (with Windows, or after sleep).
// The game data is asked for again until it arrives, then whatever failed meanwhile is loaded.
// ===================================================================

const RECONNECT = { lost: false, timer: null, tries: 0 };
const RECONNECT_WAITS_S = [5, 10, 20, 40, 60, 120, 300];

// Called with every answer to "sync-live-data".
function noteSyncAnswer(ok) {
  clearTimeout(RECONNECT.timer);
  if (!ok) {
    RECONNECT.lost = true;
    const wait = RECONNECT_WAITS_S[Math.min(RECONNECT.tries++, RECONNECT_WAITS_S.length - 1)];
    RECONNECT.timer = setTimeout(askForGameData, wait * 1000);
    return;
  }
  RECONNECT.tries = 0;
  if (!RECONNECT.lost) return;
  RECONNECT.lost = false;
  loadWhatFailed();
}

function askForGameData() {
  clearTimeout(RECONNECT.timer);
  if (window.chrome && window.chrome.webview) window.chrome.webview.postMessage("sync-live-data:" + LOL_DATA.version);
}

// The wiki sees by itself that it holds offline data (syncWikiToNewPatch).
function loadWhatFailed() {
  if (!_patchesList.length) loadPatchNotesList(true);
  if (TIER_LIST.error) retryTierList();
  checkForAppUpdate();
  retryFailedProfile();
}

window.addEventListener("online", () => {
  if (RECONNECT.lost) askForGameData();
  else checkPeriodicBackgroundUpdates();
});

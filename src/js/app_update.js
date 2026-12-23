// ============================================================================
// League of Customs - App updates
// The host downloads a new version in the background. It is installed by itself only
// while the start screen is up, or while the window is hidden and League is closed;
// otherwise the user picks the moment (Restart now).
// ============================================================================

const APP_UPDATE = { asked: false, later: "", ready: false, tried: false, hidden: false };

// The button in Settings > About
function onUpdateButton() {
  if (APP_UPDATE.ready) installAppUpdate();
  else checkForAppUpdate(true);
}

// asked: the user pressed the button, so every outcome gets an answer.
function checkForAppUpdate(asked = false) {
  if (!window.chrome || !window.chrome.webview) return;
  if (asked) {
    APP_UPDATE.asked = true;
    APP_UPDATE.later = "";
    showUpdateStatus("Checking...", true);
  }
  window.chrome.webview.postMessage("check-auto-update");
}

function installAppUpdate() {
  if (window.chrome && window.chrome.webview) window.chrome.webview.postMessage("install-update");
}

// The window went next to the clock, or came back.
function handleAppHidden(hidden) {
  APP_UPDATE.hidden = !!hidden;
  if (APP_UPDATE.ready && !APP_UPDATE.tried && nobodyLooks()) installAppUpdate();
}

const nobodyLooks = () => APP_UPDATE.hidden && !window._lcuLive;

function postponeAppUpdate(version) {
  APP_UPDATE.later = version;
  showUpdateWidget(null);
}

// The line and the button in Settings > About
function showUpdateStatus(text, busy) {
  const line = document.getElementById("aboutUpdateStatus");
  const btn = document.getElementById("btnCheckUpdate");
  if (line) line.textContent = text;
  if (!btn) return;
  btn.disabled = !!busy;
  btn.textContent = APP_UPDATE.ready ? "Restart now" : "Check for updates";
}

// w: { text, progress } while working, { text, version } when it waits for the user, null to hide.
function showUpdateWidget(w) {
  const box = document.getElementById("appUpdateWidget");
  if (!box) return;
  box.style.display = w ? "flex" : "none";
  if (!w) return;
  box.classList.toggle("is-ready", !!w.version);
  document.getElementById("appUpdateWidgetText").textContent = w.text;
  document.getElementById("appUpdateWidgetProgress").style.width = (w.progress || 0) + "%";
  document.getElementById("appUpdateLater").onclick = () => postponeAppUpdate(w.version);
}

function handleAutoUpdateMessage(data) {
  const { status, version } = data;
  APP_UPDATE.ready = status === "ready";
  APP_UPDATE.tried = !!data.tried;
  if (status === "downloading") {
    const text = `Downloading ${version}: ${data.progress}%`;
    showUpdateWidget({ text, progress: data.progress });
    showUpdateStatus(text, true);
  } else if (status === "ready") {
    showUpdateStatus(`${version} is ready: restart the app to install it.`);
    // data.tried: this version was already started once and we are still on the old one.
    if ((!window._splashDismissed || nobodyLooks()) && !data.tried) return installAppUpdate();
    if (APP_UPDATE.later !== version) showUpdateWidget({ text: `${version} is ready`, version });
  } else if (status === "installing") {
    const splash = document.getElementById("splashStatusText");
    if (splash) splash.textContent = `Installing ${version}...`;
    showUpdateWidget({ text: `Installing ${version}...`, progress: 100 });
    showUpdateStatus(`Installing ${version}...`, true);
  } else if (status === "source") {
    showUpdateWidget(null);
    showUpdateStatus(`${version} is out. This copy runs in the folder of its source code, so it does not update itself.`);
  } else if (status === "up-to-date") {
    showUpdateWidget(null);
    showUpdateStatus("You have the latest version.");
  } else if (status === "error") {
    showUpdateWidget(null);
    showUpdateStatus(APP_UPDATE.asked ? "The update check failed: " + data.error : "");
  }
  if (status !== "downloading") APP_UPDATE.asked = false;
}

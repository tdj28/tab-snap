// Tab-Snap background service worker: the keyboard shortcuts that copy or
// download the window's tabs without opening the popup. A service worker has
// no clipboard, downloads link or saved settings (localStorage), so the
// export itself runs in a hidden offscreen page.
importScripts("shared.js");

var OFFSCREEN_URL = "offscreen.html";
var COMMANDS = {"copy-tabs": "copy", "download-tabs": "download"};
var creating = null;
var closeTimer = null;

function ensureOffscreen(){
  return chrome.runtime.getContexts({contextTypes: ["OFFSCREEN_DOCUMENT"]}).then(function(contexts){
    if (contexts.length) { return; }
    if (!creating) {
      creating = chrome.offscreen.createDocument({
        url: OFFSCREEN_URL,
        reasons: ["CLIPBOARD", "BLOBS"],
        justification: "Copy or download the tab list for a keyboard shortcut."
      }).finally(function(){ creating = null; });
    }
    return creating;
  });
}

// Close the offscreen page once it has been idle for a while. A download
// needs it open until the browser has read the file.
function closeLater(){
  clearTimeout(closeTimer);
  closeTimer = setTimeout(function(){
    chrome.offscreen.closeDocument().catch(function(){});
  }, 20000);
}

// A short badge on the toolbar icon: a check mark, 0 when there was nothing
// to save, or ! on failure.
function badge(text, color){
  chrome.action.setBadgeBackgroundColor({color: color});
  chrome.action.setBadgeText({text: text});
  setTimeout(function(){ chrome.action.setBadgeText({text: ""}); }, 2000);
}

function runShortcut(command, tab){
  var action = COMMANDS[command];
  if (!action) { return Promise.resolve(); }
  var windowId = tab && tab.windowId >= 0 ? Promise.resolve(tab.windowId)
    : chrome.windows.getLastFocused().then(function(w){ return w.id; });
  return windowId.then(loadWindow).then(function(win){
    return ensureOffscreen().then(function(){
      return chrome.runtime.sendMessage({target: "offscreen", action: action, urls: win.urls});
    });
  }).then(function(result){
    if (!result || !result.ok) { throw new Error(result ? result.error : "No reply from the offscreen page."); }
    badge(result.count ? "✓" : "0", result.count ? "#1d7a3a" : "#687083");
    closeLater();
    return result;
  }).catch(function(err){
    console.error("Tab-Snap shortcut failed:", err);
    badge("!", "#b42318");
    return {ok: false, error: String(err && err.message || err)};
  });
}

chrome.commands.onCommand.addListener(runShortcut);

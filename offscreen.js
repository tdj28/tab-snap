// Builds the export with the saved settings and copies or downloads it, for
// the keyboard shortcuts in background.service.js.
chrome.runtime.onMessage.addListener(function(message, sender, reply){
  if (message.target != "offscreen") { return; }
  var out = buildExport(readPrefs(), message.urls, new Date());
  var done = !out.count ? Promise.resolve()
    : message.action == "copy" ? writeClipboard(out.text)
    : Promise.resolve(downloadText(out.text, out.fileName, out.mime));
  done.then(function(){
    reply({ok: true, count: out.count, fileName: out.fileName});
  }, function(err){
    reply({ok: false, error: String(err && err.message || err)});
  });
  return true;  // reply is sent asynchronously
});

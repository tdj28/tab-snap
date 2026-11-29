// Tab-Snap popup. (C) Timothy Jones, October 2013. GNU Public license applies.
// Formats, destinations and saved preferences live in shared.js.

function $(id){ return document.getElementById(id); }

// ---------- Tabs ----------

// Tabs that have not finished loading (e.g. restored or in a collapsed group)
// can report their address in pendingUrl instead of url.
function tabUrl(tab){
  return tab.url || tab.pendingUrl || "";
}

function isExportable(url){
  if (!url) { return false; }
  var scheme = url.split(":")[0];
  return scheme != "chrome" && scheme != "chrome-extension" && scheme != "edge";
}

// Attach each tab's group (title, color, collapsed) when the window has any (#5).
function withGroups(tabs){
  var grouped = tabs.some(function(t){ return t.groupId >= 0; });
  if (!grouped || !chrome.tabGroups) {
    return Promise.resolve(tabs);
  }
  return chrome.tabGroups.query({windowId: tabs[0].windowId}).then(function(groups){
    var byId = {};
    groups.forEach(function(g){ byId[g.id] = g; });
    tabs.forEach(function(t){ t.group = byId[t.groupId] || null; });
    return tabs;
  }, function(){ return tabs; });
}

// Flag where each run of grouped tabs starts and ends.
function markGroupRuns(urls){
  urls.forEach(function(t, i){
    t.groupStart = !!t.group && (i == 0 || urls[i - 1].group !== t.group);
    t.groupEnd = !!t.group && (i == urls.length - 1 || urls[i + 1].group !== t.group);
  });
  return urls;
}

// The exportable tabs of this window as {title, url, group}, plus every URL
// that is open (used to skip links that are already open when restoring).
function loadWindow(){
  return chrome.tabs.query({currentWindow: true}).then(withGroups).then(function(tabs){
    return {
      open: tabs.map(tabUrl),
      urls: markGroupRuns(tabs
        .map(function(tab){ return {title: tab.title || "", url: tabUrl(tab), group: tab.group || null}; })
        .filter(function(t){ return isExportable(t.url); }))
    };
  });
}

// ---------- Export ----------

function groupLine(g){
  return "== Group: " + (g.title || "") + " (" + g.color + (g.collapsed ? ", collapsed" : "") + ") ==";
}

// Build the export text for a format, plus the items the results view shows.
// The "text" format gets a dated heading and tab group marker lines (#5).
function buildExport(format, urls, d){
  var f = FORMATS[format], date = shortDate(d), markers = format == "text";
  var items = [], body = "";
  urls.forEach(function(t){
    var line = f.line(t, date);
    if (markers && t.groupStart) {
      items.push({group: t.group});
      body += groupLine(t.group) + "\n\n";
    }
    items.push({tab: t, copy: line});
    body += line + (markers ? "\n\n" : "\n");
    if (markers && t.groupEnd) {
      items.push({end: true});
      body += "== End group ==\n\n";
    }
  });
  return {
    text: (markers ? "URL list from " + headerDate(d) + "\n\n" : "") + body,
    emailBody: body,
    items: items,
    count: urls.length,
    fileName: fileName(d, f.ext),
    mime: f.mime
  };
}

// Save text through a Blob URL. A data: URI + encodeURI cut the file off at
// the first "#" in any title or URL.
function downloadText(text, filename, mime){
  var blob = new Blob([text], {type: mime + ";charset=utf-8"});
  var url = URL.createObjectURL(blob);
  var a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function(){ URL.revokeObjectURL(url); }, 10000);
}

function writeClipboard(text){
  function fallback(){
    var buffer = $("clipboardBuffer");
    buffer.value = text;
    buffer.select();
    document.execCommand("copy");
  }
  return navigator.clipboard && navigator.clipboard.writeText
    ? navigator.clipboard.writeText(text).catch(fallback)
    : Promise.resolve(fallback());
}

// Gmail drafts take the body in the URL, which only holds so much; longer
// lists go to the clipboard and the draft opens empty.
var GMAIL_URL_LIMIT = 2000;

function gmailUrl(email, d, body){
  return "https://mail.google.com/mail/?view=cm&fs=1&tf=1&source=mailto" +
         "&to=" + encodeURIComponent(email) +
         "&su=" + encodeURIComponent("URL list from " + headerDate(d)) +
         (body ? "&body=" + encodeURIComponent(body) : "");
}

function emailTabs(out, email, d){
  var url = gmailUrl(email, d, out.emailBody);
  if (url.length <= GMAIL_URL_LIMIT) {
    chrome.tabs.create({url: url});
    return;
  }
  // Say so before the new tab takes focus and closes the popup.
  writeClipboard(out.emailBody).then(function(){
    flash($("export"), "List copied, opening Gmail…");
    setTimeout(function(){ chrome.tabs.create({url: gmailUrl(email, d, "")}); }, 900);
  });
}

// Show a check mark and a short confirmation on a button for a moment.
function flash(button, message){
  var label = button.querySelector("span");
  var use = button.querySelector("use");
  if (!button._restore) {
    var oldText = label && label.textContent, oldIcon = use && use.getAttribute("href");
    button._restore = function(){
      if (label) { label.textContent = oldText; }
      if (use) { use.setAttribute("href", oldIcon); }
      button.classList.remove("done");
      button._restore = null;
    };
  }
  if (label && message) { label.textContent = message; }
  if (use) { use.setAttribute("href", "#i-check"); }
  button.classList.add("done");
  clearTimeout(button._timer);
  button._timer = setTimeout(button._restore, 1600);
}

function setExportStatus(message){
  $("export-status").textContent = message || "";
}

var windowTabs = null;  // filled in by loadWindow() when the popup opens

function updateExportButton(){
  var prefs = readPrefs();
  var dest = DESTINATIONS[prefs.destination];
  var n = windowTabs ? windowTabs.urls.length : null;
  var button = $("export");
  if (button._restore) { button._restore(); }
  $("export-icon").setAttribute("href", "#i-" + dest.icon);
  $("export-label").textContent = n === null ? dest.verb + " tabs" :
                                  n ? dest.verb + " " + plural(n, "tab") : "No tabs to save";
  button.disabled = n === 0;
}

function exportTabs(){
  var prefs = readPrefs();
  setExportStatus("");
  loadWindow().then(function(win){
    windowTabs = win;
    var d = snapTime();
    var out = buildExport(prefs.format, win.urls, d);
    if (!out.count) {
      updateExportButton();
      return;
    }
    if (prefs.destination == "screen") {
      showResults(out, prefs, d);
    } else if (prefs.destination == "clipboard") {
      writeClipboard(out.text).then(function(){ flash($("export"), "Copied " + plural(out.count, "tab")); });
    } else if (prefs.destination == "file") {
      downloadText(out.text, out.fileName, out.mime);
      flash($("export"), "Downloaded");
      setExportStatus("Saved as " + out.fileName);
    } else if (prefs.destination == "gmail") {
      emailTabs(out, prefs.email, d);
    }
  });
}

// Copy just the active tab's URL (#2).
function copyCurrentTab(){
  chrome.tabs.query({active: true, currentWindow: true}).then(function(tabs){
    var url = tabs[0] ? tabUrl(tabs[0]) : "";
    if (url) {
      writeClipboard(url).then(function(){ flash($("copytab"), "Link copied"); });
    }
  });
}

// ---------- Results view ----------

var GROUP_COLORS = ["grey", "blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange"];
var shown = null;

function svgIcon(name){
  var ns = "http://www.w3.org/2000/svg";
  var svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "i");
  svg.setAttribute("aria-hidden", "true");
  var use = document.createElementNS(ns, "use");
  use.setAttribute("href", "#i-" + name);
  svg.appendChild(use);
  return svg;
}

function el(tag, className, text){
  var node = document.createElement(tag);
  if (className) { node.className = className; }
  if (text != null) { node.textContent = text; }
  return node;
}

// Stand-in title for a tab that has none (e.g. one that has not loaded yet).
function hostOf(url){
  try { return new URL(url).hostname || url; } catch (e) { return url; }
}

function renderItem(item){
  if (item.group) {
    var g = item.group;
    var head = el("li", "group");
    var dot = el("span", "dot");
    if (GROUP_COLORS.indexOf(g.color) != -1) { dot.style.setProperty("--dot", "var(--g-" + g.color + ")"); }
    head.append(dot, el("span", "", g.title || "Unnamed group"));
    if (g.collapsed) { head.append(el("span", "meta", "collapsed")); }
    return head;
  }
  if (item.end) {
    var end = el("li", "group-end");
    end.setAttribute("aria-hidden", "true");
    return end;
  }
  var t = item.tab;
  var row = el("li", "entry");
  var text = el("div", "entry-text");
  var link = el("a", "entry-url", t.url);
  link.href = t.url;
  link.title = t.url;
  link.target = "_blank";
  link.rel = "noreferrer";
  text.append(el("span", "entry-title", t.title || hostOf(t.url)), link);
  var copy = el("button", "icon-btn");
  copy.type = "button";
  copy.title = "Copy";
  copy.setAttribute("aria-label", "Copy " + (t.title || t.url));
  copy.appendChild(svgIcon("copy"));
  copy.addEventListener("click", function(){
    writeClipboard(item.copy).then(function(){ flash(copy); });
  });
  row.append(text, copy);
  return row;
}

function showResults(out, prefs, d){
  shown = out;
  $("results-title").textContent = plural(out.count, "tab");
  $("results-meta").textContent = FORMATS[prefs.format].label + " · " + headerDate(d);
  var list = $("entries");
  list.textContent = "";
  out.items.forEach(function(item){ list.appendChild(renderItem(item)); });
  $("home").hidden = true;
  $("results").hidden = false;
  $("back").focus();
}

function hideResults(){
  $("results").hidden = true;
  $("home").hidden = false;
  $("export").focus();
}

// ---------- Open tabs ----------

// Schemes the restore side will open. file: needs the user to turn on
// "Allow access to file URLs" for the extension (see #6).
var OPENABLE = ["http", "https", "ftp", "file"];

// Tab group marker lines written by the text format (#5), e.g.
//   == Group: Research (blue, collapsed) ==
//   == End group ==
var GROUP_START = /^== Group: (.*) \((\w+)(, collapsed)?\) ==$/;
var GROUP_END = /^== End group ==$/;

// Pull every URL-looking token out of pasted text or a saved text/csv file,
// remembering which tab group (if any) each one was listed under.
function extractUrls(contents){
  var found = [];
  var group = null, groupCount = 0;
  contents.split(/[\r\n]+/).forEach(function(line){
    var trimmed = line.trim(), m;
    if ((m = GROUP_START.exec(trimmed))) {
      group = {key: groupCount++, title: m[1], color: m[2], collapsed: !!m[3]};
      return;
    }
    if (GROUP_END.test(trimmed)) {
      group = null;
      return;
    }
    // "POST https://host/path?a=1&b=2" opens the URL as a form POST (#1).
    var post = false;
    line.replace(/["']/g, ' ').split(/\s+/).forEach(function(token){
      if (token == "POST") {
        post = true;
        return;
      }
      var colon = token.indexOf(":");
      if (colon > 0 && OPENABLE.indexOf(token.slice(0, colon).toLowerCase()) != -1) {
        found.push({url: token, group: group, post: post && /^https?:/i.test(token)});
        post = false;
      }
    });
  });
  return found;
}

// A POST is a new request every time, so it is never skipped as "already open".
function newEntries(entries, open){
  return entries.filter(function(e){ return e.post || open.indexOf(e.url) == -1; });
}

function showStatus(message, tone){
  var status = $("list");
  status.textContent = message || "";
  status.classList.toggle("warn", tone == "warn");
}

function updateOpenButton(){
  var entries = extractUrls($("inputbox").value);
  var fresh = newEntries(entries, windowTabs ? windowTabs.open : []).length;
  var already = entries.length - fresh;
  $("open-label").textContent = fresh ? "Open " + plural(fresh, "tab") : "Open tabs";
  $("open").disabled = !fresh;
  $("found").textContent = already ? plural(already, "link") + " already open" : "";
}

// Put restored tabs back into their groups. Needs the tabGroups API.
function regroup(created){
  if (!chrome.tabGroups || !chrome.tabs.group) {
    return Promise.resolve();
  }
  var groups = {};
  created.forEach(function(c){
    if (c.tab && c.entry.group) {
      var key = c.entry.group.key;
      (groups[key] = groups[key] || {info: c.entry.group, ids: []}).ids.push(c.tab.id);
    }
  });
  return Promise.all(Object.keys(groups).map(function(key){
    var g = groups[key];
    return chrome.tabs.group({tabIds: g.ids}).then(function(groupId){
      var props = {title: g.info.title, collapsed: g.info.collapsed};
      if (GROUP_COLORS.indexOf(g.info.color) != -1) { props.color = g.info.color; }
      return chrome.tabGroups.update(groupId, props);
    });
  }));
}

// Open each URL that is not already open in this window.
function openUrls(entries){
  return chrome.tabs.query({currentWindow: true}).then(function(tabs){
    var toOpen = newEntries(entries, tabs.map(tabUrl));
    var isFile = function(e){ return /^file:/i.test(e.url); };
    var access = toOpen.some(isFile) ? chrome.extension.isAllowedFileSchemeAccess() : Promise.resolve(true);

    return access.then(function(allowed){
      var skipped = 0;
      if (!allowed) {
        skipped = toOpen.filter(isFile).length;
        toOpen = toOpen.filter(function(e){ return !isFile(e); });
        showStatus("Skipped " + plural(skipped, "file:// link") + ". To open them, turn on " +
                   "\"Allow access to file URLs\" for Tab-Snap on the extensions page.", "warn");
      }
      if (toOpen.length == 0) {
        if (!skipped) { showStatus("These links are already open."); }
        return;
      }
      // Open in the background so the popup stays alive while the tabs are
      // grouped, then switch to the last one.
      return Promise.all(toOpen.map(function(entry){
        var url = entry.post ? chrome.runtime.getURL("post.html") + "#" + encodeURIComponent(entry.url) : entry.url;
        return chrome.tabs.create({url: url, active: false}).then(function(tab){
          return {entry: entry, tab: tab};
        }, function(err){
          showStatus("Could not open " + entry.url + ": " + err.message, "warn");
          return {entry: entry, tab: null};
        });
      })).then(function(created){
        return regroup(created).catch(function(err){
          showStatus("Tabs opened, but could not restore groups: " + err.message, "warn");
        }).then(function(){
          var last = created.filter(function(c){ return c.tab; }).pop();
          // Keep the popup open when it is showing a message.
          if (last && !skipped) { chrome.tabs.update(last.tab.id, {active: true}); }
        });
      });
    });
  });
}

function insertText(text){
  var box = $("inputbox");
  box.value = box.value.trim() ? box.value.replace(/\s*$/, "\n") + text : text;
  box.focus();
  updateOpenButton();
}

function loadFile(file){
  if (!file) { return; }
  file.text().then(function(contents){
    $("inputbox").value = contents;
    updateOpenButton();
    var n = extractUrls(contents).length;
    showStatus("Loaded " + file.name + " (" + plural(n, "link") + ").");
  }, function(){
    showStatus("Could not read " + file.name + ".", "warn");
  });
}

// Reading the clipboard needs the optional "clipboardRead" permission. Chrome
// asks for it the first time; Ctrl+V in the box always works without it.
function pasteFromClipboard(){
  var ask = chrome.permissions && chrome.permissions.request
    ? chrome.permissions.request({permissions: ["clipboardRead"]})
    : Promise.resolve(true);
  ask.then(function(granted){
    if (!granted) { throw new Error("not allowed"); }
    return navigator.clipboard.readText();
  }).then(function(text){
    if (text) { insertText(text); showStatus(""); }
    else { showStatus("The clipboard is empty."); }
  }).catch(function(){
    $("inputbox").focus();
    showStatus("Couldn't read the clipboard. Press Ctrl+V in the box instead.", "warn");
  });
}

// ---------- Wiring ----------

function fillSelect(select, options, value){
  Object.keys(options).forEach(function(key){
    var option = el("option", "", options[key].label);
    option.value = key;
    select.appendChild(option);
  });
  select.value = value;
}

(function init(){
  var prefs = readPrefs();
  fillSelect($("format"), FORMATS, prefs.format);
  fillSelect($("destination"), DESTINATIONS, prefs.destination);
  ["format", "destination"].forEach(function(name){
    $(name).addEventListener("change", function(evt){
      savePref(name, evt.target.value);
      setExportStatus("");
      updateExportButton();
    });
  });

  $("export").addEventListener("click", exportTabs);
  $("copytab").addEventListener("click", copyCurrentTab);
  $("options").addEventListener("click", function(){ chrome.runtime.openOptionsPage(); });

  $("back").addEventListener("click", hideResults);
  $("copyall").addEventListener("click", function(){
    writeClipboard(shown.text).then(function(){ flash($("copyall"), "Copied"); });
  });
  $("download").addEventListener("click", function(){
    downloadText(shown.text, shown.fileName, shown.mime);
    flash($("download"), "Downloaded");
  });
  document.addEventListener("keydown", function(evt){
    if (evt.key == "Escape" && !$("results").hidden) {
      evt.preventDefault();
      hideResults();
    }
  });

  var box = $("inputbox");
  box.addEventListener("input", function(){ showStatus(""); updateOpenButton(); });
  box.addEventListener("keydown", function(evt){
    if (evt.key == "Enter" && (evt.ctrlKey || evt.metaKey) && !$("open").disabled) {
      evt.preventDefault();
      $("restore").requestSubmit();
    }
  });
  box.addEventListener("dragover", function(evt){
    if (evt.dataTransfer.types.indexOf("Files") != -1) {
      evt.preventDefault();
      box.classList.add("drop");
    }
  });
  box.addEventListener("dragleave", function(){ box.classList.remove("drop"); });
  box.addEventListener("drop", function(evt){
    box.classList.remove("drop");
    if (evt.dataTransfer.files.length) {
      evt.preventDefault();
      loadFile(evt.dataTransfer.files[0]);
    }
  });
  $("paste").addEventListener("click", pasteFromClipboard);
  $("file").addEventListener("change", function(evt){
    loadFile(evt.target.files[0]);
    // Clear the input so picking the same file again still fires "change".
    evt.target.value = "";
  });
  $("restore").addEventListener("submit", function(evt){
    evt.preventDefault();
    openUrls(extractUrls(box.value));
  });

  updateExportButton();
  loadWindow().then(function(win){
    windowTabs = win;
    updateExportButton();
    updateOpenButton();
  });
})();

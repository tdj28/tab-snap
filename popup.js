//<!-- yalllinks, an example of a google chrome extension -->
//<!-- (C) Timothy Jones, October 2013 -->
//<!-- GNU Public license applies -->

//back = chrome.extension.getBackgroundPage();

var myCsv='';
var contents;
var openthistab=false;
var openthese=[];

var MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
var WEEKDAYS = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

// Snapshot of the current time, in the same pieces the output formats use.
function snapTime(){
  var t = new Date();
  var minutes = t.getMinutes();
  if (minutes < 10) { minutes = "0" + minutes; }
  return {
    wday: WEEKDAYS[t.getDay()],
    month: MONTHS[t.getMonth()],
    day: t.getDate(),
    year: t.getFullYear(),
    hours: t.getHours() % 12 || 12,  // 12-hour clock to go with AM/PM
    minutes: minutes,
    ampm: t.getHours() > 11 ? "PM" : "AM"
  };
}

function headerDate(d){
  return d.wday + ", " + d.month + ". " + d.day + " " + d.year + " " + d.hours + ":" + d.minutes + " " + d.ampm;
}

function shortDate(d){
  return d.month + ". " + d.day + " " + d.year;
}

function fileName(d, ext){
  return "Tab_Snap_" + d.wday + "_" + d.month + "_" + d.day + "_" + d.year + "_" + d.hours + "_" + d.minutes + "_" + d.ampm + ext;
}

// Tabs that have not finished loading (e.g. restored or in a collapsed group)
// can report their address in pendingUrl instead of url.
function tabUrl(tab){
  return tab.url || tab.pendingUrl || "";
}

function isExportable(url){
  if (!url) { return false; }
  var scheme = url.split(":")[0];
  return scheme != "chrome" && scheme != "chrome-extension";
}

function escapeHtml(s){
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
                  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// RFC 4180: wrap in quotes and double any embedded quotes.
function csvField(s){
  return '"' + String(s).replace(/"/g, '""') + '"';
}

function link(url){
  return '<a href="' + escapeHtml(url) + '">' + escapeHtml(url) + '</a>';
}

// Save text through a Blob URL. The old data: URI + encodeURI approach cut the
// file off at the first "#" in any title or URL.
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

function copyText(text, statusId, message){
  function fallback(){
    var buffer = document.getElementById("clipboardBuffer");
    buffer.value = text;
    buffer.select();
    document.execCommand("copy");
  }
  var done = navigator.clipboard && navigator.clipboard.writeText
    ? navigator.clipboard.writeText(text).catch(fallback)
    : Promise.resolve(fallback());
  return done.then(function(){
    document.getElementById(statusId || "getgone").textContent = message || "URLs copied!";
  });
}

// Copy just the active tab's URL (#2).
function copyCurrentTab(){
  chrome.tabs.query({'active': true, 'currentWindow': true}).then(function(tabs){
    var url = tabs[0] ? tabUrl(tabs[0]) : "";
    if (url) {
      copyText(url, "copytab", "Copied!");
    }
  });
}

// Replace the popup with the rendered list (the original screen behaviour).
function writeScreen(html){
  document.open();
  document.write('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Tab-Snap</title>' +
                 '<link rel="stylesheet" href="de.css"></head><body class="output">' + html + '</body></html>');
  document.close();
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

function groupLine(g){
  return "== Group: " + (g.title || "") + " (" + g.color + (g.collapsed ? ", collapsed" : "") + ") ==";
}

// "Title:\nURL" entries, with group marker lines around grouped tabs.
function titledText(urls){
  return urls.map(function(t){
    return (t.groupStart ? groupLine(t.group) + "\n\n" : "") +
           t.title + ':\n' + t.url + '\n\n' +
           (t.groupEnd ? "== End group ==\n\n" : "");
  }).join("");
}

function geturls(){

  var favorite1 = localStorage["output_choice1"] || "text";
  var favorite2 = localStorage["output_choice2"] || "screen";
  var emailadd = localStorage["output_emailadd"] || "";

  chrome.tabs.query({'currentWindow': true}).then(withGroups).then(function(tabs){
    var d = snapTime();
    var urls = markGroupRuns(
      tabs.map(function(tab){ return {title: tab.title || "", url: tabUrl(tab), group: tab.group || null}; })
          .filter(function(t){ return isExportable(t.url); }));
    var toFile = favorite2 == "file";
    var html = "", text = "", ext = ".txt", mime = "text/plain";

    if (favorite1 == "clipa") {
      return copyText(urls.map(function(t){ return t.url + "\n"; }).join(""));
    }

    if (favorite1 == "clipb" || favorite1 == "gmail2") {
      var body = titledText(urls);
      if (favorite1 == "clipb") {
        return copyText("URL list from " + headerDate(d) + "\n\n" + body);
      }
      return copyText(body).then(function(){
        chrome.tabs.create({url: gmailUrl(emailadd, d, "")});
      });
    }

    if (favorite1 == "gmail") {
      var gbody = urls.map(function(t){
        return encodeURIComponent(t.url) + "+" + encodeURIComponent("\n\n") + "+";
      }).join("");
      chrome.tabs.create({url: gmailUrl(emailadd, d, gbody)});
      return;
    }

    if (favorite1 == "text") {
      text = "URL list from " + headerDate(d) + "\n\n";
      html = "<h3>URL list from " + escapeHtml(headerDate(d)) + "</h3>" +
             "To copy this list, type [Ctrl] A, then type [Ctrl] C. <br/><br/>";
      text += titledText(urls);
      urls.forEach(function(t){
        if (t.groupStart) { html += "<b>" + escapeHtml(groupLine(t.group)) + "</b><br/><br/>"; }
        html += "<b>" + escapeHtml(t.title) + "</b><br/>" + link(t.url) + "<br/><br/>";
        if (t.groupEnd) { html += "<b>== End group ==</b><br/><br/>"; }
      });
    } else if (favorite1 == "simple") {
      urls.forEach(function(t){
        html += link(t.url) + "<br/>";
        text += t.url + '\n';
      });
    } else if (favorite1 == "csv1" || favorite1 == "csv2" || favorite1 == "csv3") {
      ext = ".csv";
      mime = "text/csv";
      var date = shortDate(d);
      urls.forEach(function(t){
        if (favorite1 == "csv1") {
          html += '<b>' + escapeHtml(csvField(t.title)) + '</b>,"' + link(t.url) + '"<br/>';
          text += csvField(t.title) + ',' + csvField(t.url) + '\n';
        } else if (favorite1 == "csv2") {
          html += escapeHtml(csvField(date)) + ', <b>' + escapeHtml(csvField(t.title)) + '</b>,"' + link(t.url) + '"<br/>';
          text += csvField(date) + ',' + csvField(t.title) + ',' + csvField(t.url) + '\n';
        } else {
          html += escapeHtml(csvField(date)) + ', "' + link(t.url) + '"<br/>';
          text += csvField(date) + ',' + csvField(t.url) + '\n';
        }
      });
    } else {
      return;
    }

    if (toFile) {
      downloadText(text, fileName(d, ext), mime);
    } else {
      writeScreen(html);
    }
  });

}  //ends getURLs

function gmailUrl(emailadd, d, body){
  return "https://mail.google.com/mail/?view=cm&fs=1&tf=1&source=mailto&to=" + encodeURIComponent(emailadd) +
         "&su=" + encodeURIComponent("URL List from " + headerDate(d)) + "&body=" + body;
}

// Schemes the restore side will open. file: needs the user to turn on
// "Allow access to file URLs" for the extension (see #6).
var OPENABLE = ["http", "https", "ftp", "file"];

// Tab group marker lines written by the text formats (#5), e.g.
//   == Group: Research (blue, collapsed) ==
//   == End group ==
var GROUP_START = /^== Group: (.*) \((\w+)(, collapsed)?\) ==$/;
var GROUP_END = /^== End group ==$/;
var GROUP_COLORS = ["grey", "blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange"];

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

function showStatus(message){
  document.getElementById("list").textContent = message;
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
  return chrome.tabs.query({'currentWindow': true}).then(function(tabs){
    var open = tabs.map(function(tab){ return tab.url || tab.pendingUrl; });
    // A POST is a new request every time, so it is never skipped as "already open".
    var toOpen = entries.filter(function(e){ return e.post || open.indexOf(e.url) == -1; });
    var isFile = function(e){ return /^file:/i.test(e.url); };
    var access = toOpen.some(isFile) ? chrome.extension.isAllowedFileSchemeAccess() : Promise.resolve(true);

    return access.then(function(allowed){
      var skipped = 0;
      if (!allowed) {
        skipped = toOpen.filter(isFile).length;
        toOpen = toOpen.filter(function(e){ return !isFile(e); });
        showStatus("Skipped " + skipped + " file:// link(s). To open them, enable \"Allow access to file URLs\" " +
                   "for Tab-Snap on the extensions page (chrome://extensions).");
      }
      if (toOpen.length == 0) {
        if (!skipped) { showStatus("No new URLs to open."); }
        return;
      }
      // Open in the background so the popup stays alive while the tabs are
      // grouped, then switch to the last one as before.
      return Promise.all(toOpen.map(function(entry){
        var url = entry.post ? chrome.runtime.getURL("post.html") + "#" + encodeURIComponent(entry.url) : entry.url;
        return chrome.tabs.create({url: url, active: false}).then(function(tab){
          return {entry: entry, tab: tab};
        }, function(err){
          showStatus("Could not open " + entry.url + ": " + err.message);
          return {entry: entry, tab: null};
        });
      })).then(function(created){
        return regroup(created).catch(function(err){
          showStatus("Tabs opened, but could not restore groups: " + err.message);
        }).then(function(){
          var last = created.filter(function(c){ return c.tab; }).pop();
          // Keep the popup open when it is showing a message.
          if (last && !skipped) { chrome.tabs.update(last.tab.id, {active: true}); }
        });
      });
    });
  });
}

function testResults(evt){
  if (evt) { evt.preventDefault(); }
  openUrls(extractUrls(document.getElementById("inputbox").value));
}

function handleFileSelect(evt) {
  var f = evt.target.files[0];
  if (!f) {
    alert("Failed to load file");
    return;
  }
  f.text().then(function(contents){
    return openUrls(extractUrls(contents));
  }, function(){
    alert("Failed to load file");
  });
}



document.addEventListener('DOMContentLoaded', function(){
  document.getElementById("getem").addEventListener('click', geturls);
  document.getElementById("copytab").addEventListener('click', copyCurrentTab);
  document.getElementById("restore").addEventListener('submit', testResults);
  document.getElementById('file').addEventListener('change', handleFileSelect);
  // Open the options in their own tab rather than inside the small popup.
  document.getElementById("options").addEventListener('click', function(evt){
    evt.preventDefault();
    chrome.runtime.openOptionsPage();
  });
});

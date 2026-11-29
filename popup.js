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
    hours: t.getHours(),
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

function geturls(){

  var favorite1 = localStorage["output_choice1"] || "text";
  var favorite2 = localStorage["output_choice2"] || "screen";
  var emailadd = localStorage["output_emailadd"] || "";

  chrome.tabs.query({'currentWindow': true}).then(function(tabs){
    var d = snapTime();
    var urls = tabs.map(function(tab){ return {title: tab.title || "", url: tabUrl(tab)}; })
                   .filter(function(t){ return isExportable(t.url); });
    var toFile = favorite2 == "file";
    var html = "", text = "", ext = ".txt", mime = "text/plain";

    if (favorite1 == "clipa") {
      return copyText(urls.map(function(t){ return t.url + "\n"; }).join(""));
    }

    if (favorite1 == "clipb" || favorite1 == "gmail2") {
      var body = urls.map(function(t){ return t.title + ':\n' + t.url + '\n\n'; }).join("");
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
      urls.forEach(function(t){
        html += "<b>" + escapeHtml(t.title) + "</b><br/>" + link(t.url) + "<br/><br/>";
        text += t.title + ':\n' + t.url + '\n\n';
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

// Pull every URL-looking token out of pasted text or a saved text/csv file.
function extractUrls(contents){
  var found = [];
  contents.split(/[\r\n]+/).forEach(function(line){
    line.replace(/["']/g, ' ').split(/\s+/).forEach(function(token){
      var colon = token.indexOf(":");
      if (colon > 0 && OPENABLE.indexOf(token.slice(0, colon).toLowerCase()) != -1) {
        found.push(token);
      }
    });
  });
  return found;
}

function showStatus(message){
  document.getElementById("list").textContent = message;
}

// Open each URL that is not already open in this window.
function openUrls(urls){
  return chrome.tabs.query({'currentWindow': true}).then(function(tabs){
    var open = tabs.map(function(tab){ return tab.url || tab.pendingUrl; });
    var toOpen = urls.filter(function(url){ return open.indexOf(url) == -1; });
    var hasFile = toOpen.some(function(url){ return /^file:/i.test(url); });
    var access = hasFile ? chrome.extension.isAllowedFileSchemeAccess() : Promise.resolve(true);

    return access.then(function(allowed){
      var skipped = 0;
      if (!allowed) {
        skipped = toOpen.filter(function(url){ return /^file:/i.test(url); }).length;
        toOpen = toOpen.filter(function(url){ return !/^file:/i.test(url); });
        showStatus("Skipped " + skipped + " file:// link(s). To open them, enable \"Allow access to file URLs\" " +
                   "for Tab-Snap on the extensions page (chrome://extensions).");
      }
      if (toOpen.length == 0 && !skipped) {
        showStatus("No new URLs to open.");
      }
      toOpen.forEach(function(url){
        // Keep the popup open when it is showing a message.
        var props = skipped ? {url: url, active: false} : {url: url};
        chrome.tabs.create(props).catch(function(err){
          showStatus("Could not open " + url + ": " + err.message);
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

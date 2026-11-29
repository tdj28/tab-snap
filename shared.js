// Tab-Snap: code shared by the popup, the settings page, the background
// service worker and its offscreen page. Tabs, dates and templates, export
// formats and saved settings.

// ---------- Dates ----------

var MONTHS = ["January","February","March","April","May","June","July",
              "August","September","October","November","December"];
var WEEKDAYS = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

// Moment.js date codes, the same ones Obsidian's Templates plugin uses.
// Text in [brackets] is kept as is, so "[at] h:mm" gives "at 8:05".
var DATE_CODES = /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|Do|DD|D|dddd|ddd|d|HH|H|hh|h|mm|m|ss|s|A|a|Z|X/g;

function pad(n){ return (n < 10 ? "0" : "") + n; }

function ordinal(n){
  var suffix = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (suffix[(v - 20) % 10] || suffix[v] || suffix[0]);
}

function formatDate(date, pattern){
  var h = date.getHours();
  return String(pattern).replace(DATE_CODES, function(code, literal){
    if (literal !== undefined) { return literal; }
    switch (code) {
      case "YYYY": return String(date.getFullYear());
      case "YY":   return String(date.getFullYear()).slice(-2);
      case "MMMM": return MONTHS[date.getMonth()];
      case "MMM":  return MONTHS[date.getMonth()].slice(0, 3);
      case "MM":   return pad(date.getMonth() + 1);
      case "M":    return String(date.getMonth() + 1);
      case "Do":   return ordinal(date.getDate());
      case "DD":   return pad(date.getDate());
      case "D":    return String(date.getDate());
      case "dddd": return WEEKDAYS[date.getDay()];
      case "ddd":  return WEEKDAYS[date.getDay()].slice(0, 3);
      case "d":    return String(date.getDay());
      case "HH":   return pad(h);
      case "H":    return String(h);
      case "hh":   return pad(h % 12 || 12);
      case "h":    return String(h % 12 || 12);
      case "mm":   return pad(date.getMinutes());
      case "m":    return String(date.getMinutes());
      case "ss":   return pad(date.getSeconds());
      case "s":    return String(date.getSeconds());
      case "A":    return h < 12 ? "AM" : "PM";
      case "a":    return h < 12 ? "am" : "pm";
      case "Z":
        var offset = -date.getTimezoneOffset(), abs = Math.abs(offset);
        return (offset < 0 ? "-" : "+") + pad(Math.floor(abs / 60)) + ":" + pad(abs % 60);
      case "X":    return String(Math.floor(date.getTime() / 1000));
    }
    return code;
  });
}

// {{title}}, {{url}}, {{date}}, {{date:YYYY-MM-DD}} and so on, as in
// Obsidian's Templates plugin. Unknown placeholders are left as they are.
function fillTemplate(template, values, date, dateFormat){
  return String(template).replace(/\{\{\s*(\w+)\s*(?::([^}]*))?\}\}/g, function(match, name, format){
    if (name == "date" || name == "time") {
      format = format && format.trim();
      return formatDate(date, format || (name == "time" ? "HH:mm" : dateFormat));
    }
    return Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : match;
  });
}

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

function hostOf(url){
  try { return new URL(url).hostname || url; } catch (e) { return url; }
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
    var same = function(other){ return other && other.group && other.group.id === t.group.id; };
    t.groupStart = !!t.group && !same(urls[i - 1]);
    t.groupEnd = !!t.group && !same(urls[i + 1]);
  });
  return urls;
}

// The exportable tabs of a window (the current one by default) as
// {title, url, group}, plus every URL that is open in it (used to skip links
// that are already open when restoring).
function loadWindow(windowId){
  var query = windowId == null ? {currentWindow: true} : {windowId: windowId};
  return chrome.tabs.query(query).then(withGroups).then(function(tabs){
    return {
      open: tabs.map(tabUrl),
      urls: markGroupRuns(tabs
        .map(function(tab){
          var g = tab.group;
          return {title: tab.title || "", url: tabUrl(tab),
                  group: g ? {id: g.id, title: g.title || "", color: g.color, collapsed: !!g.collapsed} : null};
        })
        .filter(function(t){ return isExportable(t.url); }))
    };
  });
}

// ---------- Formats ----------

// RFC 4180: wrap in quotes and double any embedded quotes.
function csvField(s){
  return '"' + String(s).replace(/"/g, '""') + '"';
}

var CSV_DATE = "MMM. D YYYY";

// Each built-in format turns one tab ({title, url}) into its line(s) of text.
// "Titles and URLs" also writes a dated heading and tab group markers.
var FORMATS = {
  text: {
    label: "Titles and URLs",
    description: "Each page title followed by its link, under a dated heading. Keeps tab groups.",
    ext: "txt",
    line: function(t){ return t.title + ":\n" + t.url; }
  },
  simple: {
    label: "URLs only",
    description: "One link per line.",
    ext: "txt",
    line: function(t){ return t.url; }
  },
  csv1: {
    label: "CSV: title, URL",
    description: "For Excel, Numbers or Google Sheets.",
    ext: "csv",
    line: function(t){ return csvField(t.title) + "," + csvField(t.url); }
  },
  csv2: {
    label: "CSV: date, title, URL",
    description: "Adds the date, useful when collecting lists over time.",
    ext: "csv",
    line: function(t, date){ return csvField(date) + "," + csvField(t.title) + "," + csvField(t.url); }
  },
  csv3: {
    label: "CSV: date, URL",
    description: "The date and the link, without titles.",
    ext: "csv",
    line: function(t, date){ return csvField(date) + "," + csvField(t.url); }
  },
  custom: {
    label: "Custom template",
    description: "Your own text before the list, for each tab and after it, e.g. Markdown links.",
    ext: null  // set in the template settings
  }
};

var MIME_TYPES = {
  txt: "text/plain", md: "text/markdown", csv: "text/csv", tsv: "text/tab-separated-values",
  html: "text/html", htm: "text/html", json: "application/json", xml: "application/xml"
};

function groupLine(g){
  return "== Group: " + (g.title || "") + " (" + g.color + (g.collapsed ? ", collapsed" : "") + ") ==";
}

function safeFileName(name){
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").replace(/^[\s.]+|[\s.]+$/g, "") || "Tab_Snap";
}

// Build the export for the saved settings: the text, the items the popup's
// list shows, and the file name and type for downloads.
function buildExport(prefs, urls, now){
  var date = now || new Date();
  var custom = prefs.format == "custom";
  var f = FORMATS[prefs.format];
  var ext = custom ? prefs.fileType : f.ext;
  var items = [], text = "", body = "";

  if (custom) {
    var parts = urls.map(function(t, i){
      var line = fillTemplate(prefs.item, {
        title: t.title, url: t.url, domain: hostOf(t.url),
        group: t.group ? t.group.title : "", n: i + 1, count: urls.length
      }, date, prefs.dateFormat);
      items.push({tab: t, copy: line});
      return line;
    });
    var outer = {count: urls.length};
    var header = fillTemplate(prefs.header, outer, date, prefs.dateFormat);
    var footer = fillTemplate(prefs.footer, outer, date, prefs.dateFormat);
    text = (header ? header + "\n" : "") + parts.join("\n") + "\n" + (footer ? footer + "\n" : "");
    body = text;
  } else {
    var csvDate = formatDate(date, CSV_DATE), markers = prefs.format == "text";
    urls.forEach(function(t){
      var line = f.line(t, csvDate);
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
    text = (markers ? "URL list from " + formatDate(date, prefs.dateFormat) + "\n\n" : "") + body;
  }

  return {
    text: text,
    emailBody: body,
    items: items,
    count: urls.length,
    fileName: safeFileName(fillTemplate(prefs.fileName, {count: urls.length}, date, prefs.dateFormat)) + "." + ext,
    mime: MIME_TYPES[ext] || "text/plain"
  };
}

// ---------- Output ----------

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
  setTimeout(function(){ URL.revokeObjectURL(url); }, 30000);
}

// The async clipboard API needs a focused page, which the offscreen page
// never is, so it falls back to execCommand("copy").
function writeClipboard(text){
  function fallback(){
    var box = document.createElement("textarea");
    box.value = text;
    box.setAttribute("readonly", "");
    box.style.cssText = "position:fixed;top:0;left:-9999px;opacity:0";
    document.body.appendChild(box);
    box.select();
    var copied = document.execCommand("copy");
    box.remove();
    if (!copied) { throw new Error("The browser did not allow copying."); }
  }
  if (navigator.clipboard && navigator.clipboard.writeText && document.hasFocus()) {
    return navigator.clipboard.writeText(text).catch(fallback);
  }
  return new Promise(function(resolve){ fallback(); resolve(); });
}

// ---------- Settings ----------

var DEFAULTS = {
  format: "text",
  email: "",
  dateFormat: "dddd, MMM. D YYYY h:mm A",          // Saturday, Nov. 29 2026 8:45 AM
  fileName: "Tab_Snap_{{date:dddd_MMM_D_YYYY_h_mm_A}}",
  header: "## Tabs from {{date:YYYY-MM-DD HH:mm}}\n",
  item: "- [{{title}}]({{url}})",
  footer: "",
  fileType: "md"
};

var PREF_KEYS = {
  format: "export_format",
  email: "output_emailadd",
  dateFormat: "date_format",
  fileName: "file_name",
  header: "template_header",
  item: "template_item",
  footer: "template_footer",
  fileType: "template_file_type"
};

// Older versions kept the format and where it went in one setting
// (output_choice1). It is read as the starting format and left in place.
var LEGACY_FORMATS = {clipa: "simple", clipb: "text", gmail: "simple", gmail2: "text"};

function readPrefs(){
  var prefs = {};
  Object.keys(PREF_KEYS).forEach(function(name){
    var value = localStorage[PREF_KEYS[name]];
    prefs[name] = value == null ? DEFAULTS[name] : value;
  });
  if (!FORMATS[prefs.format]) {
    var old = localStorage["output_choice1"];
    prefs.format = LEGACY_FORMATS[old] || (FORMATS[old] ? old : DEFAULTS.format);
  }
  // Blank fields mean "use the default".
  ["dateFormat", "fileName", "item"].forEach(function(name){
    if (!String(prefs[name]).trim()) { prefs[name] = DEFAULTS[name]; }
  });
  prefs.fileType = String(prefs.fileType).replace(/^\.+/, "").toLowerCase();
  if (!/^[a-z0-9]{1,10}$/.test(prefs.fileType)) { prefs.fileType = DEFAULTS.fileType; }
  return prefs;
}

function savePref(name, value){
  localStorage[PREF_KEYS[name]] = value;
}

function plural(n, word){
  return n + " " + word + (n == 1 ? "" : "s");
}

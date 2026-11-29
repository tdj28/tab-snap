// Tab-Snap: code shared by the popup and the options page.
// Export formats, destinations and saved preferences.

var MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
var WEEKDAYS = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

// Snapshot of the current time, in the pieces the formats and file names use.
function snapTime(now){
  var t = now || new Date();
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
  return "Tab_Snap_" + d.wday + "_" + d.month + "_" + d.day + "_" + d.year + "_" +
         d.hours + "_" + d.minutes + "_" + d.ampm + ext;
}

// RFC 4180: wrap in quotes and double any embedded quotes.
function csvField(s){
  return '"' + String(s).replace(/"/g, '""') + '"';
}

// Each format turns one tab ({title, url}) into its line(s) of text.
// The "text" format also writes a dated heading and tab group markers.
var FORMATS = {
  text: {
    label: "Titles and URLs",
    description: "Each page title followed by its link. Keeps tab groups.",
    ext: ".txt", mime: "text/plain",
    line: function(t){ return t.title + ":\n" + t.url; }
  },
  simple: {
    label: "URLs only",
    description: "One link per line.",
    ext: ".txt", mime: "text/plain",
    line: function(t){ return t.url; }
  },
  csv1: {
    label: "CSV: title, URL",
    description: "For Excel, Numbers or Google Sheets.",
    ext: ".csv", mime: "text/csv",
    line: function(t){ return csvField(t.title) + "," + csvField(t.url); }
  },
  csv2: {
    label: "CSV: date, title, URL",
    description: "Adds the date, useful when collecting lists over time.",
    ext: ".csv", mime: "text/csv",
    line: function(t, date){ return csvField(date) + "," + csvField(t.title) + "," + csvField(t.url); }
  },
  csv3: {
    label: "CSV: date, URL",
    description: "The date and the link, without titles.",
    ext: ".csv", mime: "text/csv",
    line: function(t, date){ return csvField(date) + "," + csvField(t.url); }
  }
};

var DESTINATIONS = {
  screen: {
    label: "Show in popup", verb: "Show", icon: "list",
    description: "Lists the tabs here, with buttons to copy all of them or one at a time."
  },
  clipboard: {
    label: "Copy to clipboard", verb: "Copy", icon: "copy",
    description: "Copies the list, ready to paste anywhere."
  },
  file: {
    label: "Download a file", verb: "Download", icon: "download",
    description: "Saves a .txt or .csv file named after the date and time."
  },
  gmail: {
    label: "Email with Gmail", verb: "Email", icon: "mail",
    description: "Opens a Gmail draft with the list in it. Long lists are copied to the clipboard instead, for you to paste into the draft."
  }
};

// Older versions kept format and destination in one setting (output_choice1),
// with "to screen" / "to file" in output_choice2. Those are read as the
// starting values and left in place.
var LEGACY_CHOICES = {
  clipa:  ["simple", "clipboard"],
  clipb:  ["text", "clipboard"],
  gmail:  ["simple", "gmail"],
  gmail2: ["text", "gmail"]
};

function readPrefs(){
  var format = localStorage["export_format"];
  var destination = localStorage["export_destination"];
  if (!FORMATS[format] || !DESTINATIONS[destination]) {
    var old = localStorage["output_choice1"];
    var pair = LEGACY_CHOICES[old] ||
               [FORMATS[old] ? old : "text", localStorage["output_choice2"] == "file" ? "file" : "screen"];
    if (!FORMATS[format]) { format = pair[0]; }
    if (!DESTINATIONS[destination]) { destination = pair[1]; }
  }
  return {format: format, destination: destination, email: localStorage["output_emailadd"] || ""};
}

function savePref(name, value){
  var keys = {format: "export_format", destination: "export_destination", email: "output_emailadd"};
  localStorage[keys[name]] = value;
}

function plural(n, word){
  return n + " " + word + (n == 1 ? "" : "s");
}

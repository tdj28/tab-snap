// Tab-Snap settings. Changes are saved as soon as they are made.
// Formats, templates and preferences live in shared.js.

function $(id){ return document.getElementById(id); }

var SAMPLE_TABS = [
  {title: "Example Domain", url: "https://example.com/", group: null},
  {title: "Tab-Snap", url: "https://github.com/tdj28/tab-snap",
   group: {id: 1, title: "Projects", color: "blue", collapsed: false}}
];

// The text settings, each with a Reset button.
var TEXT_FIELDS = ["header", "item", "footer", "fileType", "dateFormat", "fileName"];

var DATE_CODES_HELP = [
  ["YYYY", "Year"], ["YY", "Two-digit year"],
  ["MMMM", "Month"], ["MMM", "Short month"], ["MM", "Month number, two digits"], ["M", "Month number"],
  ["DD", "Day, two digits"], ["D", "Day"], ["Do", "Day with suffix"],
  ["dddd", "Weekday"], ["ddd", "Short weekday"],
  ["HH", "Hour, 24-hour clock"], ["H", "Hour, 24-hour, one digit if it can"],
  ["hh", "Hour, 12-hour clock"], ["h", "Hour, 12-hour, one digit if it can"],
  ["mm", "Minutes"], ["ss", "Seconds"], ["A", "AM or PM"], ["a", "am or pm"],
  ["Z", "Time zone offset"], ["X", "Unix time in seconds"],
  ["[text]", "Kept as is, e.g. [at] for the word \"at\""]
];

var toastTimer;
function showSaved(){
  var toast = $("toast");
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function(){ toast.classList.remove("show"); }, 1400);
}

// One radio "card" per format: label, description and a sample of the
// output, which refresh() keeps up to date.
var samples = {};

function addChoices(fieldset, name, options, value){
  Object.keys(options).forEach(function(key){
    var option = options[key];
    var label = document.createElement("label");
    label.className = "choice";

    var input = document.createElement("input");
    input.type = "radio";
    input.name = name;
    input.value = key;
    input.checked = key == value;
    input.addEventListener("change", function(){
      savePref(name, key);
      refresh();
      showSaved();
    });

    var title = document.createElement("strong");
    title.textContent = option.label;
    var hint = document.createElement("span");
    hint.className = "hint";
    hint.textContent = option.description;
    var pre = document.createElement("pre");
    pre.className = "sample";
    samples[key] = pre;
    label.append(input, title, hint, pre);
    fieldset.appendChild(label);
  });
}

function storedValue(name){
  var value = localStorage[PREF_KEYS[name]];
  return value == null ? DEFAULTS[name] : value;
}

// Redraw every sample and preview from the saved settings.
function refresh(){
  var prefs = readPrefs(), now = new Date();
  Object.keys(samples).forEach(function(key){
    var p = Object.assign({}, prefs, {format: key});
    samples[key].textContent = buildExport(p, SAMPLE_TABS.slice(0, 1), now).text.trim();
  });
  $("custom-panel").hidden = prefs.format != "custom";
  $("template-preview").textContent = buildExport(Object.assign({}, prefs, {format: "custom"}), SAMPLE_TABS, now).text;
  $("date-preview").textContent = formatDate(now, prefs.dateFormat);
  $("file-preview").textContent = buildExport(prefs, SAMPLE_TABS, now).fileName;
  TEXT_FIELDS.forEach(function(name){
    $("reset-" + name).hidden = $(name).value == DEFAULTS[name];
  });
}

function wireTextField(name){
  var field = $(name);
  field.value = storedValue(name);
  field.addEventListener("input", function(){
    savePref(name, field.value);
    refresh();
  });
  field.addEventListener("change", showSaved);
  $("reset-" + name).addEventListener("click", function(){
    field.value = DEFAULTS[name];
    savePref(name, field.value);
    refresh();
    showSaved();
    field.focus();
  });
}

function fillDateCodes(){
  var list = $("date-codes"), now = new Date();
  DATE_CODES_HELP.forEach(function(row){
    var dt = document.createElement("dt");
    var code = document.createElement("code");
    code.textContent = row[0];
    dt.appendChild(code);
    var dd = document.createElement("dd");
    dd.textContent = row[1] + " · " + formatDate(now, row[0]);
    list.append(dt, dd);
  });
}

// The browser-wide shortcuts are set on the browser's shortcuts page.
function showShortcuts(){
  if (!window.chrome || !chrome.commands || !chrome.commands.getAll) { return; }
  chrome.commands.getAll().then(function(commands){
    commands.forEach(function(c){
      var key = document.querySelector('[data-command="' + c.name + '"]');
      if (key) {
        key.textContent = c.shortcut || "Not set";
        key.classList.toggle("unset", !c.shortcut);
      }
    });
  });
}

(function init(){
  var prefs = readPrefs();
  addChoices($("formats"), "format", FORMATS, prefs.format);
  TEXT_FIELDS.forEach(wireTextField);
  fillDateCodes();

  var email = $("email");
  email.value = prefs.email;
  email.addEventListener("change", function(){
    savePref("email", email.value.trim());
    showSaved();
  });

  $("change-shortcuts").addEventListener("click", function(){
    var browser = /\bEdg\//.test(navigator.userAgent) ? "edge" : "chrome";
    chrome.tabs.create({url: browser + "://extensions/shortcuts"});
  });
  showShortcuts();
  // Pick up shortcuts changed in another tab.
  window.addEventListener("focus", showShortcuts);

  if (window.chrome && chrome.runtime && chrome.runtime.getManifest) {
    $("version").textContent = "version " + chrome.runtime.getManifest().version;
  }
  refresh();
})();

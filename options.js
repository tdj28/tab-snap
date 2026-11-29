// Tab-Snap settings. Changes are saved as soon as they are made.
// Formats, destinations and preferences live in shared.js.

var SAMPLE_TAB = {title: "Example Domain", url: "https://example.com/"};

var toastTimer;
function showSaved(){
  var toast = document.getElementById("toast");
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function(){ toast.classList.remove("show"); }, 1400);
}

// One radio "card" per choice: label, description and, for formats, a
// sample of the output.
function addChoices(fieldset, name, options, value, sample){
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
      showSaved();
    });

    var title = document.createElement("strong");
    title.textContent = option.label;
    var hint = document.createElement("span");
    hint.className = "hint";
    hint.textContent = option.description;
    label.append(input, title, hint);

    if (sample) {
      var pre = document.createElement("pre");
      pre.className = "sample";
      pre.textContent = sample(option);
      label.append(pre);
    }
    fieldset.appendChild(label);
  });
}

(function init(){
  var prefs = readPrefs();
  var date = shortDate(snapTime());

  addChoices(document.getElementById("formats"), "format", FORMATS, prefs.format, function(f){
    return f.line(SAMPLE_TAB, date);
  });
  addChoices(document.getElementById("destinations"), "destination", DESTINATIONS, prefs.destination);

  var email = document.getElementById("email");
  email.value = prefs.email;
  email.addEventListener("change", function(){
    savePref("email", email.value.trim());
    showSaved();
  });

  if (window.chrome && chrome.runtime && chrome.runtime.getManifest) {
    document.getElementById("version").textContent = "version " + chrome.runtime.getManifest().version;
  }
})();

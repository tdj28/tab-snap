// Saves options to localStorage.
function save_options() {
  localStorage["output_choice1"] = document.getElementById("output1").value;
  localStorage["output_choice2"] = document.getElementById("output2").value;
  flashStatus("status");
}

function save_options2(evt) {
  // The button sits inside a <form>; without this the page reloads.
  if (evt) { evt.preventDefault(); }
  localStorage["output_emailadd"] = document.getElementById("emailadded").value.trim();
  flashStatus("status2");
}

// Update status to let user know options were saved.
function flashStatus(id) {
  var status = document.getElementById(id);
  status.textContent = "Options Saved.";
  setTimeout(function() {
    status.textContent = "";
  }, 750);
}

function restoreSelect(id, saved) {
  if (!saved) {
    return;
  }
  var select = document.getElementById(id);
  for (var i = 0; i < select.options.length; i++) {
    if (select.options[i].value == saved) {
      select.selectedIndex = i;
      break;
    }
  }
}

// Restores saved values. Each one is restored on its own, so a missing
// first choice no longer skips the second, and the saved Gmail recipient
// is shown again.
function restore_options() {
  restoreSelect("output1", localStorage["output_choice1"]);
  restoreSelect("output2", localStorage["output_choice2"]);
  document.getElementById("emailadded").value = localStorage["output_emailadd"] || "";
}

document.addEventListener('DOMContentLoaded', restore_options);
document.querySelector('#save').addEventListener('click', save_options);
document.querySelector('#save2').addEventListener('click', save_options2);

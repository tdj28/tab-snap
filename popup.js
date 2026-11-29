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

function copyText(text){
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
    document.getElementById("getgone").textContent = "URLs copied!";
  });
}

// Replace the popup with the rendered list (the original screen behaviour).
function writeScreen(html){
  document.open();
  document.write(html);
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

/*
function testResults(){

  clipboardBuffer.val('');
  clipboardBuffer.select();
  document.execCommand('paste')
		
 window.contents=clipboardBuffer.val();
// jQuery('#getgone').html(window.contents);

 // window.contents = this.form.inputbox.value;
  chrome.tabs.query({'currentWindow': true}, function(tabs) { 
 
  var lines = window.contents.split(/[\r\n|\n]+/);
               var firstr=[];
              var secstr=[];
                window.openthistab=false;
                for(i=0;i<lines.length;i++) {
                     
                      lines[i]=lines[i].replace(/["']/g,' ');
                      lines[i]=lines[i].replace(/(\r\n|\n|\r)/gm," ");;
                                           
                      firstr = lines[i].split(/\s+/g);
		      window.openthistab=false;
                      // Useful rows now:
                      for(j=0;j<firstr.length;j++){
                          
                           secstr=firstr[j].split(":");
                           var tempo=firstr[j];
                           if(secstr[0]=="http" || secstr[0]=="https" || secstr[0]=="ftp"){
                                window.openthistab=true;
                              // console.log("test");
                                //   console.log(window.openthistab);	
                               tabs.forEach(function(tab){ if(tab.url == tempo){window.openthistab = false;}});
                               //console.log(window.openthistab);
                                     						                                           
			       if(window.openthistab){window.openthese.push(firstr[j]); console.log("pushed");}//chrome.tabs.create({'url': firstr[j]},function(){});}  //firstr[j]
                       }
		      }
		}
     gogo()
  });
  
   // console.log("hey");
}
*/

function testResults(){

  window.contents = this.form.inputbox.value;
  chrome.tabs.query({'currentWindow': true}).then(function(tabs) { 
 
  var lines = window.contents.split(/[\r\n|\n]+/);
               var firstr=[];
              var secstr=[];
                window.openthistab=false;
                for(i=0;i<lines.length;i++) {
                     
                      lines[i]=lines[i].replace(/["']/g,' ');
                      lines[i]=lines[i].replace(/(\r\n|\n|\r)/gm," ");;
                                           
                      firstr = lines[i].split(/\s+/g);
		      window.openthistab=false;
                      // Useful rows now:
                      for(j=0;j<firstr.length;j++){
                          
                           secstr=firstr[j].split(":");
                           var tempo=firstr[j];
                           if(secstr[0]=="http" || secstr[0]=="https" || secstr[0]=="ftp"){
                                window.openthistab=true;
                              // console.log("test");
                                //   console.log(window.openthistab);	
                               tabs.forEach(function(tab){ if(tab.url == tempo){window.openthistab = false;}});
                               //console.log(window.openthistab);
                                     						                                           
			       if(window.openthistab){window.openthese.push(firstr[j]); console.log("pushed");}//chrome.tabs.create({'url': firstr[j]},function(){});}  //firstr[j]
                           }
		      }
		}
     gogo()
  });
  
    console.log("hey");
}
	
function sleep(milliseconds) {
  var start = new Date().getTime();
  for (var i = 0; i < 1e7; i++) {
    if ((new Date().getTime() - start) > milliseconds){
      break;
    }
  }
}

function gogo(){

 console.log(window.openthese.length);
    var j=0;
    while(j<window.openthese.length){
        for(k=j;k<(j+1);k++){
            chrome.tabs.create({'url': window.openthese[k]},function(){});
        }
        j=j+1;
    }
}



function testResults(){

  window.contents = this.form.inputbox.value;
  chrome.tabs.query({'currentWindow': true}).then(function(tabs) { 
 
  var lines = window.contents.split(/[\r\n|\n]+/);
               var firstr=[];
              var secstr=[];
                window.openthistab=false;
                for(i=0;i<lines.length;i++) {
                     
                      lines[i]=lines[i].replace(/["']/g,' ');
                      lines[i]=lines[i].replace(/(\r\n|\n|\r)/gm," ");;
                                           
                      firstr = lines[i].split(/\s+/g);
		      window.openthistab=false;
                      // Useful rows now:
                      for(j=0;j<firstr.length;j++){
                          
                           secstr=firstr[j].split(":");
                           var tempo=firstr[j];
                           if(secstr[0]=="http" || secstr[0]=="https" || secstr[0]=="ftp"){
                                window.openthistab=true;
                              // console.log("test");
                                //   console.log(window.openthistab);	
                               tabs.forEach(function(tab){ if(tab.url == tempo){window.openthistab = false;}});
                               //console.log(window.openthistab);
                                     						                                           
			       if(window.openthistab){window.openthese.push(firstr[j]); console.log("pushed");}//chrome.tabs.create({'url': firstr[j]},function(){});}  //firstr[j]
                           }
		      }
		}
     gogo()
  });
  
    console.log("hey");
}
		
function handleFileSelect(evt) {
 chrome.tabs.query({'currentWindow': true}).then(function(tabs) { 
  console.log("here");
  var f = evt.target.files[0]; 
   // back.dothis.try(evt);//evt.target.files[0]; 
  console.log("there");
    if (f) {
      var r = new FileReader();
      r.onload = function(e) { 
	      var contents = e.target.result;
              var lines = contents.split(/[\r\n|\n]+/);
             // window.openthistab=false;
              var firstr;
              var secstr;
               console.log("here");
                for(i=0;i<lines.length;i++) {
                console.log("there");
                      lines[i]=lines[i].replace(/["']/g,' ');
                      lines[i]=lines[i].replace(/(\r\n|\n|\r)/gm," ");;
                      firstr = lines[i].split(/\s+/g);
                    //  window.openthistab=false;
                         for(j=0;j<firstr.length;j++){
                            secstr=firstr[j].split(":");
                            var tempo=firstr[j];
                            if(secstr[0]=="http" || secstr[0]=="https" || secstr[0]=="ftp"){
                                     window.openthistab=true;
                                     tabs.forEach(function(tab){ if(tab.url == tempo){window.openthistab = false;}});
                                   // chrome.tabs.create({'url': firstr[j]},function(){});
                                     if(window.openthistab){window.openthese.push(firstr[j]); console.log("pushed");}
                            }                
  
    
             }
            }

       gogo();
  
      }
      r.readAsText(f);
    } else { 
      alert("Failed to load file");
    }

});
 
}



function gogo(){
  
 console.log(window.openthese.length);
    var j=0;
    while(j<window.openthese.length){
        for(k=j;k<(j+1);k++){
            chrome.tabs.create({'url': window.openthese[k]},function(){});
        }
        j=j+1;
    }
}



document.addEventListener('DOMContentLoaded', function(){
console.log("sup");
document.getElementById("getem").addEventListener('click', geturls);
//document.getElementById("pastem").addEventListener('click',testResults);
document.getElementById("button1").addEventListener('click',testResults);
document.getElementById('file').addEventListener('change',handleFileSelect);

});


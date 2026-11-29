// Opened by the popup as post.html#<encoded URL> for list lines written as
// "POST https://host/path?a=1&b=2" (#1). The query parameters are sent as
// form fields in a POST to https://host/path.
(function(){
  var message = document.getElementById("message");
  function fail(text){
    document.getElementById("spinner").hidden = true;
    message.textContent = text;
  }
  var target;
  try {
    target = new URL(decodeURIComponent(location.hash.slice(1)));
  } catch (e) {
    fail("Not a valid URL.");
    return;
  }
  if (target.protocol != "http:" && target.protocol != "https:") {
    fail("Only http and https URLs can be sent as POST.");
    return;
  }

  var form = document.getElementById("post");
  form.action = target.origin + target.pathname;
  target.searchParams.forEach(function(value, name){
    var input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.appendChild(input);
  });
  message.textContent = "Sending POST request to " + form.action + "…";
  form.submit();
})();

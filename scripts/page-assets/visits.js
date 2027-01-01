// public/visits.js — the site's own visit count (scripts/visits.ts; Privacy → "Counting visits"). When a page has loaded it
// tells our own server which page was opened, without what follows "?" or "#", and the name of the site the person came
// from. No cookie, no id, nothing about the device. Nothing is sent when Settings says no or cannot be read, when the browser asks
// sites not to track, offline, or on any other address than the site's own.
(function () {
  var choice;
  try { choice = JSON.parse(localStorage.getItem("APP_ID:v1:visits") || "null"); } catch { return; /* storage blocked: a "no" could not be kept, so nothing is sent */ }
  if (choice === "off" || navigator.globalPrivacyControl === true || navigator.doNotTrack === "1") return;
  if (location.host !== "APP_HOST" || !navigator.onLine) return;
  var from = "";
  try { from = new URL(document.referrer).hostname; } catch { /* no site before this one */ }
  var body = JSON.stringify({ page: location.pathname.replace(/index\.html$/, ""), from: from === location.hostname ? "" : from });
  var send = function () { fetch("VISITS_URL", { method: "POST", body: body, keepalive: true, credentials: "omit" }).catch(function () { /* a count that is lost is lost */ }); };
  // A page loaded out of sight (an update put in after the person switched away, a page the browser prepared) is opened when it is shown.
  var opened = function () {
    if (document.visibilityState === "hidden") document.addEventListener("visibilitychange", send, { once: true });
    else send();
  };
  if (document.readyState === "complete") opened();
  else window.addEventListener("load", opened, { once: true });
})();

// public/visits.js — anonymous visit counting (scripts/visits.ts; Privacy → "Counting visits"). After the page has loaded
// it adds Cloudflare's script, which reports the page's address without what follows "?" or "#", the browser and the
// loading times. Nothing is added unless the person said yes in Settings, nor when the browser asks sites not to
// track, offline, on any other address than the site's own, or in an automated browser (our own checks).
(function () {
  var choice = null;
  try { choice = JSON.parse(localStorage.getItem("APP_ID:v1:visits") || "null"); } catch { /* storage blocked: nobody said yes */ }
  if (choice !== "on" || navigator.globalPrivacyControl === true || navigator.doNotTrack === "1") return;
  if (location.host !== "APP_HOST" || navigator.webdriver || !navigator.onLine) return;
  var add = function () {
    var script = document.createElement("script");
    script.src = "BEACON_SCRIPT";
    // spa: false — one count per page load; moving between the tools is never reported.
    script.dataset.cfBeacon = JSON.stringify({ token: "SITE_TOKEN", spa: false });
    document.head.append(script);
  };
  if (document.readyState === "complete") add();
  else window.addEventListener("load", add, { once: true });
})();

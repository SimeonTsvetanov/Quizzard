// public/error-page.js — fills the requested path into 404.html and the report link.
// External file (CSP forbids inline scripts). textContent only — never innerHTML.
// Offline (the service worker served this page for an uncached address): show the offline variant.
(function () {
  // The app's language (Settings → Language, saved as JSON): each other language's texts sit in data-<code> and
  // data-<code>-offline attributes of 404.html, its two tab titles here — a language without them stays English.
  var TITLES = { bg: { missing: "Страницата не е намерена ", offline: "Няма връзка " }, de: { missing: "Seite nicht gefunden ", offline: "Keine Verbindung " } };
  var lang;
  try { lang = JSON.parse(localStorage.getItem("quizzard:v1:lang") || "null"); } catch { lang = null; }
  var own = typeof lang === "string" && Object.prototype.hasOwnProperty.call(TITLES, lang) ? lang : null;
  if (own) {
    document.documentElement.lang = own;
    document.querySelectorAll(`[data-${own}]`).forEach(function (el) { el.textContent = el.getAttribute(`data-${own}`); });
    document.title = document.title.replace(/^[^·]*/, TITLES[own].missing);
  }
  if (!navigator.onLine) {
    document.querySelectorAll("[data-ep-offline-text]").forEach(function (el) { el.textContent = el.getAttribute(own ? `data-${own}-offline` : "data-ep-offline-text"); });
    document.querySelectorAll("[data-ep-online]").forEach(function (el) { el.hidden = true; });
    document.querySelectorAll("[data-ep-offline]").forEach(function (el) { el.hidden = false; });
    document.title = document.title.replace(/^[^·]*/, own ? TITLES[own].offline : "Offline ");
  }
  var path = decodeURIComponent(location.pathname + location.search).slice(0, 200);
  var el = document.querySelector("[data-ep-path]");
  if (el) el.textContent = path;
  var report = document.querySelector("[data-ep-report]");
  if (report) {
    var body = `Broken link: ${location.href}\nReferrer: ${document.referrer || "(none)"}`;
    report.href += `&body=${encodeURIComponent(body)}`;
  }
})();

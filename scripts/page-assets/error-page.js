// public/error-page.js — fills the requested path into 404.html and the report link.
// External file (CSP forbids inline scripts). textContent only — never innerHTML.
// Offline (the service worker served this page for an uncached address): show the offline variant.
(function () {
  // The language: the address's folder when it is a language on show (a dead link under /de/, or the service worker's
  // offline fallback there), else the choice saved in Settings (JSON), else English — the app's own order
  // (app/src/i18n/address.ts). Each other language's texts sit in data-<code> and data-<code>-offline attributes of
  // 404.html, its two tab titles here; data-ep-languages (generated) lists the languages on show, default first.
  var TITLES = { bg: { missing: "Страницата не е намерена ", offline: "Няма връзка " }, de: { missing: "Seite nicht gefunden ", offline: "Keine Verbindung " } };
  var shown = (document.documentElement.getAttribute("data-ep-languages") || "").split(" ").slice(1);
  var policyLanguages = (document.documentElement.getAttribute("data-ep-policy-languages") || "en").split(" ");
  var homes = document.querySelectorAll("[data-ep-home]");
  var base = homes.length > 0 ? homes[0].getAttribute("href") : "/";
  var isOwn = function (code) { return typeof code === "string" && shown.indexOf(code) !== -1 && Object.prototype.hasOwnProperty.call(TITLES, code); };
  var folder = location.pathname.indexOf(base) === 0 ? location.pathname.slice(base.length).split("/")[0] : "";
  var saved;
  try { saved = JSON.parse(localStorage.getItem("quizzard:v1:lang") || "null"); } catch { saved = null; }
  var own = null;
  if (isOwn(folder)) own = folder;
  else if (isOwn(saved)) own = saved;
  if (own) {
    document.documentElement.lang = own;
    document.querySelectorAll(`[data-${own}]`).forEach(function (el) { el.textContent = el.getAttribute(`data-${own}`); });
    document.title = document.title.replace(/^[^·]*/, TITLES[own].missing);
    homes.forEach(function (el) { el.setAttribute("href", `${base}${own}/`); });
    document.querySelectorAll(`[data-${own}-label]`).forEach(function (el) { el.setAttribute("aria-label", el.getAttribute(`data-${own}-label`)); });
    // Policy pages not written in this language: their links say so, in words and with hreflang, as in the app's footer.
    if (policyLanguages.indexOf(own) === -1) {
      document.querySelectorAll("[data-ep-policy-note]").forEach(function (el) { el.hidden = false; });
      document.querySelectorAll('.ep-footer a[href*="/"]:not([target])').forEach(function (el) { el.setAttribute("hreflang", policyLanguages[0]); });
    }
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

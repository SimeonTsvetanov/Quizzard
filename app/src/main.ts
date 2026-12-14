import "./zod-setup.ts"; // first: before any module creates a Zod schema (CSP; frontend-level1 §5)
// Static font files, one per weight in use — not the variable builds: WebKit on Linux drew variable-font text so
// slowly that Home fell to a few frames a second (measured on CI, DECISIONS 2026-11-23).
import "@fontsource/manrope/400.css"; // text
import "@fontsource/manrope/500.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/unbounded/600.css"; // headings and the big numbers
import "@fontsource/unbounded/700.css";
import "./styles/app.css"; // layer order, tokens, accent and every app style (design → css-architecture)
import { app, type LongText } from "./config.ts";
import { hydrateIcons } from "./ui/icons.ts";
import { applyTheme, getTheme, initTheme } from "./ui/theme.ts";
import { initBackdrop } from "./ui/scene.ts";
import { getLanguage, initI18n, t } from "./i18n/index.ts";
import { withLongTexts } from "./i18n/long-texts.ts";
import { shareApp } from "./ui/share.ts";
import { installErrorScreen, show as showErrorScreen } from "./ui/error-screen.ts";
import { initOfflineIndicator } from "./ui/offline.ts";
import { initTitle } from "./ui/title.ts";
import { noteUpdate, openWhatsNew } from "./ui/whats-new.ts";
import { flushReportQueue } from "./ui/report-queue.ts";
import { initInstall, openInstall, updateMenuLabel } from "./ui/install.ts";
import { checkNow, initPwa } from "./pwa.ts";
import { relocateToasts, showToast } from "./ui/toast.ts";
import { returnToMenuAfter } from "./ui/menu-return.ts";
import { startMenuSwipeWhereUsed } from "./ui/menu-swipe-loader.ts";
import { dropKeptEntry, forgetKeptEntry, keepEntry, leaveStaleLayerEntry, openLayer } from "./router/layers.ts";
import { trackKeyboardInset } from "./ui/keyboard-inset.ts";
import { miniApps, registryErrors } from "./miniapps/registry.ts";
import { startScreens } from "./router/screen.ts";
import { startSplash } from "./ui/splash.ts";

// First: every later module (incl. the error screen) uses t(). English is ready at once; another language's words come
// in their own chunk (preloaded by its page), and nothing is drawn before they are in (languages PLAN G-07). No
// top-level await: it would make the build split this entry into many chunks (a lazy chunk may not import from an
// entry that is still waiting), so the drawing steps below run once the language is shown.
const languageShown = initI18n({ announce: (message) => { showToast({ message }); } });
installErrorScreen(); // in English until the language on show is in

/** Draws the shell's own parts: icons, theme, title, install, footer values and the header's shadow. */
function drawShell(): void {
  hydrateIcons();
  initTheme();
  initBackdrop();
  trackKeyboardInset(); // sheets stay above the on-screen keyboard (iOS Safari needs the measured inset)
  initOfflineIndicator();
  initTitle();
  initInstall();
  // Language switch: static HTML is re-translated by setLanguage(); refresh the JS-set labels too.
  document.addEventListener("i18n:change", () => { applyTheme(getTheme()); updateMenuLabel(); });

  // Footer: runtime year (never hard-coded) and version.
  document.querySelectorAll("[data-year]").forEach((el) => { el.textContent = String(new Date().getFullYear()); });
  document.querySelectorAll("[data-version]").forEach((el) => { el.textContent = app.version; });

  // LinkedIn from app.config (the static link is the default; hidden if the app has none).
  document.querySelectorAll<HTMLAnchorElement>("[data-author-linkedin]").forEach((a) => {
    if (app.author.linkedin) a.href = app.author.linkedin; else a.remove();
  });

  // Contact email rendered by JS only (anti-scraping, APP-STANDARD §7).
  document.querySelectorAll<HTMLAnchorElement>("[data-contact]").forEach((a) => {
    a.href = `mailto:${app.contact.email}`;
    a.textContent = app.contact.email;
  });

  // Header shadow after scrolling (IntersectionObserver, no scroll listeners).
  const header = document.querySelector<HTMLElement>("[data-header]");
  const sentinel = document.querySelector("[data-sentinel]");
  if (header && sentinel) {
    new IntersectionObserver(([entry]) => {
      header.toggleAttribute("data-scrolled", entry ? !entry.isIntersecting : false);
    }).observe(sentinel);
  }
}

// Actions: menu items, header buttons and deep links (#help, #settings, …) share one table.
const menu = document.querySelector<HTMLDialogElement>("[data-menu]");
// An action may open its sheet a moment later (What's new loads its lines first): it returns when the sheet is open.
// Help, Settings, About and Report load on first use (Home's 60 KB, DECISIONS 2026-12-08, -11; Help and About with their
// long app texts, -14), precached, so they open offline too. Each run counts as a request: a sheet that arrives late
// opens only when nothing was asked for meanwhile (a deep link changed from #help to #settings must end on Settings).
let requests = 0;
let menuEntryFor = 0; // the request of the menu item that last kept the menu's history entry (router/layers.ts)
// Each on its own, not chained: the build then wraps exactly this import, so a failed chunk goes through `vite:preloadError`
// like every lazy part (pwa.ts reloads once for a chunk a deploy replaced); chained, a stale chunk would never heal.
const loadHelp = (): Promise<{ readonly openHelp: (texts: LongText) => void } | undefined> => import("./ui/help.ts");
const loadSettings = (): Promise<{ readonly openSettings: () => void } | undefined> => import("./ui/settings.ts");
const loadAbout = (): Promise<{ readonly openAbout: (texts: LongText) => void } | undefined> => import("./ui/about.ts");
const loadReport = (): Promise<{ readonly openReport: () => void } | undefined> => import("./ui/report.ts");

/** The menu entry of a sheet that loads on first use. */
type SheetLabel = "shell.menu.help" | "shell.menu.settings" | "shell.menu.about" | "shell.menu.report";

/**
 * Returns the action that loads a sheet's code and opens it, unless a newer request came meanwhile.
 * @param name - the action's name (its deep link, `#<name>`); `label` is its menu entry, for the note when it cannot load
 */
function lazySheet<M>(name: string, label: SheetLabel, load: () => Promise<M | undefined>, open: (module: M) => void): () => Promise<void> {
  return () => {
    const request = requests;
    const asked = location.hash;
    return load().then((module) => {
      // No module: the chunk failed and pwa.ts is reloading the page for it (Vite then resolves the import with
      // `undefined`, as for a mini-app in miniapps/outlet.ts).
      if (module === undefined) return;
      // The address may have moved on to another sheet whose hashchange has not fired yet: opening this one now would
      // write its address back over it. An address that only stayed (#share never clears) is no such move.
      const named = location.hash.slice(1);
      const movedOn = location.hash !== asked && named !== name && Object.hasOwn(actions, named);
      if (request === requests && !movedOn) open(module);
    }, () => {
      // The chunk did not arrive a second time within a minute (the first failure reloads the page, pwa.ts): a first
      // visit that lost its connection before the app was saved for offline use. A note, not the error screen:
      // nothing is broken, and the next tap tries again.
      showToast({ message: t("app.sheetOffline", { sheet: t(label) }) });
    });
  };
}
const actions: Record<string, () => void | Promise<void>> = {
  help: lazySheet("help", "shell.menu.help", withLongTexts(loadHelp, getLanguage), ({ module, texts }) => { module.openHelp(texts); }),
  settings: lazySheet("settings", "shell.menu.settings", loadSettings, (module) => { module.openSettings(); }),
  about: lazySheet("about", "shell.menu.about", withLongTexts(loadAbout, getLanguage), ({ module, texts }) => { module.openAbout(texts); }),
  report: lazySheet("report", "shell.menu.report", loadReport, (module) => { module.openReport(); }),
  "whats-new": openWhatsNew, install: openInstall, share: () => { void shareApp(); }, update: () => { void checkNow(); },
};
/** Runs an action by its name and counts it as the newest request. */
function runAction(name: string): void | Promise<void> {
  requests += 1;
  return actions[name]?.();
}
/** Opens the menu. */
function showMenu(): void {
  if (menu === null || menu.open) return;
  menu.showModal();
  openLayer(menu); // Back closes it; shown again under its item's sheet, it is back on its own entry
  relocateToasts(); // a visible toast (e.g. the update offer) moves into the menu, not under it
}
const openFromHash = (): void => {
  const name = location.hash.slice(1);
  if (name !== "share" && name !== "update" && Object.hasOwn(actions, name)) void runAction(name);
};

/** Starts the app once the language on show is in: actions, menu, screens, reports, updates and the splash. */
function startApp(): void {
  document.addEventListener("click", (e) => {
    const target = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-action]") : null;
    const name = target?.dataset["action"];
    if (!name || !Object.hasOwn(actions, name)) return;
    e.preventDefault();
    const isFromMenu = menu?.contains(target) ?? false;
    // Opened from the menu → closing it leads back to the menu, not two steps back to the screen. Share and the update
    // check are actions, not places; a sheet that arrived after a newer request is not this item's sheet.
    const isPlace = isFromMenu && name !== "share" && name !== "update";
    // The menu's history entry stays under the sheet that leads back to it, or becomes the Share sheet's (router/layers.ts).
    if (menu !== null && isFromMenu) keepEntry(menu, isPlace ? "hold" : "pass");
    menu?.close();
    const opened = runAction(name);
    const request = requests;
    if (menu === null || !isFromMenu) return;
    menuEntryFor = request;
    void Promise.resolve(opened).then(() => {
      if (menuEntryFor !== request) return; // a later item of the menu keeps the entry now
      if (request !== requests) forgetKeptEntry(menu); // overtaken (Share from the header while Help loaded): no sheet comes
      else if (isPlace) returnToMenuAfter(target, showMenu);
      dropKeptEntry(menu); // nothing opened (the device's own share sheet, an update check): the entry goes
    });
  });
  window.addEventListener("hashchange", openFromHash);

  // Screens: Home or one mini-app (#/<id>), header Back, title. Development and the e2e build check
  // the registry first; production relies on registry.test.ts and ships without the validator.
  const registryProblems = import.meta.env.DEV || import.meta.env.MODE === "e2e" ? registryErrors() : [];
  if (registryProblems.length > 0) showErrorScreen(new Error(registryProblems.map(({ code, message }) => `${code}: ${message}`).join("\n")));
  else startScreens(miniApps);
  openFromHash(); // after the router: a #help launch opens over the Home it shows
  leaveStaleLayerEntry(); // Back and Forward from now on; a reload with the menu open: nothing is open over its entry

  document.querySelector("[data-menu-open]")?.addEventListener("click", showMenu);
  document.querySelector("[data-menu-close]")?.addEventListener("click", () => { menu?.close(); });
  // Light dismiss: a tap outside the menu closes it.
  menu?.addEventListener("click", (e) => {
    const r = menu.getBoundingClientRect();
    if (e.target === menu && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) menu.close();
  });

  window.addEventListener("online", flushReportQueue);
  flushReportQueue();
  noteUpdate();
  initPwa();
  startSplash();
  const menuButton = document.querySelector<HTMLElement>("[data-menu-open]");
  if (menu !== null && menuButton !== null) startMenuSwipeWhereUsed({ menu, menuButton, openMenu: showMenu });
}

void languageShown.then(() => {
  drawShell();
  startApp();
});

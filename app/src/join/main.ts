// Entry of the phone page /join (app/join/index.html, built by vite.join.config.ts apart from the app; online
// ARCHITECTURE §7): the shell's tokens, base styles and fonts and the quiz stage's colours (styles/join-page.css), then
// the phone package. No shell, no service worker, no update code: the page never reloads inside a room (SPEC B5).
import "../styles/join-page.css";
import { startJoinPage } from "@simeonts/quizzard-quiz-online/phone";

const root = document.querySelector<HTMLElement>("[data-join]");
const base = new URL("../", document.baseURI).pathname;
/** The app's name, as the build wrote it into the page (app.config `name`). */
const appName = document.querySelector<HTMLMetaElement>('meta[name="application-name"]')?.content ?? "";

if (root !== null) {
  const page = startJoinPage({
    root,
    rooms: __QUIZZARD_ROOMS__,
    home: base,
    brand: { name: appName, logo: `${base}logo.svg` },
    // Opened from the app ("Join a game" in Quizzes), the page speaks the app's language: `?lang=bg`; else the browser's.
    languages: [new URLSearchParams(location.search).get("lang") ?? "", ...navigator.languages].filter((lang) => lang !== ""),
    location: {
      hash: location.hash,
      pathname: location.pathname,
      replace: (url) => { location.replace(url); },
      // An empty PIN ("Join another game") takes the `#` out too, so a reload opens the PIN screen.
      showPin: (pin) => { history.replaceState(null, "", `${location.pathname}${location.search}${pin === "" ? "" : `#${pin}`}`); },
      // An installed app opens the link in the window it has (manifest launch_handler): what it showed is one step back.
      ...(history.length > 1 ? { back: () => { history.back(); } } : {}),
    },
    onLanguage: (lang, title) => {
      document.documentElement.lang = lang;
      document.title = `${title} — ${appName}`;
    },
  });
  // Another room's link tapped while the page is open: only the `#` differs, so the browser loads nothing.
  addEventListener("hashchange", () => { page.followHash(location.hash); });
}

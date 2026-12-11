// @vitest-environment jsdom
// The 404 / offline page (scripts/page-assets/404.html + error-page.js) carries every other language of the app in
// `data-<code>` attributes and its two tab titles in error-page.js `TITLES`: each language has all of them. The page
// shows the language of the address's folder (`/de/…`), else the saved choice, else English, and "Back" goes there.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_LANGUAGES, app, type AppConfig, type AppLang } from "../app.config.ts";
import { fillPageTemplate } from "./page-fill.ts";

// A path, not a URL: the jsdom environment brings its own URL class, which readFileSync does not take.
const ASSETS = join(import.meta.dirname, "page-assets");
const page = readFileSync(join(ASSETS, "404.html"), "utf8");
const script = readFileSync(join(ASSETS, "error-page.js"), "utf8");
const others = APP_LANGUAGES.filter((lang) => lang !== "en");

/** How many elements carry an attribute. */
const count = (attribute: string): number => page.split(` ${attribute}="`).length - 1;

describe("the 404 page's languages", () => {
  it.each(others)("%s translates every text and the offline title", (lang) => {
    expect(count(`data-${lang}`)).toBe(count("data-bg"));
    expect(count(`data-${lang}-offline`)).toBe(count("data-ep-offline-text"));
    expect(count("data-bg")).toBeGreaterThan(5);
  });

  it.each(others)("%s has both tab titles in error-page.js", (lang) => {
    expect(script).toMatch(new RegExp(`\\b${lang}: \\{ missing: "[^"]+ ", offline: "[^"]+ " \\}`));
  });
});

/** What a visit to a dead address must show. */
interface Visit {
  readonly path: string;
  readonly saved?: AppLang;
  readonly config?: Partial<Pick<AppConfig, "basePath" | "languages" | "policyLanguages">>;
  readonly offline?: boolean;
}

/** Opens the generated 404 page at an address (as GitHub Pages or the service worker serves it) and runs its script. */
function visit({ path, saved, config = {}, offline = false }: Visit): Document {
  const filled = fillPageTemplate(page, { ...app, ...config }, "2026");
  localStorage.clear();
  if (saved !== undefined) localStorage.setItem("quizzard:v1:lang", JSON.stringify(saved));
  history.replaceState(null, "", path);
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(!offline);
  const parsed = new DOMParser().parseFromString(filled, "text/html");
  document.replaceChild(document.importNode(parsed.documentElement, true), document.documentElement);
  // DOMParser never runs scripts: error-page.js runs here as the page's deferred script would.
  const runner = document.createElement("script");
  runner.textContent = script;
  document.body.append(runner);
  return document;
}

/** The page's language, its heading, its tab title and where "Back to Quizmage" and the header's name lead. */
function shown(doc: Document): { lang: string; title: string; heading: string; back: (string | null)[] } {
  const back = [...doc.querySelectorAll("[data-ep-home]")].map((link) => link.getAttribute("href"));
  return { lang: doc.documentElement.lang, title: doc.title, heading: doc.querySelector("h1")?.textContent ?? "", back };
}

describe("the 404 page picks the language of the address, then the saved choice, then English", () => {
  afterEach(() => {
    localStorage.clear();
    history.replaceState(null, "", "/");
  });

  it("a dead link under /de/ is German and leads back to /de/", () => {
    const result = shown(visit({ path: "/de/no-such-page" }));
    expect(result).toEqual({ lang: "de", title: expect.stringMatching(/^Seite nicht gefunden · /) as string, heading: "Diese Seite hat sich in Rauch aufgelöst", back: ["/de/", "/de/"] });
  });

  it("a dead link under /bg/ is Bulgarian and leads back to /bg/, whatever was saved", () => {
    const result = shown(visit({ path: "/bg/quiz-maker/old", saved: "de" }));
    expect(result.lang).toBe("bg");
    expect(result.heading).toBe("Тази страница изчезна в облак дим");
    expect(result.back).toEqual(["/bg/", "/bg/"]);
  });

  it("at the app's own path the saved choice counts", () => {
    const result = shown(visit({ path: "/no-such-page", saved: "de" }));
    expect(result.lang).toBe("de");
    expect(result.back).toEqual(["/de/", "/de/"]);
  });

  it("at the app's own path with nothing saved it is English and leads back to /", () => {
    const result = shown(visit({ path: "/no-such-page" }));
    expect(result).toEqual({ lang: "en", title: "Page not found · Quizmage", heading: "This page vanished in a puff of smoke", back: ["/", "/"] });
  });

  it("a folder or saved choice of a language not on show stays English", () => {
    const config = { languages: ["en", "bg"] } as const;
    expect(shown(visit({ path: "/de/x", config })).back).toEqual(["/", "/"]);
    expect(shown(visit({ path: "/x", saved: "de", config })).lang).toBe("en");
  });

  it("follows the Pages path of app.config", () => {
    const result = shown(visit({ path: "/quizzard/bg/x", config: { basePath: "/quizzard/" } }));
    expect(result.lang).toBe("bg");
    expect(result.back).toEqual(["/quizzard/bg/", "/quizzard/bg/"]);
  });

  it("the service worker's offline fallback under /de/ is the German offline page", () => {
    const result = shown(visit({ path: "/de/x", offline: true }));
    expect(result.heading).toBe("Du bist offline");
    expect(result.title).toMatch(/^Keine Verbindung · /);
    expect(result.back).toEqual(["/de/", "/de/"]);
  });
});

describe("the 404 page's footer and its offline variant (audit 2026-12-11 F-13, F-14)", () => {
  afterEach(() => {
    localStorage.clear();
    history.replaceState(null, "", "/");
  });

  /** The footer's links and its policy note, as shown. */
  const footer = (doc: Document): { links: string[]; note: string | null; label: string | null; hreflang: (string | null)[] } => ({
    links: [...doc.querySelectorAll(".ep-footer a")].map((link) => link.textContent.trim()),
    note: doc.querySelector<HTMLElement>("[data-ep-policy-note]:not([hidden])")?.textContent ?? null,
    label: doc.querySelector(".ep-footer nav")?.getAttribute("aria-label") ?? null,
    hreflang: [...doc.querySelectorAll(".ep-footer a:not([target])")].map((link) => link.getAttribute("hreflang")),
  });

  it.each(others)("%s: the footer speaks the app's words and says the policy pages are in English", async (lang) => {
    const { [lang]: words } = await import(`../app/src/i18n/${lang}.ts`) as Record<string, { shell: { policies: string; policyNote: string; menu: Record<string, string> } }>;
    if (words === undefined) throw new Error(`no dictionary for ${lang}`);
    const { menu } = words.shell;
    const result = footer(visit({ path: `/${lang}/no-such-page` }));
    expect(result.links).toEqual([menu["terms"], menu["privacy"], menu["aiNotice"], menu["legalNotice"], menu["contact"], menu["supportMe"]]);
    expect(result.note).toBe(words.shell.policyNote);
    expect(result.label).toBe(words.shell.policies);
    expect(result.hreflang).toEqual(["en", "en", "en", "en", "en"]);
  });

  it("follows app.config policyLanguages: a language the pages are written in gets no note and no hreflang, the others do", () => {
    const config = { policyLanguages: ["en", "bg"] } as const;
    const bg = footer(visit({ path: "/bg/no-such-page", config }));
    expect(bg.note).toBeNull();
    expect(bg.hreflang).toEqual([null, null, null, null, null]);
    const de = footer(visit({ path: "/de/no-such-page", config }));
    expect(de.note).toBe("Die Rechtstexte sind auf Englisch.");
    expect(de.hreflang).toEqual(["en", "en", "en", "en", "en"]);
  });

  it("in English the footer has no note and no hreflang", () => {
    const result = footer(visit({ path: "/no-such-page" }));
    expect(result.links).toEqual(["Terms", "Privacy", "AI notice", "Legal notice", "Contact", "Support ☕"]);
    expect(result.note).toBeNull();
    expect(result.hreflang).toEqual([null, null, null, null, null]);
  });

  it.each(["/x", "/bg/x"])("offline at %s: no 404 line and no donate line, only what works without a connection", (path) => {
    const doc = visit({ path, offline: true });
    const shownTexts = [...doc.querySelectorAll<HTMLElement>(".ep > *")].filter((element) => element.closest("[hidden]") === null).map((element) => element.textContent);
    expect(shownTexts.join(" ")).not.toMatch(/404|coffee|кафе|Kaffee/i);
    expect(doc.querySelector(".ep-support")?.hasAttribute("hidden")).toBe(true);
    expect(doc.querySelector(".ep-meta")?.hasAttribute("hidden")).toBe(true);
  });

  it("online, the dead link keeps its 404 line and the donate line", () => {
    const doc = visit({ path: "/x" });
    expect(doc.querySelector(".ep-meta")?.hasAttribute("hidden")).toBe(false);
    expect(doc.querySelector(".ep-support")?.hasAttribute("hidden")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { app as config, pageTitle, type AppConfig } from "../../app.config.ts";
import { bg } from "../src/i18n/bg.ts";
import { de } from "../src/i18n/de.ts";
import { languageManifest, languagePage } from "./language-pages.ts";

const app: AppConfig = config;
const text = app.l10n?.bg;

/** A small page with every tag the function fills, in the first language. */
const PAGE = `<!doctype html>
<html lang="en">
  <head>
    <title>${pageTitle(app, "en")}</title>
    <meta name="description" content="${app.description}" />
    <link rel="canonical" href="${app.url}" />
    <link rel="alternate" hreflang="en" href="${app.url}" />
    <link rel="alternate" hreflang="bg" href="${app.url}bg/" />
    <link rel="alternate" hreflang="de" href="${app.url}de/" />
    <meta property="og:locale" content="en_US" />
    <meta property="og:locale:alternate" content="bg_BG" />
    <meta property="og:locale:alternate" content="de_DE" />
    <meta property="og:title" content="${pageTitle(app, "en")}" />
    <meta property="og:description" content="x" />
    <meta property="og:url" content="${app.url}" />
    <meta property="og:image:alt" content="x" />
    <meta name="twitter:image:alt" content="x" />
    <script type="application/ld+json">[]</script>
    <link rel="manifest" href="/manifest.json" />
  </head>
  <body>
    <a data-home-link data-i18n-aria-label="shell.home" href="/" aria-label="home">${app.name}</a>
    <h1>${app.name}</h1>
    <p data-text="description">${app.description}</p>
    <button data-i18n-aria-label="shell.menu.open" aria-label="Open menu"></button>
    <p class="tool-links"><span data-i18n="app.home.toolLinks">Free tools for quiz night:</span> ${app.toolPages.map((p) => `<a href="/${p.slug}/" data-tool-page="${p.slug}">${p.label.en}</a>`).join("&nbsp;· ")}</p>
    <h2 data-i18n="shell.faq">FAQ</h2>
    <div data-text="faq"><details><summary>English question</summary><p>English answer</p></details></div>
    <p class="beta-note" data-beta-note hidden><span data-i18n="shell.language.beta">This version is new. Found a mistake?</span> <a href="#report" data-action="report" data-i18n="shell.menu.report">Report a problem</a></p>
    <noscript><h2 data-i18n="shell.noJs.title">What you can do</h2><ul data-text="tools"><li><strong>Teams</strong>: English</li></ul></noscript>
    <nav><a href="/" data-lang="en" aria-current="true">English</a> · <a href="/bg/" data-lang="bg">Български</a> · <a href="/de/" data-lang="de">Deutsch (Beta)</a></nav>
  </body>
</html>`;

describe("languagePage", () => {
  const html = languagePage(PAGE, app, "bg", bg);

  it("writes the language into the head: lang, title, description, own canonical, locale, JSON-LD, manifest", () => {
    expect(html).toContain('<html lang="bg">');
    expect(html).toContain(`<meta name="description" content="${text?.description ?? ""}">`);
    expect(html).toContain(`<link rel="canonical" href="${app.url}bg/">`);
    expect(html).toContain(`<meta property="og:url" content="${app.url}bg/">`);
    expect(html).toContain('<meta property="og:locale" content="bg_BG">');
    expect(html).toContain('<meta property="og:locale:alternate" content="en_US">');
    expect(html).toContain('<meta property="og:locale:alternate" content="de_DE">');
    expect(html).toContain(`"inLanguage":"bg"`);
    expect(html).toContain(`"url":"${app.url}bg/"`);
    expect(html).toContain('<link rel="manifest" href="/bg/manifest.json">');
    expect(html).not.toContain('"@type":"WebSite"'); // the site name is read at the root page only
  });

  it("titles the tab and og:title \"Quizmage — \" and the language's search words", () => {
    expect(html).toContain(`<title>${pageTitle(app, "bg")}</title>`);
    expect(html).toContain(`<meta property="og:title" content="${pageTitle(app, "bg")}">`);
    expect(pageTitle(app, "bg")).toMatch(/^Quizmage — безплатен/);
  });

  it("writes the line under the name in the language: its words, each tool's label and its page below the folder", () => {
    expect(html).toContain(`<span data-i18n="app.home.toolLinks">${bg.app.home.toolLinks}</span>`);
    for (const p of app.toolPages) expect(html).toContain(`<a href="/bg/${p.slug}/" data-tool-page="${p.slug}">${p.label.bg}</a>`);
    expect(html).not.toContain(app.toolPages[0]?.label.en ?? "missing");
  });

  it("keeps the same set of versions as the first language's page", () => {
    expect(html).toContain(`<link rel="alternate" hreflang="en" href="${app.url}">`);
    expect(html).toContain(`<link rel="alternate" hreflang="bg" href="${app.url}bg/">`);
    expect(html).toContain(`<link rel="alternate" hreflang="de" href="${app.url}de/">`);
  });

  it("keeps the beta line hidden: Bulgarian is not marked beta", () => {
    expect(html).toContain("<p class=\"beta-note\" data-beta-note=\"\" hidden=\"\">");
  });

  it("translates the body with the browser's own rules, the part without JavaScript included", () => {
    expect(html).toContain(bg.shell.faq);
    expect(html).toContain(`aria-label="${bg.shell.menu.open}"`);
    expect(html).toContain(text?.faq[0]?.q ?? "missing");
    expect(html).not.toContain("English question");
    expect(html).toContain(bg.shell.noJs.title);
    expect(html).toContain(`<strong>${text?.help.features[0]?.name ?? "missing"}</strong>`);
    expect(html).not.toContain("<strong>Teams</strong>");
  });

  it("marks the language on show in the list and leads the name to this language's Home", () => {
    expect(html).toContain('<a href="/bg/" data-lang="bg" aria-current="true">');
    expect(html).toContain('<a href="/" data-lang="en">');
    expect(html).toMatch(/<a data-home-link=""[^>]*href="\/bg\/"/);
  });

  it("fails loudly when the page lacks a tag it fills", () => {
    expect(() => languagePage(PAGE.replace('<link rel="canonical" href="https://quizmage.com/" />', ""), app, "bg", bg)).toThrow(/LANGUAGE_PAGE.*canonical/);
  });
});

describe("languagePage in German (languages PLAN G-05, G-06)", () => {
  const html = languagePage(PAGE, app, "de", de);
  const textDe = app.l10n?.de;

  it("writes German into the head: lang, title, description, canonical, locales, JSON-LD, manifest", () => {
    expect(html).toContain('<html lang="de">');
    expect(html).toContain(`<title>${pageTitle(app, "de").replaceAll("&", "&amp;")}</title>`); // "&" as the serializer writes it
    expect(pageTitle(app, "de")).toMatch(/^Quizmage — /);
    expect(html).toContain(`<meta name="description" content="${textDe?.description ?? "missing"}">`);
    expect(html).toContain(`<link rel="canonical" href="${app.url}de/">`);
    expect(html).toContain('<meta property="og:locale" content="de_DE">');
    expect(html).toContain('<meta property="og:locale:alternate" content="en_US">');
    expect(html).toContain('<meta property="og:locale:alternate" content="bg_BG">');
    expect(html).toContain(`"inLanguage":"de"`);
    expect(html).toContain(`"url":"${app.url}de/"`);
    expect(html).toContain('<link rel="manifest" href="/de/manifest.json">');
  });

  it("keeps the big name, translates the body and links the German tool pages", () => {
    expect(html).toContain(`<h1>${app.name}</h1>`);
    expect(html).toContain(textDe?.faq[0]?.q ?? "missing");
    expect(html).not.toContain("English question");
    for (const p of app.toolPages) expect(html).toContain(`<a href="/de/${p.slug}/" data-tool-page="${p.slug}">${p.label.de}</a>`);
    expect(html).toContain('<a href="/de/" data-lang="de" aria-current="true">Deutsch (Beta)</a>');
  });

  it("shows the beta line in German, with Report a problem as its action (G-06)", () => {
    expect(html).toContain(`<p class="beta-note" data-beta-note=""><span data-i18n="shell.language.beta">${de.shell.language.beta}</span> <a href="#report" data-action="report" data-i18n="shell.menu.report">${de.shell.menu.report}</a></p>`);
    expect(`${de.shell.language.beta} ${de.shell.menu.report}`).toBe("Die deutsche Fassung ist neu. Fehler gefunden? Problem melden");
  });
});

describe("languageManifest", () => {
  const first = JSON.stringify({
    id: "/", scope: "/", start_url: "/", lang: "en", name: app.name, description: app.description,
    icons: [{ src: "pwa-192x192.png", sizes: "192x192" }],
    screenshots: [{ src: "screenshots/narrow.png", form_factor: "narrow", label: "x" }, { src: "screenshots/wide.png", form_factor: "wide", label: "x" }],
    shortcuts: [{ name: "Teams", url: "/#/teams", icons: [{ src: "shortcut-teams-96x96.png" }] }],
  });
  // because the manifest is plain JSON; the test reads its shape
  const manifest = JSON.parse(languageManifest(first, app, "bg", bg)) as Record<string, unknown> & { icons: { src: string }[]; screenshots: { src: string; label: string }[]; shortcuts: { name: string; url: string; icons: { src: string }[] }[] };

  it("is the same app that starts at the language's address", () => {
    expect(manifest).toMatchObject({ id: "/", scope: "/", start_url: "/bg/", lang: "bg", name: app.name, description: text?.description });
  });

  it("names every file from the app's path: a manifest in a folder resolves against the folder", () => {
    expect(manifest.icons.map((icon) => icon.src)).toEqual(["/pwa-192x192.png"]);
    expect(manifest.screenshots.map((shot) => shot.src)).toEqual(["/screenshots/narrow.png", "/screenshots/wide.png"]);
    expect(manifest.shortcuts[0]?.icons[0]?.src).toBe("/shortcut-teams-96x96.png");
  });

  it("starts the German app at /de/ with its own shortcuts", () => {
    // because the manifest is plain JSON; the test reads its shape
    const german = JSON.parse(languageManifest(first, app, "de", de)) as { start_url: string; lang: string; shortcuts: { url: string }[] };
    expect(german).toMatchObject({ start_url: "/de/", lang: "de" });
    expect(german.shortcuts[0]?.url).toBe("/de/#/teams");
  });

  it("opens shortcuts in the language and names them and the pictures in it", () => {
    expect(manifest.shortcuts[0]).toMatchObject({ url: "/bg/#/teams", name: text?.help.features.find((_f, i) => app.help.features[i]?.route === "#/teams")?.name });
    expect(manifest.screenshots.map((shot) => shot.label)).toEqual([`${app.name} на телефон`, `${app.name} на компютър`]);
  });
});

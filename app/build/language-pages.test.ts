import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { app as config, pageTitle, policyPageLanguage, type AppConfig } from "../../app.config.ts";
import { bg, bgPage } from "../src/i18n/bg.ts";
import { de, dePage } from "../src/i18n/de.ts";
import { ogImageUrl } from "../../scripts/seo.ts";
import { homeCard, shareCardAlt } from "../../scripts/share-cards.ts";
import { JSDOM } from "jsdom";
import { withLanguagesFilled } from "../../scripts/languages-phrase.ts";
import { languageManifest, languagePage, withPageTexts } from "./language-pages.ts";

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
    <meta property="og:image" content="${app.url}og-image.png" />
    <meta property="og:image:alt" content="x" />
    <meta name="twitter:image:alt" content="x" />
    <script type="application/ld+json">[]</script>
    <link rel="manifest" href="/manifest.json" />
  </head>
  <body>
    <a data-home-link data-i18n-aria-label="shell.home" href="/" aria-label="home">${app.name}</a>
    <h1>${app.name}</h1>
    <p data-text="description">${app.description}</p>
    <p class="how-intro" data-text="about">${app.about}</p>
    <button data-i18n-aria-label="shell.menu.open" aria-label="Open menu"></button>
    <p class="tool-links"><span data-i18n="app.home.toolLinks">Free tools for quiz night:</span> ${app.toolPages.map((p) => `<a href="/${p.slug}/" data-tool-page="${p.slug}">${p.label.en}</a>`).join("&nbsp;· ")}</p>
    <h2 data-i18n="shell.faq">FAQ</h2>
    <div data-text="faq"><details><summary>English question</summary><p>English answer</p></details></div>
    <p class="beta-note" data-beta-note hidden><span data-i18n="shell.language.beta">This version is new. Found a mistake?</span> <a href="#report" data-action="report" data-i18n="shell.menu.report">Report a problem</a></p>
    <noscript><h2 data-i18n="shell.noJs.title">What you can do</h2><ul data-text="tools"><li><strong>Teams</strong>: English</li></ul></noscript>
    <nav aria-label="Policies" data-i18n-aria-label="shell.policies"><p class="policy-note" data-policy-note data-i18n="shell.policyNote" hidden></p><a href="/terms/" data-policy data-i18n="shell.menu.terms">Terms</a> · <a href="/privacy/" data-policy data-i18n="shell.menu.privacy">Privacy</a> · <a href="https://buymeacoffee.com/x" data-i18n="shell.menu.supportMe">Support ☕</a></nav>
    <nav><a href="/" data-lang="en" aria-current="true">English</a> · <a href="/bg/" data-lang="bg">Български</a> · <a href="/de/" data-lang="de">Deutsch (Beta)</a></nav>
  </body>
</html>`;

// A language's page is written with its whole dictionary: the app's words and those only the build writes.
const bgWords = withPageTexts(bg, bgPage);
const deWords = withPageTexts(de, dePage);

describe("withPageTexts", () => {
  it("adds the build-only words below the same keys and keeps every word of the app", () => {
    const merged = withPageTexts({ shell: { close: "Затвори", menu: { help: "Помощ" } } }, { shell: { ogImageAlt: "Лого", noJs: { title: "Какво" } } });
    expect(merged).toEqual({ shell: { close: "Затвори", menu: { help: "Помощ" }, ogImageAlt: "Лого", noJs: { title: "Какво" } } });
  });
});

describe("languagePage", () => {
  const html = languagePage(PAGE, app, "bg", bgWords);

  it("writes the sentence about the app, its former name and its author in the language, as visible text (DECISIONS 2026-12-14)", () => {
    const filled = withLanguagesFilled(app);
    for (const [lang, words] of [["bg", bgWords], ["de", deWords]] as const) {
      const doc = new JSDOM(languagePage(PAGE, filled, lang, words)).window.document;
      const sentence = doc.querySelector("[data-text=about]");
      expect(sentence?.textContent, lang).toBe(filled.l10n?.[lang]?.about);
      expect(sentence?.closest("[hidden], [aria-hidden=true]"), lang).toBeNull();
    }
    expect(new JSDOM(languagePage(PAGE, filled, "bg", bgWords)).window.document.querySelector("[data-text=about]")?.textContent).toContain("Quizmage (по-рано Quizzard)");
  });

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
    expect(html).toContain(bgPage.shell.noJs.title);
    expect(html).toContain(`<strong>${text?.help.features[0]?.name ?? "missing"}</strong>`);
    expect(html).not.toContain("<strong>Teams</strong>");
  });

  it("marks the language on show in the list and leads the name to this language's Home", () => {
    expect(html).toContain('<a href="/bg/" data-lang="bg" aria-current="true">');
    expect(html).toContain('<a href="/" data-lang="en">');
    expect(html).toMatch(/<a data-home-link=""[^>]*href="\/bg\/"/);
  });

  it("fails loudly when the page lacks a tag it fills", () => {
    expect(() => languagePage(PAGE.replace('<link rel="canonical" href="https://quizmage.com/" />', ""), app, "bg", bgWords)).toThrow(/LANGUAGE_PAGE.*canonical/);
  });
});

describe("languagePage in German (languages PLAN G-05, G-06)", () => {
  const html = languagePage(PAGE, app, "de", deWords);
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

// The policy pages exist in English only (app.config `policyLanguages`; Bulgarian and German in 0.59.0): every other
// language's page says so before their links, in real text, and each link carries hreflang (DECISIONS 2026-12-10).
describe("the policy links of a language the policy pages are not written in", () => {
  const note = (html: string): string | undefined => /<p class="policy-note"[^>]*data-policy-note=""[^>]*>([^<]*)<\/p>/.exec(html)?.[1];
  const isHidden = (html: string): boolean => /<p class="policy-note"[^>]*hidden=""/.test(html);
  const policyLinks = (html: string): string[] => [...html.matchAll(/<a [^>]*data-policy=""[^>]*>/g)].map((m) => m[0]);

  it("comes from one list: the policy pages are English, so every other language reads them in English", () => {
    expect(app.policyLanguages).toEqual(["en"]);
    expect(app.languages.map((lang) => policyPageLanguage(app, lang))).toEqual(["en", "en", "en"]);
    const later: AppConfig = { ...app, policyLanguages: ["en", "bg"] };
    expect(app.languages.map((lang) => policyPageLanguage(later, lang))).toEqual(["en", "bg", "en"]);
    expect(policyPageLanguage({ ...app, policyLanguages: [] }, "de")).toBe("en");
  });

  it.each([["bg", bgWords, bg.shell.policyNote], ["de", deWords, de.shell.policyNote]] as const)("%s: shows the note before the links and marks each link hreflang=\"en\"", (lang, words, text) => {
    const html = languagePage(PAGE, app, lang, words);
    expect(note(html)).toBe(text);
    expect(isHidden(html)).toBe(false);
    expect(html.indexOf("data-policy-note")).toBeLessThan(html.indexOf("data-policy=\"\""));
    expect(policyLinks(html)).toHaveLength(2);
    for (const link of policyLinks(html)) expect(link).toContain('hreflang="en"');
    expect(html).not.toMatch(/buymeacoffee[^>]*hreflang/); // not a policy page
  });

  it("drops the note and the hreflang by data alone once a language's own policy pages are listed", () => {
    const later: AppConfig = { ...app, policyLanguages: ["en", "bg"] };
    const html = languagePage(PAGE, later, "bg", bgWords);
    expect(isHidden(html)).toBe(true);
    for (const link of policyLinks(html)) expect(link).not.toContain("hreflang");
    expect(note(languagePage(PAGE, later, "de", deWords))).toBe(de.shell.policyNote);
  });

  it("says it in plain words: Bulgarian and German", () => {
    expect([bg.shell.policyNote, de.shell.policyNote]).toEqual(["Правните страници са на английски.", "Die Rechtstexte sind auf Englisch."]);
    // Help's privacy link: the plain text where the pages are in the reader's language, "(in English)" where not (G-03).
    expect([bg.shell.help.privacyLink, bg.shell.help.privacyLinkInEnglish]).toEqual(["Прочетете пълното известие за поверителност", "Прочетете пълното известие за поверителност (на английски)"]);
    expect([de.shell.help.privacyLink, de.shell.help.privacyLinkInEnglish]).toEqual(["Ganze Datenschutzerklärung lesen", "Ganze Datenschutzerklärung lesen (auf Englisch)"]);
  });

  it("puts the note before the links in the copy without JavaScript too, as in the footer and the menu (G-08)", () => {
    const template = readFileSync(join(import.meta.dirname, "..", "index.html"), "utf8");
    const noscript = /<noscript>[\s\S]*?<\/noscript>/.exec(template)?.[0] ?? "";
    const noJs = /<p>(?:(?!<\/p>)[\s\S])*?data-policy\b[\s\S]*?<\/p>/.exec(noscript)?.[0] ?? "";
    expect(noJs).toContain("data-policy-note");
    expect(noJs.indexOf("data-policy-note")).toBeLessThan(noJs.indexOf("<a "));
  });
});

// SEO pass S-03 (DECISIONS 2026-12-10; replaced the one English picture of code review 2026-12-09): each language's Home
// names its own share picture, which shows that language's tagline, and its alt text says so in the page's language.
describe("each Home's share picture is its language's, and its alt text names the words it shows", () => {
  const attribute = (html: string, selector: string): string => new RegExp(`<meta ${selector} content="([^"]*)">`).exec(html)?.[1] ?? "";
  const pages = { bg: languagePage(PAGE, app, "bg", bgWords), de: languagePage(PAGE, app, "de", deWords) } as const;

  it("English Home (index.html, filled by the build) keeps og-image.png and its tagline", () => {
    expect(ogImageUrl(app, "en")).toBe(`${app.url}og-image.png`);
    expect(shareCardAlt(homeCard(app, "en"))).toBe(`${app.name} logo with the tagline: ${app.tagline}`);
  });

  it.each([
    ["bg", `${app.url}og/home-bg.png`, `Логото на ${app.name} с надпис: Всичко за куиз вечерта`],
    ["de", `${app.url}og/home-de.png`, `Logo von ${app.name} mit dem Slogan: Alles für den Quizabend`],
  ] as const)("%s Home", (lang, image, alt) => {
    expect(attribute(pages[lang], 'property="og:image"')).toBe(image);
    expect(attribute(pages[lang], 'property="og:image:alt"')).toBe(alt);
    expect(attribute(pages[lang], 'name="twitter:image:alt"')).toBe(alt);
    // The alt the page's i18n words build equals the card's own (scripts/share-cards.ts), and names the language's tagline.
    expect(alt).toBe(shareCardAlt(homeCard(app, lang)));
    expect(alt).toContain(app.l10n?.[lang]?.tagline ?? "missing");
    expect(alt).not.toContain(app.tagline);
    expect(pages[lang]).toContain(`"image":"${image}"`); // JSON-LD WebApplication
  });
});

describe("languagePage preloads its own language's chunk (languages PLAN G-07)", () => {
  const script = '<script type="module" crossorigin src="/assets/index-abc.js"></script>';
  const page = PAGE.replace('<link rel="manifest" href="/manifest.json" />', `<link rel="manifest" href="/manifest.json" />\n    ${script}`);

  it("puts a modulepreload per address right after the app's script, in the script's CORS mode", () => {
    const html = languagePage(page, app, "de", deWords, ["/assets/language-de-x1.js", "/assets/shared-y2.js"]);
    const served = '<script type="module" crossorigin="" src="/assets/index-abc.js"></script>'; // as the serializer writes it
    expect(html).toContain(`${served}<link rel="modulepreload" crossorigin="" href="/assets/language-de-x1.js"><link rel="modulepreload" crossorigin="" href="/assets/shared-y2.js">`);
    expect(html.match(/rel="modulepreload"/g)).toHaveLength(2);
  });
  it("adds none without addresses, and needs the app's script only when it adds one", () => {
    expect(languagePage(page, app, "bg", bgWords)).not.toContain("modulepreload");
    expect(() => languagePage(PAGE, app, "bg", bgWords, ["/assets/language-bg-z3.js"])).toThrow(/LANGUAGE_PAGE.*script/);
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
  const manifest = JSON.parse(languageManifest(first, app, "bg", bgWords)) as Record<string, unknown> & { icons: { src: string }[]; screenshots: { src: string; label: string }[]; shortcuts: { name: string; url: string; icons: { src: string }[] }[] };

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
    const german = JSON.parse(languageManifest(first, app, "de", deWords)) as { start_url: string; lang: string; shortcuts: { url: string }[] };
    expect(german).toMatchObject({ start_url: "/de/", lang: "de" });
    expect(german.shortcuts[0]?.url).toBe("/de/#/teams");
  });

  it("opens shortcuts in the language and names them and the pictures in it", () => {
    expect(manifest.shortcuts[0]).toMatchObject({ url: "/bg/#/teams", name: text?.help.features.find((_f, i) => app.help.features[i]?.route === "#/teams")?.name });
    expect(manifest.screenshots.map((shot) => shot.label)).toEqual([`${app.name} на телефон`, `${app.name} на компютър`]);
  });
});

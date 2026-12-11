// @vitest-environment jsdom
// The tool pages (scripts/tool-pages.ts, tool-page-html.ts, static-page.ts): the content format, the set of
// languages and the HTML; jsdom parses the result as a browser would.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { app, textsOf, type AppConfig, type AppLang } from "../app.config.ts";
import { toolPageAlternates } from "./seo.ts";
import { staticPageHtml } from "./static-page.ts";
import { STATIC_PAGE_TEXTS } from "./static-page-texts.ts";
import { toolPageHtml, type ToolPagePicture } from "./tool-page-html.ts";
import { ToolPageError, checkToolPages, checkToolPagesExist, parseToolPage, type ToolPage } from "./tool-pages.ts";

/**
 * A tool page's share picture's alt text per language (SEO pass S-03): the sentence in the language, naming the H1 the
 * picture shows in large letters and the logo and name of its brand line.
 */
const TOOL_CARD_ALT: Readonly<Record<AppLang, (title: string) => string>> = {
  en: (title) => `“${title}” in large letters, with the ${app.name} logo and name`,
  bg: (title) => `„${title}“ с големи букви, с логото и името на ${app.name}`,
  de: (title) => `„${title}“ in großen Buchstaben, mit dem Logo und dem Namen von ${app.name}`,
};

const FIELDS = {
  title: "Free pub quiz maker — Quizmage",
  description: "Make a pub quiz in the browser.",
  h1: "Pub quiz maker",
  lead: "Quizzes makes a pub quiz.",
  button: "Open the quiz maker",
  route: "#/quiz",
  picture: "play-a-quiz/stage",
  pictureAlt: "A question on a big screen.",
  lastUpdated: "2026-12-08",
};

/** A comparison section of `rows` rows and the given sources (`[label](href), date` lines). */
function comparison({ rows = 2, sources = ["[Other plans](https://other.example/plans/), 2026-12-08"] }: { rows?: number; sources?: readonly string[] } = {}): string[] {
  const range = Array.from({ length: rows }, (_, i) => i + 1);
  return [
    "## Quizmage and Other! at a glance", "", "Quizmage and Other! at a glance — facts as published on 8 December 2026.", "",
    "| What | Quizmage | Other! |", "|---|---|---|", ...range.map((i) => `| Row ${String(i)} | Ours ${String(i)} | Theirs ${String(i)} |`), "",
    "Other! facts: other.example, read 8 Dec 2026. Other! is a trademark of Other AS.", "",
    ...sources.map((line) => `- ${line}`), "",
  ];
}

/** A valid content file; `fields` replace or (as undefined) drop front matter lines, the counts size the body. */
function source({ fields = {}, steps = 3, facts = 3, faq = 4, compare }: { fields?: Partial<Record<string, string | undefined>>; steps?: number; facts?: number; faq?: number; compare?: readonly string[] } = {}): string {
  const all = { ...FIELDS, ...fields };
  const front = Object.entries<string | undefined>(all).flatMap(([name, value]) => (value === undefined ? [] : [`${name}: ${value}`]));
  const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);
  return [
    "---", ...front, "---", "",
    "## How it works", "", ...range(steps).map((i) => `${String(i)}. Step ${String(i)}.`), "",
    "## Facts", "", "| What | Value |", "|---|---|", ...range(facts).map((i) => `| Fact ${String(i)} | Value ${String(i)} |`), "",
    ...(compare ?? []),
    "## Questions", "", ...range(faq).flatMap((i) => [`### Question ${String(i)}?`, "", `Answer ${String(i)}.`, ""]),
  ].join("\n");
}

const codeOf = (run: () => unknown): string | undefined => {
  try {
    run();
  } catch (error: unknown) {
    return error instanceof ToolPageError ? error.code : "OTHER";
  }
  return undefined;
};

const PICTURE: ToolPagePicture = { light: "/quiz-maker/stage-light.webp", dark: "/quiz-maker/stage-dark.webp", width: 1280, height: 800 };
const SHELL = readFileSync(join(import.meta.dirname, "page-assets/page.html"), "utf8")
  .replace(/<!--[\s\S]*?-->\s*/g, "")
  .replaceAll("/APP_BASE/", app.basePath)
  .replaceAll("APP_NAME", app.name)
  .replaceAll("APP_URL", app.url)
  .replaceAll("BUILD_YEAR", "2026");

/** Each language's own picture (scripts/tool-page-pictures.ts): the docs screenshot in the first, `stage-<lang>` in the others. */
const pictureOf = (lang: AppLang): string => (lang === app.languages[0] ? FIELDS.picture : `stage-${lang}`);
/** Parses a content file as quiz-maker's page in `lang`; a file with the default picture gets the language's own. */
const page = (lang: AppLang, text = source()): ToolPage => parseToolPage(`quiz-maker.${lang}.md`, text.replace(`\npicture: ${FIELDS.picture}\n`, `\npicture: ${pictureOf(lang)}\n`), app);
const SLUGS = app.toolPages.map((p) => p.slug);
/** Every real content file, parsed. */
const realPages = (): ToolPage[] => SLUGS.flatMap((slug) => app.languages.map((lang) => parseToolPage(`${slug}.${lang}.md`, realFile(slug, lang), app)));
const realFile = (slug: string, lang: string): string => readFileSync(join(import.meta.dirname, `../content/pages/${slug}.${lang}.md`), "utf8");
const documentOf = (html: string): Document => new DOMParser().parseFromString(html, "text/html");

describe("a tool page's content file", () => {
  it("reads the fields and the three sections of a valid file", () => {
    const parsed = page("en");
    expect(parsed).toMatchObject({ slug: "quiz-maker", lang: "en", ...FIELDS });
    expect(parsed.steps).toEqual({ heading: "How it works", items: ["Step 1.", "Step 2.", "Step 3."] });
    expect(parsed.facts.columns).toEqual(["What", "Value"]);
    expect(parsed.facts.items[2]).toEqual({ label: "Fact 3", value: "Value 3" });
    expect(parsed.faq.items[0]).toEqual({ q: "Question 1?", a: "Answer 1." });
  });

  it("refuses a missing, unknown, too long or malformed field with TOOL_PAGE_FIELD", () => {
    expect(() => page("en", source({ fields: { h1: undefined } }))).toThrow(/h1 is missing/);
    expect(codeOf(() => page("en", source({ fields: { colour: "red" } })))).toBe("TOOL_PAGE_FIELD");
    expect(codeOf(() => page("en", source({ fields: { title: "x".repeat(61) } })))).toBe("TOOL_PAGE_FIELD");
    expect(() => page("en", source({ fields: { h1: `${"Quiz ".repeat(12).trim()}!` } }))).not.toThrow(); // 60 characters
    expect(() => page("en", source({ fields: { h1: `${"Quiz ".repeat(12)}!` } }))).toThrow(/h1 has 61 characters, at most 60/); // the share picture's limit
    expect(codeOf(() => page("en", source({ fields: { route: "#/nowhere" } })))).toBe("TOOL_PAGE_FIELD");
    expect(codeOf(() => page("en", source({ fields: { lastUpdated: "2026-02-30" } })))).toBe("TOOL_PAGE_FIELD");
    expect(codeOf(() => page("en", "## No front matter"))).toBe("TOOL_PAGE_FIELD");
  });

  it("refuses an unknown slug or language, Markdown formatting and counts out of range", () => {
    expect(codeOf(() => parseToolPage("quiz-wizard.en.md", source(), app))).toBe("TOOL_PAGE_FILE");
    expect(codeOf(() => parseToolPage("quiz-maker.hi.md", source(), app))).toBe("TOOL_PAGE_FILE"); // a language not on show
    expect(codeOf(() => page("en", source().replace("Step 2.", "Step **2**.")))).toBe("TOOL_PAGE_BODY");
    expect(codeOf(() => page("en", source({ steps: 2 })))).toBe("TOOL_PAGE_BODY");
    expect(codeOf(() => page("en", source({ faq: 7 })))).toBe("TOOL_PAGE_BODY");
  });

  it("refuses text that is not there: an empty cell, a bare step or question, and a question asked twice", () => {
    expect(codeOf(() => page("en", source().replace("| Fact 2 | Value 2 |", "| Fact 2 |  |")))).toBe("TOOL_PAGE_BODY");
    expect(codeOf(() => page("en", source().replace("| Fact 2 | Value 2 |", "|  | Value 2 |")))).toBe("TOOL_PAGE_BODY");
    expect(codeOf(() => page("en", source().replace("2. Step 2.", "2.")))).toBe("TOOL_PAGE_BODY");
    expect(codeOf(() => page("en", source().replace("### Question 2?", "###")))).toBe("TOOL_PAGE_BODY");
    expect(() => page("en", source().replace("### Question 2?", "### question 1?"))).toThrow(/is there twice/);
    const compare = comparison();
    expect(codeOf(() => page("en", source({ compare: compare.map((line) => line.replace("| Row 1 | Ours 1 | Theirs 1 |", "| Row 1 |  | Theirs 1 |")) })))).toBe("TOOL_PAGE_BODY");
    expect(codeOf(() => page("en", source({ compare: compare.map((line) => line.replace("| Row 2 | Ours 2 | Theirs 2 |", "| Row 2 | Ours 2 |")) })))).toBe("TOOL_PAGE_BODY");
  });

  it("throws only ToolPageError, whatever the file holds (property)", () => {
    fc.assert(fc.property(fc.string({ maxLength: 400 }), fc.string({ maxLength: 40 }), (body, line) => {
      const code = codeOf(() => page("en", `${source().split("## How")[0] ?? ""}${line}\n${body}`));
      expect(code).not.toBe("OTHER");
    }));
  });
});

describe("the pages as a set", () => {
  it("passes when every language has the same counts and route, each with its own picture", () => {
    expect(() => { checkToolPages([page("en"), page("bg"), page("de")], app); }).not.toThrow();
  });

  it("names the file and the part that differs between languages", () => {
    expect(() => { checkToolPages([page("en"), page("bg", source({ faq: 5 })), page("de")], app); }).toThrow(/quiz-maker\.bg\.md: faq has 5 entries, quiz-maker\.en\.md has 4/);
    expect(() => { checkToolPages([page("en"), page("bg"), page("de", source({ faq: 5 }))], app); }).toThrow(/quiz-maker\.de\.md: faq has 5 entries, quiz-maker\.en\.md has 4/);
    expect(() => { checkToolPages([page("en"), page("bg", source({ facts: 4 })), page("de")], app); }).toThrow(/facts has 4/);
    expect(() => { checkToolPages([page("en")], app); }).toThrow(/quiz-maker\.bg\.md is missing/);
    expect(() => { checkToolPages([page("en"), page("bg")], app); }).toThrow(/quiz-maker\.de\.md is missing/);
  });

  it("accepts the real content files: every slug in every language", () => {
    const pages = realPages();
    expect(() => { checkToolPages(pages, app); }).not.toThrow();
    expect(() => { checkToolPagesExist(pages, app); }).not.toThrow();
    expect(pages).toHaveLength(SLUGS.length * app.languages.length);
  });
});

describe("app.config toolPages and the content files", () => {
  it("lists the four pages of D1, each about a tool of the app", () => {
    expect(SLUGS).toEqual(["quiz-maker", "team-generator", "score-keeper", "answer-sheet"]);
    const routes = app.help.features.map((f) => f.route);
    for (const entry of app.toolPages) expect(routes, entry.slug).toContain(entry.route);
  });

  it("refuses a content file whose slug has no entry in app.config", () => {
    const without = { ...app, toolPages: app.toolPages.filter((p) => p.slug !== "quiz-maker") };
    expect(codeOf(() => parseToolPage("quiz-maker.en.md", source(), without))).toBe("TOOL_PAGE_FILE");
    expect(() => parseToolPage("quiz-maker.en.md", source(), without)).toThrow(/app\.config toolPages/);
  });

  it("refuses an entry in app.config without its content files, naming the missing file", () => {
    const pages = realPages();
    expect(() => { checkToolPagesExist(pages.filter((p) => p.slug !== "score-keeper"), app); }).toThrow(/score-keeper \(app\.config toolPages\): content\/pages\/score-keeper\.en\.md is missing/);
    expect(codeOf(() => { checkToolPagesExist(pages.filter((p) => !(p.slug === "answer-sheet" && p.lang === "bg")), app); })).toBe("TOOL_PAGE_LANGUAGES");
  });

  it("refuses a page that opens another tool than its app.config entry", () => {
    expect(codeOf(() => page("en", source({ fields: { route: "#/teams" } })))).toBe("TOOL_PAGE_FIELD");
  });
});

describe("a tool page's HTML", () => {
  it("has its language, self canonical, the hreflang set, og:locale and a language list in each language", () => {
    const LOCALES = { en: "en_US", bg: "bg_BG", de: "de_DE" } as const;
    for (const lang of app.languages) {
      const doc = documentOf(toolPageHtml(SHELL, app, page(lang), PICTURE));
      const folder = lang === "en" ? "/" : `/${lang}/`;
      const self = `https://quizmage.com${folder}quiz-maker/`;
      expect(doc.documentElement.lang).toBe(lang);
      expect(doc.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(self);
      expect([...doc.querySelectorAll('link[rel="alternate"]')].map((l) => `${l.getAttribute("hreflang") ?? ""} ${l.getAttribute("href") ?? ""}`))
        .toEqual(["en https://quizmage.com/quiz-maker/", "bg https://quizmage.com/bg/quiz-maker/", "de https://quizmage.com/de/quiz-maker/", "x-default https://quizmage.com/quiz-maker/"]);
      expect(doc.querySelector('meta[property="og:locale"]')?.getAttribute("content")).toBe(LOCALES[lang]);
      expect([...doc.querySelectorAll('meta[property="og:locale:alternate"]')].map((m) => m.getAttribute("content"))).toEqual(app.languages.filter((l) => l !== lang).map((l) => LOCALES[l]));
      // The language list names each language by its own name, German marked beta (app.config betaLanguages, PLAN G-06).
      expect([...doc.querySelectorAll(".languages a")].map((a) => a.textContent)).toEqual(["English", "Български", "Deutsch (Beta)"]);
      expect(doc.querySelector('meta[property="og:url"]')?.getAttribute("content")).toBe(self);
      expect(doc.querySelector(".languages [aria-current]")?.getAttribute("hreflang")).toBe(lang);
      expect(doc.querySelector(".page-actions a")?.getAttribute("href")).toBe(`${folder}#/quiz`);
      expect(doc.querySelector(".ep-brand")?.getAttribute("href")).toBe(folder);
      expect(doc.querySelector(".page-nav")?.getAttribute("aria-label")).toBe(STATIC_PAGE_TEXTS[lang].policies);
      // As on Home (seo-check): the agents' docs and the social card's alt text, the og:image's own.
      expect(doc.querySelector('link[rel="describedby"]')?.getAttribute("href")).toBe("https://quizmage.com/llms.txt");
      expect(doc.querySelector('meta[name="twitter:image:alt"]')?.getAttribute("content")).toBe(doc.querySelector('meta[property="og:image:alt"]')?.getAttribute("content"));
      expect(doc.querySelector('meta[name="twitter:image:alt"]')?.getAttribute("content")).toContain(app.name);
      // The page's own share picture (SEO pass S-03): its H1 in large letters; the alt names it in the page's language.
      expect(doc.querySelector('meta[property="og:image"]')?.getAttribute("content")).toBe(`https://quizmage.com/og/quiz-maker-${lang}.png`);
      expect(doc.querySelector('meta[property="og:image:alt"]')?.getAttribute("content")).toBe(TOOL_CARD_ALT[lang](FIELDS.h1));
      expect(["width", "height", "type"].map((key) => doc.querySelector(`meta[property="og:image:${key}"]`)?.getAttribute("content"))).toEqual(["1200", "630", "image/png"]);
    }
    expect(toolPageAlternates(app, "quiz-maker")).toHaveLength(4);
  });

  it("names each real page's own share picture in its language, the alt naming its H1, never Kahoot! (D6)", () => {
    const pictures = new Set<string>();
    for (const real of realPages()) {
      const doc = documentOf(toolPageHtml(SHELL, app, real, PICTURE));
      const image = doc.querySelector('meta[property="og:image"]')?.getAttribute("content") ?? "";
      const alt = doc.querySelector('meta[property="og:image:alt"]')?.getAttribute("content") ?? "";
      expect(image).toBe(`${app.url}og/${real.slug}-${real.lang}.png`);
      expect(alt).toBe(TOOL_CARD_ALT[real.lang](real.h1));
      expect(`${image} ${alt}`).not.toMatch(/kahoot/i);
      pictures.add(image);
    }
    expect(pictures.size).toBe(app.toolPages.length * app.languages.length);
  });

  it("links the other three tools' pages in its own language, in app.config's order, and Home", () => {
    for (const lang of app.languages) {
      const doc = documentOf(toolPageHtml(SHELL, app, page(lang), PICTURE));
      const folder = lang === "en" ? "/" : `/${lang}/`;
      const links = [...doc.querySelectorAll(".page-tools a")].map((a) => `${a.getAttribute("href") ?? ""} ${a.textContent}`);
      expect(links).toEqual(app.toolPages.filter((p) => p.slug !== "quiz-maker").map((p) => `${folder}${p.slug}/ ${p.label[lang]}`));
      expect(doc.querySelector(".page-tools")?.previousElementSibling?.textContent).toBe(STATIC_PAGE_TEXTS[lang].otherTools.replace("{name}", app.name));
      expect(doc.querySelector(".page-crumbs a")?.getAttribute("href")).toBe(folder);
    }
  });

  it("writes JSON-LD that parses: WebApplication part of the site, the visible FAQ, the breadcrumb", () => {
    const parsed = page("bg");
    const doc = documentOf(toolPageHtml(SHELL, app, parsed, PICTURE));
    const scripts = doc.querySelectorAll('script[type="application/ld+json"]');
    expect(scripts).toHaveLength(1);
    const [webApplication, faqPage, breadcrumbs] = JSON.parse(scripts[0]?.textContent ?? "") as Record<string, unknown>[];
    // name = the page's H1, alternateName = the tool's name in the app (SEO pass S-01; was the other way round).
    expect(webApplication).toMatchObject({ "@type": "WebApplication", name: FIELDS.h1, alternateName: "Куизове", inLanguage: "bg", isPartOf: { "@type": "WebSite", url: app.url }, image: "https://quizmage.com/quiz-maker/stage-light.webp" });
    expect(faqPage).toMatchObject({ "@type": "FAQPage", mainEntity: parsed.faq.items.map((f) => ({ name: f.q, acceptedAnswer: { text: f.a } })) });
    expect([...doc.querySelectorAll(".page-faq summary")].map((s) => s.textContent)).toEqual(parsed.faq.items.map((f) => f.q));
    expect(breadcrumbs).toMatchObject({ "@type": "BreadcrumbList", itemListElement: [{ item: "https://quizmage.com/bg/" }, { item: "https://quizmage.com/bg/quiz-maker/" }] });
  });

  it("names every real tool page in every language by its H1, the tool's name in the app as alternateName", () => {
    for (const parsed of realPages()) {
      const doc = documentOf(toolPageHtml(SHELL, app, parsed, PICTURE));
      const [webApplication] = JSON.parse(doc.querySelector('script[type="application/ld+json"]')?.textContent ?? "") as Record<string, unknown>[];
      const route = app.toolPages.find((p) => p.slug === parsed.slug)?.route;
      const inApp = textsOf(app, parsed.lang).help.features[app.help.features.findIndex((f) => f.route === route)]?.name;
      expect(inApp, `${parsed.slug}.${parsed.lang}`).toBeTruthy();
      expect({ name: webApplication?.["name"], alternateName: webApplication?.["alternateName"] }, `${parsed.slug}.${parsed.lang}`)
        .toEqual({ name: doc.querySelector("h1")?.textContent, alternateName: inApp });
    }
    expect(realPages()).toHaveLength(app.toolPages.length * app.languages.length);
  });

  it("escapes the content in the markup and writes < as \\u003c inside the JSON-LD block", () => {
    // The parser already refuses HTML in a file (above); the HTML must stay safe for any page value all the same.
    const valid = page("en");
    const tricky: ToolPage = { ...valid, h1: "Quiz <script>alert(1)</script> & co", faq: { ...valid.faq, items: [{ q: "Q?", a: "Answer </script><b>1</b> & \"2\"." }, ...valid.faq.items] } };
    expect(codeOf(() => page("en", source().replace("Answer 1.", "Answer <b>1</b>.")))).toBe("TOOL_PAGE_BODY");
    const html = toolPageHtml(SHELL, app, tricky, PICTURE);
    expect(html).not.toContain("<script>alert(1)");
    expect(html).not.toContain("<b>1</b>");
    expect(html).toContain("<h1>Quiz &lt;script&gt;alert(1)&lt;/script&gt; &amp; co</h1>");
    const block = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
    expect(block).not.toContain("<");
    expect(JSON.stringify(JSON.parse(block))).toContain("</script><b>1</b>");
    expect(documentOf(html).querySelectorAll("script:not([src])")).toHaveLength(1); // the CSP allows no inline script but data
  });

  it("shows the picture in both themes with its size, and a phone screenshot narrow", () => {
    const doc = documentOf(toolPageHtml(SHELL, app, page("en"), PICTURE));
    const img = doc.querySelector(".page-picture img");
    expect(img?.getAttribute("alt")).toBe(FIELDS.pictureAlt);
    expect([img?.getAttribute("width"), img?.getAttribute("height")]).toEqual(["1280", "800"]);
    expect(doc.querySelector(".page-picture source")?.getAttribute("media")).toBe("(prefers-color-scheme: dark)");
    expect(documentOf(toolPageHtml(SHELL, app, page("en"), { ...PICTURE, width: 780, height: 1688 })).querySelector(".page-picture--phone")).not.toBeNull();
  });
});

// The policy pages are English only (app.config `policyLanguages`): a tool page in another language says so in a line
// before the footer's policy links, and each of them carries hreflang="en"; the English pages show none of it.
describe("a tool page's policy links", () => {
  const policyHrefs = ["/terms/", "/privacy/", "/ai-notice/", "/legal-notice/", "/support/"];
  const policyLinks = (doc: Document): Element[] => [...doc.querySelectorAll(".page-nav a")].filter((a) => policyHrefs.includes(a.getAttribute("href") ?? ""));

  it.each(["bg", "de"] as const)("%s: a note before the links, every one marked hreflang=\"en\"", (lang) => {
    const doc = documentOf(toolPageHtml(SHELL, app, page(lang), PICTURE));
    const note = doc.querySelector(".page-nav > .page-policy-note");
    expect(note?.textContent).toBe(STATIC_PAGE_TEXTS[lang].policyNote);
    expect(doc.querySelector(".page-nav")?.firstElementChild).toBe(note);
    expect(policyLinks(doc).map((a) => a.getAttribute("hreflang"))).toEqual(["en", "en", "en", "en", "en"]);
    expect(doc.querySelector('.page-nav a[href^="https://buymeacoffee"]')?.hasAttribute("hreflang")).toBe(false);
  });

  it("English: no note and no hreflang, the footer as before", () => {
    const html = toolPageHtml(SHELL, app, page("en"), PICTURE);
    const doc = documentOf(html);
    expect(doc.querySelector(".page-policy-note")).toBeNull();
    expect(policyLinks(doc).map((a) => a.hasAttribute("hreflang"))).toEqual([false, false, false, false, false]);
    expect(html).toMatch(/<nav class="page-nav" aria-label="Policies">\n {10}<a href="\/terms\/">Terms<\/a>/);
  });

  it("drops both for a language once its own policy pages are listed, by data alone", () => {
    const later: AppConfig = { ...app, policyLanguages: ["en", "bg"] };
    const bgDoc = documentOf(toolPageHtml(SHELL, later, page("bg"), PICTURE));
    expect(bgDoc.querySelector(".page-policy-note")).toBeNull();
    expect(policyLinks(bgDoc).some((a) => a.hasAttribute("hreflang"))).toBe(false);
    expect(documentOf(toolPageHtml(SHELL, later, page("de"), PICTURE)).querySelector(".page-policy-note")).not.toBeNull();
  });
});

describe("the static page shell", () => {
  it("drops the optional lines of a page without them and refuses a place it does not know", () => {
    const html = staticPageHtml(SHELL, { lang: "en", policyLang: "en", path: "terms/", title: "Terms & Conditions · Quizmage", description: "d", home: "/", appName: app.name, texts: STATIC_PAGE_TEXTS.en, body: "$& body" });
    expect(html).not.toMatch(/PAGE_|TEXT_|hreflang/);
    expect(html).toContain("<title>Terms &amp; Conditions · Quizmage</title>");
    expect(html).toContain("$& body"); // "$" in a value is never a replacement pattern
    expect(() => staticPageHtml(`${SHELL}PAGE_UNKNOWN`, { lang: "en", policyLang: "en", path: "", title: "", description: "", home: "/", appName: "", texts: STATIC_PAGE_TEXTS.en, body: "" })).toThrow(/STATIC_PAGE_PLACE/);
  });
});

describe("the comparison section", () => {
  const compared = (lang: AppLang, options: Parameters<typeof comparison>[0] = {}): ToolPage => page(lang, source({ compare: comparison(options) }));

  it("reads the caption, the table, the footnote and the dated sources between the facts and the questions", () => {
    const parsed = compared("en", { rows: 3 });
    expect(parsed.comparison).toMatchObject({
      heading: "Quizmage and Other! at a glance",
      caption: "Quizmage and Other! at a glance — facts as published on 8 December 2026.",
      columns: ["What", "Quizmage", "Other!"],
      footnote: "Other! facts: other.example, read 8 Dec 2026. Other! is a trademark of Other AS.",
      sources: [{ label: "Other plans", href: "https://other.example/plans/", read: "2026-12-08" }],
    });
    expect(parsed.comparison?.rows[2]).toEqual({ label: "Row 3", cells: ["Ours 3", "Theirs 3"] });
    expect(parsed.faq.items).toHaveLength(4);
    expect(page("en").comparison).toBeUndefined();
  });

  it("renders a real table with a caption and header cells, the footnote and the sources as nofollow links", () => {
    const doc = documentOf(toolPageHtml(SHELL, app, compared("bg"), PICTURE));
    const table = doc.querySelector("table.page-compare");
    expect(table?.querySelector("caption")?.textContent).toBe("Quizmage and Other! at a glance — facts as published on 8 December 2026.");
    expect([...(table?.querySelectorAll('thead th[scope="col"]') ?? [])].map((th) => th.textContent)).toEqual(["What", "Quizmage", "Other!"]);
    expect([...(table?.querySelectorAll('tbody th[scope="row"]') ?? [])].map((th) => th.textContent)).toEqual(["Row 1", "Row 2"]);
    expect(table?.querySelectorAll("tbody td")).toHaveLength(4);
    expect(doc.querySelector(".page-footnote")?.textContent).toContain("trademark");
    expect(doc.querySelector(".page-sources-title")?.textContent).toBe(STATIC_PAGE_TEXTS.bg.sources);
    const link = doc.querySelector(".page-sources a");
    expect([link?.getAttribute("href"), link?.getAttribute("rel"), link?.textContent]).toEqual(["https://other.example/plans/", "nofollow noopener", "Other plans"]);
    expect(doc.querySelector(".page-sources time")?.getAttribute("datetime")).toBe("2026-12-08");
    expect(doc.querySelector(".page-sources li")?.textContent).toBe("Other plans, прочетено на 8 декември 2026 г.");
    const order = [...doc.querySelectorAll(".page-body h2")].map((h) => h.textContent);
    expect(order.indexOf("Quizmage and Other! at a glance")).toBe(order.indexOf("Questions") - 1);
  });

  it("refuses a section of another shape, a source without its date or not on https", () => {
    const withSources = (sources: readonly string[]): string | undefined => codeOf(() => compared("en", { sources }));
    expect(withSources(["[Other plans](https://other.example/plans/)"])).toBe("TOOL_PAGE_BODY");
    expect(withSources(["[Other plans](http://other.example/plans/), 2026-12-08"])).toBe("TOOL_PAGE_BODY");
    expect(withSources(["[Other plans](https://other.example/plans/), 2026-02-30"])).toBe("TOOL_PAGE_BODY");
    expect(withSources(["Other plans, 2026-12-08"])).toBe("TOOL_PAGE_BODY");
    expect(codeOf(() => compared("en", { rows: 1 }))).toBe("TOOL_PAGE_BODY");
    const noFootnote = comparison().filter((line) => !line.startsWith("Other! facts"));
    expect(codeOf(() => page("en", source({ compare: noFootnote })))).toBe("TOOL_PAGE_BODY");
  });

  it("refuses unequal comparisons between languages: rows, presence, sources", () => {
    expect(() => { checkToolPages([compared("en"), compared("bg"), compared("de")], app); }).not.toThrow();
    expect(() => { checkToolPages([compared("en"), compared("bg", { rows: 3 }), compared("de")], app); }).toThrow(/quiz-maker\.bg\.md: comparison rows has 3 entries, quiz-maker\.en\.md has 2/);
    expect(() => { checkToolPages([compared("en"), compared("bg"), page("de")], app); }).toThrow(/comparison section is in only one/);
    expect(() => { checkToolPages([compared("en"), compared("bg"), compared("de", { sources: ["[Other plans](https://other.example/plans/), 2026-12-07"] })], app); }).toThrow(/sources or their dates differ/);
    expect(codeOf(() => { checkToolPages([compared("en"), compared("bg"), compared("de", { rows: 3 })], app); })).toBe("TOOL_PAGE_LANGUAGES");
  });

  it("refuses the compared product's name, with or without its punctuation, in the title, description, H1, alt text or questions", () => {
    const named = (fields: Partial<Record<string, string>>, faq = ""): string | undefined =>
      codeOf(() => page("en", source({ fields, compare: comparison() }).replace("Answer 1.", `Answer 1.${faq}`)));
    expect(named({ title: "Quiz maker like Other! — Quizmage" })).toBe("TOOL_PAGE_COMPARISON");
    expect(named({ description: "An other alternative." })).toBe("TOOL_PAGE_COMPARISON");
    expect(named({ h1: "Quiz maker vs Other" })).toBe("TOOL_PAGE_COMPARISON");
    expect(named({ pictureAlt: "A screen next to OTHER!" })).toBe("TOOL_PAGE_COMPARISON");
    expect(named({}, " Unlike Other!.")).toBe("TOOL_PAGE_COMPARISON");
    expect(named({ title: "Quizmage quiz maker — Quizmage" })).toBeUndefined(); // the app's own column name is allowed
  });

  it("keeps Kahoot! out of the real quiz-maker page's head and JSON-LD, in every language", () => {
    for (const lang of app.languages) {
      const parsed = parseToolPage(`quiz-maker.${lang}.md`, realFile("quiz-maker", lang), app);
      const html = toolPageHtml(SHELL, app, parsed, PICTURE);
      const doc = documentOf(html);
      expect(html.slice(0, html.indexOf("</head>"))).not.toMatch(/kahoot/i);
      expect(doc.querySelector('script[type="application/ld+json"]')?.textContent).not.toMatch(/kahoot/i);
      expect([doc.querySelector("h1")?.textContent, doc.querySelector(".page-picture img")?.getAttribute("alt")].join(" ")).not.toMatch(/kahoot/i);
      expect(parsed.comparison?.rows.map((r) => r.label)).toHaveLength(5);
      expect(doc.querySelectorAll(".page-sources a[rel='nofollow noopener']")).toHaveLength(6);
      expect(doc.querySelector(".page-compare caption")?.textContent).toMatch(/\b20\d\d\b/); // the caption carries the date of the facts
      expect([...doc.querySelectorAll("h2")].some((h) => h.textContent.includes("Kahoot!"))).toBe(true); // the heading above names both products
      expect(doc.querySelectorAll(".page-compare td[data-label]")).toHaveLength((parsed.comparison?.rows.length ?? 0) * 2); // each cell names its product for the stacked phone layout
    }
  });
});

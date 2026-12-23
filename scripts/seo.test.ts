import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { app as config, pageTitle, textsOf, type AppConfig } from "../app.config.ts";
import { withLanguagesFilled } from "./languages-phrase.ts";
import { llmsFullTxt, llmsTxt, privacySummary } from "./llms.ts";
import { OG_IMAGE, alternateLinks, alternates, checkPageTitles, fillHeadLine, homeCardFile, indexNowKey, indexNowRequest, languagePath, languageUrl, lastUpdatedDate, latestReleaseDate, ogImageUrl, ogLocale, ogLocaleAlternates, originTrialTag, perAppRobotsTxt, siteVerificationTag, sitemapXml, structuredData, toolCardFile, toolCardUrl, toolPageUrl } from "./seo.ts";
import { sitePaths } from "./site-pages.ts";

const app: AppConfig = config;

describe("latestReleaseDate", () => {
  it("skips Unreleased and returns the newest dated release", () => {
    const changelog = "# Changelog\n\n## [Unreleased]\n- x\n\n## [1.2.0] - 2026-10-01\n- y\n\n## [1.1.0] - 2026-09-01\n- z\n";
    expect(latestReleaseDate(changelog)).toBe("2026-10-01");
  });

  it("returns undefined before the first release", () => {
    expect(latestReleaseDate("## [Unreleased]\n- First version.\n")).toBeUndefined();
  });
});

describe("lastUpdatedDate", () => {
  it("reads a real date and ignores the {date} placeholder", () => {
    expect(lastUpdatedDate("**Privacy** — Last updated: 2026-11-01\n")).toBe("2026-11-01");
    expect(lastUpdatedDate("**Privacy** — Last updated: {date}\n")).toBeUndefined();
  });

  it("reads the house date style, bold dates, and ignores dates in comments", () => {
    expect(lastUpdatedDate("**Terms** — Last updated: 6 November 2026\n")).toBe("2026-11-06");
    expect(lastUpdatedDate("Last updated: **2026-10-05**\n")).toBe("2026-10-05");
    expect(lastUpdatedDate("<!-- Last updated: 2026-01-01 -->\nNo date here.\n")).toBeUndefined();
    expect(lastUpdatedDate("Last updated: 6 Brumaire 2026\n")).toBeUndefined();
  });
});

describe("sitemapXml", () => {
  it("writes lastmod only where a real date is known", () => {
    const xml = sitemapXml("https://example.org/a/", [{ path: "", lastmod: "2026-10-01" }, { path: "terms/" }]);
    expect(xml).toContain("<url><loc>https://example.org/a/</loc><lastmod>2026-10-01</lastmod></url>");
    expect(xml).toContain("<url><loc>https://example.org/a/terms/</loc></url>");
    expect(xml).not.toMatch(/priority|changefreq|\?lang=/);
  });
});

describe("language addresses (docs/languages/SPEC.md §2)", () => {
  const one: AppConfig = { ...app, languages: ["en"] };

  it("keeps the first language at the app's address and gives every other one a folder", () => {
    expect(languagePath(app, "en")).toBe("");
    expect(languagePath(app, "bg")).toBe("bg/");
    expect(languageUrl(app, "en")).toBe(app.url);
    expect(languageUrl(app, "bg")).toBe(`${app.url}bg/`);
  });

  it("lists every language and x-default, the same set for every version", () => {
    expect(alternates(app)).toEqual([
      ...app.languages.map((lang) => ({ hreflang: lang, href: languageUrl(app, lang) })),
      { hreflang: "x-default", href: app.url },
    ]);
    expect(alternateLinks(app).split("\n")).toHaveLength(app.languages.length + 1);
    expect(alternateLinks(app)).toContain(`<link rel="alternate" hreflang="bg" href="${app.url}bg/" />`);
  });

  it("has no hreflang and no locale alternates for an app in one language", () => {
    expect(alternates(one)).toEqual([]);
    expect(alternateLinks(one)).toBe("");
    expect(ogLocaleAlternates(one, "en")).toBe("");
  });

  it("names the other languages' locales on each page, never its own", () => {
    const tag = (locale: string): string => `<meta property="og:locale:alternate" content="${locale}" />`;
    expect(ogLocaleAlternates(app, "en").split("\n    ")).toEqual([tag("bg_BG"), tag("de_DE")]);
    expect(ogLocaleAlternates(app, "bg").split("\n    ")).toEqual([tag("en_US"), tag("de_DE")]);
    expect(ogLocaleAlternates(app, "de").split("\n    ")).toEqual([tag("en_US"), tag("bg_BG")]);
    expect(ogLocale("de")).toBe("de_DE");
  });

  it("titles Home in each language with the name first and that language's search words (D5)", () => {
    expect(pageTitle(app, "en")).toBe("Quizmage — Free Pub Quiz Maker, Teams & Score Keeper");
    expect(pageTitle(app, "bg")).toBe("Quizmage — безплатен създател на куизове, отбори и точки");
    expect(pageTitle(app, "bg")).not.toContain(app.tagline); // the tagline stays the tagline (splash, share, manifest)
    expect(pageTitle(app, "de")).toBe("Quizmage — Quiz erstellen, Teams auslosen & Punkte zählen");
    expect(() => { checkPageTitles(app); }).not.toThrow();
    for (const lang of app.languages) expect(pageTitle(app, lang).length, lang).toBeLessThanOrEqual(60);
  });

  it("refuses a title over 60 characters, in any language, naming it", () => {
    const long: AppConfig = { ...app, l10n: { bg: { ...textsOf(app, "bg"), titleTail: "б".repeat(50) } } };
    expect(() => { checkPageTitles(long); }).toThrow(/PAGE_TITLE: the bg title .* has 61 characters, at most 60/);
    expect(() => { checkPageTitles({ ...app, titleTail: "x".repeat(50) }); }).toThrow(/PAGE_TITLE: the en title/);
    expect(() => { checkPageTitles({ ...app, titleTail: "x".repeat(49) }); }).not.toThrow(); // 60 exactly
  });

  it("writes each version into the sitemap with every version, itself included", () => {
    const set = alternates(app);
    const xml = sitemapXml(app.url, [...app.languages.map((lang) => ({ path: languagePath(app, lang), alternates: set })), { path: "terms/" }]);
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
    const entries = xml.match(/<url>.*?<\/url>/g) ?? [];
    expect(entries).toHaveLength(app.languages.length + 1);
    for (const entry of entries.slice(0, app.languages.length)) {
      for (const version of set) expect(entry).toContain(`<xhtml:link rel="alternate" hreflang="${version.hreflang}" href="${version.href}"/>`);
    }
    expect(entries.at(-1)).toBe(`<url><loc>${app.url}terms/</loc></url>`); // a page in one language lists none
  });

  it("leaves the xhtml namespace out of a sitemap without versions", () => {
    expect(sitemapXml("https://example.org/", [{ path: "" }])).not.toContain("xhtml");
  });
});

describe("perAppRobotsTxt", () => {
  const template = "# HOST ROOT ONLY. Crawlers ignore robots.txt inside /<app-id>/. Replace <app-id>.\n# Re-checked by /check-stack.\nUser-agent: *\nAllow: /\n\n# Search crawlers\nUser-agent: Bingbot\nAllow: /\n# Replace <app-id> below.\nSitemap: https://h/<app-id>/sitemap.xml\n";

  it("is the live file of an app on its own domain: no 'ignored' note, the template's notes dropped, this app's sitemap", () => {
    const robots = perAppRobotsTxt(template, { ...app, basePath: "/", url: "https://example.org/" });
    expect(robots.split("\n")[0]).toBe("# https://example.org/robots.txt — everyone is allowed, AI search and AI training included.");
    expect(robots).not.toMatch(/ignore|HOST ROOT ONLY|check-stack|Replace|<app-id>/);
    expect(robots).toContain("User-agent: *\nAllow: /");
    expect(robots).toContain("# Search crawlers");
    expect(robots).toContain("Sitemap: https://example.org/sitemap.xml");
  });

  it("says it is ignored below a shared host's path and names the host's file", () => {
    // The path ("/Quiz/") differs from the id: the sitemap URL comes from the app's URL, never from the id.
    const robots = perAppRobotsTxt(template, { ...app, basePath: "/Quiz/", url: "https://h.example/Quiz/" });
    expect(robots.split("\n")[0]).toMatch(/^# .*crawlers ignore robots\.txt below the host root/);
    expect(robots).toContain("https://h.example/robots.txt");
    expect(robots).not.toMatch(/HOST ROOT ONLY|check-stack|Replace|<app-id>/);
    expect(robots).toContain("Sitemap: https://h.example/Quiz/sitemap.xml");
  });
});

describe("agent docs", () => {
  const withModes = (modes: Partial<AppConfig["modes"]>, limits: AppConfig["limits"] = {}): AppConfig => ({ ...app, limits, modes: { ...app.modes, ...modes } });

  it("lists URL params with a literal-default example and has no file wording or file limit for apps without files", () => {
    const a = withModes({ urlParams: [{ name: "q", values: "text", default: "none", meaning: "Q." }] });
    const full = llmsFullTxt(a);
    expect(full).toContain("- `q` = text (default none): Q.");
    expect(full).toContain(`- Example: ${app.url}?q=none`);
    expect(full + llmsTxt(a)).not.toMatch(/files never leave|Max file size/);
    expect(llmsFullTxt(withModes({}, { maxFileMB: 50 }))).toContain("Max file size: 50 MB");
    expect(privacySummary(withModes({}, { maxFileMB: 50 }))).toContain("files never leave the device");
  });

  it("documents no embed, HTTP API or MCP — Quizmage has none (SPEC §4)", () => {
    expect(llmsFullTxt(app) + llmsTxt(app)).not.toMatch(/embed|iframe|MCP|HTTP API|npx/i);
  });

  it("never points the FAQ at llms.txt inside llms.txt (no circular reference)", () => {
    for (const f of app.faq) expect(f.a).not.toMatch(/llms(-full)?\.txt/);
  });
});

describe("structuredData", () => {
  // because structuredData returns plain objects; the test reads their JSON shape
  const [webApplication, faqPage] = structuredData(app) as [Record<string, unknown>, { mainEntity: { name: string }[] }];

  it("describes the app as free English entity data with no ratings", () => {
    expect(webApplication).toMatchObject({ "@type": "WebApplication", isAccessibleForFree: true, inLanguage: "en", image: `${app.url}og-image.png` });
    expect(webApplication).not.toHaveProperty("aggregateRating");
    expect(webApplication).not.toHaveProperty("review");
    // The author by the hub's Person id since 2026-12-14; the Person node with the profiles is a page item of its own.
    expect(webApplication["author"]).toEqual({ "@id": app.author.id });
    expect(structuredData(app).find((item) => (item as Record<string, unknown>)["@type"] === "Person")).toMatchObject({ sameAs: [app.author.github, app.author.linkedin] });
  });

  it("FAQPage questions equal the visible FAQ", () => {
    expect(faqPage.mainEntity.map((q) => q.name)).toEqual(app.faq.map((f) => f.q));
  });

  it("says on Home, in its JSON-LD and in llms.txt that a quiz plays alone too — in every language (audit E-06)", () => {
    const asked = { en: "Can I play a quiz alone?", bg: "Мога ли да играя куиз сам?", de: "Kann ich ein Quiz allein spielen?" } as const;
    for (const lang of ["en", "bg", "de"] as const) {
      const faq = lang === "en" ? app.faq : app.l10n?.[lang]?.faq ?? [];
      const entry = faq.find((item) => item.q === asked[lang]);
      expect(entry?.a, lang).toMatch(/Play alone|Играй сам|Allein spielen/);
      const [, page] = structuredData(app, lang) as [unknown, { mainEntity: { name: string; acceptedAnswer: { text: string } }[] }];
      expect(page.mainEntity.find((q) => q.name === asked[lang])?.acceptedAnswer.text, lang).toBe(entry?.a);
    }
    expect(llmsFullTxt(app)).toContain(asked.en);
  });

  it("describes another language's page in that language, at its own address", () => {
    const [bgApplication, bgFaq] = structuredData(app, "bg") as [Record<string, unknown>, { mainEntity: { name: string }[] }];
    expect(bgApplication).toMatchObject({ inLanguage: "bg", url: `${app.url}bg/`, description: app.l10n?.bg?.description, softwareVersion: app.version });
    expect(bgFaq.mainEntity.map((q) => q.name)).toEqual(app.l10n?.bg?.faq.map((f) => f.q));
    const [deApplication, deFaq] = structuredData(app, "de") as [Record<string, unknown>, { mainEntity: { name: string }[] }];
    expect(deApplication).toMatchObject({ inLanguage: "de", url: `${app.url}de/`, description: app.l10n?.de?.description, softwareVersion: app.version });
    expect(deFaq.mainEntity.map((q) => q.name)).toEqual(app.l10n?.de?.faq.map((f) => f.q));
  });

  it("names each language's own Home share picture as the image (SEO pass S-03)", () => {
    for (const lang of app.languages) {
      const [application] = structuredData(app, lang) as [Record<string, unknown>];
      expect(application["image"]).toBe(ogImageUrl(app, lang));
    }
    expect((structuredData(app, "bg") as [Record<string, unknown>])[0]["image"]).toBe(`${app.url}og/home-bg.png`);
  });

  it("names the site (WebSite) only on the root page of its own host", () => {
    const types = (items: readonly object[]): unknown[] => items.map((item) => (item as Record<string, unknown>)["@type"]);
    // Every page also carries the author's Person since 2026-12-14 (scripts/entity-graph.ts).
    expect(types(structuredData(app))).toEqual(["WebApplication", "FAQPage", "WebSite", "Person"]);
    expect(types(structuredData(app, "bg"))).toEqual(["WebApplication", "FAQPage", "Person"]);
    expect(types(structuredData(app, "de"))).toEqual(["WebApplication", "FAQPage", "Person"]);
    expect(types(structuredData({ ...app, basePath: "/app/", url: "https://example.org/app/" }))).toEqual(["WebApplication", "FAQPage", "Person"]);
  });
});

describe("siteVerificationTag", () => {
  it("is empty without a token and escaped with one", () => {
    expect(siteVerificationTag({ ...app, seo: {} })).toBe("");
    expect(siteVerificationTag({ ...app, seo: { googleVerification: "  " } })).toBe("");
    expect(siteVerificationTag({ ...app, seo: { googleVerification: 'a"b' } })).toBe('<meta name="google-site-verification" content="a&quot;b" />');
  });
});

describe("originTrialTag (agents PLAN AG-04)", () => {
  const template = readFileSync(new URL("../app/index.html", import.meta.url), "utf8");

  it("is empty without a token and an escaped origin-trial meta tag with one", () => {
    expect(originTrialTag({})).toBe("");
    expect(originTrialTag({ webmcpOriginTrialToken: "" })).toBe("");
    expect(originTrialTag({ webmcpOriginTrialToken: "  " })).toBe("");
    expect(originTrialTag({ webmcpOriginTrialToken: ' Ab+/c="d ' })).toBe('<meta http-equiv="origin-trial" content="Ab+/c=&quot;d" />');
  });

  it("has one place in the app's page, which leaves no line behind while there is no token", () => {
    expect(template.match(/^ *%APP_ORIGIN_TRIAL%$/gm)).toHaveLength(1);
    const page = fillHeadLine(template, "%APP_ORIGIN_TRIAL%", originTrialTag({ webmcpOriginTrialToken: "" }));
    expect(page).not.toContain("origin-trial");
    expect(page).not.toContain("%APP_ORIGIN_TRIAL%");
    expect(page.split("\n")).toHaveLength(template.split("\n").length - 1);
  });

  it("is written into the head of the app's page while there is a token, whatever the token holds", () => {
    const page = fillHeadLine(template, "%APP_ORIGIN_TRIAL%", originTrialTag({ webmcpOriginTrialToken: "Tok$&en==" }));
    expect(page).toContain('\n    <meta http-equiv="origin-trial" content="Tok$&amp;en==" />\n');
    expect(page.indexOf("origin-trial")).toBeLessThan(page.indexOf("</head>"));
    expect(page).not.toContain("%APP_ORIGIN_TRIAL%");
  });

  it("is not set yet: Moni registers the site for the trial later", () => {
    expect(originTrialTag(config)).toBe("");
  });
});

describe("search texts (T-20)", () => {
  const tools = app.help.features;

  it("keeps the meta description within the 155-character style budget, in every language", () => {
    expect(app.description.length).toBeLessThanOrEqual(155);
    expect((app.l10n?.bg?.description ?? "").length).toBeLessThanOrEqual(155);
    expect((app.l10n?.de?.description ?? "").length).toBeLessThanOrEqual(155);
  });

  it("names all four tools, in the same order and number in every language", () => {
    expect(tools.map((f) => f.name)).toEqual(["Teams", "Scores", "Answer sheet", "Quizzes"]);
    expect(app.l10n?.bg?.help.features).toHaveLength(tools.length);
    expect(app.l10n?.de?.help.features).toHaveLength(tools.length);
    for (const f of tools) expect(f.route).toMatch(/^#\/[a-z]+$/);
  });

  it("says in the description and FAQ what the tools are for, not what is still to come", () => {
    expect(app.description).toMatch(/quiz maker/i);
    expect(app.description).toMatch(/team generator/i);
    expect(app.description).toMatch(/score keeper/i);
    expect(app.description).toMatch(/answer sheet/i);
    expect(app.description).not.toMatch(/then a quiz creator|first/i);
    expect(app.faq.map((f) => f.a).join(" ")).toMatch(/Answer sheet/);
  });

  it("carries the 2025 site's Google verification token (never invented; PLAN T-20)", () => {
    expect(siteVerificationTag(app)).toBe('<meta name="google-site-verification" content="iV0XiTpnAw_U3AGR_IPF40DAbr0Et18Bjg3kLA0HTW8" />');
  });

  it("lists every tool as a feature of the WebApplication entity", () => {
    const [webApplication] = structuredData(app) as [{ featureList?: string[] }];
    expect(webApplication.featureList).toEqual(tools.map((f) => f.name));
  });

  it("gives llms.txt a deep link, its English page and a sentence per tool, and llms-full.txt the same", () => {
    const text = llmsTxt(app);
    const full = llmsFullTxt(app);
    for (const f of tools) {
      const page = app.toolPages.find((p) => p.route === f.route);
      const pageUrl = page ? toolPageUrl(app, page.slug, "en") : "missing";
      expect(text).toContain(`- [${f.name}](${app.url}${f.route ?? ""}): opens the ${f.name} tool directly; about it: [${page?.label.en ?? ""}](${pageUrl})`);
      expect(text).toContain(`${f.name} — ${f.text}`);
      expect(full).toContain(`- ${f.name} (${app.url}${f.route ?? ""}; page: ${pageUrl}): ${f.text}`);
    }
  });

  it("names other languages' pages in llms.txt only in its Languages list; llms-full.txt lists each language's address and tool pages", () => {
    // Was: no bg/ or de/ address anywhere in llms.txt. Since SEO pass S-01 its "## Languages" list names them.
    const [outside = "", languagesList = ""] = llmsTxt(app).split("## Languages\n");
    expect(outside + (languagesList.split("\n\n## ")[1] ?? "")).not.toMatch(new RegExp(`${app.url}(bg|de)/`));
    expect(languagesList.split("\n\n")[0]?.split("\n")).toEqual([
      `- [English](${app.url}): the default; its tool pages are under "Use it"`,
      `- [Bulgarian](${app.url}bg/): the app in this language; tool pages: ${app.toolPages.map((p) => `[${p.label.bg}](${toolPageUrl(app, p.slug, "bg")})`).join(", ")}`,
      `- [German (beta)](${app.url}de/): the app in this language; tool pages: ${app.toolPages.map((p) => `[${p.label.de}](${toolPageUrl(app, p.slug, "de")})`).join(", ")}`,
    ]);
    const languages = llmsFullTxt(app).split("## Languages\n")[1]?.split("\n\n")[0] ?? "";
    expect(languages.split("\n")).toEqual([
      `- en: ${app.url} (the default)`,
      `- bg: ${app.url}bg/; tool pages: ${app.toolPages.map((p) => toolPageUrl(app, p.slug, "bg")).join(", ")}`,
      `- de: ${app.url}de/; tool pages: ${app.toolPages.map((p) => toolPageUrl(app, p.slug, "de")).join(", ")}`,
    ]);
  });
});

describe("llmsTxt", () => {
  const text = llmsTxt(app);
  const sections = text.split(/^## /m);

  it("lists the languages on show from app.languages, beta marked, and none for an app in one language", () => {
    const listOf = (config: AppConfig): string => llmsTxt(config).split("## Languages\n")[1]?.split("\n\n")[0] ?? "";
    const names = (config: AppConfig): string[] => [...listOf(config).matchAll(/^- \[([^\]]+)\]/gm)].map((m) => m[1] ?? "");
    expect(names(app)).toEqual(["English", "Bulgarian", "German (beta)"]);
    expect(names({ ...app, betaLanguages: [] })).toEqual(["English", "Bulgarian", "German"]);
    expect(names({ ...app, languages: ["en", "de"] })).toEqual(["English", "German (beta)"]);
    expect(llmsTxt({ ...app, languages: ["en"] })).not.toContain("## Languages");
  });

  it("follows the llmstxt.org order: H1, summary, paragraphs, then link sections", () => {
    // The summary is the sentence about the app, its former name and its author since 2026-12-14; the description follows.
    expect(text.startsWith(`# ${app.name}\n\n> ${app.about}\n\n${app.description}\n`)).toBe(true);
    expect(sections.slice(1).map((s) => s.split("\n")[0])).toEqual(["Use it", "Languages", "Optional"]);
    for (const faq of app.faq) expect(sections[0]).toContain(`${faq.q} ${faq.a}`);
  });

  it("opens with the app, its former name and its author, and names the author with the hub (audit 2026-12-14)", () => {
    const filled = withLanguagesFilled(app);
    const [, summary = ""] = llmsTxt(filled).split("\n");
    expect(llmsTxt(filled).split("\n")[2]).toBe("> Quizmage (formerly Quizzard) is a free pub quiz toolkit by Simeon Tsvetanov: quiz maker, random team generator, score keeper and answer sheet. No account, works offline.");
    expect(summary).toBe("");
    expect(llmsTxt(filled)).toContain("About: made by Simeon Tsvetanov (https://simeontsvetanov.github.io/). Quizmage was called Quizzard until 7 December 2026; its old address https://simeontsvetanov.github.io/Quizzard/ leads to https://quizmage.com/.");
    const full = llmsFullTxt(filled);
    expect(full.split("\n")[2]).toBe(`> ${textsOf(filled, "en").about}`);
    const about = full.split("## About\n")[1] ?? "";
    expect(about).toContain("- Author: Simeon Tsvetanov (https://simeontsvetanov.github.io/)");
    expect(about).toContain("- Quizmage was called Quizzard until 7 December 2026; its old address https://simeontsvetanov.github.io/Quizzard/ leads to https://quizmage.com/.");
    expect(full + llmsTxt(filled)).not.toMatch(/\{(name|formerName|renamedOn|author)\}/);
    // An app never renamed says nothing of a former name.
    expect(llmsFullTxt({ ...filled, formerNames: [] }) + llmsTxt({ ...filled, formerNames: [] })).not.toContain("was called");
  });

  it("has only `- [name](url): note` lines under H2 sections", () => {
    for (const section of sections.slice(1)) {
      const lines = section.split("\n").slice(1).filter((l) => l.trim());
      for (const line of lines) expect(line).toMatch(/^- \[[^\]]+\]\([^)]+\)(: .+)?$/);
    }
  });
});

describe("IndexNow (seo-geo §6)", () => {
  const keyed: AppConfig = { ...app, seo: { indexNowKey: "0123456789abcdef-KEY" } };

  it("lists every page of the site once: the app and each tool page in each language, the policy pages, the tools page", () => {
    const paths = sitePaths(app);
    expect(paths.slice(0, app.languages.length)).toEqual(app.languages.map((lang) => languagePath(app, lang)));
    expect(paths).toEqual(expect.arrayContaining(["terms/", "privacy/", "ai-notice/", "legal-notice/", "support/", "tools/"]));
    expect(paths).toEqual(expect.arrayContaining(["quiz-maker/", "bg/quiz-maker/", "team-generator/", "bg/team-generator/", "score-keeper/", "bg/score-keeper/", "answer-sheet/", "bg/answer-sheet/"]));
    expect(paths).toEqual(expect.arrayContaining(["de/", "de/quiz-maker/", "de/team-generator/", "de/score-keeper/", "de/answer-sheet/"]));
    expect(paths).toHaveLength(app.languages.length * (1 + app.toolPages.length) + 6);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("sends the host's own URLs with the key and the key file at the host's root", () => {
    const request = indexNowRequest(keyed, [app.url, `${app.url}bg/`, "https://elsewhere.example/page", "not a url"]);
    const { host, origin } = new URL(app.url);
    expect(request).toEqual({ host, key: "0123456789abcdef-KEY", keyLocation: `${origin}/0123456789abcdef-KEY.txt`, urlList: [app.url, `${app.url}bg/`] });
  });

  it("sends nothing without a key and refuses a key outside the protocol's format", () => {
    expect(indexNowRequest({ ...app, seo: {} }, [app.url])).toBeUndefined();
    expect(() => indexNowKey({ ...app, seo: { indexNowKey: "short" } })).toThrow(/INDEXNOW_KEY/);
    expect(() => indexNowKey({ ...app, seo: { indexNowKey: "has space in the key" } })).toThrow(/INDEXNOW_KEY/);
  });

  it("this app's key is in the protocol's format", () => {
    expect(indexNowKey(app)).toMatch(/^[A-Za-z0-9-]{8,128}$/);
  });
});

// SEO pass S-03 (DECISIONS 2026-12-10): a share picture per page and language; the first language's Home keeps the
// address og-image.png has been shared at.
describe("the share pictures' files and addresses", () => {
  it("keeps og-image.png for the first language's Home and puts every other Home's below og/", () => {
    expect(homeCardFile(app, "en")).toBe(OG_IMAGE.file);
    expect(homeCardFile(app, "bg")).toBe("og/home-bg.png");
    expect(homeCardFile(app, "de")).toBe("og/home-de.png");
    expect(ogImageUrl(app)).toBe(`${app.url}og-image.png`);
    expect(ogImageUrl(app, "de")).toBe(`${app.url}og/home-de.png`);
  });

  it("names each tool page's picture by its slug and language, absolute below the app's URL", () => {
    expect(toolCardFile("quiz-maker", "de")).toBe("og/quiz-maker-de.png");
    expect(toolCardUrl(app, "score-keeper", "en")).toBe(`${app.url}og/score-keeper-en.png`);
  });

  it("gives every page in every language a file of its own, none of them naming Kahoot! (D6)", () => {
    const files = app.languages.flatMap((lang) => [homeCardFile(app, lang), ...app.toolPages.map(({ slug }) => toolCardFile(slug, lang))]);
    expect(new Set(files).size).toBe(app.languages.length * (1 + app.toolPages.length));
    for (const file of files) expect(file).toMatch(/^(?:og-image|og\/[a-z-]+-[a-z]{2})\.png$/);
    expect(files.join(" ")).not.toMatch(/kahoot/i);
  });

  it("follows the app's address: an app below a shared host's path keeps its pictures there", () => {
    const below: AppConfig = { ...app, url: "https://example.github.io/quizzard/", basePath: "/quizzard/" };
    expect(ogImageUrl(below, "bg")).toBe("https://example.github.io/quizzard/og/home-bg.png");
  });
});

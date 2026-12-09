// The site's page list (scripts/site-pages.ts): the sitemap's entries and their days, the IndexNow list.
import { describe, expect, it } from "vitest";
import { app as config, type AppConfig, type AppLang } from "../app.config.ts";
import { languagePath, languageUrl, sitemapXml, toolPagePath, toolPageUrl } from "./seo.ts";
import { type PageDates, sitePaths, sitemapPages } from "./site-pages.ts";

const app: AppConfig = config;

/** Each tool page a day of its own: the English one in November, every other language in December. */
const dayOf = (slug: string, lang: AppLang): string => `2026-${lang === "en" ? "11" : "12"}-${String(app.toolPages.findIndex((p) => p.slug === slug) + 10)}`;
const dates: PageDates = { release: "2026-12-08", policy: (slug) => (slug === "terms" ? "2026-12-07" : undefined), toolPage: dayOf };

describe("sitemap entries (docs/languages/SPEC.md §2.4, PLAN P-06)", () => {
  const pages = sitemapPages(app, dates);
  const entry = (path: string): (typeof pages)[number] | undefined => pages.find((p) => p.path === path);

  it("lists every tool page in every language, with the content file's own day, never the release's", () => {
    for (const { slug } of app.toolPages) {
      for (const lang of app.languages) {
        expect(entry(toolPagePath(app, slug, lang))?.lastmod, `${slug} ${lang}`).toBe(dayOf(slug, lang));
      }
    }
  });

  it("gives each tool page the full set of its versions: every language, itself included, and x-default → English", () => {
    for (const { slug } of app.toolPages) {
      const set = [...app.languages.map((lang) => ({ hreflang: lang, href: toolPageUrl(app, slug, lang) })), { hreflang: "x-default", href: toolPageUrl(app, slug, "en") }];
      for (const lang of app.languages) expect(entry(toolPagePath(app, slug, lang))?.alternates, `${slug} ${lang}`).toEqual(set);
    }
  });

  it("keeps the app's days and versions, a policy's own day, and no day where none is known", () => {
    for (const lang of app.languages) {
      expect(entry(languagePath(app, lang))?.lastmod).toBe("2026-12-08");
      expect(entry(languagePath(app, lang))?.alternates?.at(-1)).toEqual({ hreflang: "x-default", href: app.url });
    }
    expect(entry("terms/")).toEqual({ path: "terms/", lastmod: "2026-12-07" });
    expect(entry("privacy/")).toEqual({ path: "privacy/" });
    expect(entry("tools/")).toEqual({ path: "tools/" });
    expect(sitemapPages(app, { policy: () => undefined, toolPage: () => undefined }).every((p) => p.lastmod === undefined)).toBe(true);
  });

  it("writes 21 addresses for three languages and four tool pages, each tool page with four xhtml:link lines", () => {
    const xml = sitemapXml(app.url, pages);
    const urls = xml.match(/<url>.*?<\/url>/g) ?? [];
    expect(urls).toHaveLength(app.languages.length * (1 + app.toolPages.length) + 6);
    const quizMakerBg = urls.find((u) => u.includes(`<loc>${app.url}bg/quiz-maker/</loc>`)) ?? "";
    expect(quizMakerBg.match(/<xhtml:link /g)).toHaveLength(app.languages.length + 1);
    expect(quizMakerBg).toContain(`<xhtml:link rel="alternate" hreflang="x-default" href="${app.url}quiz-maker/"/>`);
    expect(urls).toHaveLength(21);
    const homeDe = urls.find((u) => u.includes(`<loc>${app.url}de/</loc>`)) ?? "";
    for (const lang of ["en", "bg", "de"] as const) expect(homeDe).toContain(`hreflang="${lang}" href="${languageUrl(app, lang)}"/>`);
    expect(homeDe).toContain(`<xhtml:link rel="alternate" hreflang="x-default" href="${app.url}"/>`);
  });

  it("is the same list, in the same order, as the IndexNow call's", () => {
    expect(pages.map((p) => p.path)).toEqual(sitePaths(app));
  });

  it("an app in one language lists each tool page once and without versions", () => {
    const one: AppConfig = { ...app, languages: ["en"] };
    const tool = sitemapPages(one, dates).filter((p) => app.toolPages.some(({ slug }) => p.path === `${slug}/`));
    expect(tool).toHaveLength(app.toolPages.length);
    for (const page of tool) expect(page.alternates).toEqual([]);
  });
});

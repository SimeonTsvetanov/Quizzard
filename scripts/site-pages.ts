/**
 * Every page of the site, the one list behind sitemap.xml (scripts/generate.ts) and the IndexNow call
 * (scripts/indexnow.ts): the app in each language, the tool pages in each language, the policy pages and the tools page.
 */
import type { AppConfig, AppLang } from "../app.config.ts";
import { POLICY_PAGES, alternates, languagePath, toolPageAlternates, toolPagePath, type SitemapPage, type ToolPageSlug } from "./seo.ts";

/** A policy page's slug (content/legal/<slug>.md). */
export type PolicySlug = (typeof POLICY_PAGES)[number];

/** One page of the site, by kind. */
type SitePage =
  | { readonly kind: "app"; readonly lang: AppLang }
  | { readonly kind: "tool"; readonly slug: ToolPageSlug; readonly lang: AppLang }
  | { readonly kind: "policy"; readonly slug: PolicySlug }
  | { readonly kind: "tools" };

/**
 * The real last change of each page, for the sitemap's `lastmod` (seo-geo §6: never the build date). A page whose
 * day is unknown gets none.
 */
export interface PageDates {
  /** The app in every language: the newest dated release of the CHANGELOG. */
  readonly release?: string;
  /** A policy page: its source's "Last updated" day. */
  readonly policy: (slug: PolicySlug) => string | undefined;
  /** A tool page: its own content file's `lastUpdated`. */
  readonly toolPage: (slug: ToolPageSlug, lang: AppLang) => string | undefined;
}

/** No day known for any page. */
const NO_DATES: PageDates = { policy: () => undefined, toolPage: () => undefined };

/** Returns the site's pages in sitemap order: the app per language, each tool page per language, policies, tools. */
function sitePages(app: AppConfig): SitePage[] {
  return [
    ...app.languages.map((lang): SitePage => ({ kind: "app", lang })),
    ...app.toolPages.flatMap(({ slug }) => app.languages.map((lang): SitePage => ({ kind: "tool", slug, lang }))),
    ...POLICY_PAGES.map((slug): SitePage => ({ kind: "policy", slug })),
    { kind: "tools" },
  ];
}

/** Returns one page's sitemap entry: its path, its day when known and its language versions when it has some. */
function sitemapEntry(app: AppConfig, page: SitePage, dates: PageDates): SitemapPage {
  const dated = (path: string, lastmod: string | undefined): SitemapPage => ({ path, ...(lastmod ? { lastmod } : {}) });
  switch (page.kind) {
    case "app":
      return { ...dated(languagePath(app, page.lang), dates.release), alternates: alternates(app) };
    case "tool":
      return { ...dated(toolPagePath(app, page.slug, page.lang), dates.toolPage(page.slug, page.lang)), alternates: toolPageAlternates(app, page.slug) };
    case "policy":
      return dated(`${page.slug}/`, dates.policy(page.slug));
    case "tools":
      return { path: "tools/" };
    default:
      return page satisfies never;
  }
}

/**
 * Returns the sitemap's entries (docs/languages/SPEC.md §2.4): a page in several languages lists every version,
 * itself included, and `x-default`; each entry's `lastmod` is that page's own day.
 * @param app - the app; its languages and `toolPages` make the list
 * @param dates - the day of each page's last change
 */
export function sitemapPages(app: AppConfig, dates: PageDates): SitemapPage[] {
  return sitePages(app).map((page) => sitemapEntry(app, page, dates));
}

/**
 * Returns every page of the site as a path below the app's URL, in sitemap order. The sitemap and the IndexNow
 * call list the same pages.
 * @param app - the app; its languages name the language folders
 */
export function sitePaths(app: AppConfig): string[] {
  return sitemapPages(app, NO_DATES).map((page) => page.path);
}

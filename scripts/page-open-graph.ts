// The Open Graph and X card tags of a static page (growth → seo-geo §3): the tool pages (scripts/tool-page-html.ts) with
// their own picture, the policy pages and the tools page (scripts/generate.ts) with Home's picture of their language.
// Pure; Home's own tags are in app/index.html, filled from the same helpers of scripts/seo.ts.
import type { AppConfig, AppLang } from "../app.config.ts";
import { OG_IMAGE, escapeHtml, ogImageUrl, ogLocale } from "./seo.ts";
import { homeCard, shareCardAlt } from "./share-cards.ts";

/** What a page shares: its words, its canonical address and its picture. */
export interface SharedPage {
  readonly lang: AppLang;
  /** The other languages the same page exists in (`og:locale:alternate`); none for a page in one language. */
  readonly otherLanguages: readonly AppLang[];
  readonly title: string;
  readonly description: string;
  /** The page's canonical address, absolute. */
  readonly url: string;
  /** The share picture's absolute address and its text alternative; {@link OG_IMAGE} gives its size and type. */
  readonly image: { readonly url: string; readonly alt: string };
}

/**
 * Returns the share picture of a page without one of its own: Home's in the page's language, with the alt text Home
 * gives it (scripts/share-cards.ts).
 * @param app - the app
 * @param lang - the page's language
 */
export function homeImage(app: AppConfig, lang: AppLang): SharedPage["image"] {
  return { url: ogImageUrl(app, lang), alt: shareCardAlt(homeCard(app, lang)) };
}

/**
 * Returns a page's Open Graph and X card tags, one per entry, every value escaped.
 * @param app - gives the site's name
 * @param page - what the page shares
 */
export function openGraphTags(app: AppConfig, page: SharedPage): readonly string[] {
  const meta = (property: string, content: string): string => `<meta property="${property}" content="${escapeHtml(content)}" />`;
  return [
    meta("og:type", "website"),
    meta("og:site_name", app.name),
    meta("og:locale", ogLocale(page.lang)),
    ...page.otherLanguages.map((lang) => meta("og:locale:alternate", ogLocale(lang))),
    meta("og:title", page.title),
    meta("og:description", page.description),
    meta("og:url", page.url),
    meta("og:image", page.image.url),
    meta("og:image:alt", page.image.alt),
    meta("og:image:width", String(OG_IMAGE.width)),
    meta("og:image:height", String(OG_IMAGE.height)),
    meta("og:image:type", OG_IMAGE.type),
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:image:alt" content="${escapeHtml(page.image.alt)}" />`,
  ];
}

/**
 * Returns the head tags of a helper page (the policy pages, the tools page): Open Graph and X card with Home's picture of
 * its language, one tag per line as the shell indents them.
 * @param app - the app
 * @param page - the page's language, path below the app's address, title and description
 * @param languages - every language the page is written in (its own included); the others become `og:locale:alternate`
 */
export function helperPageHead(app: AppConfig, page: { readonly lang: AppLang; readonly path: string; readonly title: string; readonly description: string }, languages: readonly AppLang[] = [page.lang]): string {
  const otherLanguages = languages.filter((lang) => lang !== page.lang);
  return openGraphTags(app, { lang: page.lang, otherLanguages, title: page.title, description: page.description, url: `${app.url}${page.path}`, image: homeImage(app, page.lang) }).join("\n    ");
}

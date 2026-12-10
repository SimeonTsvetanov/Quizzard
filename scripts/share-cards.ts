// The share pictures of the site (SEO pass S-03): which cards there are, what each shows, its file and its alt text.
// Pure: scripts/og-cards.ts draws them, app/vite.config.ts, app/build/language-pages.ts and scripts/tool-page-html.ts
// name them in the heads.
import { textsOf, type AppConfig, type AppLang } from "../app.config.ts";
import { homeCardFile, toolCardFile, type ToolPageSlug } from "./seo.ts";
import { STATIC_PAGE_TEXTS } from "./static-page-texts.ts";

/** Home's card in one language: the logo, the name and the language's tagline. */
export interface HomeCard {
  readonly kind: "home";
  readonly lang: AppLang;
  /** Below the app's address ({@link homeCardFile}). */
  readonly file: string;
  readonly name: string;
  readonly tagline: string;
}

/** A tool page's card in one language: the page's H1 in large letters, the logo and the name as the brand line. */
export interface ToolCard {
  readonly kind: "tool";
  readonly lang: AppLang;
  /** Below the app's address ({@link toolCardFile}). */
  readonly file: string;
  readonly slug: ToolPageSlug;
  readonly title: string;
  readonly name: string;
}

/** One share picture. */
export type ShareCard = HomeCard | ToolCard;

/** What a card needs of a tool page: its slug, language and H1 (scripts/tool-pages.ts `ToolPage`). */
export interface ToolPageHeading {
  readonly slug: ToolPageSlug;
  readonly lang: AppLang;
  readonly h1: string;
}

/** Returns Home's card in a language. */
export function homeCard(app: AppConfig, lang: AppLang): HomeCard {
  return { kind: "home", lang, file: homeCardFile(app, lang), name: app.name, tagline: textsOf(app, lang).tagline };
}

/** Returns a tool page's card. */
export function toolCard(app: AppConfig, page: ToolPageHeading): ToolCard {
  return { kind: "tool", lang: page.lang, file: toolCardFile(page.slug, page.lang), slug: page.slug, title: page.h1, name: app.name };
}

/**
 * Returns every share picture: per language on show (`app.languages`) Home's, then each tool page's in the order of
 * `app.toolPages`.
 * @param pages - the tool pages as read from content/pages/
 * @throws {@link Error} `SHARE_CARD` when a tool page of `app.toolPages` has no content file in a language (scripts/tool-pages.ts checks this first)
 */
export function shareCards(app: AppConfig, pages: readonly ToolPageHeading[]): readonly ShareCard[] {
  return app.languages.flatMap((lang) => [
    homeCard(app, lang),
    ...app.toolPages.map(({ slug }) => {
      const page = pages.find((p) => p.slug === slug && p.lang === lang);
      if (page === undefined) throw new Error(`SHARE_CARD: the tool page ${slug} has no ${lang} version to draw.`);
      return toolCard(app, page);
    }),
  ]);
}

/** Returns the words a card shows, in reading order (for the alt text and the checks). */
export function cardWords(card: ShareCard): readonly string[] {
  return card.kind === "home" ? [card.name, card.tagline] : [card.title, card.name];
}

/** Returns a card's alt text in its language: what it shows, in the visible words (scripts/static-page-texts.ts). */
export function shareCardAlt(card: ShareCard): string {
  const texts = STATIC_PAGE_TEXTS[card.lang];
  // Replacer functions: a "$&" in a title would otherwise be expanded.
  if (card.kind === "home") return texts.ogImageAlt.replace("{name}", () => card.name).replace("{tagline}", () => card.tagline);
  return texts.toolCardAlt.replace("{title}", () => card.title).replace("{name}", () => card.name);
}

// Addresses and JSON-LD of the tool pages (docs/languages/SPEC.md §2.3; growth → seo-geo §5). Pure: used by
// scripts/tool-page-html.ts, and later by the sitemap (PLAN P-06).
import { textsOf, type AppConfig, type AppLang } from "../app.config.ts";
import { languagePath, languageUrl, type Alternate } from "./seo.ts";
import type { ToolPage, ToolPageSlug } from "./tool-pages.ts";

/** Returns the path of a tool page below the app's URL: `quiz-maker/`, `bg/quiz-maker/`. */
export function toolPagePath(app: AppConfig, slug: ToolPageSlug, lang: AppLang): string {
  return `${languagePath(app, lang)}${slug}/`;
}

/** Returns the absolute URL of a tool page. */
export function toolPageUrl(app: AppConfig, slug: ToolPageSlug, lang: AppLang): string {
  return `${app.url}${toolPagePath(app, slug, lang)}`;
}

/**
 * Returns the `hreflang` set of a tool page: every language and `x-default` (the first language's page). Every
 * version carries the same set, itself included (scripts/tool-pages.ts makes sure each version exists).
 */
export function toolPageAlternates(app: AppConfig, slug: ToolPageSlug): readonly Alternate[] {
  const first = app.languages[0] ?? "en";
  return [
    ...app.languages.map((lang): Alternate => ({ hreflang: lang, href: toolPageUrl(app, slug, lang) })),
    { hreflang: "x-default", href: toolPageUrl(app, slug, first) },
  ];
}

/** Returns the tool's own name in the page's language (app.config `help.features`, found by its route). */
export function toolName(app: AppConfig, page: ToolPage): string {
  const index = app.help.features.findIndex((f) => f.route === page.route);
  return textsOf(app, page.lang).help.features[index]?.name ?? app.help.features[index]?.name ?? page.h1;
}

/**
 * Returns the JSON-LD items of a tool page: WebApplication (the tool, a part of the site), FAQPage (data only;
 * its text equals the page's visible questions) and BreadcrumbList (the site's Home › the page).
 * @param app - the app
 * @param page - the page in its language
 * @param imageUrl - absolute URL of the page's picture
 */
export function toolPageStructuredData(app: AppConfig, page: ToolPage, imageUrl: string): readonly object[] {
  const url = toolPageUrl(app, page.slug, page.lang);
  const webApplication = {
    "@context": "https://schema.org", "@type": "WebApplication", name: toolName(app, page), alternateName: page.h1, url,
    description: page.description, image: imageUrl, applicationCategory: "UtilitiesApplication",
    operatingSystem: "Any — runs in the browser", browserRequirements: "Requires JavaScript and a current browser (Chrome, Edge, Firefox or Safari).",
    offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" }, isAccessibleForFree: true, inLanguage: page.lang,
    isPartOf: { "@type": "WebSite", name: app.name, url: app.url },
    author: { "@type": "Person", name: app.author.name, sameAs: [app.author.github, app.author.linkedin].filter(Boolean) },
  };
  const faqPage = {
    "@context": "https://schema.org", "@type": "FAQPage", inLanguage: page.lang,
    mainEntity: page.faq.items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
  const breadcrumbList = {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: app.name, item: languageUrl(app, page.lang) },
      { "@type": "ListItem", position: 2, name: page.h1, item: url },
    ],
  };
  return [webApplication, faqPage, breadcrumbList];
}

/** Returns JSON-LD as the text of a `<script>` block: `<` written as `<`, so the data never closes the block. */
export function jsonLdText(items: readonly object[]): string {
  return JSON.stringify(items).replace(/</g, "\\u003c");
}

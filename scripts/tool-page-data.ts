// JSON-LD of the tool pages (docs/languages/SPEC.md §2.3; growth → seo-geo §5); their addresses are in scripts/seo.ts.
// Pure: used by scripts/tool-page-html.ts.
import { textsOf, type AppConfig } from "../app.config.ts";
import { authorRef, pageNodeId, personNodes, ref, websiteId } from "./entity-graph.ts";
import { languageUrl, toolPageUrl } from "./seo.ts";
import type { ToolPage } from "./tool-pages.ts";

/** Returns the tool's own name in the page's language (app.config `help.features`, found by its route). */
export function toolName(app: AppConfig, page: ToolPage): string {
  const index = app.help.features.findIndex((f) => f.route === page.route);
  return textsOf(app, page.lang).help.features[index]?.name ?? app.help.features[index]?.name ?? page.h1;
}

/**
 * Returns the JSON-LD items of a tool page: WebApplication (the tool, a part of the site), FAQPage (data only;
 * its text equals the page's visible questions), BreadcrumbList (the site's Home › the page) and the author's Person.
 * One graph with Home's (scripts/entity-graph.ts): the tool is `<page url>#app`, part of the site's `#website`, made
 * by the hub's Person; the FAQ is `<page url>#faq`, about the tool.
 * @remarks The WebApplication's `name` is the page's H1 and `alternateName` the tool's name in the app, so the data
 * names what the page shows first (SEO pass S-01, DECISIONS 2026-12-10).
 * @param app - the app
 * @param page - the page in its language
 * @param imageUrl - absolute URL of the page's picture
 */
export function toolPageStructuredData(app: AppConfig, page: ToolPage, imageUrl: string): readonly object[] {
  const url = toolPageUrl(app, page.slug, page.lang);
  const webApplication = {
    "@context": "https://schema.org", "@type": "WebApplication", "@id": pageNodeId(url, "app"), name: page.h1, alternateName: toolName(app, page), url,
    description: page.description, image: imageUrl, applicationCategory: "UtilitiesApplication",
    operatingSystem: "Any — runs in the browser", browserRequirements: "Requires JavaScript and a current browser (Chrome, Edge, Firefox or Safari).",
    offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" }, isAccessibleForFree: true, inLanguage: page.lang,
    // The site's node in full, with its id: the page names its site even though only Home declares WebSite at the top.
    isPartOf: { "@type": "WebSite", "@id": websiteId(app), name: app.name, url: app.url },
    author: authorRef(app),
  };
  const faqPage = {
    "@context": "https://schema.org", "@type": "FAQPage", "@id": pageNodeId(url, "faq"), inLanguage: page.lang,
    isPartOf: ref(websiteId(app)), about: ref(pageNodeId(url, "app")),
    mainEntity: page.faq.items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
  const breadcrumbList = {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: app.name, item: languageUrl(app, page.lang) },
      { "@type": "ListItem", position: 2, name: page.h1, item: url },
    ],
  };
  return [webApplication, faqPage, breadcrumbList, ...personNodes(app)];
}

/** Returns JSON-LD as the text of a `<script>` block: `<` written as `<`, so the data never closes the block. */
export function jsonLdText(items: readonly object[]): string {
  return JSON.stringify(items).replace(/</g, "\\u003c");
}

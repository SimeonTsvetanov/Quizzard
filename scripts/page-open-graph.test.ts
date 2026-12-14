// @vitest-environment jsdom
// Open Graph on the helper pages (scripts/page-open-graph.ts; DECISIONS 2026-12-14): the policy pages and the tools page
// share Home's picture with the tags Home has; the static page shell carries them in its head.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { app, type AppConfig } from "../app.config.ts";
import { fillPageTemplate } from "./page-fill.ts";
import { helperPageHead, homeImage, openGraphTags } from "./page-open-graph.ts";
import { OG_IMAGE, ogImageUrl } from "./seo.ts";
import { homeCard, shareCardAlt } from "./share-cards.ts";
import { staticPageHtml } from "./static-page.ts";
import { STATIC_PAGE_TEXTS } from "./static-page-texts.ts";

const config: AppConfig = app;
// The shell as scripts/generate.ts fills it before each page's own values.
const SHELL = fillPageTemplate(readFileSync(join(import.meta.dirname, "page-assets", "page.html"), "utf8"), config, "2026");
const PAGE = { lang: "en", otherLanguages: [], title: "Privacy · Quizmage", description: "What is stored & where.", url: `${config.url}privacy/`, image: homeImage(config, "en") } as const;

/** Returns the content of a `<meta property|name>` tag of a document. */
const metaOf = (doc: Document, key: string): string | null | undefined => doc.querySelector(`meta[property="${key}"], meta[name="${key}"]`)?.getAttribute("content");

describe("openGraphTags", () => {
  const page = { lang: "en", policyLang: "en", path: "privacy/", title: PAGE.title, description: PAGE.description, home: "/", appName: config.name, texts: STATIC_PAGE_TEXTS.en, body: "<h1>Privacy</h1>" } as const;
  // As scripts/generate.ts writes a policy page: its languages are the ones the policies are written in.
  const html = staticPageHtml(SHELL, { ...page, head: helperPageHead(config, page, config.policyLanguages) });
  const doc = new DOMParser().parseFromString(html, "text/html");

  it("gives a helper page every tag Home has: title, description, canonical URL, Home's picture with its size and alt", () => {
    expect(metaOf(doc, "og:type")).toBe("website");
    expect(metaOf(doc, "og:site_name")).toBe(config.name);
    expect(metaOf(doc, "og:locale")).toBe("en_US");
    expect(metaOf(doc, "og:title")).toBe(PAGE.title);
    expect(metaOf(doc, "og:description")).toBe(PAGE.description);
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(`${config.url}privacy/`);
    expect(metaOf(doc, "og:url")).toBe(`${config.url}privacy/`);
    expect(metaOf(doc, "og:image")).toBe(ogImageUrl(config, "en"));
    expect(metaOf(doc, "og:image:alt")).toBe(shareCardAlt(homeCard(config, "en")));
    expect(metaOf(doc, "og:image:width")).toBe(String(OG_IMAGE.width));
    expect(metaOf(doc, "og:image:height")).toBe(String(OG_IMAGE.height));
    expect(metaOf(doc, "og:image:type")).toBe(OG_IMAGE.type);
    expect(metaOf(doc, "twitter:card")).toBe("summary_large_image");
    expect(metaOf(doc, "twitter:image:alt")).toBe(shareCardAlt(homeCard(config, "en")));
  });

  it("names the other languages only of a page that exists in them, and escapes what it writes", () => {
    expect(doc.querySelectorAll('meta[property="og:locale:alternate"]')).toHaveLength(0); // the policies are in English only
    expect(helperPageHead(config, page, ["en", "bg"])).toContain('<meta property="og:locale:alternate" content="bg_BG" />');
    const tags = openGraphTags(config, { ...PAGE, otherLanguages: ["bg"], title: 'A "b" <c>' });
    expect(tags).toContain('<meta property="og:locale:alternate" content="bg_BG" />');
    expect(tags).toContain('<meta property="og:title" content="A &quot;b&quot; &lt;c&gt;" />');
  });

  it("takes the picture of the page's language", () => {
    expect(homeImage(config, "bg")).toEqual({ url: ogImageUrl(config, "bg"), alt: shareCardAlt(homeCard(config, "bg")) });
  });

  it("leaves the page's Content-Security-Policy as the shell writes it", () => {
    expect(doc.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute("content")).toBe("default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'self'; object-src 'none'; form-action 'self'");
  });
});

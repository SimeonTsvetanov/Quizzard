// The JSON-LD of every page as one graph (scripts/entity-graph.ts; growth → geo §4 "one entity"; DECISIONS 2026-12-14):
// ids that resolve on the page, the former names from app.config, one Person everywhere, no ratings.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { app as config, type AppConfig } from "../app.config.ts";
import { appId, danglingIds, websiteId } from "./entity-graph.ts";
import { withLanguagesFilled } from "./languages-phrase.ts";
import { structuredData, toolPageUrl } from "./seo.ts";
import { toolPageStructuredData } from "./tool-page-data.ts";
import { parseToolPage, type ToolPage } from "./tool-pages.ts";

const app: AppConfig = withLanguagesFilled(config);
const HUB_PERSON = "https://simeontsvetanov.github.io/#person";

/** A JSON-LD node as the tests read it. */
type JsonNode = Readonly<Record<string, unknown>>;

/** Returns the items of a page's JSON-LD as plain JSON, the way a crawler reads the script block. */
const asJson = (items: readonly object[]): JsonNode[] => JSON.parse(JSON.stringify(items)) as JsonNode[];
/** Returns the first item of a type. */
const itemOf = (items: readonly JsonNode[], type: string): JsonNode | undefined => items.find((item) => item["@type"] === type);

const toolPages: readonly ToolPage[] = app.toolPages.flatMap((link) =>
  app.languages.map((lang) => parseToolPage(`${link.slug}.${lang}.md`, readFileSync(join(import.meta.dirname, `../content/pages/${link.slug}.${lang}.md`), "utf8"), app)));
const homes = app.languages.map((lang) => ({ name: `Home ${lang}`, items: asJson(structuredData(app, lang)) }));
const tools = toolPages.map((page) => ({ name: `${page.slug}.${page.lang}`, page, items: asJson(toolPageStructuredData(app, page, `${app.url}x.webp`)) }));
const everyPage = [...homes, ...tools];

describe("one graph on every page", () => {
  it("names the author by the hub's Person id, kept in app.config", () => {
    expect(app.author.id).toBe(HUB_PERSON);
  });

  it("references only ids the same page declares, or the hub's Person", () => {
    for (const { name, items } of everyPage) expect(danglingIds(items, [HUB_PERSON]), name).toEqual([]);
    // Without the external id allowed, the Person node on the page resolves it too.
    for (const { name, items } of everyPage) expect(danglingIds(items), name).toEqual([]);
  });

  it("carries the same Person node on every page: name, the hub and both profiles", () => {
    const people = everyPage.map(({ items }) => itemOf(items, "Person"));
    expect(people[0]).toEqual({ "@context": "https://schema.org", "@id": HUB_PERSON, "@type": "Person", name: app.author.name, url: app.author.url, sameAs: [app.author.github, app.author.linkedin] });
    for (const [i, person] of people.entries()) expect(person, everyPage[i]?.name).toEqual(people[0]);
  });

  it("never invents a rating or a review anywhere", () => {
    for (const { name, items } of everyPage) expect(JSON.stringify(items), name).not.toMatch(/"(aggregateRating|review|ratingValue|reviewCount)"/);
  });
});

describe("Home", () => {
  it("is one app (`#app`) in every language, each version at its own address and in its own language", () => {
    for (const [i, lang] of app.languages.entries()) {
      const application = itemOf(homes[i]?.items ?? [], "WebApplication");
      expect(application, lang).toMatchObject({ "@id": `${app.url}#app`, inLanguage: lang, url: lang === "en" ? app.url : `${app.url}${lang}/`, author: { "@id": HUB_PERSON } });
    }
  });

  it("gives the former names of app.config as alternateName of the app and the site, never as the name", () => {
    const [english] = homes;
    expect(itemOf(english?.items ?? [], "WebApplication")).toMatchObject({ name: app.name, alternateName: ["Quizzard"] });
    expect(itemOf(english?.items ?? [], "WebSite")).toMatchObject({ "@id": websiteId(app), name: app.name, alternateName: ["Quizzard"], publisher: { "@id": HUB_PERSON }, author: { "@id": HUB_PERSON } });
    // The names follow the config: another list, or none.
    const renamed = asJson(structuredData({ ...app, formerNames: ["Old A", "Old B"] }));
    expect(itemOf(renamed, "WebApplication")?.["alternateName"]).toEqual(["Old A", "Old B"]);
    const never = asJson(structuredData({ ...app, formerNames: [] }));
    expect(itemOf(never, "WebApplication")).not.toHaveProperty("alternateName");
    expect(itemOf(never, "WebSite")).not.toHaveProperty("alternateName");
  });

  it("makes the FAQ its page's `#faq`, about the app, and part of the site where the site is declared", () => {
    const [english, ...others] = homes;
    expect(itemOf(english?.items ?? [], "FAQPage")).toMatchObject({ "@id": `${app.url}#faq`, isPartOf: { "@id": websiteId(app) }, about: { "@id": appId(app) } });
    for (const other of others) {
      const faq = itemOf(other.items, "FAQPage");
      expect(faq?.["@id"], other.name).toMatch(/\/(bg|de)\/#faq$/);
      expect(faq, other.name).toMatchObject({ about: { "@id": appId(app) } });
      expect(faq, other.name).not.toHaveProperty("isPartOf"); // the site (WebSite) is declared on the root page only
    }
  });

  it("writes the author out in full where an app has no Person id", () => {
    const items = asJson(structuredData({ ...app, author: { name: app.author.name, country: app.author.country, github: "https://github.com/someone" } }));
    expect(itemOf(items, "WebApplication")?.["author"]).toEqual({ "@type": "Person", name: app.author.name, sameAs: ["https://github.com/someone"] });
    expect(itemOf(items, "Person")).toBeUndefined();
    expect(danglingIds(items)).toEqual([]);
  });
});

describe("tool pages", () => {
  it("make each tool its page's `#app`, part of the site, by the hub's Person; the FAQ about it", () => {
    for (const { name, page, items } of tools) {
      const url = toolPageUrl(app, page.slug, page.lang);
      expect(itemOf(items, "WebApplication"), name).toMatchObject({ "@id": `${url}#app`, isPartOf: { "@type": "WebSite", "@id": websiteId(app), url: app.url }, author: { "@id": HUB_PERSON } });
      expect(itemOf(items, "FAQPage"), name).toMatchObject({ "@id": `${url}#faq`, isPartOf: { "@id": websiteId(app) }, about: { "@id": `${url}#app` } });
    }
  });
});

describe("danglingIds", () => {
  it("names a reference no node of the page declares", () => {
    const items = [{ "@id": "https://a.example/#app", name: "A", author: { "@id": "https://a.example/#me" } }, { about: { "@id": "https://a.example/#app" } }];
    expect(danglingIds(items)).toEqual(["https://a.example/#me"]);
    expect(danglingIds(items, ["https://a.example/#me"])).toEqual([]);
  });
});

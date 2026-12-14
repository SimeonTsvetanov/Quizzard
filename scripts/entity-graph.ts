/**
 * The ids that join the JSON-LD of every page into one graph (growth → geo §4 "one entity"): the app, the site and the
 * author, each named by one `@id` wherever a page speaks of it. Pure: used by scripts/seo.ts (Home) and
 * scripts/tool-page-data.ts (the tool pages).
 */
import type { AppConfig } from "../app.config.ts";

/** A reference to a node by its `@id`. */
export interface IdReference {
  readonly "@id": string;
}

/** Returns the `@id` of the app (`<app url>#app`): the same on every language version of Home. */
export function appId(app: AppConfig): string {
  return `${app.url}#app`;
}

/** Returns the `@id` of the site (`<app url>#website`). */
export function websiteId(app: AppConfig): string {
  return `${app.url}#website`;
}

/** Returns the `@id` of a node of one page: `<page url>#<fragment>` (`#app`, `#faq`). */
export function pageNodeId(pageUrl: string, fragment: string): string {
  return `${pageUrl}#${fragment}`;
}

/** Returns a reference to a node by its id. */
export function ref(id: string): IdReference {
  return { "@id": id };
}

/** Returns `alternateName` = the app's former names, or nothing when it has none (spread into a node). */
export function formerNamesField(app: AppConfig): { readonly alternateName?: readonly string[] } {
  return app.formerNames.length > 0 ? { alternateName: [...app.formerNames] } : {};
}

/** Returns the author's details: name, own site and profiles. */
function personDetails(app: AppConfig): Readonly<Record<string, unknown>> {
  return {
    "@type": "Person",
    name: app.author.name,
    ...(app.author.url === undefined ? {} : { url: app.author.url }),
    sameAs: [app.author.github, app.author.linkedin].filter(Boolean),
  };
}

/**
 * Returns how a node names its author: by the id of the Person the author's own site declares (`author.id`), or, for
 * an app without one, the Person itself.
 */
export function authorRef(app: AppConfig): IdReference | Readonly<Record<string, unknown>> {
  return app.author.id === undefined ? personDetails(app) : ref(app.author.id);
}

/**
 * Returns the Person node every page carries next to its other items, so the id {@link authorRef} names has its facts
 * on the page too; none for an app without `author.id` (its author is written out where named). Equal on every page.
 */
export function personNodes(app: AppConfig): readonly object[] {
  return app.author.id === undefined ? [] : [{ "@context": "https://schema.org", "@id": app.author.id, ...personDetails(app) }];
}

/** Collects every `@id` a value declares (a node with more than its id) and every one it only references. */
function collectIds(value: unknown, found: { readonly declared: Set<string>; readonly referenced: Set<string> }): void {
  if (Array.isArray(value)) {
    for (const item of value) collectIds(item, found);
    return;
  }
  if (typeof value !== "object" || value === null) return;
  const entries: readonly (readonly [string, unknown])[] = Object.entries(value);
  const id = entries.find(([key]) => key === "@id")?.[1];
  if (typeof id === "string") (entries.length > 1 ? found.declared : found.referenced).add(id);
  for (const [, child] of entries) collectIds(child, found);
}

/**
 * Returns the `@id`s a page's JSON-LD references but never declares, leaving out the ids declared elsewhere on purpose
 * (`external`: the author's Person on the hub page). Empty when the page's graph is whole.
 * @param items - the page's JSON-LD items
 * @param external - ids that may stay unresolved on the page
 */
export function danglingIds(items: readonly object[], external: readonly string[] = []): readonly string[] {
  const found = { declared: new Set<string>(), referenced: new Set<string>() };
  collectIds(items, found);
  return [...found.referenced].filter((id) => !found.declared.has(id) && !external.includes(id));
}

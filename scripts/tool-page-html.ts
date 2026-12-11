// A tool page in one language as HTML (docs/languages/SPEC.md §2.3): the static page shell (scripts/static-page.ts)
// with the page's head block, breadcrumb, content and language list. Pure: scripts/generate.ts reads the files,
// makes the pictures and writes the result.
import { languageChoiceName, policyPageLanguage, type AppConfig } from "../app.config.ts";
import { fillLanguages } from "./languages-phrase.ts";
import { toolPageFontPreloads } from "./page-fonts.ts";
import { OG_IMAGE, escapeHtml, languagePath, ogLocale, toolCardUrl, toolPageAlternates, toolPagePath, toolPageUrl } from "./seo.ts";
import { shareCardAlt, toolCard } from "./share-cards.ts";
import { staticPageHtml } from "./static-page.ts";
import { STATIC_PAGE_TEXTS, type StaticPageTexts } from "./static-page-texts.ts";
import { jsonLdText, toolPageStructuredData } from "./tool-page-data.ts";
import type { ToolPage, ToolPageComparison } from "./tool-pages.ts";

/** The page's picture as built: paths below the app's address (light and dark) and its size in pixels. */
export interface ToolPagePicture {
  readonly light: string;
  readonly dark: string;
  readonly width: number;
  readonly height: number;
}

/**
 * Returns the head tags of a tool page: its two fonts above the fold, its versions, the agents' docs, Open Graph, the
 * social card and JSON-LD.
 */
function headTags(app: AppConfig, page: ToolPage, picture: ToolPagePicture): string {
  const url = toolPageUrl(app, page.slug, page.lang);
  // The page's own share picture (scripts/share-cards.ts): its H1 in large letters, the logo and the name.
  const card = toolCard(app, page);
  const imageAlt = shareCardAlt(card);
  const meta = (property: string, content: string): string => `<meta property="${property}" content="${escapeHtml(content)}" />`;
  return [
    // The headline's and the text's font start with the HTML, not after the stylesheets (SEO pass S-01: late fonts moved
    // the page), in every subset their words use: a Bulgarian page's spaces and digits are Latin (DECISIONS 2026-12-11).
    ...toolPageFontPreloads(app.basePath, { display: `${app.name} ${page.h1}`, text: page.lead }),
    ...toolPageAlternates(app, page.slug).map((a) => `<link rel="alternate" hreflang="${a.hreflang}" href="${a.href}" />`),
    // The agents' docs of the whole app, as on Home (seo-geo §8): they are in English and link every tool's page.
    `<link rel="describedby" type="text/plain" href="${app.url}llms.txt" title="Docs for AI agents (llms.txt)" />`,
    meta("og:type", "website"),
    meta("og:site_name", app.name),
    meta("og:locale", ogLocale(page.lang)),
    ...app.languages.filter((l) => l !== page.lang).map((l) => meta("og:locale:alternate", ogLocale(l))),
    meta("og:title", page.title),
    meta("og:description", page.description),
    meta("og:url", url),
    meta("og:image", toolCardUrl(app, page.slug, page.lang)),
    meta("og:image:alt", imageAlt),
    meta("og:image:width", String(OG_IMAGE.width)),
    meta("og:image:height", String(OG_IMAGE.height)),
    meta("og:image:type", OG_IMAGE.type),
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:image:alt" content="${escapeHtml(imageAlt)}" />`,
    `<script type="application/ld+json">${jsonLdText(toolPageStructuredData(app, page, `${app.url}${picture.light.slice(app.basePath.length)}`))}</script>`,
  ].join("\n    ");
}

/** Returns the breadcrumb: the app's Home in the page's language › this page. */
function breadcrumb(app: AppConfig, page: ToolPage, texts: StaticPageTexts): string {
  const home = `${app.basePath}${languagePath(app, page.lang)}`;
  return `<nav class="page-crumbs" aria-label="${escapeHtml(texts.breadcrumb)}"><ol><li><a href="${home}">${escapeHtml(app.name)}</a></li><li aria-current="page">${escapeHtml(page.h1)}</li></ol></nav>`;
}

/** Returns the language list: the same page in every language, each a real link; the one on show is marked. */
function languageList(app: AppConfig, page: ToolPage, texts: StaticPageTexts): string {
  const links = app.languages.map((lang) => {
    const current = lang === page.lang ? ' aria-current="true"' : "";
    return `<a href="${app.basePath}${toolPagePath(app, page.slug, lang)}" hreflang="${lang}" lang="${lang}"${current}>${escapeHtml(languageChoiceName(app, lang))}</a>`;
  });
  return `<nav class="languages" aria-label="${escapeHtml(texts.language)}">${links.join(" · ")}</nav>`;
}

/** Returns the picture: light or dark by the device's colour scheme, its size set so nothing moves when it loads. */
function pictureHtml(page: ToolPage, picture: ToolPagePicture): string {
  const size = `width="${String(picture.width)}" height="${String(picture.height)}"`;
  const shape = picture.height > picture.width ? " page-picture--phone" : "";
  return `<picture class="page-picture${shape}"><source media="(prefers-color-scheme: dark)" srcset="${picture.dark}" ${size} /><img src="${picture.light}" alt="${escapeHtml(page.pictureAlt)}" ${size} decoding="async" /></picture>`;
}

/** Returns a day (YYYY-MM-DD) as the page's language writes it in full: "8 December 2026", "8 декември 2026 г.". */
function longDate(lang: string, iso: string): string {
  // English the house way, day first ("8 December 2026", as the captions write it): plain "en" gives "December 8, 2026".
  return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang, { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

/**
 * Returns the comparison section: its heading, a real table with a caption and header cells, the footnote and the
 * sources as visible links with the day each was read. `nofollow`: the links back a fact, they recommend nothing.
 * On a phone three columns leave no room for a whole word, so page.css stacks each row (label, then one line per
 * product, named by `data-label`); the roles keep it a table for a screen reader when its boxes are no longer one.
 */
function comparisonHtml(comparison: ToolPageComparison, lang: string, texts: StaticPageTexts): string {
  const [labelColumn = "", ...products] = comparison.columns;
  const head = [labelColumn, ...products].map((column) => `<th scope="col" role="columnheader">${escapeHtml(column)}</th>`).join("");
  const rows = comparison.rows.map(
    (row) => `<tr role="row"><th scope="row" role="rowheader">${escapeHtml(row.label)}</th>${row.cells.map((cell, i) => `<td role="cell" data-label="${escapeHtml(products[i] ?? "")}">${escapeHtml(cell)}</td>`).join("")}</tr>`,
  );
  const sources = comparison.sources.map(
    (s) => `<li><a href="${escapeHtml(s.href)}" rel="nofollow noopener">${escapeHtml(s.label)}</a>, ${escapeHtml(texts.read)} <time datetime="${s.read}">${escapeHtml(longDate(lang, s.read))}</time></li>`,
  );
  return [
    `<h2>${escapeHtml(comparison.heading)}</h2>`,
    `<table class="page-compare" role="table"><caption>${escapeHtml(comparison.caption)}</caption><thead role="rowgroup"><tr role="row">${head}</tr></thead><tbody role="rowgroup">${rows.join("")}</tbody></table>`,
    `<p class="page-footnote">${escapeHtml(comparison.footnote)}</p>`,
    `<h3 class="page-sources-title">${escapeHtml(texts.sources)}</h3>`,
    `<ul class="page-sources">${sources.join("")}</ul>`,
  ].join("\n");
}

/**
 * Returns the facts table. On a phone page.css stacks each fact (its label over its value); the roles keep it a table
 * for a screen reader when its boxes are no longer one, as for the comparison.
 */
function factsHtml({ columns: [labelColumn, valueColumn], items }: ToolPage["facts"]): string {
  const rows = items.map((fact) => `<tr role="row"><th scope="row" role="rowheader">${escapeHtml(fact.label)}</th><td role="cell">${escapeHtml(fact.value)}</td></tr>`);
  const head = `<thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">${escapeHtml(labelColumn)}</th><th scope="col" role="columnheader">${escapeHtml(valueColumn)}</th></tr></thead>`;
  return `<table class="page-facts" role="table">${head}<tbody role="rowgroup">${rows.join("")}</tbody></table>`;
}

/** Returns the links to the other tools' pages in the page's language (app.config `toolPages`, in its order). */
function otherToolsHtml(app: AppConfig, page: ToolPage, texts: StaticPageTexts): string {
  const links = app.toolPages
    .filter((other) => other.slug !== page.slug)
    .map((other) => `<li><a href="${app.basePath}${toolPagePath(app, other.slug, page.lang)}">${escapeHtml(other.label[page.lang])}</a></li>`);
  return `<h2>${escapeHtml(texts.otherTools.replace("{name}", app.name))}</h2>\n<ul class="page-tools">${links.join("")}</ul>`;
}

/**
 * Returns the page's content: H1, lead, the button, the picture, steps, facts, the comparison, questions, the other
 * tools and the date.
 */
function body(app: AppConfig, page: ToolPage, picture: ToolPagePicture, texts: StaticPageTexts): string {
  const open = `${app.basePath}${languagePath(app, page.lang)}${page.route}`;
  return [
    `<h1>${escapeHtml(page.h1)}</h1>`,
    `<p class="page-lead">${escapeHtml(page.lead)}</p>`,
    `<p class="page-actions"><a class="ep-button ep-button--primary" href="${open}">${escapeHtml(page.button)}</a></p>`,
    pictureHtml(page, picture),
    `<h2>${escapeHtml(page.steps.heading)}</h2>`,
    `<ol class="page-steps">${page.steps.items.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>`,
    `<h2>${escapeHtml(page.facts.heading)}</h2>`,
    factsHtml(page.facts),
    ...(page.comparison === undefined ? [] : [comparisonHtml(page.comparison, page.lang, texts)]),
    `<h2>${escapeHtml(page.faq.heading)}</h2>`,
    `<div class="page-faq">${page.faq.items.map((f) => `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join("")}</div>`,
    otherToolsHtml(app, page, texts),
    `<p class="page-updated">${escapeHtml(texts.lastUpdated)} <time datetime="${page.lastUpdated}">${escapeHtml(longDate(page.lang, page.lastUpdated))}</time></p>`,
  ].join("\n");
}

/** Returns a page with the language lists of its steps, facts and questions filled in its own language. */
function withLanguages(page: ToolPage, app: AppConfig): ToolPage {
  const fill = (value: string): string => fillLanguages(value, app, page.lang);
  return {
    ...page,
    steps: { ...page.steps, items: page.steps.items.map(fill) },
    facts: { ...page.facts, items: page.facts.items.map((f) => ({ label: fill(f.label), value: fill(f.value) })) },
    faq: { ...page.faq, items: page.faq.items.map((f) => ({ q: fill(f.q), a: fill(f.a) })) },
  };
}

/**
 * Returns a tool page as a whole HTML document.
 * @param shell - page.html with its APP_* values filled (scripts/generate.ts)
 * @param app - the app
 * @param source - the page in one language as read from its content file; its `{languages}` are filled here, from
 * `app.languages` and `betaLanguages`
 * @param picture - the page's picture as built
 */
export function toolPageHtml(shell: string, app: AppConfig, source: ToolPage, picture: ToolPagePicture): string {
  const page = withLanguages(source, app);
  const texts = STATIC_PAGE_TEXTS[page.lang];
  return staticPageHtml(shell, {
    lang: page.lang,
    policyLang: policyPageLanguage(app, page.lang),
    path: toolPagePath(app, page.slug, page.lang),
    title: page.title,
    description: page.description,
    home: `${app.basePath}${languagePath(app, page.lang)}`,
    appName: app.name,
    texts,
    head: headTags(app, page, picture),
    breadcrumb: breadcrumb(app, page, texts),
    body: body(app, page, picture, texts),
    languages: languageList(app, page, texts),
  });
}

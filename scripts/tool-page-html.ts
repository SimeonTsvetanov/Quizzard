// A tool page in one language as HTML (docs/languages/SPEC.md §2.3): the static page shell (scripts/static-page.ts)
// with the page's head block, breadcrumb, content and language list. Pure: scripts/generate.ts reads the files,
// makes the pictures and writes the result.
import { LANGUAGE_NAMES, textsOf, type AppConfig } from "../app.config.ts";
import { OG_IMAGE, escapeHtml, languagePath, ogImageUrl, ogLocale } from "./seo.ts";
import { staticPageHtml } from "./static-page.ts";
import { STATIC_PAGE_TEXTS, type StaticPageTexts } from "./static-page-texts.ts";
import { jsonLdText, toolPageAlternates, toolPagePath, toolPageStructuredData, toolPageUrl } from "./tool-page-data.ts";
import type { ToolPage } from "./tool-pages.ts";

/** The page's picture as built: paths below the app's address (light and dark) and its size in pixels. */
export interface ToolPagePicture {
  readonly light: string;
  readonly dark: string;
  readonly width: number;
  readonly height: number;
}

/**
 * Returns where the generator writes a page's picture, below `app/public/`: in the first language's page folder,
 * shared by every language (`quiz-maker/stage-light.webp`).
 */
export function toolPagePictureFiles(page: Pick<ToolPage, "slug" | "picture">): { readonly light: string; readonly dark: string } {
  const name = page.picture.slice(page.picture.lastIndexOf("/") + 1);
  return { light: `${page.slug}/${name}-light.webp`, dark: `${page.slug}/${name}-dark.webp` };
}

/** Returns the head tags of a tool page: its versions, Open Graph and JSON-LD. */
function headTags(app: AppConfig, page: ToolPage, picture: ToolPagePicture, texts: StaticPageTexts): string {
  const url = toolPageUrl(app, page.slug, page.lang);
  const imageAlt = texts.ogImageAlt.replace("{name}", app.name).replace("{tagline}", textsOf(app, page.lang).tagline);
  const meta = (property: string, content: string): string => `<meta property="${property}" content="${escapeHtml(content)}" />`;
  return [
    ...toolPageAlternates(app, page.slug).map((a) => `<link rel="alternate" hreflang="${a.hreflang}" href="${a.href}" />`),
    meta("og:type", "website"),
    meta("og:site_name", app.name),
    meta("og:locale", ogLocale(page.lang)),
    ...app.languages.filter((l) => l !== page.lang).map((l) => meta("og:locale:alternate", ogLocale(l))),
    meta("og:title", page.title),
    meta("og:description", page.description),
    meta("og:url", url),
    meta("og:image", ogImageUrl(app)),
    meta("og:image:alt", imageAlt),
    meta("og:image:width", String(OG_IMAGE.width)),
    meta("og:image:height", String(OG_IMAGE.height)),
    meta("og:image:type", OG_IMAGE.type),
    '<meta name="twitter:card" content="summary_large_image" />',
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
    return `<a href="${app.basePath}${toolPagePath(app, page.slug, lang)}" hreflang="${lang}" lang="${lang}"${current}>${escapeHtml(LANGUAGE_NAMES[lang])}</a>`;
  });
  return `<nav class="languages" aria-label="${escapeHtml(texts.language)}">${links.join(" · ")}</nav>`;
}

/** Returns the picture: light or dark by the device's colour scheme, its size set so nothing moves when it loads. */
function pictureHtml(page: ToolPage, picture: ToolPagePicture): string {
  const size = `width="${String(picture.width)}" height="${String(picture.height)}"`;
  const shape = picture.height > picture.width ? " page-picture--phone" : "";
  return `<picture class="page-picture${shape}"><source media="(prefers-color-scheme: dark)" srcset="${picture.dark}" ${size} /><img src="${picture.light}" alt="${escapeHtml(page.pictureAlt)}" ${size} decoding="async" /></picture>`;
}

/** Returns the page's content: H1, lead, the button, the picture, steps, facts, questions and the date. */
function body(app: AppConfig, page: ToolPage, picture: ToolPagePicture, texts: StaticPageTexts): string {
  const open = `${app.basePath}${languagePath(app, page.lang)}${page.route}`;
  const date = new Intl.DateTimeFormat(page.lang, { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${page.lastUpdated}T00:00:00Z`));
  const [labelColumn, valueColumn] = page.facts.columns;
  return [
    `<h1>${escapeHtml(page.h1)}</h1>`,
    `<p class="page-lead">${escapeHtml(page.lead)}</p>`,
    `<p class="page-actions"><a class="ep-button ep-button--primary" href="${open}">${escapeHtml(page.button)}</a></p>`,
    pictureHtml(page, picture),
    `<h2>${escapeHtml(page.steps.heading)}</h2>`,
    `<ol class="page-steps">${page.steps.items.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>`,
    `<h2>${escapeHtml(page.facts.heading)}</h2>`,
    `<table class="page-facts"><thead><tr><th scope="col">${escapeHtml(labelColumn)}</th><th scope="col">${escapeHtml(valueColumn)}</th></tr></thead><tbody>${page.facts.items
      .map((fact) => `<tr><th scope="row">${escapeHtml(fact.label)}</th><td>${escapeHtml(fact.value)}</td></tr>`)
      .join("")}</tbody></table>`,
    `<h2>${escapeHtml(page.faq.heading)}</h2>`,
    `<div class="page-faq">${page.faq.items.map((f) => `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join("")}</div>`,
    `<p class="page-updated">${escapeHtml(texts.lastUpdated)} <time datetime="${page.lastUpdated}">${escapeHtml(date)}</time></p>`,
  ].join("\n");
}

/**
 * Returns a tool page as a whole HTML document.
 * @param shell - page.html with its APP_* values filled (scripts/generate.ts)
 * @param app - the app
 * @param page - the page in one language
 * @param picture - the page's picture as built
 */
export function toolPageHtml(shell: string, app: AppConfig, page: ToolPage, picture: ToolPagePicture): string {
  const texts = STATIC_PAGE_TEXTS[page.lang];
  return staticPageHtml(shell, {
    lang: page.lang,
    policyLang: app.languages[0] ?? "en",
    path: toolPagePath(app, page.slug, page.lang),
    title: page.title,
    description: page.description,
    home: `${app.basePath}${languagePath(app, page.lang)}`,
    appName: app.name,
    texts,
    head: headTags(app, page, picture, texts),
    breadcrumb: breadcrumb(app, page, texts),
    body: body(app, page, picture, texts),
    languages: languageList(app, page, texts),
  });
}

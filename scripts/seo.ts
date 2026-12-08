/**
 * Search and agent files built from app.config.ts (growth → seo-geo). Pure functions: used by
 * scripts/generate.ts (sitemap.xml, robots.txt, llms.txt) and app/vite.config.ts (head, JSON-LD).
 */
import { pageTitle, textsOf, type AppConfig, type AppLang } from "../app.config.ts";

/** The og-image that generate.ts renders (seo-geo §3: 1200×630 PNG, absolute URL in the head). */
export const OG_IMAGE = { file: "og-image.png", width: 1200, height: 630, type: "image/png" } as const;

/** Policy pages that get a standalone URL (and a sitemap entry), keyed by content/legal/<slug>.md. */
export const POLICY_PAGES = ["terms", "privacy", "ai-notice", "legal-notice", "support"] as const;

/**
 * Optional search settings (`app.config.seo`). Read structurally, so a config written before the
 * field joined AppConfig still type-checks.
 */
export interface SeoSettings {
  readonly seo?: { readonly googleVerification?: string; readonly indexNowKey?: string };
}

/** The IndexNow key format (indexnow.org): 8–128 characters of a–z, A–Z, 0–9 and dash. */
const INDEXNOW_KEY = /^[A-Za-z0-9-]{8,128}$/;

/**
 * Returns the app's IndexNow key, or undefined when none is set.
 * @throws {@link Error} `INDEXNOW_KEY` when the configured key is not in the protocol's format
 */
export function indexNowKey(app: AppConfig & SeoSettings): string | undefined {
  const key = app.seo?.indexNowKey;
  if (key === undefined) return undefined;
  if (!INDEXNOW_KEY.test(key)) throw new Error("INDEXNOW_KEY: app.config.seo.indexNowKey must be 8–128 characters of a–z, A–Z, 0–9 and dash.");
  return key;
}

/**
 * Every page of the site as a path below the app's URL: the app in each language, the policy pages and
 * the tools page. The sitemap and the IndexNow call list the same pages.
 * @param app - the app; its languages name the language folders
 */
export function sitePaths(app: AppConfig): string[] {
  return [...app.languages.map((lang) => languagePath(app, lang)), ...POLICY_PAGES.map((slug) => `${slug}/`), "tools/"];
}

/**
 * Returns the IndexNow request for the app's pages (indexnow.org: POST /indexnow), or undefined when
 * the app has no key. The key file is `<key>.txt` at the root of the host, so it covers every URL of it;
 * URLs of another host are left out (the protocol refuses them).
 * @param app - the app; its URL names the host
 * @param urls - the pages that changed, absolute
 */
export function indexNowRequest(app: AppConfig & SeoSettings, urls: readonly string[]): { readonly host: string; readonly key: string; readonly keyLocation: string; readonly urlList: readonly string[] } | undefined {
  const key = indexNowKey(app);
  if (key === undefined) return undefined;
  const { host, origin } = new URL(app.url);
  return { host, key, keyLocation: `${origin}/${key}.txt`, urlList: urls.filter((url) => URL.canParse(url) && new URL(url).host === host) };
}

/** One version of a page for `hreflang`: a language code or `x-default`, and the version's absolute URL. */
export interface Alternate {
  readonly hreflang: string;
  readonly href: string;
}

/**
 * One sitemap entry; `lastmod` is omitted when the page's real last change is unknown (seo-geo §6).
 * `alternates` lists every language version of the page, itself included (Google: localized versions).
 */
export interface SitemapPage {
  readonly path: string;
  readonly lastmod?: string;
  readonly alternates?: readonly Alternate[];
}

/** `og:locale` of each UI language. */
const OG_LOCALES: Readonly<Record<AppLang, string>> = { en: "en_US", bg: "bg_BG" };

/**
 * Returns the folder of a language below the app's address: `""` for the first language (it lives at
 * the address itself), `"bg/"` for another (docs/languages/SPEC.md §2).
 */
export function languagePath(app: AppConfig, lang: AppLang): string {
  return lang === app.languages[0] ? "" : `${lang}/`;
}

/** Returns the absolute URL of the app in one language. */
export function languageUrl(app: AppConfig, lang: AppLang): string {
  return `${app.url}${languagePath(app, lang)}`;
}

/**
 * Returns the `hreflang` set of the app's page: every language and `x-default` (the first language's
 * address). Every version carries the same set, itself included; an app in one language has none.
 */
export function alternates(app: AppConfig): readonly Alternate[] {
  if (app.languages.length < 2) return [];
  return [...app.languages.map((lang): Alternate => ({ hreflang: lang, href: languageUrl(app, lang) })), { hreflang: "x-default", href: app.url }];
}

/** Returns the `<link rel="alternate" hreflang>` tags of {@link alternates}, one per line (indented for the head). */
export function alternateLinks(app: AppConfig): string {
  return alternates(app).map((a) => `<link rel="alternate" hreflang="${a.hreflang}" href="${a.href}" />`).join("\n    ");
}

/** Returns the `og:locale` of a language. */
export function ogLocale(lang: AppLang): string {
  return OG_LOCALES[lang];
}

/** Returns the `og:locale:alternate` tags of a page in `lang`: the other languages' locales. */
export function ogLocaleAlternates(app: AppConfig, lang: AppLang): string {
  return app.languages.filter((l) => l !== lang).map((l) => `<meta property="og:locale:alternate" content="${ogLocale(l)}" />`).join("\n    ");
}

/** The tab title's length budget (growth → seo-geo §3: Google truncates by width; our style budget is 60). */
const MAX_TITLE = 60;

/**
 * Checks Home's tab title in every language: it starts with the name and fits {@link MAX_TITLE} characters.
 * @throws {@link Error} `PAGE_TITLE` naming the language and its length
 */
export function checkPageTitles(app: AppConfig): void {
  for (const lang of app.languages) {
    const title = pageTitle(app, lang);
    if (!title.startsWith(`${app.name} — `)) throw new Error(`PAGE_TITLE: the ${lang} title "${title}" must start with "${app.name} — ".`);
    if (title.length > MAX_TITLE) throw new Error(`PAGE_TITLE: the ${lang} title "${title}" has ${String(title.length)} characters, at most ${String(MAX_TITLE)} (app.config titleTail).`);
  }
}

const ISO_DATE = /\d{4}-\d{2}-\d{2}/;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Returns text safe for HTML text and double-quoted attributes. */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Returns the absolute og-image URL. */
export function ogImageUrl(app: AppConfig): string {
  return `${app.url}${OG_IMAGE.file}`;
}

/** Returns the alt text of the og-image — it shows the logo, the name and the tagline. */
export function ogImageAlt(app: AppConfig): string {
  return `${app.name} logo with the tagline: ${app.tagline}`;
}

/** Returns the `google-site-verification` meta tag, or "" when no token is configured. */
export function siteVerificationTag(app: AppConfig & SeoSettings): string {
  const token = app.seo?.googleVerification?.trim();
  return token ? `<meta name="google-site-verification" content="${escapeHtml(token)}" />` : "";
}

/**
 * Returns the JSON-LD items of the app's page in one language: WebApplication (entity data, never
 * ratings) and FAQPage (kept as data only; its text equals the visible FAQ) — seo-geo §5. The first
 * language's page, the site's home, also carries WebSite: the site name in results is read only there.
 * @param app - the app
 * @param lang - the page's language; its texts and its address go into the data
 */
export function structuredData(app: AppConfig, lang: AppLang = app.languages[0] ?? "en"): readonly object[] {
  const text = textsOf(app, lang);
  const url = languageUrl(app, lang);
  const author = { "@type": "Person", name: app.author.name, sameAs: [app.author.github, app.author.linkedin].filter(Boolean) };
  const features = text.help.features.map((f) => f.name);
  const webApplication = {
    "@context": "https://schema.org", "@type": "WebApplication", name: app.name, url,
    description: text.description, image: ogImageUrl(app), applicationCategory: "UtilitiesApplication",
    operatingSystem: "Any — runs in the browser", browserRequirements: "Requires JavaScript and a current browser (Chrome, Edge, Firefox or Safari).",
    offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" }, isAccessibleForFree: true, inLanguage: lang,
    softwareVersion: app.version, author, sameAs: [app.repo],
    ...(features.length ? { featureList: features } : {}),
  };
  const faqPage = {
    "@context": "https://schema.org", "@type": "FAQPage", inLanguage: lang,
    mainEntity: text.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
  // A site name needs its own host: an app below a shared host's path leaves it to the host's root page.
  const webSite = lang === app.languages[0] && app.basePath === "/"
    ? [{ "@context": "https://schema.org", "@type": "WebSite", name: app.name, url: app.url, inLanguage: [...app.languages] }]
    : [];
  return [webApplication, faqPage, ...webSite];
}

/** Returns the date (YYYY-MM-DD) of the newest dated release in a Keep-a-Changelog file, if any. */
export function latestReleaseDate(changelog: string): string | undefined {
  for (const heading of changelog.match(/^## .*$/gm) ?? []) {
    if (/unreleased/i.test(heading)) continue;
    const date = ISO_DATE.exec(heading)?.[0];
    if (date) return date;
  }
  return undefined;
}

/** Returns the "Last updated: YYYY-MM-DD" date of a policy source, if it carries a real date. */
export function lastUpdatedDate(markdown: string): string | undefined {
  const visible = markdown.replace(/<!--[\s\S]*?-->/g, ""); // dates in comments are not on the page
  const value = /Last updated:\**\s*\**\s*([^\n*]+)/i.exec(visible)?.[1]?.trim() ?? "";
  const iso = ISO_DATE.exec(value)?.[0];
  if (iso) return iso;
  // House date style (user-docs §5): "6 November 2026".
  const words = /^(\d{1,2}) ([A-Z][a-z]+) (\d{4})/.exec(value);
  const month = words ? MONTHS.indexOf(words[2] ?? "") + 1 : 0;
  if (!words || month === 0) return undefined;
  return `${words[3] ?? ""}-${String(month).padStart(2, "0")}-${(words[1] ?? "").padStart(2, "0")}`;
}

/**
 * Returns sitemap.xml for absolute canonical URLs under `appUrl` (no priority/changefreq). A page with
 * language versions lists them all, itself included, as `xhtml:link` (Google: localized versions).
 */
export function sitemapXml(appUrl: string, pages: readonly SitemapPage[]): string {
  const hasAlternates = pages.some((p) => p.alternates?.length);
  const urls = pages.map((p) => {
    const links = (p.alternates ?? []).map((a) => `<xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${a.href}"/>`).join("");
    return `  <url><loc>${appUrl}${p.path}</loc>${p.lastmod ? `<lastmod>${p.lastmod}</lastmod>` : ""}${links}</url>`;
  });
  const namespaces = `xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${hasAlternates ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"' : ""}`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset ${namespaces}>\n${urls.join("\n")}\n</urlset>\n`;
}

/**
 * Returns the app's robots.txt from the host-root template. The template's leading comment block is
 * maintainer notes (where the file lives, what to re-check) and never ships; a leftover template
 * instruction ("Replace …") is dropped and the Sitemap line names this app's sitemap.
 *
 * @remarks robots.txt only counts at the host root (seo-geo §6). An app on its own domain
 * (`basePath` "/") serves the live file; an app below a shared host's path ships a copy that crawlers
 * ignore, and its header says so.
 */
export function perAppRobotsTxt(template: string, app: AppConfig): string {
  const header = app.basePath === "/"
    ? [`# ${app.url}robots.txt — everyone is allowed, AI search and AI training included.`, ""]
    : [
      `# ${app.url}robots.txt — documentation only: crawlers ignore robots.txt below the host root.`,
      `# The live policy is the host's ${new URL("/robots.txt", app.url).href}.`,
      "",
    ];
  const lines = template.replace(/\r\n/g, "\n").split("\n");
  const firstRule = lines.findIndex((line) => line.trim() !== "" && !line.startsWith("#"));
  const body = lines
    .slice(firstRule === -1 ? lines.length : firstRule)
    .filter((line) => !(line.startsWith("#") && /\breplace\b|<app-id>/i.test(line)))
    .map((line) => (line.startsWith("Sitemap:") ? `Sitemap: ${app.url}sitemap.xml` : line));
  return [...header, ...body].join("\n");
}

/** Returns the privacy facts shared by llms.txt and llms-full.txt (one fact, one place). */
export function privacySummary(app: AppConfig): string {
  // "files" only for apps that take files (limits.maxFileMB set); otherwise what people type or paste.
  const what = app.limits.maxFileMB ? "files never leave the device" : "what you type or paste is processed on the device and never uploaded";
  return `In the browser, ${what}. No accounts, cookies, tracking or analytics.`;
}

/**
 * Returns the machine reference of the links people and agents can write (URL parameters and app
 * shortcuts) as Markdown, for llms-full.txt. Quizmage has no embed, HTTP API or MCP (SPEC §4).
 */
export function linkReference(app: AppConfig, level = "##"): string[] {
  const params = app.modes.urlParams;
  const out: string[] = [`${level} URL parameters`];
  if (params.length) out.push(...params.map((u) => `- \`${u.name}\` = ${u.values} (default ${u.default}): ${u.meaning}`));
  else out.push("- none");
  const example = params.filter((u) => /^[^\s]+$/.test(u.default)); // only literal defaults make a real link
  if (example.length) out.push(`- Example: ${app.url}?${example.map((u) => `${u.name}=${encodeURIComponent(u.default)}`).join("&")}`);
  if (app.shortcuts?.length) out.push("", "App shortcuts (long-press the installed app icon):", ...app.shortcuts.map((sc) => `- ${sc.name}: ${new URL(sc.url, app.url).href}`));
  return out;
}

/** Returns llms-full.txt — the complete reference for agents (APP-STANDARD §10, seo-geo §8). */
export function llmsFullTxt(app: AppConfig): string {
  const limits = [
    app.limits.maxFileMB ? `- Max file size: ${String(app.limits.maxFileMB)} MB` : "",
    app.limits.maxItems ? `- Max items: ${String(app.limits.maxItems)}` : "",
  ].filter(Boolean);
  return [
    `# ${app.name} — full reference`, "", `> ${app.tagline}`, "", app.description, "", `Version: ${app.version}`, "",
    "## Usage modes",
    `- Browser: ${app.url} (installable PWA, works offline after first visit)`,
    "",
    ...linkReference(app), "",
    ...(limits.length ? ["## Limits", ...limits, ""] : []),
    ...(app.languages.length > 1 ? ["## Languages", ...app.languages.map((lang) => `- ${lang}: ${languageUrl(app, lang)}${lang === app.languages[0] ? " (the default)" : ""}`), ""] : []),
    "## How to use (steps)", ...app.help.steps.map((t, i) => `${String(i + 1)}. ${t}`), "",
    ...(app.help.features.length ? ["## Tools and features", ...app.help.features.map((f) => `- ${f.name}${toolLink(app, f) ? ` (${toolLink(app, f) ?? ""})` : ""}: ${f.text}`), ""] : []),
    "## FAQ", ...app.faq.flatMap((f) => [`### ${f.q}`, f.a]), "",
    "## Privacy", `- ${privacySummary(app)}`, "",
    "## About", `- Licence: MIT · Source: ${app.repo} · Author: ${app.author.name} · Support: ${app.support.buyMeACoffee}`, "",
  ].join("\n");
}

/** Returns the limits sentence for agent docs, or "" when the app sets none. */
function limitsSentence(app: AppConfig): string {
  const parts = [
    app.limits.maxFileMB ? `files up to ${String(app.limits.maxFileMB)} MB` : "",
    app.limits.maxItems ? `up to ${String(app.limits.maxItems)} items` : "",
  ].filter(Boolean);
  return parts.length ? `Limits: ${parts.join(", ")}.` : "";
}

/** Returns the deep link of a tool (`route` "#/teams" → "<app url>#/teams"), or undefined for a feature without a route. */
function toolLink(app: AppConfig, feature: AppConfig["help"]["features"][number]): string | undefined {
  return feature.route ? `${app.url}${feature.route}` : undefined;
}

/** Returns the "## Use it" link list: every way to use the app, as `- [name](url): note`. */
function useItLinks(app: AppConfig): string[] {
  const tools = app.help.features.flatMap((f) => {
    const url = toolLink(app, f);
    return url ? [`- [${f.name}](${url}): opens the ${f.name} tool directly`] : [];
  });
  return [
    `- [Open ${app.name}](${app.url}): the app in the browser; installable, works offline after the first visit`,
    ...tools,
    `- [Source code](${app.repo}): MIT licence`,
  ];
}

/** Returns the "Tools: …" paragraph of llms.txt — one sentence per tool, "" when the app lists none. */
function toolsParagraph(app: AppConfig): string {
  return app.help.features.length ? `Tools: ${app.help.features.map((f) => `${f.name} — ${f.text}`).join(" ")}` : "";
}

/**
 * Returns llms.txt in the llmstxt.org format (seo-geo §8): H1 → `>` summary → plain paragraphs
 * (what it does, limits, privacy, FAQ answers) → link-only `## Use it` → `## Optional`.
 * Tables and parameter lists belong in llms-full.txt.
 */
export function llmsTxt(app: AppConfig): string {
  return [
    `# ${app.name}`, "", `> ${app.description}`, "",
    ...[toolsParagraph(app), `How to use it: ${app.help.steps.join(" ")}`].filter(Boolean).flatMap((p) => [p, ""]),
    ...[limitsSentence(app), `Privacy: ${privacySummary(app)}`].filter(Boolean).flatMap((p) => [p, ""]),
    ...app.faq.flatMap((f) => [`${f.q} ${f.a}`, ""]),
    "## Use it", ...useItLinks(app), "",
    "## Optional",
    `- [Full reference](${app.url}llms-full.txt): usage, URL parameters, limits and features`,
    `- [Make a quiz for a person](${app.url}ai.md): what to ask them and the JSON format Quizzes takes ("Make a quiz with AI")`,
    `- [Privacy](${app.url}privacy/): what is processed and stored`,
    `- [Terms](${app.url}terms/): conditions of use`,
    "",
  ].join("\n");
}

/**
 * The agent files built from app.config.ts (growth → seo-geo §8): llms.txt and llms-full.txt. Pure functions, used by
 * scripts/generate.ts. Each tool links its own page (docs/languages/PLAN.md P-06); llms.txt names English pages, and the
 * other languages' addresses and pages only in its "## Languages" list.
 */
import { formerNamesOf, type AppConfig, type AppLang } from "../app.config.ts";
import { languageNames } from "./languages-phrase.ts";
import { longDate } from "./long-date.ts";
import { languageUrl, toolPageUrl } from "./seo.ts";

/** One tool of the app's Help (`help.features`). */
type Feature = AppConfig["help"]["features"][number];

/** Returns the privacy facts shared by llms.txt and llms-full.txt (one fact, one place). */
export function privacySummary(app: AppConfig): string {
  // "files" only for apps that take files (limits.maxFileMB set); otherwise what people type or paste.
  const what = app.limits.maxFileMB ? "files never leave the device" : "what you type or paste is processed on the device and never uploaded";
  const online = app.online ? " unless a person plays a quiz online or shares it" : "";
  return `In the browser, ${what}${online}. No accounts, no cookies, no tracking of people${app.analytics.visits === "" ? "" : "; page openings are counted without knowing whose they are"}.`;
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

/** Returns the author with their own site: "Simeon Tsvetanov (https://…/)". */
function authorWithSite(app: AppConfig): string {
  return app.author.url === undefined ? app.author.name : `${app.author.name} (${app.author.url})`;
}

/**
 * Returns the sentence on the app's former names and addresses (assistants still knew the old ones: audit 2026-12-14),
 * or "" for an app never renamed: "Quizmage was called Quizzard until 7 December 2026; its old address
 * https://…/Quizzard/ leads to https://quizmage.com/."
 */
function formerNamesSentence(app: AppConfig): string {
  if (app.formerNames.length === 0) return "";
  const until = app.renamedOn === undefined ? "" : ` until ${longDate("en", app.renamedOn)}`;
  const urls = app.formerUrls ?? [];
  const where = urls.length > 0 ? `; its old address ${urls.join(", ")} leads to ${app.url}` : "";
  return `${app.name} was called ${formerNamesOf(app, "en")}${until}${where}.`;
}

/** Returns the deep link of a tool (`route` "#/teams" → "<app url>#/teams"), or undefined for a feature without a route. */
function toolLink(app: AppConfig, feature: Feature): string | undefined {
  return feature.route ? `${app.url}${feature.route}` : undefined;
}

/** Returns the tool's own page (app.config `toolPages`, found by its route) in `lang`, or undefined for a tool without one. */
function toolPage(app: AppConfig, feature: Feature, lang: AppLang): { readonly label: string; readonly url: string } | undefined {
  const page = app.toolPages.find((p) => p.route === feature.route);
  return page === undefined ? undefined : { label: page.label[lang], url: toolPageUrl(app, page.slug, lang) };
}

/** Returns the "## Languages" lines of llms-full.txt: each language's address and, after the first, its tool pages. */
function languageLines(app: AppConfig): string[] {
  const [first] = app.languages;
  return app.languages.map((lang) => {
    if (lang === first) return `- ${lang}: ${languageUrl(app, lang)} (the default)`;
    const pages = app.toolPages.map((p) => toolPageUrl(app, p.slug, lang));
    return `- ${lang}: ${languageUrl(app, lang)}${pages.length ? `; tool pages: ${pages.join(", ")}` : ""}`;
  });
}

/** Returns a tool's line of llms-full.txt: `- name (deep link; page: its page): what it does`. */
function featureLine(app: AppConfig, feature: Feature): string {
  const first = app.languages[0] ?? "en";
  const links = [toolLink(app, feature), toolPage(app, feature, first)?.url].filter(Boolean);
  const where = links.length ? ` (${links.join("; page: ")})` : "";
  return `- ${feature.name}${where}: ${feature.text}`;
}

/** Returns llms-full.txt — the complete reference for agents (APP-STANDARD §10, seo-geo §8). */
export function llmsFullTxt(app: AppConfig): string {
  const limits = [
    app.limits.maxFileMB ? `- Max file size: ${String(app.limits.maxFileMB)} MB` : "",
    app.limits.maxItems ? `- Max items: ${String(app.limits.maxItems)}` : "",
  ].filter(Boolean);
  return [
    `# ${app.name} — full reference`, "", `> ${app.about}`, "", `${app.tagline}. ${app.description}`, "", `Version: ${app.version}`, "",
    "## Usage modes",
    `- Browser: ${app.url} (installable PWA, works offline after first visit)`,
    "",
    ...linkReference(app), "",
    ...(limits.length ? ["## Limits", ...limits, ""] : []),
    ...(app.languages.length > 1 ? ["## Languages", ...languageLines(app), ""] : []),
    "## How to use (steps)", ...app.help.steps.map((t, i) => `${String(i + 1)}. ${t}`), "",
    ...(app.help.features.length ? ["## Tools and features", ...app.help.features.map((f) => featureLine(app, f)), ""] : []),
    "## FAQ", ...app.faq.flatMap((f) => [`### ${f.q}`, f.a]), "",
    "## Privacy", `- ${privacySummary(app)}`, "",
    "## About",
    `- Author: ${authorWithSite(app)}`,
    ...[formerNamesSentence(app)].filter(Boolean).map((sentence) => `- ${sentence}`),
    `- Licence: MIT · Source: ${app.repo} · Support: ${app.support.buyMeACoffee}`, "",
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

/**
 * Returns the "## Use it" link list: every way to use the app, as `- [name](url): note`. A tool's link stays its
 * deep link into the app; its note links the tool's own English page.
 */
function useItLinks(app: AppConfig): string[] {
  const first = app.languages[0] ?? "en";
  const tools = app.help.features.flatMap((f) => {
    const url = toolLink(app, f);
    if (url === undefined) return [];
    const page = toolPage(app, f, first);
    return [`- [${f.name}](${url}): opens the ${f.name} tool directly${page ? `; about it: [${page.label}](${page.url})` : ""}`];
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
 * Returns the "## Languages" link list of llms.txt: each language on show by its English name (beta marked, as the
 * FAQ's language list), its Home and, after the first, its tool pages. Empty for an app in one language.
 */
function languageLinks(app: AppConfig): string[] {
  const [first] = app.languages;
  const links = languageNames(app, "en").map(({ lang, name }) => {
    if (lang === first) return `- [${name}](${languageUrl(app, lang)}): the default; its tool pages are under "Use it"`;
    const pages = app.toolPages.map((p) => `[${p.label[lang]}](${toolPageUrl(app, p.slug, lang)})`);
    return `- [${name}](${languageUrl(app, lang)}): the app in this language${pages.length ? `; tool pages: ${pages.join(", ")}` : ""}`;
  });
  return links.length > 1 ? ["## Languages", ...links, ""] : [];
}

/**
 * Returns llms.txt in the llmstxt.org format (seo-geo §8): H1 → `>` summary (app.config `about`: the app, its former
 * name and its author) → plain paragraphs (what it does, limits, privacy, FAQ answers, about the author) → link-only
 * `## Use it` → `## Languages` → `## Optional`.
 * Tables and parameter lists belong in llms-full.txt.
 */
export function llmsTxt(app: AppConfig): string {
  return [
    `# ${app.name}`, "", `> ${app.about}`, "",
    ...[app.description, toolsParagraph(app), `How to use it: ${app.help.steps.join(" ")}`].filter(Boolean).flatMap((p) => [p, ""]),
    ...[limitsSentence(app), `Privacy: ${privacySummary(app)}`].filter(Boolean).flatMap((p) => [p, ""]),
    ...app.faq.flatMap((f) => [`${f.q} ${f.a}`, ""]),
    `About: made by ${authorWithSite(app)}. ${formerNamesSentence(app)}`.trim(), "",
    "## Use it", ...useItLinks(app), "",
    ...languageLinks(app),
    "## Optional",
    `- [Full reference](${app.url}llms-full.txt): usage, URL parameters, limits and features`,
    `- [Make a quiz for a person](${app.url}ai.md): what to ask them and the JSON format Quizzes takes ("Make a quiz with AI")`,
    `- [Privacy](${app.url}privacy/): what is processed and stored`,
    `- [Terms](${app.url}terms/): conditions of use`,
    "",
  ].join("\n");
}

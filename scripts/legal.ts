/**
 * The policy pages' text (app-shell → legal-pages §1): content/legal/<slug>.md with the one-word
 * fills below taken from app.config.ts, rendered to HTML for the standalone pages that
 * scripts/generate.ts writes. A page may never ship a `{…}` placeholder or template instruction
 * ("Last updated: {date}" once went live), so rendering fails while one is left. Each source starts with a
 * front matter holding the page's meta description; its first line names the page, which becomes the one H1.
 */
import { marked } from "marked";
import type { AppConfig } from "../app.config.ts";
import type { POLICY_PAGES } from "./seo.ts";

/** Page title of each policy page: `<title>` and the H1 (the source's first line names the page the same way). */
export const POLICY_TITLES: Readonly<Record<(typeof POLICY_PAGES)[number], string>> = {
  terms: "Terms & Conditions", privacy: "Privacy", "ai-notice": "AI notice", "legal-notice": "Legal notice", support: "Support",
};

/** The meta description's budget (growth → seo-geo §3: 155 characters, like the tool pages'). */
const MAX_DESCRIPTION = 155;
/** The front matter: one `description:` line between two `---` lines at the very top. */
const FRONT_MATTER = /^---\ndescription: *(.*)\n---\n/;
/** The end of a sentence inside a text: `.`, `!` or `?` and a space before a capital letter. */
const SENTENCE_BREAK = /[.!?]\s+\p{Lu}/u;

/** A placeholder: braces around text on one line, e.g. `{date}`, `{N}`, `{If API:}`. */
const PLACEHOLDER = /\{[^{}\n]+\}/g;
const COMMENT = /<!--[\s\S]*?-->/g;

/**
 * Returns the fills of the policy texts: placeholder → value from `app`.
 * @remarks An email becomes data attributes that the page's year.js joins, never plain text in
 * the HTML (anti-scraping; shell.spec.ts checks the support page).
 */
export function legalFills(app: AppConfig): Readonly<Record<string, string>> {
  const link = (address: string): string => {
    const [user = "", domain = ""] = address.split("@");
    return `<a data-email-user="${user}" data-email-domain="${domain}">email (needs JavaScript)</a>`;
  };
  return {
    "{App}": app.name, "{app url}": app.url, "{repo}": app.repo, "{base}": app.basePath, "{country}": app.author.country,
    "{linkedin}": app.author.linkedin ?? "https://www.linkedin.com/",
    "{email}": link(app.contact.email),
    // Each page answers from its own address; an app without one uses the general contact.
    "{support email}": link(app.contact.support ?? app.contact.email),
    "{privacy email}": link(app.contact.privacy ?? app.contact.email),
  };
}

/** Returns `markdown` without its template comments and with every known fill applied. */
export function fillLegal(markdown: string, fills: Readonly<Record<string, string>>): string {
  let text = markdown.replace(COMMENT, "");
  for (const [placeholder, value] of Object.entries(fills)) text = text.replaceAll(placeholder, value);
  return text;
}

/** Returns every `{…}` placeholder left in `text`, in order (template comments are not text). */
export function placeholdersIn(text: string): string[] {
  return text.replace(COMMENT, "").match(PLACEHOLDER) ?? [];
}

/** Returns the source's Markdown without its front matter. */
function withoutFrontMatter(markdown: string): string {
  return markdown.replace(/\r\n/g, "\n").replace(FRONT_MATTER, "");
}

/**
 * Returns a policy page's meta description from its source's front matter, its fills applied.
 * @param name - the source's name, for the error message
 * @throws {@link Error} `LEGAL_DESCRIPTION` without the front matter, or when the description is empty, over
 * {@link MAX_DESCRIPTION} characters, more than one sentence, or still holds a placeholder
 */
export function policyDescription(name: string, markdown: string, fills: Readonly<Record<string, string>>): string {
  const fail = (what: string): never => { throw new Error(`LEGAL_DESCRIPTION: ${name} ${what}`); };
  const raw = FRONT_MATTER.exec(markdown.replace(/\r\n/g, "\n"))?.[1]?.trim() ?? fail('starts with "---", one "description: …" line and "---".');
  const description = fillLegal(raw, fills);
  if (placeholdersIn(description).length > 0) fail(`has ${placeholdersIn(description).join(" ")} in its description.`);
  if (!/^\S.*[.!?]$/.test(description)) fail("needs a description: one sentence that ends with a full stop.");
  if (description.length > MAX_DESCRIPTION) fail(`has a description of ${String(description.length)} characters, at most ${String(MAX_DESCRIPTION)}.`);
  if (SENTENCE_BREAK.test(description)) fail("has a description of more than one sentence.");
  return description;
}

/**
 * Returns the body with its first line, "**Title** — Last updated: …", made the page's one H1 and the date line
 * under it (the template's format stays in the source, so the forge's legal checks still read it).
 * @param name - the source's name, for the error message
 * @param title - the page's title (`POLICY_TITLES`)
 * @param html - the body from {@link policyBodyHtml}
 * @throws {@link Error} `LEGAL_HEADING` when the body does not start with the title in bold, or has an H1 of its own
 */
export function policyHeading(name: string, title: string, html: string): string {
  const opening = `<p><strong>${title.replace(/&/g, "&amp;")}</strong> — `;
  if (!html.startsWith(opening)) throw new Error(`LEGAL_HEADING: ${name} must start with "**${title}** — Last updated: …".`);
  if (/<h1[\s>]/.test(html)) throw new Error(`LEGAL_HEADING: ${name} has a "# " heading; the page's one H1 is its title.`);
  return `<h1>${title.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</h1>\n<p>${html.slice(opening.length)}`;
}

/**
 * Returns the HTML body of one policy page.
 * @param name - the source's name, for the error message
 * @throws {@link Error} `LEGAL_PLACEHOLDER` when a placeholder is still in the filled text
 */
export function policyBodyHtml(name: string, markdown: string, fills: Readonly<Record<string, string>>): string {
  const filled = fillLegal(withoutFrontMatter(markdown), fills);
  const left = placeholdersIn(filled);
  if (left.length > 0) throw new Error(`LEGAL_PLACEHOLDER: ${name} still has ${left.join(" ")} — fill it in content/legal or add the fill to scripts/legal.ts.`);
  // because marked.parse returns a Promise only with `async: true`, which is not set here
  return marked.parse(filled, { async: false });
}

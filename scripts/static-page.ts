// The one static page shell (scripts/page-assets/page.html) filled for one page: the policy pages, the tools page
// and the tool pages of every language (scripts/generate.ts). Pure: the shell comes in with its APP_* values
// already filled, the page's own values go into the PAGE_* and TEXT_* places in a single pass.
import type { AppLang } from "../app.config.ts";
import { escapeHtml } from "./seo.ts";
import type { StaticPageTexts } from "./static-page-texts.ts";

/** What one static page puts into the shell. HTML fields are inserted as they are; text fields are escaped. */
export interface StaticPage {
  /** The page's language (`<html lang>`). */
  readonly lang: AppLang;
  /**
   * The language the policy pages open in for this page (app.config `policyPageLanguage`): on a page in another
   * language their links get `hreflang` and a line before them says so.
   */
  readonly policyLang: AppLang;
  /** The page's path below the app's URL, e.g. `bg/quiz-maker/` (canonical). */
  readonly path: string;
  /** The whole `<title>` text. */
  readonly title: string;
  readonly description: string;
  /** Root-absolute path of the app's Home in the page's language (brand and footer link). */
  readonly home: string;
  /** The app's name, for the footer's link to Home. */
  readonly appName: string;
  readonly texts: StaticPageTexts;
  /** HTML: the page's main content. */
  readonly body: string;
  /** HTML: tags added to the head (alternates, Open Graph, JSON-LD); the policy and tools pages carry Open Graph only. */
  readonly head?: string;
  /** HTML: above the content card. */
  readonly breadcrumb?: string;
  /** HTML: the language list of the footer. */
  readonly languages?: string;
}

/** A place in the shell: `PAGE_*` or `TEXT_*`. */
const PLACE = /\b(?:PAGE|TEXT)_[A-Z_]+\b/g;
/** A line that holds only an optional HTML place, dropped whole when the page has nothing for it. */
const OPTIONAL_LINE = /^ *(PAGE_HEAD|PAGE_BREADCRUMB|PAGE_POLICY_NOTE|PAGE_LANGUAGES)\n/gm;

/** Returns the value of every place of the shell for `page`. */
function placeValues(page: StaticPage): Readonly<Record<string, string>> {
  const t = page.texts;
  const isPolicyElsewhere = page.lang !== page.policyLang;
  return {
    PAGE_LANG: page.lang,
    PAGE_PATH: page.path,
    PAGE_TITLE: escapeHtml(page.title),
    PAGE_DESCRIPTION: escapeHtml(page.description),
    PAGE_HOME: page.home,
    PAGE_BODY: page.body,
    PAGE_HEAD: page.head ?? "",
    PAGE_BREADCRUMB: page.breadcrumb ?? "",
    PAGE_LANGUAGES: page.languages ?? "",
    PAGE_POLICY_HREFLANG: isPolicyElsewhere ? ` hreflang="${page.policyLang}"` : "",
    // Before the links, as on Home (app/src/i18n/static.ts): a screen reader reads it before one is followed.
    PAGE_POLICY_NOTE: isPolicyElsewhere ? `<p class="page-policy-note">${escapeHtml(t.policyNote)}</p>` : "",
    TEXT_POLICIES: escapeHtml(t.policies),
    TEXT_TERMS: escapeHtml(t.terms),
    TEXT_PRIVACY: escapeHtml(t.privacy),
    TEXT_AI_NOTICE: escapeHtml(t.aiNotice),
    TEXT_LEGAL_NOTICE: escapeHtml(t.legalNotice),
    TEXT_CONTACT: escapeHtml(t.contact),
    TEXT_SUPPORT_ME: escapeHtml(t.supportMe),
    TEXT_BACK: escapeHtml(t.back.replace("{name}", page.appName)),
  };
}

/**
 * Returns the shell filled for one page.
 * @param shell - page.html with its APP_* values filled and its template comments removed
 * @param page - the page's values
 * @throws {@link Error} `STATIC_PAGE_PLACE` when the shell has a place this function does not know
 */
export function staticPageHtml(shell: string, page: StaticPage): string {
  const values = placeValues(page);
  const kept = shell.replace(OPTIONAL_LINE, (line, place: string) => (values[place] ? line : ""));
  // One pass, a function as the replacement: inserted text is never searched again and "$" in it stays as it is.
  return kept.replace(PLACE, (place) => {
    const value = values[place];
    if (value === undefined) throw new Error(`STATIC_PAGE_PLACE: page.html has ${place}, which scripts/static-page.ts does not fill.`);
    return value;
  });
}

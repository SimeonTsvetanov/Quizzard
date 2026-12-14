/**
 * Puts one language into the page's static markup: `data-i18n="key"` (text), `data-i18n-aria-label="key"`
 * and the app.config texts (`data-text`). The browser runs it when the language is picked or changed
 * (i18n/index.ts); the build runs it once per language to write that language's own page
 * (build/language-pages.ts), so a crawler and a browser without JavaScript read the same words.
 * DOM only through its arguments: no `document`, no storage.
 */
import type { AppLang, FirstLoadText, LongText, ToolPageLink } from "../config.ts";

/** What {@link translateStatic} writes. */
export interface StaticLanguage {
  /** The language's code, for `<html lang>`, the language list and the tool links' labels. */
  readonly lang: AppLang;
  /** Looks a dictionary key up; `{{name}}` is filled by the caller's `t`. */
  readonly t: (key: string) => string;
  /** The first-load app.config texts in this language (the tagline). */
  readonly text: FirstLoadText;
  /**
   * The long app.config texts in this language (description, the sentence about the app, FAQ, the tools list), or
   * `undefined` to leave them as they are: the page's are in this language already (the browser at a language's own
   * address: nothing is redrawn at load) or this language's are not in yet (DECISIONS 2026-12-14).
   */
  readonly longText: LongText | undefined;
  /** The path of the app in this language (`/`, `/bg/`): where the brand link leads. */
  readonly home: string;
  /** The tools' static pages (app.config `toolPages`): Home's line under the name links them in this language. */
  readonly toolPages: readonly ToolPageLink[];
  /** Whether the language is still marked beta (app.config `betaLanguages`): Home then shows its line that asks for mistakes. */
  readonly isBeta: boolean;
  /** The language the policy pages open in for this one (app.config `policyPageLanguage`). */
  readonly policyLang: AppLang;
}

/**
 * Translates every marked element under `root`.
 * @param doc - the document that owns `root` (new FAQ elements are made by it)
 * @param root - where to look; the whole document for a full pass
 * @param language - the language, its dictionary and its app texts
 */
export function translateStatic(doc: Document, root: ParentNode, { lang, t, text, longText, home, toolPages, isBeta, policyLang }: StaticLanguage): void {
  doc.documentElement.lang = lang;
  root.querySelectorAll<HTMLElement>("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset["i18n"] ?? "");
  });
  root.querySelectorAll<HTMLElement>("[data-i18n-aria-label]").forEach((el) => {
    el.setAttribute("aria-label", t(el.dataset["i18nAriaLabel"] ?? ""));
  });
  // A button that is only its icon shows its name as a tooltip too, for a mouse (audit 2026-12-11, A-13: the header's
  // Back, Share and Open menu had none, while the tools' icon buttons had). The brand link is its logo alone in a tool.
  root.querySelectorAll<HTMLElement>(".icon-button[data-i18n-aria-label], .brand[data-i18n-aria-label]").forEach((el) => {
    el.title = el.getAttribute("aria-label") ?? "";
  });
  // The language list (footer): the language on show is marked for assistive technology. Links only —
  // a mini-app may mark its own controls with `data-lang`.
  root.querySelectorAll<HTMLElement>("a[data-lang]").forEach((el) => {
    if (el.dataset["lang"] === lang) el.setAttribute("aria-current", "true");
    else el.removeAttribute("aria-current");
  });
  root.querySelectorAll<HTMLElement>("[data-beta-note]").forEach((el) => { el.hidden = !isBeta; });
  // Policy pages not written in this language: the line beside their links says so before one is followed (a screen
  // reader reads it first), and each link names the language it opens in.
  const isPolicyElsewhere = policyLang !== lang;
  root.querySelectorAll<HTMLElement>("[data-policy-note]").forEach((el) => { el.hidden = !isPolicyElsewhere; });
  root.querySelectorAll<HTMLElement>("a[data-policy]").forEach((el) => {
    if (isPolicyElsewhere) el.setAttribute("hreflang", policyLang);
    else el.removeAttribute("hreflang");
  });
  // The brand link opens Home in the language on show, also in a new tab.
  root.querySelectorAll<HTMLElement>("a[data-home-link]").forEach((el) => { el.setAttribute("href", home); });
  // Each tool's page in this language: same slug, this language's folder and label (ordinary links, no router).
  root.querySelectorAll<HTMLElement>("a[data-tool-page]").forEach((el) => {
    const page = toolPages.find((p) => p.slug === el.dataset["toolPage"]);
    if (page === undefined) return;
    el.setAttribute("href", `${home}${page.slug}/`);
    el.textContent = page.label[lang];
  });
  root.querySelectorAll<HTMLElement>("[data-text=tagline]").forEach((el) => { el.textContent = text.tagline; });
  if (longText !== undefined) translateLongTexts(doc, root, longText);
}

/** The elements that hold the long app.config texts ({@link translateLongTexts}). */
const LONG_TEXTS = "[data-text=description], [data-text=about], [data-text=faq], [data-text=tools]";

/**
 * Marks the long app.config texts with their own language while they are in another one than the page's (their chunk did
 * not arrive), or takes the mark away.
 * @param root - where to look; the whole document for a full pass
 * @param lang - the language they are in, or `undefined` when it is the page's
 */
export function markLongTextsLanguage(root: ParentNode, lang: AppLang | undefined): void {
  root.querySelectorAll<HTMLElement>(LONG_TEXTS).forEach((el) => {
    if (lang === undefined) el.removeAttribute("lang");
    else el.lang = lang;
  });
}

/**
 * Puts a language's long app.config texts (hero, FAQ, the tools list of the page without JavaScript) into the markup —
 * textContent only. Home's "How it works" is three short `data-i18n` steps since 0.53.0; the five quick-start steps of
 * app.config stay in Help and llms.txt.
 */
function translateLongTexts(doc: Document, root: ParentNode, text: LongText): void {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, content: string): HTMLElementTagNameMap[K] => {
    const el = doc.createElement(tag);
    el.textContent = content;
    return el;
  };
  root.querySelectorAll<HTMLElement>("[data-text=description]").forEach((el) => { el.textContent = text.description; });
  root.querySelectorAll<HTMLElement>("[data-text=about]").forEach((el) => { el.textContent = text.about; });
  root.querySelectorAll<HTMLElement>("[data-text=faq]").forEach((el) => {
    el.replaceChildren(...text.faq.map((f) => {
      const details = doc.createElement("details");
      details.append(make("summary", f.q), make("p", f.a));
      return details;
    }));
  });
  root.querySelectorAll<HTMLElement>("[data-text=tools]").forEach((el) => {
    el.replaceChildren(...text.help.features.map((f) => {
      const item = doc.createElement("li");
      item.append(make("strong", f.name), `: ${f.text}`);
      return item;
    }));
  });
}

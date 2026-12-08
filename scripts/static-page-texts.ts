// The words of the static page shell (scripts/page-assets/page.html) in each UI language: footer links, the
// language list, the breadcrumb and the date line. Labels the app also shows are copies of its dictionaries
// (app/src/i18n/<lang>.ts); app/build/static-page-texts.test.ts keeps them equal.
import type { AppLang } from "../app.config.ts";

/** The shell's words in one language. */
export interface StaticPageTexts {
  /** Label of the policy links' `<nav>` (shell.policies). */
  readonly policies: string;
  /** The policy links (shell.menu.terms … shell.menu.contact) and the support link (shell.menu.supportMe). */
  readonly terms: string;
  readonly privacy: string;
  readonly aiNotice: string;
  readonly legalNotice: string;
  readonly contact: string;
  readonly supportMe: string;
  /** Label of the language list (shell.language.label). */
  readonly language: string;
  /** The footer's link to the app's Home; `{name}` is the app's name. */
  readonly back: string;
  /** Label of the breadcrumb's `<nav>`. */
  readonly breadcrumb: string;
  /** Words before a page's last change date. */
  readonly lastUpdated: string;
  /** Alt text of the social image (shell.ogImageAlt); `{name}` and `{tagline}` are the app's. */
  readonly ogImageAlt: string;
}

/** The shell's words, per UI language. */
export const STATIC_PAGE_TEXTS: Readonly<Record<AppLang, StaticPageTexts>> = {
  en: {
    policies: "Policies",
    terms: "Terms",
    privacy: "Privacy",
    aiNotice: "AI notice",
    legalNotice: "Legal notice",
    contact: "Contact",
    supportMe: "Support ☕",
    language: "Language",
    back: "Back to {name}",
    breadcrumb: "Breadcrumb",
    lastUpdated: "Last updated:",
    ogImageAlt: "{name} logo with the tagline: {tagline}",
  },
  bg: {
    policies: "Правила",
    terms: "Условия",
    privacy: "Поверителност",
    aiNotice: "Известие за AI",
    legalNotice: "Правна информация",
    contact: "Контакт",
    supportMe: "Подкрепете ме ☕",
    language: "Език",
    back: "Обратно към {name}",
    breadcrumb: "Къде сте",
    lastUpdated: "Последна промяна:",
    ogImageAlt: "Логото на {name} с надпис: {tagline}",
  },
};

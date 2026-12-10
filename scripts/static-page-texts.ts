// The words of the static page shell (scripts/page-assets/page.html) in each UI language: footer links, the
// language list, the breadcrumb, the date line, a comparison's sources and the links to the other tools. Labels the app also shows are copies of
// its dictionaries (app/src/i18n/<lang>.ts); app/build/static-page-texts.test.ts keeps them equal.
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
  /** The line before the policy links on a page whose language they are not written in (shell.policyNote). */
  readonly policyNote: string;
  /** Label of the language list (shell.language.label). */
  readonly language: string;
  /** The footer's link to the app's Home; `{name}` is the app's name. */
  readonly back: string;
  /** Label of the breadcrumb's `<nav>`. */
  readonly breadcrumb: string;
  /** Words before a page's last change date. */
  readonly lastUpdated: string;
  /** Heading of a comparison's list of sources (tool pages). */
  readonly sources: string;
  /** Word between a source's link and the day it was read: "…, read 8 December 2026". */
  readonly read: string;
  /** Alt text of Home's share picture (shell.ogImageAlt); `{name}` is the app's, `{tagline}` the language's, as the picture shows them. */
  readonly ogImageAlt: string;
  /** Alt text of a tool page's share picture (scripts/share-cards.ts): `{title}` is the page's H1 in large letters, `{name}` the app's name by its logo. */
  readonly toolCardAlt: string;
  /** Heading of a tool page's links to the other tools' pages; `{name}` is the app's name. */
  readonly otherTools: string;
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
    policyNote: "The legal pages are in English.",
    language: "Language",
    back: "Back to {name}",
    breadcrumb: "Breadcrumb",
    lastUpdated: "Last updated:",
    sources: "Sources",
    read: "read",
    ogImageAlt: "{name} logo with the tagline: {tagline}",
    toolCardAlt: "“{title}” in large letters, with the {name} logo and name",
    otherTools: "Other tools in {name}",
  },
  bg: {
    policies: "Правила",
    terms: "Условия",
    privacy: "Поверителност",
    aiNotice: "Известие за AI",
    legalNotice: "Правна информация",
    contact: "Контакт",
    supportMe: "Подкрепете ме ☕",
    policyNote: "Правните страници са на английски.",
    language: "Език",
    back: "Обратно към {name}",
    breadcrumb: "Къде сте",
    lastUpdated: "Последна промяна:",
    sources: "Източници",
    read: "прочетено на",
    ogImageAlt: "Логото на {name} с надпис: {tagline}",
    toolCardAlt: "„{title}“ с големи букви, с логото и името на {name}",
    otherTools: "Други инструменти в {name}",
  },
  de: {
    policies: "Richtlinien",
    terms: "Nutzungsbedingungen",
    privacy: "Datenschutz",
    aiNotice: "KI-Hinweis",
    legalNotice: "Rechtliche Hinweise",
    contact: "Kontakt",
    supportMe: "Unterstützen ☕",
    policyNote: "Die Rechtstexte sind auf Englisch.",
    language: "Sprache",
    back: "Zurück zu {name}",
    breadcrumb: "Navigationspfad",
    lastUpdated: "Zuletzt geändert:",
    sources: "Quellen",
    read: "gelesen am",
    ogImageAlt: "Logo von {name} mit dem Slogan: {tagline}",
    toolCardAlt: "„{title}“ in großen Buchstaben, mit dem Logo und dem Namen von {name}",
    otherTools: "Weitere Tools in {name}",
  },
};

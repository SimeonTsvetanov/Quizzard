// A day written out in full in a page's language: the tool pages' dates and sources (scripts/tool-page-html.ts) and the
// rename day of the app's texts (scripts/name-tokens.ts). Pure.

/**
 * Returns a day (YYYY-MM-DD) as a language writes it in full: "8 December 2026", "8 декември 2026 г.", "8. Dezember 2026".
 * @param lang - the language of the text the date goes into
 * @param iso - the day, YYYY-MM-DD
 */
export function longDate(lang: string, iso: string): string {
  // English the house way, day first ("8 December 2026", as the captions write it): plain "en" gives "December 8, 2026".
  return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang, { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

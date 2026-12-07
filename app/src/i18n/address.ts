/**
 * Which language an address of the app shows, and each language's address (docs/languages/SPEC.md §3):
 * the first language lives at the app's own path, every other one in a folder named by its code
 * (`/bg/`). Pure: the app (i18n/index.ts) and its tests use it; the build's copy of the rule is
 * `languagePath` in scripts/seo.ts.
 */

/**
 * Returns the language of an address.
 * @param pathname - `location.pathname`, e.g. "/bg/" or "/bg/index.html"
 * @param basePath - the app's path (`app.config.basePath`)
 * @param languages - the app's languages, the default one first
 * @returns the language whose folder the address is in; `null` at the default language's address
 */
export function langOfPath<L extends string>(pathname: string, basePath: string, languages: readonly L[]): L | null {
  const folder = pathname.startsWith(basePath) ? (pathname.slice(basePath.length).split("/")[0] ?? "") : "";
  return languages.slice(1).find((lang) => lang === folder) ?? null;
}

/**
 * Returns the path of the app in one language, e.g. "/" or "/bg/".
 * @param lang - the language
 * @param basePath - the app's path (`app.config.basePath`)
 * @param languages - the app's languages, the default one first
 */
export function pathOfLang<L extends string>(lang: L, basePath: string, languages: readonly L[]): string {
  return lang === languages[0] ? basePath : `${basePath}${lang}/`;
}

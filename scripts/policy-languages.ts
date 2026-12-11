// The check of app.config `policyLanguages` (the languages the policy pages are written in), run by scripts/generate.ts:
// every place that says the pages are in another language reads that list, so a wrong list would make them lie.
import type { AppConfig } from "../app.config.ts";
import { POLICY_PAGES } from "./seo.ts";

/** The language the policy notes and Help's privacy link name ("The legal pages are in English", "(на английски)"). */
const NAMED_POLICY_LANGUAGE = "en";

/**
 * Returns the source file of a policy page in a language: `content/legal/<slug>.md` in the first one, else
 * `content/legal/<slug>.<lang>.md` (languages PLAN step 4, T-01).
 */
function policySourceFile(app: Pick<AppConfig, "policyLanguages">, slug: (typeof POLICY_PAGES)[number], lang: string): string {
  return lang === app.policyLanguages[0] ? `content/legal/${slug}.md` : `content/legal/${slug}.${lang}.md`;
}

/**
 * Checks `policyLanguages`: not empty, no language twice, each one on show (`languages`), English first (the notes
 * and Help's link say the pages are in English), and every policy page written in each.
 * @param exists - whether a file below the repo's root exists
 * @throws {@link Error} `POLICY_LANGUAGES` naming what is wrong
 */
export function checkPolicyLanguages(app: Pick<AppConfig, "languages" | "policyLanguages">, exists: (file: string) => boolean): void {
  const fail = (message: string): never => {
    throw new Error(`POLICY_LANGUAGES: app.config.policyLanguages ${message}`);
  };
  const langs = app.policyLanguages;
  if (langs.length === 0) fail("is empty; it lists the languages the policy pages are written in, English first.");
  if (langs[0] !== NAMED_POLICY_LANGUAGE) fail(`starts with "${String(langs[0])}"; the policy notes and Help's privacy link say the pages are in English, so "en" comes first.`);
  if (new Set(langs).size !== langs.length) fail(`lists a language twice (${langs.join(", ")}).`);
  const offShow = langs.filter((lang) => !app.languages.includes(lang));
  if (offShow.length > 0) fail(`lists ${offShow.join(", ")}, which app.config.languages does not show.`);
  const missing = langs.flatMap((lang) => POLICY_PAGES.map((slug) => policySourceFile(app, slug, lang)).filter((file) => !exists(file)));
  if (missing.length > 0) fail(`lists a language whose policy pages are not written yet: ${missing.join(", ")} missing.`);
}

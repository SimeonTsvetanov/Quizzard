// Single import point for the app config inside app/. Widens the `as const` literal types so
// optional fields (null today) type-check when they are enabled later. The values come from the generated copy
// (scripts/shell-config.ts): the texts of the languages on show only, so a language not on show weighs nothing here.
import { textsOf, type AppConfig, type AppLang, type AppText } from "../../app.config.ts";
import { shellApp } from "./generated/app.ts";

export { isBetaLanguage, languageChoiceName, pageTitle } from "../../app.config.ts";
export type { AppLang, AppText, ToolPageLink } from "../../app.config.ts";
export const app: AppConfig = shellApp;

/** User-facing app texts in a language; English (the config itself) is the fallback. */
export function appText(lang: AppLang): AppText {
  return textsOf(app, lang);
}

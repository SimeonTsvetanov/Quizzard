// Single import point for the app config inside app/. Widens the `as const` literal types so
// optional fields (null today) type-check when they are enabled later.
import { app as config, textsOf, type AppConfig, type AppLang, type AppText } from "../../app.config.ts";

export { LANGUAGE_NAMES, pageTitle } from "../../app.config.ts";
export type { AppLang, AppText, ToolPageLink } from "../../app.config.ts";
export const app: AppConfig = config;

/** User-facing app texts in a language; English (the config itself) is the fallback. */
export function appText(lang: AppLang): AppText {
  return textsOf(app, lang);
}

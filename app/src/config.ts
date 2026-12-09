// Single import point for the app config inside app/. Widens the `as const` literal types so
// optional fields (null today) type-check when they are enabled later. The values come from the generated copy
// (scripts/shell-config.ts): English texts only — every other language's arrive with its chunk (i18n/index.ts).
import { textsOf, type AppConfig, type AppText } from "../../app.config.ts";
import { shellApp } from "./generated/app.ts";

export { LANGUAGE_NAMES, isBetaLanguage, languageChoiceName, tabTitle } from "../../app.config.ts";
export type { AppLang, AppText, ToolPageLink } from "../../app.config.ts";
export const app: AppConfig = shellApp;

/** The app's texts in English (the config itself): the fallback, and what the shell shows until another language's chunk is in. */
export const englishText: AppText = textsOf(app, "en");

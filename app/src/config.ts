// Single import point for the app config inside app/. Widens the `as const` literal types so
// optional fields (null today) type-check when they are enabled later. The values come from the generated copy
// (scripts/shell-config.ts): English first-load texts only — every other language's arrive with its chunk, each
// language's long texts with a chunk of their own (i18n/index.ts, i18n/long-texts.ts) — and none of the fields only the
// build reads (app.config `BUILD_ONLY_FIELDS`).
import { firstLoadTextOf, type FirstLoadText, type ShellConfig } from "../../app.config.ts";
import { shellApp } from "./generated/app.ts";

export { LANGUAGE_NAMES, formerNamesOf, isBetaLanguage, languageChoiceName, policyPageLanguage, tabTitle } from "../../app.config.ts";
export type { AppLang, FirstLoadText, LongText, ToolPageLink } from "../../app.config.ts";
export const app: ShellConfig = shellApp;

/** The app's first-load texts in English (the config itself): the fallback, and what the shell shows until another language's chunk is in. */
export const englishText: FirstLoadText = firstLoadTextOf(app, "en");

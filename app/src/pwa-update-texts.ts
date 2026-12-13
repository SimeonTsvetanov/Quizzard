// Words only the update code says (pwa-update.ts), in every language. They live in its lazy chunk, not in the language
// chunks: Home's first load never needs them (budget 60 KB, `/bg/` close to it; DECISIONS 2026-12-13).
import type { Lang } from "./i18n/index.ts";

/** The update chunk's own words in one language. */
export interface UpdateTexts {
  /** "Check for updates" gave up waiting for a download that stalled; the background path still takes it. */
  readonly slowDownload: string;
}

/** The update chunk's words per language of app.config `languages`. */
export const updateTexts: Readonly<Record<Lang, UpdateTexts>> = {
  en: { slowDownload: "The download is taking long — the new version comes once it is ready" },
  bg: { slowDownload: "Изтеглянето отнема време — новата версия ще дойде, щом е готова" },
  de: { slowDownload: "Der Download dauert länger – die neue Version kommt, sobald sie bereit ist" },
};

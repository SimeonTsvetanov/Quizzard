// Words only the update code says (pwa-update.ts), in every language. They live in its lazy chunk, not in the language
// chunks: Home's first load never needs them (budget 60 KB, `/bg/` close to it; DECISIONS 2026-12-13, 2026-12-14).
import { app } from "./config.ts";
import type { Lang } from "./i18n/index.ts";
import type { UpdateNote } from "./pwa-moment.ts";

/** The update chunk's own words in one language. */
export interface UpdateTexts {
  /** "Check for updates" gave up waiting for a download that stalled; the background path still takes it. */
  readonly slowDownload: string;
  /**
   * The pinned note while a new version waits: on Home it goes in by itself after a few quiet seconds ("soon"); in a tool
   * it goes in by itself when the person leaves the screen ("by-itself"); another tab of the app is open, so it waits
   * for that tab to close or for the tap ("other-tabs"); only the tap takes it ("tap": the loop guard, or a browser that
   * cannot tell whether other tabs are open).
   */
  readonly notes: Readonly<Record<UpdateNote, string>>;
  /** The note's button: takes the new version now. */
  readonly updateNow: string;
}

/** The update chunk's words per language of app.config `languages`. */
export const updateTexts: Readonly<Record<Lang, UpdateTexts>> = {
  en: {
    slowDownload: "The download is taking long — the new version comes once it is ready",
    notes: {
      soon: "A new version is ready. It installs by itself in a moment.",
      "by-itself": "A new version is ready. It installs by itself when you leave this screen.",
      "other-tabs": `A new version is ready. Close the other ${app.name} tabs or windows, or tap Update now.`,
      tap: "A new version is ready. Tap Update now to install it.",
    },
    updateNow: "Update now",
  },
  bg: {
    slowDownload: "Изтеглянето отнема време — новата версия ще дойде, щом е готова",
    notes: {
      soon: "Има нова версия. Ще се инсталира сама след малко.",
      "by-itself": "Има нова версия. Ще се инсталира сама, щом излезете от този екран.",
      "other-tabs": `Има нова версия. Затворете другите раздели или прозорци с ${app.name} или натиснете „Обнови сега“.`,
      tap: "Има нова версия. Натиснете „Обнови сега“, за да я инсталирате.",
    },
    updateNow: "Обнови сега",
  },
  de: {
    slowDownload: "Der Download dauert länger – die neue Version kommt, sobald sie bereit ist",
    notes: {
      soon: "Eine neue Version ist bereit. Sie wird gleich automatisch installiert.",
      "by-itself": "Eine neue Version ist bereit. Sie wird automatisch installiert, sobald du diesen Bildschirm verlässt.",
      "other-tabs": `Eine neue Version ist bereit. Schließ die anderen ${app.name}-Tabs oder -Fenster oder tippe auf „Jetzt aktualisieren“.`,
      tap: "Eine neue Version ist bereit. Tippe auf „Jetzt aktualisieren“, um sie zu installieren.",
    },
    updateNow: "Jetzt aktualisieren",
  },
};

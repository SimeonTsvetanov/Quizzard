// Words only the update code says (pwa-update.ts), in every language. They live in its lazy chunk, not in the language
// chunks: Home's first load never needs them (budget 65 KB, `/bg/` the closest to it; DECISIONS 2026-12-13, 2026-12-14).
import { app } from "./config.ts";
import type { Lang } from "./i18n/index.ts";
import type { UpdateNote } from "./update-note.ts";

/** The update chunk's own words in one language. */
export interface UpdateTexts {
  /** "Check for updates" gave up waiting for a download that stalled; the background path still takes it. */
  readonly slowDownload: string;
  /** The small note as soon as a check finds a new version downloading (DECISIONS 2026-12-15), when this is the only tab. */
  readonly downloading: string;
  /**
   * The same note when another tab of the app is open or the tabs cannot be asked: the version will need the tap of the
   * ready note's button (named by its own label, {@link UpdateTexts.updateNow}), so it never says "by itself".
   */
  readonly downloadingTap: string;
  /**
   * The pinned note while a new version waits: it goes in by itself at the next break or once the screen is left alone
   * for a few seconds ("soon", Home or a tool); an update hold keeps it out until the person is done here — a hold that
   * ends by itself (a download's minute, a file being read) or one that ends when the screen is left ("held"); another
   * tab of the app is open, so it waits for that tab to close or for the tap ("other-tabs"); only the tap takes it
   * ("tap": the loop guard, or a browser that cannot tell whether other tabs are open).
   */
  readonly notes: Readonly<Record<UpdateNote, string>>;
  /** The note's button: takes the new version now. */
  readonly updateNow: string;
}

/** The update chunk's words per language of app.config `languages`. */
export const updateTexts: Readonly<Record<Lang, UpdateTexts>> = {
  en: {
    slowDownload: "The download is taking long — the new version comes once it is ready",
    downloading: "A new version is downloading. It installs by itself.",
    downloadingTap: "A new version is downloading. Once it is ready, tap Update now.",
    notes: {
      soon: "A new version is ready. It installs by itself in a moment.",
      held: "A new version is ready. It installs by itself once you are done here.",
      "other-tabs": `A new version is ready. Close the other ${app.name} tabs or windows, or tap Update now.`,
      tap: "A new version is ready. Tap Update now to install it.",
    },
    updateNow: "Update now",
  },
  bg: {
    slowDownload: "Изтеглянето отнема време — новата версия ще дойде, щом е готова",
    downloading: "Изтегля се нова версия. Ще се инсталира сама.",
    downloadingTap: "Изтегля се нова версия. Щом е готова, натиснете „Обнови сега“.",
    notes: {
      soon: "Има нова версия. Ще се инсталира сама след малко.",
      held: "Има нова версия. Ще се инсталира сама, щом приключите тук.",
      "other-tabs": `Има нова версия. Затворете другите раздели или прозорци с ${app.name} или натиснете „Обнови сега“.`,
      tap: "Има нова версия. Натиснете „Обнови сега“, за да я инсталирате.",
    },
    updateNow: "Обнови сега",
  },
  de: {
    slowDownload: "Der Download dauert länger – die neue Version kommt, sobald sie bereit ist",
    downloading: "Eine neue Version wird heruntergeladen. Sie wird automatisch installiert.",
    downloadingTap: "Eine neue Version wird heruntergeladen. Sobald sie bereit ist, tippe auf „Jetzt aktualisieren“.",
    notes: {
      soon: "Eine neue Version ist bereit. Sie wird gleich automatisch installiert.",
      held: "Eine neue Version ist bereit. Sie wird automatisch installiert, sobald du hier fertig bist.",
      "other-tabs": `Eine neue Version ist bereit. Schließ die anderen ${app.name}-Tabs oder -Fenster oder tippe auf „Jetzt aktualisieren“.`,
      tap: "Eine neue Version ist bereit. Tippe auf „Jetzt aktualisieren“, um sie zu installieren.",
    },
    updateNow: "Jetzt aktualisieren",
  },
};

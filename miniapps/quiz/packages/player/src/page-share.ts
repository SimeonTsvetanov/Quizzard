// The exported page's share of a game's result (E-05; standalone.ts): the app hands the player the shell's share, a page
// opened from a file has only what the browser offers.
import { createTranslator, playerLang } from "./i18n/translate.ts";
import type { ResultShare } from "./player-types.ts";

/**
 * The page's share of a game's result (E-05): the device's share sheet where the browser has one, else the clipboard
 * with a line that says so; `undefined` where neither is there (the final screen then has no "Share result").
 * @param root - the player's element: its `lang` is the language the player speaks now
 * @param notify - shows a line to the host
 */
export function pageShare(root: HTMLElement, notify: (message: string) => void): ((data: ResultShare) => void) | undefined {
  // No clipboard outside a secure context, whatever the types say.
  const canCopy = "clipboard" in navigator && typeof navigator.clipboard.writeText === "function";
  const copy = (data: ResultShare): void => {
    const t = createTranslator(playerLang(root.lang));
    void navigator.clipboard.writeText(`${data.text}\n${data.url}`).then(() => { notify(t("final.copied")); }, () => { notify(t("final.copyFailed")); });
  };
  if (typeof navigator.share === "function") {
    return (data) => {
      // Closing the device's sheet is no failure; a sheet that refused (no permission, a file the browser will not
      // share from) leaves the clipboard, which a page that has a share sheet (a secure context) has too.
      void navigator.share({ ...data }).catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === "AbortError")) copy(data);
      });
    };
  }
  return canCopy ? copy : undefined;
}

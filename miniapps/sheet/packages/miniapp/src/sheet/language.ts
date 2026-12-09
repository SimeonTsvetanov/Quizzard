// The answer sheet's language (languages PLAN G-07): only the language on show is loaded. A switch waits for the
// language's dictionary, then redraws; the newest switch wins; a dictionary that does not arrive keeps the words on
// show and is said once in a toast.
import type { Lang, Unsubscribe } from "../contract.ts";
import { createTranslator, loadLanguage } from "../i18n/translate.ts";
import type { Sheet } from "./state.ts";
import { render } from "./view.ts";

/**
 * Says that a language's words did not arrive, in the words on show (a toast of the host).
 * @param sheet - the mounted sheet, with the language still on show
 * @param missing - the language that could not be loaded
 */
export function announceMissing(sheet: Sheet, missing: Lang): void {
  const names = new Intl.DisplayNames([sheet.lang], { type: "language" });
  const name = (lang: Lang): string => names.of(lang) ?? lang;
  sheet.context.shell.toast(sheet.t("languageFailed", { language: name(missing), current: name(sheet.lang) }), { tone: "error" });
}

/**
 * Follows the host's language until unmount, also a change that came while the sheet was mounting.
 * @param sheet - the mounted sheet
 * @param asked - the language the mount asked for (on show, or announced as missing): not asked for again
 * @returns stops following
 */
export function followLanguage(sheet: Sheet, asked: Lang): Unsubscribe {
  let requests = 0;
  const show = (next: Lang): void => {
    requests += 1;
    const request = requests;
    void loadLanguage(next).then((isIn) => {
      if (request !== requests || sheet.signal.aborted) return; // a newer language was asked for, or the sheet is gone
      if (!isIn) {
        announceMissing(sheet, next);
        return;
      }
      sheet.lang = next;
      sheet.t = createTranslator(next);
      render(sheet);
    });
  };
  const stop = sheet.context.language.subscribe(show);
  const now = sheet.context.language.get();
  if (now !== asked) show(now);
  return stop;
}

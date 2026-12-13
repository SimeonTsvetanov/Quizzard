// Installing the app (APP-STANDARD §1, pwa → pwa §6; DECISIONS 2026-12-13): Menu → Install app and the Home offer's
// Install always open the install sheet with this browser's steps, and also ask the browser's own prompt in the same tap
// when one is kept. Whatever the browser does — installs, is closed, refuses or never answers — the tap shows something.
import { prefs } from "../storage/index.ts";
import { h } from "./dom.ts";
import { openDialog } from "./dialog.ts";
import { setHomeOffer, showToast } from "./toast.ts";
import { t } from "../i18n/index.ts";
import { loadOptionalChunk } from "../optional-chunk.ts";
import { askToInstall, capturePrompt, forgetPrompt, isPromptEvent, takePrompt, type InstallOutcome } from "./install-prompt.ts";
import { DISMISSED_KEY, startInstallOffer } from "./install-offer.ts";

let isInstalledNow = false;
/** Numbers the taps: an outcome or a late sheet only acts for the tap it belongs to. */
let taps = 0;
/** The last tap the browser answered (installed or closed): its sheet, if still loading, does not open. */
let answeredTap = 0;
let sheet: HTMLDialogElement | null = null;

/** Whether the app runs installed, or was installed from this tab in this session. */
export const isInstalled = (): boolean => isInstalledNow || matchMedia("(display-mode: standalone)").matches;

/** Captures `beforeinstallprompt`, follows `appinstalled`, labels the menu item and starts the Home offer. */
export function initInstall(): void {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // the app offers installing itself (the Home offer, the menu): no browser bar on top
    if (isPromptEvent(event)) capturePrompt(event);
  });
  window.addEventListener("appinstalled", markInstalled);
  updateMenuLabel();
  startInstallOffer({ isInstalled, open: openInstall });
}

/** Shows "Installed ✓" on the menu item once the app is installed. */
export function updateMenuLabel(): void {
  if (!isInstalled()) return;
  document.querySelectorAll<HTMLElement>("[data-action=install]").forEach((item) => {
    const label = item.querySelector("[data-label]");
    if (label) label.textContent = t("shell.menu.installed");
    item.setAttribute("aria-disabled", "true");
  });
}

/** The app was installed from this tab: the sheet and the offer go, the menu item and a note say so. */
function markInstalled(): void {
  if (isInstalledNow) return; // `accepted` and `appinstalled` both arrive
  isInstalledNow = true;
  forgetPrompt();
  sheet?.close();
  setHomeOffer(null);
  updateMenuLabel();
  showToast({ message: t("shell.menu.installed") });
}

/** Acts on the browser's answer to the prompt of tap `tap`; a refusal leaves the sheet with its steps open. */
function onOutcome(outcome: InstallOutcome, tap: number): void {
  if (outcome === "refused") return;
  answeredTap = tap;
  if (outcome === "accepted") {
    markInstalled();
    return;
  }
  prefs.set(DISMISSED_KEY, Date.now()); // the person said no in the browser's own window: no offer for 30 days
  setHomeOffer(null);
  if (tap === taps) sheet?.close();
}

/** Asks the browser's prompt, if one is kept, in the current tap. @returns whether one was asked */
function askKeptPrompt(tap: number): boolean {
  const event = takePrompt();
  if (event === null) return false;
  void askToInstall(event).then((outcome) => { onOutcome(outcome, tap); });
  return true;
}

/**
 * Menu → Install app, the offer's Install and `#install`: the browser's prompt if kept, and always the sheet.
 * @returns resolves once the sheet is open (or will not open): the menu then gives it its Back arrow (main.ts)
 */
export function openInstall(): Promise<void> {
  if (isInstalled()) return Promise.resolve();
  taps += 1;
  const tap = taps;
  askKeptPrompt(tap); // first, in the tap's own task: the browser's window comes over the sheet
  return openSheet(tap);
}

/** Loads the sheet (its steps and texts in every language are a chunk of their own) and opens it for `tap`. */
async function openSheet(tap: number): Promise<void> {
  const module = await loadOptionalChunk("install-sheet", () => import("./install-sheet.ts"));
  if (tap !== taps || answeredTap === tap || isInstalled()) return;
  const body = module?.installSheetBody({ install: () => askKeptPrompt(tap) }) ?? [h("p", {}, t("shell.install.other"))];
  const dialog = openDialog("install", t("shell.install.title"), body, { compact: true });
  sheet = dialog;
  dialog.addEventListener("close", () => { if (sheet === dialog) sheet = null; });
}

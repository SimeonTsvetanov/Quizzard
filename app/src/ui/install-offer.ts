// The install offer on Home, "as other apps have it" (Moni 2026-12-13; DECISIONS 2026-12-13): a quiet note with Install
// and ✕ as soon as installing is possible — Chromium: once it has handed over its prompt (after its own engagement rule,
// so never at the first paint); iPhone/iPad: after 30 s on the site and a tap. ui/toast.ts shows it on a settled Home
// only and behind every other note. ✕ (or "no" in the browser's own window, install.ts) pauses it for 30 days.
import { app } from "../config.ts";
import { prefs } from "../storage/index.ts";
import { t } from "../i18n/index.ts";
import { setHomeOffer } from "./toast.ts";
import { hasPrompt, onPromptArrived } from "./install-prompt.ts";

/** The pref with the time the offer was last turned down (✕ or the browser's "no"). */
export const DISMISSED_KEY = "install-dismissed-at";
/** How long a turned-down offer stays away. */
export const OFFER_PAUSE_MS = 30 * 86_400_000;
/** iPhone/iPad Safari has no prompt to wait for: the offer comes after this long on the site (and a tap). */
export const IOS_OFFER_AFTER_MS = 30_000;

/** What the offer needs from install.ts. */
interface OfferParts {
  readonly isInstalled: () => boolean;
  readonly open: () => void;
}

/** iPhone, iPod or iPad (an iPad reports itself as a Mac with touch). */
export const isIOS = (): boolean => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** Whether the offer was turned down within {@link OFFER_PAUSE_MS}. */
const isPaused = (): boolean => Date.now() - prefs.get<number>(DISMISSED_KEY, 0) < OFFER_PAUSE_MS;

/**
 * Starts the offer: it is set whenever installing becomes possible, and again in a new language.
 * @param parts - whether the app is installed, and the Install action (install.ts `openInstall`)
 */
export function startInstallOffer({ isInstalled, open }: OfferParts): void {
  if (window.self !== window.top) return; // inside another page (an iframe): never
  let isOffered = false;
  const offer = (): void => {
    if (isInstalled() || isPaused()) return;
    isOffered = true;
    setHomeOffer({
      message: t("shell.install.offer", { name: app.name }),
      persistent: true,
      action: { label: t("shell.install.action"), run: () => { isOffered = false; setHomeOffer(null); open(); } },
      dismiss: { label: t("shell.install.notNow"), run: () => { isOffered = false; prefs.set(DISMISSED_KEY, Date.now()); setHomeOffer(null); } },
    });
  };
  onPromptArrived(offer);
  if (hasPrompt()) offer();
  document.addEventListener("i18n:change", () => { if (isOffered) offer(); });
  if (isIOS()) offerOnIosAfterUse(offer);
}

/** Calls `offer` once the page has been open {@link IOS_OFFER_AFTER_MS} and the person has tapped it at least once. */
function offerOnIosAfterUse(offer: () => void): void {
  let hasTapped = false;
  let isDue = false;
  const tryOffer = (): void => { if (hasTapped && isDue) offer(); };
  window.addEventListener("pointerdown", () => { hasTapped = true; tryOffer(); }, { once: true, capture: true });
  setTimeout(() => { isDue = true; tryOffer(); }, Math.max(0, IOS_OFFER_AFTER_MS - performance.now()));
}

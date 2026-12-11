// src/pwa.ts — service worker registration and update handling (APP-STANDARD §1, pwa → pwa §5).
// Never reloads for an update by itself (only after the user taps Reload) and never offers it during
// a running task. One exception: a stale-chunk `vite:preloadError` after a deploy reloads once (not for an optional chunk).
import { registerSW } from "virtual:pwa-register";
import { app } from "./config.ts";
import { showToast } from "./ui/toast.ts";
import { IDLE_EVENT, isBusy } from "./state.ts";
import { hasLegacyCaches } from "./legacy-caches.ts";
import { isOptionalChunkFailure } from "./optional-chunk.ts";
import { t } from "./i18n/index.ts";
import { type UpdatableRegistration, checkForUpdate } from "./pwa-check.ts";
import { type ManualRegistration, findUpdate } from "./pwa-manual.ts";

export { type UpdatableRegistration, type UpdateCheckOptions, checkForUpdate } from "./pwa-check.ts";

/** How often an open app asks the server for a new service worker (pwa §5: every 60 min). */
export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;
/** A return to the foreground checks again only if the last check is at least this old (5 min). */
export const UPDATE_CHECK_MIN_GAP_MS = 5 * 60 * 1000;
/** A second chunk-load failure within this window means the reload did not help: stop reloading. */
export const PRELOAD_RELOAD_WINDOW_MS = 60 * 1000;
const PRELOAD_RELOAD_KEY = `${app.id}:v1:preload-reload`;

/** What a tab does when its service worker controller changes. */
export type ControllerChangeAction = "reload" | "offer-reload" | "ignore";

/** Inputs of {@link controllerChangeAction}. */
export interface ControllerChangeState {
  readonly hadController: boolean;
  readonly updateRequested: boolean;
  /** This page runs the new code under the 2025 site's worker, which the new one just replaced. */
  readonly isLegacyTakeover: boolean;
}

/**
 * Decides how to react to `controllerchange`: reload only when this tab asked for the update;
 * offer a reload when another tab activated a new version under it; ignore the first install and
 * the take-over from the 2025 worker (this page already is the new version).
 */
export function controllerChangeAction({ hadController, updateRequested, isLegacyTakeover }: ControllerChangeState): ControllerChangeAction {
  if (updateRequested) return "reload";
  if (!hadController || isLegacyTakeover) return "ignore";
  return "offer-reload";
}

/**
 * Decides whether a failed chunk import (`vite:preloadError`) may reload the page: yes, unless
 * the last such reload happened within {@link PRELOAD_RELOAD_WINDOW_MS} (no reload loop).
 * @param lastReloadAt - ms timestamp of the last preload-error reload, or null if none.
 */
export function shouldReloadAfterPreloadError(lastReloadAt: number | null, now: number): boolean {
  return lastReloadAt === null || now - lastReloadAt > PRELOAD_RELOAD_WINDOW_MS;
}

/**
 * Shows the pinned "New version available — Reload" toast once nothing is busy (a shell task or a
 * mini-app's `setBusy(true)`, state.ts); pinned so a later "Copied" or "Undo" toast does not make
 * the offer disappear, and in the background so it never takes the place of a visible Undo.
 */
function offerReload(reload: () => void): void {
  const offer = (): void => {
    showToast({ message: t("shell.update.available"), action: { label: t("shell.update.reload"), run: reload }, pinned: true, background: true });
  };
  if (isBusy()) document.addEventListener(IDLE_EVENT, offer, { once: true });
  else offer();
}

/**
 * Checks for a new version every hour and when the app comes back to the foreground, at most
 * once per {@link UPDATE_CHECK_MIN_GAP_MS} for the latter (quick app switches cost no requests).
 */
function scheduleUpdateChecks(swUrl: string, registration: UpdatableRegistration): void {
  let lastCheckAt = Date.now(); // registering has just checked
  const check = (): void => {
    lastCheckAt = Date.now();
    void checkForUpdate({ swUrl, registration, isOnline: () => navigator.onLine, fetchScript: (url, init) => fetch(url, init) });
  };
  setInterval(check, UPDATE_CHECK_INTERVAL_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Date.now() - lastCheckAt >= UPDATE_CHECK_MIN_GAP_MS) check();
  });
}

function readLastPreloadReload(): number | null {
  try {
    const value = Number(sessionStorage.getItem(PRELOAD_RELOAD_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null; // because blocked storage just means "no reload recorded"
  }
}

/**
 * After a deploy, GitHub Pages no longer has the old hashed chunks; a page still running the old
 * code fails on its next lazy import. Reload once to get the new HTML (pwa §5, vite.dev
 * "Load Error Handling"); a repeat within a minute falls through to the error screen.
 */
function handlePreloadErrors(): void {
  window.addEventListener("vite:preloadError", (event) => {
    // An optional chunk's failure goes to its caller, which goes on without it (optional-chunk.ts).
    if (isOptionalChunkFailure(event.payload)) return;
    if (!shouldReloadAfterPreloadError(readLastPreloadReload(), Date.now())) return;
    try {
      sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(Date.now()));
    } catch {
      return; // because without the guard a reload could loop forever: let the error surface
    }
    event.preventDefault(); // the reload replaces the failed import; don't show the error screen
    location.reload();
  });
}

/** What a tab remembers between service worker events. */
interface UpdateState {
  hadController: boolean;
  updateRequested: boolean;
  /** "checking" until Cache Storage answers; only the first controller change can be the take-over. */
  legacyTakeover: "checking" | "yes" | "no";
}

/** Reacts to each controller change of this tab (pwa §5 multi-tab; take-over from the 2025 worker). */
function watchControllerChange(state: UpdateState): void {
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    const action = controllerChangeAction({ ...state, isLegacyTakeover: state.legacyTakeover === "yes" });
    state.hadController = true;
    state.legacyTakeover = "no";
    switch (action) {
      case "reload":
        location.reload();
        break;
      case "offer-reload":
        // Another tab activated the new version; this tab still runs the old code.
        offerReload(() => { location.reload(); });
        break;
      case "ignore":
        break;
      default:
        break;
    }
  });
}

/** What the menu's "Check for updates" needs once the worker is registered. */
let manual: { readonly swUrl: string; readonly registration: ManualRegistration; readonly apply: () => void } | null = null;

/**
 * "Check for updates" (menu): asks the server now. A new version is applied at once — the page
 * reloads — unless a task is running; then the usual "Reload" offer waits for it to end.
 */
export async function checkNow(): Promise<void> {
  if (manual === null) {
    showToast({ message: t("shell.update.unavailable") });
    return;
  }
  const { swUrl, registration, apply } = manual;
  showToast({ message: t("shell.update.checking") });
  const result = await findUpdate({ swUrl, registration, isOnline: () => navigator.onLine, fetchScript: (url, init) => fetch(url, init) });
  if (result === "offline") showToast({ message: t("shell.update.offline"), tone: "error" });
  else if (result === "latest") showToast({ message: t("shell.update.latest", { version: app.version }) });
  else if (isBusy()) offerReload(apply);
  else {
    showToast({ message: t("shell.update.applying") });
    apply();
  }
}

/**
 * Registers the service worker and wires update prompts, periodic checks and stale-chunk recovery.
 * @param legacyNames - Cache Storage names of an older site at this address (app.config `legacyCacheNames`;
 *   this app has none on its own domain): the take-over from that site's worker offers no Reload
 */
export function initPwa(legacyNames: readonly string[] = app.legacyCacheNames ?? []): void {
  handlePreloadErrors();
  if (!("serviceWorker" in navigator)) return;
  const hadController = navigator.serviceWorker.controller !== null;
  const state: UpdateState = { hadController, updateRequested: false, legacyTakeover: hadController ? "checking" : "no" };
  if (hadController) {
    void hasLegacyCaches("caches" in globalThis ? caches : undefined, legacyNames).then((found) => {
      if (state.legacyTakeover === "checking") state.legacyTakeover = found ? "yes" : "no";
    });
  }
  const apply = (): void => {
    state.updateRequested = true;
    // A tab without a controller (opened with a hard reload) gets no controllerchange: the
    // new worker activates without it, so reload it directly once skip-waiting is sent.
    const isControlled = navigator.serviceWorker.controller !== null;
    void updateSW(true).then(() => {
      if (!isControlled) location.reload();
    });
  };
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      offerReload(apply);
    },
    onNeedReload() {
      // Intentionally empty: the default would reload EVERY open tab when one tab applies the
      // update; the controllerchange listener decides per tab instead (pwa §5 multi-tab).
    },
    onOfflineReady() {
      // background: it must not replace an Undo the person has just been offered (toast.ts).
      showToast({ message: t("shell.update.offlineReady"), background: true });
    },
    onRegisteredSW(swUrl, registration) {
      if (!registration) return;
      scheduleUpdateChecks(swUrl, registration);
      manual = { swUrl, registration, apply };
    },
    onRegisterError(error: unknown) {
      console.warn("Service worker registration failed", error);
    },
  });
  watchControllerChange(state);
}

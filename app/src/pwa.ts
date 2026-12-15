// src/pwa.ts — service worker registration and update handling (APP-STANDARD §1, pwa → pwa §5).
// Unlike forge pwa §5, a new version goes in by itself at the first natural break — a move between screens or inside a
// tool, the page out of sight, a fresh start, a screen left alone — never in the middle of work (Moni 2026-12-13/14/15,
// DECISIONS 2026-12-13, 2026-12-14, 2026-12-15; the rule: update-moment.ts, applied by pwa-moment.ts); a note says when
// it downloads and until then that it goes in by itself, never during a running task. A stale-chunk `vite:preloadError`
// after a deploy reloads once (not for an optional chunk).
import { registerSW } from "virtual:pwa-register";
import { app } from "./config.ts";
import { showToast } from "./ui/toast.ts";
import { reloadPage } from "./state.ts";
import { hasLegacyCaches } from "./legacy-caches.ts";
import { isOptionalChunkFailure, loadOptionalChunk } from "./optional-chunk.ts";
import { t } from "./i18n/index.ts";
import { type UpdatableRegistration, checkForUpdate } from "./pwa-check.ts";
import { trackInput } from "./input-track.ts";
import { joinTabs } from "./tab-presence.ts";
import { canHandOver } from "./page-state.ts";
import { watchDownloads } from "./pwa-download.ts";
import type { ManualCheckParts, applyAtSafeMoment, checkNow as checkNowWith, onDownloading, onNewVersion } from "./pwa-update.ts";

export { type UpdatableRegistration, type UpdateCheckOptions, checkForUpdate } from "./pwa-check.ts";

/** How often an open app asks the server for a new service worker (pwa §5: every 60 min). */
export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;
/** A return to the foreground checks again only if the last check is at least this old (5 min). */
export const UPDATE_CHECK_MIN_GAP_MS = 5 * 60 * 1000;
/** A second chunk-load failure within this window means the reload did not help: stop reloading. */
export const PRELOAD_RELOAD_WINDOW_MS = 60 * 1000;
const PRELOAD_RELOAD_KEY = `${app.id}:v1:preload-reload`;

/** What a tab does when its service worker controller changes. */
export type ControllerChangeAction = "reload" | "reload-when-safe" | "ignore";

/** Inputs of {@link controllerChangeAction}. */
export interface ControllerChangeState {
  readonly hadController: boolean;
  readonly updateRequested: boolean;
  /** This page runs the new code under the 2025 site's worker, which the new one just replaced. */
  readonly isLegacyTakeover: boolean;
}

/**
 * Decides how to react to `controllerchange`: reload at once when this tab asked for the update;
 * reload at a natural break (with the update note until then) when another tab activated a new version under it;
 * ignore the first install and the take-over from the 2025 worker (this page already is the new version).
 */
export function controllerChangeAction({ hadController, updateRequested, isLegacyTakeover }: ControllerChangeState): ControllerChangeAction {
  if (updateRequested) return "reload";
  if (!hadController || isLegacyTakeover) return "ignore";
  return "reload-when-safe";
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
    reloadPage();
  });
}

/**
 * The update code (pwa-update.ts): loaded when a new version waits or "Check for updates" is tapped, so Home's first
 * load never carries it. An optional chunk (optional-chunk.ts): undefined when it did not arrive, and never a reload —
 * offline on a first visit that reload would land on the browser's error page, and in a tab without a controller after
 * a deploy it would reload with no tap.
 */
const loadUpdate = (): Promise<UpdateModule | undefined> => loadOptionalChunk("pwa-update", () => import("./pwa-update.ts"));

/** What pwa.ts uses of pwa-update.ts. */
interface UpdateModule {
  readonly applyAtSafeMoment: typeof applyAtSafeMoment;
  readonly onNewVersion: typeof onNewVersion;
  readonly onDownloading: typeof onDownloading;
  readonly checkNow: typeof checkNowWith;
}

/** Runs `use` with the update code once it is loaded. */
function withUpdate(use: (update: UpdateModule) => void): void {
  void loadUpdate().then((update) => {
    if (update) {
      use(update);
      return;
    }
    // The chunk is precached by the worker that waits to be replaced: a failure here is a broken install, and the next
    // start (under the new worker) has the update anyway — logged for the report dialog.
    console.error("The update code did not load");
  });
}

/** What "Check for updates" needs once the worker is registered. */
let manual: ManualCheckParts | null = null;

/** Menu → Check for updates (pwa-update.ts `checkNow`); without its code (offline on a first visit) it says so. */
export async function checkNow(): Promise<void> {
  const update = await loadUpdate();
  if (update === undefined) {
    showToast({ message: t("shell.update.offline"), tone: "error" });
    return;
  }
  await update.checkNow(manual);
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
        reloadPage();
        break;
      case "reload-when-safe":
        // Another tab activated the new version; this tab still runs the old code: the same safe-moment rule.
        withUpdate((update) => { update.applyAtSafeMoment({ apply: reloadPage, abandon: () => undefined }, "this-tab"); });
        break;
      case "ignore":
        break;
      default:
        break;
    }
  });
}

/**
 * Registers the service worker and wires update prompts, periodic checks and stale-chunk recovery.
 * @param legacyNames - Cache Storage names of an older site at this address (app.config `legacyCacheNames`;
 *   this app has none on its own domain): the take-over from that site's worker offers no update
 */
export function initPwa(legacyNames: readonly string[] = app.legacyCacheNames ?? []): void {
  handlePreloadErrors();
  trackInput();
  if (!("serviceWorker" in navigator)) return;
  joinTabs(canHandOver); // answers other tabs that ask before an automatic update (tab-presence.ts)
  // A version downloaded in an earlier visit waits already: it goes in at the start, whatever the first taps do.
  const waitedAtStart = navigator.serviceWorker.getRegistration().then((found) => found?.waiting != null, () => false);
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
      if (!isControlled) reloadPage();
    });
  };
  // A taken move that fell back to this page: a late controllerchange then waits for a safe moment, never reloads at once.
  const abandon = (): void => { state.updateRequested = false; };
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      void waitedAtStart.then((isWaitingFromStart) => {
        withUpdate((update) => { update.onNewVersion({ apply, abandon, waiting: manual?.registration.waiting ?? null, isWaitingFromStart }); });
      });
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
      manual = { swUrl, registration, apply, abandon };
      const isControlled = (): boolean => navigator.serviceWorker.controller !== null;
      watchDownloads(registration, { isControlled, onDownload: (worker) => { withUpdate((update) => { void update.onDownloading(worker); }); } });
    },
    onRegisterError(error: unknown) {
      console.warn("Service worker registration failed", error);
    },
  });
  watchControllerChange(state);
}

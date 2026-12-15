// Unit tests for pwa.ts (pwa → pwa §5): update helpers and the initPwa wiring — periodic and
// foreground checks, multi-tab controller change, reload-once after a stale chunk. Browser globals
// are small stubs; the plugin's registerSW and the toast are mocked.
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import type { RegisterSWOptions } from "vite-plugin-pwa/types";

const updateSW = vi.fn<(reload?: boolean) => Promise<void>>(() => Promise.resolve());
vi.mock("virtual:pwa-register", () => ({ registerSW: vi.fn(() => updateSW) }));
vi.mock("./ui/toast.ts", () => ({ showToast: vi.fn(), clearPinned: vi.fn() }));
// The update rule has its own tests (update-moment.test.ts, pwa-moment.test.ts): here it answers what the test says.
const moment = vi.hoisted(() => ({ isSafe: false }));
vi.mock("./pwa-moment.ts", () => ({
  trackInput: vi.fn(),
  applyWhenSafe: vi.fn(({ apply, offer }: { apply: (cause: string) => void; offer: (note: string) => void }) => {
    if (moment.isSafe) apply("moment");
    else offer("by-itself");
    return () => undefined;
  }),
}));
vi.mock("./page-state.ts", () => ({ canHandOver: () => false, isImmersive: () => false }));
vi.mock("./i18n/index.ts", () => ({ t: (key: string) => key, getLanguage: () => "en" }));
// Whether other tabs are open is asked inside applyWhenSafe (mocked above; tab-presence.test.ts has its own tests).
vi.mock("./tab-presence.ts", () => ({ joinTabs: vi.fn(), askOtherTabs: vi.fn(() => Promise.resolve("alone")) }));

const { registerSW } = await import("virtual:pwa-register");
const { showToast } = await import("./ui/toast.ts");
const pwa = await import("./pwa.ts");
const { setBusy } = await import("./state.ts");
const { applyWhenSafe } = await import("./pwa-moment.ts");
const { checkForUpdate, controllerChangeAction, shouldReloadAfterPreloadError, initPwa } = pwa;

function registration(installing: boolean): EventTarget & { installing: ServiceWorker | null; update: Mock<() => Promise<void>> } {
  // because only "is something installing" (and its install state) matters here, not a real ServiceWorker
  return Object.assign(new EventTarget(), { installing: installing ? ({ state: "installing" } as unknown as ServiceWorker) : null, update: vi.fn(() => Promise.resolve()) });
}

function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const items = new Map<string, string>();
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => { items.set(key, value); } };
}

interface StartOptions {
  controlled?: boolean;
  storage?: Pick<Storage, "getItem" | "setItem">;
  /** Cache Storage names; omitted = no Cache Storage at all. */
  cacheNames?: Promise<string[]>;
  /** Cache names of an older site at this address (initPwa's parameter); omitted = the app's own config. */
  legacyNames?: readonly string[];
  /** A new version already waited when the page loaded. */
  waitingAtStart?: boolean;
}

/** Stubs window, document, navigator, location, sessionStorage and caches, then runs initPwa(). */
function start({ controlled = true, storage = memoryStorage(), cacheNames, legacyNames, waitingAtStart = false }: StartOptions = {}) {
  const win = new EventTarget();
  // No outlet: input-track.ts looks for one to note when a tool's screen is ready.
  const doc = Object.assign(new EventTarget(), { visibilityState: "visible", querySelector: () => null });
  const getRegistration = (): Promise<{ waiting: object | null }> => Promise.resolve({ waiting: waitingAtStart ? {} : null });
  const serviceWorker = Object.assign(new EventTarget(), { controller: controlled ? {} : null, getRegistration });
  const reload = vi.fn();
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", doc);
  vi.stubGlobal("navigator", { serviceWorker, onLine: true });
  vi.stubGlobal("location", { reload });
  vi.stubGlobal("sessionStorage", storage);
  if (cacheNames) vi.stubGlobal("caches", { keys: () => cacheNames });
  if (legacyNames) initPwa(legacyNames);
  else initPwa();
  const options: RegisterSWOptions | undefined = vi.mocked(registerSW).mock.calls.at(-1)?.[0];
  if (!options) throw new Error("initPwa() did not call registerSW()");
  return { win, doc, serviceWorker, reload, options };
}

/** Waits until every pending promise callback has run (a macrotask runs after all microtasks). */
function settle(): Promise<void> {
  return new Promise((resolve) => { setTimeout(resolve, 0); });
}

/** Waits until the update code (pwa-update.ts, loaded on demand) has run its part. */
async function loaded(): Promise<void> {
  await import("./pwa-update.ts");
  await settle();
}

/** Runs the action of the last toast shown (the note's Update now button). */
function tapLastToastAction(): void {
  vi.mocked(showToast).mock.calls.at(-1)?.[0].action?.run();
}

afterEach(() => {
  moment.isSafe = false;
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("checkForUpdate", () => {
  it("fetches the script uncached and calls update() on 200", async () => {
    const reg = registration(false);
    const fetchScript = vi.fn(() => Promise.resolve({ status: 200 }));
    await expect(checkForUpdate({ swUrl: "/app/sw.js", registration: reg, isOnline: () => true, fetchScript })).resolves.toBe(true);
    expect(fetchScript).toHaveBeenCalledWith("/app/sw.js", expect.objectContaining({ cache: "no-store" }));
    expect(reg.update).toHaveBeenCalledOnce();
  });
  it("skips while a new worker is installing", async () => {
    const reg = registration(true);
    const fetchScript = vi.fn(() => Promise.resolve({ status: 200 }));
    await expect(checkForUpdate({ swUrl: "sw.js", registration: reg, isOnline: () => true, fetchScript })).resolves.toBe(false);
    expect(fetchScript).not.toHaveBeenCalled();
  });
  it("skips offline", async () => {
    const reg = registration(false);
    const fetchScript = vi.fn(() => Promise.resolve({ status: 200 }));
    await expect(checkForUpdate({ swUrl: "sw.js", registration: reg, isOnline: () => false, fetchScript })).resolves.toBe(false);
    expect(fetchScript).not.toHaveBeenCalled();
  });
  it("does not update when the script answers 404 or the fetch fails", async () => {
    const reg = registration(false);
    await expect(checkForUpdate({ swUrl: "sw.js", registration: reg, isOnline: () => true, fetchScript: () => Promise.resolve({ status: 404 }) })).resolves.toBe(false);
    await expect(checkForUpdate({ swUrl: "sw.js", registration: reg, isOnline: () => true, fetchScript: () => Promise.reject(new TypeError("offline")) })).resolves.toBe(false);
    expect(reg.update).not.toHaveBeenCalled();
  });
});

describe("controllerChangeAction", () => {
  it("reloads only the tab that asked for the update", () => {
    expect(controllerChangeAction({ hadController: true, updateRequested: true, isLegacyTakeover: false })).toBe("reload");
  });
  it("reloads at a safe moment when another tab activated the new version", () => {
    expect(controllerChangeAction({ hadController: true, updateRequested: false, isLegacyTakeover: false })).toBe("reload-when-safe");
  });
  it("ignores the first service worker taking control", () => {
    expect(controllerChangeAction({ hadController: false, updateRequested: false, isLegacyTakeover: false })).toBe("ignore");
  });
  it("ignores the take-over from the 2025 worker (this page already runs the new version)", () => {
    expect(controllerChangeAction({ hadController: true, updateRequested: false, isLegacyTakeover: true })).toBe("ignore");
  });
  it("still reloads a tab that asked for the update", () => {
    expect(controllerChangeAction({ hadController: true, updateRequested: true, isLegacyTakeover: true })).toBe("reload");
  });
});

describe("shouldReloadAfterPreloadError", () => {
  it("reloads the first time", () => {
    expect(shouldReloadAfterPreloadError(null, 1_000)).toBe(true);
  });
  it("does not reload again right after a reload (no loop)", () => {
    expect(shouldReloadAfterPreloadError(1_000, 1_000 + pwa.PRELOAD_RELOAD_WINDOW_MS)).toBe(false);
  });
  it("reloads again for a later deploy in the same session", () => {
    expect(shouldReloadAfterPreloadError(1_000, 1_001 + pwa.PRELOAD_RELOAD_WINDOW_MS)).toBe(true);
  });
});

describe("initPwa: updates", () => {
  it("replaces the plugin's reload-every-tab default with a no-op", () => {
    const { options, reload } = start();
    expect(options.onNeedReload).toBeTypeOf("function");
    options.onNeedReload?.();
    expect(reload).not.toHaveBeenCalled();
  });
  it("Update now in this tab applies the update and reloads on controllerchange", async () => {
    const { options, serviceWorker, reload } = start();
    options.onNeedRefresh?.();
    await loaded();
    expect(vi.mocked(showToast)).toHaveBeenLastCalledWith(expect.objectContaining({ pinned: true }));
    tapLastToastAction();
    expect(updateSW).toHaveBeenCalledWith(true);
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    await loaded();
    expect(reload).toHaveBeenCalledOnce();
  });
  it("an update found while a mini-app is busy is offered only once it is idle (context.shell.setBusy)", async () => {
    const { options } = start();
    const miniApp = Symbol("mini-app");
    setBusy(miniApp, true);
    options.onNeedRefresh?.();
    await loaded();
    expect(vi.mocked(showToast)).not.toHaveBeenCalled();
    setBusy(miniApp, false);
    expect(vi.mocked(showToast)).toHaveBeenCalledOnce();
    expect(vi.mocked(showToast)).toHaveBeenLastCalledWith(expect.objectContaining({ pinned: true }));
  });
  it("another tab's update, not at a natural break: only the note here", async () => {
    const { serviceWorker, reload } = start();
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    await loaded();
    expect(reload).not.toHaveBeenCalled();
    expect(vi.mocked(showToast)).toHaveBeenLastCalledWith(expect.objectContaining({ pinned: true }));
    tapLastToastAction();
    expect(reload).toHaveBeenCalledOnce();
  });
  it("another tab's update at a safe moment: this tab reloads by itself, no note (DECISIONS 2026-12-13)", async () => {
    moment.isSafe = true;
    const { serviceWorker, reload } = start();
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    await loaded();
    expect(reload).toHaveBeenCalledOnce();
    expect(vi.mocked(showToast)).not.toHaveBeenCalled();
  });
  it("a new version at a safe moment goes in by itself: skip waiting, then the reload on controllerchange", async () => {
    moment.isSafe = true;
    const { options, serviceWorker, reload } = start();
    options.onNeedRefresh?.();
    await loaded();
    expect(updateSW).toHaveBeenCalledWith(true);
    expect(vi.mocked(showToast)).not.toHaveBeenCalled();
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    await loaded();
    expect(reload).toHaveBeenCalledOnce();
  });
  it("a taken move that fell back to this page: a late controllerchange waits for a safe moment, it does not reload at once", async () => {
    const { options, serviceWorker, reload } = start();
    options.onNeedRefresh?.();
    await loaded();
    const wait = vi.mocked(applyWhenSafe).mock.lastCall?.[0];
    wait?.apply("move"); // skip waiting is sent …
    expect(updateSW).toHaveBeenCalledWith(true);
    wait?.abandon(); // … but nothing reloaded within MOVE_FALLBACK_MS: the move happened in this page
    serviceWorker.dispatchEvent(new Event("controllerchange")); // the worker switches late, maybe mid-typing
    await loaded();
    expect(reload).not.toHaveBeenCalled();
    expect(vi.mocked(applyWhenSafe)).toHaveBeenLastCalledWith(expect.objectContaining({ scope: "this-tab" }));
  });
  it("the first service worker taking control does nothing", async () => {
    const { serviceWorker, reload } = start({ controlled: false });
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    await loaded();
    expect(reload).not.toHaveBeenCalled();
    expect(vi.mocked(showToast)).not.toHaveBeenCalled();
  });
  it("a page loaded under an older site's worker: its take-over offers nothing, a later update does", async () => {
    const { serviceWorker, reload } = start({ cacheNames: Promise.resolve(["quizzard-complete-icons-2025"]), legacyNames: ["quizzard-complete-icons-2025"] });
    await settle(); // the Cache Storage answer arrives
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    await loaded();
    expect(vi.mocked(showToast)).not.toHaveBeenCalled();
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    await loaded();
    expect(vi.mocked(showToast)).toHaveBeenLastCalledWith(expect.objectContaining({ pinned: true }));
    expect(reload).not.toHaveBeenCalled();
  });
  it("this app lists no older site: a cache with an old name changes nothing, every update is offered", async () => {
    const { serviceWorker } = start({ cacheNames: Promise.resolve(["quizzard-complete-icons-2025"]) });
    await settle();
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    await loaded();
    expect(vi.mocked(showToast)).toHaveBeenLastCalledWith(expect.objectContaining({ pinned: true }));
  });
  it("a Cache Storage answer after the first controller change never silences a later update", async () => {
    let answer: (names: string[]) => void = () => undefined;
    const { serviceWorker } = start({ cacheNames: new Promise((resolve) => { answer = resolve; }), legacyNames: ["quizzard-complete-icons-2025"] });
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    await loaded();
    expect(vi.mocked(showToast)).toHaveBeenCalledOnce();
    answer(["quizzard-complete-icons-2025"]);
    await settle();
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    await loaded();
    expect(vi.mocked(showToast)).toHaveBeenCalledTimes(2);
  });
  it("a version that already waited when the page loaded is passed on as such (it goes in whatever the first taps do)", async () => {
    const { options } = start({ waitingAtStart: true });
    options.onNeedRefresh?.();
    await loaded();
    expect(vi.mocked(applyWhenSafe)).toHaveBeenLastCalledWith(expect.objectContaining({ scope: "all-tabs", isWaitingFromStart: true }));
  });
  it("a version found during this visit is not", async () => {
    const { options } = start();
    options.onNeedRefresh?.();
    await loaded();
    expect(vi.mocked(applyWhenSafe)).toHaveBeenLastCalledWith(expect.objectContaining({ isWaitingFromStart: false }));
  });
  it("a tab without a controller (hard reload) reloads directly after Update now", async () => {
    const { options, reload } = start({ controlled: false });
    options.onNeedRefresh?.();
    await loaded();
    tapLastToastAction();
    await vi.waitFor(() => { expect(reload).toHaveBeenCalledOnce(); });
    expect(updateSW).toHaveBeenCalledWith(true);
  });
});

describe("initPwa: update checks", () => {
  it("registers one hourly interval and one visibility listener", () => {
    const { options, doc } = start();
    const interval = vi.spyOn(globalThis, "setInterval");
    const listen = vi.spyOn(doc, "addEventListener");
    // because the checks only read installing/update(), not a full registration
    options.onRegisteredSW?.("sw.js", registration(false) as unknown as ServiceWorkerRegistration);
    expect(interval).toHaveBeenCalledOnce();
    expect(interval).toHaveBeenCalledWith(expect.any(Function), pwa.UPDATE_CHECK_INTERVAL_MS);
    expect(listen.mock.calls.filter(([type]) => type === "visibilitychange")).toHaveLength(1);
  });
  it("checks on return to the foreground at most every 5 minutes, and every hour", () => {
    vi.useFakeTimers();
    const fetchScript = vi.fn(() => Promise.resolve({ status: 200 }));
    const { options, doc } = start();
    vi.stubGlobal("fetch", fetchScript);
    options.onRegisteredSW?.("sw.js", registration(false) as unknown as ServiceWorkerRegistration);
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(fetchScript).not.toHaveBeenCalled();
    vi.advanceTimersByTime(pwa.UPDATE_CHECK_MIN_GAP_MS);
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(fetchScript).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(pwa.UPDATE_CHECK_INTERVAL_MS);
    expect(fetchScript).toHaveBeenCalledTimes(2);
  });
});

describe("initPwa: a new version downloading (DECISIONS 2026-12-15)", () => {
  const DOWNLOADING = "A new version is downloading. It installs by itself.";
  it("a check finds it under a controlled page: one background note, also over a tool; the same download says it once", async () => {
    const { options } = start();
    const found = registration(false);
    options.onRegisteredSW?.("sw.js", found as unknown as ServiceWorkerRegistration);
    found.installing = { state: "installing" } as unknown as ServiceWorker;
    found.dispatchEvent(new Event("updatefound"));
    found.dispatchEvent(new Event("updatefound"));
    await loaded();
    expect(showToast).toHaveBeenCalledOnce();
    const { isCurrent, ...note } = vi.mocked(showToast).mock.calls[0]?.[0] ?? { message: "" };
    expect(note).toEqual({ message: DOWNLOADING, background: true, overTools: true });
    expect(isCurrent).toBeTypeOf("function");
  });
  it("the first install (no controller) says nothing", async () => {
    const { options } = start({ controlled: false });
    options.onRegisteredSW?.("sw.js", registration(true) as unknown as ServiceWorkerRegistration);
    await loaded();
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe("initPwa: stale chunk after a deploy (vite:preloadError)", () => {
  const preloadError = (): Event => new Event("vite:preloadError", { cancelable: true });

  it("reloads once, then lets a repeat reach the error screen", () => {
    const { win, reload } = start();
    const first = preloadError();
    win.dispatchEvent(first);
    expect(first.defaultPrevented).toBe(true);
    const second = preloadError();
    win.dispatchEvent(second);
    expect(second.defaultPrevented).toBe(false);
    expect(reload).toHaveBeenCalledOnce();
  });
  it("never reloads when sessionStorage throws (no guard, no loop)", () => {
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    const { win, reload } = start({ storage: blocked });
    const event = preloadError();
    win.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});

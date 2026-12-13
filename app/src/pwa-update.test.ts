// @vitest-environment jsdom
// Unit tests for pwa-update.ts: what "Check for updates" does when a new version already waits (another tab's Reload
// note), and that the late `waiting` report of a version the check applied starts nothing more (code review 2026-12-13).
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ManualCheckParts } from "./pwa-update.ts";

vi.mock("./ui/toast.ts", () => ({ showToast: vi.fn(), clearPinned: vi.fn() }));
vi.mock("./i18n/index.ts", () => ({ t: (key: string) => key, getLanguage: () => "en" }));
// The safe-moment rule has its own tests (pwa-moment.test.ts): here the moment is never safe, so the Reload note shows.
vi.mock("./pwa-moment.ts", () => ({
  applyWhenSafe: vi.fn((_apply: () => void, offer: () => void) => {
    offer();
    return () => undefined;
  }),
}));

/** A fresh copy of the update code (its state is per page) and of the mocks it uses. */
async function fresh() {
  vi.resetModules();
  const update = await import("./pwa-update.ts");
  const { showToast, clearPinned } = await import("./ui/toast.ts");
  const { applyWhenSafe } = await import("./pwa-moment.ts");
  const { setBusy } = await import("./state.ts");
  return { ...update, showToast: vi.mocked(showToast), clearPinned: vi.mocked(clearPinned), applyWhenSafe: vi.mocked(applyWhenSafe), setBusy };
}

/** Parts of "Check for updates": a registration with this waiting worker (or none) and nothing downloading. */
function manualParts(waiting: object | null) {
  const registration = { waiting, installing: null, update: vi.fn(() => Promise.resolve()) };
  const apply = vi.fn();
  // because the check reads only waiting/installing/update(), not a full ServiceWorkerRegistration
  const parts = { swUrl: "sw.js", registration, apply } as unknown as ManualCheckParts;
  return { parts, registration, apply };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("checkNow while a new version already waits", () => {
  it("another tab put it in (the Reload note is pinned): the tap reloads — no check, no 'latest', the note is not dropped", async () => {
    const { applyAtSafeMoment, checkNow, showToast, clearPinned } = await fresh();
    const reload = vi.fn();
    applyAtSafeMoment(reload, "this-tab");
    expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ message: "shell.update.available", pinned: true }));
    const { parts, registration } = manualParts(null);
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200 })));
    await checkNow(parts);
    expect(registration.update).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalledWith(expect.objectContaining({ message: "shell.update.latest" }));
    expect(clearPinned).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
  });
  it("while a task runs: the tap shows the Reload note again and does not reload", async () => {
    const { applyAtSafeMoment, checkNow, showToast, setBusy } = await fresh();
    const reload = vi.fn();
    const task = Symbol("task");
    setBusy(task, true);
    applyAtSafeMoment(reload, "this-tab");
    expect(showToast).not.toHaveBeenCalled(); // the note waits for the task
    await checkNow(manualParts(null).parts);
    expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ message: "shell.update.available", pinned: true }));
    expect(reload).not.toHaveBeenCalled();
    setBusy(task, false);
  });
});

describe("a version 'Check for updates' found", () => {
  it("goes in at once; its late 'waiting' report starts nothing more (no second note, no loop-guard mark)", async () => {
    const { checkNow, onNewVersion, showToast, applyWhenSafe } = await fresh();
    const worker = {};
    const { parts, apply } = manualParts(worker);
    await checkNow(parts);
    expect(apply).toHaveBeenCalledOnce();
    expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ message: "shell.update.applying" }));
    const toasts = showToast.mock.calls.length;
    onNewVersion(apply, worker); // workbox-window's `waiting`, ~200 ms after `installed`, for the same worker
    expect(applyWhenSafe).not.toHaveBeenCalled(); // the loop-guard mark is written only there
    expect(showToast).toHaveBeenCalledTimes(toasts);
    expect(apply).toHaveBeenCalledOnce();
  });
  it("a later, different waiting worker still goes the safe-moment way, for every tab", async () => {
    const { checkNow, onNewVersion, applyWhenSafe } = await fresh();
    const { parts, apply } = manualParts({});
    await checkNow(parts);
    onNewVersion(apply, {});
    expect(applyWhenSafe).toHaveBeenCalledOnce();
    expect(applyWhenSafe).toHaveBeenLastCalledWith(apply, expect.any(Function), "all-tabs");
  });
});

describe("a download that stalls", () => {
  it("the pinned 'Downloading…' note goes and a true note says the version comes later; a late install still goes the safe-moment way", async () => {
    vi.useFakeTimers();
    const { checkNow, onNewVersion, showToast, clearPinned, applyWhenSafe } = await fresh();
    const installing = { state: "installing", addEventListener: vi.fn() };
    const registration = { waiting: null, installing, update: vi.fn(() => Promise.resolve()) };
    const apply = vi.fn();
    // because the check reads only waiting/installing/update(), not a full ServiceWorkerRegistration
    const checking = checkNow({ swUrl: "sw.js", registration, apply } as unknown as ManualCheckParts);
    expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ message: "shell.update.downloading", pinned: true }));
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    await checking;
    vi.useRealTimers();
    expect(clearPinned).toHaveBeenCalledOnce();
    expect(showToast).toHaveBeenLastCalledWith({ message: "The download is taking long — the new version comes once it is ready" });
    expect(apply).not.toHaveBeenCalled();
    onNewVersion(apply, {}); // it installs after all
    expect(applyWhenSafe).toHaveBeenCalledOnce();
  });
});

// @vitest-environment jsdom
// Unit tests for pwa-update.ts: the note of a waiting version and its words, what "Check for updates" does when a new
// version already waits (its note is pinned), and that the late `waiting` report of a version the check applied starts
// nothing more (code review 2026-12-13).
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ManualCheckParts } from "./pwa-update.ts";

vi.mock("./ui/toast.ts", () => ({ showToast: vi.fn(), clearPinned: vi.fn() }));
vi.mock("./i18n/index.ts", () => ({ t: (key: string) => key, getLanguage: () => "en" }));
// The update rule has its own tests (pwa-moment.test.ts): here no break comes, and the note says it goes in by itself.
vi.mock("./pwa-moment.ts", () => ({
  applyWhenSafe: vi.fn(({ offer }: { offer: (note: string) => void }) => {
    offer("soon");
    return () => undefined;
  }),
}));

const SOON = "A new version is ready. It installs by itself in a moment.";
const TAP = "A new version is ready. Tap Update now to install it.";

/** How a tab takes a version, with spies. */
const takeWith = (apply = vi.fn()) => ({ apply, abandon: vi.fn() });

/** A fresh copy of the update code (its state is per page) and of the mocks it uses. */
async function fresh() {
  vi.resetModules();
  const update = await import("./pwa-update.ts");
  const { showToast, clearPinned } = await import("./ui/toast.ts");
  const { applyWhenSafe } = await import("./pwa-moment.ts");
  const { holdUpdates, setBusy } = await import("./state.ts");
  return { ...update, showToast: vi.mocked(showToast), clearPinned: vi.mocked(clearPinned), applyWhenSafe: vi.mocked(applyWhenSafe), holdUpdates, setBusy };
}

/** Parts of "Check for updates": a registration with this waiting worker (or none) and nothing downloading. */
function manualParts(waiting: object | null) {
  const registration = { waiting, installing: null, update: vi.fn(() => Promise.resolve()) };
  const apply = vi.fn();
  // because the check reads only waiting/installing/update(), not a full ServiceWorkerRegistration
  const parts = { swUrl: "sw.js", registration, apply, abandon: vi.fn() } as unknown as ManualCheckParts;
  return { parts, registration, apply };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

/** Puts a played quiz on show (`[data-immersive]` in the outlet); returns the outlet to remove. */
function playedQuiz(): HTMLElement {
  const outlet = document.createElement("main");
  outlet.setAttribute("data-outlet", "");
  const stage = document.createElement("section");
  stage.setAttribute("data-immersive", "");
  outlet.append(stage);
  document.body.append(outlet);
  return outlet;
}

/** {@link fresh}, with the update chunk's words. */
async function freshWithTexts() {
  const fresher = await fresh();
  const { updateTexts } = await import("./pwa-update-texts.ts");
  return { ...fresher, updateTexts };
}

describe("checkNow while a new version already waits", () => {
  it("another tab put it in (the note is pinned): the tap reloads — no check, no 'latest', the note is not dropped", async () => {
    const { applyAtSafeMoment, checkNow, showToast, clearPinned } = await fresh();
    const reload = vi.fn();
    applyAtSafeMoment(takeWith(reload), "this-tab");
    expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ message: SOON, pinned: true }));
    expect(showToast.mock.lastCall?.[0].action?.label).toBe("Update now");
    const { parts, registration } = manualParts(null);
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200 })));
    await checkNow(parts);
    expect(registration.update).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalledWith(expect.objectContaining({ message: "shell.update.latest" }));
    expect(clearPinned).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
  });
  it("while a task runs: the tap shows the note again and does not reload", async () => {
    const { applyAtSafeMoment, checkNow, showToast, setBusy } = await fresh();
    const reload = vi.fn();
    const task = Symbol("task");
    setBusy(task, true);
    applyAtSafeMoment(takeWith(reload), "this-tab");
    expect(showToast).not.toHaveBeenCalled(); // the note waits for the task
    await checkNow(manualParts(null).parts);
    expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ message: SOON, pinned: true }));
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
    onNewVersion({ apply, abandon: vi.fn(), waiting: worker, isWaitingFromStart: false }); // workbox-window's `waiting`, ~200 ms after `installed`, for the same worker
    expect(applyWhenSafe).not.toHaveBeenCalled(); // the loop-guard mark is written only there
    expect(showToast).toHaveBeenCalledTimes(toasts);
    expect(apply).toHaveBeenCalledOnce();
  });
  it("while an export holds updates off: the found version waits for the next break with its note, no reload", async () => {
    const { checkNow, holdUpdates, showToast, applyWhenSafe } = await fresh();
    const release = holdUpdates();
    const { parts, apply } = manualParts({});
    await checkNow(parts);
    expect(apply).not.toHaveBeenCalled();
    expect(applyWhenSafe).toHaveBeenLastCalledWith(expect.objectContaining({ scope: "all-tabs" }));
    expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ message: SOON, pinned: true }));
    await checkNow(parts); // a second tap while it still runs shows the note again
    expect(apply).not.toHaveBeenCalled();
    release();
  });
  it("a later, different waiting worker still goes the safe-moment way, for every tab", async () => {
    const { checkNow, onNewVersion, applyWhenSafe } = await fresh();
    const { parts, apply } = manualParts({});
    await checkNow(parts);
    onNewVersion({ apply, abandon: vi.fn(), waiting: {}, isWaitingFromStart: true });
    expect(applyWhenSafe).toHaveBeenCalledOnce();
    expect(applyWhenSafe).toHaveBeenLastCalledWith(expect.objectContaining({ scope: "all-tabs", isWaitingFromStart: true }));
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
    const checking = checkNow({ swUrl: "sw.js", registration, apply, abandon: vi.fn() } as unknown as ManualCheckParts);
    expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ message: "shell.update.downloading", pinned: true }));
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    await checking;
    vi.useRealTimers();
    expect(clearPinned).toHaveBeenCalledOnce();
    expect(showToast).toHaveBeenLastCalledWith({ message: "The download is taking long — the new version comes once it is ready" });
    expect(apply).not.toHaveBeenCalled();
    onNewVersion({ apply, abandon: vi.fn(), waiting: {}, isWaitingFromStart: false }); // it installs after all
    expect(applyWhenSafe).toHaveBeenCalledOnce();
  });
});

describe("the note of a waiting version", () => {
  it("says what happens, in the page's language; its button takes the version now", async () => {
    const { applyAtSafeMoment, showToast, applyWhenSafe } = await fresh();
    const apply = vi.fn();
    applyAtSafeMoment(takeWith(apply), "all-tabs");
    const { offer } = applyWhenSafe.mock.calls[0]?.[0] ?? { offer: () => undefined };
    offer("other-tabs");
    expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ message: "A new version is ready. Close the other Quizmage tabs or windows, or tap Update now.", pinned: true, background: true }));
    offer("tap");
    expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ message: TAP }));
    offer("soon");
    expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ message: "A new version is ready. It installs by itself in a moment." }));
    showToast.mock.lastCall?.[0].action?.run();
    expect(apply).toHaveBeenCalledOnce();
  });
  it("a version a move takes says so, as its target opens a moment late; another break goes in without a word", async () => {
    const { applyAtSafeMoment, showToast, applyWhenSafe } = await fresh();
    const apply = vi.fn();
    applyAtSafeMoment(takeWith(apply), "all-tabs");
    const options = applyWhenSafe.mock.calls[0]?.[0];
    showToast.mockClear();
    options?.apply("moment");
    expect(showToast).not.toHaveBeenCalled();
    options?.apply("move");
    expect(showToast).toHaveBeenLastCalledWith({ message: "shell.update.applying" });
    expect(apply).toHaveBeenCalledTimes(2);
  });
  it("gives the update rule how to give up a request (a taken move that fell back to this page)", async () => {
    const { applyAtSafeMoment, applyWhenSafe } = await fresh();
    const take = takeWith();
    applyAtSafeMoment(take, "all-tabs");
    expect(applyWhenSafe).toHaveBeenLastCalledWith(expect.objectContaining({ abandon: take.abandon }));
  });
  it("a note that waits for a busy task is dropped when a newer version replaces the wait: only the newer one shows", async () => {
    const { applyAtSafeMoment, showToast, setBusy } = await fresh();
    const task = Symbol("task");
    setBusy(task, true);
    const older = takeWith();
    const newer = takeWith();
    applyAtSafeMoment(older, "all-tabs");
    applyAtSafeMoment(newer, "all-tabs");
    expect(showToast).not.toHaveBeenCalled();
    setBusy(task, false);
    expect(showToast).toHaveBeenCalledOnce();
    showToast.mock.lastCall?.[0].action?.run();
    expect(newer.apply).toHaveBeenCalledOnce();
    expect(older.apply).not.toHaveBeenCalled();
  });
});

describe("the note's words", () => {
  // Changed 2026-12-15: a tool's quiet time takes it in a moment too; "… when you leave this screen" came back after the
  // code review for a screen whose update hold keeps it out (update-note.ts `noteFor`); changed after the second review
  // to "once you are done here": a timed hold (a download's minute) ends on the same screen, and so does the reload.
  it("are the agreed sentences in every language (DECISIONS 2026-12-14, code review; 2026-12-15)", async () => {
    const { updateTexts } = await import("./pwa-update-texts.ts");
    expect(updateTexts.en.notes).toEqual({
      soon: SOON,
      held: "A new version is ready. It installs by itself once you are done here.",
      "other-tabs": "A new version is ready. Close the other Quizmage tabs or windows, or tap Update now.",
      tap: TAP,
    });
    expect(updateTexts.bg.notes).toEqual({
      soon: "Има нова версия. Ще се инсталира сама след малко.",
      held: "Има нова версия. Ще се инсталира сама, щом приключите тук.",
      "other-tabs": "Има нова версия. Затворете другите раздели или прозорци с Quizmage или натиснете „Обнови сега“.",
      tap: "Има нова версия. Натиснете „Обнови сега“, за да я инсталирате.",
    });
    expect(updateTexts.de.notes).toEqual({
      soon: "Eine neue Version ist bereit. Sie wird gleich automatisch installiert.",
      held: "Eine neue Version ist bereit. Sie wird automatisch installiert, sobald du hier fertig bist.",
      "other-tabs": "Eine neue Version ist bereit. Schließ die anderen Quizmage-Tabs oder -Fenster oder tippe auf „Jetzt aktualisieren“.",
      tap: "Eine neue Version ist bereit. Tippe auf „Jetzt aktualisieren“, um sie zu installieren.",
    });
  });
});

describe("the note of a download", () => {
  /** A worker in the given install state. */
  const worker = (state: ServiceWorkerState) => ({ state });
  const DOWNLOADING = "A new version is downloading. It installs by itself.";
  const DOWNLOADING_TAP = "A new version is downloading. Once it is ready, tap Update now.";
  /** The app's other tabs as the ask finds them. */
  const tabs = (presence: "alone" | "others" | "unknown") => () => Promise.resolve(presence);
  it("says so in the background, over tools too (it never replaces an Undo)", async () => {
    const { onDownloading, showToast } = await fresh();
    const installing = { state: "installing" as ServiceWorkerState };
    await onDownloading(installing, tabs("alone"));
    expect(showToast).toHaveBeenCalledOnce();
    const { isCurrent, ...note } = showToast.mock.calls[0]?.[0] ?? { message: "" };
    expect(note).toEqual({ message: DOWNLOADING, background: true, overTools: true });
    expect(isCurrent?.()).toBe(true);
    installing.state = "installed"; // a note that waited behind another is dropped once the download is over
    expect(isCurrent?.()).toBe(false);
  });
  // Code review 2026-12-15: with another tab open the version needs the tap; "by itself" would be wrong.
  it("with another tab open, or tabs that cannot be asked, it names the tap instead of 'by itself'", async () => {
    const { onDownloading, showToast, updateTexts } = await freshWithTexts();
    await onDownloading({ state: "installing" }, tabs("others"));
    await onDownloading({ state: "installing" }, tabs("unknown"));
    expect(showToast.mock.calls.map(([note]) => note.message)).toEqual([DOWNLOADING_TAP, DOWNLOADING_TAP]);
    expect(DOWNLOADING_TAP).toContain(updateTexts.en.updateNow); // the button's own label
  });
  // Code review 2026-12-15: a note that waited behind a timed toast later showed inside a played quiz.
  it("a note that waits is no longer current once a game starts or a task runs", async () => {
    const { onDownloading, showToast, setBusy } = await fresh();
    await onDownloading({ state: "installing" }, tabs("alone"));
    const isCurrent = showToast.mock.calls[0]?.[0].isCurrent;
    expect(isCurrent?.()).toBe(true);
    const task = Symbol("task");
    setBusy(task, true);
    expect(isCurrent?.()).toBe(false);
    setBusy(task, false);
    const outlet = playedQuiz();
    expect(isCurrent?.()).toBe(false);
    outlet.remove();
    expect(isCurrent?.()).toBe(true);
  });
  it("a game that starts while the tabs answer: nothing is shown", async () => {
    const { onDownloading, showToast } = await fresh();
    let answer: (presence: "alone") => void = () => undefined;
    const showing = onDownloading({ state: "installing" }, () => new Promise((resolve) => { answer = resolve; }));
    const outlet = playedQuiz();
    answer("alone");
    await showing;
    outlet.remove();
    expect(showToast).not.toHaveBeenCalled();
  });
  it("says nothing once the download is over (the version's own note comes), while busy or in a played quiz", async () => {
    const { onDownloading, showToast, setBusy } = await fresh();
    await onDownloading(worker("installed"), tabs("alone"));
    const task = Symbol("game");
    setBusy(task, true);
    await onDownloading(worker("installing"), tabs("alone"));
    setBusy(task, false);
    const outlet = playedQuiz();
    await onDownloading(worker("installing"), tabs("alone"));
    outlet.remove();
    expect(showToast).not.toHaveBeenCalled();
  });
  it("says nothing while 'Check for updates' runs: its own note says the same", async () => {
    const { onDownloading, checkNow, showToast } = await fresh();
    const { parts, registration } = manualParts(null);
    registration.update.mockImplementation(() => new Promise(() => undefined)); // the check is still asking the server
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ status: 200 })));
    void checkNow(parts);
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    showToast.mockClear();
    await onDownloading(worker("installing"), tabs("alone"));
    expect(showToast).not.toHaveBeenCalled();
  });
  it("are the agreed sentences in every language (DECISIONS 2026-12-15)", async () => {
    const { updateTexts } = await import("./pwa-update-texts.ts");
    expect(updateTexts.en.downloading).toBe(DOWNLOADING);
    expect(updateTexts.bg.downloading).toBe("Изтегля се нова версия. Ще се инсталира сама.");
    expect(updateTexts.de.downloading).toBe("Eine neue Version wird heruntergeladen. Sie wird automatisch installiert.");
    expect(updateTexts.en.downloadingTap).toBe(DOWNLOADING_TAP);
    expect(updateTexts.bg.downloadingTap).toBe("Изтегля се нова версия. Щом е готова, натиснете „Обнови сега“.");
    expect(updateTexts.de.downloadingTap).toBe("Eine neue Version wird heruntergeladen. Sobald sie bereit ist, tippe auf „Jetzt aktualisieren“.");
    for (const words of Object.values(updateTexts)) expect(words.downloadingTap).toContain(words.updateNow);
  });
});

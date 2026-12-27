// @vitest-environment jsdom
// What holds Quizmage's automatic updates in the creator besides its tasks (code review 2026-12-15): a clip playing
// outside a game (screens/held-media.ts), a download whose address still lives (dom/download.ts), a note that must be
// read (app/must-read.ts) — and a move from such a note is never passed to the host to carry a version (app/moves.ts).
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DrawnMedia } from "@simeonts/quizzard-quiz-player/render";
import { createMoves } from "../src/app/moves.ts";
import { MUST_READ_ATTRIBUTE, holdWhileMustRead, isMustReadDue } from "../src/app/must-read.ts";
import type { App } from "../src/app/state.ts";
import { downloadBlob } from "../src/dom/download.ts";
import { createHeldMedia } from "../src/screens/held-media.ts";

/** A hold that counts what is held. */
function counter() {
  let held = 0;
  const hold = vi.fn(() => {
    held += 1;
    let isOn = true;
    return () => {
      if (!isOn) return;
      isOn = false;
      held -= 1;
    };
  });
  return { hold, held: () => held };
}

/** A drawn clip that only records what it was told. */
function drawnClip(): DrawnMedia & { readonly statuses: string[]; isDestroyed: boolean } {
  const part = {
    statuses: [] as string[],
    isDestroyed: false,
    sync(state: { readonly status: string }) { part.statuses.push(state.status); },
    destroy() { part.isDestroyed = true; },
  };
  return part;
}

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a clip playing outside a game", () => {
  it("holds updates while it plays: released on pause, end and a refused play; taken again on play", () => {
    const { hold, held } = counter();
    const media = createHeldMedia(hold, document.body, new AbortController().signal);
    media.mount(drawnClip());
    expect(held()).toBe(0);
    media.command("play");
    expect(held()).toBe(1);
    media.command("toggle"); // pause
    expect(held()).toBe(0);
    media.command("play");
    media.command("play"); // already playing: one hold
    expect(held()).toBe(1);
    expect(hold).toHaveBeenCalledTimes(2);
    media.command("ended");
    expect(held()).toBe(0);
    media.command("restart");
    expect(held()).toBe(1);
    media.command("blocked"); // no tap yet: nothing plays
    expect(held()).toBe(0);
  });
  it("the screen left while it plays (stop, unmount): the hold ends with it, nothing is left held", () => {
    const { hold, held } = counter();
    const media = createHeldMedia(hold, document.body, new AbortController().signal);
    const clip = drawnClip();
    media.mount(clip);
    media.command("play");
    expect(held()).toBe(1);
    media.stop();
    expect(clip.isDestroyed).toBe(true);
    expect(held()).toBe(0);
    media.stop(); // a second stop changes nothing
    expect(held()).toBe(0);
  });
  it("a clip that fails to load stops playing and lets go; once the screen is gone its errors are not heard", () => {
    const { hold, held } = counter();
    const screen = document.createElement("section");
    const audio = document.createElement("audio");
    screen.append(audio);
    document.body.append(screen);
    const left = new AbortController();
    const media = createHeldMedia(hold, screen, left.signal);
    const clip = drawnClip();
    media.mount(clip);
    media.command("play");
    audio.dispatchEvent(new Event("error")); // does not bubble: heard in the capture phase
    expect(held()).toBe(0);
    expect(clip.statuses.at(-1)).toBe("paused");
    media.command("play");
    left.abort();
    audio.dispatchEvent(new Event("error"));
    expect(held()).toBe(1); // the screen's own cleanup stops it (`stop`)
    media.stop();
    expect(held()).toBe(0);
  });
  it("a pause from outside the page (a lock-screen or headset control) stops it in the model and lets go", () => {
    const { hold, held } = counter();
    const screen = document.createElement("section");
    const audio = document.createElement("audio");
    screen.append(audio);
    document.body.append(screen);
    const left = new AbortController();
    const media = createHeldMedia(hold, screen, left.signal);
    const clip = drawnClip();
    media.mount(clip);
    media.command("play");
    expect(held()).toBe(1);
    audio.dispatchEvent(new Event("pause")); // jsdom's element is paused and not ended: as after the headset's pause
    expect(held()).toBe(0);
    expect(clip.statuses.at(-1)).toBe("paused");
    const syncs = clip.statuses.length;
    audio.dispatchEvent(new Event("pause")); // the element's own pause after the model's: nothing changes, no loop
    expect(clip.statuses).toHaveLength(syncs);
    media.command("play");
    left.abort();
    audio.dispatchEvent(new Event("pause"));
    expect(held()).toBe(1); // the screen is gone: its own cleanup stops the clip (`stop`)
    media.stop();
  });
  it("a pause that is its end, or one a play has overtaken, leaves the model as it is", () => {
    const { hold, held } = counter();
    const screen = document.createElement("section");
    const audio = document.createElement("audio");
    screen.append(audio);
    document.body.append(screen);
    const media = createHeldMedia(hold, screen, new AbortController().signal);
    media.mount(drawnClip());
    media.command("play");
    Object.defineProperty(audio, "ended", { configurable: true, value: true });
    audio.dispatchEvent(new Event("pause")); // the end: `ended` follows and tells the model
    expect(held()).toBe(1);
    Object.defineProperty(audio, "ended", { configurable: true, value: false });
    Object.defineProperty(audio, "paused", { configurable: true, value: false });
    audio.dispatchEvent(new Event("pause")); // paused and played again at once: it plays
    expect(held()).toBe(1);
    media.stop();
    expect(held()).toBe(0);
  });
});

describe("a download", () => {
  it("holds updates until its address is let go 60 s after the click", async () => {
    vi.useFakeTimers();
    const revoke = vi.fn();
    vi.stubGlobal("URL", class extends URL {
      static override createObjectURL = (): string => "blob:quiz";
      static override revokeObjectURL = revoke;
    });
    const { hold, held } = counter();
    downloadBlob(new Blob(["quiz"]), "quiz.html", hold);
    expect(held()).toBe(1);
    await vi.advanceTimersByTimeAsync(59_999);
    expect(held()).toBe(1);
    expect(revoke).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(revoke).toHaveBeenCalledWith("blob:quiz");
    expect(held()).toBe(0);
  });
});

/** Just what must-read.ts and moves.ts read of the mounted creator. */
function fakeApp(hold: () => () => void, passMove?: (show: () => void) => void) {
  const controller = new AbortController();
  const host = document.createElement("div");
  document.body.append(host);
  const pushed: unknown[] = [];
  const app = {
    host, signal: controller.signal, view: { adjusted: null }, current: null,
    context: { shell: { holdUpdates: hold, ...(passMove ? { passMove } : {}) } },
    nav: { route: () => ({ screen: "library" }), push: (route: unknown) => { pushed.push(route); }, replace: (route: unknown) => { pushed.push(route); } },
  };
  // because only these parts of the App are read by the code under test
  return { app: app as unknown as App, host, controller, pushed };
}

/** Lets the MutationObserver's records arrive. */
const observed = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

describe("a note that must be read", () => {
  it("holds updates while one is on show — drawn, closed, gone with the screen — and lets go when the mount ends", async () => {
    const { hold, held } = counter();
    const { app, host, controller } = fakeApp(hold);
    holdWhileMustRead(app);
    const screen = document.createElement("section");
    host.replaceChildren(screen);
    await observed();
    expect(held()).toBe(0);
    const note = document.createElement("div");
    note.setAttribute(MUST_READ_ATTRIBUTE, "");
    screen.append(note);
    await observed();
    expect(isMustReadDue(app)).toBe(true);
    expect(held()).toBe(1);
    const handOver = document.createElement("div");
    handOver.setAttribute(MUST_READ_ATTRIBUTE, "");
    screen.append(handOver); // two notes: one hold
    await observed();
    expect(hold).toHaveBeenCalledOnce();
    note.remove(); // closed by its ✕
    await observed();
    expect(held()).toBe(1);
    host.replaceChildren(document.createElement("section")); // the screen left
    await observed();
    expect(held()).toBe(0);
    host.replaceChildren(handOver);
    await observed();
    expect(held()).toBe(1);
    controller.abort(); // the tool left
    expect(held()).toBe(0);
  });
  it("what an assistant adjusted holds on the quiz's other screens too, until it is closed or the quiz is left", async () => {
    const { hold, held } = counter();
    const { app, host } = fakeApp(hold);
    holdWhileMustRead(app);
    const draw = async (): Promise<void> => {
      host.replaceChildren(document.createElement("section"));
      await observed();
    };
    app.current = { quiz: { id: "q" } } as unknown as App["current"]; // because only the id is read
    app.view.adjusted = { quiz: "q", text: "1 tiebreak question left out." };
    await draw(); // a round of the quiz: the note is not drawn there, a reload would still drop it
    expect(isMustReadDue(app)).toBe(true);
    expect(held()).toBe(1);
    app.view.adjusted = { quiz: "other", text: "1 tiebreak question left out." };
    await draw(); // said for another quiz
    expect(held()).toBe(0);
    app.view.adjusted = { quiz: "q", text: "1 tiebreak question left out." };
    await draw();
    expect(held()).toBe(1);
    app.view.adjusted = null; // closed by its ✕, or the library shown
    await draw();
    expect(held()).toBe(0);
  });
  it("a move from it is shown in this page, never passed to the host to carry a waiting version", () => {
    const passMove = vi.fn((show: () => void) => { show(); });
    const { app, host, pushed } = fakeApp(() => () => undefined, passMove);
    const shown: unknown[] = [];
    const moves = createMoves({ app, shows: { count: 0, last: Promise.resolve() }, showRoute: (route) => { shown.push(route); return Promise.resolve(); } });
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    vi.stubGlobal("matchMedia", () => ({ matches: false })); // a phone's window: each move has an entry of its own
    const round = { screen: "round", quiz: "q", round: "r" } as const;
    moves.open(round);
    expect(passMove).toHaveBeenCalledOnce();
    const note = document.createElement("div");
    note.setAttribute(MUST_READ_ATTRIBUTE, "");
    host.append(note);
    moves.open(round, "replace");
    expect(passMove).toHaveBeenCalledOnce();
    expect(shown).toEqual([round, round]);
    expect(pushed).toEqual([round, round]); // the entry is written either way
  });
});

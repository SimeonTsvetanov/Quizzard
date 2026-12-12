// @vitest-environment jsdom
// The words of the bar's buttons are fitted by one ResizeObserver (ui/bar-words.ts). It lets every button go when its
// player is taken down, and any button that left the page: each button's click handler holds the whole game, so a host
// who opened Play twenty times kept twenty games in memory (code review 2026-12-12, Medium).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Player from "../src/player.ts";
import type * as Words from "../src/ui/bar-words.ts";
import { quizFile } from "./helpers.ts";

/** A ResizeObserver that keeps what it observes, and lets the test report a size change. */
class Watching {
  static all: Watching[] = [];
  readonly watched = new Set<Element>();

  constructor(private readonly callback: ResizeObserverCallback) {
    Watching.all.push(this);
  }

  observe(target: Element): void { this.watched.add(target); }
  unobserve(target: Element): void { this.watched.delete(target); }
  disconnect(): void { this.watched.clear(); }

  /** Reports every element watched, as a browser does when their sizes change. */
  report(): void {
    const entries = [...this.watched].map((target): ResizeObserverEntry => ({ target, contentRect: new DOMRect(), borderBoxSize: [], contentBoxSize: [], devicePixelContentBoxSize: [] }));
    this.callback(entries, this);
  }
}

let words: typeof Words;
let player: typeof Player;

beforeEach(async () => {
  Watching.all = [];
  vi.stubGlobal("ResizeObserver", Watching);
  vi.resetModules(); // a fresh module-wide observer for each test
  words = await import("../src/ui/bar-words.ts");
  player = await import("../src/player.ts");
});
afterEach(() => { vi.unstubAllGlobals(); });

/** The buttons with words that any observer still holds (the stage and the panel have observers of their own). */
const held = (): number => Watching.all.flatMap((one) => [...one.watched]).filter((element) => element.hasAttribute("data-words")).length;
/** The words' own observer: the one that holds a button with words. */
const wordsObserver = (): Watching | undefined => Watching.all.find((one) => [...one.watched].some((element) => element.hasAttribute("data-words")));

describe("the bar's words observer", () => {
  it("holds no button of a player once it is destroyed", () => {
    const root = document.createElement("div");
    document.body.append(root);
    const game = player.startPlayer({ root, file: quizFile([1], 2) });
    expect(held()).toBeGreaterThan(0); // the primary button at least
    game.destroy();
    expect(held()).toBe(0);
    root.remove();
  });

  it("holds none of a player whose game went to another one (a language change)", () => {
    const root = document.createElement("div");
    document.body.append(root);
    const first = player.startPlayer({ root, file: quizFile([1], 2) });
    first.handOver();
    expect(held()).toBe(0);
    root.remove();
  });

  it("lets go of a button that left the page, and goes on fitting the ones still on it", () => {
    const kept = document.createElement("button");
    const gone = document.createElement("button");
    for (const button of [kept, gone]) {
      button.setAttribute("data-words", "");
      document.body.append(button);
      words.keepWordsFitted(button);
    }
    const observer = wordsObserver();
    gone.remove();
    observer?.report();
    expect([...(observer?.watched ?? [])]).toEqual([kept]);
    kept.remove();
  });
});

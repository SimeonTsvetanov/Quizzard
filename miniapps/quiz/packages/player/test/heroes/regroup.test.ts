// @vitest-environment jsdom
// The regroup of teams level on points (heroes/director/regroup.ts, motion.ts hopFrames, H-14) and the caption's
// reserve (director/caption-reserve.ts), on the hero stage with fake timers and the stubs of stage.test.ts (no
// layout or Web Animations in jsdom): the hop's arc, a regroup downwards (a block rises, the hero hops down and goes
// idle), a skip during a regroup (the sinking block's animation ends, the block is hidden), a team pushed off block 3
// that ends level on 3rd (no sulk: the ranks after the round decide), and the caption's height
// measured once per scene and width.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HERO_IDS } from "../../src/mascots.ts";
import { hopFrames, measure } from "../../src/heroes/director/motion.ts";
import { plan } from "../../src/heroes/director/planner.ts";
import { slotModel } from "../../src/heroes/director/route.ts";
import { type HeroStage, type StageTeam, createHeroStage } from "../../src/heroes/director/stage.ts";

const IDS = ["a", "b", "c", "d", "e", "f", "g"];
const TEAMS: StageTeam[] = IDS.map((id, index) => ({ id, name: `Team ${id.toUpperCase()}`, hero: HERO_IDS[index] ?? "wizard", colour: index }));
const page = { width: 640, height: 440, actor: 106, ground: 30, captionWidth: 600 };

/** Every animation started, with its element, its keyframes and its stub. */
let started: { element: Element; frames: Keyframe[]; animation: FakeAnimation; cancelled: () => number }[] = [];
/** How often the caption's height was read. */
let captionReads = 0;

type FakeAnimation = Animation & { finish(): void };

function fakeAnimation(): { animation: FakeAnimation; cancelled: () => number } {
  const listeners: (() => void)[] = [];
  let cancels = 0;
  const animation = {
    playbackRate: 1,
    onfinish: null as (() => void) | null,
    cancel: () => { cancels += 1; },
    addEventListener: (_type: string, listener: () => void) => { listeners.push(listener); },
    finish: () => {
      animation.onfinish?.();
      for (const listener of listeners) listener();
    },
  };
  return { animation: animation as unknown as FakeAnimation, cancelled: () => cancels };
}

function define(name: string, read: (element: HTMLElement) => number): void {
  Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get(this: HTMLElement) { return read(this); } });
}

beforeEach(() => {
  vi.useFakeTimers();
  started = [];
  captionReads = 0;
  page.captionWidth = 600;
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("ResizeObserver", class { observe(): void { /* by hand */ } disconnect(): void { /* not needed */ } });
  Element.prototype.animate = function (this: Element, frames: Keyframe[] | PropertyIndexedKeyframes | null) {
    const { animation, cancelled } = fakeAnimation();
    started.push({ element: this, frames: Array.isArray(frames) ? frames : [], animation, cancelled });
    return animation;
  };
  Element.prototype.getAnimations = function (this: Element) {
    return started.filter(({ element }) => element === this).map(({ animation }) => animation);
  };
  Object.defineProperty(SVGElement.prototype, "getBBox", { configurable: true, value: () => ({ x: -10, y: -10, width: 20, height: 20 }) });
  define("clientWidth", (element) => {
    if (element.classList.contains("qh-caption")) return page.captionWidth;
    return element.classList.contains("qh-stage") ? page.width : 0;
  });
  define("clientHeight", (element) => (element.classList.contains("qh-stage") ? page.height : 0));
  define("offsetHeight", (element) => {
    if (element.classList.contains("qh-caption-gauge")) {
      captionReads += 1;
      // A line of 30 px per 15 px of text at the twin's width.
      return 30 * Math.ceil(element.textContent.length / (parseFloat(element.style.inlineSize) / 15));
    }
    if (element.classList.contains("qh-gauge")) return page.actor;
    return element.classList.contains("qh-ground") ? page.ground : 0;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function makeStage(ranks: readonly number[]): HeroStage {
  const stage = createHeroStage({ teams: TEAMS, lang: "en", order: IDS, ranks });
  document.body.append(stage.element, stage.caption);
  stage.layout();
  return stage;
}

const block = (stage: HeroStage, rank: number): HTMLElement | null => stage.element.querySelector<HTMLElement>(`.qh-block[data-place="${String(rank)}"]`);
const actor = (stage: HeroStage, team: string): HTMLElement | null => stage.element.querySelector<HTMLElement>(`.qh-actor[data-team="${team}"]`);
/** The height the feet stand at in a keyframe's transform (translate(x, -(y - 0.05 actor))). */
const feetOf = (frame: Keyframe): number => -Number(/translate\([^,]+,(-?[\d.]+)px\)/.exec(String(frame["transform"]))?.[1]) + 0.05 * page.actor;

describe("hopFrames", () => {
  it("is a low arc from one place to the other whose peak is a quarter of an actor over the higher end", () => {
    const geometry = measure(slotModel(5), { width: 640, height: 440, actor: 100, ground: 30 });
    for (const [from, to] of [[{ x: 100, y: 30 }, { x: 300, y: 120 }], [{ x: 300, y: 120 }, { x: 100, y: 30 }], [{ x: 50, y: 60 }, { x: 200, y: 60 }]] as const) {
      const frames = hopFrames(geometry, from, to);
      const feet = frames.map((frame) => -Number(/translate\([^,]+,(-?[\d.]+)px\)/.exec(frame.transform)?.[1]) + 0.05 * 100);
      expect(feet[0]).toBeCloseTo(from.y, 0);
      expect(feet.at(-1)).toBeCloseTo(to.y, 0);
      expect(Math.max(...feet)).toBeCloseTo(Math.max(from.y, to.y) + 25, 0);
      expect(frames.map((frame) => frame.offset)).toEqual([...frames.map((frame) => frame.offset)].sort((a, b) => a - b));
    }
  });
});

describe("the regroup", () => {
  it("downwards (1, 1 → 1, 2): block 2 rises, the hero who fell behind hops down onto it and goes idle", async () => {
    const stage = makeStage([1, 1, 3, 4, 5, 6, 7]);
    expect(block(stage, 2)?.hidden).toBe(true);
    void stage.run(plan(IDS, IDS, { V: 5, ranks: { prev: [1, 1, 3, 4, 5, 6, 7], next: [1, 2, 3, 4, 5, 6, 7] } }));
    // Until the hop starts (the regroup comes after the steps): then its move is the last one of b.
    let hop: (typeof started)[number] | undefined;
    for (let ms = 0; ms < 20_000 && hop === undefined; ms += 50) {
      await vi.advanceTimersByTimeAsync(50);
      hop = started.find(({ element, frames }) => element === actor(stage, "b") && frames.length > 10);
    }
    if (hop === undefined) throw new Error("b never hopped");
    expect(block(stage, 2)?.hidden).toBe(false);
    const rise = started.find(({ element }) => element === block(stage, 2));
    expect(rise?.frames[0]).toEqual({ opacity: 0, transform: "scaleY(0)" });
    expect(feetOf(hop.frames[0] ?? {})).toBeGreaterThan(feetOf(hop.frames.at(-1) ?? {}));
    hop.animation.finish();
    expect(actor(stage, "b")?.querySelector<SVGElement>("svg.ch")?.dataset["anim"]).toBe("idle");
    await vi.advanceTimersByTimeAsync(5000);
    expect(stage.element.dataset["scene"]).toBe("done");
    expect(actor(stage, "b")?.dataset["rank"]).toBe("2");
  });

  it("a skip while a block sinks ends its animation and hides it", async () => {
    const stage = makeStage([1, 2, 3, 4, 5, 6, 7]);
    void stage.run(plan(IDS, IDS, { V: 5, ranks: { prev: [1, 2, 3, 4, 5, 6, 7], next: [1, 1, 3, 4, 5, 6, 7] } }));
    let sink: (typeof started)[number] | undefined;
    for (let ms = 0; ms < 20_000 && sink === undefined; ms += 50) {
      await vi.advanceTimersByTimeAsync(50);
      sink = started.find(({ element, frames }) => element === block(stage, 2) && frames[1]?.["transform"] === "scaleY(0)");
    }
    if (sink === undefined) throw new Error("block 2 never sank");
    expect(block(stage, 2)?.hidden).toBe(false);
    stage.skip();
    expect(sink.cancelled()).toBeGreaterThan(0);
    expect(block(stage, 2)?.hidden).toBe(true);
    expect(actor(stage, "b")?.dataset["rank"]).toBe("1");
  });
});

describe("the steps before a regroup", () => {
  it("a team knocked off block 3 sulks only when it ends off the podium: level on 3rd it hops back on and does not", () => {
    const getups = (next: readonly number[]) => plan(["a", "b", "c", "d"], ["a", "d", "b", "c"], { V: 4, how: "push", ranks: { prev: [1, 2, 3, 4], next } })
      .steps.filter((step) => step.kind === "getup" && step.team === "c").map((step) => step.kind === "getup" && step.sulk);
    expect(getups([1, 1, 3, 4])).toEqual([true]);
    expect(getups([1, 1, 3, 3])).toEqual([false]);
  });
});

describe("the caption's reserve", () => {
  it("holds the tallest text of the scene, works the texts out once and measures again only for a new width", async () => {
    const stage = makeStage([]);
    const swap = plan(IDS, ["b", "a", "c", "d", "e", "f", "g"], { V: 5, how: "push" });
    const shown = stage.caption.textContent;
    const changes: MutationRecord[] = [];
    new MutationObserver((records) => { changes.push(...records); }).observe(stage.caption, { subtree: true, childList: true, characterData: true });
    stage.reserveCaption(swap);
    const reserved = parseFloat(stage.caption.style.minBlockSize);
    expect(reserved).toBeGreaterThanOrEqual(30);
    // Measured in a twin: the caption never changed, and the twin is gone.
    await Promise.resolve();
    expect(changes).toEqual([]);
    expect(stage.caption.textContent).toBe(shown);
    expect(document.querySelector(".qh-caption-gauge")).toBeNull();
    const reads = captionReads;
    expect(reads).toBeGreaterThan(2);
    stage.reserveCaption(swap);
    stage.reserveCaption(swap);
    expect(captionReads).toBe(reads);
    page.captionWidth = 200;
    stage.reserveCaption(swap);
    expect(captionReads).toBeGreaterThan(reads);
    expect(parseFloat(stage.caption.style.minBlockSize)).toBeGreaterThan(reserved);
  });
});

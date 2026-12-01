// @vitest-environment jsdom
// The hero stage (heroes/director/stage.ts) with fake timers. jsdom has no layout, Web Animations, getBBox,
// matchMedia or ResizeObserver: the stage's box, an actor's height and the ground are given here, animate()
// returns a stub, getBBox a fixed box, and the observer's callback is called by hand. Covered: actors only for
// the teams on the stage; a scene starts only after the settled layout; it ends by itself (its tail released
// later), by skip(), by a new width (data-skipped) or by destroy() (no timer left); reduced motion = the end
// state at once with the final caption.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HERO_IDS } from "../../src/mascots.ts";
import { plan, planEntrance } from "../../src/heroes/director/planner.ts";
import { type HeroStage, type StageTeam, createHeroStage } from "../../src/heroes/director/stage.ts";

const IDS = ["a", "b", "c", "d", "e", "f", "g"];
const TEAMS: StageTeam[] = IDS.map((id, index) => ({ id, name: `Team ${id.toUpperCase()}`, hero: HERO_IDS[index] ?? "wizard", colour: index }));

/** What the stubs report: the stage's box and whether reduced motion is asked for. */
const page = { width: 640, height: 440, actor: 106, ground: 30, isReduced: false };
let observed: (() => void)[] = [];
let animations: { element: Element; frames: Keyframe[] }[] = [];

class FakeObserver {
  constructor(private readonly callback: () => void) {}
  observe(): void { observed.push(this.callback); }
  unobserve(): void { /* not needed */ }
  disconnect(): void { observed = observed.filter((callback) => callback !== this.callback); }
}

/** A stub of a running animation: finish() runs its onfinish like a browser. */
function fakeAnimation(): Animation {
  const listeners: (() => void)[] = [];
  const animation = {
    playbackRate: 1,
    onfinish: null as (() => void) | null,
    cancel: vi.fn(),
    addEventListener: (_type: string, listener: () => void) => { listeners.push(listener); },
    finish: () => {
      animation.onfinish?.();
      for (const listener of listeners) listener();
    },
  };
  return animation as unknown as Animation;
}

function define(name: string, read: (element: HTMLElement) => number): void {
  Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get(this: HTMLElement) { return read(this); } });
}

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(page, { width: 640, isReduced: false });
  observed = [];
  animations = [];
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(prefers-reduced-motion: reduce)" && page.isReduced }));
  vi.stubGlobal("ResizeObserver", FakeObserver);
  Element.prototype.animate = function (this: Element, frames: Keyframe[] | PropertyIndexedKeyframes | null) {
    animations.push({ element: this, frames: Array.isArray(frames) ? frames : [] });
    return fakeAnimation();
  };
  Element.prototype.getAnimations = () => [];
  Object.defineProperty(SVGElement.prototype, "getBBox", { configurable: true, value: () => ({ x: -10, y: -10, width: 20, height: 20 }) });
  define("clientWidth", (element) => (element.classList.contains("qh-stage") ? page.width : 0));
  define("clientHeight", (element) => (element.classList.contains("qh-stage") ? page.height : 0));
  define("offsetHeight", (element) => {
    if (element.classList.contains("qh-gauge")) return page.actor;
    return element.classList.contains("qh-ground") ? page.ground : 0;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

/** A stage in the page showing `order` (not laid out yet). */
function makeStage(order: readonly string[] = IDS): HeroStage {
  const stage = createHeroStage({ teams: TEAMS, lang: "en", order });
  document.body.append(stage.element, stage.caption);
  return stage;
}

/** The places of the actors on the stage, by team. */
function places(stage: HeroStage): Record<string, string | undefined> {
  return Object.fromEntries([...stage.element.querySelectorAll<HTMLElement>(".qh-actor")].filter((actor) => actor.style.visibility !== "hidden").map((actor) => [actor.dataset["team"] ?? "", actor.dataset["place"]]));
}

/** Records how a run ended, once it has. */
function track(run: Promise<{ skipped: boolean }>): { result: { skipped: boolean } | null } {
  const box = { result: null as { skipped: boolean } | null };
  void run.then((result) => { box.result = result; });
  return box;
}

const SWAP = plan(IDS, ["b", "a", "c", "d", "e", "f", "g"], { V: 5, how: "push" });
const MAGIC = plan(IDS, ["c", "a", "b", "d", "e", "f", "g"], { V: 5, how: "magic" });
const IN_AND_OUT = plan(IDS, ["a", "b", "c", "d", "f", "e", "g"], { V: 5, how: "mixed", seed: 1 });

describe("at rest", () => {
  it("has blocks 1–3, spots 4–5 and an actor only for each team on the stage, in its colour", () => {
    const stage = makeStage();
    stage.layout();
    expect([...stage.element.querySelectorAll<HTMLElement>(".qh-block, .qh-spot")].map((place) => place.dataset["place"]).sort()).toEqual(["1", "2", "3", "4", "5"]);
    expect(places(stage)).toEqual({ a: "1", b: "2", c: "3", d: "4", e: "5" });
    expect(stage.element.querySelectorAll(".qh-actor")).toHaveLength(5);
    expect(stage.element.querySelector<HTMLElement>('[data-team="c"]')?.style.getPropertyValue("--c-hat")).toBe("#D9A520");
    expect(stage.element.getAttribute("aria-hidden")).toBe("true");
    expect(stage.caption.textContent).toBe("Standings: 1. Team A · 2. Team B · 3. Team C");
    expect(stage.element.style.getPropertyValue("--qh-slot")).toBe(`${(640 / 6.5).toFixed(1)}px`);
    // Block 3 is 0.48 of an actor high, each block above it 0.18 higher: a name tag and points stand over the number (H-14).
    expect(parseFloat(stage.element.querySelector<HTMLElement>('.qh-block[data-place="1"]')?.style.height ?? "")).toBeCloseTo(Math.max(0.48 * 106, 46) + 2 * Math.max(0.18 * 106, 16), 6);
  });

  it("show() puts another order at rest at once", () => {
    const stage = makeStage();
    stage.layout();
    stage.show(["g", "f", "e", "d", "c", "b", "a"]);
    expect(places(stage)).toEqual({ g: "1", f: "2", e: "3", d: "4", c: "5" });
    expect(stage.element.querySelectorAll(".qh-actor")).toHaveLength(5);
    expect(stage.element.dataset["scene"]).toBe("done");
    expect(stage.order()).toEqual(["g", "f", "e", "d", "c", "b", "a"]);
  });
});

describe("shared places (H-14)", () => {
  const POINTS: StageTeam[] = TEAMS.map((team, index) => ({ ...team, points: { value: String(10 - index), unit: "points" } }));
  const shared = (order: readonly string[], ranks: readonly number[]): HeroStage => {
    const stage = createHeroStage({ teams: POINTS, lang: "en", order, ranks });
    document.body.append(stage.element, stage.caption);
    stage.layout();
    return stage;
  };
  const block = (stage: HeroStage, rank: number): HTMLElement | null => stage.element.querySelector<HTMLElement>(`[data-place="${String(rank)}"]:is(.qh-block, .qh-spot)`);
  const ranksOn = (stage: HeroStage): Record<string, string | undefined> => Object.fromEntries([...stage.element.querySelectorAll<HTMLElement>(".qh-actor")].map((actor) => [actor.dataset["team"] ?? "", actor.dataset["rank"]]));

  it("teams level on points stand together on their rank's block; a rank nobody has has no block; every hero shows its points", () => {
    const stage = shared(IDS, [1, 1, 3, 4, 5, 6, 7]);
    const slot = 640 / 6.5;
    expect(block(stage, 2)?.hidden).toBe(true);
    expect(block(stage, 1)?.style.width).toBe(`${(2 * slot - 2).toFixed(1)}px`);
    expect(block(stage, 3)?.hidden).toBe(false);
    expect(ranksOn(stage)).toEqual({ a: "1", b: "1", c: "3", d: "4", e: "5" });
    expect(places(stage)).toEqual({ a: "1", b: "2", c: "3", d: "4", e: "5" });
    expect([...stage.element.querySelectorAll(".qh-points")].map((points) => points.textContent)).toEqual(["10 points", "9 points", "8 points", "7 points", "6 points"]);
    expect(stage.caption.textContent).toBe("Standings: 1. Team A · 1. Team B · 3. Team C");
  });

  it("all level: one block holds everybody on the stage, and the ground marks of a shared rank join too", () => {
    const stage = shared(IDS, [1, 1, 1, 1, 1, 1, 1]);
    expect([1, 2, 3, 4, 5].map((rank) => block(stage, rank)?.hidden)).toEqual([false, true, true, true, true]);
    expect(Object.values(ranksOn(stage))).toEqual(["1", "1", "1", "1", "1"]);
    stage.show(IDS, [1, 2, 3, 4, 4, 4, 4]);
    expect([1, 2, 3, 4, 5].map((rank) => block(stage, rank)?.hidden)).toEqual([false, false, false, false, true]);
    expect(block(stage, 4)?.style.width).toBe(`${(2 * (640 / 6.5) - 2).toFixed(1)}px`);
  });

  it("a scene plays on the blocks before, then regroups: the blocks reshape and a team that drew level hops onto the shared block", async () => {
    const stage = shared(IDS, []);
    const level = plan(IDS, ["b", "a", "c", "d", "e", "f", "g"], { V: 5, ranks: { next: [1, 1, 3, 4, 5, 6, 7] } });
    expect(level.next).toEqual(IDS);
    const run = track(stage.run(level));
    expect(block(stage, 2)?.hidden).toBe(false);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(run.result).toEqual({ skipped: false });
    expect(block(stage, 2)?.hidden).toBe(true);
    expect(ranksOn(stage)).toEqual({ a: "1", b: "1", c: "3", d: "4", e: "5" });
    const reshaped = animations.filter(({ element }) => element.matches(".qh-block, .qh-spot")).map(({ element }) => (element as HTMLElement).dataset["place"]);
    expect(reshaped).toEqual(expect.arrayContaining(["1", "2"]));
    expect(animations.some(({ element }) => element.matches('.qh-actor[data-team="b"]'))).toBe(true);
    expect(stage.caption.textContent).toBe("Standings: 1. Team A · 1. Team B · 3. Team C");
  });

  it("skip() lays the shared places out at once", async () => {
    const stage = shared(IDS, [1, 1, 3, 4, 5, 6, 7]);
    const run = track(stage.run(plan(IDS, ["c", "a", "b", "d", "e", "f", "g"], { V: 5, ranks: { prev: [1, 1, 3, 4, 5, 6, 7], next: [1, 2, 2, 4, 5, 6, 7] } })));
    await vi.advanceTimersByTimeAsync(300);
    stage.skip();
    await Promise.resolve();
    expect(run.result).toEqual({ skipped: true });
    expect([1, 2, 3].map((rank) => block(stage, rank)?.hidden)).toEqual([false, false, true]);
    expect(ranksOn(stage)).toEqual({ c: "1", a: "2", b: "2", d: "4", e: "5" });
  });
});

describe("a scene", () => {
  it("waits for the settled layout: nothing plays before a layout with a width", async () => {
    const stage = makeStage();
    const run = track(stage.run(SWAP));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(stage.element.dataset["scene"]).toBeUndefined();
    page.width = 0;
    stage.layout();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(stage.element.dataset["scene"]).toBeUndefined();
    page.width = 640;
    stage.layout();
    expect(stage.element.dataset["scene"]).toBe("run");
    expect(run.result).toBeNull();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(run.result).toEqual({ skipped: false });
  });

  it("ends by itself: everybody at the new places, done, every op played, then the tail is released", async () => {
    const stage = makeStage();
    stage.layout();
    const run = track(stage.run(SWAP));
    const captions = new Set<string>();
    for (let ms = 0; ms < 12_000 && run.result === null; ms += 50) {
      await vi.advanceTimersByTimeAsync(50);
      captions.add(stage.caption.textContent);
    }
    expect(run.result).toEqual({ skipped: false });
    expect(stage.element.dataset["scene"]).toBe("done");
    expect(stage.element.hasAttribute("data-skipped")).toBe(false);
    expect(Number(stage.element.dataset["ops"])).toBeGreaterThan(10);
    expect(places(stage)).toEqual({ b: "1", a: "2", c: "3", d: "4", e: "5" });
    expect([...captions]).toContain("Team B push Team A off 1st place");
    expect(stage.caption.textContent).toBe("Standings: 1. Team B · 2. Team A · 3. Team C");
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(vi.getTimerCount()).toBe(0);
    expect([...stage.element.querySelectorAll<SVGSVGElement>(".qh-actor .ch")].map((art) => art.dataset["anim"])).toEqual(Array.from({ length: 5 }, () => "idle"));
  });

  it("magic flies the attacker's sparks and bursts on the victim; a team leaves and one walks on", async () => {
    const stage = makeStage();
    stage.layout();
    const magic = track(stage.run(MAGIC));
    let projectiles = 0;
    for (let ms = 0; ms < 12_000 && magic.result === null; ms += 50) {
      await vi.advanceTimersByTimeAsync(50);
      projectiles = Math.max(projectiles, stage.element.querySelectorAll(".qh-proj").length);
    }
    expect(projectiles).toBe(3);
    expect(stage.element.querySelector(".qh-proj svg.ch")?.getAttribute("style")).toBeNull();
    expect(animations.some(({ element }) => element.classList.contains("qh-zap"))).toBe(true);
    expect(places(stage)).toEqual({ c: "1", a: "2", b: "3", d: "4", e: "5" });
    const swap = track(stage.run(IN_AND_OUT));
    await vi.advanceTimersByTimeAsync(15_000);
    expect(swap.result).toEqual({ skipped: false });
    expect(places(stage)).toEqual({ a: "1", b: "2", c: "3", d: "4", f: "5" });
    expect(stage.element.querySelector('[data-team="e"]')).toBeNull();
  });

  it("an entrance starts with nobody on the stage and ends with everybody in place", async () => {
    const stage = makeStage();
    stage.layout();
    const run = track(stage.run(planEntrance(IDS)));
    await vi.advanceTimersByTimeAsync(1);
    expect(Object.keys(places(stage)).length).toBeLessThan(5);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(run.result).toEqual({ skipped: false });
    expect(places(stage)).toEqual({ a: "1", b: "2", c: "3", d: "4", e: "5" });
  });
});

describe("cut short", () => {
  it("skip() shows the end state at once and leaves no timer", async () => {
    const stage = makeStage();
    stage.layout();
    const run = track(stage.run(SWAP));
    await vi.advanceTimersByTimeAsync(700);
    stage.skip();
    await Promise.resolve();
    expect(run.result).toEqual({ skipped: true });
    expect(stage.element.dataset["scene"]).toBe("done");
    expect(stage.element.hasAttribute("data-skipped")).toBe(true);
    expect(places(stage)).toEqual({ b: "1", a: "2", c: "3", d: "4", e: "5" });
    expect(stage.caption.textContent).toBe("Standings: 1. Team B · 2. Team A · 3. Team C");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("a new width after the start skips to the end; the same width does not", async () => {
    const stage = makeStage();
    stage.layout();
    const run = track(stage.run(SWAP));
    await vi.advanceTimersByTimeAsync(500);
    for (const callback of observed) callback();
    stage.layout();
    expect(stage.element.dataset["scene"]).toBe("run");
    page.width = 420;
    for (const callback of observed) callback();
    await Promise.resolve();
    expect(run.result).toEqual({ skipped: true });
    expect(stage.element.hasAttribute("data-skipped")).toBe(true);
    expect(places(stage)).toEqual({ b: "1", a: "2", c: "3", d: "4", e: "5" });
    expect(stage.element.style.getPropertyValue("--qh-slot")).toBe(`${(420 / 6.5).toFixed(1)}px`);
    expect(vi.getTimerCount()).toBe(0);
    const next = track(stage.run(plan(stage.order(), IDS, { V: 5 })));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(next.result).toEqual({ skipped: false });
  });

  it("a new run ends the one before in its end state", async () => {
    const stage = makeStage();
    stage.layout();
    const first = track(stage.run(SWAP));
    await vi.advanceTimersByTimeAsync(400);
    const second = track(stage.run(plan(SWAP.next, IDS, { V: 5 })));
    await Promise.resolve();
    expect(first.result).toEqual({ skipped: true });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(second.result).toEqual({ skipped: false });
    expect(places(stage)).toEqual({ a: "1", b: "2", c: "3", d: "4", e: "5" });
  });

  it("destroy() clears every timer, stops observing and plays nothing more", async () => {
    const stage = makeStage();
    stage.layout();
    const run = track(stage.run(MAGIC));
    await vi.advanceTimersByTimeAsync(900);
    stage.destroy();
    await Promise.resolve();
    expect(run.result).toEqual({ skipped: true });
    expect(vi.getTimerCount()).toBe(0);
    expect(observed).toEqual([]);
    expect(stage.element.querySelectorAll(".qh-actor, .qh-fx")).toHaveLength(0);
    const ops = stage.element.dataset["ops"];
    await vi.advanceTimersByTimeAsync(20_000);
    expect(stage.element.dataset["ops"]).toBe(ops);
    expect(await stage.run(SWAP)).toEqual({ skipped: true });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("reduced motion", () => {
  it("shows the end state at once with the final caption and a short fade, playing no op", async () => {
    page.isReduced = true;
    const stage = makeStage();
    stage.layout();
    const run = track(stage.run(SWAP));
    await Promise.resolve();
    expect(run.result).toEqual({ skipped: false });
    expect(stage.element.dataset["scene"]).toBe("done");
    expect(stage.element.dataset["ops"]).toBeUndefined();
    expect(places(stage)).toEqual({ b: "1", a: "2", c: "3", d: "4", e: "5" });
    expect(stage.caption.textContent).toBe("Standings: 1. Team B · 2. Team A · 3. Team C");
    expect(animations.filter(({ element }) => element === stage.element).map(({ frames }) => frames)).toEqual([[{ opacity: 0 }, { opacity: 1 }]]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

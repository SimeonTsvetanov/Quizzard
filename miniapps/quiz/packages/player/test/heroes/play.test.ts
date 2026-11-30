// @vitest-environment jsdom
// The pack's play() (heroes/rig/play.ts): a loop starts and resolves at once; "once" goes back to idle when
// the main motion of .ch-all ends; "hold" keeps its pose; --d and --ch-air are set per play; a later play or
// stopAnimation() ends the one before; a timer ends a play whose animationend never comes (reduced motion).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANIMATIONS, play, stopAnimation, type AnimationName } from "../../src/heroes/rig/play.ts";

const NS = "http://www.w3.org/2000/svg";

function makeArt(): { art: SVGSVGElement; all: SVGGElement } {
  const art = document.createElementNS(NS, "svg");
  const all = document.createElementNS(NS, "g");
  all.setAttribute("class", "ch-all");
  art.append(all);
  document.body.append(art);
  return { art, all };
}

/** jsdom has no AnimationEvent: an animationend with the name the handler reads. */
function animationEnd(target: Element, animationName: string): void {
  const event = new Event("animationend", { bubbles: true });
  Object.defineProperty(event, "animationName", { value: animationName });
  target.dispatchEvent(event);
}

let isReduced = false;

beforeEach(() => {
  isReduced = false;
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(prefers-reduced-motion: reduce)" && isReduced }));
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

/** Resolves to true once the promise has settled (after the microtasks of a step). */
async function settled(promise: Promise<void>): Promise<boolean> {
  let isDone = false;
  void promise.then(() => (isDone = true));
  await Promise.resolve();
  await Promise.resolve();
  return isDone;
}

describe("the animation table", () => {
  it("has the 17 of the pack's 19 animations a scene plays (no \"pull\", no \"fall\": heroes PLAN Risk 1): 7 loops, the rest timed as in the pack", () => {
    expect(Object.keys(ANIMATIONS)).toHaveLength(17);
    expect(Object.keys(ANIMATIONS)).not.toContain("pull");
    expect(Object.keys(ANIMATIONS)).not.toContain("fall");
    const loops = Object.entries(ANIMATIONS).filter(([, spec]) => spec.kind === "loop").map(([name]) => name);
    expect(loops.sort()).toEqual(["cheer", "clap", "clap-grumpy", "idle", "sulk", "trudge", "walk"]);
    expect(ANIMATIONS.getup).toEqual({ kind: "once", ms: 2200 });
    expect(ANIMATIONS.win).toEqual({ kind: "hold", ms: 2000 });
    expect(ANIMATIONS.land).toEqual({ kind: "hold", ms: 1200 });
  });
});

describe("play", () => {
  it("a loop sets data-anim and resolves at once", async () => {
    const { art } = makeArt();
    expect(await settled(play(art, "clap"))).toBe(true);
    expect(art.dataset["anim"]).toBe("clap");
  });

  it("'once' ends with the main motion of .ch-all and returns to idle", async () => {
    const { art, all } = makeArt();
    const done = play(art, "wave");
    expect(art.dataset["anim"]).toBe("wave");
    animationEnd(all, "ch-wave-arml");
    animationEnd(art, "ch-wave-all");
    expect(await settled(done)).toBe(false);
    animationEnd(all, "ch-wave-all");
    expect(await settled(done)).toBe(true);
    expect(art.dataset["anim"]).toBe("idle");
  });

  it("'hold' keeps its end pose", async () => {
    const { art, all } = makeArt();
    const done = play(art, "land");
    animationEnd(all, "ch-land-all");
    expect(await settled(done)).toBe(true);
    expect(art.dataset["anim"]).toBe("land");
  });

  it("sets --d for a direction and removes it for a play without one", () => {
    const { art } = makeArt();
    void play(art, "shake-fist", { direction: -1 });
    expect(art.style.getPropertyValue("--d")).toBe("-1");
    void play(art, "pushed", { direction: 1 });
    expect(art.style.getPropertyValue("--d")).toBe("1");
    void play(art, "idle");
    expect(art.style.getPropertyValue("--d")).toBe("");
  });

  it("sets --ch-air for a landing only, and its timer waits for the air time too", async () => {
    const { art } = makeArt();
    const landing = play(art, "land", { airMs: 500 });
    expect(art.style.getPropertyValue("--ch-air")).toBe("500ms");
    vi.advanceTimersByTime(500 + 1200 + 299);
    expect(await settled(landing)).toBe(false);
    vi.advanceTimersByTime(1);
    expect(await settled(landing)).toBe(true);
    void play(art, "cast", { airMs: 500 });
    expect(art.style.getPropertyValue("--ch-air")).toBe("");
  });

  it("under reduced motion: no air time, and the timer ends a paused play right after its length", async () => {
    isReduced = true;
    const { art } = makeArt();
    const landing = play(art, "land", { airMs: 500 });
    expect(art.style.getPropertyValue("--ch-air")).toBe("");
    vi.advanceTimersByTime(1200);
    expect(await settled(landing)).toBe(true);
    const wave = play(art, "wave");
    vi.advanceTimersByTime(1400);
    expect(await settled(wave)).toBe(true);
    expect(art.dataset["anim"]).toBe("idle");
  });

  it("a later play ends the one before without sending it back to idle", async () => {
    const { art } = makeArt();
    const first = play(art, "cast");
    const second = play(art, "zapped");
    expect(await settled(first)).toBe(true);
    expect(art.dataset["anim"]).toBe("zapped");
    stopAnimation(art);
    expect(await settled(second)).toBe(true);
    expect(art.dataset["anim"]).toBe("zapped");
  });

  it("the same name again starts over (data-anim is cleared and the style flushed first)", () => {
    const { art } = makeArt();
    const flush = vi.spyOn(art, "getBoundingClientRect");
    void play(art, "cheer");
    expect(flush).not.toHaveBeenCalled();
    void play(art, "cheer");
    expect(flush).toHaveBeenCalledTimes(1);
    expect(art.dataset["anim"]).toBe("cheer");
  });

  it("stopAnimation on an art without a running play does nothing", () => {
    const { art } = makeArt();
    expect(() => {
      stopAnimation(art);
    }).not.toThrow();
  });

  it.each(Object.keys(ANIMATIONS) as AnimationName[])("%s ends at the latest after its length + 300 ms", async (name) => {
    const { art } = makeArt();
    const done = play(art, name);
    const spec = ANIMATIONS[name];
    vi.advanceTimersByTime(spec.kind === "loop" ? 0 : spec.ms + 300);
    expect(await settled(done)).toBe(true);
  });
});

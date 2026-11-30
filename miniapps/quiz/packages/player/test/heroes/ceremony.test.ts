// @vitest-environment jsdom
// The award ceremony on the final screen (heroes/scenes/ceremony.ts, ceremony-fx.ts; heroes PLAN §3.6) with fake
// timers (jsdom has no layout and no Web Animations: `animate` is stubbed and counted). Covered: each podium team's
// hero takes its mark, the teams below get small heroes before their names; the ceremony starts on the first layout
// after the view's first frame, the winner waves, then jumps with the trophy (hidden until then) while the confetti
// falls a few times, the others clap and the last of five sulks, `data-scene` run → done; reduced motion shows all of
// it at once and no confetti; a shared win stands the trophy on the podium; a first draw shows the trophy and no
// ceremony; a game without points has neither; the fit steps `--qh-fit` down while the view is cut; destroy stops all.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HeroMode, HeroStanding } from "../../src/hero-types.ts";
import { CEREMONY_DELAY_MS, createCeremony } from "../../src/heroes/scenes/ceremony.ts";

const env = { isReduced: false, animations: 0, cancelled: 0, cut: 0, iterations: [] as number[] };

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(env, { isReduced: false, animations: 0, cancelled: 0, cut: 0, iterations: [] });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(prefers-reduced-motion: reduce)" && env.isReduced }));
  Element.prototype.animate = function (_keyframes, options) {
    env.animations += 1;
    if (typeof options === "object") env.iterations.push(options.iterations ?? 1);
    return { cancel: () => { env.cancelled += 1; } } as unknown as Animation;
  };
  // The view is 900 high; while `env.cut` layouts are left, its content is taller (the fit must step down).
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get(this: HTMLElement) { return this.classList.contains("qp-final") ? 900 : 0; } });
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
    configurable: true,
    get(this: HTMLElement) {
      if (!this.classList.contains("qp-final")) return 0;
      if (env.cut === 0) return 900;
      env.cut -= 1;
      return 1200;
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

const NAMES = ["Owls", "Foxes", "Bears", "Moles", "Cats"];

/** Final standings from totals, best first. */
function lines(totals: readonly number[]): HeroStanding[] {
  const rows = totals.map((total, index) => ({ team: { id: `t${String(index + 1)}`, name: NAMES[index] ?? "?" }, total, gained: 0 }));
  return rows.map((row) => ({ ...row, rank: rows.findIndex((other) => other.total === row.total) + 1 }));
}

const el = (tag: string, className: string, ...children: HTMLElement[]): HTMLElement => {
  const element = document.createElement(tag);
  element.className = className;
  element.append(...children);
  return element;
};

/** A final view as views/final.ts draws it: head, body (podium of three + the rest), foot. */
function finalView(standing: readonly HeroStanding[]): HTMLElement {
  const steps = standing.slice(0, 3).map((line) => {
    const step = el("li", "qp-podium-step", el("span", "qp-podium-team", el("span", "qp-podium-mark"), el("span", "qp-podium-name")), el("span", "qp-podium-block"));
    step.dataset["rank"] = String(line.rank);
    return step;
  });
  const rest = standing.slice(3).map(() => el("li", "qp-rest-line", el("span", "qp-rest-name")));
  const root = el("div", "qp-view qp-final", el("header", "qp-view-head"), el("div", "qp-final-body", el("ol", "qp-podium", ...steps), el("ol", "qp-rest", ...rest)), el("footer", "qp-final-foot"));
  document.body.append(root);
  return root;
}

function ceremony(mode: HeroMode, totals: readonly number[]) {
  const standing = lines(totals);
  const root = finalView(standing);
  const heroes = createCeremony({ lang: "en", mode, teams: standing.map((line) => line.team), lines: standing, root });
  return { root, heroes };
}

const anims = (root: HTMLElement): string[] => [...root.querySelectorAll<SVGElement>(".qh-figure > .ch")].map((art) => art.dataset["anim"] ?? "");
const cup = (root: HTMLElement): SVGGElement | null => root.querySelector<SVGGElement>(".qh-cup");

/** The two layouts that start a scene: one as the view enters the page, one a frame later. */
function start(heroes: { layout?: () => void }): void {
  heroes.layout?.();
  vi.advanceTimersToNextFrame();
  heroes.layout?.();
}

describe("the award ceremony", () => {
  it("puts each podium team's hero in its mark and a small hero before each name below the podium", () => {
    const { root } = ceremony("play", [9, 7, 5, 3, 1]);
    expect(root.querySelectorAll(".qp-podium-mark > .qh-figure")).toHaveLength(3);
    expect(root.querySelectorAll(".qp-rest-name > .qh-figure:first-child")).toHaveLength(2);
    expect(root.hasAttribute("data-heroes")).toBe(true);
    expect(root.querySelector(".qp-final-body + .qh-caption")?.textContent).toBe("Award ceremony! Owls win the cup, Foxes applaud, Bears clap sourly and Cats sulk.");
  });

  it("plays once after the podium's entrance: wave, the jump with the trophy and the confetti, claps and the last one's sulk", () => {
    const { root, heroes } = ceremony("play", [9, 7, 5, 3, 1]);
    start(heroes);
    expect(root.dataset["scene"]).toBe("run");
    // The trophy is in the winner's hand from the start, hidden until the jump.
    expect(root.querySelector('[data-rank="1"] .ch .qh-cup')).not.toBeNull();
    expect(cup(root)?.style.getPropertyValue("opacity")).toBe("0");
    vi.advanceTimersByTime(CEREMONY_DELAY_MS);
    expect(anims(root)[0]).toBe("wave");
    vi.advanceTimersByTime(900);
    expect(anims(root)).toEqual(["win", "clap", "clap-grumpy", "clap", "sulk"]);
    expect(cup(root)?.style.getPropertyValue("opacity")).toBe("");
    expect(root.querySelectorAll(".qh-confetti > i")).toHaveLength(40);
    expect(root.firstElementChild?.classList.contains("qh-confetti")).toBe(true);
    // A few falls each, then the bits are gone: nothing keeps moving for as long as the final shows.
    expect(env.iterations.length).toBeGreaterThan(40);
    expect(env.iterations.every((count) => Number.isFinite(count) && count <= 3)).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(root.dataset["scene"]).toBe("done");
  });

  it("shows the end at once under reduced motion, and no confetti", () => {
    env.isReduced = true;
    const { root, heroes } = ceremony("play", [9, 7, 5, 3]);
    start(heroes);
    vi.advanceTimersByTime(0);
    expect(root.dataset["scene"]).toBe("done");
    expect(anims(root)).toEqual(["win", "clap", "clap-grumpy", "sulk"]);
    expect(root.querySelector(".qh-confetti")).toBeNull();
    expect(env.animations).toBe(0);
  });

  it("stands the trophy of a shared win on the podium, not in a hand, and says they share it", () => {
    const { root, heroes } = ceremony("play", [6, 6, 2]);
    start(heroes);
    vi.advanceTimersByTime(CEREMONY_DELAY_MS + 900);
    expect(root.querySelector(".qp-podium > .qh-trophy .qh-cup")).not.toBeNull();
    expect(root.querySelector(".ch .qh-cup")).toBeNull();
    expect(anims(root)).toEqual(["win", "win", "clap-grumpy"]);
    expect(root.querySelector(".qh-caption")?.textContent).toBe("Award ceremony! Owls and Foxes share the win and Bears clap sourly.");
  });

  it("shows a first draw's end: the trophy in hand, no ceremony, no confetti", () => {
    const { root, heroes } = ceremony("end", [9, 7, 5]);
    start(heroes);
    vi.advanceTimersByTime(10_000);
    expect(root.dataset["scene"]).toBeUndefined();
    expect(cup(root)?.style.getPropertyValue("opacity")).toBe("");
    expect(root.querySelector(".qh-confetti")).toBeNull();
    expect(anims(root)).toEqual(["idle", "idle", "idle"]);
  });

  it("keeps a preview's heroes still", () => {
    const { root, heroes } = ceremony("still", [9, 7, 5]);
    start(heroes);
    vi.advanceTimersByTime(10_000);
    expect(root.querySelectorAll(".qh-figure.qh-still")).toHaveLength(3);
    expect(root.dataset["scene"]).toBeUndefined();
  });

  it("has no ceremony, caption or trophy in a game without points", () => {
    const { root, heroes } = ceremony("play", [0, 0, 0]);
    start(heroes);
    vi.advanceTimersByTime(10_000);
    expect(root.querySelector(".qh-caption")).toBeNull();
    expect(cup(root)).toBeNull();
    expect(root.dataset["scene"]).toBeUndefined();
    expect(root.querySelectorAll(".qh-figure")).toHaveLength(3);
  });

  it("draws the view smaller while it is cut, and back at its size once it fits", () => {
    const { root, heroes } = ceremony("end", [9, 7, 5]);
    env.cut = 3;
    heroes.layout?.();
    expect(root.style.getPropertyValue("--qh-fit")).toBe("0.85");
    heroes.layout?.();
    expect(root.style.getPropertyValue("--qh-fit")).toBe("1");
  });

  it("stops everything on destroy: no later step, the confetti's falls cancelled", () => {
    const { root, heroes } = ceremony("play", [9, 7, 5]);
    start(heroes);
    vi.advanceTimersByTime(CEREMONY_DELAY_MS + 900);
    const falls = env.animations;
    expect(falls).toBeGreaterThan(40); // 40 bits + the trophy's pop
    heroes.destroy?.();
    expect(env.cancelled).toBe(40);
    vi.advanceTimersByTime(10_000);
    expect(root.dataset["scene"]).toBe("run");
    expect(vi.getTimerCount()).toBe(0);
  });
});

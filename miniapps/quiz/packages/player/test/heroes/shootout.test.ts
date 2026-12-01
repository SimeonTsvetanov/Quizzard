// @vitest-environment jsdom
// The shootout's heroes (heroes/scenes/shootout.ts, shootout-react.ts; TIEBREAK-PLAN §6) with fake timers (jsdom has
// no layout and no Web Animations: `animate` is stubbed and counted, offsets are given by hand). Covered: the opening
// puts a stage with the block, a mark per level team and its hero, and the caption before the tracker; an arrival
// squeezes the heroes on the block from the first layout, plays once (shoves, then one walk per hero) and ends on the
// line, `data-scene` run → done; up to five idle there, more stand still; a first draw and reduced motion show the
// end, previews stand still; destroy stops every timer and walk. The answer's heroes: one still hero per row, they
// react only with `react` (scorers cheer, missers sulk, the knocked-out trudge once — then still), the winner cheers on;
// previews and reduced motion never move. Plus the scenes' door for both screens.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HeroMode, HeroShootout, SceneContext } from "../../src/hero-types.ts";
import { createSceneHeroes } from "../../src/heroes/scenes/scene.ts";
import { createShootoutIntro } from "../../src/heroes/scenes/shootout.ts";
import { REACT_MS, TRUDGE_MS, createShootoutReactions } from "../../src/heroes/scenes/shootout-react.ts";
import { h } from "../../src/render/h.ts";

const env = { isReduced: false, walks: 0, cancelled: 0 };

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(env, { isReduced: false, walks: 0, cancelled: 0 });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(prefers-reduced-motion: reduce)" && env.isReduced }));
  Element.prototype.animate = function () {
    env.walks += 1;
    return { cancel: () => { env.cancelled += 1; } } as unknown as Animation;
  };
  // The block is 300 wide at (400, 100); each mark's hero is 80 × 96, side by side from x 100 at y 300.
  for (const [property, read] of Object.entries({
    offsetWidth: (element: HTMLElement) => (element.classList.contains("qh-shoot-block") ? 300 : 80),
    offsetHeight: () => 96,
    offsetLeft: (element: HTMLElement) => (element.classList.contains("qh-shoot-block") ? 400 : 100 + 100 * [...document.querySelectorAll(".qh-shoot-mark > .qh-figure")].indexOf(element)),
    offsetTop: (element: HTMLElement) => (element.classList.contains("qh-shoot-block") ? 100 : 300),
  })) Object.defineProperty(HTMLElement.prototype, property, { configurable: true, get(this: HTMLElement) { return read(this); } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

const TEAMS = Array.from({ length: 12 }, (_unused, index) => ({ id: `t${String(index + 1)}`, name: `Team ${String(index + 1)}` }));
const ids = (count: number): string[] => TEAMS.slice(0, count).map((team) => team.id);

/** An opening as views/shootout.ts draws it: the body with the rules and the tracker. */
function openingView(): HTMLElement {
  const root = h("div", { class: "qp-view qp-shootout" }, h("div", { class: "qp-shoot-body" }, h("p", { class: "qp-shoot-rules" }), h("ol", { class: "qp-shoot-tracker" })));
  document.body.append(root);
  return root;
}

function opening(mode: HeroMode, count = 2, lang: "en" | "bg" = "en") {
  const root = openingView();
  return { root, heroes: createShootoutIntro({ lang, mode, teams: TEAMS, contenders: ids(count), root }) };
}

const figures = (root: HTMLElement): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(".qh-figure")];
const anims = (root: HTMLElement): string[] => [...root.querySelectorAll<SVGElement>(".qh-figure > .ch")].map((art) => art.dataset["anim"] ?? "");

function start(heroes: { layout?: () => void }): void {
  heroes.layout?.();
  vi.advanceTimersToNextFrame();
  heroes.layout?.();
}

describe("the shootout's opening with heroes", () => {
  it("puts the block, a mark per level team with its hero and the caption before the tracker, hidden from screen readers", () => {
    const { root } = opening("end", 3);
    const stage = root.querySelector<HTMLElement>(".qh-shoot");
    expect(stage?.nextElementSibling?.classList.contains("qh-shoot-caption")).toBe(true);
    expect(stage?.nextElementSibling?.nextElementSibling?.classList.contains("qp-shoot-tracker")).toBe(true);
    expect(stage?.querySelector('.qh-block[data-place="1"]')?.textContent).toBe("1");
    expect(stage?.querySelectorAll(".qh-shoot-mark > .qh-figure")).toHaveLength(3);
    expect(stage?.getAttribute("aria-hidden")).toBe("true");
    expect(stage?.hasAttribute("data-qh")).toBe(true);
    expect(root.querySelector(".qh-shoot-caption")?.textContent).toBe("Tiebreak! Team 1, Team 2 and Team 3 step up to the line.");
    expect(opening("end", 2, "bg").root.querySelector(".qh-shoot-caption")?.textContent).toBe("Дузпи! „Team 1“ и „Team 2“ застават на линията.");
    // From four teams on the tracker under it names them: no caption.
    expect(opening("end", 4).root.querySelector(".qh-shoot-caption")).toBeNull();
  });

  it("splits a line of seven teams or more into two rows", () => {
    expect(opening("end", 6).root.querySelector<HTMLElement>(".qh-shoot")?.style.getPropertyValue("--qh-cols")).toBe("6");
    expect(opening("end", 7).root.querySelector<HTMLElement>(".qh-shoot")?.style.getPropertyValue("--qh-cols")).toBe("4");
    expect(opening("end", 12).root.querySelector<HTMLElement>(".qh-shoot")?.style.getPropertyValue("--qh-cols")).toBe("6");
  });

  it("plays an arrival once: squeezed on the block from the first layout, shoves, a walk each, then on the line", async () => {
    const { root, heroes } = opening("play", 2);
    heroes.layout?.();
    // On the block before the first frame: the feet on its top (100 − 300 − 96), squeezed side by side around its
    // middle (550 ± 103: 0.9 of its width less a squeezed hero's), turned to each other.
    expect(figures(root).map((figure) => figure.style.transform)).toEqual(["translate(307px, -296px) scale(0.8)", "translate(413px, -296px) scale(0.8)"]);
    expect([...root.querySelectorAll<SVGElement>(".qh-figure > .ch")].map((art) => art.style.getPropertyValue("scale"))).toEqual(["", "-1 1"]);
    vi.advanceTimersToNextFrame();
    heroes.layout?.();
    expect(root.dataset["scene"]).toBe("run");
    await vi.advanceTimersByTimeAsync(0);
    expect(anims(root)[0]).toBe("pushed");
    await vi.advanceTimersByTimeAsync(1200);
    expect(env.walks).toBe(1);
    expect(anims(root)[0]).toBe("walk");
    // The last sets off by 3.2 s less its walk (2.3 s), arrives at 3.2 s and turns: done at 3.6 s.
    await vi.advanceTimersByTimeAsync(1100);
    expect(env.walks).toBe(2);
    await vi.advanceTimersByTimeAsync(1299);
    expect(root.dataset["scene"]).toBe("run");
    await vi.advanceTimersByTimeAsync(1);
    expect(root.dataset["scene"]).toBe("done");
    expect(anims(root)).toEqual(["idle", "idle"]);
    expect(figures(root).map((figure) => figure.style.transform)).toEqual(["none", "none"]);
  });

  it("leaves up to five heroes idle on the line, more stand still (no loops)", async () => {
    const five = opening("play", 5);
    start(five.heroes);
    await vi.advanceTimersByTimeAsync(4000);
    expect(anims(five.root)).toEqual(Array.from({ length: 5 }, () => "idle"));
    const six = opening("end", 6);
    expect(anims(six.root)).toEqual(Array.from({ length: 6 }, () => ""));
    expect(six.root.querySelectorAll(".qh-figure.qh-still")).toHaveLength(6);
  });

  it("shows the end on a first draw and under reduced motion; previews stand still", () => {
    const first = opening("end", 2);
    start(first.heroes);
    expect(first.root.dataset["scene"]).toBeUndefined();
    expect(anims(first.root)).toEqual(["idle", "idle"]);
    env.isReduced = true;
    const reduced = opening("play", 2);
    start(reduced.heroes);
    expect(reduced.root.dataset["scene"]).toBe("done");
    expect(env.walks).toBe(0);
    expect(figures(reduced.root).map((figure) => figure.style.transform)).toEqual(["", ""]);
    const preview = opening("still", 3);
    start(preview.heroes);
    expect(preview.root.querySelector(".qh-shoot")?.classList.contains("qh-still")).toBe(true);
    expect(anims(preview.root)).toEqual(["", "", ""]);
  });

  it("stops every timer and walk on destroy (the host moved on during the march)", async () => {
    const { root, heroes } = opening("play", 3);
    start(heroes);
    await vi.advanceTimersByTimeAsync(1300);
    heroes.destroy?.();
    expect(vi.getTimerCount()).toBe(0);
    expect(env.cancelled).toBe(env.walks);
    await vi.advanceTimersByTimeAsync(5000);
    expect(root.dataset["scene"]).toBe("run");
  });
});

/** An answer as views/shootout-answer.ts draws it: a row per level team with its hero slot. */
function answerView(count: number): HTMLElement {
  const rows = ids(count).map((id) => h("li", { "data-shoot-team": id }, h("span", { class: "qp-shoot-label" }, h("span", { class: "qp-shoot-hero" }), h("span", { class: "qp-shoot-name" }))));
  const root = h("div", { class: "qp-view qp-shootout-answer" }, ...rows);
  document.body.append(root);
  return root;
}

function answer(mode: HeroMode, shootout: HeroShootout, count = 3) {
  const root = answerView(count);
  return { root, heroes: createShootoutReactions({ mode, teams: TEAMS, shootout, root }) };
}

describe("the heroes of a tiebreak answer", () => {
  it("puts a still hero in each row's slot and moves none before a result shows", () => {
    const { root } = answer("end", { teams: ids(3) });
    expect(root.querySelectorAll("[data-shoot-team] > .qp-shoot-label > .qp-shoot-hero > .qh-figure.qh-still")).toHaveLength(3);
    expect(anims(root)).toEqual(["", "", ""]);
  });

  it("marks at step 0, then the reveal (`react`): the scorers cheer, the missers sulk, the knocked-out trudge once, then all stand still", () => {
    const { root } = answer("end", { teams: ids(3), scored: ["t1", "t2"], out: ["t3"], react: true });
    expect(anims(root)).toEqual(["cheer", "cheer", "trudge"]);
    vi.advanceTimersByTime(TRUDGE_MS);
    // One cycle of the trudge (a loop in the pack) and it ends.
    expect(anims(root)).toEqual(["cheer", "cheer", ""]);
    expect(root.querySelector('[data-shoot-team="t3"] .qh-figure')?.classList.contains("qh-still")).toBe(true);
    vi.advanceTimersByTime(REACT_MS - TRUDGE_MS);
    expect(anims(root)).toEqual(["", "", ""]);
    const missed = answer("end", { teams: ids(2), scored: [], out: [], react: true }, 2);
    expect(anims(missed.root)).toEqual(["sulk", "sulk"]);
  });

  it("lets the winner cheer on, the only loop; the other one sulks for a moment", () => {
    const { root } = answer("end", { teams: ids(2), scored: ["t2"], out: [], winner: "t2", react: true }, 2);
    expect(anims(root)).toEqual(["sulk", "cheer"]);
    vi.advanceTimersByTime(5000);
    expect(anims(root)).toEqual(["", "cheer"]);
    // The end state without a reaction (a reload): the winner cheers, the rest stand still.
    expect(anims(answer("end", { teams: ids(2), scored: ["t2"], out: [], winner: "t2" }, 2).root)).toEqual(["", "cheer"]);
  });

  it("never moves in a preview or under reduced motion (bar the winner's pose)", () => {
    expect(anims(answer("still", { teams: ids(2), scored: ["t1"], out: [], winner: "t1", react: true }, 2).root)).toEqual(["", ""]);
    env.isReduced = true;
    expect(anims(answer("end", { teams: ids(3), scored: ["t1", "t2"], out: ["t3"], react: true }).root)).toEqual(["", "", ""]);
  });

  it("stops every timer on destroy", () => {
    const { heroes } = answer("end", { teams: ids(3), scored: ["t1", "t2"], out: ["t3"], react: true });
    heroes.destroy?.();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("the scenes' door for the shootout", () => {
  const context = (screen: string): SceneContext => ({ env: { lang: "en" }, screen: { screen }, state: { teams: TEAMS, bonus: {}, winner: null }, before: null });

  it("draws the opening and the answer only with the shootout their views hand over", () => {
    expect(createSceneHeroes(context("shootout"), { element: openingView() }, "still")).toBeUndefined();
    expect(createSceneHeroes(context("shootout-answer"), { element: answerView(2) }, "still")).toBeUndefined();
    const root = openingView();
    expect(createSceneHeroes(context("shootout"), { element: root, heroes: { shootout: { teams: ids(2) } } }, "still")).toBeDefined();
    expect(root.querySelectorAll(".qh-figure")).toHaveLength(2);
    const rows = answerView(2);
    expect(createSceneHeroes(context("shootout-answer"), { element: rows, heroes: { shootout: { teams: ids(2) } } }, "still")).toBeDefined();
    expect(rows.querySelectorAll(".qh-figure")).toHaveLength(2);
  });
});

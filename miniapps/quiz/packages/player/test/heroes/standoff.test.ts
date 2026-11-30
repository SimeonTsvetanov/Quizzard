// @vitest-environment jsdom
// The tiebreak's heroes (heroes/scenes/standoff.ts, heroes PLAN §3.5) with fake timers (jsdom has no layout: card
// places are given by hand). Covered: each level team's card gets its hero at the top with the crown moved onto it;
// the heroes face the middle; an arrival shakes fists one after another, then all sulk (`data-scene` run → done);
// a redraw after a tiebreak point makes that hero cheer for a moment; with a winner picked it cheers and the others
// sulk; reduced motion and first draws show the rest poses; previews stand still; destroy stops every timer. Plus the
// one door of the scenes (scenes/scene.ts): board, tie and final have heroes of their own, other screens none.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HeroGame, HeroMode, SceneContext } from "../../src/hero-types.ts";
import { createSceneHeroes } from "../../src/heroes/scenes/scene.ts";
import { createStandoff } from "../../src/heroes/scenes/standoff.ts";

const env = { isReduced: false, isColumn: false };

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(env, { isReduced: false, isColumn: false });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(prefers-reduced-motion: reduce)" && env.isReduced }));
  // Cards stand side by side, 300 px wide each, in a list as wide as all of them — or, in one column, as wide as it.
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const isCard = this.classList.contains("qp-tie-card");
    if (env.isColumn) return DOMRect.fromRect({ x: 20, width: 300 });
    const left = isCard ? [...(this.parentElement?.children ?? [])].indexOf(this) * 300 : 0;
    return DOMRect.fromRect({ x: left, width: isCard ? 300 : 300 * this.children.length });
  };
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

const TEAMS = [{ id: "t1", name: "Owls" }, { id: "t2", name: "Foxes" }, { id: "t3", name: "Bears" }];

const game = (bonus: Record<string, number> = {}, winner: string | null = null): HeroGame => ({ teams: TEAMS, bonus, winner });

/** A tie view as views/tie.ts draws it: a card per level team with its crown, name and points. */
function tieView(ids: readonly string[]): HTMLElement {
  const cards = document.createElement("ol");
  cards.className = "qp-tie-cards";
  for (const id of ids) {
    const card = document.createElement("li");
    card.className = "qp-tie-card";
    card.dataset["tieTeam"] = id;
    const crown = document.createElement("span");
    crown.className = "qp-tie-crown";
    const name = document.createElement("span");
    name.className = "qp-tie-name";
    card.append(crown, name);
    cards.append(card);
  }
  const root = document.createElement("div");
  root.className = "qp-view qp-tie";
  root.append(cards);
  document.body.append(root);
  return root;
}

function standoff(mode: HeroMode, state: HeroGame, before: HeroGame | null = null, ids: readonly string[] = ["t1", "t2"]) {
  const root = tieView(ids);
  return { root, heroes: createStandoff({ mode, state, before, root }) };
}

const anims = (root: HTMLElement): string[] => [...root.querySelectorAll<SVGElement>(".qh-tie-hero > .qh-figure > .ch")].map((art) => art.dataset["anim"] ?? "");

function start(heroes: { layout?: () => void }): void {
  heroes.layout?.();
  vi.advanceTimersToNextFrame();
  heroes.layout?.();
}

describe("the tiebreak's heroes", () => {
  it("puts a hero at the top of each card, above the name, with the crown moved onto it", () => {
    const { root } = standoff("end", game());
    const slots = [...root.querySelectorAll(".qp-tie-card > .qh-tie-hero")];
    expect(slots).toHaveLength(2);
    for (const slot of slots) {
      expect(slot.nextElementSibling?.classList.contains("qp-tie-name")).toBe(true);
      expect(slot.querySelector(":scope > .qh-figure + .qp-tie-crown")).not.toBeNull();
    }
    expect(root.hasAttribute("data-heroes")).toBe(true);
  });

  it("turns the heroes toward the middle: left of it they look right, right of it they look left", () => {
    const { root, heroes } = standoff("end", game(), null, ["t1", "t2", "t3"]);
    heroes.layout?.();
    const scales = [...root.querySelectorAll<HTMLElement>(".qh-tie-hero > .qh-figure")].map((figure) => figure.style.getPropertyValue("scale"));
    // The middle card (centre on the middle) takes its turn by its place: the second faces left.
    expect(scales).toEqual(["", "-1 1", "-1 1"]);
  });

  it("turns the heroes of one column in turns: the first looks right, the second left", () => {
    env.isColumn = true;
    const { root, heroes } = standoff("end", game());
    heroes.layout?.();
    const scales = [...root.querySelectorAll<HTMLElement>(".qh-tie-hero > .qh-figure")].map((figure) => figure.style.getPropertyValue("scale"));
    expect(scales).toEqual(["", "-1 1"]);
  });

  it("plays an arrival once: fists one after another toward the other, then they sulk", async () => {
    const { root, heroes } = standoff("play", game());
    start(heroes);
    expect(root.dataset["scene"]).toBe("run");
    await vi.advanceTimersByTimeAsync(0);
    expect(anims(root)).toEqual(["shake-fist", "idle"]);
    await vi.advanceTimersByTimeAsync(300);
    expect(anims(root)).toEqual(["shake-fist", "shake-fist"]);
    // A fist lasts 1.4 s (+ the safety margin of play() without an animationend in jsdom); the last one ends the scene.
    await vi.advanceTimersByTimeAsync(1400);
    expect(root.dataset["scene"]).toBe("done");
    await vi.advanceTimersByTimeAsync(400);
    expect(anims(root)).toEqual(["sulk", "sulk"]);
  });

  it("shows the rest poses at once under reduced motion and on a first draw", () => {
    env.isReduced = true;
    const reduced = standoff("play", game());
    start(reduced.heroes);
    expect(anims(reduced.root)).toEqual(["sulk", "sulk"]);
    expect(reduced.root.dataset["scene"]).toBeUndefined();
    env.isReduced = false;
    const first = standoff("end", game({}, "t2"));
    start(first.heroes);
    expect(anims(first.root)).toEqual(["sulk", "cheer"]);
  });

  it("makes a hero that got a tiebreak point cheer for a moment, then sulk again", () => {
    const { root } = standoff("end", game({ t2: 1 }), game());
    expect(anims(root)).toEqual(["sulk", "cheer"]);
    vi.advanceTimersByTime(1600);
    expect(anims(root)).toEqual(["sulk", "sulk"]);
  });

  it("lets the picked winner cheer on and the others sulk; no arrival once a winner is picked", () => {
    const { root, heroes } = standoff("play", game({ t1: 1 }, "t1"), game({ t1: 1 }));
    start(heroes);
    vi.advanceTimersByTime(5000);
    expect(anims(root)).toEqual(["cheer", "sulk"]);
    expect(root.dataset["scene"]).toBeUndefined();
  });

  it("keeps a preview's heroes still", () => {
    const { root, heroes } = standoff("still", game({ t1: 1 }), game());
    start(heroes);
    expect(root.querySelectorAll(".qh-figure.qh-still")).toHaveLength(2);
    expect(anims(root)).toEqual(["", ""]);
  });

  it("stops every timer on destroy", () => {
    const { root, heroes } = standoff("play", game());
    start(heroes);
    heroes.destroy?.();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(root.dataset["scene"]).toBe("run");
  });
});

describe("the scenes' one door", () => {
  const context = (screen: string): SceneContext => ({ env: { lang: "en" }, screen: { screen }, state: game(), before: null });

  it("draws the tie's heroes, and nothing for a screen without heroes of its own", () => {
    const root = tieView(["t1", "t2"]);
    expect(createSceneHeroes(context("tie"), { element: root }, "still")).toBeDefined();
    expect(root.querySelectorAll(".qh-figure")).toHaveLength(2);
    for (const screen of ["title", "rules", "__proto__", "constructor"]) expect(createSceneHeroes(context(screen), { element: root }, "still")).toBeUndefined();
  });

  it("draws the board and the final only with the standings their views hand over", () => {
    const root = document.createElement("div");
    expect(createSceneHeroes(context("board"), { element: root }, "still")).toBeUndefined();
    expect(createSceneHeroes(context("final"), { element: root }, "still")).toBeUndefined();
    expect(createSceneHeroes(context("final"), { element: root, heroes: { lines: [] } }, "still")).toBeDefined();
  });
});

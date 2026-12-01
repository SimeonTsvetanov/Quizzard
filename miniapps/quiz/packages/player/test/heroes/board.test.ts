// @vitest-environment jsdom
// The board's heroes (heroes/scenes/board.ts, board-layout.ts, board-row.ts) with fake timers and the hero stage's
// stubs (no layout, Web Animations, getBBox, matchMedia or ResizeObserver in jsdom). Covered: the stage and caption
// go into one grid with the list (one narrow column up to eight teams, the view's two from nine); a scene starts only
// with the first layout after the view's first frame (its first move once the list's rows stand) and plays to the standings, a first draw shows them at once, a preview stands still;
// the live stage's one status line reads the standings once per arrival and is cleared when the board goes; the row
// before the first points waves along; destroy leaves no timer.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardHeroesOptions, HeroMode, HeroStanding, HeroTeam } from "../../src/hero-types.ts";
import { createBoardHeroes } from "../../src/heroes/scenes/board.ts";
import { statusLine } from "../../src/render/status-line.ts";

const box = { width: 640, height: 440, actor: 106, ground: 30, isReduced: false };

class FakeObserver {
  observe(): void { /* the stage is laid out by hand here */ }
  unobserve(): void { /* not needed */ }
  disconnect(): void { /* not needed */ }
}

function define(name: string, read: (element: HTMLElement) => number): void {
  Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get(this: HTMLElement) { return read(this); } });
}

beforeEach(() => {
  vi.useFakeTimers();
  box.isReduced = false;
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(prefers-reduced-motion: reduce)" && box.isReduced }));
  vi.stubGlobal("ResizeObserver", FakeObserver);
  Element.prototype.animate = function () {
    const animation = { playbackRate: 1, onfinish: null, cancel: () => undefined };
    return animation as unknown as Animation;
  };
  Element.prototype.getAnimations = () => [];
  Object.defineProperty(SVGElement.prototype, "getBBox", { configurable: true, value: () => ({ x: -10, y: -10, width: 20, height: 20 }) });
  define("clientWidth", (element) => (element.classList.contains("qh-stage") ? box.width : 0));
  define("clientHeight", (element) => (element.classList.contains("qh-stage") ? box.height : 0));
  define("offsetHeight", (element) => {
    if (element.classList.contains("qh-gauge")) return box.actor;
    return element.classList.contains("qh-ground") ? box.ground : 0;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

const NAMES = ["Owls", "Foxes", "Bears", "Moles", "Cats", "Dogs", "Bats", "Rats", "Ants"];
const teamsOf = (count: number): HeroTeam[] => NAMES.slice(0, count).map((name, index) => ({ id: `t${String(index + 1)}`, name }));

/** Standings lines from totals before and gains of the round, best first. */
function lines(teams: readonly HeroTeam[], before: readonly number[], gained: readonly number[]): HeroStanding[] {
  const rows = teams.map((team, index) => ({ team, gained: gained[index] ?? 0, total: (before[index] ?? 0) + (gained[index] ?? 0) }));
  const sorted = [...rows].sort((a, b) => b.total - a.total);
  return sorted.map((row) => ({ ...row, rank: sorted.findIndex((other) => other.total === row.total) + 1 }));
}

/** A board view on a live stage, as views/board.ts draws it: root > head + list (with split as the view sets it). */
function board(mode: HeroMode, standing: readonly HeroStanding[], teams: readonly HeroTeam[], stage = "live"): { options: BoardHeroesOptions; root: HTMLElement; list: HTMLElement; live: HTMLElement } {
  const list = document.createElement("ol");
  list.className = "qp-board-rows";
  list.toggleAttribute("data-split", teams.length > 7);
  const root = document.createElement("div");
  root.append(document.createElement("header"), list);
  const canvas = document.createElement("div");
  canvas.append(root);
  const live = document.createElement("div");
  live.dataset["stage"] = stage;
  live.append(canvas);
  document.body.append(live);
  return { options: { lang: "en", mode, teams, lines: standing, round: { id: "r2", name: "Music" }, root, list }, root, list, live };
}

const places = (root: HTMLElement): string[] => [...root.querySelectorAll<HTMLElement>(".qh-actor")]
  .filter((actor) => actor.style.visibility !== "hidden")
  .sort((a, b) => Number(a.dataset["place"]) - Number(b.dataset["place"]))
  .map((actor) => actor.dataset["team"] ?? "");

describe("placing the hero stage", () => {
  it("puts the stage, its caption and the list into one grid; up to eight teams the list is one narrow column", () => {
    const teams = teamsOf(8);
    const { options, root, list } = board("end", lines(teams, [8, 7, 6, 5, 4, 3, 2, 1], [1]), teams);
    createBoardHeroes(options);
    const grid = root.querySelector<HTMLElement>(":scope > .qh-board");
    expect(root.hasAttribute("data-heroes")).toBe(true);
    expect(grid?.dataset["layout"]).toBe("side");
    expect([...(grid?.children ?? [])].map((child) => child.className)).toEqual(["qh-pane", "qh-caption", "qp-board-rows"]);
    expect(list.hasAttribute("data-split")).toBe(false);
    expect(list.dataset["shape"]).toBe("tall");
    expect(list.style.getPropertyValue("--qp-rows")).toBe("8");
  });

  it("from nine teams the list keeps the board's two columns under the stage; a short list sizes its rows as for six", () => {
    const nine = teamsOf(9);
    const wide = board("end", lines(nine, [9, 8, 7, 6, 5, 4, 3, 2, 1], [1]), nine);
    createBoardHeroes(wide.options);
    expect(wide.root.querySelector<HTMLElement>(".qh-board")?.dataset["layout"]).toBe("top");
    expect(wide.list.hasAttribute("data-split")).toBe(true);
    expect(wide.list.hasAttribute("data-shape")).toBe(false);
    const three = teamsOf(3);
    const short = board("end", lines(three, [3, 2, 1], [1]), three);
    createBoardHeroes(short.options);
    expect(short.list.style.getPropertyValue("--qp-rows")).toBe("6");
  });
});

describe("the scene", () => {
  const teams = teamsOf(4);
  // Before: Owls 3, Foxes 2, Bears 1, Moles 0; Moles gain 5.
  const change = lines(teams, [3, 2, 1, 0], [0, 0, 0, 5]);

  it("starts with the first layout after the view's first frame, reads the standings out once, and ends at the new places", async () => {
    const { options, root, live } = board("play", change, teams);
    const heroes = createBoardHeroes(options);
    const stage = root.querySelector<HTMLElement>(".qh-stage");
    heroes.layout();
    expect(stage?.dataset["scene"]).toBeUndefined();
    expect(places(root)).toEqual(["t1", "t2", "t3", "t4"]); // the order before the round
    expect(root.querySelector(".qh-board")?.hasAttribute("data-waiting")).toBe(true);
    expect(live.querySelector("[data-qh-status]")).toBeNull();
    vi.advanceTimersToNextFrame();
    heroes.layout();
    expect(stage?.dataset["scene"]).toBe("run");
    expect(root.querySelector(".qh-board")?.hasAttribute("data-waiting")).toBe(false);
    const status = live.querySelector<HTMLElement>(":scope > [data-qh-status]");
    expect(status?.getAttribute("role")).toBe("status");
    expect(status?.textContent).toBe("After Music: 1. Moles, 2. Owls, 3. Foxes");
    heroes.layout(); // a later layout starts nothing again
    await vi.advanceTimersByTimeAsync(20_000);
    expect(stage?.dataset["scene"]).toBe("done");
    expect(stage?.hasAttribute("data-skipped")).toBe(false);
    expect(stage?.dataset["ops"]).toBe(stage?.dataset["opsPlanned"]);
    expect(places(root)).toEqual(["t4", "t1", "t2", "t3"]);
    expect([...root.querySelectorAll(".qh-gain")].map((gain) => gain.textContent)).toEqual(["+5"]);
    heroes.destroy();
    expect(status?.textContent).toBe("");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("a layout before the first frame (a font that arrived, a resize) starts nothing; destroy then leaves no frame asked for", () => {
    const { options, root } = board("play", change, teams);
    const heroes = createBoardHeroes(options);
    heroes.layout();
    heroes.layout();
    expect(root.querySelector<HTMLElement>(".qh-stage")?.dataset["scene"]).toBeUndefined();
    expect(root.querySelector(".qh-board")?.hasAttribute("data-waiting")).toBe(true);
    heroes.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("destroy during the scene stops every timer and empties the stage", () => {
    const { options, root } = board("play", change, teams);
    const heroes = createBoardHeroes(options);
    heroes.layout();
    vi.advanceTimersToNextFrame();
    heroes.layout();
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    heroes.destroy();
    expect(vi.getTimerCount()).toBe(0);
    expect(root.querySelectorAll(".qh-actor")).toHaveLength(0);
  });

  it("a first draw shows the standings at once and reads nothing out; a preview stands still", async () => {
    const end = board("end", change, teams);
    const heroes = createBoardHeroes(end.options);
    heroes.layout();
    heroes.layout();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(end.root.querySelector<HTMLElement>(".qh-stage")?.dataset["scene"]).toBeUndefined();
    expect(places(end.root)).toEqual(["t4", "t1", "t2", "t3"]);
    expect(end.live.querySelector("[data-qh-status]")).toBeNull();
    const still = board("still", change, teams, "preview");
    createBoardHeroes(still.options).layout();
    expect(still.root.querySelector(".qh-stage")?.classList.contains("qh-still")).toBe(true);
    expect(places(still.root)).toEqual(["t4", "t1", "t2", "t3"]);
  });

  it("under reduced motion the arrival is the end state at once", () => {
    box.isReduced = true;
    const { options, root } = board("play", change, teams);
    const heroes = createBoardHeroes(options);
    heroes.layout();
    vi.advanceTimersToNextFrame();
    heroes.layout();
    expect(root.querySelector<HTMLElement>(".qh-stage")?.dataset["scene"]).toBe("done");
    expect(places(root)).toEqual(["t4", "t1", "t2", "t3"]);
  });

  it("sets the stage at once, but its first move waits for the list's rows to rise into place (the view's entrance)", () => {
    // jsdom has no CSSAnimation: a stand-in class, and a row's rise 200 ms into its 1000 ms (delay + duration); an
    // animation of anything else is not waited for.
    class FakeCssAnimation {
      readonly playState = "running";
      readonly playbackRate = 1;
      constructor(readonly animationName: string, readonly currentTime: number, readonly effect: { getComputedTiming(): { endTime: number } }) {}
    }
    vi.stubGlobal("CSSAnimation", FakeCssAnimation);
    const { options, root, list } = board("play", change, teams);
    const rise = new FakeCssAnimation("qp-rise", 200, { getComputedTiming: () => ({ endTime: 1000 }) });
    const other = new FakeCssAnimation("qp-grow", 0, { getComputedTiming: () => ({ endTime: 5000 }) });
    list.getAnimations = () => [rise, other] as unknown as Animation[];
    const heroes = createBoardHeroes(options);
    const stage = root.querySelector<HTMLElement>(".qh-stage");
    heroes.layout();
    vi.advanceTimersToNextFrame();
    heroes.layout();
    expect(stage?.dataset["scene"]).toBe("run");
    expect(stage?.dataset["ops"]).toBe("0");
    vi.advanceTimersByTime(780);
    expect(stage?.dataset["ops"]).toBe("0");
    vi.advanceTimersByTime(40);
    expect(Number(stage?.dataset["ops"])).toBeGreaterThan(0);
    heroes.destroy();
  });
});

describe("the points on the heroes", () => {
  it("are written as the quiz's language writes numbers, halves included, with its plural; the +N too", () => {
    const teams = teamsOf(3);
    const bg = board("end", lines(teams, [10_000, 1, 0.5], [2.5, 0, 0.5]), teams);
    createBoardHeroes({ ...bg.options, lang: "bg" }).layout();
    const chips = (root: HTMLElement): string[] => [...root.querySelectorAll(".qh-points")].map((chip) => chip.textContent);
    expect(chips(bg.root)).toEqual(["10\u00a0002,5 точки", "1 точка", "1 точка"]);
    expect([...bg.root.querySelectorAll(".qh-gain")].map((gain) => gain.textContent)).toEqual(["+2,5", "+0,5"]);
    const en = board("end", lines(teams, [10_000, 1, 0.5], [2.5, 0, 0]), teams);
    createBoardHeroes(en.options).layout();
    expect(chips(en.root)).toEqual(["10,002.5 points", "1 point", "0.5 points"]);
  });
});

describe("before the first points", () => {
  it("the first five teams stand in a row in the order they were entered and wave along it once", async () => {
    const teams = teamsOf(7);
    const { options, root, live } = board("play", lines(teams, [], []), teams);
    const heroes = createBoardHeroes(options);
    const row = root.querySelector<HTMLElement>(".qh-row");
    expect([...root.querySelectorAll<HTMLElement>(".qh-row-item")].map((item) => item.dataset["team"])).toEqual(["t1", "t2", "t3", "t4", "t5"]);
    expect(root.querySelector(".qh-caption")?.textContent).toBe("Everyone is here. Waiting for the first points.");
    heroes.layout();
    expect(row?.dataset["scene"]).toBe("done");
    vi.advanceTimersToNextFrame();
    heroes.layout();
    expect(row?.dataset["scene"]).toBe("run");
    expect(live.querySelector("[data-qh-status]")).toBeNull(); // the list itself says "No points yet"
    await vi.advanceTimersByTimeAsync(10_000);
    expect(row?.dataset["scene"]).toBe("done");
    heroes.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("statusLine", () => {
  it("is one element beside the canvas of a live stage, made once; none off a live stage", () => {
    const { root, live } = board("end", [], []);
    const first = statusLine(root);
    expect(first?.parentElement).toBe(live);
    expect(statusLine(root)).toBe(first);
    expect(live.querySelectorAll("[data-qh-status]")).toHaveLength(1);
    expect(statusLine(board("end", [], [], "preview").root)).toBeNull();
  });
});

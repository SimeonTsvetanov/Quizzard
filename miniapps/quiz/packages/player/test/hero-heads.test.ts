// @vitest-environment jsdom
// The small heads of the lists (views/heroes.ts `heroHead`, `hopHead`; heroes PLAN §3.7): made from the heroes'
// own figure, still, for the team's hero and colour (resolved like every view's, so a team from an older host
// is drawn by its place); none with the heroes off or not here. Score entry makes a head hop when its team's
// points go up on the live stage, never off it, never under reduced motion.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEnv } from "../src/env.ts";
import { step } from "../src/game/step.ts";
import type { GameState } from "../src/game/state.ts";
import { createCast } from "../src/hero-cast.ts";
import type { FigureOptions, HeroesApi } from "../src/hero-types.ts";
import { contextOf } from "../src/views/context.ts";
import { heroHead, hopHead } from "../src/views/heroes.ts";
import { scoreView } from "../src/views/score.ts";
import { newGame, quizFile } from "./helpers.ts";

/** The figures asked for, and an API that draws each as a plain element. */
const drawn: FigureOptions[] = [];
const api: HeroesApi = {
  figure: (options) => {
    drawn.push(options);
    const element = document.createElement("span");
    element.className = "figure";
    return { element, setMode: () => undefined, wave: () => Promise.resolve(), cast: () => Promise.resolve() };
  },
  teams: () => { throw new Error("not drawn here"); },
  scene: () => undefined,
};

let isReduced = false;
let hops: Element[] = [];
beforeEach(() => {
  drawn.length = 0;
  hops = [];
  isReduced = false;
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(prefers-reduced-motion: reduce)" && isReduced }));
  // jsdom has no Web Animations: each call is noted as a hop of its element.
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    value(this: Element) {
      hops.push(this);
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Element.prototype, "animate");
});

const file = quizFile([1, 1], 3);
const env = createEnv({ file, dispatch: () => undefined, cast: createCast(api) });
const game: GameState = { ...newGame([1, 1], 3), heroes: true };

describe("heroHead", () => {
  it("is the team's hero, still, in a head of its own", () => {
    const [team] = game.teams;
    const head = heroHead(env, game, 0);
    expect(head?.className).toBe("qp-head");
    expect(head?.firstElementChild?.className).toBe("figure");
    expect(drawn).toEqual([{ hero: team?.hero, colour: team?.colour, mode: "still" }]);
  });

  it("draws a team without a hero or colour by its place, like every view", () => {
    const teams = game.teams.map(({ id, name }) => ({ id, name }));
    heroHead(env, { ...game, teams } as unknown as GameState, 2);
    expect(drawn).toEqual([{ hero: "banana-grump", colour: 2, mode: "still" }]);
  });

  it("is none with the heroes off, not here yet, or for a team that does not exist", () => {
    expect(heroHead(env, newGame([1, 1], 3), 0)).toBeNull();
    expect(heroHead(createEnv({ file, dispatch: () => undefined }), game, 0)).toBeNull();
    expect(heroHead(env, game, 3)).toBeNull();
    expect(heroHead(env, game, -1)).toBeNull();
    expect(drawn).toEqual([]);
  });
});

describe("hopHead", () => {
  it("hops once, not under reduced motion, nothing without a head", () => {
    const head = document.createElement("span");
    hopHead(head);
    expect(hops).toEqual([head]);
    isReduced = true;
    hopHead(head);
    hopHead(null);
    expect(hops).toEqual([head]);
  });
});

describe("score entry", () => {
  /** The game on round 1's score entry. */
  const atScore = step(game, { type: "jump", index: game.screens.findIndex((screen) => screen.screen === "score") });
  const [first, second] = atScore.teams;
  if (first === undefined || second === undefined) throw new Error("teams");
  const morePoints = (state: GameState, teamId: string, value: number): GameState => step(state, { type: "setScore", roundId: "r1", teamId, value });

  it("puts a head before every name; the name stays a text of its own beside it", () => {
    const view = scoreView.stage(contextOf(env, atScore, { canEdit: true, clock: null, isLive: true }));
    const names = [...view.element.querySelectorAll(".qp-score-name")];
    expect(names.map((name) => name.firstElementChild?.className)).toEqual(["qp-head", "qp-head", "qp-head"]);
    expect(names.map((name) => name.textContent)).toEqual(atScore.teams.map((team) => team.name));
  });

  it("on the live stage, the head of a team whose points go up hops; down or the same, none", () => {
    const view = scoreView.stage(contextOf(env, atScore, { canEdit: true, clock: null, isLive: true }));
    const raised = morePoints(atScore, second.id, 2);
    view.sync?.(raised);
    const head = view.element.querySelector(`[data-score-row="${second.id}"] .qp-head`);
    expect(hops).toEqual([head]);
    view.sync?.(morePoints(raised, second.id, 1));
    view.sync?.(morePoints(raised, second.id, 1));
    expect(hops).toEqual([head]);
  });

  it("a rename keeps the head", () => {
    const view = scoreView.stage(contextOf(env, atScore, { canEdit: true, clock: null, isLive: true }));
    view.sync?.({ ...atScore, teams: atScore.teams.map((team) => (team.id === first.id ? { ...team, name: "Owls" } : team)) });
    const name = view.element.querySelector(`[data-score-row="${first.id}"] .qp-score-name`);
    expect(name?.textContent).toBe("Owls");
    expect(name?.querySelector(".qp-head")).not.toBeNull();
  });

  it("previews and the host panel never hop", () => {
    const preview = scoreView.stage(contextOf(env, atScore, { canEdit: false, clock: null }));
    const panel = scoreView.panel?.(contextOf(env, atScore, { canEdit: true, clock: null }));
    preview.sync?.(morePoints(atScore, first.id, 3));
    panel?.sync?.(morePoints(atScore, first.id, 3));
    expect(preview.element.querySelectorAll(".qp-head")).toHaveLength(3);
    expect(panel?.element.querySelectorAll(".qp-head")).toHaveLength(3);
    expect(hops).toEqual([]);
  });
});

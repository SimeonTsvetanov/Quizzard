// @vitest-environment jsdom
// The main side's seams for the heroes (heroes PLAN §3.1, H-06): a view learns whether the live stage
// arrived from another screen and what it showed before; every dropped view is destroyed (stage and
// host panel); a switch of the setting or the heroes' arrival draws the views again; a resting stage
// (presenting) draws its next show as a first draw; the heroes measure a new screen with its entrance at its end.
import type { Registry } from "@simeonts/quizzard-quiz-core/play";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEnv } from "../src/env.ts";
import type { GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import { type Cast, createCast } from "../src/hero-cast.ts";
import type { HeroesApi } from "../src/hero-types.ts";
import type { Commands } from "../src/ui/commands.ts";
import { createPanel } from "../src/ui/panel.ts";
import { withEntranceDone } from "../src/ui/screen-slot.ts";
import { type Stage, createStage } from "../src/ui/stage.ts";
import type { DrawnView, PlayEnv, ViewContext, ViewEntry } from "../src/views/context.ts";
import { newGame, quizFile } from "./helpers.ts";

// jsdom has no ResizeObserver (the stage watches its own size); nothing here depends on a size.
class NoResize {
  observe(): void { /* not needed */ }
  unobserve(): void { /* not needed */ }
  disconnect(): void { /* not needed */ }
}
beforeEach(() => { vi.stubGlobal("ResizeObserver", NoResize); });
afterEach(() => { vi.unstubAllGlobals(); });

/** One drawing of the recording view: what it was told, and whether it was destroyed. */
interface Drawing {
  readonly where: "stage" | "panel";
  readonly index: number;
  readonly isLive: boolean;
  readonly arrived: boolean;
  readonly before: GameState | null;
  readonly view: DrawnView & { readonly destroy: ReturnType<typeof vi.fn> };
}

/** A view for every screen that records each drawing, on the stage and in the panel. */
function recorder(): { readonly views: Registry<ViewEntry>; readonly drawings: Drawing[] } {
  const drawings: Drawing[] = [];
  const draw = (where: Drawing["where"], context: ViewContext): DrawnView => {
    const view = { element: document.createElement("div"), destroy: vi.fn() };
    drawings.push({ where, index: context.state.index, isLive: context.isLive, arrived: context.arrived, before: context.before, view });
    return view;
  };
  const entry: ViewEntry = { id: "any", stage: (context) => draw("stage", context), panel: (context) => draw("panel", context) };
  const views: Registry<ViewEntry> = { register: () => undefined, get: () => entry, has: () => true, list: () => [entry] };
  return { views, drawings };
}

// A figure is drawn by the panel's scores card (a head per team, H-10); the teams list is not drawn here.
const api: HeroesApi = { figure: () => ({ element: document.createElement("span"), setMode: () => undefined, wave: () => Promise.resolve(), cast: () => Promise.resolve() }), teams: () => { throw new Error("not drawn here"); }, scene: () => undefined };
const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

/** An env whose every screen is the recording view; `cast` = the heroes (none when left out). */
function setup(cast?: Cast): { env: PlayEnv; drawings: Drawing[] } {
  const { views, drawings } = recorder();
  return { env: { ...createEnv({ file: quizFile([2, 1]), dispatch: () => undefined, cast }), views }, drawings };
}

const stages: Stage[] = [];
afterEach(() => { for (const stage of stages.splice(0)) stage.destroy(); });
function liveStage(env: PlayEnv, isLive = true): Stage {
  const stage = createStage(env, { canEdit: false, isLive });
  document.body.append(stage.element);
  stages.push(stage);
  return stage;
}

const first: GameState = { ...newGame(), heroes: true };
const second = step(first, { type: "next" });
const third = step(second, { type: "next" });

describe("arrived and before", () => {
  it("the live stage arrives only after a draw of another screen; the first draw and a redraw of the same screen do not", () => {
    const { env, drawings } = setup();
    const stage = liveStage(env);
    stage.show(first);
    stage.show(second);
    stage.redraw();
    expect(drawings.map(({ index, arrived }) => `${String(index)} ${String(arrived)}`)).toEqual(["0 false", "1 true", "1 false"]);
    expect(drawings.map(({ before }) => before)).toEqual([null, first, second]);
  });

  it("a preview never arrives", () => {
    const { env, drawings } = setup();
    const preview = liveStage(env, false);
    preview.show(first);
    preview.show(second);
    expect(drawings.map(({ arrived, isLive }) => [arrived, isLive])).toEqual([[false, false], [false, false]]);
  });

  it("a resting stage ends its view at once, and its first show after presenting is a first draw, not a replay", () => {
    const { env, drawings } = setup();
    const stage = liveStage(env);
    stage.show(first);
    stage.show(second);
    stage.rest();
    expect(drawings[1]?.view.destroy).toHaveBeenCalledTimes(1);
    stage.show(third); // the game moved on while the audience window played it
    expect(drawings[2]).toMatchObject({ index: 2, arrived: false });
    stage.show(step(third, { type: "back" }));
    expect(drawings[3]).toMatchObject({ index: 1, arrived: true });
    expect(drawings[1]?.view.destroy).toHaveBeenCalledTimes(1); // a rested view is not destroyed twice
  });
});

describe("views are destroyed wherever they are dropped", () => {
  it("by the stage when it draws another view, and by Stage.destroy", () => {
    const { env, drawings } = setup();
    const stage = liveStage(env);
    stage.show(first);
    stage.show(second);
    expect(drawings[0]?.view.destroy).toHaveBeenCalledTimes(1);
    expect(drawings[1]?.view.destroy).not.toHaveBeenCalled();
    stage.destroy();
    expect(drawings[1]?.view.destroy).toHaveBeenCalledTimes(1);
  });

  it("by the host panel when it replaces its controls or previews, and by its destroy", () => {
    const { env, drawings } = setup();
    const commands: Commands = { dispatch: () => undefined, openMenu: () => undefined, openScores: () => undefined, toggleFullscreen: () => undefined, toggleAudience: () => undefined, exit: null };
    const panel = createPanel(env, commands);
    document.body.append(panel.element);
    panel.update(first);
    const before = drawings.slice();
    expect(before.map(({ where }) => where).sort()).toEqual(["panel", "stage", "stage"]);
    panel.update(second);
    for (const drawing of before) expect(drawing.view.destroy).toHaveBeenCalledTimes(1);
    const shown = drawings.slice(before.length);
    panel.destroy();
    for (const drawing of shown) expect(drawing.view.destroy).toHaveBeenCalledTimes(1);
  });
});

describe("the heroes in the redraw keys", () => {
  it("switching the heroes off and on draws the stage again", () => {
    const { env, drawings } = setup();
    const stage = liveStage(env);
    stage.show(first);
    stage.show(first); // nothing changed: only synced
    stage.show(newGame());
    stage.show(first);
    expect(drawings).toHaveLength(3);
    expect(drawings.map(({ arrived }) => arrived)).toEqual([false, false, false]);
  });

  it("the heroes' arrival draws the stage and the panel's controls again, in their end state", async () => {
    const cast = createCast(() => Promise.resolve(api));
    const { env, drawings } = setup(cast);
    const stage = liveStage(env);
    const commands: Commands = { dispatch: () => undefined, openMenu: () => undefined, openScores: () => undefined, toggleFullscreen: () => undefined, toggleAudience: () => undefined, exit: null };
    const panel = createPanel(env, commands);
    stage.show(first);
    panel.update(first);
    const drawn = drawings.length;
    cast.want();
    await settle();
    stage.show(first);
    panel.update(first);
    const again = drawings.slice(drawn);
    expect(again.map(({ where }) => where).sort()).toEqual(["panel", "stage", "stage", "stage"]);
    expect(again.every(({ arrived }) => !arrived)).toBe(true);
    panel.destroy();
  });

  it("Panel.redraw draws both previews and the controls again", () => {
    const { env, drawings } = setup();
    const commands: Commands = { dispatch: () => undefined, openMenu: () => undefined, openScores: () => undefined, toggleFullscreen: () => undefined, toggleAudience: () => undefined, exit: null };
    const panel = createPanel(env, commands);
    panel.update(first);
    const drawn = drawings.length;
    panel.redraw();
    expect(drawings.slice(drawn).map(({ where }) => where).sort()).toEqual(["panel", "stage", "stage"]);
    panel.destroy();
  });
});

describe("the hero mode mark", () => {
  it("is on a view only while the heroes are on and here: end on a first draw, play on arrival, still in a preview, end once resting", () => {
    const { env } = setup(createCast(api));
    const stage = liveStage(env);
    const preview = liveStage(env, false);
    const mode = (of: Stage): string | null => of.element.querySelector("[data-hero-mode]")?.getAttribute("data-hero-mode") ?? null;
    stage.show(first);
    expect(mode(stage)).toBe("end");
    stage.show(second);
    expect(mode(stage)).toBe("play");
    stage.rest();
    expect(mode(stage)).toBe("end");
    preview.show(second);
    expect(mode(preview)).toBe("still");
    stage.show(step(newGame(), { type: "next" }));
    expect(mode(stage)).toBeNull();
  });

  it("is never there while the heroes have not arrived", () => {
    const { env } = setup(createCast(() => new Promise<HeroesApi>(() => undefined)));
    const stage = liveStage(env);
    stage.show(first);
    stage.show(second);
    expect(stage.element.querySelector("[data-hero-mode]")).toBeNull();
  });
});

/** A CSS animation as far as withEntranceDone uses it: its name, where it is, and a finish() that moves it to its end. */
class FakeCssAnimation {
  constructor(readonly animationName: string, public currentTime: number, private readonly end: number) {}
  finish(): void {
    this.currentTime = this.end;
  }
}

describe("the heroes' layout and the entrance", () => {
  it("measures with the screen's entrance at its end (a part rising into place is no cut) and puts it back; the heroes' own animations stay", () => {
    vi.stubGlobal("CSSAnimation", FakeCssAnimation);
    const root = document.createElement("div");
    const rising = new FakeCssAnimation("qp-rise", 120, 900);
    const waving = new FakeCssAnimation("ch-wave-all", 300, 1400);
    root.getAnimations = () => [rising, waving] as unknown as Animation[];
    const seen: number[] = [];
    withEntranceDone(root, () => { seen.push(rising.currentTime, waving.currentTime); });
    expect(seen).toEqual([900, 300]);
    expect(rising.currentTime).toBe(120);
  });

  it("hands the view the scene's layout, run with the entrance at its end", () => {
    vi.stubGlobal("CSSAnimation", FakeCssAnimation);
    const rising = new FakeCssAnimation("qp-rise", 120, 900);
    // jsdom has no Web Animations: every element gets the one rising part for this test only.
    Element.prototype.getAnimations = () => [rising] as unknown as Animation[];
    try {
      const seen: number[] = [];
      const { env } = setup(createCast({ ...api, scene: () => ({ layout: () => { seen.push(rising.currentTime); } }) }));
      liveStage(env).show(first);
      expect(seen[0]).toBe(900);
      expect(rising.currentTime).toBe(120);
    } finally {
      Reflect.deleteProperty(Element.prototype, "getAnimations");
    }
  });
});

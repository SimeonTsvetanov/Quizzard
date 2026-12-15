// @vitest-environment jsdom
// The player's seam for "Play online" (online ARCHITECTURE §2, ON-04a) with a fake extension: each hook is called when
// it is given — the reducer it wraps sees every move, its views draw on the host's stage and the audience's, its saved
// part rides in the saved game and comes back on the next start, its buttons follow "Play alone", its face sets the
// bar's main button, and `attach` gets a working host whose cleanup runs as the player stops — and a player with
// hooks that change nothing draws and saves exactly what a player without an extension does.
import { type Registry, createRegistry } from "@simeonts/quizzard-quiz-core/play";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAudience } from "../src/audience.ts";
import { CHANNEL_MARK, CHANNEL_VERSION, type Transport } from "../src/channel.ts";
import type { ExtensionHost, PlayerExtension } from "../src/extension.ts";
import { toSaved } from "../src/game/save.ts";
import { createPlayer } from "../src/play.ts";
import type { GameStorage, Player } from "../src/player-types.ts";
import type { ViewEntry } from "../src/views/context.ts";
import { newGame, quizFile } from "./helpers.ts";

class NoResize {
  observe(): void { /* not needed */ }
  unobserve(): void { /* not needed */ }
  disconnect(): void { /* not needed */ }
}
const stops: (() => void)[] = [];
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoResize);
  // jsdom has no font loading; a question's slide listens for it (render/fit.ts).
  if (!("fonts" in document)) Object.defineProperty(document, "fonts", { value: new EventTarget(), configurable: true });
});
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.unstubAllGlobals();
});

/** Storage in memory: the last value saved. */
function memory(): GameStorage & { readonly value: unknown } {
  let value: unknown = null;
  return { get value() { return value; }, load: () => value, save: (next) => { value = next; } };
}

/** A player of a two-round quiz with three teams, in a root of its own; destroyed after the test. */
function start(extension?: PlayerExtension, storage: GameStorage = memory()): { root: HTMLElement; player: Player } {
  const root = document.createElement("div");
  document.body.append(root);
  const player = createPlayer({ root, file: quizFile([2, 1]), storage, ...(extension ? { extension } : {}) });
  stops.push(() => { player.destroy(); root.remove(); });
  return { root, player };
}

/** The views with the title screen's replaced by one that draws a mark. */
function markedViews(views: Registry<ViewEntry>): Registry<ViewEntry> {
  const title: ViewEntry = { id: "title", stage: () => ({ element: Object.assign(document.createElement("div"), { className: "fake-title" }) }) };
  return createRegistry<ViewEntry>(views.list().map((view) => (view.id === "title" ? title : view)));
}

/** Lets the microtask in which the players of two languages change places run. */
const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

describe("a fake extension's hooks", () => {
  it("step wraps the reducer once and sees every move; what it returns is the game", () => {
    const seen: string[] = [];
    let wraps = 0;
    const { player } = start({ step: (inner) => { wraps += 1; return (state, action, kinds, quiz) => { seen.push(action.type); return action.type === "black" ? state : inner(state, action, kinds, quiz); }; } });
    for (const action of [{ type: "next" }, { type: "setSound", value: true }, { type: "black" }, { type: "next" }] as const) player.dispatch(action);
    expect(seen).toEqual(["next", "setSound", "black", "next"]);
    expect(wraps).toBe(1);
    expect(player.getState()).toMatchObject({ index: 2, sound: true, curtain: null });
  });

  it("views wrap the registry the host's stage draws from", () => {
    const { root } = start({ views: markedViews });
    expect(root.querySelector(".fake-title")).not.toBeNull();
  });

  it("views wrap the registry of the audience's stage too", () => {
    const listeners = new Set<(message: unknown) => void>();
    const transport: Transport = { post: () => undefined, subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; } };
    const root = document.createElement("div");
    const audience = createAudience({ root, transport, lang: "en", extension: { views: markedViews } });
    stops.push(() => { audience.destroy(); });
    for (const listener of listeners) listener({ mark: CHANNEL_MARK, v: CHANNEL_VERSION, body: { kind: "init", file: quizFile([1]), state: newGame([1]) } });
    expect(root.querySelector(".fake-title")).not.toBeNull();
  });

  it("saved.write lands in the saved game, and saved.read gets it back on the next start", () => {
    const storage = memory();
    const reads: unknown[] = [];
    const extension: PlayerExtension = {
      saved: {
        write: (state) => ({ online: { v: 1, at: state.index } }),
        read: (state, saved) => { reads.push(saved); return { ...state, online: { v: 1 } }; },
      },
    };
    const first = start(extension, storage);
    first.player.dispatch({ type: "next" });
    expect(storage.value).toEqual({ ...toSaved(first.player.getState()), online: { v: 1, at: 1 } });
    first.player.destroy();
    const second = start(extension, storage);
    expect(reads.at(-1)).toMatchObject({ index: 1, online: { v: 1, at: 1 } });
    expect(second.player.getState()).toMatchObject({ index: 1, online: { v: 1 } });
  });

  it("teamsActions are put after Play alone, in the host's row of buttons", () => {
    const button = Object.assign(document.createElement("button"), { className: "fake-online" });
    const { root, player } = start({ teamsActions: (context) => (context.canEdit ? [button] : []) });
    player.dispatch({ type: "next" });
    const row = root.querySelector(".qp-teams-actions");
    expect(row?.lastElementChild).toBe(button);
    expect(button.previousElementSibling?.hasAttribute("data-play-alone")).toBe(true);
  });

  it("face sets the bar's main button; null falls back to the player's own", () => {
    const { root: plainRoot } = start();
    const own = plainRoot.querySelector('[data-control="next"]')?.getAttribute("aria-label");
    const { root, player } = start({ face: (state) => (state.index === 1 ? { icon: "eye", text: "Lock answers", off: true } : null) });
    const main = (): Element | null => root.querySelector('[data-control="next"]');
    expect(main()?.getAttribute("aria-label")).toBe(own);
    player.dispatch({ type: "next" });
    expect(main()?.getAttribute("aria-label")).toBe("Lock answers");
    expect(main()?.getAttribute("aria-disabled")).toBe("true");
    player.dispatch({ type: "back" });
    expect(main()?.getAttribute("aria-label")).toBe(own);
    expect(main()?.hasAttribute("aria-disabled")).toBe(false);
  });
});

describe("attach", () => {
  /** A player whose extension keeps the host it was given and counts its attaches and cleanups. */
  function attached(): { player: Player; hosts: ExtensionHost[]; cleanups: () => number } {
    const hosts: ExtensionHost[] = [];
    let cleanups = 0;
    const { player } = start({ attach: (host) => { hosts.push(host); return () => { cleanups += 1; }; } });
    return { player, hosts, cleanups: () => cleanups };
  }

  it("gets a host whose getState, dispatch, adopt and onChange work", () => {
    const { player, hosts } = attached();
    const [host] = hosts;
    if (!host) throw new Error("attach was not called");
    const changes: [number, number][] = [];
    const stop = host.onChange((now, before) => { changes.push([before.index, now.index]); });
    expect(host.getState()).toBe(player.getState());
    host.dispatch({ type: "next" });
    expect(player.getState().index).toBe(1);
    host.adopt({ ...host.getState(), online: { v: 1 } });
    expect(player.getState().online).toEqual({ v: 1 });
    stop();
    host.dispatch({ type: "next" });
    expect(changes).toEqual([[0, 1], [1, 1]]);
  });

  it("its cleanup runs on destroy, and a language change attaches the new player", async () => {
    const { player, hosts, cleanups } = attached();
    player.dispatch({ type: "setLang", lang: "bg" });
    await settle();
    expect([hosts.length, cleanups()]).toEqual([2, 1]);
    player.destroy();
    expect(cleanups()).toBe(2);
  });
});

describe("hooks that change nothing", () => {
  /** What the root shows (its markup, read only), without the ids a counter numbers per drawn view. */
  const html = (root: HTMLElement): string => new XMLSerializer().serializeToString(root).replace(/qp-heroes-hint-\d+/g, "qp-heroes-hint");
  const inert: PlayerExtension = { step: (inner) => inner, views: (views) => views, saved: { write: () => ({}), read: (state) => state }, teamsActions: () => [], face: () => null, attach: () => () => undefined };

  it("draw and save what a player without an extension does, move by move", () => {
    const players = [undefined, inert, {}].map((extension) => {
      const storage = memory();
      return { storage, ...start(extension, storage) };
    });
    const moves = [{ type: "next" }, { type: "setSound", value: true }, { type: "next" }, { type: "next" }, { type: "black" }, { type: "uncover" }] as const;
    for (const action of moves) {
      for (const { player } of players) player.dispatch(action);
      const [first, ...rest] = players.map(({ root, player, storage }) => ({ html: html(root), state: player.getState(), saved: storage.value }));
      for (const other of rest) expect(other).toEqual(first);
      // Without an extension the saved game is the player's own fields, nothing more.
      expect(first?.saved).toEqual(first ? toSaved(first.state) : undefined);
    }
    expect(Object.keys(players[0]?.storage.value ?? {})).not.toContain("online");
  });
});

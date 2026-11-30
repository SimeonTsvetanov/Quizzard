// @vitest-environment jsdom
// The audience's window asks for its heroes whenever the host's game has them on (heroes PLAN §1.5): on
// the first game it is sent, and on any later one — the host may switch them on in the middle of a game.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAudience } from "../src/audience.ts";
import { CHANNEL_MARK, CHANNEL_VERSION, type ChannelMessage, type Transport } from "../src/channel.ts";
import type { GameState } from "../src/game/state.ts";
import type { HeroesApi } from "../src/hero-types.ts";
import { newGame, quizFile } from "./helpers.ts";

// jsdom has no ResizeObserver (the stage watches its own size); nothing here depends on a size.
class NoResize {
  observe(): void { /* not needed */ }
  unobserve(): void { /* not needed */ }
  disconnect(): void { /* not needed */ }
}
beforeEach(() => { vi.stubGlobal("ResizeObserver", NoResize); });

/** A transport whose peer is the test: `receive` delivers a message from the "host". */
function fakeHost(): { transport: Transport; receive(message: ChannelMessage): void } {
  const listeners = new Set<(message: unknown) => void>();
  return {
    transport: {
      post: () => undefined,
      subscribe(listener) {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
      },
    },
    receive(message) {
      for (const listener of listeners) listener({ mark: CHANNEL_MARK, v: CHANNEL_VERSION, body: message });
    },
  };
}

const off: GameState = { ...newGame([1]), heroes: false };
const on: GameState = newGame([1]);
let stop: (() => void) | null = null;
afterEach(() => { stop?.(); stop = null; });

/** Opens an audience window with a heroes loader and returns the host and the loader. */
function openAudience(): { host: ReturnType<typeof fakeHost>; load: () => Promise<HeroesApi> } {
  const host = fakeHost();
  const load = vi.fn((): Promise<HeroesApi> => new Promise<HeroesApi>(() => undefined));
  const root = document.createElement("div");
  document.body.append(root);
  const audience = createAudience({ root, transport: host.transport, lang: "en", heroes: load });
  stop = () => { audience.destroy(); };
  return { host, load };
}

describe("the audience's heroes", () => {
  it("are asked for when the first game has them on", () => {
    const { host, load } = openAudience();
    host.receive({ kind: "init", file: quizFile([1]), state: on });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("are not asked for while the host has them off, then asked for once when the host switches them on", () => {
    const { host, load } = openAudience();
    host.receive({ kind: "init", file: quizFile([1]), state: off });
    host.receive({ kind: "state", state: off });
    expect(load).not.toHaveBeenCalled();
    host.receive({ kind: "state", state: on });
    host.receive({ kind: "state", state: on });
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("an audience window closed before its heroes arrive", () => {
  it("draws nothing when they come: no view is built on the destroyed stage", async () => {
    const host = fakeHost();
    let arrive: (api: HeroesApi) => void = () => undefined;
    const scene = vi.fn();
    const api: HeroesApi = { figure: () => { throw new Error("not drawn here"); }, teams: () => { throw new Error("not drawn here"); }, scene };
    const root = document.createElement("div");
    document.body.append(root);
    const audience = createAudience({ root, transport: host.transport, lang: "en", heroes: () => new Promise<HeroesApi>((resolve) => { arrive = resolve; }) });
    host.receive({ kind: "init", file: quizFile([1]), state: on });
    audience.destroy();
    arrive(api);
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    expect(scene).not.toHaveBeenCalled();
    expect(root.childElementCount).toBe(0);
  });
});

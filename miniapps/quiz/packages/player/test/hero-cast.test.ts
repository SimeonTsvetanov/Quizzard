// @vitest-environment jsdom
// The player's hold on its heroes (heroes PLAN §1.5): an API given at once is there at once, a loader runs
// once on the first want(), and a failed load leaves the heroes off without a second try, kept and logged.
import { describe, expect, it, vi } from "vitest";
import { createCast } from "../src/hero-cast.ts";
import type { HeroFigure, HeroesApi } from "../src/hero-types.ts";

const api: HeroesApi = {
  figure: (): HeroFigure => ({ element: document.createElement("span"), setMode: () => undefined, wave: () => Promise.resolve() }),
  teams: () => ({ slot: () => document.createElement("span"), sync: () => undefined, hint: "", destroy: () => undefined }),
  board: () => ({ layout: () => undefined, destroy: () => undefined }),
};

/** Lets the loader's promise settle. */
const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

describe("createCast", () => {
  it("holds an API given at once from the start; want() and onReady() change nothing", async () => {
    const cast = createCast(api);
    const ready = vi.fn();
    cast.onReady(ready);
    expect(cast.get()).toBe(api);
    cast.want();
    await settle();
    expect(cast.get()).toBe(api);
    expect(ready).not.toHaveBeenCalled();
  });

  it("has no heroes without a source", () => {
    const cast = createCast(undefined);
    cast.want();
    expect(cast.get()).toBeNull();
  });

  it("loads lazily: nothing before want(), the loader once however often it is wanted, then every listener once", async () => {
    const load = vi.fn(() => Promise.resolve(api));
    const cast = createCast(load);
    const first = vi.fn();
    const second = vi.fn();
    cast.onReady(first);
    cast.onReady(second);
    await settle();
    expect(load).not.toHaveBeenCalled();
    expect(cast.get()).toBeNull();
    cast.want();
    cast.want();
    expect(cast.get()).toBeNull(); // on its way
    await settle();
    cast.want();
    await settle();
    expect(load).toHaveBeenCalledTimes(1);
    expect(cast.get()).toBe(api);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("calls no listener that stopped listening", async () => {
    const cast = createCast(() => Promise.resolve(api));
    const ready = vi.fn();
    const stop = cast.onReady(ready);
    stop();
    cast.want();
    await settle();
    expect(ready).not.toHaveBeenCalled();
    expect(cast.get()).toBe(api);
  });

  it("stays without heroes when the load fails: get() is null, no listener runs, no second load", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const load = vi.fn(() => Promise.reject(new Error("chunk failed")));
    const cast = createCast(load);
    const ready = vi.fn();
    cast.onReady(ready);
    cast.want();
    await settle();
    cast.want();
    await settle();
    expect(cast.get()).toBeNull();
    expect(ready).not.toHaveBeenCalled();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("keeps a failed load and logs it with its cause: never a silent failure", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const cause = new Error("chunk failed");
    const cast = createCast(() => Promise.reject(cause));
    expect(cast.hasFailed()).toBe(false);
    cast.want();
    expect(cast.hasFailed()).toBe(false); // on its way
    await settle();
    expect(cast.hasFailed()).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    const logged: unknown = warn.mock.calls[0]?.[1];
    expect(logged).toBeInstanceOf(Error);
    expect(logged instanceof Error ? logged.cause : null).toBe(cause);
  });

  it("tells its failure listeners once, and never after a load that worked", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const failing = createCast(() => Promise.reject(new Error("chunk failed")));
    const failed = vi.fn();
    failing.onFailed(failed);
    failing.want();
    failing.want();
    await settle();
    expect(failed).toHaveBeenCalledTimes(1);
    const working = createCast(() => Promise.resolve(api));
    const notFailed = vi.fn();
    working.onFailed(notFailed);
    working.want();
    await settle();
    expect(notFailed).not.toHaveBeenCalled();
  });

  it("has not failed after a load that worked, or with an API given at once", async () => {
    const cast = createCast(() => Promise.resolve(api));
    cast.want();
    await settle();
    expect(cast.hasFailed()).toBe(false);
    expect(createCast(api).hasFailed()).toBe(false);
  });
});

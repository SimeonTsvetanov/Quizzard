// A failed optional chunk (the menu swipe) must not reload the page the way a stale chunk does (audit 2026-12-11 G-05).
import { describe, expect, it } from "vitest";
import { importOptionalChunk, isOptionalChunkFailure, loadOptionalChunk } from "./optional-chunk.ts";

const CHROMIUM = (file: string): Error => new TypeError(`Failed to fetch dynamically imported module: https://quizmage.com/assets/${file}`);
const FIREFOX = (file: string): Error => new TypeError(`error loading dynamically imported module: https://quizmage.com/assets/${file}`);
const WEBKIT = new TypeError("Importing a module script failed.");
const swipe = new Set(["menu-swipe"]);

describe("isOptionalChunkFailure", () => {
  it("knows an optional chunk by the file the browser names", () => {
    expect(isOptionalChunkFailure(CHROMIUM("menu-swipe-BmbzPiBP.js"), swipe)).toBe(true);
    expect(isOptionalChunkFailure(FIREFOX("menu-swipe-BmbzPiBP.js"), swipe)).toBe(true);
  });

  it("leaves every other chunk to the reload, also while an optional one loads", () => {
    expect(isOptionalChunkFailure(CHROMIUM("help-Dk3x.js"), swipe)).toBe(false);
    expect(isOptionalChunkFailure(FIREFOX("menu-Dk3x.js"), swipe)).toBe(false);
    expect(isOptionalChunkFailure(CHROMIUM("menu-swipe-BmbzPiBP.js"), new Set())).toBe(false);
    expect(isOptionalChunkFailure(WEBKIT, new Set())).toBe(false);
  });

  it("takes a failure that names no file (WebKit) for the optional chunk only while one loads", () => {
    expect(isOptionalChunkFailure(WEBKIT, swipe)).toBe(true);
    expect(isOptionalChunkFailure("no Error at all", swipe)).toBe(true);
  });
});

describe("loadOptionalChunk", () => {
  it("returns the module, and counts the chunk as optional only while it loads", async () => {
    let isOptionalWhileLoading = false;
    const module = await loadOptionalChunk("menu-swipe", () => {
      isOptionalWhileLoading = isOptionalChunkFailure(CHROMIUM("menu-swipe-x.js"));
      return Promise.resolve({ start: true });
    });
    expect(module).toEqual({ start: true });
    expect(isOptionalWhileLoading).toBe(true);
    expect(isOptionalChunkFailure(CHROMIUM("menu-swipe-x.js"))).toBe(false);
  });

  it("returns undefined when the chunk does not arrive, never throws", async () => {
    await expect(loadOptionalChunk("menu-swipe", () => Promise.reject(CHROMIUM("menu-swipe-x.js")))).resolves.toBeUndefined();
    expect(isOptionalChunkFailure(WEBKIT)).toBe(false);
  });
});

describe("importOptionalChunk", () => {
  it("gives the import's failure to its caller, the chunk optional only while it loads", async () => {
    const failure = CHROMIUM("long-texts-en-x.js");
    await expect(importOptionalChunk("long-texts", () => Promise.reject(failure))).rejects.toBe(failure);
    expect(isOptionalChunkFailure(failure)).toBe(false);
  });

  it("two loads under one name: the chunk stays optional until the second one ends", async () => {
    let endFirst = (): void => undefined;
    let endSecond = (): void => undefined;
    const first = importOptionalChunk("long-texts", () => new Promise<void>((resolve) => { endFirst = resolve; }));
    const second = importOptionalChunk("long-texts", () => new Promise<void>((resolve) => { endSecond = resolve; }));
    endFirst();
    await first;
    expect(isOptionalChunkFailure(CHROMIUM("long-texts-bg-x.js"))).toBe(true);
    endSecond();
    await second;
    expect(isOptionalChunkFailure(CHROMIUM("long-texts-bg-x.js"))).toBe(false);
  });
});

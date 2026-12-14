// Unit tests for move-gate.ts: a move runs at once unless a taker takes it; one taker at a time.
import { afterEach, describe, expect, it, vi } from "vitest";
import { passMove, setMoveTaker } from "./move-gate.ts";

let release: (() => void) | null = null;
afterEach(() => {
  release?.();
  release = null;
});

describe("passMove", () => {
  it("no taker: the move runs at once", () => {
    const move = vi.fn();
    passMove(move);
    expect(move).toHaveBeenCalledOnce();
  });
  it("a taker that takes it: the move does not run (the taker reloads or runs it later)", () => {
    let held: (() => void) | null = null;
    release = setMoveTaker((proceed) => { held = proceed; return true; });
    const move = vi.fn();
    passMove(move);
    expect(move).not.toHaveBeenCalled();
    expect(held).toBe(move);
  });
  it("a taker that lets it go: the move runs at once", () => {
    release = setMoveTaker(() => false);
    const move = vi.fn();
    passMove(move);
    expect(move).toHaveBeenCalledOnce();
  });
  it("a stopped taker takes nothing; an older taker's stop does not remove a newer one", () => {
    const stopOld = setMoveTaker(() => true);
    const newer = vi.fn(() => true);
    release = setMoveTaker(newer);
    stopOld();
    passMove(vi.fn());
    expect(newer).toHaveBeenCalledOnce();
    release();
    const move = vi.fn();
    passMove(move);
    expect(move).toHaveBeenCalledOnce();
  });
});

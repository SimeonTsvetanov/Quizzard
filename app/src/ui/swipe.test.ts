// Unit tests of the swipe recogniser (swipe.ts): touch points of one gesture → left, right or nothing, and what a
// swipe does to the menu. The DOM side (where the menu button is on show, no other dialog) is covered by tests/e2e/menu-swipe.spec.ts.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { menuSwipeAction, recogniseSwipe, SWIPE_LIMITS, type SwipeGesture, type SwipeSample } from "./swipe.ts";

/** A one-finger touch gesture through the given points, `stepMs` apart. */
function gesture(points: readonly (readonly [number, number])[], extra: Partial<SwipeGesture> = {}, stepMs = 20): SwipeGesture {
  const samples: SwipeSample[] = points.map(([x, y], index) => ({ x, y, time: 1000 + index * stepMs, fingers: 1 }));
  return { pointerType: "touch", isStartOwned: false, isCancelled: false, samples, ...extra };
}

/** Points from a start to an end in `steps` equal moves. */
function line(from: readonly [number, number], to: readonly [number, number], steps = 8): [number, number][] {
  return Array.from({ length: steps + 1 }, (_, i) => [from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps]);
}

describe("recogniseSwipe", () => {
  it("a quick flick to the left is a left swipe, to the right a right swipe", () => {
    expect(recogniseSwipe(gesture(line([300, 400], [120, 410])))).toBe("left");
    expect(recogniseSwipe(gesture(line([60, 400], [260, 395])))).toBe("right");
  });

  it("works from anywhere on the screen, the edges included", () => {
    expect(recogniseSwipe(gesture(line([359, 300], [200, 300])))).toBe("left");
    expect(recogniseSwipe(gesture(line([0, 300], [150, 300])))).toBe("right");
  });

  it("a vertical scroll is nothing, however far the finger also moved sideways", () => {
    expect(recogniseSwipe(gesture(line([180, 600], [185, 150])))).toBeNull();
    expect(recogniseSwipe(gesture(line([300, 600], [200, 300])))).toBeNull();
  });

  it("a diagonal is nothing: the sideways distance must be twice the drift", () => {
    expect(recogniseSwipe(gesture(line([300, 400], [200, 349])))).toBeNull(); // 100 across, 51 up: under 2 : 1
    expect(recogniseSwipe(gesture(line([300, 400], [200, 350])))).toBe("left"); // exactly 2 : 1
  });

  it("a scroll down and back up is no swipe even if it ends level (the largest drift counts)", () => {
    expect(recogniseSwipe(gesture([[300, 400], [280, 250], [240, 300], [190, 400]]))).toBeNull();
  });

  it("too short is nothing", () => {
    expect(recogniseSwipe(gesture(line([300, 400], [300 - SWIPE_LIMITS.minDistance + 1, 400])))).toBeNull();
    expect(recogniseSwipe(gesture(line([300, 400], [300 - SWIPE_LIMITS.minDistance, 400])))).toBe("left");
  });

  it("a tap and a finger that goes and comes back are nothing", () => {
    expect(recogniseSwipe(gesture([[200, 300], [202, 301]]))).toBeNull();
    expect(recogniseSwipe(gesture([[300, 300], [150, 300], [290, 300]]))).toBeNull();
  });

  it("too slow is nothing (a drag, or a long press that selects text)", () => {
    const points = line([300, 400], [100, 400], 10);
    expect(recogniseSwipe(gesture(points, {}, SWIPE_LIMITS.maxDuration / 10))).toBe("left");
    expect(recogniseSwipe(gesture(points, {}, SWIPE_LIMITS.maxDuration / 10 + 1))).toBeNull();
  });

  it("two fingers at any moment are never a swipe (pinch zoom)", () => {
    const base = gesture(line([300, 400], [100, 400]));
    const samples = base.samples.map((sample, i) => (i === 3 ? { ...sample, fingers: 2 } : sample));
    expect(recogniseSwipe({ ...base, samples })).toBeNull();
  });

  it("a mouse or a pen does nothing", () => {
    expect(recogniseSwipe(gesture(line([300, 400], [100, 400]), { pointerType: "mouse" }))).toBeNull();
    expect(recogniseSwipe(gesture(line([300, 400], [100, 400]), { pointerType: "pen" }))).toBeNull();
  });

  it("a start on something that owns sideways moves (a sideways scroller, a field: swipe-start.ts) belongs to it", () => {
    expect(recogniseSwipe(gesture(line([300, 400], [100, 400]), { isStartOwned: true }))).toBeNull();
  });

  it("a gesture the browser or the system took (touchcancel) does nothing", () => {
    expect(recogniseSwipe(gesture(line([300, 400], [100, 400]), { isCancelled: true }))).toBeNull();
  });

  it("no points is nothing", () => {
    expect(recogniseSwipe(gesture([]))).toBeNull();
  });

  const sample = fc.record({ x: fc.double({ min: -2000, max: 2000, noNaN: true }), y: fc.double({ min: -2000, max: 2000, noNaN: true }), time: fc.double({ min: 0, max: 1e6, noNaN: true }), fingers: fc.integer({ min: 0, max: 5 }) });
  const anyGesture = fc.record({ pointerType: fc.constantFrom("touch", "pen", "mouse", ""), isStartOwned: fc.boolean(), isCancelled: fc.boolean(), samples: fc.array(sample, { maxLength: 40 }) });

  it("never throws, and a swipe it names always meets every limit", () => {
    fc.assert(fc.property(anyGesture, (g) => {
      const direction = recogniseSwipe(g);
      if (direction === null) return;
      const first = g.samples[0];
      const last = g.samples.at(-1);
      if (first === undefined || last === undefined) throw new Error("a swipe without points");
      const dx = last.x - first.x;
      expect(g.pointerType).toBe("touch");
      expect(g.samples.every((s) => s.fingers === 1)).toBe(true);
      expect(Math.abs(dx)).toBeGreaterThanOrEqual(SWIPE_LIMITS.minDistance);
      expect(last.time - first.time).toBeLessThanOrEqual(SWIPE_LIMITS.maxDuration);
      expect(direction).toBe(dx < 0 ? "left" : "right");
    }));
  });

  it("a mirrored gesture swipes the other way", () => {
    fc.assert(fc.property(anyGesture, (g) => {
      const mirrored = { ...g, samples: g.samples.map((s) => ({ ...s, x: -s.x })) };
      const opposite = { left: "right", right: "left" } as const;
      const direction = recogniseSwipe(g);
      expect(recogniseSwipe(mirrored)).toBe(direction === null ? null : opposite[direction]);
    }));
  });
});

describe("menuSwipeAction", () => {
  it("left opens a closed menu, right closes an open one", () => {
    expect(menuSwipeAction("left", false)).toBe("open");
    expect(menuSwipeAction("right", true)).toBe("close");
  });

  it("the other way round, or no swipe, does nothing", () => {
    expect(menuSwipeAction("right", false)).toBeNull();
    expect(menuSwipeAction("left", true)).toBeNull();
    expect(menuSwipeAction(null, false)).toBeNull();
    expect(menuSwipeAction(null, true)).toBeNull();
  });
});

// The lost room's banner timing (online ARCHITECTURE §6 "The host is offline"; screen H6): nothing for a short blip,
// the banner after a few seconds away, gone when the room comes back, and after "Wait" again while still away.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AWAY_AGAIN_MS, AWAY_GRACE_MS, awayWatch } from "../src/host/index.ts";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** A watch with its banner counted. */
function watched() {
  const seen = { shown: 0, hidden: 0 };
  const watch = awayWatch(() => { seen.shown += 1; }, () => { seen.hidden += 1; });
  return { seen, watch };
}

describe("the lost room's banner", () => {
  it("shows nothing for a blip shorter than the grace", () => {
    const { seen, watch } = watched();
    watch.update(true);
    vi.advanceTimersByTime(AWAY_GRACE_MS - 1);
    watch.update(false);
    vi.advanceTimersByTime(AWAY_AGAIN_MS);
    expect(seen).toEqual({ shown: 0, hidden: 0 });
  });

  it("shows once after the grace, however often the same news comes, and goes when the room is back", () => {
    const { seen, watch } = watched();
    watch.update(true);
    vi.advanceTimersByTime(AWAY_GRACE_MS - 1);
    watch.update(true);
    vi.advanceTimersByTime(1);
    expect(seen).toEqual({ shown: 1, hidden: 0 });
    vi.advanceTimersByTime(AWAY_AGAIN_MS);
    expect(seen.shown).toBe(1);
    watch.update(false);
    expect(seen).toEqual({ shown: 1, hidden: 1 });
  });

  it("comes back after Wait while still away, and not once the room is back", () => {
    const { seen, watch } = watched();
    watch.update(true);
    vi.advanceTimersByTime(AWAY_GRACE_MS);
    watch.dismiss();
    vi.advanceTimersByTime(AWAY_AGAIN_MS - 1);
    expect(seen.shown).toBe(1);
    vi.advanceTimersByTime(1);
    expect(seen.shown).toBe(2);
    watch.dismiss();
    watch.update(false);
    vi.advanceTimersByTime(AWAY_AGAIN_MS);
    expect(seen).toEqual({ shown: 2, hidden: 0 });
  });

  it("stops every timer", () => {
    const { seen, watch } = watched();
    watch.update(true);
    watch.stop();
    vi.advanceTimersByTime(AWAY_AGAIN_MS);
    expect(seen.shown).toBe(0);
  });
});

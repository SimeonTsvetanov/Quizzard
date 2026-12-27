// What the phones say of their answers, over whole random evenings with the real host game (docs/online/EARLIER-ANSWERS.md
// "Review 2026-12-27"): Next, Back, jumps, "Start the game again", points typed by hand, the time running out; the host's
// and the phones' links lost, pages reloaded, the room restarted; teams that join late or leave — and the evening goes on
// after a round is left. Whenever everything has settled: no phone still waits for the quizmaster, what a phone calls
// "held" is the host's sheet answer by answer, a team's last word counts or its phone says that it does not, a team that
// left keeps what was held for it, no sheet is closed while the host stays in its round, and none by the time running out:
// the questions follow by themselves in these rounds, and the last one waits for the host.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Evening } from "./evening.ts";
import { rngOf } from "./random.ts";

const EVENINGS = 300;
const TURNS = 160;
const SEED = 20_261_228;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("whole evenings with the real host game", () => {
  it(`every phone says what is so, in ${String(EVENINGS)} evenings`, { timeout: 120_000 }, async () => {
    const seen = { held: 0, told: 0, left: 0, went: 0, stayed: 0 };
    for (let index = 0; index < EVENINGS; index += 1) {
      const rng = rngOf(SEED + index);
      const evening = await Evening.open(rng);
      for (let turn = 1; turn <= TURNS; turn += 1) {
        evening.turn();
        if (rng() > 0.06 && turn < TURNS) continue;
        evening.calm();
        expect(evening.wrongs(), `evening ${String(SEED + index)}, turn ${String(turn)}`).toEqual([]);
        if (rng() < 0.5) evening.showLate();
      }
      seen.held += evening.seen.held;
      seen.told += evening.seen.told;
      seen.left += evening.seen.left;
      seen.went += evening.seen.went;
      seen.stayed += evening.seen.stayed;
      evening.close();
    }
    // The evenings really had what they are about.
    expect(seen.held).toBeGreaterThan(EVENINGS);
    expect(seen.told).toBeGreaterThan(EVENINGS / 4);
    expect(seen.left).toBeGreaterThan(EVENINGS / 10);
    expect(seen.went).toBeGreaterThan(EVENINGS / 10);
    expect(seen.stayed).toBeGreaterThan(EVENINGS / 10);
  });
});

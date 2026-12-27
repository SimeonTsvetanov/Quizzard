// "Earlier answers" off, or a room that cannot keep a round's sheet: the frames of a whole game are those of 0.82.1, byte
// for byte (docs/online/EARLIER-ANSWERS.md §2.1). The recording was made before the feature was built.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OnlineOptions } from "../src/host/index.ts";
import { recordedGame } from "./recorded-game.ts";

const RECORDED = readFileSync(new URL("./fixtures/frames-0.82.1.txt", import.meta.url), "utf8").trimEnd().split("\n");

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const play = (options: Partial<OnlineOptions>, isOldRoom = false): Promise<readonly string[]> => recordedGame(options, () => { vi.advanceTimersByTime(3_000); }, isOldRoom);
/** A new room tells every host that it can keep a sheet; the frames are otherwise compared as they are. */
const withoutFlag = (lines: readonly string[]): readonly string[] => lines.map((line) => line.replace(',"sheet":true', ""));

describe("the frames of a game without earlier answers", () => {
  it.each([["the switch is off", { earlierAnswers: "off" }], ["a host page that does not know it", {}]] as const)("%s: every frame is 0.82.1's, byte for byte", async (_name, options) => {
    const lines = await play(options);
    expect(withoutFlag(lines)).toEqual(RECORDED);
    expect(lines.filter((line) => line.startsWith("host>room"))).toEqual(RECORDED.filter((line) => line.startsWith("host>room")));
  });

  it("the switch is on in a room that cannot keep a sheet: every frame is 0.82.1's, byte for byte", async () => {
    expect(await play({ earlierAnswers: "round" }, true)).toEqual(RECORDED);
  });

  it("the switch is on in a new room: the rounds are declared, so the comparison above means something", async () => {
    const lines = await play({ earlierAnswers: "round" });
    expect(lines.filter((line) => line.includes('"earlier":') || line.includes('"t":"receipt"')).length).toBeGreaterThan(5);
  });
});

// The seats the host removed, in the saved game (code review of the host side, finding 4): written and read back, so a
// page reloaded before the room took a removal still ignores that seat; what storage gives back is checked — seats only,
// each once, not without end.
import { describe, expect, it } from "vitest";
import { onlineOf, savedPart } from "../src/host/index.ts";
import { FILE } from "./two-questions.ts";
import { started, tableOf } from "./walk.ts";

const table = tableOf(FILE);
const saved = savedPart({ quiz: table.quiz, key: () => "k3y" });

/** Owls (seat 1) and Cats (seat 2) started, then Cats removed by the host. */
function catsRemoved() {
  const game = started(table, FILE, ["Owls", "Cats"]);
  const cats = game.teams.find((team) => team.name === "Cats")?.id ?? "";
  return table.move(game, { type: "removeTeam", teamId: cats });
}

/** The saved online part with `removed` set to a value. */
function storedWith(removed: unknown): unknown {
  const written = JSON.parse(JSON.stringify(saved.write(catsRemoved()))) as { online: Record<string, unknown> };
  return { online: { ...written.online, removed } };
}

describe("the removed seats in the saved game", () => {
  it("are written and read back", () => {
    const game = catsRemoved();
    expect(onlineOf(game)?.removed).toEqual([2]);
    const back = saved.read(game, JSON.parse(JSON.stringify(saved.write(game))));
    expect(onlineOf(back)?.removed).toEqual([2]);
  });

  it("are read as seats only, each once, at most 500; anything else is none", () => {
    const game = catsRemoved();
    expect(onlineOf(saved.read(game, storedWith([2, 2, "3", 0, -1, 1.5, 4])))?.removed).toEqual([2, 4]);
    expect(onlineOf(saved.read(game, storedWith("2")))?.removed).toBeUndefined();
    expect(onlineOf(saved.read(game, storedWith([])))?.removed).toBeUndefined();
    expect(onlineOf(saved.read(game, storedWith(Array.from({ length: 600 }, (_, index) => index + 1))))?.removed).toHaveLength(500);
  });
});

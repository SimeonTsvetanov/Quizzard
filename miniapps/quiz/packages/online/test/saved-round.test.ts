// The round's answer sheet in the saved online game (docs/online/EARLIER-ANSWERS.md; host/game/saved-round.ts): it comes
// back as it was, a game saved before the feature reads as it did, and anything storage may hold instead is left out.
import { describe, expect, it } from "vitest";
import { type Online, onlineOf, withOnline } from "../src/host/index.ts";
import { type Table, started, tableOf } from "./walk.ts";
import { FILE, goTo } from "./two-questions.ts";

const table: Table = tableOf(FILE);

/** The game on q1 with its sheet, one answer gathered as the host went on to q2. */
function mid(): ReturnType<typeof started> {
  const on = table.apply(started(table, FILE, ["Owls"]), { type: "link", link: "on", earlier: true });
  const asked = table.move(goTo(table, on, "question", "q1"), { type: "next" });
  return table.apply(asked, { type: "gathered", set: { q: "q1", by: { 1: { type: "open", text: "Paris" } }, at: { 1: 3 }, round: "s1" } });
}

/** The online part read back from what was saved, `change` made to it on the way. */
function readBack(change: Readonly<Record<string, unknown>> = {}): Online | undefined {
  const game = mid();
  const saved = JSON.parse(JSON.stringify(table.extension.saved.write(game))) as { online: object };
  return onlineOf(table.extension.saved.read(withOnline(game, undefined), { ...saved, online: { ...saved.online, ...change } }));
}

describe("the saved game's round sheet", () => {
  const sheet = { key: "s1", round: "r1", asked: ["q1", "q2"], have: { q1: { 1: 3 } } };

  it("comes back as it was: the sheet, its number and that the room keeps one", () => {
    expect(onlineOf(mid())).toMatchObject({ earlier: true, sheet, sheetNo: 1, phase: "open", open: { q: "q2" } });
    expect(readBack()).toMatchObject({ earlier: true, sheet, sheetNo: 1, phase: "open", open: { q: "q2" } });
    expect(readBack({ sheet: { ...sheet, shut: true, leaving: true, whole: true } })?.sheet).toEqual({ ...sheet, shut: true, leaving: true, whole: true });
  });

  it("a game saved without them (0.82 and older) has none", () => {
    const online = readBack({ earlier: undefined, sheet: undefined, sheetNo: undefined });
    expect(online).toMatchObject({ phase: "open", open: { q: "q2" } });
    for (const key of ["earlier", "sheet", "sheetNo"]) expect(online).not.toHaveProperty(key);
  });

  it("anything else in their place is left out, and the game still reads", () => {
    for (const broken of [7, "s1", [], null, { ...sheet, key: "" }, { ...sheet, key: "x".repeat(200) }, { ...sheet, round: "gone" }, { ...sheet, asked: "q1" }]) expect(readBack({ sheet: broken }), JSON.stringify(broken)).not.toHaveProperty("sheet");
    expect(readBack({ sheet: { ...sheet, asked: ["q2", "gone", "q1", 4], have: { q1: { 1: -1, x: 2, 2: 5 }, gone: { 1: 1 }, q2: 9 } } })?.sheet).toEqual({ ...sheet, have: { q1: { 2: 5 }, q2: {} } });
    expect(readBack({ sheetNo: "3", earlier: "yes" })).not.toHaveProperty("sheetNo");
    expect(readBack({ earlier: "yes" })).not.toHaveProperty("earlier");
  });
});

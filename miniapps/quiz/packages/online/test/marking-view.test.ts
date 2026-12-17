// @vitest-environment jsdom
// The host's marking view on the page (online SPEC O6; screens H5a–H5c; Moni 2026-12-17: it must be plain that the
// answers are to be marked): a line over the rows that says what to do and how many still wait, a row for every team's
// answer — two teams with the same answer one under the other —, a perfect match ticked from the start yet still the
// host's to change, and "Every answer is marked" once nothing waits.
import type { Given, Question } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it, vi } from "vitest";
import { HOST_WORDS } from "../src/host/index.ts";
import { type MarkingInput, markingModel } from "../src/host/views/marking-model.ts";
import { markingBlock } from "../src/host/views/marking.ts";

const WORDS = HOST_WORDS.en;
const TEAMS = ["owls", "cats", "dogs"].map((id, index) => ({ id, name: id.toUpperCase(), hero: "wizard", colour: index }));
const BUSH: Question = { id: "q1", kind: "text", prompt: "q1?", answer: { type: "open", text: "George Bush" } };
const open = (text: string): Given => ({ type: "open", text });
/** Owls wrote the right answer, Cats and Dogs the same other one. */
const ANSWERS = { owls: open("George Bush"), cats: open("Bush"), dogs: open("Bush") };

const model = (more: Partial<MarkingInput> = {}): ReturnType<typeof markingModel> =>
  markingModel({ question: BUSH, no: 1, of: 2, asks: 1, lang: "en", labels: { trueText: "True", falseText: "False" }, kicker: "Round 1/2", teams: TEAMS, answers: ANSWERS, marks: {}, itemMarks: {}, done: [false, false], ...more });

const textOf = (root: HTMLElement, selector: string): string => root.querySelector(selector)?.textContent ?? "";

describe("the marking view", () => {
  it("says over the rows what to do and how many wait, and once none does that every answer is marked", () => {
    const block = markingBlock(model(), { words: WORDS, head: () => null });
    const todo = block.element.querySelector<HTMLElement>(".qp-mark-todo");
    expect(todo?.querySelector(".qp-mark-hint")?.textContent).toBe("Mark every answer: ✓ right or ✗ wrong");
    // Owls' perfect match is ticked already: only the two "Bush" rows wait.
    expect(todo?.querySelector(".qp-mark-left")?.textContent).toBe("Left to mark: 2");
    expect(todo?.hasAttribute("data-done")).toBe(false);
    block.update(model({ marks: { cats: true } }));
    expect(textOf(block.element, ".qp-mark-left")).toBe("Left to mark: 1");
    block.update(model({ marks: { cats: true, dogs: false } }));
    expect(textOf(block.element, ".qp-mark-hint")).toBe("");
    expect(textOf(block.element, ".qp-mark-left")).toBe("Every answer is marked");
    expect(todo?.hasAttribute("data-done")).toBe(true);
  });

  it("marks one team with a tap, also when another team gave the same answer, and takes ✗ on a perfect match", () => {
    const onMark = vi.fn();
    const first = model();
    const block = markingBlock(first, { words: WORDS, head: () => null, onMark });
    expect(first.rows.map((row) => [row.text, row.teams.length])).toEqual([["George Bush", 1], ["Bush", 1], ["Bush", 1]]);
    const buttons = [...block.element.querySelectorAll<HTMLButtonElement>("button")].filter((button) => button.closest(".qp-mark-foot") === null);
    // ✗ and ✓ for each of the three rows, the matched one too.
    expect(buttons).toHaveLength(6);
    for (const button of buttons) button.click();
    // Every tap marks the one team of its row. ✓ on the perfect match asks nothing: the row is right already.
    expect(onMark.mock.calls).toEqual([
      [{ kind: "given", given: open("George Bush"), teams: ["owls"] }, false, "George Bush"],
      [{ kind: "given", given: open("Bush"), teams: ["cats"] }, true, "Bush"],
      [{ kind: "given", given: open("Bush"), teams: ["cats"] }, false, "Bush"],
      [{ kind: "given", given: open("Bush"), teams: ["dogs"] }, true, "Bush"],
      [{ kind: "given", given: open("Bush"), teams: ["dogs"] }, false, "Bush"],
    ]);
    const rows = [...block.element.querySelectorAll<HTMLElement>(".qp-mark-row")];
    expect(rows.map((row) => [row.dataset["row"], row.dataset["mark"], row.hasAttribute("data-match")])).toEqual([["given:owls", "right", true], ["given:cats", "open", false], ["given:dogs", "open", false]]);
    expect(rows.map((row) => row.querySelector(".qp-mark-note")?.textContent)).toEqual(["Matches the right answer: marked right", "Waits for your mark", "Waits for your mark"]);
    expect(rows.map((row) => row.querySelector(".qp-mark-yes")?.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
  });
});

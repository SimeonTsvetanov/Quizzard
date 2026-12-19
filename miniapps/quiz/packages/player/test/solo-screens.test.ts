// @vitest-environment jsdom
// The screens of a game played alone (SOLO-PLAN SO-04): the teams screen with "Play alone" and the S7 bubble; the
// score screen of a round scored from its marks — one row per question with the answer given, the right one, the
// mark (✓ / ✗ toggles for a typed answer) and its points, synced in place, the bubble of S6 and the focus after a
// refused "next"; the answer slides with the person's own answer (S8); the Scores dialog's read-only cells. A game of
// two or more teams draws these screens as before.
import { describe, expect, it } from "vitest";
import { createEnv } from "../src/env.ts";
import type { GameAction, GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import { createScoreboard } from "../src/ui/scoreboard.ts";
import { answerView } from "../src/views/answers.ts";
import { contextOf } from "../src/views/context.ts";
import { slideOf, slideView } from "../src/views/question.ts";
import { scoreView } from "../src/views/score.ts";
import { teamsView } from "../src/views/teams.ts";
import { newGame, quizFile } from "./helpers.ts";
import { answer, goTo, move, number, pick, soloFile, soloGame, typed } from "./solo-quiz.ts";

/** A view of `state` drawn in the host's window (or the audience's), the moves its controls made, its sync. */
function draw(view: typeof scoreView, state: GameState, { canEdit = true, lang = "en", panel = false } = {}): { root: HTMLElement; actions: GameAction[]; sync: (next: GameState) => void } {
  const actions: GameAction[] = [];
  const file = soloFile(state.teams.length);
  const env = createEnv({ file: { ...file, quiz: { ...file.quiz, language: lang } }, dispatch: (action) => { actions.push(action); } });
  const context = contextOf(env, state, { canEdit, clock: null });
  const drawn = panel ? view.panel?.(context) : view.stage(context);
  if (!drawn) throw new Error("no view");
  document.body.replaceChildren(drawn.element);
  return { root: drawn.element, actions, sync: (next) => drawn.sync?.(next) };
}

/** A solo game whose Golden pyramid is kept by hand: it had points when the second team left (SOLO-SPEC §8 ended S9's). */
const keptByHand = (): GameState => move(move(soloGame(2), { type: "setScore", roundId: "r3", teamId: "t1", value: 4 }), { type: "removeTeam", teamId: "t2" });

const texts = (root: ParentNode, selector: string): (string | null)[] => [...root.querySelectorAll(selector)].map((element) => element.textContent);
const markup = (element: Element): string => new XMLSerializer().serializeToString(element).replace(/quiz-vault-\d+/g, "quiz-vault-n");

describe("the teams screen (S1, S7)", () => {
  const teamsOf = (count: number, lang = "en"): ReturnType<typeof draw> => {
    const file = quizFile([1], count);
    const env = createEnv({ file: { ...file, quiz: { ...file.quiz, language: lang } }, dispatch: () => undefined });
    const actions: GameAction[] = [];
    const game = step(newGame([1], count), { type: "next" });
    const drawn = teamsView.stage(contextOf({ ...env, dispatch: (action) => { actions.push(action); } }, game, { canEdit: true, clock: null }));
    document.body.replaceChildren(drawn.element);
    return { root: drawn.element, actions, sync: () => undefined };
  };

  it("one team: no remove button, no \"Play alone\", \"Add team\", the hint \"1 to 13\" and the bubble as a note, every time", () => {
    const { root } = teamsOf(1);
    expect(root.querySelectorAll("[data-team-remove], [data-play-alone]")).toHaveLength(0);
    expect(root.querySelector("[data-add-team]")).not.toBeNull();
    expect(root.querySelector(".qp-hint")?.textContent).toBe("1 to 13 teams. Type each team's name.");
    const note = root.querySelector("[data-solo-note]");
    expect([note?.getAttribute("role"), note?.className, note?.textContent]).toEqual(["note", "qp-bubble", "Playing alone: tap or type your answer on the screen. Tapped answers are scored for you. Typed answers you mark right or wrong yourself after the round."]);
    expect(teamsOf(1, "bg").root.querySelector("[data-solo-note]")?.textContent).toBe("Играете сами: натиснете или напишете отговора си на екрана. Натиснатите отговори се точкуват сами. Написаните отбелязвате сами като верни или грешни след рунда.");
    expect(teamsOf(1, "bg").root.querySelector(".qp-hint")?.textContent).toBe("От 1 до 13 отбора. Напишете името на всеки отбор.");
  });

  it("two teams: each can be removed; \"Play alone\" beside \"Add team\" makes the move; no bubble", () => {
    const { root, actions } = teamsOf(2);
    expect(root.querySelectorAll("[data-team-remove]")).toHaveLength(2);
    expect(root.querySelector("[data-solo-note]")).toBeNull();
    expect(texts(root, ".qp-teams-actions > button")).toEqual(["Add team", "Play alone"]);
    root.querySelector<HTMLButtonElement>("[data-play-alone]")?.click();
    expect(actions).toEqual([{ type: "playAlone" }]);
    expect(teamsOf(2, "bg").root.querySelector("[data-play-alone]")?.textContent).toBe("Играй сам");
  });

  it("thirteen teams: \"Play alone\" without \"Add team\"; twelve still have it", () => {
    expect(texts(teamsOf(12).root, ".qp-teams-actions > button")).toEqual(["Add team", "Play alone"]);
    const { root } = teamsOf(13);
    expect(root.querySelectorAll("[data-team-remove]")).toHaveLength(13);
    expect(texts(root, ".qp-teams-actions > button")).toEqual(["Play alone"]);
  });
});

/** Round 1 answered: q1 right, q2 wrong (one of two), q3 wrong, q4 "  paris " (proposed right), q5 "41" (to mark). */
function scoreScreen(): GameState {
  let game = soloGame();
  game = answer(game, "q1", pick("b"));
  game = answer(game, "q2", pick("a"));
  game = answer(game, "q3", { type: "trueFalse", value: false });
  game = answer(game, "q4", typed("  paris "));
  game = answer(game, "q5", number("41"));
  return goTo(game, "score r1");
}

const button = (root: ParentNode, questionId: string, mark: "right" | "wrong"): HTMLButtonElement => {
  const found = root.querySelector<HTMLButtonElement>(`[data-solo-row="${questionId}"] [data-solo-mark="${mark}"]`);
  if (!found) throw new Error(`no ${mark} button for ${questionId}`);
  return found;
};

describe("the score screen of a round scored from its marks (S5)", () => {
  it("lists every question: the answer given, the right one, the mark and the points, then the round's sum and the total", () => {
    const { root } = draw(scoreView, scoreScreen());
    expect(root.querySelector(".qp-score-table, .qp-recap, .qp-stepper")).toBeNull();
    expect(root.querySelector(".qp-heading")?.textContent).toBe("Answers and scores");
    expect(texts(root, "[data-solo-row] .qp-solo-line:first-of-type .qp-solo-text")).toEqual(["B: Europa", "A: Mars", "False", "  paris ", "41"]);
    expect(texts(root, "[data-solo-row] .qp-solo-line:last-of-type .qp-solo-text")).toEqual(["B: Europa", "A: Mars · C: Venus", "True", "Paris", "42"]);
    expect(texts(root, ".qp-solo-label").slice(0, 2)).toEqual(["Your answer", "Right answer"]);
    expect([...root.querySelectorAll("[data-solo-row]")].map((row) => row.getAttribute("data-mark"))).toEqual(["right", "wrong", "wrong", "right", "none"]);
    expect(texts(root, ".qp-solo-points")).toEqual(["+1", "0", "0", "+1", "0"]);
    expect([root.querySelector("[data-solo-sum]")?.textContent, root.querySelector("[data-solo-total]")?.textContent]).toEqual(["This round: 2 points", "Total: 2"]);
  });

  it("fixed marks are an icon with words and no control; a typed answer has ✓ and ✗, pressed from the mark that counts; the one to mark says so", () => {
    const { root } = draw(scoreView, scoreScreen());
    expect(texts(root, '[data-solo-row="q1"] .qp-solo-mark')).toEqual(["Right"]);
    expect(texts(root, '[data-solo-row="q3"] .qp-solo-mark')).toEqual(["Wrong"]);
    expect(root.querySelectorAll('[data-solo-row="q1"] button, [data-solo-row="q2"] button, [data-solo-row="q3"] button')).toHaveLength(0);
    expect([button(root, "q4", "right").getAttribute("aria-pressed"), button(root, "q4", "wrong").getAttribute("aria-pressed")]).toEqual(["true", "false"]);
    expect([button(root, "q5", "right").getAttribute("aria-pressed"), button(root, "q5", "wrong").getAttribute("aria-pressed")]).toEqual(["false", "false"]);
    expect([button(root, "q5", "right").getAttribute("aria-label"), button(root, "q5", "wrong").getAttribute("aria-label")]).toEqual(["Mark as right", "Mark as wrong"]);
    expect(root.querySelector('[data-solo-row="q5"] .qp-solo-mark')?.getAttribute("aria-label")).toBe("Question 5");
    // q4's right is the app's guess, still to confirm (E-08 of the 2026-12-11 audit): it says so in words.
    const waiting = [...root.querySelectorAll<HTMLElement>(".qp-solo-wait")].filter((wait) => !wait.hidden);
    expect(waiting.map((wait) => wait.closest("[data-solo-row]")?.getAttribute("data-solo-row"))).toEqual(["q4", "q5"]);
    expect(waiting.map((wait) => wait.textContent)).toEqual(["Suggested: tap ✓ to confirm", "Mark it"]);
  });

  it("a press is the move soloMark; the next game is synced in place: the same buttons, the focus kept, the sums changed", () => {
    let state = scoreScreen();
    const { root, actions, sync } = draw(scoreView, state);
    const wrong = button(root, "q5", "wrong");
    wrong.focus();
    wrong.click();
    expect(actions).toEqual([{ type: "soloMark", questionId: "q5", right: false }]);
    state = move(state, actions[0] ?? { type: "next" });
    sync(state);
    expect([document.activeElement, wrong.getAttribute("aria-pressed"), root.querySelector('[data-solo-row="q5"]')?.getAttribute("data-mark")]).toEqual([wrong, "true", "wrong"]);
    expect(root.querySelector("[data-solo-sum]")?.textContent).toBe("This round: 2 points");
    button(root, "q5", "right").click();
    state = move(state, actions[1] ?? { type: "next" });
    sync(state);
    expect(button(root, "q5", "right").getAttribute("aria-pressed")).toBe("true");
    expect(texts(root, ".qp-solo-points")).toEqual(["+1", "0", "0", "+1", "+2"]);
    expect([root.querySelector("[data-solo-sum]")?.textContent, root.querySelector("[data-solo-total]")?.textContent]).toEqual(["This round: 4 points", "Total: 4"]);
    // Only q4's guess still asks to be confirmed (E-08); q5 is marked.
    expect([...root.querySelectorAll<HTMLElement>(".qp-solo-wait")].filter((wait) => !wait.hidden).map((wait) => wait.textContent)).toEqual(["Suggested: tap ✓ to confirm"]);
  });

  it("a question left unanswered reads \"No answer\" (Bulgarian: „Няма отговор“), wrong and fixed", () => {
    const game = goTo(answer(soloGame(), "q1", pick("b")), "score r1");
    expect(texts(draw(scoreView, game).root, '[data-solo-row="q4"] .qp-solo-line:first-of-type .qp-solo-text')).toEqual(["No answer"]);
    const bulgarian = draw(scoreView, game, { lang: "bg" }).root;
    expect(texts(bulgarian, '[data-solo-row="q4"] .qp-solo-line:first-of-type .qp-solo-text')).toEqual(["Няма отговор"]);
    expect(texts(bulgarian, '[data-solo-row="q4"] .qp-solo-mark')).toEqual(["Грешно"]);
    expect(bulgarian.querySelector("[data-solo-sum]")?.textContent).toBe("Този рунд: 1 точка");
  });

  it("in the audience's window: the same list without a control", () => {
    const { root } = draw(scoreView, scoreScreen(), { canEdit: false });
    expect(root.querySelector("button[data-solo-mark]")).toBeNull();
    expect(root.querySelector('[data-solo-row="q5"]')?.getAttribute("data-mark")).toBe("none");
  });

  it("in the host panel: the list with its controls", () => {
    const { root } = draw(scoreView, scoreScreen(), { panel: true });
    expect(root.querySelectorAll("button[data-solo-mark]")).toHaveLength(4);
    expect(root.querySelector(".qp-score-table")).toBeNull();
  });
});

describe("a \"next\" refused on the score screen (S6)", () => {
  it("shows the bubble as a status and focuses the ✓ of the first answer to mark; marking it takes the bubble away", () => {
    const state = scoreScreen();
    const { root, sync } = draw(scoreView, state);
    const gate = root.querySelector(".qp-solo-gate");
    expect([gate?.getAttribute("role"), gate?.textContent]).toEqual(["status", ""]);
    const refused = move(state, { type: "next", wide: true });
    expect([refused.index, refused.soloNudge]).toEqual([state.index, 1]);
    sync(refused);
    expect(gate?.querySelector(".qp-bubble")?.textContent).toBe("Mark each typed answer as right or wrong first.");
    expect(document.activeElement).toBe(button(root, "q5", "right"));
    // Pressed again: said again (a new bubble), the focus back on it.
    button(root, "q4", "wrong").focus();
    sync(move(refused, { type: "next", wide: true }));
    expect(document.activeElement).toBe(button(root, "q5", "right"));
    sync(move(refused, { type: "soloMark", questionId: "q5", right: true }));
    expect(gate?.childElementCount).toBe(0);
  });

  it("says it in Bulgarian", () => {
    const refused = move(scoreScreen(), { type: "next", wide: true });
    expect(draw(scoreView, refused, { lang: "bg" }).root.querySelector(".qp-solo-gate")?.textContent).toBe("Първо отбележете всеки написан отговор като верен или грешен.");
  });
});

describe("the score screens that keep the stepper", () => {
  it("a game of two teams and a round kept by hand (the pyramid of a game that became solo with its points; SOLO-SPEC §8 ended S9's)", () => {
    for (const state of [goTo(soloGame(2), "score r1"), goTo(answer(keptByHand(), "q1", pick("b")), "score r3")]) {
      const { root } = draw(scoreView, state);
      expect(root.querySelector(".qp-score-table .qp-stepper")).not.toBeNull();
      expect(root.querySelector(".qp-solo-body, [data-solo]")).toBeNull();
    }
  });
});

describe("a round played alone with nothing answered (S2 \"No answer is a wrong answer\", S5; code review 2026-12-08)", () => {
  it("lists its questions as \"No answer\", wrong, 0 points — never the stepper", () => {
    const { root } = draw(scoreView, goTo(soloGame(), "score r1"));
    expect(root.querySelector(".qp-stepper, .qp-score-table")).toBeNull();
    expect(texts(root, "[data-solo-row] .qp-solo-line:first-of-type .qp-solo-text")).toEqual(Array(5).fill("No answer"));
    expect([...root.querySelectorAll("[data-solo-row]")].map((row) => row.getAttribute("data-mark"))).toEqual(Array(5).fill("wrong"));
    expect(texts(root, ".qp-solo-points")).toEqual(Array(5).fill("0"));
    expect(texts(root, "[data-solo-sum]")).toEqual(["This round: 0 points"]);
    expect(root.querySelector("[data-solo-mark]")).toBeNull();
  });
});

describe("the answer slides (S8)", () => {
  const slideOfAnswer = (state: GameState): HTMLElement => draw(answerView, state).root;

  it("a game of two teams: exactly the slide renderer's answer slide", () => {
    for (const id of ["q1", "q3", "q4", "d1"]) {
      const state = goTo(soloGame(2), `answer ${id}`);
      const env = createEnv({ file: soloFile(2), dispatch: () => undefined });
      const context = contextOf(env, state, { canEdit: true, clock: null });
      expect(markup(slideOfAnswer(state))).toBe(markup(slideView(context, slideOf(context, true, null, "answer")).element));
    }
  });

  it("a right pick keeps its pick beside the check; a wrong one is crossed next to the right option; words for screen readers", () => {
    const right = slideOfAnswer(goTo(answer(soloGame(), "q1", pick("b")), "answer q1"));
    expect(texts(right, "[data-picked]")).toEqual(["BEuropa (your pick)"]);
    expect(right.querySelector("[data-picked]")?.hasAttribute("data-correct")).toBe(true);
    const wrong = slideOfAnswer(goTo(answer(soloGame(), "q2", pick("b", "c")), "answer q2"));
    expect(texts(wrong, "[data-picked]")).toEqual(["BEuropa (your pick)", "CVenus (your pick)"]);
    expect([...wrong.querySelectorAll("[data-picked]")].map((item) => [item.hasAttribute("data-correct"), item.querySelectorAll("svg").length])).toEqual([[false, 1], [true, 1]]);
    expect(texts(wrong, "[data-correct]")).toEqual(["AMars", "CVenus (your pick)"]);
    const trueFalse = slideOfAnswer(goTo(answer(soloGame(), "q3", { type: "trueFalse", value: false }), "answer q3"));
    expect(texts(trueFalse, "[data-picked]")).toEqual(["False (your pick)"]);
  });

  it("a typed answer is a line under the right one; nothing given is \"No answer\"; never a control", () => {
    const typedOne = slideOfAnswer(goTo(answer(soloGame(), "q4", typed("Lyon")), "answer q4"));
    expect(typedOne.querySelector(".quiz-slide-answer .qp-solo-given")?.textContent).toBe("Your answer: Lyon");
    expect(typedOne.querySelector("button, input")).toBeNull();
    expect(slideOfAnswer(goTo(soloGame(), "answer q1")).querySelector(".qp-solo-given")?.textContent).toBe("No answer");
    expect(draw(answerView, goTo(answer(soloGame(), "q5", number("40")), "answer q5"), { lang: "bg" }).root.querySelector(".qp-solo-given")?.textContent).toBe("Вашият отговор: 40");
  });
});

describe("the Scores dialog", () => {
  const env = createEnv({ file: soloFile(), dispatch: () => undefined });

  it("a round scored from the marks is a plain number that says where it comes from; the round by hand stays a field; sync updates it", () => {
    const state = scoreScreen();
    const board = createScoreboard(env, state);
    const fixed = board.element.querySelector('[data-cell="t1:r1"]');
    expect([fixed?.tagName, fixed?.getAttribute("title"), fixed?.textContent]).toEqual(["SPAN", "From your answers", "2 (From your answers)"]);
    expect(board.element.querySelector('[data-cell="t1:r3"]')?.tagName).toBe("SPAN");
    expect(createScoreboard(env, keptByHand()).element.querySelector('[data-cell="t1:r3"]')?.tagName).toBe("INPUT");
    board.sync(move(state, { type: "soloMark", questionId: "q5", right: true }));
    expect(fixed?.textContent).toBe("4 (From your answers)");
  });

  it("a round still played reads \"–\", its answers given or not: its points would tell which are right (code review 2026-12-08)", () => {
    const playing = answer(answer(soloGame(), "q1", pick("b")), "q3", { type: "trueFalse", value: true });
    const board = createScoreboard(env, playing);
    expect(["t1:r1", "t1:r2"].map((cell) => board.element.querySelector(`[data-cell="${cell}"]`)?.textContent)).toEqual(["– (From your answers)", "– (From your answers)"]);
    expect(board.element.querySelector('[data-table-total="t1"]')?.textContent).toBe("0");
    board.sync(goTo(playing, "score r1"));
    expect(board.element.querySelector('[data-cell="t1:r1"]')?.textContent).toBe("2 (From your answers)");
  });

  it("a game of two teams keeps every cell a field", () => {
    const board = createScoreboard(createEnv({ file: soloFile(2), dispatch: () => undefined }), soloGame(2));
    expect([...board.element.querySelectorAll("[data-cell]")].every((cell) => cell.tagName === "INPUT")).toBe(true);
  });
});

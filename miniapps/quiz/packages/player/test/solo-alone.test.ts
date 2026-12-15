// @vitest-environment jsdom
// Playing alone, as the audit of 2026-12-11 found it (package P3, E-03 … E-14): the rounds scored by hand speak to one
// person (the laugh round, the free game; the Golden pyramid since SOLO-SPEC §8 has its fields), the score screens have no breaks and say what to do, the
// app's guess of a typed answer is drawn apart from a mark made, the board says what its one bar is out of, a final
// answer says so, and an answer slide alone shows the answer at once.
import type { QuizFile, Round } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import { createEnv } from "../src/env.ts";
import { createGame } from "../src/game/create.ts";
import { soloQuiz } from "../src/game/solo.ts";
import type { GameAction, GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import type { Lang } from "../src/i18n/translate.ts";
import { answerView } from "../src/views/answers.ts";
import { boardView } from "../src/views/board.ts";
import { contextOf, type ViewEntry } from "../src/views/context.ts";
import { pyramidView } from "../src/views/pyramid.ts";
import { questionView } from "../src/views/question.ts";
import { rulesView } from "../src/views/rules.ts";
import { scoreView, tallyView } from "../src/views/score.ts";
import { screenNames } from "./helpers.ts";
import { answer, goTo, move, number, pick, PYRAMID, soloFile, soloGame, typed } from "./solo-quiz.ts";

const NONE = { seconds: 180, points: { value: 1 }, questionKind: "text", answerType: "none" } as const;
const LAUGH: Round = { id: "rl", kind: "laugh", name: "Laugh", data: { first: 3, second: 1 }, defaults: NONE, questions: [{ id: "ql", kind: "text", prompt: "", answer: { type: "none" } }] };
const TASK: Round = { id: "rt", kind: "task", name: "Free game", data: { points: 3 }, defaults: NONE, questions: [{ id: "qt", kind: "text", prompt: "Draw a cat.", answer: { type: "none" } }] };

/** The laugh round, the free game and the Golden pyramid, for `teams` teams, in `lang`. */
function handFile(teams: number, lang: Lang = "en"): QuizFile {
  return { format: "quizzard-quiz", version: 1, media: [], quiz: { id: "hand", name: "By hand", createdAt: "2026-12-11T10:00:00.000Z", updatedAt: "2026-12-11T10:00:00.000Z", language: lang, settings: { teams }, rounds: [LAUGH, TASK, PYRAMID] } };
}

/** A game of `file` on the screen named `name` ("rules rl", "tally rt"). */
function gameAt(file: QuizFile, name: string): GameState {
  const game = createGame(file, { teamName: (n) => `Team ${String(n)}` });
  return step(game, { type: "jump", index: screenNames(game).indexOf(name) }, undefined, soloQuiz(file.quiz, "en"));
}

/**
 * A solo game of {@link handFile} whose Golden pyramid is kept by hand — it had points when the second team left (SOLO-SPEC
 * §8 answers a pyramid alone on the slide, so only such a game, or one saved by 0.65.0, still enters them) — on `name`.
 */
function keptAt(name: string): GameState {
  const two = createGame(handFile(2), { teamName: (n) => `Team ${String(n)}` });
  const quiz = soloQuiz(handFile(1).quiz, "en");
  const alone = [{ type: "setScore", roundId: "r3", teamId: "t1", value: 4 }, { type: "removeTeam", teamId: "t2" }, { type: "jump", index: screenNames(two).indexOf(name) }] as const;
  return alone.reduce<GameState>((game, action) => step(game, action, undefined, quiz), two);
}

/** A view of `state` drawn in the host's window; the moves its controls made. */
function draw(view: ViewEntry, file: QuizFile, state: GameState): { root: HTMLElement; actions: GameAction[]; sync: (next: GameState) => void } {
  const actions: GameAction[] = [];
  const env = createEnv({ file, dispatch: (action) => { actions.push(action); } });
  const drawn = view.stage(contextOf(env, state, { canEdit: true, clock: null }));
  document.body.replaceChildren(drawn.element);
  return { root: drawn.element, actions, sync: (next) => drawn.sync?.(next) };
}

const texts = (root: ParentNode, selector: string): string[] => [...root.querySelectorAll(selector)].map((element) => element.textContent);

describe("E-03: the laugh round and the free game played alone have no quizmaster", () => {
  const rules = (teams: number, round: string, lang: Lang = "en"): string[] => texts(draw(rulesView, handFile(teams, lang), gameAt(handFile(teams, lang), `rules ${round}`)).root, ".qp-intro-rule");

  it("the laugh round's rules: tell it out loud or write it down — with teams, one of the team tells it", () => {
    expect(rules(1, "rl")).toContain("Tell it out loud or write it down");
    expect(rules(1, "rl").join(" ")).not.toMatch(/quizmaster|of the team/i);
    expect(rules(2, "rl")).toContain("One of the team tells it to everyone");
    expect(rules(1, "rl", "bg")).toContain("Разкажете го на глас или го запишете");
    expect(rules(1, "rl", "de")).toContain("Erzähl ihn laut oder schreib ihn auf");
  });

  it("the free game's rules: the person gives the points — with teams, the quizmaster does", () => {
    expect(rules(1, "rt")).toEqual(["Do what the screen says, then give yourself the points"]);
    expect(rules(2, "rt")).toEqual(["Do what the screen says", "The quizmaster gives the points"]);
    expect(rules(1, "rt", "bg")).toEqual(["Направете това, което пише на екрана, и си дайте точките сами"]);
    expect(rules(1, "rt", "de")).toEqual(["Mach, was auf dem Bildschirm steht, und gib dir dann selbst die Punkte"]);
  });

  it("the laugh round's slide: a joke for anyone, not for a quizmaster", () => {
    const prompt = (teams: number, lang: Lang = "en"): string => draw(questionView, handFile(teams, lang), gameAt(handFile(teams, lang), "question ql")).root.querySelector(".quiz-slide-prompt")?.textContent ?? "";
    expect(prompt(1)).toBe("Think up a joke that would make anyone laugh!");
    expect(prompt(2)).toBe("Think up a joke and make the quizmaster laugh! One of you tells it to everyone.");
    expect(prompt(1, "bg")).toBe("Измислете виц, който би разсмял всеки!");
    expect(prompt(1, "de")).toBe("Denk dir einen Witz aus, der alle zum Lachen bringt!");
  });
});

describe("E-04 and E-09: the rounds scored by hand say what to do alone, and the score screens have no breaks", () => {
  it("the Golden pyramid alone is answered on the screen (SOLO-SPEC §8 P1): a field per question, no line about paper; with teams the lines as before", () => {
    const fields = (teams: number, lang: Lang = "en"): string[] => texts(draw(pyramidView, handFile(teams, lang), gameAt(handFile(teams, lang), "pyramid r3")).root, "[data-pyramid-field] .qp-pyramid-field-text");
    expect(fields(1)).toEqual(["Write 1 answer", "Write 2 answers", "Write 3 answers", "Write 4 answers"]);
    expect(fields(1, "bg")[2]).toBe("Напишете 3 отговора");
    expect(fields(1, "de")[2]).toBe("3 Antworten gesucht");
    expect(fields(2)).toEqual([]);
    const group = draw(pyramidView, handFile(2), gameAt(handFile(2), "pyramid r3")).root;
    expect(texts(group, ".qp-pyramid-asks")).toHaveLength(4);
    expect(draw(pyramidView, handFile(1), gameAt(handFile(1), "pyramid r3")).root.textContent).not.toMatch(/paper/i);
  });

  it("the rule about more answers than asked: hidden only where the fields are; with teams and kept by hand it is there", () => {
    const rules = (root: HTMLElement): string[] => texts(root, ".qp-pyramid-rule:not([data-solo-paper])");
    const overRule = "More answers than asked: 0 for that question";
    expect(rules(draw(pyramidView, handFile(1), gameAt(handFile(1), "pyramid r3")).root)).toEqual([]);
    expect(rules(draw(pyramidView, handFile(2), gameAt(handFile(2), "pyramid r3")).root)).toEqual([overRule]);
    expect(rules(draw(pyramidView, handFile(1), keptAt("pyramid r3")).root)).toEqual([overRule]);
  });

  it("a pyramid kept by hand, played alone, has no fields and says to write on paper and give the points after (E-04); teams do not get that line", () => {
    const kept = draw(pyramidView, handFile(1), keptAt("pyramid r3")).root;
    expect(kept.querySelectorAll("[data-pyramid-field]")).toHaveLength(0);
    expect(texts(kept, ".qp-pyramid-asks")).toHaveLength(4);
    expect(kept.querySelector("[data-solo-paper]")?.textContent).toBe("Playing alone: write your answers on paper. After the answers, give yourself the points.");
    expect(draw(pyramidView, handFile(2), gameAt(handFile(2), "pyramid r3")).root.querySelector("[data-solo-paper]")).toBeNull();
  });

  it("the pyramid's score screen alone, kept by hand: check the answers, then give yourself the points — no breaks; with teams the breaks", () => {
    const alone = draw(scoreView, handFile(1), keptAt("score r3")).root;
    expect(alone.querySelector("[data-solo-hint]")?.textContent).toBe("Check your answers, then give yourself the points.");
    expect(alone.querySelector("[data-break-row]")).toBeNull();
    const group = draw(scoreView, handFile(2), gameAt(handFile(2), "score r3")).root;
    expect([group.querySelector("[data-solo-hint]"), group.querySelectorAll("[data-break-start]").length]).toEqual([null, 3]);
  });

  it("the laugh round's and the free game's points alone: give yourself the points, no breaks", () => {
    for (const round of ["rl", "rt"]) {
      const root = draw(tallyView, handFile(1), gameAt(handFile(1), `tally ${round}`)).root;
      expect([root.querySelector("[data-solo-hint]")?.textContent, root.querySelector("[data-break-row]")]).toEqual(["Give yourself the points for this round.", null]);
    }
  });

  it("a round scored from its marks: no breaks, in the host panel neither", () => {
    const state = goTo(soloGame(), "score r1");
    const env = createEnv({ file: soloFile(), dispatch: () => undefined });
    const context = contextOf(env, state, { canEdit: true, clock: null });
    expect(scoreView.stage(context).element.querySelector("[data-break-row]")).toBeNull();
    expect(scoreView.panel?.(context)?.element.querySelector("[data-break-row]")).toBeNull();
  });
});

describe("E-08: the app's guess of a typed answer is not a mark the person made", () => {
  /** r1 with q4 typed "  paris " (the app guesses right) and q5 "41" (to mark). */
  const scoreScreen = (): GameState => goTo(answer(answer(soloGame(), "q4", typed("  paris ")), "q5", number("41")), "score r1");
  const row = (root: ParentNode, id: string): Element | null => root.querySelector(`[data-solo-row="${id}"]`);

  it("a guess counts, is marked as suggested in words and asks to be confirmed; a typed answer still to mark says so", () => {
    const { root } = draw(scoreView, soloFile(), scoreScreen());
    expect(row(root, "q4")?.hasAttribute("data-proposed")).toBe(true);
    expect(row(root, "q4")?.querySelector<HTMLElement>(".qp-solo-wait")?.hidden).toBe(false);
    expect(row(root, "q4")?.querySelector(".qp-solo-wait")?.textContent).toBe("Suggested: tap ✓ to confirm");
    expect(row(root, "q4")?.querySelector(".qp-solo-points")?.textContent).toBe("+1");
    expect(row(root, "q5")?.hasAttribute("data-proposed")).toBe(false);
    expect(row(root, "q5")?.querySelector(".qp-solo-wait")?.textContent).toBe("Mark it");
    expect(root.querySelector("[data-solo-hint]")?.textContent).toBe("Mark each typed answer: ✓ right or ✗ wrong.");
  });

  it("✓ on the guess makes it the person's mark: no longer suggested, the words gone", () => {
    let state = scoreScreen();
    const { root, actions, sync } = draw(scoreView, soloFile(), state);
    root.querySelector<HTMLButtonElement>('[data-solo-row="q4"] [data-solo-mark="right"]')?.click();
    expect(actions).toEqual([{ type: "soloMark", questionId: "q4", right: true }]);
    state = move(state, { type: "soloMark", questionId: "q4", right: true });
    sync(state);
    expect(row(root, "q4")?.hasAttribute("data-proposed")).toBe(false);
    expect(row(root, "q4")?.querySelector<HTMLElement>(".qp-solo-wait")?.hidden).toBe(true);
  });

  it("says it in Bulgarian and German", () => {
    for (const [lang, words] of [["bg", "Предложено: натиснете ✓ за потвърждение"], ["de", "Vorschlag: tippe ✓ zum Bestätigen"]] as const) {
      const file = soloFile();
      const root = draw(scoreView, { ...file, quiz: { ...file.quiz, language: lang } }, scoreScreen()).root;
      expect(row(root, "q4")?.querySelector(".qp-solo-wait")?.textContent).toBe(words);
    }
  });

  it("a round with nothing typed to mark has no line about marking", () => {
    const root = draw(scoreView, soloFile(), goTo(soloGame(), "score r2")).root;
    expect(root.querySelector("[data-solo-hint]")).toBeNull();
  });
});

describe("E-14: the board, a final answer and the pyramid's worth", () => {
  it("the board alone says what its one bar is out of: the points of the rounds so far", () => {
    const root = draw(boardView, soloFile(), goTo(answer(soloGame(), "q1", pick("b")), "board r1")).root;
    // r1: 1 + 1 + 1 + 1 + 2 = 6, q1 right.
    expect(root.querySelector("[data-board-solo]")?.textContent).toBe("1 of 6 points");
    expect(draw(boardView, soloFile(2), goTo(soloGame(2), "board r1")).root.querySelector("[data-board-solo]")).toBeNull();
  });

  it("a question whose answer is final says so where the answer is given; one still open does not", () => {
    const open = goTo(soloGame(), "question q1");
    const { root, sync } = draw(questionView, soloFile(), open);
    const locked = root.querySelector<HTMLElement>("[data-solo-locked]");
    expect([locked?.hidden, locked?.textContent]).toEqual([true, "Your answer is final"]);
    sync(move(move(open, { type: "timerStart" }), { type: "tick", ms: 60_000 }));
    expect(locked?.hidden).toBe(false);
  });

  it("the Golden pyramid's maximum is 1 + 2 + 3 + 4 also without its questions' own points (core roundMaxPoints)", () => {
    const state = goTo(soloGame(), "board r3");
    expect(draw(boardView, soloFile(), state).root.querySelector("[data-board-solo]")).toBeNull(); // nothing scored yet: no order
    // Every accepted answer typed on the pyramid's screen (SOLO-SPEC §8; before, the points were typed by hand).
    const items = (n: number): string[] => Array.from({ length: n }, (_, index) => `Item ${String(index)}`);
    const all = [1, 2, 3, 4].reduce((game, n) => move(game, { type: "soloAnswer", questionId: `p${String(n)}`, given: { type: "list", items: items(n) } }), goTo(soloGame(), "pyramid r3"));
    const scored = goTo(all, "score r3");
    // 6 + 8 + 10 (PYRAMID has no points of its own: it was 4).
    expect(draw(boardView, soloFile(), goTo(scored, "board r3")).root.querySelector("[data-board-solo]")?.textContent).toBe("10 of 24 points");
  });
});

describe("E-13: an answer slide alone shows the answer at once", () => {
  it("the slide view is marked as played alone (styles/clock.css drops the room's one-second wait); with teams it is not", () => {
    expect(draw(answerView, soloFile(), goTo(soloGame(), "answer q1")).root.hasAttribute("data-solo")).toBe(true);
    expect(draw(answerView, soloFile(2), goTo(soloGame(2), "answer q1")).root.hasAttribute("data-solo")).toBe(false);
  });
});

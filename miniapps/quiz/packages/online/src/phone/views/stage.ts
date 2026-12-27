// The stage's screens around the questions, mirrored on the phone (Moni 2026-12-16: a team may play away from the big
// screen and must still know what happens): a round's opening with its rules, "Pens down", each answer on the big screen
// with the team's own result, a task done in the room, the round's points with the team's results (✓ or ✗, the right
// answer, its own, the points), the leaderboard, a break with its countdown, the black screen, the tiebreak and the end.
// Each is built from its screen (screen.ts); a result or the clock changes it in place.
import type { PhoneRound, PhoneStanding, Result } from "@simeonts/quizzard-quiz-online-core";
import { h, icon, type PhoneIcon } from "../dom.ts";
import type { PhoneTextKey } from "../i18n/index.ts";
import { givenWords, pointsWords } from "../pads/words.ts";
import type { AnswerView, Screen, ScoredQuestion } from "../screen.ts";
import { type ClockSize, TICK_MS, clockFace } from "./clock.ts";
import type { ViewContext } from "./context.ts";
import { type Say, type ViewParts, heroSlot, teamTop, title } from "./frame.ts";
import { pausedLine } from "./question.ts";
import { resultCard } from "./revealed.ts";

/** The team's own hero, big. */
function ownHero(context: ViewContext): Node {
  const { picture } = context.page().model;
  return picture === null ? h("span", { class: "join-sign" }, icon("check", 40)) : heroSlot(picture.hero, "join-figure");
}

/** A paragraph of the page's words. */
const line = (text: string, className = "join-text"): HTMLElement => h("p", { class: className }, text);

/** What a round kind says of itself on the phone; a standard round says nothing more. */
const KIND_TEXT: Readonly<Record<string, PhoneTextKey>> = { pyramid: "round.pyramid", safe: "round.safe", laugh: "round.laugh", task: "round.task" };
/** The round kinds whose questions come to the phones. */
const ASKED_KINDS: readonly string[] = ["standard", "pyramid", "safe"];

/** "Round 2 of 4" over a screen of the round. */
function roundKicker(say: Say, round: PhoneRound): HTMLElement {
  return h("p", { class: "join-kicker" }, say("round.where", { no: round.no, of: round.of }));
}

/** A round as the "next" line names it: its name, or "Round 3/4" for one without, and in brackets how many questions. */
function roundWords(context: ViewContext, round: PhoneRound): string {
  const { say, lang } = context;
  const name = round.name.trim() === "" ? say("next.round", { no: round.no, of: round.of }) : round.name.trim();
  if (round.from === undefined || round.to === undefined) return name;
  const count = round.to - round.from + 1;
  return `${name} (${say(new Intl.PluralRules(lang).select(count) === "one" ? "next.count.one" : "next.count.other", { n: count })})`;
}

/**
 * Creates the line "Next: Music (8 questions)", or that it was the last round.
 * @param context - the page's words and language
 * @param next - the round that comes; `null` = none
 * @param after - it comes after the round's answers ("After the answers: …")
 */
export function nextLine(context: ViewContext, next: PhoneRound | null, after = false): HTMLElement {
  const { say } = context;
  const words = next === null ? say("score.last") : say(after ? "answers.next" : "score.next", { round: roundWords(context, next) });
  return h("p", { class: "join-next" }, icon("info"), words);
}

/** A round's opening: where it is, its name, what its kind means, its own rules. */
function roundView(context: ViewContext, round: PhoneRound): ViewParts {
  const { say } = context;
  const kind = KIND_TEXT[round.kind];
  const parts = [
    roundKicker(say, round), title(round.name),
    ...(kind === undefined ? [] : [line(say(kind))]),
    ...(round.rules === undefined ? [] : [line(round.rules, "join-text join-rules")]),
    ...(ASKED_KINDS.includes(round.kind) ? [line(say("round.text"))] : []),
  ];
  return { top: teamTop(context.page().model), centre: true, body: [ownHero(context), h("div", { class: "join-intro" }, ...parts)], actions: [] };
}

/** The round is over: its answers come next, and after them the round named here; the team's hero looks on. */
function answersView(context: ViewContext, screen: Extract<Screen, { kind: "answers" }>): ViewParts {
  const { say } = context;
  const { round, next } = screen;
  return { top: teamTop(context.page().model), centre: true, body: [ownHero(context), roundKicker(say, round), title(say("answers.title")), line(say("answers.text", { no: round.no })), nextLine(context, next, true)], actions: [] };
}

/** One answer on the big screen: the question, the right answer, and the team's result as it comes. */
function answerView(context: ViewContext, answer: AnswerView): ViewParts {
  const { say } = context;
  const { head } = answer;
  const card = resultCard(answer.question, context, "join-result");
  const note = line(say("answer.notAsked"));
  const draw = (next: AnswerView): void => {
    card.draw({ result: next.result, own: next.own, right: next.right });
    note.hidden = next.isAsked;
  };
  draw(answer);
  return {
    top: teamTop(context.page().model), centre: false,
    body: [h("p", { class: "join-q-meta" }, say("answer.where", { no: head.no, of: head.of })), h("h1", { class: "join-q-text", tabindex: "-1" }, head.text), card.card, note],
    actions: [],
    update: (next) => { if (next.kind === "answer") draw(next.answer); },
  };
}

/** A clock drawn from the page's reading at every tick; stopped with the screen. */
function tickingClock(context: ViewContext, size: ClockSize): { readonly element: HTMLElement; readonly dispose: () => void } {
  const clock = clockFace(context.say, size);
  const draw = (): void => { clock.draw(context.clock()); };
  draw();
  const timer = setInterval(draw, TICK_MS);
  return { element: clock.element, dispose: () => { clearInterval(timer); } };
}

/** A question done in the room: where it is, its clock, its words and what to do. */
function taskView(context: ViewContext, screen: Extract<Screen, { kind: "task" }>): ViewParts {
  const { say } = context;
  const { head } = screen;
  const clock = tickingClock(context, "beside");
  const paused = pausedLine(say, null);
  paused.show(screen.paused);
  return {
    top: teamTop(context.page().model), centre: false,
    body: [h("div", { class: "join-q-meta" }, h("span", {}, screen.tiebreak ? say("tiebreak.title") : say("question.where", { no: head.no, of: head.of })), clock.element), paused.element, h("h1", { class: "join-q-text", tabindex: "-1" }, head.text), line(say(screen.tiebreak ? "task.tiebreak" : "task.text"))],
    actions: [],
    update: (next) => { if (next.kind === "task") paused.show(next.paused); },
    dispose: clock.dispose,
  };
}

/** A result's mark on the round's points screen, and its words for a screen reader. */
const MARKS: Readonly<Record<Result["mark"], { readonly mark: PhoneIcon; readonly words: PhoneTextKey }>> = {
  right: { mark: "right", words: "result.right" },
  wrong: { mark: "wrong", words: "result.wrong" },
  wait: { mark: "waiting", words: "result.wait" },
};

/**
 * One of the team's results on the round's points screen: its number in the round and words, ✓ or ✗, the answers, the
 * points. A result carries its number in the quiz; `first` is that of the round's first question.
 */
function resultRow(context: ViewContext, scored: ScoredQuestion, first: number): HTMLLIElement {
  const { say, lang } = context;
  const { result, question } = scored;
  const { mark, words } = MARKS[result.mark];
  const points = result.mark === "wait" || result.points === null ? "" : pointsWords(result.points, lang);
  const head = h("p", { class: "join-line-head" }, h("span", { class: "join-line-mark", "data-verdict": mark, role: "img", "aria-label": say(words) }, icon(mark, 20)), h("span", { class: "join-line-text" }, result.no === undefined ? (result.text ?? "") : `${String(Math.max(1, result.no - first + 1))}. ${result.text ?? ""}`), h("strong", { class: "join-line-points" }, points));
  const answers = h("dl", { class: "join-line-answers" },
    h("div", {}, h("dt", {}, say("result.rightAnswer")), h("dd", {}, result.right)),
    h("div", {}, h("dt", {}, say("pad.label")), h("dd", {}, givenWords(result.own, question, say))));
  return h("li", { class: "join-line", "data-verdict": mark }, head, answers);
}

/** The team's points of the round, its total and place. */
function mineCard(context: ViewContext, mine: PhoneStanding, of: number): HTMLElement {
  const { say, lang } = context;
  const cell = (label: string, value: string): HTMLElement => h("div", {}, h("dt", {}, label), h("dd", {}, value));
  return h("dl", { class: "join-tally" },
    cell(say("score.round"), pointsWords(mine.round ?? 0, lang)),
    cell(say("score.total"), new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(mine.total)),
    cell(say("score.place", { of }), String(mine.place)));
}

/** The round's points: the team's own, its results of the round, what comes next. */
function scoreView(context: ViewContext, screen: Extract<Screen, { kind: "score" }>): ViewParts {
  const { say } = context;
  const { round, results, mine, teams, next } = screen.score;
  const list = results.length === 0 ? [line(say(!ASKED_KINDS.includes(round.kind) ? "score.hall" : "score.none"))] : [h("ol", { class: "join-lines" }, ...results.map((result) => resultRow(context, result, round.from ?? 1)))];
  return {
    top: teamTop(context.page().model), centre: false,
    body: [roundKicker(say, round), title(say("score.title", { no: round.no })), ...(mine === null ? [] : [mineCard(context, mine, teams.length)]), ...list, nextLine(context, next)],
    actions: [],
  };
}

/** The leaderboard: every team by place, the team's own marked. */
function standingsList(context: ViewContext, teams: readonly PhoneStanding[]): HTMLElement {
  const { say, lang, page } = context;
  const { seat } = page().model;
  const format = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
  return h("ol", { class: "join-board" }, ...teams.map((team) => {
    const isMine = seat !== null && team.seat === seat;
    const row = h("li", { class: "join-board-row", "aria-label": say("board.teamPoints", { name: team.name, points: format.format(team.total), place: team.place }) },
      h("span", { class: "join-board-place", "aria-hidden": "true" }, String(team.place)),
      heroSlot(team.hero, "join-head"),
      h("span", { class: "join-board-name", "aria-hidden": "true" }, team.name, ...(isMine ? [h("small", {}, say("board.you"))] : [])),
      h("strong", { class: "join-board-total", "aria-hidden": "true" }, format.format(team.total)));
    row.toggleAttribute("data-mine", isMine);
    return row;
  }));
}

/** The leaderboard after a round, with what comes next. */
function boardView(context: ViewContext, screen: Extract<Screen, { kind: "board" }>): ViewParts {
  const { say } = context;
  const { round, teams, next } = screen.board;
  const after = round === null ? [] : [h("p", { class: "join-kicker" }, say("board.after", { no: round.no, of: round.of }))];
  return { top: teamTop(context.page().model), centre: false, body: [...after, title(say("board.title")), standingsList(context, teams), nextLine(context, next)], actions: [] };
}

/** A break: its countdown big, and whether it stands still. */
function breakView(context: ViewContext, screen: Extract<Screen, { kind: "break" }>): ViewParts {
  const { say } = context;
  const clock = tickingClock(context, "big");
  const text = line(say(screen.paused ? "break.paused" : "break.text"));
  return {
    top: teamTop(context.page().model), centre: true, body: [clock.element, title(say("break.title")), text], actions: [],
    update: (next) => { if (next.kind === "break") text.textContent = say(next.paused ? "break.paused" : "break.text"); },
    dispose: clock.dispose,
  };
}

/** The tiebreak: whether the team is level on first place, or who is. */
function tiebreakView(context: ViewContext, screen: Extract<Screen, { kind: "tiebreak" }>): ViewParts {
  const { say } = context;
  const text = screen.isIn ? say("tiebreak.in") : say("tiebreak.out", { names: screen.teams.map((team) => team.name).join(", ") });
  return { top: teamTop(context.page().model), centre: true, body: [ownHero(context), title(say("tiebreak.title")), line(text)], actions: [] };
}

/**
 * Builds one of the stage's screens around the questions.
 * @param context - the page's words, state and clock
 * @param screen - the screen
 */
export function stageView(context: ViewContext, screen: Extract<Screen, { kind: "round" | "answers" | "answer" | "task" | "score" | "board" | "break" | "black" | "tiebreak" }>): ViewParts {
  const { say } = context;
  switch (screen.kind) {
    case "round":
      return roundView(context, screen.round);
    case "answers":
      return answersView(context, screen);
    case "answer":
      return answerView(context, screen.answer);
    case "task":
      return taskView(context, screen);
    case "score":
      return scoreView(context, screen);
    case "board":
      return boardView(context, screen);
    case "break":
      return breakView(context, screen);
    case "black":
      return { top: teamTop(context.page().model), centre: true, body: [ownHero(context), title(say("black.title")), line(say("black.text"))], actions: [] };
    case "tiebreak":
      return tiebreakView(context, screen);
  }
}

// The round is over (docs/online/EARLIER-ANSWERS.md §4; mock-up P9d): whether the quizmaster has the team's answers — said
// only when the quizmaster's own device named each of them —, the answers one under the other, with a change that came
// too late beside the one that counts, and what the big screen brings next. An answer the quizmaster lacks is marked in
// its row; the loud line about it is the page's own (render.ts), on this screen and the next ones.
import { h, icon, type PhoneIcon } from "../dom.ts";
import type { Handed, HandedRow } from "../handed.ts";
import { givenWords } from "../pads/words.ts";
import type { Screen } from "../screen.ts";
import type { ViewContext } from "./context.ts";
import { type Say, type ViewParts, teamTop, title } from "./frame.ts";
import { nextLine } from "./stage.ts";

/** A line under an answer of the list: why it is not the whole story. */
function note(mark: PhoneIcon, words: string): HTMLElement {
  return h("span", { class: "join-round-note" }, icon(mark, 16), h("span", {}, words));
}

/** One question of the round: its number, the answer that counts, and what went wrong with it. */
function rowOf({ question, own, late, isMissing }: HandedRow, say: Say): HTMLLIElement {
  const words = h("span", { class: "join-round-answer" }, givenWords(own, question, say));
  words.toggleAttribute("data-none", own === null);
  const notes = [
    ...(isMissing ? [note("alert", say("handed.notThere"))] : []),
    ...(late === null ? [] : [note("timeUp", `${say("final.notInTime")}: ${givenWords(late.given, question, say)}`)]),
  ];
  return h("li", {}, h("span", { class: "join-round-no" }, String(question.no)), h("span", { class: "join-round-own" }, words, ...notes));
}

/**
 * The line over the list: on their way, or in the quizmaster's hands — how many of the round's questions only when the
 * phone knows them. Nothing when some are missing: that line is louder. „On their way“ can last while the quizmaster's
 * connection is down, so it waits calmly: no turning sign.
 */
function drawState(element: HTMLElement, handed: Handed, say: Say): void {
  const isHeld = handed.state === "held";
  const count = handed.rows.length === 0 ? "" : ` ${say("handed.count", { have: handed.answered, of: handed.rows.length })}`;
  const words = isHeld ? [h("strong", {}, say("handed.ok")), count] : [say("handed.wait")];
  element.dataset["state"] = isHeld ? "saved" : "waiting";
  element.hidden = handed.state === "missing";
  element.replaceChildren(icon(isHeld ? "right" : "waiting"), h("span", {}, ...words));
}

/**
 * Builds the round-over screen: the quizmaster's word on the answers, the list, what comes next.
 * @param context - the page's words and state
 * @param screen - the round handed in, and what the big screen says comes next
 */
export function handedView(context: ViewContext, screen: Extract<Screen, { kind: "handed" }>): ViewParts {
  const { say } = context;
  const state = h("p", { class: "join-status", role: "status" });
  const list = h("ol", { class: "join-round-list", "aria-label": say("handed.list") });
  const after = h("div", { class: "join-round-after" });
  let drawn = "";
  const draw = (next: typeof screen): void => {
    // Written only when it changed: the state is a live region.
    const key = JSON.stringify([next.handed, next.after]);
    if (key === drawn) return;
    drawn = key;
    drawState(state, next.handed, say);
    list.hidden = next.handed.rows.length === 0;
    list.replaceChildren(...next.handed.rows.map((row) => rowOf(row, say)));
    after.replaceChildren(...(next.after === null ? [] : [h("p", { class: "join-text" }, say("answers.text", { no: next.after.round.no })), nextLine(context, next.after.next, true)]));
  };
  draw(screen);
  return {
    top: teamTop(context.page().model), centre: false,
    body: [title(say("answers.title")), state, list, after],
    actions: [],
    update: (next) => { if (next.kind === "handed") draw(next); },
  };
}

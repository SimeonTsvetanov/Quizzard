// The ways among the round's questions beside its strip (docs/online/EARLIER-ANSWERS.md §4; mock-ups P9a–P9c): under the
// pad of the question on the big screen, "2 questions without an answer" opens the first of them; on an earlier question
// the one main button goes back — "Back to question 4", and "Question 5 is on now" once the quizmaster went on, said
// aloud once — with the time left for that question in a small clock, so the team knows how long it may stay.
import { h, icon } from "../dom.ts";
import type { Strip } from "../viewing.ts";
import { clockFace } from "./clock.ts";
import type { ClockReading } from "./context.ts";
import { type Say, actionButton } from "./frame.ts";

/** What the ways are made with. */
export interface WaysContext {
  readonly say: Say;
  /** The language of the page's texts (its plurals). */
  readonly lang: string;
  /** Shows a question of the round; `null` = the one on the big screen. */
  readonly open: (q: string | null) => void;
}

/** The buttons and the spoken line, and how they are drawn. */
export interface RoundWays {
  /** Under the pad: the questions without an answer. */
  readonly todo: HTMLElement;
  /** In the bar of actions: back to the question on the big screen. */
  readonly back: HTMLElement;
  /** Heard, not seen: the big screen went on. */
  readonly said: HTMLElement;
  draw(strip: Strip | null, clock: ClockReading | null): void;
}

/** "1 question without an answer", "2 questions without an answer". */
function todoWords({ say, lang }: WaysContext, count: number): string {
  return say(new Intl.PluralRules(lang).select(count) === "one" ? "strip.todo.one" : "strip.todo.other", { n: count });
}

/**
 * Creates the ways among the round's questions, hidden until there is one to go.
 * @param context - the page's words, their language and the `open` action
 */
export function roundWays(context: WaysContext): RoundWays {
  const { say, open } = context;
  let current: Strip | null = null;
  const todoText = h("span");
  const todo = actionButton("", { onClick: () => { open(current?.todo[0] ?? null); } });
  todo.classList.add("join-todo");
  todo.append(todoText, icon("open"));
  const clock = clockFace(say, "mini");
  const backText = h("span");
  const back = actionButton("", { primary: true, onClick: () => { open(null); } });
  back.classList.add("join-back");
  back.append(clock.element, backText, icon("forward"));
  const said = h("p", { class: "join-said", role: "status" });
  return {
    todo, back, said,
    draw(strip, reading) {
      current = strip;
      const isAway = strip !== null && !strip.isLive;
      const count = strip?.isLive === true ? strip.todo.length : 0;
      todo.hidden = count === 0;
      if (count > 0) todoText.textContent = todoWords(context, count);
      back.hidden = !isAway;
      clock.draw(isAway ? reading : null);
      if (isAway) backText.textContent = say(strip.isMoved ? "earlier.moved" : "earlier.back", { no: strip.liveNo });
      const news = isAway && strip.isMoved ? say("earlier.said", { no: strip.liveNo }) : "";
      if (said.textContent !== news) said.textContent = news;
    },
  };
}

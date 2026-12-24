// What the quiz's own screens say about the files it waits for (agents media SPEC §7; lazy, screens/wanted-lines.ts makes
// the place): the quiz screen's one loud line with "Add files", which counts down while files go in, and the words over
// the editor's picker. The free clips among them are fetched from here when the quiz is opened, also without an assistant:
// while one is on its way it is nobody's to add, so a quieter line tells of it.
import type { WantedFile } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import type { Lang } from "../contract.ts";
import { labelButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { WANTED_WORDS } from "../i18n/wanted.ts";
import { checklistOf } from "./checklist.ts";
import type { ClipQueue, ClipWait } from "./queue.ts";
import { type WantedRow, isOnItsWay } from "./rows.ts";
import { wantedNodes } from "./texts.ts";

/** Stops the line drawn before from following its checklist: only one is on show. */
let stopLast = (): void => undefined;

/** Goes on with the free clips the open quiz still waits for; the queue once it is here, `null` when it cannot be had now. */
async function fetchFree(app: App, quizId: string): Promise<ClipQueue | null> {
  try {
    const { queueOf } = await import("./queue.ts");
    const quiz = app.current?.quiz;
    if (quiz?.id === quizId) queueOf(app).resume(quiz, app.signal);
    return queueOf(app);
  } catch {
    return null; // because the app was never cached and is offline: the clips are the person's to add, or wait for the next opening
  }
}

/** Whether a row waits for a free clip that nobody has given up. */
const isFree = ({ slot, state }: WantedRow): boolean => state.kind === "open" && slot.wanted.free !== undefined && slot.wanted.freeState === undefined;

/** The reasons a free clip waits to be tried again by itself, in the order the line names them. */
const WAITS = ["offline", "busy", "space", "quiz-full", "failed"] as const;

/**
 * Fills the place of the quiz screen's line, and goes on with the files that were left on their way.
 * @param app - the mounted creator, with the quiz open
 * @param quizId - the quiz
 * @param place - the line's own empty element
 */
export function showLine(app: App, quizId: string, place: HTMLElement): void {
  const words = WANTED_WORDS[app.lang];
  const list = checklistOf(app, quizId);
  const text = h("p", { class: "quiz-wanted-text", "data-wanted-text": "" });
  const work = h("p", { class: "quiz-wanted-work", role: "status", "data-wanted-work": "" });
  const add = labelButton("plus", words.add, { "data-wanted-add": "", "data-focus": "wanted-add" });
  const more = labelButton("download", "", { "data-wanted-fetch": "", "data-focus": "wanted-fetch" });
  const moreLabel = more.querySelector("span") ?? more;
  add.addEventListener("click", () => {
    void import("./sheet.ts").then(({ openWantedSheet }) => { if (place.isConnected) openWantedSheet(app, quizId); }).catch(() => {
      if (!app.signal.aborted) app.context.shell.toast(app.t("menu.failed"), { tone: "error" });
    });
  });
  /** The free clips' queue; `undefined` while it is loaded, and until then they count as on their way. */
  let queue: ClipQueue | null | undefined;
  /** Why a row's free clip is not on its way; `null` when it is, or the queue is not here to say. */
  const waitOf = (row: WantedRow): ClipWait | null => (isFree(row) && queue ? queue.waitOf({ quizId, questionId: row.slot.questionId, place: row.slot.place }) : null);
  const isFetched = (row: WantedRow): boolean => isFree(row) && waitOf(row) === null && (queue === undefined || queue?.isComing({ quizId, questionId: row.slot.questionId, place: row.slot.place }) === true);
  more.addEventListener("click", () => {
    const quiz = app.current?.quiz;
    if (quiz?.id !== quizId || !queue) return;
    queue.allow(quiz, app.signal);
    update();
    // The button is gone with the press: the focus goes to the line's other one, never to nowhere.
    if (more.hidden) add.focus();
  });
  const update = (): void => {
    const rows = list.rows();
    const fetched = rows.filter(isFetched).length;
    const missing = rows.filter(({ state }) => state.kind !== "filled").length - fetched;
    const coming = rows.filter(isOnItsWay).length;
    const waits = rows.map(waitOf);
    const held = waits.filter((reason) => reason === "tap").length;
    // All in while the sheet is closed: the screen is drawn without the line in a moment (after-close.ts).
    text.textContent = missing === 0 ? words.allDone : words.line(missing);
    // Only free clips are missing: nothing is asked of the person, who may still add a file of their own.
    text.hidden = missing === 0 && fetched > 0;
    work.textContent = [
      ...(coming === 0 ? [] : [words.adding(coming)]),
      ...(fetched === 0 ? [] : [words.fetching(fetched)]),
      ...WAITS.flatMap((reason) => {
        const count = waits.filter((one) => one === reason).length;
        return count === 0 ? [] : [words.waiting(count, reason)];
      }),
      ...(held === 0 ? [] : [words.fetchHint(held)]),
    ].join(" ");
    more.hidden = held === 0;
    moreLabel.textContent = queue?.isSpent() === true ? words.fetchMore(held) : words.fetchFree(held);
  };
  place.replaceChildren(text, add, work, more);
  stopLast();
  stopLast = list.subscribe((key) => { if (key === null) update(); });
  update();
  list.resume();
  if (list.rows().some(isFree)) {
    void fetchFree(app, quizId).then((here) => {
      queue = here;
      if (place.isConnected) update();
    });
  }
}

/**
 * Writes the words over the editor's picker: what is wanted there and which part of it.
 * @param lang - the language on show
 * @param wanted - the wanted file
 * @param place - the line's own element
 */
export function showNote(lang: Lang, wanted: WantedFile, place: HTMLElement): void {
  place.replaceChildren(...wantedNodes(WANTED_WORDS[lang], wanted));
}

// The AI window's last step (window.ts): the field for the assistant's answer, "Paste" and the job's button. An
// answer comes by one press of Paste, by the person's own paste into the field, shared from another app, or — where
// the browser already lets the page read the clipboard (clipboard.ts) — by itself when the person comes back from
// the assistant. A whole answer runs the job at once; one that stops mid-way is kept, and the next part goes after it.
import "./texts.ts";
import { answerKind, readPasted } from "@simeonts/quizzard-quiz-core/draft";
import type { App } from "../../app/state.ts";
import { labelButton } from "../../dom/controls.ts";
import { h } from "../../dom/h.ts";
import { forgetSharedPart, keepSharedPart } from "../../storage/shared.ts";
import { canReadQuietly, readClipboard } from "./clipboard.ts";
import type { StatusLine } from "./status.ts";

/** The parts of the window the paste step and the job share. */
export interface PasteParts {
  readonly field: HTMLTextAreaElement;
  readonly go: HTMLButtonElement;
  /** The answer was refused: the next answer takes its place. */
  isRefused: boolean;
}

/** Where an answer came from: Paste, the person's own paste, the person coming back, or another app's share. */
type Source = "button" | "keys" | "return" | "shared";

/** What the step remembers between answers. */
interface Intake {
  /** The field's text as the window last put it there; any other text in it is the person's own, never replaced unasked. */
  placed: string;
  /** The answer in the field stops mid-way: the next text goes after it. */
  isCut: boolean;
  /** Parts of the answer in the field. */
  count: number;
  /** The last text taken, so coming back with the same clipboard takes nothing twice. */
  last: string;
  /** Instructions went out from this window (or an answer came in): coming back may bring an answer. */
  isWaiting: boolean;
}

/** What the paste step needs from its window. */
interface Context {
  readonly app: App;
  readonly parts: PasteParts;
  readonly paste: HTMLButtonElement;
  readonly intake: Intake;
  /** The job's name on its button, for the words that point to it. */
  readonly make: string;
  say(text: string, isError?: boolean): void;
  /** Runs the job, as its button does. */
  start(): void;
}

/** The answer the field holds once a text comes: in place of a taken or refused one, after a part or the person's own text. */
function joined({ parts, intake }: Context, text: string): string {
  const own = parts.field.value;
  const isFresh = own.trim() === "" || (!intake.isCut && (parts.isRefused || own === intake.placed));
  return isFresh ? text : `${own}\n\n${text}`;
}

/** Paste's own words: "Paste", or "Paste the next part" while the answer in the field stops mid-way. */
function label({ app, paste, intake }: Context): void {
  const words = paste.querySelector("span");
  if (words) words.textContent = app.t(intake.isCut ? "ai.pasteNext" : "ai.paste");
}

/** The answer in the field stops mid-way: it is kept, Paste asks for the next part and the status line says how. */
function keepCut(context: Context, source: Source): void {
  const { app, intake, parts } = context;
  intake.isCut = true;
  label(context);
  if (source === "shared") {
    void keepSharedPart(parts.field.value);
    context.say(app.t("ai.sharedCut"));
    return;
  }
  // The reader counts the parts joined so far, as the job's own message does (take.ts), so both say the same.
  const read = readPasted(parts.field.value);
  const count = !read.ok && read.reason === "cut" ? read.parts : intake.count;
  context.say(count > 1 ? app.t("ai.cutMore", { parts: count }) : app.t("ai.cut"));
}

/** After the job ran on the field as it is (its button): a refused answer that stops mid-way asks for its next part too. */
function afterRun(context: Context): void {
  const { parts, intake } = context;
  if (!parts.field.isConnected) return;
  intake.isCut = answerKind(parts.field.value) === "cut";
  label(context);
}

/** After a text went into the field: a whole answer (or one pasted on purpose) runs the job; a cut one waits for its next part. */
function settle(context: Context, source: Source, isNext: boolean): void {
  const { app, parts, intake } = context;
  const kind = answerKind(parts.field.value);
  if (kind === "cut") {
    keepCut(context, source);
    return;
  }
  intake.isCut = false;
  label(context);
  if (source === "shared") void forgetSharedPart();
  if (kind === "answer" || source === "button" || isNext) {
    if (isNext) context.say(app.t("ai.partAdded", { n: intake.count }));
    context.start();
    return;
  }
  // Text shared from another app that is no answer: shown, and the job's button says what reads it.
  context.say(app.t("ai.shared", { button: context.make }));
  parts.go.focus();
}

/** Takes a text into the field — never the window's own instructions — and goes on from there. */
function accept(context: Context, text: string, source: Source): void {
  const { app, parts, intake } = context;
  if (parts.go.disabled) return;
  if (answerKind(text) === "prompt") {
    if (source !== "return") context.say(app.t("ai.stillPrompt"), true);
    return;
  }
  const isNext = intake.isCut && parts.field.value.trim() !== "";
  parts.field.value = joined(context, text);
  parts.isRefused = false;
  intake.placed = parts.field.value;
  intake.last = text;
  intake.isWaiting = true;
  intake.count = isNext ? intake.count + 1 : 1;
  settle(context, source, isNext);
}

/** Whether the field may take an answer by itself: empty, or holding only what the window put there. */
function isFieldFree({ parts, intake }: Context): boolean {
  return parts.field.value.trim() === "" || parts.field.value === intake.placed;
}

/**
 * The person came back to the page: where the browser lets the page read the clipboard without asking, and it holds
 * the answer (or its next part) the window waits for, the answer goes in and the job runs — never over the person's text.
 */
async function onReturn(context: Context): Promise<void> {
  const { parts, intake } = context;
  if (!intake.isWaiting || parts.go.disabled || !isFieldFree(context) || !(await canReadQuietly())) return;
  const text = await readClipboard();
  if (text === null || text.trim() === "" || text === intake.last || !isFieldFree(context)) return;
  const kind = answerKind(intake.isCut ? `${parts.field.value}\n\n${text}` : text);
  if (answerKind(text) !== "prompt" && (kind === "answer" || kind === "cut")) accept(context, text, "return");
}

/** Watches for the person coming back from the assistant's tab or app, while the window is open. */
function watchReturn(context: Context, signal: AbortSignal): void {
  let isBusy = false;
  const onBack = (): void => {
    // The clipboard is read only by a focused, visible page: the tab's return and the window's focus both lead here.
    if (isBusy || document.visibilityState !== "visible" || !document.hasFocus()) return;
    isBusy = true;
    void onReturn(context).finally(() => { isBusy = false; });
  };
  document.addEventListener("visibilitychange", onBack, { signal });
  window.addEventListener("focus", onBack, { signal });
}

/** The person's own paste into the field (keys, a long press): an answer is taken like Paste's; any other text is just pasted. */
function onKeysPaste(context: Context, event: ClipboardEvent): void {
  const { parts, intake } = context;
  const text = event.clipboardData?.getData("text/plain") ?? "";
  if (text === "" || parts.go.disabled) return;
  const isOurs = isFieldFree(context) || parts.isRefused || intake.isCut;
  const kind = answerKind(text);
  if (!isOurs || (kind === "other" && !intake.isCut && !parts.isRefused)) return;
  event.preventDefault();
  accept(context, text, "keys");
}

/** What the window gets from its paste step. */
export interface PasteStep {
  readonly element: HTMLElement;
  /** Takes a text shared from another app, as the window opens. */
  takeShared(text: string): void;
  /** Instructions went out: an answer may come back when the person returns. */
  wait(): void;
}

/**
 * Builds the last step: the field, "Paste" and the job's button.
 * @param app - the mounted creator
 * @param step - the window's parts, the step's number, the job's button words, its run and the status line under its buttons
 * @param signal - aborted when the window closes: nothing is read after that
 */
export function pasteStep(app: App, step: { readonly parts: PasteParts; readonly number: number; readonly make: string; readonly run: () => Promise<void>; readonly note: StatusLine }, signal: AbortSignal): PasteStep {
  const { t } = app;
  const { parts } = step;
  const paste = labelButton("file", t("ai.paste"), { class: "button", "data-ai-paste": "" });
  const start = (): void => {
    parts.go.disabled = true;
    void step.run().finally(() => {
      parts.go.disabled = false;
      afterRun(context);
      if (parts.go.isConnected && (document.activeElement === document.body || document.activeElement === null)) parts.go.focus();
    });
  };
  const context: Context = { app, parts, paste, make: step.make, say: step.note.say, start, intake: { placed: "", isCut: false, count: 0, last: "", isWaiting: false } };
  // One press reads the clipboard (the browser may ask once, or show its own Paste bubble); refused, the person pastes into the field.
  paste.addEventListener("click", () => {
    void readClipboard().then((text) => {
      if (text !== null) accept(context, text, "button");
      else {
        step.note.say(t("ai.pasteRefused"), true);
        parts.field.focus();
      }
    });
  });
  parts.field.addEventListener("paste", (event) => { onKeysPaste(context, event); });
  // A field the person emptied starts a new answer: Paste is "Paste" again.
  parts.field.addEventListener("input", () => {
    if (!context.intake.isCut || parts.field.value.trim() !== "") return;
    context.intake.isCut = false;
    label(context);
  });
  parts.go.addEventListener("click", start);
  watchReturn(context, signal);
  const element = h("section", { class: "quiz-ai-step" }, h("h3", { tabindex: "-1" }, t("ai.stepPaste", { n: step.number })), h("p", { class: "quiz-ai-text" }, t("ai.step2Text")), parts.field, step.note.under(h("div", { class: "quiz-ai-actions" }, paste, parts.go)));
  return { element, takeShared: (text) => { accept(context, text, "shared"); }, wait: () => { context.intake.isWaiting = true; } };
}

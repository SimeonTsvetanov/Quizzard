// An AI window: the sheet every job opens in — make a quiz, add a round, add questions, check the answers
// (screens/ai/jobs.ts). Up to three steps as soft tiles: what the person wants (a form), giving the
// prompt to their assistant (send.ts), and its answer coming back (paste.ts) — a new quiz has the first two in one, the
// door (door.ts); then either the job is done, or the list of
// what must be fixed (in the app's language, ready to copy back), or the job's own result. Each group of buttons has its
// status line under it (status.ts). Closing the window stops a job that is still running.
import "./texts.ts";
import "../../styles/sheet.css";
import "../../styles/ai.css";
import { type DraftIssue, type IssueLang, type IssueTarget, issueText, issuesForAssistant } from "@simeonts/quizzard-quiz-core/draft";
import type { App } from "../../app/state.ts";
import { updateHold, whileHeld } from "../../dom/update-hold.ts";
import { labelButton } from "../../dom/controls.ts";
import { h } from "../../dom/h.ts";
import { icon } from "../../dom/icons.ts";
import { type LastJob, writeLastJob } from "../../storage/ai-prefs.ts";
import { forgetSharedPart } from "../../storage/shared.ts";
import { copyText } from "./clipboard.ts";
import { doorStep } from "./door.ts";
import { forgetButton } from "./forget.ts";
import type { WishParts } from "./form.ts";
import { type PasteParts, pasteStep } from "./paste.ts";
import { type SendStep, sendStep } from "./send.ts";
import { type Say, type StatusLine, statusLines } from "./status.ts";

/** An open AI window, as a job sees it. */
export interface AiWindow {
  readonly field: HTMLTextAreaElement;
  /** Aborted when the window closes: a job stops before it changes anything. */
  readonly signal: AbortSignal;
  /** Says something in the status line under the answer's buttons; `""` empties it. */
  readonly say: Say;
  /**
   * Shows what must be fixed, ready to be copied back to the assistant; the next Paste replaces the old answer.
   * With `asIs`, a second button takes the answer as it is: it is called, then the job runs again.
   */
  showProblems(issues: readonly DraftIssue[], asIs?: () => void): void;
  /** Shows the job's own result in the window (the check's findings). */
  showResult(element: HTMLElement): void;
  /** Lays an element over the window's body while the job waits (the pictures' hero); `null` takes it away. */
  cover(element: HTMLElement | null): void;
  /** Closes the window; resolves once it is gone, so a toast after it lands on the page, not in the window. */
  close(): Promise<void>;
}

/** What a job puts in the window. */
export interface AiJob {
  readonly title: string;
  readonly intro: string;
  /** What the assistant is asked for: the words of the list of problems follow it. */
  readonly target: IssueTarget;
  /** What the person chooses before the prompt is copied, as a step of its own; none for a check. */
  readonly form?: { readonly element: HTMLElement };
  /** The form's controls laid out as the one-step door instead (door.ts): a new quiz only. */
  readonly door?: WishParts;
  prompt(): string;
  /** Why nothing can be sent yet (nothing chosen, no room), or `null`. */
  refusal?(): string | null;
  /** The job a prompt is given for, kept so an answer shared back from another app comes to it. */
  last(): LastJob;
  /** The words of the last step's button. */
  readonly make: string;
  /** Reads what was pasted and does the job. */
  take(text: string, window: AiWindow): Promise<void>;
}

/** The list of what must be fixed, in the app's language, and the button that copies it for the assistant. */
function problemsView(app: App, issues: readonly DraftIssue[], target: IssueTarget, note: StatusLine, asIs?: () => void): HTMLElement[] {
  const { t } = app;
  const lang: IssueLang = app.lang;
  const errors = issues.filter((issue) => issue.level === "error");
  const copy = labelButton("copy", t("ai.copyProblems"), { class: "button button--primary", "data-ai-copy-problems": "" });
  copy.addEventListener("click", () => {
    void copyText(issuesForAssistant(issues, lang, target)).then((isCopied) => { note.say(t(isCopied ? "ai.problemsCopied" : "ai.problemsCopyFailed"), !isCopied); });
  });
  const list = h("ul", { class: "quiz-ai-problems" }, ...errors.map((issue) => h("li", {}, issueText(issue, lang))));
  if (!asIs) return [h("h3", { tabindex: "-1" }, t("ai.problems", { count: errors.length })), h("p", { class: "quiz-ai-text" }, t("ai.problemsText")), list, note.under(copy)];
  // Only a wish not met (too few pictures or tiebreak questions) can be taken as it is: the answer itself is whole.
  const anyway = labelButton(null, t("ai.asIs"), { class: "button", "data-ai-as-is": "" });
  anyway.addEventListener("click", asIs);
  // Tiebreak questions taken short are topped up with empty ones, which "Write tiebreak questions with AI" fills later.
  const isTiebreak = errors.every((issue) => issue.code === "tiebreak-missing" || issue.code === "tiebreak-few");
  return [h("h3", { tabindex: "-1" }, t("ai.problems", { count: errors.length })), h("p", { class: "quiz-ai-text" }, t(isTiebreak ? "ai.problemsTextTiebreak" : "ai.problemsTextAsIs")), list, note.under(h("div", { class: "quiz-ai-actions" }, copy, anyway))];
}

/** The window's frame: the dialog, its title and its close button. */
function frame(app: App, title: string): { readonly dialog: HTMLDialogElement; readonly heading: HTMLElement; readonly closeButton: HTMLButtonElement } {
  const { t } = app;
  const heading = h("h2", { class: "quiz-sheet-title", id: "quiz-ai-title", tabindex: "-1" }, icon("ai"), h("span", {}, title));
  const closeButton = h("button", { type: "button", class: "quiz-icon-button", "aria-label": t("menu.close"), title: t("menu.close"), "data-sheet-close": "" }, icon("x"));
  const dialog = h("dialog", { class: "quiz-sheet quiz-ai", "aria-labelledby": heading.id, "data-ai-dialog": "" }, h("div", { class: "quiz-sheet-head" }, heading, closeButton));
  return { dialog, heading, closeButton };
}

/** Closing: by its button, by Escape, by a press that starts and ends outside (a text selection ending out there does not). */
function closing(dialog: HTMLDialogElement, closeButton: HTMLButtonElement, opener: Element | null, onClose: () => void): void {
  closeButton.addEventListener("click", () => { dialog.close(); });
  let isPressedOutside = false;
  dialog.addEventListener("pointerdown", (event) => { isPressedOutside = event.target === dialog; });
  dialog.addEventListener("click", (event) => { if (event.target === dialog && isPressedOutside) dialog.close(); });
  dialog.addEventListener("close", () => {
    onClose();
    dialog.remove();
    if (opener instanceof HTMLElement && opener.isConnected && (document.activeElement === document.body || document.activeElement === null)) opener.focus();
  });
}

/** The window as its job sees it, and the section that shows the outcome (what to fix, or the job's own result). */
function jobView(app: App, job: AiJob, on: { readonly parts: PasteParts; readonly dialog: HTMLDialogElement; readonly signal: AbortSignal; readonly say: Say; readonly note: StatusLine }): { readonly view: AiWindow; readonly outcome: HTMLElement } {
  const { parts, dialog, say } = on;
  const outcome = h("section", { class: "quiz-ai-step quiz-ai-fix", hidden: "", "data-ai-problems": "" });
  const show = (children: HTMLElement[]): void => {
    outcome.replaceChildren(...children);
    outcome.hidden = false;
    // The outcome comes to the top of the window (not just into view at its lower edge), its title takes the focus.
    (outcome.querySelector<HTMLElement>("h3") ?? outcome).focus({ preventScroll: true });
    outcome.scrollIntoView({ block: "start" });
  };
  let covering: HTMLElement | null = null;
  const view: AiWindow = {
    field: parts.field,
    signal: on.signal,
    say,
    showProblems: (issues, asIs) => {
      parts.isRefused = true;
      on.note.say("");
      show(problemsView(app, issues, job.target, on.note, asIs && (() => {
        asIs();
        parts.isRefused = false;
        parts.go.click();
      })));
    },
    showResult: (element) => { show([element]); },
    cover: (element) => {
      covering?.remove();
      covering = element;
      if (element) dialog.append(element);
    },
    close: () => new Promise<void>((resolve) => {
      if (!dialog.open) {
        resolve();
        return;
      }
      dialog.addEventListener("close", () => { resolve(); }, { once: true });
      dialog.close();
    }),
  };
  return { view, outcome };
}

/**
 * The form's step, with "Forget answers from earlier AI quizzes" under it while any are kept.
 * @param next - the step after it: its heading takes the focus from the button once that hides
 */
function wishStep(app: App, form: { readonly element: HTMLElement }, next: HTMLElement): HTMLElement {
  const nextHeading = next.querySelector<HTMLElement>("h3");
  return h("section", { class: "quiz-ai-step" }, h("h3", {}, app.t("ai.stepWish")), form.element, ...(nextHeading ? [forgetButton(app, nextHeading)] : []));
}

/**
 * The steps before the answer's: the door of a new quiz; else the form (when the job has one) and the hand-off.
 * @param send - the hand-off's prompt, line and number
 * @param answer - the answer's step: the door's "Forget answers…" gives the focus to its heading
 * @param shareNote - makes the line under the door's "Share to an app"
 */
function leadSteps(app: App, job: AiJob, on: { readonly send: SendStep; readonly answer: HTMLElement; readonly shareNote: () => StatusLine }): HTMLElement[] {
  const next = on.answer.querySelector<HTMLElement>("h3");
  if (job.door && next) return [doorStep(app, { parts: job.door, send: on.send, shareNote: on.shareNote(), next })];
  const send = sendStep(app, on.send);
  return job.form ? [wishStep(app, job.form, send), send] : [send];
}

/** The number of the answer's step: after the door or a lone hand-off it is the second; after a form and a hand-off, the third. */
const answerNumber = (job: AiJob): number => (job.form && !job.door ? 3 : 2);

/**
 * Opens an AI window for a job.
 * @param app - the mounted creator
 * @param build - makes the job; it gets a status line for its form, so the form can speak
 * @param start - text shared from another app, already in the field
 */
export function openAiWindow(app: App, build: (note: StatusLine) => AiJob, start?: string): void {
  const { t } = app;
  const opener = document.activeElement;
  const lines = statusLines();
  const job = build(lines.line());
  const { dialog, heading, closeButton } = frame(app, job.title);
  const parts: PasteParts = {
    field: h("textarea", { class: "quiz-input quiz-ai-field", rows: "6", spellcheck: "false", autocomplete: "off", "aria-label": t("ai.field"), placeholder: t("ai.placeholder"), "data-ai-field": "" }),
    go: labelButton(null, job.make, { class: "button button--primary", "data-ai-make": "" }),
    isRefused: false,
  };
  const stop = new AbortController();
  const answerLine = lines.line();
  const { view: window, outcome } = jobView(app, job, { parts, dialog, signal: stop.signal, say: answerLine.say, note: lines.line() });
  const run = async (): Promise<void> => {
    outcome.hidden = true;
    // Whatever goes wrong while the answer is read, the window says so and stays as it is. Updates are held off until
    // it is taken: its pictures are fetched and stored after the window has closed.
    await whileHeld(updateHold(app.context), () => job.take(parts.field.value, window)).catch(() => { if (!stop.signal.aborted) answerLine.say(t("ai.failed"), true); });
  };
  const number = answerNumber(job);
  const answer = pasteStep(app, { parts, number, make: job.make, run, note: answerLine }, stop.signal);
  const onSent = (): void => {
    writeLastJob(app.context.storage.prefs, job.last());
    answer.wait();
  };
  const send: SendStep = { number: number - 1, canShorten: job.form !== undefined || job.door !== undefined, prompt: () => job.prompt(), note: lines.line(), onSent, ...(job.refusal ? { refusal: () => job.refusal?.() ?? null } : {}) };
  const steps = [...leadSteps(app, job, { send, answer: answer.element, shareNote: () => lines.line() }), answer.element];
  const intro = h("p", { class: "quiz-ai-text" }, job.intro, " ", h("span", { class: "quiz-ai-private" }, t("ai.private")));
  dialog.append(h("div", { class: "quiz-ai-body" }, intro, ...steps, outcome));
  // A window closed on purpose (or done) lets go of the parts of an answer shared in pieces.
  closing(dialog, closeButton, opener, () => {
    stop.abort();
    void forgetSharedPart();
  });
  app.host.append(dialog);
  dialog.showModal();
  if (start === undefined) {
    // The door starts where the person starts: in Topic.
    (job.door?.topicInput ?? heading).focus();
    return;
  }
  // Shared from another app: taken like a paste — a whole answer runs the job, a cut one waits for its next part.
  parts.go.scrollIntoView({ block: "nearest" });
  parts.go.focus();
  answer.takeShared(start);
}

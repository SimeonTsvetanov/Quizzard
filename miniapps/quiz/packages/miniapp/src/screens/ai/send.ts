// "Give it to your assistant": the person picks their assistant once (remembered), and one press copies
// the prompt and opens that assistant in a new tab — ChatGPT with the prompt already in its message box — or,
// where the device can, hands the prompt to any app through the share sheet (on a phone it lists ChatGPT,
// Gemini and Claude when they are installed). The prompt itself can be opened and read.
import "./texts.ts";
import type { App } from "../../app/state.ts";
import { labelButton } from "../../dom/controls.ts";
import { h } from "../../dom/h.ts";
import { numberText } from "../../format.ts";
import type { TextKey } from "../../i18n/translate.ts";
import { ASSISTANTS, type Assistant, readAssistant, writeAssistant } from "../../storage/ai-prefs.ts";
import { copyText } from "./clipboard.ts";
import { segments } from "./segments.ts";
import type { StatusLine } from "./status.ts";

/** The assistants' own pages; "other" only copies. */
const PAGES: Readonly<Record<Assistant, string | null>> = {
  chatgpt: "https://chatgpt.com/",
  gemini: "https://gemini.google.com/app",
  claude: "https://claude.ai/new",
  other: null,
};

/**
 * Longest ChatGPT address that carries the prompt in `?q=` — the only assistant whose page fills its box from its
 * address with a prompt this long (not documented; addresses of up to 60,000 characters were taken, measured 2026-12-05).
 */
const LINK_MAX = 50_000;

/** About the most some assistants take in their box (Copilot, reported 2026-12-05): a longer prompt for "another" is said to be long. */
export const SMALL_BOX = 10_000;

/** What the step needs from its window. */
export interface SendStep {
  /** The step's number in the window. */
  readonly number: number;
  /** The job has a form whose choices make the prompt shorter (fewer rounds or questions). */
  readonly canShorten: boolean;
  /** The prompt as it is now (the form may have changed). */
  prompt(): string;
  /** The step's status line, put under its buttons. */
  readonly note: StatusLine;
  /** Says nothing can be sent yet (the form asks for nothing): the words to say, or `null` when all is well. */
  refusal?(): string | null;
  /** The prompt was copied or shared. */
  onSent(): void;
}

/** Where the prompt is opened: ChatGPT's page with it in the message box while the address is short enough. */
function opening(assistant: Assistant, prompt: string): { readonly url: string | null; readonly isFilled: boolean } {
  const page = PAGES[assistant];
  if (assistant !== "chatgpt" || page === null) return { url: page, isFilled: false };
  const url = `${page}?q=${encodeURIComponent(prompt)}`;
  return url.length <= LINK_MAX ? { url, isFilled: true } : { url: page, isFilled: false };
}

/** What the status line says once the prompt went out: one next step, and the fallback where the first may fail. */
function sentWords(isCopied: boolean, isFilled: boolean, hasPage: boolean): { readonly key: TextKey; readonly isError: boolean } {
  if (isFilled) return { key: isCopied ? "ai.openedFilled" : "ai.openedFilledOnly", isError: false };
  if (!isCopied) return { key: "ai.copyFailed", isError: true };
  return { key: hasPage ? "ai.opened" : "ai.copied", isError: false };
}

/** The assistant to pick, as a segmented row (segments.ts); the choice is kept. */
function picker(app: App, chosen: Assistant, onChange: (next: Assistant) => void): HTMLFieldSetElement {
  const { t } = app;
  const options = ASSISTANTS.map((one) => ({ value: one, label: t(`ai.assistants.${one}`) }));
  const onPick = (value: string): void => {
    const next = ASSISTANTS.find((one) => one === value);
    if (next === undefined) return;
    writeAssistant(app.context.storage.prefs, next);
    onChange(next);
  };
  return segments({ legend: t("ai.assistant"), name: "quiz-ai-assistant", hook: "data-ai-assistant", options, value: chosen, onPick }).element;
}

/** The prompt, to be read and copied by hand when copying is refused. */
function shownPrompt(app: App, step: SendStep): HTMLDetailsElement {
  const text = h("textarea", { class: "quiz-input quiz-ai-guide", readonly: "", rows: "8", lang: "en", "aria-label": app.t("ai.instructions"), "data-ai-guide": "" });
  const details = h("details", { class: "quiz-ai-details" }, h("summary", {}, app.t("ai.show")), text);
  details.addEventListener("toggle", () => { if (details.open) text.value = step.prompt(); });
  return details;
}

/** Gives the prompt to the chosen assistant: copied, and its page opened — both inside the press, the only time a browser allows either. */
function give(app: App, step: SendStep, assistant: Assistant, details: HTMLDetailsElement): void {
  const { t } = app;
  const refusal = step.refusal?.() ?? null;
  if (refusal !== null) {
    step.note.say(refusal, true);
    return;
  }
  const prompt = step.prompt();
  const { url, isFilled } = opening(assistant, prompt);
  step.onSent();
  const name = t(`ai.assistants.${assistant}`);
  const copied = copyText(prompt);
  if (url !== null) window.open(url, "_blank", "noopener");
  void copied.then((isCopied) => {
    if (!isCopied && !isFilled) details.open = true;
    // "Another" assistant may be one with a small box: a long prompt is said to be long, with the way round it.
    if (isCopied && url === null && prompt.length > SMALL_BOX) {
      step.note.say(t(step.canShorten ? "ai.copiedLong" : "ai.copiedLongCheck", { count: numberText(prompt.length, app.lang), max: numberText(SMALL_BOX, app.lang) }));
      return;
    }
    const words = sentWords(isCopied, isFilled, url !== null);
    step.note.say(t(words.key, { name }), words.isError);
  });
}

/** "Share to an app", where the device has a share sheet; what it says goes to `note`. */
function shareButton(app: App, step: SendStep, note: StatusLine): HTMLButtonElement {
  const share = labelButton("share", app.t("ai.share"), { class: "button", "data-ai-share": "" });
  share.addEventListener("click", () => {
    const refusal = step.refusal?.() ?? null;
    if (refusal !== null) {
      note.say(refusal, true);
      return;
    }
    step.onSent();
    void navigator.share({ title: app.t("ai.shareTitle"), text: step.prompt() }).catch(() => undefined);
  });
  return share;
}

/** The controls that give the prompt away, before they are laid out. */
export interface SendParts {
  /** The assistant to give it to. */
  readonly picker: HTMLFieldSetElement;
  /** "Copy and open …" (the window's one filled button). */
  readonly go: HTMLButtonElement;
  /** "Share to an app", where the device can share; none elsewhere. */
  readonly share: readonly HTMLButtonElement[];
  /** "Show the instructions", opened by itself when copying is refused. */
  readonly details: HTMLDetailsElement;
}

/**
 * Builds the controls that give the prompt to the person's assistant.
 * @param app - the mounted creator
 * @param step - the prompt, the status line and the step's number
 * @param on - where Share speaks (the step's line by default), and who hears of another assistant chosen
 */
export function sendParts(app: App, step: SendStep, on: { readonly shareNote?: StatusLine; readonly onAssistant?: (assistant: Assistant) => void } = {}): SendParts {
  const { t } = app;
  let chosen: Assistant = readAssistant(app.context.storage.prefs);
  const go = labelButton("copy", "", { class: "button button--primary quiz-ai-go", "data-ai-copy": "" });
  const words = go.querySelector("span");
  const label = (): void => {
    if (words) words.textContent = PAGES[chosen] === null ? t("ai.copy") : t("ai.copyOpen", { name: t(`ai.assistants.${chosen}`) });
  };
  label();
  const details = shownPrompt(app, step);
  go.addEventListener("click", () => { give(app, step, chosen, details); });
  const share = typeof navigator.share === "function" ? [shareButton(app, step, on.shareNote ?? step.note)] : [];
  const onChange = (next: Assistant): void => {
    chosen = next;
    label();
    on.onAssistant?.(next);
  };
  return { picker: picker(app, chosen, onChange), go, share, details };
}

/**
 * Builds the step that gives the prompt to the person's assistant.
 * @param app - the mounted creator
 * @param step - the prompt, the status line and the step's number
 */
export function sendStep(app: App, step: SendStep): HTMLElement {
  const parts = sendParts(app, step);
  const tools = parts.share.length > 0 ? [h("div", { class: "quiz-ai-actions" }, ...parts.share)] : [];
  return h("section", { class: "quiz-ai-step" }, h("h3", { tabindex: "-1" }, app.t("ai.stepSend", { n: step.number })), parts.picker, step.note.under(parts.go, ...tools), parts.details);
}

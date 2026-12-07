// "Make a quiz with AI" as a one-step door (design research 2026-12-05, Top 10 #3 and #6): Topic with a few topic ideas
// under it, who plays as one segmented row, then "More options", closed, which says in one line what it holds (every
// other choice of the form, form.ts, and of the hand-off, send.ts), and last the window's one filled button, "Copy and
// open …": the choices come before the button that copies them (Moni 2026-12-07). The paste step (paste.ts) follows as
// before. Only the whole-quiz job opens this way (window.ts).
import "../../styles/ai-door.css";
import type { QuizWishes } from "@simeonts/quizzard-quiz-core/draft";
import type { App } from "../../app/state.ts";
import { h } from "../../dom/h.ts";
import { icon } from "../../dom/icons.ts";
import { type Assistant, readAssistant } from "../../storage/ai-prefs.ts";
import { forgetButton } from "./forget.ts";
import type { WishParts } from "./form.ts";
import { segments } from "./segments.ts";
import { type SendStep, sendParts } from "./send.ts";
import type { StatusLine } from "./status.ts";
import { IDEAS_SHOWN, TOPIC_IDEAS, drawIdeas } from "./topics.ts";

/** Who plays, as the door offers it: the four most asked of the six (form.ts's list under More options has them all). */
const WHO = ["children", "family", "friends", "experts"] as const;

/** What the door is made of. */
export interface DoorSpec {
  /** The form's controls (form.ts `wishParts`). */
  readonly parts: WishParts;
  /** The prompt and the line under "Copy and open". */
  readonly send: SendStep;
  /** The line under "Share to an app", inside More options. */
  readonly shareNote: StatusLine;
  /** The heading of the paste step: the focus goes there when "Forget answers…" hides. */
  readonly next: HTMLElement;
}

/** The topic ideas: each tap fills Topic (kept like a typed topic) and sends nothing. */
function ideas(app: App, topic: HTMLInputElement): HTMLElement {
  const list = TOPIC_IDEAS[app.lang === "bg" ? "bg" : "en"];
  const buttons = drawIdeas(list, IDEAS_SHOWN).map((idea) => {
    const button = h("button", { type: "button", class: "button quiz-ai-idea", "data-ai-idea": "" }, idea);
    button.addEventListener("click", () => {
      topic.value = idea;
      topic.dispatchEvent(new Event("change", { bubbles: true }));
    });
    return button;
  });
  return h("div", { class: "quiz-ai-ideas", role: "group", "aria-label": app.t("ai.ideas") }, ...buttons);
}

/** Who plays as a segmented row; it sets the full list under More options, and follows it when that changes. */
function whoPlays(app: App, audience: HTMLSelectElement): HTMLElement {
  const options = WHO.map((value) => ({ value, label: app.t(`ai.who.${value}`) }));
  const row = segments({ legend: app.t("ai.audience"), name: "quiz-ai-who", hook: "data-ai-who", options, value: audience.value, onPick: (value) => { audience.value = value; } });
  audience.addEventListener("change", () => { row.show(audience.value); });
  return row.element;
}

/** The one line that says what More options holds now: "3 rounds × 6 questions · Medium · English · ChatGPT". */
function summaryOf(app: App, wishes: QuizWishes, assistant: Assistant): string {
  const { t } = app;
  const size = wishes.rounds > 0 ? [`${t("ai.summaryRounds", { count: wishes.rounds })} × ${t("ai.summaryQuestions", { count: wishes.perRound })}`] : [];
  const specials = wishes.specials.length > 0 ? [t("ai.summarySpecials", { count: wishes.specials.length })] : [];
  const language = wishes.language === "bg" ? "Български" : "English";
  return [...size, ...specials, t(`ai.difficulties.${wishes.difficulty}`), language, t(`ai.assistants.${assistant}`)].join(" · ");
}

/** The quiet "More options" button and the panel it opens; closed, the button carries the summary. */
function moreOptions(app: App, panel: HTMLElement): { readonly toggle: HTMLButtonElement; readonly open: () => void; readonly summarize: (text: string) => void } {
  const summary = h("span", { class: "quiz-ai-more-summary", "data-ai-more-summary": "" });
  const toggle = h("button", { type: "button", class: "quiz-ai-more", "aria-expanded": "false", "aria-controls": panel.id, "data-ai-more": "" },
    h("span", { class: "quiz-ai-more-title" }, icon("settings", 20), h("span", {}, app.t("ai.more")), icon("right", 20)), summary);
  const set = (isOpen: boolean): void => {
    panel.hidden = !isOpen;
    summary.hidden = isOpen;
    toggle.setAttribute("aria-expanded", String(isOpen));
  };
  toggle.addEventListener("click", () => { set(toggle.getAttribute("aria-expanded") !== "true"); });
  return { toggle, open: () => { set(true); }, summarize: (text) => { summary.textContent = text; } };
}

/**
 * Builds the door's step: Topic and its ideas, who plays, More options with everything else, then "Copy and open …".
 * @param app - the mounted creator
 * @param spec - the form's controls, the prompt, the status lines and the next step's heading
 */
export function doorStep(app: App, spec: DoorSpec): HTMLElement {
  const { t } = app;
  const { parts } = spec;
  let assistant = readAssistant(app.context.storage.prefs);
  const update = (): void => { more.summarize(summaryOf(app, parts.wishes(), assistant)); };
  const send = sendParts(app, spec.send, { shareNote: spec.shareNote, onAssistant: (next) => { assistant = next; update(); } });
  const share = send.share.length > 0 ? [spec.shareNote.under(h("div", { class: "quiz-ai-actions" }, ...send.share))] : [];
  const grids = parts.grids.map((fields) => h("div", { class: "quiz-ai-grid" }, ...fields));
  const panel = h("div", { class: "quiz-ai-form quiz-ai-more-panel", id: "quiz-ai-more-panel", hidden: "", "data-ai-more-panel": "" },
    send.picker, ...grids, ...parts.ticks, parts.extra, ...share, send.details, forgetButton(app, spec.next));
  const more = moreOptions(app, panel);
  // Copying refused opens "Show the instructions" by itself (send.ts): it must not stay shut inside a closed panel.
  send.details.addEventListener("toggle", () => { if (send.details.open) more.open(); });
  const step = h("section", { class: "quiz-ai-step quiz-ai-door" },
    h("h3", { tabindex: "-1" }, t("ai.stepDoor")), parts.topic, ideas(app, parts.topicInput), whoPlays(app, parts.audience), more.toggle, panel, spec.send.note.under(send.go));
  parts.keepOn(step);
  step.addEventListener("change", update);
  update();
  return step;
}

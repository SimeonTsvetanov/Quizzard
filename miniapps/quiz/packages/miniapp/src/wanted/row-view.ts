// One row of "Files to add" (agents media SPEC §7): where the file goes, the words it was asked for with, which part of it
// stays — and what the row's state offers: choose a file, cancel, or listen, cut again and take off. The words were
// written by an assistant or a person: plain text, never markup or a link.
import { type MediaEntry, clockText } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { labelButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { type IconName, icon } from "../dom/icons.ts";
import { WANTED_WORDS, type WantedWords } from "../i18n/wanted.ts";
import type { Listening } from "./listen.ts";
import type { OpenRow, WantedRow } from "./rows.ts";
import { keepText, notFreeText, quoted } from "./texts.ts";

/** What a row's buttons do. */
export interface RowActions {
  readonly listening: Listening;
  canRecut(row: WantedRow): boolean;
  pick(row: WantedRow): void;
  cancel(row: WantedRow): void;
  recut(row: WantedRow): void;
  takeOff(row: WantedRow): void;
}

/** A row on show. */
export interface RowView {
  readonly element: HTMLLIElement;
  /** Shows the row as it is now; the focus stays on the row when its buttons change. */
  update(row: WantedRow): void;
}

/**
 * A row's place in words: "Sound · Round 2, question 3".
 * @param words - the words of the language on show
 * @param row - the row
 */
export function placeText(words: WantedWords, { slot }: WantedRow): string {
  return words.place({ type: slot.wanted.type, round: slot.roundIndex + 1, question: slot.index + 1, isAnswer: slot.place === "answer" });
}

/**
 * The same with the row's number in the checklist, which a file's name can start with ("03 - …").
 * @param words - the words of the language on show
 * @param row - the row
 */
export function numbered(words: WantedWords, row: WantedRow): string {
  return `${String(row.number)} · ${placeText(words, row)}`;
}

/** The file-name endings offered next to the MIME types (some pickers filter by ending only). */
const ENDINGS = { audio: ".mp3,.m4a", video: ".mp4" } as const;

/**
 * What a file picker is to offer for these types: any clip, as it is cut on the way in.
 * @param types - audio, video or both
 */
export function acceptOf(types: readonly ("audio" | "video")[]): string {
  return types.map((type) => `${type}/*,${ENDINGS[type]}`).join(",");
}

/** What a row's content is built from; the same key = the same content, left alone. */
function contentKey({ state, slot }: WantedRow, listening: boolean): string {
  if (state.kind === "filled") return JSON.stringify([state.kind, state.entry.id, state.text, listening]);
  if (state.kind === "open") return JSON.stringify([state.kind, state.text, state.cut !== null, slot.wanted.freeState]);
  return state.kind;
}

/** A row's file in words: "Mila Rodino.mp3 · 0:20 · cut to 0:00–0:20". */
function factsText(words: WantedWords, { name, seconds, source }: MediaEntry): string {
  const length = seconds === undefined ? [] : [clockText(seconds)];
  // A free clip taken whole has a source too: where it is from, not a part.
  const isPart = source !== undefined && (source.from > 0 || source.to !== source.seconds);
  const part = isPart ? [words.cutTo(clockText(source.from), clockText(source.to))] : [];
  // What a free clip is not, though it was asked so: kept with the file (free.ts), for nobody watched it come in.
  const notes: Readonly<Record<string, string>> = { "first-minute": words.firstMinute, shorter: words.shorter };
  const said = source?.note === undefined ? undefined : notes[source.note];
  const note = said === undefined ? [] : [said];
  return [source?.name ?? name, ...length, ...part, ...note].join(" · ");
}

/** A row's content, by its state. */
function contents(app: App, row: WantedRow, actions: RowActions): readonly HTMLElement[] {
  const words = WANTED_WORDS[app.lang];
  const { state } = row;
  const place = placeText(words, row);
  /** A button named with its place, so that a list of buttons tells them apart. */
  const button = (mark: IconName, label: string, act: string, run: () => void): HTMLButtonElement => {
    const made = labelButton(mark, label, { "data-act": act, "aria-label": `${label}: ${place}` });
    made.addEventListener("click", run);
    return made;
  };
  const buttons = (...all: readonly HTMLElement[]): HTMLElement => h("div", { class: "quiz-wanted-buttons" }, ...all);
  const cancel = (): HTMLElement => buttons(button("x", app.t("cancel"), "cancel", () => { actions.cancel(row); }));
  const recut = (label: string): readonly HTMLElement[] => (actions.canRecut(row) ? [button("cut", label, "recut", () => { actions.recut(row); })] : []);
  const notFree = notFreeText(words, row.slot.wanted);
  const open = ({ text }: OpenRow): readonly HTMLElement[] => [
    ...(text === null && notFree !== null ? [h("p", { class: "quiz-hint", "data-wanted-not-free": "" }, notFree)] : []),
    ...(text === null ? [] : [h("p", { class: "quiz-field-error", role: "alert", "data-wanted-error": "" }, text)]),
    buttons(button("folder", words.pick, "pick", () => { actions.pick(row); }), ...recut(app.t("cut.start"))),
  ];
  if (state.kind === "open") return open(state);
  if (state.kind === "waiting") return [h("p", { class: "quiz-hint" }, words.inLine), cancel()];
  if (state.kind === "working") {
    return [h("p", { class: "quiz-hint", "data-wanted-share": "" }), h("progress", { class: "quiz-wanted-bar", max: "1", "aria-label": place }), cancel()];
  }
  const isOn = actions.listening.key === row.key;
  const { picture } = actions.listening;
  return [
    h("p", { class: "quiz-wanted-file", "data-wanted-file": "" }, icon("check", 18), h("span", {}, factsText(words, state.entry))),
    ...(state.text === null ? [] : [h("p", { class: "quiz-hint", "data-wanted-text": "" }, state.text)]),
    ...(isOn && picture ? [picture] : []),
    buttons(
      button(isOn ? "x" : "play", isOn ? words.stop : words.listen, "listen", () => { actions.listening.toggle(row.key, state.entry); }),
      button("trash", words.off, "off", () => { actions.takeOff(row); }),
      ...recut(words.recut),
    ),
  ];
}

/**
 * Makes a row.
 * @param app - gives the language and the words
 * @param first - the row as it is now
 * @param actions - what its buttons do
 */
export function createRowView(app: App, first: WantedRow, actions: RowActions): RowView {
  const words = WANTED_WORDS[app.lang];
  const { wanted } = first.slot;
  const place = h("p", { class: "quiz-wanted-place" });
  const content = h("div", { class: "quiz-wanted-content" });
  const part = keepText(words, wanted);
  const keep = part === null ? null : h("p", { class: "quiz-hint", "data-wanted-keep": "" }, part);
  const element = h("li", { class: "quiz-wanted-row", "data-wanted-row": first.key, "data-tone": wanted.type },
    h("span", { class: "quiz-wanted-mark", "aria-hidden": "true" }, icon(wanted.type)),
    h("div", { class: "quiz-wanted-words" }, place, h("p", { class: "quiz-wanted-what", "data-wanted-what": "" }, ...quoted(words.askedFor, words, wanted.what)), ...(keep ? [keep] : [])),
    content);
  let shown = "";
  const rebuild = (row: WantedRow): void => {
    const key = contentKey(row, actions.listening.key === row.key);
    if (key === shown) return;
    shown = key;
    const held = content.contains(document.activeElement) ? document.activeElement?.getAttribute("data-act") : undefined;
    content.replaceChildren(...contents(app, row, actions));
    // The button that was pressed may be gone with the row's old state: the focus stays on the row.
    if (held !== undefined) (content.querySelector<HTMLElement>(`[data-act="${held ?? ""}"]`) ?? content.querySelector("button"))?.focus();
  };
  return {
    element,
    update(row) {
      place.textContent = numbered(words, row);
      if (keep) keep.hidden = row.state.kind === "filled"; // what was kept stands with the file then
      element.setAttribute("data-state", row.state.kind);
      rebuild(row);
      if (row.state.kind !== "working") return;
      const { share } = row.state;
      const text = content.querySelector("[data-wanted-share]");
      if (text) text.textContent = share === null ? app.t("media.busy") : words.cutting(Math.round(share * 100));
      if (share !== null) content.querySelector("progress")?.setAttribute("value", String(share));
    },
  };
}

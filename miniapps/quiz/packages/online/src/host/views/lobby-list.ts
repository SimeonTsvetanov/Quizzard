// The lobby's teams as they arrive (online SPEC O2, B7; screen H2b): the teams list's own rows (`.qp-team`: the hero,
// the name, ✕) — for the host a name field and a remove button, for the room the name alone. Kept row by row: a team
// that joins is added and one that goes is taken out, so a field being typed in is never redrawn under the host.
import { NAME_MAX } from "@simeonts/quizzard-quiz-online-core";
import { type PlayEnv, confirmDialog, h } from "@simeonts/quizzard-quiz-player/kit";
import { type HostWords, fill } from "../i18n/index.ts";
import type { HostUi } from "./host-ui.ts";
import type { LobbyRow } from "./lobby-model.ts";
import { hostRoot, removeButton, teamFigure, teamNumber } from "./parts.ts";

/** The drawn rows of the lobby, and how they follow the game. */
export interface LobbyList {
  readonly element: HTMLOListElement;
  sync(rows: readonly LobbyRow[]): void;
}

/** What a list is drawn with. */
export interface ListParts {
  readonly env: PlayEnv;
  readonly ui: HostUi;
  readonly words: HostWords;
  /** `true` = the host's: name fields and remove buttons. */
  readonly isEditable: boolean;
}

/** One drawn row: its element, its name's element and what it was drawn from. */
interface Drawn {
  readonly item: HTMLLIElement;
  readonly name: HTMLElement;
  row: LobbyRow;
}

/** Draws a long name smaller when it does not fit its field (the teams list's own fit runs only when a view is laid out). */
function fitField(name: HTMLElement): void {
  name.removeAttribute("data-fit");
  if (name.scrollWidth > name.clientWidth) name.setAttribute("data-fit", "small");
}

/** Asks before a team is removed (its phone is told and cannot come back with its seat), then removes it. */
function askRemove(parts: ListParts, drawn: Drawn, list: HTMLOListElement): void {
  const root = hostRoot();
  if (root === null || parts.ui.act === undefined) return;
  const { words, ui } = parts;
  const at = [...list.children].indexOf(drawn.item);
  void confirmDialog({ root, title: fill(words.removeTitle, { name: drawn.row.name }), text: words.removeText, confirm: words.removeConfirm, cancel: words.cancel }).then((isConfirmed) => {
    if (!isConfirmed) return;
    ui.act?.({ type: "lobbyRemove", seat: drawn.row.seat });
    // The button had the focus and is gone: the next team's (or the last one's) takes it, else the bar's main button.
    const next = list.querySelectorAll<HTMLElement>(".qp-team-remove")[Math.max(0, Math.min(at, list.children.length - 1))];
    (next ?? root.querySelector<HTMLElement>('[data-control="next"]'))?.focus();
  });
}

/** The host's name field: sent to the room once left (Enter or a tap elsewhere), a blank name put back. */
function nameField(parts: ListParts, drawn: () => Drawn, row: LobbyRow): HTMLInputElement {
  const field = h("input", { type: "text", class: "qp-team-field", maxlength: String(NAME_MAX), autocomplete: "off", enterkeyhint: "done", "aria-label": fill(parts.words.teamName, { n: row.n }), "data-focus": `lobby:${String(row.seat)}` });
  field.value = row.name;
  field.addEventListener("focus", () => { field.select(); });
  field.addEventListener("keydown", (event) => { if (event.key === "Enter") field.blur(); });
  field.addEventListener("change", () => {
    if (field.value.trim() === "") field.value = drawn().row.name;
    else parts.ui.act?.({ type: "lobbyName", seat: row.seat, name: field.value });
    fitField(field);
  });
  return field;
}

/** One team's row. */
function drawRow(parts: ListParts, row: LobbyRow, list: HTMLOListElement): Drawn {
  const figure = teamFigure(parts.env, row.hero, row.colour);
  const item = h("li", { class: "qp-team", "data-seat": String(row.seat) }, figure === null ? teamNumber(row.n) : h("span", { class: "qh-slot" }, figure));
  let drawn: Drawn;
  if (!parts.isEditable) {
    const name = h("span", { class: "qp-team-name", title: row.name }, row.name);
    item.append(name);
    drawn = { item, name, row };
    return drawn;
  }
  const field = nameField(parts, () => drawn, row);
  const remove = removeButton(fill(parts.words.remove, { name: row.name }), { "data-focus": `lobby-remove:${String(row.seat)}` });
  remove.addEventListener("click", () => { askRemove(parts, drawn, list); });
  item.append(field, remove);
  drawn = { item, name: field, row };
  return drawn;
}

/** Brings a row up to date: its name (never under the host's typing), its place and the words that name it. */
function syncRow(parts: ListParts, drawn: Drawn, row: LobbyRow): void {
  const { name, item } = drawn;
  if (name instanceof HTMLInputElement) {
    if (document.activeElement !== name && name.value !== row.name) {
      name.value = row.name;
      fitField(name);
    }
    name.setAttribute("aria-label", fill(parts.words.teamName, { n: row.n }));
    const label = fill(parts.words.remove, { name: row.name });
    item.querySelector(".qp-team-remove")?.setAttribute("aria-label", label);
    item.querySelector(".qp-team-remove")?.setAttribute("title", label);
  } else if (name.textContent !== row.name) {
    name.textContent = row.name;
    name.title = row.name;
  }
  const number = item.querySelector(".qp-team-number");
  if (number !== null) number.textContent = String(row.n);
  drawn.row = row;
}

/**
 * Returns the lobby's list of teams.
 * @param parts - the game's parts, the page's, the words and whether the host's controls are on it
 * @param rows - the teams now
 */
export function lobbyList(parts: ListParts, rows: readonly LobbyRow[]): LobbyList {
  const element = h("ol", { class: "qp-teams" });
  const drawnBySeat = new Map<number, Drawn>();
  const sync = (now: readonly LobbyRow[]): void => {
    const seats = new Set(now.map((row) => row.seat));
    for (const [seat, drawn] of drawnBySeat) {
      if (seats.has(seat)) continue;
      drawn.item.remove();
      drawnBySeat.delete(seat);
    }
    for (const row of now) {
      const drawn = drawnBySeat.get(row.seat);
      if (drawn !== undefined) {
        syncRow(parts, drawn, row);
        continue;
      }
      // A team that joins comes last: the rows before it stay where they are (and keep the focus).
      const added = drawRow(parts, row, element);
      drawnBySeat.set(row.seat, added);
      element.append(added.item);
      if (element.isConnected && added.name instanceof HTMLInputElement) fitField(added.name);
    }
    element.setAttribute("data-count", String(now.length));
  };
  sync(rows);
  return { element, sync };
}

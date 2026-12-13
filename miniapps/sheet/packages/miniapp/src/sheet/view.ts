// Draws the answer sheet from its model as one app screen: one top bar with the round tabs
// (1, 2, 3 … +) and the running total, and the open round filling the rest — its name and result,
// what a right answer gives, the answer lines (they scroll inside the card), "+" for another line,
// bonus points, "Delete round". Plain DOM; text goes in as text. The lines themselves: rows.ts.
import { LIMITS, gameTotal, isBlankGame, roundCounts, roundPoints, type Round } from "../core/game.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";
import { PAD_HINT_ID, fitAnswers, usesPad } from "./answer-field.ts";
import { closePad } from "./pad.ts";
import { points, rowElement } from "./rows.ts";
import { saveSoon, type Sheet } from "./state.ts";

/** The round on screen. */
export function currentRound(sheet: Sheet): Round | undefined {
  return sheet.game.rounds[sheet.open];
}

/** One tab per round (its number and its points); they scroll sideways between two arrows when they do not fit. */
function tabs(sheet: Sheet): HTMLElement {
  const { t } = sheet;
  const strip = h("nav", { class: "sheet-tabs", "aria-label": t("roundsNav"), "data-tabs": "" });
  sheet.game.rounds.forEach((_round, index) => {
    // Read out as "Round 2 6 points"; sighted people see "2" over "6".
    strip.append(h("button", { type: "button", class: "sheet-tab", "data-tab": String(index) },
      h("span", { class: "sheet-tab-number" }, h("span", { class: "visually-hidden" }, `${t("tabRound")} `), String(index + 1)),
      h("span", { class: "sheet-tab-points" }, h("span", { "data-tab-points": "" }), h("span", { class: "visually-hidden" }, ` ${t("tabPoints")}`))));
  });
  // Pointer shortcuts only: every tab is reachable with Tab and by swiping, so the arrows stay out of the tab order.
  const arrow = (direction: "prev" | "next"): HTMLButtonElement => {
    const label = t(direction === "prev" ? "tabsPrev" : "tabsNext");
    const button = h("button", { type: "button", class: `sheet-tabs-arrow sheet-tabs-arrow--${direction}`, "data-tabs-arrow": direction, tabindex: "-1", "aria-label": label, title: label, hidden: "" });
    button.append(icon(direction === "prev" ? "left" : "right"));
    return button;
  };
  return h("div", { class: "sheet-tabs-box" }, arrow("prev"), strip, arrow("next"));
}

/** Shows an arrow on each side where more tabs are hidden; none when all of them fit. */
export function showTabArrows(sheet: Sheet): void {
  const strip = sheet.host.querySelector<HTMLElement>("[data-tabs]");
  if (strip === null) return;
  const hiddenBefore = strip.scrollLeft > 1;
  const hiddenAfter = strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1;
  sheet.host.querySelector<HTMLElement>('[data-tabs-arrow="prev"]')?.toggleAttribute("hidden", !hiddenBefore);
  sheet.host.querySelector<HTMLElement>('[data-tabs-arrow="next"]')?.toggleAttribute("hidden", !hiddenAfter);
}

/** The open round: head, what a right answer gives, the lines, "+", bonus, delete. */
function roundPanel(sheet: Sheet, round: Round, index: number): HTMLElement {
  const { t } = sheet;
  const n = index + 1;
  const name = h("input", {
    class: "sheet-name", type: "text", maxlength: String(LIMITS.name), autocomplete: "off", autocapitalize: "sentences", enterkeyhint: "done",
    "data-round-name": "", "aria-label": t("roundNameLabel", { n }), placeholder: t("roundNamePlaceholder"),
  });
  name.value = round.name;

  const each = h("input", { class: "sheet-points", id: "sheet-each", type: "text", inputmode: "decimal", autocomplete: "off", maxlength: "7", enterkeyhint: "done", "data-round-worth": "" });
  each.value = points(sheet, round.points);

  const bonus = h("input", { class: "sheet-points", id: "sheet-bonus", type: "text", inputmode: "text", autocomplete: "off", maxlength: "7", enterkeyhint: "done", "data-bonus": "", "aria-describedby": "sheet-bonus-hint", placeholder: "0" });
  bonus.value = round.bonus === 0 ? "" : points(sheet, round.bonus);

  const add = h("button", { type: "button", class: "sheet-add", "data-add-line": "" }, icon("plus"), h("span", {}, t("addLine")));
  // iOS list editing: one switch turns every line's marks into a red remove button, "Done" turns it back. Only where
  // answers are written in place: with the writing panel its bin removes a line (Moni 2026-12-13; refresh).
  const editing = h("button", { type: "button", class: "sheet-edit", "data-remove-toggle": "", "aria-pressed": "false" });
  const remove = h("button", { type: "button", class: "sheet-link sheet-link--danger", "data-round-delete": "" }, icon("trash"), h("span", {}, t("deleteRound")));

  return h("section", { class: "sheet-round", "data-round": String(index), "aria-labelledby": "sheet-round-title" },
    h("div", { class: "sheet-round-head" },
      h("h2", { class: "sheet-round-title", id: "sheet-round-title" }, t("round", { n })),
      name,
      h("span", { class: "sheet-round-points", "data-round-points": "" })),
    h("div", { class: "sheet-each" },
      h("span", { class: "sheet-each-meta", "data-round-meta": "" }),
      // One name whatever its state: aria-pressed says whether the answers are hidden (APG toggle button).
      h("button", { type: "button", class: "sheet-eye", "data-eye": "", "aria-label": t("hideAnswers"), title: t("hideAnswers") }),
      h("label", { for: "sheet-each", class: "sheet-each-label" }, t("eachRight")),
      each),
    h("div", { class: "sheet-scroll", "data-scroll": "" },
      h("ol", { class: "sheet-questions", "data-questions": "" }, ...round.questions.map((question, at) => rowElement(sheet, round, question, at))),
      h("div", { class: "sheet-line-actions" }, add, editing),
      h("div", { class: "sheet-bonus" },
        h("label", { for: "sheet-bonus", class: "sheet-bonus-label" }, t("bonus")),
        bonus,
        h("p", { class: "sheet-hint", id: "sheet-bonus-hint" }, t("bonusHint"))),
      h("div", { class: "sheet-round-foot" }, remove)));
}

/** Updates every number and state that follows from the model, without touching the fields. */
export function refresh(sheet: Sheet): void {
  const { host, game, t } = sheet;
  const all = points(sheet, gameTotal(game));
  const total = host.querySelector("[data-total]");
  if (total) total.textContent = all;
  host.querySelector("[data-total-box]")?.setAttribute("aria-label", t("totalLabel", { points: all }));

  host.querySelectorAll<HTMLElement>("[data-tab]").forEach((tab, index) => {
    const round = game.rounds[index];
    if (round === undefined) return;
    const value = points(sheet, roundPoints(round));
    const isOpen = index === sheet.open;
    if (isOpen) tab.setAttribute("aria-current", "true");
    else tab.removeAttribute("aria-current");
    const badge = tab.querySelector("[data-tab-points]");
    if (badge) badge.textContent = value;
  });

  const round = currentRound(sheet);
  if (round === undefined) return;
  const badge = host.querySelector("[data-round-points]");
  if (badge) {
    const value = points(sheet, roundPoints(round));
    badge.textContent = value;
    badge.setAttribute("aria-label", t("roundPointsLabel", { points: value }));
  }
  const { right, judged } = roundCounts(round);
  const meta = host.querySelector("[data-round-meta]");
  if (meta) meta.textContent = judged === 0 ? t("answers") : t("roundRight", { right, judged });
  const add = host.querySelector<HTMLButtonElement>("[data-add-line]");
  if (add) add.hidden = round.questions.length >= LIMITS.questions || sheet.isRemoving;
  // "Remove answers" ↔ "Done": the same switch, named after what the next tap does.
  host.querySelector("[data-questions]")?.toggleAttribute("data-removing", sheet.isRemoving);
  for (const number of host.querySelectorAll<HTMLButtonElement>(".sheet-number")) number.disabled = sheet.isRemoving; // no moving then
  const editing = host.querySelector<HTMLButtonElement>("[data-remove-toggle]");
  if (editing) {
    editing.hidden = usesPad();
    editing.setAttribute("aria-pressed", String(sheet.isRemoving));
    const label = t(sheet.isRemoving ? "done" : "removeLines");
    editing.replaceChildren(...(sheet.isRemoving ? [label] : [icon("trash"), h("span", { class: "visually-hidden" }, label)]));
    editing.title = label;
  }
  if (sheet.clearButton) sheet.clearButton.hidden = isBlankGame(game);
}

/** After any change to the model: every number follows, and the sheet is saved a moment later. */
export function changed(sheet: Sheet): void {
  refresh(sheet);
  saveSoon(sheet);
}

/** Shows the eye's choice: the answers blurred or not (sheet.css) and the eye pressed, with its icon. */
export function showHidden(sheet: Sheet): void {
  sheet.host.querySelector("[data-sheet]")?.toggleAttribute("data-hidden", sheet.isHidden);
  const eye = sheet.host.querySelector("[data-eye]");
  eye?.setAttribute("aria-pressed", String(sheet.isHidden));
  eye?.replaceChildren(icon(sheet.isHidden ? "eyeOff" : "eye"));
}

/** Draws the whole screen from the model (start, another round, delete, clear, undo, language). */
export function render(sheet: Sheet): void {
  const { t } = sheet;
  const round = currentRound(sheet);
  // "+" stays beside the strip, never inside it: it is always on screen, however many rounds there are.
  const add = h("button", { type: "button", class: "sheet-tab sheet-tab--add", "data-new-round": "", "aria-label": t("newRound"), title: t("newRound") });
  add.append(icon("plus"));
  closePad(sheet); // its line goes with the screen (Undo in a toast inside it, a language)
  sheet.host.replaceChildren(h("div", { class: "sheet-screen", "data-sheet": "" },
    h("div", { class: "sheet-top" },
      tabs(sheet),
      add,
      h("div", { class: "sheet-total", "data-total-box": "", role: "group" },
        h("span", { class: "sheet-total-label" }, t("total")),
        h("output", { class: "sheet-total-value", "data-total": "" })),
      h("p", { class: "visually-hidden", role: "status", "data-status": "" }),
      // On a touch screen a line is read-only: this says what a tap on it does instead (answer-field.ts setOpensPad).
      h("p", { id: PAD_HINT_ID, hidden: "" }, t("padHint"))),
    ...(round === undefined ? [] : [roundPanel(sheet, round, sheet.open)])));
  if (sheet.clearButton) {
    sheet.clearButton.setAttribute("aria-label", t("clearGame"));
    sheet.clearButton.title = t("clearGame");
  }
  refresh(sheet);
  showHidden(sheet);
  fitAnswers(sheet.host);
  sheet.host.querySelector('[data-tab][aria-current="true"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  showTabArrows(sheet);
}

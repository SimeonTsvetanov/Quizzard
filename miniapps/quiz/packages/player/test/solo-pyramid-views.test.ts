// @vitest-environment jsdom
// The Golden pyramid played alone, its screens (SOLO-PLAN SP-02, SOLO-SPEC §8 P1, P2, P5, P6, P7): a field per question
// that opens the entry window where the controls are and only shows the answers elsewhere; the window's fields give the
// whole list at once, Enter goes on and closes, and the window closes itself once the question takes nothing more; the
// score screen has a row per answer asked for; the answer slide shows the person's answers.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { beforeEach, describe, expect, it } from "vitest";
import { createEnv } from "../src/env.ts";
import type { GameAction, GameState } from "../src/game/state.ts";
import { createTranslator } from "../src/i18n/translate.ts";
import { type Overlay, openDialog } from "../src/ui/dialog.ts";
import { answerView } from "../src/views/answers.ts";
import { contextOf, type OpenDialog, type ViewEntry } from "../src/views/context.ts";
import { pyramidView } from "../src/views/pyramid.ts";
import { pyramidFields } from "../src/views/pyramid-solo.ts";
import { scoreView } from "../src/views/score.ts";
import { goTo, move, moves, soloFile, soloGame } from "./solo-quiz.ts";

const list = (...items: string[]): Given => ({ type: "list", items });
const give = (questionId: string, given: Given): GameAction => ({ type: "soloAnswer", questionId, given });

/** On the pyramid's screen: p1 "Item 0"; p2 "item 0 ", "Rome"; p3 "x", "X", "". */
function typedIn(): GameState {
  return moves(goTo(soloGame(), "pyramid r3"), give("p1", list("Item 0")), give("p2", list("item 0 ", "Rome")), give("p3", list("x", "X", "")));
}

/** What a drawn view gives the test: its root, the moves made and the dialog open, if any. */
interface Drawn {
  readonly root: HTMLElement;
  readonly actions: GameAction[];
  readonly sync: (next: GameState) => void;
  readonly overlay: () => Overlay | null;
}

/** Draws a view as the host's window does (`canEdit`, a dialog that opens over it) or as the audience's (neither). */
function draw(view: ViewEntry, state: GameState, isHost = true): Drawn {
  const actions: GameAction[] = [];
  let overlay: Overlay | null = null;
  const t = createTranslator("en");
  const dialogs: OpenDialog = (name, title, build) => {
    overlay?.close();
    const built = build(() => overlay?.close());
    overlay = openDialog({ root: document.body, name, title, t, ...built, onClose: () => { overlay = null; } });
  };
  const env = createEnv({ file: soloFile(), dispatch: (action) => { actions.push(action); }, ...(isHost ? { openDialog: dialogs } : {}) });
  const drawn = view.stage(contextOf(env, state, { canEdit: isHost, clock: null }));
  document.body.replaceChildren(drawn.element);
  return { root: drawn.element, actions, sync: (next) => { drawn.sync?.(next); overlay?.sync?.(next); }, overlay: () => overlay };
}

const field = (root: ParentNode, n: number): HTMLElement | null => root.querySelector(`[data-pyramid-field="${String(n)}"]`);
const inputs = (): HTMLInputElement[] => [...document.querySelectorAll<HTMLInputElement>('[data-dialog="pyramid-answers"] input')];
const key = (target: HTMLElement, name: string): void => { target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true })); };

beforeEach(() => {
  // jsdom has no top layer: a modal dialog is "open" and nothing more. A browser fires `close` a moment later (the
  // dialog is gone by then); fired at once here, it would call the dialog's own close again and again.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute("open"); };
});

describe("the field of each question (P1, P3, P7)", () => {
  it("empty: \"Write N answers\" as its placeholder; filled: the answers typed, trimmed, blank ones skipped; a button that opens a dialog", () => {
    const { root } = draw(pyramidView, typedIn());
    expect([1, 2, 3, 4].map((n) => field(root, n)?.querySelector(".qp-pyramid-field-text")?.textContent)).toEqual(["Item 0", "item 0 · Rome", "x · X", "Write 4 answers"]);
    expect(field(root, 4)?.hasAttribute("data-empty")).toBe(true);
    expect(field(root, 1)?.tagName).toBe("BUTTON");
    expect(field(root, 1)?.getAttribute("aria-haspopup")).toBe("dialog");
    expect(field(root, 1)?.getAttribute("aria-disabled")).toBe("false");
    // Its name starts with the question, then reads what it shows.
    expect(field(root, 2)?.textContent).toMatch(/^Question 2: item 0 · Rome/);
  });

  it("final once the time is up: not tappable, says so, the answers kept; an empty one says \"No answer\"", () => {
    const late = move(move(typedIn(), { type: "timerStart" }), { type: "tick", ms: 40_000 });
    const { root } = draw(pyramidView, late);
    expect(field(root, 1)?.getAttribute("aria-disabled")).toBe("true");
    expect(field(root, 1)?.querySelector<HTMLElement>(".qp-pyramid-final")?.hidden).toBe(false);
    expect(field(root, 1)?.textContent).toContain("Your answer is final");
    expect(field(root, 4)?.querySelector(".qp-pyramid-field-text")?.textContent).toBe("No answer");
    field(root, 1)?.click();
    expect(document.querySelector("dialog")).toBeNull();
  });

  it("the audience's window shows the same answers as text, takes no tap, and has no line about the controls", () => {
    const { root } = draw(pyramidView, typedIn(), false);
    expect(field(root, 2)?.tagName).toBe("SPAN");
    expect(field(root, 2)?.querySelector(".qp-pyramid-field-text")?.textContent).toBe("item 0 · Rome");
    expect(root.querySelectorAll("button")).toHaveLength(0);
  });

  it("follows the game without a redraw: a list given elsewhere shows at once", () => {
    const { root, sync } = draw(pyramidView, typedIn(), false);
    const before = field(root, 4);
    sync(move(typedIn(), give("p4", list("", "b", "", "d"))));
    expect(field(root, 4)).toBe(before);
    expect(before?.querySelector(".qp-pyramid-field-text")?.textContent).toBe("b · d");
  });

  it("with two teams: no field, the lines as before; the panel has no controls for it", () => {
    const state = goTo(soloGame(2), "pyramid r3");
    const { root } = draw(pyramidView, state);
    expect(root.querySelectorAll("[data-pyramid-field]")).toHaveLength(0);
    expect(root.querySelectorAll(".qp-pyramid-asks")).toHaveLength(4);
    const env = createEnv({ file: soloFile(2), dispatch: () => undefined });
    expect(pyramidView.panel?.(contextOf(env, state, { canEdit: true, clock: null }))).toBeNull();
  });

  it("the host's panel, with the audience's window open, has the four questions with their fields (S12)", () => {
    const env = createEnv({ file: soloFile(), dispatch: () => undefined, openDialog: () => undefined });
    const panel = pyramidView.panel?.(contextOf(env, typedIn(), { canEdit: true, clock: null }));
    expect(panel?.element.querySelectorAll("button[data-pyramid-field]")).toHaveLength(4);
  });
});

describe("the entry window (P2)", () => {
  it("opens for the question tapped: its number as the title, its text, one labelled field per answer asked for, what was typed", () => {
    const { root } = draw(pyramidView, typedIn());
    field(root, 3)?.click();
    const dialog = document.querySelector('[data-dialog="pyramid-answers"]');
    expect(dialog?.querySelector(".qp-dialog-title")?.textContent).toBe("Question 3");
    expect(dialog?.querySelector(".qp-entry-prompt")?.textContent).toBe("p3?");
    expect(inputs().map((input) => [input.getAttribute("aria-label"), input.value, input.maxLength, input.getAttribute("enterkeyhint")])).toEqual([
      ["Answer 1", "x", 300, "next"],
      ["Answer 2", "X", 300, "next"],
      ["Answer 3", "", 300, "done"],
    ]);
    // The first empty field has the focus.
    expect(document.activeElement).toBe(inputs()[2]);
  });

  it("every keystroke gives the whole list at once", () => {
    const { root, actions } = draw(pyramidView, typedIn());
    field(root, 4)?.click();
    const [first, second] = inputs();
    if (!first || !second) throw new Error("no fields");
    expect(document.activeElement).toBe(first);
    second.value = "Oslo";
    second.dispatchEvent(new Event("input"));
    expect(actions).toEqual([{ type: "soloAnswer", questionId: "p4", given: list("", "Oslo", "", "") }]);
  });

  it("Enter moves to the next field and closes after the last; the focus goes back to the field", () => {
    const { root, overlay } = draw(pyramidView, typedIn());
    const opener = field(root, 2);
    opener?.click();
    const [first, second] = inputs();
    if (!first || !second || !opener) throw new Error("no fields");
    first.focus();
    key(first, "Enter");
    expect(document.activeElement).toBe(second);
    key(second, "Enter");
    expect(overlay()).toBeNull();
    expect(document.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("\"Done\" closes it; it opens again with what was typed", () => {
    const state = move(typedIn(), give("p4", list("a", "", "c", "")));
    const { root, overlay } = draw(pyramidView, state);
    field(root, 4)?.click();
    document.querySelector<HTMLButtonElement>("[data-entry-done]")?.click();
    expect(overlay()).toBeNull();
    field(root, 4)?.click();
    expect(inputs().map((input) => input.value)).toEqual(["a", "", "c", ""]);
    expect(document.activeElement).toBe(inputs()[1]);
  });

  it("closes by itself when the time runs out and when the screen is left; the answers stay", () => {
    const { root, sync, overlay } = draw(pyramidView, typedIn());
    field(root, 1)?.click();
    const running = move(typedIn(), { type: "timerStart" });
    sync(running);
    expect(overlay()).not.toBeNull();
    const late = move(running, { type: "tick", ms: 40_000 });
    sync(late);
    expect(overlay()).toBeNull();
    expect(field(root, 1)?.querySelector(".qp-pyramid-field-text")?.textContent).toBe("Item 0");
    expect(document.activeElement).toBe(field(root, 1));
    const again = draw(pyramidView, typedIn());
    field(again.root, 2)?.click();
    again.sync(move(typedIn(), { type: "next" }));
    expect(again.overlay()).toBeNull();
  });

  it("the game moves on by itself with the window open: the field is gone, the focus goes to the main control, not the page", () => {
    const { root, sync, overlay } = draw(pyramidView, typedIn());
    field(root, 2)?.click();
    const primary = document.createElement("button");
    primary.setAttribute("data-primary", "");
    // The next screen replaces the pyramid's, as the stage does on a move.
    document.body.replaceChildren(primary, ...document.querySelectorAll("dialog"));
    sync(move(typedIn(), { type: "next" }));
    expect(overlay()).toBeNull();
    expect(document.activeElement).toBe(primary);
  });

  it("the screen drawn again with the window open: the focus goes back to the same question's new field", () => {
    const { root, sync, overlay } = draw(pyramidView, typedIn());
    field(root, 3)?.click();
    const dialogs = [...document.querySelectorAll("dialog")];
    const redrawn = draw(pyramidView, typedIn()).root;
    document.body.append(...dialogs);
    expect(document.body.contains(field(root, 3))).toBe(false);
    sync(move(typedIn(), { type: "next" }));
    expect(overlay()).toBeNull();
    expect(document.activeElement).toBe(field(redrawn, 3));
  });

  it("a sync that changed a field runs the fit again (the list drawn smaller while it overflows); one that changed nothing does not", () => {
    const { root, sync } = draw(pyramidView, typedIn());
    // jsdom lays nothing out: the view says it overflows whatever the zoom, so the fit draws the list smaller.
    Object.defineProperty(root, "clientHeight", { value: 100 });
    Object.defineProperty(root, "scrollHeight", { value: 200 });
    const lines = root.querySelector<HTMLElement>(".qp-pyramid-lines");
    const running = move(typedIn(), { type: "timerStart" });
    sync(running);
    expect(lines?.style.getPropertyValue("zoom")).toBe("");
    sync(move(running, give("p4", list("Switzerland", "Netherlands", "Luxembourg", "Czechia"))));
    const fit = (name: string): number => {
      const value = lines?.style.getPropertyValue(name) ?? "";
      return value === "" ? 1 : Number(value); // left out = drawn at full size
    };
    expect(fit("zoom")).toBeLessThan(1);
    expect(fit("--qp-fit")).toBe(fit("zoom"));
  });

  it("the fields tell whether a sync changed them, so the screen fits itself again: typing and the time running out do", () => {
    const { root } = draw(pyramidView, typedIn());
    expect(root.querySelectorAll(".qp-pyramid-field-text")).toHaveLength(4);
    const fields = pyramidFields(contextOf(createEnv({ file: soloFile(), dispatch: () => undefined, openDialog: () => undefined }), typedIn(), { canEdit: true, clock: null }));
    const running = move(typedIn(), { type: "timerStart" });
    expect(fields?.sync(running)).toBe(false);
    const typing = move(running, give("p4", list("Rome")));
    expect(fields?.sync(typing)).toBe(true);
    expect(fields?.sync(typing)).toBe(false);
    expect(fields?.sync(move(typing, { type: "tick", ms: 40_000 }))).toBe(true);
  });
});

describe("the score screen: a row per answer asked for (P5)", () => {
  const row = (root: ParentNode, id: string, item: number): Element | null => root.querySelector(`[data-solo-row="${id}"] [data-solo-item="${String(item)}"]`);

  it("the question's number and right answers once, then each answer: given or \"No answer\", its mark and its point", () => {
    const { root } = draw(scoreView, goTo(typedIn(), "score r3"));
    const p3 = root.querySelector('[data-solo-row="p3"]');
    expect(p3?.querySelector(".qp-solo-label")?.textContent).toBe("Right answers");
    expect(p3?.querySelector(".qp-solo-texts .qp-solo-text")?.textContent).toBe("Item 0, Item 1, Item 2");
    expect(p3?.querySelectorAll("[data-solo-item]")).toHaveLength(3);
    expect(row(root, "p4", 0)?.querySelector(".qp-solo-text")?.textContent).toBe("No answer");
    // A typed one that matches no accepted answer waits for its mark; the one typed again has a fixed ✗ and says why.
    expect(row(root, "p3", 0)?.getAttribute("data-mark")).toBe("none");
    expect(row(root, "p3", 0)?.querySelectorAll("[data-solo-mark]")).toHaveLength(2);
    expect(row(root, "p3", 1)?.querySelector(".qp-solo-why")?.textContent).toBe("Same answer twice");
    expect(row(root, "p3", 1)?.querySelectorAll("[data-solo-mark]")).toHaveLength(0);
    expect([row(root, "p3", 1)?.getAttribute("data-mark"), row(root, "p3", 2)?.getAttribute("data-mark")]).toEqual(["wrong", "wrong"]);
    expect(row(root, "p3", 2)?.querySelector(".qp-solo-points")?.textContent).toBe("0");
  });

  it("a perfect match is proposed right (\"Suggested\"), counts 1 and can be switched; the toggles mark one answer", () => {
    const state = goTo(typedIn(), "score r3");
    const { root, actions } = draw(scoreView, state);
    const p2 = row(root, "p2", 0);
    expect(p2?.hasAttribute("data-proposed")).toBe(true);
    expect(p2?.querySelector(".qp-solo-wait")?.textContent).toBe("Suggested: tap ✓ to confirm");
    expect(p2?.querySelector(".qp-solo-points")?.textContent).toBe("+1");
    expect(p2?.querySelector('[role="group"]')?.getAttribute("aria-label")).toBe("Question 2, answer 1");
    row(root, "p3", 0)?.querySelector<HTMLButtonElement>('[data-solo-mark="right"]')?.click();
    expect(actions).toEqual([{ type: "soloMark", questionId: "p3", right: true, item: 0 }]);
    expect(root.querySelector("[data-solo-hint]")?.textContent).toBe("Mark each typed answer: ✓ right or ✗ wrong.");
  });

  it("\"next\" refused: the bubble, and the focus on the ✓ of the first answer still to mark", () => {
    const state = goTo(typedIn(), "score r3");
    const { root, sync } = draw(scoreView, state);
    sync(move(state, { type: "next", wide: true }));
    expect(root.querySelector(".qp-solo-gate .qp-bubble")).not.toBeNull();
    expect(document.activeElement).toBe(row(root, "p2", 1)?.querySelector('[data-solo-mark="right"]'));
  });

  it("the round's sum follows the marks", () => {
    const state = goTo(typedIn(), "score r3");
    const { root, sync } = draw(scoreView, state);
    expect(root.querySelector("[data-solo-sum]")?.textContent).toBe("This round: 2 points");
    sync(moves(state, { type: "soloMark", questionId: "p2", right: true, item: 1 }, { type: "soloMark", questionId: "p3", right: true, item: 0 }));
    expect(root.querySelector("[data-solo-sum]")?.textContent).toBe("This round: 4 points");
  });
});

describe("the answer slide shows the person's answers (P6)", () => {
  it("\"Your answers: x · X\" under the accepted ones; \"No answer\" for none", () => {
    const left = move(typedIn(), { type: "next" });
    expect(draw(answerView, goTo(left, "answer p3")).root.querySelector("[data-solo-given]")?.textContent).toBe("Your answers: x · X");
    expect(draw(answerView, goTo(left, "answer p4")).root.querySelector(".qp-solo-given")?.textContent).toBe("No answer");
  });
});

// @vitest-environment jsdom
// Answering on the slide in a game played alone (SOLO-PLAN SO-03, views/solo-slide.ts): the options as buttons and
// the typed answer's field in the host's window, each change given at once and shown without drawing the slide
// anew; locked when the answer is final (time up, its screen left), keeping the focus; only shown in the other windows; a normal game's slide exactly as before; and
// Space, Enter and typing on these controls never a stage command (ui/commands.ts).
import { describe, expect, it } from "vitest";
import { createEnv } from "../src/env.ts";
import type { GameAction, GameState } from "../src/game/state.ts";
import { type Commands, listenKeys } from "../src/ui/commands.ts";
import { contextOf } from "../src/views/context.ts";
import { questionView, slideOf, slideView } from "../src/views/question.ts";
import { answer, digit, goTo, move, moves, number, pick, soloFile, soloGame, typed } from "./solo-quiz.ts";

/** The question screen of `questionId` drawn in a window; the moves its controls made. */
function draw(state: GameState, { canEdit = true, lang = "en" }: { canEdit?: boolean; lang?: string } = {}): { root: HTMLElement; actions: GameAction[]; sync: (next: GameState) => void } {
  const actions: GameAction[] = [];
  const file = soloFile(state.teams.length);
  const env = createEnv({ file: { ...file, quiz: { ...file.quiz, language: lang } }, dispatch: (action) => { actions.push(action); } });
  const drawn = questionView.stage(contextOf(env, state, { canEdit, clock: null }));
  document.body.replaceChildren(drawn.element);
  return { root: drawn.element, actions, sync: (next) => drawn.sync?.(next) };
}

const at = (questionId: string, teams = 1): GameState => goTo(soloGame(teams), `question ${questionId}`);
const buttons = (root: HTMLElement): HTMLButtonElement[] => [...root.querySelectorAll<HTMLButtonElement>("button.qp-solo-option")];
const field = (root: HTMLElement): HTMLInputElement => {
  const input = root.querySelector<HTMLInputElement>("input.qp-solo-field");
  if (!input) throw new Error("no field");
  return input;
};
const timeUp = (state: GameState): GameState => ({ ...state, timer: { ...state.timer, status: "done", leftMs: 0 } });
const given = (actions: readonly GameAction[]): unknown[] => actions.map((action) => (action.type === "soloAnswer" ? action.given : action.type));

describe("a game of two or more teams", () => {
  it.each(["q1", "q2", "q3", "q4", "q5", "d1"])("draws question %s exactly as the slide renderer does: painted options, the empty line, no control", (questionId) => {
    const state = at(questionId, 2);
    const env = createEnv({ file: soloFile(2), dispatch: () => undefined });
    const context = contextOf(env, state, { canEdit: true, clock: null });
    const drawn = questionView.stage(context);
    // The vault's drawing numbers its gradients' ids, one more for each drawing.
    const markup = (element: HTMLElement): string => new XMLSerializer().serializeToString(element).replace(/quiz-vault-\d+/g, "quiz-vault-n");
    expect(markup(drawn.element)).toBe(markup(slideView(context, slideOf(context, false, undefined)).element));
    expect(drawn.element.querySelector("button, input, [data-picked]")).toBeNull();
    expect(drawn.sync).toBeUndefined();
    expect(questionView.structure?.(state)).toBe("");
  });

  it("and the shootout's questions keep the painted slide in a solo game too", () => {
    const state = soloGame();
    const shootout = { ...state, screens: state.screens.map((screen) => (screen.questionId === "q1" ? { ...screen, shootout: true as const } : screen)) };
    expect(draw(goTo(shootout, "question q1")).root.querySelector("button, input")).toBeNull();
  });
});

describe("options played alone", () => {
  it("are buttons named by their letter and text, none pressed, in a view that is synced, not drawn again", () => {
    const { root } = draw(at("q1"));
    expect(buttons(root).map((button) => [button.textContent, button.getAttribute("aria-pressed"), button.dataset["soloOption"]])).toEqual([["A Mars", "false", "a"], ["B Europa", "false", "b"], ["C Venus", "false", "c"]]);
    expect(buttons(root).every((button) => button.parentElement?.classList.contains("quiz-slide-option") === true && button.type === "button")).toBe(true);
    expect(questionView.structure?.(at("q1"))).toBe("solo");
  });

  it("one right option: a tap picks it, a tap on another changes it, a tap on the picked one clears it", () => {
    const state = answer(soloGame(), "q1", pick("a"));
    const { root, actions, sync } = draw(state);
    expect(buttons(root).map((button) => button.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
    expect(root.querySelector("[data-picked]")?.textContent).toBe("A Mars");
    buttons(root)[1]?.click();
    buttons(root)[0]?.click();
    expect(given(actions)).toEqual([pick("b"), null]);
    sync(answer(soloGame(), "q1", pick("c")));
    expect(buttons(root).map((button) => button.getAttribute("aria-pressed"))).toEqual(["false", "false", "true"]);
    expect([...root.querySelectorAll("[data-picked]")]).toHaveLength(1);
  });

  it("several right options: each tap switches one on or off", () => {
    const { root, actions, sync } = draw(at("q2"));
    buttons(root)[0]?.click();
    sync(answer(soloGame(), "q2", pick("a")));
    buttons(root)[2]?.click();
    sync(answer(soloGame(), "q2", pick("a", "c")));
    buttons(root)[0]?.click();
    expect(given(actions)).toEqual([pick("a"), pick("a", "c"), pick("c")]);
    expect(buttons(root).map((button) => button.getAttribute("aria-pressed"))).toEqual(["true", "false", "true"]);
  });

  it("true / false: two buttons, True first; a tap picks, the same tap again clears", () => {
    const { root, actions, sync } = draw(at("q3"));
    expect(buttons(root).map((button) => [button.textContent, button.dataset["soloOption"]])).toEqual([["True", "true"], ["False", "false"]]);
    buttons(root)[1]?.click();
    sync(answer(soloGame(), "q3", { type: "trueFalse", value: false }));
    buttons(root)[1]?.click();
    expect(given(actions)).toEqual([{ type: "trueFalse", value: false }, null]);
  });

  it("locked when the time is up: aria-disabled, the pick still shown; the timer set back and started again leaves it locked", () => {
    const state = moves(goTo(soloGame(), "question q1"), { type: "timerStart" }, { type: "soloAnswer", questionId: "q1", given: pick("b") });
    const { root, actions, sync } = draw(state);
    expect(buttons(root).map((button) => button.getAttribute("aria-disabled"))).toEqual(["false", "false", "false"]);
    const late = move(state, { type: "tick", ms: 10_000 });
    sync(late);
    expect(buttons(root).map((button) => button.getAttribute("aria-disabled"))).toEqual(["true", "true", "true"]);
    expect(buttons(root)[1]?.getAttribute("aria-pressed")).toBe("true");
    sync(moves(late, { type: "timerReset" }, { type: "timerStart" }));
    expect(buttons(root).every((button) => button.getAttribute("aria-disabled") === "true" && !button.disabled)).toBe(true);
    buttons(root)[0]?.click();
    expect(actions).toEqual([]);
  });

  it("the focused option keeps the focus when it locks (a disabled button would drop it to the page)", () => {
    const state = move(goTo(soloGame(), "question q1"), { type: "timerStart" });
    const { root, sync } = draw(state);
    buttons(root)[2]?.focus();
    sync(move(state, { type: "tick", ms: 10_000 }));
    expect(document.activeElement).toBe(buttons(root)[2]);
  });

  it("Back to a question already left shows the answer given, locked", () => {
    const back = moves(answer(soloGame(), "q1", pick("c")), { type: "next" }, { type: "back" });
    const { root } = draw(back);
    expect(buttons(root).map((button) => [button.getAttribute("aria-pressed"), button.getAttribute("aria-disabled")])).toEqual([["false", "true"], ["false", "true"], ["true", "true"]]);
  });

  it("in the audience's window only show the pick: no button", () => {
    const { root } = draw(answer(soloGame(), "q2", pick("a", "c")), { canEdit: false });
    expect(root.querySelector("button")).toBeNull();
    expect([...root.querySelectorAll("[data-picked]")].map((item) => item.textContent)).toEqual(["AMars", "CVenus"]);
  });
});

describe("a typed answer played alone", () => {
  it("is a field in place of the empty line, named \"Your answer\" (Bulgarian: „Вашият отговор“), as long as an answer may be", () => {
    const { root } = draw(at("q4"));
    const input = field(root);
    expect(root.querySelector(".quiz-slide-line")).toBeNull();
    expect([input.getAttribute("aria-label"), input.maxLength, input.inputMode, input.dataset["soloField"]]).toEqual(["Your answer", 300, "text", "open"]);
    expect(field(draw(at("q5")).root).inputMode).toBe("decimal");
    expect(field(draw(at("q4"), { lang: "bg" }).root).getAttribute("aria-label")).toBe("Вашият отговор");
  });

  it("gives every change at once; syncing the game keeps the same focused field, its text and its caret", () => {
    const { root, actions, sync } = draw(at("q4"));
    const input = field(root);
    input.focus();
    let state = at("q4");
    for (const text of ["P", "Pa", "Par"]) {
      input.value = text;
      input.setSelectionRange(text.length, text.length);
      input.dispatchEvent(new InputEvent("input", { data: text.at(-1) ?? null }));
      state = answer(state, "q4", typed(text));
      sync(state);
    }
    expect(given(actions)).toEqual([typed("P"), typed("Pa"), typed("Par")]);
    expect(field(root)).toBe(input);
    expect(document.activeElement).toBe(input);
    expect([input.value, input.selectionStart]).toEqual(["Par", 3]);
  });

  it("shows the answer kept (a reload), and is locked with it when the time is up: read only, the focus and the text kept", () => {
    const state = answer(soloGame(), "q5", number("42"));
    expect(field(draw(state).root).value).toBe("42");
    const locked = field(draw(timeUp(state)).root);
    expect([locked.value, locked.readOnly, locked.disabled]).toEqual(["42", true, false]);
    const running = move(state, { type: "timerStart" });
    const { root, sync } = draw(running);
    const input = field(root);
    input.focus();
    sync(move(running, { type: "tick", ms: 10_000 }));
    expect([document.activeElement, input.readOnly, input.value]).toEqual([input, true, "42"]);
  });

  it("Enter lets the field go, so the next Space is \"next\"", () => {
    const input = field(draw(at("q4")).root);
    input.focus();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(document.activeElement).not.toBe(input);
  });

  it("the Safe's digit: one digit, the last one typed; a letter keeps the digit, a deletion clears it", () => {
    const { root, actions, sync } = draw(at("d1"));
    const input = field(root);
    expect([input.inputMode, input.placeholder, root.querySelector(".quiz-digit-box > .qp-solo-field")]).toEqual(["numeric", "?", input]);
    const type = (value: string, data: string | null): void => {
      input.value = value;
      input.dispatchEvent(new InputEvent("input", { data }));
    };
    type("7", "7");
    sync(answer(soloGame(), "d1", digit(7)));
    type("37", "3");
    sync(answer(soloGame(), "d1", digit(3)));
    type("3x", "x");
    expect(input.value).toBe("3");
    type("", null);
    expect(given(actions)).toEqual([digit(7), digit(3), digit(3), null]);
  });

  it("in the audience's window is the text given, no field", () => {
    const { root } = draw(answer(soloGame(), "q4", typed("Paris")), { canEdit: false });
    expect(root.querySelector("input")).toBeNull();
    expect(root.querySelector(".qp-solo-field")?.textContent).toBe("Paris");
    expect(draw(answer(soloGame(), "d1", digit(4)), { canEdit: false }).root.querySelector(".quiz-digit-value")?.textContent).toBe("4");
  });
});

describe("the player's keys on the slide's controls", () => {
  /** Listens for the keys; returns the moves they made. */
  function keys(): { moves: string[]; stop: () => void } {
    const moves: string[] = [];
    const none = (): void => undefined;
    const commands: Commands = { dispatch: (action) => { moves.push(action.type); }, openMenu: none, openScores: none, toggleFullscreen: none, toggleAudience: none, exit: null };
    const stop = new AbortController();
    listenKeys(commands, stop.signal);
    return { moves, stop: () => { stop.abort(); } };
  }
  const press = (target: Element, code: string, key = code): void => { target.dispatchEvent(new KeyboardEvent("keydown", { code, key, bubbles: true, cancelable: true })); };

  it("Space and Enter on an option, and any key typed in the field, are never a stage command; on the page Space is \"next\"", () => {
    const { moves, stop } = keys();
    const option = buttons(draw(at("q1")).root)[0];
    if (!option) throw new Error("no option");
    press(option, "Space", " ");
    press(option, "Enter");
    const input = field(draw(at("q4")).root);
    for (const code of ["Space", "KeyT", "KeyM", "KeyS", "ArrowRight", "Enter"]) press(input, code);
    expect(moves).toEqual([]);
    press(document.body, "Space", " ");
    expect(moves).toEqual(["next"]);
    stop();
  });
});

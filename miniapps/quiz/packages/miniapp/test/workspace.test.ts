// @vitest-environment jsdom
// The workspace of a computer (docs/quiz-creator/WORKSPACE.md §7), the parts that decide: what is selected and what follows
// a deleted selection (selection.ts), which children of a list are drawn anew (reconcile.ts), when a pane is (pane.ts),
// which control gets its focus back (focus-hook.ts) and which moves write no history entry (app/room.ts).
import { afterEach, describe, expect, it, vi } from "vitest";
import { type Quiz, defaultEnv, deleteQuestion } from "@simeonts/quizzard-quiz-core";
import type { Route } from "../src/app/routes.ts";
import { isDeskMove } from "../src/app/room.ts";
import type { App } from "../src/app/state.ts";
import { focusHook } from "../src/screens/workspace/focus-hook.ts";
import { createRefresh } from "../src/screens/workspace/pane.ts";
import { reconcile } from "../src/screens/workspace/reconcile.ts";
import { settleSelection } from "../src/screens/workspace/selection.ts";

/** A quiz of rounds "a" (questions a1, a2, a3) and "b" (none). */
function quizOf(id: string): Quiz {
  const defaults = { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" };
  const question = (name: string): object => ({ id: name, kind: "text", prompt: name, answer: { type: "open", text: name } });
  return {
    id, name: "Q", createdAt: "2026-12-27T10:00:00.000Z", updatedAt: "2026-12-27T10:00:00.000Z", language: "en", settings: { teams: 2 },
    rounds: [{ id: "a", kind: "standard", name: "A", defaults, questions: ["a1", "a2", "a3"].map(question) }, { id: "b", kind: "standard", name: "B", defaults, questions: [] }],
  } as unknown as Quiz;
}

/** An app that stands on a route and notes what its history entry was made. */
function appAt(route: Route): { readonly app: App; readonly entries: Route[] } {
  const entries: Route[] = [];
  const app = { route, env: defaultEnv, view: { lastRound: null, drafts: new Map() }, nav: { replace: (to: Route) => { entries.push(to); } } } as unknown as App;
  return { app, entries };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("what is selected", () => {
  it("opens a quiz at its first question, then where it was left in this visit", () => {
    const quiz = quizOf("opened");
    const { app, entries } = appAt({ screen: "quiz", quiz: quiz.id });
    expect(settleSelection(app, quiz)).toEqual({ screen: "editor", quiz: quiz.id, question: "a1" });
    expect(entries).toHaveLength(1);
    app.route = { screen: "editor", quiz: quiz.id, question: "a3" };
    settleSelection(app, quiz);
    expect(entries).toHaveLength(1); // the route named something that is there: nothing was written
    expect(settleSelection(appAt({ screen: "quiz", quiz: quiz.id }).app, quiz)).toMatchObject({ question: "a3" });
  });

  it("stays on the quiz itself while it has no round", () => {
    const quiz = { ...quizOf("empty"), rounds: [] };
    expect(settleSelection(appAt({ screen: "quiz", quiz: quiz.id }).app, quiz)).toEqual({ screen: "quiz", quiz: quiz.id });
  });

  it("after a delete selects the one that took the place, else the one before, else the round", () => {
    let quiz = quizOf("deleted");
    const { app } = appAt({ screen: "editor", quiz: quiz.id, question: "a2" });
    settleSelection(app, quiz);
    for (const [gone, next] of [["a2", { question: "a3" }], ["a3", { question: "a1" }], ["a1", { screen: "round", round: "a" }]] as const) {
      quiz = deleteQuestion(quiz, gone);
      expect(settleSelection(app, quiz)).toMatchObject(next);
    }
  });
});

describe("a move inside the workspace", () => {
  const editor: Route = { screen: "editor", quiz: "q", question: "a1" };
  it("takes the entry on show only on a wide window and only inside one quiz", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    expect(isDeskMove(editor, { screen: "round", quiz: "q", round: "a" })).toBe(true);
    expect(isDeskMove(editor, { screen: "round", quiz: "other", round: "a" })).toBe(false);
    expect(isDeskMove(editor, { screen: "library" })).toBe(false);
    expect(isDeskMove({ screen: "library" }, editor)).toBe(false);
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(isDeskMove(editor, { screen: "round", quiz: "q", round: "a" })).toBe(false);
  });
});

describe("the outline's rows", () => {
  const item = (key: string, text: string): Parameters<typeof reconcile>[1][number] => ({ key, signature: text, build: () => { const li = document.createElement("li"); li.innerHTML = `<button data-row-of="${key}">${text}</button>`; return li; } });

  it("draws anew only what says something else, follows the order, and keeps the focus in a row that changed", () => {
    const list = document.createElement("ol");
    document.body.append(list);
    reconcile(list, [item("1", "one"), item("2", "two"), item("3", "three")]);
    const [first, second, third] = [...list.children];
    second?.querySelector("button")?.focus();
    reconcile(list, [item("3", "three"), item("1", "one"), item("2", "TWO")]);
    expect([...list.children].map((child) => child.textContent)).toEqual(["three", "one", "TWO"]);
    expect(list.children[0]).toBe(third);
    expect(list.children[1]).toBe(first);
    expect(document.activeElement?.textContent).toBe("TWO");
    reconcile(list, [item("1", "one")]);
    expect([...list.children]).toEqual([first]);
  });
});

describe("a pane", () => {
  const paneOf = (): { readonly box: HTMLElement; readonly draws: () => number; change(): void; readonly refresh: ReturnType<typeof createRefresh> } => {
    const box = document.createElement("div");
    document.body.append(box);
    let [draws, shown] = [0, {}];
    const refresh = createRefresh({ boxes: [box], signal: new AbortController().signal, snapshot: () => [shown], draw: () => { draws += 1; box.innerHTML = '<textarea data-prompt=""></textarea>'; } });
    return { box, draws: () => draws, change() { shown = {}; }, refresh };
  };

  it("is drawn anew for a change from outside, not for its own edit", () => {
    const { draws, change, refresh } = paneOf();
    change();
    refresh.seen();
    refresh.update(false);
    expect(draws()).toBe(1);
    change();
    refresh.update(false);
    expect(draws()).toBe(2);
  });

  it("waits while the person is in its text field, and follows once they leave it", async () => {
    const { box, draws, change, refresh } = paneOf();
    const field = box.querySelector("textarea");
    field?.focus();
    change();
    refresh.update(false);
    expect(draws()).toBe(1);
    expect(document.activeElement).toBe(field);
    field?.blur();
    await vi.waitFor(() => { expect(draws()).toBe(2); });
  });
});

describe("the control with the focus", () => {
  it("is named by its own mark, a radio button by its value; one outside has no name", () => {
    document.body.innerHTML = '<div id="box"><input type="radio" name="kind" value="audio" id="a"><button data-fit-label="" data-more="" id="b"></button></div><button data-x="" id="c"></button>';
    const box = document.querySelector<HTMLElement>("#box") ?? document.body;
    const named = (id: string): string | null => { document.querySelector<HTMLElement>(id)?.focus(); return focusHook(box); };
    vi.stubGlobal("CSS", { escape: (text: string) => text });
    expect(named("#a")).toBe('input[name="kind"][value="audio"]');
    expect(named("#b")).toBe('[data-more=""]');
    expect(named("#c")).toBeNull();
  });
});

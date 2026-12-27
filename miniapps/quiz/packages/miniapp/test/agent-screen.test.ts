// @vitest-environment jsdom
// The screen while an assistant works (agent/screen.ts; agents PLAN AG-02): a change is drawn at once, unless that
// would take a field's cursor, an open window or a press from the person — then as soon as it no longer does.
import { afterEach, describe, expect, it, vi } from "vitest";
import { TYPING_MS, WAITING_CHECK_MS, createScreenKeeper, isTextField } from "../src/agent/screen.ts";
import type { Route } from "../src/app/routes.ts";
import type { App } from "../src/app/state.ts";
import { openFilePicker, whileHeld } from "../src/dom/update-hold.ts";

/** A creator's element with a screen that holds a name field and a button; `draw` puts a new screen in. */
function setUp(route: Route = { screen: "library" }) {
  const host = document.createElement("div");
  document.body.append(host);
  const controller = new AbortController();
  const draws: (string | undefined)[] = [];
  let clock = 0;
  const screen = (): HTMLElement => {
    const element = document.createElement("section");
    const name = document.createElement("textarea");
    name.setAttribute("data-name", "");
    const place = document.createElement("span");
    place.setAttribute("data-focus", "quiz:1");
    const button = document.createElement("button");
    button.setAttribute("data-open", "");
    place.append(button);
    element.append(name, place);
    return element;
  };
  host.append(screen());
  // because the keeper reads only these members
  const app = { host, context: { slots: { headerActions: document.createElement("div") } }, route, view: { workspace: null }, signal: controller.signal, draw: (focus?: string) => { draws.push(focus); host.replaceChildren(screen()); } } as unknown as App;
  const own = { element: null as HTMLDialogElement | null, closed: 0 };
  const keeper = createScreenKeeper(app, { signal: controller.signal, isOwn: (element) => element.hasAttribute("data-banner"), ownWindow: () => ({ element: own.element, close: () => { own.closed += 1; own.element?.removeAttribute("open"); } }), now: () => clock });
  const field = (): HTMLTextAreaElement => host.querySelector<HTMLTextAreaElement>("[data-name]") ?? document.createElement("textarea");
  return { app, host, keeper, draws, field, own, pass: (ms: number) => { clock += ms; }, end: () => { controller.abort(); host.remove(); } };
}

/** Lets the tasks the keeper queued run. */
const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 5); });
/** Lets the keeper ask once more whether a waiting drawing still must wait. */
const check = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, WAITING_CHECK_MS + 50); });

afterEach(() => { document.body.replaceChildren(); });

describe("a field a person writes in", () => {
  it("is a text area, a select, a text-like input or an editable element — not a tick box or a button", () => {
    const input = (type: string): HTMLInputElement => Object.assign(document.createElement("input"), { type });
    const editable = document.createElement("p");
    editable.contentEditable = "true";
    expect([document.createElement("textarea"), document.createElement("select"), document.createElement("input"), input("search"), input("number"), editable].map(isTextField)).toEqual([true, true, true, true, true, true]);
    expect([input("checkbox"), input("radio"), input("file"), document.createElement("button"), document.createElement("p")].map(isTextField)).toEqual([false, false, false, false, false]);
    expect(isTextField(null)).toBe(false);
  });
});

describe("drawing a tool's change", () => {
  it("draws at once when nobody is in a field, keeping a keyboard user's place by its name", () => {
    const { host, keeper, draws, end } = setUp();
    keeper.redraw();
    host.querySelector<HTMLElement>("[data-open]")?.focus();
    keeper.redraw();
    expect(draws).toEqual([undefined, `[data-focus="${CSS.escape("quiz:1")}"]`]);
    expect(keeper.isWaiting).toBe(false);
    end();
  });

  it("over the workspace asks at once although a field has the focus or a window is open: its panes wait by themselves", () => {
    const { app, host, keeper, draws, field, end } = setUp();
    app.view.workspace = { depth: 1, redraw: () => true, find: () => null };
    field().focus();
    host.append(Object.assign(document.createElement("dialog"), { open: true }));
    keeper.redraw();
    expect(draws).toEqual([undefined]);
    expect(keeper.isWaiting).toBe(false);
    end();
  });

  it("waits while the person is in a text field — the field, its text and the cursor stay — and draws when they leave it", async () => {
    const { keeper, draws, field, end } = setUp();
    const typed = field();
    typed.focus();
    typed.value = "Half a wor";
    let told = 0;
    keeper.onWaiting(() => { told += 1; });
    keeper.redraw();
    keeper.redraw();
    expect([draws.length, keeper.isWaiting, told]).toEqual([0, true, 1]);
    expect([document.activeElement === typed, typed.isConnected, typed.value]).toEqual([true, true, "Half a wor"]);
    typed.blur();
    await settle();
    expect([draws.length, keeper.isWaiting, told]).toEqual([1, false, 2]);
    end();
  });

  it("does not draw twice when somebody else drew the screen while it waited", async () => {
    const { app, keeper, draws, field, end } = setUp();
    field().focus();
    keeper.redraw();
    app.draw("[data-add-round]");
    await settle();
    expect([draws, keeper.isWaiting]).toEqual([["[data-add-round]"], false]);
    end();
  });

  it("waits while a window of the creator is open, and while a press is on its way", async () => {
    const { host, keeper, draws, end } = setUp();
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    host.append(dialog);
    keeper.redraw();
    expect([draws.length, keeper.isWaiting]).toEqual([0, true]);
    dialog.remove();
    host.dispatchEvent(new Event("close"));
    await settle();
    expect(draws).toHaveLength(1);
    window.dispatchEvent(new Event("pointerdown"));
    keeper.redraw();
    expect(draws).toHaveLength(1);
    window.dispatchEvent(new Event("pointerup"));
    await settle();
    expect(draws).toHaveLength(2);
    end();
  });

  it("waits while a file picker is open, and draws by itself once it is closed — nothing else tells it", async () => {
    const { host, keeper, draws, end } = setUp();
    const input = Object.assign(document.createElement("input"), { type: "file" });
    host.firstElementChild?.append(input);
    let held = 0;
    openFilePicker(input, () => { held += 1; return () => { held -= 1; }; });
    keeper.redraw();
    expect([draws.length, keeper.isWaiting, input.isConnected, held]).toEqual([0, true, true, 1]);
    await check();
    expect([draws.length, keeper.isWaiting]).toEqual([0, true]);
    // The person closes the picker without a file: no key, no press, no field is left.
    input.dispatchEvent(new Event("cancel"));
    expect(held).toBe(0);
    await check();
    expect([draws.length, keeper.isWaiting]).toEqual([1, false]);
    end();
  });

  it("waits while a file is being read, cut, stored or made: a running task, a part of the screen marked busy", async () => {
    const { host, keeper, draws, end } = setUp();
    let done: () => void = () => undefined;
    const task = whileHeld(() => () => undefined, () => new Promise<void>((resolve) => { done = resolve; }));
    keeper.redraw();
    expect([draws.length, keeper.isWaiting]).toEqual([0, true]);
    done();
    await task;
    await check();
    expect([draws.length, keeper.isWaiting]).toEqual([1, false]);
    const box = document.createElement("div");
    box.setAttribute("aria-busy", "true");
    host.firstElementChild?.append(box);
    keeper.redraw();
    expect([draws.length, keeper.isWaiting]).toEqual([1, true]);
    box.removeAttribute("aria-busy");
    await check();
    expect([draws.length, keeper.isWaiting]).toEqual([2, false]);
    end();
  });

  it("tells whether the person's cursor is in a text field of the creator", () => {
    const { host, keeper, field, end } = setUp();
    expect(keeper.isInField()).toBe(false);
    field().focus();
    expect(keeper.isInField()).toBe(true);
    host.querySelector<HTMLElement>("[data-open]")?.focus();
    expect(keeper.isInField()).toBe(false);
    end();
  });

  it("never draws over a game, and forgets a waiting drawing when a game starts", async () => {
    const playing = setUp({ screen: "play", quiz: "q" });
    playing.keeper.redraw();
    expect([playing.draws.length, playing.keeper.isWaiting, playing.keeper.isPlaying(), playing.keeper.canMove()]).toEqual([0, false, true, false]);
    playing.end();
    const { app, keeper, draws, field, end } = setUp();
    field().focus();
    keeper.redraw();
    app.route = { screen: "sample", quiz: "s" };
    field().blur();
    await settle();
    expect([draws.length, keeper.isWaiting]).toEqual([0, false]);
    end();
  });

  it("does nothing once the creator closed", () => {
    const { keeper, draws, end } = setUp();
    end();
    keeper.redraw();
    expect([draws.length, keeper.canMove()]).toEqual([0, false]);
  });
});

describe("showing another screen", () => {
  it("is refused while the person types and for a moment after the last key, then allowed", () => {
    const { keeper, field, pass, end } = setUp();
    expect(keeper.canMove()).toBe(true);
    const typed = field();
    typed.focus();
    typed.dispatchEvent(new Event("input", { bubbles: true }));
    expect(keeper.canMove()).toBe(false);
    pass(TYPING_MS - 1);
    expect(keeper.canMove()).toBe(false);
    pass(1);
    expect(keeper.canMove()).toBe(true);
    typed.dispatchEvent(new Event("compositionstart", { bubbles: true }));
    pass(TYPING_MS * 2);
    expect(keeper.canMove()).toBe(false);
    typed.dispatchEvent(new Event("compositionend", { bubbles: true }));
    expect(keeper.canMove()).toBe(true);
    end();
  });

  it("is refused while any other window is open; the assistant's own sheet is closed for it", () => {
    const { host, keeper, own, end } = setUp();
    const other = document.createElement("dialog");
    other.setAttribute("open", "");
    document.body.append(other);
    expect(keeper.canMove()).toBe(false);
    other.remove();
    own.element = document.createElement("dialog");
    own.element.setAttribute("open", "");
    host.append(own.element);
    expect([keeper.canMove(), own.closed]).toEqual([true, 1]);
    vi.restoreAllMocks();
    end();
  });
});

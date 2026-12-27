import { expect, test, type Locator, type Page } from "@playwright/test";
import { cutTexts, settled } from "./support/fit.ts";
import { sideways } from "./support/lines.ts";
import { axe, createNewQuiz, focused, kindQuestion, newQuizWindow, openQuiz, root, screen, stored } from "./support/quiz-ux.ts";
import { seenTips, showTips, tip } from "./support/tips.ts";
import { addQuestion, quizPage, roundCards, tool, useSteps } from "./support/quiz-desk.ts";

// The guided start of a quiz made by hand (DECISIONS 2026-12-13; forge design → guided-start). The "New quiz" window
// asks one question per step, the wizard's bubble being the step's heading: 1 "What is your quiz called?" (name +
// language, Create stores the quiz), 2 "What kind is the first round?" (the "Add round" list; a tap goes on). The first
// quiz made by hand on a device then opens its first question in the editor's simple form (step 3, "More settings"
// folded), whose Done hands over to the quiz's page; every later quiz opens its round. The e2e build has no step 3 (it
// is a tip: support/tips.ts) — the describe at the end turns it on.

const name = (page: Page): Locator => newQuizWindow(page).locator("[data-new-quiz-name]");
const language = (page: Page): Locator => newQuizWindow(page).locator("[data-new-quiz-language]");
const heading = (page: Page): Locator => newQuizWindow(page).getByRole("heading", { level: 2 });
const primary = (page: Page): Locator => newQuizWindow(page).locator("[data-new-quiz-create]");
const kinds = (page: Page): Locator => newQuizWindow(page).locator("[data-new-quiz-step=kind] .quiz-sheet-item");
const toolDepth = (page: Page): Promise<number> => page.evaluate(() => (history.state as { quizzardSub?: number } | null)?.quizzardSub ?? 0);
/** A round as [kind, name, questions]. */
type RoundShape = readonly [string | undefined, string, number];
/** A quiz as [name, language, rounds]. */
type QuizShape = readonly [string, string | undefined, readonly RoundShape[]];
/** The stored quizzes as [name, language, [[round kind, round name, questions]]], sorted by name. */
const shapes = async (page: Page): Promise<QuizShape[]> =>
  (await stored(page)).map((one): QuizShape => [one.quiz.name, one.quiz.language, one.quiz.rounds.map((round): RoundShape => [round.kind, round.name, round.questions.length])]).sort((a, b) => a[0].localeCompare(b[0]));

/** "New quiz", then Create with what step 1 offers: step 2 on show, its question focused. */
async function toKinds(page: Page): Promise<void> {
  await root(page).locator("[data-new-quiz]").first().click();
  await expect(name(page)).toBeFocused();
  await primary(page).click();
  await expect(kindQuestion(page)).toBeFocused();
}

test("step 1: the wizard asks the name — the default selected, the app's language, Enter labelled “next”; axe light and dark", async ({ page }) => {
  await page.goto("./#/quiz");
  await root(page).locator("[data-new-quiz]").click();
  await expect(heading(page)).toHaveText("What is your quiz called?");
  await expect(newQuizWindow(page).locator("[data-guide-heading] img")).toHaveAttribute("alt", "");
  await expect(newQuizWindow(page).getByRole("group", { name: "What is your quiz called?" })).toBeVisible();
  await expect(newQuizWindow(page).getByLabel("Quiz name")).toHaveValue("New quiz");
  await expect(name(page)).toBeFocused();
  expect(await name(page).evaluate((field: HTMLInputElement) => [field.selectionStart, field.selectionEnd])).toEqual([0, "New quiz".length]);
  await expect(name(page)).toHaveAttribute("enterkeyhint", "next");
  await expect(name(page)).toHaveAttribute("maxlength", "80");
  await expect(newQuizWindow(page).getByLabel("Quiz language")).toHaveValue("en");
  expect(await language(page).locator("option").evaluateAll((options) => options.map((option) => [option.getAttribute("value"), option.textContent, option.getAttribute("lang")]))).toEqual([["bg", "Български", "bg"], ["en", "English", "en"], ["de", "Deutsch", "de"]]);
  // One main button; Cancel is the weak one; no tip floats over the fields.
  await expect(newQuizWindow(page).locator(".button--primary")).toHaveCount(1);
  await expect(newQuizWindow(page).getByRole("button", { name: "Cancel" })).not.toHaveClass(/button--primary/);
  await expect(newQuizWindow(page).locator("[data-tip]")).toHaveCount(0);
  await axe(page, "new quiz, step 1, light");
  await page.emulateMedia({ colorScheme: "dark" });
  await axe(page, "new quiz, step 1, dark");
});

test("Create stores the quiz at once with its Round 1; step 2 asks the kind (focus on the question, ↓ to the kinds), Standard first and marked; a tap on Standard opens Round 1", { tag: "@key" }, async ({ page }) => {
  await page.goto("./#/quiz");
  await root(page).locator("[data-new-quiz]").click();
  await expect(name(page)).toBeFocused();
  await page.keyboard.type("  Friday quiz  ");
  await language(page).selectOption("de");
  await primary(page).click();
  await expect(heading(page)).toHaveText("What kind is the first round?");
  await expect(newQuizWindow(page).getByRole("group", { name: "What kind is the first round?" })).toContainText("Standard suits most quizzes. You can add the other kinds later.");
  // Made and stored by Create with its "Round 1": a reload or a killed app from here on leaves no quiz without a round.
  await expect.poll(() => shapes(page)).toEqual([["Friday quiz", "de", [["standard", "Round 1", 0]]]]);
  expect(await kinds(page).evaluateAll((items) => items.map((item) => item.querySelector(".quiz-sheet-words > span")?.textContent))).toEqual(["Standard", "Golden pyramid", "Safe", "Make the quizmaster laugh", "Free game"]);
  // The focus on the step's question: a key still held from step 1 chooses nothing unseen; ↓ and ↑ walk the kinds.
  await expect(kindQuestion(page)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(kinds(page).first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(kinds(page).nth(1)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(kinds(page).first()).toBeFocused();
  await expect(kinds(page).first()).toHaveAttribute("data-usual", "");
  await expect(kinds(page).nth(1)).not.toHaveAttribute("data-usual", "");
  await axe(page, "new quiz, step 2, light");
  await page.emulateMedia({ colorScheme: "dark" });
  await axe(page, "new quiz, step 2, dark");
  await kinds(page).first().click();
  await expect(newQuizWindow(page)).toHaveCount(0);
  await expect(screen(page, "round")).toBeVisible();
  await expect(addQuestion(page)).toBeFocused();
  await expect(root(page).locator("[data-guide-heading]")).toHaveCount(0); // the e2e build: no guided question
  await expect.poll(() => shapes(page)).toEqual([["Friday quiz", "de", [["standard", "Round 1", 0]]]]);
});

test("Back at step 2 — its button and the browser's — keeps the name and the language, and makes no second quiz", async ({ page }) => {
  await page.goto("./#/quiz");
  await root(page).locator("[data-new-quiz]").click();
  await name(page).fill("Pub night");
  await language(page).selectOption("bg");
  await primary(page).click();
  await expect(kindQuestion(page)).toBeFocused();
  expect(await toolDepth(page)).toBe(2);
  for (const back of [() => newQuizWindow(page).getByRole("button", { name: "Back" }).click(), () => page.goBack()]) {
    await back();
    await expect(heading(page)).toHaveText("What is your quiz called?");
    await expect(name(page)).toBeFocused();
    await expect(name(page)).toHaveValue("Pub night");
    await expect(language(page)).toHaveValue("bg");
    // The quiz exists: the main button goes on ("Next") and there is nothing to cancel.
    await expect(primary(page)).toHaveText("Next");
    await expect(newQuizWindow(page).getByRole("button", { name: "Cancel" })).toHaveCount(0);
    expect(await toolDepth(page)).toBe(1);
    await primary(page).click();
    await expect(kindQuestion(page)).toBeFocused();
  }
  // A second round trip shows what the first one changed, and Next keeps it (code review 2026-12-13, #1).
  for (const typed of ["Pub night 2", "Pub night 3"]) {
    await newQuizWindow(page).getByRole("button", { name: "Back" }).click();
    await expect(name(page)).toHaveValue(typed === "Pub night 2" ? "Pub night" : "Pub night 2");
    await name(page).fill(typed);
    await name(page).press("Enter");
    await expect(kindQuestion(page)).toBeFocused();
    await expect.poll(() => shapes(page)).toEqual([[typed, "bg", [["standard", "Round 1", 0]]]]);
  }
  await newQuizWindow(page).getByRole("button", { name: "Back" }).click();
  await expect(name(page)).toHaveValue("Pub night 3");
  await primary(page).click();
  await expect(kindQuestion(page)).toBeFocused();
  await expect.poll(() => shapes(page)).toEqual([["Pub night 3", "bg", [["standard", "Round 1", 0]]]]);
});

test("Forward from step 1 to step 2 keeps an edited name and language, as Next does", async ({ page }) => {
  await page.goto("./#/quiz");
  await toKinds(page);
  await page.goBack();
  await expect(name(page)).toBeFocused();
  await name(page).fill("Forward night");
  await language(page).selectOption("de");
  await page.goForward();
  await expect(kindQuestion(page)).toBeFocused();
  await expect.poll(() => shapes(page)).toEqual([["Forward night", "de", [["standard", "Round 1", 0]]]]);
  await newQuizWindow(page).getByRole("button", { name: "Close" }).click();
  await expect(tool(page).locator("[data-quiz-name]")).toHaveValue("Forward night");
});

test("closed at step 2 — ✕, Escape, a tap outside — the quiz keeps a standard Round 1 and its page opens; Back is the library", async ({ page }) => {
  await page.goto("./#/quiz");
  const ways: readonly (() => Promise<void>)[] = [
    () => newQuizWindow(page).getByRole("button", { name: "Close" }).click(),
    () => page.keyboard.press("Escape"),
    () => page.mouse.click(3, 3),
  ];
  for (const [index, close] of ways.entries()) {
    await toKinds(page);
    await close();
    await expect(newQuizWindow(page)).toHaveCount(0);
    await expect(quizPage(page)).toBeVisible();
    await expect(roundCards(page)).toContainText("Round 1");
    await expect.poll(async () => (await stored(page)).length).toBe(index + 1);
    expect(await toolDepth(page)).toBe(1);
    await page.goBack();
    await expect(screen(page, "library")).toBeVisible();
  }
  expect(await shapes(page)).toEqual([["New quiz", "en", [["standard", "Round 1", 0]]], ["New quiz 2", "en", [["standard", "Round 1", 0]]], ["New quiz 3", "en", [["standard", "Round 1", 0]]]]);
});

test("closed at step 1 after Back: the quiz keeps what was typed and its Round 1 — by ✕ and by the browser's Back", async ({ page }) => {
  await page.goto("./#/quiz");
  for (const [typed, close] of [["Kept by close", () => newQuizWindow(page).getByRole("button", { name: "Close" }).click()], ["Kept by Back", () => page.goBack()]] as const) {
    await toKinds(page);
    await newQuizWindow(page).getByRole("button", { name: "Back" }).click();
    await name(page).fill(typed);
    await close();
    await expect(quizPage(page)).toBeVisible();
    await expect(tool(page).locator("[data-quiz-name]")).toHaveValue(typed);
    expect(await toolDepth(page)).toBe(1);
    await page.goBack();
    await expect(screen(page, "library")).toBeVisible();
  }
  expect(await shapes(page)).toEqual([["Kept by Back", "en", [["standard", "Round 1", 0]]], ["Kept by close", "en", [["standard", "Round 1", 0]]]]);
});

test("closed before Create, nothing is made — Cancel, ✕, Escape, Back — and the focus is back on “New quiz”", async ({ page }) => {
  await page.goto("./#/quiz");
  const newQuiz = root(page).locator("[data-new-quiz]");
  for (const close of [() => newQuizWindow(page).getByRole("button", { name: "Cancel" }).click(), () => newQuizWindow(page).getByRole("button", { name: "Close" }).click(), () => page.keyboard.press("Escape"), () => page.goBack()]) {
    await newQuiz.click();
    await expect(name(page)).toBeFocused();
    await close();
    await expect(newQuizWindow(page)).toHaveCount(0);
    await expect(newQuiz).toBeFocused();
    await expect.poll(() => toolDepth(page)).toBe(0);
  }
  expect(await stored(page)).toEqual([]);
});

test("a special kind first: its round opens ready to fill, no question editor", async ({ page }) => {
  await page.goto("./#/quiz");
  await createNewQuiz(page, "Pyramid night", "pyramid");
  await expect(root(page).locator('[data-round-kind="pyramid"]:visible').first()).toBeVisible();
  await expect.poll(() => shapes(page)).toEqual([["Pyramid night", "en", [["pyramid", "Golden pyramid", 4]]]]);
});

test("Bulgarian: the wizard asks in Bulgarian and the quiz is stored in it", async ({ page }) => {
  await page.goto("./?lang=bg#/quiz");
  await root(page).getByRole("button", { name: "Нов куиз" }).click();
  await expect(heading(page)).toHaveText("Как се казва вашият куиз?");
  await expect(newQuizWindow(page).getByLabel("Език на куиза")).toHaveValue("bg");
  await newQuizWindow(page).getByRole("button", { name: "Създай" }).click();
  await expect(heading(page)).toHaveText("Какъв да е първият рунд?");
  await expect(kinds(page).first()).toContainText("Обикновен");
  await kinds(page).first().click();
  await expect(addQuestion(page)).toBeFocused();
  await expect(addQuestion(page)).toHaveAccessibleName("Добави въпрос");
  await expect.poll(() => shapes(page)).toEqual([["Нов куиз", "bg", [["standard", "Рунд 1", 0]]]]);
});

test("Back from the new quiz's round walks up to the library, then leaves the tool", async ({ page }) => {
  await page.goto("./#/quiz");
  await createNewQuiz(page, "Pub night");
  // A phone: round → quiz → library; a wide screen shows the round beside the quiz, one entry.
  if ((page.viewportSize()?.width ?? 0) < 700) {
    await page.goBack();
    await expect(quizPage(page)).toBeVisible();
  }
  await page.goBack();
  await expect(screen(page, "library")).toBeVisible();
  await expect(root(page).locator(".quiz-card")).toContainText("Pub night");
  await page.goBack();
  await expect(page.locator("[data-view=home]")).toBeVisible();
});

test("closed and opened again at once, the new window stays open (the step back over the old one's entry lands first)", async ({ page }) => {
  await page.goto("./#/quiz");
  const newQuiz = root(page).locator("[data-new-quiz]");
  await newQuiz.click();
  await expect(name(page)).toBeFocused();
  await countTraversals(page);
  await page.keyboard.press("Escape");
  await newQuiz.click(); // no wait between
  await expect(name(page)).toBeFocused();
  // The step back over the old window's entry has landed, and the tool has handled it (its handler runs a task later).
  await expect.poll(() => traversals(page)).toBe(1);
  await page.evaluate(() => new Promise((resolve) => { setTimeout(resolve, 0); }));
  await expect(newQuizWindow(page)).toBeVisible();
  expect(await toolDepth(page)).toBe(1);
  await page.goBack();
  await expect(newQuizWindow(page)).toHaveCount(0);
  await expect.poll(() => toolDepth(page)).toBe(0);
});

// The code review of 2026-12-13 (#2, #3, #4, #6, #9, #12): races with storage and a language file, the window's own
// padding, a quiz stored but not opened, and a reload with the window open.

test("closed while Create is written — Escape, ✕, a tap outside, Back — the quiz's page opens once it is stored", async ({ page }) => {
  await page.goto("./#/quiz");
  const ways: readonly (() => Promise<void>)[] = [
    () => page.keyboard.press("Escape"),
    () => newQuizWindow(page).getByRole("button", { name: "Close" }).click(),
    () => page.mouse.click(3, 3),
    async () => { await page.goBack(); },
  ];
  for (const [index, close] of ways.entries()) {
    await root(page).locator("[data-new-quiz]").first().click();
    await expect(name(page)).toBeFocused();
    const release = await holdWrites(page);
    await primary(page).click();
    // Off while the write is on its way, and the focus stays on it (a disabled button would drop it to the page).
    await expect(primary(page)).toHaveAttribute("aria-disabled", "true");
    await expect(primary(page)).toBeFocused();
    await close();
    await expect(newQuizWindow(page)).toHaveCount(0);
    await release();
    await expect(quizPage(page)).toBeVisible();
    await expect(roundCards(page)).toContainText("Round 1");
    await expect.poll(async () => (await stored(page)).length).toBe(index + 1);
    expect(await toolDepth(page)).toBe(1);
    await page.goBack();
    await expect(screen(page, "library")).toBeVisible();
  }
  expect((await shapes(page)).map((shape) => shape[2])).toEqual(ways.map(() => [["standard", "Round 1", 0]]));
});

test("step 2 waits for the quiz's words; closed or Back while they load, the quiz keeps its one round and its page opens", async ({ page }) => {
  let arrive = (): void => undefined;
  const held = new Promise<void>((resolve) => { arrive = resolve; });
  await page.route(/\/assets\/miniapp-quiz-bg-[\w-]+\.js$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("./#/quiz");
  for (const [index, leave] of [() => page.keyboard.press("Escape"), () => page.goBack()].entries()) {
    await root(page).locator("[data-new-quiz]").first().click();
    await language(page).selectOption("bg");
    await primary(page).click();
    await expect.poll(async () => (await stored(page)).length).toBe(index + 1);
    // Stored, but step 2 is not shown before the Bulgarian words are there: a choice never waits on them.
    await expect(heading(page)).toHaveText("What is your quiz called?");
    await leave();
    await expect(quizPage(page)).toBeVisible();
    await page.goBack();
    await expect(screen(page, "library")).toBeVisible();
  }
  const loaded = page.waitForResponse(/\/assets\/miniapp-quiz-bg-[\w-]+\.js$/);
  arrive();
  await loaded;
  await page.evaluate(() => new Promise((resolve) => { setTimeout(resolve, 100); })); // the stale steps run: nothing may follow
  await expect(screen(page, "library")).toBeVisible();
  await expect(newQuizWindow(page)).toHaveCount(0);
  expect(await toolDepth(page)).toBe(0);
  // With the words there, a special kind takes the place of Round 1 at once: one round, named in the quiz's language.
  await root(page).locator("[data-new-quiz]").first().click();
  await name(page).fill("Pyramid night");
  await language(page).selectOption("bg");
  await primary(page).click();
  await expect(kindQuestion(page)).toBeFocused();
  await newQuizWindow(page).locator("[data-pick-pyramid]").click();
  await expect(newQuizWindow(page)).toHaveCount(0);
  await expect.poll(async () => (await shapes(page)).filter((shape) => shape[0] === "Pyramid night")).toEqual([["Pyramid night", "bg", [["pyramid", "Златна пирамида", 4]]]]);
  expect((await shapes(page)).filter((shape) => shape[0] !== "Pyramid night").map((shape) => shape[2])).toEqual([[["standard", "Round 1", 0]], [["standard", "Round 1", 0]]]);
});

test("a tap on the window's own padding — just below Create — keeps it open with what was typed; outside closes it", async ({ page }) => {
  await page.goto("./#/quiz");
  await root(page).locator("[data-new-quiz]").click();
  await name(page).fill("Kept name");
  await settled(page); // the sheet has slid in: its box stays where it is measured
  // Halfway between Create and the window's lower edge: the window's own padding — inside its box, on none of its parts.
  const point = await newQuizWindow(page).evaluate((dialog) => {
    const box = dialog.getBoundingClientRect();
    const create = dialog.querySelector("[data-new-quiz-create]")?.getBoundingClientRect();
    const at = { x: (create?.left ?? 0) + (create?.width ?? 0) / 2, y: ((create?.bottom ?? 0) + box.bottom) / 2 };
    return { ...at, isPadding: at.y > (create?.bottom ?? Infinity) && at.y < box.bottom && document.elementFromPoint(at.x, at.y) === dialog };
  });
  expect(point.isPadding).toBe(true);
  await page.mouse.click(point.x, point.y);
  await expect(newQuizWindow(page)).toBeVisible();
  await expect(name(page)).toHaveValue("Kept name");
  await page.mouse.click(3, 3);
  await expect(newQuizWindow(page)).toHaveCount(0);
  expect(await stored(page)).toEqual([]);
});

test("stored but not opened: the window says so and stays; the next press opens it — never a second quiz", async ({ page }) => {
  await page.goto("./#/quiz");
  await root(page).locator("[data-new-quiz]").click();
  await expect(name(page)).toBeFocused();
  await failReads(page, true);
  await primary(page).click();
  await expect(newQuizWindow(page).getByText("Your quiz is saved, but it could not be opened. Try again.")).toBeVisible();
  await expect(heading(page)).toHaveText("What is your quiz called?");
  await expect(primary(page)).toBeFocused();
  await expect.poll(() => shapes(page)).toEqual([["New quiz", "en", [["standard", "Round 1", 0]]]]);
  await failReads(page, false);
  await primary(page).click();
  await expect(kindQuestion(page)).toBeFocused();
  await kinds(page).first().click();
  await expect(screen(page, "round")).toBeVisible();
  expect(await shapes(page)).toEqual([["New quiz", "en", [["standard", "Round 1", 0]]]]);
});

test("reloaded at step 1 or 2, the library shows and one Back leaves the tool: the window's entries are stepped over", async ({ page }) => {
  for (const isAtKinds of [false, true]) {
    await page.goto("./#/quiz");
    await root(page).locator("[data-new-quiz]").first().click();
    await expect(name(page)).toBeFocused();
    if (isAtKinds) {
      await primary(page).click();
      await expect(kindQuestion(page)).toBeFocused();
    }
    await page.reload();
    await expect(screen(page, "library")).toBeVisible();
    await expect.poll(() => toolDepth(page)).toBe(0);
    await expect(newQuizWindow(page)).toHaveCount(0);
    await page.goBack();
    await expect(page.locator("[data-view=home]")).toBeVisible();
  }
  // The quiz Create stored before the reload keeps its Round 1.
  expect(await shapes(page)).toEqual([["New quiz", "en", [["standard", "Round 1", 0]]]]);
});

/**
 * Holds back the end of the page's IndexedDB writes (a slow disk): the data is written, the app does not know it yet.
 * @returns the release
 */
async function holdWrites(page: Page): Promise<() => Promise<void>> {
  await page.evaluate(() => {
    let open = (): void => undefined;
    Object.assign(window, { quizWriteGate: new Promise<void>((resolve) => { open = resolve; }), quizReleaseWrites: () => { open(); } });
    if (Reflect.has(window, "quizWritesHeld")) return;
    Object.assign(window, { quizWritesHeld: true });
    const listen = Object.getOwnPropertyDescriptor(EventTarget.prototype, "addEventListener")?.value as (this: EventTarget, type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) => void;
    Object.defineProperty(IDBTransaction.prototype, "addEventListener", {
      configurable: true,
      value: function held(this: IDBTransaction, type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void {
        if (type !== "complete" || this.mode !== "readwrite" || typeof listener !== "function") {
          listen.call(this, type, listener, options);
          return;
        }
        const gate = Reflect.get(window, "quizWriteGate") as Promise<void>; // because this page's helper put it there
        listen.call(this, type, (event: Event) => { void gate.then(() => { listener.call(this, event); }); }, options);
      },
    });
  });
  return async () => {
    await page.evaluate(() => { (Reflect.get(window, "quizReleaseWrites") as () => void)(); }); // because holdWrites put it there
  };
}

/** Makes the page's IndexedDB reads of one record fail (a quiz stored but not readable back) while `isOn`. */
async function failReads(page: Page, isOn: boolean): Promise<void> {
  await page.evaluate((on) => {
    if (!Reflect.has(window, "quizFailReads")) {
      const get = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, "get")?.value as (this: IDBObjectStore, query: IDBValidKey | IDBKeyRange) => IDBRequest;
      Object.defineProperty(IDBObjectStore.prototype, "get", {
        configurable: true,
        value: function failing(this: IDBObjectStore, query: IDBValidKey | IDBKeyRange): IDBRequest {
          if (Reflect.get(window, "quizFailReads") === true) throw new DOMException("The read failed", "UnknownError");
          return get.call(this, query);
        },
      });
    }
    Object.assign(window, { quizFailReads: on });
  }, isOn);
}

/** Starts counting the page's moves through its history (`popstate`). */
async function countTraversals(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.assign(window, { quizTraversals: 0 });
    addEventListener("popstate", () => { Object.assign(window, { quizTraversals: Number(Reflect.get(window, "quizTraversals")) + 1 }); });
  });
}

/** How many moves through the history {@link countTraversals} has seen. */
const traversals = (page: Page): Promise<number> => page.evaluate(() => Number(Reflect.get(window, "quizTraversals")));

/** The box lies inside the screen's visible height (the keyboard emulated by a shorter viewport). */
async function isOnScreen(target: Locator, height: number): Promise<boolean> {
  const box = await target.boundingBox();
  return box !== null && box.y >= 0 && box.y + box.height <= height;
}

for (const size of [{ width: 320, height: 568, keys: 280 }, { width: 360, height: 780, keys: 330 }] as const) {
  test.describe(`on a ${String(size.width)}×${String(size.height)} phone`, () => {
    test.use({ viewport: { width: size.width, height: size.height }, hasTouch: true });

    test("nothing cut, no sideways scroll; with the keyboard up the name and Create are on screen; every kind is reachable", async ({ page }) => {
      await page.goto("./#/quiz");
      await root(page).locator("[data-new-quiz]").click();
      await expect(name(page)).toBeFocused();
      await settled(page);
      expect(await cutTexts(page)).toEqual([]);
      expect(await sideways(page)).toBe(0);
      // The keyboard: the page shrinks with it (interactive-widget=resizes-content), as on Android.
      const open = size.height - size.keys;
      await page.setViewportSize({ width: size.width, height: open });
      await settled(page);
      for (const target of [name(page), primary(page)]) expect(await isOnScreen(target, open)).toBe(true);
      expect(await sideways(page)).toBe(0);
      await page.setViewportSize({ width: size.width, height: size.height });
      await primary(page).click();
      await expect(kindQuestion(page)).toBeFocused();
      await settled(page);
      expect(await cutTexts(page)).toEqual([]);
      for (const index of [0, 4]) {
        await kinds(page).nth(index).scrollIntoViewIfNeeded();
        expect(await isOnScreen(kinds(page).nth(index), size.height)).toBe(true);
      }
      expect(await isOnScreen(newQuizWindow(page).getByRole("button", { name: "Back" }), size.height)).toBe(true);
    });
  });
}

test.describe("the guided start of the first quiz made by hand (step 3)", () => {
  // The simple form is the phone's steps'; the guided start in the workspace: quiz-desk-guide.spec.ts.
  test.beforeEach(async ({ context, page }) => {
    await useSteps(page);
    await showTips(context);
  });

  const editor = (page: Page): Locator => screen(page, "editor");
  const more = (page: Page): Locator => editor(page).locator("[data-more-settings]");

  test("its first question in the simple form: the wizard's heading, the core fields, the rest under “More settings”; Done hands over once", async ({ page }) => {
    await page.goto("./#/quiz");
    await createGuided(page);
    await expect(editor(page).locator("[data-guide-heading]")).toHaveText("Type a question and its answer — enough to play!");
    await expect(editor(page).getByRole("heading", { level: 2 })).toHaveText("Type a question and its answer — enough to play!");
    await expect(editor(page).getByLabel("Question", { exact: true })).toBeFocused();
    await expect(editor(page).locator('input[name="quiz-kind"][value="text"]')).toBeChecked();
    await expect(editor(page).locator('input[name="quiz-answer-type"][value="open"]')).toBeChecked();
    await expect(editor(page).locator("[data-open-answer]")).toBeVisible();
    // Folded: time and points, the explanation, the host's note, the question's copy and delete.
    await expect(more(page)).not.toHaveAttribute("open", "");
    for (const part of ["[data-timing]", "[data-explanation]", "[data-host-note]", "[data-editor-duplicate]", "[data-editor-delete]"]) {
      await expect(more(page).locator(part).first(), part).toBeHidden();
    }
    // One way on: Done; no "Add another"; "Skip for now" quiet beside the title.
    await expect(editor(page).locator("[data-add-another]")).toHaveCount(0);
    await expect(editor(page).locator("[data-done]")).toBeVisible();
    await expect(editor(page).locator("[data-guide-skip]")).toHaveText("Skip for now");
    await expect(editor(page).locator("[data-tip]")).toHaveCount(0);
    await axe(page, "guided question, light");
    await page.emulateMedia({ colorScheme: "dark" });
    await axe(page, "guided question, dark");
    await page.emulateMedia({ colorScheme: "light" });
    await more(page).locator("> summary").click();
    for (const part of ["[data-timing]", "[data-explanation]", "[data-host-note]", "[data-editor-duplicate]", "[data-editor-delete]"]) {
      await expect(more(page).locator(part).first(), part).toBeVisible();
    }
    // A change of the answer type redraws the form: it stays simple, "More settings" stays open.
    await editor(page).locator('input[name="quiz-answer-type"][value="number"]').check({ force: true });
    await expect(more(page)).toHaveAttribute("open", "");
    await editor(page).locator('input[name="quiz-answer-type"][value="open"]').check({ force: true });
    await editor(page).getByLabel("Question", { exact: true }).fill("Which river flows through Paris?");
    await editor(page).locator("[data-open-answer]").fill("The Seine");
    await editor(page).locator("[data-done]").click();
    await expect(quizPage(page)).toBeVisible();
    await expect(tool(page).locator("[data-play-quiz]")).toBeEnabled();
    // The words follow what the page shows: the round open beside the rounds (two panes) or the rounds alone (a phone).
    const roundPane = root(page).locator('[data-screen="quiz"] .quiz-pane--round');
    const isTwoPane = await roundPane.isVisible();
    expect(isTwoPane).toBe(test.info().project.name === "chromium");
    await expect(tip(page, "ready")).toHaveText(isTwoPane ? "Ready to play. Add more questions with “Add question”." : "Open Round 1 to add more questions.");
    if (isTwoPane) await expect(roundPane.locator("[data-add-question]")).toBeVisible();
    await expect(root(page).locator("[data-tip]")).toHaveCount(1); // the hand-over alone: TV and Export wait
    await tip(page, "ready").getByRole("button", { name: "Close the tip" }).click();
    await expect(tip(page, "ready")).toHaveCount(0);
    // The focus goes to what the hint was about: "Add question" beside it, else the round's card.
    await expect(isTwoPane ? roundPane.locator("[data-add-question]") : root(page).locator('[data-focus^="round:"]').first()).toBeFocused();
    expect(await seenTips(page)).toEqual(expect.arrayContaining(["start", "ready"]));
    await page.goBack();
    await expect(screen(page, "library")).toBeVisible();
    // The next quiz: no step 3 — its round opens, and every question opens the full editor.
    await createNewQuiz(page);
    await addQuestion(page).click();
    await expect(editor(page).locator("[data-guide-heading]")).toHaveCount(0);
    await expect(editor(page).locator("[data-add-another]")).toBeVisible();
  });

  test("Skip for now: the quiz's page with its round empty, the play hint leading to it; the guide is over", async ({ page }) => {
    await page.goto("./#/quiz");
    await createGuided(page);
    await editor(page).locator("[data-guide-skip]").click();
    await expect(quizPage(page)).toBeVisible();
    await expect(tip(page, "ready")).toHaveCount(0);
    await expect.poll(() => shapes(page)).toEqual([["New quiz", "en", [["standard", "Round 1", 0]]]]);
    await tool(page).locator("[data-play-hint]").click();
    await expect(addQuestion(page)).toBeFocused();
    await page.goto("./#/quiz");
    await createNewQuiz(page);
    await expect(editor(page)).toHaveCount(0);
  });

  test("the browser's Back from step 3 is the quiz's page, and once more the library; a later visit is the full editor", async ({ page }) => {
    await page.goto("./#/quiz");
    await createGuided(page);
    await editor(page).getByLabel("Question", { exact: true }).fill("Half a question");
    await page.goBack();
    await expect(quizPage(page)).toBeVisible();
    await page.goForward();
    await expect(editor(page)).toBeVisible();
    await expect(editor(page).getByLabel("Question", { exact: true })).toHaveValue("Half a question");
    await expect(editor(page).locator("[data-guide-heading]")).toHaveCount(0);
    await page.goBack();
    await page.goBack();
    await expect(screen(page, "library")).toBeVisible();
  });

  test("a special kind first: no step 3, its round opens — and the guide is over", async ({ page }) => {
    await page.goto("./#/quiz");
    await createNewQuiz(page, "Safe night", "safe");
    await expect(editor(page)).toHaveCount(0);
    expect(await seenTips(page)).toEqual(expect.arrayContaining(["start"]));
    await page.goto("./#/quiz");
    await createNewQuiz(page);
    await expect(editor(page)).toHaveCount(0);
  });

  test("a quiz not made with “New quiz” (a file) opens every question in the full editor, and the guide stays for later", async ({ page }) => {
    await openQuiz(page);
    await root(page).locator('[data-focus="round:r1"]').click();
    await root(page).locator('[data-focus^="question:"]').first().click();
    await expect(editor(page)).toBeVisible();
    await expect(editor(page).locator("[data-guide-heading]")).toHaveCount(0);
    await expect(editor(page).locator("[data-more-settings]")).toHaveCount(0);
    expect(await seenTips(page)).not.toContain("start");
  });

  test("a held Enter from step 1 chooses nothing at step 2: the guide is still to come", async ({ page }) => {
    await page.goto("./#/quiz");
    await root(page).locator("[data-new-quiz]").first().click();
    await expect(name(page)).toBeFocused();
    await name(page).press("Enter");
    await expect(kindQuestion(page)).toBeFocused();
    await page.keyboard.press("Enter"); // the key repeating
    await page.keyboard.press("Enter");
    await expect(kindQuestion(page)).toBeFocused();
    expect(await seenTips(page) ?? []).not.toContain("start");
  });

  const ways: readonly (readonly [string, (page: Page) => Promise<void>])[] = [
    ["Done", (page) => editor(page).locator("[data-done]").click()],
    ["the back link", (page) => editor(page).locator("[data-up]").click()],
    ["the browser's Back", async (page) => { await page.goBack(); }],
  ];
  for (const [way, leave] of ways) {
    test(`left by ${way} with its question still blank: the blank question goes, as with “Skip for now”`, async ({ page }) => {
      await page.goto("./#/quiz");
      await createGuided(page);
      await leave(page);
      await expect(quizPage(page)).toBeVisible();
      await expect.poll(() => shapes(page)).toEqual([["New quiz", "en", [["standard", "Round 1", 0]]]]);
      await expect(tool(page).locator("[data-play-hint]")).toBeVisible();
    });
  }

  test("the hand-over holds the quiz's other tips back for that visit only: opened again, its TV tip shows", async ({ page }) => {
    await page.goto("./#/quiz");
    await createGuided(page);
    await editor(page).getByLabel("Question", { exact: true }).fill("Which river flows through Paris?");
    await editor(page).locator("[data-open-answer]").fill("The Seine");
    await editor(page).locator("[data-done]").click();
    await expect(tip(page, "ready")).toBeVisible();
    await expect(tip(page, "tv")).toHaveCount(0);
    await page.goBack();
    await expect(screen(page, "library")).toBeVisible();
    await root(page).locator(".quiz-card-open").first().click();
    await expect(quizPage(page)).toBeVisible();
    await expect(tip(page, "tv")).toBeVisible();
  });

  for (const size of [{ width: 320, height: 568, keys: 280 }, { width: 360, height: 780, keys: 330 }] as const) {
    test(`${String(size.width)}×${String(size.height)} with the keyboard up: the question field and Done are on screen`, async ({ page, isMobile }) => {
      test.skip(!isMobile, "a phone's touch screen: the mobile project runs it");
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto("./#/quiz");
      await createGuided(page);
      const open = size.height - size.keys;
      await page.setViewportSize({ width: size.width, height: open });
      await settled(page);
      const question = editor(page).getByLabel("Question", { exact: true });
      await question.focus();
      await question.scrollIntoViewIfNeeded();
      expect(await isOnScreen(question, open)).toBe(true);
      expect(await isOnScreen(editor(page).locator("[data-done]"), open)).toBe(true);
      expect(await focused(page)).toContain("data-prompt");
    });
  }
});

/** "New quiz" → Create → Standard with the guide on: step 3, the question field focused. */
async function createGuided(page: Page): Promise<void> {
  await toKinds(page);
  await kinds(page).first().click();
  await expect(screen(page, "editor")).toBeVisible();
  await expect(root(page).locator("[data-prompt]")).toBeFocused();
}

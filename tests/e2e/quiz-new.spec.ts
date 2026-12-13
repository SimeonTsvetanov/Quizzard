import { expect, test, type Locator, type Page } from "@playwright/test";
import { cutTexts, settled } from "./support/fit.ts";
import { sideways } from "./support/lines.ts";
import { axe, createNewQuiz, focused, newQuizWindow, openQuiz, root, screen, stored } from "./support/quiz-ux.ts";
import { seenTips, showTips, tip } from "./support/tips.ts";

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
/** The stored quizzes as [name, language, [[round kind, round name, questions]]], sorted by name. */
const shapes = async (page: Page): Promise<unknown[]> =>
  (await stored(page)).map((one) => [one.quiz.name, one.quiz.language, one.quiz.rounds.map((round) => [round.kind, round.name, round.questions.length])]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));

/** "New quiz", then Create with what step 1 offers: step 2 on show, its first kind focused. */
async function toKinds(page: Page): Promise<void> {
  await root(page).locator("[data-new-quiz]").first().click();
  await expect(name(page)).toBeFocused();
  await primary(page).click();
  await expect(kinds(page).first()).toBeFocused();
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

test("Create stores the quiz at once; step 2 asks the kind, Standard first and marked; a tap on Standard opens Round 1", async ({ page }) => {
  await page.goto("./#/quiz");
  await root(page).locator("[data-new-quiz]").click();
  await expect(name(page)).toBeFocused();
  await page.keyboard.type("  Friday quiz  ");
  await language(page).selectOption("de");
  await primary(page).click();
  await expect(heading(page)).toHaveText("What kind is the first round?");
  await expect(newQuizWindow(page).getByRole("group", { name: "What kind is the first round?" })).toContainText("Standard suits most quizzes. You can add the other kinds later.");
  await expect.poll(() => shapes(page)).toEqual([["Friday quiz", "de", []]]); // made and stored by Create, no round yet
  expect(await kinds(page).evaluateAll((items) => items.map((item) => item.querySelector(".quiz-sheet-words > span")?.textContent))).toEqual(["Standard", "Golden pyramid", "Safe", "Make the quizmaster laugh", "Free game"]);
  await expect(kinds(page).first()).toBeFocused();
  await expect(kinds(page).first()).toHaveAttribute("data-usual", "");
  await expect(kinds(page).nth(1)).not.toHaveAttribute("data-usual", "");
  await axe(page, "new quiz, step 2, light");
  await page.emulateMedia({ colorScheme: "dark" });
  await axe(page, "new quiz, step 2, dark");
  await kinds(page).first().click();
  await expect(newQuizWindow(page)).toHaveCount(0);
  await expect(screen(page, "round")).toBeVisible();
  await expect(root(page).locator("[data-add-question]")).toBeFocused();
  await expect(root(page).locator("[data-guide-heading]")).toHaveCount(0); // the e2e build: no guided question
  await expect.poll(() => shapes(page)).toEqual([["Friday quiz", "de", [["standard", "Round 1", 0]]]]);
});

test("Back at step 2 — its button and the browser's — keeps the name and the language, and makes no second quiz", async ({ page }) => {
  await page.goto("./#/quiz");
  await root(page).locator("[data-new-quiz]").click();
  await name(page).fill("Pub night");
  await language(page).selectOption("bg");
  await primary(page).click();
  await expect(kinds(page).first()).toBeFocused();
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
    await expect(kinds(page).first()).toBeFocused();
  }
  await newQuizWindow(page).getByRole("button", { name: "Back" }).click();
  await name(page).fill("Pub night 2");
  await name(page).press("Enter");
  await expect(kinds(page).first()).toBeFocused();
  await expect.poll(() => shapes(page)).toEqual([["Pub night 2", "bg", []]]);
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
    await expect(screen(page, "quiz")).toBeVisible();
    await expect(root(page).locator(".quiz-round-open")).toContainText("Round 1");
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
    await expect(screen(page, "quiz")).toBeVisible();
    await expect(root(page).locator("[data-quiz-name]")).toHaveValue(typed);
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
  await expect(root(page).getByRole("button", { name: "Добави въпрос" })).toBeFocused();
  await expect.poll(() => shapes(page)).toEqual([["Нов куиз", "bg", [["standard", "Рунд 1", 0]]]]);
});

test("Back from the new quiz's round walks up to the library, then leaves the tool", async ({ page }) => {
  await page.goto("./#/quiz");
  await createNewQuiz(page, "Pub night");
  // A phone: round → quiz → library; a wide screen shows the round beside the quiz, one entry.
  if ((page.viewportSize()?.width ?? 0) < 700) {
    await page.goBack();
    await expect(screen(page, "quiz")).toBeVisible();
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
  await page.keyboard.press("Escape");
  await newQuiz.click(); // no wait between
  await expect(name(page)).toBeFocused();
  await page.waitForTimeout(300); // longer than any step back takes to land
  await expect(newQuizWindow(page)).toBeVisible();
  expect(await toolDepth(page)).toBe(1);
  await page.goBack();
  await expect(newQuizWindow(page)).toHaveCount(0);
  await expect.poll(() => toolDepth(page)).toBe(0);
});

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
      await expect(kinds(page).first()).toBeFocused();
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
  test.beforeEach(async ({ context }) => { await showTips(context); });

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
    await expect(screen(page, "quiz")).toBeVisible();
    await expect(root(page).locator("[data-play-quiz]")).toBeEnabled();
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
    await root(page).locator("[data-add-question]").click();
    await expect(editor(page).locator("[data-guide-heading]")).toHaveCount(0);
    await expect(editor(page).locator("[data-add-another]")).toBeVisible();
  });

  test("Skip for now: the quiz's page with its round empty, the play hint leading to it; the guide is over", async ({ page }) => {
    await page.goto("./#/quiz");
    await createGuided(page);
    await editor(page).locator("[data-guide-skip]").click();
    await expect(screen(page, "quiz")).toBeVisible();
    await expect(tip(page, "ready")).toHaveCount(0);
    await expect.poll(() => shapes(page)).toEqual([["New quiz", "en", [["standard", "Round 1", 0]]]]);
    await root(page).locator("[data-play-hint]").click();
    await expect(root(page).locator("[data-add-question]")).toBeFocused();
    await page.goto("./#/quiz");
    await createNewQuiz(page);
    await expect(editor(page)).toHaveCount(0);
  });

  test("the browser's Back from step 3 is the quiz's page, and once more the library; a later visit is the full editor", async ({ page }) => {
    await page.goto("./#/quiz");
    await createGuided(page);
    await editor(page).getByLabel("Question", { exact: true }).fill("Half a question");
    await page.goBack();
    await expect(screen(page, "quiz")).toBeVisible();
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

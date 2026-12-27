import { expect, test, type Page } from "@playwright/test";
import { dialog, fence, moreOptions, onlyCopy } from "./support/ai.ts";
import { axe, root, screen, stored, undoToast } from "./support/quiz-ux.ts";
import { quizPage } from "./support/quiz-desk.ts";

// "Forget answers from earlier AI quizzes" (0.50.0, screens/ai/forget.ts): the answers taken from an assistant are kept
// for the next prompt to avoid; this quiet button under the form forgets only them — the quizzes stay — and Undo brings
// them back. Before it, "Clear" next to Quizzes in Settings was the only way, and it deleted every quiz too.

/** A Bulgarian answer with two short answers to remember ("Сена", the right option "Water Closet": `correct` counts from 1; true/false is not kept). */
const DRAFT = {
  name: "Rivers",
  language: "bg",
  rounds: [{ name: "Реки", questions: [{ q: "Коя река минава през Париж?", a: "Сена" }, { q: "WC?", options: ["Water Closet", "World Cup"], correct: 1 }, { q: "Луната е планета.", a: false }] }],
};
/** The line of answers to avoid in a prompt (core draft/avoid.ts). */
const AVOID_LINE = "Do not use these answers again";

/** Opens "Make a quiz with AI" from the library, with its More options open: the button ends them (0.52.0). */
async function openNew(page: Page): Promise<void> {
  await page.goto("#/quiz");
  await screen(page, "library").waitFor();
  await root(page).locator("[data-ai-open-quiz]").click();
  await expect(dialog(page)).toBeVisible();
  await moreOptions(page);
}

/** Copies the instructions of the open window for a Bulgarian quiz and gives them back. */
async function bulgarianPrompt(page: Page): Promise<string> {
  await moreOptions(page);
  await dialog(page).locator("[data-ai-language]").selectOption("bg");
  await dialog(page).locator("[data-ai-pictures]").uncheck();
  await onlyCopy(page);
  await dialog(page).locator("[data-ai-copy]").click();
  return page.evaluate(() => navigator.clipboard.readText());
}

test.describe("forgetting the answers of earlier AI quizzes", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "the clipboard is read and written here: Chromium grants it to the test");
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("nothing kept: no button; an answer taken brings it with a count, it forgets only those answers, and Undo restores them", async ({ page }) => {
    await openNew(page);
    const forget = dialog(page).locator("[data-ai-forget]");
    await expect(forget).toBeHidden();
    await page.evaluate((text) => navigator.clipboard.writeText(text), fence(DRAFT));
    await dialog(page).locator("[data-ai-paste]").click();
    await expect(quizPage(page)).toBeVisible();

    await openNew(page);
    await expect(forget).toBeVisible();
    await expect(forget).toHaveText("Forget answers from earlier AI quizzes (2)");
    expect(await bulgarianPrompt(page)).toContain(`${AVOID_LINE} (earlier quizzes): Сена; Water Closet`);
    await axe(page, "the AI window with answers kept (light)");
    await page.emulateMedia({ colorScheme: "dark" });
    await axe(page, "the AI window with answers kept (dark)");
    await page.emulateMedia({ colorScheme: "light" });

    // A real press at the button's centre, as a person makes it.
    await forget.click();
    await expect(forget).toBeHidden();
    // The focus goes on to the next step (the button is gone; since 0.52.0 it ends "More options", and the answer's step
    // comes next), and the window stays where it was.
    const nextStep = dialog(page).getByRole("heading", { name: "2. Paste the assistant's answer" });
    await expect(nextStep).toBeFocused();
    await expect(nextStep).toBeInViewport();
    await expect(dialog(page).locator("[data-toasts]")).toContainText("2 answers from earlier AI quizzes forgotten. Your quizzes are kept.");
    expect((await stored(page)).map((one) => one.quiz.name)).toEqual(["Rivers"]);

    // Undo straight from the note, as a person reaches for it: a tap anywhere else more than 500 ms after the note
    // appeared sends it away (app/src/ui/toast.ts, Moni 2026-11-23), and reading the prompt takes several taps. Read
    // before Undo, the prompt passed only while those taps came within the grace (audit 2026-12-11).
    await undoToast(page).click();
    await expect(forget).toBeVisible();
    await expect(forget).toBeFocused();
    await expect(forget).toHaveText("Forget answers from earlier AI quizzes (2)");
    expect(await bulgarianPrompt(page)).toContain(`${AVOID_LINE} (earlier quizzes): Сена; Water Closet`);

    // Forgotten again, the prompt has no answers to avoid, and the quizzes are still all there.
    await forget.click();
    await expect(forget).toBeHidden();
    expect(await bulgarianPrompt(page)).not.toContain(AVOID_LINE);
    expect((await stored(page)).map((one) => one.quiz.name)).toEqual(["Rivers"]);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toBeHidden();
    await root(page).locator("[data-ai-open-quiz]").click();
    await moreOptions(page);
    await expect(dialog(page).locator("[data-ai-forget]")).toBeHidden();
    expect(await bulgarianPrompt(page)).not.toContain(AVOID_LINE);
  });
});


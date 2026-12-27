import { expect, type Locator, type Page } from "@playwright/test";

// The quiz creator's two arrangements (docs/quiz-creator/WORKSPACE.md §3, §5) for specs that are about neither: on a window
// at least 1100 px wide the workspace, whose bar is the shell's header; below it the phone's steps. A spec asks here for
// "Play" or "Export" and gets the one on show.

/** Everything the quiz creator draws: its screen and what it puts in the shell's header. */
export const tool = (page: Page): Locator => page.locator('[data-miniapp="quiz"], [data-header-slot="quiz"]');

/** The workspace, for a spec that runs in both arrangements. */
export const desk = (page: Page): Locator => page.locator("[data-workspace]");

/** An open quiz: its page in the phone's steps, the whole workspace on a computer — whatever is selected in it. */
export const quizPage = (page: Page): Locator => page.locator('[data-miniapp="quiz"]').locator('[data-screen="quiz"], [data-workspace]');

/** The rounds of an open quiz: the cards of the phone's steps, the outline's rounds of the workspace. */
export const roundCards = (page: Page): Locator => page.locator('[data-miniapp="quiz"] [data-round-card]');

/** "Add question" of the round on show: at the foot of the workspace's form, under the list in the phone's steps. */
export const addQuestion = (page: Page): Locator => page.locator(isDesk(page) ? '[data-miniapp="quiz"] [data-round-add]' : '[data-miniapp="quiz"] [data-add-question]');

/**
 * Leaves the open question for its round where that is a step: in the workspace the round's questions are beside it.
 * @param page - the page, a question open
 */
export async function closeQuestion(page: Page): Promise<void> {
  if (!isDesk(page)) await page.locator('[data-miniapp="quiz"] [data-done]').click();
}

/**
 * Opens one of the AI windows of an open quiz: in the workspace from "With AI" under the outline (the check from the bar's
 * "⋯"), in the phone's steps by its own button.
 * @param page - the page, a quiz on show
 * @param job - what the assistant is asked for
 */
export async function openAi(page: Page, job: AiJob): Promise<void> {
  await showAiJobs(page, job);
  await aiJob(page, job).click();
}

/** What an assistant can be asked for in an open quiz. */
type AiJob = "round" | "questions" | "tiebreak" | "check";

/** The button or line of a job, wherever it stands now. */
const aiJob = (page: Page, job: AiJob): Locator => page.locator(`[data-miniapp="quiz"] [data-ai-open-${job}]:visible`).last();

/** Opens the list the job is a line of; an empty quiz and the phone's steps have it on the screen. */
async function showAiJobs(page: Page, job: AiJob): Promise<void> {
  const door = page.locator(job === "check" ? "[data-quiz-more]" : "[data-ai-menu]");
  if (!isDesk(page) || !(await door.isVisible())) return;
  await door.click();
  await expect(page.locator("[data-sheet]")).toBeVisible();
}

/**
 * Tells whether an AI job is offered for the quiz as it is; leaves no list open.
 * @param page - the page, a quiz on show
 * @param job - what the assistant would be asked for
 */
export async function offersAi(page: Page, job: AiJob): Promise<boolean> {
  await showAiJobs(page, job);
  const isOffered = (await aiJob(page, job).count()) > 0 && (await aiJob(page, job).getAttribute("aria-disabled")) !== "true";
  const list = page.locator("[data-sheet]");
  if (await list.isVisible()) await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  return isOffered;
}

/**
 * Does something with a round or a question from its "⋯".
 * @param scope - what holds the "⋯": the card, the row, the round's own page
 * @param hook - the line of the list, e.g. `data-delete`
 */
export async function fromMenu(scope: Locator, hook: string): Promise<void> {
  const more = scope.locator("[data-more], [data-round-action='more']").first();
  await more.locator("..").hover(); // under a mouse a row's "⋯" comes with the pointer (WORKSPACE.md §7)
  await more.click();
  await scope.page().locator(`[data-sheet] [${hook}]`).click();
}

/**
 * Makes a computer's window too narrow for the workspace, for a spec about the phone's steps; a phone stays as it is.
 * @param page - the page, before or after a quiz is opened
 */
export async function useSteps(page: Page): Promise<void> {
  if (isDesk(page)) await page.setViewportSize({ width: 1000, height: 720 });
}

/**
 * Leaves an open quiz for the library with the browser's Back: one step from the workspace, one per screen in the phone's steps.
 * @param page - the page, anywhere in a quiz
 */
export async function backToLibrary(page: Page): Promise<void> {
  const library = page.locator('[data-miniapp="quiz"] [data-screen="library"]');
  const depth = (): Promise<number> => page.evaluate(() => (history.state as { quizzardSub?: number } | null)?.quizzardSub ?? 0);
  for (let left = await depth(); left > 0; left = await depth()) {
    await page.goBack();
    await expect.poll(depth).toBeLessThan(left);
  }
  await expect(library).toBeVisible();
}

/**
 * Tells whether the window has room for the workspace.
 * @param page - the page
 */
export function isDesk(page: Page): boolean {
  return (page.viewportSize()?.width ?? 0) >= 1100;
}

/**
 * Opens one of the quiz's tools where it stands: in the workspace an item of the bar's "⋯", in the phone's steps the fold
 * "Quiz file, printing and music" (Export stands beside Play there).
 * @param page - the page, a quiz on show
 * @param name - the tool
 */
export async function openQuizTool(page: Page, name: "export" | "file" | "music" | "print" | "credits"): Promise<void> {
  if (isDesk(page)) {
    await closeQuizTool(page); // it would cover the bar
    await page.locator("[data-quiz-more]").click();
    if (name === "print" || name === "credits") return;
    await page.locator(`[data-menu-${name}]`).click();
    await expect(page.locator("[data-quiz-window]")).toBeVisible();
    return;
  }
  if (name === "export") return;
  const fold = page.locator('[data-miniapp="quiz"] details[data-quiz-more]');
  if ((await fold.getAttribute("open")) === null) await fold.locator("summary").click();
}

/**
 * Closes the window of a quiz's tool; the phone's steps have none, their tools are a fold of the page.
 * @param page - the page
 */
export async function closeQuizTool(page: Page): Promise<void> {
  const open = page.locator("dialog:has([data-quiz-window])");
  if (await open.isVisible()) await open.getByRole("button", { name: /^(Close|Затвори|Schließen)$/ }).click();
  await expect(open).toHaveCount(0);
}

/**
 * Presses "Export", wherever it stands.
 * @param page - the page, a quiz on show
 */
export async function pressExport(page: Page): Promise<void> {
  await openQuizTool(page, "export");
  await tool(page).locator("[data-export]").click();
}

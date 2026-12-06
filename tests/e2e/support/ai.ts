// The AI windows as the e2e specs drive them (quiz-ai.spec.ts, quiz-ai-tiebreak.spec.ts): the window, its
// answer field, status line and last button, an assistant's answer with its sentences and fence, and the two
// choices every test that copies the instructions makes first.
import { expect, type Locator, type Page } from "@playwright/test";

/** The open AI window. */
export const dialog = (page: Page): Locator => page.locator("[data-ai-dialog]");
/** Its field for the assistant's answer. */
export const field = (page: Page): Locator => dialog(page).locator("[data-ai-field]");
/** Its status line that speaks now: each group of buttons has its own, and one at a time holds words. */
export const status = (page: Page): Locator => dialog(page).locator("[data-ai-status]:not(:empty)");
/** Its last button ("Make the quiz", "Add the rounds", "Add the questions"). */
export const make = (page: Page): Locator => dialog(page).locator("[data-ai-make]");
/** An assistant's answer: a sentence, the JSON in a fence, a sentence. */
export const fence = (value: unknown): string => `Here you go:\n\n\`\`\`json\n${JSON.stringify(value, null, 2)}\n\`\`\`\n\nPress Copy on the block…`;

/**
 * Opens "More options" of "Make a quiz with AI" (0.52.0, the one-step door) when it is closed: every choice but Topic
 * and who plays waits there. Other AI windows have no such button and keep their form in the open: nothing to do.
 */
export async function moreOptions(page: Page): Promise<void> {
  // The window comes with its code (loaded at the first press): asked for before it is there, the button would not be.
  await expect(dialog(page)).toBeVisible();
  const toggle = dialog(page).locator("[data-ai-more]");
  if ((await toggle.count()) === 0 || (await toggle.getAttribute("aria-expanded")) === "true") return;
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}

/** Picks "Another" assistant: the main button only copies (no tab opens in the test). */
export async function onlyCopy(page: Page): Promise<void> {
  await moreOptions(page);
  await dialog(page).locator('[data-ai-assistant="other"]').click();
}

/** Unticks the pictures (ticked from the start): the answers these tests paste have none. */
export async function noPictures(page: Page): Promise<void> {
  await moreOptions(page);
  await dialog(page).locator("[data-ai-pictures]").uncheck();
}

/** Copies the instructions (with "Another" assistant) and gives back what the clipboard holds. */
export async function copyPrompt(page: Page): Promise<string> {
  await onlyCopy(page);
  await dialog(page).locator("[data-ai-copy]").click();
  return page.evaluate(() => navigator.clipboard.readText());
}

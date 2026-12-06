// The AI windows as the e2e specs drive them (quiz-ai.spec.ts, quiz-ai-tiebreak.spec.ts): the window, its
// answer field, status line and last button, an assistant's answer with its sentences and fence, and the two
// choices every test that copies the instructions makes first.
import type { Locator, Page } from "@playwright/test";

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

/** Picks "Another" assistant: the main button only copies (no tab opens in the test). */
export async function onlyCopy(page: Page): Promise<void> {
  await dialog(page).locator('[data-ai-assistant="other"]').click();
}

/** Unticks the pictures (ticked from the start): the answers these tests paste have none. */
export async function noPictures(page: Page): Promise<void> {
  await dialog(page).locator("[data-ai-pictures]").uncheck();
}

/** Copies the instructions (with "Another" assistant) and gives back what the clipboard holds. */
export async function copyPrompt(page: Page): Promise<string> {
  await onlyCopy(page);
  await dialog(page).locator("[data-ai-copy]").click();
  return page.evaluate(() => navigator.clipboard.readText());
}

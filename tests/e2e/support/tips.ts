import type { BrowserContext, Locator, Page } from "@playwright/test";

// The one switch for the wizard's tips in e2e (DESIGN-2026-12-05 §5 #7, #9). The e2e build (app/test/dist)
// shows no tip, so no other spec ever meets a bubble or a longer Undo toast; a spec about the tips turns
// them on with {@link showTips} — the quiz creator reads the same global (screens/tips.ts `E2E_TIPS_SWITCH`).
// The production build (docs images, screenshots, live) always shows them.

/** The global the creator reads in the e2e build (its screens/tips.ts `E2E_TIPS_SWITCH`). */
const SWITCH = "quizzardE2eTips";

/**
 * Shows the tips in every page of the context, as in the production build.
 * @param context - the browser context, before its pages open
 */
export async function showTips(context: BrowserContext): Promise<void> {
  await context.addInitScript((name) => { Reflect.set(globalThis, name, true); }, SWITCH);
}

/**
 * The bubble of one tip.
 * @param page - the page
 * @param id - the tip (`library`, `editor`, `stage`, `tv`, `export`)
 */
export const tip = (page: Page, id: string): Locator => page.locator(`[data-miniapp="quiz"] [data-tip="${id}"]`);

/**
 * The tips this device has seen, as stored (the creator's `quizzard-quiz:v1:tips.seen`).
 * @param page - the page
 */
export const seenTips = (page: Page): Promise<unknown> =>
  page.evaluate(() => JSON.parse(localStorage.getItem("quizzard-quiz:v1:tips.seen") ?? "null") as unknown);

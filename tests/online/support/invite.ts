import type { BrowserContext, Locator, Page } from "@playwright/test";
import { stage } from "../../e2e/support/quiz-ux.ts";

// The room's invitation in the online e2e (docs/DECISIONS.md 2026-12-27): its two buttons, the text it must be, and the
// device's share sheet and clipboard as a test sees them.

/** "Share" on the host's stage (the lobby). */
export const shareInvite = (page: Page): Locator => stage(page).locator('[data-invite="share"]');
/** "Copy invitation" on the host's stage (the lobby). */
export const copyInvite = (page: Page): Locator => stage(page).locator('[data-invite="copy"]');
/** The menu's part for a team that comes late. */
export const latePart = (page: Page): Locator => page.locator('[data-dialog="menu"] [data-menu-part="invite"]');

/** The clipboard's text. */
export const clipboard = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText());

/**
 * Lets the pages of a context write and read the clipboard.
 * @param context - the host's browser context
 */
export async function allowClipboard(context: BrowserContext): Promise<void> {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
}

/**
 * Gives the page a share sheet that keeps what it is handed, or none. Call before the page is opened.
 * @param page - the host's page
 * @param has - whether the device has a share sheet
 */
export async function shareSheet(page: Page, has: boolean): Promise<void> {
  await page.addInitScript((isThere) => {
    const shared: unknown[] = [];
    Object.defineProperty(window, "__shared", { value: shared });
    const share = (data: unknown): Promise<void> => { shared.push(data); return Promise.resolve(); };
    Object.defineProperty(navigator, "share", { value: isThere ? share : undefined, configurable: true });
    Object.defineProperty(navigator, "canShare", { value: isThere ? () => true : undefined, configurable: true });
  }, has);
}

/** What the share sheet was handed, in order. */
export const sharedData = (page: Page): Promise<unknown> => page.evaluate((): unknown => Reflect.get(window, "__shared"));

/** The Bulgarian invitation to the test quiz ("Кръчмарска вечер"; the heroes are on). */
export const bgInvitation = (origin: string, pin: string): string =>
  `🧙 Включи се в „Кръчмарска вечер“!\nСъбери отбора, избери си герой и да видим кой знае най-много 😎\n👉 ${origin}/join#${pin}\nКод за влизане: ${pin.slice(0, 3)} ${pin.slice(3)}`;

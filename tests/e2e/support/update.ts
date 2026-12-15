import { expect, type Locator, type Page } from "@playwright/test";
import { app } from "../../../app.config.ts";

// What the update specs share (pwa-update.spec.ts, pwa-update-tools.spec.ts): a page under the service worker, the next
// deploy (the preview seam in app/vite.config.ts: a changed worker; `e2e-slow-install` slows its install), whether the
// page reloaded, the notes, and a log of what the old page showed.

/** A tool's quiet time (app/src/update-moment.ts TOOL_QUIET_MS): a tool's screen left alone this long takes the version. */
export const TOOL_QUIET_MS = 15_000;
/** Home's quiet time (app/src/update-moment.ts HOME_QUIET_MS). */
export const HOME_QUIET_MS = 5_000;

/** Opens the app and reloads once so the service worker controls the page; nothing is touched. */
export async function openControlled(page: Page, path = "./"): Promise<void> {
  await page.goto(path);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
}

/** Marks this page load: the mark is gone once the page has reloaded. */
export const markPage = (page: Page): Promise<void> => page.evaluate(() => { (window as unknown as { e2eMark?: boolean }).e2eMark = true; });
/** Tells whether the page marked by {@link markPage} has reloaded since. */
export const hasReloaded = (page: Page): Promise<boolean> =>
  page.evaluate(() => (window as unknown as { e2eMark?: boolean }).e2eMark !== true).catch(() => false);

/** Deploys a new worker and asks the browser to look for it now, without waiting for it (it may go in at once). */
export async function deployNext(page: Page, cookies: Record<string, string> = {}): Promise<void> {
  const url = page.url();
  await page.context().addCookies([{ name: "e2e-next-deploy", value: String(Date.now()), url }, ...Object.entries(cookies).map(([name, value]) => ({ name, value, url }))]);
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
}

/** Waits until the new worker is installed and waiting (the page hears of it a moment later). */
export async function waitForWaiting(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting != null), { timeout: 15_000 }).toBe(true);
}

/** Tells whether no new version waits any more (it went in). */
export const isNothingWaiting = (page: Page): Promise<boolean> =>
  page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting == null);

/** Pretends the person saw an older version last: after the next load the "Updated to …" note is due. */
export const seenOlderVersion = (page: Page): Promise<void> => page.evaluate(() => { localStorage.setItem("quizzard:v1:last-seen-version", JSON.stringify("0.0.1")); });

/** The note while a version waits, whatever it says. */
export const updateNote = (page: Page): Locator => page.locator(".toast").filter({ hasText: "A new version is ready." });
/** Home or a tool: the next break or the quiet time takes it in a moment. */
export const soonNote = (page: Page): Locator => updateNote(page).filter({ hasText: "It installs by itself in a moment." });
/**
 * An update hold keeps it out until the person is done here (a clip playing, typed text a reload would lose, a file being
 * saved); a hold under 2 s leaves "in a moment" on show (app/src/update-note.ts HELD_NOTE_AFTER_MS).
 */
export const heldNote = (page: Page): Locator => updateNote(page).filter({ hasText: "It installs by itself once you are done here." });
/** Another tab of the app is open: it waits for that tab to close or for the tap. */
export const otherTabsNote = (page: Page): Locator => updateNote(page).filter({ hasText: `Close the other ${app.name} tabs or windows, or tap Update now.` });
/** Only the tap takes it (the loop guard). */
export const tapNote = (page: Page): Locator => updateNote(page).filter({ hasText: "Tap Update now to install it." });
/** The note's button. */
export const updateNow = (page: Page): Locator => updateNote(page).getByRole("button", { name: "Update now" });
/** After an update. */
export const updatedNote = (page: Page): Locator => page.locator(".toast").filter({ hasText: `Updated to ${app.version}` });
/** As soon as a check finds a new version downloading (DECISIONS 2026-12-15). */
export const DOWNLOADING = "A new version is downloading. It installs by itself.";
/** The note while a move's target loads in the new version. */
export const UPDATING = "Updating to the new version…";
/**
 * A move that takes the version reloads well within this many ms of the tap (the other tabs are asked for 300 ms): well
 * under Home's quiet time (HOME_QUIET_MS, 5 s), so a reload this soon was the move's, never a quiet time's.
 */
export const MOVE_RELOAD_MS = 2_500;

/**
 * Logs from now on, in sessionStorage (it survives the reload), what the old page showed: every screen it switched to
 * (`tool=<id>` or `tool=home`), every screen of the quiz creator drawn (`screen=<name>`) and every note. A move the new
 * version takes must never show its target in the old one.
 */
export async function recordOldPage(page: Page): Promise<void> {
  await page.evaluate(() => {
    const log = (line: string): void => { sessionStorage.setItem("e2e-old-page", `${sessionStorage.getItem("e2e-old-page") ?? ""}\n${line}`); };
    const root = document.documentElement;
    new MutationObserver(() => { log(`tool=${root.dataset["tool"] ?? "home"}`); }).observe(root, { attributes: true, attributeFilter: ["data-tool"] });
    new MutationObserver((changes) => {
      for (const toast of document.querySelectorAll(".toast")) log(`toast=${toast.textContent}`);
      for (const change of changes) {
        for (const node of change.addedNodes) if (node instanceof HTMLElement && node.dataset["screen"] !== undefined) log(`screen=${node.dataset["screen"]}`);
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
}
/** What {@link recordOldPage} logged. */
export const oldPageLog = (page: Page): Promise<string> => page.evaluate(() => sessionStorage.getItem("e2e-old-page") ?? "");

/**
 * Makes the page report itself hidden or visible, as switching to another app or turning the screen off does. Playwright
 * cannot hide a page, so `visibilityState` is overridden and `visibilitychange` sent; the reload brings a real document.
 */
export async function setHidden(page: Page, isHidden: boolean): Promise<void> {
  await page.evaluate((hidden) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event("visibilitychange"));
  }, isHidden);
}

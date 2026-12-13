import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { app } from "../../app.config.ts";
import { languagePath } from "../../scripts/seo.ts";
import { serveProductionBuild } from "./support/dist.ts";
import { sideways } from "./support/lines.ts";

// Installing (Moni 2026-12-13, DECISIONS 2026-12-13): Menu → Install app always opens the install sheet with this
// browser's steps and asks the browser's own prompt in the same tap when one is kept; every answer of the browser —
// installed, closed, refused, none at all — ends visibly, never on the error screen. The Home offer shows once
// installing is possible, only on Home, until Install or ✕ (then not for 30 days).
// The browser's `beforeinstallprompt` is synthetic here: Playwright's Chromium never sends a real one.

/** How the synthetic prompt answers: installed, closed, `prompt()` rejects, or nothing ever settles. */
type PromptMode = "accepted" | "dismissed" | "rejects" | "never";

/** Sends a synthetic `beforeinstallprompt`; `window.e2ePrompts[n]` counts the `prompt()` calls of the n-th one. */
async function sendPrompt(page: Page, mode: PromptMode): Promise<void> {
  await page.evaluate((how) => {
    const counts = ((window as unknown as { e2ePrompts?: number[] }).e2ePrompts ??= []);
    const index = counts.push(0) - 1;
    const never = new Promise<never>(() => undefined);
    const prompt = (): Promise<void> => {
      counts[index] = (counts[index] ?? 0) + 1;
      if (how === "rejects") return Promise.reject(new DOMException("The prompt was refused", "NotAllowedError"));
      return how === "never" ? never : Promise.resolve();
    };
    const userChoice = how === "accepted" || how === "dismissed" ? Promise.resolve({ outcome: how }) : never;
    window.dispatchEvent(Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt, userChoice }));
  }, mode);
}

const promptCalls = (page: Page): Promise<number[]> => page.evaluate(() => (window as unknown as { e2ePrompts?: number[] }).e2ePrompts ?? []);
const sheet = (page: Page) => page.locator('dialog[data-dialog="install"]');
const offer = (page: Page) => page.locator(".toast--offer");
const menuItem = (page: Page) => page.locator('dialog[data-menu] [data-action="install"]');

/** Taps Menu → Install app. */
async function tapInstall(page: Page): Promise<void> {
  await page.click("[data-menu-open]");
  await menuItem(page).click();
}

/** Collects page errors (an unhandled rejection is one): the test ends with none. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => { errors.push(error.message); });
  return errors;
}

/** Opens Home and waits until the launch splash is over (the offer waits for it). */
async function openHome(page: Page, path = "./"): Promise<void> {
  await page.goto(path);
  await expect(page.locator("html")).not.toHaveAttribute("data-splash", /.*/, { timeout: 5_000 });
}

/** Opens Home and lets the first visit's "Ready to work offline" come and go: no note can then take the offer's place. */
async function openHomeQuiet(page: Page): Promise<void> {
  await openHome(page);
  const offlineNote = page.locator(".toast").filter({ hasText: "Ready to work offline" });
  await expect(offlineNote).toBeVisible({ timeout: 15_000 });
  await expect(offlineNote).toHaveCount(0, { timeout: 10_000 });
}

test.describe("Menu → Install app", () => {
  test("installed in the browser's window: no sheet stays, 'Installed ✓' as a note and on the menu item", async ({ page }) => {
    const errors = watchErrors(page);
    await openHome(page);
    await sendPrompt(page, "accepted");
    await tapInstall(page);
    await expect(page.locator(".toast").filter({ hasText: "Installed ✓" })).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
    expect(await promptCalls(page)).toEqual([1]);
    await page.click("[data-menu-open]");
    await expect(menuItem(page)).toHaveAttribute("aria-disabled", "true");
    await expect(menuItem(page)).toContainText("Installed ✓");
    expect(errors).toEqual([]);
  });

  test("closed in the browser's window: the sheet goes quietly, the offer pauses for 30 days", async ({ page }) => {
    const errors = watchErrors(page);
    await openHome(page);
    await sendPrompt(page, "dismissed");
    await tapInstall(page);
    await expect.poll(() => page.evaluate(() => localStorage.getItem("quizzard:v1:install-dismissed-at"))).not.toBeNull();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.locator(".toast")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  for (const mode of ["rejects", "never"] as const) {
    test(`a prompt that ${mode === "rejects" ? "rejects" : "never answers"}: the sheet with the steps, and the spent event is never asked again`, async ({ page }) => {
      const errors = watchErrors(page);
      await openHome(page);
      await sendPrompt(page, mode);
      await tapInstall(page);
      await expect(sheet(page)).toBeVisible();
      await expect(sheet(page).locator("[data-install-steps] li").first()).toBeVisible();
      await expect(sheet(page).getByRole("button", { name: "Install", exact: true })).toBeHidden();
      await expect(page.locator(".es--screen")).toHaveCount(0);
      await sheet(page).getByRole("button", { name: "Close" }).click();
      await expect(sheet(page)).toHaveCount(0);
      // Opened from the menu, closing it leads back to the menu (code review 2026-12-13): Install app again from there.
      await expect(page.locator("dialog[data-menu][open]")).toBeVisible();
      await menuItem(page).click();
      await expect(sheet(page)).toBeVisible();
      expect(await promptCalls(page)).toEqual([1]);
      // A new prompt from the browser arms the sheet's Install button; it asks that one, once.
      await sendPrompt(page, mode);
      const install = sheet(page).getByRole("button", { name: "Install", exact: true });
      await expect(install).toBeVisible();
      await install.click();
      await expect(install).toBeHidden();
      expect(await promptCalls(page)).toEqual([1, 1]);
      await expect(sheet(page)).toBeVisible();
      expect(errors).toEqual([]);
    });
  }

  test("no prompt at all: the sheet shows this browser's steps", async ({ page, isMobile }) => {
    await openHome(page);
    await tapInstall(page);
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator("[data-install-steps]")).toHaveAttribute("data-install-steps", isMobile ? "android-chromium" : "desktop-chrome");
    await expect(sheet(page).getByRole("button", { name: "Install", exact: true })).toBeHidden();
    await expect(sheet(page)).toContainText(app.name);
  });

  test("opened from the menu it leads back to the menu, as every other menu item: a Back arrow, and the focus on its item", async ({ page }) => {
    await openHome(page);
    await tapInstall(page);
    await expect(sheet(page)).toBeVisible();
    const back = sheet(page).locator("[data-menu-back]");
    await expect(back).toBeVisible();
    await back.click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.locator("dialog[data-menu][open]")).toBeVisible();
    await expect(menuItem(page)).toBeFocused();
  });

  test("a failed sheet chunk still shows something: the generic line", async ({ page }) => {
    const errors = watchErrors(page);
    await page.route(/\/assets\/install-sheet-[\w-]+\.js$/, (route) => route.abort());
    await openHome(page);
    await tapInstall(page);
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page)).toContainText("install icon in the address bar");
    expect(errors).toEqual([]);
  });
});

test.describe("the install offer on Home", () => {
  test("appears when the browser hands over its prompt; its Install opens the sheet and asks the prompt", async ({ page }) => {
    await openHome(page);
    await expect(offer(page)).toHaveCount(0);
    await sendPrompt(page, "never");
    await expect(offer(page)).toBeVisible();
    await expect(offer(page)).toContainText(`Install ${app.name} as an app`);
    await offer(page).getByRole("button", { name: "Install", exact: true }).click();
    await expect(sheet(page)).toBeVisible();
    expect(await promptCalls(page)).toEqual([1]);
    await expect(offer(page)).toHaveCount(0);
  });

  test("never inside a tool: a prompt that arrives there waits for Home; leaving Home hides it, coming back shows it", async ({ page }) => {
    await page.goto("./#/sheet");
    await expect(page.locator('[data-miniapp="sheet"]')).toBeVisible();
    await sendPrompt(page, "never");
    await page.waitForTimeout(500);
    await expect(offer(page)).toHaveCount(0);
    await page.locator("[data-back]").click();
    await expect(offer(page)).toBeVisible();
    await page.locator('[data-card="teams"]').click();
    await expect(page.locator('[data-miniapp="teams"]')).toBeVisible();
    await expect(offer(page)).toHaveCount(0);
    await page.locator("[data-back]").click();
    await expect(offer(page)).toBeVisible();
    // The menu covers it too: it waits under no dialog and comes back when the menu closes.
    await page.click("[data-menu-open]");
    await expect(page.locator("dialog[data-menu] .toast--offer")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(offer(page)).toBeVisible();
  });

  test("its Install and its ✕ never lose the focus: it goes to the menu button (after the sheet, too)", async ({ page }) => {
    await openHomeQuiet(page);
    await sendPrompt(page, "never");
    await offer(page).getByRole("button", { name: "Install", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.locator("[data-menu-open]")).toBeFocused();
    // A new prompt brings the offer back; its ✕ by keyboard leaves the focus on the menu button too.
    await page.evaluate(() => { localStorage.removeItem("quizzard:v1:install-dismissed-at"); });
    await sendPrompt(page, "never");
    await offer(page).getByRole("button", { name: "Not now" }).focus();
    await page.keyboard.press("Enter");
    await expect(offer(page)).toHaveCount(0);
    await expect(page.locator("[data-menu-open]")).toBeFocused();
  });

  test("announced once: when it comes back (here after the menu closes) the region does not read it out again", async ({ page }) => {
    const region = page.locator("body > [data-toasts]");
    await openHomeQuiet(page);
    await sendPrompt(page, "never");
    await expect(offer(page)).toBeVisible();
    await expect(region).toHaveAttribute("aria-live", "polite");
    await page.click("[data-menu-open]");
    await page.keyboard.press("Escape");
    await expect(offer(page)).toBeVisible();
    await expect(region).toHaveAttribute("aria-live", "off");
    await expect(offer(page).getByRole("button", { name: "Install", exact: true })).toBeVisible(); // still reachable
  });

  test("✕ hides it and keeps it away for 30 days, also after a reload and a new prompt", async ({ page }) => {
    await openHome(page);
    await sendPrompt(page, "never");
    await offer(page).getByRole("button", { name: "Not now" }).click();
    await expect(offer(page)).toHaveCount(0);
    const dismissedAt = await page.evaluate(() => Number(JSON.parse(localStorage.getItem("quizzard:v1:install-dismissed-at") ?? "0")));
    expect(Date.now() - dismissedAt).toBeLessThan(60_000);
    await openHome(page);
    await sendPrompt(page, "never");
    await page.waitForTimeout(500);
    await expect(offer(page)).toHaveCount(0);
    // The menu item still installs.
    await tapInstall(page);
    await expect(sheet(page)).toBeVisible();
  });

  test("gives way to any other note — here the first visit's 'Ready to work offline' — and comes back after it", async ({ page }) => {
    await page.goto("./");
    await sendPrompt(page, "never");
    const offlineNote = page.locator(".toast").filter({ hasText: "Ready to work offline" });
    await expect(offlineNote).toBeVisible({ timeout: 15_000 });
    await expect(page.locator(".toast")).toHaveCount(1);
    await expect(offlineNote).toHaveCount(0, { timeout: 10_000 });
    await expect(offer(page)).toBeVisible();
    await expect(page.locator(".toast")).toHaveCount(1);
  });
});

test.describe("in an app's built-in browser (Facebook on Android)", () => {
  test.use({ userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/500.0.0.0;]" });

  test("no Home offer; the sheet from the menu says to open the page in the phone's own browser first", async ({ page }) => {
    await openHome(page);
    await sendPrompt(page, "never");
    await page.waitForTimeout(500);
    await expect(offer(page)).toHaveCount(0);
    await tapInstall(page);
    await expect(sheet(page).locator("[data-install-steps]")).toHaveAttribute("data-install-steps", "in-app");
    await expect(sheet(page)).toContainText("Chrome on Android");
    await expect(sheet(page)).not.toContainText("Add to Home");
  });
});

test.describe("install: accessibility and fit", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`axe on the offer and the sheet (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await openHome(page);
      await sendPrompt(page, "never");
      await expect(offer(page)).toBeVisible();
      await page.waitForTimeout(400); // the note's entrance is over
      const onOffer = await new AxeBuilder({ page }).include(".toast--offer").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(onOffer.violations).toEqual([]);
      for (const button of await offer(page).getByRole("button").all()) {
        const box = await button.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
        expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
      }
      await offer(page).getByRole("button", { name: "Install", exact: true }).click();
      await expect(sheet(page)).toBeVisible();
      await page.waitForTimeout(600); // the sheet's entrance is over
      const onSheet = await new AxeBuilder({ page }).include('dialog[data-dialog="install"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(onSheet.violations).toEqual([]);
    });
  }

  test.describe("on a 320 px phone", () => {
    test.use({ viewport: { width: 320, height: 640 } });
    for (const lang of app.languages) {
      test(`${lang}: the offer and the sheet fit, nothing scrolls sideways`, async ({ page }) => {
        await openHome(page, `./${languagePath(app, lang)}`);
        await sendPrompt(page, "never");
        await expect(offer(page)).toBeVisible();
        const box = await offer(page).boundingBox();
        expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= 320).toBe(true);
        expect(await sideways(page)).toBe(0);
        await offer(page).getByRole("button").first().click();
        await expect(sheet(page)).toBeVisible();
        expect(await sheet(page).evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
        expect(await sideways(page)).toBe(0);
      });
    }
  });

  test("on a 360 px phone the offer stays off Home's tools (the shipped ones: production build)", async ({ page, baseURL }) => {
    await serveProductionBuild(page, baseURL);
    await page.setViewportSize({ width: 360, height: 740 });
    await openHome(page);
    await sendPrompt(page, "never");
    await expect(offer(page)).toBeVisible();
    await page.waitForTimeout(400);
    const note = await offer(page).boundingBox();
    for (const card of await page.locator("[data-card]").all()) {
      const tile = await card.boundingBox();
      if (note === null || tile === null) continue;
      const overlaps = note.x < tile.x + tile.width && tile.x < note.x + note.width && note.y < tile.y + tile.height && tile.y < note.y + note.height;
      expect(overlaps, await card.getAttribute("data-card") ?? "").toBe(false);
    }
  });
});

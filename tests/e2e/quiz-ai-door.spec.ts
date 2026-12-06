import { expect, test, type Locator, type Page } from "@playwright/test";
import { dialog, moreOptions, onlyCopy, status } from "./support/ai.ts";
import { axe, root, screen } from "./support/quiz-ux.ts";

// "Make a quiz with AI" as a one-step door (0.52.0, design research 2026-12-05 Top 10 #3 and #6): Topic with topic
// ideas, who plays and one filled button in the first view; every other choice under "More options", closed, with a
// line of what it holds. A topic idea on Home opens the door with its topic, and stores nothing until the person acts.

/** The kept choices of the AI forms (storage/ai-prefs.ts), or `null` before any was kept. */
const keptWishes = (page: Page): Promise<string | null> => page.evaluate(() => localStorage.getItem("quizzard-quiz:v1:ai.wishes"));

async function openDoor(page: Page, address = "#/quiz"): Promise<void> {
  await page.goto(address);
  await screen(page, "library").waitFor();
  await root(page).locator("[data-ai-open-quiz]").click();
  await expect(dialog(page)).toBeVisible();
}

/** The parts of the first view: Topic, its six ideas, who plays, "Copy and open" and the closed "More options". */
function firstView(page: Page): { readonly topic: Locator; readonly ideas: Locator; readonly who: Locator; readonly go: Locator; readonly more: Locator } {
  return {
    topic: dialog(page).locator("[data-ai-topic]"),
    ideas: dialog(page).locator("[data-ai-idea]"),
    who: dialog(page).getByRole("radiogroup", { name: /Who plays|Кой играе/ }),
    go: dialog(page).locator("[data-ai-copy]"),
    more: dialog(page).locator("[data-ai-more]"),
  };
}

test.describe("the AI door", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "the clipboard is read and written here: Chromium grants it to the test");
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("the first view is Topic (focused), six ideas, who plays and one filled button; the rest waits closed under More options", async ({ page }) => {
    await openDoor(page);
    const view = firstView(page);
    await expect(view.topic).toBeFocused();
    await expect(view.ideas).toHaveCount(6);
    await expect(view.who.getByRole("radio")).toHaveCount(4);
    await expect(view.who.getByRole("radio", { name: "Friends" })).toBeChecked();
    await expect(view.go).toHaveText("Copy and open ChatGPT");
    // One filled button in the door; the paste step after it keeps its own ("Make the quiz").
    await expect(dialog(page).locator(".quiz-ai-door .button--primary:visible")).toHaveCount(1);
    await expect(view.more).toHaveAttribute("aria-expanded", "false");
    await expect(view.more).toHaveText(/^More options\s*3 rounds × 6 questions · Medium · English · ChatGPT$/);
    for (const hidden of ["[data-ai-rounds]", "[data-ai-language]", "[data-ai-pictures]", '[data-ai-assistant="other"]', "[data-ai-extra]"]) await expect(dialog(page).locator(hidden)).toBeHidden();
    await axe(page, "the AI door, closed (light)");
    await page.emulateMedia({ colorScheme: "dark" });
    await axe(page, "the AI door, closed (dark)");
    // Opened: every choice is there, the line of what it holds goes, and a change shows in the line once closed again.
    await view.more.click();
    await expect(view.more).toHaveAttribute("aria-expanded", "true");
    await expect(dialog(page).locator("[data-ai-more-summary]")).toBeHidden();
    await expect(dialog(page).locator("[data-ai-rounds]")).toBeVisible();
    await axe(page, "the AI door, More options open (dark)");
    await page.emulateMedia({ colorScheme: "light" });
    await axe(page, "the AI door, More options open (light)");
    await dialog(page).locator("[data-ai-rounds]").selectOption("4");
    await dialog(page).locator("[data-ai-per-round]").selectOption("8");
    await dialog(page).locator('[data-ai-assistant="claude"]').click();
    await view.more.click();
    await expect(view.more).toHaveText(/4 rounds × 8 questions · Medium · English · Claude$/);
    await expect(view.go).toHaveText("Copy and open Claude");
  });

  test("on a 360 px phone Topic, the ideas, who plays and the button fit the first screen, in English and in Bulgarian", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    for (const address of ["#/quiz", "?lang=bg#/quiz"]) {
      await openDoor(page, address);
      // Measured in the app's own font: its Cyrillic faces come a moment after the window, and a fallback is wider.
      const words = (await firstView(page).go.textContent()) ?? "";
      await expect.poll(() => page.evaluate((text) => ["400", "600", "700"].every((weight) => document.fonts.check(`${weight} 16px Manrope`, text)), words)).toBe(true);
      const view = firstView(page);
      for (const idea of await view.ideas.all()) await expect(idea).toBeInViewport({ ratio: 1 });
      expect(await dialog(page).locator(".quiz-ai-body").evaluate((body) => body.scrollTop)).toBe(0);
      await page.keyboard.press("Escape");
    }
  });

  test("who plays is a radio group: a press or the arrow keys choose, the full list under More options follows, the prompt says it", async ({ page }) => {
    await openDoor(page);
    const { who } = firstView(page);
    await who.getByRole("radio", { name: "Kids" }).check();
    await moreOptions(page);
    await expect(dialog(page).locator("[data-ai-audience]")).toHaveValue("children");
    // Keys: one Tab stop, the arrows move the choice (native radios).
    await who.getByRole("radio", { name: "Kids" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(who.getByRole("radio", { name: "Family" })).toBeChecked();
    await expect(who.getByRole("radio", { name: "Family" })).toBeFocused();
    await expect(dialog(page).locator("[data-ai-audience]")).toHaveValue("family");
    // A choice the row does not show (teenagers) leaves no tile chosen.
    await dialog(page).locator("[data-ai-audience]").selectOption("teens");
    await expect(who.getByRole("radio", { checked: true })).toHaveCount(0);
    await dialog(page).locator("[data-ai-audience]").selectOption("experts");
    await expect(who.getByRole("radio", { name: "Quiz fans" })).toBeChecked();
    await onlyCopy(page);
    await dialog(page).locator("[data-ai-copy]").click();
    await expect(status(page)).toHaveText("Copied. Paste them into your assistant and send them.");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("- Players: keen quiz players who like it hard; difficulty: medium");
    // Kept for the next window.
    await page.keyboard.press("Escape");
    await root(page).locator("[data-ai-open-quiz]").click();
    await expect(firstView(page).who.getByRole("radio", { name: "Quiz fans" })).toBeChecked();
  });

  test("a topic idea fills Topic and sends nothing; it is kept like a typed topic", async ({ page }) => {
    await openDoor(page);
    const { topic, ideas } = firstView(page);
    const idea = ideas.nth(2);
    const words = await idea.textContent();
    await idea.click();
    await expect(topic).toHaveValue(words ?? "missing");
    await expect(status(page)).toHaveCount(0);
    // No instructions went out: the job they would be given for is not written (the clipboard is shared with other workers).
    expect(await page.evaluate(() => localStorage.getItem("quizzard-quiz:v1:ai.lastJob"))).toBeNull();
    await page.keyboard.press("Escape");
    await root(page).locator("[data-ai-open-quiz]").click();
    await expect(firstView(page).topic).toHaveValue(words ?? "missing");
  });

  test("the ideas are the Bulgarian list in Bulgarian, and the Bulgarian summary counts in Bulgarian", async ({ page }) => {
    await openDoor(page, "?lang=bg#/quiz");
    const { ideas, more } = firstView(page);
    await expect(ideas).toHaveCount(6);
    for (const idea of await ideas.all()) await expect(idea).toHaveText(/^[А-Яа-я ,-]+$/);
    await expect(more).toHaveText(/^Още настройки\s*3 рунда × 6 въпроса · Средно · Български · ChatGPT$/);
  });
});

test.describe("topic ideas on Home", () => {
  test("an idea opens the AI door with its topic and stores nothing until the person acts", async ({ page }) => {
    await page.goto("./");
    const idea = page.locator(".launcher-item--hero [data-idea]").first();
    await expect(idea).toHaveText("Movies");
    await idea.click();
    await expect(dialog(page)).toBeVisible();
    await expect(firstView(page).topic).toHaveValue("Movies");
    await expect(screen(page, "library")).toBeVisible();
    expect(await keptWishes(page)).toBeNull();
    // Acting (a choice) keeps the topic like any other.
    await firstView(page).who.getByRole("radio", { name: "Family" }).check();
    await expect.poll(async () => JSON.parse((await keptWishes(page)) ?? "{}") as { topic?: string }).toMatchObject({ topic: "Movies" });
  });

  test("the Bulgarian ideas open the door in Bulgarian with their topic", async ({ page }) => {
    await page.goto("./?lang=bg");
    const idea = page.locator(".launcher-item--hero [data-idea]").last();
    await expect(idea).toHaveText("България");
    await idea.click();
    await expect(firstView(page).topic).toHaveValue("България");
    await expect(dialog(page).getByRole("heading", { name: "1. За какво е куизът?" })).toBeVisible();
  });
});

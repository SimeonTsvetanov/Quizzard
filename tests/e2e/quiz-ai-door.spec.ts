import { expect, test, type Locator, type Page } from "@playwright/test";
import { dialog, moreOptions, onlyCopy, status } from "./support/ai.ts";
import { axe, root, screen } from "./support/quiz-ux.ts";

// "Make a quiz with AI" as a one-step door (0.52.0, design research 2026-12-05 Top 10 #3 and #6): Topic with topic
// ideas, who plays, "More options" (closed, with a line of what it holds: every other choice) and last the one filled
// button, so the choices come before the button that copies them (Moni 2026-12-07). A topic idea on Home opens the door with its topic, and stores nothing until the person acts.

/** The kept choices of the AI forms (storage/ai-prefs.ts), or `null` before any was kept. */
const keptWishes = (page: Page): Promise<string | null> => page.evaluate(() => localStorage.getItem("quizzard-quiz:v1:ai.wishes"));

async function openDoor(page: Page, address = "#/quiz"): Promise<void> {
  await page.goto(address);
  await screen(page, "library").waitFor();
  await root(page).locator("[data-ai-open-quiz]").click();
  await expect(dialog(page)).toBeVisible();
}

/** The parts of the first view: Topic, its six ideas, who plays, the closed "More options" and "Copy and open". */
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
    await expect(view.who.getByRole("radio")).toHaveCount(6);
    await expect(view.who.getByRole("radio", { name: "Friends" })).toBeChecked();
    await expect(view.go).toHaveText("Copy and open ChatGPT");
    // One filled button in the door; the paste step after it keeps its own ("Make the quiz").
    await expect(dialog(page).locator(".quiz-ai-door .button--primary:visible")).toHaveCount(1);
    await expect(view.more).toHaveAttribute("aria-expanded", "false");
    await expect(view.more).toHaveText(/^More options\s*3 rounds × 6 questions · Medium · English · ChatGPT$/);
    // The choices come before the button that copies them, closed and open.
    const order = await dialog(page).evaluate((door) =>
      ["[data-ai-who]", "[data-ai-more]", "[data-ai-more-panel]", "[data-ai-copy]"].map((hook) => [...door.querySelectorAll("*")].indexOf(door.querySelector(hook) ?? door)),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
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
    const above = async (one: Locator, other: Locator): Promise<boolean> => ((await one.boundingBox())?.y ?? 0) < ((await other.boundingBox())?.y ?? 0);
    expect(await above(dialog(page).locator("[data-ai-rounds]"), view.go)).toBe(true);
    await dialog(page).locator("[data-ai-rounds]").selectOption("4");
    await dialog(page).locator("[data-ai-per-round]").selectOption("8");
    await dialog(page).locator('[data-ai-assistant="claude"]').click();
    await view.more.click();
    await expect(view.more).toHaveText(/4 rounds × 8 questions · Medium · English · Claude$/);
    await expect(view.go).toHaveText("Copy and open Claude");
  });

  test("on a 360 px phone Topic, the ideas and who plays fit the first screen, and from 390 × 844 the button too, in English and in Bulgarian", async ({ page }) => {
    for (const [width, height, address] of [[360, 640, "#/quiz"], [360, 640, "?lang=bg#/quiz"], [390, 844, "#/quiz"], [390, 844, "?lang=bg#/quiz"]] as const) {
      await page.setViewportSize({ width, height });
      await openDoor(page, address);
      // Measured in the app's own font: its Cyrillic faces come a moment after the window, and a fallback is wider.
      const words = (await firstView(page).go.textContent()) ?? "";
      await expect.poll(() => page.evaluate((text) => ["400", "600", "700"].every((weight) => document.fonts.check(`${weight} 16px Manrope`, text)), words)).toBe(true);
      const view = firstView(page);
      for (const idea of await view.ideas.all()) await expect(idea).toBeInViewport({ ratio: 1 });
      await expect(view.who).toBeInViewport({ ratio: 1 });
      // More options comes before the button (Moni 2026-12-07): on the smallest phone the button is a short scroll away.
      if (height > 640) await expect(view.go).toBeInViewport({ ratio: 1 });
      expect(await dialog(page).locator(".quiz-ai-body").evaluate((body) => body.scrollTop)).toBe(0);
      await page.keyboard.press("Escape");
    }
  });

  test("who plays is one radio group with every choice in the list's words — More options has no second one (B-09); the arrow keys choose, the prompt says it", async ({ page }) => {
    await openDoor(page);
    const { who } = firstView(page);
    // One "Who plays" in the door: the six choices of the form, in its words (audit 2026-12-11: four tiles and a list
    // of six, with other words, both named "Who plays").
    const names = ["Friends", "Colleagues", "Family, with children", "Children, 8–12", "Teenagers", "Quiz fans"];
    for (const name of names) await expect(who.getByRole("radio", { name })).toHaveCount(1);
    await moreOptions(page);
    await expect(dialog(page).getByText("Who plays", { exact: true })).toHaveCount(1);
    await expect(dialog(page).locator("[data-ai-audience]")).toHaveCount(0);
    // Keys: one Tab stop, the arrows move the choice (native radios).
    await who.getByRole("radio", { name: "Children, 8–12" }).check();
    await who.getByRole("radio", { name: "Children, 8–12" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(who.getByRole("radio", { name: "Teenagers" })).toBeChecked();
    await expect(who.getByRole("radio", { name: "Teenagers" })).toBeFocused();
    await who.getByRole("radio", { name: "Quiz fans" }).check();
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

test.describe("a link with a topic (#/quiz?topic=…)", () => {
  test("opens the AI door with its topic and stores nothing until the person acts", async ({ page }) => {
    await page.goto("./#/quiz?topic=Movies");
    await expect(dialog(page)).toBeVisible();
    await expect(firstView(page).topic).toHaveValue("Movies");
    await expect(screen(page, "library")).toBeVisible();
    expect(await keptWishes(page)).toBeNull();
    // Acting (a choice) keeps the topic like any other.
    await firstView(page).who.getByRole("radio", { name: "Family" }).check();
    await expect.poll(async () => JSON.parse((await keptWishes(page)) ?? "{}") as { topic?: string }).toMatchObject({ topic: "Movies" });
  });

  // A reload of the same entry — an update at a quiet moment or on a move inside the tool (DECISIONS 2026-12-15), the
  // phone discarding a hidden page — and the creator's later entries, which keep the address, open nothing again.
  test("opens the door once: closed, a reload of the same entry does not open it again", async ({ page }) => {
    await page.goto("./#/quiz?topic=Movies");
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toBeHidden();
    await page.reload();
    await expect(screen(page, "library")).toBeVisible();
    await page.waitForTimeout(1_000); // the door would have opened by now (it does at once on the first load)
    await expect(dialog(page)).toBeHidden();
    expect(new URL(page.url()).hash).toBe("#/quiz?topic=Movies");
  });

  test("in Bulgarian it opens the door in Bulgarian with its topic", async ({ page }) => {
    await page.goto(`./?lang=bg#/quiz?topic=${encodeURIComponent("България")}`);
    await expect(firstView(page).topic).toHaveValue("България");
    await expect(dialog(page).getByRole("heading", { name: "1. За какво е куизът?" })).toBeVisible();
  });
});

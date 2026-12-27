import { expect, test, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Answer sheet (SPEC F16): a team's own answers and points, round by round, on one app screen. The
// arithmetic is unit tested (miniapps/sheet/packages/miniapp/test/game.test.ts); here: what a person
// does on the screen.
const KEY = "quizzard-sheet:v1:game";
const root = (page: Page) => page.locator('[data-miniapp="sheet"]');
const total = (page: Page) => root(page).locator("[data-total]");
const round = (page: Page) => root(page).locator("[data-round]");
const roundPoints = (page: Page) => round(page).locator("[data-round-points]");
const rows = (page: Page) => round(page).locator(".sheet-row");
const tab = (page: Page, n: number) => root(page).locator(`[data-tab="${String(n - 1)}"]`);
const answer = (row: Locator) => row.locator(".sheet-answer");
const clearGame = (page: Page) =>
  page.getByRole("banner").getByRole("button", { name: "Clear game" });
const saved = (page: Page) =>
  page.evaluate(
    (key) =>
      JSON.parse(localStorage.getItem(key) ?? "null") as {
        rounds: {
          name: string;
          points: number;
          bonus: number;
          questions: { text: string; mark: string; points: number | null }[];
        }[];
      } | null,
    KEY,
  );

async function open(page: Page): Promise<void> {
  await page.goto("./#/sheet");
  await expect(rows(page)).toHaveCount(1);
}

const addLine = (page: Page) => round(page).getByRole("button", { name: "Add an answer" });
/** The writing panel of a touch screen (Moni 2026-12-13): a tap on an answer opens it over the keyboard. */
const pad = (page: Page) => root(page).locator("dialog.sheet-pad");
const padText = (page: Page) => pad(page).locator("textarea");

/**
 * Opens a line for writing and returns where the letters go: the line itself on a desktop, the writing panel on a
 * touch screen (its lines only open the panel there).
 */
async function writeIn(page: Page, row: Locator): Promise<Locator> {
  await answer(row).click();
  const usesPad = await answer(row).evaluate((box: HTMLTextAreaElement) => box.readOnly);
  return usesPad ? padText(page) : answer(row);
}

/** Checks that line `index` (0-based) is being written: its own box has the caret, or the panel is on it. */
async function expectWriting(page: Page, index: number): Promise<void> {
  if (!(await pad(page).isVisible())) {
    await expect(answer(rows(page).nth(index))).toBeFocused();
    return;
  }
  await expect(pad(page).getByRole("heading")).toHaveText(new RegExp(`· Answer ${String(index + 1)}$`));
  await expect(padText(page)).toBeFocused();
}

/**
 * Goes to the next answer the way the device does: Enter in a line written in place, "Next" in the writing panel —
 * where Enter starts a new line of the same answer (Moni 2026-12-13).
 */
async function goOn(page: Page, box: Locator): Promise<void> {
  if (await pad(page).isVisible()) await pad(page).getByRole("button", { name: "Next" }).click();
  else await box.press("Enter");
}

/** Closes the writing panel with "Done" when it is open. */
async function closePad(page: Page): Promise<void> {
  if (!(await pad(page).isVisible())) return;
  await pad(page).locator("[data-pad-done]").click();
  await expect(pad(page)).toBeHidden();
}

/**
 * Writes an answer on line `index` (0-based), adding the line with "+" when it is not there yet, and marks it. On a
 * touch screen "+" opens the panel for the new line, else a tap on the line does.
 */
async function write(
  page: Page,
  index: number,
  text: string,
  mark?: "right" | "wrong",
): Promise<void> {
  if ((await rows(page).count()) <= index) await addLine(page).click();
  const row = rows(page).nth(index);
  const box = (await pad(page).isVisible()) ? padText(page) : await writeIn(page, row);
  await box.fill(text);
  await closePad(page);
  if (mark) await row.locator(`[data-mark-button="${mark}"]`).click();
}

test("opens from Home with round 1 ready: one empty line, total 0, nothing to clear", async ({
  page,
}) => {
  await page.goto("./");
  await page.locator('[data-card="sheet"]').click();
  await expect(page).toHaveURL(/#\/sheet$/);
  await expect(total(page)).toHaveText("0");
  await expect(round(page).getByRole("heading")).toHaveText("Round 1");
  await expect(rows(page)).toHaveCount(1);
  await expect(tab(page, 1)).toHaveAttribute("aria-current", "true");
  await expect(clearGame(page)).toBeHidden();
  expect(await saved(page)).toBeNull();
});

test("it is one screen: on a phone the page itself does not scroll, a long round scrolls inside its card", async ({
  page,
  isMobile,
}) => {
  await open(page);
  for (let index = 0; index < 14; index += 1) {
    await write(page, index, `Answer ${String(index + 1)}`);
  }
  // Desktop pages end with the site footer, so only phones are a single fixed screen.
  if (isMobile) {
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight),
    ).toBeLessThanOrEqual(1);
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  const scroll = round(page).locator("[data-scroll]");
  expect(await scroll.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(
    true,
  );
  // Playwright centres a control it is about to click, which also scrolls a desktop page towards its footer; a
  // person typing does not scroll the page (measured: scrollY stays 0). Back to the top before looking at the bar.
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await expect(total(page)).toBeInViewport();
  await expect(tab(page, 1)).toBeInViewport();
  await expect(roundPoints(page)).toBeInViewport();
  // No row is wider than the card: the last control of a line is fully on screen once the line is.
  await rows(page).nth(13).scrollIntoViewIfNeeded();
  await expect(rows(page).nth(13).getByLabel("Points for question 14")).toBeInViewport({
    ratio: 1,
  });
});

test("lines are added only with “+”, or Enter / Next on the last line; right answers count 1 point, wrong ones 0", async ({
  page,
}) => {
  await open(page);
  // On a touch screen the letters go into the writing panel (Moni 2026-12-13), on a desktop into the line.
  const first = await writeIn(page, rows(page).nth(0));
  await first.fill("Paris");
  await expect(rows(page)).toHaveCount(1); // writing adds nothing by itself
  await goOn(page, first);
  await expect(rows(page)).toHaveCount(2);
  await expectWriting(page, 1);
  await page.keyboard.type("1066");
  await closePad(page);
  await addLine(page).click();
  await expect(rows(page)).toHaveCount(3);
  await expectWriting(page, 2);
  await closePad(page);
  // Enter (Next) in the middle only moves on.
  await goOn(page, await writeIn(page, rows(page).nth(0)));
  await expectWriting(page, 1);
  await expect(rows(page)).toHaveCount(3);
  await closePad(page);
  await rows(page).nth(0).getByRole("button", { name: "Right" }).click();
  await rows(page).nth(1).getByRole("button", { name: "Wrong" }).click();
  await expect(total(page)).toHaveText("1");
  await expect(round(page).locator("[data-round-meta]")).toHaveText("1 of 2 right");
  await expect(rows(page).nth(0).getByRole("button", { name: "Right" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // A second tap takes the mark back.
  await rows(page).nth(0).getByRole("button", { name: "Right" }).click();
  await expect(total(page)).toHaveText("0");
  await expect(round(page).locator("[data-round-meta]")).toHaveText("0 of 1 right");
});

test("marking never adds a line, and the lines are there again after a reload exactly as they were", async ({
  page,
}) => {
  await open(page);
  await write(page, 0, "Paris", "right");
  await write(page, 1, "1066", "wrong");
  await write(page, 2, "", "wrong"); // a question the team left unanswered
  await expect(rows(page)).toHaveCount(3);
  await expect(round(page).locator("[data-round-meta]")).toHaveText("1 of 3 right");
  await expect.poll(async () => (await saved(page))?.rounds[0]?.questions.length).toBe(3);
  await page.reload();
  await expect(rows(page)).toHaveCount(3);
  await expect(round(page).locator("[data-round-meta]")).toHaveText("1 of 3 right");
});

test("the number at the end of a line is what the line brings: typing one makes the line count, a wrong line shows 0", async ({
  page,
}) => {
  await open(page);
  await round(page).getByLabel("A right answer gives").fill("3");
  await write(page, 0, "Cow 1", "right");
  await write(page, 1, "Cow 2", "wrong");
  await write(page, 2, "Cow 3", "right");
  const second = rows(page).nth(1).getByLabel("Points for question 2");
  await expect(second).toHaveValue("0");
  await expect(total(page)).toHaveText("6");
  // Moni 2026-11-23: he typed 6 on a line marked wrong and expected it to count.
  await second.fill("6");
  await expect(rows(page).nth(1).getByRole("button", { name: "Right" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(rows(page).nth(1).getByRole("button", { name: "Wrong" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(total(page)).toHaveText("12");
  // Marking it wrong again shows 0 and takes its points out; marking it right brings the 6 back.
  await second.blur();
  await rows(page).nth(1).getByRole("button", { name: "Wrong" }).click();
  await expect(second).toHaveValue("0");
  await expect(total(page)).toHaveText("6");
  await rows(page).nth(1).getByRole("button", { name: "Right" }).click();
  await expect(second).toHaveValue("6");
  await expect(total(page)).toHaveText("12");
  // Typing 0 is the same as marking the line wrong.
  await rows(page).nth(0).getByLabel("Points for question 1").fill("0");
  await expect(rows(page).nth(0).getByRole("button", { name: "Wrong" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(total(page)).toHaveText("9");
});

test("a round can give other points per right answer; a question changed by hand keeps its own", async ({
  page,
}) => {
  await open(page);
  await write(page, 0, "Paris", "right");
  await write(page, 1, "The Nile", "right");
  await write(page, 2, "Napoleon", "right");
  await rows(page).nth(1).getByLabel("Points for question 2").fill("0,5");
  await expect(total(page)).toHaveText("2.5");
  await round(page).getByLabel("A right answer gives").fill("2");
  await expect(total(page)).toHaveText("4.5");
  await expect(rows(page).nth(0).getByLabel("Points for question 1")).toHaveValue("2");
  await expect(rows(page).nth(1).getByLabel("Points for question 2")).toHaveValue("0.5");
  await addLine(page).click();
  await closePad(page); // a touch screen opens the writing panel for the new line
  await expect(rows(page).nth(3).getByLabel("Points for question 4")).toHaveValue("2"); // a new line too
  // Typing the round's own value takes the exception away again.
  await rows(page).nth(1).getByLabel("Points for question 2").fill("2");
  await expect(total(page)).toHaveText("6");
  await round(page).getByLabel("A right answer gives").fill("1");
  await expect(total(page)).toHaveText("3");
  await expect.poll(async () => (await saved(page))?.rounds[0]?.points).toBe(1);
});

test("bonus points, also with a minus, change the round and the total; what is not a number is not kept", async ({
  page,
}) => {
  await open(page);
  await write(page, 0, "Paris", "right");
  await round(page).getByLabel("Bonus points").fill("1");
  await expect(total(page)).toHaveText("2");
  await round(page).getByLabel("Bonus points").fill("-2");
  await expect(total(page)).toHaveText("-1");
  await expect(roundPoints(page)).toHaveText("-1");
  const worth = rows(page).nth(0).getByLabel("Points for question 1");
  await worth.fill("abc");
  await worth.blur();
  await expect(worth).toHaveValue("1");
  await expect(total(page)).toHaveText("-1");
});

test("“+” starts the next round ready to write; the tabs show each round's points and switch between them", async ({
  page,
}) => {
  await open(page);
  await round(page).getByLabel("Name of round 1 (optional)").fill("History");
  await write(page, 0, "Paris", "right");
  await write(page, 1, "1066", "right");
  await root(page).getByRole("button", { name: "New round" }).click();
  await expect(round(page).getByRole("heading")).toHaveText("Round 2");
  await expect(answer(rows(page).nth(0))).toBeFocused();
  await expect(round(page).getByLabel("A right answer gives")).toHaveValue("1");
  await write(page, 0, "ABBA", "right");
  await expect(total(page)).toHaveText("3");
  await expect(tab(page, 1)).toHaveAccessibleName("Round 1 2 points");
  await expect(tab(page, 2)).toHaveAttribute("aria-current", "true");
  // Back to round 1 to fix an answer.
  await tab(page, 1).click();
  await expect(round(page).getByRole("heading")).toHaveText("Round 1");
  await expect(tab(page, 1)).toBeFocused(); // the redraw must not drop the focus to <body>
  await expect(round(page).getByLabel("Name of round 1 (optional)")).toHaveValue("History");
  await rows(page).nth(1).getByRole("button", { name: "Wrong" }).click();
  await expect(total(page)).toHaveText("2");
  await expect(tab(page, 1)).toHaveAccessibleName("Round 1 1 points");
});

test("the game is saved and is there after a reload and after going Home and back", { tag: "@key" }, async ({
  page,
}) => {
  await open(page);
  await write(page, 0, "Paris", "right");
  await rows(page).nth(0).getByLabel("Points for question 1").fill("2");
  await expect
    .poll(async () => (await saved(page))?.rounds[0]?.questions)
    .toEqual([{ text: "Paris", mark: "right", points: 2 }]);
  await page.reload();
  await expect(answer(rows(page).nth(0))).toHaveValue("Paris");
  await expect(total(page)).toHaveText("2");
  // Typing is saved on the way out, without waiting for the timer.
  await write(page, 1, "Rome");
  await page.getByRole("banner").getByRole("button", { name: "Back", exact: true }).click();
  await expect(clearGame(page)).toHaveCount(0); // the header button leaves with the screen
  await page.locator('[data-card="sheet"]').click();
  await expect(answer(rows(page).nth(1))).toHaveValue("Rome");
});

// Moni 2026-12-13: "when it is emptied it stays, empty — it must not remove the whole line". Until then Backspace on an
// empty line removed it; lines now go only with "Remove answers".
test("Backspace in an emptied line keeps the line; the lines after it stay where they are", async ({ page }) => {
  await open(page);
  await write(page, 0, "one");
  await write(page, 1, "two");
  await write(page, 2, "three");
  const box = await writeIn(page, rows(page).nth(1));
  await box.fill("");
  await box.press("Backspace");
  await box.press("Backspace");
  await expect(rows(page)).toHaveCount(3);
  await expect(answer(rows(page).nth(1))).toHaveValue("");
  await expect(answer(rows(page).nth(2))).toHaveValue("three");
  await expect(box).toBeFocused();
  await expect.poll(async () => (await saved(page))?.rounds[0]?.questions.map((line) => line.text)).toEqual(["one", "", "three"]);
});

// Moni 2026-12-13: "tapping the answer field opens a whole space for writing above the keyboard … like a text area".
test("a touch screen writes in a panel over the keyboard: Next goes on, Done, the backdrop, Esc and Back close it", async ({
  page,
  isMobile,
}) => {
  await open(page);
  if (!isMobile) {
    await answer(rows(page).nth(0)).click(); // a desktop types in the line itself, as before
    await expect(answer(rows(page).nth(0))).toBeFocused();
    await expect(pad(page)).toHaveCount(0);
    return;
  }
  await answer(rows(page).nth(0)).tap();
  await expect(pad(page)).toBeVisible();
  await expect(pad(page).getByRole("heading")).toHaveText("Round 1 · Answer 1");
  await expect(padText(page)).toBeFocused();
  await expect(pad(page)).toBeInViewport({ ratio: 1 });
  const box = await pad(page).boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeCloseTo(page.viewportSize()?.height ?? 0, 0); // docked at the bottom
  // The line behind follows every key, and it is saved.
  await page.keyboard.type("Par");
  await expect(answer(rows(page).nth(0))).toHaveValue("Par");
  await page.keyboard.type("is");
  await expect(answer(rows(page).nth(0))).toHaveValue("Paris");
  await expect.poll(async () => (await saved(page))?.rounds[0]?.questions[0]?.text).toBe("Paris");
  // "Next" on the last line adds one (Enter starts a new line of the answer since Moni 2026-12-13: its own test below);
  // a pasted line break stays.
  await pad(page).getByRole("button", { name: "Next" }).tap();
  await expect(rows(page)).toHaveCount(2);
  await expect(pad(page).getByRole("heading")).toHaveText("Round 1 · Answer 2");
  await expect(padText(page)).toHaveValue("");
  await padText(page).fill("Rome\nLondon");
  await expect(answer(rows(page).nth(1))).toHaveValue("Rome\nLondon");
  await pad(page).getByRole("button", { name: "Next" }).tap();
  await expect(rows(page)).toHaveCount(3);
  await expect(pad(page).getByRole("heading")).toHaveText("Round 1 · Answer 3");
  await expect(padText(page)).toBeFocused();
  // A tap on the dimmed sheet closes it; the focus goes back to the line, which does not open the panel again.
  await page.touchscreen.tap(20, 20);
  await expect(pad(page)).toBeHidden();
  await expect(answer(rows(page).nth(2))).toBeFocused();
  // Esc and the phone's Back close it too, and the tool stays open.
  await answer(rows(page).nth(0)).tap();
  await expect(padText(page)).toHaveValue("Paris");
  await page.keyboard.press("Escape");
  await expect(pad(page)).toBeHidden();
  await answer(rows(page).nth(1)).tap();
  await expect(pad(page)).toBeVisible();
  await page.goBack();
  await expect(pad(page)).toBeHidden();
  await expect(page).toHaveURL(/#\/sheet$/);
  await expect(rows(page)).toHaveCount(3);
  await answer(rows(page).nth(1)).tap();
  await pad(page).getByRole("button", { name: "Done" }).tap();
  await expect(pad(page)).toBeHidden();
  await expect(answer(rows(page).nth(1))).toBeFocused();
  // Back now leaves the tool: the panel left no entry behind.
  await page.goBack();
  await expect(page.locator('[data-card="sheet"]')).toBeVisible();
});

/** How many of the tool's own history entries lie under the current one: 1 on the open panel's entry. */
const subDepth = (page: Page) =>
  page.evaluate(() => {
    const state: unknown = history.state;
    const depth: unknown = typeof state === "object" && state !== null ? Reflect.get(state, "quizzardSub") : undefined;
    return typeof depth === "number" ? depth : 0;
  });
const homeCard = (page: Page) => page.locator('[data-card="sheet"]');

// Code review 2026-12-13: Done steps back over the panel's entry, and a tap on another line before that step had landed
// pushed the new panel's entry where the step then took it away — and the landing closed the new panel at once.
test("Done and at once a tap on another line: the panel is on that line, one Back closes it and the tool stays", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "the writing panel is a touch screen's");
  await open(page);
  await write(page, 0, "one");
  await write(page, 1, "two");
  await expect.poll(() => subDepth(page)).toBe(0);
  const entries = await page.evaluate(() => history.length);
  await answer(rows(page).nth(0)).tap();
  await expect(pad(page)).toBeVisible();
  const withPanel = await page.evaluate(() => history.length); // the same when it took the place of a closed panel's entry
  expect(withPanel).toBeLessThanOrEqual(entries + 1);
  // Both in one task, so the tap surely comes before the step lands: on a slow phone a step takes long enough for a finger.
  await page.evaluate(() => {
    document.querySelector<HTMLElement>("[data-pad-done]")?.click();
    document.querySelectorAll<HTMLElement>(".sheet-row .sheet-answer")[1]?.click();
  });
  await expect(pad(page).getByRole("heading")).toHaveText("Round 1 · Answer 2");
  await expect(padText(page)).toHaveValue("two");
  await expect.poll(() => subDepth(page)).toBe(1); // its own entry, written once the step has landed
  await expect(pad(page)).toBeVisible();
  expect(await page.evaluate(() => history.length)).toBe(withPanel); // one entry per open panel, never more
  await page.keyboard.type("!");
  await expect(answer(rows(page).nth(1))).toHaveValue("two!");
  await page.goBack();
  await expect(pad(page)).toBeHidden();
  await expect(page).toHaveURL(/#\/sheet$/);
  await expect(rows(page)).toHaveCount(2);
  await page.goBack();
  await expect(homeCard(page)).toBeVisible();
});

// Code review 2026-12-13: "Next" keeps the focus in the same box, so the new title was never read, and the sheet's own
// status lies outside the modal (inert). The panel has its own; the first opening is read by the dialog's name.
test("Next says the line the panel moved to; the first opening says nothing more", async ({ page, isMobile }) => {
  test.skip(!isMobile, "the writing panel is a touch screen's");
  await open(page);
  await answer(rows(page).nth(0)).tap();
  // By its attribute, not its role: a toast that arrives while the panel is open puts its own status region into the
  // dialog (ui/toast.ts), as "Ready to work offline" did on the CI runner (run 49137534648).
  const status = pad(page).locator("[data-pad-status]");
  await expect(status).toHaveText("");
  await pad(page).getByRole("button", { name: "Next" }).tap();
  await expect(status).toHaveText("Round 1 · Answer 2");
  await pad(page).getByRole("button", { name: "Next" }).tap();
  await expect(status).toHaveText("Round 1 · Answer 3");
  await closePad(page);
  await answer(rows(page).nth(1)).tap();
  await expect(status).toHaveText("");
});

// Code review 2026-12-13: a panel entry left by a reload, or by leaving the tool with the panel open, made one Back seem
// to do nothing. After a reload the panel is closed and the screen is the tool's first, so Back leaves the tool as from a
// fresh open: the mount steps off the old entry, and Forward onto it is stepped over.
test("a panel open at a reload leaves no entry behind: Back leaves the tool, Forward never stops on the old entry", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "the writing panel is a touch screen's");
  await open(page);
  await answer(rows(page).nth(0)).tap();
  await expect.poll(() => subDepth(page)).toBe(1);
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await expect(pad(page)).toBeHidden();
  await expect.poll(() => subDepth(page)).toBe(0);
  await page.goForward();
  await expect.poll(() => subDepth(page)).toBe(0);
  await expect(pad(page)).toBeHidden();
  await page.goBack();
  await expect(homeCard(page)).toBeVisible();
});

test("leaving with the panel open: the header's Back closes it first, Home leaves no entry; Back after a remount is one step", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "the writing panel is a touch screen's");
  await open(page);
  await answer(rows(page).nth(0)).tap();
  // The open panel is modal, so a finger cannot reach the header: the script presses its buttons as the code would.
  await page.locator("[data-back]").evaluate((button) => { (button as HTMLButtonElement).click(); });
  await expect(pad(page)).toBeHidden();
  await expect(page).toHaveURL(/#\/sheet$/);
  await expect.poll(() => subDepth(page)).toBe(0);
  await page.locator("[data-back]").tap();
  await expect(homeCard(page)).toBeVisible();
  // Home (the logo) with the panel open unmounts the tool over its entry; the tool opened again leaves with one Back.
  await homeCard(page).tap();
  await answer(rows(page).nth(0)).tap();
  await page.locator("[data-home-link]").evaluate((link) => { (link as HTMLAnchorElement).click(); });
  await expect(homeCard(page)).toBeVisible();
  await homeCard(page).tap();
  await expect(rows(page)).toHaveCount(1);
  await expect(pad(page)).toHaveCount(0);
  await page.goBack();
  await expect(homeCard(page)).toBeVisible();
  // Mounted again in place with the panel open (Settings' clear and import do that): its entry goes, and only once.
  await homeCard(page).tap();
  await answer(rows(page).nth(0)).tap();
  await expect.poll(() => subDepth(page)).toBe(1);
  await page.evaluate(() => {
    document.dispatchEvent(new Event("app:data-clearing"));
    document.dispatchEvent(new Event("app:data-cleared"));
  });
  await expect(rows(page)).toHaveCount(1);
  await expect.poll(() => subDepth(page)).toBe(0);
  await expect(page).toHaveURL(/#\/sheet$/);
  await page.goBack();
  await expect(homeCard(page)).toBeVisible();
});

// A touch screen's lines open the panel, a keyboard's take the caret: a 2-in-1 switches between them without a reload.
// Chromium's touch emulation turns `(pointer: coarse)` on and off (CDP), as folding a keyboard away does.
test("the lines follow the device: touch opens the panel (read only, with a hint), a mouse and keyboard write in place", async ({
  page,
  isMobile,
}) => {
  await open(page);
  await write(page, 1, "two");
  const cdp = await page.context().newCDPSession(page);
  const touch = (enabled: boolean) => cdp.send("Emulation.setTouchEmulationEnabled", { enabled, maxTouchPoints: 5 });
  const expectPad = async (isPad: boolean): Promise<void> => {
    for (const index of [0, 1]) {
      const box = answer(rows(page).nth(index));
      await expect(box).toHaveJSProperty("readOnly", isPad);
      if (isPad) {
        await expect(box).toHaveAccessibleDescription("Opens the writing panel");
        await expect(box).toHaveAttribute("aria-haspopup", "dialog");
      } else {
        await expect(box).not.toHaveAttribute("aria-describedby");
        await expect(box).not.toHaveAttribute("aria-haspopup");
      }
    }
  };
  await expectPad(isMobile);
  await touch(!isMobile);
  await expectPad(!isMobile);
  await touch(isMobile);
  await expectPad(isMobile);
  await expect(root(page).locator("#sheet-pad-hint")).toHaveCount(1); // one hint for every line
});

/** How an answer's text is drawn: blurred = its own colour gone and only its soft shadow left (sheet.css). */
const isBlurred = (field: Locator) =>
  field.evaluate((box) => {
    const style = getComputedStyle(box);
    return style.color === "rgba(0, 0, 0, 0)" && style.textShadow !== "none";
  });

// Moni 2026-12-13: an eye on the "Answers" line hides what was written, so a neighbour cannot read the phone.
test("the eye blurs every written answer of every round, keeps marks and points readable and is remembered", async ({
  page,
  isMobile,
}) => {
  await open(page);
  await write(page, 0, "Paris", "right");
  await write(page, 1, "");
  const eye = round(page).getByRole("button", { name: "Hide answers" });
  await expect(eye).toHaveAttribute("aria-pressed", "false");
  expect(await isBlurred(answer(rows(page).nth(0)))).toBe(false);
  await eye.click();
  await expect(eye).toHaveAttribute("aria-pressed", "true");
  expect(await isBlurred(answer(rows(page).nth(0)))).toBe(true);
  expect(await isBlurred(answer(rows(page).nth(1)))).toBe(false); // an empty line shows its placeholder
  expect(await isBlurred(rows(page).nth(0).getByLabel("Points for question 1"))).toBe(false);
  await expect(rows(page).nth(0).getByRole("button", { name: "Right" })).toHaveAttribute("aria-pressed", "true");
  // A reload or a new round never shows the answers by surprise; "Clear game" is about the game, not this choice.
  await page.reload();
  await expect(eye).toHaveAttribute("aria-pressed", "true");
  expect(await isBlurred(answer(rows(page).nth(0)))).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem("quizzard-sheet:v1:hidden"))).toBe("true");
  await clearGame(page).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Clear game" }).click();
  await expect(answer(rows(page).nth(0))).toHaveValue("");
  await expect(eye).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => localStorage.getItem("quizzard-sheet:v1:hidden"))).toBe("true");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(answer(rows(page).nth(0))).toHaveValue("Paris");
  expect(await isBlurred(answer(rows(page).nth(0)))).toBe(true);
  await root(page).getByRole("button", { name: "New round" }).click();
  await write(page, 0, "ABBA");
  await answer(rows(page).nth(0)).blur();
  expect(await isBlurred(answer(rows(page).nth(0)))).toBe(true);
  // The answer being written stays readable: the desktop's line, the phone's panel (the list behind stays blurred).
  await answer(rows(page).nth(0)).click();
  expect(await isBlurred(isMobile ? padText(page) : answer(rows(page).nth(0)))).toBe(false);
  if (isMobile) {
    expect(await isBlurred(answer(rows(page).nth(0)))).toBe(true);
    await closePad(page);
  }
  await eye.click();
  await expect(eye).toHaveAttribute("aria-pressed", "false");
  expect(await isBlurred(answer(rows(page).nth(0)))).toBe(false);
  expect(await page.evaluate(() => localStorage.getItem("quizzard-sheet:v1:hidden"))).toBeNull();
});

// Windows High Contrast paints every text in CanvasText and drops text shadows: hidden answers would be plain to read.
test("hidden answers stay unreadable with forced colours", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await open(page);
  await write(page, 0, "Paris", "right");
  await round(page).getByRole("button", { name: "Hide answers" }).click();
  expect(await isBlurred(answer(rows(page).nth(0)))).toBe(true);
  await round(page).getByRole("button", { name: "Hide answers" }).click();
  expect(await isBlurred(answer(rows(page).nth(0)))).toBe(false);
});

/** The handle of line `n` (1-based): its number, a button. */
const handle = (page: Page, n: number) => round(page).getByRole("button", { name: `Move answer ${String(n)}`, exact: true });
const texts = (page: Page) => rows(page).locator(".sheet-answer").evaluateAll((boxes) => boxes.map((box) => (box as HTMLTextAreaElement).value));
const numbers = (page: Page) => rows(page).locator(".sheet-number").allTextContents();

/**
 * Drags line `from`'s number (1-based) onto line `to`'s, a little past its middle: a mouse at once; a finger (real touch
 * events, so the browser makes touch pointer events of them) after holding it still for longer than the 350 ms hold.
 * `midway` runs halfway, with the line lifted under the pointer.
 */
async function dragLine(page: Page, isMobile: boolean, from: number, to: number, midway?: () => Promise<void>): Promise<void> {
  // The round panel fades up when it is drawn: measured during that, the handles are not where they end up.
  await page.evaluate(() =>
    Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((one) => one.finished.catch(() => undefined))),
  );
  const start = await handle(page, from).boundingBox();
  const end = await handle(page, to).boundingBox();
  if (start === null || end === null) throw new Error("no handle on screen");
  const x = start.x + start.width / 2;
  const [y0, y1] = [start.y + start.height / 2, end.y + end.height / 2 + (to > from ? 6 : -6)];
  // Right after a screen change the shell's view transition still lies over the page and takes the press.
  await expect.poll(() => page.evaluate((point) => document.elementFromPoint(point.x, point.y)?.closest(".sheet-number") != null, { x, y: y0 })).toBe(true);
  const path = Array.from({ length: 8 }, (_, step) => y0 + ((y1 - y0) * (step + 1)) / 8);
  const touch = isMobile ? await page.context().newCDPSession(page) : null;
  const moveTo = async (y: number): Promise<void> => {
    if (touch === null) await page.mouse.move(x, y);
    else await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
  };
  if (touch === null) {
    await page.mouse.move(x, y0);
    await page.mouse.down();
  } else {
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
    await page.waitForTimeout(450);
  }
  for (const y of path.slice(0, 4)) await moveTo(y);
  await midway?.();
  for (const y of path.slice(4)) await moveTo(y);
  if (touch === null) await page.mouse.up();
  else await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/** How many animation frames the Answer sheet's own code has asked for (counted by {@link countSheetFrames}). */
const sheetFrames = (page: Page) => page.evaluate(() => Number(Reflect.get(window, "sheetFrames") ?? 0));

/** Counts the animation frames asked for by the sheet's chunk (its file name is in the stack), from the page's start. */
async function countSheetFrames(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const ask = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => {
      if (new Error().stack?.includes("miniapp-sheet") === true) Reflect.set(window, "sheetFrames", Number(Reflect.get(window, "sheetFrames") ?? 0) + 1);
      return ask(callback);
    };
  });
}

/** Expects that the sheet asks for no more frames: nothing is left running. */
async function expectNoFrames(page: Page): Promise<void> {
  const before = await sheetFrames(page);
  await page.waitForTimeout(300);
  expect(await sheetFrames(page)).toBe(before);
}

// Moni 2026-12-13: "press and hold one and it is a handle that moves the answers … and the numbers change by themselves".
test("a line's number moves the whole answer: hold and drag, arrow keys, tap then tap; numbers 1…n, saved", async ({
  page,
  isMobile,
}) => {
  await open(page);
  for (const [index, text] of ["one", "two", "three", "four"].entries()) await write(page, index, text);
  await rows(page).nth(0).getByRole("button", { name: "Right" }).click(); // the mark goes with its answer
  await dragLine(page, isMobile, 1, 3);
  await expect.poll(() => texts(page)).toEqual(["two", "three", "one", "four"]);
  expect(await numbers(page)).toEqual(["1", "2", "3", "4"]);
  await expect(rows(page).nth(2).getByRole("button", { name: "Right" })).toHaveAttribute("aria-pressed", "true");
  await expect(rows(page).nth(2).locator("[data-lifted]")).toHaveCount(0);
  // The keyboard: Arrow Up on a number moves its line one place, the focus stays on its number, a status says so.
  await handle(page, 3).focus();
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => texts(page)).toEqual(["two", "one", "three", "four"]);
  await expect(handle(page, 2)).toBeFocused();
  await expect(root(page).locator("[data-status]")).toHaveText("Answer moved to place 2"); // the total is an <output>: a status too
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => texts(page)).toEqual(["two", "three", "one", "four"]);
  // Without dragging: a tap picks a line up, a tap on another number puts it there; itself or Esc puts it down.
  await handle(page, 4).click();
  await expect(handle(page, 4)).toHaveAttribute("aria-pressed", "true");
  await handle(page, 1).click();
  await expect.poll(() => texts(page)).toEqual(["four", "two", "three", "one"]);
  await expect(round(page).locator('.sheet-number[aria-pressed="true"]')).toHaveCount(0);
  await handle(page, 2).click();
  await handle(page, 2).click();
  await expect(handle(page, 2)).toHaveAttribute("aria-pressed", "false");
  await handle(page, 2).click();
  await page.keyboard.press("Escape");
  await expect(handle(page, 2)).toHaveAttribute("aria-pressed", "false");
  await expect.poll(async () => (await saved(page))?.rounds[0]?.questions.map((line) => line.text)).toEqual(["four", "two", "three", "one"]);
  await page.reload();
  await expect.poll(() => texts(page)).toEqual(["four", "two", "three", "one"]);
  expect(await numbers(page)).toEqual(["1", "2", "3", "4"]);
  // Not while lines are being removed ("Remove answers" exists where answers are written in place, Moni 2026-12-13).
  if (!isMobile) {
    await round(page).getByRole("button", { name: "Remove answers" }).click();
    await expect(handle(page, 1)).toBeDisabled();
  }
});

// Code review 2026-12-13: the drag's frames and hold timer were tied to nothing — leaving the tool in the middle of a drag
// kept its frames running for good (also on Home), and a redraw left a drag that refused every later one.
/** Opens the sheet with three written lines, saved. */
async function threeLines(page: Page): Promise<void> {
  await open(page);
  for (const [index, text] of ["one", "two", "three"].entries()) await write(page, index, text);
  await expect.poll(async () => (await saved(page))?.rounds[0]?.questions.length).toBe(3);
}

test("a drag cut short by going Home leaves nothing running; the tool opened again drags", async ({ page, isMobile }) => {
  await countSheetFrames(page);
  await threeLines(page);
  await dragLine(page, isMobile, 1, 3, async () => {
    await expect(rows(page).and(page.locator("[data-lifted]"))).toHaveCount(1);
    expect(await sheetFrames(page)).toBeGreaterThan(0);
    await page.goBack(); // the tool unmounts in the middle of the drag
    await expect(homeCard(page)).toBeVisible();
    await expectNoFrames(page);
  });
  await expectNoFrames(page);
  await homeCard(page).click();
  await expect.poll(() => texts(page)).toEqual(["one", "two", "three"]);
  await dragLine(page, isMobile, 1, 3);
  await expect.poll(() => texts(page)).toEqual(["two", "three", "one"]);
});

test("a drag cut short by a redraw leaves nothing running and moves nothing; the next drag works", async ({ page, isMobile }) => {
  await countSheetFrames(page);
  await threeLines(page);
  // A redraw with a line lifted (the round's own tab, from the keyboard: the pointer is busy) — the language, Undo and
  // a removed line redraw the same way. The drop lands on the new list: nothing moves, on screen or in the game.
  await dragLine(page, isMobile, 1, 3, async () => {
    await tab(page, 1).focus();
    await page.keyboard.press("Enter");
    await expect(rows(page).and(page.locator("[data-lifted]"))).toHaveCount(0);
    await expectNoFrames(page);
  });
  await expect.poll(() => texts(page)).toEqual(["one", "two", "three"]);
  await page.waitForTimeout(500); // past the 300 ms after which a change is saved
  expect((await saved(page))?.rounds[0]?.questions.map((line) => line.text)).toEqual(["one", "two", "three"]);
  await dragLine(page, isMobile, 1, 3);
  await expect.poll(() => texts(page)).toEqual(["two", "three", "one"]);
  await expect.poll(async () => (await saved(page))?.rounds[0]?.questions.map((line) => line.text)).toEqual(["two", "three", "one"]);
});

// Code review 2026-12-13: a second finger's (or a pen's) cancel ended the drag of the first one.
test("another pointer's cancel leaves the drag going", async ({ page, isMobile }) => {
  await threeLines(page);
  await dragLine(page, isMobile, 1, 3, async () => {
    await round(page).evaluate((card) => {
      card.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 4242, pointerType: "touch", bubbles: true }));
    });
    await expect(rows(page).and(page.locator("[data-lifted]"))).toHaveCount(1);
  });
  await expect.poll(() => texts(page)).toEqual(["two", "three", "one"]);
});

test("the new parts have no serious accessibility problem: answers hidden, the writing panel and its bin, a line picked up", async ({
  page,
  isMobile,
}) => {
  const check = async (): Promise<void> => {
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((one) => one.effect?.getComputedTiming().iterations !== Infinity)
          .map((animation) => animation.finished.catch(() => undefined)),
      ),
    );
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(
      result.violations
        .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
        .map((violation) => `${violation.id}: ${violation.nodes[0]?.html ?? ""}`),
    ).toEqual([]);
  };
  await open(page);
  await write(page, 0, "Paris", "right");
  await write(page, 1, "1066");
  await round(page).getByRole("button", { name: "Hide answers" }).click();
  await check();
  await handle(page, 2).click();
  await expect(handle(page, 2)).toHaveAttribute("aria-pressed", "true");
  await check();
  await page.keyboard.press("Escape");
  if (isMobile) {
    await answer(rows(page).nth(0)).click();
    await expect(pad(page)).toBeVisible();
    await check();
    // The panel with its bin, and the bin's alert over it, in both themes (Moni 2026-12-13).
    await page.emulateMedia({ colorScheme: "dark" });
    await check();
    await pad(page).getByRole("button", { name: "Remove answer 1", exact: true }).click();
    await expect(page.getByRole("alertdialog", { name: "Remove answer 1?" })).toBeVisible();
    await check();
  }
});

test("Delete round asks first when the round has something in it and offers Undo; Clear game (in the header) asks first and offers Undo", async ({
  page,
}) => {
  await open(page);
  await write(page, 0, "Paris", "right");
  // A round with answers asks first; Cancel keeps it.
  await round(page).getByRole("button", { name: "Delete round" }).click();
  const ask = page.getByRole("alertdialog", { name: "Delete round 1?" });
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(answer(rows(page).nth(0))).toHaveValue("Paris");
  // Deleting the only round empties it; Undo brings it back.
  await round(page).getByRole("button", { name: "Delete round" }).click();
  await ask.getByRole("button", { name: "Delete round" }).click();
  await expect(total(page)).toHaveText("0");
  await expect(answer(rows(page).nth(0))).toHaveValue("");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(answer(rows(page).nth(0))).toHaveValue("Paris");
  await root(page).getByRole("button", { name: "New round" }).click();
  // An empty round goes at once: there is nothing to lose.
  await round(page).getByRole("button", { name: "Delete round" }).click();
  await expect(root(page).locator("[data-tab]")).toHaveCount(1);
  await root(page).getByRole("button", { name: "New round" }).click();
  await write(page, 0, "ABBA", "right");
  await round(page).getByRole("button", { name: "Delete round" }).click();
  await page
    .getByRole("alertdialog", { name: "Delete round 2?" })
    .getByRole("button", { name: "Delete round" })
    .click();
  await expect(root(page).locator("[data-tab]")).toHaveCount(1);
  await expect(total(page)).toHaveText("1");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(root(page).locator("[data-tab]")).toHaveCount(2);
  await expect(total(page)).toHaveText("2");

  await clearGame(page).click();
  const alert = page.getByRole("alertdialog", { name: "Clear the whole game?" });
  await alert.getByRole("button", { name: "Cancel" }).click();
  await expect(total(page)).toHaveText("2");
  await clearGame(page).click();
  await alert.getByRole("button", { name: "Clear game" }).click();
  await expect(total(page)).toHaveText("0");
  await expect(root(page).locator("[data-tab]")).toHaveCount(1);
  await expect.poll(() => saved(page)).toBeNull();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(total(page)).toHaveText("2");
  await expect.poll(async () => (await saved(page))?.rounds.length).toBe(2);
});

test("Bulgarian: the texts and the decimal comma follow the language", async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("quizzard:v1:lang", '"bg"');
      sessionStorage.setItem("seeded", "1");
    }
  });
  await open(page);
  await write(page, 0, "Париж", "right");
  await rows(page).nth(0).getByLabel("Точки за въпрос 1").fill("0.5");
  await expect(total(page)).toHaveText("0,5");
  await expect(root(page).getByRole("button", { name: "Нов рунд" })).toBeVisible();
  await expect(round(page).getByRole("heading")).toHaveText("Рунд 1");
  await expect(round(page).getByLabel("Верен отговор дава")).toHaveValue("1");
  await expect(round(page).locator("[data-round-meta]")).toHaveText("1 от 1 верни");
});

test("only its own keys are written; Settings lists the sheet and clears it alone, the eye's choice too", async ({
  page,
}) => {
  await page.goto("./");
  await page.evaluate(() => {
    localStorage.setItem("quizzard-teams:v1:names", '"Ana"');
    localStorage.setItem("other-app:v1:x", "keep");
  });
  await open(page);
  await write(page, 0, "Paris", "right");
  await round(page).getByRole("button", { name: "Hide answers" }).click();
  await expect.poll(() => saved(page)).not.toBeNull();
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.startsWith("quizzard-sheet:")).sort(),
    ),
  ).toEqual([KEY, "quizzard-sheet:v1:hidden"]);
  await page.locator("[data-menu-open]").click();
  await page.locator('[data-menu] [data-action="settings"]').click();
  const row = page.locator('dialog[data-dialog="settings"][open] [data-area="sheet"]');
  await expect(row).toContainText("Answer sheet");
  await row.getByRole("button", { name: "Clear Answer sheet data" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(row.locator(".row-value")).toHaveText("Nothing saved");
  expect(
    await page.evaluate(() => [
      localStorage.getItem("quizzard-sheet:v1:game"),
      localStorage.getItem("quizzard-sheet:v1:hidden"),
      localStorage.getItem("quizzard-teams:v1:names"),
      localStorage.getItem("other-app:v1:x"),
    ]),
  ).toEqual([null, null, '"Ana"', "keep"]);
  await page
    .locator('dialog[data-dialog="settings"][open]')
    .getByRole("button", { name: "Close" })
    .click();
  await expect(total(page)).toHaveText("0");
  await expect(round(page).getByRole("button", { name: "Hide answers" })).toHaveAttribute("aria-pressed", "false");
});

test("the screen has no serious accessibility problem, with a game on it", async ({ page }) => {
  await open(page);
  await write(page, 0, "Paris", "right");
  await write(page, 1, "1066", "wrong");
  await rows(page).nth(0).getByLabel("Points for question 1").fill("3");
  await root(page).getByRole("button", { name: "New round" }).click();
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((one) => one.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    result.violations
      .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
      .map((violation) => `${violation.id}: ${violation.nodes[0]?.html ?? ""}`),
  ).toEqual([]);
});

test("with the keyboard open (a short screen) “Add an answer” still adds a line on every tap", async ({
  page,
}) => {
  await page.setViewportSize({ width: 412, height: 500 });
  await open(page);
  for (let index = 0; index < 6; index += 1) {
    await write(page, index, `Answer ${String(index + 1)}`);
  }
  await expect(rows(page)).toHaveCount(6);
  await expect(answer(rows(page).nth(5))).toBeInViewport({ ratio: 1 });
});

// Moni 2026-11-23: more rounds than fit must stay reachable — arrows at the ends of the strip, "+" always there.
test("many rounds: the tabs scroll between two arrows and “+” is always on screen", async ({
  page,
}) => {
  await open(page);
  const add = root(page).getByRole("button", { name: "New round" });
  const previous = root(page).locator('[data-tabs-arrow="prev"]');
  const next = root(page).locator('[data-tabs-arrow="next"]');
  await expect(previous).toBeHidden();
  await expect(next).toBeHidden(); // one round fits: no arrows
  for (let count = 0; count < 24; count += 1) await add.click();
  await expect(root(page).locator("[data-tab]")).toHaveCount(25);
  await expect(add).toBeInViewport({ ratio: 1 });
  await expect(tab(page, 25)).toBeInViewport({ ratio: 1 }); // the open round's tab is brought into view
  await expect(previous).toBeVisible();
  await expect(next).toBeHidden(); // at the end: nothing hidden after it
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  // Back to the start, a strip at a time.
  for (let step = 0; step < 12 && (await previous.isVisible()); step += 1) {
    await previous.click();
    await page.waitForTimeout(350);
  }
  await expect(previous).toBeHidden();
  await expect(next).toBeVisible();
  await expect(tab(page, 1)).toBeInViewport({ ratio: 1 });
  await next.click();
  await expect(previous).toBeVisible();
  await expect(add).toBeInViewport({ ratio: 1 });
});

// Moni 2026-11-23: a line that was added must be removable. Where answers are written in place (a desktop) only: on a
// touch screen the writing panel's bin removes a line (Moni 2026-12-13, its tests at the end of this file).
test("“Remove answers” turns every line's marks into a remove button; a removed line comes back with Undo", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a touch screen removes a line with the writing panel's bin");
  await open(page);
  await write(page, 0, "Paris", "right");
  await write(page, 1, "1066", "wrong");
  await write(page, 2, "The Nile", "right");
  await expect(total(page)).toHaveText("2");
  await round(page).getByRole("button", { name: "Remove answers" }).click();
  await expect(rows(page).nth(0).getByRole("button", { name: "Right" })).toBeHidden();
  await expect(addLine(page)).toBeHidden();
  await round(page).getByRole("button", { name: "Remove answer 1", exact: true }).click();
  await expect(rows(page)).toHaveCount(2);
  await expect(answer(rows(page).nth(0))).toHaveValue("1066");
  await expect(answer(rows(page).nth(0))).toHaveAccessibleName("Answer 1");
  await expect(total(page)).toHaveText("1");
  await expect.poll(async () => (await saved(page))?.rounds[0]?.questions.length).toBe(2);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(rows(page)).toHaveCount(3);
  await expect(answer(rows(page).nth(0))).toHaveValue("Paris");
  await expect(total(page)).toHaveText("2");
  // Removing every line leaves one empty line to write on; "Done" brings the marks back.
  for (let left = 3; left > 0; left -= 1) {
    await round(page).getByRole("button", { name: "Remove answer 1", exact: true }).click();
  }
  await expect(rows(page)).toHaveCount(1);
  await expect(answer(rows(page).nth(0))).toHaveValue("");
  await round(page).getByRole("button", { name: "Done" }).click();
  await expect(rows(page).nth(0).getByRole("button", { name: "Right" })).toBeVisible();
  await expect(addLine(page)).toBeVisible();
  await expect(total(page)).toHaveText("0");
});

// Moni 2026-12-13: "when I press Enter I want it to go to the line below in the same field of the same answer, not make a
// new answer for the next question". In the writing panel Enter is a line break and only "Next" moves on; in a line
// written in place (a desktop) Enter still moves on and Shift+Enter starts a line.
test("the writing panel: Enter starts a new line of the same answer, the line behind shows both, a reload keeps them", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "the writing panel is a touch screen's");
  await open(page);
  await answer(rows(page).nth(0)).tap();
  await expect(padText(page)).toHaveAttribute("enterkeyhint", "enter");
  await page.keyboard.type("Paris");
  await page.keyboard.press("Enter");
  await page.keyboard.type("London");
  await expect(padText(page)).toHaveValue("Paris\nLondon");
  await expect(rows(page)).toHaveCount(1); // no new answer
  await expect(pad(page).getByRole("heading")).toHaveText("Round 1 · Answer 1");
  await expect(pad(page).locator("[data-pad-status]")).toHaveText(""); // nothing moved, nothing said
  await expect(answer(rows(page).nth(0))).toHaveValue("Paris\nLondon");
  // "Next" still moves on and adds a line at the end; a pasted list stays as it is, in one answer.
  await pad(page).getByRole("button", { name: "Next" }).tap();
  await expect(rows(page)).toHaveCount(2);
  await expect(padText(page)).toBeFocused();
  await page.keyboard.insertText("Rome\nMilan\nNaples");
  await expect(answer(rows(page).nth(1))).toHaveValue("Rome\nMilan\nNaples");
  await expect(rows(page)).toHaveCount(2);
  await closePad(page);
  // The line behind shows every line of its answer, whole: it is taller than an empty line and hides nothing.
  const heights = await rows(page).locator(".sheet-answer").evaluateAll((boxes) =>
    boxes.map((box) => ({ height: box.clientHeight, whole: box.scrollHeight <= box.clientHeight + 1 })),
  );
  expect(heights.every((one) => one.whole)).toBe(true);
  await write(page, 2, "");
  const empty = await answer(rows(page).nth(2)).evaluate((box) => box.clientHeight);
  expect(heights[0]?.height ?? 0).toBeGreaterThan(empty * 1.4);
  expect(heights[1]?.height ?? 0).toBeGreaterThan(heights[0]?.height ?? 0);
  await expect.poll(async () => (await saved(page))?.rounds[0]?.questions.map((line) => line.text)).toEqual(["Paris\nLondon", "Rome\nMilan\nNaples", ""]);
  await page.reload();
  await expect.poll(() => texts(page)).toEqual(["Paris\nLondon", "Rome\nMilan\nNaples", ""]);
  // Moving a line and hiding the answers keep them.
  await handle(page, 1).focus();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => texts(page)).toEqual(["Rome\nMilan\nNaples", "Paris\nLondon", ""]);
  await round(page).getByRole("button", { name: "Hide answers" }).click();
  await answer(rows(page).nth(1)).tap();
  await expect(padText(page)).toHaveValue("Paris\nLondon");
});

// Moni 2026-12-13: "the height at most as with three lines, and then … so you know there is more — it must not happen
// that they enter 20 lines and there are 20". The list shows three lines of an answer and "…"; the whole is in the
// writing panel, or in the line itself while it is written in place.
test("the list shows at most three lines of an answer and marks a longer one; the whole is where it is written", async ({ page, isMobile }) => {
  await open(page);
  const six = "one\ntwo\nthree\nfour\nfive\nsix";
  await write(page, 0, "one\ntwo\nthree");
  await write(page, 1, six);
  const first = rows(page).nth(0);
  const second = rows(page).nth(1);
  if (isMobile) await closePad(page);
  else await round(page).locator(".sheet-name").click(); // the caret leaves the line
  await expect(second).toHaveAttribute("data-more", "");
  await expect(first).not.toHaveAttribute("data-more", "");
  // Three lines tall, both: the longer one is no taller, and its mark is drawn over its box's end.
  const three = await answer(first).evaluate((box) => box.getBoundingClientRect().height);
  expect(await answer(second).evaluate((box) => box.getBoundingClientRect().height)).toBeCloseTo(three, 0);
  expect(await answer(first).evaluate((box) => box.scrollHeight <= box.clientHeight + 1)).toBe(true);
  expect(await second.evaluate((row) => getComputedStyle(row, "::after").content)).toBe('"…"');
  expect(await first.evaluate((row) => getComputedStyle(row, "::after").content)).toBe("none");
  await expect(answer(second)).toHaveValue(six); // nothing of the answer is lost
  if (isMobile) {
    await answer(second).tap();
    await expect(padText(page)).toHaveValue(six);
    // Shortened to three lines in the panel, the line loses its mark.
    await padText(page).fill("one\ntwo");
    await closePad(page);
    await expect(second).not.toHaveAttribute("data-more", "");
  } else {
    // Written in place: with the caret in it the line shows all of itself and no mark; three lines again after.
    await answer(second).click();
    expect(await answer(second).evaluate((box) => box.scrollHeight <= box.clientHeight + 1)).toBe(true);
    expect(await second.evaluate((row) => getComputedStyle(row, "::after").display)).toBe("none");
    await round(page).locator(".sheet-name").click();
    expect(await answer(second).evaluate((box) => box.getBoundingClientRect().height)).toBeCloseTo(three, 0);
    await expect(second).toHaveAttribute("data-more", "");
  }
  // A reload draws it the same.
  await write(page, 1, six);
  if (isMobile) await closePad(page);
  await expect.poll(async () => (await saved(page))?.rounds[0]?.questions[1]?.text).toBe(six);
  await page.reload();
  await expect(rows(page).nth(1)).toHaveAttribute("data-more", "");
});

test("a line written in place: Enter goes to the next answer, Shift+Enter starts a new line, a pasted list stays", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a touch screen writes in the panel");
  await open(page);
  const first = answer(rows(page).nth(0));
  await first.click();
  await page.keyboard.type("Paris");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("London");
  await expect(first).toHaveValue("Paris\nLondon");
  await expect(rows(page)).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(rows(page)).toHaveCount(2);
  await expect(answer(rows(page).nth(1))).toBeFocused();
  await page.keyboard.insertText("Rome\nMilan");
  await expect(answer(rows(page).nth(1))).toHaveValue("Rome\nMilan");
  await expect(rows(page)).toHaveCount(2);
  expect(await first.evaluate((box) => box.scrollHeight <= box.clientHeight + 1)).toBe(true);
  await expect.poll(async () => (await saved(page))?.rounds[0]?.questions.map((line) => line.text)).toEqual(["Paris\nLondon", "Rome\nMilan"]);
});

/** The writing panel's bin (Moni 2026-12-13): an icon button in its head, named after the line. */
const bin = (page: Page, n: number) => pad(page).getByRole("button", { name: `Remove answer ${String(n)}`, exact: true });
const removeAsk = (page: Page, n: number) => page.getByRole("alertdialog", { name: `Remove answer ${String(n)}?` });

// Moni 2026-12-13: "move the bin onto the panel, top right next to 'Round 1…', and when it is tapped it asks whether you
// are sure, then deletes; remove the one that was underneath".
test("the panel's bin asks first: Cancel keeps all, the caret back in the box; Remove takes the line, closes the panel, Undo", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "the writing panel is a touch screen's");
  await open(page);
  await write(page, 0, "one", "right");
  await write(page, 1, "two\nlines");
  await rows(page).nth(1).getByLabel("Points for question 2").fill("3");
  await write(page, 2, "three");
  await expect(total(page)).toHaveText("4");
  // No "Remove answers" switch under the answers where they are written in the panel.
  await expect(root(page).locator("[data-remove-toggle]")).toBeHidden();
  await expect(round(page).getByRole("button", { name: "Remove answers" })).toHaveCount(0);
  await answer(rows(page).nth(1)).tap();
  await expect(bin(page, 2)).toBeInViewport({ ratio: 1 });
  const target = await bin(page, 2).boundingBox();
  expect(Math.min(target?.width ?? 0, target?.height ?? 0)).toBeGreaterThanOrEqual(44);
  await bin(page, 2).tap();
  const ask = removeAsk(page, 2);
  await expect(ask).toBeVisible();
  await expect(ask).toHaveAccessibleDescription("Its text, mark and points will be removed.");
  await ask.getByRole("button", { name: "Cancel" }).tap();
  await expect(ask).toBeHidden();
  await expect(pad(page)).toBeVisible();
  await expect(padText(page)).toBeFocused();
  await expect(padText(page)).toHaveValue("two\nlines");
  await expect(rows(page)).toHaveCount(3);
  await expect.poll(() => subDepth(page)).toBe(1);
  // Remove: the line goes, the panel closes, the next line moved up and has the focus, a toast offers Undo.
  await bin(page, 2).tap();
  await removeAsk(page, 2).getByRole("button", { name: "Remove" }).tap();
  await expect(pad(page)).toBeHidden();
  await expect.poll(() => texts(page)).toEqual(["one", "three"]);
  expect(await numbers(page)).toEqual(["1", "2"]);
  await expect(answer(rows(page).nth(1))).toBeFocused();
  await expect(total(page)).toHaveText("1");
  await expect.poll(async () => (await saved(page))?.rounds[0]?.questions.length).toBe(2);
  await expect.poll(() => subDepth(page)).toBe(0); // no entry of the panel or the alert left
  await expect(page.getByText("Answer 2 removed")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).tap();
  await expect.poll(() => texts(page)).toEqual(["one", "two\nlines", "three"]);
  await expect(rows(page).nth(1).getByLabel("Points for question 2")).toHaveValue("3");
  await expect(rows(page).nth(1).getByRole("button", { name: "Right" })).toHaveAttribute("aria-pressed", "true");
  await expect(total(page)).toHaveText("4");
  // One Back leaves the tool, as it did before the panel was opened.
  await page.goBack();
  await expect(homeCard(page)).toBeVisible();
});

test("the panel's bin follows Next and empties the last line of a round; one tap asks once, a double tap removes one line", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "the writing panel is a touch screen's");
  await open(page);
  await answer(rows(page).nth(0)).tap();
  await page.keyboard.type("only");
  await expect(bin(page, 1)).toBeVisible();
  await pad(page).getByRole("button", { name: "Next" }).tap();
  await expect(bin(page, 2)).toBeVisible();
  await expect(bin(page, 1)).toHaveCount(0);
  // Two taps before the alert is drawn: one alert, one line removed.
  await bin(page, 2).evaluate((button) => {
    (button as HTMLButtonElement).click();
    (button as HTMLButtonElement).click();
  });
  await expect(page.getByRole("alertdialog")).toHaveCount(1);
  await removeAsk(page, 2).getByRole("button", { name: "Remove" }).tap();
  await expect(rows(page)).toHaveCount(1);
  await expect(answer(rows(page).nth(0))).toHaveValue("only");
  // The only line of the round is emptied, not removed; the focus stays on it.
  await answer(rows(page).nth(0)).tap();
  await bin(page, 1).tap();
  await removeAsk(page, 1).getByRole("button", { name: "Remove" }).tap();
  await expect(pad(page)).toBeHidden();
  await expect(rows(page)).toHaveCount(1);
  await expect(answer(rows(page).nth(0))).toHaveValue("");
  await expect(answer(rows(page).nth(0))).toBeFocused();
  await expect(page.getByText("Answer 1 removed")).toBeVisible();
  await expect.poll(() => saved(page)).toBeNull();
});

test("the alert over the panel: Back and Esc close only the alert, then the panel, then the tool", async ({ page, isMobile }) => {
  test.skip(!isMobile, "the writing panel is a touch screen's");
  await open(page);
  await write(page, 0, "one");
  await answer(rows(page).nth(0)).tap();
  await bin(page, 1).tap();
  await expect(removeAsk(page, 1)).toBeVisible();
  await page.goBack();
  await expect(removeAsk(page, 1)).toBeHidden();
  await expect(pad(page)).toBeVisible();
  await expect(padText(page)).toHaveValue("one");
  await expect.poll(() => subDepth(page)).toBe(1);
  await page.goBack();
  await expect(pad(page)).toBeHidden();
  await expect(page).toHaveURL(/#\/sheet$/);
  await expect(answer(rows(page).nth(0))).toHaveValue("one");
  await expect.poll(() => subDepth(page)).toBe(0);
  // Esc in the same order.
  await answer(rows(page).nth(0)).tap();
  await bin(page, 1).tap();
  await expect(removeAsk(page, 1)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(removeAsk(page, 1)).toBeHidden();
  await expect(pad(page)).toBeVisible();
  await expect(padText(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(pad(page)).toBeHidden();
  await expect(rows(page)).toHaveCount(1);
  await expect.poll(() => subDepth(page)).toBe(0);
  await page.goBack();
  await expect(homeCard(page)).toBeVisible();
});

// Removing ends when a device starts writing in the panel (a 2-in-1 folding its keyboard away): the switch goes with it.
test("“Remove answers” is there only without the panel and ends when the device switches to touch", async ({ page, isMobile }) => {
  test.skip(isMobile, "starts from a desktop");
  await open(page);
  await write(page, 0, "one");
  const toggle = round(page).getByRole("button", { name: "Remove answers" });
  await toggle.click();
  await expect(round(page).getByRole("button", { name: "Remove answer 1", exact: true })).toBeVisible();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await expect(root(page).locator("[data-remove-toggle]")).toBeHidden();
  await expect(round(page).getByRole("button", { name: "Remove answer 1", exact: true })).toBeHidden();
  await expect(rows(page).nth(0).getByRole("button", { name: "Right" })).toBeVisible();
  await expect(addLine(page)).toBeVisible();
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
});

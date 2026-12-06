import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { dialog, fence, field, make, status } from "./support/ai.ts";
import { axe, root, screen, stored } from "./support/quiz-ux.ts";

// The hand-off to the person's assistant and back as near to zero effort as browsers allow: ChatGPT opens with the
// prompt typed in (`?q=`), one press of Paste — or the person's own paste — takes a whole answer at once, an answer
// cut off mid-way waits for its next part, and where Chromium already lets the page read the clipboard the answer
// comes in by itself when the person returns. Nothing is read without that permission or a press.

/** The five tiebreak questions a whole quiz's instructions ask for. */
const TIEBREAK = [1989, 206, 88, 1971, 8848].map((number, index) => ({ q: `Tiebreak ${String(index + 1)}?`, number }));
/** A small whole answer. */
const ANSWER = { name: "Hand-off quiz", language: "en", rounds: [{ name: "R", questions: [{ q: "One?", a: "Yes" }, { q: "Two?", a: "No" }] }], tiebreak: TIEBREAK };
/** The same answer cut off mid-way, and the rest the assistant writes after "continue". */
const CUT = ['{ "name": "Cut quiz", "language": "en", "rounds": [ { "name": "R", "questions": [ { "q": "One?", "a": "Yes" }, { "q": "Tw', `o?", "a": "No" } ] } ], "tiebreak": ${JSON.stringify(TIEBREAK)} }`] as const;

async function openNew(page: Page): Promise<void> {
  await page.goto("#/quiz");
  await screen(page, "library").waitFor();
  await root(page).locator("[data-ai-open-quiz]").click();
  await expect(dialog(page)).toBeVisible();
  await dialog(page).locator("[data-ai-pictures]").uncheck();
}

/** Copies the instructions with "Another" assistant (no tab opens). */
async function sendToAnother(page: Page): Promise<void> {
  await dialog(page).locator('[data-ai-assistant="other"]').click();
  await dialog(page).locator("[data-ai-copy]").click();
  await expect(status(page)).not.toBeEmpty();
}

/** The person comes back from the assistant's tab: the page is shown again and has the focus. */
async function comeBack(page: Page): Promise<void> {
  await page.bringToFront();
  await page.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
}

/** Counts every read of the clipboard by the page (each call of `readText`). */
async function countReads(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const clipboard = navigator.clipboard;
    const read = clipboard.readText.bind(clipboard);
    Object.assign(window, { clipboardReads: 0 });
    clipboard.readText = () => {
      Object.assign(window, { clipboardReads: (window as unknown as { clipboardReads: number }).clipboardReads + 1 });
      return read();
    };
  });
}
/** The message in the window is whole in view and overlaps none of its buttons. */
async function expectClearOfButtons(page: Page): Promise<void> {
  const message = status(page);
  await expect(message).toBeInViewport({ ratio: 1 });
  const box = await message.boundingBox();
  const buttons = await dialog(page).getByRole("button").evaluateAll((all) => all.map((one) => one.getBoundingClientRect()).filter((one) => one.width > 0).map(({ x, y, width, height }) => ({ x, y, width, height })));
  expect(box).not.toBeNull();
  if (!box) return;
  const overlaps = buttons.filter((one) => one.x < box.x + box.width && box.x < one.x + one.width && one.y < box.y + box.height && box.y < one.y + one.height);
  expect(overlaps).toEqual([]);
}
const reads = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { clipboardReads: number }).clipboardReads);

test.describe("AI hand-off", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "the clipboard permissions are Chromium's own");

  test.describe("with the clipboard allowed", () => {
    test.use({ permissions: ["clipboard-read", "clipboard-write"] });

    test("ChatGPT opens with the prompt typed in its box, and the prompt is copied too", async ({ page, context }) => {
      await context.route("https://chatgpt.com/**", (route) => route.fulfill({ body: "ChatGPT", contentType: "text/plain" }));
      await openNew(page);
      await dialog(page).locator('[data-ai-assistant="chatgpt"]').click();
      const opened = context.waitForEvent("page");
      await dialog(page).locator("[data-ai-copy]").click();
      const tab = await opened;
      await tab.waitForLoadState();
      const prompt = await page.evaluate(() => navigator.clipboard.readText());
      const url = new URL(tab.url());
      expect(url.origin).toBe("https://chatgpt.com");
      expect(url.searchParams.get("q")).toBe(prompt);
      expect(prompt).toContain("# Make a quiz for Quizzard");
      await expect(status(page)).toHaveText("ChatGPT opens with the instructions typed in: send them there. They are copied too, in case its box stays empty.");
    });

    test("Paste with the instructions still on the clipboard takes nothing and says what to copy", async ({ page }) => {
      await openNew(page);
      await sendToAnother(page);
      await dialog(page).locator("[data-ai-paste]").click();
      await expect(status(page)).toHaveText("That is the instructions, not the answer. Copy the assistant's answer, then press “Paste”.");
      await expect(field(page)).toHaveValue("");
      expect(await stored(page)).toHaveLength(0);
    });

    test("a long prompt for another assistant is said to be long, with the way round it", async ({ page }) => {
      await openNew(page);
      for (const special of ["pyramid", "safe", "laugh", "task"]) await dialog(page).locator(`[data-ai-special-${special}]`).check();
      await dialog(page).locator("[data-ai-pictures]").check();
      await dialog(page).locator("[data-ai-topic]").fill("x".repeat(200));
      await dialog(page).locator("[data-ai-extra]").fill("y".repeat(300));
      await sendToAnother(page);
      await expect(status(page)).toHaveText(/^Copied\. They are 10,\d{3} characters long; some assistants take only about 10,000 \(Copilot\)\. If yours cuts them, choose fewer rounds or questions\.$/);
    });

    test("coming back with the answer on the clipboard makes the quiz by itself", async ({ page }) => {
      await openNew(page);
      await sendToAnother(page);
      await page.evaluate((text) => navigator.clipboard.writeText(text), fence(ANSWER));
      await comeBack(page);
      await expect(screen(page, "quiz")).toBeVisible();
      expect((await stored(page)).map((one) => one.quiz.name)).toEqual(["Hand-off quiz"]);
    });

    test("coming back never replaces what the person typed, nor reads before instructions went out", async ({ page, context }) => {
      await countReads(context);
      await openNew(page);
      await page.evaluate((text) => navigator.clipboard.writeText(text), fence(ANSWER));
      await comeBack(page);
      await page.waitForTimeout(300);
      expect(await reads(page)).toBe(0);
      await sendToAnother(page);
      await page.evaluate((text) => navigator.clipboard.writeText(text), fence(ANSWER));
      await field(page).fill("my own notes");
      await comeBack(page);
      await page.waitForTimeout(300);
      await expect(field(page)).toHaveValue("my own notes");
      expect(await reads(page)).toBe(0);
      expect(await stored(page)).toHaveLength(0);
    });

    test("an answer cut off mid-way: Paste keeps it, “Paste the next part” joins the rest and makes the quiz", async ({ page }) => {
      await openNew(page);
      await page.evaluate((text) => navigator.clipboard.writeText(text), CUT[0]);
      const paste = dialog(page).locator("[data-ai-paste]");
      await paste.click();
      await expect(paste).toHaveText("Paste the next part");
      await expect(paste).toBeFocused();
      await expect(status(page)).toHaveText("The answer stops in the middle. Write “continue” to your assistant, then copy the next part and press “Paste the next part” — it joins on.");
      await page.evaluate((text) => navigator.clipboard.writeText(text), CUT[1]);
      await paste.click();
      await expect(screen(page, "quiz")).toBeVisible();
      expect((await stored(page)).map((one) => one.quiz.name)).toEqual(["Cut quiz"]);
    });

    test("an answer cut off mid-way: the person's own paste and coming back join the parts too", async ({ page }) => {
      await openNew(page);
      await sendToAnother(page);
      await page.evaluate((text) => navigator.clipboard.writeText(text), CUT[0]);
      await field(page).focus();
      await page.keyboard.press("ControlOrMeta+V");
      await expect(dialog(page).locator("[data-ai-paste]")).toHaveText("Paste the next part");
      await page.evaluate((text) => navigator.clipboard.writeText(text), CUT[1]);
      await comeBack(page);
      await expect(screen(page, "quiz")).toBeVisible();
    });

    test("a cut answer typed in and refused by the job's button asks for the next part too", async ({ page }) => {
      await openNew(page);
      await field(page).fill(CUT[0]);
      await make(page).click();
      const paste = dialog(page).locator("[data-ai-paste]");
      await expect(paste).toHaveText("Paste the next part");
      await page.evaluate((text) => navigator.clipboard.writeText(text), CUT[1]);
      await paste.click();
      await expect(screen(page, "quiz")).toBeVisible();
      expect((await stored(page)).map((one) => one.quiz.name)).toEqual(["Cut quiz"]);
    });

    test("an answer shared in parts: the first waits, the next share joins it", async ({ page }) => {
      const share = async (text: string): Promise<void> => {
        await page.goto("#/quiz");
        await screen(page, "library").waitFor();
        await page.evaluate(async (one) => { await (await caches.open("quizzard-shared")).put("shared-text", new Response(one)); }, text);
        await page.goto("#/quiz?shared=1");
      };
      await share(CUT[0]);
      await expect(status(page)).toHaveText("The answer stops mid-way. Write “continue” to the assistant, then share its next part with Quizzard too.");
      await share(CUT[1]);
      await expect(screen(page, "quiz")).toBeVisible();
      expect((await stored(page)).map((one) => one.quiz.name)).toEqual(["Cut quiz"]);
    });

    // 0.49.0: the one status line held to the window's lower edge lay over "Make the quiz" and "Paste the next part" at 390 px.
    test("on a phone no message lies over a button: it shows under the buttons it speaks for, in view; an error is an alert", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await openNew(page);
      await sendToAnother(page);
      await expectClearOfButtons(page);
      await page.evaluate((text) => navigator.clipboard.writeText(text), CUT[0]);
      await dialog(page).locator("[data-ai-paste]").click();
      await expect(status(page)).toHaveText(/^The answer stops in the middle\./);
      await expectClearOfButtons(page);
      await field(page).fill("");
      await page.evaluate(() => navigator.clipboard.writeText("Sure! Here are some questions about rivers."));
      await dialog(page).locator("[data-ai-paste]").click();
      await expect(status(page)).toHaveText(/^No answer for Quizzard was found in this text\. Copy the assistant's answer, then press “Paste”\.$/);
      await expect(status(page)).toHaveAttribute("role", "alert");
      await expectClearOfButtons(page);
      await axe(page, "an error under the answer's buttons (light)");
      await page.emulateMedia({ colorScheme: "dark" });
      await axe(page, "an error under the answer's buttons (dark)");
    });
  });

  test.describe("without the permission to read the clipboard", () => {
    test.use({ permissions: ["clipboard-write"] });

    test("coming back reads nothing and asks for nothing: the answer waits for a press", async ({ page, context }) => {
      await countReads(context);
      await openNew(page);
      await sendToAnother(page);
      await page.evaluate((text) => navigator.clipboard.writeText(text), fence(ANSWER));
      await comeBack(page);
      await page.waitForTimeout(300);
      expect(await reads(page)).toBe(0);
      await expect(field(page)).toHaveValue("");
      await expect(dialog(page)).toBeVisible();
    });
  });
});

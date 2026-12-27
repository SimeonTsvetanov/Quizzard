import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { type Page, expect, test } from "@playwright/test";
import { control, panel } from "../../e2e/support/quiz-ux.ts";
import { MARK_TEAMS, answerAndClose, choice, list, markRow, no, open, startedRoom, toMarking, yes } from "../support/marking.ts";
import { openAudience } from "../support/room-page.ts";

// Marking in the game (H4a, H4b, H5a–H5c of docs/online/screens/README.md) in Bulgarian, desktop 1280×800 and phone
// 390×844, light and dark, at device scale 2 — one room and one game, each screen shot in the four sizes and themes by
// resizing the same window. The pictures go to ONLINE_PICTURES_DIR as `<id>-<device>-<theme>.png`.

const OUT = process.env["ONLINE_PICTURES_DIR"] ?? join(process.cwd(), "test-results", "online-pictures");
const DEVICES = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } } as const;
const THEMES = ["light", "dark"] as const;

/** Shoots a window in every size and theme, then puts it back to the desktop in light. */
async function shootAll(page: Page, id: string): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  for (const [device, size] of Object.entries(DEVICES)) {
    for (const theme of THEMES) {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: theme });
      await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(OUT, `${id}-${device}-${theme}.png`), animations: "disabled", caret: "hide" });
    }
  }
  await page.setViewportSize(DEVICES.desktop);
  await page.emulateMedia({ colorScheme: "light" });
}

test("H5a, H5c, H5b, H4a, H4b · marking in the game", async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({ viewport: DEVICES.desktop, deviceScaleFactor: 2, colorScheme: "light", reducedMotion: "reduce" });
  const page = await context.newPage();
  const { phones } = await startedRoom(page, new URL(baseURL ?? "").origin, MARK_TEAMS);
  try {
    await answerAndClose(page, phones, { q1: [open("Джордж Буш-младши"), open("джордж  буш-младши "), open("Бил Клинтън")] });
    await answerAndClose(page, phones, { q2: [choice("a"), choice("b"), choice("a")] }, "Затвори рунда");
    await toMarking(page, "Кой американски президент обяви „войната срещу тероризма“?");
    await shootAll(page, "H5a");

    await no(markRow(page, "Бил Клинтън")).click();
    await yes(markRow(page, "Джордж Буш-младши")).click();
    await expect(page.locator(".qp-points-row")).toHaveCount(3);
    await shootAll(page, "H5c");

    await control(page, "next").click();
    await answerAndClose(page, phones, {
      p1: [list("Дунав"), list("дунав"), list("Дунав")],
      p2: [list("Дунав", "Рейн"), list("Рейн", "Дунав"), list("Дунав", "Нил")],
      p3: [list("Висла"), list("Висла"), list("Висла")],
      p4: [list("Одер"), list("Одер"), list("Одер")],
    });
    await toMarking(page, "Назовете 1 от големите реки на Европа");
    await yes(markRow(page, "Дунав")).click();
    await toMarking(page, "Назовете 2 от големите реки на Европа");
    await shootAll(page, "H5b");

    const audience = await openAudience(page);
    await expect(audience.locator('[data-view="checking"]')).toBeVisible();
    await shootAll(audience, "H4b");
    await page.bringToFront();
    // One row marked, as on paper: its ✓ pressed and Undo at the card's foot.
    const rein = panel(page).locator(".qp-mark-card .qp-mark-row").filter({ has: page.locator(".qp-mark-answer").filter({ hasText: /^Рейн$/ }) });
    await yes(rein).click();
    await expect(panel(page).locator(".qp-mark-card .qp-mark-undo")).toBeVisible();
    await shootAll(page, "H4a");
  } finally {
    for (const seated of phones) seated.phone.close();
    await context.close();
  }
});

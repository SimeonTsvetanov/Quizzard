import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { watchCsp } from "./support/csp.ts";

// The host's marking view of "Play online" (docs/online/PLAN.md ON-07a = ON-B6), on the probe page of the e2e build
// (app/test/probe/marking.html; never in app/dist): fixture games, no room. A proposal confirmed or flipped, a wrong
// answer, Undo, "N left" down to 0 and the points in place of the rows; the same by the keys of the host's panel; the
// audience's window meanwhile; no horizontal overflow at 320, 390 and 1280; WCAG 2.2 AA (axe) on H5a–H5c in both themes.
test.use({ serviceWorkers: "block" });

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** What the address of the probe asks for (app/test/probe, miniapps/quiz/packages/miniapp/src/play/marking-probe). */
interface Probe {
  readonly kase: string;
  readonly view?: "stage" | "panel" | "audience";
  readonly lang?: "en" | "bg" | "de";
  readonly theme?: "light" | "dark";
}

/** Opens a case of the probe and waits until it is drawn. */
async function open(page: Page, probe: Probe): Promise<void> {
  const query = new URLSearchParams({ case: probe.kase, view: probe.view ?? "stage", lang: probe.lang ?? "en", theme: probe.theme ?? "light" });
  await page.goto(`./probe/marking.html?${query.toString()}`);
  await expect(page.locator(`[data-marking-probe][data-probe-ready="${probe.kase}"]`)).toBeAttached();
}

/** The row of one answer, by its whole text. */
function row(page: Page, answer: string): Locator {
  const exact = new RegExp(`^${answer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
  return page.locator(".qp-mark-row").filter({ has: page.locator(".qp-mark-answer").filter({ hasText: exact }) });
}

const yes = (line: Locator): Locator => line.getByRole("button", { name: "Right" });
const no = (line: Locator): Locator => line.getByRole("button", { name: "Wrong" });

/** Records console errors and uncaught exceptions of the page. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => { errors.push(String(error)); });
  return errors;
}

test("taps: a proposal flipped, undone and confirmed, the rest wrong; at 0 left the points, and Next", async ({ page }) => {
  const violations = await watchCsp(page);
  const errors = watchErrors(page);
  await open(page, { kase: "bush" });
  const left = page.locator(".qp-mark-left");
  const next = page.locator('[data-control="next"]');
  await expect(left).toHaveAttribute("role", "status");
  await expect(left).toHaveText("3 left");
  await expect(page.locator(".qp-mark-keys")).toHaveCount(0);
  await expect(next).toHaveAttribute("aria-disabled", "true");
  const bush = row(page, "George Bush");
  // "george  bush " is the same answer: one row, both teams, proposed by the app (a perfect match).
  await expect(bush).toHaveAttribute("data-mark", "proposed");
  await expect(bush.locator(".qp-mark-names")).toContainText("MonkY");
  await expect(bush.locator(".qp-mark-note")).toHaveText("Matches the right answer: press ✓");
  await no(bush).click();
  await expect(bush).toHaveAttribute("data-mark", "wrong");
  await expect(no(bush)).toHaveAttribute("aria-pressed", "true");
  await expect(left).toHaveText("2 left");
  const undo = page.locator(".qp-mark-undo");
  await expect(undo).toContainText("George Bush");
  await undo.click();
  await expect(bush).toHaveAttribute("data-mark", "proposed");
  await expect(left).toHaveText("3 left");
  await yes(bush).click();
  await no(row(page, "Bush")).click();
  await no(row(page, "Clinton")).click();
  await expect(left).toHaveText("0 left");
  await expect(page.locator(".qp-mark-prompt")).toHaveText("Everything is marked. The points go to the standings with the round’s scores.");
  await expect(page.locator(".qp-mark-rows")).toBeHidden();
  await expect(page.locator(".qp-points-row")).toHaveCount(5);
  await expect(page.locator('.qp-points-row[data-team="t4"] .qp-points-gain')).toHaveText("+1");
  await expect(page.locator('.qp-points-row[data-team="t5"] .qp-points-detail')).toHaveText("Wrong");
  await expect(next).not.toHaveAttribute("aria-disabled");
  await next.click();
  await expect(page.locator("body")).toHaveAttribute("data-probe-next", "1");
  // Undo from the points: the rows come back, one waits.
  await undo.click();
  await expect(page.locator(".qp-mark-rows")).toBeVisible();
  await expect(row(page, "Clinton")).toHaveAttribute("data-mark", "open");
  await expect(left).toHaveText("1 left");
  expect(violations).toEqual([]);
  expect(errors).toEqual([]);
});

test("keys of the host's panel: Enter ✓, Delete ✗, ↑ ↓ rows, Z undoes; the focus moves to what still waits", async ({ page }) => {
  await open(page, { kase: "bush", view: "panel" });
  await expect(page.locator(".qp-mark-keys")).toHaveText("Keys: ↑ ↓ row · Enter ✓ · Delete ✗ · Z undoes");
  await yes(row(page, "George Bush")).focus();
  await page.keyboard.press("Enter");
  await expect(row(page, "George Bush")).toHaveAttribute("data-mark", "right");
  await expect(yes(row(page, "Bush"))).toBeFocused();
  await page.keyboard.press("Delete");
  await expect(row(page, "Bush")).toHaveAttribute("data-mark", "wrong");
  await expect(yes(row(page, "Clinton"))).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(yes(row(page, "George Bush Jr."))).toBeFocused();
  await page.keyboard.press("z");
  await expect(row(page, "Bush")).toHaveAttribute("data-mark", "open");
  await expect(page.locator(".qp-mark-left")).toHaveText("2 left");
  await yes(row(page, "Bush")).focus();
  await page.keyboard.press("Delete");
  await expect(yes(row(page, "Clinton"))).toBeFocused();
  await page.keyboard.press("Delete");
  await expect(page.locator(".qp-mark-left")).toHaveText("0 left");
  await expect(page.locator(".qp-mark-prompt")).toBeFocused();
  await expect(page.locator(".qp-points-row")).toHaveCount(5);
});

test("a Golden pyramid: one row per item with its teams, the app's proposals among them", async ({ page }) => {
  await open(page, { kase: "pyramid" });
  await expect(page.locator(".qp-mark-rows")).toHaveAttribute("data-many", "");
  await expect(page.locator(".qp-mark-right")).toContainText("Germany, Austria, Slovakia, Hungary, Croatia, Serbia, Bulgaria, Romania, Moldova, Ukraine");
  const bulgaria = row(page, "Bulgaria");
  await expect(bulgaria).toHaveAttribute("data-mark", "right");
  await expect(bulgaria.locator(".qp-mark-heads > *")).toHaveCount(5);
  await expect(row(page, "Austria")).toHaveAttribute("data-mark", "proposed");
  await expect(row(page, "Wallachia")).toHaveAttribute("data-mark", "open");
  await yes(row(page, "Austria")).click();
  await expect(row(page, "Austria")).toHaveAttribute("data-mark", "right");
});

test("tapped answers are the app's, a missing one is never markable; a number is only proposed", async ({ page }) => {
  for (const kase of ["choice", "truefalse", "digit"]) {
    await open(page, { kase });
    await expect(page.locator(".qp-mark-row .qp-mark-yes")).toHaveCount(0);
    await expect(page.locator(".qp-mark-left")).toHaveText("0 left");
  }
  await open(page, { kase: "mixed" });
  const none = page.locator('.qp-mark-row[data-mark="none"]');
  await expect(none.locator(".qp-mark-answer")).toHaveText("No answer");
  await expect(none.getByRole("button")).toHaveCount(0);
  await expect(row(page, "Paris")).toHaveAttribute("data-mark", "proposed");
  await open(page, { kase: "number" });
  await expect(row(page, "2925")).toHaveAttribute("data-mark", "proposed");
});

test("the audience's window meanwhile: the quizmaster checks, every team that answered", async ({ page }) => {
  await open(page, { kase: "bush", view: "audience", lang: "bg" });
  await expect(page.getByRole("heading", { level: 1, name: "Водещият проверява отговорите" })).toBeVisible();
  await expect(page.locator(".qp-checking-teams > li")).toHaveCount(5);
  await expect(page.locator('[data-control="next"]')).toHaveCount(0);
});

for (const width of [320, 390, 1280]) {
  test(`no horizontal overflow at ${String(width)} px: 12 teams, 300-character answers, the points`, async ({ page }) => {
    await page.setViewportSize({ width, height: width > 800 ? 800 : 844 });
    for (const view of ["stage", "panel"] as const) {
      for (const kase of ["bush", "pyramid", "points", "twelve", "long"]) {
        await open(page, { kase, view, lang: "bg" });
        const spill = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(spill, `${kase} ${view}`).toBeLessThanOrEqual(0);
        const inside = await page.locator(".qp-mark").evaluate((element) => element.scrollWidth - element.clientWidth);
        expect(inside, `${kase} ${view} inside`).toBeLessThanOrEqual(1);
      }
    }
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`WCAG 2.2 AA (axe) on H5a, H5b and H5c, ${theme}`, async ({ page }) => {
    for (const kase of ["bush", "pyramid", "points"]) {
      await open(page, { kase, lang: "bg", theme });
      const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expect(results.violations.map((violation) => `${kase}: ${violation.id} ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`)).toEqual([]);
    }
  });
}

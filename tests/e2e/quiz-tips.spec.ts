import { expect, test, type Page } from "@playwright/test";
import { axe, chooseCards, createNewQuiz, focused, newQuizFirstQuestion, newQuizWindow, openQuiz, root, screen, stage } from "./support/quiz-ux.ts";
import { seenTips, showTips, tip } from "./support/tips.ts";

// The wizard's tips (DESIGN-2026-12-05 §5 #7, #9; quiz creator screens/tips.ts): bubbles at first-run moments
// (an empty "Your quizzes", the "New quiz" window's name — DECISIONS 2026-12-13 —, a new quiz's first question, the
// stage) and three tips in context (playing on a TV, Export, the first Undo after a delete), each once per device,
// closed with ✕, Escape or a tap elsewhere, all shown again by Help's "Show the tips again". The e2e build hides them;
// this spec turns them on (support/tips.ts).

test.beforeEach(async ({ context }) => {
  await chooseCards(context);
  await showTips(context);
});

/** The bubble stands inside the window, its close button a 44 px target (measured once its entrance is over). */
async function fitsTheWindow(page: Page, id: string): Promise<void> {
  await tip(page, id).evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
  const box = await tip(page, id).boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(box).not.toBeNull();
  expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= width).toBe(true);
  const close = await tip(page, id).locator("[data-tip-close]").boundingBox();
  expect(Math.min(close?.width ?? 0, close?.height ?? 0)).toBeGreaterThanOrEqual(44);
}

/** How many lines the bubble's words take. */
const lineCount = (page: Page, id: string): Promise<number> =>
  tip(page, id).locator(".quiz-tip-text").evaluate((text) => {
    const style = getComputedStyle(text);
    return Math.round((text.getBoundingClientRect().height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) / parseFloat(style.lineHeight));
  });

test("an empty library's wizard speaks once; Escape closes it without taking the focus; axe light and dark", async ({ page }) => {
  await page.goto("./#/quiz");
  const bubble = tip(page, "library");
  await expect(bubble).toHaveText("Hi, I'm Quizmage! Play a sample quiz — no typing.");
  await expect(bubble).toHaveAttribute("role", "status");
  await expect(bubble.getByRole("button", { name: "Close the tip" })).toBeVisible();
  expect(await focused(page)).not.toContain("data-tip"); // it never takes the focus
  await fitsTheWindow(page, "library");
  await axe(page, "library bubble, light");
  await page.emulateMedia({ colorScheme: "dark" });
  await axe(page, "library bubble, dark");
  await page.emulateMedia({ colorScheme: "light" });
  expect(await seenTips(page)).toEqual(["library"]);
  await page.keyboard.press("Escape");
  await expect(bubble).toHaveCount(0);
  await page.reload();
  await expect(root(page).locator(".quiz-empty")).toBeVisible();
  await expect(tip(page, "library")).toHaveCount(0);
});

test("a new quiz's first question has the wizard's bubble once; its ✕ gives the focus to the question", async ({ page }) => {
  await page.goto("./#/quiz");
  await newQuizFirstQuestion(page);
  const bubble = tip(page, "editor");
  await expect(bubble).toHaveText("Type a question and its answer — enough to play!");
  await expect(root(page).getByLabel("Question", { exact: true })).toBeFocused(); // the bubble never takes it
  await fitsTheWindow(page, "editor");
  await axe(page, "editor bubble");
  await bubble.getByRole("button", { name: "Close the tip" }).click();
  await expect(bubble).toHaveCount(0);
  await expect(root(page).getByLabel("Question", { exact: true })).toBeFocused();
  await page.goto("./#/quiz");
  await newQuizFirstQuestion(page);
  await expect(tip(page, "editor")).toHaveCount(0);
});

test("the stage bubble shows at the first game and goes with the first move", async ({ page }) => {
  for (const round of [1, 2]) {
    await page.goto("./#/quiz");
    await root(page).locator("[data-samples]").first().click();
    await root(page).locator("[data-sample]").first().click();
    await root(page).locator("[data-sample-play]").click();
    await expect(stage(page).locator('.qp-view[data-view="title"]')).toBeVisible();
    if (round === 2) {
      await expect(tip(page, "stage")).toHaveCount(0);
      break;
    }
    await expect(tip(page, "stage")).toHaveText("“Next” goes on, ‹ goes back. “Menu” has every screen.");
    await fitsTheWindow(page, "stage");
    await axe(page, "stage bubble");
    await page.locator('.qp-bar [data-control="next"]').click();
    await expect(stage(page).locator('.qp-view[data-view="title"]')).toHaveCount(0);
    await expect(tip(page, "stage")).toHaveCount(0);
  }
});

test("TV, Export and Undo tips show once each in context; Help's “Show the tips again” brings them back", async ({ page }) => {
  await openQuiz(page);
  await expect(tip(page, "tv")).toHaveText("On a TV? After “Play”: Menu → “Open audience window”.");
  await expect(tip(page, "export")).toHaveCount(0); // one tip at a time
  await fitsTheWindow(page, "tv");
  await tip(page, "tv").getByRole("button", { name: "Close the tip" }).click();
  await expect(root(page).locator("[data-play-quiz]")).toBeFocused();
  // The next visit of the quiz: the Export tip, and the TV tip no more.
  await root(page).locator("[data-up]").first().click();
  await root(page).locator(".quiz-card-open").first().click();
  await expect(tip(page, "export")).toHaveText("“Export” makes one file of the quiz to keep or send.");
  await expect(tip(page, "tv")).toHaveCount(0);
  // The first delete with Undo says what Undo is for; the next one does not.
  await root(page).locator('[data-focus="round:r1"]').click();
  await root(page).getByRole("button", { name: "Delete question 1" }).first().click();
  await expect(page.locator("[data-toasts]")).toContainText("Question 1 deleted. Deleted by mistake? Press “Undo”.");
  await root(page).getByRole("button", { name: "Delete question 1" }).first().click();
  await expect(page.locator("[data-toasts]")).toContainText("Question 1 deleted");
  await expect(page.locator("[data-toasts]")).not.toContainText("by mistake");
  expect(await seenTips(page)).toEqual(["library", "tv", "export", "undo"]);
  // Help → Quizzes → "Show the tips again": all of them once more.
  await page.goto("./#help");
  const help = page.locator('dialog[data-dialog="help"][open]');
  await help.locator('[data-help-tool="quiz"] summary').scrollIntoViewIfNeeded();
  await expect(help.locator('[data-help-tool="quiz"]')).toContainText("Tips from the wizard");
  await help.locator('[data-tips-again="quiz"]').click();
  await expect(page.getByText("The tips will show again, each at its place ✓")).toBeVisible();
  expect(await seenTips(page)).toBeNull();
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);
  await page.goto("./#/quiz");
  await expect(screen(page, "library")).toBeVisible();
  await root(page).locator(".quiz-card-open").first().click();
  await expect(tip(page, "tv")).toBeVisible();
});

for (const [lang, words] of [
  ["bg", { library: "Здравейте, аз съм Quizmage! Изиграйте примерен куиз.", name: "Напишете име на куиза и натиснете „Създай“.", editor: "Напишете въпрос и отговор — стига за игра.", close: "Затвори съвета" }],
  ["de", { library: "Hallo, ich bin Quizmage! Spiel ein Beispielquiz – ganz ohne Tippen.", name: "Gib dem Quiz einen Namen und tippe auf „Erstellen“.", editor: "Schreib eine Frage und ihre Antwort – das reicht zum Spielen!", close: "Tipp schließen" }],
] as const) {
  test(`${lang}: the bubbles speak it; the window's in two lines at most on a 360 px phone`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`./?lang=${lang}#/quiz`);
    await expect(tip(page, "library")).toHaveText(words.library);
    await expect(tip(page, "library").getByRole("button", { name: words.close })).toBeVisible();
    if (lang === "bg") expect(await lineCount(page, "library")).toBeLessThanOrEqual(2);
    await root(page).locator("[data-new-quiz]").first().click();
    await expect(tip(page, "name")).toHaveText(words.name);
    expect(await lineCount(page, "name")).toBeLessThanOrEqual(2);
    await newQuizWindow(page).locator("[data-new-quiz-create]").click();
    await root(page).locator(".quiz-round-open").first().click();
    await root(page).locator("[data-add-question]").click();
    await expect(tip(page, "editor")).toHaveText(words.editor);
    if (lang === "bg") expect(await lineCount(page, "editor")).toBeLessThanOrEqual(2);
  });
}

/** Forgets the tips seen on this device (what Help's "Show the tips again" does). */
const forgetTips = (page: Page): Promise<void> => page.evaluate(() => { localStorage.removeItem("quizzard-quiz:v1:tips.seen"); });

test("the name tip in the “New quiz” window goes on typing, a tap elsewhere, ✕ or Escape — Escape leaves the window open", async ({ page }) => {
  await page.goto("./#/quiz");
  const name = newQuizWindow(page).locator("[data-new-quiz-name]");
  const ways: readonly [string, () => Promise<void>][] = [
    ["typing", () => page.keyboard.type("Pub night")],
    ["a tap elsewhere", () => newQuizWindow(page).getByRole("heading", { name: "New quiz" }).click()],
    ["✕", () => tip(page, "name").getByRole("button", { name: "Close the tip" }).click()],
    ["Escape", () => page.keyboard.press("Escape")],
  ];
  for (const [way, close] of ways) {
    await forgetTips(page);
    await root(page).locator("[data-new-quiz]").first().click();
    await expect(tip(page, "name"), way).toHaveText("Type a name for your quiz, then press “Create”.");
    await expect(name).toBeFocused(); // never the bubble
    expect(await seenTips(page)).toEqual(expect.arrayContaining(["name"]));
    expect(await seenTips(page)).not.toContain("round"); // a tip not reached is not counted
    await close();
    await expect(tip(page, "name"), way).toHaveCount(0);
    await expect(newQuizWindow(page), way).toBeVisible();
    if (way === "Escape" || way === "✕") await expect(name, way).toBeFocused();
    await newQuizWindow(page).locator("[data-new-quiz-cancel]").click();
    await expect(newQuizWindow(page)).toHaveCount(0);
  }
  // Seen once: the next window has no bubble.
  await root(page).locator("[data-new-quiz]").first().click();
  await expect(name).toBeFocused();
  await expect(tip(page, "name")).toHaveCount(0);
});

test("one bubble at a time: the library's goes with the tap on “New quiz”, the window's has axe light and dark", async ({ page }) => {
  await page.goto("./#/quiz");
  await expect(tip(page, "library")).toBeVisible();
  await root(page).locator("[data-new-quiz]").first().click();
  await expect(tip(page, "name")).toBeVisible();
  await expect(root(page).locator("[data-tip]")).toHaveCount(1);
  await axe(page, "name bubble, light");
  await page.emulateMedia({ colorScheme: "dark" });
  await axe(page, "name bubble, dark");
  await page.emulateMedia({ colorScheme: "light" });
});

/** The rectangles of two elements overlap (by more than a rounding pixel). */
async function overlaps(page: Page, a: string, b: string): Promise<boolean> {
  const [boxA, boxB] = [await page.locator(a).first().boundingBox(), await page.locator(b).first().boundingBox()];
  if (!boxA || !boxB) return false;
  return boxA.x + 1 < boxB.x + boxB.width && boxB.x + 1 < boxA.x + boxA.width && boxA.y + 1 < boxB.y + boxB.height && boxB.y + 1 < boxA.y + boxA.height;
}

const TIP = (id: string): string => `[data-miniapp="quiz"] [data-tip="${id}"]`;
const IN_QUIZ = (selector: string): string => `[data-miniapp="quiz"] ${selector}:visible`;

for (const size of [{ width: 320, height: 568 }, { width: 360, height: 740 }, { width: 1280, height: 800 }] as const) {
  test(`${String(size.width)} px: the window's bubble covers neither the name, the language nor Create`, async ({ page, isMobile, browserName }) => {
    test.skip(isMobile || browserName !== "chromium", "the sizes are set here: the Chromium project runs them");
    await page.setViewportSize(size);
    await page.goto("./#/quiz");
    await root(page).locator("[data-new-quiz]").first().click();
    await expect(tip(page, "name")).toBeVisible();
    await fitsTheWindow(page, "name");
    for (const target of ["[data-new-quiz-name]", "[data-new-quiz-language]", "[data-new-quiz-create]"]) expect(await overlaps(page, TIP("name"), IN_QUIZ(target)), target).toBe(false);
  });
}

test("Help's “Show the tips again” brings the window's bubble back", async ({ page }) => {
  await page.goto("./#/quiz");
  await createNewQuiz(page);
  await page.goto("./#/quiz");
  await root(page).locator("[data-new-quiz]").first().click();
  await expect(newQuizWindow(page)).toBeVisible();
  await expect(tip(page, "name")).toHaveCount(0);
  await newQuizWindow(page).locator("[data-new-quiz-cancel]").click();
  // The closed window steps back over its history entry; an address typed within those few ms would meet that step.
  await expect.poll(() => page.evaluate(() => (history.state as { quizzardSub?: number } | null)?.quizzardSub ?? 0)).toBe(0);
  await page.goto("./#help");
  const help = page.locator('dialog[data-dialog="help"][open]');
  await help.locator('[data-help-tool="quiz"] summary').scrollIntoViewIfNeeded();
  await help.locator('[data-tips-again="quiz"]').click();
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);
  await page.goto("./#/quiz");
  await root(page).locator("[data-new-quiz]").first().click();
  await expect(tip(page, "name")).toBeVisible();
});

test.describe("without the switch", () => {
  test("the e2e build shows no tip and stores nothing, so other specs never meet one", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("./#/quiz");
    await expect(root(page).locator(".quiz-empty")).toBeVisible();
    await expect(root(page).locator("[data-tip]")).toHaveCount(0);
    expect(await seenTips(page)).toBeNull();
    await context.close();
  });
});

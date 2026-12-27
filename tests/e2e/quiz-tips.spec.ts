import { expect, test, type Locator, type Page } from "@playwright/test";
import { axe, chooseCards, createNewQuiz, focused, newQuizWindow, openQuiz, root, screen, stage } from "./support/quiz-ux.ts";
import { seenTips, showTips, tip } from "./support/tips.ts";
import { backToLibrary, fromMenu, isDesk, tool } from "./support/quiz-desk.ts";

// The wizard's tips (DESIGN-2026-12-05 §5 #7, #9; quiz creator screens/tips.ts): bubbles at first-run moments
// (an empty "Your quizzes", the stage, the guided start's hand-over — DECISIONS 2026-12-13) and three tips in context
// (playing on a TV, Export, the first Undo after a delete), each once per device, closed with ✕, Escape or a tap
// elsewhere, all shown again by Help's "Show the tips again", which also brings the guided start back. The guided
// start's own steps are in quiz-new.spec.ts; here its words in Bulgarian and German. The e2e build hides them; this
// spec turns them on (support/tips.ts).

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
  await expect(tool(page).locator("[data-play-quiz]")).toBeFocused();
  // The next visit of the quiz: the Export tip, and the TV tip no more.
  await backToLibrary(page);
  await root(page).locator(".quiz-card-open").first().click();
  // In the workspace Export is a line of the bar's "⋯".
  await expect(tip(page, "export")).toHaveText(isDesk(page) ? "“⋯” → “Export” makes one file of the quiz to keep or send." : "“Export” makes one file of the quiz to keep or send.");
  await expect(tip(page, "tv")).toHaveCount(0);
  // The first delete with Undo says what Undo is for; the next one does not.
  await root(page).locator('[data-focus="round:r1"]').click();
  const firstQuestion = root(page).locator("[data-question]").first();
  await fromMenu(firstQuestion, "data-delete");
  await expect(page.locator("[data-toasts]")).toContainText("Question 1 deleted. Deleted by mistake? Press “Undo”.");
  await fromMenu(firstQuestion, "data-delete");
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

/** How many lines a guide heading's words take (its bubble is the `h2`). */
const headingLines = (heading: Locator): Promise<number> =>
  heading.evaluate((text) => {
    const style = getComputedStyle(text);
    return Math.round((text.getBoundingClientRect().height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) / parseFloat(style.lineHeight));
  });

for (const [lang, words] of [
  ["bg", { library: "Здравейте, аз съм Quizmage! Изиграйте примерен куиз.", name: "Как се казва вашият куиз?", kind: "Какъв да е първият рунд?", editor: "Напишете въпрос и отговор — стига за игра.", ready: "Отворете Рунд 1, за да добавите още въпроси.", readyPane: "Готово за игра. Още въпроси добавяте с „Добави въпрос“.", add: "Добави въпрос", close: "Затвори съвета", answer: "Сена" }],
  ["de", { library: "Hallo, ich bin Quizmage! Spiel ein Beispielquiz – ganz ohne Tippen.", name: "Wie heißt dein Quiz?", kind: "Welche Art von Runde kommt zuerst?", editor: "Schreib Frage und Antwort – das reicht zum Spielen!", ready: "Öffne Runde 1, um weitere Fragen hinzuzufügen.", readyPane: "Bereit zum Spielen. Mehr Fragen mit „Frage hinzufügen“.", add: "Frage hinzufügen", close: "Tipp schließen", answer: "Seine" }],
] as const) {
  test(`${lang}: the wizard speaks it — every step's heading and the hand-over in two lines at most on a 360 px phone`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`./?lang=${lang}#/quiz`);
    await expect(tip(page, "library")).toHaveText(words.library);
    await expect(tip(page, "library").getByRole("button", { name: words.close })).toBeVisible();
    if (lang === "bg") expect(await lineCount(page, "library")).toBeLessThanOrEqual(2);
    await root(page).locator("[data-new-quiz]").first().click();
    const heading = (scope: Locator): Locator => scope.locator("[data-guide-heading] h2");
    await expect(heading(newQuizWindow(page))).toHaveText(words.name);
    expect(await headingLines(heading(newQuizWindow(page)))).toBeLessThanOrEqual(2);
    await newQuizWindow(page).locator("[data-new-quiz-create]").click();
    await expect(heading(newQuizWindow(page))).toHaveText(words.kind);
    expect(await headingLines(heading(newQuizWindow(page)))).toBeLessThanOrEqual(2);
    await newQuizWindow(page).locator("[data-pick-standard]").click();
    await expect(heading(screen(page, "editor"))).toHaveText(words.editor);
    expect(await headingLines(heading(screen(page, "editor")))).toBeLessThanOrEqual(2);
    await root(page).locator("[data-prompt]").fill("?");
    await root(page).locator("[data-open-answer]").fill(words.answer);
    await root(page).locator("[data-done]").click();
    await expect(tip(page, "ready")).toHaveText(words.ready);
    expect(await lineCount(page, "ready")).toBeLessThanOrEqual(2);
  });

  test(`${lang}: at 1000 px the hand-over speaks of “${words.add}” — the round is open beside the rounds`, async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.goto(`./?lang=${lang}#/quiz`);
    await root(page).locator("[data-new-quiz]").first().click();
    await newQuizWindow(page).locator("[data-new-quiz-create]").click();
    await newQuizWindow(page).locator("[data-pick-standard]").click();
    await root(page).locator("[data-prompt]").fill("?");
    await root(page).locator("[data-open-answer]").fill(words.answer);
    await root(page).locator("[data-done]").click();
    await expect(root(page).locator('[data-screen="quiz"] .quiz-pane--round [data-add-question]')).toHaveText(words.add);
    await expect(tip(page, "ready")).toHaveText(words.readyPane);
    expect(await lineCount(page, "ready")).toBeLessThanOrEqual(2);
  });
}

test("the hand-over hint covers neither Play nor the round's card, and goes on a tap elsewhere; axe light and dark", async ({ page }) => {
  if (isDesk(page)) await page.setViewportSize({ width: 1000, height: 1000 }); // the workspace has no hand-over: Play is beside the question (quiz-desk-guide.spec.ts)
  await page.goto("./#/quiz");
  await root(page).locator("[data-new-quiz]").first().click();
  await newQuizWindow(page).locator("[data-new-quiz-create]").click();
  await newQuizWindow(page).locator("[data-pick-standard]").click();
  await root(page).locator("[data-prompt]").fill("Which river flows through Paris?");
  await root(page).locator("[data-open-answer]").fill("The Seine");
  await root(page).locator("[data-done]").click();
  await expect(tip(page, "ready")).toBeVisible();
  await fitsTheWindow(page, "ready");
  for (const target of ["[data-play-quiz]", ".quiz-round-open"]) expect(await overlaps(page, TIP("ready"), IN_QUIZ(target)), target).toBe(false);
  await axe(page, "hand-over, light");
  await page.emulateMedia({ colorScheme: "dark" });
  await axe(page, "hand-over, dark");
  await tool(page).locator("[data-total-rounds]").click();
  await expect(tip(page, "ready")).toHaveCount(0);
});

/** The rectangles of two elements overlap (by more than a rounding pixel). */
async function overlaps(page: Page, a: string, b: string): Promise<boolean> {
  const [boxA, boxB] = [await page.locator(a).first().boundingBox(), await page.locator(b).first().boundingBox()];
  if (!boxA || !boxB) return false;
  return boxA.x + 1 < boxB.x + boxB.width && boxB.x + 1 < boxA.x + boxA.width && boxA.y + 1 < boxB.y + boxB.height && boxB.y + 1 < boxA.y + boxA.height;
}

const TIP = (id: string): string => `[data-miniapp="quiz"] [data-tip="${id}"]`;
const IN_QUIZ = (selector: string): string => `[data-miniapp="quiz"] ${selector}:visible`;

test("Help's “Show the tips again” brings the guided start's first question back", async ({ page }) => {
  await page.goto("./#/quiz");
  await createNewQuiz(page, "Safe night", "safe"); // the guide is had: a special round opens ready to fill
  await page.goto("./#/quiz");
  await createNewQuiz(page); // no step 3 any more: its round opens
  await page.goto("./#help");
  const help = page.locator('dialog[data-dialog="help"][open]');
  await help.locator('[data-help-tool="quiz"] summary').scrollIntoViewIfNeeded();
  await help.locator('[data-tips-again="quiz"]').click();
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);
  await page.goto("./#/quiz");
  await root(page).locator("[data-new-quiz]").first().click();
  await newQuizWindow(page).locator("[data-new-quiz-create]").click();
  await newQuizWindow(page).locator("[data-pick-standard]").click();
  await expect(screen(page, "editor").locator("[data-guide-heading]")).toBeVisible();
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

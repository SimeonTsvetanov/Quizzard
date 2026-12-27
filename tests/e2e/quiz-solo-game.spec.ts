import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { control, panel, root, stage, view } from "./support/quiz-ux.ts";
import { tool } from "./support/quiz-desk.ts";

// Playing alone, the game around the slide (docs/quiz-creator/SOLO-PLAN.md SO-05; SOLO-SPEC S1, S10, S12): a quiz
// with a tiebreak goes from the last board straight to the final (one team has no tie); a team added in the middle
// makes it a normal game that keeps its points, and removing it again makes it a solo game without answers whose rounds
// with points keep them by hand; with the
// room's window open, the answers and the marks are given in the host's panel and the room's window only shows them —
// never a control, the teams screen's bubble or the score screen's. The whole walk: quiz-solo.spec.ts.

const PLANETS = [
  { id: "a", text: "Mars" },
  { id: "b", text: "Europa" },
  { id: "c", text: "Venus" },
];
const question = (id: string, prompt: string, answer: object): object => ({
  id,
  kind: "text",
  prompt,
  answer,
});
const round = (id: string, kind: string, questions: readonly object[]): object => ({
  id,
  kind,
  name: id,
  defaults: { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "open" },
  questions,
  manualAdvance: true,
});

/** A quiz file for one team: r1 a choice and an open question, r2 one choice, and a tiebreak. */
const QUIZ = {
  format: "quizzard-quiz",
  version: 1,
  media: [],
  quiz: {
    id: "solo-game",
    name: "Alone again",
    createdAt: "2026-12-08T10:00:00.000Z",
    updatedAt: "2026-12-08T10:00:00.000Z",
    language: "en",
    settings: { teams: 1 },
    rounds: [
      round("r1", "standard", [
        question("c1", "Which planet is red?", {
          type: "choice",
          options: PLANETS,
          correct: ["a"],
        }),
        question("o1", "Which river flows through Paris?", { type: "open", text: "The Seine" }),
      ]),
      round("r2", "standard", [
        question("c2", "Which moon is icy?", { type: "choice", options: PLANETS, correct: ["b"] }),
      ]),
      round("tb", "tiebreak", [
        question("tq1", "In what year did the Berlin Wall fall?", { type: "number", value: 1989 }),
      ]),
    ],
  },
};

const prompt = (scope: Locator): Locator => scope.locator(".quiz-slide-prompt");
const shown = (page: Page): Locator => stage(page).locator(".qp-view");

/** Puts the quiz into the library and plays it: the title is on the stage. */
async function openPlayer(page: Page): Promise<void> {
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [QUIZ]);
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await tool(page).locator("[data-play-quiz]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
}

/** Moves on with Space until a view of that name is on show. */
async function nextUntil(page: Page, name: string): Promise<void> {
  for (
    let press = 0;
    press < 16 && (await shown(page).getAttribute("data-view")) !== name;
    press += 1
  )
    {await page.keyboard.press("Space");}
  await expect(shown(page)).toHaveAttribute("data-view", name);
}

/** Moves on with Space until the slide asks this question. */
async function nextToQuestion(page: Page, text: string): Promise<void> {
  for (
    let press = 0;
    press < 16 && !(await prompt(stage(page)).filter({ hasText: text }).isVisible());
    press += 1
  )
    {await page.keyboard.press("Space");}
  await expect(prompt(stage(page))).toHaveText(text);
}

/** Round 1 played alone: c1 right, o1 typed and marked right — 2 points; ends on its board. */
async function playRoundOne(page: Page): Promise<void> {
  await nextToQuestion(page, "Which planet is red?");
  await stage(page).getByRole("button", { name: "A Mars", exact: true }).click();
  await nextToQuestion(page, "Which river flows through Paris?");
  await stage(page).getByRole("textbox", { name: "Your answer" }).fill("Seine");
  await page.keyboard.press("Enter");
  await nextUntil(page, "score");
  await stage(page).locator('[data-solo-row="o1"] [data-solo-mark="right"]').click();
  await page.keyboard.press("Space");
  await expect(view(page, "board").locator("[data-board-total]")).toHaveText("2");
}

test("one team never sees the tie or the tiebreak: the last board leads to the final", async ({
  page,
}) => {
  await openPlayer(page);
  await playRoundOne(page);
  await nextToQuestion(page, "Which moon is icy?");
  await stage(page).getByRole("button", { name: "B Europa", exact: true }).click();
  await nextUntil(page, "board");
  await expect(view(page, "board").locator("[data-board-total]")).toHaveText("3");
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "final");
  await expect(view(page, "final").locator(".qp-heading")).toHaveText("3 of 3 points");
  // E-05 (2026-12-11): the main button plays again; nothing is left to go forward to.
  await expect(control(page, "next")).toHaveAccessibleName("Play again");
  await expect(control(page, "forward")).toHaveAttribute("aria-disabled", "true");
});

test("a team added in the middle makes a normal game that keeps the points; removed again, the game is solo without answers", async ({
  page,
}) => {
  await openPlayer(page);
  await playRoundOne(page);
  const menu = page.locator('[data-dialog="menu"]');
  await page.keyboard.press("KeyM");
  await menu.locator('[data-jump-screen="teams"]').click();
  await view(page, "teams-view").getByRole("button", { name: "Add team" }).click();
  await expect(view(page, "teams-view").locator("[data-team-name]")).toHaveCount(2);
  await expect(view(page, "teams-view").getByRole("note")).toHaveCount(0);

  // A normal game: the options are painted, the score screen the table; round 1's points stay.
  await nextToQuestion(page, "Which moon is icy?");
  await expect(stage(page).locator("button.qp-solo-option")).toHaveCount(0);
  await nextUntil(page, "score");
  await expect(stage(page).locator("[data-solo-row]")).toHaveCount(0);
  // On an upright stage the table is the screen's second part (the answers come first).
  await expect(stage(page).locator(".qp-score-table")).toBeAttached();
  await page.keyboard.press("KeyS");
  await expect(page.locator('[data-dialog="scores"] [data-cell="t1:r1"]')).toHaveValue("2");
  await page.keyboard.press("Escape");

  // Back to one team: solo again. Round 1 has points, so it keeps them by hand (its slide takes no answer, its score
  // screen is the stepper); round 2 had none, so its slide takes answers again.
  await page.keyboard.press("KeyM");
  await menu.locator('[data-jump-screen="teams"]').click();
  await view(page, "teams-view").locator("[data-team-remove]").last().click();
  await expect(view(page, "teams-view").locator("[data-team-name]")).toHaveCount(1);
  await expect(view(page, "teams-view").getByRole("note")).toBeVisible();
  await nextToQuestion(page, "Which planet is red?");
  await expect(stage(page).locator("button.qp-solo-option")).toHaveCount(0);
  await nextUntil(page, "board");
  await expect(view(page, "board").locator("[data-board-total]")).toHaveText("2");
  await nextToQuestion(page, "Which moon is icy?");
  await expect(stage(page).locator("button.qp-solo-option")).toHaveCount(3);
  await expect(stage(page).locator('button.qp-solo-option[aria-pressed="true"]')).toHaveCount(0);
});

test("two windows: the host's panel takes the answers and the marks; the room's window shows them, with no control and no bubble", async ({
  page,
  context,
}) => {
  await openPlayer(page);
  await page.keyboard.press("Space");
  await expect(view(page, "teams-view").getByRole("note")).toBeVisible();
  const opened = context.waitForEvent("page");
  await page.keyboard.press("KeyM");
  await page.locator('[data-dialog="menu"] [data-menu="audience"]').click();
  const audience = await opened;
  const room = stage(audience);
  await expect(room.locator('[data-view="teams-view"]')).toBeVisible();
  await expect(room.locator(".qp-bubble")).toHaveCount(0);
  await expect(panel(page).getByRole("note")).toBeVisible();
  const forward = panel(page).locator('[data-control="next"]');

  // A pick in the panel is the room's pick; the room has no button to press.
  for (let press = 0; press < 2; press += 1) await forward.click();
  await expect(prompt(room)).toHaveText("Which planet is red?");
  await panel(page).getByRole("button", { name: "A Mars", exact: true }).click();
  await expect(panel(page).getByRole("button", { name: "A Mars", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(room.locator("[data-picked]")).toHaveText("AMars");
  await expect(room.locator("button, input")).toHaveCount(0);
  // The panel's answer card keeps the right answer for the answer slides (§6 Q2): no text of it, for any reader.
  const answerCard = panel(page).locator('[data-card="answer"]');
  await expect(answerCard).toContainText("Playing alone: the right answer shows after the round's questions.");
  await expect(answerCard).not.toContainText("Mars");
  await expect(answerCard.locator("[data-host-answer]")).toHaveCount(0);

  // A typed answer: typed in the panel, read in the room.
  await forward.click();
  await expect(prompt(room)).toHaveText("Which river flows through Paris?");
  await panel(page).getByRole("textbox", { name: "Your answer" }).fill("Seine");
  await panel(page).getByRole("textbox", { name: "Your answer" }).press("Enter");
  await expect(room.locator(".qp-solo-field")).toHaveText("Seine");
  await expect(answerCard).not.toContainText("Seine");
  await expect(answerCard.locator("[data-host-answer]")).toHaveCount(0);
  await expect(room.locator("button, input")).toHaveCount(0);

  // The score screen: the marks in the panel; a refused "next" shows its bubble there and nowhere else.
  for (
    let press = 0;
    press < 12 && !(await room.locator('[data-view="score"]').isVisible());
    press += 1
  )
    {await forward.click();}
  await expect(room.locator('[data-view="score"] [data-solo-row]')).toHaveCount(2);
  await expect(room.locator("[data-solo-mark]")).toHaveCount(0);
  await forward.click();
  await expect(panel(page).locator(".qp-solo-gate .qp-bubble")).toHaveText(
    "Mark each typed answer as right or wrong first.",
  );
  await expect(room.locator('[data-view="score"]')).toBeVisible();
  await expect(room.locator(".qp-bubble")).toHaveCount(0);
  await panel(page).locator('[data-solo-row="o1"] [data-solo-mark="right"]').click();
  await expect(room.locator('[data-solo-row="o1"]')).toHaveAttribute("data-mark", "right");
  await expect(room.locator("[data-solo-sum]")).toHaveText("This round: 2 points");
  await forward.click();
  await expect(room.locator('[data-view="board"] [data-board-total]')).toHaveText("2");
});

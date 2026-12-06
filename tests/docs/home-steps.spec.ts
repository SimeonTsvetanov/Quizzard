// `pnpm docs:images` also makes the pictures of Home's "How it works" (app/index.html, how-it-works.css): one per
// step — Make, Play, Score — in the light and the dark theme, from the real app with the docs' sample quiz. A small
// 16:10 window (640 × 400 at 1.25×, so 800 × 500 pixels, the size index.html declares), reduced motion, English;
// written as WebP into app/public/how-it-works/ (committed: the build does not run a browser).
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { heroGame, playSavedGame, seedQuiz, settle, tipsSeen } from "./shots.ts";

/** Where the pictures go; app/index.html names them `<step>-<theme>.webp`. */
const FOLDER = "app/public/how-it-works";
/** WebP quality: the UI's text stays clean at the size Home shows it, at about 15–35 KB a picture. */
const QUALITY = 74;
const HIDE_TOASTS = "[data-toasts] { display: none; }";
const quizRoot = '[data-miniapp="quiz"]';
const stage = '.qp-stage[data-stage="live"]';

/** One step's picture: its name and how to bring the app there. */
interface StepShot {
  readonly name: "make" | "play" | "score";
  readonly setUp: (page: Page) => Promise<void>;
}

const STEPS: readonly StepShot[] = [
  {
    // Make: the sample quiz open in the creator — its rounds, its totals and Play.
    name: "make",
    setUp: async (page) => {
      await seedQuiz(page);
      await page.locator(`${quizRoot} .quiz-card-open`).first().click();
      await page.locator(`${quizRoot} [data-play-quiz]`).waitFor();
      await settle(page);
    },
  },
  {
    // Play: the stage on a question, as the room sees it on the TV.
    name: "play",
    setUp: async (page) => {
      await seedQuiz(page);
      await page.locator(`${quizRoot} .quiz-card-open`).first().click();
      await page.locator(`${quizRoot} [data-play-quiz]`).click();
      await page.locator(`${stage} [data-view="title"]`).waitFor();
      for (let press = 0; press < 3; press += 1) await page.keyboard.press("Space");
      await page.locator(`${stage} .quiz-slide-prompt`).waitFor();
      await page.keyboard.press("KeyT"); // the timer rests: the picture is the same every time
      await settle(page);
    },
  },
  {
    // Score: the podium of a finished game, the teams' heroes on it and the winner on top.
    name: "score",
    setUp: async (page) => { await playSavedGame(page, heroGame([3, 2, 1, 0], [0, 0, 3, 5]), "final", 0); },
  },
];

mkdirSync(FOLDER, { recursive: true });

for (const step of STEPS) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`Home step picture ${step.name}-${colorScheme}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 1.25, colorScheme, reducedMotion: "reduce", locale: "en-US", bypassCSP: true });
      await context.addInitScript(tipsSeen);
      const page = await context.newPage();
      await page.goto("./");
      await expect(page.getByRole("heading", { level: 1 })).toBeAttached(); // explicit ready signal, never networkidle
      await step.setUp(page);
      await page.mouse.move(-1, -1); // no hover state in the picture
      const png = await page.screenshot({ animations: "disabled", style: HIDE_TOASTS });
      await sharp(png).webp({ quality: QUALITY, effort: 6 }).toFile(`${FOLDER}/${step.name}-${colorScheme}.webp`);
      await context.close();
    });
  }
}

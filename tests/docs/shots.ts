// The screenshots the user docs use (engineering → user-docs §6). The docs-writer agent adds
// one entry per image a page needs; `pnpm docs:images` writes docs/images/[<page>/]<name>-{light,dark}.png.
// The four images the README also shows (home, teams-result, scores-game, answer-sheet) have `page: ""`
// and sit directly in docs/images/; every other image is in the folder of the page that embeds it.
// Sample data only: mixed, real-looking first names, no personal data. Home's step pictures (home-steps.spec.ts)
// reuse the helpers exported here.
import { readFileSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";
import { APP_LANGUAGES, type AppLang } from "../../app.config.ts";

/** One docs image: where it goes, how to reach the state, and what to crop to. */
export interface DocsShot {
  /** Page folder under docs/images/, e.g. "back-up-and-move-your-data"; "" = directly in docs/images/ (images the README shares). */
  readonly page: string;
  /** Image name without theme suffix, e.g. "settings". */
  readonly name: string;
  /** Viewport: "phone" (390×844) or "desktop" (1280×800). */
  readonly device: "phone" | "desktop";
  /** Brings the app into the state to capture (sample data only — never personal data). */
  readonly setUp: (page: Page) => Promise<void>;
  /** Part of the page to crop to; whole viewport when omitted. */
  readonly crop?: (page: Page) => Locator;
  /** Parts to cover with a solid mask (personal or changing data). */
  readonly mask?: (page: Page) => Locator[];
  /** Keep toasts visible — only for an image that documents a toast (hidden by default). */
  readonly showToasts?: boolean;
}

/** The tool's own saved data (`app.id` of the tool + `:v1:` + key); the screens read it when they open. */
const TEAMS_KEY = "quizzard-teams:v1:";
const SHEET_KEY = "quizzard-sheet:v1:game";

/** Stores JSON values under localStorage keys, the way the shell's storage module does. */
async function seed(page: Page, entries: Readonly<Record<string, unknown>>): Promise<void> {
  await page.evaluate((items) => {
    for (const [key, value] of Object.entries(items)) localStorage.setItem(key, JSON.stringify(value));
  }, entries);
}

/** Opens a tool the way a link does, then waits until its screen is there. */
async function openTool(page: Page, hash: string, ready: (page: Page) => Promise<void>): Promise<void> {
  await page.evaluate((target) => { location.hash = target; }, hash);
  await ready(page);
}

/** "Ready to work offline ✓" in each language (app/src/i18n/<lang>.ts `update.offlineReady`, without the ✓). */
const OFFLINE_READY: Readonly<Record<AppLang, string>> = { en: "Ready to work offline", bg: "Готово за работа без интернет", de: "Bereit für die Nutzung offline" };

/**
 * "Ready to work offline ✓" appears a moment after the first load and goes by itself. Wait until it
 * has gone, so it never covers the top of the screen (the shots also hide toasts as a safety net).
 * Read in the language on show (`<html lang>`): the language pictures of the tool pages wait for theirs.
 */
async function waitOutOfflineToast(page: Page): Promise<void> {
  const lang = await page.locator("html").getAttribute("lang");
  const text = APP_LANGUAGES.find((one) => one === lang);
  const toast = page.locator("[data-toasts]").getByText(OFFLINE_READY[text ?? "en"]);
  await toast.waitFor({ state: "visible", timeout: 10_000 }).catch(() => undefined); // already gone or not shown
  await toast.waitFor({ state: "hidden", timeout: 15_000 });
}

/** Takes the focus ring and the caret out of the picture. */
async function blurFocus(page: Page): Promise<void> {
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
}

/** The quiz of the Quizzes pictures: two rounds, five text questions, one with several right options. */
const QUIZ_FILE = {
  format: "quizzard-quiz",
  version: 1,
  media: [],
  quiz: {
    id: "docs-quiz", name: "Pub night", createdAt: "2026-11-23T18:00:00.000Z", updatedAt: "2026-11-23T18:00:00.000Z", language: "en", settings: { teams: 4 },
    rounds: [
      {
        id: "r1", kind: "standard", name: "History", defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" },
        questions: [
          { id: "q1", kind: "text", prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" }, explanation: "It splits around two islands." },
          { id: "q2", kind: "text", prompt: "Which of these are planets?", answer: { type: "choice", options: [{ id: "a", text: "Mars" }, { id: "b", text: "Europa" }, { id: "c", text: "Venus" }], correct: ["a", "c"] } },
          { id: "q3", kind: "text", prompt: "The Great Wall of China is visible from the Moon.", answer: { type: "trueFalse", correct: false } },
        ],
      },
      {
        id: "r2", kind: "standard", name: "Music", defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" },
        questions: [
          { id: "q4", kind: "text", prompt: "Name the band and the song.", answer: { type: "open", text: "Queen — Bohemian Rhapsody" }, points: { value: 2, note: "1 for the band, 1 for the song" } },
          { id: "q5", kind: "text", prompt: "Which instrument has 88 keys?", answer: { type: "open", text: "The piano" } },
        ],
      },
    ],
  },
};

/** The same quiz in Bulgarian (same ids, so a saved game fits both), for Home's "How it works" pictures in Bulgarian. */
export const QUIZ_FILE_BG = {
  ...QUIZ_FILE,
  quiz: {
    ...QUIZ_FILE.quiz, name: "Куиз вечер", language: "bg",
    rounds: [
      {
        ...QUIZ_FILE.quiz.rounds[0], name: "История",
        questions: [
          { id: "q1", kind: "text", prompt: "Коя река тече през Париж?", answer: { type: "open", text: "Сена" }, explanation: "Разделя се около два острова." },
          { id: "q2", kind: "text", prompt: "Кои от тези са планети?", answer: { type: "choice", options: [{ id: "a", text: "Марс" }, { id: "b", text: "Европа" }, { id: "c", text: "Венера" }], correct: ["a", "c"] } },
          { id: "q3", kind: "text", prompt: "Великата китайска стена се вижда от Луната.", answer: { type: "trueFalse", correct: false } },
        ],
      },
      {
        ...QUIZ_FILE.quiz.rounds[1], name: "Музика",
        questions: [
          { id: "q4", kind: "text", prompt: "Назовете групата и песента.", answer: { type: "open", text: "Queen — Bohemian Rhapsody" }, points: { value: 2, note: "1 за групата, 1 за песента" } },
          { id: "q5", kind: "text", prompt: "Кой инструмент има 88 клавиша?", answer: { type: "open", text: "Пианото" } },
        ],
      },
    ],
  },
};

/** The same quiz in German (same ids), for Home's "How it works" pictures in German (languages PLAN G-05; GLOSSARY-de.md). */
export const QUIZ_FILE_DE = {
  ...QUIZ_FILE,
  quiz: {
    ...QUIZ_FILE.quiz, name: "Quizabend", language: "de",
    rounds: [
      {
        ...QUIZ_FILE.quiz.rounds[0], name: "Geschichte",
        questions: [
          { id: "q1", kind: "text", prompt: "Welcher Fluss fließt durch Paris?", answer: { type: "open", text: "Die Seine" }, explanation: "Sie teilt sich um zwei Inseln." },
          { id: "q2", kind: "text", prompt: "Welche davon sind Planeten?", answer: { type: "choice", options: [{ id: "a", text: "Mars" }, { id: "b", text: "Europa" }, { id: "c", text: "Venus" }], correct: ["a", "c"] } },
          { id: "q3", kind: "text", prompt: "Die Chinesische Mauer ist vom Mond aus zu sehen.", answer: { type: "trueFalse", correct: false } },
        ],
      },
      {
        ...QUIZ_FILE.quiz.rounds[1], name: "Musik",
        questions: [
          { id: "q4", kind: "text", prompt: "Nenne die Band und den Song.", answer: { type: "open", text: "Queen — Bohemian Rhapsody" }, points: { value: 2, note: "1 für die Band, 1 für den Song" } },
          { id: "q5", kind: "text", prompt: "Welches Instrument hat 88 Tasten?", answer: { type: "open", text: "Das Klavier" } },
        ],
      },
    ],
  },
};

/** Puts the sample quiz into the library of Quizzes (its IndexedDB database) and opens the library. */
export async function seedQuiz(page: Page, file: object = QUIZ_FILE): Promise<void> {
  await openTool(page, "#/quiz", async (p) => { await p.locator('[data-miniapp="quiz"] [data-screen="library"]').waitFor(); });
  await page.evaluate((record) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("quizzard-quiz");
    request.onsuccess = () => {
      const transaction = request.result.transaction("quizzes", "readwrite");
      transaction.objectStore("quizzes").put(record);
      transaction.oncomplete = () => { request.result.close(); resolve(); };
      transaction.onerror = () => { reject(new Error("seed failed")); };
    };
  }), file);
  await page.reload();
  await page.locator('[data-miniapp="quiz"] .quiz-card').first().waitFor();
  await waitOutOfflineToast(page);
}

/** Lets the cards finish arriving, so no picture is taken in the middle of a move. */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(() => Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished.catch(() => undefined))));
  await blurFocus(page);
}

/** A quiz with a Golden pyramid and a Safe (the core's own fixture), for the pictures of the special rounds. */
const SPECIAL_FILE = JSON.parse(readFileSync(new URL("../../miniapps/quiz/packages/core/test/fixtures/v1/special-rounds.quiz.json", import.meta.url), "utf8")) as object;

const quizRoot = '[data-miniapp="quiz"]';
const stage = '.qp-stage[data-stage="live"]';

/** Seeds a quiz, opens it and starts Play on its title screen. */
async function playQuiz(page: Page, file: object = QUIZ_FILE): Promise<void> {
  await seedQuiz(page, file);
  await page.locator(`${quizRoot} .quiz-card-open`).first().click();
  await page.locator(`${quizRoot} [data-play-quiz]`).click();
  await page.locator(`${stage} [data-view="title"]`).waitFor();
}

/** Jumps to a screen through the player's menu: the `nth` tile of a kind ("answers", "score"). */
async function jumpTo(page: Page, screen: string, nth: number): Promise<void> {
  await page.keyboard.press("KeyM");
  await page.locator(`[data-dialog="menu"] [data-jump-screen="${screen}"]`).nth(nth).click();
}

/** The tiebreak questions of the sample quiz: three Number questions (a year, a count, a height), each with the right number. */
const TIEBREAK_ROUND = {
  id: "tb", kind: "tiebreak", name: "Tiebreak", defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" },
  questions: [
    { id: "tq1", kind: "text", prompt: "How many bones has an adult human?", answer: { type: "number", value: 206 }, explanation: "A baby has about 300." },
    { id: "tq2", kind: "text", prompt: "In what year did the Berlin Wall fall?", answer: { type: "number", value: 1989 } },
    { id: "tq3", kind: "text", prompt: "How high is Mount Everest, in metres?", answer: { type: "number", value: 8849, unit: "m" } },
  ],
};

/** The sample quiz with its tiebreak questions after the two rounds. */
const TIEBREAK_FILE = { ...QUIZ_FILE, quiz: { ...QUIZ_FILE.quiz, rounds: [...QUIZ_FILE.quiz.rounds, TIEBREAK_ROUND] } };

/** The Quizzes pictures of "Make a quiz" and "Play a quiz". */
const QUIZ_SHOTS: readonly DocsShot[] = [
  { page: "make-a-quiz", name: "library", device: "phone", setUp: async (page) => { await seedQuiz(page); await settle(page); } },
  {
    // The "New quiz" window's first step (the guided start, DECISIONS 2026-12-13): the wizard asks the name, the quiz's language under it.
    page: "make-a-quiz", name: "new-quiz", device: "phone",
    setUp: async (page) => {
      await seedQuiz(page);
      await page.locator(`${quizRoot} [data-new-quiz]`).first().click();
      await page.locator(`${quizRoot} [data-new-quiz-name]`).fill("Friday quiz");
      await settle(page);
    },
  },
  {
    // Its second step, after Create: the first round's kind, Standard marked as the usual one.
    page: "make-a-quiz", name: "first-round", device: "phone",
    setUp: async (page) => {
      await seedQuiz(page);
      await page.locator(`${quizRoot} [data-new-quiz]`).first().click();
      await page.locator(`${quizRoot} [data-new-quiz-name]`).fill("Friday quiz");
      await page.locator(`${quizRoot} [data-new-quiz-create]`).click();
      await page.locator(`${quizRoot} [data-new-quiz-step=kind]`).waitFor();
      await settle(page);
    },
  },
  {
    // An empty library leads with "Play a sample quiz": its sheet, the app's language first.
    page: "play-a-quiz", name: "samples", device: "phone",
    setUp: async (page) => {
      await openTool(page, "#/quiz", async (p) => { await p.locator('[data-miniapp="quiz"] .quiz-empty').waitFor(); });
      await waitOutOfflineToast(page);
      await page.locator('[data-miniapp="quiz"] [data-samples]').click();
      await page.locator("[data-sheet] [data-sample]").first().waitFor();
      await settle(page);
    },
  },
  {
    page: "make-a-quiz", name: "ai", device: "phone",
    setUp: async (page) => {
      await seedQuiz(page);
      await settle(page);
      // The one-step door (0.52.0): Topic, its ideas, who plays, More options closed with its line, then the one button (0.53.1).
      // The ideas are drawn at random: fixed here, so the picture is the same at every run (the first six of the list).
      await page.evaluate(() => { Math.random = () => 0; });
      await page.locator("[data-ai-open-quiz]").click();
      await page.locator("[data-ai-topic]").fill("Rivers of Europe");
      await page.locator('[data-ai-who="family"]').check();
      await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
      await page.waitForTimeout(300);
    },
  },
  {
    // The workspace of a computer: rounds and questions, the question selected, its slide and its rows.
    page: "make-a-quiz", name: "computer", device: "desktop",
    setUp: async (page) => {
      await page.setViewportSize({ width: 1440, height: 810 });
      await seedQuiz(page);
      await page.locator(`${quizRoot} .quiz-card-open`).first().click();
      await page.locator(`${quizRoot} [data-focus="question:q2"]`).click();
      await page.locator(`${quizRoot} [data-focus="question:q2"][aria-current="true"]`).waitFor();
      await settle(page);
    },
  },
  {
    page: "make-a-quiz", name: "quiz", device: "phone",
    setUp: async (page) => {
      await page.setViewportSize({ width: 390, height: 1060 }); // tall: the header card, both rounds and the three AI buttons without scrolling
      await seedQuiz(page);
      await page.locator('[data-miniapp="quiz"] .quiz-card-open').first().click();
      await page.locator('[data-miniapp="quiz"] [data-play-quiz]').waitFor();
      await settle(page);
    },
  },
  {
    page: "make-a-quiz", name: "editor", device: "phone",
    setUp: async (page) => {
      await seedQuiz(page);
      await page.locator('[data-miniapp="quiz"] .quiz-card-open').first().click();
      await page.locator('[data-miniapp="quiz"] [data-focus="round:r1"]').click();
      await page.locator('[data-miniapp="quiz"] [data-focus="question:q1"]').click();
      await page.locator('[data-miniapp="quiz"] [data-screen="editor"]').waitFor();
      await settle(page);
    },
  },
  {
    // The open round with its questions shown (the eye) and its settings: time, points and the two switches.
    page: "make-a-quiz", name: "round", device: "phone",
    setUp: async (page) => {
      await page.setViewportSize({ width: 390, height: 1500 });
      await seedQuiz(page);
      await page.locator(`${quizRoot} .quiz-card-open`).first().click();
      await page.locator(`${quizRoot} [data-focus="round:r1"]`).click();
      await page.locator(`${quizRoot} [data-round-action="peek"]`).click();
      await page.locator(`${quizRoot} [data-round-settings] summary`).click();
      await page.locator(`${quizRoot} [data-round-one-by-one]`).waitFor();
      await settle(page);
    },
  },
  {
    // The quiz screen with its tiebreak questions: the section under the rounds, the card, its marks.
    page: "make-a-quiz", name: "tiebreak", device: "phone",
    setUp: async (page) => {
      await page.setViewportSize({ width: 390, height: 1100 });
      await seedQuiz(page, TIEBREAK_FILE);
      await page.locator(`${quizRoot} .quiz-card-open`).first().click();
      await page.locator(`${quizRoot} [data-tiebreak-card]`).waitFor();
      await settle(page);
    },
    crop: (page) => page.locator(`${quizRoot} [data-tiebreak]`),
  },
  {
    // A Number question: the right number read in the language of the app, and its unit.
    page: "make-a-quiz", name: "number", device: "phone",
    setUp: async (page) => {
      await page.setViewportSize({ width: 390, height: 1300 });
      await seedQuiz(page, TIEBREAK_FILE);
      await page.locator(`${quizRoot} .quiz-card-open`).first().click();
      await page.locator(`${quizRoot} [data-tiebreak-card] .quiz-round-open`).click();
      await page.locator(`${quizRoot} [data-focus="question:tq3"]`).click();
      await page.locator(`${quizRoot} [data-number-read]`).waitFor();
      await settle(page);
    },
    crop: (page) => page.locator(`${quizRoot} [data-number]`),
  },
  {
    page: "make-a-quiz", name: "music", device: "phone",
    setUp: async (page) => {
      await page.setViewportSize({ width: 390, height: 1300 });
      await seedQuiz(page);
      await page.locator(`${quizRoot} .quiz-card-open`).first().click();
      await page.locator(`${quizRoot} [data-quiz-more] summary`).click();
      await page.locator(`${quizRoot} [data-music-row]`).waitFor();
      await settle(page);
    },
    crop: (page) => page.locator(`${quizRoot} [data-quiz-more]`),
  },
  {
    page: "play-a-quiz", name: "answer", device: "desktop",
    setUp: async (page) => {
      await playQuiz(page);
      await jumpTo(page, "answers", 0);
      await page.keyboard.press("Space");
      await page.locator(`${stage} .quiz-slide-right`).waitFor();
      await page.waitForTimeout(1800); // the answer comes in a second after its slide
      await settle(page);
    },
  },
  {
    page: "play-a-quiz", name: "pyramid", device: "desktop",
    setUp: async (page) => {
      await playQuiz(page, SPECIAL_FILE);
      for (let press = 0; press < 3; press += 1) await page.keyboard.press("Space");
      await page.locator(`${stage} [data-view="pyramid"]`).waitFor();
      await page.keyboard.press("KeyT"); // the timer rests: the picture is the same every time
      await settle(page);
    },
  },
  {
    page: "play-a-quiz", name: "safe", device: "desktop",
    setUp: async (page) => {
      await playQuiz(page, SPECIAL_FILE);
      await jumpTo(page, "answers", 1);
      await page.keyboard.press("Space");
      // The code dials itself: the picture is of the third digit, with two found before it.
      await page.locator(`${stage} [data-code-line] [data-code="set"]`).nth(1).waitFor({ timeout: 20_000 });
      await page.keyboard.press("KeyT");
      await page.waitForTimeout(2200);
      await settle(page);
    },
  },
  {
    page: "play-a-quiz", name: "menu", device: "desktop",
    setUp: async (page) => {
      await seedQuiz(page);
      await page.locator('[data-miniapp="quiz"] .quiz-card-open').first().click();
      await page.locator('[data-miniapp="quiz"] [data-play-quiz]').click();
      await page.locator('.qp-stage[data-stage="live"] [data-view="title"]').waitFor();
      await page.keyboard.press("KeyM");
      await page.locator('[data-dialog="menu"]').waitFor();
      await settle(page);
    },
    crop: (page) => page.locator('[data-dialog="menu"]'),
  },
];

/** The game of the heroes' pictures: the sample quiz's two rounds, four teams with a hero each, heroes on (a saved game, so the points are known). */
const HERO_TEAMS = [
  { id: "t1", name: "Quizmage", hero: "wizard", colour: 0 },
  { id: "t2", name: "B1", hero: "banana-nerd", colour: 1 },
  { id: "t3", name: "Resident", hero: "alien", colour: 2 },
  { id: "t4", name: "Farty", hero: "duck", colour: 3 },
];

/** A saved game of the sample quiz on its title screen: the four hero teams with these points in round 1 and round 2 (in team order). */
export function heroGame(round1: readonly number[], round2: readonly number[]): object {
  const points = (list: readonly number[]): Record<string, number> => Object.fromEntries(list.map((value, index) => [`t${String(index + 1)}`, value]));
  return { v: 1, heroes: true, index: 0, step: 0, teams: HERO_TEAMS, nextTeam: HERO_TEAMS.length + 1, scores: { r1: points(round1), r2: points(round2) }, bonus: {}, winner: null, auto: false, timer: { status: "idle", totalMs: 0, leftMs: 0, cueMs: 0 } };
}

/**
 * Fixes a new game's random cast: every draw gives 0 (the first candidate), but the fourth team's family draw (the 7th number) gives 0.3, so its
 * hero is Stichy, not the duck: the bear is the third of the eight families left (duck, unicorn, bear, monkey, rat, dragon, cow, beaver since
 * 2026-12-19: 0.3 × 8 = 2.4, still the third; seven families from 2026-12-17; 0.5, the middle of five, drew it from 2026-12-14 on; 0.99, the
 * last one, from 2026-12-01 on). The docs' seeded numbers would draw others.
 */
async function fixCast(page: Page): Promise<void> {
  await page.evaluate(() => {
    let calls = 0;
    Math.random = () => { calls += 1; return calls === 7 ? 0.3 : 0; };
  });
}

/** Plays the sample quiz from a saved game and jumps to a screen of the player (`nth` of its tiles); the heroes are drawn once the screen is there. */
export async function playSavedGame(page: Page, game: object, screen: string, nth: number, file: object = QUIZ_FILE): Promise<void> {
  await seedQuiz(page, file);
  await page.evaluate((value) => { localStorage.setItem("quizzard-quiz:v1:game.docs-quiz", JSON.stringify(value)); }, game);
  await page.reload();
  await page.locator(`${quizRoot} .quiz-card-open`).first().click();
  await page.locator(`${quizRoot} [data-play-quiz]`).click();
  await page.locator(`${stage} [data-view="title"][data-hero-mode="end"]`).waitFor();
  await jumpTo(page, screen, nth);
  await page.locator(`${stage} [data-view="${screen}"][data-hero-mode]`).waitFor();
  await page.waitForTimeout(600); // the stage's fade (reduced motion) and the figures' first frame
  await page.locator("[data-undo-strip]").waitFor({ state: "hidden", timeout: 10_000 }); // "Continuing your last game" goes by itself
  await settle(page);
}

/**
 * Plays the sample quiz as a new game and goes on to the teams screen with `count` teams (4 at the start, more through Add team).
 * A new game starts with the heroes on; without `heroes` the Heroes switch turns them off, as a host does.
 */
async function toTeamsScreen(page: Page, count: number, heroes: boolean): Promise<void> {
  await seedQuiz(page);
  await fixCast(page);
  await page.locator(`${quizRoot} .quiz-card-open`).first().click();
  await page.locator(`${quizRoot} [data-play-quiz]`).click();
  await page.locator(`${stage} [data-view="title"]`).waitFor(); 
  await page.keyboard.press("Space");
  await page.locator(`${stage} [data-view="teams-view"]`).waitFor();
  await page.locator(`${stage} input[data-heroes-switch]`).setChecked(heroes);
  if (heroes) await page.locator(`${stage} .qh-pick`).first().waitFor();
  for (let teams = 4; teams < count; teams += 1) await page.locator(`${stage} [data-add-team]`).click();
  await page.waitForTimeout(800); // the added teams' wave is over
  await settle(page);
}

/** The pictures of the heroes (0.42.0): the teams screen, the picker, a board, shared places (0.43.0), a tie and the award ceremony (the picker also shows every hero with its name, for the Heroes page) — under reduced motion, so the end state of each scene. */
const HERO_SHOTS: readonly DocsShot[] = [
  {
    // The default of a new game: Team 1 to Team 4, the Heroes switch off at the top.
    page: "play-a-quiz", name: "teams-default", device: "desktop",
    setUp: async (page) => { await toTeamsScreen(page, 4, false); },
    crop: (page) => page.locator(stage),
  },
  {
    // The Heroes switch on: every team has its hero and the hero's name.
    page: "play-a-quiz", name: "teams", device: "desktop",
    setUp: async (page) => { await toTeamsScreen(page, 4, true); },
    crop: (page) => page.locator(stage),
  },
  {
    page: "play-a-quiz", name: "picker", device: "desktop",
    setUp: async (page) => {
      await toTeamsScreen(page, 4, true);
      await page.locator(`${stage} .qh-pick`).first().click();
      await page.locator('[data-dialog="hero"] .qh-choice').first().waitFor();
      await page.waitForTimeout(500);
      await page.locator('[data-dialog="hero"] .qh-choice').nth(1).focus();
    },
    crop: (page) => page.locator('[data-dialog="hero"]'),
  },
  {
    page: "play-a-quiz", name: "board", device: "desktop",
    setUp: async (page) => { await playSavedGame(page, heroGame([3, 2, 1, 0], [0, 0, 3, 5]), "board", 1); },
    crop: (page) => page.locator(stage),
  },
  {
    page: "play-a-quiz", name: "ceremony", device: "desktop",
    setUp: async (page) => { await playSavedGame(page, heroGame([3, 2, 1, 0], [0, 0, 3, 5]), "final", 0); },
    crop: (page) => page.locator(stage),
  },
  {
    // Shared places (H-14): Quizmage and B1 level on 5 points stand together on block 1; there is no block 2.
    page: "heroes", name: "shared", device: "desktop",
    setUp: async (page) => { await playSavedGame(page, heroGame([3, 2, 1, 0], [2, 3, 3, 1]), "board", 1); },
    crop: (page) => page.locator(stage),
  },
  {
    page: "heroes", name: "tie", device: "desktop",
    setUp: async (page) => { await playSavedGame(page, heroGame([3, 2, 1, 0], [2, 3, 3, 1]), "tie", 0); },
    crop: (page) => page.locator(stage),
  },
];

/** A saved game of the sample quiz with its tiebreak questions: three teams level on 5 points on first place, the fourth far behind (heroes on). */
const SHOOTOUT_GAME = heroGame([3, 2, 2, 1], [2, 3, 3, 1]);

/** Plays the sample quiz with tiebreak questions from the saved game, goes to the leaderboard after the last round and on to "Tiebreak!". */
async function toShootout(page: Page): Promise<void> {
  await seedQuiz(page, TIEBREAK_FILE);
  await page.evaluate((value) => { localStorage.setItem("quizzard-quiz:v1:game.docs-quiz", JSON.stringify(value)); }, SHOOTOUT_GAME);
  await page.reload();
  await page.locator(`${quizRoot} .quiz-card-open`).first().click();
  await page.locator(`${quizRoot} [data-play-quiz]`).click();
  await page.locator(`${stage} [data-view="title"][data-hero-mode="end"]`).waitFor();
  await jumpTo(page, "board", 1);
  await page.locator(`${stage} [data-view="board"][data-hero-mode]`).waitFor();
  await page.keyboard.press("Space");
  await page.locator(`${stage} [data-view="shootout"][data-hero-mode]`).waitFor();
  await page.waitForTimeout(700); // the stage's fade (reduced motion) and the figures' first frame
  await page.locator("[data-undo-strip]").waitFor({ state: "hidden", timeout: 10_000 }); // "Continuing your last game" goes by itself
}

/** The first tiebreak question's answer screen: the host has typed each level team's number and the answer is shown. */
async function toShootoutAnswer(page: Page): Promise<void> {
  await toShootout(page);
  await page.keyboard.press("Space"); // the question
  await page.locator(`${stage} .quiz-slide-prompt`).waitFor();
  await page.keyboard.press("KeyT"); // the timer rests
  await page.keyboard.press("Space"); // its answer screen, before the reveal
  const answer = page.locator(`${stage} [data-view="shootout-answer"]`);
  await answer.waitFor();
  for (const [team, number] of [["t1", "208"], ["t2", "180"], ["t3", "204"]] as const) {
    const field = answer.locator(`[data-shoot-field="${team}"]`);
    await field.fill(number);
    await field.press("Enter");
    await field.blur();
  }
  await page.keyboard.press("Space"); // the reveal
  await answer.locator("[data-shoot-result]").waitFor();
  await page.waitForTimeout(700);
  await settle(page);
}

/** The pictures of the tiebreak (0.43.0): the opening with the heroes on the line and a question's answer with each team's number. */
const TIEBREAK_SHOTS: readonly DocsShot[] = [
  {
    page: "heroes", name: "shootout", device: "desktop",
    setUp: async (page) => { await toShootout(page); await settle(page); },
    crop: (page) => page.locator(stage),
  },
  {
    page: "play-a-quiz", name: "shootout", device: "desktop",
    setUp: async (page) => { await toShootoutAnswer(page); },
    crop: (page) => page.locator(stage),
  },
];

/**
 * Plays the sample quiz alone ("Play alone" on the teams screen) up to the first question of round 1, with the timer at rest.
 * Round 1 asks a typed answer, several right options and a true/false question.
 */
async function playAlone(page: Page): Promise<void> {
  await seedQuiz(page);
  await page.locator(`${quizRoot} .quiz-card-open`).first().click();
  await page.locator(`${quizRoot} [data-play-quiz]`).click();
  await page.locator(`${stage} [data-view="title"]`).waitFor();
  await page.keyboard.press("Space");
  await page.locator(`${stage} [data-view="teams-view"]`).waitFor();
  await page.locator(`${stage} [data-play-alone]`).click();
  await page.locator(`${stage} [data-team-name]`).first().waitFor();
  for (let press = 0; press < 2; press += 1) await page.keyboard.press("Space"); // the round's rules, then its first question
  await page.locator(`${stage} .quiz-slide-prompt`).waitFor();
  await page.keyboard.press("KeyT"); // the timer rests: the picture is the same every time
}

/** The pictures of "Play a quiz alone": a question with the options tapped, and the round's score screen with its marks. */
const SOLO_SHOTS: readonly DocsShot[] = [
  {
    // Question 2 (several right options): Mars and Venus tapped.
    page: "play-a-quiz-alone", name: "question", device: "phone",
    setUp: async (page) => {
      await playAlone(page);
      await page.keyboard.press("Space");
      await page.locator(`${stage} .quiz-slide-prompt`).filter({ hasText: "Which of these are planets?" }).waitFor();
      for (const name of ["A Mars", "C Venus"]) await page.locator(stage).getByRole("button", { name, exact: true }).click();
      await settle(page);
    },
    crop: (page) => page.locator(stage),
  },
  {
    // The score screen of round 1: a typed answer marked right, a tapped one right (fixed ✓), a tapped one wrong (fixed ✗).
    page: "play-a-quiz-alone", name: "score", device: "phone",
    setUp: async (page) => {
      await playAlone(page);
      await page.locator(stage).getByRole("textbox", { name: "Your answer" }).fill("Seine");
      await page.keyboard.press("Enter");
      await page.keyboard.press("Space");
      await page.locator(`${stage} .quiz-slide-prompt`).filter({ hasText: "Which of these are planets?" }).waitFor();
      for (const name of ["A Mars", "C Venus"]) await page.locator(stage).getByRole("button", { name, exact: true }).click();
      await page.keyboard.press("Space");
      await page.locator(`${stage} .quiz-slide-prompt`).filter({ hasText: "Great Wall" }).waitFor();
      await page.locator(stage).getByRole("button", { name: "True", exact: true }).click();
      for (let press = 0; press < 12 && (await page.locator(`${stage} .qp-view`).getAttribute("data-view")) !== "score"; press += 1) await page.keyboard.press("Space");
      await page.locator(`${stage} [data-view="score"]`).waitFor();
      await page.locator(`${stage} [data-solo-row="q1"] [data-solo-mark="right"]`).click();
      await settle(page);
    },
    crop: (page) => page.locator(stage),
  },
  {
    // The Golden pyramid alone (SOLO-SPEC §8): questions 1 and 2 typed, the window of question 3 open with one answer.
    page: "play-a-quiz-alone", name: "pyramid", device: "phone",
    setUp: async (page) => {
      await playQuiz(page, SPECIAL_FILE);
      await page.keyboard.press("Space");
      await page.locator(`${stage} [data-play-alone]`).click();
      await page.locator(`${stage} [data-team-name]`).first().waitFor();
      for (let press = 0; press < 2; press += 1) await page.keyboard.press("Space"); // the round's rules, then its questions
      await page.locator(`${stage} [data-view="pyramid"]`).waitFor();
      await page.keyboard.press("KeyT"); // the timer rests: the picture is the same every time
      const typeIn = async (n: number, answers: readonly string[]): Promise<void> => {
        await page.locator(`${stage} [data-pyramid-field="${String(n)}"]`).click();
        for (const [index, text] of answers.entries()) {
          if (index > 0) await page.keyboard.press("Enter");
          await page.keyboard.type(text);
        }
      };
      await typeIn(1, ["Jupiter"]);
      await page.keyboard.press("Escape");
      await typeIn(2, ["Red", "Blue"]);
      await page.keyboard.press("Escape");
      await typeIn(3, ["Neon"]);
      await settle(page);
    },
  },
];

/** A name colour of Scores' palette that the sample game uses. */
export type NameColour = "red" | "blue" | "yellow" | "green";

/**
 * What the pictures of the four tools (Teams, Scores, Answer sheet, the quiz on the stage) need in one language: the
 * screens' words the steps press (each mini-app's i18n/<lang>.ts) and the sample data, written in that language. The
 * English docs pictures use {@link ENGLISH_SHOTS}; the tool pages' other languages theirs (tests/docs/tool-languages.ts).
 */
export interface ShotLanguage {
  readonly labels: {
    /** Teams: `generate`, `regenerate`. */
    readonly generateTeams: string;
    readonly shuffleAgain: string;
    /** Scores: `players.nameLabel`, `color.button`, the colours, `score.adjust` up to its colon (`{name}` stands for the player), `score.amount`. */
    readonly playerName: string;
    readonly newPlayerColour: string;
    readonly colours: Readonly<Record<NameColour, string>>;
    readonly adjustScore: string;
    readonly customAdjustment: string;
  };
  /** Teams: nine people, three teams of three (they fit above the buttons on a phone). */
  readonly names: readonly string[];
  /** Scores: the players in the order they are added, each with the amount entered and the colour of the name. */
  readonly players: readonly { readonly name: string; readonly amount: number; readonly colour?: NameColour }[];
  /** Scores: the player whose amount is entered last (their card is the last-scored one). */
  readonly lastScored: string;
  /** Answer sheet: two rounds, the second a double round with a 5-point line and a bonus point (total 14). */
  readonly sheet: object;
  /** The stage: the sample quiz (its first question is on the picture). */
  readonly quiz: object;
}

/** One answer of the sample sheet: text, mark and own points (null = the round's). */
const answer = (text: string, mark: "none" | "right" | "wrong", points: number | null = null): { text: string; mark: string; points: number | null } => ({ text, mark, points });

/**
 * The sample sheet in one language: round names and answers; marks and points are the same in every language. Short
 * answers: they fit the field on a phone.
 */
export function sampleSheet(roundNames: readonly [string, string], answers: readonly [readonly string[], readonly string[]]): object {
  const [first, second] = answers;
  const marks = [["right", "right", "right", "wrong", "right"], ["right", "right", "wrong", "right", "none"]] as const;
  return {
    version: 1,
    rounds: [
      { name: roundNames[0], points: 1, bonus: 0, questions: first.map((text, i) => answer(text, marks[0][i] ?? "none")) },
      { name: roundNames[1], points: 2, bonus: 1, questions: second.map((text, i) => answer(text, marks[1][i] ?? "none", i === 3 ? 5 : null)) },
    ],
  };
}

/** The English words and sample data of the docs pictures. Sample data only: mixed, real-looking first names. */
export const ENGLISH_SHOTS: ShotLanguage = {
  labels: {
    generateTeams: "Generate teams", shuffleAgain: "Shuffle again",
    playerName: "Player name", newPlayerColour: "Colour of the new player's name",
    colours: { red: "Red", blue: "Blue", yellow: "Yellow", green: "Green" },
    adjustScore: "Adjust score for {name}", customAdjustment: "Custom score adjustment",
  },
  names: ["Maria", "Liam", "Aisha", "Kenji", "Elena", "Noah", "Priya", "Carlos", "Sofia"],
  players: [
    { name: "Maria", amount: 34, colour: "red" }, { name: "Liam", amount: 27, colour: "blue" }, { name: "Aisha", amount: 27, colour: "yellow" },
    { name: "Kenji", amount: 12, colour: "green" }, { name: "Elena", amount: -3 },
  ],
  lastScored: "Liam",
  sheet: sampleSheet(["General knowledge", "Music"], [["Canberra", "Au", "Jupiter", "Orwell", "1969"], ["Queen", "Blur", "Abba", "Prince", "Adele"]]),
  quiz: QUIZ_FILE,
};

/** Returns a regular expression that matches `text` literally at the start of a name. */
const startingWith = (text: string): RegExp => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);

/** Adds the players through the Add Player card and enters their amounts through Adjust score. */
async function playScoresGame(page: Page, language: ShotLanguage = ENGLISH_SHOTS): Promise<void> {
  const { labels } = language;
  const nameField = page.getByRole("textbox", { name: labels.playerName, exact: true });
  await nameField.waitFor();
  for (const { name, colour } of language.players) {
    await nameField.fill(name);
    if (colour !== undefined) {
      await page.getByRole("button", { name: labels.newPlayerColour }).click();
      await page.getByRole("dialog").getByRole("button", { name: labels.colours[colour], exact: true }).click();
    }
    await nameField.press("Enter");
  }
  const scored = [...language.players.filter((p) => p.name !== language.lastScored), ...language.players.filter((p) => p.name === language.lastScored)];
  for (const { name, amount } of scored) {
    const [before = "", after = ""] = labels.adjustScore.split("{name}");
    await page.getByRole("button", { name: startingWith(`${before}${name}${after}:`) }).click();
    const field = page.getByRole("spinbutton", { name: labels.customAdjustment });
    await field.fill(String(amount));
    await field.press("Enter");
    await field.waitFor({ state: "hidden" });
  }
  await blurFocus(page);
}

/** One tool's picture: the viewport of its docs picture and the steps to its state in a language. */
export interface ToolShot {
  readonly device: DocsShot["device"];
  readonly show: (page: Page, language: ShotLanguage) => Promise<void>;
}

/**
 * The picture of each tool, by its route (app.config `toolPages`): the docs picture in English (teams-result,
 * scores-game, answer-sheet, play-a-quiz/stage) and the tool pages' picture in every other language.
 */
export const TOOL_SHOTS: Readonly<Record<string, ToolShot>> = {
  "#/teams": {
    device: "phone",
    show: async (page, { names, labels }) => {
      await seed(page, { [`${TEAMS_KEY}names`]: names.join("\n"), [`${TEAMS_KEY}teams`]: 3 });
      await openTool(page, "#/teams", async (p) => { await p.getByRole("button", { name: labels.generateTeams }).waitFor(); });
      await page.getByRole("button", { name: labels.generateTeams }).click();
      await page.getByRole("button", { name: labels.shuffleAgain }).waitFor();
      await waitOutOfflineToast(page);
      await blurFocus(page);
    },
  },
  "#/scores": {
    device: "phone",
    show: async (page, language) => {
      await openTool(page, "#/scores", async (p) => { await p.getByRole("textbox", { name: language.labels.playerName, exact: true }).waitFor(); });
      await playScoresGame(page, language);
      await waitOutOfflineToast(page);
    },
  },
  "#/sheet": {
    device: "phone",
    show: async (page, { sheet }) => {
      await seed(page, { [SHEET_KEY]: sheet });
      await openTool(page, "#/sheet", async (p) => { await p.locator("[data-sheet]").waitFor(); });
      await waitOutOfflineToast(page);
      await blurFocus(page);
    },
  },
  "#/quiz": {
    // The stage on the first question, as the room sees it on the TV.
    device: "desktop",
    show: async (page, { quiz }) => {
      await seedQuiz(page, quiz);
      await page.locator('[data-miniapp="quiz"] .quiz-card-open').first().click();
      await page.locator('[data-miniapp="quiz"] [data-play-quiz]').click();
      await page.locator('.qp-stage[data-stage="live"] [data-view="title"]').waitFor();
      for (let press = 0; press < 3; press += 1) await page.keyboard.press("Space");
      await page.locator('.qp-stage[data-stage="live"] .quiz-slide-prompt').waitFor();
      await page.keyboard.press("KeyT"); // the timer rests: the picture is the same every time
      await settle(page);
    },
  },
};

/** The English docs picture of a tool (its route in {@link TOOL_SHOTS}). */
function englishToolShot(route: string, page: string, name: string): DocsShot {
  const shot = TOOL_SHOTS[route];
  if (shot === undefined) throw new Error(`no tool shot for ${route}`);
  return { page, name, device: shot.device, setUp: (p) => shot.show(p, ENGLISH_SHOTS) };
}

/**
 * Every docs image, added by the docs-writer agent with the page that embeds it (an image no page
 * uses fails `pnpm docs:check`).
 */
export const DOCS_SHOTS: readonly DocsShot[] = [
  {
    page: "", name: "home", device: "phone",
    setUp: async (page: Page): Promise<void> => {
      // The routing probe and fixture cards exist only in the e2e build (QUIZZARD_E2E=1); the docs are of the real app.
      if (await page.getByText("Routing test mini-app").count() > 0) throw new Error("docs images need the production build: start `vite preview` without QUIZZARD_E2E (see playwright.docs.config.ts)");
      await waitOutOfflineToast(page);
    },
  },
  englishToolShot("#/teams", "", "teams-result"),
  englishToolShot("#/scores", "", "scores-game"),
  {
    page: "keep-score", name: "name-colour", device: "phone",
    setUp: async (page: Page): Promise<void> => {
      await openTool(page, "#/scores", async (p) => { await p.getByRole("textbox", { name: "Player name", exact: true }).waitFor(); });
      await playScoresGame(page);
      await waitOutOfflineToast(page);
      await page.getByRole("textbox", { name: "Player name for Elena" }).focus();
      await page.getByRole("button", { name: "Name colour for Elena" }).click();
      await page.getByRole("dialog", { name: "Name colour" }).waitFor();
      await page.waitForTimeout(400);
    },
    crop: (page) => page.getByRole("dialog", { name: "Name colour" }),
  },
  englishToolShot("#/sheet", "", "answer-sheet"),
  // Kept out of QUIZ_SHOTS: that list is built before TOOL_SHOTS exists.
  englishToolShot("#/quiz", "play-a-quiz", "stage"),
  {
    page: "back-up-and-move-your-data", name: "settings", device: "phone",
    setUp: async (page: Page): Promise<void> => {
      // Tall viewport: the sheet shows every group without scrolling.
      await page.setViewportSize({ width: 390, height: 1120 });
      await seed(page, { [`${TEAMS_KEY}names`]: ENGLISH_SHOTS.names.join("\n"), [`${TEAMS_KEY}teams`]: 3, [SHEET_KEY]: ENGLISH_SHOTS.sheet });
      await openTool(page, "#/scores", async (p) => { await p.getByRole("textbox", { name: "Player name", exact: true }).waitFor(); });
      const nameField = page.getByRole("textbox", { name: "Player name", exact: true });
      await nameField.fill("Maria");
      await nameField.press("Enter");
      await waitOutOfflineToast(page);
      await page.getByRole("button", { name: "Open menu" }).click();
      await page.getByText("Settings", { exact: true }).click();
      await page.getByRole("dialog", { name: "Settings" }).waitFor();
    },
    crop: (page) => page.getByRole("dialog", { name: "Settings" }),
    mask: (page) => [page.getByRole("dialog", { name: "Settings" }).locator(".row", { hasText: "Space used" }).locator(".row-value")], // the browser's figure for the whole site: it changes from run to run
  },
  ...QUIZ_SHOTS,
  ...HERO_SHOTS,
  ...TIEBREAK_SHOTS,
  ...SOLO_SHOTS,
];

/**
 * Marks every wizard tip and the guided start as seen (the creator's `quizzard-quiz:v1:tips.seen`, storage/tips.ts TIP_IDS), so a docs
 * picture shows the screen itself, not a first-visit bubble. An init script: it runs again after every reload.
 */
export function tipsSeen(): void {
  localStorage.setItem("quizzard-quiz:v1:tips.seen", JSON.stringify(["library", "start", "ready", "stage", "tv", "export", "undo"]));
}

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { firstTeams } from "../../../miniapps/quiz/packages/player/src/game/create.ts";
import { putInLibrary } from "./quiz-db.ts";
import { addQuestion, isDesk, quizPage, tool } from "./quiz-desk.ts";

// What the quiz creator's UX specs share (docs/quiz-creator/UX-REVIEW-2026-11-24.md): a quiz put
// straight into the creator's IndexedDB library, and the locators of its screens and of the player.

/**
 * Makes a new game's random hero cast the same in every run (DECISIONS 2026-11-30): `Math.random` gives 0 in every page
 * of the context, so the draw (player game/cast.ts) takes its first candidates and the teams are named
 * {@link FIXED_CAST} in order. The player reads `Math.random` in one place only — the default of its `random` option
 * (env.ts), which the app leaves out; an e2e cannot reach that option, so the global stands in for it. Nothing else in
 * the app draws with `Math.random`. Specs about the draw itself leave it out.
 * @param context - the browser context, before its pages open
 */
export async function fixedCast(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => { Math.random = () => 0; });
}

/**
 * Opens rounds as cards on every screen, as for a person who chose them (a choice already made in the test wins).
 * Since the audit of 0.58.4 (B-06) a phone opens a round as the list until a view is chosen; the flows that use this
 * were written for the cards and test them on a phone too. The list's own default: `quiz-phone-make.spec.ts`.
 * @param context - the browser context, before its pages open
 */
export async function chooseCards(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const key = "quizzard-quiz:v1:view.questions";
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify("cards"));
  });
}

/**
 * The names of a new game's teams under {@link fixedCast} once {@link switchHeroesOn} switched the heroes on, in order
 * (13 = the most a game has): today team 1 "Quizmage" (the wizard) … team 13 "B3". Drawn by the player's own code,
 * so a new mascot (mascots.ts) changes them here too. With the heroes off they are "Team 1" ….
 */
export const FIXED_CAST: readonly string[] = firstTeams(13, String, () => 0).map((team) => team.name);

/**
 * Team `n`'s name under {@link fixedCast} (1 = the first team): specs read team names through it, never as words.
 * @param n - the team's number, 1–13
 */
export function castName(n: number): string {
  const name = FIXED_CAST[n - 1];
  if (name === undefined) throw new Error(`No team ${String(n)} in the fixed cast`);
  return name;
}

/**
 * Switches the heroes on with the host's switch "Heroes" over the teams (H-15; since 2026-12-16 a new
 * game has them on unless this device keeps them off, so there is often nothing to switch): the one way the specs that play with heroes turn them on. The Teams screen must be on show — on the live
 * stage, or in the host panel while presenting (`scope`); it waits until the heroes stand in the list. Before the game
 * starts, the teams' default names become their heroes' ({@link castName} under {@link fixedCast}).
 * @param page - the page
 * @param scope - where the host's teams are: the live stage (default) or the host panel
 */
export async function switchHeroesOn(page: Page, scope: Locator = page.locator('.qp-stage[data-stage="live"]')): Promise<void> {
  const box = scope.locator("input[data-heroes-switch]");
  await expect(box).toBeVisible();
  // A game after one with the heroes on starts with them on (this device remembers): nothing to switch then.
  if (!(await box.isChecked())) await box.check();
  await expect(scope.locator("input[data-heroes-switch]")).toBeChecked();
  await expect(scope.locator(".qh-pick").first()).toBeVisible();
}

export const root = (page: Page): Locator => page.locator('[data-miniapp="quiz"]');
export const screen = (page: Page, name: string): Locator => root(page).locator(`[data-screen="${name}"]`);
export const stage = (page: Page): Locator => page.locator('.qp-stage[data-stage="live"]');
export const view = (page: Page, name: string): Locator => stage(page).locator(`[data-view="${name}"]`);
export const control = (page: Page, name: string): Locator => page.locator(`.qp-bar [data-control="${name}"]`);
export const panel = (page: Page): Locator => page.locator("[data-panel]");
export const toastWith = (page: Page, text: string | RegExp): Locator => page.getByRole("status").filter({ hasText: text });
export const undoToast = (page: Page): Locator => page.locator("[data-toasts]").getByRole("button", { name: "Undo" });

const LANDSCAPE = fileURLToPath(new URL("../fixtures/quiz-media/landscape.jpg", import.meta.url));
const TALL = fileURLToPath(new URL("../fixtures/quiz-media/tall.png", import.meta.url));

/** The two picture files of the fixtures folder, by path. */
export const PICTURES = { landscape: LANDSCAPE, tall: TALL } as const;

/** The longest points note the model takes (80 characters). */
export const LONG_NOTE = "1 за групата, 2 за песента, 3 за двете и още една за годината на издаване тук";

const open = (id: string, prompt: string, text: string, extra: object = {}): object => ({ id, kind: "text", prompt, answer: { type: "open", text }, ...extra });

/** A round of a {@link SeedFile}. */
export interface SeedRound {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly defaults: object;
  readonly questions: readonly object[];
}

/** A quiz file as the library stores it. */
export interface SeedFile {
  readonly format: string;
  readonly version: number;
  readonly media: readonly object[];
  readonly quiz: { readonly id: string; readonly name: string; readonly rounds: readonly SeedRound[] } & Record<string, unknown>;
}

/**
 * "Pub night": History (3 questions: two open ones, a picture with `m-land`) and Music (1
 * question with the longest points note).
 * @param change - fields of the quiz to replace
 */
export function pubNight(change: Record<string, unknown> = {}): SeedFile {
  const defaults = { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" };
  return {
    format: "quizzard-quiz",
    version: 1,
    media: [{ id: "m-land", type: "image", mime: "image/jpeg", name: "landscape.jpg", bytes: 15624, width: 640, height: 360 }],
    quiz: {
      id: "ux-quiz", name: "Pub night", createdAt: "2026-11-23T10:00:00.000Z", updatedAt: "2026-11-23T10:00:00.000Z", language: "en", settings: { teams: 4 },
      rounds: [
        { id: "r1", kind: "standard", name: "History", defaults, questions: [
          open("q1", "Which river flows through Paris?", "The Seine", { explanation: "It splits around two islands.", note: "Accept “Sena”." }),
          open("q2", "Who built the first pyramid?", "Imhotep"),
          { id: "q3", kind: "picture", prompt: "What is this test card called?", media: { id: "m-land" }, answer: { type: "open", text: "Colour bars" } },
        ] },
        { id: "r2", kind: "standard", name: "Music", defaults, questions: [open("q4", "Name the band and the song.", "Queen", { points: { value: 3, note: LONG_NOTE } })] },
      ],
      ...change,
    },
  };
}

/** "Pub night" with two unfinished questions: History 2 has no answer, Music 1 no text. */
export function unfinishedNight(): SeedFile {
  const base = pubNight();
  const [history, music] = base.quiz.rounds;
  if (!history || !music) return base;
  const rounds: SeedRound[] = [
    { ...history, questions: history.questions.map((question, index) => (index === 1 ? open("q2", "Who built the first pyramid?", "") : question)) },
    { ...music, questions: [open("q4", "", "Queen")] },
  ];
  return { ...base, quiz: { ...base.quiz, rounds } };
}

/**
 * A round with many questions, for the long-list tools.
 * @param count - how many questions
 */
export function longRound(count: number): SeedFile {
  const base = pubNight();
  const questions = Array.from({ length: count }, (_unused, index) => open(`lq${String(index + 1)}`, `Question number ${String(index + 1)}?`, `Answer ${String(index + 1)}`));
  const round: SeedRound = { id: "r1", kind: "standard", name: "Marathon", defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" }, questions };
  return { ...base, media: [], quiz: { ...base.quiz, id: "ux-long", name: "Long night", rounds: [round] } };
}

/**
 * Puts quizzes (and the landscape picture as `m-land` for each that lists it) into the library and shows the library.
 * @param page - the page
 * @param files - the quizzes
 */
export async function seed(page: Page, ...files: readonly SeedFile[]): Promise<void> {
  await page.goto("./#/quiz");
  await expect(root(page).locator("#quiz-library-title")).toBeVisible();
  const picture = readFileSync(LANDSCAPE).toString("base64");
  const media = files.filter((file) => file.media.length > 0).map((file) => ({ quizId: file.quiz.id, id: "m-land", mime: "image/jpeg", base64: picture }));
  await putInLibrary(page, files, media);
  await page.reload();
  await expect(root(page).locator(".quiz-card")).toHaveCount(files.length);
}

/**
 * Seeds one quiz and opens it (the quiz screen).
 * @param page - the page
 * @param file - the quiz; "Pub night" by default
 */
export async function openQuiz(page: Page, file: SeedFile = pubNight()): Promise<void> {
  await seed(page, file);
  await root(page).locator(".quiz-card-open").first().click();
  // Play, or — while nothing is finished — the line that stands in its place (Top 10 #4).
  await expect(tool(page).locator("[data-play-quiz], [data-play-hint]")).toBeVisible();
}

/** The actions of a quiz behind its card's "…". */
const QUIZ_ACTIONS = { rename: "Rename", duplicate: "Duplicate", delete: "Delete" } as const;

/**
 * Picks an action from the list behind "…" on a quiz's card in the library.
 * @param page - a page on the library
 * @param name - the quiz's name
 * @param action - what to do with it
 */
export async function onQuiz(page: Page, name: string, action: keyof typeof QUIZ_ACTIONS): Promise<void> {
  await root(page).getByRole("button", { name: `More for ${name}`, exact: true }).click();
  await root(page).locator("[data-sheet]").getByRole("button", { name: QUIZ_ACTIONS[action], exact: true }).click();
}

/** The "New quiz" window (screens/new-quiz-window.ts, DECISIONS 2026-12-13). */
export const newQuizWindow = (page: Page): Locator => root(page).locator("dialog[data-new-quiz-window]");

/** The question of the window's second step, "What kind is the first round?": the focus starts there (code review 2026-12-13, #7). */
export const kindQuestion = (page: Page): Locator => newQuizWindow(page).filter({ has: page.locator("[data-new-quiz-step=kind]") }).locator("[data-guide-heading] h2");

/**
 * "New quiz" → its window: the name typed (or the offered one kept), Create — the quiz is stored — and the first round's
 * kind chosen; with the library on show. Ends where that kind opens: the round's page (a wide screen shows it beside the
 * rounds), "Add question" focused for a standard round. The e2e build has no guided start (it is a tip:
 * support/tips.ts); where it shows (the production build, a spec with the tips on, the first quiz made by hand on the
 * device) a standard round opens its first question in the simple form: that step is skipped and the quiz's play hint
 * opens the round, as a person would — one history entry more under the round than without it.
 * @param page - the page
 * @param name - typed over the offered name; left out, the free default name ("New quiz", "New quiz 2" …) stays
 * @param kind - the first round's kind (`standard`, `pyramid`, `safe`, `laugh`, `task`)
 */
export async function createNewQuiz(page: Page, name?: string, kind = "standard"): Promise<void> {
  await root(page).locator("[data-new-quiz]").first().click();
  const field = newQuizWindow(page).locator("[data-new-quiz-name]");
  await expect(field).toBeFocused();
  if (name !== undefined) await field.fill(name);
  await newQuizWindow(page).locator("[data-new-quiz-create]").click();
  await expect(kindQuestion(page)).toBeFocused();
  await newQuizWindow(page).locator(`[data-pick-${kind}]`).click();
  await expect(newQuizWindow(page)).toHaveCount(0);
  // The guided start opens a first question: the simple form has "Skip for now", the workspace the round beside it.
  const guided = screen(page, "editor");
  await expect(screen(page, "round").or(guided)).toBeVisible();
  if (await guided.isVisible()) {
    if (isDesk(page)) await root(page).locator('[data-focus^="round:"]').first().click();
    else await skipGuidedQuestion(page);
  }
  await expect(screen(page, "round")).toBeVisible();
}

/**
 * Leaves the guided start's last step (the first question in the simple form) by "Skip for now", then opens the empty
 * round from the quiz's play hint, its "Add question" focused.
 * @param page - the page, on the guided question
 */
async function skipGuidedQuestion(page: Page): Promise<void> {
  await screen(page, "editor").locator("[data-guide-skip]").click();
  await expect(quizPage(page)).toBeVisible();
  await tool(page).locator("[data-play-hint]").click();
  await expect(addQuestion(page)).toBeFocused();
}

/**
 * "New quiz" → Create, then the window closed at its second step (✕): the quiz's page with a standard "Round 1".
 * @param page - the page
 */
export async function newQuizPage(page: Page): Promise<void> {
  await root(page).locator("[data-new-quiz]").first().click();
  await expect(newQuizWindow(page).locator("[data-new-quiz-name]")).toBeFocused();
  await newQuizWindow(page).locator("[data-new-quiz-create]").click();
  await expect(kindQuestion(page)).toBeFocused();
  await newQuizWindow(page).getByRole("button", { name: "Close" }).click();
  await expect(quizPage(page)).toBeVisible();
  await expect(newQuizWindow(page)).toHaveCount(0);
}

/**
 * A new quiz's first question the way a person reaches it without the guided start — "New quiz", Create, Standard,
 * "Add question" — with the library on show: the full editor of question 1 of "Round 1", the question field focused.
 * Under it lie the round and (on a phone) the quiz's page, as before.
 * @param page - the page
 */
export async function newQuizFirstQuestion(page: Page): Promise<void> {
  await createNewQuiz(page);
  await addQuestion(page).click();
  await expect(screen(page, "editor")).toBeVisible();
  await expect(root(page).locator("[data-prompt]")).toBeFocused();
}

/**
 * Replaces the library with one quiz and opens it (a second quiz in the same test).
 * @param page - the page
 * @param file - the quiz
 */
export async function openQuizAgain(page: Page, file: SeedFile): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve) => {
    const request = indexedDB.open("quizzard-quiz");
    request.onsuccess = () => {
      const transaction = request.result.transaction(["quizzes", "media"], "readwrite");
      transaction.objectStore("quizzes").clear();
      transaction.objectStore("media").clear();
      transaction.oncomplete = () => { request.result.close(); resolve(); };
    };
  }));
  await openQuiz(page, file);
}

/**
 * Seeds one quiz and starts Play on its title screen.
 * @param page - the page
 * @param file - the quiz
 */
export async function play(page: Page, file: SeedFile = pubNight()): Promise<void> {
  await openQuiz(page, file);
  await tool(page).locator("[data-play-quiz]").click();
  await expect(view(page, "title")).toBeVisible();
}

/**
 * From a new game's title: on to the Teams screen, the heroes switched on there ({@link switchHeroesOn}), and back to the
 * title — the game every spec written before H-15 started with (heroes on, the fixed cast's names).
 * @param page - the host's page, its title on the stage (in the app or an exported file)
 */
export async function heroesOnFromTitle(page: Page): Promise<void> {
  const shown = stage(page).locator(".qp-view");
  await expect(shown).toHaveAttribute("data-view", "title");
  // The focus as Play left it: given back at the end, so the spec goes on from the page it was written for.
  const focused = await page.evaluateHandle(() => document.activeElement);
  await page.keyboard.press("Space");
  await expect(shown).toHaveAttribute("data-view", "teams-view");
  await switchHeroesOn(page);
  await page.keyboard.press("ArrowLeft");
  await expect(shown).toHaveAttribute("data-view", "title");
  await focused.evaluate((element) => { if (element instanceof HTMLElement && element.isConnected) element.focus(); });
  await focused.dispose();
}

/**
 * {@link play}, the heroes switched on over the teams ({@link heroesOnFromTitle}): the title on the stage.
 * @param page - the page
 * @param file - the quiz
 */
export async function playWithHeroes(page: Page, file: SeedFile = pubNight()): Promise<void> {
  await play(page, file);
  await heroesOnFromTitle(page);
}

/** The element that has the focus, as a short description. */
export const focused = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const element = document.activeElement;
    if (!element || element === document.body) return "BODY";
    return element.id !== "" ? `#${element.id}` : `${element.tagName.toLowerCase()}${[...element.attributes].filter((attribute) => attribute.name.startsWith("data-")).map((attribute) => `[${attribute.name}${attribute.value === "" ? "" : `="${attribute.value}"`}]`).join("")}`;
  });

/**
 * No serious or critical axe violation inside the tool.
 * @param page - the page
 * @param name - what is on show, for the message
 * @param scope - the part of the page that is checked; default the quiz creator (an exported page has `#qp-root`)
 */
export async function axe(page: Page, name: string, scope = '[data-miniapp="quiz"]'): Promise<void> {
  await page.evaluate(() => Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished.catch(() => undefined))));
  const result = await new AxeBuilder({ page }).include(scope).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(result.violations.filter((violation) => violation.impact === "serious" || violation.impact === "critical").map((violation) => `${name}: ${violation.id} ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`)).toEqual([]);
}

/** Every quiz as it is stored. */
export const stored = (page: Page): Promise<{ quiz: { id: string; name: string; language?: string; rounds: { id: string; name: string; kind?: string; rules?: string; questions: { id: string; kind: string; prompt: string; media?: { id: string } }[] }[] }; media: readonly Record<string, unknown>[] }[]> =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const request = indexedDB.open("quizzard-quiz");
        request.onsuccess = () => {
          const all = request.result.transaction("quizzes").objectStore("quizzes").getAll();
          all.onsuccess = () => { request.result.close(); resolve(all.result); };
        };
      }),
  );

/** How many whole lines of an element's text are cut off below its box (0 = everything is on show). */
export const hiddenLines = (element: Element): number => Math.round((element.scrollHeight - element.clientHeight) / parseFloat(getComputedStyle(element).lineHeight));

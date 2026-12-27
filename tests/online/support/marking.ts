import { type Locator, type Page, expect } from "@playwright/test";
import type { PhoneUp, Result } from "../../../miniapps/quiz/packages/online-core/src/index.ts";
import { control, stage } from "../../e2e/support/quiz-ux.ts";
import { type SeatedPhone, joinPhone, openRoom, toQuestion } from "./host.ts";
import { openTeamsScreen } from "./room-page.ts";

// Marking in the game (docs/online/PLAN.md ON-07b; SPEC O6, B3; screens H4a, H4b, H5a–H5c): a Bulgarian quiz with a
// written question, a tapped one and a Golden pyramid, three stand-in phones that answer each question as the room asks
// it, and the rows of the host's marking view. Used by marking.spec.ts and the pictures (pictures/marking.pictures.ts).

/** An answer as a phone sends it. */
export type Given = NonNullable<Extract<PhoneUp, { t: "answer" }>["given"]>;

/** The quiz's id (its saved game is `quizzard-quiz:v1:game.<id>`). */
export const MARK_QUIZ_ID = "online-marking-bg";

const DEFAULTS = { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "open" };
const RIVERS = ["Дунав", "Рейн", "Елба", "Одер", "Висла"];

/**
 * Two more rounds, for the marking on a round's score screen (host-side review, finding 3): r3 one by one with a written
 * u1 (its answer slide is jumped past), r4 with its answers together — no answer slides at all — and two written ones.
 */
export const SCORE_ROUNDS: readonly object[] = [
  { id: "r3", kind: "standard", name: "Столици", defaults: DEFAULTS, questions: [
    { id: "u1", kind: "text", prompt: "Коя е столицата на Норвегия?", answer: { type: "open", text: "Осло" } },
  ] },
  { id: "r4", kind: "standard", name: "Всички отговори накрая", answersTogether: true, defaults: DEFAULTS, questions: [
    { id: "v1", kind: "text", prompt: "Коя е столицата на Италия?", answer: { type: "open", text: "Рим" } },
    { id: "v2", kind: "text", prompt: "Коя е столицата на Испания?", answer: { type: "open", text: "Мадрид" } },
  ] },
];

/**
 * The quiz as the library stores it: q1 written, q2 tapped (2 points), then a Golden pyramid p1–p4 of rivers, then the
 * rounds given.
 * @param id - the quiz's id
 * @param more - rounds after those
 */
export function markQuiz(id = MARK_QUIZ_ID, more: readonly object[] = []): object {
  return {
    format: "quizzard-quiz", version: 1, media: [],
    quiz: {
      id, name: "Кръчмарска вечер", createdAt: "2026-12-15T10:00:00.000Z", updatedAt: "2026-12-15T10:00:00.000Z", language: "bg", settings: { teams: 3 },
      rounds: [
        { id: "r1", kind: "standard", name: "История", defaults: DEFAULTS, questions: [
          { id: "q1", kind: "text", prompt: "Кой американски президент обяви „войната срещу тероризма“?", answer: { type: "open", text: "Джордж Буш-младши" } },
          { id: "q2", kind: "text", prompt: "Коя планета наричаме Червената?", answer: { type: "choice", options: [{ id: "a", text: "Марс" }, { id: "b", text: "Венера" }], correct: ["a"] }, points: { value: 2 } },
        ] },
        { id: "r2", kind: "pyramid", name: "Златна пирамида", defaults: DEFAULTS, questions: [1, 2, 3, 4].map((n) => ({
          id: `p${String(n)}`, kind: "text", prompt: `Назовете ${String(n)} от големите реки на Европа`, answer: { type: "list", items: RIVERS },
        })) },
        ...more,
      ],
    },
  };
}

/** The teams of the screens on paper (H5a): two of them write the same answer in different ways. */
export const MARK_TEAMS: readonly { readonly name: string; readonly hero: string }[] = [
  { name: "Умните глави", hero: "wizard" },
  { name: "MonkY", hero: "monkey" },
  { name: "Бирени детективи", hero: "duck" },
];

/** Shorthands for the answers phones send. */
export const open = (text: string): Given => ({ type: "open", text });
export const choice = (...picked: string[]): Given => ({ type: "choice", picked });
export const list = (...items: string[]): Given => ({ type: "list", items });

/**
 * Opens the room for the quiz, seats a phone per team and presses Start: the game plays exactly those teams.
 * @param page - the host's page
 * @param origin - the page the room lets in
 * @param teams - the teams, one phone each
 * @param quizId - the quiz's id (a second room in one file needs its own saved game)
 * @param more - rounds after the quiz's own
 */
export async function startedRoom(page: Page, origin: string, teams: readonly { readonly name: string; readonly hero: string }[], quizId = MARK_QUIZ_ID, more: readonly object[] = []): Promise<{ readonly pin: string; readonly phones: SeatedPhone[] }> {
  await openTeamsScreen(page, markQuiz(quizId, more));
  const pin = await openRoom(page, quizId);
  const phones: SeatedPhone[] = [];
  for (const team of teams) phones.push(await joinPhone(origin, pin, team));
  await expect(stage(page).locator(".qp-team")).toHaveCount(teams.length);
  await control(page, "next").click();
  await expect(stage(page).locator('[data-view="lobby"]')).toBeHidden();
  return { pin, phones };
}

/**
 * Waits until the room asks the phone question `q` (its picture shows it open) and returns the ids of every question
 * the screen asks: `q`, then the show's `more` (a Golden pyramid's).
 * @param seated - the phone
 * @param q - the question's id
 */
export async function asked(seated: SeatedPhone, q: string): Promise<readonly string[]> {
  for (;;) {
    const { picture } = await seated.phone.next("picture");
    const { show } = picture;
    if (show.at === "question" && show.q.id === q) return [q, ...(show.more ?? []).map((question) => question.id)];
  }
}

/**
 * Sends a phone's answer to a question.
 * @param seated - the phone
 * @param q - the question's id
 * @param given - the answer
 */
export function give(seated: SeatedPhone, q: string, given: Given): void {
  seated.phone.send({ t: "answer", q, n: seated.n, given });
  seated.n += 1;
}

/**
 * Moves the game on until the room asks the first question of `answers`, lets every phone answer each question of it —
 * on a Golden pyramid's screen all four at once —, and closes the question once all have answered.
 * @param page - the host's page
 * @param phones - the phones, in seat order
 * @param answers - by question (the one the room asks first), each phone's answer in seat order
 * @param button - what the bar's main button says then: on the last question of a round asked one by one, the round
 * @returns the questions the room asked the first phone on that screen
 */
export async function answerAndClose(page: Page, phones: readonly SeatedPhone[], answers: Readonly<Record<string, readonly Given[]>>, button: "Затвори въпроса" | "Затвори рунда" = "Затвори въпроса"): Promise<readonly string[]> {
  const [q] = Object.keys(answers);
  if (q === undefined) throw new Error("no question");
  const all = Promise.all(phones.map((seated) => asked(seated, q)));
  await toQuestion(page);
  const [questions = []] = await all;
  for (const [id, given] of Object.entries(answers)) {
    phones.forEach((seated, index) => {
      const one = given[index];
      if (one !== undefined) give(seated, id, one);
    });
  }
  const next = control(page, "next");
  await expect(next).toHaveAccessibleName(button);
  await next.click();
  return questions;
}

/**
 * Jumps from the bar's menu to a screen of a round ("Go to"), unfolding the round's tiles when a long game folds them.
 * @param page - the host's page
 * @param roundId - the round
 * @param screen - the screen's kind (`question`, `score`, …): its first tile in the round
 */
export async function jumpInMenu(page: Page, roundId: string, screen: string): Promise<void> {
  await control(page, "menu").click();
  const part = page.locator(`[data-dialog="menu"] [data-jump-part="${roundId}"]`);
  const fold = part.locator(`[data-jump-fold="${roundId}"]`);
  if ((await fold.getAttribute("aria-expanded")) === "false") await fold.click();
  await part.locator(`[data-jump-screen="${screen}"]`).first().click();
}

/** The host's marking block on the live stage. */
export const marking = (page: Page): Locator => stage(page).locator(".qp-mark");

/**
 * The stage's marking view of one question.
 * @param page - the host's page
 * @param prompt - the question's text, as the head of the view shows it
 */
export const markingView = (page: Page, prompt: string): Locator => stage(page).locator(".qp-mark-view").filter({ hasText: prompt });

/**
 * Presses Next until the stage shows the marking of question `prompt`'s reveal.
 * @param page - the host's page
 * @param prompt - the question's text, as the head of the reveal shows it
 */
export async function toMarking(page: Page, prompt: string): Promise<void> {
  const head = markingView(page, prompt);
  await expect(async () => {
    if (!(await head.isVisible())) await control(page, "next").click();
    await expect(head).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 20_000 });
}

/**
 * The marking row of one answer, by its whole text.
 * @param page - the host's page
 * @param answer - the row's answer as shown
 */
export function markRow(page: Page, answer: string): Locator {
  const exact = new RegExp(`^${answer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
  return marking(page).locator(".qp-mark-row").filter({ has: page.locator(".qp-mark-answer").filter({ hasText: exact }) });
}

/** A card of the host's panel where it stands: its `data-card` and its box. */
export interface PanelCard {
  readonly card: string;
  readonly left: number;
  readonly right: number;
  readonly top: number;
}

/**
 * The host panel's cards that are shown, in reading order (top to bottom, then left to right): where the panel puts
 * them, whatever their order in the page.
 * @param page - the host's page
 */
export function panelCards(page: Page): Promise<readonly PanelCard[]> {
  return page.locator("[data-panel]").evaluate((panel) => [...panel.querySelectorAll<HTMLElement>(".qp-card[data-card]")]
    .filter((card) => card.getClientRects().length > 0)
    .map((card) => {
      const box = card.getBoundingClientRect();
      return { card: card.dataset["card"] ?? "", left: Math.round(box.left), right: Math.round(box.right), top: Math.round(box.top) };
    })
    .sort((a, b) => a.top - b.top || a.left - b.left));
}

/**
 * The left edges of the rows of the panel's marking card: one value when they stand one under another.
 * @param page - the host's page
 */
export function panelRowEdges(page: Page): Promise<readonly number[]> {
  return page.locator("[data-panel] .qp-mark-card .qp-mark-row").evaluateAll((rows) => [...new Set(rows.map((row) => Math.round(row.getBoundingClientRect().left)))]);
}

/** A row's ✓ and ✗. */
export const yes = (row: Locator): Locator => row.getByRole("button", { name: "Верен" });
export const no = (row: Locator): Locator => row.getByRole("button", { name: "Грешен" });

/**
 * The phone's next result for question `q` (results for other questions are passed over).
 * @param seated - the phone
 * @param q - the question's id
 */
export async function resultFor(seated: SeatedPhone, q: string): Promise<Result> {
  for (;;) {
    const { result } = await seated.phone.next("result");
    if (result.q === q) return result;
  }
}

/**
 * Waits for the phone's result for question `q` that has `expected`'s values, passing over the ones before it (each tap
 * of a pyramid's rows sends a result again).
 * @param seated - the phone
 * @param q - the question's id
 * @param expected - the values the result must have
 */
export async function resultReaching(seated: SeatedPhone, q: string, expected: Partial<Result>): Promise<Result> {
  for (;;) {
    const result = await resultFor(seated, q);
    if (Object.entries(expected).every(([key, value]) => JSON.stringify(result[key as keyof Result]) === JSON.stringify(value))) return result;
  }
}

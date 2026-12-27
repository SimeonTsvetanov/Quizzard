import { type Browser, type Page, expect } from "@playwright/test";
import { control, stage } from "../../e2e/support/quiz-ux.ts";
import { openRoom } from "./host.ts";
import { type JoinPhone, joinAs, openJoinPhone } from "./join-page.ts";
import { openTeamsScreen } from "./room-page.ts";

// A real game of the online e2e: the host's page, the real local room and a real phone page per team that joins as people
// do. Used by the specs that follow answers from the phone's field to the host's marking and points (pyramid-ten.spec.ts,
// earlier-*.spec.ts); every step waits for what the pages say, never for a time.

/** The two teams that play. */
export const TEAMS = [{ name: "Owls", hero: "duck" }, { name: "Lions", hero: "unicorn" }] as const;

/** A quiz as the library stores it, and its id (its saved game is `quizzard-quiz:v1:game.<id>`). */
export interface GameQuiz {
  readonly id: string;
  readonly file: object;
}

/**
 * Returns a quiz in English for two teams with these rounds.
 * @param id - its id: another one for each spec file, so saved games stay apart
 * @param rounds - its rounds, as the quiz file has them
 */
export function gameQuiz(id: string, rounds: readonly object[]): GameQuiz {
  const at = "2026-12-26T10:00:00.000Z";
  return { id, file: { format: "quizzard-quiz", version: 1, media: [], quiz: { id, name: "Pub night", createdAt: at, updatedAt: at, language: "en", settings: { teams: 2 }, rounds } } };
}

/** A started game: its room's PIN and the teams' phones, in the order of {@link TEAMS} (seats 1 and 2). */
export interface RealGame {
  readonly pin: string;
  readonly owls: Page;
  readonly lions: Page;
  /** Closes the phones. */
  readonly close: () => Promise<void>;
}

/**
 * Opens the quiz's room, lets both teams join on their phones and presses Start.
 * @param page - the host's page
 * @param browser - the browser the phones open in
 * @param baseURL - the app's address
 * @param quiz - the quiz
 */
export async function startGame(page: Page, browser: Browser, baseURL: string, quiz: GameQuiz): Promise<RealGame> {
  // A step that cannot find its control fails in seconds, not at the test's end.
  page.setDefaultTimeout(20_000);
  await openTeamsScreen(page, quiz.file);
  const pin = await openRoom(page, quiz.id);
  const join = async (team: (typeof TEAMS)[number]): Promise<JoinPhone> => {
    const phone = await openJoinPhone(browser, baseURL, { hash: `#${pin}` });
    phone.page.setDefaultTimeout(20_000);
    await joinAs(phone.page, team.name, team.hero);
    return phone;
  };
  // One after the other: the first to join has seat 1.
  const owls = await join(TEAMS[0]);
  const lions = await join(TEAMS[1]);
  await expect(stage(page).locator(".qp-team")).toHaveCount(TEAMS.length);
  await control(page, "next").click();
  return { pin, owls: owls.page, lions: lions.page, close: async () => { await Promise.all([owls.context.close(), lions.context.close()]); } };
}

/**
 * Returns each team's points of a round, by team name, from the host's saved game.
 * @param page - the host's page
 * @param quizId - the quiz
 * @param roundId - the round
 */
export function roundPoints(page: Page, quizId: string, roundId: string): Promise<Record<string, number>> {
  return page.evaluate(({ key, round }) => {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { teams?: { id: string; name: string }[]; scores?: Record<string, Record<string, number>> } | null;
    return Object.fromEntries((saved?.teams ?? []).map((team) => [team.name, saved?.scores?.[round]?.[team.id] ?? 0]));
  }, { key: `quizzard-quiz:v1:game.${quizId}`, round: roundId });
}

/**
 * Moves the game on with Next until a phone is asked the question with these words (the phone's page says what the room
 * asks; a press that does not get there is followed by another).
 * @param page - the host's page
 * @param phone - a phone that follows the big screen
 * @param prompt - the question's words
 */
export async function toAsked(page: Page, phone: Page, prompt: string): Promise<void> {
  const words = phone.locator(".join-q-text, .join-pyramid-text").first();
  await expect(async () => {
    if ((await words.count()) === 0 || (await words.textContent()) !== prompt) await control(page, "next").click();
    await expect(words).toHaveText(prompt, { timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

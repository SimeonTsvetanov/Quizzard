import AxeBuilder from "@axe-core/playwright";
import { type Page, expect } from "@playwright/test";
import { control, stage } from "../../e2e/support/quiz-ux.ts";
import { type Phone, openPhone } from "./phone.ts";
import { ROOMS, playOnline, savedOnline } from "./room-page.ts";

// The host's lobby and stage in the online e2e (docs/online/PLAN.md ON-05b): a Bulgarian quiz as on the screens on
// paper (docs/online/screens), stand-in phones that join with a name and a hero and answer, and the way to the first
// question. Used by host-*.spec.ts and the pictures (pictures/host.pictures.ts).

/** The Bulgarian quiz's id (its saved game is `quizzard-quiz:v1:game.<id>`). */
export const BG_QUIZ_ID = "online-host-bg";

const DEFAULTS = { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "open" };

/** A quiz in Bulgarian, as the library stores it: one round of two open questions, the clock on. */
export const BG_QUIZ = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: BG_QUIZ_ID, name: "Кръчмарска вечер", createdAt: "2026-12-15T10:00:00.000Z", updatedAt: "2026-12-15T10:00:00.000Z", language: "bg", settings: { teams: 2 },
    rounds: [{
      id: "r1", kind: "standard", name: "История", defaults: DEFAULTS,
      questions: [
        { id: "q1", kind: "text", prompt: "Кой американски президент обяви „войната срещу тероризма“?", answer: { type: "open", text: "Джордж Буш" } },
        { id: "q2", kind: "text", prompt: "През коя година падна Берлинската стена?", answer: { type: "open", text: "1989" } },
      ],
    }],
  },
};

/** The teams of the screens on paper (H2b, H3): names, the 40-character one among them, and heroes. */
export const PAPER_TEAMS: readonly { readonly name: string; readonly hero: string }[] = [
  { name: "Умните глави", hero: "wizard" },
  { name: "MonkY", hero: "monkey" },
  { name: "Последните в класирането, първи на бара!", hero: "stichy" },
  { name: "MishiMaus", hero: "rat" },
  { name: "Бирени детективи", hero: "duck" },
];

/** A phone in the room, seated. */
export interface SeatedPhone {
  readonly phone: Phone;
  readonly seat: number;
  /** The seat's next running number for `answer`. */
  n: number;
}

/**
 * Opens a stand-in phone and joins the room with a team.
 * @param origin - the page the room lets in
 * @param pin - the room's PIN
 * @param team - its name and hero
 */
export async function joinPhone(origin: string, pin: string, team: { readonly name: string; readonly hero: string }): Promise<SeatedPhone> {
  const phone = await openPhone(ROOMS, pin, origin);
  phone.send({ t: "join", name: team.name, hero: team.hero });
  const joined = await phone.next("joined");
  return { phone, seat: joined.seat, n: joined.picture.n + 1 };
}

/**
 * Sends a phone's answer to a question.
 * @param seated - the phone
 * @param q - the question's id
 * @param text - the open answer
 */
export function answer(seated: SeatedPhone, q: string, text: string): void {
  seated.phone.send({ t: "answer", q, n: seated.n, given: { type: "open", text } });
  seated.n += 1;
}

/**
 * Taps "Play online" and waits for the room: returns its PIN once the game is saved online.
 * @param page - the host's page
 * @param quizId - the quiz played
 */
export async function openRoom(page: Page, quizId?: string): Promise<string> {
  await playOnline(page).click();
  await expect.poll(async () => (await savedOnline(page, quizId))?.pin, { timeout: 10_000 }).toMatch(/^\d{6}$/);
  await expect(stage(page).locator('[data-view="lobby"]')).toBeVisible();
  return (await savedOnline(page, quizId))?.pin ?? "";
}

/**
 * Moves the game on with the bar's main button until the phones answer a question (the stage shows who has answered):
 * the row is drawn with the screen, so a press that shows no row is followed by another.
 * @param page - the host's page
 */
export async function toQuestion(page: Page): Promise<void> {
  const row = stage(page).locator("[data-answered-row]:not([hidden])");
  await expect(async () => {
    if (!(await row.isVisible())) await control(page, "next").click();
    await expect(row).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

/** The WCAG rules axe checks (as tests/e2e do). */
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/**
 * Returns axe's findings on the page, each as `rule: target`; none is what the host's online screens need.
 * @param page - the host's page
 */
export async function axeFindings(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  return results.violations.flatMap((violation) => violation.nodes.map((node) => `${violation.id}: ${node.target.join(" ")}`));
}

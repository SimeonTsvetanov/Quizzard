import { type Page, expect, test } from "@playwright/test";
import { control, stage } from "../e2e/support/quiz-ux.ts";
import { atRest, stageFaults } from "../e2e/support/stage-overlap.ts";
import { PAPER_TEAMS, joinPhone, openRoom, toQuestion } from "./support/host.ts";
import { openAudience, openTeamsScreen } from "./support/room-page.ts";

// The owner's evening of 2026-12-27 in a real game: a Bulgarian Golden pyramid on a tablet, the phones answering, the
// tablet turned in the middle of the question, the room's window open. Nothing on either stage may lie over anything else
// (tests/e2e/support/stage-overlap.ts); every slide and size: tests/e2e/online-stage-fit.spec.ts.
test.use({ reducedMotion: "reduce" });

const QUIZ_ID = "online-stage-fit-bg";
const PROMPTS = [
  "Кой е единственият континент, чиято средна надморска височина надвишава 2000 метра?",
  "Назовете 2 от трите филма, спечелили по 11 награди „Оскар“ в периода до 2025 г.",
  "Назовете 3 от четирите планети в Слънчевата система, които имат система от пръстени.",
  "Назовете 4 от петте държави, домакини на летните олимпийски игри между 2000 и 2016 г.",
];
const DEFAULTS = { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "open" };
const QUIZ = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: QUIZ_ID, name: "Кръчмарска вечер", createdAt: "2026-12-27T10:00:00.000Z", updatedAt: "2026-12-27T10:00:00.000Z", language: "bg", settings: { teams: 2 },
    rounds: [{ id: "r1", kind: "pyramid", name: "Златна пирамида", defaults: DEFAULTS, questions: PROMPTS.map((prompt, index) => ({ id: `p${String(index + 1)}`, kind: "text", prompt, answer: { type: "list", items: ["едно", "две", "три", "четири", "пет"] } })) }],
  },
};

/** Turns and resizes a window whose stage asks the pyramid, and expects nothing over anything at every size. */
async function noFaults(window: Page): Promise<void> {
  await expect(stage(window).locator(".qp-answered-team[data-answered]")).toHaveCount(2);
  for (const [width, height] of [[1400, 830], [900, 1200], [1400, 900], [1920, 1080]] as const) {
    await window.setViewportSize({ width, height });
    await atRest(window);
    expect(await stageFaults(window), `at ${String(width)} × ${String(height)}`).toEqual([]);
  }
}

test("the pyramid on the host's tablet, turned while the phones answer, and on the big screen: nothing over anything", async ({ page, baseURL }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1400, height: 830 });
  await openTeamsScreen(page, QUIZ);
  const pin = await openRoom(page, QUIZ_ID);
  const origin = new URL(baseURL ?? "").origin;
  const phones = [];
  for (const team of PAPER_TEAMS) phones.push(await joinPhone(origin, pin, team));
  try {
    await expect(stage(page).locator(".qp-team")).toHaveCount(PAPER_TEAMS.length);
    await control(page, "next").click();
    await toQuestion(page);
    for (const { phone, n } of phones.slice(0, 2)) phone.send({ t: "answer", q: "p1", n, given: { type: "list", items: ["Антарктида"] } });
    await noFaults(page);
    // With the room's window open the host's page has the panel, and the window the stage.
    await noFaults(await openAudience(page));
  } finally {
    for (const { phone } of phones) phone.close();
  }
});

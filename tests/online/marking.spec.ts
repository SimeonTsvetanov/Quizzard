import { type Locator, type Page, expect, test } from "@playwright/test";
import { control, panel, stage } from "../e2e/support/quiz-ux.ts";
import { type SeatedPhone, axeFindings } from "./support/host.ts";
import { MARK_TEAMS, SCORE_ROUNDS, answerAndClose, asked, choice, give, jumpInMenu, list, markRow, marking, no, open, panelCards, panelRowEdges, resultFor, resultReaching, startedRoom, toMarking, yes } from "./support/marking.ts";
import { openAudience } from "./support/room-page.ts";

// Marking in the game (docs/online/PLAN.md ON-07b; SPEC O6, B3; screens H4a, H4b, H5a–H5c), against a real local room
// with stand-in phones — two rooms in all, as the room server lets five be opened a minute and the suite runs several
// times in a row. Three teams: the same written answer in two ways and a different one, a tapped question, a Golden
// pyramid. On a question's reveal every team has a row of its own, a perfect match comes ticked right (and can be
// changed), Next is held until every other written answer is marked; Undo takes back exactly the last tap; each phone gets its result as "wait" (a perfect match: "right" at once), then its mark and points, again
// after an Undo; a reload of the host's page lands on the same marks; the audience never sees ✓ or ✗ while the host's
// panel puts the marking card first (beside the big screen and the room; one column at 390 px); the standings are the
// marks' points, which the view says come with the round's score. Then a game of one team on phones: the marking view,
// never the answer pads of a game alone; and the marking on a round's score screen (host-side review, finding 3) — after
// a jump from a question straight to it, and in a round that shows its answers together — one question at a time, the
// points table once none is left, the phone told as on a reveal.

const PROMPT_Q1 = "Кой американски президент обяви „войната срещу тероризма“?";
const PROMPT_Q2 = "Коя планета наричаме Червената?";
const BUSH = "Джордж Буш-младши";
const PROMPT_V2 = "Коя е столицата на Испания?";
const SOLO_PARTS = '[class^="qp-solo"], [class*=" qp-solo"]';

/** Each team's points in a round of the saved game, by team name. */
function roundPoints(page: Page, quizId: string, roundId: string): Promise<Record<string, number>> {
  return page.evaluate(({ key, round }) => {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    const read = (from: unknown, name: string): unknown => (typeof from === "object" && from !== null ? Reflect.get(from, name) : undefined);
    const teams = read(saved, "teams");
    const scores = read(read(saved, "scores"), round);
    const points: Record<string, number> = {};
    for (const team of Array.isArray(teams) ? (teams as unknown[]) : []) points[String(read(team, "name"))] = Number(read(scores, String(read(team, "id"))) ?? 0);
    return points;
  }, { key: `quizzard-quiz:v1:game.${quizId}`, round: roundId });
}

/** The three phones, named. */
function trio(phones: readonly SeatedPhone[]): { readonly brains: SeatedPhone; readonly monky: SeatedPhone; readonly beer: SeatedPhone } {
  const [brains, monky, beer] = phones;
  if (brains === undefined || monky === undefined || beer === undefined) throw new Error("three phones");
  return { brains, monky, beer };
}

/** The row of a team in the marking view on the stage, by the team's name. */
function teamRow(page: Page, team: string): Locator {
  return marking(page).locator(".qp-mark-row").filter({ has: page.locator(".qp-mark-names").filter({ hasText: new RegExp(`^${team}$`) }) });
}

test("three teams: a row each, a perfect match ticked, Next held, Undo, results on the phones, a reload, the pyramid, the audience", async ({ page, baseURL }) => {
  test.setTimeout(240_000);
  const origin = new URL(baseURL ?? "").origin;
  const { phones } = await startedRoom(page, origin, MARK_TEAMS);
  const { brains, monky, beer } = trio(phones);
  const left = marking(page).locator(".qp-mark-left");
  const next = control(page, "next");

  try {
    await test.step("the phones answer a written question (the same answer twice, written differently) and a tapped one", async () => {
      await answerAndClose(page, phones, { q1: [open(BUSH), open("джордж  буш-младши "), open("Бил Клинтън")] });
      await answerAndClose(page, phones, { q2: [choice("a"), choice("b"), choice("a")] }, "Затвори рунда");
    });

    await test.step("the reveal of the written question: a row per team, the two perfect matches ticked, Next held by the third", async () => {
      await toMarking(page, PROMPT_Q1);
      await expect(marking(page).locator(".qp-mark-row")).toHaveCount(3);
      await expect(marking(page).locator(".qp-mark-names")).toHaveText(["Умните глави", "MonkY", "Бирени детективи"]);
      for (const team of ["Умните глави", "MonkY"]) {
        await expect(teamRow(page, team)).toHaveAttribute("data-mark", "right");
        await expect(teamRow(page, team)).toHaveAttribute("data-match", "");
        await expect(yes(teamRow(page, team))).toHaveAttribute("aria-pressed", "true");
        await expect(teamRow(page, team).locator(".qp-mark-note")).toHaveText("Съвпада с верния отговор: отбелязан за верен");
      }
      await expect(teamRow(page, "Бирени детективи")).toHaveAttribute("data-mark", "open");
      await expect(teamRow(page, "Бирени детективи").locator(".qp-mark-note")).toHaveText("Чака вашата оценка");
      await expect(marking(page).locator(".qp-mark-hint")).toHaveText("Оценете всеки отговор: ✓ верен или ✗ грешен");
      await expect(left).toHaveText("Остават за оценяване: 1");
      await expect(next).toHaveAttribute("aria-disabled", "true");
      expect(await resultFor(brains, "q1")).toEqual({ q: "q1", no: 1, text: PROMPT_Q1, right: BUSH, own: open(BUSH), mark: "right", points: 1 });
      expect(await resultFor(monky, "q1")).toEqual({ q: "q1", no: 1, text: PROMPT_Q1, right: BUSH, own: open("джордж  буш-младши "), mark: "right", points: 1 });
      expect(await resultFor(beer, "q1")).toEqual({ q: "q1", no: 1, text: PROMPT_Q1, right: BUSH, own: open("Бил Клинтън"), mark: "wait", points: null });
      // A press anyway (aria-disabled leaves it pressable): the game stays on the reveal.
      await next.click({ force: true });
      await expect(marking(page).locator(".qp-mark-row")).toHaveCount(3);
      expect(await axeFindings(page)).toEqual([]);
      await page.emulateMedia({ colorScheme: "dark" });
      expect(await axeFindings(page)).toEqual([]);
      await page.emulateMedia({ colorScheme: "light" });
    });

    await test.step("✗ on a ticked match marks that team alone: its phone gets wrong and 0, the other team keeps its tick", async () => {
      await no(teamRow(page, "MonkY")).click();
      await expect(teamRow(page, "MonkY")).toHaveAttribute("data-mark", "wrong");
      await expect(teamRow(page, "MonkY")).not.toHaveAttribute("data-match", "");
      await expect(teamRow(page, "Умните глави")).toHaveAttribute("data-mark", "right");
      await expect(left).toHaveText("Остават за оценяване: 1");
      await resultReaching(monky, "q1", { mark: "wrong", points: 0 });
    });

    await test.step("a reload of the host's page lands on the same question, rows and marks", async () => {
      await page.reload();
      await expect(marking(page)).toBeVisible({ timeout: 15_000 });
      await expect(marking(page).locator(".qp-mark-row")).toHaveCount(3);
      await expect(teamRow(page, "MonkY")).toHaveAttribute("data-mark", "wrong");
      await expect(teamRow(page, "Умните глави")).toHaveAttribute("data-match", "");
      await expect(teamRow(page, "Бирени детективи")).toHaveAttribute("data-mark", "open");
      await expect(left).toHaveText("Остават за оценяване: 1");
      expect(await resultFor(beer, "q1")).toMatchObject({ mark: "wait", points: null });
    });

    await test.step("✓ on that row is the host's own mark; Undo takes back exactly that tap, and the phone hears both", async () => {
      await yes(teamRow(page, "MonkY")).click();
      await expect(teamRow(page, "MonkY")).toHaveAttribute("data-mark", "right");
      await expect(teamRow(page, "MonkY")).not.toHaveAttribute("data-match", "");
      await resultReaching(monky, "q1", { mark: "right", points: 1 });
      const undo = marking(page).locator(".qp-mark-undo");
      await expect(undo).toHaveText(/^Отмени „джордж\s+буш-младши“ ✓$/);
      await undo.click();
      await expect(teamRow(page, "MonkY")).toHaveAttribute("data-mark", "wrong");
      await expect(left).toHaveText("Остават за оценяване: 1");
      await expect(next).toHaveAttribute("aria-disabled", "true");
      await resultReaching(monky, "q1", { mark: "wrong", points: 0 });
      await yes(teamRow(page, "MonkY")).click();
      await resultReaching(monky, "q1", { mark: "right", points: 1 });
    });

    await test.step("all marked: the points in place of the rows (H5c), and Next is free", async () => {
      await no(teamRow(page, "Бирени детективи")).click();
      await expect(marking(page).locator(".qp-points-row")).toHaveCount(3);
      await expect(marking(page).locator(".qp-mark-rows")).toBeHidden();
      await expect(marking(page).locator(".qp-mark-prompt")).toHaveText("Всичко е отбелязано. Точките влизат в класирането с резултата от рунда.");
      await expect(next).not.toHaveAttribute("aria-disabled", "true");
      await resultReaching(beer, "q1", { mark: "wrong", points: 0 });
    });

    await test.step("the tapped question needs no tap: its rows are fixed, Next is free, the phones have their points", async () => {
      await toMarking(page, PROMPT_Q2);
      await expect(marking(page).locator(".qp-mark-fixed")).not.toHaveCount(0);
      await expect(marking(page).locator(".qp-mark-yes")).toHaveCount(0);
      await expect(next).not.toHaveAttribute("aria-disabled", "true");
      expect(await resultFor(brains, "q2")).toEqual({ q: "q2", no: 2, text: PROMPT_Q2, right: "Марс", own: choice("a"), mark: "right", points: 2 });
      expect(await resultFor(monky, "q2")).toEqual({ q: "q2", no: 2, text: PROMPT_Q2, right: "Марс", own: choice("b"), mark: "wrong", points: 0 });
      expect(await resultFor(beer, "q2")).toEqual({ q: "q2", no: 2, text: PROMPT_Q2, right: "Марс", own: choice("a"), mark: "right", points: 2 });
    });

    await test.step("the round's points enter the standings on its score screen: the marks' points", async () => {
      await next.click();
      await expect.poll(() => roundPoints(page, "online-marking-bg", "r1"), { timeout: 20_000 }).toEqual({ "Умните глави": 3, MonkY: 1, "Бирени детективи": 2 });
    });

    await test.step("the Golden pyramid's screen asks all four questions at once; the phones answer each, one close freezes all", async () => {
      const questions = await answerAndClose(page, phones, {
        p1: [list("Дунав"), list("дунав"), list("Дунав")],
        p2: [list("Дунав", "Рейн"), list("Рейн", "Дунав"), list("Дунав", "Нил")],
        p3: [list("Висла"), list("Висла"), list("Висла")],
        p4: [list("Одер"), list("Одер"), list("Одер")],
      });
      expect(questions).toEqual(["p1", "p2", "p3", "p4"]);
    });

    await test.step("p1: three rows, each a perfect match: nothing to tap, Next is free, the rows stay for a change of mind", async () => {
      await toMarking(page, "Назовете 1 от големите реки на Европа");
      await expect(marking(page).locator(".qp-mark-row")).toHaveCount(3);
      await expect(marking(page).locator(".qp-mark-row[data-match]")).toHaveCount(3);
      await expect(left).toHaveText("Всички отговори са оценени");
      await expect(next).not.toHaveAttribute("aria-disabled", "true");
      for (const seated of [brains, monky, beer]) await resultReaching(seated, "p1", { mark: "right", points: 1 });
    });

    const audience = await test.step("p2 with the audience window open: it shows the host checking, never ✓ or ✗", async () => {
      await toMarking(page, "Назовете 2 от големите реки на Европа");
      const opened = await openAudience(page);
      await expect(opened.locator('[data-view="checking"]')).toBeVisible();
      await expect(opened.locator(".qp-mark-yes, .qp-mark-no, .qp-mark-row")).toHaveCount(0);
      return opened;
    });

    await test.step("the host's panel meanwhile (H4a): the marking card first and wide, the big screen and the room beside it", async () => {
      await expect(panel(page).locator(".qp-mark-card .qp-mark-row")).toHaveCount(6);
      const wide = await panelCards(page);
      expect(wide.slice(0, 3).map((each) => each.card)).toEqual(["marking", "now", "room"]);
      expect(wide.map((each) => each.card)).not.toContain("next");
      const [card, now, room] = wide;
      expect(now?.left).toBeGreaterThan(card?.right ?? Infinity);
      expect(room?.left).toBe(now?.left);
      expect(await panelRowEdges(page)).toHaveLength(1);
      expect(await axeFindings(page)).toEqual([]);
      await page.emulateMedia({ colorScheme: "dark" });
      expect(await axeFindings(page)).toEqual([]);
      await page.emulateMedia({ colorScheme: "light" });
      const size = page.viewportSize();
      await page.setViewportSize({ width: 390, height: 844 });
      const narrow = await panelCards(page);
      expect(narrow.slice(0, 3).map((each) => each.card)).toEqual(["marking", "now", "room"]);
      expect(new Set(narrow.slice(0, 3).map((each) => each.left)).size).toBe(1);
      expect(await panelRowEdges(page)).toHaveLength(1);
      if (size !== null) await page.setViewportSize(size);
    });

    await test.step("p2 by the keys of the host's panel: Delete ✗ on a ticked row (the focus goes to the row that waits), ↑ ↓, Z takes it back", async () => {
      const card = panel(page).locator(".qp-mark").filter({ has: page.locator(".qp-mark-keys") });
      const rows = card.locator(".qp-mark-row");
      await expect(card.locator(".qp-mark-keys")).toHaveText("Клавиши: ↑ ↓ ред · Enter ✓ · Delete ✗ · Z отменя");
      await expect(rows).toHaveCount(6);
      await expect(rows.locator(".qp-mark-answer")).toHaveText(["Дунав", "Рейн", "Рейн", "Дунав", "Дунав", "Нил"]);
      await rows.first().locator(".qp-mark-yes").focus();
      await page.keyboard.press("Delete");
      await expect(rows.first()).toHaveAttribute("data-mark", "wrong");
      await expect(rows.nth(5).locator(".qp-mark-yes")).toBeFocused();
      await page.keyboard.press("ArrowUp");
      await expect(rows.nth(4).locator(".qp-mark-yes")).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(rows.nth(5).locator(".qp-mark-yes")).toBeFocused();
      await page.keyboard.press("z");
      await expect(rows.first()).toHaveAttribute("data-mark", "right");
      await expect(card.locator(".qp-mark-left")).toHaveText("Остават за оценяване: 1");
    });

    await test.step("p2's last row by tap: the phones get each answer's points; the audience gets the points, still no ✓ or ✗", async () => {
      const card = panel(page).locator(".qp-mark").filter({ has: page.locator(".qp-mark-keys") });
      const rowOf = (text: string) => card.locator(".qp-mark-row").filter({ has: page.locator(".qp-mark-answer").filter({ hasText: new RegExp(`^${text}$`) }) });
      await no(rowOf("Нил")).click();
      await expect(card.locator(".qp-mark-left")).toHaveText("Всички отговори са оценени");
      await resultReaching(brains, "p2", { own: list("Дунав", "Рейн"), mark: "right", points: 2 });
      await resultReaching(monky, "p2", { own: list("Рейн", "Дунав"), mark: "right", points: 2 });
      await resultReaching(beer, "p2", { own: list("Дунав", "Нил"), mark: "right", points: 1 });
      await expect(audience.locator(".qp-points-row")).toHaveCount(3);
      await expect(audience.getByRole("button", { name: /^(Верен|Грешен)$/ })).toHaveCount(0);
      await audience.close();
    });

    await test.step("p3 and p4 are perfect matches, ticked by the app; on the score screen the pyramid's points in the standings are the phones' points", async () => {
      await toMarking(page, "Назовете 3 от големите реки на Европа");
      await expect(marking(page).locator(".qp-mark-row[data-match]")).toHaveCount(3);
      await toMarking(page, "Назовете 4 от големите реки на Европа");
      await expect(marking(page).locator(".qp-mark-row[data-match]")).toHaveCount(3);
      for (const seated of [brains, monky, beer]) {
        for (const q of ["p3", "p4"]) await resultReaching(seated, q, { mark: "right", points: 1 });
      }
      await next.click();
      // p1 + p2 + p3 + p4 as the phones were told: 1 + 2 + 1 + 1, and 1 + 1 + 1 + 1 for the team with the Nile.
      await expect.poll(() => roundPoints(page, "online-marking-bg", "r2"), { timeout: 20_000 }).toEqual({ "Умните глави": 5, MonkY: 5, "Бирени детективи": 4 });
    });
  } finally {
    for (const seated of phones) seated.phone.close();
  }
});

test("one team on a phone: the marking view on the reveal, never the answer pads of a game alone; marking on a round's score screen", async ({ page, baseURL }) => {
  test.setTimeout(180_000);
  const origin = new URL(baseURL ?? "").origin;
  const { phones } = await startedRoom(page, origin, [{ name: "Самотните вълци", hero: "wizard" }], "online-marking-one", SCORE_ROUNDS);
  const [wolves] = phones;
  if (wolves === undefined) throw new Error("one phone");
  const next = control(page, "next");
  try {
    await answerAndClose(page, phones, { q1: [open("Буш")] });
    await expect(stage(page).locator(SOLO_PARTS)).toHaveCount(0);
    await answerAndClose(page, phones, { q2: [choice("a")] }, "Затвори рунда");
    await toMarking(page, PROMPT_Q1);
    await expect(stage(page).locator(SOLO_PARTS)).toHaveCount(0);
    await expect(marking(page).locator(".qp-mark-row")).toHaveCount(1);
    expect(await resultFor(wolves, "q1")).toMatchObject({ mark: "wait", points: null });
    await yes(markRow(page, "Буш")).click();
    expect(await resultFor(wolves, "q1")).toMatchObject({ own: open("Буш"), mark: "right", points: 1 });
    await expect(next).not.toHaveAttribute("aria-disabled", "true");

    await test.step("a jump from a question straight to its round's score screen: a perfect match needs no mark, the points table at once", async () => {
      const isAsked = asked(wolves, "u1");
      await jumpInMenu(page, "r3", "question");
      await isAsked;
      give(wolves, "u1", open("осло"));
      // Held until the room has frozen u1's answers, then on the score screen: nothing to press meanwhile.
      await jumpInMenu(page, "r3", "score");
      // "осло" is a perfect match: the app ticks it, so the score screen has nothing to mark and shows the points.
      await expect(stage(page).locator('[data-view="score"]')).toBeVisible({ timeout: 15_000 });
      await expect(stage(page).locator(".qp-mark-view")).toHaveCount(0);
      await resultReaching(wolves, "u1", { own: open("осло"), mark: "right", points: 1 });
      await expect(next).not.toHaveAttribute("aria-disabled", "true");
      await expect.poll(() => roundPoints(page, "online-marking-one", "r3"), { timeout: 20_000 }).toEqual({ "Самотните вълци": 1 });
    });

    await test.step("a round with its answers together: no answer slides; its score screen marks what waits (v2), then the points", async () => {
      await answerAndClose(page, phones, { v1: [open("Рим")] });
      await answerAndClose(page, phones, { v2: [open("Барселона")] }, "Затвори рунда");
      // v1 is a perfect match, ticked by the app: the score screen asks only for v2.
      await toMarking(page, PROMPT_V2);
      await expect(marking(page).locator(".qp-mark-step")).toHaveCount(2);
      await expect(marking(page).locator('.qp-mark-step[aria-current="step"]')).toHaveText(/2/);
      await expect(next).toHaveAttribute("aria-disabled", "true");
      await resultReaching(wolves, "v1", { mark: "right", points: 1 });
      await no(markRow(page, "Барселона")).click();
      await expect(stage(page).locator(".qp-mark-view")).toHaveCount(0);
      await expect(stage(page).locator('[data-view="score"]')).toBeVisible();
      await expect(next).not.toHaveAttribute("aria-disabled", "true");
      await resultReaching(wolves, "v2", { own: open("Барселона"), mark: "wrong", points: 0 });
      await expect.poll(() => roundPoints(page, "online-marking-one", "r4"), { timeout: 20_000 }).toEqual({ "Самотните вълци": 1 });
    });
  } finally {
    wolves.phone.close();
  }
});

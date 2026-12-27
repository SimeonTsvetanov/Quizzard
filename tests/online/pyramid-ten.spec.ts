import { type Page, expect, test } from "@playwright/test";
import { control, stage } from "../e2e/support/quiz-ux.ts";
import { openRoom } from "./support/host.ts";
import { type JoinPhone, joinAs, joinTitle, openJoinPhone } from "./support/join-page.ts";
import { marking, toMarking } from "./support/marking.ts";
import { openTeamsScreen } from "./support/room-page.ts";
import { screenField } from "./support/screen-page.ts";

// Every answer a team types reaches the host's marking (Moni's game of 2026-12-25: all ten answers of a Golden pyramid
// written on every phone, the time ran out, and the marking had the first answer only). A real host page, the real local
// room and two real phone pages that type as people do — field by field, Enter to the next one, „Done“, a window opened
// again, a page reloaded in the middle. The host's frames are kept: the room is asked all four questions for as long as
// it is open, and its one frozen set holds all twenty answers. Before it, an ordinary round both ways a question
// ends: the host closes it the moment the answers are saved, and its time runs out.

const QUIZ_ID = "online-all-answers";
/** Seconds a question: an ordinary one's clock, and a quarter of the pyramid's (its four share one clock). */
const SECONDS = 12;
const DEFAULTS = { seconds: SECONDS, points: { value: 1 }, questionKind: "text", answerType: "open" };
const RIVERS = ["Danube", "Rhine", "Elbe", "Oder", "Vistula"];
const pyramidPrompt = (n: number): string => `Name ${String(n)} of the great rivers of Europe`;
const QUIZ = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: QUIZ_ID, name: "Pub night", createdAt: "2026-12-26T10:00:00.000Z", updatedAt: "2026-12-26T10:00:00.000Z", language: "en", settings: { teams: 2 },
    rounds: [
      { id: "r1", kind: "standard", name: "Capitals", defaults: DEFAULTS, questions: [
        { id: "q1", kind: "text", prompt: "What is the capital of Norway?", answer: { type: "open", text: "Oslo" } },
        { id: "q2", kind: "text", prompt: "What is the capital of Italy?", answer: { type: "open", text: "Rome" } },
      ] },
      { id: "r2", kind: "pyramid", name: "Golden pyramid", defaults: DEFAULTS, questions: [1, 2, 3, 4].map((n) => ({ id: `p${String(n)}`, kind: "text", prompt: pyramidPrompt(n), answer: { type: "list", items: RIVERS } })) },
    ],
  },
};
const TEAMS = [{ name: "Owls", hero: "duck" }, { name: "Lions", hero: "unicorn" }] as const;
/** What each team writes on the pyramid, question by question: the Lions in another order. */
const WRITTEN: Readonly<Record<string, readonly (readonly string[])[]>> = {
  Owls: [["Danube"], ["Danube", "Rhine"], ["Danube", "Rhine", "Elbe"], ["Danube", "Rhine", "Elbe", "Oder"]],
  Lions: [["Vistula"], ["Oder", "Elbe"], ["Rhine", "Danube", "Vistula"], ["Oder", "Elbe", "Rhine", "Danube"]],
};

/** A frame of the run: sent by the host's page (`host>`) or got by it (`host<`), and the message. */
interface Traced {
  readonly who: string;
  readonly message: Readonly<Record<string, unknown>>;
}

/** Keeps every frame of a page's sockets to the room. */
function trace(page: Page, name: string, into: Traced[]): void {
  const keep = (who: string, payload: string | Buffer): void => {
    try {
      into.push({ who, message: JSON.parse(String(payload)) as Readonly<Record<string, unknown>> });
    } catch {
      // because the keep-alive's "ping" and "pong" are not frames
    }
  };
  page.on("websocket", (socket) => {
    socket.on("framesent", ({ payload }) => { keep(`${name}>`, payload); });
    socket.on("framereceived", ({ payload }) => { keep(`${name}<`, payload); });
  });
}

/** Each team's points of a round, by team name, from the host's saved game. */
function roundPoints(page: Page, roundId: string): Promise<Record<string, number>> {
  return page.evaluate(({ key, round }) => {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { teams?: { id: string; name: string }[]; scores?: Record<string, Record<string, number>> } | null;
    return Object.fromEntries((saved?.teams ?? []).map((team) => [team.name, saved?.scores?.[round]?.[team.id] ?? 0]));
  }, { key: `quizzard-quiz:v1:game.${QUIZ_ID}`, round: roundId });
}

/**
 * Moves the game on with Next until a phone is asked the question with these words (the phone's page says what the room
 * asks; a press that does not get there is followed by another).
 */
async function toAsked(page: Page, phone: Page, prompt: string): Promise<void> {
  const words = phone.locator(".join-q-text, .join-pyramid-text").first();
  await expect(async () => {
    if ((await words.count()) === 0 || (await words.textContent()) !== prompt) await control(page, "next").click();
    await expect(words).toHaveText(prompt, { timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

/** The entry window of the pyramid's question `place`, opened by a tap on its field. */
async function openWindow(page: Page, place: number) {
  await screenField(page, place).click();
  const window = page.locator("dialog[open]");
  await expect(window).toHaveCount(1);
  return window;
}

/** Writes a question's answers as someone with a keyboard's Enter does: each field typed, Enter to the next, Enter on the last closes. */
async function writeWithEnter(page: Page, place: number, items: readonly string[]): Promise<void> {
  const window = await openWindow(page, place);
  for (const item of items) {
    await page.keyboard.type(item);
    await page.keyboard.press("Enter");
  }
  await expect(window).toHaveCount(0);
}

/** Writes a question's answers by tapping: the first field, „Done“, the window opened again for the rest, „Done“. */
async function writeWithTaps(page: Page, place: number, items: readonly string[]): Promise<void> {
  const [first = "", ...rest] = items;
  let window = await openWindow(page, place);
  await window.locator(".join-entry-input").first().pressSequentially(first);
  await window.getByRole("button", { name: "Done" }).click();
  await expect(window).toHaveCount(0);
  if (rest.length === 0) return;
  window = await openWindow(page, place);
  for (const [index, item] of rest.entries()) {
    const field = window.locator(".join-entry-input").nth(index + 1);
    await field.tap();
    await field.pressSequentially(item);
  }
  await window.getByRole("button", { name: "Done" }).click();
  await expect(window).toHaveCount(0);
}

/** The ids of the questions a `show` frame asks, or `null` for a show of anything else. */
function askedBy(message: Traced["message"]): readonly string[] | null {
  const show = message["show"] as { at?: string; q?: { id: string }; more?: readonly { id: string }[] } | undefined;
  return message["t"] === "show" && show?.at === "question" && show.q !== undefined ? [show.q.id, ...(show.more ?? []).map((question) => question.id)] : null;
}

test("two phones type every answer: an ordinary round closed at once and timed out, then all ten of the pyramid reach the marking and the standings", async ({ page, browser, baseURL }) => {
  test.setTimeout(240_000);
  page.setDefaultTimeout(20_000);
  const frames: Traced[] = [];
  trace(page, "host", frames);
  await openTeamsScreen(page, QUIZ);
  const pin = await openRoom(page, QUIZ_ID);
  const phones: JoinPhone[] = [];
  try {
    for (const team of TEAMS) {
      const phone = await openJoinPhone(browser, baseURL ?? "", { hash: `#${pin}` });
      phones.push(phone);
      phone.page.setDefaultTimeout(20_000);
      await joinAs(phone.page, team.name, team.hero);
    }
    const [owls, lions] = phones.map((phone) => phone.page);
    if (owls === undefined || lions === undefined) throw new Error("two phones");
    await expect(stage(page).locator(".qp-team")).toHaveCount(TEAMS.length);
    const next = control(page, "next");
    await next.click();
    const answers = marking(page).locator(".qp-mark-answer");
    const matched = marking(page).locator(".qp-mark-row[data-match]");

    await test.step("an ordinary question the host closes the moment both answers are saved, and one whose time runs out", async () => {
      await toAsked(page, owls, "What is the capital of Norway?");
      for (const phone of [owls, lions]) {
        await phone.getByLabel("Your answer", { exact: true }).pressSequentially("Oslo");
        await expect(phone.locator(".join-status").first()).toHaveText("Saved. You can change it while the time runs.");
      }
      // One press closes the first question and asks the second (the round shows its answers after its questions).
      await next.click();
      for (const phone of [owls, lions]) {
        await expect(phone.locator(".join-q-text")).toHaveText("What is the capital of Italy?");
        await phone.getByLabel("Your answer", { exact: true }).pressSequentially("Rome");
        await expect(phone.locator(".join-status").first()).toHaveText("Saved. You can change it while the time runs.");
      }
      for (const phone of [owls, lions]) await expect(joinTitle(phone)).toHaveText("The question is closed", { timeout: (SECONDS + 15) * 1000 });
    });

    await test.step("both answers of both questions are in the marking, and count", async () => {
      await toMarking(page, "What is the capital of Norway?");
      await expect(answers).toHaveText(["Oslo", "Oslo"]);
      await toMarking(page, "What is the capital of Italy?");
      await expect(answers).toHaveText(["Rome", "Rome"]);
      await next.click();
      await expect.poll(() => roundPoints(page, "r1"), { timeout: 20_000 }).toEqual({ Owls: 2, Lions: 2 });
    });

    await test.step("the pyramid: each phone types all ten answers — Enter by Enter on one, taps, a window opened again and a reload on the other", async () => {
      await toAsked(page, owls, pyramidPrompt(1));
      for (const phone of [owls, lions]) await expect(phone.locator(".join-pyramid-field")).toHaveCount(4);
      for (const [place, items] of (WRITTEN["Owls"] ?? []).entries()) await writeWithEnter(owls, place, items);
      for (const [place, items] of (WRITTEN["Lions"] ?? []).entries()) {
        await writeWithTaps(lions, place, items);
        if (place !== 1) continue;
        await expect(lions.locator(".join-status").last()).toHaveText("Saved. You can change them while the time runs.");
        await lions.reload();
        await expect(lions.locator(".join-pyramid-field")).toHaveCount(4);
      }
      for (const [phone, team] of [[owls, "Owls"], [lions, "Lions"]] as const) {
        await expect(phone.locator(".join-pyramid-field")).toHaveText((WRITTEN[team] ?? []).map((items) => items.join(", ")));
        await expect(phone.locator(".join-status").last()).toHaveText("Saved. You can change them while the time runs.");
      }
    });

    await test.step("the time runs out: the room freezes the screen and the phones wait for the answers", async () => {
      for (const phone of [owls, lions]) await expect(joinTitle(phone)).toHaveText("The round is over", { timeout: (4 * SECONDS + 15) * 1000 });
    });

    await test.step("the frames: the room is asked all four questions while it is open, and its one frozen set has all twenty answers", async () => {
      await expect.poll(() => frames.filter(({ who, message }) => who === "host<" && message["t"] === "answers" && message["q"] === "p1").length).toBeGreaterThan(0);
      const shows = frames.flatMap(({ who, message }) => (who === "host>" ? [askedBy(message)] : [])).filter((ids) => ids?.[0] === "p1");
      expect(shows.length).toBeGreaterThan(0);
      for (const ids of shows) expect(ids).toEqual(["p1", "p2", "p3", "p4"]);
      const frozen = frames.find(({ who, message }) => who === "host<" && message["t"] === "answers" && message["q"] === "p1")?.message as { by: Record<string, { items: string[] }>; more?: { q: string; by: Record<string, { items: string[] }> }[] } | undefined;
      const sets = [{ q: "p1", by: frozen?.by ?? {} }, ...(frozen?.more ?? [])];
      expect(sets.map((set) => set.q)).toEqual(["p1", "p2", "p3", "p4"]);
      // Seat 1 is the Owls', seat 2 the Lions': the order they joined in.
      expect(sets.map((set) => [set.by["1"]?.items, set.by["2"]?.items])).toEqual([0, 1, 2, 3].map((place) => [WRITTEN["Owls"]?.[place], WRITTEN["Lions"]?.[place]]));
    });

    await test.step("the host's marking of each question has every answer of both teams, each a match", async () => {
      for (const place of [0, 1, 2, 3]) {
        await toMarking(page, pyramidPrompt(place + 1));
        await expect(answers).toHaveText([...(WRITTEN["Owls"]?.[place] ?? []), ...(WRITTEN["Lions"]?.[place] ?? [])]);
        await expect(matched).toHaveCount(2 * (place + 1));
        // Each phone is told its own answers back with the reveal.
        for (const [phone, team] of [[owls, "Owls"], [lions, "Lions"]] as const) await expect(phone.locator(".join-result").last()).toContainText((WRITTEN[team]?.[place] ?? []).join(", "));
      }
    });

    await test.step("the standings: ten points each for the pyramid", async () => {
      await next.click();
      await expect.poll(() => roundPoints(page, "r2"), { timeout: 20_000 }).toEqual({ Owls: 10, Lions: 10 });
    });
  } finally {
    for (const phone of phones) await phone.context.close();
  }
});

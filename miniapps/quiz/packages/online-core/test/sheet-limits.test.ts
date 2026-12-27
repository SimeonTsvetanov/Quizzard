// The sizes of a round's answer sheet (docs/online/EARLIER-ANSWERS.md §2.5; limits.ts): what a phone's attachment, its
// picture, a show and the room's row hold in the worst case and in a real game, and the readers' bounds of the new fields.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import {
  ANSWER_TEXT_MAX, ATTACHMENT_MAX_BYTES, EARLIER_MAX, EARLIER_SHOW_MAX_BYTES, type FrozenSet, HOST_FRAME_MAX_BYTES, MAX_SEATS, PHONE_DOWN_MAX_BYTES, PHONE_FRAME_MAX_BYTES, type PhonePicture, type PhoneQuestion,
  ROUND_QUESTIONS_MAX, SHEET_MAX_BYTES, answerFault, readHostDown, readHostUp, readPhoneDown, receiptFrames, utf8Length, wrapFrame,
} from "../src/index.ts";
import { joinTeam } from "./room-shell.ts";
import { heldIn, omit, question, roundRoom, shown, text } from "./round-room.ts";

/** The most a row of SQLite in a Durable Object holds (STACK §2, read 2026-12-27). */
const SQLITE_ROW_MAX_BYTES = 8_000_000;
const uuid = (no: number): string => `00000000-0000-4000-8000-${String(no).padStart(12, "0")}`;
const bytes = (value: unknown): number => utf8Length(JSON.stringify(value));

/** A sheet of `questions` questions with every seat's answer to each. */
function sheetOf(questions: number, answer: string): FrozenSet {
  const seats = Array.from({ length: MAX_SEATS }, (_, index) => index + 1);
  const [first, ...more] = Array.from({ length: questions }, (_, index) => ({ q: uuid(index), by: Object.fromEntries(seats.map((seat) => [seat, text(answer)])), at: Object.fromEntries(seats.map((seat) => [seat, 10 + index])) }));
  if (first === undefined) throw new Error("no question");
  return { ...first, more, round: "s1", last: true };
}

describe("the sheet in the room's row", () => {
  it("is bounded far below SQLite's row, and a real one is small: 13 teams, 50 answers of 30 letters", () => {
    expect(SHEET_MAX_BYTES).toBe(MAX_SEATS * ROUND_QUESTIONS_MAX * PHONE_FRAME_MAX_BYTES);
    expect(SHEET_MAX_BYTES).toBeLessThan(SQLITE_ROW_MAX_BYTES / 2);
    expect(bytes(sheetOf(ROUND_QUESTIONS_MAX, "x".repeat(30)))).toBeLessThan(60_000);
    // Every answer as long as a pad lets it be typed, in Cyrillic.
    expect(bytes(sheetOf(ROUND_QUESTIONS_MAX, "ж".repeat(ANSWER_TEXT_MAX)))).toBeLessThan(500_000);
  });

  it("the reader takes a round's 50 questions and not 51; a set without a round is a screen's, as before", () => {
    const full = { t: "answers", ...sheetOf(ROUND_QUESTIONS_MAX, "x") };
    expect(readHostDown(full)).toEqual(full);
    expect(readHostDown({ t: "answers", ...sheetOf(ROUND_QUESTIONS_MAX + 1, "x") })).toBeNull();
    const screen = omit(sheetOf(5, "x"), "round", "last");
    expect(readHostDown({ t: "answers", ...screen })).toBeNull();
    expect(readHostDown({ t: "answers", ...screen, more: screen.more?.slice(0, 3) })).not.toBeNull();
    expect(readHostDown({ t: "answers", q: "q1", by: {}, last: true })).toBeNull();
  });
});

describe("the show and the phone's picture", () => {
  it("a show takes EARLIER_MAX earlier questions of a declared round, each once", () => {
    const show = (value: object) => readHostUp({ t: "show", n: 1, show: value });
    const { round, soft, ...undeclared } = shown(3);
    expect(show(shown(EARLIER_MAX + 1))).not.toBeNull();
    expect(show(shown(EARLIER_MAX + 2))).toBeNull();
    expect(show(undeclared)).toBeNull();
    expect(show({ ...undeclared, round })).not.toBeNull();
    expect(show({ ...undeclared, earlier: undefined, soft })).toBeNull();
    expect(show(shown(2, { earlier: [question(2)] }))).toBeNull();
  });

  it("a real show with every earlier question fits the budget the host cuts to: 100 letters, four options", () => {
    const real = (no: number): PhoneQuestion => ({ id: uuid(no), no, of: 50, text: "x".repeat(100), type: "choice", options: Array.from({ length: 4 }, (_, index) => ({ id: uuid(100 * no + index), text: "x".repeat(15) })) });
    const show = shown(EARLIER_MAX + 1, { q: real(EARLIER_MAX + 1), earlier: Array.from({ length: EARLIER_MAX }, (_, index) => real(index + 1)) });
    expect(bytes(show)).toBeLessThan(12_300);
    expect(EARLIER_SHOW_MAX_BYTES).toBeGreaterThan(12_300);
    expect(EARLIER_SHOW_MAX_BYTES).toBeLessThan(HOST_FRAME_MAX_BYTES);
  });

  it("a picture with every answer as long as a pad types it fits a phone's frame; the oldest is left out when it would not", () => {
    const room = roundRoom();
    // Each answer is gathered before the next, as in a game: the attachment holds one at a time.
    for (let no = 1; no <= EARLIER_MAX + 1; no += 1) {
      room.host({ t: "show", show: shown(no) });
      room.answer(`q${String(no)}`, "日".repeat(ANSWER_TEXT_MAX));
      room.shell.now += 5_000;
      room.host({ t: "lock", q: `q${String(no)}` });
    }
    room.host({ t: "show", show: shown(EARLIER_MAX + 1) });
    const frame = room.shell.last("p1");
    if (frame?.t !== "picture") throw new Error("no picture");
    expect(utf8Length(wrapFrame(frame))).toBeLessThanOrEqual(PHONE_DOWN_MAX_BYTES);
    expect(Object.keys(room.owns())).toHaveLength(EARLIER_MAX + 1);
    // Lists as heavy as a phone frame allows: the picture is cut, the room and the host keep every answer.
    const heavy = { type: "list" as const, items: Array.from({ length: 4 }, () => "日".repeat(ANSWER_TEXT_MAX)) };
    const lists = (no: number): PhoneQuestion => ({ ...question(no), type: "list", asks: 4 });
    expect(answerFault(lists(1), heavy)).toBeNull();
    const big = roundRoom();
    for (let no = 1; no <= 14; no += 1) {
      big.host({ t: "show", show: shown(no, { q: lists(no), ...(no === 1 ? {} : { earlier: Array.from({ length: no - 1 }, (_, index) => lists(index + 1)) }) }) });
      big.shell.frame("p1", { t: "answer", q: `q${String(no)}`, n: no, given: heavy });
      big.shell.now += 5_000;
      big.host({ t: "lock", q: `q${String(no)}` });
    }
    const cut = big.shell.last("p1");
    if (cut?.t !== "picture") throw new Error("no picture");
    expect(utf8Length(wrapFrame(cut))).toBeLessThanOrEqual(PHONE_DOWN_MAX_BYTES);
    expect(readPhoneDown(JSON.parse(JSON.stringify(cut)))).toEqual(cut);
    expect(Object.keys(big.owns()).length).toBeLessThan(14);
    expect(Object.keys(big.owns())).toContain("q14");
    expect(Object.keys(big.frozen().at ?? {})).toHaveLength(1);
    expect(big.frozen().more).toHaveLength(13);
  });
});

describe("the round's questions for a phone that reloads once it is over", () => {
  /** A round of 50 choice questions, each answered and locked, its last lock shutting the sheet; the phone comes back. */
  function reloadedAfter(prompt: string, answerOf: (no: number) => Given): PhonePicture {
    const asked = (no: number): PhoneQuestion => ({ id: uuid(no), no, of: ROUND_QUESTIONS_MAX, text: prompt, type: "choice", options: Array.from({ length: 4 }, (_, index) => ({ id: uuid(100 * no + index), text: `Option ${String(index)}` })) });
    const room = roundRoom();
    for (let no = 1; no <= ROUND_QUESTIONS_MAX; no += 1) {
      const earlier = Array.from({ length: Math.min(no - 1, 3) }, (_, index) => asked(no - 1 - index)).reverse();
      room.shell.now += 5_000;
      room.host({ t: "show", show: shown(1, { q: asked(no), ...(earlier.length === 0 ? {} : { earlier }) }) });
      room.shell.frame("p1", { t: "answer", q: uuid(no), n: no, given: answerOf(no) });
      room.host({ t: "lock", q: uuid(no), ...(no === ROUND_QUESTIONS_MAX ? { last: true as const } : {}) });
      expect(room.picture().sheet?.questions).toBeUndefined();
    }
    expect(room.frozen()).not.toHaveProperty("asked");
    room.host({ t: "show", show: { at: "wait" } });
    expect(room.picture().sheet).not.toHaveProperty("questions");
    room.shell.step({ type: "closed", conn: "p1" });
    room.shell.step({ type: "opened", conn: "p2" });
    room.shell.frame("p2", { t: "back", seat: room.seat, token: room.token, n: 0 });
    const frame = room.shell.last("p2");
    if (frame?.t !== "picture") throw new Error("no picture");
    expect(utf8Length(wrapFrame(frame))).toBeLessThanOrEqual(PHONE_DOWN_MAX_BYTES);
    expect(readPhoneDown(JSON.parse(JSON.stringify(frame)))).toEqual(frame);
    return frame.picture;
  }

  it("all 50 come, of a choice the option picked, the words cut to a result's length — in a phone's frame", () => {
    const { sheet } = reloadedAfter("x".repeat(300), (no) => ({ type: "choice", picked: [uuid(100 * no + 1)] }));
    expect(sheet?.questions).toHaveLength(ROUND_QUESTIONS_MAX);
    expect(sheet?.questions?.[4]).toEqual({ id: uuid(5), no: 5, of: ROUND_QUESTIONS_MAX, text: expect.stringMatching(/^x{100,200}/) as string, type: "choice", options: [{ id: uuid(501), text: "Option 1" }] });
  });

  it("long prompts of three-byte letters are cut shorter before a single answer is left out", () => {
    const { sheet } = reloadedAfter("日".repeat(500), (no) => ({ type: "choice", picked: [0, 1, 2, 3].map((index) => uuid(100 * no + index)) }));
    expect(sheet?.questions).toHaveLength(ROUND_QUESTIONS_MAX);
    expect(sheet?.own).toHaveLength(ROUND_QUESTIONS_MAX);
  });
});

describe("answers not gathered yet in a phone's attachment", () => {
  it("two dozen real answers changed after the last lock fit; past the limit the room refuses one by size, never throws", () => {
    const type = (value: string): { readonly saved: number; readonly refused: number; readonly held: number } => {
      const room = roundRoom();
      room.host({ t: "show", show: shown(EARLIER_MAX + 1) });
      for (let no = 1; no <= EARLIER_MAX + 1; no += 1) {
        room.shell.now += 1_000;
        room.answer(`q${String(no)}`, value);
      }
      const told = room.shell.sent("p1");
      room.host({ t: "lock", q: `q${String(EARLIER_MAX + 1)}` });
      return { saved: told.filter((message) => message.t === "saved").length, refused: told.filter((message) => message.t === "refused" && message.why === "size").length, held: Object.keys(heldIn(room.frozen(), room.seat)).length };
    };
    expect(ATTACHMENT_MAX_BYTES).toBe(16_384);
    expect(type("x".repeat(60))).toEqual({ saved: 25, refused: 0, held: 25 });
    // Every answer at the pad's own limit of 300 letters, all of them between two locks: some are refused, none is lost.
    const longest = type("x".repeat(ANSWER_TEXT_MAX));
    expect(longest.refused).toBeGreaterThan(0);
    expect(longest).toEqual({ saved: 25 - longest.refused, refused: longest.refused, held: 25 - longest.refused });
    expect(longest.saved).toBeGreaterThanOrEqual(15);
  });
});

describe("the receipt's frames", () => {
  it("the receipts of a full room for a round of 50 questions go out in frames the room reads, each seat once", () => {
    const have = Array.from({ length: ROUND_QUESTIONS_MAX }, (_, index) => ({ q: uuid(index), n: 1_000 + index }));
    const to = Object.fromEntries(Array.from({ length: MAX_SEATS }, (_, index) => [index + 1, { round: "s1", have }]));
    const frames = receiptFrames(to, 7);
    expect(frames.map((frame) => frame.n)).toEqual(frames.map((_, index) => 7 + index));
    for (const frame of frames) expect(utf8Length(wrapFrame(frame))).toBeLessThanOrEqual(HOST_FRAME_MAX_BYTES);
    expect(frames.flatMap((frame) => Object.keys(frame.to))).toHaveLength(MAX_SEATS);
    expect(frames.length).toBeLessThanOrEqual(4);
  });

  it("names each question once, at most a round's", () => {
    const read = (have: readonly object[]) => readPhoneDown({ t: "receipt", receipt: { round: "s1", have } });
    expect(read([{ q: "q1", n: 1 }])).not.toBeNull();
    expect(read([{ q: "q1", n: 1 }, { q: "q1", n: 2 }])).toBeNull();
    expect(read(Array.from({ length: ROUND_QUESTIONS_MAX + 1 }, (_, index) => ({ q: uuid(index), n: 1 })))).toBeNull();
  });
});

describe("a full room", () => {
  it("every team's answers of a long round come in one set the host's page reads", () => {
    const room = roundRoom();
    for (let index = 2; index <= MAX_SEATS; index += 1) joinTeam(room.shell, `p${String(index)}`, `Team ${String(index)}`, `hero-${String(index)}`);
    for (let no = 1; no <= ROUND_QUESTIONS_MAX; no += 1) {
      const earlier = Array.from({ length: Math.min(no - 1, EARLIER_MAX) }, (_, index) => question(no - 1 - index)).reverse();
      room.shell.now += 5_000;
      room.host({ t: "show", show: { ...omit(shown(no), "earlier"), ...(earlier.length === 0 ? {} : { earlier }) } });
      for (let index = 1; index <= MAX_SEATS; index += 1) room.answer(`q${String(no)}`, `answer ${String(no)}`, { conn: `p${String(index)}`, n: no });
      room.host({ t: "lock", q: `q${String(no)}`, ...(no === ROUND_QUESTIONS_MAX ? { last: true as const } : {}) });
    }
    const set = room.frozen();
    expect(set.more).toHaveLength(ROUND_QUESTIONS_MAX - 1);
    for (let seat = 1; seat <= MAX_SEATS; seat += 1) expect(Object.keys(heldIn(set, seat))).toHaveLength(ROUND_QUESTIONS_MAX);
    expect(readHostDown(JSON.parse(JSON.stringify({ t: "answers", ...set })))).toEqual({ t: "answers", ...set });
  });
});

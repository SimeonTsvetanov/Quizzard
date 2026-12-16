// The size rules of ON-02b (limits.ts): the most answers a real question asks for is the most any built-in round kind
// asks for, and one seat's largest result fits a host frame; the largest Golden pyramid (ON-07b: all four questions in one
// show) fits the host's frame, each of its answers a phone frame, and its picture the frame a phone reads — and is read
// back with that limit; the largest choice with several right options (ON-06c) fits too, every option picked.
import { createRoundKinds } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import { ANSWER_TEXT_MAX, ASKS_MAX, HOST_FRAME_MAX_BYTES, LIST_ITEMS_MAX, OPTIONS_MAX, OPTION_TEXT_MAX, PHONE_DOWN_MAX_BYTES, PHONE_FRAME_MAX_BYTES, type PhonePicture, type PhoneQuestion, QUESTION_TEXT_MAX, RIGHT_MAX_BYTES, RIGHT_TEXT_MAX, type Show, answerFault, readFrame, utf8Length, wrapFrame } from "../src/index.ts";

describe("ASKS_MAX", () => {
  it("is the most answers any built-in round kind asks for, over every place its shape has", () => {
    const asked = createRoundKinds()
      .list()
      .flatMap((kind) => Array.from({ length: kind.shape?.count ?? 0 }, (_, index) => kind.answersAt?.(index) ?? 0));
    expect(Math.max(...asked)).toBe(ASKS_MAX);
  });
});

describe("RIGHT_MAX_BYTES", () => {
  it("holds RIGHT_TEXT_MAX characters of 4 bytes, so it cuts only characters heavier than that", () => {
    expect(RIGHT_MAX_BYTES).toBeGreaterThanOrEqual(RIGHT_TEXT_MAX * 4 + 2);
  });

  it("one seat's largest result — the heaviest right answer, an answer as large as a phone frame, a long id — fits a host frame", () => {
    const own = { type: "open" as const, text: "\\".repeat(Math.floor(PHONE_FRAME_MAX_BYTES / 2)) };
    const right = "\u0001".repeat(Math.floor((RIGHT_MAX_BYTES - 2) / 6));
    const seat = Number.MAX_SAFE_INTEGER;
    const frame = wrapFrame({ t: "result", n: Number.MAX_SAFE_INTEGER, to: { [seat]: { q: "q".repeat(128 * 4), right, own, mark: "wait", points: -Number.MAX_VALUE } } });
    expect(utf8Length(frame)).toBeLessThanOrEqual(HOST_FRAME_MAX_BYTES);
  });
});

describe("the largest Golden pyramid", () => {
  const asked = (no: number): PhoneQuestion => ({ id: `${"0".repeat(35)}${String(no)}`, no: 9_999, of: 9_999, text: "😀".repeat(QUESTION_TEXT_MAX), type: "list", asks: no });
  const more = [asked(2), asked(3), asked(4)];
  const show: Show = { at: "question", q: asked(1), more, clock: { run: true, leftMs: 36_000_000 } };
  /** A team's answer to question `no` with every field full of one character, as a pad lets it be typed. */
  const full = (no: number, character: string) => ({ type: "list" as const, items: Array.from({ length: no }, () => character.repeat(ANSWER_TEXT_MAX)) });
  const pictureWith = (character: string): PhonePicture => {
    const own = (no: number) => ({ q: asked(no).id, given: full(no, character), final: true });
    return { v: 1, state: "locked", now: Number.MAX_SAFE_INTEGER, lang: "bg", name: "😀".repeat(40), hero: "h".repeat(40), n: Number.MAX_SAFE_INTEGER, show, ends: Number.MAX_SAFE_INTEGER, own: own(1), ownMore: [own(2), own(3), own(4)] };
  };

  it("is the most a screen asks: ASKS_MAX questions, the last asking ASKS_MAX answers", () => {
    expect([1 + more.length, ASKS_MAX]).toEqual([ASKS_MAX, 4]);
    expect(ASKS_MAX).toBeLessThanOrEqual(LIST_ITEMS_MAX);
  });

  it("its show, four prompts of four-byte characters, fits one host frame", () => {
    expect(utf8Length(wrapFrame({ t: "show", n: Number.MAX_SAFE_INTEGER, show }))).toBeLessThanOrEqual(HOST_FRAME_MAX_BYTES);
  });

  it("each of its answers as a pad types it is accepted: it fits a phone frame", () => {
    for (const no of [1, 2, 3, 4]) expect(answerFault(asked(no), full(no, "日"))).toBeNull();
  });

  it("its picture with every answer full fits the frame a phone reads; with Cyrillic answers, a host frame too", () => {
    expect(utf8Length(wrapFrame({ t: "picture", picture: pictureWith("日") }))).toBeLessThanOrEqual(PHONE_DOWN_MAX_BYTES);
    expect(utf8Length(wrapFrame({ t: "picture", picture: pictureWith("ж") }))).toBeLessThanOrEqual(HOST_FRAME_MAX_BYTES);
  });

  it("its picture, over a host frame with every field full of CJK text, reads back with the phone's limit and not with the host's", () => {
    const text = wrapFrame({ t: "picture", picture: pictureWith("日") });
    expect(utf8Length(text)).toBeGreaterThan(HOST_FRAME_MAX_BYTES);
    expect(readFrame(text, "phoneDown", PHONE_DOWN_MAX_BYTES)?.message).toEqual({ t: "picture", picture: pictureWith("日") });
    expect(readFrame(text, "phoneDown", HOST_FRAME_MAX_BYTES)).toBeNull();
  });
});

describe("the largest choice with several right options", () => {
  const options = Array.from({ length: OPTIONS_MAX }, (_, index) => ({ id: `${"0".repeat(127)}${String(index)}`, text: "😀".repeat(OPTION_TEXT_MAX) }));
  const question: PhoneQuestion = { id: "q".repeat(128), no: 9_999, of: 9_999, text: "😀".repeat(QUESTION_TEXT_MAX), type: "choice", options, several: true };
  const everyOption = { type: "choice" as const, picked: options.map((option) => option.id) };

  it("its show fits a host frame, every option picked is accepted, and its picture with that answer fits a host frame", () => {
    expect(utf8Length(wrapFrame({ t: "show", n: Number.MAX_SAFE_INTEGER, show: { at: "question", q: question, clock: { run: true, leftMs: 36_000_000 } } }))).toBeLessThanOrEqual(HOST_FRAME_MAX_BYTES);
    expect(answerFault(question, everyOption)).toBeNull();
    const picture: PhonePicture = { v: 1, state: "locked", now: Number.MAX_SAFE_INTEGER, lang: "bg", name: "😀".repeat(40), hero: "h".repeat(40), n: Number.MAX_SAFE_INTEGER, show: { at: "question", q: question, clock: null }, ends: null, own: { q: question.id, given: everyOption, final: true } };
    expect(utf8Length(wrapFrame({ t: "picture", picture }))).toBeLessThanOrEqual(HOST_FRAME_MAX_BYTES);
  });
});

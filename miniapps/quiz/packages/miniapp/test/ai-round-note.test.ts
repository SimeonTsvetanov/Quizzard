// The note after "Add a round with AI" (screens/ai/round-note.ts; DECISIONS 2026-12-13, code review 2026-12-13): the
// round and its "+N tiebreak questions", then only what is true — nothing about the tiebreak when it was full, the
// "Write tiebreak questions with AI" hint only when that button is on the quiz, and how many questions came.
import { beforeAll, describe, expect, it } from "vitest";
import { createTranslator, loadLanguage } from "../src/i18n/translate.ts";
import { type RoundNoteFacts, roundNote } from "../src/screens/ai/round-note.ts";

const en = createTranslator("en");

/** A run that brought what it asked for: 3 tiebreak questions, nothing left out. */
const FULL_RUN: RoundNoteFacts = { name: "Rivers", tiebreak: { asked: 3, came: 3, added: 3, missing: 0 }, leftOut: 0 };

describe("the note after Add a round with AI", () => {
  beforeAll(async () => {
    await loadLanguage("bg");
    await loadLanguage("de");
  });

  it("names the round and the tiebreak questions it added", () => {
    expect(roundNote(en, FULL_RUN)).toBe("“Rivers” added · +3 tiebreak questions.");
    expect(roundNote(createTranslator("bg"), FULL_RUN)).toBe("„Rivers“ е добавен · +3 въпроса за дузпи.");
    expect(roundNote(createTranslator("de"), FULL_RUN)).toBe("„Rivers“ hinzugefügt · +3 Stichfragen.");
  });

  it("a full tiebreak (none asked): nothing about tiebreak questions, never “+0”", () => {
    expect(roundNote(en, { ...FULL_RUN, tiebreak: { asked: 0, came: 0, added: 0, missing: 0 } })).toBe("“Rivers” added.");
  });

  it("room for fewer than 3, fewer came, or more came than fitted", () => {
    expect(roundNote(en, { ...FULL_RUN, tiebreak: { asked: 1, came: 1, added: 1, missing: 0 } })).toBe("“Rivers” added · +1 tiebreak question: no more fit (50 at most).");
    expect(roundNote(en, { ...FULL_RUN, tiebreak: { asked: 3, came: 2, added: 2, missing: 0 } })).toBe("“Rivers” added · +2 of 3 tiebreak questions (the answer had fewer).");
  });

  it("none came: the hint names the quiz's button only while the quiz shows it", () => {
    const none = { asked: 3, came: 0, added: 0 };
    expect(roundNote(en, { ...FULL_RUN, tiebreak: { ...none, missing: 2 } })).toBe("“Rivers” added. No tiebreak questions came: “Write tiebreak questions with AI” writes them.");
    expect(roundNote(en, { ...FULL_RUN, tiebreak: { ...none, missing: 0 } })).toBe("“Rivers” added. No tiebreak questions came: you can add them in “Tiebreak questions”.");
    expect(roundNote(createTranslator("bg"), { ...FULL_RUN, tiebreak: { ...none, missing: 0 } })).toBe("„Rivers“ е добавен. Не дойдоха въпроси за дузпи: можете да ги добавите във „Въпроси за дузпи“.");
    expect(roundNote(createTranslator("de"), { ...FULL_RUN, tiebreak: { ...none, missing: 0 } })).toBe("„Rivers“ hinzugefügt. Es kamen keine Stichfragen: Du kannst sie unter „Stichfragen“ hinzufügen.");
  });

  it("a standard round: how many of the questions asked for it keeps", () => {
    expect(roundNote(en, { ...FULL_RUN, questions: { asked: 6, found: 8, kept: 6 } })).toBe("“Rivers” added · +3 tiebreak questions. Kept 6 of 8 questions.");
    expect(roundNote(en, { ...FULL_RUN, questions: { asked: 6, found: 4, kept: 4 } })).toBe("“Rivers” added · +3 tiebreak questions. 4 of 6 questions came.");
    expect(roundNote(en, { ...FULL_RUN, questions: { asked: 6, found: 6, kept: 6 } })).toBe("“Rivers” added · +3 tiebreak questions.");
  });

  it("several rounds came: only this one was added", () => {
    expect(roundNote(en, { ...FULL_RUN, leftOut: 1 })).toBe("“Rivers” added · +3 tiebreak questions. The answer had 2 rounds: only this one was added.");
  });
});

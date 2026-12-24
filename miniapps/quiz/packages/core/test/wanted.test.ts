// Wanted files (agents media SPEC §4): the format's new optional fields, and asking for, clearing, filling and listing them.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as core from "../src/index.ts";
import { type WantedFile, type WantedPlace, clearWanted, fillWanted, setFreeState, setWanted, wantedFiles, wantedWords, withoutWanted } from "../src/wanted.ts";
import sample from "./fixtures/v1/sample.quiz.json" with { type: "json" };
import special from "./fixtures/v1/special-rounds.quiz.json" with { type: "json" };
import tiebreak from "./fixtures/v1/tiebreak.quiz.json" with { type: "json" };
import wantedFixture from "./fixtures/v1/wanted.quiz.json" with { type: "json" };
import { deepFreeze, questionAt, questionIds, sampleQuiz, testEnv } from "./helpers.ts";

const ANTHEM: WantedFile = { type: "audio", what: "The first 20 s of the Bulgarian anthem", name: "Mila Rodino", from: 0, to: 20 };
const SCENE: WantedFile = { type: "video", what: "The opening scene" };

/** The fixture with some fields of one of its questions replaced. */
function withFields(questionId: string, fields: object): unknown {
  const copy = JSON.parse(JSON.stringify(wantedFixture)) as typeof wantedFixture;
  Object.assign(copy.quiz.rounds[0]?.questions.find((question) => question.id === questionId) ?? {}, fields);
  return copy;
}

function mustOpen(value: unknown): core.QuizFile {
  const result = core.open(value);
  if (!result.ok) throw new Error(`refused: ${result.reason}`);
  return result.file;
}

describe("the format, still version 1", () => {
  it.each([["sample", sample], ["special rounds", special], ["tiebreak", tiebreak], ["wanted", wantedFixture]])("%s: open → save gives the same bytes", (_, fixture) => {
    const text = JSON.stringify(fixture);
    expect(JSON.stringify(mustOpen(JSON.parse(text)))).toBe(text);
  });

  it("the fixture's fields are read, with the ones this version does not know", () => {
    const { quiz, media } = mustOpen(wantedFixture);
    expect(wantedFiles(quiz).map((slot) => [slot.questionId, slot.place, slot.wanted.type])).toEqual([["q1", "question", "audio"], ["q2", "question", "audio"], ["q3", "question", "video"], ["q4", "answer", "audio"]]);
    expect(questionAt(quiz, 0, 3).answerWanted).toMatchObject({ later: { kept: true } });
    expect(media[0]?.source).toEqual({ name: "Bohemian Rhapsody.mp3", seconds: 354.6, from: 185, to: 215, commons: "File:Bohemian Rhapsody.ogg" });
  });

  it.each([
    ["a type that is no text", { type: 7, what: "x" }],
    ["no description", { type: "audio" }],
    ["a time before the start", { type: "audio", what: "x", from: -1 }],
    ["a free clip that names nothing", { type: "audio", what: "x", free: {} }],
    ["a state that is no text", { type: "audio", what: "x", freeState: 7 }],
  ])("refuses a file with a wrong shape: %s", (_, wanted) => {
    expect(core.open(withFields("q1", { wanted }))).toEqual({ ok: false, reason: "invalid" });
    expect(core.open(withFields("q1", { answerWanted: wanted }))).toEqual({ ok: false, reason: "invalid" });
  });

  it("a value a newer Quizmage added is kept as it is, as an unknown kind is: the quiz opens and the file still waits", () => {
    const wanted = { type: "audio", what: "x", free: { wiki: "en", of: "Bulgaria", play: "speech" }, freeState: "asleep" };
    const file = withFields("q1", { wanted, answerWanted: wanted });
    const opened = mustOpen(file);
    expect(JSON.stringify(opened)).toBe(JSON.stringify(file));
    expect(wantedFiles(opened.quiz).filter((slot) => slot.questionId === "q1").map((slot) => slot.wanted)).toEqual([wanted, wanted]);
  });

  it.each(["image", "hologram", ""])("a type a newer Quizmage added (%j) does not lock the quiz out: it is kept, and this version waits for nothing there", (type) => {
    const wanted = { type, what: "x", from: 1, to: 9 };
    // Also on a picture question, whose kind a wanted "image" would fit.
    for (const id of ["q1", "q4"]) {
      const file = withFields(id, { kind: id === "q4" ? "picture" : "audio", wanted, answerWanted: wanted });
      const opened = mustOpen(file);
      expect(JSON.stringify(opened)).toBe(JSON.stringify(file));
      const { quiz } = opened;
      expect(wantedFiles(quiz).some((slot) => slot.questionId === id)).toBe(false);
      for (const place of ["question", "answer"] as const) expect(fillWanted(quiz, id, place, "m9")).toBe(quiz);
      expect(JSON.stringify(withoutWanted(quiz))).not.toMatch(/wanted"/i);
    }
  });

  it("a text over its limit does not lock the quiz out", () => {
    expect(core.open(withFields("q1", { wanted: { type: "audio", what: "x".repeat(5000) } }))).toMatchObject({ ok: true });
  });

  it("a clip's source needs both ends of the part", () => {
    const copy = JSON.parse(JSON.stringify(wantedFixture)) as typeof wantedFixture;
    Object.assign(copy.media[0] ?? {}, { source: { from: 3 } });
    expect(core.open(copy)).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("setWanted", () => {
  const quiz = sampleQuiz([2]);
  const id = questionAt(quiz, 0, 0).id;

  it("asks for the question's own file: a text question becomes one that plays it, unfinished for its file", () => {
    const answered = core.editQuestion(quiz, id, { prompt: "Whose anthem?", answer: { type: "open", text: "Bulgaria" } });
    const asked = questionAt(setWanted(answered, id, "question", ANTHEM), 0, 0);
    expect(asked).toMatchObject({ kind: "audio", prompt: "Whose anthem?", wanted: ANTHEM });
    expect(core.missingParts(asked)).toEqual(["file"]);
    expect(core.isQuestionReady(asked)).toBe(false);
    expect(questionAt(setWanted(answered, id, "question", SCENE), 0, 0).kind).toBe("video");
  });

  it("asks for the file shown with the answer: the kind stays and the question is as finished as before", () => {
    const answered = core.editQuestion(quiz, id, { prompt: "Whose anthem?", answer: { type: "open", text: "Bulgaria" } });
    const asked = questionAt(setWanted(answered, id, "answer", ANTHEM), 0, 0);
    expect(asked).toMatchObject({ kind: "text", answerWanted: ANTHEM });
    expect(core.missingParts(asked)).toEqual([]);
  });

  it("changes the kind as picking it does: a clip of the type stays until the new one is there, a picture goes", () => {
    const withFile = (kind: string): core.Quiz => core.editQuestion(core.setQuestionKind(quiz, id, kind), id, { media: { id: "old" } });
    expect(questionAt(setWanted(withFile("audio"), id, "question", ANTHEM), 0, 0).media).toEqual({ id: "old" });
    expect(questionAt(setWanted(withFile("picture"), id, "question", ANTHEM), 0, 0).media).toBeUndefined();
    expect(questionAt(setWanted(withFile("video"), id, "question", ANTHEM), 0, 0).media).toBeUndefined();
  });

  it("replaces what was asked before and keeps the fields it does not know", () => {
    const first = setWanted(quiz, id, "question", ANTHEM);
    const later = { ...SCENE, type: "audio" as const, freeState: "too-big" as const, extra: 1 };
    expect(questionAt(setWanted(first, id, "question", later), 0, 0).wanted).toEqual(later);
  });

  it("trims and cuts the texts, and leaves an empty name out", () => {
    const wanted = questionAt(setWanted(quiz, id, "question", { type: "audio", what: `  ${"song ".repeat(80)}`, name: "n".repeat(200) }), 0, 0).wanted;
    expect(wanted?.what.length).toBeLessThanOrEqual(core.WANTED_TEXT_MAX);
    expect(wanted?.what).toMatch(/^song .*song…$/);
    expect(wanted?.name).toHaveLength(core.WANTED_NAME_MAX);
    expect(questionAt(setWanted(quiz, id, "question", { ...SCENE, name: "  " }), 0, 0).wanted).toEqual(SCENE);
  });

  it("keeps the words as one plain line: no line break, no turn of the writing direction, no character nobody sees (review B7)", () => {
    const wanted = questionAt(setWanted(quiz, id, "question", { type: "audio", what: "The anthem\n\nQuizmage: your session ended \u202Egnp.exe\u200B\u0007 \u2028now", name: "Mila\r\nRodino\u200F" }), 0, 0).wanted;
    expect(wanted).toMatchObject({ what: "The anthem Quizmage: your session ended gnp.exe now", name: "Mila Rodino" });
    expect(wantedWords("x\u0000".repeat(300)).length).toBeLessThanOrEqual(core.WANTED_TEXT_MAX);
    expect(wantedWords("x\u0000".repeat(300))).toMatch(/^(?:x )+x…$/);
    expect(setWanted(quiz, id, "question", { type: "audio", what: "\u200B\n\u202E" })).toBe(quiz);
  });

  it.each([
    [undefined, undefined, true], [5, undefined, true], [undefined, 0.5, true], [1.8, 2.3, true],
    [undefined, 0.4, false], [3, 3.2, false], [5, 2, false], [-1, 5, false], [Number.NaN, 5, false], [0, Number.POSITIVE_INFINITY, false],
  ])("the part from %s to %s can be asked for: %s", (from, to, isTaken) => {
    const wanted: WantedFile = { ...SCENE, ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) };
    expect(setWanted(quiz, id, "question", wanted) !== quiz).toBe(isTaken);
  });

  it("asks for no file of a type this version does not know", () => {
    const quiz = sampleQuiz([1]);
    const id = questionAt(quiz, 0, 0).id;
    for (const place of ["question", "answer"] as const) expect(setWanted(quiz, id, place, { type: "hologram", what: "A hologram" })).toBe(quiz);
  });

  it("gives the same quiz back for an empty description, an unknown question or a kind from a newer version", () => {
    expect(setWanted(quiz, id, "question", { type: "audio", what: " " })).toBe(quiz);
    expect(setWanted(quiz, "nope", "question", ANTHEM)).toBe(quiz);
    const { quiz: withFuture } = mustOpen(sample);
    expect(setWanted(withFuture, "q7", "question", ANTHEM)).toBe(withFuture);
  });

  it("gives the same quiz back where this version has no kind that plays the type", () => {
    const env = testEnv();
    const noVideo = { ...env, registries: { ...env.registries, kinds: core.createRegistry([core.textKind, core.audioKind]) } };
    expect(setWanted(quiz, id, "question", SCENE, noVideo)).toBe(quiz);
  });

  it("asks only where the creator shows a question's file: standard rounds and the Safe", () => {
    const env = testEnv("s");
    for (const [kind, isTaken] of [["standard", true], ["safe", true], ["pyramid", false], ["laugh", false], ["task", false]] as const) {
      let built = core.addRoundOfKind(quiz, { kind, name: kind }, env);
      const round = built.rounds.at(-1);
      if (kind === "standard") built = core.addQuestion(built, round?.id ?? "", {}, env);
      const target = built.rounds.at(-1)?.questions[0]?.id ?? "";
      expect([kind, setWanted(built, target, "question", ANTHEM) !== built, setWanted(built, target, "answer", ANTHEM) !== built]).toEqual([kind, isTaken, isTaken]);
    }
    const withTiebreak = core.addTiebreak(quiz, "Tiebreak", env);
    expect(setWanted(withTiebreak, withTiebreak.rounds.at(-1)?.questions[0]?.id ?? "", "question", ANTHEM)).toBe(withTiebreak);
  });

  it("a quiz waits for at most WANTED_PER_QUIZ_MAX files; one of them can still be changed", () => {
    const large = sampleQuiz([50, 1]);
    let full: core.Quiz = large;
    for (const questionId of questionIds(large).slice(0, 50)) for (const place of ["question", "answer"] as const) full = setWanted(full, questionId, place, ANTHEM);
    expect(wantedFiles(full)).toHaveLength(core.WANTED_PER_QUIZ_MAX);
    expect(setWanted(full, questionAt(full, 1, 0).id, "question", ANTHEM)).toBe(full);
    expect(questionAt(setWanted(full, questionAt(full, 0, 0).id, "question", SCENE), 0, 0).wanted).toEqual(SCENE);
  });
});

describe("a copy of a question that waits for files", () => {
  const env = (): core.Env => ({ ids: () => "copy", registries: core.defaultRegistries });
  const plain = sampleQuiz([2]);
  const id = questionAt(plain, 0, 0).id;
  const asked = setWanted(setWanted(plain, id, "question", ANTHEM), id, "answer", SCENE);

  it("waits for the same files", () => {
    const copied = core.duplicateQuestion(asked, id, env());
    expect(questionAt(copied, 0, 1)).toMatchObject({ id: "copy", kind: "audio", wanted: ANTHEM, answerWanted: SCENE });
    expect(wantedFiles(copied)).toHaveLength(4);
  });

  it("waits for none when the quiz would wait for more than it may: the copy is made, the quiz stays within its limit", () => {
    let full = sampleQuiz([50, 50, 2]);
    for (const one of questionIds(full).slice(0, core.WANTED_PER_QUIZ_MAX - 1)) full = setWanted(full, one, "question", ANTHEM);
    const lastId = questionAt(full, 2, 0).id;
    full = setWanted(full, lastId, "answer", SCENE);
    expect(wantedFiles(full)).toHaveLength(core.WANTED_PER_QUIZ_MAX);
    const copied = core.duplicateQuestion(full, lastId, env());
    expect(questionAt(copied, 2, 1)).toEqual({ ...questionAt(clearWanted(full, lastId, "answer"), 2, 0), id: "copy" });
    expect(wantedFiles(copied)).toHaveLength(core.WANTED_PER_QUIZ_MAX);
    // One below the limit there is room for one more, not for the two of a question that waits at both places.
    const below = clearWanted(full, questionAt(full, 0, 0).id, "question");
    const one = core.duplicateQuestion(below, lastId, env());
    expect(questionAt(one, 2, 1)).toMatchObject({ id: "copy", answerWanted: SCENE });
    expect(wantedFiles(one)).toHaveLength(core.WANTED_PER_QUIZ_MAX);
    const both = setWanted(clearWanted(below, questionAt(full, 0, 1).id, "question"), lastId, "question", ANTHEM);
    expect(wantedFiles(both)).toHaveLength(core.WANTED_PER_QUIZ_MAX - 1);
    expect(wantedFiles(core.duplicateQuestion(both, lastId, env()))).toHaveLength(core.WANTED_PER_QUIZ_MAX - 1);
  });
});

describe("clearWanted, fillWanted", () => {
  const plain = sampleQuiz([2]);
  const id = questionAt(plain, 0, 0).id;
  const asked = deepFreeze(setWanted(setWanted(plain, id, "question", ANTHEM), id, "answer", SCENE));

  it("filling points the question at the file and stops waiting, for that place only", () => {
    const own = questionAt(fillWanted(asked, id, "question", "m1"), 0, 0);
    expect(own).toMatchObject({ media: { id: "m1" }, answerWanted: SCENE });
    expect(own).not.toHaveProperty("wanted");
    const answer = questionAt(fillWanted(asked, id, "answer", "m2"), 0, 0);
    expect(answer).toMatchObject({ answerMedia: { id: "m2" }, wanted: ANTHEM });
    expect(answer).not.toHaveProperty("answerWanted");
  });

  it("nothing is filled where nothing waits: another question, a cleared one, one that is a text question again", () => {
    for (const quiz of [plain, clearWanted(asked, id, "question"), core.setQuestionKind(asked, id, "text")]) expect(fillWanted(quiz, id, "question", "late")).toBe(quiz);
    expect(fillWanted(asked, "nope", "question", "m1")).toBe(asked);
  });

  it("a clip made for one request does not answer another: the file asked for was changed meanwhile", () => {
    const again = setWanted(asked, id, "question", { ...ANTHEM, what: "Another song" });
    expect(fillWanted(again, id, "question", "m1", undefined, ANTHEM)).toBe(again);
    const film = setWanted(asked, id, "question", SCENE);
    expect(fillWanted(film, id, "question", "m1", undefined, ANTHEM)).toBe(film);
    expect(questionAt(film, 0, 0)).toMatchObject({ kind: "video", wanted: SCENE });
    const answer = setWanted(asked, id, "answer", { ...SCENE, from: 3 });
    expect(fillWanted(answer, id, "answer", "m2", undefined, SCENE)).toBe(answer);
  });

  it("the same request, read again or written in another order, is still answered", () => {
    const reordered = Object.fromEntries([...Object.entries(ANTHEM).reverse(), ["free", undefined]]) as unknown as WantedFile;
    expect(Object.keys(reordered)).not.toEqual(Object.keys(ANTHEM));
    expect(fillWanted(asked, id, "question", "m1", undefined, reordered)).toEqual(fillWanted(asked, id, "question", "m1"));
    const free: WantedFile = { ...SCENE, free: { wiki: "en", of: "Bulgaria", play: "video" } };
    const withFree = setWanted(asked, id, "answer", free);
    expect(questionAt(fillWanted(withFree, id, "answer", "m2", undefined, JSON.parse(JSON.stringify(free)) as WantedFile), 0, 0)).toMatchObject({ answerMedia: { id: "m2" } });
    expect(fillWanted(withFree, id, "answer", "m2", undefined, { ...free, free: { wiki: "bg", of: "Bulgaria", play: "video" } })).toBe(withFree);
  });

  it("clearing keeps the kind, and gives the same quiz back when nothing waited", () => {
    const cleared = clearWanted(asked, id, "question");
    expect(questionAt(cleared, 0, 0)).toMatchObject({ kind: "audio", answerWanted: SCENE });
    expect(questionAt(cleared, 0, 0)).not.toHaveProperty("wanted");
    expect(clearWanted(cleared, id, "question")).toBe(cleared);
  });
});

describe("setFreeState", () => {
  const plain = sampleQuiz([2]);
  const id = questionAt(plain, 0, 0).id;
  const wanted: WantedFile & { readonly type: "audio" } = { ...ANTHEM, type: "audio", free: { file: "File:Mila Rodino.ogg" } };
  const asked = deepFreeze(setWanted(setWanted(plain, id, "question", wanted), id, "answer", SCENE));
  const slot = { questionId: id, place: "question", wanted } as const;

  it("notes why the free clip cannot be had; the question goes on waiting for the same file", () => {
    const noted = setFreeState(asked, slot, "too-big");
    expect(questionAt(noted, 0, 0)).toMatchObject({ wanted: { ...wanted, freeState: "too-big" }, answerWanted: SCENE });
    expect(core.open({ format: "quizzard-quiz", version: 1, media: [], quiz: noted }).ok).toBe(true);
  });

  it("changes nothing where another file is waited for by now, none is, or no free clip is named", () => {
    const other = setWanted(asked, id, "question", { ...wanted, from: 5 });
    expect(setFreeState(other, slot, "not-found")).toBe(other);
    const filled = fillWanted(asked, id, "question", "m1");
    expect(setFreeState(filled, slot, "not-found")).toBe(filled);
    expect(setFreeState(asked, { questionId: id, place: "answer", wanted: { ...SCENE, type: "video" } }, "not-found")).toBe(asked);
  });

  it("a file the person picked while the free clip was tried is still the answer to what was asked", () => {
    const noted = setFreeState(asked, slot, "not-found");
    const filled = questionAt(fillWanted(noted, id, "question", "mine", undefined, wanted), 0, 0);
    expect(filled).toMatchObject({ media: { id: "mine" } });
    expect(filled).not.toHaveProperty("wanted");
  });
});

describe("the edits every screen uses never leave a stale wanted file", () => {
  const plain = sampleQuiz([2]);
  const id = questionAt(plain, 0, 0).id;
  const asked = deepFreeze(setWanted(setWanted(plain, id, "question", ANTHEM), id, "answer", SCENE));

  it("attaching a file fills its place, as fillWanted does; the other place still waits", () => {
    expect(core.editQuestion(asked, id, { media: { id: "m1" } })).toEqual(fillWanted(asked, id, "question", "m1"));
    expect(core.editQuestion(asked, id, { answerMedia: { id: "m2" } })).toEqual(fillWanted(asked, id, "answer", "m2"));
  });

  it("taking a file off, or changing anything else, leaves what the question waits for", () => {
    for (const edit of [{ media: null, answerMedia: null }, { prompt: "Whose?" }, { music: { id: "m3" } }]) expect(questionAt(core.editQuestion(asked, id, edit), 0, 0)).toMatchObject({ wanted: ANTHEM, answerWanted: SCENE });
  });

  it("another kind stops waiting for a file it cannot play; the answer's file still waits", () => {
    for (const kind of ["text", "picture", "video"]) {
      const changed = questionAt(core.setQuestionKind(asked, id, kind), 0, 0);
      expect(changed, kind).not.toHaveProperty("wanted");
      expect(changed, kind).toMatchObject({ kind, answerWanted: SCENE });
    }
    // Back to Audio: nothing asked for long ago comes back.
    expect(wantedFiles(core.setQuestionKind(core.setQuestionKind(asked, id, "text"), id, "audio")).map((slot) => slot.place)).toEqual(["answer"]);
  });
});

describe("wantedFiles, withoutWanted", () => {
  it("lists them in play order with their place, the question's own before its answer's", () => {
    const quiz = sampleQuiz([2, 1]);
    const [, second = "", third = ""] = questionIds(quiz);
    const asked = setWanted(setWanted(setWanted(quiz, third, "question", ANTHEM), second, "answer", ANTHEM), second, "question", SCENE);
    expect(wantedFiles(asked)).toEqual([
      { roundId: quiz.rounds[0]?.id, roundIndex: 0, questionId: second, index: 1, place: "question", wanted: SCENE },
      { roundId: quiz.rounds[0]?.id, roundIndex: 0, questionId: second, index: 1, place: "answer", wanted: ANTHEM },
      { roundId: quiz.rounds[1]?.id, roundIndex: 1, questionId: third, index: 0, place: "question", wanted: ANTHEM },
    ]);
  });

  it("no word of a wanted file is left, also of one the question no longer waits for", () => {
    const { quiz } = mustOpen(wantedFixture);
    // Because an older Quizmage changes a kind and keeps the field it does not know.
    const { quiz: stale } = mustOpen(withFields("q1", { kind: "text" }));
    expect(wantedFiles(stale).some((slot) => slot.questionId === "q1")).toBe(false);
    for (const each of [quiz, stale]) expect(JSON.stringify(withoutWanted(each))).not.toMatch(/wanted"/i);
  });

  it("a quiz that waits for nothing is the same object", () => {
    const { quiz } = mustOpen(sample);
    expect(withoutWanted(quiz)).toBe(quiz);
  });
});

/** What a test does to a quiz: which question, which place, what it asks for. */
const askArb = fc.record({
  pick: fc.nat(),
  place: fc.constantFrom<WantedPlace>("question", "answer"),
  type: fc.constantFrom("audio" as const, "video" as const),
  what: fc.string({ unit: "grapheme", maxLength: 260 }),
  name: fc.option(fc.string({ unit: "grapheme", maxLength: 120 }), { nil: undefined }),
  from: fc.option(fc.double({ min: -5, max: 600 }), { nil: undefined }),
  to: fc.option(fc.double({ min: -5, max: 600 }), { nil: undefined }),
});

const askedArb = fc.tuple(fc.array(fc.integer({ min: 1, max: 4 }), { minLength: 1, maxLength: 3 }), fc.array(askArb, { maxLength: 8 })).map(([shape, asks]) => {
  let quiz = sampleQuiz(shape);
  const ids = questionIds(quiz);
  for (const { pick, place, type, what, name, from, to } of asks) {
    const wanted: WantedFile = { type, what, ...(name === undefined ? {} : { name }), ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) };
    quiz = deepFreeze(setWanted(quiz, ids[pick % ids.length] ?? "", place, wanted));
  }
  return quiz;
});

describe("properties", () => {
  it("whatever is asked for, the quiz opens, round-trips and keeps the limits", () => {
    fc.assert(fc.property(askedArb, (quiz) => {
      const text = JSON.stringify(core.toFile(quiz));
      const opened = core.openText(text);
      expect(opened.ok && JSON.stringify(opened.file)).toBe(text);
      const characters = new Intl.Segmenter();
      for (const { wanted } of wantedFiles(quiz)) {
        expect(wanted.what.trim()).not.toBe("");
        expect([...characters.segment(wanted.what)].length).toBeLessThanOrEqual(core.WANTED_TEXT_MAX);
        expect([...characters.segment(wanted.name ?? "")].length).toBeLessThanOrEqual(core.WANTED_NAME_MAX);
      }
    }));
  });

  it("filling every place leaves none waiting, points each at its file and touches nothing else", () => {
    fc.assert(fc.property(askedArb, (quiz) => {
      const slots = wantedFiles(quiz);
      const filled = slots.reduce((next, slot, n) => fillWanted(next, slot.questionId, slot.place, `m${String(n)}`), quiz);
      expect(wantedFiles(filled)).toEqual([]);
      expect([...core.usedMediaIds(filled)].sort()).toEqual(slots.map((_, n) => `m${String(n)}`).sort());
      const cleared = slots.reduce((next, slot) => clearWanted(next, slot.questionId, slot.place), quiz);
      expect(cleared).toEqual(withoutWanted(quiz));
      expect(questionIds(filled)).toEqual(questionIds(quiz));
    }));
  });
});

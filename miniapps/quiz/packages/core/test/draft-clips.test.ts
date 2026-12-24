// Audio and video in a draft (src/draft/clips.ts; agents media SPEC §4): each way to name one becomes a wanted file of
// its question, everything else is refused in a sentence — and nothing but the name of a Wikimedia file or article is
// ever read as something to fetch (media PLAN fence 5).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as core from "../src/index.ts";
import { type DraftIssue, type DraftOptions, FREE_PLAYS, type PendingClip, fromDraft, issueText, questionsFromDraft, roundFromDraft } from "../src/draft/index.ts";
import { QUIZ_LANGUAGES } from "../src/languages.ts";
import { wantedFiles } from "../src/wanted.ts";
import { testEnv } from "./helpers.ts";

const OPTIONS: DraftOptions = { now: "2026-12-24T10:00:00.000Z", language: "en", quizName: "New quiz", roundName: (number) => `Round ${String(number)}` };
const make = (draft: unknown): ReturnType<typeof fromDraft> => fromDraft(draft, OPTIONS, testEnv());
/** A quiz of one standard round with one question that has these fields too. */
const asking = (fields: object): ReturnType<typeof fromDraft> => make({ name: "Q", rounds: [{ name: "R", questions: [{ q: "Whose anthem?", a: "Bulgaria", ...fields }] }] });
const first = (result: { readonly quiz?: core.Quiz }): core.Question | undefined => result.quiz?.rounds[0]?.questions[0];
const said = (issues: readonly DraftIssue[]): readonly string[] => issues.map((issue) => `${issue.level}:${issue.path}:${issue.code}`);
const WHERE = "rounds[0].questions[0]";

describe("what a draft may say of a clip", () => {
  it.each<[string, object, core.WantedFile]>([
    ["a text is what the person adds", { audio: "  The anthem of Bulgaria " }, { type: "audio", what: "The anthem of Bulgaria" }],
    ["a video", { video: "The opening scene" }, { type: "video", what: "The opening scene" }],
    ["every field", { audio: { want: "The first 20 s", name: "Mila Rodino", from: 0, to: 20, free: "File:mila_rodino.ogg" } }, { type: "audio", what: "The first 20 s", name: "Mila Rodino", from: 0, to: 20, free: { file: "File:Mila rodino.ogg" } }],
    ["a clip of an article", { audio: { want: "The anthem", free: { of: "Bulgaria", play: "anthem" } } }, { type: "audio", what: "The anthem", free: { wiki: "en", of: "Bulgaria", play: "anthem" } }],
    ["an article of another Wikipedia", { audio: { want: "Химнът", free: { of: "България", wiki: "bg", play: "Anthem" } } }, { type: "audio", what: "Химнът", free: { wiki: "bg", of: "България", play: "anthem" } }],
    ["an article alone names its sound", { audio: { want: "A nightingale", free: { of: "Common nightingale" } } }, { type: "audio", what: "A nightingale", free: { wiki: "en", of: "Common nightingale", play: "audio" } }],
    ["an article alone names its video", { video: { want: "The launch", free: { of: "Apollo 11" } } }, { type: "video", what: "The launch", free: { wiki: "en", of: "Apollo 11", play: "video" } }],
    ["a file as an object", { video: { want: "The launch", free: { file: "Apollo 11 launch.webm" } } }, { type: "video", what: "The launch", free: { file: "File:Apollo 11 launch.webm" } }],
    ["seconds as decimals or in quotes", { audio: { want: "The chorus", from: "12.5", to: 40.25 } }, { type: "audio", what: "The chorus", from: 12.5, to: 40.25 }],
    ["a missing end", { audio: { want: "The chorus", from: 45, to: null, name: "", free: null } }, { type: "audio", what: "The chorus", from: 45 }],
  ])("%s", (_, fields, wanted) => {
    const result = asking(fields);
    expect(result.issues).toEqual([]);
    expect(first(result)).toMatchObject({ kind: wanted.type, prompt: "Whose anthem?", answer: { type: "open", text: "Bulgaria" }, wanted });
    expect(first(result)).not.toHaveProperty("media");
    expect(result.pictures).toEqual([]);
    expect(result.clips).toEqual([{ questionId: first(result)?.id, wanted, path: `${WHERE}.${wanted.type}`, place: { round: 1, question: 1 } }]);
  });

  it("every named play belongs to its type, and the quiz made of it opens", () => {
    for (const type of ["audio", "video"] as const) {
      for (const play of FREE_PLAYS[type]) {
        const result = asking({ [type]: { want: "It", free: { of: "Bulgaria", play } } });
        expect(first(result)?.wanted?.free, play).toEqual({ wiki: "en", of: "Bulgaria", play });
        expect(result.quiz && core.open(JSON.parse(JSON.stringify(core.toFile(result.quiz))))).toMatchObject({ ok: true });
      }
    }
  });

  it("nothing at all is no clip: null and an empty text leave a text question", () => {
    for (const fields of [{ audio: null }, { audio: "" }, { video: "  " }, { audio: null, video: "" }]) {
      const result = asking(fields);
      expect([result.issues, result.clips]).toEqual([[], []]);
      expect(first(result)?.kind).toBe("text");
    }
  });

  it("a long description or name is shortened, and said", () => {
    const result = asking({ audio: { want: "song ".repeat(80), name: "name ".repeat(40) } });
    expect(said(result.issues)).toEqual([`fixed:${WHERE}.audio.want:text-too-long`, `fixed:${WHERE}.audio.name:text-too-long`]);
    expect(first(result)?.wanted?.what.length).toBeLessThanOrEqual(core.WANTED_TEXT_MAX);
    expect(first(result)?.wanted?.name?.length).toBeLessThanOrEqual(core.WANTED_NAME_MAX);
  });

  it("a picture may stand with the answer of a clip's question", () => {
    const result = asking({ audio: "The anthem", answerPicture: { flag: "bg" } });
    expect(first(result)).toMatchObject({ kind: "audio", answerMedia: { id: result.pictures[0]?.id } });
    expect([result.pictures.length, result.clips.length]).toEqual([1, 1]);
  });

  it("a Safe's question may play one", () => {
    const questions = Array.from({ length: 5 }, (_, digit) => ({ q: `Digit ${String(digit)}?`, digit, ...(digit === 2 ? { audio: "Two bells" } : {}) }));
    const result = make({ name: "Q", rounds: [{ type: "safe", name: "S", questions }] });
    expect(said(result.issues)).toEqual([]);
    expect(result.quiz && wantedFiles(result.quiz).map((slot) => [slot.index, slot.wanted.what])).toEqual([[2, "Two bells"]]);
  });
});

describe("what stops a clip, each in a sentence the assistant can act on", () => {
  it.each<[string, object, string, string]>([
    ["with a picture", { audio: "The anthem", picture: "Bulgaria" }, `${WHERE}:clip-and-picture`, "plays or shows one file of its own"],
    ["both sound and video", { audio: "The anthem", video: "The film" }, `${WHERE}:clip-and-picture`, "plays or shows one file of its own"],
    ["a part of 0.2 s", { audio: { want: "A note", from: 3, to: 3.2 } }, `${WHERE}.audio:cut-range`, "at least 0.5 s"],
    ["a part that ends before it starts", { audio: { want: "A note", from: 9, to: 3 } }, `${WHERE}.audio:cut-range`, "at least 0.5 s"],
    ["a part before the file's start", { audio: { want: "A note", from: -4 } }, `${WHERE}.audio:cut-range`, "at least 0.5 s"],
    ["a time that is no number", { audio: { want: "A note", from: "1:05" } }, `${WHERE}.audio.from:wrong-type`, "a number of seconds"],
    ["no description", { audio: { name: "Mila Rodino", from: 3 } }, `${WHERE}.audio.want:want-empty`, "Say in \"want\""],
    ["no description beside a free clip", { video: { want: " ", free: "File:X.webm" } }, `${WHERE}.video.want:want-empty`, "Say in \"want\""],
    ["neither a text nor an object", { audio: true }, `${WHERE}.audio:wrong-type`, "\"want\""],
    ["a list", { audio: ["The anthem"] }, `${WHERE}.audio:wrong-type`, "\"want\""],
  ])("%s", (_, fields, issue, sentence) => {
    const result = asking(fields);
    expect(said(result.issues)).toEqual([`error:${issue}`]);
    expect(result.issues.map((one) => issueText(one)).join()).toContain(sentence);
    expect([result.quiz, result.clips]).toEqual([undefined, []]);
  });

  it.each([
    "https://youtube.com/watch?v=dQw4w9WgXcQ", "http://192.168.0.1/clip.ogg", "192.168.0.1/clip.ogg", "file:///home/moni/clip.ogg", "www.youtube.com", "//evil.example/clip.ogg",
    "https://commons.wikimedia.org/wiki/File:Mila_Rodino.ogg", "https://upload.wikimedia.org/wikipedia/commons/a/ab/Mila_Rodino.ogg", "data:audio/mpeg;base64,AAAA", "blob:clip.ogg",
    "File:Eiffel Tower.jpg", "Mila Rodino", 7, ["File:X.ogg"], {}, { file: "https://evil.example/x.ogg" }, { of: "https://en.wikipedia.org/wiki/Bulgaria", play: "anthem" }, { of: "http://192.168.0.1/x" }, { of: "Bulgaria", play: "speech" }, { of: "Bulgaria", play: "video" },
  ])("a free clip that is no Wikimedia file name: %j", (free) => {
    const result = asking({ audio: { want: "The anthem", free } });
    expect(said(result.issues)).toEqual([`error:${WHERE}.audio.free:free-not-commons`]);
    expect(issueText(result.issues[0] ?? { level: "error", path: "", code: "not-object", values: {} })).toMatch(/names no free audio Quizmage can fetch.*never a web address/s);
    expect(result.clips).toEqual([]);
  });

  it("a video cannot be taken from an anthem, and the sentence names what a video can be", () => {
    const [issue] = asking({ video: { want: "It", free: { of: "Bulgaria", play: "anthem" } } }).issues;
    expect(issue).toMatchObject({ code: "free-not-commons", values: { type: "video", allowed: "\"video\"" } });
  });

  it.each(["https://youtube.com/watch?v=dQw4w9WgXcQ", "http://192.168.0.1/x", "File:Mila Rodino.ogg", "www.youtube.com/x"])("an address or a file name in the description's place is no description: %s", (what) => {
    expect(said(asking({ audio: what }).issues)).toEqual([`error:${WHERE}.audio:free-not-commons`]);
    expect(said(asking({ audio: { want: what } }).issues)).toEqual([`error:${WHERE}.audio.want:free-not-commons`]);
  });

  it("a description may still mention one", () => {
    expect(asking({ audio: "Their song, the one from www.example.com" }).issues).toEqual([]);
  });

  it("every problem of a clip comes back at once", () => {
    expect(said(asking({ audio: { from: 5, to: 5.2, free: "https://youtube.com/x" }, picture: "Bulgaria" }).issues)).toEqual([`error:${WHERE}:clip-and-picture`, `error:${WHERE}.audio.want:want-empty`, `error:${WHERE}.audio.free:free-not-commons`, `error:${WHERE}.audio:cut-range`]);
  });

  it("a Golden pyramid and a round of one task play none: the question may need it, so it is not left out quietly", () => {
    const pyramid = [1, 2, 3, 4].map((count) => ({ q: `Name ${String(count)}`, accepted: ["a", "b", "c", "d"].slice(0, count), ...(count === 1 ? { audio: "A bell" } : {}) }));
    const result = make({ name: "Q", rounds: [{ type: "pyramid", name: "P", questions: pyramid }, { type: "task", name: "T", text: "Dance", video: "A dance" }, { type: "laugh", name: "L", questions: [{ q: "Laugh", audio: "A joke" }] }] });
    expect(said(result.issues)).toEqual(["error:rounds[0].questions[0].audio:clip-not-in-this-round", "error:rounds[1].video:clip-not-in-this-round", "error:rounds[2].questions[0].audio:clip-not-in-this-round"]);
    expect(issueText(result.issues[0] ?? { level: "error", path: "", code: "not-object", values: {} })).toContain("A \"pyramid\" round cannot play audio or video");
  });

  it("a tiebreak question's is left out and said, as its picture is", () => {
    const result = make({ name: "Q", rounds: [{ name: "R", questions: [{ q: "?", a: "!" }] }], tiebreak: [{ q: "Which year is this song from?", number: 1975, audio: "The song", video: "https://youtube.com/x" }] });
    expect(said(result.issues)).toEqual(["fixed:tiebreak[0].audio:field-ignored", "fixed:tiebreak[0].video:field-ignored"]);
    expect(result.quiz && wantedFiles(result.quiz)).toEqual([]);
  });

  it("a quiz that would wait for more files than one may is refused", () => {
    const rounds = (count: number): unknown[] => Array.from({ length: Math.ceil(count / 50) }, (_, round) => ({ name: "R", questions: Array.from({ length: Math.min(50, count - round * 50) }, () => ({ q: "?", a: "!", audio: "A song" })) }));
    expect(make({ name: "Q", rounds: rounds(core.WANTED_PER_QUIZ_MAX) }).clips).toHaveLength(core.WANTED_PER_QUIZ_MAX);
    const result = make({ name: "Q", rounds: rounds(core.WANTED_PER_QUIZ_MAX + 1) });
    expect(said(result.issues)).toEqual(["error:rounds:too-many-clips"]);
    expect(result.clips).toEqual([]);
  });

  it("the sentences come in every quiz language with nothing left open", () => {
    const issues = [asking({ audio: "x", picture: "Bulgaria" }), asking({ audio: { free: "x" } }), asking({ audio: { want: "x", to: 0.2 } }), make({ name: "Q", rounds: [{ type: "task", name: "T", text: "Dance", video: "x" }] })].flatMap((result) => result.issues);
    expect(new Set(issues.map((issue) => issue.code)).size).toBe(5);
    for (const lang of QUIZ_LANGUAGES) for (const issue of issues) expect(issueText(issue, lang), lang).not.toMatch(/\{\w+\}/);
  });
});

describe("a round or questions added with clips", () => {
  const quiz = make({ name: "Q", rounds: [{ name: "R", questions: [{ q: "?", a: "!" }] }] }).quiz;
  const target = quiz?.rounds[0];
  if (!quiz || !target) throw new Error("no quiz");
  const two = [{ q: "One?", a: "1", audio: "Song one" }, { q: "Two?", a: "2", video: { want: "Film two", free: "File:Two.webm" } }];

  it("questionsFromDraft gives the questions' clips", () => {
    const result = questionsFromDraft({ questions: two }, target, testEnv());
    expect(result.clips.map((clip) => [clip.questionId, clip.wanted.what, clip.path])).toEqual([[result.questions?.[0]?.id, "Song one", "questions[0].audio"], [result.questions?.[1]?.id, "Film two", "questions[1].video"]]);
    expect(questionsFromDraft({ questions: [{ q: "?", audio: "x" }] }, target, testEnv()).clips).toEqual([]);
  });

  it("roundFromDraft gives only the clips of the questions it kept", () => {
    const read = (questions?: number): readonly PendingClip[] => roundFromDraft({ rounds: [{ name: "New", questions: two }] }, quiz, { kind: "standard", tiebreak: 0, ...(questions === undefined ? {} : { questions }) }, OPTIONS, testEnv()).clips;
    expect(read().map((clip) => clip.wanted.what)).toEqual(["Song one", "Film two"]);
    expect(read(1).map((clip) => clip.wanted.what)).toEqual(["Song one"]);
    expect(roundFromDraft({ rounds: [] }, quiz, { kind: "standard", tiebreak: 0 }, OPTIONS, testEnv()).clips).toEqual([]);
  });
});

describe("a clip in a draft: any value", () => {
  const free = fc.oneof(fc.webUrl(), fc.string(), fc.constantFrom("File:A.ogg", "a.mp3"), fc.record({ of: fc.oneof(fc.string(), fc.webUrl()), play: fc.oneof(fc.string(), fc.constantFrom("anthem", "video")), wiki: fc.string(), file: fc.option(fc.webUrl(), { nil: undefined }) }, { requiredKeys: [] }), fc.anything());
  const clip = fc.oneof(fc.string(), fc.anything(), fc.record({ want: fc.oneof(fc.string(), fc.constant("A song")), name: fc.anything(), from: fc.oneof(fc.double(), fc.anything()), to: fc.oneof(fc.double(), fc.anything()), free }, { requiredKeys: [] }));

  it("never throws; a quiz that is made opens, its clips are its wanted files, and none holds an address to fetch", () => {
    fc.assert(fc.property(clip, fc.constantFrom("audio", "video"), (value, type) => {
      const result = asking({ [type]: value });
      expect(result.quiz === undefined).toBe(result.issues.some((issue) => issue.level === "error"));
      if (!result.quiz) return;
      expect(core.openText(JSON.stringify(core.toFile(result.quiz)))).toMatchObject({ ok: true });
      expect(result.clips.map((one) => one.wanted)).toEqual(wantedFiles(result.quiz).map((slot) => slot.wanted));
      for (const { wanted } of result.clips) {
        if (wanted.free && "file" in wanted.free) expect(wanted.free.file).toMatch(/^File:[^/\\:]+\.\w+$/);
        else if (wanted.free) {
          expect(["en", "bg", "de"]).toContain(wanted.free.wiki);
          expect(wanted.free.of).not.toMatch(/:\/\//);
        }
      }
    }));
  });
});

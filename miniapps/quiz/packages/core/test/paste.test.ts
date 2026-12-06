// What a person pastes into "The assistant's answer" (src/draft/read-text.ts and src/draft/paste/): every case of
// the corpus reads as its quiz or is refused with the reason the window says, and noise around a valid draft never
// changes the quiz it reads as.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type DraftOptions, fromDraft, readCheck, readPasted } from "../src/draft/index.ts";
import { DRAFT_EXAMPLE } from "../src/draft/example.ts";
import { PASTE_CORPUS } from "./fixtures/paste/corpus.ts";
import { QUIZ_BG } from "./fixtures/paste/quizzes.ts";
import { after, dedent, lineStart, pretty } from "./fixtures/paste/texts.ts";
import { testEnv } from "./helpers.ts";

const OPTIONS: DraftOptions = { now: "2026-12-06T10:00:00.000Z", language: "en", quizName: "New quiz", roundName: (number) => `Round ${String(number)}` };

describe("readPasted: the paste corpus", () => {
  it.each(PASTE_CORPUS.map((paste) => [paste.id, paste] as const))("%s", (_id, paste) => {
    const read = readPasted(paste.text);
    if ("draft" in paste.expected) {
      expect(read).toEqual({ ok: true, draft: paste.expected.draft });
      const made = read.ok ? fromDraft(read.draft, OPTIONS, testEnv()) : undefined;
      expect(made?.issues.filter((issue) => issue.level === "error")).toEqual([]);
    } else {
      expect(read).toEqual({ ok: false, ...paste.expected });
    }
  });

  it("the Bulgarian quiz is whole: 4 rounds of 8 and the tiebreak", () => {
    const read = readPasted(pretty(QUIZ_BG));
    const quiz = read.ok ? fromDraft(read.draft, OPTIONS, testEnv()).quiz : undefined;
    expect(quiz?.rounds.map((round) => round.questions.length)).toEqual([8, 8, 8, 8, 5]);
  });
});

describe("readPasted: cut answers and their parts", () => {
  const json = pretty(QUIZ_BG);
  const cut = after(json, "\"q\": \"Коя г");

  it("a later whole quiz, or the same answer sent again, takes the place of a cut or broken one above it", () => {
    expect(readPasted(`${json.slice(0, cut)}\n\n${json}`)).toEqual({ ok: true, draft: QUIZ_BG });
    expect(readPasted(`${json.replace('"Иван Вазов"\n', '"Иван Вазов" "x"\n')}\n\n${json}`)).toEqual({ ok: true, draft: QUIZ_BG });
    // "Write rounds with AI": a list of rounds, refused, then sent again (the field keeps the first answer).
    const rounds = pretty(QUIZ_BG.rounds.slice(0, 2));
    const read = readPasted(`${rounds.replace('"Иван Вазов"\n', '"Иван Вазов" "x"\n')}\n\n${rounds}`);
    expect(read.ok && (read.draft["rounds"] as readonly unknown[]).length).toBe(2);
    // Another part after the broken one that does not start the same way leaves it broken.
    expect(readPasted(`${rounds.replace('"Иван Вазов"\n', '"Иван Вазов" "x"\n')}\n\n${pretty(QUIZ_BG.rounds.slice(2))}`)).toEqual({ ok: false, reason: "broken" });
  });

  it("prose between the parts is skipped; prose inside a text is never invented", () => {
    const read = readPasted(`${json.slice(0, cut)}\n\nпродължи\n\n${json.slice(cut)}`);
    expect(read.ok && JSON.stringify(read.draft)).not.toContain("продължи");
  });

  it("a cut answer that is not even valid so far is broken, not cut", () => {
    expect(readPasted('{ "name": "Q", "rounds": [ { "questions": [ { "q": "?" "a": "!" }, { "q": "Ко')).toEqual({ ok: false, reason: "broken" });
  });

  it("the check of the answers says when its answer is cut", () => {
    const quiz = fromDraft(DRAFT_EXAMPLE, OPTIONS, testEnv()).quiz;
    if (!quiz) throw new Error("the example makes a quiz");
    expect(readCheck('```json\n{ "check": [ { "round": 1, "question": 2, "problem": "Wro', quiz)).toEqual({ ok: false, reason: "cut" });
  });

  it("reads many short parts without hanging", () => {
    const parts = Array.from({ length: 2000 }, () => '{"questions": [ {"q": "a').join("\n\n");
    expect(readPasted(parts).ok).toBe(false);
  }, 4000);
});

/** Texts as an assistant writes them: words, quotes and brackets, no double spaces, no marks the reader takes out. */
const text = fc.array(fc.constantFrom("Кой", "е", "написал", "„Под игото“", "\"Hamlet\"", "it's", "[1910]", "{x}", "a, b", "2:1", "// not a comment", "url https://x.org", "C:\\path", "€", "—", "?"), { minLength: 1, maxLength: 6 }).map((words) => words.join(" "));
const question = fc.record({ q: text, a: fc.oneof(text, fc.boolean()) });
// Each question numbered, as in a real quiz: two parts that repeat the same lines twice in a row cannot be told
// from one part that repeats them once (the longest repeat is taken once).
const draft = fc.record({ name: text, language: fc.constantFrom("bg", "en"), rounds: fc.array(fc.record({ name: text, questions: fc.array(question, { minLength: 1, maxLength: 4 }) }), { minLength: 1, maxLength: 3 }) })
  .map((quiz) => ({ ...quiz, rounds: quiz.rounds.map((round, r) => ({ ...round, questions: round.questions.map((one, n) => ({ ...one, q: `${String(r + 1)}.${String(n + 1)} ${one.q}` })) })) }));

/** Noise a chat app, a keyboard or a copy adds around and between the JSON's tokens — never inside its texts. */
const noise = fc.record({
  before: fc.constantFrom("", "Ето вашия куиз:\n\n", "Here's your quiz (4 rounds) [draft]:\n\n"),
  fence: fc.constantFrom("", "```json\n", "```\n"),
  after: fc.constantFrom("", "\n\nНатиснете Copy.", "\n\nSources:\n[1] https://example.org"),
  invisible: fc.constantFrom("", "\u200B", "\u2060", "\u00A0"),
  cite: fc.boolean(),
  crlf: fc.boolean(),
});

describe("readPasted: any valid draft in noise", () => {
  it("reads the same draft as the plain JSON", () => {
    fc.assert(fc.property(draft, noise, (value, wrap) => {
      let json = pretty(value).replace(/\n( *)/g, `\n$1${wrap.invisible}`);
      if (wrap.cite) json = json.replace(/("[^"\n]*")(,?)\n/g, "$1 [2]$2\n");
      const close = wrap.fence === "" ? "" : "\n```";
      let pasted = `${wrap.before}${wrap.fence}${json}${close}${wrap.after}`;
      if (wrap.crlf) pasted = pasted.replace(/\n/g, "\r\n");
      expect(readPasted(pasted)).toEqual({ ok: true, draft: value });
    }));
  });

  it("a cut anywhere, continued exactly or from the cut line's start and pasted with Paste, reads the same draft", () => {
    fc.assert(fc.property(draft, fc.double({ min: 0, max: 1, noNaN: true }), fc.boolean(), (value, share, isRepeat) => {
      const json = pretty(value);
      const cut = Math.min(json.length - 1, Math.max(1, Math.floor(json.length * share)));
      const next = isRepeat ? dedent(json.slice(lineStart(json, cut))) : json.slice(cut);
      expect(readPasted(`${json.slice(0, cut)}\n\n${next}`)).toEqual({ ok: true, draft: value });
    }));
  });

  it("never throws on any text, and a cut is always a reason, never a quiz made of the parts before it", () => {
    fc.assert(fc.property(fc.string({ maxLength: 400 }), (anything) => {
      readPasted(anything);
    }));
    fc.assert(fc.property(draft, fc.double({ min: 0.05, max: 0.95, noNaN: true }), (value, share) => {
      const json = pretty(value);
      const read = readPasted(json.slice(0, Math.floor(json.length * share)));
      expect(read.ok).toBe(false);
    }));
  });
});

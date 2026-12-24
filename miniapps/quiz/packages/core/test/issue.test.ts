// The issues' words in every quiz language (src/draft/issue.ts, issue-de.ts): each rule has a message in each language
// with the same `{name}` places as the English one, and the German messages read as the glossary wants them.
import { describe, expect, it } from "vitest";
import { type DraftCode, type DraftIssue, type IssueTarget, issueText, issuesForAssistant } from "../src/draft/index.ts";
import { QUIZ_LANGUAGES } from "../src/languages.ts";

/** Every rule, once: the record makes the compiler name a rule added to `DraftCode` and missing here. */
const CODES: Readonly<Record<DraftCode, true>> = {
  "not-object": true, "wrong-type": true, "no-rounds": true, "too-many-rounds": true, "rounds-room": true, "round-wrong-kind": true, "unknown-round-type": true,
  "no-questions": true, "too-many-questions": true, "questions-room": true, "wrong-count": true, "question-no-text": true,
  "answer-missing": true, "options-count": true, "option-empty": true, "correct-missing": true, "correct-unknown": true,
  "accepted-too-few": true, "digit-invalid": true, "task-no-text": true, "picture-not-commons": true, "picture-not-found": true,
  "picture-not-image": true, "picture-no-article": true, "picture-no-flag": true, "picture-no-artwork": true, "pictures-missing": true,
  "clip-and-picture": true, "clip-not-in-this-round": true, "cut-range": true, "want-empty": true, "want-address": true, "free-not-commons": true, "too-many-clips": true,
  "name-missing": true, "list-too-long": true, "field-ignored": true, "text-too-long": true, "number-out-of-range": true,
  "language-unknown": true, "number-invalid": true, "tiebreak-missing": true, "tiebreak-few": true, "tiebreak-moved": true,
  "tiebreak-twice": true, "tiebreak-ignored": true,
};
const ALL_CODES = Object.keys(CODES) as DraftCode[]; // because Object.keys types its keys as string; CODES has exactly these

/** The `{name}` places a message leaves open when no value is given, sorted. */
function places(code: DraftCode, lang: (typeof QUIZ_LANGUAGES)[number], values: DraftIssue["values"] = {}): string[] {
  return [...new Set(issueText({ level: "error", path: "x", code, values }, lang).match(/\{\w+\}/g) ?? [])].sort();
}

describe("the issues' words", () => {
  it.each(ALL_CODES)("%s has the same places in every language as in English", (code) => {
    for (const lang of QUIZ_LANGUAGES) expect(places(code, lang), lang).toEqual(places(code, "en"));
  });

  it("the decimal form of number-out-of-range has the same places in every language", () => {
    for (const lang of QUIZ_LANGUAGES) expect(places("number-out-of-range", lang, { decimals: 3 }), lang).toEqual(places("number-out-of-range", "en", { decimals: 3 }));
  });

  it("every language's language-unknown names every quiz language's code", () => {
    for (const lang of QUIZ_LANGUAGES) {
      const text = issueText({ level: "fixed", path: "language", code: "language-unknown", values: { value: "fr", used: "en" } }, lang);
      for (const code of QUIZ_LANGUAGES) expect(text, lang).toContain(`"${code}"`);
    }
  });
});

describe("the issues in German", () => {
  it("names the place in German and asks with du", () => {
    const issue: DraftIssue = { level: "error", path: "rounds[0].questions[0].a", code: "answer-missing", values: { round: 1, question: 1 } };
    expect(issueText(issue, "de")).toBe("Runde 1, Frage 1: Die Frage hat keine Antwort. Gib \"a\" an (einen Text oder true / false) oder \"options\" mit \"correct\". (rounds[0].questions[0].a)");
  });

  it.each<[IssueTarget, string]>([
    ["quiz", "Behebe diese Probleme und schick das ganze Quiz noch einmal"],
    ["round", "Behebe diese Probleme und schick die neue Runde und ihre Stichfragen noch einmal"],
    ["questions", "Behebe diese Probleme und schick ALLE neuen Fragen noch einmal"],
  ])("the message for the assistant (%s) starts with the same first line and says what to send", (target, again) => {
    const issues: readonly DraftIssue[] = [{ level: "error", path: "rounds", code: "no-rounds", values: {} }];
    const [first, line] = issuesForAssistant(issues, "de", target).split("\n");
    expect(first?.startsWith(`Quizmage konnte das Quiz nicht übernehmen. ${again}`)).toBe(true);
    expect(line).toBe("- Das Quiz hat keine Runden. Füge in \"rounds\" mindestens eine Runde hinzu. (rounds)");
  });

  it("each picture an article lacks takes its own German ending after „mit“", () => {
    const lacks = (show: string): string => issueText({ level: "error", path: "x", code: "picture-no-article", values: { title: "Köln", wiki: "de", show } }, "de");
    expect(lacks("arms")).toContain("Wikipedia (de) hat keinen Artikel \"Köln\" mit freiem Wappen.");
    expect(lacks("flag")).toContain("mit freier Flagge.");
    expect(lacks("photo")).toContain("mit freiem Hauptbild.");
    expect(lacks("map")).toContain("mit freier Karte.");
    expect(lacks("logo")).toContain("mit freiem Logo.");
  });

  it("a tiebreak rule fills every value and uses the glossary's Stichfrage", () => {
    const text = issueText({ level: "error", path: "tiebreak", code: "tiebreak-missing", values: { expected: 5, found: 3 } }, "de");
    expect(text).toBe("Das Quiz braucht genau 5 Stichfragen in \"tiebreak\", jede mit \"q\" und \"number\"; es hat 3. (tiebreak)");
  });
});

describe("what a message quotes of the draft (the inbox's review, S9)", () => {
  it("cuts a long value and a long path: a draft's own text never fills the answer about it", () => {
    const long = "b".repeat(190_000);
    for (const lang of QUIZ_LANGUAGES) {
      const text = issueText({ level: "fixed", path: `rounds[0].${long}`, code: "language-unknown", values: { value: long, used: "en" } }, lang === "de" ? "de" : "en");
      expect(text.length).toBeLessThan(600);
      expect(text).toContain(`${"b".repeat(120)}…`);
    }
    // A short value is quoted whole, and a cut never ends in half a character.
    expect(issueText({ level: "fixed", path: "language", code: "language-unknown", values: { value: "Klingon", used: "en" } })).toContain("Klingon");
    const cut = issueText({ level: "fixed", path: "language", code: "language-unknown", values: { value: `${"a".repeat(119)}🎵${"a".repeat(50)}`, used: "en" } });
    expect(cut).toContain(`${"a".repeat(119)}…`);
    expect(cut).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/u);
  });
});

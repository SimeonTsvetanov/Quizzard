// The sample quizzes ("Play a sample quiz", DESIGN-2026-12-05 §5 #2): two per language, each read by core's draft
// reader without a single fix, a valid quiz file, short (2 standard rounds × 5 questions + 1 special round + 3
// tiebreak questions), mixing open, multiple-choice and true/false questions, every question with its explanation.
import { type Question, type Quiz, createRegistries, isQuestionReady, isQuizFile, sequentialIds, tiebreakOf, toFile } from "@simeonts/quizzard-quiz-core";
import { fromDraft } from "@simeonts/quizzard-quiz-core/draft";
import { describe, expect, it } from "vitest";
import { SAMPLES_BG } from "../src/samples/bg.ts";
import { SAMPLES_DE } from "../src/samples/de.ts";
import { SAMPLES_EN } from "../src/samples/en.ts";
import { type Sample, sampleQuiz, samplesFor } from "../src/samples/sample.ts";
import { LANGUAGES } from "../src/contract.ts";
import { createTranslator, loadLanguage } from "../src/i18n/translate.ts";
import { help } from "../src/help.ts";
import { SAMPLES_COUNT } from "../src/screens/samples-door.ts";

const ALL: readonly Sample[] = [...SAMPLES_EN, ...SAMPLES_BG, ...SAMPLES_DE];
const NOW = "2026-12-06T10:00:00.000Z";
const env = (prefix = "s") => ({ ids: sequentialIds(prefix), registries: createRegistries() });

function quizOf(sample: Sample, keepsId = true): Quiz {
  const quiz = sampleQuiz(sample, { now: NOW, env: env(`${sample.id}-`), tiebreakName: "Tiebreak", keepsId });
  if (!quiz) throw new Error(`${sample.id} does not read`);
  return quiz;
}

const playedRounds = (quiz: Quiz) => quiz.rounds.filter((round) => round.kind !== "tiebreak");
const everyQuestion = (quiz: Quiz): Question[] => quiz.rounds.flatMap((round) => round.questions);

describe("the sample quizzes", () => {
  it("are as many as the library's \"All 6 samples\" says", () => {
    expect(SAMPLES_COUNT).toBe(ALL.length);
  });

  it("are two per language, with ids unique and safe as storage keys", () => {
    expect(SAMPLES_EN.map((one) => one.language)).toEqual(["en", "en"]);
    expect(SAMPLES_BG.map((one) => one.language)).toEqual(["bg", "bg"]);
    expect(SAMPLES_DE.map((one) => one.language)).toEqual(["de", "de"]);
    expect(new Set(ALL.map((one) => one.id)).size).toBe(ALL.length);
    for (const sample of ALL) expect(sample.id).toMatch(/^sample-[a-z]+-[a-z]+$/);
  });

  // Help says "two in each of the app's languages" instead of a number (docs review 2026-12-10: "Four … two in English,
  // two in Bulgarian" outlived the German pair): true while each language has its two, which the test above keeps.
  it("give Help's line its truth: two in each language of the app, and Help names no count", () => {
    expect([...new Set(ALL.map((one) => one.language))].sort()).toEqual([...LANGUAGES].sort());
    for (const lang of LANGUAGES) expect(ALL.filter((one) => one.language === lang), lang).toHaveLength(2);
    const names = { en: "Sample quizzes", bg: "Примерни куизове", de: "Beispielquizze" } as const;
    const starts = { en: "Ready-made quizzes, two in each of the app's languages", bg: "Готови куизове — по два на всеки от езиците на приложението", de: "Fertige Quizze, je zwei in jeder Sprache der App" } as const;
    for (const lang of LANGUAGES) {
      const line = help[lang].features.find((feature) => feature.name === names[lang])?.text ?? "";
      expect(line.startsWith(starts[lang]), lang).toBe(true);
      expect(line, lang).not.toMatch(/(?:^|\s)(?:Four|Six|Четири|Шест|Vier|Sechs)\s/u);
    }
  });

  it.each(ALL.map((sample) => [sample.id, sample] as const))("%s is read by core without a single issue and is a valid quiz file", (_id, sample) => {
    const result = fromDraft(sample.draft, { now: NOW, language: sample.language, quizName: "x", roundName: String }, env());
    expect(result.issues).toEqual([]);
    expect(result.pictures).toEqual([]);
    expect(result.quiz?.language).toBe(sample.language);
    expect(isQuizFile(toFile(quizOf(sample)))).toBe(true);
  });

  it.each(ALL.map((sample) => [sample.id, sample] as const))("%s names its own language in the draft, which the reader keeps over any other", (_id, sample) => {
    expect(sample.draft["language"]).toBe(sample.language);
    const other = sample.language === "en" ? "bg" : "en";
    const result = fromDraft(sample.draft, { now: NOW, language: other, quizName: "x", roundName: String }, env());
    expect(result.issues).toEqual([]);
    expect(result.quiz?.language).toBe(sample.language);
  });

  it.each(ALL.map((sample) => [sample.id, sample] as const))("%s is short: 2 standard rounds of 5, one special round, 3 tiebreak questions", (_id, sample) => {
    const quiz = quizOf(sample);
    const played = playedRounds(quiz);
    expect(played.map((round) => round.kind).slice(0, 2)).toEqual(["standard", "standard"]);
    expect(played.slice(0, 2).map((round) => round.questions.length)).toEqual([5, 5]);
    expect(played).toHaveLength(3);
    expect(["pyramid", "safe"]).toContain(played[2]?.kind);
    expect(tiebreakOf(quiz)?.questions).toHaveLength(3);
  });

  it.each(ALL.map((sample) => [sample.id, sample] as const))("%s mixes open, multiple-choice and true/false; every question is ready and explained", (_id, sample) => {
    const quiz = quizOf(sample);
    const types = new Set(playedRounds(quiz).filter((round) => round.kind === "standard").flatMap((round) => round.questions.map((question) => question.answer.type)));
    expect([...types].sort()).toEqual(["choice", "open", "trueFalse"]);
    for (const question of everyQuestion(quiz)) {
      expect(isQuestionReady(question), question.prompt).toBe(true);
      expect(question.explanation?.trim() ?? "", question.prompt).not.toBe("");
      expect(question.data ?? {}, "no pictures or audio").toEqual({});
    }
  });

  it("are played under their own id with the same ids every time (a reload continues the game); a copy gets its own", () => {
    for (const sample of ALL) {
      const played = quizOf(sample);
      expect(played.id).toBe(sample.id);
      expect(everyQuestion(quizOf(sample)).map((question) => question.id)).toEqual(everyQuestion(played).map((question) => question.id));
      expect(quizOf(sample, false).id).not.toBe(sample.id);
    }
  });

  it("are offered in the app's language first, then every other language's, the same rule in every language", () => {
    expect(samplesFor(ALL, "bg").map((one) => one.language)).toEqual(["bg", "bg", "en", "en", "de", "de"]);
    expect(samplesFor(ALL, "en").map((one) => one.id)).toEqual([...SAMPLES_EN, ...SAMPLES_BG, ...SAMPLES_DE].map((one) => one.id));
    expect(samplesFor(ALL, "de").map((one) => one.language)).toEqual(["de", "de", "en", "en", "bg", "bg"]);
  });

  it("the German ones are a Safe quiz and a Golden pyramid quiz, like the English and Bulgarian pairs", () => {
    expect(SAMPLES_DE.map((sample) => playedRounds(quizOf(sample))[2]?.kind)).toEqual(["safe", "pyramid"]);
  });

  // Layout review 2026-12-09: German "… 9 Min.. Beim Spielen …" — the meta ends with the minutes, which German
  // abbreviates with a period, so the text after it must not start with another one.
  it.each(LANGUAGES)("the %s offer's text never doubles a period after the meta", async (lang) => {
    await loadLanguage(lang);
    const t = createTranslator(lang);
    for (const count of [1, 9]) {
      const meta = t("samples.meta", { rounds: t("count.rounds", { count: 3 }), questions: t("count.questions", { count: 13 }), minutes: t("count.minutes", { count }) });
      expect(t("samples.pickText", { meta })).not.toMatch(/\.\./);
    }
  });

  it("a draft that breaks a rule gives no quiz", () => {
    const broken: Sample = { id: "sample-xx-broken", language: "en", draft: { name: "Broken", rounds: [] } };
    expect(sampleQuiz(broken, { now: NOW, env: env(), tiebreakName: "Tiebreak", keepsId: true })).toBeUndefined();
  });
});

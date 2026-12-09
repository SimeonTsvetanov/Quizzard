// @vitest-environment jsdom
// Which creator dictionaries load (code review 2026-12-09): English and Bulgarian users must not fetch the German one
// for nothing. The sheet of samples lists every language's samples without their words; a sample's rules texts and
// tiebreak name load its language only when it is opened. A quiz's rules texts are checked in its own language first,
// the others only when that one did not match.
import { type Quiz, type Round, createRegistries, sequentialIds } from "@simeonts/quizzard-quiz-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { App } from "../src/app/state.ts";
import type * as BgModule from "../src/i18n/bg.ts";
import type * as DeModule from "../src/i18n/de.ts";
import type * as RulesModule from "../src/screens/round-rules.ts";
import type * as SamplesModule from "../src/screens/samples.ts";
import type { Lang } from "../src/contract.ts";
import { createTranslator } from "../src/i18n/translate.ts";
import { SAMPLES_DE } from "../src/samples/de.ts";
import { sampleQuiz } from "../src/samples/sample.ts";

/** The dictionaries other than English, in the order the creator's loader took them. */
const loaded = vi.hoisted((): string[] => []);
// A mock's factory runs once per file, so the record is taken when the loader reads the dictionary out of the module
// (translate.ts `LOADERS`), which a fresh copy of the creator does once per language.
vi.mock("../src/i18n/bg.ts", async (importOriginal) => {
  const { bg } = await importOriginal<typeof BgModule>();
  return { get bg() { loaded.push("bg"); return bg; } };
});
vi.mock("../src/i18n/de.ts", async (importOriginal) => {
  const { de } = await importOriginal<typeof DeModule>();
  return { get de() { loaded.push("de"); return de; } };
});

const registries = createRegistries();

/** Just what the sheet of samples and the rules check read of the mounted creator, in English. */
function fakeApp(): App {
  const app = {
    lang: "en",
    t: createTranslator("en"),
    env: { ids: sequentialIds("t-"), registries },
    host: document.body,
    signal: new AbortController().signal,
    saver: { flush: () => Promise.resolve() },
    media: { hold: () => undefined },
    view: { lastRound: null },
    current: null,
  };
  // because the test needs only these parts of the App; nothing else is touched by the code under test
  return app as unknown as App;
}

/** A fresh copy of the creator's modules: no dictionary loaded yet. */
async function fresh(): Promise<{ samples: typeof SamplesModule; rules: typeof RulesModule }> {
  vi.resetModules();
  loaded.length = 0;
  return { samples: await import("../src/screens/samples.ts"), rules: await import("../src/screens/round-rules.ts") };
}

/** A German sample's quiz with its special round given its rules text in a language (computed in another copy). */
async function germanQuizWithRules(lang: Lang): Promise<Quiz> {
  const sample = SAMPLES_DE[0];
  if (sample === undefined) throw new Error("no German sample");
  const quiz = sampleQuiz(sample, { now: "2026-12-09T10:00:00.000Z", env: { ids: sequentialIds("q-"), registries }, tiebreakName: "Stechen", keepsId: true });
  if (!quiz) throw new Error("the sample does not read");
  const { rules } = await fresh();
  const rounds: Round[] = await Promise.all(quiz.rounds.map(async (round): Promise<Round> => {
    const given = await rules.givenRules(round, lang, registries);
    return given === undefined ? round : { ...round, rules: given };
  }));
  return { ...quiz, rounds };
}

describe("the sheet of samples", () => {
  beforeEach(() => {
    document.body.replaceChildren();
    // jsdom has no modal dialogs: the sheet only needs the call to succeed.
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.open = true; };
  });

  it("lists every language's samples in English without loading another dictionary", async () => {
    const { samples } = await fresh();
    samples.openSamples(fakeApp());
    expect(document.querySelectorAll("[data-sample]")).toHaveLength(6);
    expect(loaded).toEqual([]);
  });

  it("loads German only when a German sample is opened", async () => {
    const { samples } = await fresh();
    const sample = SAMPLES_DE[0];
    expect(await samples.openSample(fakeApp(), sample?.id ?? "missing")).toBe(true);
    expect(loaded).toEqual(["de"]);
  });
});

describe("rules texts kept in step with their numbers", () => {
  it("checks a German quiz in German only when its texts are German", async () => {
    const quiz = await germanQuizWithRules("de");
    const { rules } = await fresh();
    await rules.withFreshRules(fakeApp(), quiz);
    expect(loaded).toEqual(["de"]);
  });

  it("looks at another language only when the quiz's own did not match, and stops at the one that does", async () => {
    const quiz = await germanQuizWithRules("en");
    const { rules } = await fresh();
    await rules.withFreshRules(fakeApp(), { ...quiz, language: "en" });
    expect(loaded).toEqual([]);
    const bulgarian = await germanQuizWithRules("bg");
    const again = await fresh();
    await again.rules.withFreshRules(fakeApp(), { ...bulgarian, language: "en" });
    expect(loaded).toEqual(["bg"]);
  });

  it("loads nothing for a quiz without a rules text", async () => {
    const quiz = await germanQuizWithRules("de");
    const { rules } = await fresh();
    await rules.withFreshRules(fakeApp(), { ...quiz, rounds: quiz.rounds.map((round) => ({ ...round, rules: "" })) });
    expect(loaded).toEqual([]);
  });
});

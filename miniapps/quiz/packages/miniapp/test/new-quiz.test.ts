// "New quiz" opens its window (DECISIONS 2026-12-13): the name it offers, the name Create makes it with, the window's
// and its tips' words, and the trust line's words.
import fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import { bg } from "../src/i18n/bg.ts";
import { de } from "../src/i18n/de.ts";
import { en } from "../src/i18n/en.ts";
import { loadLanguage } from "../src/i18n/translate.ts";
import { chosenName, freeName } from "../src/screens/new-quiz.ts";

beforeAll(() => loadLanguage("bg"));

describe("freeName", () => {
  it("is the default name while no quiz has it, then the first free number from 2", () => {
    expect(freeName("New quiz", [])).toBe("New quiz");
    expect(freeName("New quiz", ["Pub night"])).toBe("New quiz");
    expect(freeName("New quiz", ["New quiz"])).toBe("New quiz 2");
    expect(freeName("New quiz", ["New quiz", "New quiz 2", "New quiz 4"])).toBe("New quiz 3");
    expect(freeName("Нов куиз", ["Нов куиз"])).toBe("Нов куиз 2");
  });

  it("property: the name is never one of the taken names and starts with the default", () => {
    fc.assert(fc.property(fc.array(fc.oneof(fc.constantFrom("New quiz", "New quiz 2", "New quiz 3"), fc.string())), (taken) => {
      const name = freeName("New quiz", taken);
      return !taken.includes(name) && name.startsWith("New quiz");
    }));
  });
});

describe("chosenName", () => {
  it("is what was typed without the spaces around it; an emptied field or spaces alone give the default name", () => {
    expect(chosenName("Pub night", "New quiz")).toBe("Pub night");
    expect(chosenName("  Pub night \t", "New quiz")).toBe("Pub night");
    expect(chosenName("", "New quiz 2")).toBe("New quiz 2");
    expect(chosenName(" \n ", "Нов куиз")).toBe("Нов куиз");
  });

  it("property: never empty, never with spaces around it, and the typed words when there are any", () => {
    fc.assert(fc.property(fc.string(), fc.string({ minLength: 1 }).filter((name) => name.trim() === name && name !== ""), (typed, fallback) => {
      const name = chosenName(typed, fallback);
      return name !== "" && name === name.trim() && (typed.trim() === "" ? name === fallback : name === typed.trim());
    }));
  });
});

describe("the words", () => {
  it("the guided start speaks the three languages: one question per step, different on every step", () => {
    expect([en.library.create, bg.library.create, de.library.create]).toEqual(["Create", "Създай", "Erstellen"]);
    expect([en.library.language, bg.library.language, de.library.language]).toEqual(["Quiz language", "Език на куиза", "Sprache des Quiz"]);
    expect([en.guide.name, en.guide.kind]).toEqual(["What is your quiz called?", "What kind is the first round?"]);
    for (const messages of [en, bg, de]) {
      const headings = [messages.guide.name, messages.guide.kind, messages.tips.editor];
      expect(new Set(headings).size).toBe(3);
      // A step's heading is its question; the hint is one sentence or two short ones, never a paragraph.
      for (const question of [messages.guide.name, messages.guide.kind]) expect(question.endsWith("?")).toBe(true);
      expect(messages.guide.kindHint.length).toBeLessThanOrEqual(100);
      // The hand-over names the round it means.
      expect(messages.tips.ready).toContain("{{round}}");
      expect(messages.tips.readyPane).toContain("{{add}}");
    }
  });

  it("the trust line and the play hint are there in both languages, the trust line in four parts", () => {
    for (const messages of [en, bg]) {
      expect(messages.library.trust.split("\u00A0· ")).toHaveLength(4);
      expect(messages.quiz.playHint.length).toBeGreaterThan(0);
    }
    expect(en.library.trust).toBe("Free\u00A0· No account\u00A0· Works offline\u00A0· Your quizzes stay on your device");
    expect(bg.library.trust).toBe("Безплатно\u00A0· Без акаунт\u00A0· Работи без интернет\u00A0· Куизовете остават на устройството Ви");
  });
});

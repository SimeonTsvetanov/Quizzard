// "New quiz" opens on its first question (design research 2026-12-05, Top 10 #4): the name it gets,
// the screens put in the history under its editor, and the trust line's words.
import fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import { entryState, readDepth, readRoute } from "../src/app/routes.ts";
import { bg } from "../src/i18n/bg.ts";
import { en } from "../src/i18n/en.ts";
import { loadLanguage } from "../src/i18n/translate.ts";
import { freeName, startEntries } from "../src/screens/new-quiz.ts";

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

describe("startEntries", () => {
  const ids = { quiz: "q", round: "r", question: "x" };

  it("a phone gets the quiz, then its round under the editor: Back and Done walk up one screen at a time", () => {
    expect(startEntries(ids, false)).toEqual([{ screen: "quiz", quiz: "q" }, { screen: "round", quiz: "q", round: "r" }]);
  });

  it("a wide screen gets the round alone: it is a pane of the quiz there, in the quiz's entry", () => {
    expect(startEntries(ids, true)).toEqual([{ screen: "round", quiz: "q", round: "r" }]);
  });

  it("every entry survives history.state, one level deeper each", () => {
    startEntries(ids, false).forEach((route, index) => {
      const state = entryState(null, route, index + 1);
      expect(readRoute(state)).toEqual(route);
      expect(readDepth(state)).toBe(index + 1);
    });
  });
});

describe("the words", () => {
  it("the trust line and the play hint are there in both languages, the trust line in four parts", () => {
    for (const messages of [en, bg]) {
      expect(messages.library.trust.split("\u00A0· ")).toHaveLength(4);
      expect(messages.quiz.playHint.length).toBeGreaterThan(0);
    }
    expect(en.library.trust).toBe("Free\u00A0· No account\u00A0· Works offline\u00A0· Your quizzes stay on your device");
    expect(bg.library.trust).toBe("Безплатно\u00A0· Без акаунт\u00A0· Работи без интернет\u00A0· Куизовете остават на устройството Ви");
  });
});

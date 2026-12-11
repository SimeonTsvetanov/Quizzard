// "Find a question" of a long round (screens/question-find.ts, audit 2026-12-11 B-06): a number finds its question,
// words find the texts that hold them all — case and accents aside — and an empty field shows every question.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type FindItem, matchingQuestions } from "../src/screens/question-find.ts";

const ROUND: readonly FindItem[] = [
  { id: "a", number: 1, text: "Which river flows through Paris?" },
  { id: "b", number: 2, text: "Wie heißt der Fluss durch Köln?" },
  { id: "c", number: 3, text: "Коя река тече през Пловдив?" },
  { id: "d", number: 12, text: "Who sang “1999” in 1982?" },
  { id: "e", number: 13, text: "" },
];

const ids = (query: string): string[] => [...matchingQuestions(query, ROUND)];

describe("find a question", () => {
  it("shows every question while nothing is typed", () => {
    expect(ids("")).toEqual(["a", "b", "c", "d", "e"]);
    expect(ids("   ")).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("a number goes to that question, and to the texts that hold it", () => {
    expect(ids("12")).toEqual(["d"]);
    expect(ids("2")).toEqual(["b", "d"]);
    expect(ids("1999")).toEqual(["d"]);
    expect(ids("99")).toEqual(["d"]);
    expect(ids("40")).toEqual([]);
  });

  it("words find the texts that hold all of them, whatever the case and the accents", () => {
    expect(ids("river")).toEqual(["a"]);
    expect(ids("PARIS river")).toEqual(["a"]);
    expect(ids("paris köln")).toEqual([]);
    expect(ids("koln")).toEqual(["b"]);
    expect(ids("РЕКА")).toEqual(["c"]);
    expect(ids("пловдив")).toEqual(["c"]);
  });

  it("never throws, keeps only the round's questions in their order, and an empty query keeps all", () => {
    const item = fc.record({ id: fc.uuid(), number: fc.integer({ min: 1, max: 50 }), text: fc.string({ maxLength: 60 }) });
    fc.assert(fc.property(fc.string({ maxLength: 30 }), fc.uniqueArray(item, { selector: (one) => one.id, maxLength: 50 }), (query, items) => {
      const found = [...matchingQuestions(query, items)];
      const order = items.map((one) => one.id);
      expect(found.every((id) => order.includes(id))).toBe(true);
      expect(found).toEqual(order.filter((id) => found.includes(id)));
      if (query.trim() === "") expect(found).toEqual(order);
    }));
  });
});

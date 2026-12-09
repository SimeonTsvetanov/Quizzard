// Topic ideas of "Make a quiz with AI" (screens/ai/topics.ts, 0.52.0): about 16 per language, each fit for Topic, and a
// draw that gives distinct ideas from the list — whatever its source of numbers returns.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { IDEAS_SHOWN, TOPIC_IDEAS, drawIdeas } from "../src/screens/ai/topics.ts";

describe("topic ideas", () => {
  it("has 16 distinct, short ideas in each language, the Bulgarian list with Bulgaria's own, the German one with Germany's", () => {
    for (const list of Object.values(TOPIC_IDEAS)) {
      expect(list).toHaveLength(16);
      expect(new Set(list).size).toBe(list.length);
      // Topic takes up to 200 characters; an idea is a word or three.
      for (const idea of list) expect(idea.trim().length).toBeGreaterThan(0);
      for (const idea of list) expect(idea.length).toBeLessThanOrEqual(20);
      // A third of a 360 px phone's step holds a word of 10 letters: none is broken inside.
      for (const word of list.flatMap((idea) => idea.split(" "))) expect(word.length, word).toBeLessThanOrEqual(10);
    }
    expect(TOPIC_IDEAS.bg.filter((idea) => idea.startsWith("Българ"))).toHaveLength(3);
    expect(TOPIC_IDEAS.bg.every((idea) => /^[А-Яа-я ,-]+$/.test(idea))).toBe(true);
    expect(TOPIC_IDEAS.de).toEqual(expect.arrayContaining(["Bundesliga", "Deutsche Geschichte", "Schlager"]));
  });

  it("draws six distinct ideas from the list, never changing it", () => {
    const before = [...TOPIC_IDEAS.en];
    const drawn = drawIdeas(TOPIC_IDEAS.en, IDEAS_SHOWN);
    expect(drawn).toHaveLength(6);
    expect(new Set(drawn).size).toBe(6);
    for (const idea of drawn) expect(TOPIC_IDEAS.en).toContain(idea);
    expect(TOPIC_IDEAS.en).toEqual(before);
  });

  it("with a source that always says 0, takes the list's first ideas in order", () => {
    expect(drawIdeas(["a", "b", "c", "d"], 3, () => 0)).toEqual(["a", "b", "c"]);
  });

  it("property: never throws; gives min(count, length) distinct ideas of the list for any count and any source", () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.string(), { maxLength: 30 }), fc.integer({ min: -5, max: 40 }), fc.array(fc.double({ noNaN: false }), { minLength: 1, maxLength: 50 }), (ideas, count, numbers) => {
        let index = 0;
        const random = (): number => numbers[index++ % numbers.length] ?? 0;
        const drawn = drawIdeas(ideas, count, random);
        expect(drawn).toHaveLength(Math.max(0, Math.min(count, ideas.length)));
        expect(new Set(drawn).size).toBe(drawn.length);
        for (const idea of drawn) expect(ideas).toContain(idea);
      }),
    );
  });
});

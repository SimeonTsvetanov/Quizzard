// The host's words of "Play online" (online SPEC §4b; screens H1–H6): the same keys in English, Bulgarian and German,
// none empty, the same {placeholders} in each, and the Bulgarian of the screens on paper.
import { describe, expect, it } from "vitest";
import { HOST_WORDS, fill, hostWords } from "../src/host/index.ts";

/** The {placeholders} of a text, sorted. */
const holes = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? "").sort();

describe("the host's words", () => {
  const en = HOST_WORDS.en;
  const keys = Object.keys(en).sort();

  it("have the same keys, none empty, and the same placeholders in every language", () => {
    expect(Object.keys(HOST_WORDS).sort()).toEqual(["bg", "de", "en"]);
    for (const words of Object.values(HOST_WORDS)) {
      expect(Object.keys(words).sort()).toEqual(keys);
      for (const key of keys) {
        const text = words[key as keyof typeof en];
        expect(text.trim(), key).not.toBe("");
        expect(holes(text), key).toEqual(holes(en[key as keyof typeof en]));
      }
    }
  });

  it("speak Bulgarian as the screens on paper do", () => {
    const bg = hostWords("bg");
    expect([bg.waiting, bg.start, bg.closeQuestion, bg.closeTitle, bg.closeRoom, bg.lostTitle, bg.wait, bg.byHand]).toEqual([
      "Чакаме отборите", "Започни", "Затвори въпроса", "Да се затвори ли стаята?", "Затвори стаята", "Връзката със стаята прекъсна", "Изчакай", "Продължи с точки на ръка",
    ]);
    expect(fill(bg.count, { n: 5, max: 12 })).toBe("5 от 12 отбора");
  });

  it("say that marked points reach the standings with the round's score, never with Next (H5c)", () => {
    expect(hostWords("bg").allMarked).toBe("Всичко е отбелязано. Точките влизат в класирането с резултата от рунда.");
    expect(hostWords("en").allMarked).toBe("Everything is marked. The points go to the standings with the round’s scores.");
    expect(hostWords("de").allMarked).toBe("Alles ist bewertet. Die Punkte kommen mit dem Ergebnis der Runde in die Wertung.");
    for (const words of Object.values(HOST_WORDS)) expect(words.allMarked).not.toContain(words.next);
  });

  it("fills every placeholder it is given and leaves an unknown one as it is", () => {
    expect(fill("{n} of {max} {x}", { n: 1, max: 12 })).toBe("1 of 12 {x}");
  });
});

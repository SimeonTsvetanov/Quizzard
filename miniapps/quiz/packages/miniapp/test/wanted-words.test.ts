// The words of the files a quiz waits for (i18n/wanted.ts): every language says everything, with the numbers and names in it.
import { describe, expect, it } from "vitest";
import { LANGUAGES } from "../src/contract.ts";
import { WANTED_WORDS } from "../src/i18n/wanted.ts";
import { keepText, notFreeText, wantedText } from "../src/wanted/texts.ts";

describe("the words of the wanted files", () => {
  it("count: one file is one file, more are a number", () => {
    expect(LANGUAGES.map((lang) => [WANTED_WORDS[lang].line(1), WANTED_WORDS[lang].line(6)])).toEqual([
      ["Add the file this quiz is waiting for", "Add the 6 files this quiz is waiting for"],
      ["Добавете файла, който този куиз чака", "Добавете 6 файла, които този куиз чака"],
      ["Füge die Datei hinzu, auf die dieses Quiz wartet", "Füge die 6 Dateien hinzu, auf die dieses Quiz wartet"],
    ]);
  });

  it("name the row's place, the answer's apart from the question's", () => {
    expect(WANTED_WORDS.en.place({ type: "audio", round: 2, question: 3, isAnswer: false })).toBe("Sound · Round 2, question 3");
    for (const lang of LANGUAGES) {
      const { place } = WANTED_WORDS[lang];
      expect(place({ type: "video", round: 2, question: 3, isAnswer: true })).not.toBe(place({ type: "video", round: 2, question: 3, isAnswer: false }));
    }
  });

  it("say which part stays: both ends, one, or nothing for a whole file", () => {
    const wanted = { type: "audio", what: "The anthem" } as const;
    expect(keepText(WANTED_WORDS.en, { ...wanted, from: 65, to: 85.5 })).toBe("Keep 1:05–1:25");
    expect(keepText(WANTED_WORDS.en, { ...wanted, to: 20 })).toBe("Keep 0:00–0:20");
    expect(keepText(WANTED_WORDS.en, { ...wanted, from: 45 })).toBe("Keep from 0:45 to the end");
    expect(keepText(WANTED_WORDS.en, wanted)).toBeNull();
    expect(wantedText(WANTED_WORDS.en, { ...wanted, to: 20 })).toBe("Wanted: The anthem · keep 0:00–0:20");
    expect(wantedText(WANTED_WORDS.bg, wanted)).toBe("Търси се: The anthem");
  });

  it("say why the free clip is not there, also for a reason a newer Quizmage gave; nothing while it was not tried", () => {
    const wanted = { type: "audio", what: "The anthem", free: { file: "File:Mila Rodino.ogg" } } as const;
    expect(notFreeText(WANTED_WORDS.en, wanted)).toBeNull();
    expect(["not-found", "cannot-convert", "too-big", "asleep", "constructor"].map((freeState) => notFreeText(WANTED_WORDS.en, { ...wanted, freeState }))).toEqual([
      "No free clip was found. Add your own file.",
      "The free clip cannot be used here. Add your own file.",
      "The free clip is too big. Add your own file.",
      "No free clip was found. Add your own file.",
      "No free clip was found. Add your own file.",
    ]);
    expect(notFreeText(WANTED_WORDS.bg, { ...wanted, freeState: "not-found" })).toBe("Не намерих свободен клип. Добавете свой файл.");
  });
});

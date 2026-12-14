// The app's names as tokens of its texts (scripts/name-tokens.ts) and the sentence about the app they fill on Home,
// in the FAQ and in About (DECISIONS 2026-12-14).
import { describe, expect, it } from "vitest";
import { app as config, authorNameOf, formerNamesOf, textsOf, type AppConfig } from "../app.config.ts";
import { withLanguagesFilled } from "./languages-phrase.ts";
import { fillNames } from "./name-tokens.ts";

const raw: AppConfig = config;
const app: AppConfig = withLanguagesFilled(raw);

describe("fillNames", () => {
  it("fills the name, the former name, the day of the rename and the author in the text's language", () => {
    const text = "{name} | {formerName} | {renamedOn} | {author}";
    expect(fillNames(text, raw, "en")).toBe("Quizmage | Quizzard | 7 December 2026 | Simeon Tsvetanov");
    expect(fillNames(text, raw, "bg")).toBe("Quizmage | Quizzard | 7 декември 2026 г. | Симеон Цветанов");
    expect(fillNames(text, raw, "de")).toBe("Quizmage | Quizzard | 7. Dezember 2026 | Simeon Tsvetanov");
  });

  it("writes several former names as one phrase of the language", () => {
    expect(formerNamesOf({ formerNames: ["A", "B", "C"] }, "en")).toBe("A, B or C");
    expect(formerNamesOf({ formerNames: ["A", "B"] }, "bg")).toBe("A или B");
    expect(authorNameOf(raw, "de")).toBe(raw.author.name); // no German spelling: the name itself
  });

  it("leaves a text without tokens as it is and keeps a \"$&\" in a value", () => {
    expect(fillNames("No tokens here.", raw, "en")).toBe("No tokens here.");
    expect(fillNames("{name}!", { ...raw, name: "A$&B" }, "en")).toBe("A$&B!");
  });

  it("refuses a token the config has no value for", () => {
    expect(() => fillNames("Was {formerName}.", { ...raw, formerNames: [] }, "en")).toThrow(/NAME_TOKEN/);
    const { renamedOn, ...undated } = raw;
    expect(renamedOn).toBe("2026-12-07");
    expect(() => fillNames("On {renamedOn}.", undated, "en")).toThrow(/NAME_TOKEN/);
  });
});

describe("the texts that name the former name", () => {
  it("say the sentence about the app in each language, from the config's name, former name and author", () => {
    expect(textsOf(app, "en").about).toBe("Quizmage (formerly Quizzard) is a free pub quiz toolkit by Simeon Tsvetanov: quiz maker, random team generator, score keeper and answer sheet. No account, works offline.");
    // The tools by the Bulgarian tool pages' names ("броене на точки", content/pages/score-keeper.bg.md).
    expect(textsOf(app, "bg").about).toBe("Quizmage (по-рано Quizzard) е безплатен комплект инструменти за куиз вечери от Симеон Цветанов: създател на куизове, генератор на случайни отбори, броене на точки и лист за отговори. Без акаунт, работи офлайн.");
    expect(textsOf(app, "de").about).toBe("Quizmage (früher Quizzard) ist ein kostenloses Pub-Quiz-Toolkit von Simeon Tsvetanov: Quiz-Ersteller, Zufalls-Teamgenerator, Punktezähler und Antwortbogen. Ohne Konto, funktioniert offline.");
  });

  it("ask in each language's FAQ whether the app is the one with the former name, right after what it is", () => {
    const asked = { en: "Is Quizmage the same as Quizzard?", bg: "Quizmage същото ли е като Quizzard?", de: "Ist Quizmage dasselbe wie Quizzard?" } as const;
    for (const lang of app.languages) {
      const faq = textsOf(app, lang).faq;
      expect(faq[0]?.a, lang).toMatch(/^Quizmage \((formerly|по-рано|früher) Quizzard\) /);
      expect(faq[1]?.q, lang).toBe(asked[lang]);
      expect(faq[1]?.a, lang).toMatch(/7 December 2026|7 декември 2026 г\.|7\. Dezember 2026/);
    }
  });

  it("leaves no token unfilled in any text the build writes from", () => {
    for (const lang of app.languages) expect(JSON.stringify(textsOf(app, lang)), lang).not.toMatch(/\{(name|formerName|renamedOn|author|languages|Languages)\}/);
  });
});

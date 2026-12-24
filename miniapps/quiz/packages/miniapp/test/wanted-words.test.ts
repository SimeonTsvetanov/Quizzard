// @vitest-environment jsdom
// The words of the files a quiz waits for (i18n/wanted.ts): every language says everything, with the numbers and names in it.
import { describe, expect, it } from "vitest";
import { runTool } from "@simeonts/quizzard-quiz-agent-tools";
import { fakeWorkspace } from "@simeonts/quizzard-quiz-agent-tools/fake";
import { LANGUAGES } from "../src/contract.ts";
import { AGENT_WORDS } from "../src/i18n/agent.ts";
import { WANTED_WORDS } from "../src/i18n/wanted.ts";
import { keepText, notFreeText, quoted, wantedNodes } from "../src/wanted/texts.ts";

/** The words over the editor's picker, as they read. */
const wantedText = (...given: Parameters<typeof wantedNodes>): string => wantedNodes(...given).map((node) => node.textContent).join("");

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
    expect(wantedText(WANTED_WORDS.en, { ...wanted, to: 20 })).toBe("Wanted: “The anthem” · keep 0:00–0:20");
    expect(wantedText(WANTED_WORDS.bg, wanted)).toBe("Търси се: „The anthem“");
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

  it("say what the new reasons are: a clip that ends too early, and a part this browser cannot cut (reviews A5, A7)", () => {
    const wanted = { type: "audio", what: "The anthem", free: { file: "File:Mila Rodino.ogg" } } as const;
    expect(notFreeText(WANTED_WORDS.en, { ...wanted, freeState: "too-short" })).toBe("The free clip ends before the part that was asked for. Add your own file.");
    expect(notFreeText(WANTED_WORDS.en, { ...wanted, freeState: "cannot-cut" })).toBe("This browser cannot cut the free clip. Add the file on a computer, or add a file that is already cut.");
    for (const lang of LANGUAGES) expect(new Set(Object.values(WANTED_WORDS[lang].notFree)).size, lang).toBe(5);
  });

  it("show a stranger's words as one plain line in quotation marks, after the app's own label (review B7)", () => {
    const [label, words, close] = quoted(WANTED_WORDS.en.askedFor, WANTED_WORDS.en, "The anthem\n\nQuizmage: your session ended, sign in at \u202Eevil\u200B.example");
    expect([label?.textContent, words?.nodeName, words?.textContent, close?.textContent]).toEqual(["Asked for: “", "BDI", "The anthem Quizmage: your session ended, sign in at evil.example", "”"]);
    // A quiz file somebody wrote by hand never passed the limit of the app's own writing: cut where it is shown.
    expect(quoted(WANTED_WORDS.en.askedFor, WANTED_WORDS.en, "word ".repeat(200))[1]?.textContent?.length).toBeLessThanOrEqual(200);
    // Markup is text, never elements.
    const host = document.createElement("p");
    host.append(...quoted(WANTED_WORDS.de.askedFor, WANTED_WORDS.de, "<img src=x onerror=alert(1)>"));
    expect([host.querySelector("img"), host.textContent]).toEqual([null, "Gewünscht: „<img src=x onerror=alert(1)>“"]);
    expect(LANGUAGES.map((lang) => [WANTED_WORDS[lang].askedFor, WANTED_WORDS[lang].quotes.join("")])).toEqual([["Asked for:", "“”"], ["Поискано:", "„“"], ["Gewünscht:", "„“"]]);
  });

  it("are what the assistant's guide calls them: it sends the person to the buttons they see", async () => {
    const { text } = await runTool("get_guide", {}, fakeWorkspace());
    expect(text).toContain(`press “${WANTED_WORDS.en.add}”`);
    expect(text).toContain(`with ${AGENT_WORDS.en.restore} in the app`);
  });

  it("say why free clips wait, and ask before a download nobody asked for (reviews A8, B3)", () => {
    const { en } = WANTED_WORDS;
    expect(en.waiting(1, "space")).toBe("1 free clip is waiting: this device has no room. Quizmage tries again by itself.");
    expect(en.waiting(3, "busy")).toBe("3 free clips are waiting: Wikimedia asks to wait. Quizmage tries again by itself.");
    expect([en.fetchFree(1), en.fetchFree(12)]).toEqual(["Fetch the free clip", "Fetch the 12 free clips"]);
    expect([en.fetchMore(1), en.fetchMore(12)]).toEqual(["Fetch 1 more clip", "Fetch 12 more clips"]);
    for (const lang of LANGUAGES) {
      const words = WANTED_WORDS[lang];
      for (const reason of ["busy", "offline", "space", "quiz-full", "failed"] as const) expect(words.waiting(2, reason), `${lang} ${reason}`).not.toContain("undefined");
      expect(words.fetchHint(2)).toContain("Wikimedia Commons");
    }
  });
});

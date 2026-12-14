// The player's texts that name a button of the creator name it by the creator's own words (Moni 2026-12-14: a hint
// must never disagree with the button on show): "Leave the game?" says the quiz page's "Play" continues the game and a
// sample's "Play" starts it again; the TV tip names the player's "Open audience window". The player cannot read the
// creator's words (it is also the exported one-file quiz), so this test holds the two packages together.
import { createEnv } from "@simeonts/quizzard-quiz-player/lab";
import { beforeAll, describe, expect, it } from "vitest";
import { createTranslator, loadLanguage } from "../src/i18n/translate.ts";

const LANGS = ["en", "bg", "de"] as const;

/** The player's words in `lang`. */
function playerWords(lang: (typeof LANGS)[number]): ReturnType<typeof createEnv>["t"] {
  const file = { format: "quizzard-quiz" as const, version: 1 as const, media: [], quiz: { id: "q", name: "Q", createdAt: "2026-12-14T00:00:00.000Z", updatedAt: "2026-12-14T00:00:00.000Z", language: lang, settings: { teams: 2 }, rounds: [] } };
  return createEnv({ file, dispatch: () => undefined }).t;
}

describe("the player's texts that name the creator's buttons", () => {
  beforeAll(async () => {
    await loadLanguage("bg");
    await loadLanguage("de");
  });

  it.each(LANGS)("name them by the creator's words (%s)", (lang) => {
    const creator = createTranslator(lang);
    const player = playerWords(lang);
    expect(player("confirm.exitKept")).toContain(creator("quiz.play"));
    expect(player("confirm.exitLost")).toContain(creator("samples.play"));
    expect(creator("tips.tv")).toContain(player("control.audience"));
  });
});

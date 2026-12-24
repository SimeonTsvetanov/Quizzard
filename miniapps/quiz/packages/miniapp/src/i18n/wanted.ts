// The words of the files a quiz waits for (agents media SPEC §7) in each language of the creator. Not part of the
// creator's dictionaries: they travel with the lazy code that shows them (wanted/), so nobody's first open carries them
// (agents media PLAN fence 1) — as the words of "Connect an assistant" do (i18n/agent.ts).
import type { Lang } from "../contract.ts";

/** What is said after a file was picked for a place that waited for one. */
export interface WantedWords {
  /** The part could not be cut out: the file was taken as it is. */
  readonly whole: string;
  /** The picked file ends before the part that was asked for does. */
  readonly shorter: string;
  /** The toast with Undo after an empty place was filled. */
  readonly added: Readonly<Record<"audio" | "video", string>>;
}

/** The words in every language of the creator. */
export const WANTED_WORDS: Readonly<Record<Lang, WantedWords>> = {
  en: {
    whole: "This browser cannot cut clips. The file plays whole.",
    shorter: "The file is shorter than the part that was asked for.",
    added: { audio: "Audio added", video: "Video added" },
  },
  bg: {
    whole: "Този браузър не може да изрязва клипове. Файлът се пуска целият.",
    shorter: "Файлът е по-къс от частта, която е поискана.",
    added: { audio: "Аудиото е добавено", video: "Видеото е добавено" },
  },
  de: {
    whole: "Dieser Browser kann keine Clips zuschneiden. Die Datei wird ganz abgespielt.",
    shorter: "Die Datei ist kürzer als der gewünschte Teil.",
    added: { audio: "Ton hinzugefügt", video: "Video hinzugefügt" },
  },
};

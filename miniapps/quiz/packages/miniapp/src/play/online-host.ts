// The online host's chunk (online ARCHITECTURE §2 "Cost"; `assets/miniapp-quiz-online-host-*.js`, never precached until
// ON-10): `@simeonts/quizzard-quiz-online/host` with the words of the right answers in the game's language. Only
// host-slot.ts imports it, with `import()`. It takes the creator's own helpers (format.ts, the quiz words) here, inside
// the chunk: so the chunk reaches the quiz core through its main entry, as the creator's first open does, and the
// bundler keeps the creator's first-open chunks whole instead of cutting out the part the online host shares.
import { type OnlineExtension, onlineExtension } from "@simeonts/quizzard-quiz-online/host";
import { soloQuiz } from "@simeonts/quizzard-quiz-player/kit";
import { updateHold } from "../dom/update-hold.ts";
import { slideLabels } from "../format.ts";
import { quizWords } from "../i18n/translate.ts";
import { type HostSource, langOf } from "./host-slot.ts";

/**
 * Builds the extension of "Play online" for the quiz: the game in its language, the room server, the site's address
 * the phones join at, the words of the right answers and the update hold.
 * @param options - the creator and the quiz
 * @param rooms - the room server's origin
 */
export async function loadHost(options: HostSource, rooms: string): Promise<OnlineExtension> {
  const { app, quiz } = options;
  const words = await quizWords(quiz.language, app.context.language.get());
  const lang = langOf(quiz);
  return onlineExtension({
    quiz: soloQuiz(quiz, lang),
    rooms,
    site: new URL(import.meta.env.BASE_URL, location.origin).href.replace(/\/$/, ""),
    lang,
    labels: slideLabels(words.words, words.lang),
    holdUpdates: updateHold(app.context),
  });
}

// The eager description of the quiz creator (contract `MiniAppMeta`): the Home card, the route and
// Settings → Your data read it without loading the body.
import { LANGUAGES, type MiniAppMeta } from "./contract.ts";

/**
 * The quiz creator's meta.
 * @remarks `storage`: quizzes (and later their media files) live in the IndexedDB database
 * `quizzard-quiz` (storage/db.ts names the same one). Under the localStorage prefix only `unsaved`
 * is written: the change that was not stored yet when the page went away, moved into the database
 * at the next start (storage/rescue.ts). `quizzard-quiz-agent` holds what the inbox of "Connect an
 * assistant" keeps (storage/agent-inbox.ts), only on a device that connected one. No OPFS folder.
 */
export const meta: MiniAppMeta = {
  contract: 1,
  id: "quiz",
  name: { en: "Quizzes", bg: "Куизове", de: "Quizze" },
  // The same line as the hero tile (app.home.heroPitch); BG in Moni's own informal words (DECISIONS 2026-12-05).
  tagline: { en: "Create and play quizzes", bg: "Създавай и играй куизове", de: "Quizze erstellen und spielen" },
  icon: "miniapps/quiz.svg",
  languages: LANGUAGES,
  status: "ready",
  storage: {
    prefix: "quizzard-quiz:v1:", databases: ["quizzard-quiz", "quizzard-quiz-agent"],
    // The device's key at the relay (storage/agent-switch.ts) and a saved game's room with its host key (online game/saved.ts).
    deviceOnly: { keys: ["agent.remote"], parts: ["online"] },
  },
};

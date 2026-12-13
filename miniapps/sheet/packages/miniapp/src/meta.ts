// The eager description of the Answer sheet mini-app (contract `MiniAppMeta`): the Home card, the
// route and Settings → Your data read it without loading the body.
import { LANGUAGES, type MiniAppMeta } from "./contract.ts";

/**
 * The Answer sheet's meta.
 * @remarks `storage`: the body writes only `game` (the rounds with their answers, marks, points and
 * bonus; removed when the sheet is empty) and `hidden` (`true` while the eye blurs the answers; removed when they show)
 * under the prefix. No IndexedDB database, no OPFS folder.
 */
export const meta: MiniAppMeta = {
  contract: 1,
  id: "sheet",
  name: { en: "Answer sheet", bg: "Лист за отговори", de: "Antwortbogen" },
  tagline: { en: "Your team's answers and points, round by round", bg: "Отговорите и точките на отбора, рунд по рунд", de: "Antworten und Punkte deines Teams, Runde für Runde" },
  icon: "miniapps/sheet.svg",
  languages: LANGUAGES,
  status: "ready",
  storage: { prefix: "quizzard-sheet:v1:" },
};

import { playedRounds } from "@simeonts/quizzard-quiz-core/play";
import type { GameState } from "../game/state.ts";
import { h } from "../render/h.ts";
import { icon } from "../render/icons.ts";
import type { PlayEnv, ViewEntry } from "./context.ts";
import { brand } from "../ui/brand.ts";
import { primaryFace } from "../ui/primary-face.ts";
import { heading, kicker, viewRoot } from "./parts.ts";

/** Where the button's words go while the hint's sentence is split around them. */
const SLOT = "\u0000";

/**
 * The hint under the title, naming the main button by its own words (Moni 2026-12-14: it said "Next" over "Start").
 * Where the bar is too narrow for those words and the button shows its mark alone (ui/bar-words.ts: 320 px, and 340 px
 * in Bulgarian, with ✕ in the bar), the hint shows that mark in their place (styles/views.css) and keeps the words, with
 * their quotes, for a screen reader.
 * @param env - the words
 * @param state - the game on its title screen
 */
function startHint(env: PlayEnv, state: GameState): HTMLElement {
  // The face of the uncovered stage: a view drawn under a black screen or a break (a new language, the heroes arriving)
  // is not drawn again when the cover lifts, and the hint is only seen then.
  const face = primaryFace({ ...state, curtain: null });
  const [before = "", after = ""] = env.t("title.start", { button: SLOT }).split(SLOT);
  // The quotes belong to the words: a mark stands without them.
  const open = /[„“"]$/u.exec(before)?.[0] ?? "";
  const close = /^[“”"]/u.exec(after)?.[0] ?? "";
  return h("p", { class: "qp-hint" },
    before.slice(0, before.length - open.length),
    h("span", { class: "qp-hint-words" }, `${open}${env.t(face.label)}${close}`),
    h("span", { class: "qp-hint-mark", "aria-hidden": "true" }, icon(face.icon)),
    after.slice(close.length));
}

/** The title screen: the quiz's name and its size, before anything starts. */
export const titleView: ViewEntry = {
  id: "title",
  tile: ({ env }) => ({ mark: env.t("menu.start"), name: env.t("menu.start") }),
  stage: ({ env, state, canEdit }) => {
    const { quiz } = env.file;
    // The tiebreak is not a round of the game: it may never be played.
    const playable = playedRounds(quiz).filter((round) => round.questions.length > 0);
    const questions = playable.reduce((sum, round) => sum + round.questions.length, 0);
    const summary = questions === 0
      ? env.t("title.empty")
      : env.t("title.summary", { rounds: env.t("title.rounds", { count: playable.length }), questions: env.t("title.questions", { count: questions }) });
    const root = viewRoot("title",
      h("div", { class: "qp-title-glow", "aria-hidden": "true" }),
      brand(env, "hero"),
      kicker(env.t("title.kicker")),
      heading(quiz.name.trim() === "" ? env.t("title.unnamed") : quiz.name, "qp-title-name"),
      h("p", { class: "qp-title-summary" }, summary));
    // Words for a mouse, a finger and a clicker alike: a phone has no Space key (D-12 of the 2026-12-11 audit).
    if (canEdit) root.append(startHint(env, state));
    return { element: root };
  },
};

// Builds what stays the same for a whole game (views/context.ts `PlayEnv`): the quiz, its language's
// words, the registries and the way to make a move.
import { NUMBER_DECIMALS, type QuizFile } from "@simeonts/quizzard-quiz-core/play";
import type { PlayerExtension } from "./extension.ts";
import type { Random } from "./game/cast.ts";
import { EXTENSIBLE } from "./game/extensible.ts";
import type { GameAction } from "./game/state.ts";
import { type Cast, createCast } from "./hero-cast.ts";
import { type Lang, type Translate, createTranslator, playerLang } from "./i18n/translate.ts";
import { answerSlides } from "./render/answers/index.ts";
import { roundSlides } from "./render/rounds/index.ts";
import { kindSlides } from "./render/kinds/index.ts";
import { type SlideLabels, createStageRegistries } from "./render/registry.ts";
import type { OpenDialog, PlayEnv } from "./views/context.ts";
import { createViews } from "./views/index.ts";

/**
 * A number as people write it in a language (a decimal comma in Bulgarian).
 * @param value - the number
 * @param lang - the language
 */
export function numberText(value: number, lang: Lang): string {
  return new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(value);
}

/**
 * The words of a slide in the player's language.
 * @param t - the translator
 * @param lang - the language, for the numbers
 */
export function stageLabels(t: Translate, lang: Lang): SlideLabels {
  return {
    trueText: t("slide.true"),
    falseText: t("slide.false"),
    formatNumber: (value) => new Intl.NumberFormat(lang, { maximumFractionDigits: NUMBER_DECIMALS, useGrouping: "min2" }).format(value),
    // From a minute up, whole and half minutes read as minutes: "5 min", "1.5 min" — not "300 s" (Moni 2026-11-26).
    seconds: (count) => (count >= 60 && count % 30 === 0 ? t("unit.minutes", { n: (count / 60).toLocaleString(lang, { maximumFractionDigits: 1 }) }) : t("unit.seconds", { n: numberText(count, lang) })),
    points: (count) => t("unit.points", { count, n: numberText(count, lang) }),
    roundTask: (kind) => (kind === "laugh" ? t("task.laughTask") : undefined),
    emptyPrompt: t("slide.emptyPrompt"),
    emptyAnswer: t("slide.emptyAnswer"),
    answer: t("slide.answer"),
    unsupported: t("slide.unsupported"),
    round: t("round.word"),
    of: (now, total) => t("count.of", { n: now, total }),
    media: { missing: t("media.missing"), zoom: t("media.zoom"), zoomKey: "Z", play: t("media.play"), pause: t("media.pause"), restart: t("media.restart"), tapToPlay: t("media.tap") },
    special: {
      write: (count) => t("special.write", { count }),
      over: (count) => t("special.over", { count }),
      accepted: t("special.accepted"),
      more: (count) => t("special.more", { n: numberText(count, lang) }),
      oneDigit: t("special.oneDigit"),
      codeDigit: (n) => t("special.codeDigit", { n }),
      pyramid: (n, total) => t("special.pyramid", { n, total }),
      safe: (n, total) => t("special.safe", { n, total }),
    },
  };
}

/** Inputs of {@link createEnv}. */
export interface EnvOptions {
  readonly file: QuizFile;
  readonly dispatch: (action: GameAction) => void;
  readonly mediaUrl?: ((id: string) => string | null) | undefined;
  /** Where the logo on the stage leads; left out = it is no link (inside the app). */
  readonly homeUrl?: string | undefined;
  /** This window's heroes (hero-cast.ts); left out = a game without heroes. */
  readonly cast?: Cast | undefined;
  /** Opens a dialog over the player; the host's window only. */
  readonly openDialog?: OpenDialog | undefined;
  /** Random numbers in [0, 1) for the heroes drawn in this window; left out = `Math.random`. */
  readonly random?: Random | undefined;
  /** Shares the result's text; the host's window only, where the page can share. */
  readonly share?: ((text: string) => void) | undefined;
}

/**
 * The fixed parts of a game of a quiz, in the quiz's language (English when the player lacks it).
 * @param options - the quiz, how a move is made, where its media files are, its heroes, its dialogs, its random numbers and its share
 */
export function createEnv({ file, dispatch, mediaUrl, homeUrl, cast, openDialog, random, share }: EnvOptions): PlayEnv {
  const lang = playerLang(file.quiz.language);
  const t = createTranslator(lang);
  const entries = new Map(file.media.map((entry) => [entry.id, entry]));
  return {
    file,
    entryOf: (id) => entries.get(id),
    lang,
    t,
    labels: stageLabels(t, lang),
    parts: createStageRegistries(kindSlides, answerSlides, roundSlides),
    views: createViews(),
    dispatch,
    number: (value) => numberText(value, lang),
    cast: cast ?? createCast(undefined),
    random: random ?? Math.random,
    ...(mediaUrl ? { mediaUrl } : {}),
    ...(homeUrl === undefined ? {} : { homeUrl }),
    ...(openDialog ? { openDialog } : {}),
    ...(share ? { share } : {}),
  };
}

/**
 * The fixed parts of a game with a player's extension (online ARCHITECTURE §2): the views as it wraps them, and the
 * extension itself for the views that read it. Kept apart from {@link createEnv} so the exported page, where
 * `EXTENSIBLE` is false and nobody calls this, carries none of it.
 * @param env - what {@link createEnv} built
 * @param extension - the extension; left out = `env` as it is
 */
export function withExtension(env: PlayEnv, extension: PlayerExtension | undefined): PlayEnv {
  if (!EXTENSIBLE || !extension) return env;
  return { ...env, views: extension.views ? extension.views(env.views) : env.views, extension };
}

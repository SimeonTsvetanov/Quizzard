// "Play a sample quiz" (lazy: loaded with the first press, with the samples and core's draft reader): a sheet of
// the ready-made quizzes, the app's language first; a sample is played at once without a copy in the library
// (route `sample`), or "Make my own copy" adds an editable copy and opens it.
import { type Quiz, sequentialIds, totals } from "@simeonts/quizzard-quiz-core";
import { freeName } from "../app/library-load.ts";
import type { App } from "../app/state.ts";
import { LANGUAGES, type Lang } from "../contract.ts";
import { type Sheet, type SheetItem, openSheet } from "../dom/sheet.ts";
import { wholeMinutes } from "../format.ts";
import { quizWords } from "../i18n/translate.ts";
import { SAMPLES_BG } from "../samples/bg.ts";
import { SAMPLES_DE } from "../samples/de.ts";
import { SAMPLES_EN } from "../samples/en.ts";
import { type Sample, sampleQuiz, samplesFor } from "../samples/sample.ts";
import { takeGame } from "../storage/game.ts";
import { withRules } from "./round-rules.ts";

/** The samples written in each language (each language its own, not translations of each other). */
const SAMPLES_OF: Readonly<Record<Lang, readonly Sample[]>> = { en: SAMPLES_EN, bg: SAMPLES_BG, de: SAMPLES_DE };

/** Every sample, in the order of the languages (English first); {@link listOffers} puts those of the app's language first. */
export const SAMPLES: readonly Sample[] = LANGUAGES.flatMap((lang) => SAMPLES_OF[lang]);

/** A sample with its quiz as it is listed: name and size only, without its language's words. */
export interface Offer {
  readonly sample: Sample;
  readonly quiz: Quiz;
}

/**
 * The quiz of a sample for the sheet's list: its name and size need no words of its language, so no other language's
 * dictionary is loaded (an English or Bulgarian visitor never fetches the German one for the list). The rules texts
 * and the tiebreak's name come with {@link buildQuiz} once the sample is played or copied.
 */
function listedQuiz(app: App, sample: Sample): Quiz | undefined {
  return sampleQuiz(sample, { now: new Date().toISOString(), env: { ...app.env, ids: sequentialIds(`${sample.id}-`) }, tiebreakName: app.t("tiebreak.name"), keepsId: true });
}

/**
 * The quiz of a sample, with its special rounds' rules text and its tiebreak named in its own language.
 * @param isCopy - a copy gets random ids and its own quiz id; a played sample counting ones and the sample's id
 */
async function buildQuiz(app: App, sample: Sample, isCopy: boolean): Promise<Quiz | undefined> {
  const { words } = await quizWords(sample.language, app.lang);
  const env = isCopy ? app.env : { ...app.env, ids: sequentialIds(`${sample.id}-`) };
  const quiz = sampleQuiz(sample, { now: new Date().toISOString(), env, tiebreakName: words("tiebreak.name"), keepsId: !isCopy });
  if (!quiz) return undefined;
  return { ...quiz, rounds: await withRules(app, quiz.rounds, sample.language) };
}

/** "2 rounds · 14 questions · 12 min" of a sample. */
function metaOf(app: App, quiz: Quiz): string {
  const { t } = app;
  const size = totals(quiz, app.env.registries);
  return t("samples.meta", { rounds: t("count.rounds", { count: size.rounds }), questions: t("count.questions", { count: size.questions }), minutes: t("count.minutes", { count: wholeMinutes(size.seconds) }) });
}

/**
 * Opens a sample as the quiz on show, for the `sample` route (the Play screen): nothing is stored.
 * @param app - the mounted creator
 * @param id - the sample's id
 * @returns `false` when there is no such sample
 */
export async function openSample(app: App, id: string): Promise<boolean> {
  const sample = SAMPLES.find((one) => one.id === id);
  const quiz = sample ? await buildQuiz(app, sample, false) : undefined;
  if (!quiz) return false;
  await app.saver.flush();
  app.current = { quiz, media: [] };
  app.media.hold(quiz.id, new Map());
  app.view.lastRound = null;
  return true;
}

/** "Play": the stage at once, a new game every time (a reload of the stage continues it). */
function play(app: App, sample: Sample): void {
  takeGame(app.context.storage.prefs, sample.id);
  app.go({ screen: "sample", quiz: sample.id });
}

/** "Make my own copy": an editable copy in the library, under a name no quiz has yet, opened. */
async function copy(app: App, sample: Sample): Promise<void> {
  const { t } = app;
  const made = await buildQuiz(app, sample, true);
  if (!made) return;
  const quiz = { ...made, name: freeName(app, made.name) };
  try {
    await app.store.put(quiz);
  } catch {
    app.context.shell.toast(t("notSaved"), { tone: "error" });
    return;
  }
  app.context.storage.notifySaved();
  app.context.shell.toast(t("samples.copied", { name: quiz.name }));
  if (!app.signal.aborted) app.go({ screen: "quiz", quiz: quiz.id }, "push", "[data-play-quiz]");
}

/** What the sheet shows of one sample: what it holds, "Make my own copy" and "Play". */
function offerView(app: App, { sample, quiz }: Offer): Parameters<Sheet["show"]>[0] {
  const { t } = app;
  return {
    title: quiz.name,
    titleLang: sample.language,
    text: t("samples.pickText", { meta: metaOf(app, quiz) }),
    items: [],
    isStacked: true,
    actions: [
      { label: t("samples.copy"), hook: "data-sample-copy", run: () => { void copy(app, sample); return undefined; } },
      { label: t("samples.play"), hook: "data-sample-play", isPrimary: true, run: () => { play(app, sample); return undefined; } },
    ],
  };
}

/**
 * The samples with their quizzes: those in the app's language first, then every other language's. Only the app's
 * language is used: a sample's own words load when it is opened.
 * @param app - the mounted creator
 */
export function listOffers(app: App): readonly Offer[] {
  return samplesFor(SAMPLES, app.lang).flatMap((sample): Offer[] => {
    const quiz = listedQuiz(app, sample);
    return quiz ? [{ sample, quiz }] : [];
  });
}

/**
 * "3 rounds · 15 questions · 9 min" of a sample, its language first when that is not the app's.
 * @param app - the mounted creator
 * @param offer - the sample
 */
export function offerSize(app: App, { sample, quiz }: Offer): string {
  const size = metaOf(app, quiz);
  return sample.language === app.lang ? size : `${app.t(`samples.inLanguage.${sample.language}`)} · ${size}`;
}

/** Whether a sheet may open: the creator is there, and no sheet of an earlier press. */
function mayOpen(app: App): boolean {
  return !app.signal.aborted && app.host.querySelector("[data-sheet]") === null;
}

/**
 * Opens one sample: play it, or make an own copy.
 * @param app - the mounted creator
 * @param offer - the sample
 */
export function openOffer(app: App, offer: Offer): void {
  if (mayOpen(app)) openSheet({ host: app.host, closeLabel: app.t("menu.close"), ...offerView(app, offer) });
}

/**
 * Opens the sheet of all sample quizzes.
 * @param app - the mounted creator
 */
export function openSamples(app: App): void {
  const { t } = app;
  if (!mayOpen(app)) return;
  const items = listOffers(app).map((offer): SheetItem => ({
    label: offer.quiz.name, lang: offer.sample.language, detail: offerSize(app, offer), icon: "deck", hook: "data-sample",
    run: () => { sheet.show(offerView(app, offer)); return "stay"; },
  }));
  const sheet = openSheet({ host: app.host, title: t("samples.title"), text: t("samples.text"), items, closeLabel: t("menu.close") });
}

// The stage probe's quiz (e2e build only: app/test/probe/stage.html): one question for every slide that can be on the
// stage while the phones answer — the fullest of each kind, up to the format's longest texts — in bg, en and de, and the
// Golden pyramid of the owner's photos (2026-12-27). Plain data; the spec picks a slide by its id.
import { MAX_OPTIONS, OPTION_TEXT_MAX, PROMPT_MAX } from "@simeonts/quizzard-quiz-core";
import type { Answer, MediaEntry, Question, QuizFile, Round } from "@simeonts/quizzard-quiz-core/play";

/** The languages the probe speaks. */
export type ProbeLang = "en" | "bg" | "de";

/** The files of the media slides: the page's entry gives their addresses (app/test/probe/stage.ts). */
export const MEDIA_IDS = ["wide", "tall", "panorama", "video", "audio"] as const;
export type MediaId = (typeof MEDIA_IDS)[number];

const TEXTS = {
  bg: {
    pyramid: ["Кой е единственият континент, чиято средна надморска височина надвишава 2000 метра?", "Назовете 2 от трите филма, спечелили по 11 награди „Оскар“ в периода до 2025 г.", "Назовете 3 от четирите планети в Слънчевата система, които имат система от пръстени.", "Назовете 4 от петте държави, домакини на летните олимпийски игри между 2000 и 2016 г."],
    pyramidName: "Златна пирамида", safeName: "Сейфът на професора", standard: "История и география на Балканите",
    short: "Коя планета е най-близо до Слънцето?",
    long: "Известният изобретател представя пред Кралското дружество уред, с който два отдалечени града за първи път разговарят в реално време, а присъстващите журналисти наричат демонстрацията противоконституционствувателствувание. ",
    note: "1 за изобретателя, 2 за града, 3 за двете заедно и още една за годината",
    options: ["Меркурий", "Венера", "Земята", "Марс", "Юпитер", "Сатурн", "Уран", "Нептун"],
    option: "Споразумението между Великите сили за противоминните заграждения в протоците, подписано на тържествена церемония през есента",
  },
  en: {
    pyramid: ["Which is the only continent whose average height above sea level is more than 2000 metres?", "Name 2 of the three films that won 11 Academy Awards each in the years up to 2025.", "Name 3 of the four planets of the Solar System that have a system of rings.", "Name 4 of the five countries that hosted the Summer Olympic Games between 2000 and 2016."],
    pyramidName: "Golden pyramid", safeName: "The professor’s safe", standard: "History and geography of the Balkans",
    short: "Which planet is closest to the Sun?",
    long: "The famous inventor shows the Royal Society a device with which two distant cities speak to each other for the first time, and the journalists in the room call the demonstration an act of antidisestablishmentarianism. ",
    note: "1 for the inventor, 2 for the city, 3 for both and one more for the year",
    options: ["Mercury", "Venus", "Earth", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune"],
    option: "The agreement between the Great Powers on the mine barriers in the Straits, signed at a solemn ceremony in the autumn of 1915",
  },
  de: {
    pyramid: ["Welcher Kontinent hat als einziger eine durchschnittliche Höhe von mehr als 2000 Metern über dem Meeresspiegel?", "Nennt 2 der drei Filme, die bis 2025 jeweils 11 Oscars gewonnen haben.", "Nennt 3 der vier Planeten des Sonnensystems, die ein Ringsystem haben.", "Nennt 4 der fünf Länder, in denen zwischen 2000 und 2016 Olympische Sommerspiele stattfanden."],
    pyramidName: "Goldene Pyramide", safeName: "Der Tresor des Professors", standard: "Geschichte und Geografie des Balkans",
    short: "Welcher Planet ist der Sonne am nächsten?",
    long: "Der berühmte Erfinder zeigt der Königlichen Gesellschaft ein Gerät, mit dem zwei weit entfernte Städte zum ersten Mal miteinander sprechen, und die Journalisten nennen es ein Donaudampfschifffahrtsgesellschaftswunder. ",
    note: "1 für den Erfinder, 2 für die Stadt, 3 für beides und noch einer für das Jahr",
    options: ["Merkur", "Venus", "Erde", "Mars", "Jupiter", "Saturn", "Uranus", "Neptun"],
    option: "Das Abkommen der Großmächte über die Minensperren in den Meerengen, unterzeichnet bei einer feierlichen Zeremonie im Herbst",
  },
} as const;

type Texts = (typeof TEXTS)[ProbeLang];

/** A text repeated up to the most characters a field takes. */
const upTo = (text: string, max: number): string => text.repeat(Math.ceil(max / text.length)).slice(0, max).trim();

const choice = (options: readonly string[]): Answer => ({ type: "choice", options: options.map((text, index) => ({ id: `o${String(index + 1)}`, text })), correct: ["o1"] });
const OPEN: Answer = { type: "open", text: "42" };

/** The standard round's questions: kinds, answers and lengths; each one's id names its slide. */
function standardQuestions(t: Texts): Question[] {
  const long = upTo(t.long, PROMPT_MAX);
  const longOptions = (count: number): Answer => choice(t.options.slice(0, count).map((name) => `${name}: ${t.option}`.slice(0, OPTION_TEXT_MAX)));
  const text = (id: string, prompt: string, answer: Answer): Question => ({ id, kind: "text", prompt, answer });
  const withMedia = (id: string, kind: string, media: MediaId, prompt: string, answer: Answer): Question => ({ id, kind, prompt, answer, media: { id: media } });
  return [
    text("open", t.short, OPEN), { ...text("open-long", long, OPEN), points: { value: 1, note: t.note } }, text("number-long", long, { type: "number", value: 1989 }),
    text("true-false", t.short, { type: "trueFalse", correct: true }), text("true-false-long", long, { type: "trueFalse", correct: true }),
    text("choice-2", t.short, choice(t.options.slice(0, 2))), text("choice-4", t.short, choice(t.options.slice(0, 4))), text("choice-6", t.short, choice(t.options.slice(0, 6))),
    text("choice-8", t.short, choice(t.options)), { ...text("choice-8-long", long, longOptions(MAX_OPTIONS)), points: { value: 1, note: t.note } },
    withMedia("picture", "picture", "wide", t.short, OPEN), withMedia("picture-choice-4", "picture", "wide", t.short, choice(t.options.slice(0, 4))),
    withMedia("picture-choice-8-long", "picture", "wide", long, longOptions(MAX_OPTIONS)), withMedia("tall-choice-4-long", "picture", "tall", long, longOptions(4)),
    withMedia("panorama-choice-8", "picture", "panorama", t.short, choice(t.options)), withMedia("video-choice-4", "video", "video", t.short, choice(t.options.slice(0, 4))),
    withMedia("video-long", "video", "video", long, OPEN), withMedia("audio-choice-8", "audio", "audio", t.short, choice(t.options)), withMedia("audio-long", "audio", "audio", long, OPEN),
  ];
}

const DEFAULTS = { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "open" };

/** Every round of the probe's quiz. */
function rounds(t: Texts): Round[] {
  const list = (id: string, prompt: string): Question => ({ id, kind: "text", prompt, answer: { type: "list", items: ["1", "2", "3", "4"] } });
  const digit = (n: number, prompt: string): Question => ({ id: `safe-${String(n)}`, kind: "text", prompt, answer: { type: "digit", digit: n } });
  return [
    { id: "standard", kind: "standard", name: t.standard, defaults: DEFAULTS, questions: standardQuestions(t) },
    { id: "pyramid", kind: "pyramid", name: t.pyramidName, defaults: DEFAULTS, questions: t.pyramid.map((prompt, index) => list(`p${String(index + 1)}`, prompt)) },
    { id: "pyramid-long", kind: "pyramid", name: t.pyramidName, defaults: DEFAULTS, questions: [1, 2, 3, 4].map((n) => list(`l${String(n)}`, upTo(t.long, PROMPT_MAX))) },
    { id: "safe", kind: "safe", name: t.safeName, defaults: { ...DEFAULTS, answerType: "digit" }, data: { bonus: 10 }, questions: [digit(1, t.short), digit(2, upTo(t.long, PROMPT_MAX)), digit(3, t.short), digit(4, t.short), digit(5, t.short)] },
  ];
}

/** The files' descriptions: their shapes decide where the slide puts them. */
const MEDIA: readonly MediaEntry[] = [
  { id: "wide", type: "image", mime: "image/jpeg", name: "wide.jpg", bytes: 1, width: 1600, height: 900 },
  { id: "tall", type: "image", mime: "image/png", name: "tall.png", bytes: 1, width: 600, height: 1200 },
  { id: "panorama", type: "image", mime: "image/jpeg", name: "panorama.jpg", bytes: 1, width: 2400, height: 600 },
  { id: "video", type: "video", mime: "video/webm", name: "clip.webm", bytes: 1, width: 640, height: 360, seconds: 3 },
  { id: "audio", type: "audio", mime: "audio/mpeg", name: "clip.mp3", bytes: 1, seconds: 3 },
];

/**
 * Returns the probe's quiz in a language.
 * @param lang - the language
 */
export function stageFile(lang: ProbeLang): QuizFile {
  const at = "2026-12-27T00:00:00.000Z";
  return { format: "quizzard-quiz", version: 1, media: [...MEDIA], quiz: { id: "stage-probe", name: "Stage probe", createdAt: at, updatedAt: at, language: lang, settings: { teams: 2 }, rounds: rounds(TEXTS[lang]) } };
}

/** The team names of the online screens on paper (a 40-character one among them); more teams get a number. */
const NAMES = ["Мони", "Умните глави", "Последните в класирането, първи на бара!", "MishiMaus", "Бирени детективи"];

/**
 * Returns the name of a team of the probe.
 * @param index - its place, from 0
 */
export const teamName = (index: number): string => NAMES[index] ?? `Отбор номер ${String(index + 1)}`;

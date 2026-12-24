// The words of the files a quiz waits for (agents media SPEC §7) in each language of the creator. Not part of the
// creator's dictionaries: they travel with the lazy code that shows them (wanted/), so nobody's first open carries them
// (agents media PLAN fence 1) — as the words of "Connect an assistant" do (i18n/agent.ts). A text with a number or a name
// in it is a function: each language counts and orders words its own way.
import type { FreeState } from "@simeonts/quizzard-quiz-core/wanted";
import type { ClipWait } from "../wanted/queue.ts";
import type { Lang } from "../contract.ts";

/** What a wanted file is, as the rows call it. */
type ClipType = "audio" | "video";

/** Where a row's file goes, in numbers from 1. */
export interface RowPlace {
  readonly type: ClipType;
  readonly round: number;
  readonly question: number;
  /** The file is the one shown with the answer. */
  readonly isAnswer: boolean;
}

/** The words of the quiz screen's line, the sheet "Files to add" and the editor's "Wanted: …". */
export interface WantedWords {
  /** The quiz screen's one loud line, for `count` files. */
  readonly line: (count: number) => string;
  /** Its button. */
  readonly add: string;
  /** Under the line while files are read, cut and stored. */
  readonly adding: (count: number) => string;
  /** Under the line while free clips are fetched. */
  readonly fetching: (count: number) => string;
  /** Under the line while free clips wait to be tried again by themselves, with why. */
  readonly waiting: (count: number, reason: Exclude<ClipWait, "tap">) => string;
  /** Under the line while free clips wait for the person's yes: nothing is downloaded before it. */
  readonly fetchHint: (count: number) => string;
  /** The button that says yes, the first time… */
  readonly fetchFree: (count: number) => string;
  /** …and once this visit has fetched its share of clips. */
  readonly fetchMore: (count: number) => string;
  /** The sheet's title. */
  readonly title: string;
  readonly all: string;
  readonly allHint: string;
  /** A row's own place: "Sound · Round 2, question 3". */
  readonly place: (place: RowPlace) => string;
  /** The part of the file that stays, as times. */
  readonly keep: (from: string, to: string) => string;
  /** The same when only its start is given. */
  readonly keepFrom: (from: string) => string;
  readonly pick: string;
  readonly listen: string;
  /** The other face of `listen`, while the clip plays. */
  readonly stop: string;
  readonly recut: string;
  readonly off: string;
  /** Which part of the picked file the clip is. */
  readonly cutTo: (from: string, to: string) => string;
  /** A picked file that fits no row by its name. */
  readonly ask: (name: string) => string;
  /** The way past it: the file is not used. */
  readonly skip: string;
  /** Picked files no question waits for. */
  readonly unfit: (names: readonly string[]) => string;
  /** A row whose file comes after another one's. */
  readonly inLine: string;
  readonly cutting: (percent: number) => string;
  /** How many rows have their file. */
  readonly progress: (done: number, total: number) => string;
  readonly allDone: string;
  /** Said once the work is over while the sheet is closed. */
  readonly added: (count: number) => string;
  /** The same for files that did not get in. */
  readonly notAdded: (count: number) => string;
  /** The part could not be cut out: the file was taken as it is. */
  readonly whole: string;
  /** The picked file ends before the part that was asked for does. */
  readonly shorter: string;
  /** A long free clip of which no part was asked for: only its first minute was taken. */
  readonly firstMinute: string;
  /** Before the words a file was asked for with, which an assistant or a stranger's quiz file wrote. */
  readonly askedFor: string;
  /** The quotation marks those words stand in: the opening and the closing one. */
  readonly quotes: readonly [string, string];
  /** Undo found nothing to take back: the place was changed since. */
  readonly notUndone: string;
  /** The free clip that was tried first cannot be had: it is the person's turn. */
  readonly notFree: Readonly<Record<FreeState, string>>;
  /** The question asks for another file than the one the picked file was cut for. */
  readonly asksAnother: string;
  /** "Take off" on a row whose place got another file since, in the editor. */
  readonly notTakenOff: string;
  /** The toast with Undo after a file that was put in ended the wait for another one. */
  readonly noLongerWanted: string;
  /** The toast with Undo after an empty place was filled in the editor. */
  readonly filled: Readonly<Record<ClipType, string>>;
  /** The label of the editor's line over the picker. */
  readonly wanted: string;
}

/** The words in every language of the creator. */
export const WANTED_WORDS: Readonly<Record<Lang, WantedWords>> = {
  en: {
    line: (count) => (count === 1 ? "Add the file this quiz is waiting for" : `Add the ${String(count)} files this quiz is waiting for`),
    add: "Add files",
    adding: (count) => (count === 1 ? "Adding 1 file…" : `Adding ${String(count)} files…`),
    fetching: (count) => (count === 1 ? "Fetching 1 free clip…" : `Fetching ${String(count)} free clips…`),
    waiting: (count, reason) => `${count === 1 ? "1 free clip is waiting" : `${String(count)} free clips are waiting`}: ${({
      busy: "Wikimedia asks to wait",
      offline: "there is no connection",
      space: "this device has no room",
      "quiz-full": "this quiz has no room for more files",
      failed: "something went wrong",
    })[reason]}. Quizmage tries again by itself.`,
    fetchHint: (count) => (count === 1 ? "This quiz names 1 free clip on Wikimedia Commons. Nothing is downloaded until you say so." : `This quiz names ${String(count)} free clips on Wikimedia Commons. Nothing is downloaded until you say so.`),
    fetchFree: (count) => (count === 1 ? "Fetch the free clip" : `Fetch the ${String(count)} free clips`),
    fetchMore: (count) => (count === 1 ? "Fetch 1 more clip" : `Fetch ${String(count)} more clips`),
    title: "Files to add",
    all: "Choose all at once",
    allHint: "Pick them together; Quizmage matches them by name. Use files you have the right to use.",
    place: ({ type, round, question, isAnswer }) => `${type === "audio" ? "Sound" : "Video"} · Round ${String(round)}, ${isAnswer ? "answer to question" : "question"} ${String(question)}`,
    keep: (from, to) => `Keep ${from}–${to}`,
    keepFrom: (from) => `Keep from ${from} to the end`,
    pick: "Choose file",
    listen: "Listen",
    stop: "Stop",
    recut: "Change the cut",
    off: "Take off",
    cutTo: (from, to) => `cut to ${from}–${to}`,
    ask: (name) => `Which question is “${name}” for?`,
    skip: "Skip this file",
    unfit: (names) => (names.length === 1 ? `No question waits for “${names.join("")}”.` : `No question waits for these files: ${names.map((name) => `“${name}”`).join(", ")}.`),
    inLine: "Waiting its turn…",
    cutting: (percent) => `Cutting… ${String(percent)} %`,
    progress: (done, total) => `${String(done)} of ${String(total)} added`,
    allDone: "All files are in place.",
    added: (count) => (count === 1 ? "1 file added" : `${String(count)} files added`),
    notAdded: (count) => (count === 1 ? "1 file was not added. “Add files” says why." : `${String(count)} files were not added. “Add files” says why.`),
    whole: "This browser cannot cut clips. The file plays whole.",
    shorter: "The file is shorter than the part that was asked for.",
    firstMinute: "Only the first minute of the free clip was taken.",
    askedFor: "Asked for:",
    quotes: ["“", "”"],
    notUndone: "Nothing was undone: this place has changed since.",
    notFree: {
      "not-found": "No free clip was found. Add your own file.",
      "cannot-convert": "The free clip cannot be used here. Add your own file.",
      "too-big": "The free clip is too big. Add your own file.",
      "too-short": "The free clip ends before the part that was asked for. Add your own file.",
      "cannot-cut": "This browser cannot cut the free clip. Add the file on a computer, or add a file that is already cut.",
    },
    asksAnother: "The question asks for another file now. Choose the file again.",
    notTakenOff: "Another file is here now, so nothing was taken off. Change it in the question.",
    noLongerWanted: "The question no longer waits for a file",
    filled: { audio: "Audio added", video: "Video added" },
    wanted: "Wanted:",
  },
  bg: {
    line: (count) => (count === 1 ? "Добавете файла, който този куиз чака" : `Добавете ${String(count)} файла, които този куиз чака`),
    add: "Добави файлове",
    adding: (count) => (count === 1 ? "Добавя се 1 файл…" : `Добавят се ${String(count)} файла…`),
    fetching: (count) => (count === 1 ? "Тегля 1 свободен клип…" : `Тегля ${String(count)} свободни клипа…`),
    waiting: (count, reason) => `${count === 1 ? "1 свободен клип чака" : `${String(count)} свободни клипа чакат`}: ${({
      busy: "Wikimedia моли да изчакаме",
      offline: "няма връзка",
      space: "на това устройство няма място",
      "quiz-full": "в този куиз няма място за още файлове",
      failed: "нещо се обърка",
    })[reason]}. Quizmage ще опита отново сам.`,
    fetchHint: (count) => (count === 1 ? "Този куиз посочва 1 свободен клип от Wikimedia Commons. Нищо не се тегли, докато не кажете." : `Този куиз посочва ${String(count)} свободни клипа от Wikimedia Commons. Нищо не се тегли, докато не кажете.`),
    fetchFree: (count) => (count === 1 ? "Изтегли свободния клип" : `Изтегли ${String(count)} свободни клипа`),
    fetchMore: (count) => (count === 1 ? "Изтегли още 1 клип" : `Изтегли още ${String(count)} клипа`),
    title: "Файлове за добавяне",
    all: "Избери всички наведнъж",
    allHint: "Изберете ги заедно; Quizmage ги разпределя по име. Използвайте файлове, които имате право да ползвате.",
    place: ({ type, round, question, isAnswer }) => `${type === "audio" ? "Звук" : "Видео"} · Рунд ${String(round)}, ${isAnswer ? "отговорът на въпрос" : "въпрос"} ${String(question)}`,
    keep: (from, to) => `Остава ${from}–${to}`,
    keepFrom: (from) => `Остава от ${from} до края`,
    pick: "Избери файл",
    listen: "Чуй",
    stop: "Спри",
    recut: "Промени изрязването",
    off: "Махни",
    cutTo: (from, to) => `изрязано ${from}–${to}`,
    ask: (name) => `За кой въпрос е „${name}“?`,
    skip: "Пропусни този файл",
    unfit: (names) => (names.length === 1 ? `Никой въпрос не чака „${names.join("")}“.` : `Никой въпрос не чака тези файлове: ${names.map((name) => `„${name}“`).join(", ")}.`),
    inLine: "Чака реда си…",
    cutting: (percent) => `Изрязвам… ${String(percent)} %`,
    progress: (done, total) => `Добавени: ${String(done)} от ${String(total)}`,
    allDone: "Всички файлове са на място.",
    added: (count) => (count === 1 ? "Добавен е 1 файл" : `Добавени са ${String(count)} файла`),
    notAdded: (count) => (count === 1 ? "1 файл не беше добавен. „Добави файлове“ казва защо." : `${String(count)} файла не бяха добавени. „Добави файлове“ казва защо.`),
    whole: "Този браузър не може да изрязва клипове. Файлът се пуска целият.",
    shorter: "Файлът е по-къс от частта, която е поискана.",
    firstMinute: "Взета е само първата минута от свободния клип.",
    askedFor: "Поискано:",
    quotes: ["„", "“"],
    notUndone: "Нищо не беше върнато: това място е променено оттогава.",
    notFree: {
      "not-found": "Не намерих свободен клип. Добавете свой файл.",
      "cannot-convert": "Свободният клип не може да се използва тук. Добавете свой файл.",
      "too-big": "Свободният клип е твърде голям. Добавете свой файл.",
      "too-short": "Свободният клип свършва преди частта, която е поискана. Добавете свой файл.",
      "cannot-cut": "Този браузър не може да изреже свободния клип. Добавете файла от компютър или добавете вече изрязан файл.",
    },
    asksAnother: "Въпросът вече иска друг файл. Изберете файла отново.",
    notTakenOff: "Тук вече има друг файл, затова нищо не беше махнато. Сменете го във въпроса.",
    noLongerWanted: "Въпросът вече не чака файл",
    filled: { audio: "Аудиото е добавено", video: "Видеото е добавено" },
    wanted: "Търси се:",
  },
  de: {
    line: (count) => (count === 1 ? "Füge die Datei hinzu, auf die dieses Quiz wartet" : `Füge die ${String(count)} Dateien hinzu, auf die dieses Quiz wartet`),
    add: "Dateien hinzufügen",
    adding: (count) => (count === 1 ? "1 Datei wird hinzugefügt…" : `${String(count)} Dateien werden hinzugefügt…`),
    fetching: (count) => (count === 1 ? "1 freier Clip wird geladen…" : `${String(count)} freie Clips werden geladen…`),
    waiting: (count, reason) => `${count === 1 ? "1 freier Clip wartet" : `${String(count)} freie Clips warten`}: ${({
      busy: "Wikimedia bittet um Geduld",
      offline: "keine Verbindung",
      space: "auf diesem Gerät ist kein Platz",
      "quiz-full": "in diesem Quiz ist kein Platz für weitere Dateien",
      failed: "etwas ist schiefgegangen",
    })[reason]}. Quizmage versucht es von selbst noch einmal.`,
    fetchHint: (count) => (count === 1 ? "Dieses Quiz nennt 1 freien Clip auf Wikimedia Commons. Nichts wird geladen, bevor du es sagst." : `Dieses Quiz nennt ${String(count)} freie Clips auf Wikimedia Commons. Nichts wird geladen, bevor du es sagst.`),
    fetchFree: (count) => (count === 1 ? "Den freien Clip laden" : `Die ${String(count)} freien Clips laden`),
    fetchMore: (count) => (count === 1 ? "1 weiteren Clip laden" : `${String(count)} weitere Clips laden`),
    title: "Fehlende Dateien",
    all: "Alle auf einmal auswählen",
    allHint: "Wähle sie zusammen aus; Quizmage ordnet sie nach dem Namen zu. Nimm Dateien, die du verwenden darfst.",
    place: ({ type, round, question, isAnswer }) => `${type === "audio" ? "Ton" : "Video"} · Runde ${String(round)}, ${isAnswer ? "Antwort auf Frage" : "Frage"} ${String(question)}`,
    keep: (from, to) => `${from}–${to} behalten`,
    keepFrom: (from) => `Ab ${from} bis zum Ende behalten`,
    pick: "Datei auswählen",
    listen: "Anhören",
    stop: "Stopp",
    recut: "Zuschnitt ändern",
    off: "Entfernen",
    cutTo: (from, to) => `zugeschnitten auf ${from}–${to}`,
    ask: (name) => `Zu welcher Frage gehört „${name}“?`,
    skip: "Diese Datei auslassen",
    unfit: (names) => (names.length === 1 ? `Keine Frage wartet auf „${names.join("")}“.` : `Auf diese Dateien wartet keine Frage: ${names.map((name) => `„${name}“`).join(", ")}.`),
    inLine: "Ist gleich dran…",
    cutting: (percent) => `Wird zugeschnitten… ${String(percent)} %`,
    progress: (done, total) => `${String(done)} von ${String(total)} hinzugefügt`,
    allDone: "Alle Dateien sind da.",
    added: (count) => (count === 1 ? "1 Datei hinzugefügt" : `${String(count)} Dateien hinzugefügt`),
    notAdded: (count) => (count === 1 ? "1 Datei wurde nicht hinzugefügt. „Dateien hinzufügen“ sagt, warum." : `${String(count)} Dateien wurden nicht hinzugefügt. „Dateien hinzufügen“ sagt, warum.`),
    whole: "Dieser Browser kann keine Clips zuschneiden. Die Datei wird ganz abgespielt.",
    shorter: "Die Datei ist kürzer als der gewünschte Teil.",
    firstMinute: "Vom freien Clip wurde nur die erste Minute übernommen.",
    askedFor: "Gewünscht:",
    quotes: ["„", "“"],
    notUndone: "Nichts wurde rückgängig gemacht: Diese Stelle wurde inzwischen geändert.",
    notFree: {
      "not-found": "Es wurde kein freier Clip gefunden. Füge deine eigene Datei hinzu.",
      "cannot-convert": "Der freie Clip lässt sich hier nicht verwenden. Füge deine eigene Datei hinzu.",
      "too-big": "Der freie Clip ist zu groß. Füge deine eigene Datei hinzu.",
      "too-short": "Der freie Clip endet vor dem gewünschten Teil. Füge deine eigene Datei hinzu.",
      "cannot-cut": "Dieser Browser kann den freien Clip nicht zuschneiden. Füge die Datei an einem Computer hinzu oder füge eine bereits zugeschnittene Datei hinzu.",
    },
    asksAnother: "Die Frage verlangt inzwischen eine andere Datei. Wähle die Datei noch einmal aus.",
    notTakenOff: "Hier liegt inzwischen eine andere Datei, deshalb wurde nichts entfernt. Ändere sie in der Frage.",
    noLongerWanted: "Die Frage wartet nicht mehr auf eine Datei",
    filled: { audio: "Ton hinzugefügt", video: "Video hinzugefügt" },
    wanted: "Gesucht:",
  },
};

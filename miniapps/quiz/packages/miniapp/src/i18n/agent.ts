// The words of "Connect an assistant" (agents SPEC R1, PLAN AG-03) in each language of the creator. Not part of the
// creator's dictionaries: they travel in the assistant's own chunk (agent/agent.ts), fetched only while its beta
// switch is on, so nobody's first open carries them (PLAN fence 2) — as the words of "Play online" travel with Play
// (i18n/online.ts). Bulgarian and German in the creator's register: buttons are short imperatives, sentences polite.
import type { Lang } from "../contract.ts";
import { MARK_WORDS, type MarkWords } from "./agent-mark.ts";
import { REMOTE_WORDS, type RemoteWords } from "./agent-remote.ts";

/** What the header's mark, the sheet, the app's question and the list of what was done say. */
export interface AgentWords extends MarkWords, RemoteWords {
  /** The mark in the header while nothing is connected, and the sheet's title. */
  readonly open: string;
  /** The mark beside it while this is a beta: the app's one spelling. */
  readonly beta: string;
  /** One line of what this is. */
  readonly intro: string;
  /** The link under it to the user guide (docs/how-to/connect-an-assistant.md); the guide is in English, and the other languages say so. */
  readonly guide: string;
  readonly stateOff: string;
  readonly stateOn: string;
  /** The browser's own assistant (WebMCP). */
  readonly doorBrowser: string;
  /** An assistant outside the browser (MCP). */
  readonly doorRemote: string;
  /** The browser's door while it is off: what turning it on gives the browser's assistant. */
  readonly browserOff: string;
  /** The button that turns the browser's door on. */
  readonly browserTurnOn: string;
  /** While the browser takes the tools. */
  readonly browserStarting: string;
  /** The browser's door while it is on. */
  readonly browserOn: string;
  /** The button that turns the browser's door off again. */
  readonly browserStop: string;
  /** The browser refused the tools: nothing is connected. */
  readonly browserFailed: string;
  /** The browser has no way to hand a page's tools to its assistant: one line, with what works today (agents STACK). */
  readonly browserAbsent: string;
  readonly disconnect: string;
  /** The toast after "Disconnect". */
  readonly disconnected: string;
  /** The mark's sentence, read out, while an assistant is connected. */
  readonly banner: string;
  /** The mark, and with a full stop the sheet's line, while the door for assistants outside the browser is open and nobody was let in yet. */
  readonly bannerNobody: string;
  /** The same while only the browser's door is on: the page knows that the browser has the tools, not whether its assistant is there. */
  readonly bannerBrowser: string;
  /** Beside the mark while a change waits to be drawn. */
  readonly bannerWaiting: string;
  /** The heading of the list of what the assistant did. */
  readonly log: string;
  readonly logEmpty: string;
  /** How a call ended. */
  readonly done: string;
  readonly notDone: string;
  /** Not done: the person said no in the app. */
  readonly declined: string;
  /** Not done: a game was on, or the person was changing the same thing. */
  readonly busy: string;
  /** The app's question before a round is deleted for the assistant; `{{name}}` = the round's name. */
  readonly askRound: string;
  /** The same for the tiebreak questions. */
  readonly askTiebreak: string;
  /** The same for a whole quiz; `{{name}}` = its name. */
  readonly askQuiz: string;
  /** The third, quiet action on that question: it ends the session (SPEC R1: the way out is always at hand). */
  readonly askDisconnect: string;
  /** What each tool did, by its name in the catalogue: the line of a call that was done. */
  readonly tools: Readonly<Record<string, string>>;
  /** A call of a tool this version has no words for, when it was done. */
  readonly toolOther: string;
  /** What each tool was asked to do: the line of a call that was not done (never the past tense for what did not happen). */
  readonly toolsAsked: Readonly<Record<string, string>>;
  /** A call of a tool this version has no words for, when it was not done. */
  readonly toolOtherAsked: string;
  /** What a call did to a question's clip: said in the place of its tool's own line, which cannot know. */
  readonly acts: Readonly<Record<MediaAct, string>>;
  /** The toast with Undo after a clip was cut; `{{from}}` and `{{to}}` = the part that stayed, as times of the clip it had. */
  readonly clipCut: string;
  /** The toast when a cut that went on after its call was done found another clip in the question's place. */
  readonly clipCutLate: string;
  /** The sheet's heading over the changes of a question's file that can still be taken back… */
  readonly undos: string;
  /** …the line under it… */
  readonly undosHint: string;
  /** …the button on each of them… */
  readonly restore: string;
  /** …and the toast after it. */
  readonly restored: string;
}

/** What a call can do to a question's clip (agents media SPEC §7). */
export type MediaAct = "cut" | "asked" | "free" | "off";

/** The words in every language of the creator; the same keys in each (test/agent-words.test.ts). */
export const AGENT_WORDS: Readonly<Record<Lang, AgentWords>> = {
  en: {
    open: "Connect an assistant",
    beta: "(Beta)",
    intro: "Your AI assistant makes and changes quizzes right here, while you watch.",
    guide: "Guide: how to connect an assistant and what it can do",
    stateOff: "No assistant is connected.",
    stateOn: "An assistant is connected.",
    doorBrowser: "In this browser (WebMCP)",
    doorRemote: "Claude, ChatGPT and others (MCP)",
    ...MARK_WORDS.en, ...REMOTE_WORDS.en,
    browserOff: "The assistant built into this browser gets the tools to make and change your quizzes. What it reads goes to the company that runs it.",
    browserTurnOn: "Let the assistant in",
    browserStarting: "Connecting…",
    browserOn: "This browser's assistant can work here now. Ask it to make or change a quiz.",
    browserStop: "Stop",
    browserFailed: "The browser did not accept the tools, so nothing is connected. Try again.",
    browserAbsent: "This browser cannot give tools to its assistant yet. Opera can today; Chrome and Edge are still testing it.",
    disconnect: "Disconnect",
    disconnected: "The assistant is disconnected",
    banner: "An assistant is connected",
    bannerNobody: "Waiting for an assistant",
    bannerBrowser: "This browser's assistant can use Quizmage's tools",
    bannerWaiting: "Its changes show when you leave the field.",
    log: "What the assistant did",
    logEmpty: "Nothing yet. Everything the assistant does is listed here.",
    done: "Done",
    notDone: "Not done",
    declined: "Not done: you said no",
    busy: "Not done: the app was busy",
    askRound: "The assistant wants to delete the round “{{name}}”",
    askTiebreak: "The assistant wants to remove the tiebreak questions",
    askQuiz: "The assistant wants to delete the quiz “{{name}}”",
    askDisconnect: "Disconnect the assistant",
    tools: {
      get_guide: "Read the quiz format",
      list_quizzes: "Listed your quizzes",
      get_quiz: "Read a quiz",
      get_round: "Read a round",
      check_quiz: "Checked what is missing",
      find_free_media: "Searched for free sounds and videos",
      create_quiz: "Made a quiz",
      add_round: "Added a round",
      add_questions: "Added questions",
      update_question: "Changed a question",
      set_media: "Changed what a question plays",
      update_round: "Changed a round",
      update_quiz: "Changed a quiz's settings",
      move_item: "Moved a round or a question",
      remove_item: "Removed something",
      open_in_app: "Showed something on your screen",
    },
    toolOther: "Used a tool",
    toolsAsked: {
      get_guide: "Read the quiz format",
      list_quizzes: "List your quizzes",
      get_quiz: "Read a quiz",
      get_round: "Read a round",
      check_quiz: "Check what is missing",
      find_free_media: "Search for free sounds and videos",
      create_quiz: "Make a quiz",
      add_round: "Add a round",
      add_questions: "Add questions",
      update_question: "Change a question",
      set_media: "Change what a question plays",
      update_round: "Change a round",
      update_quiz: "Change a quiz's settings",
      move_item: "Move a round or a question",
      remove_item: "Remove an item",
      open_in_app: "Show something on your screen",
    },
    toolOtherAsked: "Use a tool",
    acts: { cut: "Cut a clip", asked: "Asked for a file", free: "Added a free clip", off: "Took a clip off" },
    clipCut: "Your assistant cut this clip to {{from}}–{{to}}",
    clipCutLate: "Your assistant's cut was not put in: the question has another clip by now.",
    undos: "Changes you can take back",
    undosHint: "For 7 days after your assistant changed a question's file.",
    restore: "Restore",
    restored: "Restored",
  },
  bg: {
    open: "Свържи асистент",
    beta: "(Beta)",
    intro: "Вашият ИИ асистент прави и променя куизове направо тук, докато гледате.",
    guide: "Ръководство: как се свързва асистент и какво може (на английски)",
    stateOff: "Няма свързан асистент.",
    stateOn: "Свързан е асистент.",
    doorBrowser: "В този браузър (WebMCP)",
    doorRemote: "Claude, ChatGPT и други (MCP)",
    ...MARK_WORDS.bg, ...REMOTE_WORDS.bg,
    browserOff: "Вграденият в този браузър асистент получава инструментите, с които прави и променя куизовете ви. Това, което прочете, отива при компанията, която го управлява.",
    browserTurnOn: "Пусни асистента",
    browserStarting: "Свързване…",
    browserOn: "Асистентът на този браузър вече може да работи тук. Поискайте му да направи или промени куиз.",
    browserStop: "Спри",
    browserFailed: "Браузърът не прие инструментите и нищо не е свързано. Опитайте отново.",
    browserAbsent: "Този браузър още не може да даде инструменти на своя асистент. Opera вече може; Chrome и Edge още го изпробват.",
    disconnect: "Прекъсни връзката",
    disconnected: "Връзката с асистента е прекъсната",
    banner: "Свързан е асистент",
    bannerNobody: "Чака се асистент",
    bannerBrowser: "Асистентът на този браузър може да ползва инструментите на Quizmage",
    bannerWaiting: "Промените му се показват, щом излезете от полето.",
    log: "Какво направи асистентът",
    logEmpty: "Още нищо. Тук се записва всичко, което асистентът прави.",
    done: "Готово",
    notDone: "Не е направено",
    declined: "Не е направено: вие отказахте",
    busy: "Не е направено: приложението беше заето",
    askRound: "Асистентът иска да изтрие рунда „{{name}}“",
    askTiebreak: "Асистентът иска да премахне въпросите за дузпи",
    askQuiz: "Асистентът иска да изтрие куиза „{{name}}“",
    askDisconnect: "Прекъсни връзката с асистента",
    tools: {
      get_guide: "Прочете формата на куиза",
      list_quizzes: "Прегледа списъка с куизове",
      get_quiz: "Прочете куиз",
      get_round: "Прочете рунд",
      check_quiz: "Провери какво липсва",
      find_free_media: "Потърси свободни звуци и видеа",
      create_quiz: "Направи куиз",
      add_round: "Добави рунд",
      add_questions: "Добави въпроси",
      update_question: "Промени въпрос",
      set_media: "Промени клипа на въпрос",
      update_round: "Промени рунд",
      update_quiz: "Промени настройките на куиз",
      move_item: "Премести рунд или въпрос",
      remove_item: "Премахна нещо",
      open_in_app: "Показа нещо на екрана ви",
    },
    toolOther: "Използва инструмент",
    toolsAsked: {
      get_guide: "Четене на формата на куиза",
      list_quizzes: "Преглед на списъка с куизове",
      get_quiz: "Четене на куиз",
      get_round: "Четене на рунд",
      check_quiz: "Проверка какво липсва",
      find_free_media: "Търсене на свободни звуци и видеа",
      create_quiz: "Създаване на куиз",
      add_round: "Добавяне на рунд",
      add_questions: "Добавяне на въпроси",
      update_question: "Промяна на въпрос",
      set_media: "Промяна на клипа на въпрос",
      update_round: "Промяна на рунд",
      update_quiz: "Промяна на настройките на куиз",
      move_item: "Преместване на рунд или въпрос",
      remove_item: "Премахване на елемент",
      open_in_app: "Показване на нещо на екрана ви",
    },
    toolOtherAsked: "Използване на инструмент",
    acts: { cut: "Изряза клип", asked: "Поиска файл", free: "Добави свободен клип", off: "Махна клип" },
    clipCut: "Асистентът ви изряза клипа до {{from}}–{{to}}",
    clipCutLate: "Изрязването от асистента не беше приложено: въпросът вече има друг клип.",
    undos: "Промени, които можете да върнете",
    undosHint: "До 7 дни след като асистентът ви е променил файл на въпрос.",
    restore: "Върни",
    restored: "Върнато",
  },
  de: {
    open: "Assistenten verbinden",
    beta: "(Beta)",
    intro: "Dein KI-Assistent erstellt und ändert Quizze direkt hier, während du zusiehst.",
    guide: "Anleitung: einen Assistenten verbinden und was er kann (auf Englisch)",
    stateOff: "Kein Assistent ist verbunden.",
    stateOn: "Ein Assistent ist verbunden.",
    doorBrowser: "In diesem Browser (WebMCP)",
    doorRemote: "Claude, ChatGPT und andere (MCP)",
    ...MARK_WORDS.de, ...REMOTE_WORDS.de,
    browserOff: "Der in diesen Browser eingebaute Assistent bekommt die Werkzeuge, mit denen er deine Quizze erstellt und ändert. Was er liest, geht an das Unternehmen, das ihn betreibt.",
    browserTurnOn: "Assistenten hereinlassen",
    browserStarting: "Verbinden …",
    browserOn: "Der Assistent dieses Browsers kann jetzt hier arbeiten. Bitte ihn, ein Quiz zu erstellen oder zu ändern.",
    browserStop: "Stoppen",
    browserFailed: "Der Browser hat die Werkzeuge nicht angenommen, also ist nichts verbunden. Versuch es noch einmal.",
    browserAbsent: "Dieser Browser kann seinem Assistenten noch keine Werkzeuge geben. Opera kann es schon; Chrome und Edge testen es noch.",
    disconnect: "Verbindung trennen",
    disconnected: "Der Assistent ist getrennt",
    banner: "Ein Assistent ist verbunden",
    bannerNobody: "Warten auf einen Assistenten",
    bannerBrowser: "Der Assistent dieses Browsers kann die Werkzeuge von Quizmage nutzen",
    bannerWaiting: "Seine Änderungen erscheinen, sobald du das Feld verlässt.",
    log: "Was der Assistent getan hat",
    logEmpty: "Noch nichts. Hier steht alles, was der Assistent tut.",
    done: "Erledigt",
    notDone: "Nicht erledigt",
    declined: "Nicht erledigt: Du hast abgelehnt",
    busy: "Nicht erledigt: Die App war beschäftigt",
    askRound: "Der Assistent möchte die Runde „{{name}}“ löschen",
    askTiebreak: "Der Assistent möchte die Stichfragen entfernen",
    askQuiz: "Der Assistent möchte das Quiz „{{name}}“ löschen",
    askDisconnect: "Assistenten trennen",
    tools: {
      get_guide: "Quizformat gelesen",
      list_quizzes: "Deine Quizze aufgelistet",
      get_quiz: "Ein Quiz gelesen",
      get_round: "Eine Runde gelesen",
      check_quiz: "Geprüft, was fehlt",
      find_free_media: "Nach freien Tönen und Videos gesucht",
      create_quiz: "Ein Quiz erstellt",
      add_round: "Eine Runde hinzugefügt",
      add_questions: "Fragen hinzugefügt",
      update_question: "Eine Frage geändert",
      set_media: "Den Clip einer Frage geändert",
      update_round: "Eine Runde geändert",
      update_quiz: "Quiz-Einstellungen geändert",
      move_item: "Runde oder Frage verschoben",
      remove_item: "Etwas entfernt",
      open_in_app: "Etwas auf deinem Bildschirm gezeigt",
    },
    toolOther: "Ein Werkzeug benutzt",
    toolsAsked: {
      get_guide: "Quizformat lesen",
      list_quizzes: "Deine Quizze auflisten",
      get_quiz: "Ein Quiz lesen",
      get_round: "Eine Runde lesen",
      check_quiz: "Prüfen, was fehlt",
      find_free_media: "Nach freien Tönen und Videos suchen",
      create_quiz: "Ein Quiz erstellen",
      add_round: "Eine Runde hinzufügen",
      add_questions: "Fragen hinzufügen",
      update_question: "Eine Frage ändern",
      set_media: "Den Clip einer Frage ändern",
      update_round: "Eine Runde ändern",
      update_quiz: "Quiz-Einstellungen ändern",
      move_item: "Runde oder Frage verschieben",
      remove_item: "Etwas entfernen",
      open_in_app: "Etwas auf deinem Bildschirm zeigen",
    },
    toolOtherAsked: "Ein Werkzeug benutzen",
    acts: { cut: "Einen Clip geschnitten", asked: "Um eine Datei gebeten", free: "Einen freien Clip hinzugefügt", off: "Einen Clip entfernt" },
    clipCut: "Dein Assistent hat diesen Clip auf {{from}}–{{to}} gekürzt",
    clipCutLate: "Der Schnitt deines Assistenten wurde nicht übernommen: Die Frage hat inzwischen einen anderen Clip.",
    undos: "Änderungen, die du zurücknehmen kannst",
    undosHint: "7 Tage lang, nachdem dein Assistent die Datei einer Frage geändert hat.",
    restore: "Wiederherstellen",
    restored: "Wiederhergestellt",
  },
};

/**
 * Puts a name into a sentence.
 * @param text - the sentence with `{{name}}`
 * @param name - the name
 */
export function withName(text: string, name: string): string {
  return text.replace("{{name}}", () => name);
}

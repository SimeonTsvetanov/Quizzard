// The words of door B of "Connect an assistant" (agents PLAN AG-07; agent/remote-row.ts): the row "Claude, ChatGPT and
// others (MCP)" in each language of the creator. Part of the assistant's words (i18n/agent.ts spreads them in), so they
// travel in the assistant's own chunk too. The same verbs as the browser's door: "Connect", "Stop", "Disconnect".
import type { Lang } from "../contract.ts";

/** What the row of door B says. */
export interface RemoteWords {
  /** Door B while it is off: what connecting gives an assistant outside the browser. */
  readonly remoteOff: string;
  /** The button that turns door B on. */
  readonly remoteConnect: string;
  /** The three steps while the link is on and nobody has signed in: 1 the connector's address, 2 "Connect" there, 3 the code. */
  readonly remoteStep1: string;
  readonly remoteStep2: string;
  readonly remoteStep3: string;
  /** The button beside the address and beside the code, the toast after it, and each button's own name for a screen reader. */
  readonly remoteCopy: string;
  readonly remoteCopied: string;
  readonly remoteCopyAddress: string;
  readonly remoteCopyCode: string;
  /** While the code is on its way. */
  readonly remoteCodeAsking: string;
  /** The button where no code is on show yet (after a reload). */
  readonly remoteCodeGet: string;
  /** Under the code: how long it is still good; `{{n}}` = whole minutes, two or more. */
  readonly remoteCodeFor: string;
  /** The same in its last minute. */
  readonly remoteCodeSoon: string;
  readonly remoteCodeExpired: string;
  /** The button for another code. */
  readonly remoteCodeNew: string;
  /** Too many codes were asked for in a minute. */
  readonly remoteCodeBusy: string;
  /** The code did not come (no network, or the relay failed). */
  readonly remoteCodeFailed: string;
  /** The question about a sign-in that waits (agent/remote-ask.ts), and the same in the row. */
  readonly remoteAskTitle: string;
  /** What the assistant calls itself, `{{name}}`, when nobody checked the name. */
  readonly remoteAskName: string;
  /** The same when the relay read the name from the client's own web address. */
  readonly remoteAskKnown: string;
  /** What a yes gives, and when to say it. */
  readonly remoteAskText: string;
  readonly remoteAskAllow: string;
  readonly remoteAskRefuse: string;
  /** Over a waiting sign-in in the row. */
  readonly remotePending: string;
  /** The banner while a sign-in waits, and its button that opens the question. */
  readonly remotePendingBanner: string;
  readonly remoteAnswer: string;
  /** The person's answer could not be sent: the link is down just now. */
  readonly remoteNotNow: string;
  /** The person said yes to a sign-in whose ten minutes were over. */
  readonly remoteGone: string;
  /** The person let an assistant in (toast, the list of what was done); `{{name}}` = where it came from (`claude.ai`). */
  readonly remoteLinked: string;
  /** Over the list of the assistants the person let in. */
  readonly remoteAssistants: string;
  /** Since when one is connected; `{{name}}` = the moment in plain words ("today, 14:05"). */
  readonly remoteSince: string;
  /** The name, for a screen reader, of the "Disconnect" of one assistant; `{{name}}` = where it came from. */
  readonly remoteDropName: string;
  /** The relay closed the link because the app let three calls in a row run out of time; and the button that opens it again. */
  readonly remoteSilent: string;
  readonly remoteAgain: string;
  /** The quiet button for a code for one more assistant. */
  readonly remoteAnother: string;
  /** The link is lost and is being tried again. */
  readonly remoteAway: string;
  /** The device has no network: the link waits for it. */
  readonly remoteOffline: string;
  /** The same device connected in another tab or window: this one stopped. */
  readonly remoteReplaced: string;
  /** The button that takes the connection back to this tab. */
  readonly remoteHere: string;
  /** The relay speaks a newer version than this app: it must be updated (as the phone page of Play online says it). */
  readonly remoteVersion: string;
  readonly remoteReload: string;
  /** The relay's free day is used up. */
  readonly remoteBudget: string;
  readonly remoteRetry: string;
  /** This build has no relay. */
  readonly remoteUnavailable: string;
  /** One calm line in the row while the door is on: what still works with Quizmage closed (the inbox, agents SPEC §4d). */
  readonly remoteClosed: string;
  /** The library's line and the toast for a quiz made while Quizmage was closed; `{{name}}` = the quiz's name. */
  readonly inboxMade: string;
  /** The same line when the relay said where the assistant is signed in from; `{{host}}` = that host (`claude.ai`). */
  readonly inboxMadeBy: string;
  /** Added to that line when pictures the quiz named could not be had (not found, a slow source, no network). */
  readonly inboxShort: string;
  /** Added to it while the quiz waits for one file, or for `{{n}}`, that the person has to add. */
  readonly inboxFile: string;
  readonly inboxFiles: string;
  /** The line's buttons: open the quiz, delete it (with the library's Undo). */
  readonly inboxOpen: string;
  readonly inboxRemove: string;
  /** In the list of what was done: such a quiz when it was added, and when it could not be. */
  readonly inboxLog: string;
  readonly inboxLogAsked: string;
}

/** The row's words in every language of the creator; the same keys in each (test/agent-words.test.ts). */
export const REMOTE_WORDS: Readonly<Record<Lang, RemoteWords>> = {
  en: {
    remoteOff: "An assistant outside this browser, such as Claude or ChatGPT, makes and changes your quizzes while Quizmage is open here.",
    remoteConnect: "Connect",
    remoteStep1: "In your assistant, add a connector with this address:",
    remoteStep2: "Press Connect there.",
    remoteStep3: "Type this code:",
    remoteCopy: "Copy",
    remoteCopied: "Copied",
    remoteCopyAddress: "Copy the address",
    remoteCopyCode: "Copy the code",
    remoteCodeAsking: "Getting a code…",
    remoteCodeGet: "Get a code",
    remoteCodeFor: "Good for {{n}} more minutes",
    remoteCodeSoon: "Good for less than a minute",
    remoteCodeExpired: "The code has expired.",
    remoteCodeNew: "New code",
    remoteCodeBusy: "Too many codes in a short time. Wait a minute, then try again.",
    remoteCodeFailed: "The code did not come. Check your internet connection and try again.",
    remoteAskTitle: "Let this assistant in?",
    remoteAskName: "It calls itself “{{name}}” — the name is not checked.",
    remoteAskKnown: "It is registered as “{{name}}”.",
    remoteAskText: "It will be able to read, make and change your quizzes while Quizmage is open here. With Quizmage closed it can still make a new quiz, which is added by itself when you next open Quizzes here. Say yes only if you just connected it yourself. What it reads goes to the company that runs it.",
    remoteAskAllow: "Let it in",
    remoteAskRefuse: "Refuse",
    remotePending: "An assistant is waiting to be let in:",
    remotePendingBanner: "An assistant is waiting for your answer",
    remoteAnswer: "Answer",
    remoteNotNow: "Not connected just now. Try again in a moment.",
    remoteGone: "That request had ended. Connect the assistant again with a new code.",
    remoteLinked: "Assistant connected: {{name}}",
    remoteAssistants: "Connected assistants",
    remoteSince: "Connected since {{name}}",
    remoteDropName: "Disconnect {{name}}",
    remoteSilent: "The link was closed because this app did not answer the assistant. Connect again.",
    remoteAgain: "Connect again",
    remoteAnother: "Add another assistant",
    remoteAway: "Reconnecting…",
    remoteOffline: "No internet. It reconnects by itself when the internet is back.",
    remoteReplaced: "Connected in another tab or window. This one has stopped.",
    remoteHere: "Connect here",
    remoteVersion: "This Quizmage is out of date. Reload it to connect an assistant.",
    remoteReload: "Reload",
    remoteBudget: "Today's free limit for assistants is reached. It works again tomorrow.",
    remoteRetry: "Try again",
    remoteUnavailable: "Not available in this version.",
    remoteClosed: "With Quizmage closed, your assistant can still make a new quiz. It is added the next time you open Quizmage here.",
    inboxMade: "Your assistant made a quiz while Quizmage was closed: {{name}}",
    inboxMadeBy: "{{host}} made a quiz while Quizmage was closed: {{name}}",
    inboxShort: "Some pictures could not be loaded and were left out.",
    inboxFile: "· 1 file to add",
    inboxFiles: "· {{n}} files to add",
    inboxOpen: "Open",
    inboxRemove: "Remove",
    inboxLog: "Made a quiz (while closed)",
    inboxLogAsked: "Make a quiz (while closed)",
  },
  bg: {
    remoteOff: "Асистент извън този браузър, например Claude или ChatGPT, прави и променя куизовете ви, докато Quizmage е отворен тук.",
    remoteConnect: "Свържи",
    remoteStep1: "В асистента добавете конектор с този адрес:",
    remoteStep2: "Натиснете Connect там.",
    remoteStep3: "Въведете този код:",
    remoteCopy: "Копирай",
    remoteCopied: "Копирано",
    remoteCopyAddress: "Копирай адреса",
    remoteCopyCode: "Копирай кода",
    remoteCodeAsking: "Кодът идва…",
    remoteCodeGet: "Вземи код",
    remoteCodeFor: "Важи още {{n}} минути",
    remoteCodeSoon: "Важи по-малко от минута",
    remoteCodeExpired: "Кодът изтече.",
    remoteCodeNew: "Нов код",
    remoteCodeBusy: "Твърде много кодове за кратко време. Изчакайте минута и опитайте пак.",
    remoteCodeFailed: "Кодът не дойде. Проверете интернета и опитайте пак.",
    remoteAskTitle: "Да пусна ли този асистент?",
    remoteAskName: "Нарича се „{{name}}“ — името не е проверено.",
    remoteAskKnown: "Регистриран е като „{{name}}“.",
    remoteAskText: "Ще може да чете, прави и променя куизовете ви, докато Quizmage е отворен тук. И при затворен Quizmage може да направи нов куиз, който се добавя сам, щом отворите Куизове тук. Пуснете го само ако току-що сте го свързали сами. Това, което прочете, отива при компанията, която го управлява.",
    remoteAskAllow: "Пусни го",
    remoteAskRefuse: "Откажи",
    remotePending: "Асистент чака да го пуснете:",
    remotePendingBanner: "Асистент чака отговора ви",
    remoteAnswer: "Отговори",
    remoteNotNow: "В момента няма връзка. Опитайте след малко.",
    remoteGone: "Тази заявка вече не важи. Свържете асистента отново с нов код.",
    remoteLinked: "Свързан асистент: {{name}}",
    remoteAssistants: "Свързани асистенти",
    remoteSince: "Свързан от {{name}}",
    remoteDropName: "Прекъсни връзката с {{name}}",
    remoteSilent: "Връзката беше затворена, защото приложението не отговори на асистента. Свържете отново.",
    remoteAgain: "Свържи отново",
    remoteAnother: "Още един асистент",
    remoteAway: "Свързване отново…",
    remoteOffline: "Няма интернет. Връзката ще се върне сама, щом интернетът дойде.",
    remoteReplaced: "Свързано е в друг раздел или прозорец. Този спря.",
    remoteHere: "Свържи тук",
    remoteVersion: "Тази версия на Quizmage е остаряла. Презаредете, за да свържете асистент.",
    remoteReload: "Презареди",
    remoteBudget: "Безплатният лимит за асистенти за днес е изчерпан. Утре ще работи отново.",
    remoteRetry: "Опитай пак",
    remoteUnavailable: "Не е налично в тази версия.",
    remoteClosed: "И при затворен Quizmage асистентът може да направи нов куиз. Той се добавя, щом отворите Quizmage тук.",
    inboxMade: "Асистентът ви направи куиз, докато Quizmage беше затворен: {{name}}",
    inboxMadeBy: "{{host}} направи куиз, докато Quizmage беше затворен: {{name}}",
    inboxShort: "Някои снимки не можаха да се заредят и са пропуснати.",
    inboxFile: "· 1 файл за добавяне",
    inboxFiles: "· {{n}} файла за добавяне",
    inboxOpen: "Отвори",
    inboxRemove: "Премахни",
    inboxLog: "Направи куиз (при затворен Quizmage)",
    inboxLogAsked: "Създаване на куиз (при затворен Quizmage)",
  },
  de: {
    remoteOff: "Ein Assistent außerhalb dieses Browsers, etwa Claude oder ChatGPT, erstellt und ändert deine Quizze, solange Quizmage hier geöffnet ist.",
    remoteConnect: "Verbinden",
    remoteStep1: "Füge in deinem Assistenten einen Connector mit dieser Adresse hinzu:",
    remoteStep2: "Drücke dort auf Connect.",
    remoteStep3: "Gib diesen Code ein:",
    remoteCopy: "Kopieren",
    remoteCopied: "Kopiert",
    remoteCopyAddress: "Adresse kopieren",
    remoteCopyCode: "Code kopieren",
    remoteCodeAsking: "Code wird geholt …",
    remoteCodeGet: "Code holen",
    remoteCodeFor: "Noch {{n}} Minuten gültig",
    remoteCodeSoon: "Noch weniger als eine Minute gültig",
    remoteCodeExpired: "Der Code ist abgelaufen.",
    remoteCodeNew: "Neuer Code",
    remoteCodeBusy: "Zu viele Codes in kurzer Zeit. Warte eine Minute und versuch es noch einmal.",
    remoteCodeFailed: "Der Code ist nicht angekommen. Prüfe deine Internetverbindung und versuch es noch einmal.",
    remoteAskTitle: "Diesen Assistenten hereinlassen?",
    remoteAskName: "Er nennt sich „{{name}}“ – der Name ist nicht geprüft.",
    remoteAskKnown: "Er ist als „{{name}}“ registriert.",
    remoteAskText: "Er kann deine Quizze lesen, erstellen und ändern, solange Quizmage hier geöffnet ist. Auch bei geschlossenem Quizmage kann er ein neues Quiz erstellen; es wird von selbst hinzugefügt, wenn du Quizze hier das nächste Mal öffnest. Sag nur Ja, wenn du ihn gerade selbst verbunden hast. Was er liest, geht an das Unternehmen, das ihn betreibt.",
    remoteAskAllow: "Hereinlassen",
    remoteAskRefuse: "Ablehnen",
    remotePending: "Ein Assistent wartet darauf, hereingelassen zu werden:",
    remotePendingBanner: "Ein Assistent wartet auf deine Antwort",
    remoteAnswer: "Antworten",
    remoteNotNow: "Gerade keine Verbindung. Versuch es gleich noch einmal.",
    remoteGone: "Diese Anfrage ist nicht mehr gültig. Verbinde den Assistenten noch einmal mit einem neuen Code.",
    remoteLinked: "Assistent verbunden: {{name}}",
    remoteAssistants: "Verbundene Assistenten",
    remoteSince: "Verbunden seit {{name}}",
    remoteDropName: "Verbindung trennen: {{name}}",
    remoteSilent: "Die Verbindung wurde geschlossen, weil diese App dem Assistenten nicht geantwortet hat. Verbinde erneut.",
    remoteAgain: "Erneut verbinden",
    remoteAnother: "Weiteren Assistenten hinzufügen",
    remoteAway: "Verbindung wird wiederhergestellt …",
    remoteOffline: "Kein Internet. Die Verbindung kommt von selbst zurück, sobald das Internet wieder da ist.",
    remoteReplaced: "In einem anderen Tab oder Fenster verbunden. Dieser hier hat gestoppt.",
    remoteHere: "Hier verbinden",
    remoteVersion: "Dieses Quizmage ist veraltet. Lade es neu, um einen Assistenten zu verbinden.",
    remoteReload: "Neu laden",
    remoteBudget: "Das kostenlose Tageslimit für Assistenten ist erreicht. Morgen geht es wieder.",
    remoteRetry: "Noch einmal versuchen",
    remoteUnavailable: "In dieser Version nicht verfügbar.",
    remoteClosed: "Auch bei geschlossenem Quizmage kann dein Assistent ein neues Quiz erstellen. Es wird hinzugefügt, sobald du Quizmage hier öffnest.",
    inboxMade: "Dein Assistent hat ein Quiz erstellt, während Quizmage geschlossen war: {{name}}",
    inboxMadeBy: "{{host}} hat ein Quiz erstellt, während Quizmage geschlossen war: {{name}}",
    inboxShort: "Einige Bilder konnten nicht geladen werden und wurden weggelassen.",
    inboxFile: "· 1 Datei fehlt noch",
    inboxFiles: "· {{n}} Dateien fehlen noch",
    inboxOpen: "Öffnen",
    inboxRemove: "Entfernen",
    inboxLog: "Ein Quiz erstellt (Quizmage war geschlossen)",
    inboxLogAsked: "Ein Quiz erstellen (Quizmage war geschlossen)",
  },
};

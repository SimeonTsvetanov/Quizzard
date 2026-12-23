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
  /** An assistant signed in with this device's code; `{{name}}` = where it came from (`claude.ai`). */
  readonly remoteLinked: string;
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
    remoteLinked: "An assistant is signed in ({{name}}). Ask it to make or change a quiz.",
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
    remoteLinked: "Влязъл е асистент ({{name}}). Поискайте му да направи или промени куиз.",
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
    remoteLinked: "Ein Assistent ist angemeldet ({{name}}). Bitte ihn, ein Quiz zu erstellen oder zu ändern.",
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
  },
};

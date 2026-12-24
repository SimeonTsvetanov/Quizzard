// The words of the relay's one page, the sign-in at /authorize (docs/agents/SPEC.md §4b), in the app's languages. The
// page is not part of the site: it has no language switch and takes the browser's `Accept-Language`.

/** The page's languages; the first is the fallback. */
export const PAGE_LANGUAGES = ["en", "bg", "de"] as const;
/** One of {@link PAGE_LANGUAGES}. */
export type PageLanguage = (typeof PAGE_LANGUAGES)[number];

/** Every text of the page. `{name}`, `{domain}`, `{left}`, `{minutes}` are filled in (escaped) by page.ts. */
export interface PageTexts {
  readonly title: string;
  readonly heading: string;
  /** Stands above the host the sign-in goes back to, which is shown large and by itself. */
  readonly goesTo: string;
  /** Who asks, for a client that registered a name: `{name}` is only what it calls itself, and the text says so. */
  readonly asks: string;
  /** Shown instead of `asks` for a client that registered no name. */
  readonly asksNameless: string;
  /** Shown instead of `asks` when the client named itself by a web address: `{name}` as read there, and its checked `{domain}`. */
  readonly asksFrom: string;
  /** Where a code may be typed, and where never (a code read out to a stranger's page would connect the stranger). */
  readonly only: string;
  readonly local: string;
  readonly may: string;
  readonly mayList: readonly string[];
  /** The line under the list: the one thing that also works while the app is closed (SPEC §4d). */
  readonly closedToo: string;
  readonly label: string;
  readonly hint: string;
  readonly connect: string;
  readonly cancel: string;
  readonly wrong: string;
  readonly wait: string;
  readonly limited: string;
  readonly limitedHeading: string;
  readonly full: string;
  readonly expiredHeading: string;
  readonly expired: string;
  readonly invalidHeading: string;
  readonly invalid: string;
  /** The notice at the point of choice: where what the assistant reads goes, and what the relay keeps. */
  readonly footer: string;
  /** The words of the link to the site's privacy page, which stands after {@link PageTexts.footer}. */
  readonly privacy: string;
}

/** The site's privacy page, linked from the sign-in page's footer (English only, as every policy page). */
export const PRIVACY_URL = "https://quizmage.com/privacy/";

/** The page's texts by language. */
export const PAGE_TEXTS: Readonly<Record<PageLanguage, PageTexts>> = {
  en: {
    title: "Connect an assistant — Quizmage",
    heading: "Connect an assistant to Quizmage",
    goesTo: "After you connect, this page sends you back to:",
    asks: "The assistant there calls itself “{name}” — name not checked. It wants to work with the quizzes on your device.",
    asksNameless: "The assistant there gave no name. It wants to work with the quizzes on your device.",
    asksFrom: "{name}, as published at {domain}, wants to work with the quizzes on your device.",
    only: "Type the code only on a page your own assistant opened just now, never from a link someone sent you.",
    local: "This request comes from a program on this computer. Go on only if you started it yourself.",
    may: "While Quizmage is open on your device, the assistant can:",
    mayList: ["read your quizzes, and the text in them", "create and change quizzes, rounds and questions", "remove a question at once; delete a round or a whole quiz only after you say yes in Quizmage"],
    closedToo: "With Quizmage closed, it can still make a new quiz: it is added by itself when you next open Quizzes on this device.",
    label: "Connection code",
    hint: "Open quizmage.com → Quizzes → Connect an assistant. The code is 8 characters and works for 10 minutes, once.",
    connect: "Connect",
    cancel: "Cancel",
    wrong: "That code is not right, or its time is up. Check it in Quizmage, or get a new one there. Tries left: {left}.",
    wait: "Too many wrong codes. Wait {minutes} min, then get a new code in Quizmage and try again.",
    limited: "Too many tries in a short time. Wait a minute, then try again.",
    limitedHeading: "One moment",
    full: "Quizmage's connection for assistants has used up its free allowance for today. Try again tomorrow.",
    expiredHeading: "This page has expired",
    expired: "Go back to your assistant and start connecting again. The code from Quizmage still works if you have not used it.",
    invalidHeading: "This sign-in request cannot be used",
    invalid: "The assistant sent a request Quizmage cannot accept. Go back to your assistant and start connecting again.",
    footer: "What the assistant reads of your quizzes goes to the company that runs it, under that company's terms. Quizmage passes the calls on and does not store them, with one exception: a new quiz made while Quizmage is closed waits encrypted for your device for at most 7 days. Otherwise it keeps only what the connection needs.",
    privacy: "Read the privacy notice",
  },
  bg: {
    title: "Свързване на асистент — Quizmage",
    heading: "Свържете асистент с Quizmage",
    goesTo: "След свързването тази страница Ви връща на:",
    asks: "Асистентът там се нарича „{name}“ — името не е проверено. Иска да работи с куизовете на Вашето устройство.",
    asksNameless: "Асистентът там не е посочил име. Иска да работи с куизовете на Вашето устройство.",
    asksFrom: "{name}, както е публикувано на {domain}, иска да работи с куизовете на Вашето устройство.",
    only: "Въвеждайте кода само на страница, която Вашият асистент току-що е отворил, никога от връзка, изпратена от друг.",
    local: "Заявката идва от програма на този компютър. Продължете само ако Вие сте я стартирали.",
    may: "Докато Quizmage е отворен на Вашето устройство, асистентът може:",
    mayList: ["да чете куизовете Ви и текста в тях", "да създава и променя куизове, рундове и въпроси", "да премахва въпрос веднага; да изтрива рунд или цял куиз само след като потвърдите в Quizmage"],
    closedToo: "И при затворен Quizmage асистентът може да направи нов куиз: той се добавя сам, щом отворите Куизове на това устройство.",
    label: "Код за свързване",
    hint: "Отворете quizmage.com → Куизове → Свържи асистент. Кодът е от 8 знака и важи 10 минути, еднократно.",
    connect: "Свържи",
    cancel: "Отказ",
    wrong: "Кодът не е верен или е изтекъл. Проверете го в Quizmage или вземете нов оттам. Оставащи опити: {left}.",
    wait: "Твърде много грешни кодове. Изчакайте {minutes} мин, вземете нов код от Quizmage и опитайте пак.",
    limited: "Твърде много опити за кратко време. Изчакайте минута и опитайте пак.",
    limitedHeading: "Един момент",
    full: "Връзката на Quizmage за асистенти изчерпа безплатния си лимит за днес. Опитайте пак утре.",
    expiredHeading: "Тази страница е изтекла",
    expired: "Върнете се при асистента и започнете свързването отначало. Кодът от Quizmage още важи, ако не сте го използвали.",
    invalidHeading: "Тази заявка за вход не може да се използва",
    invalid: "Асистентът изпрати заявка, която Quizmage не може да приеме. Върнете се при асистента и започнете свързването отначало.",
    footer: "Това, което асистентът прочете от куизовете Ви, отива при компанията, която го управлява, при нейните условия. Quizmage предава заявките и не ги съхранява, с едно изключение: нов куиз, направен при затворен Quizmage, чака шифрован за Вашето устройство най-много 7 дни. Освен това пази само необходимото за връзката.",
    privacy: "Прочетете известието за поверителност (на английски)",
  },
  de: {
    title: "Assistenten verbinden — Quizmage",
    heading: "Einen Assistenten mit Quizmage verbinden",
    goesTo: "Nach dem Verbinden schickt dich diese Seite zurück zu:",
    asks: "Der Assistent dort nennt sich „{name}“ – Name nicht geprüft. Er möchte mit den Quizzen auf deinem Gerät arbeiten.",
    asksNameless: "Der Assistent dort hat keinen Namen angegeben. Er möchte mit den Quizzen auf deinem Gerät arbeiten.",
    asksFrom: "{name}, wie auf {domain} veröffentlicht, möchte mit den Quizzen auf deinem Gerät arbeiten.",
    only: "Gib den Code nur auf einer Seite ein, die dein eigener Assistent gerade eben geöffnet hat, nie über einen Link, den dir jemand geschickt hat.",
    local: "Diese Anfrage kommt von einem Programm auf diesem Computer. Mach nur weiter, wenn du es selbst gestartet hast.",
    may: "Solange Quizmage auf deinem Gerät geöffnet ist, kann der Assistent:",
    mayList: ["deine Quizze und ihren Text lesen", "Quizze, Runden und Fragen anlegen und ändern", "eine Frage sofort entfernen; eine Runde oder ein ganzes Quiz erst löschen, nachdem du in Quizmage zugestimmt hast"],
    closedToo: "Auch bei geschlossenem Quizmage kann er ein neues Quiz erstellen: Es wird von selbst hinzugefügt, wenn du Quizze auf diesem Gerät das nächste Mal öffnest.",
    label: "Verbindungscode",
    hint: "Öffne quizmage.com → Quizze → Assistenten verbinden. Der Code hat 8 Zeichen und gilt 10 Minuten, einmal.",
    connect: "Verbinden",
    cancel: "Abbrechen",
    wrong: "Der Code stimmt nicht oder ist abgelaufen. Prüfe ihn in Quizmage oder hol dir dort einen neuen. Versuche übrig: {left}.",
    wait: "Zu viele falsche Codes. Warte {minutes} Min., hol dir dann einen neuen Code in Quizmage und versuch es noch einmal.",
    limited: "Zu viele Versuche in kurzer Zeit. Warte eine Minute und versuch es dann noch einmal.",
    limitedHeading: "Einen Moment",
    full: "Die Verbindung von Quizmage für Assistenten hat ihr kostenloses Kontingent für heute aufgebraucht. Versuch es morgen wieder.",
    expiredHeading: "Diese Seite ist abgelaufen",
    expired: "Geh zurück zu deinem Assistenten und starte das Verbinden neu. Der Code aus Quizmage gilt noch, wenn du ihn nicht benutzt hast.",
    invalidHeading: "Diese Anmeldeanfrage kann nicht verwendet werden",
    invalid: "Der Assistent hat eine Anfrage geschickt, die Quizmage nicht annehmen kann. Geh zurück zu deinem Assistenten und starte das Verbinden neu.",
    footer: "Was der Assistent von deinen Quizzen liest, geht an das Unternehmen, das ihn betreibt, zu dessen Bedingungen. Quizmage reicht die Aufrufe weiter und speichert sie nicht, mit einer Ausnahme: Ein neues Quiz, das bei geschlossenem Quizmage entsteht, wartet verschlüsselt höchstens 7 Tage auf dein Gerät. Sonst behält es nur, was die Verbindung braucht.",
    privacy: "Datenschutzerklärung lesen (auf Englisch)",
  },
};

/**
 * Picks the page's language from `Accept-Language`: the listed language with the highest weight that the page has.
 * @param header - the header's value, or `null`
 */
export function languageOf(header: string | null): PageLanguage {
  let best: PageLanguage = PAGE_LANGUAGES[0];
  let bestWeight = 0;
  for (const part of (header ?? "").split(",").slice(0, 20)) {
    const [tag = "", ...parameters] = part.trim().split(";");
    const language = PAGE_LANGUAGES.find((known) => known === tag.trim().toLowerCase().split("-")[0]);
    if (language === undefined) continue;
    const q = parameters.map((parameter) => /^\s*q=([0-9.]+)\s*$/.exec(parameter)?.[1]).find((value) => value !== undefined);
    const weight = q === undefined ? 1 : Number(q);
    if (Number.isFinite(weight) && weight > bestWeight) {
      best = language;
      bestWeight = weight;
    }
  }
  return best;
}

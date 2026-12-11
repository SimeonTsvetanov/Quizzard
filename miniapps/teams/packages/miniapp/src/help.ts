// Help of the Teams screen per language (contract `HelpSection`): Quizmage's Help dialog loads it
// lazily (`MiniAppEntry.help`); app.config.ts imports the same data for the standalone site's Help,
// static page, FAQ JSON-LD and llms.txt — one source, no copy.
import type { HelpSection, Lang } from "./contract.ts";

/** Help texts in every language the body translates. */
export type TeamsHelp = Readonly<Record<Lang, HelpSection>>;

/**
 * Quick-start steps (exact UI labels), every feature and the FAQ, in English, Bulgarian and German.
 * @remarks All languages keep the same number of items (generate.ts and help.test.ts check).
 */
export const help: TeamsHelp = {
  en: {
    steps: [
      "Type or paste the names, one per line or separated by commas.",
      "Choose how many teams with − and +.",
      "Tap “Generate teams”.",
      "Not happy? Tap “Shuffle again” — then Copy or Share the teams.",
    ],
    features: [
      { name: "Fair shuffle", text: "Every possible split is equally likely (Fisher–Yates with your device's secure random numbers). Team sizes differ by at most one, bigger teams first." },
      { name: "Remembers your list", text: "Your last names list and number of teams stay on this device, so a weekly game is one tap. Clear removes the list (with Undo); Settings → Clear my data removes everything." },
      { name: "Copy and Share", text: "Copy gives a ready-to-paste text for any chat. Share opens your phone's share sheet; where there is none, it opens a window with WhatsApp and Copy." },
      { name: "Bring a list from a chat", text: "Paste a list from WhatsApp, Viber or notes — numbers, bullets, emoji and “[time] Name:” prefixes are removed automatically." },
      { name: "Link with the number of teams", text: "A link that ends in #/teams?teams=3 opens Teams with 3 teams selected. Names are never part of a link." },
      { name: "Works offline", text: "After the first visit Teams works without internet; install Quizmage to open it like an app." },
      { name: "Keyboard", text: "Ctrl+Enter (⌘+Enter on a Mac) in the names box makes the teams; Tab moves through every control." },
    ],
    faq: [
      { q: "Is Teams free?", a: "Yes. It is free and open source (MIT licence), with no ads and no sign-up." },
      { q: "Are the teams really fair?", a: "Yes. Teams uses the Fisher–Yates shuffle with your device's secure random numbers, so every split is equally likely. Team sizes differ by at most one." },
      { q: "Are the names sent anywhere?", a: "No. Everything is computed in your browser on your device. Names are not uploaded and are never put in links." },
      { q: "How many names and teams can I use?", a: "Up to 1,000 names and 2 to 10 teams. A name can have up to 100 characters. Two people can have the same name: a note under the box names them, so you can add an initial." },
      { q: "Does it work offline?", a: "Yes, after the first visit. You can also install it on your phone or computer to open it like an app." },
      { q: "How do I send the teams to my group chat?", a: "Tap Share and pick the chat app, or tap Copy and paste the text anywhere." },
      { q: "Can I take the list from WhatsApp?", a: "Yes. Copy the message with the list and paste it — Teams keeps only the names." },
    ],
  },
  bg: {
    steps: [
      "Напишете или поставете имената, по едно на ред или разделени със запетаи.",
      "Изберете броя на отборите с − и +.",
      "Натиснете „Направи отбори“.",
      "Не ви харесва разпределението? Натиснете „Разбъркай отново“ — после Копирай или Сподели.",
    ],
    features: [
      { name: "Честно разбъркване", text: "Всяко разпределение е еднакво вероятно (алгоритъм на Фишер–Йейтс със сигурните случайни числа на устройството). Отборите се различават с най-много един човек, по-големите са първи." },
      { name: "Помни списъка", text: "Последният списък с имена и броят отбори остават на това устройство, така че седмичният мач е на едно натискане. „Изчисти“ маха списъка (с възможност за отмяна); Настройки → Изтрий данните ми маха всичко." },
      { name: "Копиране и споделяне", text: "„Копирай“ дава готов текст за всеки чат. „Сподели“ отваря менюто за споделяне на телефона; където няма такова, отваря прозорец с WhatsApp и „Копирай“." },
      { name: "Списък от чат", text: "Поставете списък от WhatsApp, Viber или бележки — номерата, тиретата, емоджитата и „[час] Име:“ се махат автоматично." },
      { name: "Линк с броя отбори", text: "Линк, който завършва на #/teams?teams=3, отваря „Отбори“ с избрани 3 отбора. Имената никога не са част от линк." },
      { name: "Работи без интернет", text: "След първото посещение „Отбори“ работи без интернет; инсталирайте Quizmage, за да се отваря като приложение." },
      { name: "Клавиатура", text: "Ctrl+Enter (⌘+Enter на Mac) в полето с имената прави отборите; Tab минава през всички бутони." },
    ],
    faq: [
      { q: "Безплатен ли е инструментът „Отбори“?", a: "Да. Безплатен е, с отворен код (лиценз MIT), без реклами и без регистрация." },
      { q: "Наистина ли разпределението е честно?", a: "Да. Използва се алгоритъмът на Фишер–Йейтс със сигурните случайни числа на устройството, така че всяко разпределение е еднакво вероятно. Отборите се различават с най-много един човек." },
      { q: "Изпращат ли се имената някъде?", a: "Не. Всичко се изчислява в браузъра на Вашето устройство. Имената не се качват и не влизат в линкове." },
      { q: "Колко имена и отбори мога да имам?", a: "До 1000 имена и от 2 до 10 отбора. Едно име може да е до 100 знака. Двама души може да имат едно и също име: бележка под полето ги посочва, за да добавите инициал." },
      { q: "Работи ли без интернет?", a: "Да, след първото посещение. Можете и да го инсталирате на телефона или компютъра, за да се отваря като приложение." },
      { q: "Как да изпратя отборите в чата?", a: "Натиснете „Сподели“ и изберете приложението за чат, или „Копирай“ и поставете текста където искате." },
      { q: "Мога ли да взема списъка от WhatsApp?", a: "Да. Копирайте съобщението със списъка и го поставете — остават само имената." },
    ],
  },
  de: {
    steps: [
      "Schreib oder füge die Namen ein, einen pro Zeile oder durch Kommas getrennt.",
      "Wähle mit − und + die Zahl der Teams.",
      "Tippe auf „Teams auslosen“.",
      "Nicht zufrieden? Tippe auf „Neu mischen“ – dann kopiere oder teile die Teams.",
    ],
    features: [
      { name: "Faires Mischen", text: "Jede mögliche Aufteilung ist gleich wahrscheinlich (Fisher–Yates mit den sicheren Zufallszahlen deines Geräts). Die Teams unterscheiden sich um höchstens eine Person, die größeren zuerst." },
      { name: "Merkt sich deine Liste", text: "Deine letzte Namensliste und die Zahl der Teams bleiben auf diesem Gerät, so ist die wöchentliche Runde ein Tipp. „Leeren“ entfernt die Liste (mit „Rückgängig“); Einstellungen → „Meine Daten löschen“ entfernt alles." },
      { name: "Kopieren und Teilen", text: "„Kopieren“ gibt dir einen Text, den du in jeden Chat einfügen kannst. „Teilen“ öffnet das Teilen-Menü deines Handys; wo es keines gibt, öffnet sich ein Fenster mit WhatsApp und „Kopieren“." },
      { name: "Liste aus einem Chat", text: "Füge eine Liste aus WhatsApp, Viber oder deinen Notizen ein – Nummern, Aufzählungszeichen, Emojis und „[Uhrzeit] Name:“ werden automatisch entfernt." },
      { name: "Link mit der Zahl der Teams", text: "Ein Link, der auf #/teams?teams=3 endet, öffnet „Teams“ mit 3 gewählten Teams. Namen stehen nie in einem Link." },
      { name: "Funktioniert offline", text: "Nach dem ersten Besuch funktioniert „Teams“ ohne Internet; installiere Quizmage, um es wie eine App zu öffnen." },
      { name: "Tastatur", text: "Strg+Enter (⌘+Enter auf dem Mac) im Namensfeld lost die Teams aus; mit Tab erreichst du jedes Bedienelement." },
    ],
    faq: [
      { q: "Ist „Teams“ kostenlos?", a: "Ja. Es ist kostenlos und Open Source (MIT-Lizenz), ohne Werbung und ohne Anmeldung." },
      { q: "Sind die Teams wirklich fair?", a: "Ja. „Teams“ mischt nach Fisher–Yates mit den sicheren Zufallszahlen deines Geräts, so ist jede Aufteilung gleich wahrscheinlich. Die Teams unterscheiden sich um höchstens eine Person." },
      { q: "Werden die Namen irgendwohin geschickt?", a: "Nein. Alles wird in deinem Browser auf deinem Gerät berechnet. Namen werden nicht hochgeladen und stehen nie in Links." },
      { q: "Wie viele Namen und Teams sind möglich?", a: "Bis zu 1.000 Namen und 2 bis 10 Teams. Ein Name darf bis zu 100 Zeichen haben. Zwei Personen dürfen denselben Namen haben: Ein Hinweis unter dem Feld nennt sie, damit du eine Initiale ergänzen kannst." },
      { q: "Funktioniert es offline?", a: "Ja, nach dem ersten Besuch. Du kannst es auch auf deinem Handy oder Computer installieren und wie eine App öffnen." },
      { q: "Wie schicke ich die Teams in den Gruppenchat?", a: "Tippe auf „Teilen“ und wähle die Chat-App, oder tippe auf „Kopieren“ und füge den Text irgendwo ein." },
      { q: "Kann ich die Liste aus WhatsApp nehmen?", a: "Ja. Kopiere die Nachricht mit der Liste und füge sie ein – „Teams“ behält nur die Namen." },
    ],
  },
};

// The contract's `MiniAppEntry.help` loads this module and reads its default export.
export default help;

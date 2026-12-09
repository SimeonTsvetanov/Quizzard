import type { Messages } from "./en.ts";

/**
 * German texts of the special rounds and of the tiebreak questions (part of `de.ts`). Same keys as `en-special.ts`,
 * round names and style per docs/languages/GLOSSARY-de.md (Goldene Pyramide, Der Tresor, Lachrunde, Freies Spiel,
 * Stichfragen); rules shown to the teams speak of them in the third person. Written by Claude, not yet read by a
 * native speaker (languages SPEC D3, "beta").
 */
export const deSpecial: Pick<Messages, "roundKind" | "accepted" | "tiebreak" | "digit"> = {
  roundKind: {
    title: "Runde hinzufügen",
    text: "Wähle ihre Art. Eine Spezialrunde ist schon zum Ausfüllen vorbereitet.",
    standard: "Standardrunde",
    standardText: "Beliebig viele Fragen, mit der Zeit und den Punkten, die du wählst.",
    pyramid: "Goldene Pyramide",
    pyramidText: "4 Fragen, die 1, 2, 3 und 4 Antworten verlangen – 10 Punkte.",
    pyramidRules:
      "Frage 1 verlangt eine Antwort, Frage 2 zwei – bis zu vier Antworten bei Frage 4. Jede Antwort von der Liste bringt 1 Punkt: insgesamt 10 Punkte. Wer mehr Antworten schreibt als verlangt, bekommt für diese Frage 0 Punkte.",
    pyramidFixed:
      "Eine Goldene Pyramide hat genau 4 Fragen. Frage n verlangt n Antworten, deshalb bleiben sie an ihrem Platz.",
    pyramidPoints: "1 Punkt pro gültiger Antwort · insgesamt 10",
    safe: "Der Tresor",
    safeText:
      "5 Fragen, jede mit einer Ziffer beantwortet: der Code des Tresors. Alle 5 bringen einen Bonus.",
    safeRules:
      "Jede Antwort ist eine Ziffer von 0 bis 9 – die fünf Ziffern sind der Code des Tresors. 1 Punkt für jede richtige Ziffer; wer den ganzen Code knackt, bekommt {{bonus}} Bonuspunkte obendrauf.",
    safeFixed:
      "Der Tresor hat genau 5 Fragen – die fünf Ziffern seines Codes. Ihre Reihenfolge kann sich ändern.",
    safePoints: "1 Punkt pro richtiger Ziffer",
    laugh: "Lachrunde",
    laughText:
      "Jedes Team denkt sich einen Witz aus und erzählt ihn. Die zwei lustigsten gewinnen Punkte.",
    laughRules:
      "Jedes Team hat {{minutes}} Minuten, um sich einen Witz auszudenken. Eine Person aus dem Team erzählt ihn. Der Quizmaster wählt den lustigsten: {{first}} Punkte für den 1. Platz, {{second}} für den 2. Platz. Nur zwei Teams bekommen in dieser Runde Punkte.",
    laughFixed: "Diese Runde ist ein einziger Bildschirm: die Aufgabe und ihr Timer.",
    ownTitle: "Was die Teams sehen",
    laughNote:
      "Diese Runde hat keine Fragen: Der Bildschirm unten erscheint mit einem Timer. Seine Erklärung wird in der Sprache gezeigt, in der gespielt wird. Zeit und Punkte findest du in den Rundeneinstellungen.",
    ownExtra: "Weiterer Text auf dem Bildschirm (optional)",
    ownExtraHint: "Wird unter der Erklärung gezeigt, zum Beispiel ein Thema für die Witze.",
    laughPlaceholder: "Zum Beispiel: Der Witz muss vom Geburtstagskind handeln",
    laughPoints: "Nur die zwei lustigsten Teams bekommen Punkte",
    laughFirst: "Punkte für den 1. Platz",
    laughSecond: "Punkte für den 2. Platz",
    task: "Freies Spiel",
    taskText:
      "Ein Bildschirm mit deiner eigenen Aufgabe – malen, bauen, singen – mit Timer und Punkten, die du vergibst.",
    taskRules:
      "Jedes Team macht, was auf dem Bildschirm steht, bevor die Zeit abläuft. Der Quizmaster gibt jedem Team bis zu {{points}} Punkte.",
    taskFixed:
      "Diese Runde ist ein einziger Bildschirm: die Aufgabe und ihr Timer. Für eine weitere Aufgabe füge noch ein „Freies Spiel“ hinzu.",
    taskPoints: "Du vergibst die Punkte für jedes Team",
    taskMost: "Höchstpunktzahl pro Team",
    noAnswer:
      "Eine Aufgabe hat keine Antwort: Die Teams machen, was auf dem Bildschirm steht, und du vergibst die Punkte.",
    bonus: "Bonus für alle 5 Ziffern",
    bonusHint: "Kommt obendrauf: 5 + {{bonus}} = {{total}} Punkte.",
    pointsLabel: "Punkte",
    answerFixed: "Beantwortet mit: {{type}} – wie immer bei „{{round}}“.",
    keptHere: "Bleibt in dieser Runde: „{{round}}“ hat einen festen Satz Fragen.",
  },
  accepted: {
    hint: "Jede Antwort, die zählt. Frage {{n}} verlangt {{n}}; füge so viele weitere hinzu, wie du willst (alle 16 Bundesländer…). Eine eingefügte Liste mit einer Antwort pro Zeile wird aufgeteilt.",
    counter: "verlangt {{asks}} · {{count}} gültig",
    short_one: "Noch {{count}} hinzufügen, um {{asks}} zu erreichen",
    short_other: "Noch {{count}} hinzufügen, um {{asks}} zu erreichen",
    item: "Gültige Antwort {{n}}",
    add: "Antwort hinzufügen",
    remove: "Antwort {{n}} entfernen",
    full: "Höchstens {{max}} Antworten",
  },
  tiebreak: {
    section: "Stichfragen",
    text: "Werden nur gespielt, wenn zwei oder mehr Teams punktgleich auf dem 1. Platz landen: eine Frage nach der anderen, die nächstliegende Antwort gewinnt.",
    add: "Stichfragen hinzufügen",
    remove: "Stichfragen entfernen",
    removeTitle: "Stichfragen entfernen?",
    removeText_one: "{{count}} Stichfrage wird entfernt.",
    removeText_other: "{{count}} Stichfragen werden entfernt.",
    removed: "Stichfragen entfernt",
    name: "Stechen",
    nameLabel: "Name der Stichfragen",
    more: "Mehr zu den Stichfragen",
    rules:
      "Eine Frage nach der anderen: Die nächstliegende Antwort gewinnt sie. Das erste Team, das eine Frage allein gewinnt, gewinnt das Quiz.",
    rulesHint:
      "Bleibt das Feld leer, zeigt die Bühne den Text oben in der Sprache, in der gespielt wird.",
    points: "Keine Punkte: Die nächstliegende Antwort gewinnt jede Frage.",
    keepOne: "Behalte mindestens eine Frage oder entferne die Stichfragen.",
  },
  digit: {
    label: "Die Ziffer",
    hint: "Eine Ziffer, 0–9 – Ziffer {{n}} des Tresorcodes.",
    missing: "Wähle die Ziffer.",
  },
};

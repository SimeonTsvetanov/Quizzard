import type { Messages } from "./en.ts";

/** German texts of a game played alone: same keys as en, style per docs/languages/GLOSSARY-de.md; by Claude, not yet read by a native speaker (SPEC D3, "beta"). */
export const deSolo: Messages["solo"] = {
  yourAnswer: "Deine Antwort",
  yourAnswerIs: "Deine Antwort: {{text}}",
  yourPick: "deine Wahl",
  rightAnswer: "Richtige Antwort",
  answerLater: "Allein spielen: Die richtige Antwort kommt nach den Fragen der Runde.",
  noAnswer: "Keine Antwort",
  alone: "Allein spielen",
  aloneNote:
    "Allein spielen: Tippe deine Antwort an oder gib sie ein. Angetippte Antworten werden für dich gewertet. Eingegebene markierst du nach der Runde selbst als richtig oder falsch.",
  aloneTitle: "Nur ein Team behalten?",
  aloneText_one: "Das andere Team wird entfernt. Es hat {{points}}.",
  aloneText_other: "Die anderen {{count}} Teams werden entfernt. Sie haben zusammen {{points}}.",
  joinTitle: "Ein Team hinzufügen?",
  joinText_one: "Du spielst dann nicht mehr allein: {{count}} noch nicht gewertete Antwort fällt weg. Die bisherigen Punkte bleiben.",
  joinText_other: "Du spielst dann nicht mehr allein: {{count}} noch nicht gewertete Antworten fallen weg. Die bisherigen Punkte bleiben.",
  right: "Richtig",
  wrong: "Falsch",
  markRight: "Als richtig markieren",
  markWrong: "Als falsch markieren",
  markIt: "Markieren",
  markFirst: "Markiere zuerst jede eingegebene Antwort als richtig oder falsch.",
  roundSum: "Diese Runde: {{points}}",
  fromAnswers: "Aus deinen Antworten",
  outOf_one: "{{n}} von {{total}} Punkt",
  outOf_other: "{{n}} von {{total}} Punkten",
  laughEvery: "Denk dir einen Witz aus, solange der Timer läuft",
  laughPrizes:
    "Gib dir die Punkte selbst: den ersten Preis für einen sehr lustigen Witz, den zweiten für einen lustigen",
  laughFirst: "Sehr lustig",
  laughSecond: "Lustig",
  laughNone: "Nicht lustig",
};

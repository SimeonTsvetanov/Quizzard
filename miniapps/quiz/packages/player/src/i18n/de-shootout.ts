import type { Messages } from "./en.ts";

/** German texts of the shootout ("Stechen"): same keys as en, style per docs/languages/GLOSSARY-de.md; by Claude, not yet read by a native speaker (SPEC D3, "beta"). */
export const deShootout: Messages["shootout"] = {
  title: "Stechen!",
  sub: "{{count}} Teams gleichauf: {{points}}",
  rules:
    "Frage um Frage: Die genaueste Antwort gewinnt. Gewinnt ein Team eine Frage allein, gewinnt es das Quiz.",
  knockout: "Ab drei Teams scheidet aus, wer danebenliegt, während andere punkten.",
  kicker: "Stechen · Frage {{n}}",
  guess: "Zahl von {{team}}",
  readAs: "gelesen als {{value}}",
  invalid: "Keine Zahl",
  noAnswer: "Keine Antwort",
  noAnswerName: "{{team}}: keine Antwort",
  right: "{{team}} lag richtig",
  wrong: "{{team}} lag falsch",
  off: "{{n}} daneben",
  out: "Raus",
  dots: "{{team}}: {{scored}} getroffen, {{missed}} daneben",
  wins: "{{team}} gewinnt das Stechen!",
  level: "Noch Gleichstand – nächste Frage.",
  levelLast: "Noch Gleichstand – die Stichfragen sind aufgebraucht.",
  knocked: "Raus: {{teams}}",
  hintNumber: "Gib die Zahl jedes Teams ein, dann zeig die Antwort: Die genaueste gewinnt.",
  hintMark: "Zeig die Antwort und markiere, wer richtig lag.",
  skip: "Weiter zum Gleichstand",
  skipped: "Stichfragen übersprungen",
  replay: "Stichfragen spielen",
};

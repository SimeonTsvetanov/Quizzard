// The heroes' own texts in German (heroes PLAN §4; voice and words: docs/languages/GLOSSARY-de.md). Team names are
// filled in German quotes („Eulen“) with singular verbs („Eulen“ schubst „Füchse“ vom 1. Platz), as in Bulgarian:
// the quoted name stands for "the team", so any typed name reads right. A place is "{{nth}} Platz" with an ordinal
// of "1." and the article in the sentence ("den 1. Platz", "vom 1. Platz"). Written by Claude, not yet read by a
// native speaker (languages SPEC D3, "beta").
import type { HeroWords } from "./en.ts";

/** German texts of the heroes. */
export const de: HeroWords = {
  magic: {
    wizard: "beschießt {{b}} mit Sternen",
    banana: "bewirft {{b}} mit Bananen",
    alien: "feuert Herzchen auf {{b}}",
    duck: "dreht sich um und bespritzt {{b}} mit Wasser",
    unicorn: "schießt sein Horn auf {{b}}",
    bear: "bewirft {{b}} mit Plüschherzen",
    monkey: "schleudert mit dem Schweif Bananen auf {{b}}",
    rat: "bewirft {{b}} mit Käse",
    dragon: "speit Feuer auf {{b}}",
    cow: "spritzt Milch auf {{b}}",
    beaver: "zwinkert und bewirft {{b}} mit Blümchen",
  },
  scene: {
    magic: "{{a}} {{magic}} und holt sich den {{place}}",
    push: "{{a}} schubst {{b}} vom {{place}}",
    enter: "{{a}} betritt die Bühne und winkt allen zu",
    stepIn: "{{a}} nimmt den {{place}} ein",
    off: "{{a}} fliegt von der Bühne",
    edge: "{{a}} fliegt bis ganz an den Rand",
    toPlace: "{{a}} fliegt direkt auf den {{place}}",
    landOn: "{{a}} landet direkt auf {{b}}",
    getup: "{{a}} steht benommen auf",
    sulk: "{{a}} schmollt: runter vom Treppchen",
    fist: "{{a}} steht wütend auf und schwört {{b}} Rache",
    exit: "{{a}} verlässt mit gesenktem Kopf die Bühne",
    row: "Alle sind da. Wir warten auf die ersten Punkte.",
    standings: "Rangliste: {{list}}",
  },
  live: { after: "Nach {{round}}: {{list}}" },
  place: "{{nth}} Platz",
  gained: "+{{n}}",
  points: { one: "Punkt", other: "Punkte" },
  more: "+{{n}} weitere",
  ceremony: {
    win: "{{a}} holt den Pokal",
    clap: "{{a}} applaudiert",
    grumpy: "{{a}} klatscht widerwillig",
    sulk: "{{a}} schmollt",
    line: "Siegerehrung! {{parts}}.",
    share: "{{list}} teilen sich den Sieg",
  },
  shootout: { line: "Stechen! {{list}} treten an die Linie." },
  picker: { title: "Wähle einen Helden", button: "{{n}}. Held von {{team}}: {{hero}}. Ändern", short: "{{n}}. {{team}}. Helden ändern", team: "Team {{n}}", current: "gewählt", taken: "vergeben an {{team}}", hint: "Tippe auf einen Helden, um ihn zu ändern." },
  and: " und ",
};

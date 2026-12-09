// The Scores screen's Help in German (contract `HelpSection`): the same items as en.ts, in the same order, with
// the exact German UI labels of src/i18n/de.ts. Style per docs/languages/GLOSSARY-de.md ("du"); written by Claude,
// not yet read by a native speaker (languages SPEC D3, "beta").
import type { HelpSection } from "../contract.ts";

/** Quick-start steps with the exact German UI labels. */
export const stepsDe: readonly string[] = [
  "Schreib den Namen einer Person und tippe auf „Hinzufügen“. Wiederhole das für alle am Tisch, bis zu 50 Spieler.",
  "Tippe auf + oder − auf der Karte einer Person, um ihre Punkte um einen zu ändern.",
  "Tippe auf die Punktzahl selbst, um eine beliebige Zahl dazuzugeben oder abzuziehen, zum Beispiel 12 oder −12, und tippe dann auf „Übernehmen“.",
  "Schau auf die Karte „Rangliste“: Alle sind nach Punkten geordnet, mit 🥇 🥈 🥉 für die ersten drei.",
  "Tippe auf „Teilen“, um die Rangliste als Text zu schicken, oder auf „Punkte zurücksetzen“, um mit denselben Spielern neu zu spielen.",
];

/** The features' names, in the order of the English list. */
export const featureNamesDe = [
  "Bis zu 50 Spieler pro Spiel",
  "Tasten +1 / −1 und eigene Punkteänderungen",
  "Rangliste nach Punkten",
  "Eine Farbe für jeden Namen",
  "Rangliste als Text teilen",
  "Funktioniert nach dem ersten Besuch offline",
  "Spiel nur auf dem Gerät gespeichert",
] as const;

/** One sentence per feature, for Quizmage's Help. */
const FEATURE_TEXTS: Readonly<Record<(typeof featureNamesDe)[number], string>> = {
  "Bis zu 50 Spieler pro Spiel": "Füge alle am Tisch hinzu; ein Name darf bis zu 40 Zeichen haben.",
  "Tasten +1 / −1 und eigene Punkteänderungen": "Tippe auf + oder − für einen Punkt, oder tippe auf die Punktzahl, um eine beliebige Zahl dazuzugeben oder abzuziehen.",
  "Rangliste nach Punkten": "Alle sind nach Punkten geordnet, mit 🥇 🥈 🥉 für die ersten drei; bei Gleichstand teilen sich Spieler einen Platz.",
  "Eine Farbe für jeden Namen": "Die Palette neben einem Namen färbt das Namensfeld in einer von sieben Farben oder in deiner eigenen – für Spiele, in denen jeder eine Farbe hat.",
  "Rangliste als Text teilen": "„Teilen“ schickt die Rangliste in jeden Chat; wo es kein Teilen-Menü gibt, bietet ein Fenster WhatsApp und „Kopieren“.",
  "Funktioniert nach dem ersten Besuch offline": "Nach dem ersten Besuch öffnet sich der Punktezähler und funktioniert ohne Internet.",
  "Spiel nur auf dem Gerät gespeichert": "Spieler und Punkte bleiben in diesem Browser auf diesem Gerät; nichts wird irgendwohin geschickt.",
};

/** The German FAQ. */
export const faqDe: HelpSection["faq"] = [
  {
    q: "Ist „Punkte“ kostenlos?",
    a: "Ja. „Punkte“ gehört zu Quizmage und ist kostenlos – ohne Konto, ohne Anmeldung und ohne Werbung. Der Quellcode ist offen unter der MIT-Lizenz.",
  },
  {
    q: "Funktioniert „Punkte“ offline?",
    a: "Ja, nach dem ersten Besuch. Dein Browser behält eine Kopie von Quizmage, so öffnet sich „Punkte“ und zählt auch ohne Internet. Ein Hinweis oben zeigt, wenn du offline bist.",
  },
  {
    q: "Wo werden meine Punkte gespeichert, und werden sie irgendwohin geschickt?",
    a: "„Punkte“ speichert Spieler und Punkte im Speicher deines Browsers, nur auf diesem Gerät. Nichts geht an einen Server: Es gibt keine Konten, keine Cookies und keine Statistik. Wenn du die Daten der Seite im Browser löschst, ist das gespeicherte Spiel weg.",
  },
  {
    q: "Wie viele Spieler kann ich hinzufügen?",
    a: "„Punkte“ nimmt bis zu 50 Spieler pro Spiel. Jede Punktzahl kann von −999.999 bis 999.999 gehen.",
  },
  {
    q: "Wie teile ich das Ergebnis?",
    a: "Tippe auf der Karte „Rangliste“ auf „Teilen“. Das Teilen-Menü deines Geräts öffnet sich mit der Rangliste als Text; wo es kein Teilen-Menü gibt, bietet ein Fenster WhatsApp und „Kopieren“.",
  },
  {
    q: "Wie ziehe ich auf einem iPhone Punkte ab?",
    a: "Tippe auf die Punktzahl, um „Punkte ändern“ zu öffnen. Auf einem iPhone oder iPad hat die Tastatur, die sich öffnet, ein Minuszeichen: Schreib es vor die Zahl, zum Beispiel −8.",
  },
  {
    q: "Funktioniert „Punkte“ für jedes Spiel?",
    a: "Ja, für jedes Spiel mit Punkten, etwa Carcassonne, Star Realms, Kartenspiele oder einen Quizabend. „Punkte“ zählt die Punkte zusammen, die du eingibst, und zieht sie ab; die Regeln eines Spiels kennt es nicht.",
  },
];

/** The German Help. */
// Annotated as free of side effects, so a bundle that takes only the parts above drops the texts.
export const helpDe: HelpSection = {
  steps: stepsDe,
  features: /* @__PURE__ */ featureNamesDe.map((name) => ({ name, text: FEATURE_TEXTS[name] })),
  faq: faqDe,
};

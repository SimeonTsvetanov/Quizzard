import type { Messages } from "./en.ts";

/** German texts of the questions asked before something is lost and of the Undo strip: spread into de.ts as `confirm` and `undo`. */
export const deConfirm: Pick<Messages, "confirm" | "undo"> = {
  confirm: {
    removeTeamTitle: "{{team}} entfernen?",
    removeTeamText_one: "Das löscht {{points}} aus {{count}} Runde.",
    removeTeamText_other: "Das löscht {{points}} aus {{count}} Runden.",
    remove: "Entfernen",
    cancel: "Abbrechen",
    restartTitle: "Spiel neu starten?",
    restartText_one: "Das löscht {{points}} von {{count}} Team und geht zurück zum Start.",
    restartText_other: "Das löscht {{points}} von {{count}} Teams und geht zurück zum Start.",
    restart: "Neu starten",
    exitTitle: "Das Spiel verlassen?",
    exitKept: "Das Spiel bleibt gespeichert: „Spielen“ setzt es dort fort, wo du aufgehört hast.",
    exitLost: "Das Spiel eines Beispielquiz wird nicht gespeichert: „Spielen“ beginnt es von vorn.",
    exit: "Verlassen",
  },
  undo: {
    action: "Rückgängig",
    cleared: "Punkte gelöscht",
    restarted: "Das Spiel startet neu",
    jumped: "Du bist zu einem anderen Bildschirm gegangen",
    back: "Zurück, wo ich war",
  },
};

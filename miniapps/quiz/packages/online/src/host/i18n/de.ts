// The host's online words in German (the host is addressed with "du", the teams on the big screen with "ihr", as the
// stage's German does).
import type { HostWords } from "./words.ts";

/** German. */
export const DE: HostWords = {
  kicker: "Online spielen",
  waiting: "Wir warten auf die Teams",
  count: "{n} von {max} Teams",
  empty: "Ein Handy pro Team: Öffnet {address} oder scannt den Code.",
  startHint: "Los geht’s, sobald ein Team drin ist.",
  teamsHint: "Benenne ein Team hier um oder entferne es. Ein Team, das später beitritt, startet mit 0 Punkten.",
  join: "So kommt ihr rein",
  pin: "PIN",
  pinSpoken: "PIN {digits}",
  qr: "QR-Code zum Beitreten: {address}",
  teamName: "Name von Team {n}",
  remove: "{name} entfernen",
  removeTitle: "„{name}“ entfernen?",
  removeText: "Das Handy des Teams zeigt, dass es entfernt wurde. Das Team kann als neues Team wieder beitreten.",
  removeConfirm: "Entfernen",
  start: "Starten",
  answeredOf: "von {total} haben geantwortet",
  allAnswered: "Alle haben geantwortet",
  closeQuestion: "Frage schließen",
  closeTitle: "Den Raum schließen?",
  closeNone: "Noch ist kein Team drin. Der Raum wird geschlossen und seine PIN gilt nicht mehr.",
  closeOne: "1 Team ist drin. Sein Handy zeigt, dass der Raum geschlossen ist, und sein Name wird gelöscht.",
  closeMany: "{n} Teams sind drin. Ihre Handys zeigen, dass der Raum geschlossen ist, und ihre Namen werden gelöscht.",
  cancel: "Abbrechen",
  closeRoom: "Raum schließen",
  lostTitle: "Die Verbindung zum Raum ist abgebrochen",
  lostText: "Wir versuchen es weiter. Bis dahin bekommen die Handys keine Fragen. Nichts ist verloren: Die Punkte und Antworten bis jetzt sind auf diesem Gerät.",
  wait: "Warten",
  byHand: "Mit Punkten von Hand weiter",
};

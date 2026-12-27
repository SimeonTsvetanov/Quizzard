// The Answer sheet's Help in German (contract `HelpSection`): its own chunk, loaded only when German is on show (help.ts).
import type { HelpSection } from "./contract.ts";

/** Quick-start steps, every feature and the FAQ in German, in the order of the English ones. */
export const helpDe: HelpSection = {
  steps: [
    "Schreib die Antwort deines Teams in die erste Zeile. Auf dem Handy öffnet ein Tippen ein großes Feld über der Tastatur: Enter beginnt eine neue Zeile der Antwort, „Weiter“ geht zur nächsten. Am Computer geht Enter zur nächsten Antwort und Umschalt+Enter beginnt eine neue Zeile. Tippe auf „Antwort hinzufügen“ für eine weitere Frage.",
    "Wenn die Antworten vorgelesen werden, tippe auf ✓ für eine richtige oder auf ✗ für eine falsche Antwort.",
    "Die Punkte der Runde stehen rechts neben ihrem Namen, der Gesamtstand des ganzen Spiels oben rechts.",
    "Tippe auf das + neben den Rundennummern oben, wenn die nächste Runde beginnt. Tippe auf eine Nummer, um zu dieser Runde zurückzugehen.",
  ],
  features: [
    { name: "Was eine Zeile bringt", text: "Die Zahl am Ende jeder Zeile ist das, was diese Zeile bringt: 0 für eine falsche Antwort, die Punkte der Runde für eine richtige. Die Zahlen der markierten Zeilen ergeben zusammen die Runde." },
    { name: "Punkte einer Runde", text: "Jede richtige Antwort gibt 1 Punkt. Gibt eine ganze Runde etwas anderes, ändere die Zahl nach „Eine richtige Antwort gibt“, zum Beispiel 2; jede Zeile dieser Runde folgt." },
    { name: "Andere Punkte für eine Frage", text: "Schreib die Punkte ans Ende einer Zeile, zum Beispiel 6 oder 0,5: Die Zeile zählt mit diesen Punkten als richtig und bekommt einen grünen Rand. Eine 0 macht sie falsch." },
    { name: "Bonuspunkte", text: "„Bonuspunkte“ unter einer Runde gibt ihr zusätzliche Punkte oder zieht mit einem Minus welche ab, zum Beispiel −1." },
    { name: "Namen der Runden", text: "Eine Runde kann einen Namen wie „Geschichte“ haben; das ist freiwillig." },
    { name: "Frühere Runden", text: "Jede Runde ist oben eine Nummer mit ihren Punkten darunter. Tippe darauf, um die Runde zu öffnen und eine Antwort, eine Markierung oder die Punkte zu korrigieren; der Gesamtstand folgt sofort." },
    { name: "Antwort verschieben", text: "Halte die Nummer einer Zeile gedrückt und zieh sie nach oben oder unten, um die ganze Antwort zu verschieben; die Nummern passen sich an. Du kannst auch auf eine Nummer tippen und dann auf die Nummer der Stelle, an die sie soll, oder auf ihr die Pfeiltaste nach oben oder unten drücken." },
    { name: "Antworten verbergen", text: "Tippe oben in der Runde auf das Auge („Antworten verbergen“), um das Geschriebene unscharf zu machen, damit niemand neben dir es lesen kann; Markierungen und Punkte bleiben lesbar. Tippe noch einmal darauf, um die Antworten zu zeigen. Dieses Gerät merkt sich deine Wahl." },
    { name: "Auf diesem Gerät gespeichert", text: "Das Spiel bleibt in diesem Browser, bis du es leerst – auch wenn du die App schließt oder keine Verbindung hast." },
  ],
  faq: [
    { q: "Wie entferne ich eine Zeile, die ich aus Versehen hinzugefügt habe?", a: "Tippe auf dem Handy auf die Zeile, dann oben rechts im Feld auf den Papierkorb und auf „Entfernen“. Klicke am Computer auf den Papierkorb neben „Antwort hinzufügen“ („Antworten entfernen“), dann auf das rote − in der Zeile, dann auf „Fertig“. „Rückgängig“ holt eine entfernte Zeile für ein paar Sekunden zurück. Eine geleerte Zeile bleibt, bis du sie entfernst." },
    { q: "Ich habe mehr Runden, als oben Platz haben. Wie komme ich zu ihnen?", a: "Wische die Reihe der Rundennummern zur Seite oder tippe auf den Pfeil an ihrem Ende. Das + für eine neue Runde ist immer da. Ein Spiel kann bis zu 1.000 Runden haben." },
    { q: "Wie lösche ich eine Runde?", a: "Öffne die Runde, tippe ganz unten auf „Runde löschen“ und bestätige. „Rückgängig“ holt sie für ein paar Sekunden zurück." },
    { q: "Wie starte ich ein neues Spiel?", a: "Tippe oben auf den Radiergummi („Spiel leeren“) und bestätige. „Rückgängig“ holt das Spiel für ein paar Sekunden zurück." },
    { q: "Können die anderen Teams meinen Antwortbogen sehen?", a: "Nein. Er ist nur in diesem Browser auf deinem Gerät gespeichert und wird nirgendwohin geschickt." },
  ],
};

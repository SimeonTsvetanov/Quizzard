/**
 * German texts of the cards' "More" lists and of the check before Play and Export (part of `de.ts`). Same keys as
 * `en-more.ts`, style per docs/languages/GLOSSARY-de.md; written by Claude, not yet read by a native speaker
 * (languages SPEC D3, "beta").
 */
export const deMore = {
  menu: {
    failed: "Diese Liste konnte nicht geladen werden. Versuch es noch einmal.",
    close: "Schließen",
    preview: "Vorschau",
    playFrom: "Ab hier spielen",
    previewRound: "Vorschau dieser Runde",
    playRound: "Ab dieser Runde spielen",
    up: "Nach oben",
    down: "Nach unten",
    top: "Ganz nach oben",
    bottom: "Ganz nach unten",
    toRound: "In Runde verschieben…",
    pickRound: "Frage {{n}} verschieben in",
    duplicate: "Duplizieren",
    delete: "Löschen",
  },
  music: {
    hint: "Musik für das ganze Quiz: Jede Frage ohne Musik bekommt einen deiner Songs, in der Reihenfolge ihrer Namen, und wieder von vorn, wenn sie ausgehen. Ton- und Videofragen bekommen keinen.",
    fromFolder: "Ordner mit Songs auswählen",
    fromFiles: "Einzelne Songs auswählen",
    remove: "Musik entfernen",
    removed: "Die Musik ist von allen Fragen entfernt",
    reading: "Songs werden gelesen…",
    adding: "Song {{n}} von {{total}} wird hinzugefügt…",
    noSongs: "In deiner Auswahl wurden keine Songs gefunden.",
    noneTaken: "Keiner der Songs konnte hinzugefügt werden: {{names}}.",
    done_one: "{{count}} Frage hat Musik bekommen",
    done_other: "{{count}} Fragen haben Musik bekommen",
    fromSongs_one: ", aus {{count}} Song.",
    fromSongs_other: ", aus {{count}} Songs.",
    refused_one: "{{count}} Song konnte nicht hinzugefügt werden: {{names}}.",
    refused_other: "{{count}} Songs konnten nicht hinzugefügt werden: {{names}}.",
    left_one: "{{count}} Frage hat noch keine.",
    left_other: "{{count}} Fragen haben noch keine.",
    missing_one: "{{count}} Frage hat keine Musik",
    missing_other: "{{count}} Fragen haben keine Musik",
    missingTitle_one: "{{count}} Frage hat keine Musik",
    missingTitle_other: "{{count}} Fragen haben keine Musik",
    missingText:
      "Öffne eine Frage, um ihr einen Song zu geben, oder wähle Songs für alle diese Fragen.",
    where: "Runde {{round}} ({{name}}) – Frage {{n}}",
    fill: "Songs auswählen",
    pack: "Musik von Quizmage verwenden",
    packHint:
      "Kostenlose Musik (CC0) für jede Frage ohne Musik: wird erst heruntergeladen, wenn du hier tippst, etwa {{size}}.",
    packReading: "Liste der Songs wird geladen…",
    packProgress: "Musik wird heruntergeladen: {{n}} von {{total}}…",
    packOffline:
      "Die Musik von Quizmage braucht einmal das Internet. Verbinde dich und versuch es noch einmal – es wurde nichts hinzugefügt.",
    packFailed:
      "Die Musik konnte nicht heruntergeladen werden. Versuch es noch einmal – es wurde nichts hinzugefügt.",
    packCancelled: "Abgebrochen – es wurde nichts hinzugefügt.",
    packNone: "Jede Frage, die Musik haben kann, hat schon einen Song.",
    packAllHave: "Jede Frage hat schon Musik.",
  },
  unfinished: {
    text: {
      play: "Einer unfertigen Frage fehlt Text, Datei oder Antwort, und sie wird so gezeigt. Öffne eine, um sie fertigzustellen, oder spiel das Quiz so, wie es ist.",
      export:
        "Einer unfertigen Frage fehlt Text, Datei oder Antwort, und sie wird so exportiert. Öffne eine, um sie fertigzustellen, oder exportiere das Quiz so, wie es ist.",
    },
    go: { play: "Trotzdem spielen", export: "Trotzdem exportieren" },
    title_one: "{{count}} Frage ist nicht fertig",
    title_other: "{{count}} Fragen sind nicht fertig",
    where: "{{round}} · Frage {{n}}",
    empty: "Noch leer",
    more_one: "Und {{count}} weitere.",
    more_other: "Und {{count}} weitere.",
  },
  print: {
    button: "Antworten drucken",
    hint: "Ein Blatt für dich als Quizmaster: jede Frage mit Antwort, Erklärung, Notiz für den Quizmaster und Punkten, eine Runde pro Seite.",
    title: "Blatt für den Quizmaster – Fragen und Antworten",
    answer: "Antwort",
    explanation: "Erklärung",
    note: "Notiz für den Quizmaster",
    rules: "Regeln",
    noText: "(kein Fragetext)",
    noAnswer: "(noch keine Antwort)",
  },
};

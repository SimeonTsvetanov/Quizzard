/**
 * German texts of quiz files, the export and the slide (part of `de.ts`). Same keys as `en-files.ts`, style per
 * docs/languages/GLOSSARY-de.md; the slide speaks to the teams, so its two sentences to them use "ihr". Written by
 * Claude, not yet read by a native speaker (languages SPEC D3, "beta").
 */
export const deFiles = {
  file: {
    hint: "Eine Quizdatei bringt das Quiz mit seinen Bildern, Tönen und Videos zu einer anderen Person oder auf ein anderes Gerät, um dort weiterzuarbeiten – und sie ist deine Sicherung.",
    save: "Quizdatei speichern",
    share: "Teilen",
    saved: "„{{name}}“ gespeichert · {{size}}",
    saveFailed:
      "Die Quizdatei konnte nicht erstellt werden. Eine ihrer Mediendateien fehlt auf diesem Gerät.",
    open: "Quizdatei öffnen",
    openFailed: "Die Datei konnte nicht geöffnet werden. Versuch es noch einmal.",
    added: "„{{name}}“ wurde zu deinen Quizzen hinzugefügt",
    addedCopy: "Hinzugefügt als „{{name}}“",
    replaced: "„{{name}}“ wurde durch die Version aus der Datei ersetzt",
    same: "„{{name}}“ ist schon in deinen Quizzen – nichts wurde geändert",
    existsTitle: "„{{name}}“ ist schon in deinen Quizzen",
    existsText:
      "Die Datei enthält eine andere Version davon: Die aus der Datei wurde am {{theirs}} geändert, deine am {{mine}}. „Beide behalten“ fügt die aus der Datei als Kopie hinzu; „Ersetzen“ setzt sie an die Stelle von deiner.",
    replace: "Ersetzen",
    keepBoth: "Beide behalten",
    notQuiz:
      "„{{name}}“ ist keine Quizdatei von Quizmage. Quizdateien enden auf .quizzard; die .html-Datei aus „Zum Spielen exportieren“ ist nur zum Spielen.",
    newer:
      "„{{name}}“ wurde mit einer neueren Version von Quizmage erstellt. Aktualisiere die App und öffne die Datei dann noch einmal.",
    damaged: "„{{name}}“ ist beschädigt oder unvollständig. Lass sie dir noch einmal schicken.",
    mediaFormat:
      "„{{name}}“ kann nicht geöffnet werden: Die enthaltene Datei „{{file}}“ hat ein Format, das diese Version nicht annimmt.",
    mediaTooBig:
      "„{{name}}“ kann nicht geöffnet werden: Die enthaltene Datei „{{file}}“ liegt über der Grenze von {{limit}}.",
    quizTooBig:
      "„{{name}}“ kann nicht geöffnet werden: Seine Medien liegen über der Grenze von {{limit}} für ein Quiz.",
    noSpace: "Auf diesem Gerät ist nicht genug Speicherplatz für „{{name}}“ ({{size}}) frei.",
  },
  export: {
    progress: "Wird exportiert… {{percent}} %",
    fallbackName: "quiz",
    done: "„{{name}}“ gespeichert · {{size}}",
    saved:
      "Exportiert: {{name}} · {{size}}. Öffne die Datei auf dem Computer, an dem der Bildschirm hängt, oder auf einem Handy, um allein zu spielen – sie braucht kein Internet.",
    failed:
      "Das Quiz konnte nicht exportiert werden. Versuch es noch einmal; klappt es weiter nicht, öffne Quizmage einmal mit Internet, damit die Bühne auf diesem Gerät gespeichert wird.",
    bigTitle: "Diese Datei wird etwa {{size}} groß",
    bigText:
      "Dateien über {{limit}} lassen sich auf einem Handy vielleicht nicht öffnen oder sind zu groß zum Verschicken. Ein Laptop spielt sie ab.",
    bigConfirm: "Trotzdem exportieren",
  },
  slide: {
    emptyPrompt: "Hier erscheint deine Frage",
    laughTask:
      "Denkt euch einen Witz aus und bringt den Quizmaster zum Lachen! Eine Person aus eurem Team erzählt ihn allen.",
    emptyAnswer: "…",
    answer: "Antwort",
    unsupported: "In dieser Version nicht unterstützt",
    noFile: "Noch keine Datei",
    zoom: "Bild vergrößern",
    play: "Abspielen",
    pause: "Pause",
    restart: "Von vorn",
    tap: "Zum Abspielen tippen",
    round: "Runde",
    of: "{{n}} von {{total}}",
    write_one: "{{count}} Antwort schreiben",
    write_other: "{{count}} Antworten schreiben",
    over_one: "Mehr als 1 Antwort: 0 Punkte",
    over_other: "Mehr als {{count}} Antworten: 0 Punkte",
    accepted: "Gültige Antworten",
    more: "+{{n}} weitere",
    oneDigit: "Antwort mit einer Ziffer: 0–9",
    codeDigit: "Ziffer {{n}} des Codes",
    pyramid: "Goldene Pyramide, Frage {{n}} von {{total}}",
    safe: "Der Tresor, Ziffer {{n}} von {{total}}",
  },
};

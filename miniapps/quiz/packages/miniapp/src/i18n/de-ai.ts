/**
 * German texts of the AI windows: make a quiz, add rounds or questions, check the answers (part of `de.ts`).
 * Same keys as `en-ai.ts`, style per docs/languages/GLOSSARY-de.md; written by Claude, not yet read by a native
 * speaker (languages SPEC D3, "beta").
 */
export const deAi = {
  ai: {
    open: "Quiz mit KI erstellen",
    addRounds: "Runden mit KI schreiben",
    addQuestions: "Fragen mit KI schreiben",
    addTiebreak: "Stichfragen mit KI schreiben",
    check: "Antworten mit KI prüfen",
    intro: "Dein KI-Assistent schreibt die Fragen; Quizmage prüft sie und erstellt das Quiz.",
    introRounds:
      "Dein Assistent schreibt neue Runden für „{{name}}“. Quizmage prüft sie und fügt sie nach den vorhandenen Runden ein.",
    introQuestions:
      "Dein Assistent schreibt neue Fragen für „{{name}}“. Quizmage prüft sie und fügt sie am Ende der Runde ein.",
    introTiebreak_one:
      "Dein Assistent schreibt {{count}} weitere Stichfrage (das Quiz hat {{have}} von {{total}}). Quizmage prüft sie und fügt sie zu den Stichfragen hinzu.",
    introTiebreak_other:
      "Dein Assistent schreibt {{count}} weitere Stichfragen (das Quiz hat {{have}} von {{total}}). Quizmage prüft sie und fügt sie zu den Stichfragen hinzu.",
    introTiebreakMore:
      "Dieses Quiz hat seine 5 Stichfragen. Dein Assistent kann weitere schreiben: Quizmage prüft sie und fügt sie nach den vorhandenen ein.",
    introCheck:
      "Dein Assistent liest jede Frage mit ihrer Antwort und sagt, welche falsch aussehen. Nichts ändert sich von selbst: Du entscheidest.",
    private: "Quizmage schickt nichts an eine KI: Den Text überträgst du selbst.",
    stepWish: "1. Was möchtest du?",
    stepDoor: "1. Worum geht es im Quiz?",
    ideas: "Themenideen",
    more: "Weitere Optionen",
    summaryRounds_one: "{{count}} Runde",
    summaryRounds_other: "{{count}} Runden",
    summaryQuestions_one: "{{count}} Frage",
    summaryQuestions_other: "{{count}} Fragen",
    summarySpecials_one: "{{count}} Spezialrunde",
    summarySpecials_other: "{{count}} Spezialrunden",
    forget: "Antworten aus früheren KI-Quizzen vergessen ({{count}})",
    forgotten_one:
      "{{count}} Antwort aus früheren KI-Quizzen vergessen. Deine Quizze bleiben erhalten.",
    forgotten_other:
      "{{count}} Antworten aus früheren KI-Quizzen vergessen. Deine Quizze bleiben erhalten.",
    stepSend: "{{n}}. Gib es deinem Assistenten",
    stepPaste: "{{n}}. Antwort des Assistenten einfügen",
    topic: "Thema",
    topicPlaceholder: "Zum Beispiel: Musik der 90er",
    audience: "Wer spielt",
    audiences: {
      friends: "Freunde",
      colleagues: "Kollegen",
      family: "Familie mit Kindern",
      children: "Kinder, 8–12",
      teens: "Jugendliche",
      experts: "Quizfans",
    },
    difficulty: "Schwierigkeit",
    difficulties: { easy: "Leicht", medium: "Mittel", hard: "Schwer", mixed: "Gemischt" },
    name: "Name des Quiz",
    namePlaceholder: "Der Assistent wählt einen",
    language: "Sprache der Fragen",
    rounds: "Standardrunden",
    perRound: "Fragen pro Runde",
    count: "Neue Fragen",
    tiebreakCount: "Neue Stichfragen",
    seconds: "Zeit pro Frage",
    secondsValue: "{{n}} Sek.",
    minutesValue: "{{n}} Min.",
    points: "Punkte pro Frage",
    answers: "Antwortarten",
    specials: "Spezialrunden",
    about: "Über {{name}}",
    pictures: "Bilder aus freien Quellen",
    picturesAbout: "Über Bilder aus freien Quellen",
    keepOneAnswer: "Behalte mindestens eine Antwortart.",
    picturesInfo:
      "Eine Standardrunde besteht nur aus Bildern, und etwa jede vierte der übrigen Fragen bekommt auch eins. Der Assistent nennt nur, was ein Bild zeigt – einen Wikipedia-Artikel, die Flagge eines Landes, ein Logo oder Wappen, ein Gemälde –, und Quizmage lädt das freie Bild selbst von Wikimedia, FlagCDN oder dem Art Institute of Chicago herunter. Was nicht gefunden wird, geht zurück an den Assistenten; Urheber und Lizenz bleiben im Editor der Frage erhalten.",
    nothing: "Wähle mindestens eine Runde.",
    fewerRounds_one:
      "In dieses Quiz passt nur noch {{count}} Runde. Wähle weniger Standard- oder Spezialrunden.",
    fewerRounds_other:
      "In dieses Quiz passen nur noch {{count}} Runden. Wähle weniger Standard- oder Spezialrunden.",
    quizFull: "Dieses Quiz hat {{max}} Runden, mehr geht nicht. Entferne zuerst eine Runde.",
    roundFull: "Diese Runde hat {{max}} Fragen, mehr geht nicht.",
    gone: "Das Quiz oder die Runde wurde inzwischen entfernt. Schließ dieses Fenster.",
    extra: "Sonst noch etwas? (optional)",
    extraPlaceholder: "Zum Beispiel: eine Runde über unsere Stadt, nichts zu Leichtes",
    assistant: "Dein Assistent",
    assistants: { chatgpt: "ChatGPT", gemini: "Gemini", claude: "Claude", other: "Anderer" },
    copyOpen: "Kopieren und {{name}} öffnen",
    copy: "Anweisungen kopieren",
    share: "Mit einer App teilen",
    shareTitle: "Quizmage: Anweisungen für deine KI",
    opened: "Kopiert. Füge sie in einen neuen Chat in {{name}} ein und schick sie ab.",
    openedFilled:
      "ChatGPT öffnet sich mit den Anweisungen schon im Eingabefeld: Schick sie dort ab. Sie sind auch kopiert, falls das Feld leer bleibt.",
    openedFilledOnly:
      "ChatGPT öffnet sich mit den Anweisungen schon im Eingabefeld: Schick sie dort ab.",
    copied: "Kopiert. Füge sie bei deinem Assistenten ein und schick sie ab.",
    copiedLong:
      "Kopiert. Sie sind {{count}} Zeichen lang; manche Assistenten nehmen nur etwa {{max}} (Copilot). Wenn deiner sie abschneidet, wähle weniger Runden oder Fragen.",
    copiedLongCheck:
      "Kopiert. Sie sind {{count}} Zeichen lang; manche Assistenten nehmen nur etwa {{max}} (Copilot). Wenn deiner sie abschneidet, nimm ChatGPT, Gemini oder Claude.",
    copyFailed:
      "Kopieren hat nicht geklappt. Markiere die Anweisungen unten und kopiere sie selbst.",
    show: "Anweisungen anzeigen",
    instructions: "Die Anweisungen für deinen Assistenten",
    paste: "Einfügen",
    pasteNext: "Nächsten Teil einfügen",
    field: "Antwort des Assistenten",
    placeholder: "Hier kommt die Antwort hin…",
    make: "Quiz erstellen",
    makeRounds: "Runden hinzufügen",
    makeQuestions: "Fragen hinzufügen",
    makeCheck: "Ergebnisse anzeigen",
    step2Text:
      "Kopiere die Antwort des Assistenten und tippe dann auf „Einfügen“ – Quizmage übernimmt sie sofort.",
    partAdded: "Teil {{n}} hinzugefügt.",
    sharedCut:
      "Die Antwort bricht mittendrin ab. Schreib dem Assistenten „weiter“ und teile dann auch seinen nächsten Teil mit Quizmage.",
    stillPrompt:
      "Das sind die Anweisungen, nicht die Antwort. Kopiere die Antwort des Assistenten und tippe dann auf „Einfügen“.",
    pasteRefused:
      "Der Browser hat Quizmage die Zwischenablage nicht lesen lassen. Füge die Antwort selbst in das Feld ein.",
    empty: "Füge zuerst die Antwort des Assistenten ein.",
    noJson:
      "In diesem Text steht keine Antwort für Quizmage. Kopiere die Antwort des Assistenten und tippe dann auf „Einfügen“.",
    noRounds:
      "In dieser Antwort stehen keine Runden oder Fragen. Bitte deinen Assistenten, sie zu schreiben, kopiere dann seine ganze Antwort und tippe auf „Einfügen“.",
    broken:
      "Ein Teil der Antwort ist beschädigt, sodass Quizmage ihn nicht lesen kann. Bitte deinen Assistenten, die ganze Antwort noch einmal zu schicken, dann kopiere sie und tippe auf „Einfügen“.",
    cut: "Die Antwort bricht mittendrin ab. Schreib deinem Assistenten „weiter“, kopiere dann den nächsten Teil und tippe auf „Nächsten Teil einfügen“ – er wird angehängt.",
    cutMore:
      "{{parts}} Teile sind zusammengefügt, und die Antwort bricht immer noch mittendrin ab. Schreib noch einmal „weiter“, kopiere dann den nächsten Teil und tippe auf „Nächsten Teil einfügen“.",
    tooLong: "Dieser Text ist zu lang. Füge nur die Antwort des Assistenten ein.",
    failed:
      "Die Antwort konnte nicht gelesen werden. Bitte den Assistenten, sie noch einmal zu schicken.",
    notLoaded:
      "Dieser Teil der App wurde nicht geladen. Prüfe die Verbindung und versuch es noch einmal.",
    shared:
      "Unten steht der Text, der aus einer anderen App geteilt wurde. Tippe auf „{{button}}“.",
    picturesLoading: "Bilder werden heruntergeladen… {{done}} von {{count}}",
    waitCount: "{{done}} von {{count}}",
    waitTitle: "Bilder werden heruntergeladen",
    waitPlease: "Bitte warten…",
    picturesOffline:
      "Die Bilder konnten nicht heruntergeladen werden: keine Verbindung. Verbinde dich mit dem Internet und tippe noch einmal auf die Schaltfläche.",
    picturesBusy:
      "Eine Bildquelle ist gerade ausgelastet. Warte eine Minute und tippe noch einmal auf die Schaltfläche.",
    problems_one: "{{count}} Problem muss zuerst behoben werden",
    problems_other: "{{count}} Probleme müssen zuerst behoben werden",
    problemsText:
      "Kopiere diese Liste für deinen Assistenten und schick sie ab. Kopiere dann seine korrigierte Antwort und tippe oben auf „Einfügen“: Sie ersetzt die alte.",
    problemsTextAsIs:
      "Schick das an deinen Assistenten und füge seine neue Antwort oben ein – oder übernimm das Quiz so, wie es ist.",
    problemsTextTiebreak:
      "Schick das an deinen Assistenten und füge seine neue Antwort oben ein – oder übernimm sie so, wie sie ist: Die fehlenden Stichfragen kommen leer dazu, und „Stichfragen mit KI schreiben“ füllt sie später.",
    asIs: "So übernehmen",
    copyProblems: "Für den Assistenten kopieren",
    problemsCopied: "Kopiert. Füge es bei deinem Assistenten ein und schick es ab.",
    problemsCopyFailed:
      "Kopieren hat nicht geklappt. Markiere die Liste oben und kopiere sie selbst.",
    added: "„{{name}}“ ist in deinen Quizzen. Prüfe die Antworten, bevor du spielst.",
    adjusted_one: "{{count}} Detail wurde an die Grenzen von Quizmage angepasst: {{list}}.",
    adjusted_other: "{{count}} Details wurden an die Grenzen von Quizmage angepasst: {{list}}.",
    adjustedClose: "Hinweis schließen",
    adjustedParts: {
      quizName: "der Name des Quiz gekürzt",
      tiebreakLeftOut_one: "{{count}} Stichfrage weggelassen, weil ihr eine Antwort oder ein Text fehlte",
      tiebreakLeftOut_other: "{{count}} Stichfragen weggelassen, weil ihnen eine Antwort oder ein Text fehlte",
      times_one: "{{count}} Zeit auf {{min}} bis {{max}} Sekunden gesetzt",
      times_other: "{{count}} Zeiten auf {{min}} bis {{max}} Sekunden gesetzt",
      points_one: "{{count}} Punktwert auf 0 bis {{maxPoints}} gesetzt",
      points_other: "{{count}} Punktwerte auf 0 bis {{maxPoints}} gesetzt",
      texts_one: "{{count}} Text gekürzt",
      texts_other: "{{count}} Texte gekürzt",
      numbers_one: "{{count}} Zahl in ihre Grenzen gesetzt",
      numbers_other: "{{count}} Zahlen in ihre Grenzen gesetzt",
      lists_one: "{{count}} Antwortliste gekürzt",
      lists_other: "{{count}} Antwortlisten gekürzt",
      names_one: "{{count}} fehlender Name ergänzt",
      names_other: "{{count}} fehlende Namen ergänzt",
      ignored_one: "{{count}} Einstellung weggelassen",
      ignored_other: "{{count}} Einstellungen weggelassen",
      tiebreak_one: "{{count}} Stichfrage verschoben oder weggelassen",
      tiebreak_other: "{{count}} Stichfragen verschoben oder weggelassen",
      language: "die Sprache festgelegt",
      other_one: "{{count}} anderes Detail",
      other_other: "{{count}} andere Details",
    },
    roundsAdded_one: "{{count}} Runde hinzugefügt",
    roundsAdded_other: "{{count}} Runden hinzugefügt",
    questionsAdded_one: "{{count}} Frage hinzugefügt",
    questionsAdded_other: "{{count}} Fragen hinzugefügt",
    tiebreakAdded_one: "{{count}} Stichfrage hinzugefügt",
    tiebreakAdded_other: "{{count}} Stichfragen hinzugefügt",
    checkNone:
      "Dein Assistent hat nichts Falsches gefunden. Lies die Antworten trotzdem einmal, bevor du spielst.",
    checkFound_one: "{{count}} Stelle zum Prüfen",
    checkFound_other: "{{count}} Stellen zum Prüfen",
    checkPlace: "Runde {{round}}, Frage {{question}}",
    checkRound: "Runde {{round}}",
    checkQuiz: "Das ganze Quiz",
    checkMissing: "Diese Frage gibt es im Quiz nicht.",
    checkSuggestion: "Vorschlag: {{text}}",
    checkOpen: "Frage öffnen",
  },
};

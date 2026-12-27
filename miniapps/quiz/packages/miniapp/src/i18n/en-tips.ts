/** English texts of the wizard's tips (part of `en.ts`; screens/tips.ts) and of the guided start (screens/new-quiz-window.ts). Each fits two lines of a 360 px phone where it can. */
export const enTips = {
  tips: {
    label: "Tip from Quizmage",
    close: "Close the tip",
    library: "Hi, I'm Quizmage! Play a sample quiz — no typing.",
    // The heading of the guided start's last step: a first quiz's first question (screens/editor-guide.ts).
    editor: "Type a question and its answer — enough to play!",
    // On the quiz's page after that step's "Done" (DECISIONS 2026-12-13), under "Your quiz is ready to play.": `round` =
    // the round's name.
    ready: "Open {{round}} to add more questions.",
    // The same where the round is open beside the rounds (the two-pane layout, screens/common.ts `isWide`): `add` =
    // the "Add question" button's label.
    readyPane: "Ready to play. Add more questions with “{{add}}”.",
    stage: "“Next” goes on, ‹ goes back. “Menu” has every screen.",
    online: "Teams have phones? “Play online” sends them every question. They can change a round’s answers until you leave its questions.",
    marking: "Mark each answer ✓ or ✗. One that is the same as the right answer already has ✓.",
    tv: "On a TV? After “Play”: Menu → “Open audience window”.",
    export: "“Export” makes one file of the quiz to keep or send.",
    undo: "Deleted by mistake? Press “Undo”.",
  },
  // The guided start of a quiz made by hand (DECISIONS 2026-12-13): the wizard asks each step's question.
  guide: {
    name: "What is your quiz called?",
    kind: "What kind is the first round?",
    kindHint: "Standard suits most quizzes. You can add the other kinds later.",
    next: "Next",
    back: "Back",
    more: "More settings",
    skip: "Skip for now",
  },
} as const;

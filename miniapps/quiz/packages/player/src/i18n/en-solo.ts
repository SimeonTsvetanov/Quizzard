/** English texts of a game played alone (SOLO-SPEC): spread into en.ts as `solo`; bg-solo.ts must match. */
export const enSolo = {
  /** The name and placeholder of the field a typed answer goes in on the slide; the label of the answer given on the score screen. */
  yourAnswer: "Your answer",
  /** Under the right answer on an answer slide (S8). */
  yourAnswerIs: "Your answer: {{text}}",
  /** On an option picked, for screen readers (S8). */
  yourPick: "your pick",
  rightAnswer: "Right answer",
  /** The host panel's answer card on a question answered on the slide (§6 Q2): no right answer before the answer slides. */
  answerLater: "Playing alone: the right answer shows after the round's questions.",
  noAnswer: "No answer",
  /** The teams screen (S1, S7). */
  alone: "Play alone",
  aloneNote: "Playing alone: tap or type your answer on the screen. Tapped answers are scored for you. Typed answers you mark right or wrong yourself after the round.",
  /** "Play alone" asks first when a team it removes has points: `count` = the teams it removes. */
  aloneTitle: "Keep only one team?",
  aloneText_one: "The other team and its {{points}} will be removed.",
  aloneText_other: "The other {{count}} teams and their {{points}} will be removed.",
  joinTitle: "Add a team?",
  joinText_one: "The game is no longer played alone: your {{count}} answer not scored yet is dropped. The points so far stay.",
  joinText_other: "The game is no longer played alone: your {{count}} answers not scored yet are dropped. The points so far stay.",
  /** The score screen (S5, S6). */
  right: "Right",
  wrong: "Wrong",
  markRight: "Mark as right",
  markWrong: "Mark as wrong",
  markIt: "Mark it",
  markFirst: "Mark each typed answer as right or wrong first.",
  roundSum: "This round: {{points}}",
  /** The Scores dialog: a round whose points come from the marks. */
  fromAnswers: "From your answers",
  /** The final's title (S10): the points out of all the rounds could give; `count` = that total. */
  outOf_one: "{{n}} of {{total}} point",
  outOf_other: "{{n}} of {{total}} points",
  /** "Make the quizmaster laugh" with one team (S9): no rivals, the team gives its own points. */
  laughEvery: "Think up one joke while the timer runs",
  laughPrizes: "Give yourself the points: first prize for a very funny joke, second for a funny one",
  laughFirst: "Very funny",
  laughSecond: "Funny",
  laughNone: "Not funny",
  /** E-03: the laugh round's task on its slide, its "who tells it" line and the free game's rules, with no host. */
  laughTask: "Think up a joke that would make anyone laugh!",
  laughTell: "Tell it out loud or write it down",
  freeTask: "Do what the screen says, then give yourself the points",
  /** E-04: under the questions of a Golden pyramid kept by hand (SOLO-SPEC §8 P8): it has no fields, so it is played on paper. */
  onPaper: "Playing alone: write your answers on paper. After the answers, give yourself the points.",
  /** E-04: on the score screen of a round scored by hand (with answers, without). */
  selfCheck: "Check your answers, then give yourself the points.",
  selfScore: "Give yourself the points for this round.",
  /** E-08: under the title of a score screen with typed answers; beside the app's guess until the person confirms it. */
  markHint: "Mark each typed answer: ✓ right or ✗ wrong.",
  suggested: "Suggested: tap ✓ to confirm",
  /** E-14: a question whose answer can no longer change (Back to it). */
  locked: "Your answer is final",
  /** The Golden pyramid alone (SOLO-SPEC §8): under the right answers of an answer slide (P6). */
  yourAnswersAre: "Your answers: {{text}}",
  /** The entry window (P2): the name of each numbered field, and the button that closes it. */
  answerN: "Answer {{n}}",
  done: "Done",
  /** The score screen (P5): over a question's answers, and why an answer typed a second time gets no point. */
  rightAnswers: "Right answers",
  twice: "Same answer twice",
  /** The score screen: the ✓ / ✗ of one answer of a question, for screen readers. */
  itemName: "Question {{q}}, answer {{n}}",
};

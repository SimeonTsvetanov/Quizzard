// The words of the host's online screens (online SPEC O1, O2, O5, O6, O8; screens H2a–H6): the lobby, who answered,
// the marking of the answers and its points, the audience's window meanwhile, the room's card, closing the room and the
// lost connection. One object per language (en.ts, bg.ts, de.ts); `{name}` marks a value.

/** What the host's online screens say, in one language. */
export interface HostWords {
  /** The line over the lobby's heading. */
  readonly kicker: string;
  /** The lobby's heading. */
  readonly waiting: string;
  /** How many teams are in: `{n}`, `{max}`. */
  readonly count: string;
  /** The lobby before any team: `{address}` is the join address. */
  readonly empty: string;
  /** Under an empty lobby: why "Start" waits. */
  readonly startHint: string;
  /** Under a lobby with teams: what the host can do there. */
  readonly teamsHint: string;
  /** The name of the way in (the QR code, the address, the PIN). */
  readonly join: string;
  /** The label over the PIN. */
  readonly pin: string;
  /** The PIN read out digit by digit: `{digits}`. */
  readonly pinSpoken: string;
  /** The QR code's name: `{address}`. */
  readonly qr: string;
  /** Sends the invitation with the device's share sheet. */
  readonly shareInvite: string;
  /** Puts the invitation on the clipboard. */
  readonly copyInvite: string;
  /** The same button for a moment after it. */
  readonly copied: string;
  /** The clipboard refused: over the invitation, shown to copy by hand. */
  readonly copyFailed: string;
  readonly copyByHand: string;
  /** The invitation's first line: `{quiz}`; its marks are the language's own quotes. */
  readonly inviteTo: string;
  /** The same for a quiz without a name. */
  readonly inviteNameless: string;
  /** Its second line in a game with heroes… */
  readonly inviteTeam: string;
  /** …and in one without. */
  readonly inviteTeamPlain: string;
  /** Its last line, for a team that types the code: `{pin}`. */
  readonly inviteCode: string;
  /** The menu's part for a team that comes after Start. */
  readonly lateTitle: string;
  readonly lateNote: string;
  /** A team's name field: `{n}`. */
  readonly teamName: string;
  /** A team's remove button: `{name}`. */
  readonly remove: string;
  /** Removing a team asks first: `{name}`. */
  readonly removeTitle: string;
  readonly removeText: string;
  /** Removes the team. */
  readonly removeConfirm: string;
  /** The bar's main button in the lobby. */
  readonly start: string;
  /** After the number of teams that answered: `{total}`. */
  readonly answeredOf: string;
  /** Every team has answered. */
  readonly allAnswered: string;
  /** The bar's main button once every team has answered. */
  readonly closeQuestion: string;
  /** The same button where it ends a round whose earlier answers are still open. */
  readonly closeRound: string;
  /** Over the bar while the button says so: what the press ends. */
  readonly stillOpen: string;
  /** Leaving the lobby asks first. */
  readonly closeTitle: string;
  /** …with no team in. */
  readonly closeNone: string;
  /** …with one team in. */
  readonly closeOne: string;
  /** …with `{n}` teams in. */
  readonly closeMany: string;
  readonly cancel: string;
  /** Closes the room. */
  readonly closeRoom: string;
  /** The room cannot be reached. */
  readonly lostTitle: string;
  readonly lostText: string;
  /** Keeps waiting for the room. */
  readonly wait: string;
  /** Plays on as a game on this device. */
  readonly byHand: string;
  /** The room did not answer a lock, sent twice (the link is on). */
  readonly stuckTitle: string;
  readonly stuckText: string;
  /** Sends the show and the lock once more. */
  readonly tryAgain: string;
  /** The lobby's hint after a move off it was held: Start is the way on. */
  readonly startFirst: string;
  /** The marking view's heading while answers wait (H5a, H5b). */
  readonly markHeading: string;
  /** Its heading once every answer is marked (H5c). */
  readonly pointsHeading: string;
  /** The marking's name for screen readers, and the panel's line under the quiz's name. */
  readonly marking: string;
  /** The panel's card over the marking (H4a): `{n}`, `{of}`. */
  readonly markCard: string;
  /** The row of the round's questions over the marking. */
  readonly steps: string;
  /** After a question's number in that row, for screen readers: its answers are all marked. */
  readonly stepDone: string;
  /** Over the right answer. */
  readonly rightLabel: string;
  /** Over a list's accepted answers (a Golden pyramid). */
  readonly rightItems: string;
  /** ✓ of a row. */
  readonly markRight: string;
  /** ✗ of a row. */
  readonly markWrong: string;
  /** The row of the teams that gave nothing. */
  readonly noAnswer: string;
  /** Under that row. */
  readonly zeroPoints: string;
  /** Under a row the app has ticked as right (a perfect match); the host may still change it. */
  readonly proposed: string;
  /** The same under an answer of a list. */
  readonly proposedItem: string;
  /** Under a row the app has marked itself (a tapped answer). */
  readonly byApp: string;
  /** How many rows still wait for a tap: `{n}`. */
  readonly left: string;
  /** After "Time is up" when the round's answers come next: in place of the room's "Pens down…" for teams that answer on phones. */
  readonly endCue: string;
  /** Under "Answers" before a round's answers, in place of "Pens down — here is what was right". */
  readonly answersSub: string;
  /** Under it: the round after the answers, `{round}` = its name or {@link roundNumbered}, with its questions in brackets. */
  readonly answersNext: string;
  /** The same line after the last round. */
  readonly answersLast: string;
  /** A round without a name: `{no}`, `{of}`. */
  readonly roundNumbered: string;
  /** How many questions a round has: `{n}`, for one and for more. */
  readonly questionsOne: string;
  readonly questionsOther: string;
  /** Over the rows while one waits: what the host does with them. */
  readonly markHint: string;
  /** Under a row that waits for the host's ✓ or ✗. */
  readonly markWaits: string;
  /** In place of the count once no row waits. */
  readonly markDone: string;
  /** The keys of the marking, shown in the host's panel only. */
  readonly keys: string;
  /** Undo of the last mark: `{answer}`, `{mark}` (✓ or ✗). */
  readonly undo: string;
  /**
   * Over the points once every answer is marked. They reach the standings on the round's score screen in every round
   * kind (a standard round, a Golden pyramid, the Safe's count as a whole) — never with the "Next" that leaves the reveal.
   */
  readonly allMarked: string;
  /** A team's right answers of a list: `{n}`, `{of}`. */
  readonly itemsRight: string;
  /** The bar's main button after the marking. */
  readonly next: string;
  /** The big screen while the host marks in the panel (H4b). */
  readonly checking: string;
  readonly checkingSub: string;
  /** The panel's card about the room (H4a). */
  readonly room: string;
  /** Teams with a phone in the room: `{n}`. */
  readonly roomOnline: string;
  /** Until when the room keeps the answers: `{time}`. */
  readonly roomUntil: string;
}

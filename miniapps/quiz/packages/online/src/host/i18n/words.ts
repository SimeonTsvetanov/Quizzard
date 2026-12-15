// The words of the host's online screens (online SPEC O1, O2, O5, O8; screens H2a–H3b, H6): the lobby, who answered,
// closing the room and the lost connection. One object per language (en.ts, bg.ts, de.ts); `{name}` marks a value.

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
}

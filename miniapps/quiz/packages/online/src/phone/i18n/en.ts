// The phone page's words in English (online ARCHITECTURE §7; SPEC O10): one language loaded at a time, the room's, and
// before a room is known the browser's. `{name}` marks a value filled in by `fill`. bg.ts and de.ts have the same keys
// (test/phone-i18n.test.ts).

/** Every text of the phone page, by key. */
export const en = {
  "page.title": "Play online",
  "pin.kicker": "Play online",
  "pin.title": "Join the game",
  "pin.text": "Type the PIN from the big screen.",
  "pin.label": "PIN",
  "pin.qr": "Or point your camera at the QR code on the screen — it opens this page with the PIN.",
  "pin.enter": "Join",
  "pin.short": "Type all 6 digits of the PIN.",
  "pin.wrong": "There is no room with this PIN. Check the digits on the big screen.",
  "pin.offline": "No connection to the room. Check your internet — we keep trying.",
  "link.connecting": "Connecting…",
  "team.kicker": "Room {pin}",
  "team.title": "Your team",
  "team.name": "Team name",
  "team.hint": "This is how the room will see you.",
  "team.count": "{count}/{max}",
  "team.nameMissing": "Type your team's name.",
  "team.heroes": "Pick a hero",
  "team.taken": "Taken",
  "team.takenLabel": "{hero} — taken",
  "team.heroTaken": "Another team has just taken this hero — pick another one.",
  "team.late": "The game has already started: you join with 0 points for the rounds played.",
  "team.full": "The room is full: 12 teams are playing.",
  "team.join": "Join the game",
  "team.save": "Save",
  "team.cancel": "Cancel",
  "lobby.title": "You're in the game",
  "lobby.text": "Waiting for the quizmaster to start. Watch the big screen — the questions come here too.",
  "lobby.edit": "Change name or hero",
  "wait.title": "The next question is coming",
  "wait.text": "Watch the big screen.",
  "question.where": "Question {no} of {of}",
  "question.left": "{seconds} seconds left",
  "lost.title": "The connection dropped. Reconnecting…",
  "lost.kept": "Your team stays in the room.",
  "lost.saved": "The saved answer is in the room.",
  "removed.title": "The quizmaster removed your team",
  "removed.text": "If it was a mistake, tell the quizmaster. You can join again with the PIN from the screen.",
  "removed.again": "Join again",
  "over.title": "The game is over",
  "over.gone": "Thank you for playing! The room is closed and everything in it — names and answers — is deleted.",
  "over.soon": "Thank you for playing! The room closes within 30 minutes and everything in it — names and answers — is deleted.",
  "over.home": "Go to Quizmage",
  "replaced.title": "Your team plays on another screen",
  "replaced.text": "The game was opened in another tab or on another phone. Carry on there.",
  "outdated.title": "This page is out of date",
  "outdated.text": "Reload it to join the game.",
  "outdated.reload": "Reload",
} as const;

/** The keys of the phone page's texts. */
export type PhoneTextKey = keyof typeof en;
/** A language's texts: every key, a text each. */
export type PhoneTexts = Readonly<Record<PhoneTextKey, string>>;

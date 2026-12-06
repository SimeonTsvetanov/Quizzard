// What a host may know about the quiz creator beyond the contract, as a light module (no body code): the
// shell's Help reads it to offer "Show the tips again" (app/src/ui/help.ts), which forgets the tips seen.

/**
 * Key, inside the creator's storage area (`quizzard-quiz:v1:`), of the wizard's tips already shown on this
 * device (storage/tips.ts): removing it makes every tip show once more.
 */
export const TIPS_PREF_KEY = "tips.seen";

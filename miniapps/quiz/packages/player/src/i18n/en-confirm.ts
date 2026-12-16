/** English texts of the questions asked before something is lost and of the Undo strip: spread into en.ts as `confirm` and `undo`; bg-confirm.ts and de-confirm.ts must match. */
export const enConfirm = {
  confirm: {
    removeTeamTitle: "Remove {{team}}?",
    removeTeamText_one: "Its {{points}} in {{count}} round will be lost.",
    removeTeamText_other: "Its {{points}} in {{count}} rounds will be lost.",
    remove: "Remove",
    cancel: "Cancel",
    restartTitle: "Start the game again?",
    restartOnlineText: "You play online: start again with the same teams in the same room, and the phones stay. Or start a new game: the room closes now, the phones are told, and you choose again how to play.",
    restartSame: "Same teams",
    restartNew: "New game",
    restartText_one: "This clears {{points}} of {{count}} team and goes back to the start.",
    restartText_other: "This clears {{points}} of {{count}} teams and goes back to the start.",
    restart: "Start again",
    exitTitle: "Leave the game?",
    exitKept: "The game is kept: Play continues it where you left it.",
    exitLost: "A sample's game is not kept: Play starts it again from the beginning.",
    exit: "Leave",
  },
  undo: {
    action: "Undo",
    cleared: "Scores cleared",
    restarted: "The game starts again",
    jumped: "You went to another screen",
    back: "Back to where I was",
  },
};

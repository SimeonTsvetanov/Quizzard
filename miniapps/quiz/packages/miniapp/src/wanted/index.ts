// The one door to the files a quiz waits for (agents media SPEC §7; lazy: only a quiz that waits for one loads it): the
// quiz screen's line, the editor's words over its picker, a file picked there and the Undo of a wait the editor ended. The
// sheet is a door further (line.ts).
export { showLine, showNote } from "./line.ts";
export { fillPicked, offerWaitUndo } from "./picked.ts";

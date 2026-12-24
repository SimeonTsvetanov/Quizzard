// The one door to the files a quiz waits for (agents media SPEC §7; lazy: only a quiz that waits for one loads it): the
// quiz screen's line, the editor's words over its picker, and a file picked there. The sheet is a door further (line.ts).
export { noteText, showLine } from "./line.ts";
export { fillPicked } from "./picked.ts";

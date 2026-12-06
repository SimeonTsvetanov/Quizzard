// A paste cut into pieces at its ``` fence lines: each code block and each stretch of prose between them. A
// fence with a language inside an open block is the next message's block: the cut block never closed. Only a
// piece with brackets can carry the next part of an answer; prose lines before it ("continue", "Part 2 of 3")
// are left out of the joining.
import { INVISIBLE, isBlank } from "./scan.ts";

/** A fence line: three or more backticks or tildes and maybe a language. */
const FENCE = /^(?:`{3,}|~{3,})\s*[\w+#.-]*\s*$/;
/** Signs no one sees, taken off a line before it is compared with a fence. */
const UNSEEN = new RegExp(`[${INVISIBLE}]`, "g");
/** A line of prose: no bracket or quote mark, and a word of three letters or more. */
const PROSE_LINE = /^[^{}[\]"“”„«»]*\p{L}{3}[^{}[\]"“”„«»]*$/u;

/**
 * The pieces of a paste: its code blocks and the prose between them, without the fence lines.
 * @param text - what was pasted
 */
export function fencedPieces(text: string): string[] {
  const pieces: string[] = [];
  let lines: string[] = [];
  for (const line of text.split(/\r\n|\r|\n/)) {
    if (FENCE.test(line.replace(UNSEEN, "").trim())) {
      pieces.push(lines.join("\n"));
      lines = [];
    } else {
      lines.push(line);
    }
  }
  pieces.push(lines.join("\n"));
  return pieces.filter((piece) => !isBlank(piece));
}

/** Whether a piece may carry a part of an answer: it holds a bracket. */
export const isCode = (piece: string): boolean => /[{}[\]]/.test(piece);

/**
 * A piece without the prose lines before its code ("Part 2 of 3", "Here is the rest:").
 * @param piece - a piece that holds code
 */
export function withoutLeadingProse(piece: string): string {
  const lines = piece.split("\n");
  // The rest of a word of JSON cut in two (`f` + `alse`) is code, not prose.
  const isProse = (line: string): boolean => PROSE_LINE.test(line) && !["true", "false", "null"].some((word) => word.endsWith(line.replace(/,$/, "")));
  const first = lines.findIndex((line) => line.trim() !== "" && !isProse(line.trim()));
  return first <= 0 ? piece : lines.slice(first).join("\n");
}

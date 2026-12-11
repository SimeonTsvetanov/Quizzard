// The logo on the stage (DECISIONS 2026-12-11, package P2): the app's own logo (app/public/logo.svg) with its path data
// rounded to halves of a unit, written to src/assets/logo.svg by `node stage-logo.ts`. test/brand.test.ts holds the two
// together. The logo is a traced picture on a 512-unit grid written with two decimals and mostly relative commands, so
// a plain rounding of each number would add up along an outline (units by its end). Here every point is rounded where
// it really is: a relative step is written from the rounded point before it to the true point, so no point is ever
// more than a quarter of a unit from where it was — a twentieth of a pixel at the stage's 96 px, a fifth at 384. It
// takes 9,600 characters off every page that carries the stage (the exported quiz counts them, AC6).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** The app's logo and the stage's copy of it. */
export const LOGO_FILES = {
  app: fileURLToPath(new URL("../../../../app/public/logo.svg", import.meta.url)),
  stage: fileURLToPath(new URL("./src/assets/logo.svg", import.meta.url)),
} as const;

/** Numbers per segment of each command (arcs: rx ry rotation large sweep x y). */
const ARITY: Readonly<Record<string, number>> = { m: 2, l: 2, t: 2, h: 1, v: 1, c: 6, s: 4, q: 4, a: 7 };

/** A point: the true one and the one written so far. */
interface Pen {
  x: number;
  y: number;
}

const half = (value: number): number => Math.round(value * 2) / 2 || 0;

/** A number as short as SVG reads it: "0.5" → ".5", "-0.5" → "-.5". */
function short(value: number): string {
  return String(value).replace(/^(-?)0\./, "$1.");
}

/** Numbers one after another with a space only where two would read as one. */
function joined(values: readonly number[]): string {
  return values.map(short).reduce((text, part) => (text === "" || part.startsWith("-") || (part.startsWith(".") && /\.\d*$/.test(text)) ? `${text}${part}` : `${text} ${part}`), "");
}

/** Which of a segment's numbers are an x (0), a y (1) or neither (-1), by command. */
function axes(command: string): readonly number[] {
  if (command === "h") return [0];
  if (command === "v") return [1];
  if (command === "a") return [-1, -1, -1, -1, -1, 0, 1];
  return Array.from({ length: ARITY[command] ?? 0 }, (_, at) => at % 2);
}

/** One segment's numbers rounded; moves both pens to the segment's end. */
function segment(command: string, values: readonly number[], truth: Pen, drawn: Pen): number[] {
  const isRelative = command === command.toLowerCase();
  const kinds = axes(command.toLowerCase());
  const out = values.map((value, at) => {
    const axis = kinds[at] ?? -1;
    if (axis === -1) return half(value);
    const key = axis === 0 ? "x" : "y";
    const target = isRelative ? truth[key] + value : value;
    return isRelative ? half(half(target) - drawn[key]) : half(target);
  });
  // The end point is the segment's last x and last y.
  for (const key of ["x", "y"] as const) {
    const at = kinds.lastIndexOf(key === "x" ? 0 : 1);
    if (at === -1) continue;
    truth[key] = isRelative ? truth[key] + (values[at] ?? 0) : (values[at] ?? 0);
    drawn[key] = isRelative ? half(drawn[key] + (out[at] ?? 0)) : (out[at] ?? 0);
  }
  return out;
}

/**
 * Path data with every point rounded to a half unit, where it really is.
 * @param data - a `d` attribute's value (arc flags written as numbers of their own)
 */
export function roundPath(data: string): string {
  const truth: Pen = { x: 0, y: 0 };
  const drawn: Pen = { x: 0, y: 0 };
  let start = { truth: { ...truth }, drawn: { ...drawn } };
  let text = "";
  for (const [, letter = "", body = ""] of data.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const numbers = (body.match(/-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? []).map(Number);
    const size = ARITY[letter.toLowerCase()] ?? 0;
    const written: number[] = [];
    for (let at = 0; at === 0 || at < numbers.length; at += Math.max(size, 1)) {
      // A move's later pairs are lines, relative after a relative move ("m" → "l", "M" → "L").
      const command = at > 0 && letter.toLowerCase() === "m" ? String.fromCharCode(letter.charCodeAt(0) - 1) : letter;
      written.push(...segment(command, numbers.slice(at, at + size), truth, drawn));
      if (at === 0 && letter.toLowerCase() === "m") start = { truth: { ...truth }, drawn: { ...drawn } };
    }
    if (letter.toLowerCase() === "z") {
      Object.assign(truth, start.truth);
      Object.assign(drawn, start.drawn);
    }
    text += `${letter}${joined(written)}`;
  }
  return text;
}

/**
 * An SVG with the data of each of its paths rounded ({@link roundPath}).
 * @param svg - the picture's text
 */
export function roundSvgPaths(svg: string): string {
  return svg.replace(/ d="([^"]*)"/g, (_, data: string) => ` d="${roundPath(data)}"`);
}

// Run as a script: writes the stage's copy from the app's logo.
if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(LOGO_FILES.stage, roundSvgPaths(readFileSync(LOGO_FILES.app, "utf8")));

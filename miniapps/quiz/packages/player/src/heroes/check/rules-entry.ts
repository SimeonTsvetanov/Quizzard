// The validator's rules for a mascot's registry entry (the line in mascots.ts) and a new family's magic words
// (MASCOT-FORMAT.md §4, §5, §6). An entry comes in as JSON or as the TypeScript object literal of mascots.ts.
import { PLAYER_LANGUAGES, type Lang } from "../../hero-types.ts";
import type { Mascot } from "../../mascots.ts";
import { error, warning, type Finding } from "./findings.ts";
import { OPTIONAL_PARTS, ROOT_PROPERTIES } from "./rig.ts";
import { queryAll, type ArtNode } from "./tree.ts";

/** An entry as a new mascot brings it: the registry line, and its magic words when its family is new. */
export interface MascotEntry extends Mascot {
  readonly words?: Readonly<Record<Lang, string>>;
}

/** The magic words of every registered family, by language (heroes/words/<lang>.ts, `magic`). */
export type FamilyWords = Readonly<Record<Lang, Readonly<Record<string, string>>>>;

const KEYS: ReadonlySet<string> = new Set(["id", "family", "name", "grumpy", "parts", "shot", "cup", "root", "words"]);
const ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const NAME = /^[\p{L}\p{N}](?:[\p{L}\p{N} '-]*[\p{L}\p{N}])?$/u;
const PX = /^-?\d+(?:\.\d+)?px$/;

/**
 * Reads an entry: JSON, or the object literal of mascots.ts (unquoted keys, trailing commas, `//` line comments,
 * an optional `export const x =` / `export default` before it). Strings must be double-quoted.
 * @param text - the entry's text
 * @throws {@link SyntaxError} when it reads as neither
 */
export function parseEntry(text: string): unknown {
  const body = text
    .split("\n")
    .filter((line) => !/^\s*\/\//.test(line))
    .join("\n")
    .replace(/^\s*export\s+(?:default|const\s+[\w$]+\s*(?::[^=]+)?=)\s*/, "")
    .replace(/\s*(?:as\s+const|satisfies\s+[\w$[\]]+)?\s*[;,]?\s*$/, "");
  // Keys are quoted and trailing commas dropped outside the string literals only (their text stays as written).
  const json = body
    .split(/("(?:[^"\\\n]|\\.)*")/)
    .map((piece, index) => (index % 2 === 1 ? piece : piece.replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":').replace(/,(\s*[}\]])/g, "$1")))
    .join("");
  return JSON.parse(json);
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Checks an entry against the rules and the other mascots.
 * @param value - the entry, as read by {@link parseEntry} (or a registered mascot)
 * @param others - every other registered mascot
 * @param file - the drawing's file name, when known: it must be `<id>.svg`
 * @returns the findings, and the entry when it is one at all (its id, family and name are strings)
 */
export function checkEntry(value: unknown, others: readonly Mascot[], file?: string): { entry: MascotEntry | null; findings: Finding[] } {
  if (!isRecord(value)) return { entry: null, findings: [error("entry", "the entry must be an object: { id, family, name, … }")] };
  const findings: Finding[] = [];
  for (const key of Object.keys(value)) if (!KEYS.has(key)) findings.push(error("entry", `the entry has an unknown key "${key}": allowed are ${[...KEYS].join(", ")}`));
  const { id, family, name } = value;
  if (typeof id !== "string" || !ID.test(id) || id.length > 24) findings.push(error("entry", `id ${JSON.stringify(id)} must be lowercase words joined by hyphens, at most 24 characters (it is the file name and what saves carry)`));
  if (typeof family !== "string" || !ID.test(family) || family.length > 16) findings.push(error("entry", `family ${JSON.stringify(family)} must be one lowercase word (or words joined by hyphens), at most 16 characters`));
  if (typeof name !== "string" || !NAME.test(name) || name.length > 14) findings.push(error("entry", `name ${JSON.stringify(name)} must be 1–14 letters, digits, spaces, hyphens or apostrophes, starting and ending with a letter or digit (it is a team's default name)`));
  if (typeof id !== "string" || typeof family !== "string" || typeof name !== "string") return { entry: null, findings };
  if (file !== undefined && file !== `${id}.svg`) findings.push(error("entry", `the drawing is ${file} but the id is "${id}": name the file ${id}.svg`));
  const clash = others.find((other) => other.name.toLowerCase() === name.toLowerCase());
  if (clash !== undefined) findings.push(error("entry", `name "${name}" is already ${clash.id}'s: every hero's name is a team's default name, so pick another`));
  findings.push(...checkOptions(value));
  // Safe: the keys and the three strings are checked above; the options' shapes by checkOptions (findings say what is wrong).
  return { entry: value as unknown as MascotEntry, findings };
}

/** The entry's options: grumpy, parts, shot, cup, root. */
function checkOptions(value: Record<string, unknown>): Finding[] {
  const findings: Finding[] = [];
  const { grumpy, parts, shot, cup, root } = value;
  if (grumpy !== undefined && grumpy !== true) findings.push(error("entry", "grumpy is either true or left out"));
  if (parts !== undefined) {
    const names = Object.keys(OPTIONAL_PARTS);
    const isList = Array.isArray(parts) && parts.every((part) => typeof part === "string" && names.includes(part)) && new Set(parts).size === parts.length;
    if (!isList) findings.push(error("entry", `parts is a list of distinct optional parts: ${names.map((part) => `"${part}"`).join(", ")}`));
  }
  if (shot !== undefined && !(isRecord(shot) && typeof shot["selector"] === "string" && isNumberIn(shot["nose"], 180))) findings.push(error("entry", 'shot is { selector: ".ch-…", nose: degrees from -180 to 180 }'));
  if (cup !== undefined && !(isRecord(cup) && typeof cup["selector"] === "string" && isNumberIn(cup["dx"], 60))) findings.push(error("entry", 'cup is { selector: ".ch-…", dx: SVG units from -60 to 60 }'));
  if (root !== undefined) findings.push(...checkRootValues(root));
  return findings;
}

function isNumberIn(value: unknown, limit: number): boolean {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= limit;
}

function checkRootValues(root: unknown): Finding[] {
  if (!isRecord(root)) return [error("entry", `root is an object of ${[...ROOT_PROPERTIES].join(", ")} → "<n>px"`)];
  return Object.entries(root).flatMap(([property, value]) => {
    if (!ROOT_PROPERTIES.has(property)) return [error("entry", `root sets ${property}: only ${[...ROOT_PROPERTIES].join(", ")} are per-mascot values (pack.css header)`)];
    return typeof value === "string" && PX.test(value) ? [] : [error("entry", `root ${property} is ${JSON.stringify(value)}: write a length like "-24px"`)];
  });
}

/**
 * The entry's selectors find their parts in the art: the shot inside a spark, the cup's part anywhere.
 * @param entry - the entry
 * @param root - the drawing
 */
export function checkSelectors(entry: MascotEntry, root: ArtNode): Finding[] {
  const findings: Finding[] = [];
  const check = (key: "shot" | "cup", selector: string, within: string): void => {
    const matches = queryAll(root, selector);
    if (matches === null) findings.push(error("entry", `${key}.selector "${selector}" must be classes joined by spaces or ">" (like ".ch-head > .ch-horn")`));
    else if (matches.length === 0 || queryAll(root, `${within} ${selector}`)?.length === 0) findings.push(error("entry", `${key}.selector "${selector}" finds nothing inside ${within} in the art`));
  };
  if (entry.shot !== undefined && typeof entry.shot.selector === "string") check("shot", entry.shot.selector, ".ch-fx-spark");
  if (entry.cup !== undefined && typeof entry.cup.selector === "string") check("cup", entry.cup.selector, ".ch-all");
  if (entry.parts?.includes("horn") === true && entry.shot === undefined) findings.push(warning("entry", 'the entry has a horn but no shot: a horn in a spark is a projectile only with shot: { selector: ".ch-horn", nose }'));
  return findings;
}

/**
 * A new family brings its magic words; a known family's words are not repeated.
 * @param entry - the entry
 * @param words - the registered families' words
 */
export function checkWords(entry: MascotEntry, words: FamilyWords): Finding[] {
  const isKnown = PLAYER_LANGUAGES.every((lang) => Object.hasOwn(words[lang], entry.family));
  if (isKnown) return entry.words === undefined ? [] : [warning("words", `family "${entry.family}" already has its magic words: the entry's words are not used (drop them)`)];
  const given: unknown = entry.words;
  if (!isRecord(given)) return [error("words", `family "${entry.family}" is new: add words: { ${PLAYER_LANGUAGES.map((lang) => `${lang}: "…{{b}}…"`).join(", ")} } — what its magic does to {{b}}, the hero it hits`)];
  return PLAYER_LANGUAGES.flatMap((lang) => {
    const text = given[lang];
    if (typeof text !== "string" || text.trim() === "") return [error("words", `words.${lang} is missing: what the magic does to {{b}}`)];
    const marks = [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]);
    if (marks.length !== 1 || marks[0] !== "b") return [error("words", `words.${lang} "${text}" must name the hit hero once as {{b}} and nothing else in {{…}}`)];
    return text.length > 60 ? [error("words", `words.${lang} has ${String(text.length)} characters: keep it under 60 (it is one caption line)`)] : [];
  });
}

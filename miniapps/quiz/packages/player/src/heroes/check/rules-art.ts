// The validator's rules for the drawing itself: root, colours, inline styles, the rig's parts and their places,
// the sparks, the pivots, the optional parts, the path data and the size (MASCOT-FORMAT.md §2, §6).
import { LITERAL_COLOUR } from "./css.ts";
import { error, warning, type Finding } from "./findings.ts";
import {
  INSIDE, MAX_ART_CHARACTERS, MAX_ART_ELEMENTS, ONCE_PARTS, OPTIONAL_PARTS, PIVOTS, ROOT, SOME_PARTS, SPARK, SPARK_STYLE, SPARKS, STYLE_PROPERTIES,
} from "./rig.ts";
import { descendants, isInside, type ArtNode } from "./tree.ts";

/** An optional rig part's name (an entry's `parts`). */
export type OptionalPart = keyof typeof OPTIONAL_PARTS;

const KNOWN_CLASSES: ReadonlySet<string> = new Set([...ONCE_PARTS, ...SOME_PARTS, SPARK, ...Object.values(OPTIONAL_PARTS).map((part) => part.className)]);

/** The elements with a class. */
const withClass = (nodes: readonly ArtNode[], name: string): ArtNode[] => nodes.filter((node) => node.classes.includes(name));

/**
 * The root's class and viewBox.
 * @param root - the drawing
 */
export function checkRoot(root: ArtNode): Finding[] {
  const found: Finding[] = [];
  if (root.attributes["class"] !== ROOT.className) found.push(error("root", `the root <svg> needs class="${ROOT.className}" and nothing else (it has ${JSON.stringify(root.attributes["class"] ?? "")})`));
  if (root.attributes["viewBox"] !== ROOT.viewBox) found.push(error("root", `the root <svg> needs viewBox="${ROOT.viewBox}" (the rig's frame; feet on y ≈ 228)`));
  return found;
}

/**
 * Colours only through paint classes: no fill or stroke attribute, no literal colour in any attribute.
 * @param nodes - every element of the drawing, the root first
 * @param isImported - one of the seven drawings imported before the format: their colour attributes are warnings
 *   (a `url()` or an escape is an error for every drawing)
 */
export function checkColours(nodes: readonly ArtNode[], isImported: boolean): Finding[] {
  const report = isImported ? warning : error;
  const found: Finding[] = [];
  for (const node of nodes) {
    for (const [name, value] of Object.entries(node.attributes)) {
      if (/url\(|\\/i.test(value)) found.push(error("colour", `<${node.tag}${classText(node)}> has ${name}="${value}": no url() or escape in the art, ever`));
      else if (name === "fill" || name === "stroke") found.push(report("colour", `<${node.tag}${classText(node)}> has ${name}="${value}": drop the attribute and give the element a paint class (a new colour = a class in paint.css + its token in palette.css)`));
      else if (LITERAL_COLOUR.test(value)) found.push(report("colour", `<${node.tag}${classText(node)}> has a literal colour in ${name}="${value}": colours are paint classes`));
    }
  }
  return found;
}

/**
 * Inline styles: only a pivot and the sparks' flight.
 * @param nodes - every element of the drawing
 */
export function checkStyles(nodes: readonly ArtNode[]): Finding[] {
  return nodes.flatMap((node) =>
    node.declarations
      .filter(([property]) => !STYLE_PROPERTIES.has(property))
      .map(([property]) => error("style", `<${node.tag}${classText(node)}> sets ${property} in style="…": only transform-origin (pivots) and --sx/--sy/--ss (sparks) may be inline; anything else is a paint class`)),
  );
}

/**
 * Every rig part the right number of times, and no unknown `.ch-*` class.
 * @param root - the drawing
 */
export function checkParts(root: ArtNode): Finding[] {
  const nodes = descendants(root);
  const found: Finding[] = [];
  for (const part of ONCE_PARTS) {
    const count = withClass(nodes, part).length;
    if (count === 0) found.push(error("part", `.${part} is missing: every animation that moves it would do nothing (copy it from a registered drawing)`));
    else if (count > 1) found.push(error("part", `.${part} appears ${String(count)} times: the rig needs it once`));
  }
  for (const part of SOME_PARTS) if (withClass(nodes, part).length === 0) found.push(error("part", `.${part} is missing: the rig needs at least one`));
  const unknown = new Set(nodes.flatMap((node) => node.classes.filter((name) => (name === ROOT.className || name.startsWith("ch-")) && !KNOWN_CLASSES.has(name))));
  for (const name of unknown) found.push(error("part", `.${name} is not a part of the rig (classes starting ch- are the rig's; name your paint classes with your own prefix)`));
  return found;
}

/**
 * Every part inside the part that moves it.
 * @param root - the drawing
 */
export function checkPlaces(root: ArtNode): Finding[] {
  const found: Finding[] = [];
  for (const node of descendants(root)) {
    for (const name of node.classes) {
      const parents = INSIDE[name];
      if (parents === undefined) continue;
      const isPlaced = parents.includes(ROOT.className) ? node.parent !== null : isInside(node, parents);
      if (!isPlaced) found.push(error("place", `.${name} must be inside ${parents.map((parent) => `.${parent}`).join(" or ")}: the animations move it with that part`));
    }
  }
  return found;
}

/**
 * Five sparks, each drawn, each with its flight.
 * @param root - the drawing
 */
export function checkSparks(root: ArtNode): Finding[] {
  const sparks = withClass(descendants(root), SPARK);
  const found: Finding[] = [];
  if (sparks.length !== SPARKS) found.push(error("spark", `the art has ${String(sparks.length)} .${SPARK} groups: the magic and the bursts need exactly ${String(SPARKS)}`));
  found.push(...checkCastOrigin(sparks));
  sparks.forEach((spark, index) => {
    if (spark.tag === "g" && spark.children.length === 0) found.push(error("spark", `spark ${String(index + 1)} is an empty group: draw the spark (or the projectile) inside it, or make the spark a shape itself`));
    const set = new Set(spark.declarations.map(([property]) => property));
    const missing = SPARK_STYLE.filter((property) => !set.has(property));
    if (missing.length > 0) found.push(error("spark", `spark ${String(index + 1)} lacks ${missing.join(", ")} in its style: --sx/--sy = where it flies (px), --ss = how big it grows`));
  });
  return found;
}

/**
 * The cast origin: one group in `.ch-fx` holds the `.ch-fx-flash` first and the five sparks next (pack.css sends
 * the burst of the n-th spark by `:nth-child(2…6)`).
 */
function checkCastOrigin(sparks: readonly ArtNode[]): Finding[] {
  const group = sparks[0]?.parent;
  if (group === undefined || group === null) return [];
  const isOneGroup = sparks.every((spark) => spark.parent === group);
  const isOrdered = group.children[0]?.classes.includes("ch-fx-flash") === true && sparks.every((spark, index) => group.children[index + 1] === spark);
  if (isOneGroup && isOrdered) return [];
  return [error("spark", `the sparks must be the 2nd to 6th children of one group (the cast origin, like <g transform="translate(198 172)">) whose 1st child is the .ch-fx-flash: the bursts fly by that order`)];
}

/**
 * Every part the animations turn has its pivot.
 * @param root - the drawing
 */
export function checkPivots(root: ArtNode): Finding[] {
  const nodes = descendants(root);
  return PIVOTS.flatMap((part) =>
    withClass(nodes, part)
      .filter((node) => !node.declarations.some(([property]) => property === "transform-origin"))
      .map(() => error("pivot", `.${part} has no style="transform-origin:…px …px": give the point it turns round (a shoulder, a hip, the feet)`)),
  );
}

/**
 * The optional parts the art has are the entry's, each in its place.
 * @param root - the drawing
 * @param declared - the entry's `parts`; `null` = no entry (only the places are checked)
 */
export function checkOptional(root: ArtNode, declared: readonly OptionalPart[] | null): Finding[] {
  const nodes = descendants(root);
  const found: Finding[] = [];
  for (const [name, part] of Object.entries(OPTIONAL_PARTS)) {
    const present = withClass(nodes, part.className);
    const isDeclared = declared?.includes(name as OptionalPart) ?? present.length > 0;
    if (isDeclared && present.length === 0) found.push(error("optional", `the entry declares parts: ["${name}"] but the art has no .${part.className}: draw it or drop it from parts`));
    if (!isDeclared && present.length > 0) found.push(error("optional", `the art has .${part.className} but the entry does not declare parts: ["${name}"]: add it (or drop the part)`));
    if (part.isOnce && present.length > 1) found.push(error("optional", `.${part.className} appears ${String(present.length)} times: the rig needs it once`));
    for (const parent of part.inside) {
      const isPlaced = parent === ROOT.className ? present.some((node) => node.parent === root) : present.some((node) => isInside(node, [parent]));
      if (present.length > 0 && !isPlaced) found.push(error("optional", `.${part.className} must sit ${parent === ROOT.className ? "right under the root" : `inside .${parent}`}`));
    }
  }
  const turn = withClass(nodes, OPTIONAL_PARTS.turn.className)[0];
  if (turn !== undefined && !descendants(turn).some((node) => node.classes.includes("ch-all"))) found.push(error("optional", ".ch-turn must wrap .ch-all (the whole body turns round)"));
  return found;
}

const NUMBER = String.raw`[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?`;
/** One arc's seven arguments by the SVG path grammar (flags are one character, so "0174.7" is 0, 1, 74.7). */
const ARC = new RegExp(String.raw`^[\s,]*(${NUMBER})[\s,]*(${NUMBER})[\s,]*(${NUMBER})[\s,]*([01])[\s,]*([01])[\s,]*(${NUMBER})[\s,]*(${NUMBER})`);

/** Tells whether the arguments of one A command are one or more well-formed arcs. */
function isArcs(text: string): boolean {
  let rest = text;
  let count = 0;
  while (rest.trim() !== "") {
    const match = ARC.exec(rest);
    if (match === null) return false;
    rest = rest.slice(match[0].length);
    count += 1;
  }
  return count > 0;
}

/**
 * Well-formed path data: path `d` has only path commands and numbers, and every arc reads.
 * @param nodes - every element of the drawing
 */
export function checkPaths(nodes: readonly ArtNode[]): Finding[] {
  const found: Finding[] = [];
  for (const node of nodes.filter((element) => element.tag === "path")) {
    const data = node.attributes["d"] ?? "";
    if (!/^[MmLlHhVvCcSsQqTtAaZz\d\s,.eE+-]+$/.test(data)) found.push(error("path", `<path${classText(node)}> has d="${data.slice(0, 32)}…" with characters outside path data`));
    for (const match of data.matchAll(/[Aa]([^A-Za-z]*)/g)) {
      if (!isArcs(match[1] ?? "")) found.push(error("path", `<path${classText(node)}> has a malformed arc "A${(match[1] ?? "").trim()}": seven numbers, the 4th and 5th a single 0 or 1`));
    }
  }
  return found;
}

/**
 * The drawing's size: characters as shipped (line breaks dropped) and elements.
 * @param source - the SVG text
 * @param elements - its number of elements
 */
export function checkSize(source: string, elements: number): Finding[] {
  const characters = source.replace(/\n/g, "").length;
  const found: Finding[] = [];
  if (characters > MAX_ART_CHARACTERS) found.push(error("size", `the drawing has ${String(characters)} characters (line breaks dropped); keep it under ${String(MAX_ART_CHARACTERS)}: round coordinates to whole numbers or .5, merge paths of one paint class`));
  if (elements > MAX_ART_ELEMENTS) found.push(error("size", `the drawing has ${String(elements)} elements; keep it under ${String(MAX_ART_ELEMENTS)}: merge shapes of one paint class into one path`));
  return found;
}

function classText(node: ArtNode): string {
  return node.classes.length > 0 ? ` class="${node.classes.join(" ")}"` : "";
}

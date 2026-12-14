// The validator's rule `optional`: the optional rig parts a drawing has are exactly its entry's `parts`, each in its
// place — the turn wraps the whole body, the horn sits on the head and in a spark, the tail hangs right in `.ch-all`
// behind the body and holds nothing of the rig but the glow (MASCOT-FORMAT.md §2, §6).
import { error, type Finding } from "./findings.ts";
import { OPTIONAL_PARTS, ROOT, TAIL_PLACE } from "./rig.ts";
import { descendants, isInside, type ArtNode } from "./tree.ts";

/** An optional rig part's name (an entry's `parts`). */
export type OptionalPart = keyof typeof OPTIONAL_PARTS;

/** The elements with a class. */
const withClass = (nodes: readonly ArtNode[], name: string): ArtNode[] => nodes.filter((node) => node.classes.includes(name));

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
  return [...found, ...withClass(nodes, OPTIONAL_PARTS.tail.className).flatMap((tail) => checkTail(tail, nodes))];
}

/**
 * One tail's exact place ({@link TAIL_PLACE}): what it holds, its parent, its order before the legs and the body. A
 * tail outside `.ch-all` already has its finding above, so only one inside it is checked here.
 * @param tail - a `.ch-tail`
 * @param nodes - every element of the drawing in document order
 */
function checkTail(tail: ArtNode, nodes: readonly ArtNode[]): Finding[] {
  if (!isInside(tail, [TAIL_PLACE.parent])) return [];
  const found: Finding[] = [];
  const mayHold: readonly string[] = TAIL_PLACE.mayHold;
  const held = new Set(descendants(tail).flatMap((node) => node.classes.filter((name) => name.startsWith("ch-") && !mayHold.includes(name))));
  if (held.size > 0) found.push(error("optional", `.ch-tail holds ${[...held].map((name) => `.${name}`).join(", ")}: the cast swings and scales everything in the tail round its root, so keep only the tail's own shapes (and .ch-fx-glow) in it and move the rest out`));
  const parent = tail.parent;
  if (parent?.classes.includes(TAIL_PLACE.parent) !== true) {
    const where = parent?.classes.find((name) => name.startsWith("ch-"));
    found.push(error("optional", `.ch-tail sits inside ${where === undefined ? "a plain <g>" : `.${where}`}: make it a direct child of .${TAIL_PLACE.parent}, so it turns round its own root and nothing else moves it`));
    return found;
  }
  const tailAt = nodes.indexOf(tail);
  const after = TAIL_PLACE.before.filter((name) => {
    const at = nodes.findIndex((node) => node.classes.includes(name));
    return at !== -1 && at < tailAt;
  });
  if (after.length > 0) found.push(error("optional", `.ch-tail comes after ${after.map((name) => `.${name}`).join(" and ")}: put it before ${TAIL_PLACE.before.map((name) => `.${name}`).join(" and ")} in .${TAIL_PLACE.parent}, so it is drawn behind the body`));
  return found;
}

// A drawing as plain data: the tree of its tags, read with the art's own subset (art/subset.ts), and a matcher
// for the few selectors the mascots' registry uses (`.ch-head`, `.ch-head > .ch-horn`, `.ch-fx-spark .ch-horn`).
// Pure: no DOM, so the validator runs the same in Node and in a page.
import { readAttributes, readTags, type ArtTag, type Declaration } from "../art/subset.ts";

/** One element of a drawing. */
export interface ArtNode {
  readonly tag: ArtTag;
  readonly attributes: Readonly<Record<string, string>>;
  /** Its inline style, as declarations (`transform-origin`, `--sx` …). */
  readonly declarations: readonly Declaration[];
  readonly classes: readonly string[];
  readonly children: ArtNode[];
  readonly parent: ArtNode | null;
}

/**
 * Reads a drawing into a tree.
 * @param source - SVG text of the subset (line breaks between tags are fine)
 * @throws {@link Error} ("hero art: …") on anything outside the subset or a tree that is not one `<svg>` root
 */
export function parseArt(source: string): ArtNode {
  const open: ArtNode[] = [];
  let root: ArtNode | null = null;
  for (const tag of readTags(source)) {
    if (tag.isClosing) {
      if (open.pop()?.tag !== tag.name) throw new Error(`hero art: </${tag.name}> closes nothing open`);
      continue;
    }
    const parent = open.at(-1) ?? null;
    const isRoot = root === null && tag.name === "svg";
    if (!isRoot && (parent === null || tag.name === "svg")) throw new Error(`hero art: <${tag.name}> is not inside the one <svg> root`);
    const { attributes, declarations } = readAttributes(tag.attributes);
    const classes = (attributes["class"] ?? "").split(/\s+/).filter((name) => name !== "");
    const node: ArtNode = { tag: tag.name, attributes, declarations, classes, children: [], parent };
    if (isRoot) root = node;
    else parent?.children.push(node);
    if (!tag.isEmpty) open.push(node);
  }
  if (root === null || open.length > 0) throw new Error("hero art: no complete <svg> root");
  return root;
}

/**
 * Every element under a node, in document order (the node itself not included).
 * @param node - the root
 */
export function descendants(node: ArtNode): ArtNode[] {
  return node.children.flatMap((child) => [child, ...descendants(child)]);
}

/** One compound of a selector: its classes, and how it relates to the compound before it. */
interface Step {
  readonly classes: readonly string[];
  readonly isChild: boolean;
}

/**
 * Reads a selector of class compounds joined by descendant (space) or child (`>`) combinators.
 * @param selector - like `.ch-head > .ch-horn`
 * @returns its steps, or `null` for anything else (ids, tags, attributes, pseudo-classes)
 */
export function readSelector(selector: string): readonly Step[] | null {
  const tokens = selector.trim().replace(/\s*>\s*/g, " > ").split(/\s+/);
  const steps: Step[] = [];
  let isChild = false;
  for (const token of tokens) {
    if (token === ">") {
      if (isChild || steps.length === 0) return null;
      isChild = true;
      continue;
    }
    if (!/^(?:\.[a-z][\w-]*)+$/.test(token)) return null;
    steps.push({ classes: token.slice(1).split("."), isChild });
    isChild = false;
  }
  return steps.length > 0 && !isChild ? steps : null;
}

/**
 * Every element under `root` that a selector of {@link readSelector} matches.
 * @param root - the drawing's root
 * @param selector - class compounds with descendant and child combinators
 * @returns the matches, or `null` when the selector is outside that grammar
 */
export function queryAll(root: ArtNode, selector: string): ArtNode[] | null {
  const steps = readSelector(selector);
  if (steps === null) return null;
  return descendants(root).filter((node) => matchesFrom(node, steps, steps.length - 1));
}

function matchesFrom(node: ArtNode, steps: readonly Step[], index: number): boolean {
  const step = steps[index];
  if (step === undefined) return true;
  if (!step.classes.every((name) => node.classes.includes(name))) return false;
  if (index === 0) return true;
  if (step.isChild) return node.parent !== null && matchesFrom(node.parent, steps, index - 1);
  for (let up = node.parent; up !== null; up = up.parent) if (matchesFrom(up, steps, index - 1)) return true;
  return false;
}

/**
 * Tells whether a node lies inside an element with one of the classes.
 * @param node - the node
 * @param classes - any of these on an ancestor
 */
export function isInside(node: ArtNode, classes: readonly string[]): boolean {
  for (let up = node.parent; up !== null; up = up.parent) {
    const own = up.classes;
    if (classes.some((name) => own.includes(name))) return true;
  }
  return false;
}

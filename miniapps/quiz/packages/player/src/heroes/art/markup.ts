// Reads the heroes' SVG art (art/*.svg) into elements without an HTML sink: a strict reader of the small
// subset the seven drawings use, building with createElementNS (heroes PLAN §1.3). A `style` attribute
// never reaches the DOM — under the page's hashed style-src the browser would refuse a copied one — its
// declarations are kept as data and set on every copy with style.setProperty (CSSOM is allowed).
import { svg } from "../../render/svg.ts";

/** The elements the art may contain. */
type ArtTag = "svg" | "g" | "path" | "circle" | "ellipse" | "rect";

const TAGS: ReadonlySet<string> = new Set<ArtTag>(["svg", "g", "path", "circle", "ellipse", "rect"]);

/** The attributes the art may carry: geometry and paint only — no `on*`, no `href`, no `id`. */
const ATTRIBUTES: ReadonlySet<string> = new Set([
  "class", "viewBox", "d", "cx", "cy", "r", "rx", "ry", "x", "y", "width", "height", "fill", "stroke", "stroke-width", "opacity", "transform", "style",
]);

/** One tag with the whitespace around it: `<name a="v">`, `<name a="v"/>` or `</name>`. No text, comments or entities. */
const TAG = /\s*<(\/?)([a-zA-Z]+)((?:\s+[a-zA-Z][\w:-]*="[^"<>&]*")*)\s*(\/?)>\s*/y;
const ATTRIBUTE = /([a-zA-Z][\w:-]*)="([^"]*)"/g;
/** A declaration of a `style` attribute: a property and a plain value (lengths, numbers, words). */
const DECLARATION = /^\s*(--[\w-]+|[a-z][a-z-]*)\s*:\s*([-\w .%]+?)\s*$/;

/** A property and its value. */
type Declaration = readonly [property: string, value: string];

/** The inline styles of one element of the art, by its position in document order (0 = the root). */
export interface StyledPart {
  readonly index: number;
  readonly declarations: readonly Declaration[];
}

/** Read art: a tree that carries no `style` attribute, and the styles each copy gets. */
export interface Art {
  readonly template: SVGSVGElement;
  readonly styles: readonly StyledPart[];
}

interface Tag {
  readonly name: ArtTag;
  readonly isClosing: boolean;
  readonly isEmpty: boolean;
  readonly attributes: string;
}

/**
 * Reads one drawing.
 * @param source - SVG text of the subset: elements `svg g path circle ellipse rect`, double-quoted attributes
 *   of a fixed list, whitespace between tags; nothing else
 * @throws {@link Error} on anything outside the subset (text, comments, entities, `<script>`, `on*`, `href` …)
 *   or a tree that is not one `<svg>` root — the art is the repo's own data, so this is a bug
 */
export function readArt(source: string): Art {
  const open: SVGElement[] = [];
  const styles: StyledPart[] = [];
  let root: SVGSVGElement | null = null;
  let count = 0;
  for (const tag of readTags(source)) {
    if (tag.isClosing) {
      if (open.pop()?.tagName !== tag.name) throw new Error(`hero art: </${tag.name}> closes nothing open`);
      continue;
    }
    const { attributes, declarations } = readAttributes(tag.attributes);
    if (declarations.length > 0) styles.push({ index: count, declarations });
    count += 1;
    const parent = open.at(-1);
    let element: SVGElement;
    if (root === null && tag.name === "svg") {
      root = svg("svg", attributes);
      element = root;
    } else if (parent !== undefined && tag.name !== "svg") {
      element = svg(tag.name, attributes);
      parent.append(element);
    } else {
      throw new Error(`hero art: <${tag.name}> is not inside the one <svg> root`);
    }
    if (!tag.isEmpty) open.push(element);
  }
  if (root === null || open.length > 0) throw new Error("hero art: no complete <svg> root");
  return { template: root, styles };
}

/**
 * Returns a new copy of read art with its inline styles set through CSSOM.
 * @param art - from {@link readArt}; its template is never changed, so every copy starts clean
 */
export function cloneArt(art: Art): SVGSVGElement {
  // because a deep clone of an <svg> element is an <svg> element
  const copy = art.template.cloneNode(true) as SVGSVGElement;
  const parts = [copy, ...copy.querySelectorAll<SVGElement>("*")];
  for (const { index, declarations } of art.styles) {
    const part = parts[index];
    if (part === undefined) throw new Error(`hero art: no element ${String(index)} for its style`);
    for (const [property, value] of declarations) part.style.setProperty(property, value);
  }
  return copy;
}

function* readTags(source: string): Generator<Tag> {
  const reader = new RegExp(TAG.source, TAG.flags);
  while (reader.lastIndex < source.length) {
    const at = reader.lastIndex;
    const match = reader.exec(source);
    if (match === null) throw new Error(`hero art: not in the subset at offset ${String(at)}: ${JSON.stringify(source.slice(at, at + 24))}`);
    const [, slash = "", name = "", attributes = "", selfClose = ""] = match;
    if (!isArtTag(name)) throw new Error(`hero art: <${name}> is not allowed`);
    if (slash !== "" && (attributes !== "" || selfClose !== "")) throw new Error(`hero art: malformed </${name}>`);
    yield { name, isClosing: slash !== "", isEmpty: selfClose !== "", attributes };
  }
}

function isArtTag(name: string): name is ArtTag {
  return TAGS.has(name);
}

function readAttributes(text: string): { attributes: Record<string, string>; declarations: Declaration[] } {
  const attributes: Record<string, string> = {};
  let declarations: Declaration[] = [];
  for (const [, name = "", value = ""] of text.matchAll(ATTRIBUTE)) {
    if (!ATTRIBUTES.has(name)) throw new Error(`hero art: attribute ${name} is not allowed`);
    if (Object.hasOwn(attributes, name) || (name === "style" && declarations.length > 0)) throw new Error(`hero art: attribute ${name} twice`);
    if (name === "style") declarations = readStyle(value);
    else attributes[name] = value;
  }
  return { attributes, declarations };
}

function readStyle(text: string): Declaration[] {
  return text
    .split(";")
    .filter((part) => part.trim() !== "")
    .map((part) => {
      const match = DECLARATION.exec(part);
      if (match === null) throw new Error(`hero art: style ${JSON.stringify(part)} is not a plain declaration`);
      const [, property = "", value = ""] = match;
      return [property, value] as const;
    });
}

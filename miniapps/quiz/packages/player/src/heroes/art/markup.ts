// Reads the heroes' SVG art (art/*.svg) into elements without an HTML sink: a strict reader of the small
// subset the drawings use, building with createElementNS (heroes PLAN §1.3). A `style` attribute
// never reaches the DOM — under the page's hashed style-src the browser would refuse a copied one — its
// declarations are kept as data and set on every copy with style.setProperty (CSSOM is allowed). The subset
// itself (elements, attributes, how a tag reads) is art/subset.ts, shared with the mascot validator.
import { svg } from "../../render/svg.ts";
import { readAttributes, readTags, type Declaration } from "./subset.ts";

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

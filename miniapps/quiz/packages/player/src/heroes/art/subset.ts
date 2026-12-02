// The SVG subset of the heroes' art, as text: which elements and attributes a drawing may use and how its tags
// read. Pure (no DOM): art/markup.ts builds the figures' elements from these tags, and the mascot validator
// (heroes/check/) reads a new drawing with the very same rules (docs/quiz-creator/MASCOT-FORMAT.md).

/** The elements the art may contain. */
export type ArtTag = "svg" | "g" | "path" | "circle" | "ellipse" | "rect";

const TAGS: ReadonlySet<string> = new Set<ArtTag>(["svg", "g", "path", "circle", "ellipse", "rect"]);

/** The attributes the art may carry: geometry and paint only — no `on*`, no `href`, no `id`. */
export const ART_ATTRIBUTES: ReadonlySet<string> = new Set([
  "class", "viewBox", "d", "cx", "cy", "r", "rx", "ry", "x", "y", "width", "height", "fill", "stroke", "stroke-width", "opacity", "transform", "style",
]);

/** One tag with the whitespace around it: `<name a="v">`, `<name a="v"/>` or `</name>`. No text, comments or entities. */
const TAG = /\s*<(\/?)([a-zA-Z]+)((?:\s+[a-zA-Z][\w:-]*="[^"<>&]*")*)\s*(\/?)>\s*/y;
const ATTRIBUTE = /([a-zA-Z][\w:-]*)="([^"]*)"/g;
/** A declaration of a `style` attribute: a property and a plain value (lengths, numbers, words). */
const DECLARATION = /^\s*(--[\w-]+|[a-z][a-z-]*)\s*:\s*([-\w .%]+?)\s*$/;

/** A property and its value. */
export type Declaration = readonly [property: string, value: string];

/** One tag of a drawing, as read. */
export interface ArtTagRead {
  readonly name: ArtTag;
  readonly isClosing: boolean;
  readonly isEmpty: boolean;
  /** The attribute text, read by {@link readAttributes}. */
  readonly attributes: string;
}

/**
 * Reads the tags of a drawing in order.
 * @param source - SVG text of the subset
 * @throws {@link Error} ("hero art: …") at the first thing outside the subset
 */
export function* readTags(source: string): Generator<ArtTagRead> {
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

/**
 * Reads a tag's attributes: the `style` attribute becomes declarations, never an attribute.
 * @param text - the attribute text of a tag from {@link readTags}
 * @throws {@link Error} ("hero art: …") on an attribute outside the list, one given twice, or a style that is not plain
 */
export function readAttributes(text: string): { attributes: Record<string, string>; declarations: Declaration[] } {
  const attributes: Record<string, string> = {};
  let declarations: Declaration[] = [];
  for (const [, name = "", value = ""] of text.matchAll(ATTRIBUTE)) {
    if (!ART_ATTRIBUTES.has(name)) throw new Error(`hero art: attribute ${name} is not allowed`);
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

// Fits a text into a box of a share picture (SEO pass S-03, scripts/og-card-layout.ts): as large as it goes in as few
// lines as reads well, broken at word boundaries — after a colon first when there is one, after the hyphen of a compound
// only when nothing else fits — into balanced lines, so a last line holds one word alone only when the text would
// otherwise be much smaller. Pure: widths come from outside.

/** What to fit, and where. */
export interface FitRequest {
  readonly text: string;
  /** Returns how far a text advances, in em (scripts/card-text.ts `textWidth`). */
  readonly measure: (text: string) => number;
  /** The box, in pixels. */
  readonly width: number;
  readonly height: number;
  readonly maxLines: number;
  /** Font sizes in pixels: the first tried and the floor. */
  readonly maxSize: number;
  readonly minSize: number;
  /** Baseline to baseline, in em. */
  readonly lineHeight: number;
  /** Height of one line from its highest to its lowest point, in em (the face's ascent + descent). */
  readonly lineBox: number;
}

/** The fitted text: its size in pixels and its lines. */
export interface FittedText {
  readonly size: number;
  readonly lines: readonly string[];
  /** What joins each line to the next in the text: a space, or nothing after a compound's hyphen ("Team-" + "Generator"). */
  readonly joins: readonly ("" | " ")[];
}

/** A piece a line may start with: a word, or the part of a hyphenated compound after a hyphen; `glue` joins it to the piece before. */
interface Piece {
  readonly text: string;
  readonly glue: "" | " ";
}

/** A text does not fit its box at the floor size in the lines it may take (`OG_CARD_FIT`): shorten it. */
export class CardFitError extends Error {
  readonly code = "OG_CARD_FIT";
}

/** Returns the height in pixels of `lines` lines at `size`, from the first line's top to the last line's bottom. */
export function blockHeight(request: Pick<FitRequest, "lineHeight" | "lineBox">, lines: number, size: number): number {
  return size * (request.lineBox + (lines - 1) * request.lineHeight);
}

/** Every way to cut `count` pieces into `lines` non-empty lines, as the index each line after the first starts at. */
function* cuts(count: number, lines: number, from = 1): Generator<readonly number[]> {
  if (lines === 1) {
    yield [];
    return;
  }
  for (let start = from; start <= count - lines + 1; start += 1) {
    for (const rest of cuts(count, lines - 1, start + 1)) yield [start, ...rest];
  }
}

/** A way to break the pieces into lines, with what makes one better than another. */
interface Breaking {
  readonly lines: readonly string[];
  readonly joins: readonly ("" | " ")[];
  /** Widest line, in em. */
  readonly widest: number;
  /** Widest minus narrowest line, in em: the smaller, the more even. */
  readonly spread: number;
}

/** Returns whether `a` reads better than `b`: the narrower widest line, then the more even lines. */
function isBetter(a: Breaking, b: Breaking): boolean {
  if (Math.abs(a.widest - b.widest) > 1e-9) return a.widest < b.widest;
  return a.spread < b.spread;
}

/** The pieces of a text to break between and the piece that must start a line, if any. */
interface Pieces {
  readonly pieces: readonly Piece[];
  /** The piece after the first colon that does not end the text, or 0 for none. */
  readonly breakAt: number;
}

/** Returns a line of pieces as text: each joined to the one before by its glue. */
const lineOf = (pieces: readonly Piece[]): string => pieces.map((piece, i) => (i === 0 ? piece.text : `${piece.glue}${piece.text}`)).join("");

/** Returns whether a breaking leaves one word alone on its last line. */
const hasLoneLastWord = (lines: readonly string[]): boolean => lines.length > 1 && !(lines.at(-1) ?? "").includes(" ");

/** One request with its cached measure: what every try below shares. */
interface Context {
  readonly request: FitRequest;
  readonly measure: (text: string) => number;
}

/** One try: the cut pieces, how many lines, and whether a word may stand alone on the last line. */
interface Attempt {
  readonly split: Pieces;
  readonly count: number;
  readonly isLoneLastWordAllowed: boolean;
}

/** Returns the best breaking of the pieces into exactly `count` lines no wider than `maxWidth` em, if one fits. */
function bestBreaking({ measure }: Context, { split, count, isLoneLastWordAllowed, maxWidth }: Attempt & { readonly maxWidth: number }): Breaking | undefined {
  const { pieces, breakAt } = split;
  let best: Breaking | undefined;
  for (const starts of cuts(pieces.length, count)) {
    if (breakAt > 0 && count > 1 && !starts.includes(breakAt)) continue;
    const edges = [0, ...starts, pieces.length];
    const lines = edges.slice(1).map((end, i) => lineOf(pieces.slice(edges[i], end)));
    if (!isLoneLastWordAllowed && hasLoneLastWord(lines)) continue;
    const widths = lines.map(measure);
    const widest = Math.max(...widths);
    if (widest > maxWidth) continue;
    const candidate = { lines, joins: starts.map((start) => pieces[start]?.glue ?? " "), widest, spread: widest - Math.min(...widths) };
    if (best === undefined || isBetter(candidate, best)) best = candidate;
  }
  return best;
}

/** Returns the largest size at which the pieces fit as the attempt asks, and how, if they fit at all. */
function largestFit(context: Context, attempt: Attempt): FittedText | undefined {
  const { request } = context;
  for (let size = request.maxSize; size >= request.minSize; size -= 1) {
    if (blockHeight(request, attempt.count, size) > request.height) continue;
    const breaking = bestBreaking(context, { ...attempt, maxWidth: request.width / size });
    if (breaking !== undefined) return { size, lines: breaking.lines, joins: breaking.joins };
  }
  return undefined;
}

/**
 * Returns, for each number of lines, the largest size at which the pieces fit in exactly that many — and the largest
 * at which they do so without a word alone on the last line ("Random / team generator" against "Random team / generator").
 */
function fitsPerLineCount(context: Context, split: Pieces): readonly FittedText[] {
  const fits: FittedText[] = [];
  for (let count = 1; count <= Math.min(context.request.maxLines, split.pieces.length); count += 1) {
    for (const isLoneLastWordAllowed of [true, false]) {
      const fit = largestFit(context, { split, count, isLoneLastWordAllowed });
      if (fit !== undefined) fits.push(fit);
    }
  }
  return fits;
}

// What a line more, and a last line of one word, cost against a larger size: "Pub quiz maker" stays one line at 110 px
// rather than two at 112 with "maker" alone; a headline that needs three lines to stay large still gets them.
const EXTRA_LINE_WEIGHT = 0.92;
const LONE_WORD_WEIGHT = 0.85;

/** Returns how well a fit reads: its size, less for every line after the first and for a last line of one word. */
function score(fit: FittedText): number {
  return fit.size * EXTRA_LINE_WEIGHT ** (fit.lines.length - 1) * (hasLoneLastWord(fit.lines) ? LONE_WORD_WEIGHT : 1);
}

/** Returns the fit that reads best, the fewer lines on a tie; undefined when there is none. */
function bestFit(fits: readonly FittedText[]): FittedText | undefined {
  return fits.reduce<FittedText | undefined>((best, fit) => (best === undefined || score(fit) > score(best) ? fit : best), undefined);
}

/** A letter, then a hyphen, then a letter: where a compound may break as a last resort ("Team-|Generator"). */
const COMPOUND_HYPHEN = /(?<=\p{L}-)(?=\p{L})/u;

/** Spaces a line may break at: HTML's own, so a no-break space (U+00A0) an author typed keeps its words together. */
const BREAKING_SPACES = /[ \t\n\r\f]+/;
/** A soft hyphen (U+00AD): invisible unless a browser breaks there, so a card that draws it would show a stray mark. */
const SOFT_HYPHEN = /\u00AD/g;

/** Returns the text a card shows: without soft hyphens (a card breaks a compound after its own hyphen instead). */
export function cardText(text: string): string {
  return text.replace(SOFT_HYPHEN, "");
}

/**
 * Returns the ways to cut a text, in the order they are tried: at its words with the colon rule, at its words, then the
 * same with its compounds' hyphens too (a cut that only adds no-colon or hyphen breaks is left out).
 */
function splits(text: string): readonly Pieces[] {
  const words = cardText(text).trim().split(BREAKING_SPACES);
  const afterColon = (pieces: readonly Piece[]): number => pieces.findIndex((piece, i) => piece.text.endsWith(":") && pieces[i + 1]?.glue === " ") + 1;
  const atWords = words.map((word): Piece => ({ text: word, glue: " " }));
  const atHyphens = words.flatMap((word) => word.split(COMPOUND_HYPHEN).map((part, i): Piece => ({ text: part, glue: i === 0 ? " " : "" })));
  const ways = [atWords, ...(atHyphens.length > atWords.length ? [atHyphens] : [])];
  return ways.flatMap((pieces) => {
    const breakAt = afterColon(pieces);
    return breakAt > 0 ? [{ pieces, breakAt }, { pieces, breakAt: 0 }] : [{ pieces, breakAt: 0 }];
  });
}

/**
 * Fits a text into the box: for each number of lines up to `maxLines` the largest size from `maxSize` down to `minSize`
 * at which it fits, then the one that reads best (large, few lines, no last word alone). A text with a colon that needs
 * more than one line breaks after the colon; only when that fits at no size does it break at any word, and only when
 * no word break fits does a compound break after its hyphen. Soft hyphens are left out ({@link cardText}).
 * @throws {@link CardFitError} when it fits at no size from `maxSize` down to `minSize`
 */
export function fitText(request: FitRequest): FittedText {
  const widths = new Map<string, number>();
  const measure = (text: string): number => {
    const known = widths.get(text);
    if (known !== undefined) return known;
    const width = request.measure(text);
    widths.set(text, width);
    return width;
  };
  for (const split of splits(request.text)) {
    const fitted = bestFit(fitsPerLineCount({ request, measure }, split));
    if (fitted !== undefined) return fitted;
  }
  throw new CardFitError(`OG_CARD_FIT: "${request.text}" does not fit ${String(request.maxLines)} lines of ${String(request.width)} px at ${String(request.minSize)} px — shorten it.`);
}

// A slide never cuts its text (Moni 2026-11-25): the question, the answer, the options and the text with the
// answer lose their line limits and are drawn smaller, step by step, until the slide holds all of them. A slide
// that fits is left as the stylesheet sets it. Works wherever a slide is drawn: thumbnails, the editor's live
// preview, the Preview screen, the stage and the exported quiz.

/** The texts whose stylesheet rules end them in "…" after a few lines (the fallback without this fit). */
const CLAMPED = ".quiz-slide-chip--points span, .quiz-slide-prompt, .quiz-slide-right, .quiz-slide-option-text, .quiz-slide-explanation span";
/** The blocks that shrink together, so the slide keeps its order of weight. */
const BLOCKS = ".quiz-slide-prompt, .quiz-slide-answer, .quiz-slide-explanation";
/** The smallest the texts are drawn at, against their normal size. */
const TEXT_FIT_MIN = 0.2;
const TEXT_FIT_STEP = 0.05;

/**
 * Draws something at the largest size at which nothing of it is cut: from its normal size (1) down, a step at a time, to
 * exactly the least. The least is tried first — where not even that fits, the sizes between are not worth a layout each.
 * @param least - the smallest size allowed, up to 1
 * @param draw - draws it at a size against the normal one
 * @param isCut - whether something is lost at the size drawn
 * @returns whether it fits; if not, it is left at the least
 */
export function fitDown(least: number, draw: (fit: number) => void, isCut: () => boolean): boolean {
  draw(least);
  if (isCut()) return false;
  for (let fit = 1; fit > least; fit -= TEXT_FIT_STEP) {
    draw(fit);
    if (!isCut()) return true;
  }
  draw(least);
  return true;
}

/** The texts in which a word is never broken over two lines while a smaller size can keep it whole (Moni 2026-11-26: "Австрали-я"). */
const WHOLE_WORDS = ".quiz-slide-right";
/** The smallest a text is drawn at so that its longest word stays on one line; below it the word breaks after all. */
const WORD_FIT_MIN = 0.3;

/** Draws a text smaller until its longest word fits its line; a word too long even for that is broken as before. */
function keepWordsWhole(text: HTMLElement): void {
  text.style.removeProperty("zoom");
  text.style.setProperty("overflow-wrap", "normal");
  for (let fit = 1 - TEXT_FIT_STEP; text.scrollWidth > text.clientWidth + 1 && fit >= WORD_FIT_MIN - 0.001; fit -= TEXT_FIT_STEP) {
    text.style.setProperty("zoom", fit.toFixed(2));
  }
  if (text.scrollWidth > text.clientWidth + 1) {
    text.style.removeProperty("zoom");
    text.style.removeProperty("overflow-wrap");
  }
}

/** Whether a block is squeezed shorter than its text; a quarter of a line is the letters' own overhang, not a cut. */
function isSqueezed(block: HTMLElement): boolean {
  return block.scrollHeight - block.clientHeight > (parseFloat(getComputedStyle(block).lineHeight) || 4) / 4;
}

/** How far two boxes cover each other, in pixels; the slack is a hair (rounding, a letter's own overhang). */
const OVERLAP_SLACK = 2;

/** Whether this browser measures a zoomed element in the page's own pixels, like its unzoomed neighbours (asked once per bundle). */
let standardZoom: boolean | undefined;

/**
 * Whether boxes of zoomed and unzoomed parts can be compared: a probe at `zoom: 0.5` must measure half of its twin.
 * A browser that measures it otherwise (an older WebKit) is not asked about overlaps at all — the fit then works as
 * before the check, rather than drawing every slide at its smallest.
 */
function hasStandardZoom(canvas: HTMLElement): boolean {
  if (standardZoom !== undefined) return standardZoom;
  const plain = document.createElement("div");
  const zoomed = document.createElement("div");
  for (const probe of [plain, zoomed]) probe.style.cssText = "position:absolute;visibility:hidden;width:100px;height:10px";
  zoomed.style.setProperty("zoom", "0.5");
  canvas.append(plain, zoomed);
  const ratio = zoomed.getBoundingClientRect().width / (plain.getBoundingClientRect().width || 1);
  plain.remove();
  zoomed.remove();
  standardZoom = Math.abs(ratio - 0.5) < 0.05;
  return standardZoom;
}

/**
 * Returns whether two of the parts lie over each other, compared as boxes whatever the layout: a question taller
 * than its place in a grid spills over the options or the timer above it without being cut anywhere (Moni
 * 2026-11-29, a portrait beside a long question). Parts without a size are left out; a browser that measures
 * zoomed parts otherwise (see hasStandardZoom) is never asked, and gets `false`.
 * @param container - where the parts are (the zoom probe is put there for a moment)
 * @param parts - the parts to compare (the slide's blocks, the board's head, hero stage, caption and list)
 */
export function partsOverlap(container: HTMLElement, parts: readonly Element[]): boolean {
  if (!hasStandardZoom(container)) return false;
  const boxes = parts.map((part) => part.getBoundingClientRect()).filter((box) => box.width > 0 && box.height > 0);
  return boxes.some((one, index) => boxes.slice(index + 1).some((other) =>
    Math.min(one.right, other.right) - Math.max(one.left, other.left) > OVERLAP_SLACK
    && Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > OVERLAP_SLACK));
}

/**
 * Returns whether a child of a box reaches past its top or bottom by more than a pixel: a full grid whose rows are
 * centred spills over what stands above it as well as below, and no scroll height shows the part above.
 * @param box - a list or grid in the page
 */
export function childrenSpill(box: HTMLElement): boolean {
  const frame = box.getBoundingClientRect();
  return [...box.children].some((child) => {
    const rect = child.getBoundingClientRect();
    return rect.top < frame.top - 1 || rect.bottom > frame.bottom + 1;
  });
}

/** Whether anything is lost: content below the canvas, a block squeezed shorter than its text, or parts over each other. */
function isCut(canvas: HTMLElement, blocks: readonly HTMLElement[]): boolean {
  return canvas.scrollHeight > canvas.clientHeight + 1 || blocks.some(isSqueezed) || partsOverlap(canvas, [...canvas.children]);
}

/**
 * Makes a slide's texts fit its height without cutting any of them.
 * @param slide - a drawn slide, in the page (a slide without a size yet is left alone)
 * @param least - the smallest the texts may be drawn at, against their normal size; left out = as small as it takes
 * @returns whether all of them fit
 */
export function fitSlideText(slide: HTMLElement, least = TEXT_FIT_MIN): boolean {
  const canvas = slide.querySelector<HTMLElement>(".quiz-slide-canvas");
  if (!canvas || canvas.clientHeight === 0) return true;
  for (const text of slide.querySelectorAll<HTMLElement>(CLAMPED)) text.style.setProperty("-webkit-line-clamp", "none");
  for (const text of slide.querySelectorAll<HTMLElement>(WHOLE_WORDS)) keepWordsWhole(text);
  const blocks = [...slide.querySelectorAll<HTMLElement>(BLOCKS)];
  const draw = (fit: number): void => {
    for (const block of blocks) {
      if (fit === 1) block.style.removeProperty("zoom"); else block.style.setProperty("zoom", fit.toFixed(3));
    }
  };
  return fitDown(least, draw, () => isCut(canvas, blocks));
}

/** The slides kept fitted, held weakly: a slide that left the page is forgotten with it. */
const kept = new Set<WeakRef<HTMLElement>>();
let isWatchingFonts = false;

/** Fits every kept slide again when a font arrives: the answer's display font is often first used at the reveal. */
function watchFonts(): void {
  if (isWatchingFonts) return;
  isWatchingFonts = true;
  document.fonts.addEventListener("loadingdone", () => {
    for (const reference of kept) {
      const slide = reference.deref();
      if (slide?.isConnected) fitSlideText(slide); else kept.delete(reference);
    }
  });
}

/**
 * Keeps a slide's texts fitted: when it enters the page, when its size changes and when a font comes in.
 * @param slide - a slide just drawn (it need not be in the page yet)
 */
export function keepSlideFitted(slide: HTMLElement): void {
  if (typeof ResizeObserver === "undefined") return;
  // Once more a frame later: the first look can come before the slide's own layout has settled.
  new ResizeObserver(() => {
    fitSlideText(slide);
    requestAnimationFrame(() => { fitSlideText(slide); });
  }).observe(slide);
  kept.add(new WeakRef(slide));
  watchFonts();
}

// The options of a multiple-choice answer stand in two columns while every one of them fits its half, and one under the
// other as soon as one is longer — also while it is typed, and when the window changes. One longer than the whole width
// grows by lines (dom/name-field.ts).

/** What stands beside an option's text in its box: the letter, the ✕ and the space around them. */
const BESIDE_PX = 92;

let canvas: CanvasRenderingContext2D | null = null;

/** The width of a field's text in its own font, in px. */
function textWidth(field: HTMLTextAreaElement): number {
  canvas ??= document.createElement("canvas").getContext("2d");
  if (!canvas) return 0;
  const style = getComputedStyle(field);
  canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  return canvas.measureText(field.value).width;
}

/**
 * Keeps the options of an answer in two columns or one, whichever shows them whole.
 * @param answer - the answer's part of the form; one without options is left alone
 * @param signal - ends with the drawing it is of
 */
export function fitOptions(answer: HTMLElement, signal: AbortSignal): void {
  const list = answer.querySelector<HTMLElement>(".quiz-options");
  if (!list) return;
  const fit = (): void => {
    const half = list.clientWidth / 2 - BESIDE_PX;
    if (half <= 0) return;
    const isLong = [...list.querySelectorAll<HTMLTextAreaElement>("[data-option-text]")].some((field) => textWidth(field) > half);
    list.toggleAttribute("data-long", isLong);
  };
  list.addEventListener("input", fit, { signal });
  const watch = new ResizeObserver(fit);
  watch.observe(list);
  signal.addEventListener("abort", () => { watch.disconnect(); }, { once: true });
}

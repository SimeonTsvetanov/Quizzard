import type { Page } from "@playwright/test";

// Whether anything on the stage lies over anything else, measured on what is painted (DECISIONS 2026-12-27): the letters
// of every line of text, the heroes, the dial, the drawings, the pictures, the pills and the chips — not the boxes the
// layout meant them to have. Used on the stage probe (online-stage-fit.spec.ts) and on a real game (tests/online).

/** What two painted things may share, in real px: a hair of rounding, a letter's overhang. */
const SLACK = 1.5;

/**
 * Returns what is wrong on the live stage, in words; empty when every painted thing stands free: two things that are not
 * one inside the other cover each other, something leaves the stage, a text is cut, or a question's text is not there.
 * Runs in the page, so it uses nothing from this module.
 * @param limits - `slack`: what two painted things may share, in px; `list`: a selector of the one list that is meant to
 *   scroll: what is scrolled out of it is not painted
 */
function measureStage({ slack, list }: { readonly slack: number; readonly list: string | null }): string[] {
  interface Painted { readonly element: Element; readonly name: string; readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }
  /** Drawn as one thing: what is inside belongs together (a dial and its number, a picture and its zoom mark). */
  const WHOLE = ".qp-dial, .quiz-pyramid, .quiz-vault, .quiz-slide-shot, .quiz-slide-zoom, .quiz-slide-bars, .quiz-slide-clip-track, .qh-figure, .qp-team-number, .qp-answered-tick, .qp-brand-mark, .qp-muted, svg, img, video";
  /** The texts a stage must always show. */
  const MUST_SHOW = ".qp-pyramid-prompt, .qp-pyramid-asks, .quiz-slide-prompt, .quiz-slide-option-text, .qp-answered:not([hidden]) > .qp-answered-count";
  /** Names that end in "…" on purpose, with the whole name in the title. */
  const SHORTENED = ".qp-answered-name";

  const box = document.querySelector('.qp-stage[data-stage="live"]');
  if (box === null) return ["no stage"];
  const stage = box.getBoundingClientRect();
  const pen = document.createElement("canvas").getContext("2d");
  if (pen === null) return ["no canvas to measure letters with"];

  const isShown = (element: Element): boolean => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  /** The part of a line's box that has ink: its letters' real top and bottom around the baseline. */
  const inked = (rect: DOMRect, text: string, style: CSSStyleDeclaration): { top: number; bottom: number } => {
    pen.font = `${style.fontWeight} 100px ${style.fontFamily}`;
    const seen = pen.measureText(style.textTransform === "uppercase" ? text.toUpperCase() : text);
    const scale = rect.height / (seen.fontBoundingBoxAscent + seen.fontBoundingBoxDescent);
    const baseline = rect.top + seen.fontBoundingBoxAscent * scale;
    return { top: baseline - seen.actualBoundingBoxAscent * scale, bottom: baseline + seen.actualBoundingBoxDescent * scale };
  };

  const faults: string[] = [];
  const painted: Painted[] = [];
  /** What is seen of a thing in the list that scrolls: its part inside the list's box; `null` = scrolled out. */
  const inList = <T extends Pick<Painted, "left" | "top" | "right" | "bottom">>(element: Element, one: T): T | null => {
    const frame = list === null ? undefined : element.closest(list)?.getBoundingClientRect();
    if (frame === undefined) return one;
    const cut = { ...one, left: Math.max(one.left, frame.left), top: Math.max(one.top, frame.top), right: Math.min(one.right, frame.right), bottom: Math.min(one.bottom, frame.bottom) };
    return cut.right - cut.left < 1 || cut.bottom - cut.top < 1 ? null : cut;
  };
  const isOut = (one: Omit<Painted, "element" | "name">, frame: DOMRect): boolean => one.left < frame.left - slack || one.right > frame.right + slack || one.top < frame.top - slack || one.bottom > frame.bottom + slack;
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const element = node.parentElement;
    const text = (node.textContent ?? "").trim();
    if (element === null || text === "" || element.closest(WHOLE) !== null || !isShown(element)) continue;
    const style = getComputedStyle(element);
    const range = document.createRange();
    range.selectNodeContents(node);
    const frames: Element[] = [];
    for (let up: Element | null = element; up !== null && up !== box; up = up.parentElement) if ((list === null || !up.matches(list)) && (getComputedStyle(up).overflow !== "visible" || getComputedStyle(up).clipPath !== "none")) frames.push(up);
    // Words for a screen reader only: a clipped pixel, never painted.
    if (frames.some((frame) => getComputedStyle(frame).clipPath !== "none")) continue;
    const name = `“${text.length > 28 ? `${text.slice(0, 28)}…` : text}”`;
    let isCut = false;
    for (const rect of range.getClientRects()) {
      if (rect.width < 1 || rect.height < 1) continue;
      const line = { left: rect.left, right: rect.right, ...inked(rect, text, style) };
      const short = element.closest(SHORTENED)?.getBoundingClientRect();
      if (short !== undefined) { line.left = Math.max(line.left, short.left); line.right = Math.min(line.right, short.right); }
      else if (frames.some((frame) => isOut(line, frame.getBoundingClientRect()))) isCut = true;
      const shown = inList(element, line);
      if (shown !== null) painted.push({ element, name, ...shown });
    }
    if (isCut) faults.push(`cut: ${name}`);
  }
  for (const element of box.querySelectorAll("*")) {
    const whole = element.closest(WHOLE);
    const outer = whole?.parentElement?.closest(WHOLE) ?? null;
    if ((whole !== null && (whole !== element || outer !== null)) || !isShown(element)) continue;
    const style = getComputedStyle(element);
    const isFilled = style.backgroundImage !== "none" || !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(style.backgroundColor);
    if (whole === null && !isFilled) continue;
    const shown = inList(element, element.getBoundingClientRect().toJSON() as DOMRect);
    if (shown === null) continue;
    const { left, top, right, bottom } = shown;
    if (right - left < 1 || bottom - top < 1) continue;
    painted.push({ element, name: `.${element.getAttribute("class")?.split(" ")[0] ?? element.tagName}`, left, top, right, bottom });
  }

  for (const element of box.querySelectorAll(MUST_SHOW)) if (!painted.some((one) => element.contains(one.element))) faults.push(`not shown: ${element.className} “${element.textContent.slice(0, 28)}”`);
  for (const one of painted) if (isOut(one, stage)) faults.push(`leaves the stage: ${one.name}`);
  /** The tick stands on its own hero. */
  const isTick = (one: Element, other: Element): boolean => one.matches(".qp-answered-tick") && one.parentElement === other.parentElement && other.matches(".qh-figure, .qp-team-number");
  painted.forEach((one, index) => {
    for (const other of painted.slice(index + 1)) {
      if (one.element.contains(other.element) || other.element.contains(one.element) || isTick(one.element, other.element) || isTick(other.element, one.element)) continue;
      const wide = Math.min(one.right, other.right) - Math.max(one.left, other.left);
      const high = Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top);
      if (wide > slack && high > slack) faults.push(`${one.name} × ${other.name}: ${wide.toFixed(0)} × ${high.toFixed(0)} px`);
    }
  });
  return [...new Set(faults)];
}

/**
 * Returns what covers, cuts or leaves out something on the page's live stage, in words; empty when all of it stands free.
 * @param page - a page with a stage on it, at rest
 * @param list - a selector of the one list that is meant to scroll (the lobby's teams); left out = nothing may
 */
export function stageFaults(page: Page, list?: string): Promise<string[]> {
  return page.evaluate(measureStage, { slack: SLACK, list: list ?? null });
}

/** One case of the stage probe (`StageCase` in the quiz mini-app's src/play/stage-probe). */
export interface StageCase {
  readonly slide: string;
  readonly teams: number;
  readonly lang?: "en" | "bg" | "de";
  readonly answered?: number;
  readonly timer?: "running" | "done" | "cue";
  readonly note?: boolean;
  readonly view?: "stage" | "audience";
  readonly offline?: boolean;
}

/**
 * Opens the stage probe of the e2e build.
 * @param page - the page
 * @param theme - light or dark
 */
export async function openStageProbe(page: Page, theme: "light" | "dark" = "dark"): Promise<void> {
  await page.goto(`./probe/stage.html?theme=${theme}`);
  await page.locator("[data-stage-probe][data-probe-ready]").waitFor();
}

/**
 * Waits until the page's stage is at rest: its files are there and the fits have run.
 * @param page - a page with a stage on it
 */
export async function atRest(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const frame = (): Promise<unknown> => new Promise((resolve) => { requestAnimationFrame(resolve); });
    // Two frames: a stage lays a new view out at once and once more a frame later (ui/screen-slot.ts).
    do { await frame(); await frame(); await document.fonts.ready; } while (document.querySelector(".qp-stage [data-loading]") !== null);
  });
}

/**
 * Draws one case on the stage probe and waits until it is at rest.
 * @param page - the probe's page
 * @param asked - the case
 */
export async function showCase(page: Page, asked: StageCase): Promise<void> {
  await page.evaluate((detail) => {
    document.querySelector("[data-stage-probe]")?.dispatchEvent(new CustomEvent("stage-case", { detail }));
  }, asked);
  await atRest(page);
}

/**
 * Draws every case after the other and returns the faults of each, as "case: fault".
 * @param page - the probe's page, at the size to measure
 * @param cases - the cases
 */
export async function faultsOf(page: Page, cases: readonly StageCase[]): Promise<string[]> {
  const found: string[] = [];
  for (const asked of cases) {
    await showCase(page, asked);
    const name = [asked.slide, `${String(asked.teams)} teams`, asked.lang ?? "bg", asked.timer ?? "running", ...(asked.view === "audience" ? ["audience"] : []), ...(asked.offline === true ? ["offline"] : [])].join(" · ");
    found.push(...(await stageFaults(page)).map((fault) => `${name}: ${fault}`));
  }
  return found;
}

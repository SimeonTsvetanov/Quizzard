// @vitest-environment jsdom
// fitName / fitNames (views/name-fit.ts, TB-11): a team's name on one line (a teams list's, a podium's) is drawn
// smaller in steps until it fits its box; one that fits is left as the stylesheet sets it; one too long even at the
// smallest size keeps its normal size (and its "…"). A list's names are fitted together (fitTogether, below). jsdom has
// no layout: a name's box is `data-room` px wide, its text `data-text` px at the 20 px the stylesheet gives it, and the
// text's width follows its font size; a word on the screen is 12 px a letter at 20 px.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FITTED, fitName, fitNames, fitTogether } from "../src/views/name-fit.ts";

const NORMAL = 20;
/** A letter's width on the screen at the normal size. */
const LETTER = 12;

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get(this: HTMLElement) { return Number(this.dataset["room"] ?? 0); } });
  Object.defineProperty(HTMLElement.prototype, "scrollWidth", {
    configurable: true,
    get(this: HTMLElement) {
      const size = parseFloat(this.style.getPropertyValue("font-size")) || NORMAL;
      return Math.max(Number(this.dataset["room"] ?? 0), Math.ceil(Number(this.dataset["text"] ?? 0) * size / NORMAL));
    },
  });
  Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", { configurable: true, value(this: HTMLElement) { return new DOMRect(0, 0, Number(this.dataset["room"] ?? 0), NORMAL); } });
  Object.defineProperty(Range.prototype, "getBoundingClientRect", {
    configurable: true,
    value(this: Range) {
      const size = parseFloat(this.startContainer.parentElement?.style.getPropertyValue("font-size") ?? "") || NORMAL;
      return new DOMRect(0, 0, this.toString().length * LETTER * size / NORMAL, size);
    },
  });
  const style = document.createElement("style");
  style.textContent = `.qp-board-name, .qp-team-name, .qp-team-field { font-size: ${String(NORMAL)}px }`;
  document.head.replaceChildren(style);
});

afterEach(() => {
  document.body.replaceChildren();
});

/** A name in the page (a teams list's, or of `kind`) whose box is `room` px wide and its text `text` px at its normal size. */
function name(room: number, text: number, kind = "qp-team-name"): HTMLElement {
  const element = document.createElement("span");
  element.className = kind;
  element.dataset["room"] = String(room);
  element.dataset["text"] = String(text);
  document.body.append(element);
  return element;
}

describe("fitName", () => {
  it("leaves a name that fits as the stylesheet sets it", () => {
    const fits = name(200, 150);
    fitName(fits);
    expect(fits.style.getPropertyValue("font-size")).toBe("");
    expect(fits.style.getPropertyValue("--qp-name-fit")).toBe("");
  });

  it("draws a cut name at the largest step that fits, and tells its head the step", () => {
    const long = name(200, 240); // needs 200 / 240 = 0.83 → 0.80
    fitName(long);
    expect(long.style.getPropertyValue("font-size")).toBe("16px");
    expect(long.style.getPropertyValue("--qp-name-fit")).toBe("0.80");
    expect(long.scrollWidth).toBeLessThanOrEqual(long.clientWidth);
  });

  it("goes down to the smallest size (0.55) when that is what it takes", () => {
    const longest = name(110, 200);
    fitName(longest);
    expect(longest.style.getPropertyValue("--qp-name-fit")).toBe("0.55");
    expect(longest.scrollWidth).toBeLessThanOrEqual(longest.clientWidth);
  });

  it("keeps a name too long even at the smallest size at its normal size, cut, with the whole name as its title", () => {
    const typed = name(100, 400);
    typed.textContent = "Team 1 of the long evening";
    fitName(typed);
    expect(typed.style.getPropertyValue("font-size")).toBe("");
    expect(typed.style.getPropertyValue("--qp-name-fit")).toBe("");
    expect(typed.title).toBe("Team 1 of the long evening");
    typed.dataset["room"] = "500";
    fitName(typed);
    expect(typed.hasAttribute("title")).toBe(false);
  });

  it("measures afresh: a name fitted before and now with room is drawn at its normal size again", () => {
    const element = name(200, 240);
    fitName(element);
    element.dataset["room"] = "300";
    fitName(element);
    expect(element.style.getPropertyValue("font-size")).toBe("");
  });

  it("never draws a field below 16 px (a phone would zoom into it): a name that needs less is cut at its end", () => {
    const field = document.createElement("input");
    field.className = "qp-team-field";
    field.dataset["room"] = "100";
    field.dataset["text"] = "120"; // 0.83 of 20 px → 0.80 = 16 px fits
    document.body.append(field);
    fitName(field);
    expect(field.style.getPropertyValue("font-size")).toBe("16px");
    field.dataset["text"] = "150"; // would need 0.65 = 13 px
    fitName(field);
    expect(field.style.getPropertyValue("font-size")).toBe("");
  });

  it("never draws a name the host must read below the stage's least readable size, 0.3 of --qp-touch (M-01c)", () => {
    const entry = name(100, 140); // a board name would go to 0.70 = 14 px
    entry.className = "qp-score-name";
    entry.textContent = "Extraordinarily Long Team Name";
    entry.style.setProperty("--qp-touch", "60px"); // least 18 px = 0.90 of 20 px: not enough, so it stays cut
    document.head.firstElementChild?.append(".qp-score-name { font-size: 20px }");
    fitName(entry);
    expect(entry.style.getPropertyValue("font-size")).toBe("");
    expect(entry.title).toBe("Extraordinarily Long Team Name");
    entry.dataset["text"] = "110"; // 0.90 fits: drawn at 18 px
    fitName(entry);
    expect(entry.style.getPropertyValue("font-size")).toBe("18px");
    entry.style.removeProperty("--qp-touch"); // the host panel (real px): never below 13 px
    entry.dataset["text"] = "150"; // needs 0.65 = 13 px
    fitName(entry);
    expect(entry.style.getPropertyValue("font-size")).toBe("13px");
  });

  it("draws a name that may take two lines (line-clamp) smaller until it takes two, down to the least readable size (0.45.0)", () => {
    // The tie screen's upright rows: the text wraps in its box (`data-room` px wide, its words fit), a line 1.1 × its size
    // high; the box shows two lines, the text needs as many as its width asks for.
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", { configurable: true, get(this: HTMLElement) { return Number(this.dataset["room"] ?? 0); } });
    const lines = (element: HTMLElement): number => {
      const size = parseFloat(element.style.getPropertyValue("font-size")) || NORMAL;
      return element.dataset["clamp"] === undefined ? 0 : Math.ceil(Number(element.dataset["text"]) * size / NORMAL / Number(element.dataset["room"]));
    };
    const lineHeight = (element: HTMLElement): number => 1.1 * (parseFloat(element.style.getPropertyValue("font-size")) || NORMAL);
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get(this: HTMLElement) { return lines(this) * lineHeight(this); } });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get(this: HTMLElement) { return Math.min(lines(this), 2) * lineHeight(this); } });
    document.head.firstElementChild?.append(".qp-tie-name { font-size: 20px; -webkit-line-clamp: 2 }");
    const tie = name(100, 100);
    tie.className = "qp-tie-name";
    tie.dataset["clamp"] = "";
    tie.textContent = "Team of the long evening";
    tie.style.setProperty("--qp-touch", "40px"); // least 12 px = 0.60 of 20 px
    tie.dataset["text"] = "190"; // two lines: whole at its normal size
    fitName(tie);
    expect(tie.style.getPropertyValue("font-size")).toBe("");
    tie.dataset["text"] = "240"; // three lines at 20 px; two at 0.80 = 16 px
    fitName(tie);
    expect(tie.style.getPropertyValue("font-size")).toBe("16px");
    tie.dataset["text"] = "400"; // two lines only at 0.50 = 10 px: kept at 20 px, cut, whole in its title
    fitName(tie);
    expect(tie.style.getPropertyValue("font-size")).toBe("");
    expect(tie.title).toBe("Team of the long evening");
  });

  it("leaves a name without a box yet alone", () => {
    const hidden = name(0, 240);
    fitName(hidden);
    expect(hidden.style.getPropertyValue("font-size")).toBe("");
  });
});

describe("fitNames", () => {
  it("fits every one-line team name inside a part of the page, and nothing else", () => {
    const long = name(200, 300);
    const other = document.createElement("span");
    other.className = "qp-board-total";
    other.dataset["room"] = "10";
    other.dataset["text"] = "30";
    document.body.append(other);
    fitNames(document.body);
    expect(long.style.getPropertyValue("--qp-name-fit")).toBe("0.65");
    expect(other.style.getPropertyValue("font-size")).toBe("");
  });

  it("leaves the names of a part its view fitted itself (FITTED: the score entry) as they are: measured once (review 2026-12-12)", () => {
    const fitted = document.createElement("div");
    fitted.setAttribute(FITTED, "");
    document.body.append(fitted);
    const long = name(200, 300);
    fitted.append(long);
    fitNames(document.body);
    expect(long.style.getPropertyValue("--qp-name-fit")).toBe("");
    expect(long.style.getPropertyValue("font-size")).toBe("");
  });
});

// C-01 (audit 2026-12-11): at 1920 × 1080 with twelve 40-character names, the stage cut names to "Donauda…" although the
// rows had room, and drew some smaller than others. A list's names now take a second line first, all of them, then are
// drawn smaller together, then stack above their controls, then a word too wide breaks with a hyphen. jsdom has no
// layout: a name marked `data-wrap` wraps in its box (`data-room` px wide), two lines high, a line 1.05 × its size.
describe("fitTogether", () => {
  /** Lets a name marked `data-wrap` wrap in two lines: its width fits, its height is as many lines as its text asks for. */
  function wrapping(): void {
    const size = (element: HTMLElement): number => parseFloat(element.style.getPropertyValue("font-size")) || NORMAL;
    const lines = (element: HTMLElement): number => Math.ceil(Number(element.dataset["text"] ?? 0) * size(element) / NORMAL / Number(element.dataset["room"] ?? 1));
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", {
      configurable: true,
      get(this: HTMLElement) {
        const room = Number(this.dataset["room"] ?? 0);
        return this.hasAttribute("data-wrap") ? room : Math.max(room, Math.ceil(Number(this.dataset["text"] ?? 0) * size(this) / NORMAL));
      },
    });
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get(this: HTMLElement) { return (this.hasAttribute("data-wrap") ? lines(this) : 1) * 1.05 * size(this); } });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get(this: HTMLElement) { return (this.hasAttribute("data-wrap") ? Math.min(lines(this), 2) : 1) * 1.05 * size(this); } });
  }

  /** A list of board rows, one name per width of text. */
  function list(room: number, ...texts: number[]): HTMLElement[] {
    const rows = document.createElement("ol");
    const names = texts.map((text) => {
      const element = name(room, text, "qp-board-name");
      rows.append(element);
      return element;
    });
    document.body.append(rows);
    return names;
  }

  it("a name too long for its line takes a second one at its normal size, and the whole list is set the same way", () => {
    wrapping();
    const [short, long] = list(200, 150, 380);
    fitNames(document.body);
    expect(long?.hasAttribute("data-wrap")).toBe(true);
    expect(long?.style.getPropertyValue("font-size")).toBe("");
    expect(short?.hasAttribute("data-wrap")).toBe(true);
    expect(short?.style.getPropertyValue("font-size")).toBe("");
  });

  it("when two lines are not enough, every name of the list is drawn at one smaller size", () => {
    wrapping();
    const names = list(200, 150, 470, 90); // 470 needs 2.35 lines: at 0.85 it takes two
    fitNames(document.body);
    expect(names.map((one) => one.style.getPropertyValue("font-size"))).toEqual(["17px", "17px", "17px"]);
    expect(names.every((one) => !one.hasAttribute("title"))).toBe(true);
  });

  it("a name too long even at the list's smallest size: the list keeps its normal size, that name its title", () => {
    wrapping();
    const [short, longest] = list(200, 150, 1000);
    if (longest) longest.textContent = "Extraordinarily Long Team Name Number 01";
    fitNames(document.body);
    expect(short?.style.getPropertyValue("font-size")).toBe("");
    expect(longest?.style.getPropertyValue("font-size")).toBe("");
    expect(longest?.title).toBe("Extraordinarily Long Team Name Number 01");
    expect(short?.hasAttribute("title")).toBe(false);
  });

  it("never draws a list's names below 13 real px (the phone floor), not 0.55 of their size", () => {
    wrapping();
    const names = list(200, 150, 520); // 520 needs 2.6 lines: two at 0.75; the floor is 0.65
    fitNames(document.body);
    expect(names.map((one) => one.style.getPropertyValue("font-size"))).toEqual(["15px", "15px"]);
    names[1]?.setAttribute("data-text", "700"); // two lines only at 0.55: below the floor
    fitNames(document.body);
    const drawn = parseFloat(names[1]?.style.getPropertyValue("font-size") ?? "");
    expect(Number.isNaN(drawn) ? NORMAL : drawn).toBeGreaterThanOrEqual(13);
  });

  it("stacks the names above their controls (the list's own layout) before it breaks a word", () => {
    wrapping();
    const names = list(100, 150, 400); // 400 needs 2.6 lines of 100 px at the floor (0.65); 2 of 200 at its normal size
    const [first] = names;
    if (first) first.textContent = "Quizmage Resident";
    const stacked: boolean[] = [];
    fitTogether(names, (isOn) => {
      stacked.push(isOn);
      for (const one of names) one.dataset["room"] = isOn ? "200" : "100";
    });
    expect(stacked).toEqual([false, true]);
    expect(names.every((one) => !one.hasAttribute("title"))).toBe(true);
    expect(first?.textContent).toBe("Quizmage Resident");
  });

  it("breaks only a word too wide for the box at the smallest size, with soft hyphens, and takes them out again", () => {
    wrapping();
    // A wrapped name is as wide as its longest word, until that word may break (soft hyphens).
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", {
      configurable: true,
      get(this: HTMLElement) {
        const size = parseFloat(this.style.getPropertyValue("font-size")) || NORMAL;
        const word = this.textContent.includes("\u00AD") ? 0 : Math.max(...this.textContent.split(" ").map((one) => one.length)) * LETTER * size / NORMAL;
        return Math.max(Number(this.dataset["room"] ?? 0), Math.ceil(word));
      },
    });
    const [only] = list(100, 250);
    if (!only) throw new Error("no name");
    only.textContent = "Donaudampfschiff Team";
    fitNames(document.body);
    // "Donaudampfschiff" is 16 × 12 × 0.65 = 125 px at the floor: wider than 100, so it may break; "Team" never does.
    expect(only.textContent).toBe("D\u00ADo\u00ADn\u00ADa\u00ADu\u00ADd\u00ADa\u00ADm\u00ADp\u00ADf\u00ADs\u00ADc\u00ADh\u00ADi\u00ADf\u00ADf Team");
    only.dataset["room"] = "800";
    fitNames(document.body);
    expect(only.textContent).toBe("Donaudampfschiff Team");
  });
});

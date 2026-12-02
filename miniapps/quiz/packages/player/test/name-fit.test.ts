// @vitest-environment jsdom
// fitName / fitNames (views/name-fit.ts, TB-11): a team's name on one line is drawn smaller in steps until it fits its
// box; one that fits is left as the stylesheet sets it; one too long even at the smallest size keeps its normal size
// (and its "…"). jsdom has no layout: a name's box is `data-room` px wide, its text `data-text` px at the 20 px the
// stylesheet gives it, and the text's width follows its font size.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fitName, fitNames } from "../src/views/name-fit.ts";

const NORMAL = 20;

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get(this: HTMLElement) { return Number(this.dataset["room"] ?? 0); } });
  Object.defineProperty(HTMLElement.prototype, "scrollWidth", {
    configurable: true,
    get(this: HTMLElement) {
      const size = parseFloat(this.style.getPropertyValue("font-size")) || NORMAL;
      return Math.max(Number(this.dataset["room"] ?? 0), Math.ceil(Number(this.dataset["text"] ?? 0) * size / NORMAL));
    },
  });
  const style = document.createElement("style");
  style.textContent = `.qp-board-name, .qp-team-field { font-size: ${String(NORMAL)}px }`;
  document.head.replaceChildren(style);
});

afterEach(() => {
  document.body.replaceChildren();
});

/** A board name in the page whose box is `room` px wide and whose text is `text` px wide at its normal size. */
function name(room: number, text: number): HTMLElement {
  const element = document.createElement("span");
  element.className = "qp-board-name";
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
});

// @vitest-environment jsdom
// The "Play online" button as drawn (play/online-note.ts): while the feature is in beta the button says so beside its
// label (Moni 2026-12-16: "до бутона … да пише (beta)"), in every language, and not while the room opens.
import { describe, expect, it } from "vitest";
import { ONLINE_WORDS } from "../src/i18n/online.ts";
import { type OfferLook, type ShownOffer, drawOffer } from "../src/play/online-note.ts";

/** A button as the player's pill: an icon and the label's span. */
function offer(): ShownOffer {
  const button = document.createElement("button");
  button.append(document.createElementNS("http://www.w3.org/2000/svg", "svg"), document.createElement("span"));
  document.body.append(button);
  return { button, note: null };
}

const READY: OfferLook = { isOpening: false, isOffline: false, note: null };

// jsdom has no layout: a note brought into sight is counted instead.
let broughtIntoSight = 0;
Element.prototype.scrollIntoView = () => { broughtIntoSight += 1; };

describe("the beta mark of 'Play online'", () => {
  it("stands after the label in every language and is part of the button's name", () => {
    for (const words of Object.values(ONLINE_WORDS)) {
      const shown = offer();
      drawOffer(shown, READY, words);
      const spans = [...shown.button.querySelectorAll("span")];
      expect(spans.map((span) => span.textContent)).toEqual([words.play, words.beta]);
      expect(spans[1]?.className).toBe("qp-online-beta");
      expect(words.beta).toBe("(Beta)");
    }
  });

  it("is drawn once, however often the button is drawn again", () => {
    const shown = offer();
    drawOffer(shown, READY, ONLINE_WORDS.en);
    drawOffer(shown, { ...READY, isOffline: true }, ONLINE_WORDS.en);
    drawOffer(shown, READY, ONLINE_WORDS.en);
    expect(shown.button.querySelectorAll(".qp-online-beta")).toHaveLength(1);
  });

  it("is hidden while the room opens and back after it", () => {
    const shown = offer();
    drawOffer(shown, { ...READY, isOpening: true }, ONLINE_WORDS.bg);
    const mark = shown.button.querySelector<HTMLElement>(".qp-online-beta");
    expect(mark?.hidden).toBe(true);
    expect(shown.button.querySelector("span")?.textContent).toBe(ONLINE_WORDS.bg.opening);
    drawOffer(shown, READY, ONLINE_WORDS.bg);
    expect(mark?.hidden).toBe(false);
  });
});

describe("a note under the button", () => {
  it("is brought into sight when it is drawn, and says the room could not be reached with a mark of its own", () => {
    const shown = offer();
    const before = broughtIntoSight;
    drawOffer(shown, { ...READY, note: "unreachable" }, ONLINE_WORDS.en);
    expect(broughtIntoSight).toBe(before + 1);
    expect(shown.note?.textContent).toBe(ONLINE_WORDS.en.unreachable);
    expect(shown.note?.getAttribute("role")).toBe("status");
    expect(shown.note?.querySelector("svg")).not.toBeNull();
    expect(shown.button.hasAttribute("aria-disabled")).toBe(false);
  });
});

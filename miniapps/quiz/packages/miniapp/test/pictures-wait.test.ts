// @vitest-environment jsdom
// The wait while an AI answer's pictures download (screens/ai/pictures-wait.ts): a card over the window with its title, a
// hero drawn at random, the counter of the picture on its way, "Please wait", the hidden live status — and the hero does its
// magic again each time the counter moves on; the card goes once the download ends.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { App } from "../src/app/state.ts";
import { createTranslator, loadLanguage } from "../src/i18n/translate.ts";
import { picturesWait } from "../src/screens/ai/pictures-wait.ts";
import type { AiWindow } from "../src/screens/ai/window.ts";

/** A window that only keeps what is laid over it. */
function fakeWindow(): { window: AiWindow; covered: () => HTMLElement | null } {
  let covering: HTMLElement | null = null;
  const window = { cover: (element: HTMLElement | null) => { covering = element; } } as unknown as AiWindow;
  return { window, covered: () => covering };
}

const appIn = (lang: "en" | "bg"): App => ({ t: createTranslator(lang) }) as unknown as App;

/** Draws the duck (sixth of thirteen) in colour 5. */
const duck = (): number => 0.45;

describe("the wait for pictures", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the picture on its way, the hero's magic and the live status, and goes at the end", () => {
    const { window, covered } = fakeWindow();
    const wait = picturesWait(appIn("en"), window, duck);
    const card = covered();
    expect(card?.querySelector("[data-ai-wait-hero]")?.getAttribute("data-ai-wait-hero")).toBe("duck");
    wait.step(0, 6);
    expect(card?.querySelector("[data-ai-wait-count]")?.textContent).toBe("1 of 6");
    expect(card?.querySelector(".quiz-ai-wait-title")?.textContent).toBe("Downloading pictures");
    expect(card?.querySelector(".quiz-ai-wait-please")?.textContent).toBe("Please wait…");
    expect(card?.querySelector('[role="status"]')?.textContent).toBe("Downloading pictures… 1 of 6");
    wait.step(1, 6);
    expect(card?.querySelector("[data-ai-wait-count]")?.textContent).toBe("2 of 6");
    // All in: the counter stays on the last picture.
    wait.step(6, 6);
    expect(card?.querySelector("[data-ai-wait-count]")?.textContent).toBe("6 of 6");
    wait.end();
    expect(covered()).toBeNull();
  });

  it("speaks Bulgarian", async () => {
    await loadLanguage("bg");
    const { window, covered } = fakeWindow();
    picturesWait(appIn("bg"), window, duck).step(2, 6);
    expect(covered()?.querySelector(".quiz-ai-wait-title")?.textContent).toBe("Снимките се изтеглят");
    expect(covered()?.querySelector(".quiz-ai-wait-please")?.textContent).toBe("Моля, изчакайте…");
    expect(covered()?.querySelector("[data-ai-wait-count]")?.textContent).toBe("3 от 6");
  });

  it("the hero arrives and does its magic at once and at each new picture", async () => {
    const { window, covered } = fakeWindow();
    const wait = picturesWait(appIn("en"), window, duck);
    wait.step(0, 3);
    await vi.waitFor(() => { expect(covered()?.querySelector(".ch")).not.toBeNull(); });
    const art = covered()?.querySelector<SVGSVGElement>(".ch");
    expect(art?.dataset["anim"]).toBe("cast");
    expect(covered()?.querySelector("[data-ai-wait-count]")?.classList.contains("is-hit")).toBe(true);
    art?.setAttribute("data-anim", "idle");
    wait.step(1, 3);
    expect(art?.dataset["anim"]).toBe("cast");
    wait.end();
  });
});

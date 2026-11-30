import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { watchCsp } from "./support/csp.ts";
import { putInLibrary } from "./support/quiz-db.ts";

// Heroes on stage (docs/quiz-creator/HEROES-PLAN.md H-04, §1.3, §1.5): the heroes' code reaches a page apart
// from the player's — in the exported file as a second inline bundle allowed by its own hashes, in the app as a
// lazy chunk — and a hero figure is a copy of read art whose inline styles are set through the CSSOM, never as a
// copied `style` attribute, so the exported file's hashed `style-src` blocks nothing. Run in chromium, firefox
// and webkit (H-04); H-11 adds the whole exported game.

/** The built template (the player's `pnpm build`), opened from disk as an exported file is. */
const TEMPLATE = pathToFileURL(new URL("../../miniapps/quiz/packages/player/dist/template.html", import.meta.url).pathname).href;
/** The seven heroes, in catalogue order. */
const HERO_IDS = ["wizard", "banana-nerd", "banana-grump", "banana-goof", "alien", "duck", "unicorn"] as const;

/** A quiz small enough to start playing at once. */
const QUIZ = {
  format: "quizzard-quiz",
  version: 1,
  media: [],
  quiz: {
    id: "heroes-quiz", name: "Heroes night", createdAt: "2026-11-30T10:00:00.000Z", updatedAt: "2026-11-30T10:00:00.000Z", language: "en", settings: { teams: 3 },
    rounds: [{
      id: "r1", kind: "standard", name: "History", defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" },
      questions: [{ id: "q1", kind: "text", prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" } }],
    }],
  },
};

test("the exported page draws every hero in every team colour, idle and waving, without a CSP violation", async ({ page }) => {
  const violations = await watchCsp(page);
  await page.goto(TEMPLATE);
  await expect(page.locator(".qp-notice")).toBeVisible(); // the bare template has no quiz in it
  const drawn = await page.evaluate(async (ids) => {
    interface Figure { readonly element: HTMLElement; wave(): Promise<void> }
    interface Api { figure(options: { hero: string; colour: number; mode: "still" | "idle" }): Figure }
    const api = (window as unknown as { QuizzardHeroes: { heroes: Api } }).QuizzardHeroes.heroes;
    const row = document.createElement("div");
    document.body.append(row);
    const figures = Array.from({ length: 12 }, (_, colour) => api.figure({ hero: ids[colour % ids.length] ?? "wizard", colour, mode: colour < ids.length ? "idle" : "still" }));
    row.append(...figures.map((figure) => figure.element));
    const running = document.getAnimations().length;
    await Promise.all(figures.slice(0, 3).map((figure) => figure.wave()));
    const art = [...row.querySelectorAll<SVGSVGElement>("svg.ch")];
    return {
      roots: row.querySelectorAll('[data-qh="quizzard-heroes"]').length,
      running,
      display: getComputedStyle(figures[0]?.element ?? row).display,
      ink: getComputedStyle(art[0] ?? row).stroke,
      hats: art.map((svg) => getComputedStyle(svg).getPropertyValue("--c-hat").trim().toUpperCase()),
      // Parts the drawings style inline (spark offsets, pivots): set through the CSSOM on every copy.
      styled: row.querySelectorAll(".ch-fx-spark[style*='--sx']").length,
      origin: getComputedStyle(row.querySelector(".ch-all") ?? row).transformOrigin,
    };
  }, HERO_IDS);
  expect(drawn.roots).toBe(12);
  expect(drawn.running).toBeGreaterThan(0); // idle figures breathe: the heroes' stylesheet is applied
  expect(drawn.display).toBe("inline-block");
  expect(drawn.ink).toBe("rgb(5, 13, 18)");
  expect(drawn.hats).toEqual(["#4E8FE0", "#E5484D", "#D9A520", "#F7D046", "#8EE06B", "#5CC8FF", "#FF8FC8", "#7C5CFF", "#FF8A3D", "#1FB5A8", "#B07A4F", "#C8CED9"]);
  expect(drawn.styled).toBeGreaterThan(0);
  expect(drawn.origin).toBe("88px 228px"); // the wizard's pivot, from its drawing's style
  expect(violations).toEqual([]);
});

test("in the app, a game with the heroes on loads their own chunk without a CSP violation", async ({ page }) => {
  const violations = await watchCsp(page);
  const chunk = page.waitForResponse((response) => /\/assets\/miniapp-quiz-heroes-[\w-]+\.js$/.test(response.url()));
  await page.goto("./#/quiz");
  const root = page.locator('[data-miniapp="quiz"]');
  await expect(root.getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [QUIZ]);
  await page.reload();
  await root.locator(".quiz-card button").first().click();
  await root.locator("[data-play-quiz]").click();
  await expect(page.locator('.qp-stage[data-stage="live"] [data-view="title"]')).toBeVisible();
  expect((await chunk).ok()).toBe(true);
  expect(violations).toEqual([]);
});

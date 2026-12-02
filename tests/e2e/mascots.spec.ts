import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { MASCOTS } from "../../miniapps/quiz/packages/player/src/mascots.ts";
import { ANIMATIONS } from "../../miniapps/quiz/packages/player/src/heroes/rig/play.ts";
import { watchCsp } from "./support/csp.ts";

// The unlisted /mascots playground (brief M-01, DECISIONS 2026-12-01): its own page and build, never indexed and in
// no sitemap, llms.txt or manifest; every list on it comes from the mascot registry and the rig's animations; the
// real stage plays the real scenes; "Try a new mascot" shows only a drawing the validator passes. No console error,
// no CSP violation, WCAG 2.2 AA (axe) in both themes at 1280×720 and 390×844.
test.use({ serviceWorkers: "block" });

const PAGE = "./mascots/";
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'none'; font-src 'self'; connect-src 'self'; worker-src 'none'; manifest-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'";
const VIEWS = ["gallery", "animations", "scenes", "sheet", "try"] as const;

/** Opens a view of the playground and waits until it is drawn. */
async function open(page: Page, view: (typeof VIEWS)[number]): Promise<void> {
  await page.goto(`${PAGE}#${view}`);
  await expect(page.locator(`[data-mascots][data-lab-ready="${view}"]`)).toBeVisible();
}

/** Records console errors and uncaught exceptions of the page. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => { errors.push(String(error)); });
  return errors;
}

test("opens unlisted: noindex, every registered mascot in the gallery, no console error, no CSP violation", async ({ page }) => {
  const violations = await watchCsp(page);
  const errors = watchErrors(page);
  await open(page, "gallery");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  // The app's CSP, tightened: nothing is sent (connect-src 'self'), no blob images, media or workers.
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute("content", CSP);
  await expect(page.getByRole("heading", { level: 1, name: "Mascots" })).toBeVisible();
  const cards = page.locator("[data-lab-gallery] [data-mascot]");
  await expect(cards).toHaveCount(MASCOTS.length);
  for (const [index, mascot] of MASCOTS.entries()) {
    await expect(cards.nth(index)).toHaveAttribute("data-mascot", mascot.id);
    await expect(cards.nth(index)).toContainText(mascot.name);
    await expect(cards.nth(index)).toContainText(mascot.family);
  }
  await page.getByRole("radio", { name: /Team colour 2,/ }).check({ force: true });
  await expect(cards.first().locator(".qh-figure")).toHaveAttribute("style", /--c-hat: #E5484D/i);
  for (const view of VIEWS) await open(page, view);
  expect(violations).toEqual([]);
  expect(errors).toEqual([]);
});

test("is in no sitemap, llms.txt, manifest or menu of the app", async ({ page, request }) => {
  for (const file of ["sitemap.xml", "llms.txt", "llms-full.txt", "manifest.json"]) {
    const response = await request.get(`./${file}`);
    expect(response.ok(), file).toBe(true);
    expect(await response.text(), file).not.toContain("mascots/");
  }
  await page.goto("./");
  await expect(page.locator('a[href*="mascots"]')).toHaveCount(0);
});

test("plays an animation: every rig animation listed, replay, a quarter speed and a scrubbed frame", async ({ page }) => {
  await open(page, "animations");
  const animation = page.getByLabel("Animation");
  await expect(animation.locator("option")).toHaveText(Object.keys(ANIMATIONS));
  await expect(page.getByLabel("Mascot").locator("option")).toHaveCount(MASCOTS.length);
  await page.getByLabel("Mascot").selectOption("stichy");
  await animation.selectOption("cast");
  const art = page.locator("[data-lab-player] .ch");
  await expect(art).toHaveAttribute("data-anim", "cast");
  await expect(page.locator("[data-lab-status]")).toContainText("cast (once, 1600 ms)");
  await page.getByRole("button", { name: "Slow 0.25×" }).click();
  await expect(page.getByRole("button", { name: "Slow 0.25×" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-lab-status]")).toContainText("at 0.25×");
  expect(await art.evaluate((root) => root.getAnimations({ subtree: true }).every((one) => one.playbackRate === 0.25))).toBe(true);
  await page.locator("[data-lab-scrub]").fill("800");
  expect(await art.evaluate((root) => root.getAnimations({ subtree: true }).every((one) => one.playState === "paused" && one.currentTime === 800))).toBe(true);
  await page.getByRole("button", { name: "Replay" }).click();
  await expect(art).toHaveAttribute("data-anim", "cast");
  // A one-shot goes back to idle once its (slowed) motion is over.
  await expect(art).toHaveAttribute("data-anim", "idle", { timeout: 10_000 });
});

test("reduced motion: the player shows the end pose and says so", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "animations");
  await page.getByLabel("Animation").selectOption("win");
  await expect(page.locator("[data-lab-status]")).toContainText("reduced motion: the end pose");
  await expect(page.locator("[data-lab-player] .ch")).toHaveAttribute("data-anim", "win");
});

test("the motion switch pauses every animation of the page", async ({ page }) => {
  await open(page, "gallery");
  const figure = page.locator("[data-lab-gallery] .ch").first();
  await page.getByText("Paused", { exact: true }).click();
  await expect(figure).toHaveCSS("animation-play-state", /^paused/);
  await page.getByText("Moving", { exact: true }).click();
  await expect(figure.locator("*").first()).not.toHaveCSS("animation-play-state", /^paused/);
});

test("plays the real scenes on a fake game of 2–12 teams, each again on Play again", async ({ page }) => {
  await open(page, "scenes");
  const stage = page.locator("[data-lab-stage] .qp-stage");
  await expect(stage.locator('[data-hero-mode="play"]')).toBeVisible();
  await expect(stage.locator(".qp-board-row")).toHaveCount(4);
  await page.locator("[data-lab-count]").selectOption("12");
  await expect(page.locator("[data-lab-teams] select")).toHaveCount(12);
  await expect(stage.locator(".qp-board-row")).toHaveCount(12);
  await page.locator("[data-lab-count]").selectOption("2");
  await page.locator("[data-lab-teams] select").nth(1).selectOption("unicorn");
  await expect(stage.locator(".qp-board-row").nth(1)).toContainText("Horny");
  for (const [scene, view] of [["Places swap, push first", "board"], ["Level on one block", "board"], ["Tie standoff", "tie"], ["Award ceremony", "final"], ["Tiebreak march", "shootout"]] as const) {
    await page.getByText(scene, { exact: true }).click();
    await expect(stage.locator(`[data-view="${view}"]`)).toBeVisible();
    await expect(stage.locator('[data-hero-mode="play"]')).toBeVisible();
  }
  await page.getByRole("button", { name: "Play again" }).click();
  await expect(stage.locator('[data-hero-mode="play"]')).toBeVisible();
});

test("the mascot sheet holds every mascot × every animation", async ({ page }) => {
  await open(page, "sheet");
  const sheet = page.locator("[data-lab-sheet]");
  await expect(sheet.locator("tbody tr")).toHaveCount(MASCOTS.length);
  await expect(sheet.locator("tbody td .ch")).toHaveCount(MASCOTS.length * Object.keys(ANIMATIONS).length);
  await expect(sheet.locator("thead th")).toHaveCount(Object.keys(ANIMATIONS).length + 1);
});

test("try a new mascot: the validator's findings, and the rig only for a drawing without errors", async ({ page }) => {
  const violations = await watchCsp(page);
  await open(page, "try");
  const output = page.locator("[data-lab-output]");
  await page.getByLabel("The drawing (SVG)").fill('<svg class="ch" viewBox="0 0 200 240"><script>alert(1)</script></svg>');
  await page.getByRole("button", { name: "Check and show" }).click();
  await expect(output.locator('[data-lab-verdict="errors"]')).toBeVisible();
  await expect(output.locator('[data-severity="error"]').first()).toContainText("[markup]");
  await expect(output.locator("[data-lab-tried]")).toHaveCount(0);
  await page.getByLabel("The drawing (SVG)").fill("<svg class=\"ch\" viewBox=\"0 0 200 240\"><g></svg>");
  await page.getByRole("button", { name: "Check and show" }).click();
  await expect(output).toContainText("closes nothing open");
  await expect(output.locator("[data-lab-tried]")).toHaveCount(0);
  // Stichy with a pasted entry of an imported drawing's id and a palette token that loads: refused, never drawn.
  await page.getByRole("button", { name: "Load the example (Stichy)" }).click();
  const art = await page.getByLabel("The drawing (SVG)").inputValue();
  await page.getByLabel("The drawing (SVG)").fill(art.replace('class="s-f"', 'class="s-f" fill="url(https://e.test/p.svg#g)"'));
  await page.locator("summary", { hasText: "Entry, paint and palette" }).click();
  await page.getByLabel(/Registry entry/).fill('{ "id": "duck", "family": "bear", "name": "Teddy" }');
  await page.getByLabel(/New paint classes/).fill(".s-q{fill:var(--qh-q)}");
  await page.getByLabel(/New palette tokens/).fill(":root{--qh-q: url(https://e.test/p.svg#g)}");
  await page.getByRole("button", { name: "Check and show" }).click();
  await expect(output.locator('[data-lab-verdict="errors"]')).toBeVisible();
  await expect(output.locator('[data-severity="error"]', { hasText: "[colour]" }).first()).toBeVisible();
  await expect(output.locator('[data-severity="error"]', { hasText: "[sheet]" }).first()).toBeVisible();
  await expect(output.locator("[data-lab-tried]")).toHaveCount(0);
  await page.getByRole("button", { name: "Load the example (Stichy)" }).click();
  await page.getByRole("button", { name: "Check and show" }).click();
  await expect(output.locator('[data-lab-verdict="ok"]')).toBeVisible();
  await expect(output.locator("[data-lab-tried] .ch")).toBeVisible();
  await output.getByLabel("Animation").selectOption("wave");
  await expect(output.locator("[data-lab-tried] .ch")).toHaveAttribute("data-anim", "wave");
  expect(violations).toEqual([]);
});

/** Opens a view in a theme and runs axe (WCAG 2.2 AA) on the page's content. */
async function axeView(page: Page, view: (typeof VIEWS)[number], theme: "light" | "dark"): Promise<string[]> {
  await open(page, view);
  await page.getByText(theme === "light" ? "Light" : "Dark", { exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  if (view === "try") {
    await page.getByRole("button", { name: "Load the example (Stichy)" }).click();
    await page.getByRole("button", { name: "Check and show" }).click();
  }
  const result = await new AxeBuilder({ page }).include("[data-mascots]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return result.violations.filter((one) => one.impact === "serious" || one.impact === "critical").map((one) => `${view} ${theme}: ${one.id} ${one.nodes.map((node) => node.target.join(" ")).join(" | ")}`);
}

test("the theme switch, and axe WCAG 2.2 AA on every view in both themes at 1280×720 and 390×844", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "one browser walks both sizes");
  test.setTimeout(180_000);
  const found: string[] = [];
  for (const size of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    for (const theme of ["light", "dark"] as const) {
      for (const view of VIEWS) found.push(...(await axeView(page, view, theme)).map((line) => `${String(size.width)} ${line}`));
    }
  }
  expect(found).toEqual([]);
  await page.getByText("System", { exact: true }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /./);
});

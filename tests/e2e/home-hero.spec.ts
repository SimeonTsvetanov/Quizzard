import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { serveProductionBuild } from "./support/dist.ts";
import { hitAt, press } from "./support/press.ts";

// Home with Quizzes (the quiz creator, `#/quiz`) as the hero (Moni 2026-12-05, DECISIONS 2026-12-05): on the production build, so exactly
// the four shipped tools — the hero on top, Teams, Scores and Answer sheet as three equal tiles in one row below it.
test.use({ serviceWorkers: "block" });

const SECONDARY = ["teams", "scores", "sheet"] as const;
const card = (page: Page, id: string) => page.locator(`[data-launcher] [data-card="${id}"]`);

/** Waits until every animation that ends has ended (the backdrop's scene loops; the tiles are measured where they rest). */
async function settle(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((one) => one.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
}

/**
 * Opens Home and waits until the tiles have risen in.
 * @param page - the page
 * @param baseURL - the project's base URL; with it, Home of the production build (the four shipped tools), without it
 *   the e2e build's (the same four first, then the probe and the fixtures). Tools opened from a routed page load
 *   every chunk through the test runner, so the flows that open tools again and again use the e2e build.
 */
async function openHome(page: Page, baseURL?: string): Promise<void> {
  if (baseURL !== undefined) await serveProductionBuild(page, baseURL);
  await page.goto("./");
  await expect(page.locator("[data-launcher] [data-card]")).toHaveCount(
    baseURL === undefined ? 12 : 4,
  );
  await settle(page);
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

async function box(page: Page, id: string): Promise<Box> {
  const found = await card(page, id).boundingBox();
  if (found === null) throw new Error(`the ${id} tile is not drawn`);
  return found;
}

for (const viewport of [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
]) {
  test(`${String(viewport.width)}×${String(viewport.height)}: the hero leads, about twice a small tile or more; three equal tiles in one row share its edges; one screen`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize(viewport);
    await openHome(page, baseURL);
    await expect(page.locator(".launcher-item--hero [data-card]")).toHaveAttribute(
      "data-card",
      "quiz",
    );
    await expect(card(page, "quiz").locator(".launcher-tagline")).toHaveText("Create and play quizzes");
    const hero = await box(page, "quiz");
    const tiles = await Promise.all(SECONDARY.map((id) => box(page, id)));
    for (const tile of tiles) {
      expect(hero.width * hero.height).toBeGreaterThanOrEqual(1.8 * tile.width * tile.height);
      expect(Math.round(tile.y)).toBe(Math.round(tiles[0]?.y ?? 0)); // one row
      expect(Math.round(tile.width)).toBe(Math.round(tiles[0]?.width ?? 0)); // equal tiles
      expect(Math.round(tile.height)).toBe(Math.round(tiles[0]?.height ?? 0));
      expect(Math.min(tile.width, tile.height)).toBeGreaterThanOrEqual(44);
      expect(tile.y).toBeGreaterThan(hero.y + hero.height); // below the hero
    }
    // Symmetry (responsive-layout §3): the row of tiles starts and ends where the hero does.
    expect(Math.round(tiles[0]?.x ?? 0)).toBe(Math.round(hero.x));
    const last = tiles.at(-1);
    expect(Math.round((last?.x ?? 0) + (last?.width ?? 0))).toBe(Math.round(hero.x + hero.width));
    // One screen: every tile is in view without scrolling, and nothing scrolls sideways.
    expect((last?.y ?? 0) + (last?.height ?? 0)).toBeLessThanOrEqual(viewport.height);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
  });
}

// Moni 2026-12-05 (0.48.1): the tool is named for people — "Quizzes" / "Куизове" — with his line under it.
for (const { lang, name, line, open } of [
  { lang: "en", name: "Quizzes", line: "Create and play quizzes", open: "Open" },
  { lang: "bg", name: "Куизове", line: "Създавай и играй куизове", open: "Отвори" },
] as const) {
  test(`${lang}: the hero reads "${name}" and "${line}"; the open tool is titled "${name}"`, async ({
    page,
    baseURL,
  }) => {
    await serveProductionBuild(page, baseURL);
    await page.goto(`./?lang=${lang}`);
    const hero = card(page, "quiz");
    await expect(hero.locator(".launcher-name")).toHaveText(name);
    await expect(hero.locator(".launcher-tagline")).toHaveText(line);
    await expect(hero).toContainText(open);
    await expect(hero).not.toContainText(/creator|Създател/i);
    await expect.poll(async () => (await hitAt(hero)).onTop).toBe(""); // the tiles have risen in
    await press(hero);
    await expect(page).toHaveTitle(new RegExp(`^${name} — `));
  });
}

test("a real press at the centre of the hero opens Quizzes; each small tile opens its tool", async ({
  page,
}) => {
  await openHome(page);
  for (const id of ["quiz", ...SECONDARY]) {
    // After a screen change its picture is drawn over the page until it ends: a person waits for the tile to show.
    await expect.poll(async () => (await hitAt(card(page, id))).onTop).toBe("");
    await press(card(page, id));
    await expect(page).toHaveURL(new RegExp(`#/${id}$`));
    await expect(page.locator(`[data-miniapp="${id}"]`)).toBeVisible();
    await page.getByRole("banner").getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.locator("[data-view=home]")).toBeVisible();
    await expect(card(page, id)).toBeFocused();
  }
});

test("keyboard order: the hero, its three topic ideas, then Teams, Scores and Answer sheet", async ({ page, baseURL }) => {
  await openHome(page, baseURL);
  const links = await page
    .locator("[data-launcher] a")
    .evaluateAll((all) => all.map((link) => link.getAttribute("data-card") ?? (link.hasAttribute("data-idea") ? "idea" : null)));
  expect(links).toEqual(["quiz", "idea", "idea", "idea", ...SECONDARY]);
  // Tab from the last control before the list lands on the hero.
  await page.locator("[data-launcher]").evaluate((list) => {
    list.setAttribute("tabindex", "-1");
    list.focus();
  });
  await page.keyboard.press("Tab");
  await expect(card(page, "quiz")).toBeFocused();
  for (const idea of await page.locator("[data-launcher] [data-idea]").all()) {
    await page.keyboard.press("Tab");
    await expect(idea).toBeFocused();
  }
  for (const id of SECONDARY) {
    await page.keyboard.press("Tab");
    await expect(card(page, id)).toBeFocused();
  }
});

test("the last used tool leads the small tiles at the next load and never takes the hero's place", async ({
  page,
  baseURL,
}) => {
  await openHome(page, baseURL);
  await page.evaluate(() => {
    localStorage.setItem("quizzard:v1:last-app", JSON.stringify("sheet"));
  });
  await page.reload();
  await expect(page.locator("[data-launcher] [data-card]")).toHaveCount(4);
  const ids = await page
    .locator("[data-launcher] [data-card]")
    .evaluateAll((all) => all.map((one) => one.getAttribute("data-card")));
  expect(ids).toEqual(["quiz", "sheet", "teams", "scores"]);
});

/**
 * Records, for every screen change, which element carries the morph's name before it (what the new screen grows out
 * of) and after it (what it lands on): a Home tile is named by its `data-card`, the tool's region by its class.
 */
async function recordMorphs(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const morphs: { from: string[]; to: string[] }[] = [];
    Object.assign(window, { morphs });
    const named = (): string[] =>
      [...document.querySelectorAll<HTMLElement>("*")]
        .filter((element) => element.style.viewTransitionName === "tool-screen")
        .map(
          (element) =>
            element.dataset["card"] ??
            (element.hasAttribute("data-outlet") ? "outlet" : element.tagName),
        );
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (...args: Parameters<typeof start>) => {
      const [update] = args;
      if (typeof update !== "function") return start(...args);
      const morph = { from: named(), to: [] as string[] };
      morphs.push(morph);
      return start(async () => {
        await update();
        morph.to = named();
      });
    };
  });
}

/** The morphs recorded so far (see {@link recordMorphs}). */
async function morphs(
  page: Page,
): Promise<readonly { readonly from: readonly string[]; readonly to: readonly string[] }[]> {
  // because recordMorphs keeps exactly this shape on `window.morphs`
  return (await page.evaluate((): unknown => Reflect.get(window, "morphs"))) as {
    from: string[];
    to: string[];
  }[];
}

test("the screen change grows out of the tile pressed and shrinks back into it — the hero and a small tile", async ({
  page,
}) => {
  await recordMorphs(page);
  await openHome(page);
  for (const id of ["quiz", "scores"]) {
    const before = await box(page, id);
    const seen = (await morphs(page)).length;
    await expect.poll(async () => (await hitAt(card(page, id))).onTop).toBe(""); // the last change has ended
    await press(card(page, id));
    await expect(page.locator(`[data-miniapp="${id}"]`)).toBeVisible();
    await page.getByRole("banner").getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.locator("[data-view=home]")).toBeVisible();
    // Opening and closing: two morphs (other transitions name nothing), both landed somewhere.
    const shared = async () =>
      (await morphs(page)).slice(seen).filter(({ from }) => from.length > 0);
    await expect
      .poll(async () => (await shared()).filter(({ to }) => to.length > 0).length)
      .toBe(2);
    const [open, close] = await shared();
    expect(open?.from).toEqual([id]);
    expect(open?.to).toEqual(["outlet"]);
    expect(close?.from).toEqual(["outlet"]);
    expect(close?.to).toEqual([id]);
    // The tile it lands on is where it was: Home did not re-order behind the change (LEARNINGS 2026-11-23).
    await expect.poll(() => box(page, id)).toEqual(before);
  }
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`no serious accessibility violations on Home (${colorScheme})`, async ({
    page,
    baseURL,
  }) => {
    await page.emulateMedia({ colorScheme });
    await openHome(page, baseURL);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      results.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => v.id),
    ).toEqual([]);
  });
}

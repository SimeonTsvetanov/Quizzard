import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { serveProductionBuild } from "./support/dist.ts";

// Home launcher (PLAN T-07, SPEC F1). The e2e build (app/test/dist) registers the 4 shipped cards +
// the routing probe + 7 Home fixtures (app/test/fixtures/home-entries.ts) = 12 cards; one test
// serves the production build (app/dist) instead and expects exactly the 4 shipped cards: Teams,
// Scores, Answer sheet and Quizzes, all ready (the "coming" cards are fixtures: delta … eta). Quizzes
// leads as the hero (DECISIONS 2026-12-05; its layout, press and morph tests are in home-hero.spec.ts).
test.use({ serviceWorkers: "block" });

const cards = (page: Page) => page.locator("[data-launcher] [data-card]");
const card = (page: Page, id: string) => page.locator(`[data-card="${id}"]`);
const ids = (page: Page): Promise<string[]> =>
  cards(page).evaluateAll((all) => all.map((el) => el.getAttribute("data-card") ?? ""));
const back = (page: Page) =>
  page.getByRole("banner").getByRole("button", { name: "Back", exact: true });
/** Home order of the e2e build: the hero, the other ready cards in registry order, then the coming ones. */
const E2E_ORDER = [
  "quiz",
  "teams",
  "scores",
  "sheet",
  "probe",
  "alpha",
  "beta",
  "gamma",
  "delta",
  "epsilon",
  "zeta",
  "eta",
];

for (const viewport of [
  { width: 320, height: 640 },
  { width: 1280, height: 800 },
]) {
  test.describe(`at ${String(viewport.width)}×${String(viewport.height)}`, () => {
    test.use({ viewport });

    test("12 cards fit: no horizontal scroll, every card inside the viewport width, none overlapping", async ({
      page,
    }) => {
      await page.goto("./");
      await expect(cards(page)).toHaveCount(12);
      // The tiles rise in one after another: measure them where they come to rest.
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((one) => one.effect?.getComputedTiming().iterations !== Infinity)
            .map((animation) => animation.finished.catch(() => undefined)),
        ),
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      ).toBe(true);
      const boxes = await cards(page).evaluateAll((all) =>
        all.map((el) => {
          const r = el.getBoundingClientRect();
          return {
            x: r.x,
            y: r.y,
            width: r.width,
            height: r.height,
            overflows: el.scrollWidth > el.clientWidth,
          };
        }),
      );
      for (const box of boxes) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
        expect(box.height).toBeGreaterThanOrEqual(44); // the whole card is the tap target
        expect(box.overflows).toBe(false);
      }
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          const isApart =
            a.x + a.width <= b.x ||
            b.x + b.width <= a.x ||
            a.y + a.height <= b.y ||
            b.y + b.height <= a.y;
          expect(isApart).toBe(true);
        }
      }
      // The hero alone in the first row; then one tile per row on the narrowest phones, three across from 340 px —
      // a last row with fewer splits the width, so every row shares the same two edges (Moni 2026-11-23).
      const rows = [...Map.groupBy(boxes, ({ y }) => Math.round(y)).values()];
      expect(rows[0]).toHaveLength(1);
      const left = Math.round(boxes[0]?.x ?? 0);
      const right = Math.round((boxes[0]?.x ?? 0) + (boxes[0]?.width ?? 0));
      for (const row of rows) {
        expect(row.length).toBeLessThanOrEqual(viewport.width < 340 ? 1 : 3);
        expect(Math.round(row[0]?.x ?? 0)).toBe(left);
        const last = row.at(-1);
        expect(Math.round((last?.x ?? 0) + (last?.width ?? 0))).toBe(right);
        // Cards in one row share its height.
        expect(new Set(row.map(({ height }) => Math.round(height))).size).toBe(1);
      }
    });

    test("ready cards first in registry order, coming ones after; a ready card opens, Back returns to it", async ({
      page,
    }) => {
      await page.goto("./");
      expect(await ids(page)).toEqual(E2E_ORDER);
      await card(page, "gamma").click();
      await expect(page).toHaveURL(/#\/gamma$/);
      await expect(page.locator('[data-miniapp="gamma"] [data-probe]')).toBeVisible();
      await back(page).click();
      await expect(page.locator("[data-view=home]")).toBeVisible();
      // Focus goes back to the card that opened the mini-app (accessibility §3). The order of this visit does not
      // change — the tool shrinks back into the tile it grew out of — and it leads the list at the next load.
      await expect(card(page, "gamma")).toBeFocused();
      expect(await ids(page)).toEqual(E2E_ORDER);
      await page.reload();
      await expect(cards(page)).toHaveCount(12);
      // Right after the hero, which keeps its place.
      expect((await ids(page)).slice(0, 2)).toEqual(["quiz", "gamma"]);
    });

    test("CLS is 0 while Home loads, also when the app script arrives after the first paint", async ({
      page,
    }) => {
      await page.addInitScript(() => {
        const shifts: number[] = [];
        Object.assign(window, { homeLayoutShifts: shifts });
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (Reflect.get(entry, "hadRecentInput") !== true) {
              shifts.push(Number(Reflect.get(entry, "value")));
            }
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      // Hold the entry chunk so the page paints first: the cards must not push visible text or the footer down.
      await page.route("**/assets/index-*.js", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 500));
        await route.continue();
      });
      await page.goto("./");
      await expect(cards(page)).toHaveCount(12);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      const shifts = await page.evaluate((): unknown => Reflect.get(window, "homeLayoutShifts"));
      expect(shifts).toEqual([]);
    });
  });
}

test("the last used mini-app comes first after the hero, also after a reload and after browser Back", async ({
  page,
}) => {
  await page.goto("./");
  await card(page, "beta").click();
  await expect(page.locator('[data-miniapp="beta"] [data-probe]')).toBeVisible();
  await page.goBack();
  await expect(card(page, "beta")).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem("quizzard:v1:last-app"))).toBe('"beta"');
  await page.reload();
  expect(await ids(page)).toEqual([
    "quiz",
    "beta",
    ...E2E_ORDER.filter((id) => id !== "quiz" && id !== "beta"),
  ]);
});

test("a deep link renders Home's cards too: the list is never left busy (footer and Home text stay hidden while busy)", async ({
  page,
}) => {
  // A neutral page first, as in routing.spec.ts: with the deep link as the only load of the page,
  // page.goBack() is a no-op in Playwright's Firefox (see the note above "deep link mounts the probe" there).
  await page.goto("about:blank");
  await page.goto("./#/alpha");
  await expect(page.locator('[data-miniapp="alpha"] [data-probe]')).toBeVisible();
  await expect(page.locator("[data-launcher]")).not.toHaveAttribute("aria-busy", "true");
  expect(await page.evaluate(() => localStorage.getItem("quizzard:v1:last-app"))).toBe('"alpha"');
  await page.goBack();
  // Web-first: goBack() can return before the hashchange that re-renders Home (Firefox does), and
  // the cards rendered at load still have the registry order. The tool in use leads after the hero.
  await expect(page.locator("[data-view=home]")).toBeVisible();
  await expect(cards(page).nth(1)).toHaveAttribute("data-card", "alpha");
});

test("a coming card is not a control: no link, not focusable, announced as coming soon, a tap does nothing", async ({
  page,
}) => {
  await page.goto("./");
  const coming = card(page, "delta"); // a fixture: every shipped tool is ready since the quiz creator opened
  await expect(coming).toContainText("Soon");
  await expect(coming).toContainText("Coming soon");
  expect(
    await coming.evaluate((el) => ({
      isLink: el.matches(":any-link"),
      tabIndex: el.tabIndex,
      role: el.getAttribute("role"),
    })),
  ).toEqual({ isLink: false, tabIndex: -1, role: null });
  const url = page.url();
  await coming.click();
  expect(page.url()).toBe(url);
  await expect(page.locator("[data-view=home]")).toBeVisible();
  await expect(page.locator("[data-outlet]")).toBeHidden();
});

test("a ready card is one link whose name is its visible name and tagline (a small phone tile shows its name only)", async ({
  page,
}) => {
  await page.goto("./");
  const isPhone = (page.viewportSize()?.width ?? 0) <= 600;
  await expect(card(page, "alpha")).toHaveRole("link");
  await expect(card(page, "alpha")).toHaveAccessibleName(
    isPhone ? "Alpha" : "Alpha First ready fixture",
  );
  await expect(card(page, "alpha")).toHaveAttribute("href", "#/alpha");
});

test("switching the language to Bulgarian translates names and taglines (English where none)", async ({
  page,
}) => {
  await page.goto("./#settings");
  await page.locator('label[for="lang-bg"]').click();
  await page.keyboard.press("Escape");
  await expect(card(page, "teams")).toContainText("Отбори");
  await expect(card(page, "teams")).toContainText("Честни случайни отбори за секунди");
  await expect(card(page, "alpha")).toContainText("Алфа");
  await expect(card(page, "delta")).toContainText("Delta"); // no Bulgarian text → English
  await expect(card(page, "scores")).toContainText("Точки");
  await expect(card(page, "scores")).toContainText("Резултатът на игралната вечер");
  await expect(card(page, "quiz")).toContainText("Куизове");
  await expect(card(page, "quiz")).toContainText("Създавай и играй куизове");
  await expect(card(page, "quiz")).toContainText("Отвори");
  await expect(card(page, "delta")).toContainText("Скоро");
  await expect(card(page, "teams")).toContainText("Отвори");
});

test("the trust line stands under the tiles: plain text, small, in English and Bulgarian (design research P11)", async ({
  page,
}) => {
  await page.goto("./");
  const line = page.locator(".launcher-trust");
  await expect(line).toHaveText(
    "Free · No account · Works offline · Your quizzes stay on your device",
  );
  await expect(line).toBeVisible();
  // Under the last tile, inside the launcher; not a control.
  const lastTile = await cards(page).last().boundingBox();
  const box = await line.boundingBox();
  expect(box?.y ?? 0).toBeGreaterThanOrEqual((lastTile?.y ?? 0) + (lastTile?.height ?? 0));
  expect(await line.evaluate((el) => el.closest("a, button") === null && el.tabIndex === -1)).toBe(
    true,
  );
  const size = await line.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
  const body = await page.evaluate(() =>
    Number.parseFloat(getComputedStyle(document.body).fontSize),
  );
  expect(size).toBeLessThan(body);
  await page.goto("./#settings");
  await page.locator('label[for="lang-bg"]').click();
  await page.keyboard.press("Escape");
  await expect(line).toHaveText(
    "Безплатно · Без акаунт · Работи без интернет · Куизовете остават на устройството Ви",
  );
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`no serious accessibility violations on Home (${colorScheme}), the trust line included`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("./");
    await expect(cards(page)).toHaveCount(12);
    await expect(page.locator(".launcher-trust")).toBeVisible();
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((one) => one.effect?.getComputedTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => undefined)),
      ),
    );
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

test("the production build (app/dist) shows Teams, Scores, Answer sheet and Quizzes, all ready", async ({
  page,
  baseURL,
}) => {
  await serveProductionBuild(page, baseURL);
  await page.goto("./");
  await expect(cards(page)).toHaveCount(4);
  expect(await ids(page)).toEqual(["quiz", "teams", "scores", "sheet"]);
  await expect(cards(page)).toHaveText([/Quizzes/, /Teams/, /Scores/, /Answer sheet/]);
  // The four cards and nothing else (the topic ideas of 0.52.0 left Home: Moni, 2026-12-07 — they read as more tools).
  await expect(page.locator("[data-launcher] a")).toHaveCount(4);
  for (const id of ["teams", "scores", "sheet", "quiz"]) {
    await expect(card(page, id)).toHaveRole("link");
    await expect(card(page, id)).toHaveAttribute("href", `#/${id}`);
    await expect(card(page, id)).toContainText("Open");
  }
  await expect(page.locator('[data-launcher] [data-state="coming"]')).toHaveCount(0);
});

// Moni 2026-12-05: Quizzes (the quiz creator) is the main thing on Home; the tool used last leads only the small tiles.
test("Quizzes stays the hero after another tool was used; that tool leads the small tiles at the next load", async ({
  page,
}) => {
  await page.setViewportSize({ width: 412, height: 840 });
  await page.goto("./");
  const hero = page.locator(".launcher-item--hero");
  await expect(hero.locator("[data-card]")).toHaveAttribute("data-card", "quiz");
  await card(page, "alpha").click();
  await expect(page.locator('[data-miniapp="alpha"] [data-probe]')).toBeVisible();
  await back(page).click();
  await expect(page.locator("[data-view=home]")).toBeVisible();
  expect(await ids(page)).toEqual(E2E_ORDER); // same order until the next load
  await page.reload();
  await expect(cards(page)).toHaveCount(12);
  await expect(hero).toHaveCount(1);
  await expect(hero.locator("[data-card]")).toHaveAttribute("data-card", "quiz");
  expect((await ids(page)).slice(0, 3)).toEqual(["quiz", "alpha", "teams"]);
});

test("opening a tool and going back works the same with reduced motion (no screen animation)", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  await card(page, "beta").click();
  await expect(page.locator('[data-miniapp="beta"] [data-probe]')).toBeVisible();
  await back(page).click();
  await expect(card(page, "beta")).toBeFocused();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0); // also the endless ones (lights, stars, wizard) are off
});

test("the wordmark arrives again each time Home comes back on screen; it is decoration, not content", async ({
  page,
}) => {
  await page.goto("./");
  const mark = page.locator("[data-wordmark]").filter({ visible: true });
  await expect(mark).toHaveCount(1);
  await expect(mark).toHaveAttribute("aria-hidden", "true");
  await expect(mark).toHaveAttribute("data-play", "");
  await mark.evaluate((element) => {
    element.removeAttribute("data-play");
  });
  await card(page, "alpha").click();
  await expect(page.locator('[data-miniapp="alpha"] [data-probe]')).toBeVisible();
  await back(page).click();
  await expect(mark).toHaveAttribute("data-play", "");
});

test("phones: Home has no header bar — only the menu button, beside the greeting and clear of it; a tool keeps its bar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("./");
  await expect(cards(page)).toHaveCount(12);
  await expect(page.locator(".brand")).toBeHidden();
  const menu = page.locator("[data-menu-open]");
  await expect(menu).toBeVisible();
  const header = await page
    .locator(".app-header")
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(header).toBe("rgba(0, 0, 0, 0)");
  const menuBox = await menu.boundingBox();
  const titleBox = await page.locator(".launcher-title").boundingBox();
  expect((titleBox?.x ?? 0) + (titleBox?.width ?? 0)).toBeLessThanOrEqual(menuBox?.x ?? 0);
  await card(page, "alpha").click();
  await expect(page.locator('[data-miniapp="alpha"] [data-probe]')).toBeVisible();
  await expect(page.locator(".brand")).toBeVisible();
  await expect(back(page)).toBeVisible();
});

test("Settings → Background: the animated scene by default, Simple turns it off and is remembered", async ({
  page,
}) => {
  await page.goto("./");
  await expect(cards(page)).toHaveCount(12);
  const scene = page.locator(".scene");
  await expect(scene).toBeVisible();
  await expect(scene).toHaveAttribute("aria-hidden", "true");
  await page.locator("[data-menu-open]").click();
  await page.locator('[data-menu] [data-action="settings"]').click();
  const settings = page.locator('dialog[data-dialog="settings"][open]');
  await expect(settings.locator("#backdrop-scene")).toBeChecked();
  await settings.locator('label[for="backdrop-simple"]').click();
  await expect(page.locator("html")).toHaveAttribute("data-backdrop", "simple");
  await expect(scene).toBeHidden();
  await page.reload();
  await expect(cards(page)).toHaveCount(12);
  await expect(page.locator("html")).toHaveAttribute("data-backdrop", "simple");
  await expect(page.locator(".scene")).toBeHidden();
});

// "Join a game (Beta)" is for players: one quiet link under the tools, no tile, and not in the menu (WORKSPACE.md §2, DECISIONS
// 2026-12-27; it was in Quizzes since 2026-12-17). Where it leads: tests/e2e/quiz-join-link.spec.ts.
for (const [path, words] of [["./", "Join a game (Beta)"], ["./bg/", "Влез в игра (Beta)"], ["./de/", "Spiel beitreten (Beta)"]] as const) {
  test(`${path}: "${words}" stands in the middle under the tiles, not among them and not in the menu`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("[data-launcher]")).not.toHaveAttribute("aria-busy", "true");
    const join = page.getByRole("link", { name: words, exact: true });
    await expect(join).toBeVisible();
    await expect(page.locator("[data-launcher] [data-join-game]")).toHaveCount(0);
    const [list, link, trust] = [await page.locator("[data-launcher]").boundingBox(), await join.boundingBox(), await page.locator(".launcher-trust").boundingBox()];
    if (!list || !link || !trust) throw new Error("Home has no tiles, no link or no line of facts");
    expect(link.height).toBeGreaterThanOrEqual(44);
    expect(link.y).toBeGreaterThanOrEqual(list.y + list.height);
    expect(link.y + link.height).toBeLessThanOrEqual(trust.y);
    expect(Math.abs(link.x + link.width / 2 - (list.x + list.width / 2))).toBeLessThanOrEqual(1);
    await page.locator("[data-menu-open]:visible").first().click();
    await expect(page.locator("dialog[data-menu] [data-action=settings]")).toBeVisible();
    await expect(page.locator("dialog[data-menu] [data-join-game]")).toHaveCount(0);
  });
}

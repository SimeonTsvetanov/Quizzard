import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// "How it works" on Home (design research 2026-12-05, Top 10 #8; Quizmage 0.53.0): a quiz night in three steps —
// Make, Play, Score — each a picture of the real app (tests/docs/home-steps.spec.ts makes them) over one short line,
// under the trust line and before the FAQ. Static HTML: the text is in the page for search engines, translated by
// `data-i18n`; the pictures are sized and follow the theme. All are lazy but the first step's in the page's language:
// Home's largest paint on a phone, it loads eagerly and first in line, in the device's theme (SEO pass S-01).
test.use({ serviceWorkers: "block" });

const section = (page: Page) => page.locator("section.how");
const steps = (page: Page) => section(page).locator(".how-step");
/** The pictures on show (one per step: the light or the dark one). */
const shownPictures = (page: Page) => section(page).locator("img.how-shot:visible");
/** The files of the pictures on show; the first step's eager one is a <picture>, so its file is the one it chose. */
const shownFiles = (page: Page) =>
  shownPictures(page).evaluateAll((pictures) =>
    pictures.map((img) => {
      const picture = img as HTMLImageElement;
      return new URL(picture.currentSrc || picture.src).pathname.split("/").pop();
    }),
  );
/** Starts counting the "How it works" pictures the page fetches, by file name. */
function watchPictures(page: Page): string[] {
  const fetched: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/how-it-works/")) fetched.push(new URL(request.url()).pathname.split("/").pop() ?? "");
  });
  return fetched;
}

const EN = [
  ["Make", "Write your own questions, or let your AI assistant write the quiz."],
  ["Play", "Show it on a TV or projector and move on question by question."],
  ["Score", "Give each team its points: the leaderboard crowns the winner."],
];
const DE = [
  ["Erstellen", "Schreib deine eigenen Fragen oder lass deinen KI-Assistenten das Quiz schreiben."],
  ["Spielen", "Zeig es auf einem Fernseher oder Beamer und geh Frage für Frage weiter."],
  ["Auswerten", "Gib jedem Team seine Punkte: Die Rangliste kürt den Sieger."],
];
const BG = [
  ["Създайте", "Напишете свои въпроси или оставете Вашия ИИ асистент да напише куиза."],
  ["Играйте", "Покажете го на телевизор или проектор и продължавайте въпрос по въпрос."],
  ["Наградете", "Дайте на всеки отбор точките му: класирането показва победителя."],
];

async function expectTexts(page: Page, texts: readonly (readonly string[])[]): Promise<void> {
  await expect(steps(page).locator(".how-step-title")).toHaveText(
    texts.map(([title]) => title ?? ""),
  );
  await expect(steps(page).locator(".how-step-text")).toHaveText(
    texts.map(([, text]) => text ?? ""),
  );
}

/** Scrolls the steps into view and waits until each picture on show has loaded. */
async function showPictures(page: Page): Promise<void> {
  await section(page).scrollIntoViewIfNeeded();
  await expect(shownPictures(page)).toHaveCount(3);
  for (const picture of await shownPictures(page).all()) {
    await picture.scrollIntoViewIfNeeded();
    await expect
      .poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
      .toBe(true);
  }
}

for (const viewport of [
  { width: 412, height: 915 },
  { width: 1280, height: 800 },
]) {
  test.describe(`at ${String(viewport.width)} px`, () => {
    test.use({ viewport });

    test("three steps stand under the trust line and before the FAQ, as text in the page's own HTML", async ({
      page,
      request,
    }) => {
      await page.goto("./");
      await expect(section(page).getByRole("heading", { level: 2 })).toHaveText("How it works");
      await expect(section(page).getByRole("list")).toBeVisible();
      await expect(steps(page)).toHaveCount(3);
      await expectTexts(page, EN);
      const order = await page.evaluate(() => {
        const at = (selector: string): number =>
          [...document.querySelectorAll(".home *")].indexOf(
            document.querySelector(selector) ?? document.body,
          );
        return [at(".launcher-trust"), at("section.how"), at(".faq-list")];
      });
      expect(order).toEqual([...order].sort((a, b) => a - b));
      // Search engines and AI answers read the steps without running the app.
      const html = await (await request.get("./")).text();
      for (const [title, text] of EN) {
        expect(html).toContain(`>${title ?? ""}</h3>`);
        expect(html).toContain(text ?? "");
      }
      // Three equal columns on a wide screen, one under the other on a phone.
      const boxes = await steps(page).evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().top),
      );
      const isRow = new Set(boxes.map(Math.round)).size === 1;
      expect(isRow).toBe(viewport.width > 600);
    });

    test("the pictures are lazy, carry their size and load; the page does not move when they arrive", async ({
      page,
    }) => {
      await page.addInitScript(() => {
        // Each shift with what moved (class, top before → after), so a failure says where it came from.
        const shifts: string[] = [];
        Object.assign(window, { stepShifts: shifts });
        const name = (node: unknown): string =>
          node instanceof Element
            ? `${node.tagName}.${node.className}`
            : ((node as Node | null)?.nodeName ?? "?");
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (Reflect.get(entry, "hadRecentInput") === true) continue;
            const sources =
              (Reflect.get(entry, "sources") as
                | { node?: Node; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[]
                | undefined) ?? [];
            shifts.push(
              `${String(Reflect.get(entry, "value"))} @${String(Math.round(entry.startTime))}ms: ${sources.map((one) => `${name(one.node)} ${String(one.previousRect.y)}→${String(one.currentRect.y)} h${String(one.previousRect.height)}→${String(one.currentRect.height)}`).join("; ")}`,
            );
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      // The pictures are held until Home has drawn its cards in its own fonts and the steps are on screen; the
      // shifts are counted from then on, so they are the pictures' alone. A font swap moves Home's text by itself (DECISIONS 2026-11-24): on CI the
      // fallback font is wider, and the e2e build's long-named "Beta" card loses a line when its font arrives
      // (0.0099). That case is Home's own CLS test (home.spec.ts) and the throttled Lighthouse run in CI.
      let release = (): void => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route("**/how-it-works/*.webp", async (route) => {
        await held;
        await route.continue();
      });
      // Not "load": the first step's eager picture is held too, and the load event waits for it.
      await page.goto("./", { waitUntil: "domcontentloaded" });
      await expect(page.locator("[data-launcher] [data-card]").first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      // The steps are brought on screen before the pictures come: a shift off screen is not counted by the browser.
      await section(page).scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      await page.evaluate(() => (Reflect.get(window, "stepShifts") as string[]).splice(0));
      release();
      const attributes = await section(page)
        .locator("img")
        .evaluateAll((pictures) =>
          pictures.map((img) => [
            img.getAttribute("width"),
            img.getAttribute("height"),
            img.getAttribute("loading"),
            img.getAttribute("alt"),
          ]),
        );
      // light + dark, English + Bulgarian + German, and the first step's eager picture with its two lazy twins in the
      // page's language (shown only when the theme chosen in Settings is not the device's).
      expect(attributes).toHaveLength(19);
      expect(attributes[0]).toEqual(["800", "500", null, ""]);
      for (const one of attributes.slice(1)) expect(one).toEqual(["800", "500", "lazy", ""]);
      await showPictures(page);
      for (const picture of await shownPictures(page).all()) {
        expect(
          await picture.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]),
        ).toEqual([800, 500]);
        const box = await picture.boundingBox();
        expect(Math.abs((box?.width ?? 0) / (box?.height ?? 1) - 1.6)).toBeLessThan(0.02);
      }
      await page.waitForTimeout(300);
      expect(await page.evaluate((): unknown => Reflect.get(window, "stepShifts"))).toEqual([]);
    });
  });
}

test("the pictures follow the theme: the system's, and the one chosen in the app", async ({
  page,
}) => {
  const shown = () => shownFiles(page);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("./");
  await section(page).scrollIntoViewIfNeeded();
  await expect.poll(shown).toEqual(["make-light.webp", "play-light.webp", "score-light.webp"]);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(shown).toEqual(["make-dark.webp", "play-dark.webp", "score-dark.webp"]);
  // A theme chosen in Settings wins over the system's.
  await page.evaluate(() => {
    document.documentElement.setAttribute("data-theme", "light");
  });
  await expect.poll(shown).toEqual(["make-light.webp", "play-light.webp", "score-light.webp"]);
});

for (const { lang, address, heading, texts } of [
  { lang: "en", address: "./", heading: "How it works", texts: EN },
  { lang: "bg", address: "./bg/", heading: "Как работи", texts: BG },
  { lang: "de", address: "./de/", heading: "So funktioniert’s", texts: DE },
]) {
  const suffix = lang === "en" ? "" : `-${lang}`;
  for (const colorScheme of ["light", "dark"] as const) {
    test(`in ${lang} (${colorScheme}) the steps and their pictures are in that language, the first comes eagerly, and only the pictures on show are fetched`, async ({ page }) => {
      const fetched = watchPictures(page);
      await page.emulateMedia({ colorScheme });
      // Home's script is held until the first step's picture is asked for: an eager picture is, a lazy one is not
      // (the pictures stay hidden until the script has drawn Home's cards).
      const first = `make-${colorScheme}${suffix}.webp`;
      let release = (): void => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route("**/assets/*.js", async (route) => {
        await held;
        await route.continue();
      });
      const firstAsked = page.waitForRequest((request) => request.url().endsWith(`/how-it-works/${first}`));
      await page.goto(address, { waitUntil: "commit" });
      await firstAsked;
      release();
      await expect(section(page).getByRole("heading", { level: 2 })).toHaveText(heading);
      await expectTexts(page, texts);
      await showPictures(page);
      expect(await shownFiles(page)).toEqual([first, `play-${colorScheme}${suffix}.webp`, `score-${colorScheme}${suffix}.webp`]);
      expect(await shownPictures(page).first().evaluate((img) => [img.getAttribute("loading"), img.getAttribute("fetchpriority")])).toEqual([null, "high"]);
      expect(fetched.sort()).toEqual((await shownFiles(page)).sort());
    });
  }
}

// The known cost (DECISIONS 2026-12-10): HTML cannot see a theme or language chosen in Settings, so a visitor whose
// saved choice differs from the device's theme or the address's language also gets the eager picture of the device's
// theme in the address's language — one small picture (≈ 10 KB) — while every other hidden copy stays unfetched.
test("a saved theme against the device's, or a saved language at the app's own address: shown right, one extra picture", async ({ page }) => {
  const fetched = watchPictures(page);
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => {
    localStorage.setItem("quizzard:v1:theme", JSON.stringify("dark"));
  });
  await page.goto("./?lang=bg");
  await expect(section(page).getByRole("heading", { level: 2 })).toHaveText("Как работи");
  await showPictures(page);
  expect(await shownFiles(page)).toEqual(["make-dark-bg.webp", "play-dark-bg.webp", "score-dark-bg.webp"]);
  expect(fetched.sort()).toEqual(["make-dark-bg.webp", "make-light.webp", "play-dark-bg.webp", "score-dark-bg.webp"]);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the steps have no serious accessibility problem (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("./");
    await showPictures(page);
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((one) => one.effect?.getComputedTiming().iterations !== Infinity)
          .map((one) => one.finished.catch(() => undefined)),
      ),
    );
    const results = await new AxeBuilder({ page })
      .include("section.how")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      results.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => v.id),
    ).toEqual([]);
  });
}

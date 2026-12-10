import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { app as config, pageTitle, type AppConfig, type AppLang } from "../../app.config.ts";
import { languagePath, toolPagePath, toolPageUrl } from "../../scripts/seo.ts";

// Home's line under the name and the tools' own pages (docs/languages/PLAN.md P-03, P-04; SPEC D5): the line links
// each tool's page in the page's language, follows a switch in place, and each page opens its tool in its language.
// The tab title starts with the name in every language.
const app: AppConfig = config;
test.use({ serviceWorkers: "block" });

/** The path of the app in a language: "/" or "/bg/". */
const pathOf = (lang: AppLang): string => `${app.basePath}${languagePath(app, lang)}`;

/** A field of a tool page's content file's front matter (`h1`, `lastUpdated` …). */
function fieldOf(slug: string, lang: AppLang, field: string): string {
  const file = readFileSync(new URL(`../../content/pages/${slug}.${lang}.md`, import.meta.url), "utf8");
  return new RegExp(`^${field}: (.+)$`, "m").exec(file)?.[1] ?? "missing";
}

/** The H1 of a tool page, from its content file's front matter. */
const h1Of = (slug: string, lang: AppLang): string => fieldOf(slug, lang, "h1");

/** The line on show: Home's own on phones, the footer's on desktop browsers; exactly one is visible. */
async function visibleLine(page: Page): Promise<Locator> {
  await expect(page.locator("[data-launcher]")).not.toHaveAttribute("aria-busy", "true"); // the text under the tiles waits for them
  const line = page.locator(".tool-links").filter({ visible: true });
  await expect(line).toHaveCount(1);
  return line;
}

/** The words before the links of the line under the name, per language (src/i18n/<lang>.ts `app.home.toolLinks`). */
const TOOL_LINKS_LEAD: Readonly<Record<AppLang, string>> = { en: "Free tools for quiz night:", bg: "Безплатни инструменти за куиз вечер:", de: "Kostenlose Tools für den Quizabend:" };
/** "About this tool" in Help, per language (`app.help.aboutTool`). */
const ABOUT_TOOL: Readonly<Record<AppLang, string>> = { en: "About this tool", bg: "За този инструмент", de: "Über dieses Tool" };

/** The one language choice of the open Settings sheet. */
const langChoice = (page: Page, lang: AppLang): Locator => page.locator(`dialog[data-dialog="settings"][open] label[for="lang-${lang}"]`);

for (const [lang, viewport] of app.languages.flatMap((one) => [{ width: 320, height: 640 }, { width: 1280, height: 800 }].map((size) => [one, size] as const))) {
  test(`${lang}: the line under the name is whole at ${String(viewport.width)}×${String(viewport.height)}, without sideways scrolling`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(`.${pathOf(lang)}`);
    const line = await visibleLine(page);
    await line.scrollIntoViewIfNeeded();
    await expect(line).toBeInViewport({ ratio: 1 });
    for (const link of await line.locator("a").all()) {
      const box = await link.boundingBox();
      expect(box, await link.innerText()).not.toBeNull();
      expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= viewport.width, await link.innerText()).toBe(true);
      expect(box?.height ?? 0, "a target of at least 24 px").toBeGreaterThanOrEqual(24);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    // Right under the wordmark that is on show.
    expect(await line.evaluate((el) => el.previousElementSibling?.classList.contains("wordmark"))).toBe(true);
  });
}

for (const lang of app.languages) {
  test(`${lang}: each link of the line opens its tool's page in the language (200, its H1)`, async ({ page }) => {
    await page.goto(`.${pathOf(lang)}`);
    await expect(page).toHaveTitle(pageTitle(app, lang));
    const line = await visibleLine(page);
    const links = line.locator("a");
    await expect(links).toHaveText(app.toolPages.map((p) => p.label[lang]));
    for (const [index, tool] of app.toolPages.entries()) {
      const href = `${pathOf(lang)}${tool.slug}/`;
      await expect(links.nth(index)).toHaveAttribute("href", href);
      const response = await page.request.get(`.${href}`);
      expect(response.status(), href).toBe(200);
      expect(await response.text(), href).toContain(`<h1>${h1Of(tool.slug, lang)}</h1>`);
    }
    // An ordinary navigation, not the hash router: the page itself loads.
    const last = app.toolPages.at(-1);
    await links.last().click();
    await expect(page).toHaveURL(new RegExp(`${pathOf(lang)}${last?.slug ?? "missing"}/$`));
    await expect(page.locator("h1")).toHaveText(h1Of(last?.slug ?? "", lang));
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
  });
}

test("after a switch in Settings the line links each language's pages and the tab title is in it; and back", async ({ page }) => {
  const [first = "en", ...others] = app.languages;
  await page.goto("./");
  await expect(page).toHaveTitle(pageTitle(app, first));
  for (const lang of [...others, first]) {
    await page.evaluate(() => { location.hash = "#settings"; });
    await langChoice(page, lang).click();
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await page.keyboard.press("Escape");
    await expect(page).not.toHaveURL(/#settings$/); // cleared in the sheet's "close" event; the same hash again would open nothing
    await expect(page).toHaveTitle(pageTitle(app, lang));
    for (const line of await page.locator(".tool-links").all()) { // both copies, the hidden one too
      await expect(line.locator("span")).toHaveText(TOOL_LINKS_LEAD[lang]);
      await expect(line.locator("a")).toHaveText(app.toolPages.map((p) => p.label[lang]));
      for (const [index, tool] of app.toolPages.entries()) await expect(line.locator("a").nth(index)).toHaveAttribute("href", `${pathOf(lang)}${tool.slug}/`);
    }
  }
});

test("the title starts with the name in every language and stays the tool's inside a tool", async ({ page }) => {
  await page.goto(`.${pathOf("bg")}`);
  await expect(page).toHaveTitle(/^Quizmage — безплатен/);
  await page.goto(`.${pathOf("bg")}#/teams`);
  await expect(page).toHaveTitle(`Отбори — ${app.name}`);
  await page.goto(`.${pathOf("de")}`);
  await expect(page).toHaveTitle(/^Quizmage — Quiz erstellen/);
  await page.goto(`.${pathOf("de")}#/teams`);
  await expect(page).toHaveTitle(`Teams — ${app.name}`);
});

for (const lang of app.languages) {
  test(`${lang}: a tool page's main button opens the tool in the page's language; its other links lead to the other pages`, async ({ page }) => {
    for (const tool of app.toolPages) {
      await page.goto(`.${pathOf(lang)}${tool.slug}/`);
      await expect(page.locator(".page-tools a")).toHaveText(app.toolPages.filter((p) => p !== tool).map((p) => p.label[lang]));
      await expect(page.locator(".page-crumbs a")).toHaveAttribute("href", pathOf(lang));
      await page.locator(".page-actions a").click();
      await expect.poll(() => new URL(page.url()).pathname).toBe(pathOf(lang));
      expect(new URL(page.url()).hash).toBe(tool.route);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator(`[data-outlet] [data-miniapp="${tool.route.slice(2)}"]`)).toBeVisible();
    }
  });
}

for (const lang of app.languages.slice(1)) {
  test(`${lang}: Help links each tool's page as "About this tool", in the language on show`, async ({ page }) => {
    await page.goto(`.${pathOf(lang)}#help`);
    const help = page.locator('dialog[data-dialog="help"][open]');
    for (const tool of app.toolPages) {
      const id = tool.route.slice(2);
      const link = help.locator(`[data-help-tool="${id}"] a[data-about-tool]`);
      await expect(link, id).toHaveAttribute("href", `${pathOf(lang)}${tool.slug}/`);
      await expect(link, id).toHaveText(ABOUT_TOOL[lang]);
    }
    await expect(help.locator("a[data-about-tool]")).toHaveCount(app.toolPages.length * 2); // + the app's own feature list
    const teams = help.locator('[data-help-tool="teams"]');
    if (!(await teams.evaluate((section) => (section as HTMLDetailsElement).open))) await teams.locator("summary").click(); // phones: sections start closed
    await teams.locator("a[data-about-tool]").click();
    await expect(page.locator("h1")).toHaveText(h1Of("team-generator", lang));
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`no serious accessibility violations on Home with the line under the name (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("./");
    await visibleLine(page);
    await page.evaluate(() =>
      Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))),
    );
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  });
}

// PLAN P-06: the sitemap names every tool page with its versions and its own day; the precache names none of them.
test("the sitemap lists every tool page in every language, each with all its versions and its content file's day", async ({ request }) => {
  const xml = await (await request.get("./sitemap.xml")).text();
  const urls = xml.match(/<url>.*?<\/url>/g) ?? [];
  expect(urls).toHaveLength(app.languages.length * (1 + app.toolPages.length) + 6);
  for (const { slug } of app.toolPages) {
    for (const lang of app.languages) {
      const entry = urls.find((u) => u.includes(`<loc>${toolPageUrl(app, slug, lang)}</loc>`)) ?? "";
      expect(entry, `${slug} ${lang}`).toContain(`<lastmod>${fieldOf(slug, lang, "lastUpdated")}</lastmod>`);
      for (const version of app.languages) expect(entry).toContain(`hreflang="${version}" href="${toolPageUrl(app, slug, version)}"/>`);
      expect(entry).toContain(`hreflang="x-default" href="${toolPageUrl(app, slug, "en")}"/>`);
    }
  }
});

test("the service worker precaches no tool page and no tool page picture, but every language's Home", async ({ request }) => {
  const worker = await (await request.get("./service-worker.js")).text();
  const urls = [...worker.matchAll(/\{url:"([^"]+)",revision:/g)].map((m) => m[1] ?? "");
  expect(urls).toEqual(expect.arrayContaining(["index.html", ...app.languages.slice(1).map((lang) => `${languagePath(app, lang)}index.html`)]));
  const folders = app.toolPages.flatMap(({ slug }) => app.languages.map((lang) => toolPagePath(app, slug, lang)));
  expect(urls.filter((url) => folders.some((folder) => url.startsWith(folder)))).toEqual([]);
});

test.describe("offline", () => {
  test.use({ serviceWorkers: "allow" });

  test("a tool page offline shows the offline page; Home still opens from the precache", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "Service workers are Chromium-only in Playwright");
    await page.goto("./");
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.reload();
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    await context.setOffline(true);
    for (const lang of app.languages) {
      await page.goto(`.${pathOf(lang)}${app.toolPages[0]?.slug ?? "missing"}/`);
      await expect(page.locator("[data-ep-offline]").first()).toBeVisible();
    }
    await page.goto("./");
    await expect(page.locator("[data-menu-open]")).toBeAttached();
    await context.setOffline(false);
  });
});

// Regressions found by the P-06 screenshots: the policy-link colour of the card painted the main button's text in the
// button's own colour (axe cannot measure text on a gradient), and the card's `overflow-wrap: anywhere` split facts
// labels in the middle of a word on phones.
for (const colorScheme of ["light", "dark"] as const) {
  test(`a tool page's main button is readable and its facts keep whole words at 390 px (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 390, height: 844 });
    for (const lang of app.languages) {
      await page.goto(`.${pathOf(lang)}quiz-maker/`);
      const button = await page.locator(".page-actions a").evaluate((a) => {
        const style = getComputedStyle(a);
        const probe = document.createElement("span");
        probe.style.color = "var(--color-on-accent)";
        a.append(probe);
        const onAccent = getComputedStyle(probe).color;
        probe.remove();
        return { color: style.color, background: style.backgroundImage, onAccent };
      });
      expect(button.color, lang).toBe(button.onAccent);
      expect(button.background, lang).not.toContain(button.color);
      const split = await page.locator(".page-facts th, .page-facts td").evaluateAll((cells) =>
        cells.filter((cell) => cell.scrollWidth > cell.clientWidth || cell.textContent.split(/[\s/‐-]+/).some((word) => {
          const range = document.createRange();
          const text = cell.firstChild;
          if (!(text instanceof Text)) return false;
          const start = text.data.indexOf(word);
          if (start < 0 || word === "") return false;
          range.setStart(text, start);
          range.setEnd(text, start + word.length);
          return range.getClientRects().length > 1; // one word on two lines (a break at a hyphen or slash is fine)
        })).map((cell) => cell.textContent));
      expect(split, lang).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), lang).toBe(0);
    }
  });
}

// Help loads on first use (DECISIONS 2026-12-08). When its file cannot be fetched, the page reloads once, as for any
// chunk a deploy may have replaced (pwa.ts). When it still cannot — a first visit that lost its connection before the
// app was saved for offline use — the person gets a note and can try again; the app stays, no error screen.
test("Help that cannot load says so in a note, and opens on the next try", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./");
  await page.route("**/assets/help-*.js", (route) => route.abort("internetdisconnected"));
  const openHelp = async (): Promise<void> => {
    await page.click("[data-menu-open]");
    await page.click('dialog[data-menu] [data-action="help"]');
  };
  const reloaded = page.waitForEvent("load");
  await openHelp(); // the first failure reloads the page
  await reloaded;
  await openHelp(); // the second one, within a minute, is the note
  await expect(page.locator(".toast")).toHaveText("Help needs the internet the first time. Try again when you are online.");
  await expect(page.locator("[data-launcher]")).toBeVisible();
  await expect(page.locator(".es")).toHaveCount(0); // the app, not the error screen
  await expect(page.locator("dialog.sheet[open]")).toHaveCount(0);
  await page.unroute("**/assets/help-*.js");
  await openHelp();
  await expect(page.locator('dialog[data-dialog="help"][open]')).toBeVisible();
  expect(errors).toEqual([]);
});

// The installed app has no "About this tool": the pages are not saved for offline use, so the link could end on
// "not found" inside the app's window (Home's line of links is hidden there for the same reason). Playwright cannot
// emulate `display-mode`, so the one media query the app asks is answered for it.
test("the installed app's Help has no links to the tool pages", async ({ page }) => {
  await page.addInitScript(() => {
    const ask = window.matchMedia.bind(window);
    window.matchMedia = (query: string): MediaQueryList => {
      const list = ask(query);
      if (query === "(display-mode: standalone)") Object.defineProperty(list, "matches", { value: true });
      return list;
    };
  });
  await page.goto("./#help");
  const help = page.locator('dialog[data-dialog="help"][open]');
  await expect(help.locator("[data-help-tool]").first()).toBeAttached();
  await expect(help.locator("a[data-about-tool]")).toHaveCount(0);
});

// A collapsed answer shows it can be opened: the chevron Home's FAQ has (`display: flex` drops the browser's marker).
test("a question on a tool page has a chevron that turns when it opens", async ({ page }) => {
  await page.goto(`./${toolPagePath(app, "quiz-maker", "en")}`);
  const summary = page.locator(".page-faq summary").first();
  const turn = (): Promise<string> => summary.evaluate((el) => getComputedStyle(el, "::after").transform);
  expect(await summary.evaluate((el) => getComputedStyle(el, "::after").width)).toBe("8px");
  const closed = await turn();
  await summary.click();
  await expect.poll(turn).not.toBe(closed);
});

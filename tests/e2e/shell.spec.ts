import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { app } from "../../app.config.ts";
import { POLICY_TITLES } from "../../scripts/legal.ts";
import { POLICY_PAGES } from "../../scripts/seo.ts";

// App-shell e2e (APP-STANDARD §14): dialogs, theme, storage namespacing, offline, policy + error pages.
const serious = async (page: Page): Promise<string[]> => {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((one) => one.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  ); // axe mis-measures contrast while anything fades in
  return (
    await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze()
  ).violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => v.id);
};

for (const dialog of ["help", "settings", "about", "whats-new", "report"]) {
  test(`deep link #${dialog} opens one accessible dialog`, async ({ page }) => {
    await page.goto(`./#${dialog}`);
    await expect(page.locator(`dialog[data-dialog="${dialog}"][open]`)).toBeVisible();
    await expect(page.locator("dialog.sheet[open]")).toHaveCount(1);
    expect(await serious(page)).toEqual([]);
  });
}

// Help has no address of its own (#help opens a dialog on Home): the document keeps Home's one H1 and description; the
// dialog's title is an H2 (languages PLAN P-04, audit §3.3).
test("Help keeps one H1 on the page and Home's description", async ({ page }) => {
  await page.goto("./#help");
  await expect(page.locator('dialog[data-dialog="help"][open] h2').first()).toBeVisible();
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", app.description);
});

test("changing the deep link replaces the open dialog (no stacking)", async ({ page }) => {
  await page.goto("./#help");
  await page.evaluate(() => {
    window.location.hash = "#settings";
  });
  await expect(page.locator('dialog[data-dialog="settings"][open]')).toBeVisible();
  await expect(page.locator("dialog.sheet[open]")).toHaveCount(1);
});

test("menu opens and every item is reachable", async ({ page }) => {
  await page.goto("./");
  await page.click("[data-menu-open]");
  await expect(page.locator("dialog[data-menu][open]")).toBeVisible();
  await expect(page.locator("dialog[data-menu] a, dialog[data-menu] nav button")).toHaveCount(16); // incl. LinkedIn and "Check for updates"; "Join a game" is on Home, not here (DECISIONS 2026-12-27)
});

test("regression: saved dark theme is applied by theme-init.js before the app JS runs", async ({
  browser,
}) => {
  const context = await browser.newContext({ colorScheme: "light", serviceWorkers: "block" });
  const page = await context.newPage();
  await page.goto("./#settings");
  await page.click("label[for=theme-dark]");
  await page.route("**/assets/index-*.js", (r) => r.abort());
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await context.close();
});

test("storage is namespaced and Clear my data keeps other apps' data", async ({ page }) => {
  await page.goto("./#settings");
  await page.click("label[for=theme-dark]");
  // The namespace is app.id ("quizzard"), not the Pages path segment ("Quizmage"): they differ here.
  const appId = app.id;
  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(keys.every((k) => k.startsWith(`${appId}:v1:`))).toBe(true);
  await page.evaluate(() => {
    localStorage.setItem("other-app:v1:x", "1");
  });
  page.on("dialog", (d) => {
    throw new Error(`native ${d.type()} dialog used — use confirmAction()`);
  });
  // Destructive actions ask first in our own alert (design → ui-patterns §4); Cancel keeps data.
  await page.getByRole("button", { name: "Clear my data" }).click();
  const alert = page.getByRole("alertdialog");
  await expect(alert).toBeVisible();
  await expect(alert.getByRole("button", { name: "Cancel" })).toBeFocused();
  // Let the entry animation finish (axe mis-measures contrast while opacity < 1, seen in Firefox).
  await alert.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  // Only the alert is perceivable now (the page behind a modal is inert and dimmed).
  expect(
    (
      await new AxeBuilder({ page })
        .include('[role="alertdialog"]')
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze()
    ).violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => v.id),
  ).toEqual([]);
  await alert.getByRole("button", { name: "Cancel" }).click();
  await expect(alert).toHaveCount(0);
  expect(
    await page.evaluate(
      (id) => Object.keys(localStorage).filter((k) => k.startsWith(`${id}:`)).length,
      appId,
    ),
  ).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Clear my data" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        (id) => Object.keys(localStorage).filter((k) => k.startsWith(`${id}:`)).length,
        appId,
      ),
    )
    .toBe(0);
  expect(await page.evaluate(() => localStorage.getItem("other-app:v1:x"))).toBe("1");
});

test("closing Report a problem with typed text asks before discarding it", async ({ page }) => {
  await page.goto("./#report");
  await page.getByLabel("What happened / your idea").fill("The button does nothing");
  const report = page.locator('dialog[data-dialog="report"]');
  await report.getByRole("button", { name: "Close", exact: true }).click();
  const alert = page.getByRole("alertdialog");
  await expect(alert).toBeVisible();
  await alert.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByLabel("What happened / your idea")).toHaveValue("The button does nothing");
  await report.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard" }).click();
  await expect(report).toHaveCount(0);
});

test("Report with typed text survives Escape ×4 (close-watcher rule, accessibility §4)", async ({
  page,
}) => {
  await page.goto("./#report");
  const text = page.getByLabel("What happened / your idea");
  await text.fill("Typed before the Escapes");
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("Escape");
    // Odd presses open the confirm alert, even presses cancel it (keep editing).
    await expect(page.getByRole("alertdialog")).toHaveCount(i % 2 === 0 ? 1 : 0);
  }
  await expect(page.locator('dialog[data-dialog="report"][open]')).toBeVisible();
  await expect(text).toHaveValue("Typed before the Escapes");
});

test.describe("toasts and sheets", () => {
  // No service worker: its "Ready to work offline" toast would replace the one under test.
  test.use({ serviceWorkers: "block" });

  test("a toast shown while a sheet is open renders inside it, on top (accessibility §5)", async ({
    page,
    context,
    browserName,
  }) => {
    await page.addInitScript(() => {
      delete (Navigator.prototype as Partial<Navigator>).share;
    }); // the fallback sheet
    if (browserName === "chromium") {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    }
    await page.goto("./");
    await page.click("[data-menu-open]");
    await page.locator('dialog[data-menu] [data-action="share"]').click();
    const sheet = page.locator('dialog[data-dialog="share"][open]');
    await sheet.getByRole("button", { name: "Copy" }).click();
    const toast = sheet.getByRole("status").getByText("Copied ✓");
    await expect(toast).toBeVisible();
    await sheet
      .getByRole("status")
      .evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
    expect(
      await toast.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return (
          el
            .closest('[role="status"]')
            ?.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) ?? false
        );
      }),
    ).toBe(true);
    // Closing the sheet must not take the toast with it: it moves back to the page region. Closed with
    // the keyboard — a tap anywhere else dismisses the note (0.11.0).
    await page.keyboard.press("Escape");
    await expect(page.locator("body > [data-toasts]").getByText("Copied ✓")).toBeVisible();
  });
});

test("reduced motion: menu, sheet and alert fade without moving (accessibility §8)", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const moving: string[] = [];
    Object.assign(window, { moving });
    document.addEventListener(
      "transitionrun",
      (e) => {
        if (/transform|translate|scale|filter/.test(e.propertyName)) moving.push(e.propertyName);
      },
      true,
    );
    document.addEventListener(
      "animationstart",
      (e) => {
        if (e.animationName !== "toast-fade") moving.push(e.animationName);
      },
      true,
    );
  });
  await page.goto("./");
  await page.click("[data-menu-open]");
  await page.keyboard.press("Escape");
  await page.goto("./#settings");
  await page.getByRole("button", { name: "Clear my data" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  expect(await page.evaluate(() => (window as unknown as { moving: string[] }).moving)).toEqual([]);
});

test("a draft in Report a problem survives a reload", async ({ page }) => {
  await page.goto("./#report");
  await page.getByLabel("Short title").fill("Draft title");
  // The draft is saved after a debounce: wait for it to land in storage, then reload.
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(localStorage).some(
          (k) =>
            k.endsWith("draft:report") && (localStorage.getItem(k) ?? "").includes("Draft title"),
        ),
      ),
    )
    .toBe(true);
  await page.reload();
  await expect(page.getByLabel("Short title")).toHaveValue("Draft title");
});

test("a tap outside a sheet closes it (light dismiss)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("./#about");
  await expect(page.locator('dialog[data-dialog="about"][open]')).toBeVisible();
  await page.mouse.click(10, 790);
  await expect(page.locator('dialog[data-dialog="about"]')).toHaveCount(0);
});

test("offline: an address that isn't saved shows our offline page, not the browser's", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Service workers are Chromium-only in Playwright");
  await page.goto("./");
  await page.evaluate(async () => {
    await window.navigator.serviceWorker.ready;
  });
  await page.reload();
  await context.setOffline(true);
  await page.goto("./no-such-page");
  await expect(page.locator("h1")).toHaveText("You’re offline");
  await page.goto("./?lang=en&teams=3"); // any query still opens the saved app
  await expect(page.locator("[data-menu-open]")).toBeAttached();
  await context.setOffline(false);
});

test("print shows content only", async ({ page }) => {
  await page.goto("./");
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("banner")).toBeHidden();
  await expect(page.getByRole("contentinfo")).toBeHidden();
  await expect(page.locator("main h1")).toBeVisible();
});

test("works offline after the first visit", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "Service workers are Chromium-only in Playwright");
  await page.goto("./");
  await page.evaluate(async () => {
    await window.navigator.serviceWorker.ready;
  });
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("h1")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Offline — still works" })).toBeVisible();
  await context.setOffline(false);
});

test("SEO, agent and licence files are real files", async ({ request }) => {
  for (const [path, type] of [
    ["robots.txt", "text/plain"],
    ["sitemap.xml", "xml"],
    ["llms.txt", "text/plain"],
    ["llms-full.txt", "text/plain"],
    ["third-party-licenses.txt", "text/plain"],
    ["og-image.png", "image/png"],
    ["pwa-192x192.png", "image/png"],
    ["pwa-512x512.png", "image/png"],
    ["apple-touch-icon-180x180.png", "image/png"],
  ] as const) {
    const res = await request.get(`./${path}`);
    expect(res.ok(), path).toBe(true);
    expect(res.headers()["content-type"], path).toContain(type);
  }
});

// One address per language since 0.55.0 (DECISIONS 2026-12-07): the hreflang set itself is checked in languages.spec.ts.
test("static head: self canonical, no ?lang= address, describedby llms.txt, complete social tags (seo-geo §2–§3)", async ({
  request,
}) => {
  const html = await (await request.get("./")).text();
  expect(html).not.toMatch(/\?lang=/);
  expect(html.match(/<link rel="alternate" hreflang="/g) ?? []).toHaveLength(app.languages.length + 1); // each language + x-default
  expect(html).toContain(`<link rel="canonical" href="${app.url}" />`);
  expect(html).toContain(`rel="describedby" type="text/plain" href="${app.url}llms.txt"`);
  for (const tag of [
    "og:site_name",
    "og:locale",
    "og:image:alt",
    "og:image:width",
    "og:image:height",
    "og:image:type",
    "twitter:image:alt",
  ]) {
    expect(html, tag).toMatch(new RegExp(`(property|name)="${tag}" content="[^"]+"`));
  }
});

test("the helper pages share like Home: Open Graph and X card tags, Home's picture, their own address (DECISIONS 2026-12-14)", async ({
  request,
}) => {
  for (const path of ["tools/", "terms/", "privacy/", "ai-notice/", "legal-notice/", "support/"]) {
    const html = await (await request.get(`./${path}`)).text();
    expect(html, path).toContain(`<meta property="og:url" content="${app.url}${path}" />`);
    expect(html, path).toContain(`<meta property="og:image" content="${app.url}og-image.png" />`);
    for (const tag of ["og:type", "og:site_name", "og:locale", "og:title", "og:description", "og:image:alt", "og:image:width", "og:image:height", "og:image:type", "twitter:card", "twitter:image:alt"]) {
      expect(html, `${path} ${tag}`).toMatch(new RegExp(`(property|name)="${tag}" content="[^"]+"`));
    }
  }
});

test("Home says what the app is, its former name and its author, visibly, below the tiles (DECISIONS 2026-12-14)", async ({
  page,
}) => {
  await page.goto("./");
  const sentence = page.locator(".how [data-text=about]");
  await sentence.scrollIntoViewIfNeeded();
  await expect(sentence).toBeVisible();
  await expect(sentence).toHaveText(new RegExp(`^${app.name} \\(formerly ${app.formerNames[0]}\\) is a free pub quiz toolkit by ${app.author.name}:`));
  await page.locator("[data-menu-open]").click();
  await page.locator('[data-menu] [data-action="about"]').click();
  await expect(page.locator('dialog[data-dialog="about"][open]')).toContainText(`Formerly ${app.formerNames[0]}`);
});

test("FAQ is on the page on every screen size, answers collapsed (seo-geo §4)", async ({
  page,
}) => {
  await page.goto("./");
  const faq = page.locator("section", {
    has: page.getByRole("heading", { name: "FAQ", exact: true }),
  });
  const items = faq.getByRole("group");
  await expect(faq).toBeVisible();
  await expect(items).toHaveCount(app.faq.length);
  await expect(items.first()).not.toHaveAttribute("open");
  await expect(items.first().locator("p")).toBeHidden();
  await items.first().locator("summary").click();
  await expect(items.first().locator("p")).toBeVisible();
});

test("policy pages render and keep the email out of the HTML source", async ({ page, request }) => {
  for (const slug of POLICY_PAGES) {
    await page.goto(`./${slug}/`);
    await expect(page.locator(".page-body")).not.toContainText("PAGE_BODY");
    // One H1, the page's name, and a sentence that says what the page is (languages PLAN P-04, audit §3.3).
    await expect(page.locator("h1"), slug).toHaveCount(1);
    await expect(page.locator(".page-body > h1"), slug).toHaveText(POLICY_TITLES[slug]);
    const description = (await page.locator('meta[name="description"]').getAttribute("content")) ?? "";
    expect(description.length, slug).toBeLessThanOrEqual(155);
    expect(description, slug).toMatch(new RegExp(`^[^.]*${app.name}[^.]*\\.$`));
    // A template placeholder ("Last updated: {date}") once went live (scripts/legal.test.ts too).
    await expect(page.locator(".page-body")).not.toContainText(/[{}]/);
    await expect(page.locator(".page-body")).toContainText(
      /Last updated: \d{1,2} [A-Z][a-z]+ \d{4}/,
    );
  }
  const html = await (await request.get("./support/")).text();
  expect(html).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
});

// "More free tools" was a GitHub search that found none of the apps (Moni 2026-11-25): now a page of our own.
test("More free tools opens our own page that lists Quizmage and the other tools", async ({ page }) => {
  await page.goto("./");
  // The link sits in the footer or in the menu, by the width of the window: its address is what counts.
  await expect(page.locator(`a[href="${app.url}tools/"]`).first()).toBeAttached();
  await page.goto("./tools/");
  const body = page.locator(".page-body");
  await expect(body.getByRole("heading", { level: 1 })).toHaveText("More free tools");
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /^Free tools by .{20,130}\.$/);
  await expect(body.getByRole("link", { name: /Quizmage/ })).toBeVisible();
  for (const tool of app.otherTools) await expect(body.getByRole("link", { name: tool.name, exact: true })).toHaveAttribute("href", tool.url);
});

test("custom 404 page shows the requested path", async ({ page }) => {
  await page.goto("./404.html?from=/missing-page");
  await expect(page.locator("h1")).toHaveText(/vanished in a puff of smoke/);
  await expect(page.locator("[data-ep-path]")).toContainText("/");
});

test("launch splash shows once per session, then hands the wizard and the wordmark to the page", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => false });
  });
  await page.goto("./");
  await expect(page.locator(".splash")).toBeVisible();
  await expect(page.locator(".splash")).toBeHidden({ timeout: 4000 });
  // The splash hands its wizard to the header and its wordmark to the page: both are back on show when it ends.
  // The wizard lands in the header, or beside the greeting where Home has no bar (phones, the installed app).
  await expect(
    page.locator(".brand img, .launcher-wizard").filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(page.locator("[data-wordmark]").filter({ visible: true })).toHaveCount(1);
  await page.reload();
  await expect(page.locator("html")).not.toHaveAttribute("data-splash", "");
});

// Moni 2026-12-13 (a phone recording): the word flew to 20 px above the wordmark's letters and jumped down when the
// splash ended — the flight aimed at the wordmark's whole box, and on Home that box has 40 px of padding above the letters.
test("the splash's word lands on the wordmark's letters: no jump when it is handed over", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => false });
    const seen = { first: Number.NaN, word: Number.NaN, letters: Number.NaN };
    (window as unknown as { splashSeen: typeof seen }).splashSeen = seen;
    const tick = (): void => {
      const word = document.querySelector("[data-splash-word]")?.getBoundingClientRect();
      const mark = [...document.querySelectorAll<HTMLElement>("[data-wordmark]")].find((one) => one.getBoundingClientRect().width > 0);
      if (word && word.width > 0 && mark && document.documentElement.hasAttribute("data-splash")) {
        const box = mark.getBoundingClientRect();
        const style = getComputedStyle(mark);
        const top = box.top + Number.parseFloat(style.paddingTop);
        const bottom = box.bottom - Number.parseFloat(style.paddingBottom);
        if (Number.isNaN(seen.first)) seen.first = word.top;
        seen.word = word.top + word.height / 2;
        seen.letters = (top + bottom) / 2;
      }
      requestAnimationFrame(tick);
    };
    document.addEventListener("DOMContentLoaded", () => { requestAnimationFrame(tick); });
  });
  await page.goto("./");
  await expect(page.locator(".splash")).toBeHidden({ timeout: 4000 });
  const seen = await page.evaluate(() => (window as unknown as { splashSeen: { first: number; word: number; letters: number } }).splashSeen);
  // On a machine so slow that the script came after the stylesheet's own fade had begun, nothing flies.
  test.skip(Math.abs(seen.word - seen.first) < 20, "no flight: the stylesheet's fade ended the splash");
  // The last frame before the hand-over: the word's middle is the letters' middle (the easing's last fraction of a pixel aside).
  expect(Math.abs(seen.word - seen.letters)).toBeLessThan(2);
});

// Moni 2026-11-23: a note stayed long and was in the way.
test("a note goes away on a tap anywhere else, and by itself within a few seconds", async ({
  page,
  context,
  browserName,
}) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as Partial<Navigator>).share;
  });
  if (browserName === "chromium") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  }
  await page.goto("./");
  const copyFromMenu = async (): Promise<void> => {
    await page.click("[data-menu-open]");
    await page.locator('dialog[data-menu] [data-action="share"]').click();
    await page
      .locator('dialog[data-dialog="share"][open]')
      .getByRole("button", { name: "Copy" })
      .click();
    await page.keyboard.press("Escape"); // the keyboard does not count as a tap elsewhere
  };
  const note = page.locator("body > [data-toasts]").getByText("Copied ✓");
  await copyFromMenu();
  await expect(note).toBeVisible();
  await page.waitForTimeout(600); // past the short grace that ignores the end of the gesture that caused it
  await page.locator("h1, [data-home-heading]").first().click({ force: true });
  await expect(note).toHaveCount(0);
  // Left alone, it is gone well before the old five seconds.
  await copyFromMenu();
  await expect(note).toBeVisible();
  await expect(note).toHaveCount(0, { timeout: 4000 });
});

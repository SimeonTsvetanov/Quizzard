import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { TEN_SECONDS } from "./support/commons.ts";
import { watchCsp } from "./support/csp.ts";
import { putInLibrary } from "./support/quiz-db.ts";
import { PICTURES, axe, control, pubNight, root } from "./support/quiz-ux.ts";
import { closeQuizTool, isDesk, openQuizTool, pressExport, quizPage, tool } from "./support/quiz-desk.ts";

// The credits of a quiz's free files (docs/agents/media PLAN MD-14): a picture from Wikimedia Commons and a sound that is
// fetched from there and cut are listed — title, author, licence, page, the part — on the quiz's page, in the player's
// menu and in the exported file opened from disk without a network; a quiz of own files has no credits anywhere. Commons
// is answered by the test (docs/agents/STACK.md, "Media"). What is in the list: miniapps/quiz/packages/core/test/credits.
test.use({ serviceWorkers: "block" });
test.skip(({ browserName }) => browserName !== "chromium", "the copy of packets was measured in Chromium only (docs/agents/STACK.md, Media); Safari is open");

const SOUND = "File:Mila Rodino.ogg";
const FILES = "https://upload.wikimedia.org/wikipedia/commons";
const OPEN = { "access-control-allow-origin": "*" };
const BY_SA = "https://creativecommons.org/licenses/by-sa/4.0/";
const JPEG = readFileSync(PICTURES.landscape);

/** A picture that was taken from Commons, and a question that waits for a free sound. */
const freeQuiz = {
  format: "quizzard-quiz", version: 1,
  media: [{ id: "tower", type: "image", mime: "image/jpeg", name: "Tour Eiffel.jpg", bytes: JPEG.length, width: 640, height: 360, credit: "Benh · CC BY 2.5 · Wikimedia Commons", attribution: { commons: "File:Tour Eiffel.jpg", licenceUrl: "https://creativecommons.org/licenses/by/2.5/" } }],
  quiz: {
    id: "free", name: "Free files", createdAt: "2026-12-25T10:00:00.000Z", updatedAt: "2026-12-25T10:00:00.000Z", language: "en", settings: { teams: 2 },
    rounds: [{
      id: "r1", kind: "standard", name: "Sights and sounds", defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" },
      questions: [
        { id: "q1", kind: "picture", prompt: "Which tower is this?", media: { id: "tower" }, answer: { type: "open", text: "The Eiffel Tower" } },
        { id: "q2", kind: "audio", prompt: "Whose anthem is it?", wanted: { type: "audio", what: "The anthem of Bulgaria", from: 2, to: 5, free: { file: SOUND } }, answer: { type: "open", text: "Bulgaria" } },
      ],
    }],
  },
};

/** Commons with the sound: its author asked to be named in words of their own, with markup around them. */
async function fakeCommons(page: Page): Promise<void> {
  const name = "Mila_Rodino.ogg";
  await page.route("https://commons.wikimedia.org/**", (route) => route.fulfill({ headers: OPEN, json: { query: { pages: [{ pageid: 1, ns: 6, title: SOUND, videoinfo: [{
    size: 412_345, width: 0, height: 0, duration: 10.03, url: `${FILES}/a/ab/${name}`, mime: "application/ogg", mediatype: "AUDIO",
    extmetadata: { Artist: { value: "someone" }, Attribution: { value: '<a href="https://x" onclick="x()">Jane <b>Doe</b></a>' }, LicenseShortName: { value: "CC BY-SA 4.0" }, LicenseUrl: { value: BY_SA.replace("https", "http") } },
    derivatives: [{ src: `${FILES}/transcoded/a/ab/${name}/${name}.mp3`, type: "audio/mpeg", transcodekey: "mp3", width: 0, height: 0 }],
  }] }] } } }));
  await page.route("https://upload.wikimedia.org/**", (route) => route.fulfill({ headers: OPEN, contentType: "audio/mpeg", body: TEN_SECONDS }));
}

/** Puts the quiz in the library with its picture and opens it. */
async function openQuiz(page: Page, quiz: { readonly quiz: { readonly id: string } }, mediaId: string): Promise<void> {
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [quiz], [{ quizId: quiz.quiz.id, id: mediaId, mime: "image/jpeg", base64: JPEG.toString("base64") }]);
  await page.reload();
  await root(page).locator(".quiz-card-open").first().click();
  await expect(quizPage(page)).toBeVisible();
}

const unfold = (page: Page): Promise<void> => openQuizTool(page, "credits");
const openMenu = (page: Page): Promise<void> => control(page, "menu").click();
const menuDoor = (page: Page): Locator => page.locator('[data-dialog="menu"] [data-menu="credits"]');

/** Both files are listed in `place`, their links lead to the licence and to the page on Commons, a finger high. */
async function expectBoth(place: Locator): Promise<void> {
  const rows = place.locator("[data-credits] > li");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator("p")).toHaveText(["“Tour Eiffel” by Benh", "CC BY 2.5 · Wikimedia Commons"]);
  await expect(rows.nth(1).locator("p")).toHaveText(["“Mila Rodino” by Jane Doe", "CC BY-SA 4.0 · Wikimedia Commons", "cut to 0:02–0:05"]);
  const links = rows.locator("a");
  expect(await links.evaluateAll((all) => all.map((link) => link.getAttribute("href")))).toEqual([
    "https://creativecommons.org/licenses/by/2.5/", "https://commons.wikimedia.org/wiki/File:Tour_Eiffel.jpg", BY_SA, "https://commons.wikimedia.org/wiki/File:Mila_Rodino.ogg",
  ]);
  expect(await links.evaluateAll((all) => all.every((link) => link.getAttribute("rel") === "noopener noreferrer" && link.getAttribute("target") === "_blank"))).toBe(true);
  for (const link of await links.all()) expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
}

/** axe in the light and in the dark. */
async function axeBoth(page: Page, name: string, scope?: string): Promise<void> {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await axe(page, `${name}, ${colorScheme}`, scope);
  }
}

/** Exports the open quiz; returns the file's path. */
async function exportFile(page: Page, testInfo: TestInfo): Promise<string> {
  const download = page.waitForEvent("download");
  await pressExport(page);
  const path = testInfo.outputPath("exported.html");
  await (await download).saveAs(path);
  await closeQuizTool(page); // in the workspace Export has a window, which says what was saved
  return path;
}

test("a free picture and a cut free sound are credited on the quiz's page, in the player's menu and in the exported file", async ({ page, browser, contextOptions }, testInfo) => {
  await fakeCommons(page);
  await openQuiz(page, freeQuiz, "tower");
  await expect(root(page).locator("[data-wanted-line]")).toHaveCount(0); // the sound came in by itself

  await unfold(page);
  const door = page.locator("[data-credits-open]");
  await door.click();
  const sheet = root(page).getByRole("dialog", { name: "Credits" });
  await expectBoth(sheet);
  await axeBoth(page, "the credits' sheet");
  await page.keyboard.press("Escape");
  await expect(isDesk(page) ? page.locator("[data-quiz-more]") : door).toBeFocused();
  const path = await exportFile(page, testInfo);

  await tool(page).locator("[data-play-quiz]").click();
  await openMenu(page);
  await menuDoor(page).click();
  const dialog = page.getByRole("dialog", { name: "Credits" });
  await expect(page.locator('[data-dialog="menu"]')).toHaveCount(0);
  await expectBoth(dialog);
  await axeBoth(page, "the credits in the player");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  const context = await browser.newContext({ ...contextOptions, offline: true });
  const violations = await watchCsp(context);
  const file = await context.newPage();
  await file.goto(pathToFileURL(path).href);
  await openMenu(file);
  await menuDoor(file).click();
  await expectBoth(file.getByRole("dialog", { name: "Credits" }));
  await axeBoth(file, "the credits in the exported file", "#qp-root");
  expect(violations).toEqual([]);
  await context.close();
});

test("a quiz of the person's own files has no credits: not on its page, not in the menu", async ({ page }) => {
  await openQuiz(page, pubNight(), "m-land");
  await unfold(page);
  await expect(page.locator(isDesk(page) ? "[data-menu-music]" : "[data-music-row]")).toBeVisible(); // the lazy rows are here
  await expect(page.locator("[data-credits-open]")).toHaveCount(0);
  if (isDesk(page)) await page.keyboard.press("Escape");
  await tool(page).locator("[data-play-quiz]").click();
  await openMenu(page);
  await expect(page.locator('[data-dialog="menu"] [data-menu="scores"]')).toBeVisible();
  await expect(menuDoor(page)).toHaveCount(0);
});

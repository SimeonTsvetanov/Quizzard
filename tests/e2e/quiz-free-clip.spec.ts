import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { fence, field, make, status } from "./support/ai.ts";
import { putInLibrary } from "./support/quiz-db.ts";
import { chooseCards, root } from "./support/quiz-ux.ts";
import { closeQuestion, fromMenu, quizPage } from "./support/quiz-desk.ts";

// Agents, step 2 (docs/agents/media SPEC §6, PLAN MD-07): a wanted file that names a free clip gets it from Wikimedia
// Commons — fetched, cut to the part asked for, credited — and one that cannot be had waits for the person, who is told.
// Nothing in the app tries a free clip by itself before MD-09 (the queue), so it is tried on the probe page of the e2e
// build (app/test/probe/filling.html), here under the app's own list of hosts: a clip must not need one more. Wikimedia
// is answered by the test, after the shapes in docs/agents/STACK.md ("Media"). The rules themselves are unit tested
// (miniapps/quiz/packages/miniapp/test/wanted-free.test.ts).
test.use({ serviceWorkers: "block" });
test.skip(({ browserName }) => browserName !== "chromium", "the copy of packets was measured in Chromium only (docs/agents/STACK.md, Media); Safari is open");

const QUIZ_ID = "free-quiz";
const TITLE = "File:Mila Rodino.ogg";
const MP3_COPY = "https://upload.wikimedia.org/wikipedia/commons/transcoded/a/ab/Mila_Rodino.ogg/Mila_Rodino.ogg.mp3";
const SOUND = readFileSync(fileURLToPath(new URL("./fixtures/quiz-media/ten-seconds.mp3", import.meta.url)));
const OPEN = { "access-control-allow-origin": "*" };

/** A quiz of one question that waits for the anthem, free from Commons. */
const waitingQuiz = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: QUIZ_ID, name: "Anthems", createdAt: "2026-12-24T10:00:00.000Z", updatedAt: "2026-12-24T10:00:00.000Z", language: "en", settings: { teams: 2 },
    rounds: [{
      id: "r1", kind: "standard", name: "Anthems", defaults: { seconds: 30, points: { value: 1 }, questionKind: "audio", answerType: "open" },
      questions: [{ id: "q1", kind: "audio", prompt: "Whose anthem is it?", wanted: { type: "audio", what: "The anthem of Bulgaria", from: 2, to: 5, free: { wiki: "en", of: "Bulgaria", play: "anthem" } }, answer: { type: "open", text: "Bulgaria" } }],
    }],
  },
};

/** Wikimedia's own refusal: no header that lets a page read it, so the page only sees a failed fetch. */
const refuse = (route: Route): Promise<void> => route.fulfill({ status: 429, contentType: "text/plain", headers: { "retry-after": "36" }, body: "You are making too many requests to the API." });

/** Answers Wikipedia, Wikidata and the file host; Commons has the sound, or whatever `commons` answers. */
async function fakeWikimedia(page: Page, commons?: (route: Route) => Promise<void>): Promise<void> {
  const claim = (value: unknown): object[] => [{ rank: "normal", mainsnak: { snaktype: "value", datavalue: { value } } }];
  await page.route("https://en.wikipedia.org/**", (route) => route.fulfill({ headers: OPEN, json: { query: { pages: [{ pageid: 1, ns: 0, title: "Bulgaria", pageprops: { wikibase_item: "Q219" } }] } } }));
  await page.route("https://www.wikidata.org/**", (route) => {
    const id = new URL(route.request().url()).searchParams.get("ids") ?? "";
    const claims = id === "Q219" ? { P85: claim({ "entity-type": "item", id: "Q213828" }) } : { P51: claim("Mila Rodino.ogg") };
    return route.fulfill({ headers: OPEN, json: { entities: { [id]: { id, claims } } } });
  });
  await page.route("https://commons.wikimedia.org/**", commons ?? ((route) => route.fulfill({ headers: OPEN, json: { query: { pages: [{ pageid: 2, ns: 6, title: TITLE, videoinfo: [{
    size: 412_345, width: 0, height: 0, duration: 10.03, url: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Mila_Rodino.ogg", mime: "application/ogg", mediatype: "AUDIO",
    extmetadata: { Artist: { value: '<a href="https://x">Jane <b>Doe</b></a>' }, LicenseShortName: { value: "CC BY-SA 4.0" } },
    derivatives: [{ src: `${MP3_COPY}.mpd`, type: "application/dash+xml", transcodekey: "audio.mpd", width: 0, height: 0 }, { src: MP3_COPY, type: "audio/mpeg", transcodekey: "mp3", width: 0, height: 0 }],
  }] }] } } })));
  await page.route("https://upload.wikimedia.org/**", (route) => (route.request().url() === MP3_COPY ? route.fulfill({ headers: OPEN, contentType: "audio/mpeg", body: SOUND }) : route.abort()));
}

/** The probe page with the `connect-src` the app itself is built with. */
async function underAppHosts(page: Page): Promise<void> {
  const app = await (await page.request.get("./")).text();
  const hosts = /connect-src [^;]+/.exec(app)?.[0] ?? "";
  expect(hosts).toContain("https://upload.wikimedia.org");
  await page.route("**/probe/filling.html*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace("connect-src 'self'", hosts) });
  });
}

/** Puts the quiz into the library, tries its free clip on the probe page and waits for the outcome. */
async function tryFree(page: Page): Promise<Locator> {
  await chooseCards(page.context());
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [waitingQuiz]);
  await underAppHosts(page);
  await page.goto(`./probe/filling.html?quiz=${QUIZ_ID}`);
  const place = page.locator('[data-fill-slot="q1"]');
  await place.getByRole("button", { name: "Try the free clip" }).click();
  await expect(place).toHaveAttribute("data-outcome", /./, { timeout: 30_000 });
  return place;
}

/** Opens the quiz in the app. */
async function openQuiz(page: Page): Promise<void> {
  await page.goto("./#/quiz");
  await root(page).locator(".quiz-card button").first().click();
  await expect(quizPage(page)).toBeVisible();
}

test("a free clip named by an article is fetched, cut to its part, credited in the editor — and plays", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (message) => { if (/Content Security Policy/i.test(message.text())) violations.push(message.text()); });
  await fakeWikimedia(page);
  await expect(await tryFree(page)).toHaveAttribute("data-outcome", "as-asked");
  expect(violations).toEqual([]);

  await openQuiz(page);
  await expect(root(page).locator("[data-wanted-add]")).toHaveCount(0);
  await root(page).locator('[data-focus="round:r1"]').click();
  await root(page).locator('[data-focus="question:q1"]').click();
  await expect(root(page).locator("[data-media-credit]")).toHaveText("Jane Doe · CC BY-SA 4.0 · Wikimedia Commons");
  await expect(root(page).locator("[data-media-facts]")).toContainText("0:03");

  await closeQuestion(page);
  await fromMenu(root(page).locator('[data-question="q1"]'), "data-preview");
  const slide = root(page).locator("[data-preview-slide]");
  await slide.locator("[data-clip-toggle]").click();
  await expect.poll(() => slide.locator("audio").evaluate((media) => (media as HTMLMediaElement).currentTime)).toBeGreaterThan(0.2);
});

test("one that is not there waits for the person: \"Files to add\" says so, and their own file goes in", async ({ page }) => {
  await fakeWikimedia(page, (route) => route.fulfill({ headers: OPEN, json: { query: { pages: [{ ns: 6, title: TITLE, missing: true }] } } }));
  await expect(await tryFree(page)).toHaveAttribute("data-outcome", "not-found");

  await openQuiz(page);
  await root(page).locator("[data-wanted-add]").click();
  const sheet = root(page).locator("[data-wanted-sheet]");
  const row = sheet.locator("[data-wanted-row]");
  await expect(row).toContainText("No free clip was found. Add your own file.");
  const picker = page.waitForEvent("filechooser");
  await row.locator('[data-act="pick"]').click();
  await (await picker).setFiles({ name: "Mila Rodino.mp3", mimeType: "audio/mpeg", buffer: SOUND });
  await expect(row).toHaveAttribute("data-state", "filled");
  await expect(row).not.toContainText("No free clip was found");
});

test("Wikimedia refuses in a way the page cannot read: busy, not offline, and the quiz is left to be tried later", async ({ page }) => {
  await fakeWikimedia(page, refuse);
  await expect(await tryFree(page)).toHaveAttribute("data-outcome", "busy");
  await openQuiz(page);
  await root(page).locator("[data-wanted-add]").click();
  await expect(root(page).locator("[data-wanted-row]")).toHaveAttribute("data-state", "open");
  await expect(root(page).locator("[data-wanted-not-free]")).toHaveCount(0);
});

test("the pictures of \"Make a quiz with AI\" are told the same: the source is busy, not \"no connection\"", async ({ page }) => {
  await page.route("https://commons.wikimedia.org/**", refuse);
  await page.goto("./#/quiz");
  await root(page).locator("[data-ai-open-quiz]").click();
  await field(page).fill(fence({ name: "P", rounds: [{ name: "R", questions: [{ q: "?", a: "!", picture: "File:Paris.jpg" }] }] }));
  await make(page).click();
  await expect(status(page)).toHaveText("A picture source is busy. Wait a minute and press the button again.");
});

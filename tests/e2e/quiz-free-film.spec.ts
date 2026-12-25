import { expect, test, type Page } from "@playwright/test";
import { fakeFilm } from "./support/commons.ts";
import { watchCsp } from "./support/csp.ts";
import { putInLibrary } from "./support/quiz-db.ts";
import { chooseCards, root, screen, stored } from "./support/quiz-ux.ts";

// Agents, step 2 (docs/agents/media SPEC §6, PLAN MD-11): a question that names a free film gets it from Wikimedia Commons
// when its quiz is opened — the 480p WebM, cut and turned into an MP4 by the browser's own encoders, credited — and in a
// browser that has none it waits for the person's file, who is told why, with nothing downloaded. Commons is answered by
// the test (docs/agents/STACK.md, "Media"). The rules themselves: miniapps/quiz/packages/miniapp/test/wanted-film.test.ts.
test.use({ serviceWorkers: "block" });

const FILM = "File:Saturn V launch.webm";
const QUIZ_ID = "film-quiz";

/** A quiz of one question that waits for the last two seconds of the film. */
const filmQuiz = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: QUIZ_ID, name: "Rockets", createdAt: "2026-12-25T10:00:00.000Z", updatedAt: "2026-12-25T10:00:00.000Z", language: "en", settings: { teams: 2 },
    rounds: [{
      id: "r1", kind: "standard", name: "Launches", defaults: { seconds: 30, points: { value: 1 }, questionKind: "video", answerType: "open" },
      questions: [{ id: "q1", kind: "video", prompt: "Which rocket is this?", wanted: { type: "video", what: "The launch of a Saturn V", from: 1, to: 3, free: { file: FILM } }, answer: { type: "open", text: "Saturn V" } }],
    }],
  },
};

/** Puts the quiz in the library and opens it: from there on its film comes in by itself. */
async function openQuiz(page: Page): Promise<void> {
  await chooseCards(page.context());
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [filmQuiz]);
  await page.reload();
  await root(page).locator(".quiz-card-open").first().click();
  await expect(screen(page, "quiz")).toBeVisible();
}

/** What the library holds of the quiz. */
const inLibrary = async (page: Page): Promise<Awaited<ReturnType<typeof stored>>[number] | undefined> => (await stored(page)).find((file) => file.quiz.id === QUIZ_ID);

/** The first letters of the quiz's one stored file that name its format: "ftyp" in an MP4, whatever type it claims. */
const formatOf = (page: Page): Promise<string> => page.evaluate(async () => {
  const blob = await new Promise<Blob>((resolve, reject) => {
    const request = indexedDB.open("quizzard-quiz");
    request.onerror = () => { reject(new Error(String(request.error))); };
    request.onsuccess = () => {
      const all = request.result.transaction("media").objectStore("media").getAll();
      all.onsuccess = () => {
        request.result.close();
        const [record] = all.result as { blob?: Blob; bytes?: ArrayBuffer }[];
        resolve(record?.blob ?? new Blob([record?.bytes ?? ""]));
      };
    };
  });
  return blob.slice(4, 8).text();
});

test("a free film is fetched, cut to its part and turned into an MP4 that plays, and it is in the credits", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "turning a WebM into an MP4 was measured in Chromium only (docs/agents/STACK.md, Media); Safari is open");
  test.slow(); // the browser encodes a film here
  const violations = await watchCsp(context);
  const asked = await fakeFilm(page, FILM);
  await openQuiz(page);
  await expect.poll(async () => (await inLibrary(page))?.media, { timeout: 60_000 }).toMatchObject([{ type: "video", mime: "video/mp4", name: "Saturn V launch.mp4", credit: "Jane Doe · CC BY-SA 4.0 · Wikimedia Commons", source: { name: "Saturn V launch.webm", from: 1, to: 3, commons: FILM } }]);
  expect(await formatOf(page)).toBe("ftyp");
  await expect(root(page).locator("[data-wanted-line]")).toHaveCount(0);
  // One question about the file and one copy of it: the 480p WebM, not a stream and not the 90 MB original.
  expect(asked.map((address) => new URL(address).pathname.split("/").at(-1))).toEqual(["api.php", "Saturn_V_launch.webm.480p.vp9.webm"]);
  expect(violations).toEqual([]);

  await root(page).locator("[data-quiz-more] > summary").click();
  await root(page).locator("[data-credits-open]").click();
  const credits = root(page).getByRole("dialog", { name: "Credits" });
  await expect(credits.locator("[data-credits] > li p")).toHaveText(["“Saturn V launch” by Jane Doe", "CC BY-SA 4.0 · Wikimedia Commons", "cut to 0:01–0:03"]);
  await page.keyboard.press("Escape");

  await root(page).locator('[data-focus="round:r1"]').click();
  await root(page).locator('[data-question="q1"] [data-more]').click();
  await root(page).locator("[data-sheet] [data-preview]").click();
  const video = root(page).locator("[data-preview-slide] video");
  await expect(video).toHaveCount(1);
  await root(page).locator("[data-preview-slide] [data-clip-toggle]").click();
  await expect.poll(() => video.evaluate((media) => (media as HTMLVideoElement).currentTime)).toBeGreaterThan(0.2);
  expect(await video.evaluate((media) => ({ seconds: Math.round((media as HTMLVideoElement).duration), lines: (media as HTMLVideoElement).videoHeight }))).toEqual({ seconds: 2, lines: 480 });
});

test("a browser that cannot turn it into an MP4 downloads nothing: the question waits for the person's file, and the row says why", async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ["AudioEncoder", "VideoEncoder"]) Reflect.deleteProperty(globalThis, name);
  });
  const asked = await fakeFilm(page, FILM);
  await openQuiz(page);
  await expect(root(page).locator("[data-wanted-line]")).toContainText("Add the file this quiz is waiting for");
  await expect.poll(async () => (await inLibrary(page))?.quiz.rounds[0]?.questions[0]).toMatchObject({ kind: "video", wanted: { type: "video", freeState: "cannot-convert" } });
  await root(page).locator("[data-wanted-add]").click();
  const row = root(page).locator("[data-wanted-sheet] [data-wanted-row]");
  await expect(row).toContainText("The free clip cannot be used here. Add your own file.");
  await expect(row.locator('[data-act="pick"]')).toBeVisible();
  expect((await inLibrary(page))?.media).toEqual([]);
  expect(asked).toEqual([]);
});

import { type Page, expect, test } from "@playwright/test";
import { atRest, faultsOf, openStageProbe, showCase, type StageCase, stageFaults } from "./support/stage-overlap.ts";

// Nothing on the stage lies over anything else while the phones answer (Moni 2026-12-27: on his tablet the hero, its name
// and "0 of 1 answered" stood on the Golden pyramid's last question, and the pyramid on the round's title). Measured on
// what is painted (support/stage-overlap.ts), on the stage probe of the e2e build (app/test/probe/stage.html; never in
// app/dist): the real stage and views, a fixture quiz with every kind of slide, no room. One page per size draws the
// whole table. The same measure on a real game: tests/online/stage-fit.spec.ts.
test.use({ serviceWorkers: "block", reducedMotion: "reduce" });
// A table is one test: some seventy drawn stages, ten to twenty seconds without a graphics card.
test.describe.configure({ mode: "parallel", timeout: 90_000 });
// The sizes are the table's own, so a phone's project would only draw it twice.
test.skip(({ browserName, isMobile }) => browserName !== "chromium" || isMobile, "one desktop Chromium draws every size");

/** Every slide the phones can answer: the short and the fullest texts, 2–8 options, pictures, clips, both special rounds. */
const SLIDES = [
  "pyramid", "pyramid-long", "safe-1", "safe-2", "safe-5", "open", "open-long", "number-long", "true-false", "true-false-long",
  "choice-2", "choice-4", "choice-6", "choice-8", "choice-8-long", "picture", "picture-choice-4", "picture-choice-8-long",
  "tall-choice-4-long", "panorama-choice-8", "video-choice-4", "video-long", "audio-choice-8", "audio-long",
];
/** The ones with the least room to spare, for the tables beside the main one. */
const FULL_SLIDES = ["pyramid", "pyramid-long", "safe-2", "open-long", "choice-4", "choice-8", "choice-8-long", "picture-choice-8-long", "audio-choice-8"];
/** The owner's tablet both ways, bare and with Android's bars; big screens; older tablets; phones. */
const SIZES = [[1400, 900], [1400, 800], [900, 1290], [900, 1190], [1920, 1080], [1280, 720], [1024, 768], [768, 1024], [390, 844], [360, 740], [740, 360]] as const;

/** One team while the time runs, five while the game moves on by itself, thirteen when "Time is up" and answers stay open. */
const whileAnswering = (slide: string): StageCase[] => [
  { slide, teams: 1, answered: 0, timer: "running" },
  { slide, teams: 5, answered: 2, timer: "cue" },
  { slide, teams: 13, answered: 13, timer: "done", note: true },
];

for (const [width, height] of SIZES) {
  test(`the host's stage at ${String(width)} × ${String(height)}: every slide with 1, 5 and 13 teams`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openStageProbe(page);
    expect(await faultsOf(page, SLIDES.flatMap(whileAnswering))).toEqual([]);
  });
}

for (const [width, height] of [[1920, 1080], [1024, 768], [900, 1290]] as const) {
  test(`the room's window at ${String(width)} × ${String(height)}, and the host's in English and German`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openStageProbe(page, "light");
    const cases = FULL_SLIDES.flatMap((slide): StageCase[] => [
      { slide, teams: 13, view: "audience", timer: "done" },
      { slide, teams: 1, lang: "en" },
      { slide, teams: 5, lang: "de", timer: "done", note: true },
    ]);
    expect(await faultsOf(page, cases)).toEqual([]);
  });
}

for (const [width, height] of [[1400, 900], [900, 1290], [1280, 720], [390, 844]] as const) {
  test(`without phones at ${String(width)} × ${String(height)}: "Time is up" covers nothing either`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openStageProbe(page);
    expect(await faultsOf(page, SLIDES.map((slide) => ({ slide, teams: 4, offline: true, timer: "done" })))).toEqual([]);
  });
}

/** Turns or resizes the device under a question that stays on the stage. */
async function turnTo(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await atRest(page);
}

test("the device turned, and full screen, in the middle of a question: the stage fits again", async ({ page }) => {
  await openStageProbe(page);
  for (const slide of ["pyramid", "choice-8", "safe-2"]) {
    for (const teams of [1, 13]) {
      await turnTo(page, 1400, 830);
      await showCase(page, { slide, teams });
      for (const [width, height] of [[900, 1200], [1400, 830], [1400, 900], [900, 1290]] as const) {
        await turnTo(page, width, height);
        expect(await stageFaults(page), `${slide}, ${String(teams)} teams, at ${String(width)} × ${String(height)}`).toEqual([]);
      }
    }
  }
});

test("what gives way: the texts keep a readable size, and with room to spare nothing gives", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 830 });
  await openStageProbe(page);
  const gives = (): Promise<string | null> => page.locator(".qp-stage .qp-view").getAttribute("data-gives");
  await showCase(page, { slide: "pyramid", teams: 1 });
  expect(await gives()).toBeNull();
  await expect(page.locator(".qp-pyramid-figure")).toBeVisible();
  await showCase(page, { slide: "pyramid-long", teams: 13 });
  expect(await gives()).toBe("art-none foot-small foot-line rule-none");
  await expect(page.locator(".qp-answered-count")).toBeVisible();
  await expect(page.locator(".qp-answered-teams")).toBeHidden();
  // The same question without a crowd of words has everything back.
  await showCase(page, { slide: "pyramid", teams: 13 });
  expect(await gives()).toBeNull();
  await expect(page.locator(".qp-answered-team")).toHaveCount(13);
});

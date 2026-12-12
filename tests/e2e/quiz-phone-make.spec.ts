import { expect, test, type Page } from "@playwright/test";
import { dialog } from "./support/ai.ts";
import { openQuizIn, settled } from "./support/fit.ts";
import { longRound, root, screen, type SeedFile } from "./support/quiz-ux.ts";

// Making a quiz on a phone, the flows (UX audit of 0.58.4, 2026-12-11, package Q1): a cut window offers only what
// applies and names the real reason (B-03, B-04); a long round opens as a list on a phone, with readable rows and a way
// to find a question (B-06); blurred questions say they are and how to show them (A-01/B-07, Moni); a new question
// says what it started as (A-08/B-08); targets of 44 px (L-02), a sheet that shows it scrolls (L-04) and a special
// round's bar without a hole (L-05).
test.use({ serviceWorkers: "block" });

/** A mono 16-bit WAV of a soft tone: `seconds` long at 44.1 kHz (1.5 s ≈ 129 kB, well under the 15 MB of a sound). */
function wav(seconds: number): Buffer {
  const rate = 44_100;
  const samples = Math.round(rate * seconds);
  const data = Buffer.alloc(samples * 2);
  // Only the first second carries the tone: a long file is mostly silence, which is all the cutter needs to read.
  for (let n = 0; n < Math.min(samples, rate); n += 1) data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * n) / rate) * 8000), n * 2);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

/** Every element of the creator with `hidden` that is on show all the same — a component's `display` beat it (B-03). */
function shownThoughHidden(page: Page): Promise<string[]> {
  return page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-miniapp="quiz"] [hidden]')]
    .filter((element) => getComputedStyle(element).display !== "none")
    .map((element) => `${element.tagName.toLowerCase()}.${element.className}`));
}

/** A new quiz's first question, made an Audio question. */
async function newAudioQuestion(page: Page): Promise<void> {
  await page.goto("./#/quiz");
  await root(page).locator("[data-new-quiz]").click();
  await expect(screen(page, "editor")).toBeVisible();
  await root(page).locator(".quiz-chip", { hasText: "Audio" }).first().click();
  await expect(root(page).locator("[data-media-picker]")).toBeVisible();
}

test.describe("the cut window of a sound", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "the cut needs WebCodecs encoders; elsewhere the file is refused as before");

  test("a small WAV: the window says the format is the reason, not the size, and offers no picture size (B-03, B-04)", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await newAudioQuestion(page);
    const sound = wav(1.5);
    expect(sound.length).toBeGreaterThan(120_000);
    await root(page).locator("[data-media-input]").setInputFiles({ name: "applause.wav", mimeType: "audio/wav", buffer: sound });
    const cut = root(page).locator("dialog[data-cut]");
    const note = cut.locator("[data-cut-note]");
    await expect(note).toHaveAttribute("data-cut-note", "format");
    await expect(note).toHaveText("A quiz does not carry WAV files. Quizmage turns this one (129.2 kB) into M4A here: keep all of it or a part, then press “Cut and shrink”.");
    await expect(cut.locator("[data-cut-size]")).toBeHidden();
    await expect(cut.locator("[data-cut-quality]")).toBeVisible();
    expect(await shownThoughHidden(page)).toEqual([]);
    // Closed without cutting: the question says why the file is not in — its format.
    await cut.locator("[data-cut-cancel]").click();
    await expect(root(page).locator("[data-media-error]")).toHaveText("“applause.wav” is a WAV file, which a quiz does not carry. Cut it to use it: Quizmage turns it into M4A.");
  });

  test("a WAV over 15 MB: the window says it is too big for a quiz (B-04)", async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 360, height: 740 });
    await newAudioQuestion(page);
    await root(page).locator("[data-media-input]").setInputFiles({ name: "concert.wav", mimeType: "audio/wav", buffer: wav(190) });
    const note = root(page).locator("dialog[data-cut] [data-cut-note]");
    await expect(note).toHaveAttribute("data-cut-note", "too-big");
    await expect(note).toHaveText(/^This file \(16(\.\d)? MB\) is too big for a quiz, which takes up to 15 MB: keep a part of it and make it smaller\.$/);
  });
});

/** Opens the first round of a quiz. */
async function openRound(page: Page): Promise<void> {
  await root(page).locator(".quiz-round-open").first().click();
  await expect(root(page).locator("[data-question]").first()).toBeVisible();
}

/** A round of `count` questions, the second unfinished with a long text (B-06's narrow text column). */
function roundOf(count: number): SeedFile {
  const base = longRound(count);
  const [round] = base.quiz.rounds;
  if (!round) throw new Error("longRound has no round");
  const long = { id: "lq2", kind: "text", prompt: "Which river runs through more capital cities of Europe than any other river?", answer: { type: "open", text: "" } };
  return { ...base, quiz: { ...base.quiz, rounds: [{ ...round, questions: round.questions.map((question, index) => (index === 1 ? long : question)) }] } };
}

test("a phone shows a round as a list, a wide screen as cards, until the person chooses (B-06)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openQuizIn(page, "en", roundOf(5));
  await openRound(page);
  await expect(root(page).locator('[data-question-list="list"]')).toBeVisible();
  await expect(root(page).locator('[data-view-mode="list"]')).toHaveAttribute("aria-pressed", "true");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.reload();
  await expect(root(page).locator('[data-question-list="cards"]')).toBeVisible();
  // A choice wins on every screen.
  await root(page).locator('[data-view-mode="list"]').click();
  await page.setViewportSize({ width: 360, height: 740 });
  await page.reload();
  await expect(root(page).locator('[data-question-list="list"]')).toBeVisible();
});

for (const lang of ["en", "bg", "de"] as const) {
  test(`${lang} at 320 px: a row shows two lines of its question, and "Not finished" goes under the text, which keeps the row's width (B-06)`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openQuizIn(page, lang, roundOf(5));
    await openRound(page);
    await root(page).locator("[data-round-action='peek']").click();
    const row = root(page).locator("[data-question='lq2']");
    const text = row.locator(".quiz-qrow-text");
    const lines = await text.evaluate((element) => Math.round(element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight)));
    expect(lines).toBe(2);
    // The text takes all the room the row's button has after its number and mark (it once shared it with the flag).
    const [textBox, openBox] = [await text.boundingBox(), await row.locator(".quiz-qrow-open").boundingBox()];
    if (!textBox || !openBox) throw new Error("the row is not drawn");
    expect(textBox.x + textBox.width).toBeGreaterThanOrEqual(openBox.x + openBox.width - 8);
    expect(textBox.width).toBeGreaterThan(100);
    const flagBox = await row.locator("[data-unfinished]").boundingBox();
    expect(flagBox?.y ?? 0).toBeGreaterThanOrEqual(textBox.y + textBox.height - 1);
    expect(flagBox?.x ?? 0).toBeCloseTo(textBox.x, 0);
  });
}

test("a round of 12 questions has no “Find a question”: a phone shows it at a glance (B-06)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openQuizIn(page, "en", roundOf(12));
  await openRound(page);
  await expect(root(page).locator("[data-find-question]")).toHaveCount(0);
});

test("from 13 questions a round has “Find a question”: a number goes to it, words keep the matches, Enter opens the first (B-06)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openQuizIn(page, "en", roundOf(20));
  await openRound(page);
  const find = root(page).getByRole("searchbox", { name: "Find a question" });
  const shown = root(page).locator("[data-question]:visible");
  await expect(shown).toHaveCount(20);
  await find.fill("14");
  await expect(shown).toHaveCount(1);
  await expect(shown.first()).toHaveAttribute("data-question", "lq14");
  // A filtered list is not reordered: its handles wait.
  await expect(shown.first().locator("[data-drag]")).toBeHidden();
  await find.fill("capital RIVER");
  await expect(shown).toHaveCount(1);
  await find.fill("nothing like this");
  await expect(shown).toHaveCount(0);
  await expect(root(page).locator("[data-find-none]")).toHaveText("No question matches. Try its number or another word.");
  // What is typed survives a redraw of the round (here: the view switched to the cards).
  await find.fill("number 1");
  await root(page).locator('[data-view-mode="cards"]').click();
  await expect(root(page).getByRole("searchbox", { name: "Find a question" })).toHaveValue("number 1");
  await expect(shown).toHaveCount(11);
  await root(page).getByRole("searchbox", { name: "Find a question" }).fill("17");
  await root(page).getByRole("searchbox", { name: "Find a question" }).press("Enter");
  await expect(screen(page, "editor")).toBeVisible();
  await expect(root(page).locator("[data-prompt]")).toHaveValue("Question number 17?");
});

for (const mode of ["list", "cards"] as const) {
  test(`${mode}: while the questions are blurred a line says so and that the eye shows them; the eye keeps its name and state (A-01, B-07)`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openQuizIn(page, "en", roundOf(5));
    await openRound(page);
    await root(page).locator(`[data-view-mode="${mode}"]`).click();
    const note = root(page).locator("[data-hidden-note]");
    const eye = root(page).locator("[data-round-action='peek']");
    await expect(note).toBeVisible();
    await expect(note).toHaveText("Questions are hidden — tap the eye to show");
    await expect(eye).toHaveAccessibleName("Show the questions");
    await expect(eye).toHaveAttribute("aria-pressed", "false");
    await eye.click();
    await expect(eye).toHaveAttribute("aria-pressed", "true");
    await expect(note).toBeHidden();
    await eye.click();
    await expect(note).toBeVisible();
  });
}

test("the line of blurred questions in Bulgarian and German", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const [lang, words] of [["bg", "Въпросите са скрити — докоснете окото, за да ги видите"], ["de", "Die Fragen sind verborgen – tippe auf das Auge, um sie zu sehen"]] as const) {
    await openQuizIn(page, lang, roundOf(3));
    await openRound(page);
    await expect(root(page).locator("[data-hidden-note]")).toHaveText(words);
  }
});

test("a new question after a Number one says what it started as, under its kind (A-08, B-08)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("./#/quiz");
  await root(page).locator("[data-new-quiz]").click();
  await expect(screen(page, "editor")).toBeVisible();
  // A plain first question says nothing.
  await expect(root(page).locator("[data-started-like], [data-sticky-note]")).toHaveCount(0);
  await root(page).locator(".quiz-form .quiz-chip", { hasText: "Number" }).click();
  await expect(root(page).locator("[data-sticky-note]")).toHaveText("New questions in this round now start as Text · Number.");
  await root(page).locator("[data-prompt]").fill("How many moons has Mars?");
  await root(page).locator("[data-add-another]").click();
  await expect(root(page).locator("#quiz-editor-title")).toHaveText("Question 2");
  const kinds = root(page).locator("fieldset", { has: page.locator('input[name="quiz-kind"]') });
  await expect(kinds.locator("[data-started-like]")).toHaveText("Starts as Text · Number, like the last question you changed in this round.");
  // Changing the kind says the round's new start under the kind, where it was changed.
  await kinds.locator(".quiz-chip", { hasText: "Picture" }).click();
  await expect(kinds.locator("[data-sticky-note]")).toHaveText("New questions in this round now start as Picture · Number.");
  await expect(root(page).locator("[data-started-like]")).toHaveCount(0);
});

test("the AI door's topic ideas are 44 px targets (L-02)", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "the door's clipboard needs Chromium's permission");
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("./#/quiz");
  await root(page).locator("[data-ai-open-quiz]").click();
  // The window's code loads on first use (ai-door.ts openAiLazily): measured once its ideas are drawn, not before.
  await expect(dialog(page).locator("[data-ai-idea]")).toHaveCount(6);
  const heights = await dialog(page).locator("[data-ai-idea]").evaluateAll((ideas) => ideas.map((idea) => idea.getBoundingClientRect().height));
  expect(heights).toHaveLength(6);
  for (const height of heights) expect(height).toBeGreaterThanOrEqual(44);
});

// The audit's axe run found the Time stepper half under the floating bar at the top of a new question (L-02). A bar
// that floats over the form covers whatever is scrolled under it, at some position; what matters is that a control
// reached by the keyboard or a tap is brought clear of it, which the page's scroll padding does.
test("390×844, a new question: the Time stepper, reached by the keyboard, comes out from under the floating bar (L-02)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./#/quiz");
  await root(page).locator("[data-new-quiz]").click();
  await expect(screen(page, "editor")).toBeVisible();
  await settled(page);
  const bar = root(page).locator(".quiz-editor-bar");
  for (const name of ["5 seconds less", "5 seconds more"]) {
    await page.evaluate(() => { window.scrollTo({ top: 0, behavior: "instant" }); });
    const target = root(page).getByRole("button", { name });
    await target.focus();
    await settled(page);
    const [box, barBox] = [await target.boundingBox(), await bar.boundingBox()];
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(barBox?.y ?? 0);
  }
});

test("a phone on its side: “Add round” shows that its list of kinds scrolls (L-04)", async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 360 });
  await openQuizIn(page, "en", roundOf(3));
  await root(page).locator("[data-add-round]").click();
  const list = page.locator("[data-sheet] .quiz-sheet-list");
  await expect(list).toBeVisible();
  expect(await list.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  // The shade at the edge with more beyond it: covers that move with the list over shades that stay.
  const style = await list.evaluate((element) => ({ image: getComputedStyle(element).backgroundImage, attachment: getComputedStyle(element).backgroundAttachment }));
  expect(style.image).toContain("radial-gradient");
  expect(style.attachment).toBe("local, local, scroll, scroll");
});

test("a Golden pyramid's question at 360 px: with no “Add another”, Done takes the bar's room beside Preview (L-05)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openQuizIn(page, "en", roundOf(3));
  await root(page).locator("[data-add-round]").click();
  await page.locator("[data-pick-pyramid]").click();
  await expect(root(page).locator("[data-round-name]")).toHaveValue("Golden pyramid");
  await root(page).locator(".quiz-pane--round").locator(".quiz-qcard-open, .quiz-qrow-open").first().click();
  await expect(screen(page, "editor")).toBeVisible();
  const bar = root(page).locator(".quiz-editor-bar");
  await expect(bar.locator("[data-add-another]")).toHaveCount(0);
  const [barBox, doneBox] = [await bar.boundingBox(), await bar.locator("[data-done]").boundingBox()];
  // The bar's padding is 8 px: Done ends there, not halfway.
  expect((barBox?.x ?? 0) + (barBox?.width ?? 0) - ((doneBox?.x ?? 0) + (doneBox?.width ?? 0))).toBeLessThanOrEqual(9);
});

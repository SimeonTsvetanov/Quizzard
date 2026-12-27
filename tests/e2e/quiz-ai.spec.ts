import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { DRAFT_EXAMPLE } from "../../miniapps/quiz/packages/core/src/draft/example.ts";
import { dialog, fence, field, make, moreOptions, noPictures, onlyCopy, status } from "./support/ai.ts";
import { PICTURES, type SeedFile, type SeedRound, axe, openQuiz, openQuizAgain, pubNight, root, screen, stored } from "./support/quiz-ux.ts";
import { isDesk, offersAi, openAi, quizPage, tool } from "./support/quiz-desk.ts";

// The AI windows (DECISIONS 2026-11-28): the person's own assistant writes, the creator reads what is
// pasted — with the sentences and the fence an assistant puts around it — and makes a quiz, adds a round
// or questions, or shows what a check of the answers found. Pictures are fetched from Wikimedia Commons
// (answered here by Playwright: no request leaves the test).
const DRAFT = {
  name: "Friday quiz",
  language: "bg",
  rounds: [
    { name: "Загрявка", questions: [{ q: "Коя река минава през Париж?", a: "Сена" }, { q: "WC?", options: ["Water Closet", "World Cup"], correct: 1 }, { q: "Луната е планета.", a: false }] },
    { type: "safe", name: "Сейф", questions: [{ q: "1?", digit: 1 }, { q: "2?", digit: 2 }, { q: "3?", digit: 3 }, { q: "4?", digit: 4 }, { q: "5?", digit: 5 }] },
    { type: "laugh", name: "Разсмей водещия", first: 4, second: 2 },
  ],
};

/** Five tiebreak questions: what a whole quiz's instructions ask for since 0.43.0 (TIEBREAK-PLAN §3). */
const TIEBREAK = [
  { q: "Колко клавиша има пианото?", number: 88 },
  { q: "В коя година падна Берлинската стена?", number: 1989 },
  { q: "Колко кости има тялото на възрастен човек?", number: 206 },
  { q: "Колко метра е висок Еверест?", number: 8848.86, unit: "m" },
  { q: "В коя година е изпратен първият имейл?", number: 1971 },
];
/** An answer to instructions copied from the window: the draft with its tiebreak questions. */
const ASKED_DRAFT = { ...DRAFT, tiebreak: TIEBREAK };

/** A tiebreak round of one question, as the creator stores it. */
const TIEBREAK_ROUND: SeedRound = { id: "t1", kind: "tiebreak", name: "Tiebreak", defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" }, questions: [{ id: "tq1", kind: "text", prompt: "How many keys has a piano?", answer: { type: "number", value: 88 } }] };

/** "Pub night" with `extra` more played rounds and the tiebreak last. */
function withTiebreak(extra = 0): SeedFile {
  const base = pubNight();
  const more = Array.from({ length: extra }, (_unused, index): SeedRound => ({ ...TIEBREAK_ROUND, id: `x${String(index)}`, kind: "standard", name: `Extra ${String(index + 1)}`, questions: [{ id: `xq${String(index)}`, kind: "text", prompt: "?", answer: { type: "open", text: "!" } }] }));
  return { ...base, quiz: { ...base.quiz, rounds: [...base.quiz.rounds, ...more, TIEBREAK_ROUND] } };
}

/** The stored quiz files, with their media lists. */
const files = (page: Page): Promise<{ quiz: { id: string; name: string; language: string; rounds: { id: string; name: string; kind: string; rules?: string; questions: { id: string; kind: string; prompt: string; media?: { id: string }; answerMedia?: { id: string } }[] }[] }; media: { id: string; credit?: string; type: string }[] }[]> =>
  page.evaluate(() => new Promise((resolve) => {
    const request = indexedDB.open("quizzard-quiz");
    request.onsuccess = () => {
      const all = request.result.transaction("quizzes").objectStore("quizzes").getAll();
      all.onsuccess = () => { request.result.close(); resolve(all.result as never); };
    };
  }));

async function openNew(page: Page): Promise<void> {
  await page.goto("#/quiz");
  await screen(page, "library").waitFor();
  await root(page).locator("[data-ai-open-quiz]").click();
  await expect(dialog(page)).toBeVisible();
}

/** Answers Wikimedia Commons: the files of `known` exist (a picture each), every other name is missing. */
async function fakeCommons(page: Page, known: readonly string[]): Promise<{ readonly asked: string[] }> {
  const asked: string[] = [];
  const picture = readFileSync(PICTURES.landscape);
  await page.route("https://commons.wikimedia.org/w/api.php**", async (route) => {
    const titles = (new URL(route.request().url()).searchParams.get("titles") ?? "").split("|");
    asked.push(...titles);
    const pages = titles.map((title) => (known.includes(title)
      ? { title, imageinfo: [{ mime: "image/jpeg", thumburl: `https://thumb.wikimedia.org/x/${encodeURIComponent(title)}.jpg`, extmetadata: { Artist: { value: "<a href=\"https://x\">Jane <b>Doe</b></a>" }, LicenseShortName: { value: "CC BY-SA 4.0" } } }] }
      : { title, missing: true }));
    await route.fulfill({ json: { query: { pages } }, headers: { "access-control-allow-origin": "*" } });
  });
  await page.route("https://thumb.wikimedia.org/**", (route) => route.fulfill({ body: picture, contentType: "image/jpeg", headers: { "access-control-allow-origin": "*" } }));
  return { asked };
}

test.describe("AI windows", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "the clipboard is read and written here: Chromium grants it to the test");
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("the form's choices go into the prompt, the ⓘ says what a special round is, and the window passes axe", async ({ page }) => {
    await openNew(page);
    await dialog(page).locator("[data-ai-topic]").fill("Bulgarian history");
    await moreOptions(page);
    await dialog(page).locator("[data-ai-rounds]").selectOption("2");
    await dialog(page).locator("[data-ai-special-safe]").check();
    const info = dialog(page).getByRole("button", { name: "About Safe" });
    await info.click();
    await expect(info).toHaveAttribute("aria-expanded", "true");
    await expect(dialog(page).locator("#quiz-ai-about-data-ai-special-safe")).toHaveText("5 questions, each answered with one digit: the safe's code. All 5 win a bonus.");
    await onlyCopy(page);
    await expect(dialog(page).locator("[data-ai-copy]")).toHaveText("Copy the instructions");
    await dialog(page).locator("[data-ai-copy]").click();
    await expect(status(page)).toHaveText("Copied. Paste them into your assistant and send them.");
    const prompt = await page.evaluate(() => navigator.clipboard.readText());
    expect(prompt).toContain("- Topic: Bulgarian history");
    expect(prompt).toContain("- 2 standard rounds of 6 questions each");
    expect(prompt).toContain("- Special rounds: Safe");
    expect(prompt).toContain("Do not ask about them: write the quiz now.");
    await axe(page, "make a quiz with AI");
    // The choices are kept for the next window.
    await page.keyboard.press("Escape");
    await root(page).locator("[data-ai-open-quiz]").click();
    await expect(dialog(page).locator("[data-ai-topic]")).toHaveValue("Bulgarian history");
    await moreOptions(page);
    await expect(dialog(page).locator("[data-ai-special-safe]")).toBeChecked();
  });

  test("nothing chosen: no prompt is copied and the window says why", async ({ page }) => {
    await openNew(page);
    await moreOptions(page);
    await dialog(page).locator("[data-ai-rounds]").selectOption("0");
    await onlyCopy(page);
    await dialog(page).locator("[data-ai-copy]").click();
    await expect(status(page)).toHaveText("Choose at least one round.");
  });

  test("one press of Paste takes an answer with its sentences and its fence: the quiz is made at once, ready to play", async ({ page }) => {
    await openNew(page);
    await page.evaluate((text) => navigator.clipboard.writeText(text), fence(DRAFT));
    await dialog(page).locator("[data-ai-paste]").click();
    await expect(quizPage(page)).toBeVisible();
    const quiz = (await files(page)).find((one) => one.quiz.name === "Friday quiz")?.quiz;
    expect(quiz?.language).toBe("bg");
    expect(quiz?.rounds.map((round) => `${round.kind}:${String(round.questions.length)}`)).toEqual(["standard:3", "safe:5", "laugh:1"]);
    expect(quiz?.rounds[1]?.rules).toContain("още 3 бонус точки");
    expect(quiz?.rounds[2]?.rules).toContain("4 точки за първо място, 2 за второ");
    await expect(tool(page).locator("[data-play-quiz]")).toBeFocused();
  });

  test("pictures are ticked at first, and the language the instructions asked for wins over the one the answer names", async ({ page }) => {
    await openNew(page);
    await expect(dialog(page).locator("[data-ai-pictures]")).toBeChecked();
    await moreOptions(page);
    await dialog(page).locator("[data-ai-language]").selectOption("bg");
    await noPictures(page);
    await onlyCopy(page);
    await dialog(page).locator("[data-ai-copy]").click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Language of the questions: Bulgarian ("bg")');
    await field(page).fill(fence({ ...ASKED_DRAFT, name: "Asked in Bulgarian", language: "en" }));
    await make(page).click();
    await expect(quizPage(page)).toBeVisible();
    expect((await files(page)).find((one) => one.quiz.name === "Asked in Bulgarian")?.quiz.language).toBe("bg");
  });

  test("pictures: one request to Commons, a made-up name goes back to the assistant, the real ones come with their credit", async ({ page }) => {
    const commons = await fakeCommons(page, ["File:Paris.jpg"]);
    await openNew(page);
    const draft = { name: "Pictures", rounds: [{ name: "R", questions: [{ q: "Which city?", a: "Paris", picture: "File:Paris.jpg" }, { q: "Which tower?", a: "Eiffel", answerPicture: "File:Made up tower.jpg" }] }] };
    await field(page).fill(fence(draft));
    await make(page).click();
    const problems = dialog(page).locator("[data-ai-problems]");
    await expect(problems.locator("li")).toHaveText([/^Round 1, question 2: There is no file "File:Made up tower.jpg" on Wikimedia Commons\./]);
    expect(commons.asked).toEqual(["File:Paris.jpg", "File:Made up tower.jpg"]);
    expect(await files(page)).toHaveLength(0);
    draft.rounds[0]?.questions.splice(1, 1);
    // The person's own paste (keys, not the Paste button) after a refused answer takes its place and runs the job too.
    await page.evaluate((text) => navigator.clipboard.writeText(text), fence(draft));
    await field(page).focus();
    await page.keyboard.press("ControlOrMeta+V");
    await expect(quizPage(page)).toBeVisible();
    const [made] = await files(page);
    expect(made?.quiz.rounds[0]?.questions[0]).toMatchObject({ kind: "picture", media: { id: made?.media[0]?.id } });
    expect(made?.media[0]?.credit).toBe("Jane Doe · CC BY-SA 4.0 · Wikimedia Commons");
    // The question's editor shows them under the file's name.
    await root(page).locator('[data-focus^="round:"]').first().click();
    await root(page).locator('[data-focus^="question:"]').first().click();
    await expect(root(page).locator("[data-media-credit]")).toHaveText("Jane Doe · CC BY-SA 4.0 · Wikimedia Commons");
  });

  test("a Wikipedia article's title brings its main picture; a title without one goes back to the assistant", async ({ page }) => {
    const asked: string[] = [];
    await page.route("https://en.wikipedia.org/w/api.php**", async (route) => {
      const titles = (new URL(route.request().url()).searchParams.get("titles") ?? "").split("|");
      asked.push(...titles);
      const pages = titles.map((title) => (title === "Adele" ? { title, pageimage: "Adele_2016.jpg" } : { title, missing: true }));
      await route.fulfill({ json: { query: { pages } }, headers: { "access-control-allow-origin": "*" } });
    });
    await fakeCommons(page, ["File:Adele 2016.jpg"]);
    await openNew(page);
    const draft = { name: "Singers", rounds: [{ name: "R", questions: [{ q: "Who is this?", a: "Adele", picture: "Adele" }, { q: "And this?", a: "Nobody", picture: "Made Up Singer" }] }] };
    await field(page).fill(fence(draft));
    await make(page).click();
    await expect(dialog(page).locator("[data-ai-problems] li")).toHaveText([/^Round 1, question 2: Wikipedia \(en\) has no article "Made Up Singer" with a free main picture\./]);
    expect(asked).toEqual(["Adele", "Made Up Singer"]);
    draft.rounds[0]?.questions.splice(1, 1);
    await field(page).fill(fence(draft));
    await make(page).click();
    await expect(quizPage(page)).toBeVisible();
    const made = (await files(page)).find((one) => one.quiz.name === "Singers");
    expect(made?.media[0]?.credit).toBe("Jane Doe · CC BY-SA 4.0 · Wikimedia Commons");
  });

  test("flags from FlagCDN, an article's flag and logo through Wikidata, an artwork from the Art Institute — each with its credit", async ({ page }) => {
    const png = readFileSync(PICTURES.landscape);
    const open = { "access-control-allow-origin": "*" };
    await page.route("https://flagcdn.com/en/codes.json", (route) => route.fulfill({ json: { bg: "Bulgaria", jp: "Japan", "us-ca": "California" }, headers: open }));
    await page.route("https://flagcdn.com/w1280/**", (route) => route.fulfill({ body: png, contentType: "image/jpeg", headers: open }));
    await page.route("https://en.wikipedia.org/w/api.php**", (route) => {
      const titles = (new URL(route.request().url()).searchParams.get("titles") ?? "").split("|");
      const items: Record<string, string> = { Barcelona: "Q1492", NASA: "Q23548", "Soviet Union": "Q15180" };
      return route.fulfill({ json: { query: { pages: titles.map((title) => ({ title, pageprops: { wikibase_item: items[title] } })) } }, headers: open });
    });
    await page.route("https://www.wikidata.org/w/api.php**", (route) => route.fulfill({ headers: open, json: { entities: {
      Q1492: { claims: { P41: [{ rank: "deprecated", mainsnak: { datavalue: { value: "Old flag.svg" } } }, { rank: "normal", mainsnak: { datavalue: { value: "Flag of Barcelona.svg" } } }] } },
      Q23548: { claims: { P154: [{ rank: "normal", mainsnak: { datavalue: { value: "NASA logo.svg" } } }] } },
      // A former state: FlagCDN has no "su", and every flag has ended — the one that ended last is taken.
      Q15180: { claims: { P297: [{ rank: "normal", mainsnak: { datavalue: { value: "SU" } } }], P41: [
        { rank: "normal", mainsnak: { datavalue: { value: "Flag of the Soviet Union (1923).svg" } }, qualifiers: { P582: [{ datavalue: { value: { time: "+1924-04-18T00:00:00Z" } } }] } },
        { rank: "normal", mainsnak: { datavalue: { value: "Flag of the Soviet Union.svg" } }, qualifiers: { P582: [{ datavalue: { value: { time: "+1991-12-25T00:00:00Z" } } }] } },
      ] } },
    } } }));
    await page.route("https://api.artic.edu/api/v1/artworks/search**", (route) => route.fulfill({ headers: open, json: { data: [{ id: 2, title: "Study for A Sunday on La Grande Jatte", artist_title: "Georges Seurat", image_id: "study-1" }, { id: 1, title: "A Sunday on La Grande Jatte — 1884", artist_title: "Georges Seurat", image_id: "abc-123" }] } }));
    await page.route("https://www.artic.edu/iiif/2/**", (route) => (route.request().url().includes("/abc-123/") ? route.fulfill({ body: png, contentType: "image/jpeg", headers: open }) : route.abort()));
    await fakeCommons(page, ["File:Flag of Barcelona.svg", "File:NASA logo.svg", "File:Flag of the Soviet Union.svg"]);
    await openNew(page);
    const question = (q: string, picture: unknown): object => ({ q, a: "?", picture });
    const draft = { name: "Sources", rounds: [{ name: "R", questions: [question("Whose flag?", { flag: "jp" }), question("Which city?", { of: "Barcelona", show: "flag" }), question("Which agency?", { of: "NASA", show: "logo" }), question("Who painted it?", { artwork: "A Sunday on La Grande Jatte", artist: "Georges Seurat" }), question("Which state?", { of: "Soviet Union", show: "flag" }), question("Same city?", { show: "flag", of: "Barcelona" }), question("And this?", { flag: "xx" })] }] };
    await field(page).fill(fence(draft));
    await make(page).click();
    await expect(dialog(page).locator("[data-ai-problems] li")).toHaveText([/^Round 1, question 7: FlagCDN has no flag "xx"\./]);
    draft.rounds[0]?.questions.pop();
    await field(page).fill(fence(draft));
    await make(page).click();
    await expect(quizPage(page)).toBeVisible();
    const credits = (await files(page)).find((one) => one.quiz.name === "Sources")?.media.map((entry) => entry.credit);
    expect(credits).toEqual(["Flag · public domain · FlagCDN (flagpedia.net)", "Jane Doe · CC BY-SA 4.0 · Wikimedia Commons", "Jane Doe · CC BY-SA 4.0 · Wikimedia Commons", "Georges Seurat · A Sunday on La Grande Jatte — 1884 · Art Institute of Chicago · CC0", "Jane Doe · CC BY-SA 4.0 · Wikimedia Commons"]);
  });

  test("pictures asked but the answer has too few: the window says so, and the quiz can still be made as it is", async ({ page }) => {
    await openNew(page);
    await expect(dialog(page).locator("[data-ai-pictures]")).toBeChecked();
    await onlyCopy(page);
    await dialog(page).locator("[data-ai-copy]").click();
    await field(page).fill(fence({ ...ASKED_DRAFT, name: "No pictures" }));
    await make(page).click();
    const problems = dialog(page).locator("[data-ai-problems]");
    await expect(problems.locator("li")).toHaveText([/^The person asked for pictures and the quiz has 0\. At least \d+ questions need one/]);
    await problems.locator("[data-ai-as-is]").click();
    await expect(quizPage(page)).toBeVisible();
    expect((await files(page)).some((one) => one.quiz.name === "No pictures")).toBe(true);
  });

  test("no connection: the pictures cannot be fetched, the window says so and nothing is made", async ({ page }) => {
    await page.route("https://commons.wikimedia.org/**", (route) => route.abort("internetdisconnected"));
    await openNew(page);
    await field(page).fill(fence({ name: "P", rounds: [{ name: "R", questions: [{ q: "?", a: "!", picture: "File:Paris.jpg" }] }] }));
    await make(page).click();
    await expect(status(page)).toHaveText(/^The pictures could not be downloaded: no connection\./);
    expect(await files(page)).toHaveLength(0);
  });

  test("what cannot be taken is listed in the app's language and copied in one press; the corrected answer goes through", async ({ page }) => {
    await openNew(page);
    const broken = { name: "Q", rounds: [{ name: "R", questions: [{ q: "No answer?" }, { q: "Pick", options: ["only"], correct: 1 }] }, { type: "safe", name: "S", questions: [] }] };
    await field(page).fill(JSON.stringify(broken));
    await make(page).click();
    const problems = dialog(page).locator("[data-ai-problems]");
    await expect(problems.getByRole("heading")).toHaveText("3 things must be fixed first");
    await expect(problems.getByRole("heading")).toBeFocused();
    await problems.locator("[data-ai-copy-problems]").click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied.split("\n")[0]).toBe("Quizmage could not take the quiz. Fix these problems and send the whole quiz again, in one code block as before:");
    expect(copied.split("\n")).toHaveLength(4);
    // After a refused answer, Paste puts the corrected one in its place (not after it) and takes it at once.
    await page.evaluate((text) => navigator.clipboard.writeText(text), JSON.stringify({ name: "Q", rounds: [{ name: "R", questions: [{ q: "Answer?", a: "Yes" }] }] }));
    await dialog(page).locator("[data-ai-paste]").click();
    await expect(quizPage(page)).toBeVisible();
    expect((await stored(page)).map((one) => one.quiz.name)).toEqual(["Q"]);
  });

  test("an empty field, a text without an answer and a cut-off answer say what to do", async ({ page }) => {
    await openNew(page);
    await make(page).click();
    await expect(status(page)).toHaveText("Paste the assistant's answer first.");
    await expect(field(page)).toBeFocused();
    await field(page).fill("Sorry, I cannot help with that.");
    await make(page).click();
    await expect(status(page)).toHaveText(/^No answer for Quizmage was found in this text\./);
    const cut = '{ "name": "Q", "rounds": [{ "name": "R", "questions": [{ "q": "Cut off he';
    await field(page).fill(cut);
    await make(page).click();
    await expect(status(page)).toHaveText(/^The answer stops in the middle\. Write “continue”/);
    expect(await stored(page)).toHaveLength(0);
    // The field keeps the first part; the next one, pasted after it, joins on.
    await field(page).fill(`${cut}\n\nre?", "a": "yes" }] }] }`);
    await make(page).click();
    await expect(quizPage(page)).toBeVisible();
    expect((await stored(page)).map((one) => one.quiz.name)).toEqual(["Q"]);
  });

  test("selecting text in the field and letting go outside the window does not close it", async ({ page, isMobile }) => {
    test.skip(isMobile, "a mouse's drag");
    await openNew(page);
    await field(page).fill("some pasted text");
    // The paste field is in step 2, under the one-step door: on screen before the drag starts in it.
    await field(page).scrollIntoViewIfNeeded();
    const box = await field(page).boundingBox();
    if (!box) throw new Error("no field");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(5, 5);
    await page.mouse.up();
    await expect(dialog(page)).toBeVisible();
    await expect(field(page)).toHaveValue("some pasted text");
  });

  test("a round added with AI comes after the quiz's own, the prompt names what it has, and Undo takes it away", async ({ page }) => {
    await openQuiz(page, pubNight());
    await openAi(page, "round");
    await noPictures(page);
    await onlyCopy(page);
    await dialog(page).locator("[data-ai-copy]").click();
    const prompt = await page.evaluate(() => navigator.clipboard.readText());
    expect(prompt).toContain("## The quiz so far");
    expect(prompt).toContain("the new round and the tiebreak questions as one LIST");
    // Every run asks for 3 more tiebreak questions (DECISIONS 2026-12-13), as the list's last item.
    expect(prompt).toContain("Write exactly 3 new ones, in the same list as its LAST item");
    await field(page).fill(fence([{ name: "Extra", questions: [{ q: "New?", a: "yes" }] }, { type: "tiebreak", questions: TIEBREAK.slice(0, 3) }]));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    const names = async (): Promise<string[]> => ((await stored(page))[0]?.quiz.rounds ?? []).map((round) => round.name);
    await expect.poll(names).toEqual(["History", "Music", "Extra", "Tiebreak"]);
    await page.locator("[data-toasts]").getByRole("button", { name: "Undo" }).click();
    await expect.poll(names).toEqual(["History", "Music"]);
  });

  test("questions added with AI go to the end of the round, with the round's time and points", async ({ page }) => {
    await openQuiz(page, pubNight());
    await root(page).locator('[data-focus="round:r1"]').click();
    await openAi(page, "questions");
    await expect(dialog(page).locator("[data-ai-rounds]")).toHaveCount(0);
    await field(page).fill(fence({ questions: [{ q: "Added one?", a: "yes" }, { q: "Added two?", options: ["a", "b"], correct: 2 }] }));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(async () => ((await stored(page))[0]?.quiz.rounds[0]?.questions ?? []).map((question) => question.prompt).slice(-2)).toEqual(["Added one?", "Added two?"]);
  });

  test("the check lists what the assistant doubts, and opens the question", async ({ page }) => {
    await openQuiz(page, pubNight());
    await openAi(page, "check");
    await expect(dialog(page).locator("[data-ai-topic]")).toHaveCount(0);
    await onlyCopy(page);
    await dialog(page).locator("[data-ai-copy]").click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("## The quiz: Pub night");
    await field(page).fill(fence({ check: [{ round: 1, question: 1, problem: "The Seine flows through Paris; the answer is right but misspelt.", suggestion: "The Seine" }, { round: 2, question: 0, problem: "Two questions ask the same thing.", suggestion: "" }] }));
    await make(page).click();
    const found = dialog(page).locator("[data-ai-findings]");
    await expect(found.getByRole("heading")).toHaveText("2 things to look at");
    await expect(found.locator("li").nth(1)).toContainText("Round 2");
    await expect(found.locator("li").nth(1).getByRole("button")).toHaveCount(0);
    await found.getByRole("button", { name: "Open the question" }).click();
    await expect(screen(page, "editor")).toBeVisible();
  });

  test("an answer shared with the installed app goes through Make a quiz with AI at once; other text waits in the field", async ({ page }) => {
    await page.goto("#/quiz");
    await screen(page, "library").waitFor();
    // What the service worker does with the system's share (scripts/share-target.ts): the text in one cache entry.
    await page.evaluate(async (text) => { await (await caches.open("quizzard-shared")).put("shared-text", new Response(text)); }, fence(DRAFT));
    await page.goto("#/quiz?shared=1");
    await expect(quizPage(page)).toBeVisible();
    expect((await files(page)).map((one) => one.quiz.name)).toEqual(["Friday quiz"]);
    expect(await page.evaluate(async () => (await (await caches.open("quizzard-shared")).match("shared-text")) === undefined)).toBe(true);
    // A text that is no answer is shown, and the job's button says what reads it.
    await page.goto("#/quiz");
    await screen(page, "library").waitFor();
    await page.evaluate(async () => { await (await caches.open("quizzard-shared")).put("shared-text", new Response("Here is a quiz idea: rivers.")); });
    await page.goto("#/quiz?shared=1");
    await expect(field(page)).toHaveValue("Here is a quiz idea: rivers.");
    await expect(status(page)).toHaveText("Text shared from another app is below. Press “Make the quiz”.");
  });

  test("a shared answer goes to the window its instructions came from: Add a round in its quiz", async ({ page }) => {
    await openQuiz(page, pubNight());
    await openAi(page, "round");
    await noPictures(page);
    await onlyCopy(page);
    await dialog(page).locator("[data-ai-copy]").click();
    await page.keyboard.press("Escape");
    await quizPage(page).waitFor();
    // The instructions asked for 3 tiebreak questions too (DECISIONS 2026-12-13): the answer brings them as the list's last item.
    await page.evaluate(async (text) => { await (await caches.open("quizzard-shared")).put("shared-text", new Response(text)); }, fence([{ name: "Shared round", questions: [{ q: "Shared?", a: "yes" }] }, { type: "tiebreak", questions: TIEBREAK.slice(0, 3) }]));
    await page.goto("#/quiz?shared=1");
    await expect(page.locator("[data-toasts]").getByRole("button", { name: "Undo" })).toBeVisible();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(async () => ((await stored(page))[0]?.quiz.rounds ?? []).map((round) => round.name)).toEqual(["History", "Music", "Shared round", "Tiebreak"]);
  });

  test("closing the window while pictures load stops the job: nothing is made", async ({ page }) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route("https://commons.wikimedia.org/w/api.php**", async (route) => {
      await held;
      await route.fulfill({ json: { query: { pages: [{ title: "File:Paris.jpg", imageinfo: [{ mime: "image/jpeg", thumburl: "https://thumb.wikimedia.org/x/p.jpg" }] }] } }, headers: { "access-control-allow-origin": "*" } }).catch(() => undefined);
    });
    await page.route("https://thumb.wikimedia.org/**", (route) => route.fulfill({ body: readFileSync(PICTURES.landscape), contentType: "image/jpeg", headers: { "access-control-allow-origin": "*" } }));
    await openNew(page);
    await field(page).fill(fence({ name: "Stopped", rounds: [{ name: "R", questions: [{ q: "?", a: "!", picture: "File:Paris.jpg" }] }] }));
    await make(page).click();
    await expect(status(page)).toHaveText(/^Downloading pictures…/);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toBeHidden();
    release();
    await page.waitForTimeout(500);
    expect(await files(page)).toHaveLength(0);
    await expect(screen(page, "library")).toBeVisible();
  });

  test("a portrait beside a long question: on the stage the question never lies over the options or the timer, and the picture shows alone", async ({ page, isMobile }) => {
    test.skip(isMobile, "the wide stage");
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.route("https://commons.wikimedia.org/w/api.php**", (route) => route.fulfill({ json: { query: { pages: [{ title: "File:Adele.png", imageinfo: [{ mime: "image/png", thumburl: "https://thumb.wikimedia.org/a.png", extmetadata: { Artist: { value: "Marc E." }, LicenseShortName: { value: "CC BY 2.0" } } }] }] } }, headers: { "access-control-allow-origin": "*" } }));
    await page.route("https://thumb.wikimedia.org/**", (route) => route.fulfill({ body: readFileSync(PICTURES.tall), contentType: "image/png", headers: { "access-control-allow-origin": "*" } }));
    await openNew(page);
    const question = { q: "В коя година британската певица, позната с албумите „19“, „21“, „25“ и „30“, спечели първата си награда „Грами“ за най-добър нов изпълнител?", options: ["Дуа Липа", "Адел", "Сия", "Лейди Гага"], correct: 2, picture: "File:Adele.png" };
    await field(page).fill(fence({ name: "Portrait", language: "bg", rounds: [{ name: "Познай по снимката", seconds: 45, questions: [question] }] }));
    await make(page).click();
    await tool(page).locator("[data-play-quiz]").click();
    const live = page.locator('.qp-stage[data-stage="live"]');
    await live.locator('[data-view="title"]').waitFor();
    for (let step = 0; step < 6 && (await live.locator(".quiz-slide-prompt").count()) === 0; step += 1) await page.keyboard.press("Space");
    await expect(live.locator(".quiz-slide-option")).toHaveCount(4);
    await expect(live.locator(".quiz-slide-frame img")).toBeVisible();
    // Every part of the slide in a box of its own: the top line with the timer, the question, the picture, the options.
    await expect.poll(() => live.locator(".quiz-slide-canvas").evaluate((canvas) => {
      const boxes = [...canvas.children].map((part) => part.getBoundingClientRect()).filter((box) => box.width > 0 && box.height > 0);
      return boxes.flatMap((one, index) => boxes.slice(index + 1).filter((other) => Math.min(one.right, other.right) - Math.max(one.left, other.left) > 2 && Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > 2)).length;
    })).toBe(0);
    // The author and licence are kept for the editor, not drawn on the slide.
    await expect(live.getByText("CC BY 2.0")).toHaveCount(0);
    expect((await files(page))[0]?.media[0]?.credit).toBe("Marc E. · CC BY 2.0 · Wikimedia Commons");
  });

  test("an answer shared back after the instructions were copied takes their language", async ({ page }) => {
    await openNew(page);
    await moreOptions(page);
    await dialog(page).locator("[data-ai-language]").selectOption("bg");
    await noPictures(page);
    await onlyCopy(page);
    await dialog(page).locator("[data-ai-copy]").click();
    await page.keyboard.press("Escape");
    await page.evaluate(async (text) => { await (await caches.open("quizzard-shared")).put("shared-text", new Response(text)); }, fence({ ...ASKED_DRAFT, name: "Shared in Bulgarian", language: "en" }));
    await page.goto("#/quiz?shared=1");
    await expect(quizPage(page)).toBeVisible();
    expect((await files(page)).find((one) => one.quiz.name === "Shared in Bulgarian")?.quiz.language).toBe("bg");
  });

  test("the service worker takes the system's share on the device and keeps the text for the creator", async ({ page }) => {
    await page.goto("#/quiz");
    await screen(page, "library").waitFor();
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await screen(page, "library").waitFor();
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    // What Android sends when "Share" in another app picks Quizmage (manifest share_target).
    const landed = await page.evaluate(async () => {
      const form = new FormData();
      form.append("title", "Quiz");
      form.append("text", "{ \"name\": \"Shared\", \"rounds\": [] }");
      const response = await fetch(`${location.pathname}share-target`, { method: "POST", body: form });
      return response.url;
    });
    // Back on the app's own page (its path comes from app.config.basePath).
    expect(new URL(landed).pathname.replace(/index\.html$/, "")).toBe(new URL(page.url()).pathname);
    expect(await page.evaluate(async () => (await (await caches.open("quizzard-shared")).match("shared-text"))?.text())).toBe("Quiz\n\n{ \"name\": \"Shared\", \"rounds\": [] }");
  });
  test("TB5-1: the example answer to a whole quiz's instructions makes its five tiebreak questions, last and apart", async ({ page }) => {
    await openNew(page);
    await noPictures(page);
    await onlyCopy(page);
    await dialog(page).locator("[data-ai-copy]").click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("exactly 5 tiebreak questions");
    await field(page).fill(fence(DRAFT_EXAMPLE));
    await make(page).click();
    await expect(quizPage(page)).toBeVisible();
    const quiz = (await files(page)).find((one) => one.quiz.name === "Friday quiz")?.quiz;
    expect(quiz?.rounds.map((round) => `${round.kind}:${String(round.questions.length)}`)).toEqual(["standard:5", "pyramid:4", "safe:5", "laugh:1", "tiebreak:5"]);
    expect(quiz?.rounds.at(-1)?.name).toBe("Tiebreak");
    await expect(root(page).locator("[data-tiebreak-card]")).toContainText("5 questions");
    await expect(root(page).locator(".quiz-rounds .quiz-round-tile, .quiz-desk-rounds:not([data-tiebreak]) .quiz-desk-tile")).toHaveText(["1", "2", "3", "4"]);
  });

  test("TB5-2: too few tiebreak questions go back to the assistant, or the quiz is made as it is with empty ones that Play anyway lists", async ({ page }) => {
    await openNew(page);
    await noPictures(page);
    await onlyCopy(page);
    await dialog(page).locator("[data-ai-copy]").click();
    await field(page).fill(fence({ ...DRAFT, name: "Three", language: "en", tiebreak: TIEBREAK.slice(0, 3) }));
    await make(page).click();
    const problems = dialog(page).locator("[data-ai-problems]");
    await expect(problems.locator("li")).toHaveText(['The quiz needs exactly 5 tiebreak questions in "tiebreak", each with "q" and "number"; it has 3. (tiebreak)']);
    await problems.locator("[data-ai-as-is]").click();
    await expect(quizPage(page)).toBeVisible();
    const tiebreak = (await files(page)).find((one) => one.quiz.name === "Three")?.quiz.rounds.at(-1);
    expect(tiebreak?.kind).toBe("tiebreak");
    expect(tiebreak?.questions.map((question) => question.prompt !== "")).toEqual([true, true, true, false, false]);
    // The workspace marks only what was begun; a question nobody touched has no mark there, and Play lists it all the same.
    await expect(root(page).locator("[data-tiebreak-card]")).toContainText(isDesk(page) ? "5 questions" : "2 not finished");
    await tool(page).locator("[data-play-quiz]").click();
    await expect(page.locator("[data-unfinished-item]")).toHaveText([/Tiebreak · question 4/, /Tiebreak · question 5/]);
  });

  test("TB5-3: an answer pasted without the instructions needs no tiebreak questions; the quiz is made as before", async ({ page }) => {
    await openNew(page);
    await field(page).fill(fence({ ...DRAFT, name: "Old answer" }));
    await make(page).click();
    await expect(quizPage(page)).toBeVisible();
    expect((await files(page)).find((one) => one.quiz.name === "Old answer")?.quiz.rounds.map((round) => round.kind)).toEqual(["standard", "safe", "laugh"]);
    // No tiebreak was made: the phone's steps offer one in its place, the workspace in "+ Round".
    await expect(root(page).locator("[data-tiebreak-card]")).toHaveCount(0);
    if (!isDesk(page)) await expect(root(page).locator("[data-tiebreak] [data-add-tiebreak]")).toBeVisible();
  });

  test("TB5-4: a Bulgarian quiz asked from the English creator names its tiebreak in Bulgarian", async ({ page }) => {
    await openNew(page);
    await moreOptions(page);
    await dialog(page).locator("[data-ai-language]").selectOption("bg");
    await noPictures(page);
    await onlyCopy(page);
    await dialog(page).locator("[data-ai-copy]").click();
    await field(page).fill(fence({ ...DRAFT_EXAMPLE, name: "Петък", language: "en" }));
    await make(page).click();
    await expect(quizPage(page)).toBeVisible();
    const quiz = (await files(page)).find((one) => one.quiz.name === "Петък")?.quiz;
    expect(quiz?.language).toBe("bg");
    expect(quiz?.rounds.at(-1)?.name).toBe("Дузпи");
    await expect(root(page).locator("[data-tiebreak-card]")).toContainText("Дузпи");
  });

  test("TB5-5: a round added with AI goes above the tiebreak, and the room counts the played rounds only", async ({ page }) => {
    await openQuiz(page, withTiebreak());
    await openAi(page, "round");
    await noPictures(page);
    await field(page).fill(fence([{ name: "Extra", questions: [{ q: "New?", a: "yes" }] }]));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    const names = async (): Promise<string[]> => ((await stored(page))[0]?.quiz.rounds ?? []).map((round) => round.name);
    await expect.poll(names).toEqual(["History", "Music", "Extra", "Tiebreak"]);
    await page.locator("[data-toasts]").getByRole("button", { name: "Undo" }).click();
    await expect.poll(names).toEqual(["History", "Music", "Tiebreak"]);
    // 19 played rounds and the tiebreak: one more fits (the tiebreak is not one of the 20), and it goes above the tiebreak.
    await page.keyboard.press("Escape");
    await openQuizAgain(page, withTiebreak(17));
    await openAi(page, "round");
    await expect(dialog(page).locator("[data-ai-kinds]")).toBeVisible();
    await noPictures(page);
    await field(page).fill(fence([{ name: "Twentieth", questions: [{ q: "Last?", a: "yes" }] }]));
    await make(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(async () => (await names()).slice(-2)).toEqual(["Twentieth", "Tiebreak"]);
    expect(await offersAi(page, "round")).toBe(false);
  });

  test("TB5-6: a shared answer short of tiebreak questions gets the same check, and as it is tops them up to five", async ({ page }) => {
    await openNew(page);
    await noPictures(page);
    await onlyCopy(page);
    await dialog(page).locator("[data-ai-copy]").click();
    await page.keyboard.press("Escape");
    await page.evaluate(async (text) => { await (await caches.open("quizzard-shared")).put("shared-text", new Response(text)); }, fence({ ...DRAFT, name: "Shared short", tiebreak: TIEBREAK.slice(0, 1) }));
    await page.goto("#/quiz?shared=1");
    await expect(field(page)).toHaveValue(/Shared short/);
    await expect(dialog(page).locator("[data-ai-problems] li")).toHaveText([/it has 1\./]);
    await dialog(page).locator("[data-ai-as-is]").click();
    await expect(quizPage(page)).toBeVisible();
    const tiebreak = (await files(page)).find((one) => one.quiz.name === "Shared short")?.quiz.rounds.at(-1);
    expect([tiebreak?.kind, tiebreak?.name, tiebreak?.questions.length]).toEqual(["tiebreak", "Tiebreak", 5]);
  });
});

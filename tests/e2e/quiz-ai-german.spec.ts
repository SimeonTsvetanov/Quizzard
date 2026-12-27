import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { copyPrompt, dialog, fence, field, make, moreOptions, noPictures } from "./support/ai.ts";
import { watchCsp } from "./support/csp.ts";
import { PICTURES, root, screen } from "./support/quiz-ux.ts";
import { quizPage } from "./support/quiz-desk.ts";

// German as a quiz language (languages PLAN G-03): chosen in "Make a quiz with AI" while the app shows English, it goes
// into the instructions; a German answer makes a German quiz (German round rules, "Stechen"), and a German Wikipedia
// article's picture is fetched from de.wikipedia.org — allowed by the CSP's connect-src (answered here by Playwright).

/** A German answer as an assistant writes it: the language named in its own words, a picture by its German article. */
const DRAFT = {
  name: "Kneipenquiz",
  language: "Deutsch",
  rounds: [
    { name: "Allgemeinwissen", questions: [
      { q: "Welcher Dom ist das?", a: "Kölner Dom", picture: "https://de.wikipedia.org/wiki/K%C3%B6lner_Dom" },
      { q: "Wie viele Bundesländer hat Deutschland?", options: ["14", "16"], correct: 2 },
      { q: "Die Zugspitze ist Deutschlands höchster Berg.", a: true },
    ] },
    { type: "safe", name: "Der Tresor", questions: [{ q: "1?", digit: 1 }, { q: "2?", digit: 2 }, { q: "3?", digit: 3 }, { q: "4?", digit: 4 }, { q: "5?", digit: 5 }] },
  ],
  tiebreak: [
    { q: "Wie viele Tasten hat ein Klavier?", number: 88 },
    { q: "In welchem Jahr fiel die Berliner Mauer?", number: 1989 },
    { q: "Wie viele Knochen hat ein Erwachsener?", number: 206 },
    { q: "Wie hoch ist der Mount Everest in Metern?", number: 8848.86, unit: "m" },
    { q: "Wie lang ist der Rhein in Kilometern?", number: 1233 },
  ],
};

/** The stored quiz files: the quiz's language, its rounds with their rules, the media's credits. */
const files = (page: Page): Promise<{ quiz: { name: string; language: string; rounds: { kind: string; name: string; rules?: string }[] }; media: { credit?: string }[] }[]> =>
  page.evaluate(() => new Promise((resolve) => {
    const request = indexedDB.open("quizzard-quiz");
    request.onsuccess = () => {
      const all = request.result.transaction("quizzes").objectStore("quizzes").getAll();
      all.onsuccess = () => { request.result.close(); resolve(all.result as never); };
    };
  }));

/** Answers German Wikipedia (the article's main picture) and Wikimedia Commons (the file); records what was asked. */
async function fakeGermanWikipedia(page: Page): Promise<string[]> {
  const asked: string[] = [];
  const open = { "access-control-allow-origin": "*" };
  await page.route("https://de.wikipedia.org/w/api.php**", async (route) => {
    const titles = (new URL(route.request().url()).searchParams.get("titles") ?? "").split("|");
    asked.push(...titles);
    await route.fulfill({ json: { query: { pages: titles.map((title) => ({ title, pageimage: "Koelner_Dom.jpg" })) } }, headers: open });
  });
  await page.route("https://commons.wikimedia.org/w/api.php**", async (route) => {
    const titles = (new URL(route.request().url()).searchParams.get("titles") ?? "").split("|");
    const pages = titles.map((title) => ({ title, imageinfo: [{ mime: "image/jpeg", thumburl: "https://thumb.wikimedia.org/x/dom.jpg", extmetadata: { Artist: { value: "Jane Doe" }, LicenseShortName: { value: "CC BY-SA 4.0" } } }] }));
    await route.fulfill({ json: { query: { pages } }, headers: open });
  });
  const picture = readFileSync(PICTURES.landscape);
  await page.route("https://thumb.wikimedia.org/**", (route) => route.fulfill({ body: picture, contentType: "image/jpeg", headers: open }));
  return asked;
}

test.describe("German quizzes made with AI", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "the clipboard is read and written here: Chromium grants it to the test");
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("German is chosen in the form, asked for in the instructions, and a German answer with a German picture makes a German quiz", async ({ page }) => {
    const violations = await watchCsp(page);
    const asked = await fakeGermanWikipedia(page);
    await page.goto("#/quiz");
    await screen(page, "library").waitFor();
    await root(page).locator("[data-ai-open-quiz]").click();
    await moreOptions(page);
    const language = dialog(page).locator("[data-ai-language]");
    await expect(language.locator("option")).toHaveText(["Български", "English", "Deutsch"]);
    await language.selectOption("de");
    await noPictures(page);
    const prompt = await copyPrompt(page);
    expect(prompt).toContain('- Language of the questions: German ("de")');
    expect(prompt).toContain("Talk to the person in English.");
    expect(prompt).toContain('(or „продължи“, „weiter“)');
    await field(page).fill(fence(DRAFT));
    await make(page).click();
    await expect(quizPage(page)).toBeVisible();
    const made = (await files(page)).find((one) => one.quiz.name === "Kneipenquiz");
    expect(made?.quiz.language).toBe("de");
    expect(made?.quiz.rounds.map((round) => `${round.kind}:${round.name}`)).toEqual(["standard:Allgemeinwissen", "safe:Der Tresor", "tiebreak:Stechen"]);
    expect(made?.quiz.rounds[1]?.rules).toContain("die fünf Ziffern sind der Code des Tresors");
    expect(made?.media.map((entry) => entry.credit)).toEqual(["Jane Doe · CC BY-SA 4.0 · Wikimedia Commons"]);
    expect(asked).toEqual(["Kölner Dom"]);
    expect(violations).toEqual([]);
  });
});

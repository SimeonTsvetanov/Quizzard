import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { PICTURES, pubNight, root } from "./support/quiz-ux.ts";

// Door A of "Connect an assistant" against the browser's real WebMCP API (docs/agents/PLAN.md AG-04; the other
// tests of the door, with a stand-in for the browser, are in quiz-agent.spec.ts). Playwright's Chromium (158) has
// `document.modelContext` behind a feature that is off by default; `--enable-features=WebMCP` turns it on, with
// `getTools()` and `executeTool()` — what DevTools → Application → WebMCP → "Run tool" uses. A launch option is
// per file, so this test has a file of its own; one browser is enough.
test.use({ launchOptions: { args: ["--enable-features=WebMCP"] } });
test.skip(({ browserName, isMobile }) => browserName !== "chromium" || isMobile, "the real API is tried in the chromium project only");

const entry = (page: Page): Locator => root(page).locator("[data-agent-open]");
const sheet = (page: Page): Locator => root(page).locator("dialog[data-agent-sheet]");
const banner = (page: Page): Locator => root(page).locator("[data-agent-banner]");

/** Opens the creator with the beta switch on and "Pub night" in the library. */
async function openWithAgent(page: Page): Promise<void> {
  await page.goto("./#/quiz?agent=on");
  await expect(root(page).locator("#quiz-library-title")).toBeVisible();
  await putInLibrary(page, [pubNight()], [{ quizId: "ux-quiz", id: "m-land", mime: "image/jpeg", base64: readFileSync(PICTURES.landscape).toString("base64") }]);
  await page.reload();
  await expect(root(page).locator(".quiz-card")).toHaveCount(1);
  await expect(entry(page)).toBeVisible();
}

/** A registered tool as `getTools()` lists it. */
interface Listed { readonly name: string; readonly title: string; readonly description: string; readonly inputSchema: unknown; readonly annotations: unknown }
/** The part of the browser's API the test calls. */
interface RealApi { getTools(): Promise<Listed[]>; executeTool(tool: Listed, input: object): Promise<unknown> }

const listed = (page: Page): Promise<{ name: string; title: string; annotations: unknown; fields: string[] }[]> => page.evaluate(async () => {
  const tools = await (document as unknown as { modelContext: RealApi }).modelContext.getTools();
  // because the browser's tool is an object with getters: copied out field by field
  return tools.map((tool) => ({ name: tool.name, title: tool.title, annotations: JSON.parse(JSON.stringify(tool.annotations)) as unknown, fields: Object.keys((tool.inputSchema as { properties?: object }).properties ?? {}) }));
});
const execute = (page: Page, name: string, input: object): Promise<unknown> => page.evaluate(async ([tool, value]) => {
  const api = (document as unknown as { modelContext: RealApi }).modelContext;
  const found = (await api.getTools()).find((one) => one.name === tool);
  if (!found) throw new Error(`the browser has no tool ${tool}`);
  return api.executeTool(found, value);
}, [name, input] as const);

test("takes all fourteen tools with their annotations, runs create_quiz, and gives them back on Stop", async ({ page }) => {
  await openWithAgent(page);
  expect(await page.evaluate(() => typeof (document as unknown as { modelContext?: { registerTool?: unknown } }).modelContext?.registerTool), "this Chromium has no document.modelContext with --enable-features=WebMCP: find the feature's new name (docs/agents/STACK.md, WebMCP → Testing)").toBe("function");
  expect(await listed(page)).toEqual([]);
  await entry(page).click();
  await sheet(page).locator("[data-agent-browser-toggle]").click();
  await expect(sheet(page).locator("[data-agent-browser]")).toHaveAttribute("data-agent-browser", "on");

  const tools = await listed(page);
  expect(tools).toHaveLength(14);
  expect(tools.map((tool) => tool.name)).toEqual(expect.arrayContaining(["get_guide", "list_quizzes", "create_quiz", "update_question", "remove_item", "open_in_app"]));
  expect(tools.find((tool) => tool.name === "remove_item")).toMatchObject({ title: "Remove a question, a round or a quiz", annotations: { readOnlyHint: false, consequentialHint: true, untrustedContentHint: false }, fields: ["quizId", "what", "id"] });
  expect(tools.find((tool) => tool.name === "get_round")).toMatchObject({ annotations: { readOnlyHint: true, consequentialHint: false, untrustedContentHint: true } });
  await page.keyboard.press("Escape");

  const answer = await execute(page, "create_quiz", { quiz: { name: "Capitals", rounds: [{ name: "Europe", questions: [{ q: "The capital of France?", a: "Paris" }] }] } });
  expect(answer).toMatch(/^The quiz was made.*\n\{.*"quizId"/s);
  await expect(root(page).locator(".quiz-card").filter({ hasText: "Capitals" })).toBeVisible();
  expect(await execute(page, "update_quiz", { quizId: "no such quiz", name: "X" })).toMatch(/no such quiz/);
  expect(await execute(page, "list_quizzes", {})).toMatch(/Capitals/);

  await entry(page).click();
  await sheet(page).locator("[data-agent-browser-toggle]").click();
  await expect(sheet(page).locator("[data-agent-browser]")).toHaveAttribute("data-agent-browser", "off");
  expect(await listed(page)).toEqual([]);
  await expect(banner(page)).toBeHidden();
});

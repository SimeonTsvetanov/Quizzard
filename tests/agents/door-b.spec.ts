import { expect, test, type Locator, type Page } from "@playwright/test";
import { watchCsp } from "../e2e/support/csp.ts";
import { putInLibrary } from "../e2e/support/quiz-db.ts";
import { pubNight, root, stored, undoToast } from "../e2e/support/quiz-ux.ts";
import { type Assistant, signIn } from "./support/assistant.ts";

// Door B end to end (docs/agents/PLAN.md AG-07): the real app in the browser, the real relay in wrangler's local
// workerd, and a test assistant that signs in the way Claude or ChatGPT does — the official MCP client SDK with its own
// OAuth flow (support/assistant.ts). The person presses "Connect", reads the code off the row and types it at the
// relay's sign-in page; from then on the assistant's calls change the open app while the person watches.

const entry = (page: Page): Locator => root(page).locator("[data-agent-open]");
const sheet = (page: Page): Locator => root(page).locator("dialog[data-agent-sheet]");
const banner = (page: Page): Locator => root(page).locator("[data-agent-banner]");
const row = (page: Page): Locator => sheet(page).locator('[data-agent-door="remote"]');
const body = (page: Page): Locator => row(page).locator("[data-agent-remote]");
const logLines = (page: Page): Locator => sheet(page).locator("[data-agent-log] > li");
const confirmSheet = (page: Page): Locator => page.locator("dialog.alert[open]");
const REMOTE_KEY = "quizzard-quiz:v1:agent.remote";

/** Opens the creator with the switch on and "Pub night" in the library. */
async function openWithAgent(page: Page): Promise<void> {
  await page.goto("./#/quiz?agent=on");
  await expect(root(page).locator("#quiz-library-title")).toBeVisible();
  await putInLibrary(page, [pubNight()]);
  await page.reload();
  await expect(root(page).locator(".quiz-card")).toHaveCount(1);
  await expect(entry(page)).toBeVisible();
}

/** Presses "Connect" in the sheet and reads the code off the row. */
async function connect(page: Page): Promise<string> {
  await entry(page).click();
  await expect(body(page)).toHaveAttribute("data-agent-remote", "off");
  await row(page).getByRole("button", { name: "Connect", exact: true }).click();
  await expect(body(page)).toHaveAttribute("data-agent-remote", "on");
  const code = row(page).locator("[data-agent-code]");
  await expect(code).toHaveText(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  return (await code.textContent()) ?? "";
}

/** What the device remembers of the door. */
const remembered = (page: Page): Promise<{ key: string | null; isOn: boolean; host: string | null; forget: string[] } | null> =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null") as { key: string | null; isOn: boolean; host: string | null; forget: string[] } | null, REMOTE_KEY);

let assistant: Assistant | null = null;
test.afterEach(async () => {
  await assistant?.close().catch(() => undefined);
  assistant = null;
});

test("Connect shows the code and the three steps; an assistant signs in with it, lists, makes, changes and — after the person's Yes — removes; Disconnect ends its sign-in", async ({ page }) => {
  // The page's own policy lets the door through: its socket and its two requests (connect-src, app.config.ts).
  const violations = await watchCsp(page);
  await openWithAgent(page);
  const code = await connect(page);

  await test.step("the row: the connector's address, the code large, how long it is good for; the banner says an assistant can work", async () => {
    await expect(row(page).locator("[data-agent-steps] > li")).toHaveCount(3);
    await expect(row(page).locator("[data-agent-address]")).toHaveText("http://localhost:8789/mcp");
    await expect(row(page).locator("[data-agent-code-time]")).toHaveText(/^Good for (10|9) more minutes$/);
    await expect(sheet(page).locator("[data-agent-state]")).toHaveText("An assistant is connected.");
    // The device's key is kept, never shown.
    const kept = await remembered(page);
    expect(kept?.key).toMatch(/^[A-Za-z0-9_-]{22}$/);
    await expect(sheet(page)).not.toContainText(kept?.key ?? "none");
  });

  await test.step("the assistant signs in with the code: the row says so, names where it came from and hides the code", async () => {
    assistant = await signIn(code);
    await expect(row(page).locator("[data-agent-linked]")).toHaveText("An assistant is signed in (localhost:53682). Ask it to make or change a quiz.");
    await expect(row(page).locator("[data-agent-code]")).toHaveCount(0);
    expect((await remembered(page))?.host).toBe("localhost:53682");
  });
  if (assistant === null) throw new Error("no assistant");
  const claude: Assistant = assistant;

  await test.step("tools/list: the app's fourteen tools and the relay's own", async () => {
    const tools = await claude.tools();
    expect(tools).toHaveLength(15);
    expect(tools).toEqual(expect.arrayContaining(["quizmage_status", "list_quizzes", "create_quiz", "update_question", "remove_item"]));
  });

  await page.keyboard.press("Escape");
  await expect(banner(page)).toContainText("An assistant is connected");

  let quizId = "";
  await test.step("list_quizzes and create_quiz: the new quiz is on the screen and in the library at once", async () => {
    const list = await claude.call("list_quizzes");
    expect(list.isError, list.text).toBe(false);
    expect(list.text).toContain("Pub night");
    const made = await claude.call("create_quiz", { quiz: { name: "Capitals", rounds: [{ name: "Europe", questions: [{ q: "The capital of France?", a: "Paris" }, { q: "The capital of Italy?", a: "Rome" }] }] } });
    expect(made.isError, made.text).toBe(false);
    quizId = String(made.data?.["quizId"]);
    await expect(root(page).locator(".quiz-card")).toHaveCount(2);
    await expect(root(page).locator(".quiz-card").filter({ hasText: "Capitals" })).toBeVisible();
    expect((await stored(page)).map((file) => file.quiz.name).sort()).toEqual(["Capitals", "Pub night"]);
    expect(quizId).not.toBe("undefined");
  });

  await test.step("update_question: the stored question changes", async () => {
    const changed = await claude.call("update_question", { quizId: "ux-quiz", questionId: "q2", q: "Who designed the first pyramid?" });
    expect(changed.isError, changed.text).toBe(false);
    await expect.poll(async () => (await stored(page)).find((file) => file.quiz.id === "ux-quiz")?.quiz.rounds[0]?.questions[1]?.prompt).toBe("Who designed the first pyramid?");
  });

  await test.step("remove_item for a round: the app asks the person; Yes deletes it and offers Undo", async () => {
    const removing = claude.call("remove_item", { quizId: "ux-quiz", what: "round", id: "r2" });
    await expect(confirmSheet(page)).toContainText("The assistant wants to delete the round “Music”");
    await confirmSheet(page).locator("button[value=ok]").click();
    const removed = await removing;
    expect(removed.isError, removed.text).toBe(false);
    await expect(undoToast(page)).toBeVisible();
    await expect.poll(async () => (await stored(page)).find((file) => file.quiz.id === "ux-quiz")?.quiz.rounds.map((round) => round.id)).toEqual(["r1"]);
  });

  await test.step("the list of what the assistant did shows the calls, the newest first", async () => {
    await entry(page).click();
    await expect(logLines(page)).toHaveCount(4);
    await expect(logLines(page).nth(0)).toContainText("Removed something");
    await expect(logLines(page).nth(1)).toContainText("Changed a question");
    await expect(logLines(page).nth(2)).toContainText("Made a quiz");
    await expect(logLines(page).nth(3)).toContainText("Listed your quizzes");
    await expect(row(page).locator("[data-agent-linked]")).toContainText("An assistant is signed in");
  });

  await test.step("Disconnect in the app: the socket closes, the key is discarded and the assistant's next call is refused (401)", async () => {
    expect(await claude.status()).toBe(200);
    await sheet(page).locator("[data-agent-disconnect]").click();
    await expect(sheet(page).locator("[data-agent-state]")).toHaveText("No assistant is connected.");
    await expect(body(page)).toHaveAttribute("data-agent-remote", "off");
    await expect(banner(page)).toBeHidden();
    await expect.poll(() => claude.status()).toBe(401);
    // Nothing of the door is left on the device once the relay knows.
    await expect.poll(() => remembered(page)).toBeNull();
  });
  expect(violations).toEqual([]);
});

test("a reload with the door remembered: calls work again without a new code; with the tab closed the assistant hears that Quizmage is not open", async ({ page, context }) => {
  await openWithAgent(page);
  assistant = await signIn(await connect(page));
  const claude = assistant;
  await expect(row(page).locator("[data-agent-linked]")).toBeVisible();
  const before = await remembered(page);

  await test.step("a reload: the link opens again without a tap, the row says who is signed in, the same key, no code", async () => {
    await page.reload();
    await expect(banner(page)).toContainText("An assistant is connected");
    await entry(page).click();
    await expect(body(page)).toHaveAttribute("data-agent-remote", "on");
    await expect(row(page).locator("[data-agent-linked]")).toContainText("localhost:53682");
    await expect(row(page).locator("[data-agent-steps]")).toHaveCount(0);
    expect(await remembered(page)).toEqual(before);
    const made = await claude.call("create_quiz", { quiz: { name: "After the reload", rounds: [{ name: "One", questions: [{ q: "2 + 2?", a: "4" }] }] } });
    expect(made.isError, made.text).toBe(false);
    await page.keyboard.press("Escape");
    await expect(root(page).locator(".quiz-card").filter({ hasText: "After the reload" })).toBeVisible();
  });

  await test.step("the tab closed: one tool is left, and a call says to open Quizmage", async () => {
    await page.close();
    await expect.poll(() => claude.tools()).toEqual(["quizmage_status"]);
    const answer = await claude.call("list_quizzes");
    expect(answer.isError).toBe(true);
    expect(answer.text).toContain("Quizmage is not open on the connected device");
    expect(await claude.status()).toBe(200);
  });

  await test.step("the app opened again, in a new tab: the same sign-in works at once", async () => {
    const again = await context.newPage();
    await again.goto("./#/quiz");
    await expect(banner(again)).toContainText("An assistant is connected");
    await expect.poll(async () => (await claude.tools()).length).toBe(15);
    const list = await claude.call("list_quizzes");
    expect(list.isError, list.text).toBe(false);
    expect(list.text).toContain("After the reload");
  });
});

test("two tabs: the newer one takes the link, the older one says it is connected in another tab and stops", async ({ page, context }) => {
  await openWithAgent(page);
  await connect(page);
  const second = await context.newPage();
  await second.goto("./#/quiz");
  await expect(banner(second)).toContainText("An assistant is connected");

  await expect(body(page)).toHaveAttribute("data-agent-remote", "replaced");
  await expect(row(page).getByRole("alert")).toHaveText("Connected in another tab or window. This one has stopped.");
  await expect(sheet(page).locator("[data-agent-state]")).toHaveText("No assistant is connected.");
  // It stays stopped: no tug of war between the tabs.
  await page.waitForTimeout(3_000);
  await expect(body(page)).toHaveAttribute("data-agent-remote", "replaced");
  await expect(banner(second)).toBeVisible();
  // "Connect here" takes it back, and then the other tab is the one that stopped.
  await row(page).getByRole("button", { name: "Connect here" }).click();
  await expect(body(page)).toHaveAttribute("data-agent-remote", "on");
  await expect(banner(second)).toBeHidden();
});

test("the beta switch going off ends the sign-in at the relay and leaves nothing of the door on the device", async ({ page }) => {
  await openWithAgent(page);
  assistant = await signIn(await connect(page));
  const claude = assistant;
  expect(await claude.status()).toBe(200);
  const sockets: string[] = [];
  await page.goto("about:blank");
  page.on("websocket", (socket) => { sockets.push(socket.url()); });
  await page.goto("./#/quiz?agent=off");
  await expect(root(page).locator(".quiz-card")).toHaveCount(1);
  await expect(entry(page)).toHaveCount(0);
  await expect.poll(() => claude.status()).toBe(401);
  await expect.poll(() => remembered(page)).toBeNull();
  expect(sockets).toEqual([]);
});

test("offline: the row says it waits for the internet, and the link comes back by itself", async ({ page, context }) => {
  await openWithAgent(page);
  await connect(page);
  await context.setOffline(true);
  await page.evaluate(() => { window.dispatchEvent(new Event("offline")); });
  await expect(body(page)).toHaveAttribute("data-agent-remote", "offline", { timeout: 15_000 });
  await expect(row(page).locator("[data-agent-remote-line]")).toHaveText("No internet. It reconnects by itself when the internet is back.");
  await context.setOffline(false);
  await expect(body(page)).toHaveAttribute("data-agent-remote", "on", { timeout: 15_000 });
});

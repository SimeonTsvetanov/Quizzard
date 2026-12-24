import { expect, test, type Locator, type Page } from "@playwright/test";
import { watchCsp } from "../e2e/support/csp.ts";
import { putInLibrary } from "../e2e/support/quiz-db.ts";
import { pubNight, root, stored, undoToast } from "../e2e/support/quiz-ux.ts";
import { type Assistant, signIn } from "./support/assistant.ts";

// Door B end to end (docs/agents/PLAN.md AG-07): the real app in the browser, the real relay in wrangler's local
// workerd, and a test assistant that signs in the way Claude or ChatGPT does — the official MCP client SDK with its own
// OAuth flow (support/assistant.ts). The person presses "Connect", reads the code off the row and types it at the
// relay's sign-in page — and that alone lets nobody in: the app asks "Let this assistant in?", and only after the
// person's "Let it in" do the assistant's calls change the open app while the person watches. The assistant's tool list
// is the same all along (a client asks once and keeps it): what the person's yes opens is the calls.

const entry = (page: Page): Locator => root(page).locator("[data-agent-open]");
const sheet = (page: Page): Locator => root(page).locator("dialog[data-agent-sheet]");
const banner = (page: Page): Locator => root(page).locator("[data-agent-banner]");
const row = (page: Page): Locator => sheet(page).locator('[data-agent-door="remote"]');
const body = (page: Page): Locator => row(page).locator("[data-agent-remote]");
const logLines = (page: Page): Locator => sheet(page).locator("[data-agent-log] > li");
const confirmSheet = (page: Page): Locator => page.locator("dialog.alert[open]");
const question = (page: Page): Locator => page.locator("dialog[data-agent-ask-dialog][open]");
const waiting = (page: Page): Locator => row(page).locator("[data-agent-pending]");
const listed = (page: Page): Locator => row(page).locator("[data-agent-link]");
/** Where the test assistant's sign-in goes back to (support/assistant.ts). */
const HOST = "localhost:53682";
const NAME_LINE = "It calls itself “Quizmage e2e assistant” — the name is not checked.";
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

/** The person's yes in the app's question: the assistant that just typed the code may work from now on. */
async function letIn(page: Page): Promise<void> {
  await expect(question(page)).toBeVisible();
  await question(page).getByRole("button", { name: "Let it in" }).click();
  await expect(question(page)).toHaveCount(0);
  await expect(listed(page).last()).toContainText(HOST);
}

/** What the device remembers of the door. */
const remembered = (page: Page): Promise<{ key: string | null; isOn: boolean; host: string | null; forget: string[] } | null> =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null") as { key: string | null; isOn: boolean; host: string | null; forget: string[] } | null, REMOTE_KEY);

let assistant: Assistant | null = null;
test.afterEach(async () => {
  await assistant?.close().catch(() => undefined);
  assistant = null;
});

test("Connect shows the code and the three steps; an assistant signs in with it, sees the tools and can call none until the person lets it in; then it lists, makes, changes and — after the person's Yes — removes; Disconnect ends its sign-in", async ({ page }) => {
  // The page's own policy lets the door through: its socket and its two requests (connect-src, app.config.ts).
  const violations = await watchCsp(page);
  await openWithAgent(page);
  const code = await connect(page);

  await test.step("the row: the connector's address, the code large, how long it is good for; nobody is let in yet, so the banner and the sheet say they wait for an assistant, not that one is connected", async () => {
    await expect(row(page).locator("[data-agent-steps] > li")).toHaveCount(3);
    await expect(row(page).locator("[data-agent-address]")).toHaveText("http://localhost:8789/mcp");
    await expect(row(page).locator("[data-agent-code-time]")).toHaveText(/^Good for (10|9) more minutes$/);
    await expect(sheet(page).locator("[data-agent-state]")).toHaveText("Waiting for an assistant.");
    await expect(banner(page).locator("strong")).toHaveText("Waiting for an assistant");
    await expect(root(page)).not.toContainText("An assistant is connected");
    // The device's key is kept, never shown.
    const kept = await remembered(page);
    expect(kept?.key).toMatch(/^[A-Za-z0-9_-]{22}$/);
    await expect(sheet(page)).not.toContainText(kept?.key ?? "none");
  });

  await test.step("the assistant signs in with the code: the app asks — the host first, the name as a claim, Refuse with the focus", async () => {
    assistant = await signIn(code);
    await expect(question(page)).toBeVisible();
    await expect(question(page).locator("h2, p")).toHaveText([
      "Let this assistant in?",
      HOST,
      NAME_LINE,
      "It will be able to read, make and change your quizzes while Quizmage is open here. With Quizmage closed it can still make a new quiz, which is added by itself when you next open Quizzes here. Say yes only if you just connected it yourself. What it reads goes to the company that runs it.",
    ]);
    await expect(question(page).getByRole("button", { name: "Refuse" })).toBeFocused();
    await expect(row(page).locator("[data-agent-code]")).toHaveCount(0);
  });
  if (assistant === null) throw new Error("no assistant");
  const claude: Assistant = assistant;

  await test.step("before the person's yes the assistant already sees the tools, and a call says to wait for the person and to press \"Let it in\"; nothing is changed in the app", async () => {
    const tools = await claude.tools();
    expect(tools).toHaveLength(15);
    expect(tools).toEqual(expect.arrayContaining(["quizmage_status", "list_quizzes", "create_quiz", "update_question", "remove_item"]));
    const early = await claude.call("create_quiz", { quiz: { name: "Too early", rounds: [{ name: "One", questions: [{ q: "2 + 2?", a: "4" }] }] } });
    expect(early.isError).toBe(true);
    expect(early.text).toContain("waiting for the person to allow it in Quizmage");
    expect(early.text).toContain('press "Let it in" in Quizmage');
    const status = await claude.call("quizmage_status");
    expect(status.text).toContain("Quizmage is open there and is asking them now");
    expect((await stored(page)).map((file) => file.quiz.name)).toEqual(["Pub night"]);
    await expect(root(page).locator(".quiz-card")).toHaveCount(1);
    await expect(listed(page)).toHaveCount(0);
    // The question is still the one thing on show: the early call asked the person nothing and wrote no line.
    await expect(question(page)).toBeVisible();
    await expect(logLines(page)).toHaveCount(0);
  });

  await test.step("Let it in: the row lists the assistant — where it came from, the name as a claim, since when — and the device remembers that there is one", async () => {
    await letIn(page);
    await expect(listed(page)).toHaveCount(1);
    await expect(listed(page).locator("p")).toHaveText([HOST, NAME_LINE, /^Connected since today, \d\d:\d\d/]);
    await expect(row(page).locator("[data-agent-code]")).toHaveCount(0);
    await expect(row(page).locator("[data-agent-steps]")).toHaveCount(0);
    expect((await remembered(page))?.host).toBe(HOST);
  });

  await test.step("tools/list: the same list as before the yes — the app's fourteen tools and the relay's own — and the status tool names the first step", async () => {
    const tools = await claude.tools();
    expect(tools).toHaveLength(15);
    expect(tools).toEqual(expect.arrayContaining(["quizmage_status", "list_quizzes", "create_quiz", "update_question", "remove_item", "get_guide"]));
    expect((await claude.call("quizmage_status")).text).toContain("offers 14 tools: every one works now, and changes show on the person's screen at once. Start with get_guide.");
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

  await test.step("the list of what the assistant did shows the calls, the newest first, down to the moment it was let in", async () => {
    await entry(page).click();
    await expect(logLines(page)).toHaveCount(5);
    await expect(logLines(page).nth(4)).toContainText(`Assistant connected: ${HOST}`);
    await expect(logLines(page).nth(0)).toContainText("Removed something");
    await expect(logLines(page).nth(1)).toContainText("Changed a question");
    await expect(logLines(page).nth(2)).toContainText("Made a quiz");
    await expect(logLines(page).nth(3)).toContainText("Listed your quizzes");
    await expect(listed(page)).toContainText([HOST]);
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
  await letIn(page);
  const before = await remembered(page);

  await test.step("a reload: the link opens again without a tap and without a question, the row lists who is let in, the same key, no code", async () => {
    await page.reload();
    await expect(banner(page)).toContainText("An assistant is connected");
    await entry(page).click();
    await expect(body(page)).toHaveAttribute("data-agent-remote", "on");
    await expect(listed(page)).toContainText([HOST]);
    await expect(question(page)).toHaveCount(0);
    await expect(row(page).locator("[data-agent-steps]")).toHaveCount(0);
    expect(await remembered(page)).toEqual(before);
    const made = await claude.call("create_quiz", { quiz: { name: "After the reload", rounds: [{ name: "One", questions: [{ q: "2 + 2?", a: "4" }] }] } });
    expect(made.isError, made.text).toBe(false);
    await page.keyboard.press("Escape");
    await expect(root(page).locator(".quiz-card").filter({ hasText: "After the reload" })).toBeVisible();
  });

  await test.step("the tab closed: the list stays as it was, and a call says to open Quizmage", async () => {
    await page.close();
    await expect.poll(async () => (await claude.call("quizmage_status")).text).toContain("Quizmage is not open on the connected device");
    const answer = await claude.call("list_quizzes");
    expect(answer.isError).toBe(true);
    expect(answer.text).toContain("Quizmage is not open on the connected device");
    expect(await claude.tools()).toHaveLength(15);
    expect(await claude.status()).toBe(200);
  });

  await test.step("the app opened again, in a new tab: the same sign-in works at once", async () => {
    const again = await context.newPage();
    await again.goto("./#/quiz");
    await expect(banner(again)).toContainText("An assistant is connected");
    await expect.poll(async () => (await claude.call("quizmage_status")).text).toContain("Quizmage is open on the connected device");
    const list = await claude.call("list_quizzes");
    expect(list.isError, list.text).toBe(false);
    expect(list.text).toContain("After the reload");
  });
});

test("a question closed with Escape is no answer: the sign-in waits in the row and the banner; Refuse ends it, and the assistant's token with it", async ({ page }) => {
  await openWithAgent(page);
  assistant = await signIn(await connect(page));
  const claude = assistant;
  await expect(question(page)).toBeVisible();

  await test.step("Escape closes the question and allows nothing: the row keeps the sign-in with the question's two buttons", async () => {
    await page.keyboard.press("Escape");
    await expect(question(page)).toHaveCount(0);
    // The sheet under the question stayed open.
    await expect(waiting(page)).toHaveCount(1);
    await expect(waiting(page).locator("p")).toHaveText(["An assistant is waiting to be let in:", HOST, NAME_LINE]);
    await expect(waiting(page).getByRole("button")).toHaveText(["Refuse", "Let it in"]);
    await expect(listed(page)).toHaveCount(0);
    expect(await claude.tools()).toHaveLength(15);
    const early = await claude.call("list_quizzes");
    expect(early.isError).toBe(true);
    expect(early.text).toContain("waiting for the person to allow it in Quizmage");
  });

  await test.step("with the sheet closed the banner says that an assistant waits, and its Answer opens the question again", async () => {
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await expect(banner(page)).toContainText("An assistant is waiting for your answer");
    await banner(page).getByRole("button", { name: "Answer" }).click();
    await expect(question(page).locator("[data-agent-ask-host]")).toHaveText(HOST);
  });

  await test.step("a reload asks again: the relay still holds the question", async () => {
    await page.reload();
    await expect(question(page).locator("[data-agent-ask-host]")).toHaveText(HOST);
  });

  await test.step("Refuse: the sign-in is gone from the app, the assistant's token is refused (401), and a new code is offered", async () => {
    expect(await claude.status()).toBe(200);
    await question(page).getByRole("button", { name: "Refuse" }).click();
    await expect(question(page)).toHaveCount(0);
    await expect.poll(() => claude.status()).toBe(401);
    await expect(banner(page).getByRole("button", { name: "Answer" })).toBeHidden();
    await entry(page).click();
    await expect(waiting(page)).toHaveCount(0);
    await expect(listed(page)).toHaveCount(0);
    await expect(row(page).getByRole("button", { name: "Get a code" })).toBeVisible();
    expect((await stored(page)).map((file) => file.quiz.name)).toEqual(["Pub night"]);
  });
});

test("two assistants: each is let in by its own yes; Disconnect on one ends that one alone, the other goes on working", async ({ page }) => {
  await openWithAgent(page);
  const first = await signIn(await connect(page));
  assistant = first;
  await letIn(page);
  const more: Assistant[] = [];
  try {
    const other = await test.step("Add another assistant: a new code, a second question, a second line in the list", async () => {
      await row(page).getByRole("button", { name: "Add another assistant" }).click();
      const code = row(page).locator("[data-agent-code]");
      await expect(code).toHaveText(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      const second = await signIn((await code.textContent()) ?? "");
      more.push(second);
      // The second can call nothing while the first works: it sees the list, and its call is answered "waiting".
      expect(await second.tools()).toHaveLength(15);
      const early = await second.call("list_quizzes");
      expect(early.isError).toBe(true);
      expect(early.text).toContain("waiting for the person to allow it in Quizmage");
      expect((await first.call("list_quizzes")).isError).toBe(false);
      await letIn(page);
      await expect(listed(page)).toHaveCount(2);
      await expect.poll(async () => (await second.call("list_quizzes")).isError).toBe(false);
      return second;
    });

    await test.step("Disconnect on the first: it leaves the list and its token is refused; the door stays on with the same key", async () => {
      const before = await remembered(page);
      await listed(page).first().getByRole("button", { name: `Disconnect ${HOST}` }).click();
      await expect(listed(page)).toHaveCount(1);
      await expect.poll(() => first.status()).toBe(401);
      await expect(body(page)).toHaveAttribute("data-agent-remote", "on");
      expect(await remembered(page)).toEqual(before);
    });

    await test.step("the second still works", async () => {
      expect(await other.status()).toBe(200);
      const made = await other.call("create_quiz", { quiz: { name: "By the second", rounds: [{ name: "One", questions: [{ q: "2 + 2?", a: "4" }] }] } });
      expect(made.isError, made.text).toBe(false);
      expect((await stored(page)).map((file) => file.quiz.name).sort()).toEqual(["By the second", "Pub night"]);
    });
  } finally {
    for (const one of more) await one.close().catch(() => undefined);
  }
});

test("two tabs: the newer one takes the link, the older one says it is connected in another tab and stops", async ({ page, context }) => {
  await openWithAgent(page);
  await connect(page);
  const second = await context.newPage();
  await second.goto("./#/quiz");
  // The second tab's door is open; nobody was let in on this device, so its banner waits.
  await expect(banner(second)).toContainText("Waiting for an assistant");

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
  await letIn(page);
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

test("Clear next to Quizzes in Settings → Your data tells the relay first: the assistant's sign-in ends, and nothing of the door is left on the device", async ({ page }) => {
  await openWithAgent(page);
  assistant = await signIn(await connect(page));
  const claude = assistant;
  await letIn(page);
  expect(await claude.status()).toBe(200);
  await page.keyboard.press("Escape");
  const forgets: string[] = [];
  page.on("request", (request) => { if (request.url().endsWith("/link/forget")) forgets.push(request.method()); });
  await page.locator("[data-menu-open]").click();
  await page.locator('[data-menu] [data-action="settings"]').click();
  const settings = page.locator('dialog[data-dialog="settings"][open]');
  await settings.locator('[data-area="quiz"]').getByRole("button", { name: "Clear Quizzes data" }).click();
  await confirmSheet(page).getByRole("button", { name: "Delete" }).click();
  await expect(settings.locator('[data-area="quiz"] .row-value')).toHaveText("Nothing saved");
  // The relay was told before the key went: the token the assistant holds is refused from now on.
  await expect.poll(() => claude.status()).toBe(401);
  expect(forgets).toEqual(["POST"]);
  expect(await remembered(page)).toBeNull();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("quizzard-quiz:v1:")))).toEqual([]);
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

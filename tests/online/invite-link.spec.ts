import { expect, test } from "@playwright/test";
import { stage } from "../e2e/support/quiz-ux.ts";
import { BG_QUIZ, BG_QUIZ_ID, joinPhone, openRoom, toQuestion } from "./support/host.ts";
import { type HostSocket, standInRoom } from "./support/host-socket.ts";
import { joinAs, joinTitle, keptSeat, nameField, openJoinPhone, pinField, primaryButton } from "./support/join-page.ts";
import { axeFindings, checkEveryPhone } from "./support/look.ts";
import { ROOMS, openTeamsScreen, savedOnline, shown } from "./support/room-page.ts";

// The other end of the invitation (docs/DECISIONS.md 2026-12-27): the address of the message exactly as it is sent
// (/join#PIN, no slash), on a phone that has never been here, on one with a seat in this room or in another, for a room
// that is not there, and on the quizmaster's own device — and the card a chat app shows under it.

/** The rooms of a test: the team's own and the next one. */
let own: { readonly pin: string; readonly host: HostSocket };
let next: { readonly pin: string; readonly host: HostSocket };

test.beforeEach(async ({ baseURL }) => {
  const origin = new URL(baseURL ?? "").origin;
  own = await standInRoom(ROOMS, origin, "en");
  next = await standInRoom(ROOMS, origin, "en");
});

test.afterEach(() => {
  own.host.close();
  next.host.close();
});

/** The PIN of no open room. */
const goneFrom = (...pins: readonly string[]): string => ["100001", "100002", "100003"].find((pin) => !pins.includes(pin)) ?? "";
const NO_ROOM = "There is no room with this PIN. Check the digits on the big screen.";

test("a new phone: the link opens the room at the team's name, the PIN already known", async ({ browser, baseURL }) => {
  const { context, page } = await openJoinPhone(browser, baseURL ?? "");
  try {
    await page.goto("about:blank");
    await page.goto(`join#${own.pin}`);
    await expect(joinTitle(page)).toHaveText("Your team");
    await expect(page.locator(".join-kicker")).toHaveText(`Room ${own.pin.slice(0, 3)} ${own.pin.slice(3)}`);
    expect(new URL(page.url())).toMatchObject({ pathname: "/join/", hash: `#${own.pin}` });
    await joinAs(page, "Owls", "duck");
  } finally {
    await context.close();
  }
});

test("the link again, the page closed meanwhile: the team is back in its seat", async ({ browser, baseURL }) => {
  const { context, page } = await openJoinPhone(browser, baseURL ?? "", { hash: `#${own.pin}` });
  try {
    await joinAs(page, "Owls", "duck");
    const seat = (await keptSeat(page))?.seat;
    await page.close();
    const again = await context.newPage();
    await again.goto(`join#${own.pin}`);
    await expect(joinTitle(again)).toHaveText("You're in the game");
    expect((await keptSeat(again))?.seat).toBe(seat);
  } finally {
    await context.close();
  }
});

test("another room's link tapped while the page is open goes to that room, and Back to the team's own", async ({ browser, baseURL }) => {
  const { context, page } = await openJoinPhone(browser, baseURL ?? "", { hash: `#${own.pin}` });
  try {
    await joinAs(page, "Owls", "duck");
    await page.evaluate((hash) => { location.hash = hash; }, next.pin);
    await expect(joinTitle(page)).toHaveText("Your team");
    await expect(page.locator(".join-kicker")).toHaveText(`Room ${next.pin.slice(0, 3)} ${next.pin.slice(3)}`);
    await page.goBack();
    await expect(joinTitle(page)).toHaveText("You're in the game");
    await page.goForward();
    await joinAs(page, "Cats", "monkey");
    expect((await keptSeat(page))?.pin).toBe(next.pin);
  } finally {
    await context.close();
  }
});

test("an old invitation tapped by mistake: it says there is no such room, and the PIN of the team's game brings it back", async ({ browser, baseURL }) => {
  const { context, page } = await openJoinPhone(browser, baseURL ?? "", { hash: `#${own.pin}` });
  try {
    await joinAs(page, "Owls", "duck");
    const seat = (await keptSeat(page))?.seat;
    await page.goto("about:blank");
    await page.goto(`join#${goneFrom(own.pin, next.pin)}`);
    await expect(page.getByRole("alert").filter({ hasText: NO_ROOM })).toBeVisible();
    expect((await keptSeat(page))?.pin).toBe(own.pin);
    await pinField(page).fill(own.pin);
    await primaryButton(page).click();
    await expect(joinTitle(page)).toHaveText("You're in the game");
    expect((await keptSeat(page))?.seat).toBe(seat);
  } finally {
    await context.close();
  }
});

test("a link cut on its way (no whole PIN after the #) opens the PIN screen", async ({ browser, baseURL }) => {
  const { context, page } = await openJoinPhone(browser, baseURL ?? "", { hash: "#48" });
  try {
    await expect(joinTitle(page)).toHaveText("Join the game");
    await expect(pinField(page)).toHaveValue("");
  } finally {
    await context.close();
  }
});

test("a full room says so when the team joins, and keeps what it typed", async ({ browser, baseURL }) => {
  const heroes = ["wizard", "banana-nerd", "banana-grump", "banana-goof", "alien", "duck", "unicorn", "stichy", "monkey", "rat", "dragon", "cow", "beaver"];
  const phones = [];
  for (const [index, hero] of heroes.entries()) phones.push(await joinPhone(new URL(baseURL ?? "").origin, own.pin, { name: `Team ${String(index + 1)}`, hero }));
  const { context, page } = await openJoinPhone(browser, baseURL ?? "", { hash: `#${own.pin}` });
  try {
    await expect(joinTitle(page)).toHaveText("Your team");
    await nameField(page).fill("Owls");
    await primaryButton(page).click();
    await expect(page.getByRole("alert").filter({ hasText: "The room is full: 13 teams are playing." })).toBeVisible();
    await expect(nameField(page)).toHaveValue("Owls");
  } finally {
    for (const { phone } of phones) phone.close();
    await context.close();
  }
});

test("on the quizmaster's own device, in place of the game: it is said, and Back goes on with the same game and room", async ({ page, baseURL }) => {
  await openTeamsScreen(page, BG_QUIZ);
  const pin = await openRoom(page, BG_QUIZ_ID);
  const owls = await joinPhone(new URL(baseURL ?? "").origin, pin, { name: "Сови", hero: "duck" });
  try {
    await expect(stage(page).locator(".qp-team")).toHaveCount(1);
    await toQuestion(page);
    const view = await shown(page).getAttribute("data-view");
    // What an installed app does with a tapped link (manifest `launch_handler`: navigate-existing): the same window goes there.
    await page.goto(`join#${pin}`);
    await expect(page.locator(".join-host")).toContainText("Вие водите тази игра на това устройство. Тя е запазена.");
    await checkEveryPhone(page, "the quizmaster's own link");
    expect(await axeFindings(page)).toEqual([]);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.getByRole("button", { name: "Обратно в играта" }).click();
    await expect(shown(page)).toHaveAttribute("data-view", view ?? "");
    expect(await savedOnline(page, BG_QUIZ_ID)).toMatchObject({ pin, phase: "open" });
    // The room took the host back: a team that comes now is told to it.
    const late = await joinPhone(new URL(baseURL ?? "").origin, pin, { name: "Котки", hero: "monkey" });
    await expect.poll(async () => Object.values((await savedOnline(page, BG_QUIZ_ID))?.seats ?? {})).toContain(late.seat);
    late.phone.close();
  } finally {
    owls.phone.close();
  }
});

test("the card under the link: its own title and words, whole addresses, still out of the search engines", async ({ request }) => {
  const html = await (await request.get("join/")).text();
  const content = (name: string): string | undefined => new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`).exec(html)?.[1];
  expect(content("robots")).toBe("noindex, nofollow");
  expect(content("og:title")).toBe("Join the quiz on Quizmage");
  expect(content("og:description")).toBe("Pick a team name and a hero, then answer on your phone. Free, no account.");
  expect(content("og:url")).toBe("https://quizmage.com/join/");
  expect(content("og:image")).toMatch(/^https:\/\/quizmage\.com\/[\w-]+\.png$/);
  expect(content("twitter:card")).toBe("summary_large_image");
  expect(html).not.toMatch(/%[A-Z_]+%/);
});

import { type Browser, type BrowserContext, type Locator, type Page, type WebSocketRoute, expect } from "@playwright/test";
import { openTeamsScreen, playOnline, savedOnline } from "./room-page.ts";

// The phone page /join in the online e2e (online PLAN ON-06a): a room opened by the host's page ("Play online" on the
// teams screen), phones as pages of their own browser contexts (each phone its own storage), and the page's parts by
// the words a person reads. A phone's sockets can run through a route that lets one die quietly, and the page can be
// told it is hidden and shown again, as a locked and unlocked phone is.

/** A room the host's page opened: its PIN and host key. */
export interface OpenRoom {
  readonly pin: string;
  readonly key: string;
}

/** A phone: its own context and its page. */
export interface JoinPhone {
  readonly context: BrowserContext;
  readonly page: Page;
}

/**
 * Opens a room from the host's page and waits until the saved game has its PIN and key.
 * @param host - the host's page
 */
export async function openRoom(host: Page): Promise<OpenRoom> {
  await openTeamsScreen(host);
  await playOnline(host).click();
  await expect.poll(async () => (await savedOnline(host))?.key ?? "", { timeout: 10_000 }).not.toBe("");
  const saved = await savedOnline(host);
  return { pin: saved?.pin ?? "", key: saved?.key ?? "" };
}

/**
 * Opens a phone: a new browser context, a phone's size, and the page at /join (with the PIN after `#` when given).
 * @param browser - the browser
 * @param baseURL - the app's address
 * @param options - the hash, the phone's width and height, its colour scheme
 */
export async function openJoinPhone(browser: Browser, baseURL: string, options: { readonly hash?: string; readonly width?: number; readonly height?: number; readonly colorScheme?: "light" | "dark"; readonly locale?: string } = {}): Promise<JoinPhone> {
  const context = await browser.newContext({
    baseURL, viewport: { width: options.width ?? 360, height: options.height ?? 740 }, colorScheme: options.colorScheme ?? "light",
    locale: options.locale ?? "en-GB", hasTouch: true, isMobile: true, deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.goto(`join/${options.hash ?? ""}`);
  return { context, page };
}

/** The page's title: the heading of the screen on show. */
export const joinTitle = (page: Page): Locator => page.locator(".join-page h1");
/** The PIN field. */
export const pinField = (page: Page): Locator => page.getByLabel("PIN", { exact: true });
/** The team name field. */
export const nameField = (page: Page): Locator => page.getByLabel("Team name");
/** A hero of the picker, by its name as the picker shows it ("Farty"), or by its id. */
export const heroButton = (page: Page, id: string): Locator => page.locator(`.join-hero:has([data-hero="${id}"])`);
/** The page's main button. */
export const primaryButton = (page: Page): Locator => page.locator(".join-actions .join-button[data-primary]");

/**
 * Joins the room from the team screen: types the name, picks the hero, presses "Join the game", waits for the lobby, or for `title`.
 * @param page - a phone on the team screen
 * @param name - the team's name
 * @param hero - the hero's id
 * @param title - the screen it lands on: the lobby, or what the game shows a team that joins late
 */
export async function joinAs(page: Page, name: string, hero: string, title = "You're in the game"): Promise<void> {
  await expect(joinTitle(page)).toHaveText("Your team");
  await nameField(page).fill(name);
  await heroButton(page, hero).click();
  await page.getByRole("button", { name: "Join the game" }).click();
  await expect(joinTitle(page)).toHaveText(title);
}

/**
 * Returns the seat this phone keeps for a reload (`quizzard:v1:join`), or `null`.
 * @param page - a phone
 */
export function keptSeat(page: Page): Promise<{ readonly pin: string; readonly seat: number } | null> {
  return page.evaluate(() => JSON.parse(localStorage.getItem("quizzard:v1:join") ?? "null") as { pin: string; seat: number } | null);
}

/**
 * Tells whether the page scrolls sideways (the document wider than its window).
 * @param page - the page
 */
export function overflowsSideways(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
}

/** The close codes a route may pass on (`close()` refuses 1005 and 1006, which only a browser reports). */
const passable = (code: number | undefined): code is number => code === 1000 || (code !== undefined && code >= 3000 && code <= 4999);

/** The controls of a phone's sockets to the room, run through a route of the test. */
export interface PhoneLine {
  /** How many sockets the page opened to the room. */
  readonly tries: () => number;
  /**
   * Lets the open sockets die quietly, as a locked phone's often do: the room's side is closed (the room sees the team
   * away), the page's side stays open and hears nothing more — not even a pong — and nothing it sends arrives.
   */
  silence(): Promise<void>;
  /** Closes the open sockets as a lost network does and refuses new ones until {@link PhoneLine.restore}. */
  cut(): Promise<void>;
  /** Lets sockets through again. */
  restore(): void;
}

/**
 * Runs the page's sockets to the room through a route that passes everything on until {@link PhoneLine.silence}. The
 * route applies to sockets opened from now on: open the page (or reload it) after this.
 * @param page - the phone
 */
export async function routePhone(page: Page): Promise<PhoneLine> {
  const state = { tries: 0, isCut: false, open: [] as { readonly page: WebSocketRoute; readonly room: WebSocketRoute; isSilent: boolean }[] };
  await page.routeWebSocket(/\/rooms\/\d{6}\/socket$/, (socket) => {
    state.tries += 1;
    if (state.isCut) {
      void socket.close({ code: 4000, reason: "cut" });
      return;
    }
    const room = socket.connectToServer();
    const line = { page: socket, room, isSilent: false };
    socket.onMessage((message) => { if (!line.isSilent) room.send(message); });
    room.onMessage((message) => { if (!line.isSilent) socket.send(message); });
    socket.onClose(() => { void room.close(); });
    room.onClose((code, reason) => {
      if (line.isSilent) return;
      void socket.close(passable(code) ? { code, reason: reason ?? "" } : {});
    });
    state.open.push(line);
  });
  return {
    tries: () => state.tries,
    silence: async () => {
      const lines = state.open.splice(0);
      for (const line of lines) line.isSilent = true;
      await Promise.all(lines.map((line) => line.room.close()));
    },
    cut: async () => {
      state.isCut = true;
      const lines = state.open.splice(0);
      for (const line of lines) line.isSilent = true;
      await Promise.all(lines.map((line) => Promise.all([line.room.close(), line.page.close({ code: 4000, reason: "cut" })])));
    },
    restore: () => { state.isCut = false; },
  };
}

/**
 * Tells the page it is hidden (`false`, a locked phone) or shown again (`true`): its visibility and the
 * `visibilitychange` event, as a browser gives them.
 * @param page - the phone
 * @param shown - whether the page is on the screen
 */
export async function showPage(page: Page, shown: boolean): Promise<void> {
  await page.evaluate((isShown) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (isShown ? "visible" : "hidden") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => !isShown });
    document.dispatchEvent(new Event("visibilitychange"));
  }, shown);
}

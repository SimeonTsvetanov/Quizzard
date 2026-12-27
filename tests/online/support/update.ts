import { type Browser, type BrowserContext, type Locator, type Page, type WebSocketRoute, expect } from "@playwright/test";
import { PROTOCOL, wrapFrame } from "../../../miniapps/quiz/packages/online-core/src/index.ts";
import { control, stage } from "../../e2e/support/quiz-ux.ts";
import { type Phone, openPhone } from "./phone.ts";
import { ROOMS } from "./room-page.ts";

// Updates during a room (online PLAN ON-B5; SPEC B5 (a) and (b)): the host's update hold seen from the page, the moves
// of a game the specs make, a stand-in phone for the host's specs, the phone's page loads counted, and the `bye version`
// of a room of another protocol version, written as the room writes it.

/** The room's sockets, whatever the PIN. */
export const ROOM_SOCKET = /\/rooms\/\d{6}\/socket$/;
/** A protocol version newer than any this page speaks (it speaks PROTOCOL and PROTOCOL − 1). */
export const NEWER = PROTOCOL + 1;
/** The version before this page's own: an older room the page still speaks. */
export const OLDER = PROTOCOL - 1;

/**
 * Returns the room's `bye version` in its envelope, of version `v` (the room writes every frame in its own version).
 * @param v - the room's protocol version
 */
export const byeVersion = (v: number): string => wrapFrame({ t: "bye", why: "version" }, v);

/** Reads a field of a frame from the page; `undefined` for the keep-alive's words, which are not JSON. */
function fieldOf(text: string | Buffer, name: string): unknown {
  try {
    const frame: unknown = JSON.parse(String(text));
    return typeof frame === "object" && frame !== null ? Reflect.get(frame, name) : undefined;
  } catch {
    // Because the keep-alive's ping is a bare word, not a frame.
    return undefined;
  }
}

/** Tells whether a frame from the page is its `look` (the phone's first word to a room). */
export const isLook = (text: string | Buffer): boolean => fieldOf(text, "t") === "look";

/** Returns the envelope's version of a frame from the page; `undefined` for a keep-alive word. */
export const versionOf = (text: string | Buffer): unknown => fieldOf(text, "v");

/**
 * Records, in every page of the context, whether the app's automatic updates are held right now (shell `state.ts`: the
 * first hold fires `page:held`, the last release `page:settled`). Call before the context opens a page.
 * @param context - the browser context
 */
export async function recordHolds(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const log: string[] = [];
    Object.defineProperty(window, "__e2eHolds", { value: log });
    document.addEventListener("page:held", () => { log.push("held"); }, true);
    document.addEventListener("page:settled", () => { log.push("settled"); }, true);
  });
}

/** Tells whether an update hold is on in the page (the last of {@link recordHolds}'s events was a hold). */
export function isHeld(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const log: unknown = Reflect.get(window, "__e2eHolds");
    return Array.isArray(log) && log.at(-1) === "held";
  });
}

/**
 * Records every load of the page's main frame (a navigation request: a reload or `location.replace`; a change of the
 * hash or `history.replaceState` is none).
 * @param page - the page
 * @returns the addresses loaded, in order, filled as they come
 */
export function recordLoads(page: Page): readonly string[] {
  const loads: string[] = [];
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) loads.push(request.url());
  });
  return loads;
}

/**
 * Opens a phone's context (a phone's size and touch, as support/join-page.ts `openJoinPhone`) without a page yet, so a
 * route or the app can come first.
 * @param browser - the browser
 * @param baseURL - the app's address
 */
export function phoneContext(browser: Browser, baseURL: string): Promise<BrowserContext> {
  return browser.newContext({ baseURL, viewport: { width: 360, height: 740 }, colorScheme: "light", locale: "en-GB", hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
}

/** A stand-in phone seated in the room. */
export interface SeatedStandIn {
  readonly phone: Phone;
  readonly seat: number;
}

/**
 * Opens a stand-in phone (Node) and joins the room as a team.
 * @param origin - the page the room lets in
 * @param pin - the room's PIN
 * @param team - its name and hero
 */
export async function seatStandIn(origin: string, pin: string, team: { readonly name: string; readonly hero: string }): Promise<SeatedStandIn> {
  const phone = await openPhone(ROOMS, pin, origin);
  phone.send({ t: "join", name: team.name, hero: team.hero });
  return { phone, seat: (await phone.next("joined")).seat };
}

/** The lobby on the host's stage. */
export const lobbyView = (page: Page): Locator => stage(page).locator('[data-view="lobby"]');
/** The row of who has answered: on show while a question is open in the room. */
export const answeredRow = (page: Page): Locator => stage(page).locator("[data-answered-row]:not([hidden])");

/**
 * Presses the bar's main button until a question is open in the room (the row of who has answered is on show).
 * @param page - the host's page
 */
export async function toOpenQuestion(page: Page): Promise<void> {
  await expect(async () => {
    if (!(await answeredRow(page).isVisible())) await control(page, "next").click();
    await expect(answeredRow(page)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

/** The quiz page's Play button (on a computer it stands in the shell's header, 0.85.0). */
export const playButton = (page: Page): Locator => page.locator("[data-play-quiz]");

/**
 * Leaves a game for the quiz's page: Back, then "Leave" in the question it asks (the final screen asks none).
 * @param page - the host's page
 */
export async function leaveGame(page: Page): Promise<void> {
  await page.goBack();
  const leave = page.getByRole("alertdialog", { name: "Leave the game?" }).getByRole("button", { name: "Leave" });
  await expect(leave.or(playButton(page))).toBeVisible();
  if (await leave.isVisible()) await leave.click();
  await expect(page.locator(".qp-stage")).toHaveCount(0);
  await expect(playButton(page)).toBeVisible();
}

/** The controls of the room's socket that a host spec runs through a route. */
export interface RoomLine {
  /** How many sockets the page opened to the room. */
  readonly tries: () => number;
  /** Closes the room's socket and refuses every new one, as a room that is gone. */
  cut(): void;
}

/**
 * Runs the page's sockets to the room through a route that passes everything on, and can cut them.
 * @param page - the host's page
 */
export async function routeRoom(page: Page): Promise<RoomLine> {
  const state: { tries: number; isCut: boolean; open: { readonly page: WebSocketRoute; readonly server: WebSocketRoute }[] } = { tries: 0, isCut: false, open: [] };
  await page.routeWebSocket(ROOM_SOCKET, (socket) => {
    state.tries += 1;
    if (state.isCut) {
      void socket.close({ code: 1011, reason: "e2e: the room is gone" });
      return;
    }
    state.open.push({ page: socket, server: socket.connectToServer() });
  });
  return {
    tries: () => state.tries,
    cut: () => {
      state.isCut = true;
      for (const { page: side, server } of state.open.splice(0)) {
        void server.close();
        void side.close({ code: 1011, reason: "e2e: the room is gone" });
      }
    },
  };
}

// The phone page in a test (jsdom): started on its own root with the fake room's sockets, a fixed clock, a location that
// records what the page asks of it, and stand-in hero figures (the real ones are tested in the player). `settle` lets the
// room's frames and the page's promises (its language chunk) run until nothing is left.
import { vi } from "vitest";
import { type JoinPage, startJoinPage } from "../src/phone/index.ts";
import type { PhoneRoom } from "./phone-room.ts";

/** A page under test. */
export interface TestPage {
  readonly root: HTMLElement;
  readonly page: JoinPage;
  readonly replace: ReturnType<typeof vi.fn<(url: string) => void>>;
  readonly showPin: ReturnType<typeof vi.fn<(pin: string) => void>>;
  readonly languages: string[];
  /** The page's monotonic clock, in ms; a test moves it. */
  readonly clock: { now: number };
}

/** The pages a test opened, stopped by {@link closePages}. */
const open: JoinPage[] = [];

/** Stops every page the test opened (its socket and timers), and empties the document. */
export function closePages(): void {
  for (const page of open.splice(0)) page.stop();
  document.body.replaceChildren();
}

/** The wall clock the page sees, in ms (a kept seat's `until` is counted from it). */
export const WALL = 1_765_000_000_000;

/**
 * Starts a page in the document.
 * @param room - the room its sockets reach
 * @param options - the address's hash and the browser's languages
 */
export function openPage(room: PhoneRoom, options: { readonly hash?: string; readonly languages?: readonly string[] } = {}): TestPage {
  const root = document.createElement("div");
  root.className = "join-page";
  // Each page in a document of its own, as each phone has: the screens' ids (a button's form) stay apart.
  const own = open.length === 0 ? document : document.implementation.createHTMLDocument();
  own.body.append(root);
  const replace = vi.fn<(url: string) => void>();
  const showPin = vi.fn<(pin: string) => void>();
  const languages: string[] = [];
  const clock = { now: 0 };
  const page = startJoinPage({
    root, rooms: "http://localhost:8787", home: "/", brand: { name: "Quizmage", logo: "/logo.svg" }, languages: options.languages ?? ["en-GB"],
    location: { hash: options.hash ?? "", pathname: "/join/", replace, showPin },
    onLanguage: (lang) => { languages.push(lang); },
    createSocket: room.createSocket, random: () => 0, now: () => clock.now, wall: () => WALL,
    loadHeroes: () => Promise.resolve({
      createHeroStill: (hero: string) => {
        const still = document.createElement("span");
        still.className = "qh-figure qh-still";
        still.dataset["still"] = hero;
        return still;
      },
    }),
  });
  open.push(page);
  return { root, page, replace, showPin, languages, clock };
}

/**
 * Lets the room's queued frames and the page's promises run, until neither has anything left.
 * @param room - the room
 */
export async function settle(room: PhoneRoom): Promise<void> {
  for (let round = 0; round < 8; round += 1) {
    room.settle();
    // The language chunks are real dynamic imports: their modules load outside the fake clock.
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(0);
    room.settle();
  }
}

/** The text of the page's title (the screen's `h1`). */
export function titleOf(root: HTMLElement): string {
  return root.querySelector("h1")?.textContent ?? "";
}

/**
 * Types into a field as a person does: its value, then an `input` event.
 * @param input - the field
 * @param text - what it holds afterwards
 */
export function typeInto(input: HTMLInputElement | null, text: string): void {
  if (input === null) throw new Error("no field");
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Presses the page's button with these words.
 * @param root - the page
 * @param label - the button's words
 */
export function press(root: HTMLElement, label: string): void {
  const button = [...root.querySelectorAll<HTMLButtonElement>("button")].find((candidate) => candidate.textContent.trim() === label);
  if (button === undefined) throw new Error(`no button "${label}" — buttons: ${[...root.querySelectorAll("button")].map((b) => b.textContent).join(", ")}`);
  if (button.type === "submit" && button.form !== null) button.form.requestSubmit();
  else button.click();
}

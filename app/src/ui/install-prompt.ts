// The browser's own install prompt (Chromium's `beforeinstallprompt`, pwa → pwa §6): kept when it arrives, used once,
// and asked so that no answer of the browser — a refusal, a rejection, no answer at all — can break the tap
// (Moni 2026-12-13: on a Pixel 8 "Install app" did nothing ten times in a row). ui/install.ts shows the outcome.

/** The part of a `beforeinstallprompt` event the app uses. */
export interface PromptEvent {
  readonly prompt: () => Promise<unknown>;
  readonly userChoice: Promise<{ readonly outcome: string }>;
}

/** How a prompt ended: installed, closed by the person, or refused by the browser (it threw or rejected). */
export type InstallOutcome = "accepted" | "dismissed" | "refused";

let captured: PromptEvent | null = null;
const listeners = new Set<() => void>();

/** Whether a value has the two members of a `beforeinstallprompt` event (a boundary: the event is not in the DOM types). */
export function isPromptEvent(value: unknown): value is PromptEvent {
  return typeof value === "object" && value !== null && typeof Reflect.get(value, "prompt") === "function" && Reflect.get(value, "userChoice") instanceof Promise;
}

/** Keeps a newly arrived prompt (replacing an older one) and tells every listener that installing is possible again. */
export function capturePrompt(event: PromptEvent): void {
  captured = event;
  for (const listener of listeners) listener();
}

/** Returns the kept prompt and forgets it: each event can be prompted once, so nobody may use it again. */
export function takePrompt(): PromptEvent | null {
  const event = captured;
  captured = null;
  return event;
}

/** Forgets the kept prompt (the app was installed). */
export function forgetPrompt(): void {
  captured = null;
}

/** Whether a prompt is kept and unused. */
export const hasPrompt = (): boolean => captured !== null;

/**
 * Calls `listener` whenever a new prompt arrives.
 * @returns the function that stops it
 */
export function onPromptArrived(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * Shows the browser's prompt. Call it in the tap's own task: the browser shows it only during a user gesture.
 * @returns the outcome; never rejects. It may never settle — a browser that shows nothing and never answers.
 */
export function askToInstall(event: PromptEvent): Promise<InstallOutcome> {
  let shown: Promise<unknown>;
  try {
    shown = event.prompt();
  } catch {
    return Promise.resolve("refused"); // because a prompt that throws at once is a refusal like a rejected one
  }
  // Both are awaited together, so a rejection of either is handled (no unhandled rejection) and ends as "refused".
  return Promise.all([shown, event.userChoice]).then(
    ([, choice]) => (choice.outcome === "accepted" ? "accepted" : "dismissed"),
    () => "refused",
  );
}

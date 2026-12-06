// Reads the library again, and finds a name no quiz of it has. In `app/`, not with the library's screen: the
// quiz-file code, the AI windows and the samples, which the screen loads lazily, need them too, and would
// otherwise import the screen back (an import cycle).
import type { App } from "./state.ts";

/** Reads the library again and draws it; a browser that refuses storage gets the error state. */
export async function loadLibrary(app: App, focus?: string): Promise<void> {
  app.library = await app.store.list().catch(() => "error" as const);
  if (!app.signal.aborted && app.route.screen === "library") app.draw(focus);
}

/**
 * A name no quiz of the library has: the quiz's own, or "… 2", "… 3".
 * @param app - gives the library's lines
 * @param name - the name wanted
 */
export function freeName(app: App, name: string): string {
  const lines = app.library === null || app.library === "error" ? [] : app.library;
  const taken = new Set(lines.map((line) => line.name));
  if (!taken.has(name)) return name;
  for (let n = 2; ; n += 1) {
    if (!taken.has(`${name} ${String(n)}`)) return `${name} ${String(n)}`;
  }
}

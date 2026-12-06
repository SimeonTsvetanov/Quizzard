// The clipboard as the AI windows use it (send.ts copies the prompt, paste.ts reads the answer back). Reading
// needs a press — or, in Chromium-based browsers only, the permission "clipboard-read" granted earlier by a press:
// then the window may read on its own when the person comes back. Firefox and Safari have no such permission
// (MDN, Clipboard API, checked 2026-12-06): they read only inside a press, after their own "Paste" bubble.

/** Copies a text; `false` when the browser refuses (no permission, an old WebView). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Reads the clipboard's text; `null` when the browser refuses or has none to give. Call it inside a press, or after `canReadQuietly`. */
export async function readClipboard(): Promise<string | null> {
  try {
    return await navigator.clipboard.readText();
  } catch {
    return null;
  }
}

/**
 * Whether the clipboard can be read without a press and without a prompt: only where "clipboard-read" is already
 * granted. Never asks — a query only reads the state; a browser that does not know the name throws, and the answer is no.
 */
export async function canReadQuietly(): Promise<boolean> {
  if (!("permissions" in navigator) || !("clipboard" in navigator)) return false;
  try {
    // because "clipboard-read" is not in TypeScript's PermissionName list (it is Chromium's own name)
    const state = await navigator.permissions.query({ name: "clipboard-read" as PermissionName });
    return state.state === "granted";
  } catch {
    return false;
  }
}

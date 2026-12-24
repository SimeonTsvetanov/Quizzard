// The buttons and the menu line the relay's sentences name, against the app's own English words (Node, `pnpm agents:test`):
// read as text, because the app's dictionaries are typed for a browser and the Worker's sentences for workerd.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as words from "../src/words.ts";

const I18N = "../../../miniapps/quiz/packages/miniapp/src/i18n/";

/** The first word an entry of a dictionary file has: the English one stands first in each. */
function english(file: string, name: string): string | undefined {
  const text = readFileSync(new URL(`${I18N}${file}`, import.meta.url), "utf8");
  return new RegExp(`^ {4}${name}: "([^"]+)",$`, "mu").exec(text.slice(text.indexOf("  en: {")))?.[1];
}

describe("the app's parts the relay names", () => {
  it.each([
    ["wanted.ts", "add", words.saved(1, 1, "", { free: 0, own: 1 })],
    ["agent-remote.ts", "remoteAskAllow", words.waiting(true)],
    ["agent.ts", "open", words.waiting(false)],
  ])("%s %s is in the sentence as the button says it", (file, name, sentence) => {
    const label = english(file, name);
    expect(label).toBeDefined();
    expect(sentence).toContain(label);
  });
});

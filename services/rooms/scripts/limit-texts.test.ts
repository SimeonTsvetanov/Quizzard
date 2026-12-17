// The numbers people read about "Play online" say what wrangler.jsonc does (README "Changing or removing a limit"): the
// rooms a day, the rooms an address and the two per-minute limits, in the quiz Help (en, bg, de), the site README, Terms,
// Support and the user docs. A limit changed in wrangler.jsonc alone fails here until the texts say the same. With a
// limit "off" its sentence must be gone instead.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { experimental_readRawConfig } from "wrangler";

const ROOT = new URL("../../../", import.meta.url);
const read = (path: string): string => readFileSync(fileURLToPath(new URL(path, ROOT)), "utf8");

const config = experimental_readRawConfig({ config: fileURLToPath(new URL("../wrangler.jsonc", import.meta.url)) }).rawConfig;
const vars = (config.vars ?? {}) as Record<string, string>;
const perDay = vars["ROOMS_PER_DAY"] ?? "off";
const perAddress = vars["ROOMS_PER_ADDRESS"] ?? "off";
const rate = (name: string): string => String(config.ratelimits?.find((limit) => limit.name === name)?.simple.limit ?? "off");

/** Each text that names the rooms a day, and how it says the two numbers. */
const ROOM_TEXTS: readonly { readonly file: string; readonly says: (day: string, address: string) => string }[] = [
  { file: "miniapps/quiz/packages/miniapp/src/help.ts", says: (day, address) => `Up to ${day} rooms can open each day, at most ${address} from one internet address` },
  { file: "miniapps/quiz/packages/miniapp/src/help.ts", says: (day, address) => `На ден може да се отворят до ${day} стаи, най-много ${address} от един интернет адрес` },
  { file: "miniapps/quiz/packages/miniapp/src/help-de.ts", says: (day, address) => `Pro Tag können bis zu ${day} Räume geöffnet werden, höchstens ${address} von einer Internetadresse` },
  { file: "README.md", says: (day, address) => `Up to ${day} rooms a day (${address} from one internet address)` },
  { file: "content/legal/terms.md", says: (day, address) => `(${day} for everyone, at most ${address} from one internet address)` },
  { file: "content/legal/support.md", says: (day, address) => `${day} rooms a day for everyone and at most ${address} from one internet address` },
  { file: "docs/how-to/play-online.md", says: (day, address) => `${day} rooms can open each day, at most ${address} of them from one internet address` },
  { file: "docs/reference/limits.md", says: (day, address) => `| Rooms a day | ${day} for everyone, at most ${address} from one internet address.` },
];

describe("the limits people read are the limits of wrangler.jsonc", () => {
  it.each(ROOM_TEXTS)("$file names the rooms a day and an address", ({ file, says }) => {
    const text = read(file).replace(/\s+/g, " ");
    if (perDay === "off" || perAddress === "off") expect(text).not.toContain(says("90", "10"));
    else expect(text).toContain(says(perDay, perAddress));
  });

  it("docs/reference/limits.md names the two per-minute limits", () => {
    const text = read("docs/reference/limits.md");
    expect(text).toContain(`| Tries to open a room | ${rate("CREATE")} a minute from one internet address |`);
    expect(text).toContain(`| Tries to join | ${rate("JOIN")} a minute from one internet address |`);
  });
});

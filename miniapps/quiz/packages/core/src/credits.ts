// The credits of a quiz's free files (agents media PLAN MD-14): what the player's menu and the quiz's page list so that
// a free licence is followed — title, author, licence with its address, source with the file's page, and the part a clip
// was cut to. Pure, no Zod: the exported page reads it too. Everything here came from a stranger, through Wikimedia
// Commons or through somebody's quiz file, so it is text only, and an address is handed on only after a check.
import { usedMediaIds } from "./media.ts";
import type { MediaEntry, Quiz } from "./model.ts";

/** One word of a credit that may lead somewhere: a licence, a source. */
export interface CreditFact {
  readonly text: string;
  /** Checked: https, on a host this file names. */
  readonly url?: string;
}

/** One file's credit, ready to be shown as text. */
export interface MediaCredit {
  /** The work's title; absent where the source's own line says it. */
  readonly title?: string;
  /** Who made it; for a source other than Commons its whole line, title and licence included. */
  readonly author?: string;
  /** The licence, then the source. */
  readonly facts: readonly CreditFact[];
  /** The part that was kept, in seconds of the original, when the clip was cut. */
  readonly cut?: { readonly from: number; readonly to: number };
}

/** The source of a credit line that ends with it ("Jane Doe · CC BY-SA 4.0 · Wikimedia Commons"). */
const COMMONS = "Wikimedia Commons";
const SEPARATOR = " · ";

/**
 * The address of a licence: https, straight on a host that publishes the licences Commons names — with "/" right after
 * the host, so no user name, port or longer host fits — and nothing in it that an address cannot have.
 */
const LICENCE_URL = /^https:\/\/(?:creativecommons\.org|commons\.wikimedia\.org|www\.gnu\.org|artlibre\.org|opensource\.org|www\.nationalarchives\.gov\.uk)\/[\w\-.~:/?#@!$&'()*+,;=%]*$/;

/**
 * Checks the address of a licence.
 * @param address - any text
 * @returns the address, when it may be followed, else `undefined`
 */
export function licenceUrl(address: string | undefined): string | undefined {
  return address !== undefined && LICENCE_URL.test(address) ? address : undefined;
}

/** The address of a Creative Commons licence by its short name: files stored before 2026-12-25 have only that. */
function knownLicence(name: string): string | undefined {
  if (/^CC0\b/.test(name)) return "https://creativecommons.org/publicdomain/zero/1.0/";
  const [, share, version] = /^CC BY(-SA)? ([1-4]\.\d)$/.exec(name) ?? [];
  return version === undefined ? undefined : `https://creativecommons.org/licenses/by${share === undefined ? "" : "-sa"}/${version}/`;
}

/** A file's page on Commons; `undefined` for a title that names no file. */
function commonsPage(title: string): string | undefined {
  if (!/^File:\S/.test(title)) return undefined;
  // Half of a surrogate pair cannot be written into an address: `encodeURIComponent` would throw.
  const name = title.replace(/[\ud800-\udfff]/gu, "\ufffd").replace(/ /g, "_");
  return `https://commons.wikimedia.org/wiki/${encodeURIComponent(name).replace("%3A", ":")}`;
}

/** The part a clip was cut to; `undefined` for a file that is whole. */
function cutOf({ source }: MediaEntry): MediaCredit["cut"] {
  if (!source) return undefined;
  const { from, to, seconds = Infinity } = source;
  return from > 0 || to < seconds ? { from, to } : undefined;
}

const fact = (text: string, url: string | undefined): CreditFact => (url === undefined ? { text } : { text, url });

/**
 * The credit of one file.
 * @param entry - the file's description
 * @returns `null` for a file without one: the person's own
 */
export function mediaCredit(entry: MediaEntry): MediaCredit | null {
  const { credit = "", attribution, source, name } = entry;
  if (credit.trim() === "") return null;
  const cut = cutOf(entry);
  const part = cut ? { cut } : {};
  const line = credit.split(SEPARATOR);
  if (line.pop() !== COMMONS) return { author: credit, facts: [], ...part };
  // The line shortens a long author, never the licence. A picture without `attribution` has its title as its name.
  const licence = line.pop() ?? "";
  const author = attribution?.author ?? line.join(SEPARATOR);
  const file = source?.commons ?? attribution?.commons ?? `File:${name}`;
  const title = file.replace(/^File:/, "").replace(/\.[a-z0-9]{2,5}$/i, "").replace(/_/g, " ");
  const facts = [...(licence === "" ? [] : [fact(licence, licenceUrl(attribution?.licenceUrl) ?? knownLicence(licence))]), fact(COMMONS, commonsPage(file))];
  return { title, ...(author === "" ? {} : { author }), facts, ...part };
}

/**
 * The credits of the files a quiz uses, in the order the quiz shows them; the same words are listed once (two flags, a
 * song that plays in two rounds).
 * @param quiz - the quiz
 * @param media - the descriptions kept with it
 */
export function creditsOf(quiz: Quiz, media: readonly MediaEntry[]): readonly MediaCredit[] {
  const entries = new Map(media.map((entry) => [entry.id, entry]));
  const credits = new Map<string, MediaCredit>();
  for (const id of usedMediaIds(quiz)) {
    const entry = entries.get(id);
    const credit = entry ? mediaCredit(entry) : null;
    if (credit) credits.set(JSON.stringify(credit), credit);
  }
  return [...credits.values()];
}

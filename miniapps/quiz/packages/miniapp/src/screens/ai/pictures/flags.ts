// Flags from FlagCDN (flagcdn.com, by Flagpedia.net): every country's, US state's, the EU's and the UN's flag in
// the public domain, by its ISO 3166 code, at 1280 px wide. A code is checked against FlagCDN's own list first.
import { getJson } from "./net.ts";
import type { Direct } from "./sources.ts";

const CODES = "https://flagcdn.com/en/codes.json";

/**
 * The flag of a code, as a file to fetch.
 * @param code - "bg", "us-ca", "eu"
 */
export function flagFile(code: string): Direct {
  return { url: `https://flagcdn.com/w1280/${code}.png`, credit: "Flag · public domain · FlagCDN (flagpedia.net)", name: `flag-${code}.png` };
}

/**
 * The codes FlagCDN has a flag for.
 * @param signal - aborted when the window closes
 */
export async function flagCodes(signal: AbortSignal): Promise<ReadonlySet<string>> {
  return new Set(Object.keys(await getJson(CODES, signal)).map((code) => code.toLowerCase()));
}

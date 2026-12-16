// The rate-limit key of a connecting address (docs/online/ARCHITECTURE.md §5 "Before any object is touched"): an IPv4
// address as it is, an IPv6 address by its /64 prefix — one home or phone gets a whole /64, so a full address would give
// it unlimited keys — and anything unreadable one shared key. Used by the Worker for `CREATE` and `JOIN`; never
// logged, and stored only as the gate's salted hash of the day (gate.ts).

/** The key every address that cannot be read shares (the header missing, or not an IP address). */
export const SHARED_KEY = "address-unreadable";

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const HEXTET = /^[0-9a-f]{1,4}$/;
const HEXTETS = 8;
/** The hextets of an IPv4-mapped IPv6 address before the IPv4 part: `::ffff:a.b.c.d`. */
const MAPPED_PREFIX = [0, 0, 0, 0, 0, 0xffff] as const;

/** Reads a dotted IPv4 address into its four bytes; `null` when it is not one. */
function ipv4Bytes(text: string): readonly number[] | null {
  const parts = IPV4.exec(text);
  if (parts === null) return null;
  const bytes = parts.slice(1).map(Number);
  return bytes.every((byte) => byte <= 255) ? bytes : null;
}

/**
 * Reads `:`-separated hextets; `null` when one is not. With `ipv4Tail`, the last one may be a dotted IPv4 address (two
 * hextets) — only at the very end of the address.
 */
function groups(text: string, { ipv4Tail }: { readonly ipv4Tail: boolean }): number[] | null {
  if (text === "") return [];
  const parts = text.split(":");
  const out: number[] = [];
  for (const [index, part] of parts.entries()) {
    const tail = ipv4Tail && index === parts.length - 1 ? ipv4Bytes(part) : null;
    if (tail !== null) out.push(((tail[0] ?? 0) << 8) | (tail[1] ?? 0), ((tail[2] ?? 0) << 8) | (tail[3] ?? 0));
    else if (HEXTET.test(part)) out.push(Number.parseInt(part, 16));
    else return null;
  }
  return out;
}

/**
 * Reads an IPv6 address — short forms (`::`), a zone id (`%eth0`), an IPv4 tail — into its eight hextets.
 * @param text - the address, without brackets
 * @returns the hextets, or `null` when it is not an IPv6 address
 */
export function ipv6Hextets(text: string): readonly number[] | null {
  const zone = text.indexOf("%");
  if (zone === 0 || zone === text.length - 1) return null;
  const bare = (zone === -1 ? text : text.slice(0, zone)).toLowerCase();
  const halves = bare.split("::");
  if (halves.length > 2) return null;
  const head = groups(halves[0] ?? "", { ipv4Tail: halves.length === 1 });
  const tail = halves.length === 2 ? groups(halves[1] ?? "", { ipv4Tail: true }) : [];
  if (head === null || tail === null) return null;
  const missing = HEXTETS - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  return [...head, ...new Array<number>(missing).fill(0), ...tail];
}

/**
 * Returns the rate-limit key of a connecting address: IPv4 as it is (normalized), an IPv4-mapped IPv6 address as its
 * IPv4, any other IPv6 address as its /64 prefix (`2001:db8:0:1::/64`), and {@link SHARED_KEY} for anything else.
 * @param address - `CF-Connecting-IP`, or `null` when the header is missing
 */
export function rateKeyOf(address: string | null): string {
  if (address === null) return SHARED_KEY;
  const v4 = ipv4Bytes(address);
  if (v4 !== null) return v4.join(".");
  const hextets = address.includes(":") ? ipv6Hextets(address) : null;
  if (hextets === null) return SHARED_KEY;
  if (MAPPED_PREFIX.every((value, index) => hextets[index] === value)) {
    const [high = 0, low = 0] = hextets.slice(6);
    return [high >> 8, high & 255, low >> 8, low & 255].join(".");
  }
  return `${hextets
    .slice(0, 4)
    .map((hextet) => hextet.toString(16))
    .join(":")}::/64`;
}

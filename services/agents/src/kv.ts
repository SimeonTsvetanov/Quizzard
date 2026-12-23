// The sign-in library's storage (@cloudflare/workers-oauth-provider reads and writes `env.OAUTH_KV`) kept in the `Desk`
// Durable Object instead of a Workers KV namespace: no second product, no namespace to create by hand, a code or token
// that is used up is gone at once everywhere, and every row counts against the relay's own day (desk.ts). Only the part
// of the KV interface the library uses (1.5.0: `get` as text or JSON, `put` of a text with an end and metadata,
// `delete`, `list` by prefix with a cursor) — test/oauth.test.ts plays the whole sign-in through it.
import type { Desk, KvKey } from "./desk.ts";

/** What a write past the day's rows throws; the Worker answers 503 for it (worker.ts). */
export const BUDGET_MESSAGE = "quizmage-agents: the day's rows are used up";

/** The longest page of a list, as Workers KV has it. */
const LIST_MAX = 1_000;
const MS = 1_000;

/** How a record is read: as text (the default) or parsed JSON. */
type GetOptions = "text" | "json" | { readonly type?: "text" | "json" } | undefined;

/** When a record ends, and its key's metadata. */
interface PutOptions {
  readonly expiration?: number;
  readonly expirationTtl?: number;
  readonly metadata?: unknown;
}

/** What a list is asked for. */
interface ListOptions {
  readonly prefix?: string | null;
  readonly limit?: number;
  readonly cursor?: string | null;
}

/** One key of a list, as Workers KV lists it. */
interface ListedKey {
  readonly name: string;
  readonly expiration?: number;
  readonly metadata?: unknown;
}

function listedKey(key: KvKey): ListedKey {
  return { name: key.name, ...(key.expires === null ? {} : { expiration: key.expires }), ...(key.meta === null ? {} : { metadata: JSON.parse(key.meta) as unknown }) };
}

/** A page of keys, as Workers KV answers a list. */
interface ListResult {
  readonly keys: readonly ListedKey[];
  readonly list_complete: boolean;
  readonly cursor?: string;
  readonly cacheStatus: null;
}

/** The desk behind the part of the Workers KV interface the sign-in library uses. */
export class DeskKv {
  private readonly desk: DurableObjectStub<Desk>;
  private readonly clock: () => number;
  /** A write was refused because the day's rows are used up. */
  wasRefused = false;

  /**
   * @param desk - the one `Desk` object
   * @param clock - the Worker's clock, in milliseconds
   */
  constructor(desk: DurableObjectStub<Desk>, clock: () => number = Date.now) {
    this.desk = desk;
    this.clock = clock;
  }

  /**
   * Reads a record.
   * @param key - its key
   * @param options - "json" (or `{ type: "json" }`) for parsed JSON; text otherwise
   * @returns the value; `null` when there is none or its time is up
   */
  async get(key: string, options?: GetOptions): Promise<unknown> {
    const value = await this.desk.kvGet(key, this.clock());
    if (value === null) return null;
    const type = typeof options === "string" ? options : (options?.type ?? "text");
    return type === "json" ? (JSON.parse(value) as unknown) : value;
  }

  /**
   * Writes a record.
   * @param key - its key
   * @param value - a text (the library writes nothing else)
   * @param options - when it ends (`expiration` in seconds since the epoch, or `expirationTtl` in seconds) and its metadata
   * @throws {@link Error} with {@link BUDGET_MESSAGE} when the day's rows are used up
   */
  async put(key: string, value: unknown, options: PutOptions = {}): Promise<void> {
    if (typeof value !== "string") throw new TypeError("The desk keeps texts only.");
    const now = this.clock();
    const expires = options.expiration ?? (options.expirationTtl === undefined ? null : Math.floor(now / MS) + options.expirationTtl);
    const meta = options.metadata === undefined || options.metadata === null ? null : JSON.stringify(options.metadata);
    if (await this.desk.kvPut(key, value, expires, meta, now)) return;
    this.wasRefused = true;
    throw new Error(BUDGET_MESSAGE);
  }

  /**
   * Deletes a record.
   * @param key - its key
   */
  async delete(key: string): Promise<void> {
    await this.desk.kvDelete(key, this.clock());
  }

  /**
   * Lists keys in the order of their names.
   * @param options - a prefix, the most keys of a page, the cursor of the page before
   */
  async list(options: ListOptions = {}): Promise<ListResult> {
    const limit = Math.min(Math.max(1, options.limit ?? LIST_MAX), LIST_MAX);
    const page = await this.desk.kvList(options.prefix ?? "", limit, options.cursor ?? null, this.clock());
    const keys = page.keys.map(listedKey);
    return page.cursor === null ? { keys, list_complete: true, cacheStatus: null } : { keys, list_complete: false, cursor: page.cursor, cacheStatus: null };
  }
}

// What the inbox of "Connect an assistant" keeps on this device (agents SPEC §4d): the key pair a quiz made while
// Quizmage was closed is sealed to, and the ids of the waiting quizzes this device has already added. A database of
// its own, `quizzard-quiz-agent` (meta.ts names it too, so Settings → Your data counts and clears it), opened only
// from the assistant's chunk: the creator's own database is not touched and nobody's first open pays for it.
// The private key is made as NOT extractable and stored as the browser's own key object: no script — this app's
// included — can read its bytes, it can only be used here. The pair lives as long as the device's key at the relay
// (agent/remote.ts): made with it, deleted with it. Where the browser cannot keep such a key (no IndexedDB, a
// private window that refuses it) there is no pair, and so no inbox: the door works as before.
import { base64url, isInboxKey } from "@simeonts/quizzard-quiz-agent-link";

/** The database's name; `meta.storage.databases` names the same one. */
export const INBOX_DB_NAME = "quizzard-quiz-agent";
const DB_VERSION = 1;
const STORE = "inbox";
const PAIR = "pair";

/** Most ids of added quizzes that are remembered: more than can ever wait at once. */
export const TAKEN_MAX = 20;

/**
 * A request's result as a promise. As storage/db.ts `promised` — written here again, because a function shared with
 * the creator's own chunk would be cut out into a chunk every first open fetches (agents PLAN fence 2).
 */
function promised<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.addEventListener("success", () => { resolve(request.result); });
    request.addEventListener("error", () => { reject(request.error ?? new Error("IndexedDB request failed")); });
  });
}

/** Settles when a transaction has written everything (as storage/db.ts `finished`). */
function finished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.addEventListener("complete", () => { resolve(); });
    transaction.addEventListener("error", () => { reject(transaction.error ?? new Error("IndexedDB transaction failed")); });
    transaction.addEventListener("abort", () => { reject(transaction.error ?? new Error("IndexedDB transaction aborted")); });
  });
}

/** The pair as it is kept. */
interface Kept {
  readonly id: typeof PAIR;
  /** The public key as the relay gets it: the raw point, base64url. */
  readonly publicKey: string;
  /** The private key: not extractable. */
  readonly privateKey: CryptoKey;
  /** The waiting quizzes this device has added, the newest last. */
  readonly taken: readonly string[];
}

/** The device's pair as the inbox uses it. */
export interface InboxPair {
  readonly publicKey: string;
  readonly privateKey: CryptoKey;
}

/** The inbox's storage on one device. */
export interface InboxStore {
  /** The device's pair: the kept one, or a new one that is kept from now on; `null` where the browser cannot keep one. */
  pair(): Promise<InboxPair | null>;
  /** Whether a waiting quiz was added here already (the relay did not hear of it in time). */
  wasTaken(id: string): Promise<boolean>;
  /** Remembers that a waiting quiz was added. */
  noteTaken(id: string): Promise<void>;
  /** Deletes the pair and everything else: the device's key at the relay ended. */
  clear(): Promise<void>;
}

function isKept(value: unknown): value is Kept {
  if (typeof value !== "object" || value === null) return false;
  const field = (name: string): unknown => Reflect.get(value, name);
  const [publicKey, privateKey, taken] = [field("publicKey"), field("privateKey"), field("taken")];
  return typeof publicKey === "string" && isInboxKey(publicKey) && privateKey instanceof CryptoKey && Array.isArray(taken) && taken.every((one) => typeof one === "string");
}

async function open(factory: IDBFactory): Promise<IDBDatabase> {
  const request = factory.open(INBOX_DB_NAME, DB_VERSION);
  request.addEventListener("upgradeneeded", () => {
    if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: "id" });
  });
  return promised(request);
}

async function read(factory: IDBFactory): Promise<Kept | null> {
  const database = await open(factory);
  try {
    const kept: unknown = await promised(database.transaction(STORE).objectStore(STORE).get(PAIR));
    return isKept(kept) ? kept : null;
  } finally {
    database.close();
  }
}

async function write(factory: IDBFactory, kept: Kept): Promise<void> {
  const database = await open(factory);
  try {
    const transaction = database.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).put(kept);
    await finished(transaction);
  } finally {
    database.close();
  }
}

/** A new pair; the private half can never be read out. */
async function make(): Promise<Kept> {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  const point = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return { id: PAIR, publicKey: base64url(point), privateKey: pair.privateKey, taken: [] };
}

/**
 * The inbox's storage. Every step waits for the one before it, so a pair deleted at "Disconnect" is gone before the
 * next connection asks for one.
 * @param factory - the browser's `indexedDB` (tests pass fake-indexeddb's); `undefined` where the browser has none
 */
export function inboxStore(factory: IDBFactory | undefined = typeof indexedDB === "undefined" ? undefined : indexedDB): InboxStore {
  let last: Promise<unknown> = Promise.resolve();
  const next = <T>(step: () => Promise<T>, otherwise: T): Promise<T> => {
    // Because storage may be refused at any step (a private window, a full device): the inbox is then simply not there.
    const done = last.then(step).catch(() => otherwise);
    last = done;
    return done;
  };
  return {
    pair: () => next(async () => {
      if (factory === undefined) return null;
      const kept = await read(factory);
      if (kept) return kept;
      const made = await make();
      await write(factory, made);
      // Read back: a browser that stores the key as something else has no pair.
      return (await read(factory))?.publicKey === made.publicKey ? made : null;
    }, null),
    wasTaken: (id) => next(async () => (factory === undefined ? false : ((await read(factory))?.taken.includes(id) ?? false)), false),
    noteTaken: (id) => next(async () => {
      const kept = factory === undefined ? null : await read(factory);
      if (factory !== undefined && kept && !kept.taken.includes(id)) await write(factory, { ...kept, taken: [...kept.taken, id].slice(-TAKEN_MAX) });
    }, undefined),
    clear: () => next(async () => {
      if (factory !== undefined) await promised(factory.deleteDatabase(INBOX_DB_NAME));
    }, undefined),
  };
}

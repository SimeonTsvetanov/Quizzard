// A stand-in for the Durable Object around `roomStep` in the room's unit tests: it keeps the room and its rows, hashes
// with a fake (never the secret's own text) and draws tokens at once, and records everything that came out.
import {
  EMPTY_ROOM,
  type HostDown,
  type HostUp,
  type Lang,
  type Message,
  type Out,
  PROTOCOL,
  type PhoneDown,
  type PhoneUp,
  type RoomData,
  type RoomEvent,
  type StoreOp,
  roomStep,
  wrapFrame,
} from "../src/index.ts";

/** A stand-in for SHA-256: FNV-1a in hex, so the stored hash never contains the secret. */
export function fakeHash(secret: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < secret.length; index += 1) hash = Math.imul(hash ^ secret.charCodeAt(index), 0x01000193) >>> 0;
  return `h${hash.toString(16).padStart(8, "0")}`;
}

/** A host key or seat token of the right shape (22 base64url characters). */
export const secretOf = (prefix: string, index: number): string => `${prefix}${String(index).padStart(21, "0")}`;

export const KEY = secretOf("K", 1);

export interface Shell {
  room: RoomData;
  now: number;
  readonly out: Out[];
  readonly store: StoreOp[];
  readonly tokens: string[];
  step(event: RoomEvent): readonly Out[];
  frame(conn: string, message: Message, v?: number): readonly Out[];
  /** The messages sent to one socket, in order. */
  sent(conn: string): readonly (HostDown | PhoneDown)[];
  /** The last message sent to one socket. */
  last(conn: string): HostDown | PhoneDown | undefined;
  closed(conn: string): boolean;
}

/** Makes a shell, with a room created by the host key {@link KEY} unless `created` is false. */
export function makeShell(options: { readonly lang?: Lang; readonly created?: boolean; readonly v?: number } = {}): Shell {
  const shell: Shell = {
    room: EMPTY_ROOM,
    now: 1_000,
    out: [],
    store: [],
    tokens: [],
    step(event) {
      const stepped = roomStep(shell.room, event, shell.now);
      shell.room = stepped.room;
      shell.store.push(...stepped.store);
      const out: Out[] = [];
      for (const item of stepped.out) {
        out.push(item);
        shell.out.push(item);
        if (item.kind === "hash") out.push(...shell.step({ type: "hashed", conn: item.to, hash: fakeHash(item.secret), for: item.for }));
        if (item.kind === "mint") {
          const token = secretOf("T", shell.tokens.length + 1);
          shell.tokens.push(token);
          out.push(...shell.step({ type: "minted", conn: item.to, token, tokenHash: fakeHash(token), for: item.for }));
        }
      }
      return out;
    },
    frame(conn, message, v = PROTOCOL) {
      return shell.step({ type: "frame", conn, text: wrapFrame(message, v) });
    },
    sent(conn) {
      return shell.out.flatMap((item) => ((item.kind === "host" || item.kind === "phone") && item.to === conn ? [item.message] : []));
    },
    last(conn) {
      return shell.sent(conn).at(-1);
    },
    closed(conn) {
      return shell.out.some((item) => item.kind === "close" && item.to === conn);
    },
  };
  if (options.created !== false) shell.step({ type: "created", keyHash: fakeHash(KEY), lang: options.lang ?? "en", v: options.v ?? PROTOCOL });
  return shell;
}

/** Opens a socket and makes it the host. */
export function connectHost(shell: Shell, conn = "host"): void {
  shell.step({ type: "opened", conn });
  shell.frame(conn, { t: "host", key: KEY } satisfies HostUp);
}

/** Opens a socket and joins a team; returns its seat and token. */
export function joinTeam(shell: Shell, conn: string, name: string, hero: string): { seat: number; token: string } {
  shell.step({ type: "opened", conn });
  shell.frame(conn, { t: "join", name, hero } satisfies PhoneUp);
  const joined = shell.last(conn);
  if (joined?.t !== "joined") throw new Error(`no seat for ${conn}: ${JSON.stringify(joined)}`);
  return { seat: joined.seat, token: joined.token };
}

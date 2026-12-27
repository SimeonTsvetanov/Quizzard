// Shared by the tests of a round's answer sheet in the room (docs/online/EARLIER-ANSWERS.md): a room with its host and a
// team, a round of written questions shown one after the other as the host's device shows them, and the answers to them.
import { type FrozenSet, type HostDown, type HostIntent, type OwnAnswer, type PhonePicture, type PhoneQuestion, type Show } from "../src/index.ts";
import { type Shell, connectHost, joinTeam, makeShell } from "./room-shell.ts";

/** Question `no` of the round, answered with a text. */
export const question = (no: number): PhoneQuestion => ({ id: `q${String(no)}`, no, of: 50, text: `Question ${String(no)}?`, type: "open" });

type QuestionShow = Extract<Show, { at: "question" }>;

/** Question `no` on the screen, the ones before it still open, in the round `round`; a running clock is only shown. */
export function shown(no: number, change: Partial<QuestionShow> = {}): QuestionShow {
  const earlier = Array.from({ length: no - 1 }, (_, index) => question(index + 1));
  return { at: "question", q: question(no), clock: { run: true, leftMs: 10_000 }, round: "s1", soft: true, ...(earlier.length === 0 ? {} : { earlier }), ...change };
}

/** A copy without some of its fields: a show without its round, a set without its numbers. */
export function omit<T extends object, K extends string>(value: T, ...keys: readonly K[]): Omit<T, K> {
  // Safe: exactly those fields are left out, the others are copied as they are.
  return Object.fromEntries(Object.entries(value).filter(([key]) => !keys.some((name) => name === key))) as Omit<T, K>;
}

/** A text answer. */
export const text = (value: string): { readonly type: "open"; readonly text: string } => ({ type: "open", text: value });

/** A room, its host and one team of it on socket `p1`. */
export interface RoundRoom {
  readonly shell: Shell;
  readonly seat: number;
  readonly token: string;
  /** The host's next frame, numbered. */
  host(intent: HostIntent): void;
  /** The team's next answer, numbered on from its last; `n` sets the number. */
  answer(q: string, value: string | null, options?: { readonly conn?: string; readonly n?: number }): number;
  /** The last picture a phone got. */
  picture(conn?: string): PhonePicture;
  /** Every answer of the last picture, on the screen or not, by question. */
  owns(conn?: string): Readonly<Record<string, OwnAnswer>>;
  /** The last set the host was sent. */
  frozen(): FrozenSet;
}

/** Makes the room with its host connected and one team in. */
export function roundRoom(): RoundRoom {
  const shell = makeShell();
  connectHost(shell);
  const { seat, token } = joinTeam(shell, "p1", "Owls", "owl");
  let hostN = 0;
  let phoneN = 0;
  const picture = (conn = "p1"): PhonePicture => {
    const sent = shell.sent(conn).flatMap((message) => (message.t === "picture" || message.t === "joined" ? [message.picture] : [])).at(-1);
    if (sent === undefined) throw new Error(`no picture for ${conn}`);
    return sent;
  };
  return {
    shell, seat, token, picture,
    host(intent) {
      hostN += 1;
      shell.frame("host", { ...intent, n: hostN });
    },
    answer(q, value, { conn = "p1", n = phoneN + 1 } = {}) {
      phoneN = Math.max(phoneN, n);
      shell.frame(conn, { t: "answer", q, n, given: value === null ? null : text(value) });
      return n;
    },
    owns(conn) {
      const { own, ownMore = [], sheet } = picture(conn);
      return Object.fromEntries([...(own === undefined ? [] : [own]), ...ownMore, ...(sheet?.own ?? [])].map((each) => [each.q, each]));
    },
    frozen() {
      const sets = shell.sent("host").filter((message): message is Extract<HostDown, { t: "answers" }> => message.t === "answers");
      const last = sets.at(-1);
      if (last === undefined) throw new Error("the host was sent no answers");
      return last;
    },
  };
}

/** What a set holds for a seat, by question: the running number and the text (`null` = cleared). */
export function heldIn(set: FrozenSet, seat: number): Readonly<Record<string, readonly [number, string | null]>> {
  return Object.fromEntries([set, ...(set.more ?? [])].flatMap(({ q, by, at }) => {
    const n = at?.[seat];
    const given = by[seat];
    return n === undefined ? [] : [[q, [n, given?.type === "open" ? given.text : null]] as const];
  }));
}

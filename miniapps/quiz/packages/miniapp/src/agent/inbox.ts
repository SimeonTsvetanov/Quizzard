// The inbox on the app's side (agents SPEC §4d): the quizzes an assistant made with `create_quiz` while Quizmage was
// closed. The relay kept each one sealed to this device's key (storage/agent-inbox.ts) and hands them over after the
// `welcome` of a link. Each is opened here, read AGAIN with the same check a live `create_quiz` gets — the relay is
// not believed —, its pictures are fetched by name, and it is kept through the session's own workspace, in the queue
// of the assistant's calls. Then the relay is told `took` and deletes its copy; a quiz that cannot be opened or read
// is `dropped`. One that cannot be kept right now (no network for its pictures, a full device, a call running into
// the session's end) stays at the relay and is tried again — a little later, and at every new link. Nothing is added
// while a game is on the stage: it waits until the game ends.
// A picture that does not exist cannot be fixed by an assistant that is not there: the quiz is kept without it, and
// the line that tells the person says so.
import { type InboxItem, SEAL_INFO, fromBase64url, readSealed, sealSalt, wrapFrame } from "@simeonts/quizzard-quiz-agent-link";
import type { Question, Quiz } from "@simeonts/quizzard-quiz-core";
import type { PendingPicture } from "@simeonts/quizzard-quiz-core/draft";
import { type ToolResult, isFailure, readNewQuiz } from "@simeonts/quizzard-quiz-agent-tools";
import { withName } from "../i18n/agent.ts";
import type { InboxPair, InboxStore } from "../storage/agent-inbox.ts";
import { type AgentState, type Arrived, agentWords, tellChanged } from "./session.ts";
import type { CallWorkspace } from "./workspace.ts";

/** How often a waiting quiz looks whether the game on the stage has ended, in ms. */
export const GAME_CHECK_MS = 1_000;
/** How long after a quiz could not be kept it is tried again on the same link, in ms. */
export const RETRY_MS = 30_000;
/** How often it is tried again on one link; after that it waits for the next link. */
export const RETRIES = 3;

/** What became of one waiting quiz: kept, never to be kept, or not now. */
type Outcome = { readonly kind: "kept"; readonly arrived: Arrived } | { readonly kind: "refused" } | { readonly kind: "later" };

const LATER: Outcome = { kind: "later" };
const REFUSED: Outcome = { kind: "refused" };

/**
 * Opens a sealed text with the device's pair (the format is agent-link `seal.ts`).
 * @param sealed - what the relay kept
 * @param id - the item's id: the text opens only under the id it was sealed for
 * @param pair - the device's pair
 * @returns `null` when it is not sealed to this pair, was changed, or belongs to another id
 */
export async function openSealed(sealed: string, id: string, pair: InboxPair): Promise<string | null> {
  const parts = readSealed(sealed);
  const mine = fromBase64url(pair.publicKey);
  if (parts === null || mine === null) return null;
  const encoder = new TextEncoder();
  /** The bytes in a buffer of their own, as WebCrypto's types ask. */
  const own = (bytes: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(bytes);
  try {
    const theirs = await crypto.subtle.importKey("raw", own(parts.point), { name: "ECDH", namedCurve: "P-256" }, false, []);
    const agreed = await crypto.subtle.deriveBits({ name: "ECDH", public: theirs }, pair.privateKey, 256);
    const material = await crypto.subtle.importKey("raw", agreed, "HKDF", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: own(sealSalt(parts.point, mine)), info: encoder.encode(SEAL_INFO) }, material, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    return new TextDecoder("utf-8", { fatal: true }).decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: own(parts.nonce), additionalData: encoder.encode(id) }, key, own(parts.body)));
  } catch {
    // Because a wrong key, a changed byte and another id all fail the same way: the text is not readable here.
    return null;
  }
}

/** A question without the pictures that could not be had: a picture question without its picture is a text question. */
function withoutGone(question: Question, gone: ReadonlySet<string>): Question {
  const lostOwn = question.media !== undefined && gone.has(question.media.id);
  const lostAnswer = question.answerMedia !== undefined && gone.has(question.answerMedia.id);
  if (!lostOwn && !lostAnswer) return question;
  const { media, answerMedia, ...rest } = question;
  const own = lostOwn || media === undefined ? {} : { media };
  return { ...rest, ...(lostOwn && rest.kind === "picture" ? { kind: "text" } : {}), ...own, ...(lostAnswer || answerMedia === undefined ? {} : { answerMedia }) };
}

/** A quiz and its pictures without the ones named. */
function without(quiz: Quiz, pictures: readonly PendingPicture[], gone: ReadonlySet<string>): { readonly quiz: Quiz; readonly pictures: readonly PendingPicture[] } {
  return { quiz: { ...quiz, rounds: quiz.rounds.map((round) => ({ ...round, questions: round.questions.map((question) => withoutGone(question, gone)) })) }, pictures: pictures.filter((picture) => !gone.has(picture.id)) };
}

/** Keeps a read quiz; pictures that do not exist are left out, first the ones the fetch named, then — when it names more — all. */
async function keep(workspace: CallWorkspace, read: { readonly quiz: Quiz; readonly pictures: readonly PendingPicture[] }): Promise<Outcome> {
  let { quiz, pictures } = read;
  for (let round = 0; round < 3; round += 1) {
    const kept = await workspace.create(quiz, pictures);
    if (kept.ok) return { kind: "kept", arrived: { quizId: quiz.id, name: workspace.nameOf(quiz.id) ?? quiz.name, isShort: pictures.length < read.pictures.length } };
    if (kept.reason !== "pictures") return kept.reason === "gone" ? REFUSED : LATER;
    const paths = new Set(kept.issues.map((issue) => issue.path));
    const named = pictures.filter((picture) => paths.has(picture.path)).map((picture) => picture.id);
    ({ quiz, pictures } = without(quiz, pictures, new Set(round === 0 && named.length > 0 ? named : pictures.map((picture) => picture.id))));
  }
  return LATER;
}

/** What the inbox needs of the door. */
export interface InboxParts {
  readonly state: AgentState;
  readonly store: InboxStore;
  /** Sends a frame over the link; `false` when it is down. */
  readonly send: (frame: string) => boolean;
}

/** The inbox of one door. */
export interface Inbox {
  /** The relay handed waiting quizzes over. */
  take(items: readonly InboxItem[]): void;
  /** The link closed: nothing is tried again by itself until the next one hands the quizzes over anew. */
  stop(): void;
}

/** One waiting quiz through the session: read again, kept, and written into the list of what was done. */
async function deliver(state: AgentState, input: unknown): Promise<Outcome> {
  const { session, app } = state;
  if (session === null) return LATER;
  let outcome: Outcome = LATER;
  const answer = (ok: boolean, text: string, quizId?: string): ToolResult => (ok ? { ok, text, ...(quizId === undefined ? {} : { data: { quizId } }) } : { ok, text });
  await session.run("create_quiz", input, {
    work: async (workspace) => {
      if (state.keeper.isPlaying()) return answer(false, "A game is on.");
      const read = await readNewQuiz(input, workspace, { registries: app.env.registries });
      if (isFailure(read)) {
        outcome = REFUSED;
        return read;
      }
      outcome = await keep(workspace, read);
      return outcome.kind === "kept" ? answer(true, "Added.", outcome.arrived.quizId) : answer(false, "Not added.");
    },
  });
  return outcome;
}

/** Waits while a game is on the stage; `false` when the creator or the link ended first. */
async function afterGame(state: AgentState, isOff: () => boolean): Promise<boolean> {
  while (!isOff() && state.keeper.isPlaying()) await new Promise((resolve) => { setTimeout(resolve, GAME_CHECK_MS); });
  return !isOff();
}

/** What an item holds, opened with the device's pair: the `create_quiz` input; `undefined` when it cannot be read here. */
async function opened(store: InboxStore, item: InboxItem): Promise<unknown> {
  const pair = await store.pair();
  const text = pair === null ? null : await openSealed(item.sealed, item.id, pair);
  try {
    return text === null ? undefined : (JSON.parse(text) as unknown);
  } catch {
    // Because what was sealed was JSON: anything else is not a quiz of the relay's.
    return undefined;
  }
}

/**
 * The inbox of a door.
 * @param parts - the creator's state, the device's inbox storage and the link's `send`
 */
export function createInbox({ state, store, send }: InboxParts): Inbox {
  const { app } = state;
  /** Counts the links: what an earlier one left waiting is not tried again by a timer. */
  let link = 0;
  /** The quizzes being worked on, by id: handed over twice, a quiz is still added once. */
  const running = new Set<string>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const settle = (t: "took" | "dropped", id: string): void => { send(wrapFrame({ t, id })); };

  const one = async (item: InboxItem, mine: number, tries: number): Promise<void> => {
    const isOff = (): boolean => app.signal.aborted || mine !== link;
    if (await store.wasTaken(item.id)) {
      settle("took", item.id);
      return;
    }
    const input = await opened(store, item);
    if (input === undefined) {
      settle("dropped", item.id);
      return;
    }
    if (!(await afterGame(state, isOff))) return;
    const outcome = await deliver(state, input);
    if (outcome.kind === "refused") {
      settle("dropped", item.id);
      return;
    }
    if (outcome.kind === "later") {
      if (isOff() || tries >= RETRIES) return;
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (!isOff()) start(item, mine, tries + 1);
      }, RETRY_MS);
      timers.add(timer);
      return;
    }
    await store.noteTaken(item.id);
    settle("took", item.id);
    state.arrived.push(outcome.arrived);
    app.context.shell.toast(withName(agentWords(app).inboxMade, outcome.arrived.name));
    tellChanged(state);
  };
  /** Works on a quiz unless it is being worked on already. */
  function start(item: InboxItem, mine: number, tries: number): void {
    if (running.has(item.id)) return;
    running.add(item.id);
    // Because nothing here may break the door: a quiz that failed in a way nobody foresaw waits for the next link.
    void one(item, mine, tries).catch(() => undefined).then(() => { running.delete(item.id); });
  }
  return {
    take(items) {
      const mine = link;
      // One after the other, in the order they were made: the session's queue keeps that order.
      for (const item of items) start(item, mine, 0);
    },
    stop() {
      link += 1;
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
    },
  };
}

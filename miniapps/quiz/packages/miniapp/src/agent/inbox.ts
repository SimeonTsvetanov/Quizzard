// The inbox on the app's side (agents SPEC §4d): the quizzes an assistant made with `create_quiz` while Quizmage was
// closed. The relay kept each one sealed to this device's key (storage/agent-inbox.ts) and hands them over after the
// `welcome` of a link. Each is opened here and read AGAIN with the same check a live `create_quiz` gets — the relay
// is not believed. Its pictures are fetched by name BEFORE its turn in the queue of the assistant's calls, so a live
// call never waits for them, a few at a time and within one bounded wait: nobody is there to send the quiz again, so
// a picture that does not exist, a source that is slow and a device that is offline all end the same way — the quiz
// is kept without the pictures that could not be had, and the line that tells the person says so. Then it is kept
// through the session's own workspace, in the queue, under an id made from the item's id: a page that was closed
// between keeping it and telling the relay finds it there and does not add it twice. The relay is told `took` and
// deletes its copy; a quiz that cannot be opened or read is `dropped`. One that cannot be kept right now (a full
// device, a call running into the session's end) stays at the relay and is tried again — a little later, and at
// every new link. Nothing is added while a game is on the stage: it waits until the game ends. Nothing is added
// after "Stop" either, or for an assistant the person disconnected meanwhile: that is looked at again when the
// quiz's turn comes.
import { INBOX_CLIPS_MAX, INBOX_PICTURES_MAX, type InboxItem, SEAL_INFO, fromBase64url, readSealed, sealSalt, wrapFrame } from "@simeonts/quizzard-quiz-agent-link";
import { type MediaEntry, type Question, type Quiz, type WantedFile, without as withoutField } from "@simeonts/quizzard-quiz-core";
import type { PendingPicture } from "@simeonts/quizzard-quiz-core/draft";
import { type NewQuiz, type ToolResult, isFailure } from "@simeonts/quizzard-quiz-agent-tools";
import { withName } from "../i18n/agent.ts";
import { type PictureOutcome, fetchPictures } from "../screens/ai/pictures.ts";
import type { InboxPair, InboxStore } from "../storage/agent-inbox.ts";
import { readWaiting } from "./inbox-read.ts";
import { type AgentState, type Arrived, agentWords, tellChanged } from "./session.ts";
import { namesOf } from "./workspace.ts";

/** How often a waiting quiz looks whether the game on the stage has ended, in ms. */
export const GAME_CHECK_MS = 1_000;
/** How long after a quiz could not be kept it is tried again on the same link, in ms. */
export const RETRY_MS = 30_000;
/** How often it is tried again on one link; after that it waits for the next link. */
export const RETRIES = 3;
/** How long the pictures of one waiting quiz may take to fetch, all of them together, in ms; the rest is left out. */
export const INBOX_PICTURES_WAIT_MS = 60_000;
/** How many pictures are asked for at a time: what was fetched before a source failed is kept. */
export const PICTURES_AT_A_TIME = 8;

/** What became of one waiting quiz at its turn: kept now, added before (by another tab, or this one a moment ago), or not now. */
type Outcome = { readonly kind: "kept"; readonly arrived: Arrived } | { readonly kind: "taken" } | { readonly kind: "later" };

const LATER: Outcome = { kind: "later" };

/** A quiz that is read and whose pictures are fetched: what its turn in the queue keeps. */
interface Ready {
  readonly quiz: Quiz;
  readonly entries: readonly MediaEntry[];
  readonly files: ReadonlyMap<string, Blob>;
  /** Pictures it named are not there. */
  readonly isShort: boolean;
}

/**
 * The id of the quiz a waiting item becomes: always the same for the same item, in the shape of the creator's own ids.
 * @param itemId - the item's id at the relay
 */
export async function quizIdOf(itemId: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`quizmage-inbox:${itemId}`)));
  // The version and variant bits of a random UUID, so that it reads as one wherever ids are looked at.
  const marks = new Map([[6, [0x0f, 0x40]], [8, [0x3f, 0x80]]]);
  const hex = [...hash.slice(0, 16)].map((byte, index) => ((byte & (marks.get(index)?.[0] ?? 0xff)) | (marks.get(index)?.[1] ?? 0)).toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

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

/** What fetching for a waiting quiz needs beside the quiz. */
interface Fetching {
  readonly fetch: typeof fetchPictures;
  readonly wait: number;
  /** The creator ended, the link closed or the door was stopped. */
  readonly isOff: () => boolean;
}

/**
 * The pictures of a read quiz, fetched a few at a time within one wait. Whatever goes wrong — a picture that does not
 * exist, a slow or unreachable source, a full device — ends the fetching and leaves the rest out: the quiz is ready
 * with what was had. More pictures than {@link INBOX_PICTURES_MAX} (the relay refuses such a quiz) are not asked for.
 */
async function withPictures(state: AgentState, read: NewQuiz, { fetch, wait, isOff }: Fetching): Promise<Ready> {
  const clock = new AbortController();
  const timer = setTimeout(() => { clock.abort(); }, wait);
  const signal = AbortSignal.any([state.app.signal, clock.signal]);
  const ended = new Promise<PictureOutcome>((resolve) => { signal.addEventListener("abort", () => { resolve({ ok: false, reason: "stopped" }); }, { once: true }); });
  const wanted = read.pictures.slice(0, INBOX_PICTURES_MAX);
  const entries: MediaEntry[] = [];
  const files = new Map<string, Blob>();
  for (let from = 0; from < wanted.length && !signal.aborted && !isOff(); from += PICTURES_AT_A_TIME) {
    const used = entries.reduce((sum, entry) => sum + entry.bytes, 0);
    // Raced with the wait: a fetch that does not end on its signal must not keep the quiz.
    const got = await Promise.race([fetch(wanted.slice(from, from + PICTURES_AT_A_TIME), used, signal, () => undefined).catch((): PictureOutcome => ({ ok: false, reason: "stopped" })), ended]);
    if (!got.ok) break;
    entries.push(...got.entries);
    for (const [id, blob] of got.files) files.set(id, blob);
  }
  clearTimeout(timer);
  const gone = new Set(read.pictures.filter((picture) => !files.has(picture.id)).map((picture) => picture.id));
  return { quiz: without(read.quiz, read.pictures, gone).quiz, entries, files, isShort: gone.size > 0 };
}

/** What the inbox needs of the door. */
export interface InboxParts {
  readonly state: AgentState;
  readonly store: InboxStore;
  /** Sends a frame over the link; `false` when it is down. */
  readonly send: (frame: string) => boolean;
  /** Fetches the pictures a quiz named; the creator's own fetcher when left out. */
  readonly fetch?: typeof fetchPictures | undefined;
  /** How long one quiz's pictures may take, in ms; {@link INBOX_PICTURES_WAIT_MS} when left out. */
  readonly picturesWait?: number | undefined;
}

/** The inbox of one door. */
export interface Inbox {
  /** The relay handed waiting quizzes over. */
  take(items: readonly InboxItem[]): void;
  /** The link closed or the door was stopped: nothing more is added, and nothing is tried again by itself until the next link hands the quizzes over anew. */
  stop(): void;
  /** The person disconnected one assistant: what it left waiting and is not yet added is not added (the relay deletes its copies). */
  endOf(link: string): void;
}

/** What one waiting quiz's turn in the queue looks at again before it keeps anything. */
interface Turn {
  readonly item: InboxItem;
  readonly store: InboxStore;
  /** The creator ended, the link closed, the door was stopped, or the item's assistant was disconnected. */
  readonly isOff: () => boolean;
}

/** One waiting quiz through the session's queue: looked at again, kept, and written into the list of what was done. */
async function deliver(state: AgentState, input: unknown, ready: Ready, { item, store, isOff }: Turn): Promise<Outcome> {
  const { session } = state;
  if (session === null) return LATER;
  let outcome: Outcome = LATER;
  const answer = (ok: boolean, text: string, quizId?: string): ToolResult => (ok ? { ok, text, ...(quizId === undefined ? {} : { data: { quizId } }) } : { ok, text });
  await session.run("create_quiz", input, {
    work: async (workspace) => {
      // Its turn has come, perhaps long after it was handed over: "Stop" and "Disconnect" count from the moment they were pressed.
      if (isOff()) return answer(false, "Not added.");
      if (state.keeper.isPlaying()) return answer(false, "A game is on.");
      const { quiz } = ready;
      if (await store.wasTaken(item.id)) {
        outcome = { kind: "taken" };
        return answer(false, "Not added.");
      }
      // Kept by a page that was closed before it could say so: the quiz is there under this item's own id.
      const before = await workspace.read(quiz.id);
      const kept = before ? { ok: true as const } : await workspace.keepNew(quiz, ready.entries, ready.files);
      if (kept.ok) outcome = { kind: "kept", arrived: { quizId: quiz.id, name: before?.quiz.name ?? workspace.nameOf(quiz.id) ?? quiz.name, isShort: ready.isShort, host: item.host } };
      return kept.ok ? answer(true, "Added.", quiz.id) : answer(false, "Not added.");
    },
  });
  return outcome;
}

/** Waits while a game is on the stage; `false` when the creator or the link ended first. */
async function afterGame(state: AgentState, isOff: () => boolean): Promise<boolean> {
  while (!isOff() && state.keeper.isPlaying()) await new Promise((resolve) => { setTimeout(resolve, GAME_CHECK_MS); });
  return !isOff();
}

/**
 * A quiz with at most {@link INBOX_CLIPS_MAX} free clips named: for the ones beyond, the person is asked for the file.
 * Nobody is there who asked this device for a download, and the relay is not believed to have counted.
 * @param quiz - the quiz as it was read
 */
export function capClips(quiz: Quiz): Quiz {
  let left = INBOX_CLIPS_MAX;
  const capped = (wanted: WantedFile | undefined): WantedFile | undefined => {
    if (wanted?.free === undefined) return wanted;
    left -= 1;
    return left >= 0 ? wanted : withoutField(wanted, "free");
  };
  const questions = (all: readonly Question[]): readonly Question[] => all.map((question) => {
    const [wanted, answerWanted] = [capped(question.wanted), capped(question.answerWanted)];
    return { ...question, ...(wanted ? { wanted } : {}), ...(answerWanted ? { answerWanted } : {}) };
  });
  return { ...quiz, rounds: quiz.rounds.map((round) => ({ ...round, questions: questions(round.questions) })) };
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
 * A waiting quiz before its turn in the queue: opened, read again, its pictures fetched. `"taken"` when it was added
 * here before, `"unreadable"` when it cannot be opened or is no quiz (it is dropped), `"off"` when the door went off.
 */
async function prepared(state: AgentState, item: InboxItem, parts: Fetching & { readonly store: InboxStore }): Promise<{ readonly input: unknown; readonly ready: Ready } | "taken" | "unreadable" | "off"> {
  const { app } = state;
  if (await parts.store.wasTaken(item.id)) return "taken";
  const input = await opened(parts.store, item);
  if (input === undefined) return "unreadable";
  if (!(await afterGame(state, parts.isOff))) return "off";
  const read = await readWaiting(input, { now: () => new Date().toISOString(), ids: app.env.ids, language: app.lang, names: namesOf(app) }, { registries: app.env.registries });
  if (isFailure(read)) {
    // Because the list of what was done names it as not done: the same call, refused by the same reading.
    await state.session?.run("create_quiz", input, { work: () => Promise.resolve(read) });
    return "unreadable";
  }
  return { input, ready: await withPictures(state, { ...read, quiz: { ...capClips(read.quiz), id: await quizIdOf(item.id) } }, parts) };
}

/**
 * The inbox of a door.
 * @param parts - the creator's state, the device's inbox storage and the link's `send`
 */
export function createInbox({ state, store, send, fetch = fetchPictures, picturesWait = INBOX_PICTURES_WAIT_MS }: InboxParts): Inbox {
  const { app } = state;
  /** Counts the links: what an earlier one left waiting is not tried again by a timer. */
  let link = 0;
  /** The assistants the person disconnected on this link. */
  const ended = new Set<string>();
  /** The quizzes being worked on, by id: handed over twice, a quiz is still added once. */
  const running = new Set<string>();
  /** Settles when the quiz before is done with: one after the other, in the order they were made. */
  let line: Promise<void> = Promise.resolve();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const settle = (t: "took" | "dropped", id: string): void => { send(wrapFrame({ t, id })); };
  /** A quiz that is in the library: remembered, taken off the relay and told of. */
  const added = async (item: InboxItem, arrived: Arrived): Promise<void> => {
    // The line first, then the word to the relay: a tab closed in between keeps the quiz and its line, and the relay
    // hands the quiz over once more, where it is known as taken.
    // (A quiz that was kept before and is handed over once more has its line already.)
    if (!state.arrived.some((one) => one.quizId === arrived.quizId)) state.arrived.push(arrived);
    await store.keepLines(state.arrived);
    await store.noteTaken(item.id);
    settle("took", item.id);
    app.context.shell.toast(withName(agentWords(app).inboxMade, arrived.name));
    tellChanged(state);
  };

  const one = async (item: InboxItem, mine: number, tries: number): Promise<void> => {
    const isOff = (): boolean => app.signal.aborted || mine !== link || (item.link !== undefined && ended.has(item.link));
    const made = await prepared(state, item, { store, fetch, wait: picturesWait, isOff });
    if (made === "taken" || made === "unreadable") settle(made === "taken" ? "took" : "dropped", item.id);
    if (typeof made === "string" || isOff() || !(await afterGame(state, isOff))) return;
    const outcome = await deliver(state, made.input, made.ready, { item, store, isOff });
    if (outcome.kind === "kept") await added(item, outcome.arrived);
    if (outcome.kind === "taken") settle("took", item.id);
    if (outcome.kind !== "later" || isOff() || tries >= RETRIES) return;
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (!isOff()) start(item, mine, tries + 1);
    }, RETRY_MS);
    timers.add(timer);
  };
  /** Works on a quiz unless it is being worked on already. */
  function start(item: InboxItem, mine: number, tries: number): void {
    if (running.has(item.id)) return;
    running.add(item.id);
    // Because nothing here may break the door: a quiz that failed in a way nobody foresaw waits for the next link.
    line = line.then(() => one(item, mine, tries)).catch(() => undefined).then(() => { running.delete(item.id); });
  }
  return {
    take(items) {
      const mine = link;
      // One after the other; each takes its turn in the session's queue once its pictures are there.
      for (const item of items) start(item, mine, 0);
    },
    stop() {
      link += 1;
      ended.clear();
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
    },
    endOf(assistant) {
      ended.add(assistant);
    },
  };
}

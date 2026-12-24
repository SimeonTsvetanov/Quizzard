// A workspace in memory, for tests of the catalogue and of the doors (`@simeonts/quizzard-quiz-agent-tools/fake`):
// quizzes in a map, ids that count up, a clock that stands still, and switches for everything the real app may
// answer — the person's yes or no, a refused change, a picture that does not exist. It records what it was asked.
import { type IdSource, type MediaEntry, type Quiz, type Registries, defaultRegistries, sequentialIds, withMedia } from "@simeonts/quizzard-quiz-core";
import type { DraftIssue, PendingPicture } from "@simeonts/quizzard-quiz-core/draft";
import { type FakeMediaOptions, type FakeMediaRecord, fakeMedia } from "./fake-media.ts";
import type { MediaRefused } from "./media-types.ts";
import type { ConfirmAnswer, ConfirmAsk, OpenTarget, StoredQuiz, Workspace, WriteOutcome } from "./types.ts";
import { summaryOf } from "./view.ts";

/** The time the fake workspace's clock shows. */
export const FAKE_NOW = "2026-12-23T10:00:00.000Z";

/** What a fake workspace starts with and how it answers. */
export interface FakeOptions extends FakeMediaOptions {
  /** The quizzes on the "device", in list order. */
  readonly quizzes?: readonly Quiz[];
  /** The descriptions of each quiz's files, by quiz id. */
  readonly media?: Readonly<Record<string, readonly MediaEntry[]>>;
  /** The id of the quiz open on the screen. */
  readonly openId?: string;
  /** What the person answers when asked (`true` = yes, `false` = no), or what else became of asking; yes when left out. */
  readonly confirms?: boolean | ConfirmAnswer;
  /** Whether the app can show things now; yes when left out. */
  readonly canOpen?: boolean;
  /** The answer to every change, when the app should refuse it. */
  readonly refuses?: Exclude<WriteOutcome, { readonly ok: true }>["reason"];
  /** The pictures that do not exist: each pending picture this returns an issue for stops the change. */
  missingPicture?(picture: PendingPicture): DraftIssue | undefined;
  readonly registries?: Registries;
  /** The source of new ids; `id1`, `id2`, … when left out. An id a seeded quiz already uses is skipped. */
  readonly ids?: IdSource;
}

/** A fake workspace, with what it holds and what it was asked. */
export interface FakeWorkspace extends Workspace, FakeMediaRecord {
  /** The quiz of an id as it is now; throws when there is none (a test asked for one that should be there). */
  quiz(quizId: string): Quiz;
  /** The descriptions of a quiz's files as they are now. */
  mediaOf(quizId: string): readonly MediaEntry[];
  /** Every question the person was asked, in order. */
  readonly asked: readonly ConfirmAsk[];
  /** Everything the app was asked to show, in order. */
  readonly opened: readonly OpenTarget[];
  /** How many changes were kept (replace, create, remove, and those of `media`). */
  readonly writes: number;
}

/** A fetched picture's description: what the real workspace makes of a file it downloaded. */
function fetched(picture: PendingPicture): MediaEntry {
  return { id: picture.id, type: "image", mime: "image/jpeg", name: `${picture.ref.from}.jpg`, bytes: 1000, width: 800, height: 600 };
}

/** An id source that never gives an id a seeded quiz already uses (a seed made by another fake counts from 1 too). */
function freshIds(source: IdSource, quizzes: readonly Quiz[]): IdSource {
  const used = new Set(quizzes.flatMap((quiz) => [quiz.id, ...quiz.rounds.flatMap((round) => [round.id, ...round.questions.map((question) => question.id)])]));
  return () => {
    let next = source();
    while (used.has(next)) next = source();
    return next;
  };
}

/** The names a fake app gives to what an assistant leaves out. */
const NAMES: Workspace["names"] = { quiz: "New quiz", round: (number) => `Round ${String(number)}`, tiebreak: (language) => Promise.resolve(language === "bg" ? "Дузпи" : "Tiebreak") };

/** Why the media side refuses every change, when the app does. */
function refusedMedia({ refuses }: FakeOptions): MediaRefused | undefined {
  return refuses === "gone" || refuses === "busy" || refuses === "space" ? { ok: false, reason: refuses } : undefined;
}

/** What the person answers when asked; a yes when nothing was said. */
function answerOf({ confirms = true }: FakeOptions): ConfirmAnswer {
  if (typeof confirms === "string") return confirms;
  return confirms ? "yes" : "no";
}

/** The quizzes and the descriptions of their files, as a device holds them. */
interface FakeDevice {
  readonly quizzes: Map<string, Quiz>;
  readonly media: Map<string, readonly MediaEntry[]>;
  readonly stored: (quizId: string) => StoredQuiz | undefined;
  /** Keeps a quiz, with more files. */
  readonly put: (quiz: Quiz, entries: readonly MediaEntry[]) => void;
  /** Deletes a quiz; `false` when there is none. */
  readonly drop: (quizId: string) => boolean;
  /** How many changes were kept. */
  readonly writes: () => number;
}

/** Makes the device a fake workspace works on. */
function fakeDevice(options: FakeOptions): FakeDevice {
  const quizzes = new Map((options.quizzes ?? []).map((quiz) => [quiz.id, quiz]));
  const media = new Map<string, readonly MediaEntry[]>(Object.entries(options.media ?? {}));
  let writes = 0;
  return {
    quizzes,
    media,
    stored: (quizId) => {
      const quiz = quizzes.get(quizId);
      return quiz && { quiz, media: media.get(quizId) ?? [], isOpen: quizId === options.openId };
    },
    put: (quiz, entries) => {
      quizzes.set(quiz.id, quiz);
      media.set(quiz.id, entries.reduce<readonly MediaEntry[]>(withMedia, media.get(quiz.id) ?? []));
      writes += 1;
    },
    drop: (quizId) => {
      media.delete(quizId);
      const wasThere = quizzes.delete(quizId);
      if (wasThere) writes += 1;
      return wasThere;
    },
    writes: () => writes,
  };
}

/** Keeps a quiz and its new pictures, unless the app refuses or a picture does not exist. */
function kept(device: FakeDevice, options: FakeOptions, quiz: Quiz, pictures: readonly PendingPicture[]): WriteOutcome {
  if (options.refuses === "pictures") return { ok: false, reason: "pictures", issues: [] };
  if (options.refuses !== undefined) return { ok: false, reason: options.refuses };
  const issues = pictures.flatMap((picture) => options.missingPicture?.(picture) ?? []);
  if (issues.length > 0) return { ok: false, reason: "pictures", issues };
  device.put(quiz, pictures.map(fetched));
  return { ok: true };
}

/**
 * Makes a workspace in memory.
 * @param options - what it starts with and how it answers
 */
export function fakeWorkspace(options: FakeOptions = {}): FakeWorkspace {
  const registries = options.registries ?? defaultRegistries;
  const device = fakeDevice(options);
  const { quizzes, stored } = device;
  const asked: ConfirmAsk[] = [];
  const opened: OpenTarget[] = [];
  const record: FakeMediaRecord = { mediaCalls: [], searches: [] };
  const ids = freshIds(options.ids ?? sequentialIds("id"), options.quizzes ?? []);
  return {
    ...record,
    media: fakeMedia({ env: { ids, registries }, options, refused: () => refusedMedia(options), read: stored, keep: (quiz, entry) => { device.put(quiz, entry ? [entry] : []); } }, record),
    list: () => Promise.resolve([...quizzes.keys()].flatMap((id) => stored(id) ?? []).map((one) => summaryOf(one, registries))),
    read: (quizId) => Promise.resolve(stored(quizId)),
    replace: (quiz, pictures = []) => Promise.resolve(quizzes.has(quiz.id) ? kept(device, options, quiz, pictures) : { ok: false, reason: "gone" }),
    create: (quiz, pictures = []) => Promise.resolve(kept(device, options, quiz, pictures)),
    remove: (quizId) => {
      if (options.refuses !== undefined && options.refuses !== "pictures") return Promise.resolve({ ok: false, reason: options.refuses });
      return Promise.resolve(device.drop(quizId) ? { ok: true } : { ok: false, reason: "gone" });
    },
    confirm: (ask) => {
      asked.push(ask);
      return Promise.resolve(answerOf(options));
    },
    open: (target) => {
      opened.push(target);
      return Promise.resolve(options.canOpen ?? true);
    },
    now: () => FAKE_NOW,
    ids,
    language: "en",
    names: NAMES,
    quiz: (quizId) => {
      const quiz = quizzes.get(quizId);
      if (!quiz) throw new Error(`fake workspace: no quiz ${quizId}`);
      return quiz;
    },
    mediaOf: (quizId) => device.media.get(quizId) ?? [],
    asked,
    opened,
    get writes() {
      return device.writes();
    },
  };
}

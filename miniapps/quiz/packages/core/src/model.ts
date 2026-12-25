// Version 1 of the quiz format (SPEC §3.1): the types and the Zod schemas of its fixed envelope.
// `kind` and `type` are open strings — what belongs to one kind or answer type is checked by its
// registry entry (validate.ts), so this file never names one. Every object is "loose": fields this
// version does not know are kept, never stripped, so a quiz survives a round trip through older code.
import { z } from "zod";
import { QUIZ_FORMAT, QUIZ_VERSION } from "./format.ts";

export { QUIZ_FORMAT, QUIZ_VERSION } from "./format.ts";

/** The media types a file can have. A closed list: a new one is a new format version. */
export type MediaType = "image" | "audio" | "video";

/** Points of a question: a number for adding up and/or a free text shown to the teams (SPEC F6). */
export interface Points {
  /** What the leaderboard adds; 0 when only the note says how the question is scored. */
  readonly value: number;
  /** Shown on the question and at score entry, e.g. "1 for the band, 2 with the song". */
  readonly note?: string;
}

/** A question's pointer to its file in `QuizFile.media`; several questions may share one file. */
export interface MediaRef {
  readonly id: string;
}

/**
 * One of the named values, or one a newer Quizmage added: like a kind or an answer type it is kept as it is, and this
 * version knows nothing about it. A closed list would make an older app refuse the whole quiz.
 */
type Open<Known extends string> = Known | (string & Record<never, never>);

/** A free clip to try before the person is asked: a Commons file, or a Wikipedia article (its language and title) and which of its clips. */
export type FreeClip =
  | { readonly file: string }
  | { readonly wiki: string; readonly of: string; readonly play: Open<"audio" | "anthem" | "voice" | "pronunciation" | "video"> };

/** A file a question waits for (wanted.ts; agents media SPEC §4). Its texts were typed by an assistant or a person: untrusted, shown as plain text. */
export interface WantedFile {
  /** What kind of file. A type a newer Quizmage added is kept, and this version waits for nothing there. */
  readonly type: Open<"audio" | "video">;
  /** What to add, for the person: "The first 20 s of the Bulgarian anthem, instrumental". */
  readonly what: string;
  /** Words a file's name is matched by when several are picked at once: "Mila Rodino". */
  readonly name?: string;
  /** Where the part to keep starts, in seconds of the file; absent = at its start. */
  readonly from?: number;
  /** Where the part to keep ends, in seconds of the file; absent = at its end. */
  readonly to?: number;
  readonly free?: FreeClip;
  /** Set by the app after it tried `free`: why it is the person's turn now. */
  readonly freeState?: Open<"not-found" | "cannot-convert" | "too-big" | "too-short" | "cannot-cut">;
}

/** A wanted file of a type this version knows: the only ones it lists, fills and asks for. */
export type WaitedFile = Omit<WantedFile, "type"> & { readonly type: "audio" | "video" };

/** What a stored clip is a part of, written by every cut. For reading only: the clip plays without it. */
export interface MediaSource {
  /** The name of the file it was cut from. */
  readonly name?: string;
  /** That file's length, in seconds. */
  readonly seconds?: number;
  /** The part that was kept, in seconds of that file. */
  readonly from: number;
  readonly to: number;
  /** The title on Wikimedia Commons ("File:…"), when the file came from there. */
  readonly commons?: string;
  /**
   * What a free clip is not, though it was asked so: only its first minute was taken (no part was asked for and it is
   * long), or it ends before the part that was asked for does. Nobody watched it come in, so it is kept with the file.
   */
  readonly note?: Open<"first-minute" | "shorter">;
}

/**
 * What a full credit of a file from Wikimedia Commons needs besides its line (`MediaEntry.credit`): only what the line
 * does not say. Every text is a stranger's; who shows them checks the address first (credits.ts).
 */
export interface MediaAttribution {
  /** The file's title there ("File:…"), where `MediaSource.commons` does not say it: a picture's. */
  readonly commons?: string;
  /** The author in full, when the line had to shorten it. */
  readonly author?: string;
  /** Where the licence can be read, as Commons gives it. */
  readonly licenceUrl?: string;
}

/** One stored file's description; the bytes themselves live apart (IndexedDB blob, quiz file, export). */
export interface MediaEntry {
  readonly id: string;
  readonly type: MediaType;
  readonly mime: string;
  /** The file's name as picked, for messages and lists. */
  readonly name: string;
  /** Size in bytes, for the quiz's size and the limits of SPEC §5. */
  readonly bytes: number;
  readonly width?: number;
  readonly height?: number;
  /** Length of audio or video, in seconds. Set for every clip; a picture has none. */
  readonly seconds?: number;
  /**
   * A small still that stands for the file where it is not played: a picture's thumbnail, a frame of
   * a video. A `data:image/…;base64,` address, so it travels inside the quiz itself.
   */
  readonly poster?: string;
  /**
   * Who made the file and under which licence ("Jane Doe · CC BY-SA 4.0 · Wikimedia Commons"), shown in the
   * question's editor and in the quiz's credits (not on the slide): set for a file taken from a free source, absent for
   * the person's own file.
   */
  readonly credit?: string;
  /** What the credits list adds to `credit`; absent for a source other than Commons and for a file taken before 2026-12-25. */
  readonly attribution?: MediaAttribution;
  /** What the clip is a part of; absent for a file stored whole. */
  readonly source?: MediaSource;
}

/** An answer: `type` names its answer-type registry entry, the other fields are that type's own. */
export interface Answer {
  readonly type: string;
  readonly [field: string]: unknown;
}

/** What a question kind stores for itself (`question.data`, PLAN §2 rule 5); opaque outside its entry. */
export type QuestionData = Readonly<Record<string, unknown>>;

/** One question. `seconds` and `points` exist only when they differ from the round's defaults (SPEC F5). */
export interface Question {
  readonly id: string;
  /** Names the question-kind registry entry; an unknown kind is kept and shown as "not supported". */
  readonly kind: string;
  readonly prompt: string;
  readonly media?: MediaRef;
  /** A picture shown with the answer at the reveal, in place of the question's own file; several questions may share it. */
  readonly answerMedia?: MediaRef;
  /** A sound played while the question's time runs (music.ts); several questions may share it. Not for a question whose own file is a clip. */
  readonly music?: MediaRef;
  /** The file asked for as `media`; gone once it is there. */
  readonly wanted?: WantedFile;
  /** The file asked for as `answerMedia`; gone once it is there. */
  readonly answerWanted?: WantedFile;
  readonly answer: Answer;
  /** Shown with the answer at the reveal. */
  readonly explanation?: string;
  /** The host's own note: shown in the editor and on the host panel, never on the stage. */
  readonly note?: string;
  /** The question's own time; absent = the round's. */
  readonly seconds?: number;
  /** The question's own points; absent = the round's. */
  readonly points?: Points;
  /** The kind's own payload, validated by the kind's schema. */
  readonly data?: QuestionData;
}

/** What a round gives its questions: time and points until a question has its own, and the picker's preselection. */
export interface RoundDefaults {
  readonly seconds: number;
  readonly points: Points;
  readonly questionKind: string;
  readonly answerType: string;
}

/** One round: a stack of questions with shared defaults. `kind` names the round-kind registry entry. */
export interface Round {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  /** Optional text shown before the round. */
  readonly rules?: string;
  readonly defaults: RoundDefaults;
  readonly questions: readonly Question[];
  /** The round kind's own values (a Safe's bonus), checked by its entry; absent for a standard round. */
  readonly data?: Readonly<Record<string, unknown>>;
  /**
   * The round's answers are shown all at once with the score entry, not one slide each; absent = one by one
   * (Moni 2026-11-26: the host decides per round).
   */
  readonly answersTogether?: boolean;
  /** The host moves on by hand in this round: a question's time running out does not bring the next; absent = it does. */
  readonly manualAdvance?: boolean;
}

/** A quiz: the deck. Timestamps are ISO 8601 strings; `language` is the player's language (a code of `QUIZ_LANGUAGES`; any other plays in English). */
export interface Quiz {
  readonly id: string;
  readonly name: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly language: string;
  readonly rounds: readonly Round[];
  readonly settings: { readonly teams: number; /** The quiz asks for music on every question that can have it (music.ts). */ readonly music?: boolean };
}

/** A quiz as it is stored and sent: the versioned wrapper every reader opens through `open()`. */
export interface QuizFile {
  readonly format: typeof QUIZ_FORMAT;
  readonly version: typeof QUIZ_VERSION;
  readonly quiz: Quiz;
  readonly media: readonly MediaEntry[];
}

const id = z.string().min(1);

/** Schema of {@link Points}: a number that is not negative, an optional note. */
export const pointsSchema = z.looseObject({ value: z.number().nonnegative(), note: z.string().optional() });

/** Schema of the answer envelope only: a `type`; the rest belongs to the answer type's own schema. */
export const answerSchema = z.looseObject({ type: id });

const seconds = z.number().nonnegative();

/** Schema of {@link WantedFile}. Its lengths are not checked here (limits.ts explains why). */
export const wantedFileSchema = z.looseObject({
  type: z.string(),
  what: z.string(),
  name: z.string().optional(),
  from: seconds.optional(),
  to: seconds.optional(),
  free: z.union([z.looseObject({ file: z.string() }), z.looseObject({ wiki: z.string(), of: z.string(), play: z.string() })]).optional(),
  freeState: z.string().optional(),
});

/** Schema of the question envelope, the same for every kind — known or not. */
export const questionSchema = z.looseObject({
  id,
  kind: id,
  prompt: z.string(),
  media: z.looseObject({ id }).optional(),
  answerMedia: z.looseObject({ id }).optional(),
  music: z.looseObject({ id }).optional(),
  wanted: wantedFileSchema.optional(),
  answerWanted: wantedFileSchema.optional(),
  answer: answerSchema,
  explanation: z.string().optional(),
  note: z.string().optional(),
  seconds: z.number().positive().optional(),
  points: pointsSchema.optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});

/** Schema of a round and its defaults. */
export const roundSchema = z.looseObject({
  id,
  kind: id,
  name: z.string(),
  rules: z.string().optional(),
  answersTogether: z.boolean().optional(),
  manualAdvance: z.boolean().optional(),
  defaults: z.looseObject({ seconds: z.number().positive(), points: pointsSchema, questionKind: id, answerType: id }),
  questions: z.array(questionSchema),
  data: z.record(z.string(), z.unknown()).optional(),
});

/** Schema of a quiz. */
export const quizSchema = z.looseObject({
  id,
  name: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  language: z.string(),
  rounds: z.array(roundSchema),
  settings: z.looseObject({ teams: z.number().int().positive(), music: z.boolean().optional() }),
});

/** Schema of one media entry. */
export const mediaEntrySchema = z.looseObject({
  id,
  type: z.enum(["image", "audio", "video"]),
  mime: z.string(),
  name: z.string(),
  bytes: z.number().nonnegative(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  seconds: seconds.optional(),
  poster: z.string().optional(),
  credit: z.string().optional(),
  attribution: z.looseObject({ commons: z.string().optional(), author: z.string().optional(), licenceUrl: z.string().optional() }).optional(),
  source: z.looseObject({ name: z.string().optional(), seconds: seconds.optional(), from: seconds, to: seconds, commons: z.string().optional() }).optional(),
});

/** Schema of the version-1 quiz file envelope. Kind and answer payloads are checked in validate.ts. */
export const quizFileSchema = z.looseObject({
  format: z.literal(QUIZ_FORMAT),
  version: z.literal(QUIZ_VERSION),
  quiz: quizSchema,
  media: z.array(mediaEntrySchema),
});

/**
 * Builds points from what the author typed: a number, a note, or both (AC3). An empty note is left out.
 * @param value - the number; left out when only the note says how the question is scored (then 0)
 * @param note - the free text shown to the teams
 */
export function makePoints(value = 0, note = ""): Points {
  const trimmed = note.trim();
  const safe = Number.isFinite(value) && value > 0 ? value : 0;
  if (trimmed === "") return { value: safe };
  return { value: safe, note: trimmed };
}

/**
 * Whether two points are the same for the teams: same number and same note.
 * @param a - one side
 * @param b - the other side
 */
export function samePoints(a: Points, b: Points): boolean {
  return a.value === b.value && (a.note ?? "") === (b.note ?? "");
}

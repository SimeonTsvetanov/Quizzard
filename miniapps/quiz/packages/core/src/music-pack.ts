// Quizmage's own music (DECISIONS 2026-12-02): a pack of free songs (CC0 or Public Domain Mark, each proven on
// its Free Music Archive page) served with the site at `music/v1/`, described by its manifest. This module is
// the manifest's shape and check, the credit line a song carries, and the pure plan of which song goes to
// which question (the rule is in DECISIONS and in `planPackMusic`). Nothing here fetches: the creator
// downloads only the songs a plan names, when the host asks for them.
import { z } from "zod";
import { effectiveSeconds } from "./effective.ts";
import type { Quiz } from "./model.ts";
import { questionsWithoutMusic } from "./music.ts";
import { type Registries, defaultRegistries } from "./registries.ts";

/** How every file of the pack is made (scripts/music-pack/build.ts). */
export const PACK_FORMAT = {
  container: "m4a", mime: "audio/mp4", codec: "mp4a.40.2", kbps: 48, channels: 1, sampleRate: 44100,
  loudnessLufs: -18, truePeakDbtp: -1.5, maxSeconds: 90, fadeInSeconds: 2, fadeOutSeconds: 3,
} as const;

/** The pack's folder under the site's base path; a changed pack is a new folder, published files never change. */
export const PACK_PATH = "music/v1/";

const CC0_URL = "https://creativecommons.org/publicdomain/zero/1.0/";
const PDM_URL = "https://creativecommons.org/publicdomain/mark/1.0/";

/** The style of a song: its family (one per round) and its energy (1 calm … 3 lively). */
export const PACK_MOODS = {
  "lofi-calm": { family: "chill", energy: 1 },
  "piano-calm": { family: "chill", energy: 1 },
  "lofi-happy": { family: "chill", energy: 2 },
  "jazz-light": { family: "jazz", energy: 2 },
  "jazz-swing": { family: "jazz", energy: 3 },
  "retro-calm": { family: "retro", energy: 2 },
  "retro-chiptune": { family: "retro", energy: 3 },
  "electronic-groove": { family: "groove", energy: 3 },
  "acoustic-upbeat": { family: "groove", energy: 3 },
} as const satisfies Readonly<Record<string, { readonly family: string; readonly energy: 1 | 2 | 3 }>>;

/** A mood of {@link PACK_MOODS}. */
export type PackMood = keyof typeof PACK_MOODS;

const MOOD_NAMES = Object.keys(PACK_MOODS) as [PackMood, ...PackMood[]];

const trackSchema = z.object({
  id: z.string().regex(/^fma-\d{1,9}$/),
  title: z.string().min(1).max(120),
  artist: z.string().min(1).max(120),
  source: z.literal("Free Music Archive"),
  sourcePage: z.string().startsWith("https://freemusicarchive.org/music/").max(300),
  licence: z.enum(["CC0-1.0", "PDM-1.0"]),
  licenceUrl: z.enum([CC0_URL, PDM_URL]),
  licenceEvidence: z.string().min(20).max(300),
  seconds: z.number().positive().max(PACK_FORMAT.maxSeconds + 0.5),
  bytes: z.number().int().positive().max(1_000_000),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  mood: z.enum(MOOD_NAMES),
  bpm: z.number().int().min(30).max(240),
}).refine((track) => track.licenceUrl === (track.licence === "CC0-1.0" ? CC0_URL : PDM_URL), { message: "licence and licenceUrl differ" })
  .refine((track) => track.licenceEvidence.includes(track.artist) && track.licenceEvidence.includes(track.licence === "CC0-1.0" ? "CC0 1.0" : "Public Domain Mark"), { message: "the licence evidence does not name the artist and the licence" });

const manifestSchema = z.object({
  version: z.literal(1),
  format: z.record(z.string(), z.union([z.string(), z.number()])),
  totalBytes: z.number().int().positive(),
  tracks: z.array(trackSchema).min(1).max(200),
}).refine((manifest) => new Set(manifest.tracks.map((track) => track.id)).size === manifest.tracks.length, { message: "a track id is there twice" })
  .refine((manifest) => manifest.totalBytes === manifest.tracks.reduce((sum, track) => sum + track.bytes, 0), { message: "totalBytes is not the sum of the tracks" });

/** One song of the pack, as its manifest describes it. */
export type PackTrack = z.infer<typeof trackSchema>;

/** The pack's manifest (`music/v1/manifest.json`). */
export type PackManifest = z.infer<typeof manifestSchema>;

/** The manifest checked, or why not. */
export type PackManifestResult = { readonly ok: true; readonly manifest: PackManifest } | { readonly ok: false; readonly code: "PACK_INVALID"; readonly message: string };

/**
 * Checks a manifest read from the network or the disk.
 * @param input - the parsed JSON
 */
export function parsePackManifest(input: unknown): PackManifestResult {
  const result = manifestSchema.safeParse(input);
  if (result.success) return { ok: true, manifest: result.data };
  const first = result.error.issues[0];
  return { ok: false, code: "PACK_INVALID", message: `${first?.path.join(".") ?? ""} ${first?.message ?? "invalid"}`.trim() };
}

/**
 * The line a pack song carries in the question's editor and in every copy of the quiz, like a picture's credit.
 * @param track - the song
 */
export function packCredit(track: Pick<PackTrack, "title" | "artist" | "licence">): string {
  return `${track.title} · ${track.artist} · ${track.licence === "CC0-1.0" ? "CC0" : "Public domain"} · Free Music Archive`;
}

/** A question that gets a pack song: which, where it is and how long its time is. */
export interface PackSlot {
  readonly questionId: string;
  readonly roundIndex: number;
  readonly seconds: number;
}

/** The song a slot gets. */
export interface PackPick extends PackSlot {
  readonly trackId: string;
}

/** A question of this many seconds or more is a thinking question: it gets the calmest song of its round's style. */
export const LONG_QUESTION_SECONDS = 60;

/**
 * The questions a pack fills: the played rounds' questions that can have music and have none, in play order
 * (the same as the songs picker's — core `questionsWithoutMusic`).
 * @param quiz - the quiz
 * @param registries - the kinds this version knows
 */
export function packSlots(quiz: Quiz, registries: Registries = defaultRegistries): readonly PackSlot[] {
  return questionsWithoutMusic(quiz, registries).map(({ round, question, roundIndex }) => ({ questionId: question.id, roundIndex, seconds: effectiveSeconds(round, question) }));
}

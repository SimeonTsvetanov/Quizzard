/**
 * Checks Quizzard's music pack against its manifest (DECISIONS 2026-12-02): the manifest's shape and licence
 * fields (core `parsePackManifest`), one file per track and no other, each file's size and SHA-256, and that
 * every track of scripts/music-pack/tracks.json is there with the same title, maker, page, licence and licence
 * sentence. Run by `pnpm test`
 * (check.test.ts) and by hand: `node scripts/music-pack/check.ts`. Needs no ffmpeg.
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { type PackMood, type PackTrack, parsePackManifest } from "../../miniapps/quiz/packages/core/src/music-pack.ts";

/** The repository's root. */
export const ROOT = new URL("../../", import.meta.url).pathname;
/** The pack's folder in the site; the version is part of the path. */
export const PACK_DIR = join(ROOT, "app/public/music/v1");

/** One entry of tracks.json: who made it, where its licence is shown, and how it is used. */
export interface SourceTrack {
  readonly id: string;
  readonly title: string;
  readonly artist: string;
  readonly sourcePage: string;
  readonly fileUrl: string;
  readonly licence: PackTrack["licence"];
  readonly licenceUrl: PackTrack["licenceUrl"];
  readonly licenceEvidence: string;
  readonly mood: PackMood;
  readonly bpm: number;
}

/** What a folder holds: its file names and a reader of one file. */
export interface PackFiles {
  readonly names: readonly string[];
  readonly read: (name: string) => Uint8Array;
}

/** The files of a folder on disk. */
export function folderFiles(dir: string): PackFiles {
  return { names: readdirSync(dir), read: (name) => readFileSync(join(dir, name)) };
}

/** What is wrong with each track's file. */
function fileProblems(tracks: readonly { readonly id: string; readonly bytes: number; readonly sha256: string }[], files: PackFiles): string[] {
  const problems: string[] = [];
  for (const track of tracks) {
    const name = `${track.id}.m4a`;
    if (!files.names.includes(name)) {
      problems.push(`${name}: missing`);
      continue;
    }
    const bytes = files.read(name);
    if (bytes.length !== track.bytes) problems.push(`${name}: ${String(bytes.length)} bytes, the manifest says ${String(track.bytes)}`);
    else if (createHash("sha256").update(bytes).digest("hex") !== track.sha256) problems.push(`${name}: SHA-256 differs from the manifest`);
  }
  return problems;
}

/** The fields a manifest entry copies from its line of tracks.json: what the credit and the licences page show. */
const SOURCE_FIELDS = ["title", "artist", "sourcePage", "licence", "licenceUrl", "licenceEvidence", "mood", "bpm"] as const;

/** Which tracks of the list are not in the manifest, or are there with another title, maker, page or licence. */
function sourceProblems(tracks: readonly PackTrack[], sources: readonly SourceTrack[]): string[] {
  const listed = new Map(tracks.map((track) => [track.id, track]));
  return sources.flatMap((source) => {
    const track = listed.get(source.id);
    if (!track) return [`${source.id}: in tracks.json, not in the manifest`];
    return SOURCE_FIELDS.filter((field) => track[field] !== source[field]).map((field) => `${source.id}: ${field} differs from tracks.json`);
  });
}

/**
 * Every problem of a pack folder; none = the pack is sound.
 * @param files - the pack's folder
 * @param sources - the track list the pack was built from
 */
export function checkPack(files: PackFiles, sources: readonly SourceTrack[]): readonly string[] {
  if (!files.names.includes("manifest.json")) return ["manifest.json: missing"];
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(files.read("manifest.json")));
  } catch {
    return ["manifest.json: not JSON"];
  }
  const parsed = parsePackManifest(json);
  if (!parsed.ok) return [`manifest.json: ${parsed.message}`];
  const { tracks } = parsed.manifest;
  const known = new Set(tracks.map((track) => `${track.id}.m4a`));
  const strays = files.names.filter((name) => name !== "manifest.json" && !known.has(name)).map((name) => `${name}: not in the manifest`);
  const count = tracks.length === sources.length ? [] : [`manifest.json: ${String(tracks.length)} tracks, tracks.json has ${String(sources.length)}`];
  return [...count, ...sourceProblems(tracks, sources), ...strays, ...fileProblems(tracks, files)];
}

/** The track list of scripts/music-pack/tracks.json. */
export function sourceTracks(): readonly SourceTrack[] {
  return JSON.parse(readFileSync(join(ROOT, "scripts/music-pack/tracks.json"), "utf8")) as SourceTrack[];
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const problems = checkPack(folderFiles(PACK_DIR), sourceTracks());
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exit(1);
  console.log("music pack: OK");
}

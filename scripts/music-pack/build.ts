/**
 * Builds Quizzard's own music pack (DECISIONS 2026-12-02, "Quizzard's music"): every track of
 * scripts/music-pack/tracks.json → app/public/music/v1/<id>.m4a + manifest.json. A local tool, never run in
 * CI (it needs ffmpeg and the originals); CI only checks the result (scripts/music-pack/check.ts).
 *
 * Usage: node scripts/music-pack/build.ts --originals <dir> [--download]
 *   <dir> holds the originals as <id>.mp3; --download fetches the missing ones from each track's `fileUrl`.
 *
 * Per track: the first 90 s (or the whole track if shorter), mono, loudness-normalised with ffmpeg's two-pass
 * `loudnorm` (EBU R128, I = −18 LUFS, TP = −1.5 dBTP, linear), 2 s fade-in and 3 s fade-out, then AAC-LC
 * 48 kbps mono 44.1 kHz in M4A with the index first (+faststart) and no metadata (bit-exact flags, so a
 * rebuild with the same ffmpeg gives the same bytes). A new or changed pack goes to a new folder (v2):
 * saved quizzes copy the songs, but files of a published version never change.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PACK_FORMAT, type PackManifest, type PackTrack } from "../../miniapps/quiz/packages/core/src/music-pack.ts";
import { PACK_DIR, ROOT, type SourceTrack } from "./check.ts";

const LOUDNESS = "I=-18:TP=-1.5:LRA=20";

/** Runs ffmpeg and returns its stderr, where loudnorm prints its measurements. */
function ffmpeg(args: readonly string[]): string {
  const result = spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`ffmpeg failed: ${result.stderr.slice(-500)}`);
  return result.stderr;
}

/** A file's length in seconds, as ffprobe reads it. */
function seconds(file: string): number {
  return Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file], { encoding: "utf8" }).trim());
}

/** loudnorm's first-pass measurement of the part that is kept. */
function measure(file: string, trim: string): Record<string, string> {
  const report = ffmpeg(["-i", file, "-map", "0:a:0", "-af", `${trim}loudnorm=${LOUDNESS}:print_format=json`, "-f", "null", "-"]);
  const json = /\{[^{}]*"input_i"[^{}]*\}/.exec(report)?.[0];
  if (json === undefined) throw new Error(`no loudness measured for ${file}`);
  return JSON.parse(json) as Record<string, string>;
}

/** Encodes one track into the pack. */
function encode(original: string, target: string): void {
  const length = Math.min(PACK_FORMAT.maxSeconds, seconds(original));
  const trim = `atrim=0:${String(length)},asetpts=PTS-STARTPTS,aformat=channel_layouts=mono,`;
  const m = measure(original, trim);
  const measured = `measured_I=${m["input_i"] ?? ""}:measured_TP=${m["input_tp"] ?? ""}:measured_LRA=${m["input_lra"] ?? ""}:measured_thresh=${m["input_thresh"] ?? ""}:offset=${m["target_offset"] ?? ""}`;
  const fades = `afade=t=in:d=${String(PACK_FORMAT.fadeInSeconds)},afade=t=out:st=${String(length - PACK_FORMAT.fadeOutSeconds)}:d=${String(PACK_FORMAT.fadeOutSeconds)}`;
  const filter = `${trim}loudnorm=${LOUDNESS}:${measured}:linear=true,${fades},aresample=${String(PACK_FORMAT.sampleRate)}`;
  ffmpeg(["-y", "-i", original, "-map", "0:a:0", "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", "-af", filter,
    "-ac", "1", "-c:a", "aac", "-b:a", `${String(PACK_FORMAT.kbps)}k`, "-movflags", "+faststart", target]);
}

/** The manifest entry of a built file. */
function entry(track: SourceTrack, file: string): PackTrack {
  const bytes = readFileSync(file);
  return {
    id: track.id, title: track.title, artist: track.artist, source: "Free Music Archive", sourcePage: track.sourcePage,
    licence: track.licence, licenceUrl: track.licenceUrl, licenceEvidence: track.licenceEvidence,
    seconds: Math.round(seconds(file) * 100) / 100, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), mood: track.mood, bpm: track.bpm,
  };
}

/** Fetches an original that is not on disk yet. */
async function download(track: SourceTrack, target: string): Promise<void> {
  const response = await fetch(track.fileUrl, { headers: { "user-agent": "quizzard-music-pack-build" } });
  if (!response.ok) throw new Error(`${track.id}: HTTP ${String(response.status)} for ${track.fileUrl}`);
  writeFileSync(target, new Uint8Array(await response.arrayBuffer()));
}

/** Reads the command line: the originals' folder and whether to download missing ones. */
function options(argv: readonly string[]): { readonly originals: string; readonly isDownload: boolean } {
  const at = argv.indexOf("--originals");
  const originals = at >= 0 ? argv[at + 1] : undefined;
  if (originals === undefined) throw new Error("usage: node scripts/music-pack/build.ts --originals <dir> [--download]");
  return { originals, isDownload: argv.includes("--download") };
}

/** Builds every track and writes the manifest. */
async function main(): Promise<void> {
  const { originals, isDownload } = options(process.argv.slice(2));
  const tracks = JSON.parse(readFileSync(join(ROOT, "scripts/music-pack/tracks.json"), "utf8")) as SourceTrack[];
  mkdirSync(PACK_DIR, { recursive: true });
  const built: PackTrack[] = [];
  for (const track of tracks) {
    const original = join(originals, `${track.id}.mp3`);
    if (!existsSync(original)) {
      if (!isDownload) throw new Error(`${original} is missing (add --download)`);
      await download(track, original);
    }
    const target = join(PACK_DIR, `${track.id}.m4a`);
    encode(original, target);
    built.push(entry(track, target));
    console.log(`${track.id} ${String(built.at(-1)?.bytes)} B`);
  }
  const manifest: PackManifest = { version: 1, format: PACK_FORMAT, totalBytes: built.reduce((sum, one) => sum + one.bytes, 0), tracks: built };
  writeFileSync(join(PACK_DIR, "manifest.json"), `${JSON.stringify(manifest, null, 1)}\n`);
  console.log(`${String(built.length)} tracks, ${String(manifest.totalBytes)} bytes`);
}

await main();

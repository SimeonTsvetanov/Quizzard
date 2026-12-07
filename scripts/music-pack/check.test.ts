// Quizmage's music pack (DECISIONS 2026-12-02): the shipped folder matches its manifest and its track list, and
// the check catches a missing, changed, extra or unlisted file. Needs no ffmpeg.
import { describe, expect, it } from "vitest";
import { PACK_SIZE } from "../../miniapps/quiz/packages/core/src/music.ts";
import { parsePackManifest } from "../../miniapps/quiz/packages/core/src/music-pack.ts";
import { PACK_DIR, type PackFiles, checkPack, folderFiles, sourceTracks } from "./check.ts";

const real = folderFiles(PACK_DIR);
const manifest = (): unknown => JSON.parse(new TextDecoder().decode(real.read("manifest.json")));

/** The real folder with some files changed, added or taken away. */
function changed(edit: (files: Map<string, Uint8Array>) => void): PackFiles {
  const files = new Map(real.names.map((name) => [name, real.read(name)] as const));
  edit(files);
  return { names: [...files.keys()], read: (name) => files.get(name) ?? new Uint8Array() };
}

describe("the music pack in app/public/music/v1", () => {
  it("matches its manifest and tracks.json: every file, its size and SHA-256, the licences", () => {
    expect(checkPack(real, sourceTracks())).toEqual([]);
  });

  it("has the size the creator promises before it downloads (PACK_SIZE)", () => {
    const parsed = parsePackManifest(manifest());
    if (!parsed.ok) throw new Error(parsed.message);
    const { tracks, totalBytes } = parsed.manifest;
    expect(tracks).toHaveLength(PACK_SIZE.songs);
    expect(Math.abs(totalBytes / tracks.length - PACK_SIZE.averageBytes) / PACK_SIZE.averageBytes).toBeLessThan(0.02);
  });

  it("finds a missing, changed or stray file, a broken manifest and a track of the list that is not in the pack", () => {
    const first = sourceTracks()[0]?.id ?? "";
    expect(checkPack(changed((files) => files.delete(`${first}.m4a`)), sourceTracks())).toEqual([`${first}.m4a: missing`]);
    expect(checkPack(changed((files) => files.set(`${first}.m4a`, new Uint8Array([1, 2, 3]))), sourceTracks())[0]).toMatch(/bytes, the manifest says/);
    expect(checkPack(changed((files) => {
      const bytes = files.get(`${first}.m4a`) ?? new Uint8Array();
      files.set(`${first}.m4a`, bytes.map((byte, index) => (index === 100 ? byte ^ 1 : byte)));
    }), sourceTracks())).toEqual([`${first}.m4a: SHA-256 differs from the manifest`]);
    expect(checkPack(changed((files) => files.set("stray.m4a", new Uint8Array([1]))), sourceTracks())).toEqual(["stray.m4a: not in the manifest"]);
    expect(checkPack(changed((files) => files.set("manifest.json", new TextEncoder().encode("{"))), sourceTracks())).toEqual(["manifest.json: not JSON"]);
    expect(checkPack(changed((files) => files.delete("manifest.json")), sourceTracks())).toEqual(["manifest.json: missing"]);
    const [one] = sourceTracks();
    if (!one) throw new Error("tracks.json is empty");
    expect(checkPack(real, [...sourceTracks(), { ...one, id: "fma-999999999" }])).toEqual(["manifest.json: 60 tracks, tracks.json has 61", "fma-999999999: in tracks.json, not in the manifest"]);
  });

  it("finds a track whose title, maker, page, licence or licence sentence differs from tracks.json", () => {
    const [one, ...rest] = sourceTracks();
    if (!one) throw new Error("tracks.json is empty");
    const edits = [
      { title: `${one.title} (edit)` }, { artist: "Someone else" }, { sourcePage: `${one.sourcePage}?x` },
      { licence: one.licence === "CC0-1.0" ? "PDM-1.0" : "CC0-1.0" }, { licenceEvidence: `${one.licenceEvidence} More.` },
    ] as const;
    for (const edit of edits) {
      const [field] = Object.keys(edit);
      expect(checkPack(real, [{ ...one, ...edit }, ...rest])).toEqual([`${one.id}: ${String(field)} differs from tracks.json`]);
    }
  });

  it("ships only CC0 songs, each with its licence sentence alone (the page's title of the song, no page text)", () => {
    for (const track of sourceTracks()) {
      expect(track.licence).toBe("CC0-1.0");
      expect(track.licenceEvidence.endsWith(` by ${track.artist} is licensed under a CC0 1.0 Universal License.`)).toBe(true);
      expect(track.licenceEvidence.startsWith(track.title.slice(0, 4))).toBe(true);
      expect(track.licenceEvidence).not.toMatch(/plays|Downloads|Favorites|Released|Link copied/);
    }
  });
});

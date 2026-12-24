// @vitest-environment jsdom
// What a cut keeps of its file's tags (media/cut/convert.ts): the texts and the raw tags that say whose the recording is
// (copyright line, ISRC), never the cover art or the other raw tags — a few seconds of a song must not weigh as much as
// its picture. The copying is the real one; the encoder's side is asked what
// it was told, because Node has no encoder.
import type * as Mediabunny from "mediabunny";
import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, type ConversionOptions, Input, type MetadataTags, Mp3OutputFormat, Mp4OutputFormat, Output } from "mediabunny";
import { afterEach, describe, expect, it, vi } from "vitest";
import { copyCutSound, copyPart, cutClip } from "../src/media/cut/convert.ts";
import { clipFile } from "./clip-files.ts";

vi.mock("mediabunny", async (original) => ({ ...(await original<typeof Mediabunny>()), canEncode: () => Promise.resolve(true) }));

const COVER_BYTES = 400_000;
const TAGS: MetadataTags = { title: "Mila Rodino", artist: "The choir", album: "Anthems", images: [{ data: new Uint8Array(COVER_BYTES).fill(7), mimeType: "image/jpeg", kind: "coverFront" }] };

/** A sound with a title, an artist and a cover, as a song from a shop has. */
async function withCover(file: File, isMp3: boolean, tags: MetadataTags = TAGS): Promise<File> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  const target = new BufferTarget();
  const output = new Output({ format: isMp3 ? new Mp3OutputFormat() : new Mp4OutputFormat(), target });
  const conversion = await Conversion.init({ input, output, copy: { mode: "forced", shiftTolerance: isMp3 ? Infinity : 0 }, tags });
  await conversion.execute();
  input.dispose();
  return new File([target.buffer ?? new ArrayBuffer(0)], file.name, { type: file.type });
}

async function tagsOf(blob: Blob): Promise<MetadataTags> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(blob) });
  try {
    return await input.getMetadataTags();
  } finally {
    input.dispose();
  }
}

const never = new AbortController().signal;

afterEach(() => { vi.restoreAllMocks(); });

describe("the tags of a cut", () => {
  it.each([["ten-seconds.mp3", "audio/mpeg", true], ["ten-seconds.m4a", "audio/mp4", false]] as const)("%s with a cover: the copied part leaves the cover behind and keeps the texts", async (name, mime, isMp3) => {
    const song = await withCover(clipFile(name, mime), isMp3);
    expect(song.size).toBeGreaterThan(COVER_BYTES);
    expect((await tagsOf(song)).images).toHaveLength(1);
    const part = await copyPart(song, { start: 2, end: 5 }, never);
    if (part === null) throw new Error("not copied");
    expect(part.size).toBeLessThan(clipFile(name, mime).size);
    const tags = await tagsOf(part);
    expect(tags.images ?? []).toEqual([]);
    expect(tags).toMatchObject({ title: "Mila Rodino", artist: "The choir", album: "Anthems" });
  });

  it("the music pack's songs keep their texts too, and lose a cover", async () => {
    const song = await withCover(clipFile("ten-seconds.m4a", "audio/mp4"), false);
    const start = await copyCutSound(song, 3, never);
    if (start === null) throw new Error("not copied");
    expect(start.size).toBeLessThan(COVER_BYTES / 2);
    const tags = await tagsOf(start);
    expect(tags.images ?? []).toEqual([]);
    expect(tags).toMatchObject({ title: "Mila Rodino", artist: "The choir" });
  });

  it("an encoded cut is told the same", async () => {
    const init = vi.spyOn(Conversion, "init").mockResolvedValue({ discardedTracks: [], isValid: false } as unknown as Conversion);
    await cutClip({ file: clipFile("ten-seconds.mp3", "audio/mpeg"), isVideo: false, start: 0, end: 3, maxHeight: null, level: "medium", maxBytes: 1e9, onProgress: () => undefined, signal: never });
    const options: ConversionOptions | undefined = init.mock.calls[0]?.[0];
    const { tags } = options ?? {};
    if (typeof tags !== "function") throw new Error("the cut passes its file's tags on as they are");
    expect(await tags({ ...TAGS, raw: { APIC: new Uint8Array(9) }, comment: "live" })).toEqual({ title: "Mila Rodino", artist: "The choir", album: "Anthems", comment: "live" });
  });

  // The legal review of 0.80.0 (lawyer point 5): the raw tags also say whose the recording is. Those words stay; the
  // rest of the raw tags — the cover among them — still goes.
  it("an MP3's copyright line and recording code (ISRC) stay in the copied part, and no other raw tag does", async () => {
    const song = await withCover(clipFile("ten-seconds.mp3", "audio/mpeg"), true, { ...TAGS, raw: { TCOP: "2026 The Choir Records", TSRC: "BGA012600001", TENC: "Some encoder", TXXX: { mood: "solemn" } } });
    expect((await tagsOf(song)).raw).toMatchObject({ TCOP: "2026 The Choir Records", TSRC: "BGA012600001", TENC: "Some encoder" });
    const part = await copyPart(song, { start: 2, end: 5 }, never);
    if (part === null) throw new Error("not copied");
    expect(part.size).toBeLessThan(clipFile("ten-seconds.mp3", "audio/mpeg").size);
    const { raw = {}, images = [], title } = await tagsOf(part);
    expect([raw["TCOP"], raw["TSRC"], title, images]).toEqual(["2026 The Choir Records", "BGA012600001", "Mila Rodino", []]);
    for (const dropped of ["TENC", "TXXX", "APIC"]) expect(raw[dropped], dropped).toBeUndefined();
  });

  it("an M4A's copyright line stays in the copied part and in a song of the music pack", async () => {
    const song = await withCover(clipFile("ten-seconds.m4a", "audio/mp4"), false, { ...TAGS, raw: { cprt: "2026 The Choir Records", "©too": "Some encoder" } });
    expect((await tagsOf(song)).raw).toMatchObject({ cprt: "2026 The Choir Records", "©too": "Some encoder" });
    for (const part of [await copyPart(song, { start: 2, end: 5 }, never), await copyCutSound(song, 3, never)]) {
      if (part === null) throw new Error("not copied");
      expect(part.size).toBeLessThan(COVER_BYTES / 2);
      const { raw = {}, images = [] } = await tagsOf(part);
      expect([raw["cprt"], raw["©too"], images]).toEqual(["2026 The Choir Records", undefined, []]);
    }
  });

  it("an encoded cut carries the copyright line of whatever file it was made of into the MP4; a code MP4 has no place for is left", async () => {
    const init = vi.spyOn(Conversion, "init").mockResolvedValue({ discardedTracks: [], isValid: false } as unknown as Conversion);
    await cutClip({ file: clipFile("ten-seconds.mp3", "audio/mpeg"), isVideo: false, start: 0, end: 3, maxHeight: null, level: "medium", maxBytes: 1e9, onProgress: () => undefined, signal: never });
    const options: ConversionOptions | undefined = init.mock.calls[0]?.[0];
    const { tags } = options ?? {};
    if (typeof tags !== "function") throw new Error("the cut passes its file's tags on as they are");
    const cover = new Uint8Array(9);
    // As an MP3, an Ogg or FLAC, a WAVE and an MP4 name it.
    expect(await tags({ title: "A", raw: { TCOP: "2026 Jane", TSRC: "BGA012600001", APIC: cover } })).toEqual({ title: "A", raw: { cprt: "2026 Jane" } });
    expect(await tags({ title: "A", raw: { COPYRIGHT: "2026 Jane", ISRC: "BGA012600001", vendor: "Lavf" } })).toEqual({ title: "A", raw: { cprt: "2026 Jane" } });
    expect(await tags({ raw: { ICOP: "2026 Jane", ISFT: "Audacity" } })).toEqual({ raw: { cprt: "2026 Jane" } });
    expect(await tags({ raw: { cprt: "2026 Jane", covr: cover } })).toEqual({ raw: { cprt: "2026 Jane" } });
    // Bytes, a list and an empty text are no line to keep.
    expect(await tags({ title: "A", raw: { TCOP: "", cprt: cover, COPYRIGHT: ["a", "b"] } })).toEqual({ title: "A" });
  });
});

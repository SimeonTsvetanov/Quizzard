// @vitest-environment jsdom
// What a cut keeps of its file's tags (media/cut/convert.ts): the texts, never the cover art or the raw tags — a few
// seconds of a song must not weigh as much as its picture. The copying is the real one; the encoder's side is asked what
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
async function withCover(file: File, isMp3: boolean): Promise<File> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  const target = new BufferTarget();
  const output = new Output({ format: isMp3 ? new Mp3OutputFormat() : new Mp4OutputFormat(), target });
  const conversion = await Conversion.init({ input, output, copy: { mode: "forced", shiftTolerance: isMp3 ? Infinity : 0 }, tags: TAGS });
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
});

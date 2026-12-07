// Quizmage's own music (DECISIONS 2026-12-02), storing what was downloaded: all songs or none — a song that cannot be
// stored takes back those stored before it, from storage and from the open quiz's files — and a song whose cutting
// code cannot be loaded is kept whole instead of failing the download (review of 0.46.0, findings 6 and 7).
import type { MediaEntry } from "@simeonts/quizzard-quiz-core";
import { describe, expect, it, vi } from "vitest";
import { type Taken, songPiece, storeAll } from "../src/media/pack.ts";
import { PackError } from "../src/media/pack-download.ts";
import { createMediaUrls } from "../src/media/urls.ts";
import type { QuizStore } from "../src/storage/store.ts";

// The cutting code as a chunk that cannot be loaded (a deploy meanwhile, no connection).
vi.mock("../src/media/cut/convert.ts", () => {
  throw new TypeError("Failed to fetch dynamically imported module");
});

const taken = (id: string): Taken => ({ entry: { id, type: "audio", mime: "audio/mp4", name: `${id}.m4a`, bytes: 3 } satisfies MediaEntry, blob: new Blob([new Uint8Array([1, 2, 3])]) });

/** A store whose `putMedia` fails at the given call, and that records what is kept and deleted. */
function storeFailingAt(call: number): { readonly store: QuizStore; readonly kept: Set<string>; readonly deleted: string[] } {
  const kept = new Set<string>();
  const deleted: string[] = [];
  let calls = 0;
  const store = {
    putMedia: (_quizId: string, id: string) => {
      calls += 1;
      if (calls === call) return Promise.reject(new DOMException("full", "QuotaExceededError"));
      kept.add(id);
      return Promise.resolve();
    },
    deleteMedia: (_quizId: string, ids: readonly string[]) => {
      deleted.push(...ids);
      for (const id of ids) kept.delete(id);
      return Promise.resolve();
    },
  } as unknown as QuizStore;
  return { store, kept, deleted };
}

describe("storing Quizmage's music", () => {
  it("stores every song and holds it for the open quiz", async () => {
    const { store, kept } = storeFailingAt(0);
    const media = createMediaUrls();
    await storeAll({ store, media }, "quiz", [taken("a"), taken("b")]);
    expect([...kept]).toEqual(["a", "b"]);
    expect(media.url("a")).not.toBeNull();
    expect(media.url("b")).not.toBeNull();
    media.release();
  });

  it("a song that cannot be stored takes back those stored before it: nothing is left half-added", async () => {
    const { store, kept, deleted } = storeFailingAt(3);
    const media = createMediaUrls();
    const failure = await storeAll({ store, media }, "quiz", [taken("a"), taken("b"), taken("c"), taken("d")]).then(() => null, (error: unknown) => error);
    expect(failure).toBeInstanceOf(PackError);
    expect((failure as PackError).code).toBe("PACK_FAILED");
    expect([...kept]).toEqual([]);
    expect(deleted).toEqual(["a", "b", "c"]);
    for (const id of ["a", "b", "c", "d"]) expect(media.url(id)).toBeNull();
  });
});

describe("the piece of a pack song", () => {
  const song = new Blob([new Uint8Array([1, 2, 3])]);

  it("is the whole song when nothing is to be cut, and also when the cutting code cannot be loaded", async () => {
    const signal = new AbortController().signal;
    expect(await songPiece(song, null, signal)).toBe(song);
    expect(await songPiece(song, 30, signal)).toBe(song);
  });

  it("is a cancelled download when Cancel stopped it", async () => {
    const stop = new AbortController();
    stop.abort();
    const failure = await songPiece(song, 30, stop.signal).then(() => null, (error: unknown) => error);
    expect((failure as PackError).code).toBe("PACK_CANCELLED");
  });
});

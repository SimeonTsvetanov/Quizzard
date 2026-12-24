// @vitest-environment jsdom
// The one fetch of the pictures and the free clips (screens/ai/pictures/net.ts): "offline" when there is no connection,
// "busy" when the source asks to wait — also when Wikimedia does so without the header that lets a page read it (agents
// media PLAN MD-07; docs/agents/STACK.md, "Media").
import type { PendingPicture } from "@simeonts/quizzard-quiz-core/draft";
import { describe, expect, it, vi } from "vitest";
import { fetchPictures } from "../src/screens/ai/pictures.ts";
import { SourceUnreachable, get, isWikimedia } from "../src/screens/ai/pictures/net.ts";
import { failed, refusedUnread, wikimedia } from "./wikimedia.ts";

const API = "https://commons.wikimedia.org/w/api.php?action=query";
const PARIS: PendingPicture = { id: "p1", ref: { from: "file", title: "File:Paris.jpg" }, path: "rounds[0].questions[0].picture", place: { round: 1, question: 1 } };

/** What a fetch of the address is told. */
async function reasonOf(address: string): Promise<string> {
  const error: unknown = await get(address, new AbortController().signal).catch((thrown: unknown) => thrown);
  return error instanceof SourceUnreachable ? error.reason : String(error);
}

const pictures = (): ReturnType<typeof fetchPictures> => fetchPictures([PARIS], 0, new AbortController().signal, () => undefined);

describe("a fetch that failed", () => {
  it("is \"busy\" when Wikimedia answers after all: it refused, and the page may not read that", async () => {
    const asked = wikimedia({ "commons.wikimedia.org": refusedUnread });
    expect(await reasonOf(API)).toBe("busy");
    // One more request, and only its head.
    expect(asked.map(({ url, method }) => [url.href, method])).toEqual([[API, "GET"], [API, "HEAD"]]);
  });

  it("is \"offline\" when nobody answers, or the device says it has no connection — then nothing more is asked", async () => {
    const asked = wikimedia({ "commons.wikimedia.org": failed });
    expect(await reasonOf(API)).toBe("offline");
    expect(asked).toHaveLength(2);
    vi.stubGlobal("navigator", { onLine: false });
    const later = wikimedia({ "commons.wikimedia.org": refusedUnread });
    expect(await reasonOf(API)).toBe("offline");
    expect(later).toHaveLength(1);
  });

  it("of another source is told as before: \"offline\", with nothing more asked", async () => {
    const asked = wikimedia({ "flagcdn.com": refusedUnread });
    expect(await reasonOf("https://flagcdn.com/en/codes.json")).toBe("offline");
    expect(asked).toHaveLength(1);
  });

  it("ends as stopped when nobody waits any more", async () => {
    wikimedia({ "commons.wikimedia.org": refusedUnread });
    const stop = new AbortController();
    stop.abort();
    await expect(get(API, stop.signal)).rejects.toMatchObject({ name: "AbortError" });
  });
});

it("a refusal that can be read is \"busy\", as before", async () => {
  const asked = wikimedia({ "commons.wikimedia.org": () => new Response(null, { status: 429 }) });
  expect(await reasonOf(API)).toBe("busy");
  expect(asked).toHaveLength(1);
});

describe("the pictures of a draft", () => {
  it("are \"busy\" when Wikimedia refuses, \"offline\" without a connection", async () => {
    wikimedia({ "commons.wikimedia.org": refusedUnread });
    expect(await pictures()).toEqual({ ok: false, reason: "busy" });
    wikimedia({});
    expect(await pictures()).toEqual({ ok: false, reason: "offline" });
  });
});

it("only Wikimedia's own addresses count as its own", () => {
  for (const address of ["https://upload.wikimedia.org/a.mp3", "https://de.wikipedia.org/", "https://www.wikidata.org/w/api.php"]) expect(isWikimedia(address), address).toBe(true);
  for (const address of ["https://wikimedia.org.example/a.mp3", "https://notwikimedia.org/a.mp3", "https://evil.example/upload.wikimedia.org", "https://upload.wikimedia.org@evil.example/a.mp3", "http://upload.wikimedia.org/a.mp3", "//upload.wikimedia.org/a.mp3", "file:///a.mp3", ""]) {
    expect(isWikimedia(address), address).toBe(false);
  }
});

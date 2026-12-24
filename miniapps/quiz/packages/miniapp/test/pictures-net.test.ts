// @vitest-environment jsdom
// The one fetch of the pictures and the free clips (screens/ai/pictures/net.ts): "offline" when there is no connection,
// "busy" when the source asks to wait — also when Wikimedia does so without the header that lets a page read it (agents
// media PLAN MD-07; docs/agents/STACK.md, "Media").
import type { PendingPicture } from "@simeonts/quizzard-quiz-core/draft";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPictures } from "../src/screens/ai/pictures.ts";
import { lookUpFiles } from "../src/screens/ai/pictures/commons.ts";
import { AT_ONCE, PER_MINUTE, SourceUnreachable, creditLine, get, isWikimedia } from "../src/screens/ai/pictures/net.ts";
import { NO_SOUNDS, commonsApi, failed, refusedUnread, wikimedia } from "./wikimedia.ts";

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

describe("one limit for everything this page asks of Wikimedia (review B6)", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.resetModules();
  });

  /** A network whose every answer waits to be let go; a fresh copy of the module, whose count starts at nothing. */
  async function held(): Promise<{ readonly get: typeof get; readonly asked: () => number; readonly answer: (count?: number) => void }> {
    const waiting: (() => void)[] = [];
    let asked = 0;
    vi.stubGlobal("fetch", () => new Promise<Response>((resolve) => {
      asked += 1;
      waiting.push(() => { resolve(new Response("{}")); });
    }));
    vi.resetModules();
    const fresh = await import("../src/screens/ai/pictures/net.ts");
    return { get: fresh.get, asked: () => asked, answer: (count = waiting.length) => { for (const one of waiting.splice(0, count)) one(); } };
  }

  it("at most three requests run at once: the fourth starts when one has its answer", async () => {
    const net = await held();
    const signal = new AbortController().signal;
    const all = Array.from({ length: AT_ONCE + 2 }, (_, index) => net.get(`${API}&n=${String(index)}`, signal));
    await vi.waitFor(() => { expect(net.asked()).toBe(AT_ONCE); });
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    expect(net.asked()).toBe(AT_ONCE);
    net.answer(1);
    await vi.waitFor(() => { expect(net.asked()).toBe(AT_ONCE + 1); });
    net.answer();
    await vi.waitFor(() => { expect(net.asked()).toBe(AT_ONCE + 2); });
    net.answer();
    expect((await Promise.all(all)).every((response) => response.ok)).toBe(true);
  });

  it("at most 150 start within a minute: the next waits until the minute has room, and a wait ends with its signal", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const net = await held();
    const signal = new AbortController().signal;
    for (let index = 0; index < PER_MINUTE; index += 1) {
      const one = net.get(`${API}&n=${String(index)}`, signal);
      await vi.advanceTimersByTimeAsync(1);
      net.answer();
      await one;
    }
    expect(net.asked()).toBe(PER_MINUTE);
    const given = new AbortController();
    const up = net.get(`${API}&n=given-up`, given.signal).catch((error: unknown) => (error instanceof Error ? error.name : "other"));
    const next = net.get(`${API}&n=next`, signal);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(net.asked()).toBe(PER_MINUTE);
    given.abort();
    expect(await up).toBe("AbortError");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(net.asked()).toBe(PER_MINUTE + 1);
    net.answer();
    expect((await next).ok).toBe(true);
  });

  it("another host is not Wikimedia's business", async () => {
    const net = await held();
    const signal = new AbortController().signal;
    const all = Array.from({ length: AT_ONCE + 2 }, (_, index) => net.get(`https://example.org/${String(index)}`, signal));
    await vi.waitFor(() => { expect(net.asked()).toBe(AT_ONCE + 2); });
    net.answer();
    await Promise.all(all);
  });
});

describe("a credit line (legal review of 0.80.0, point 3)", () => {
  const LICENCE = "CC BY-SA 4.0";
  const SOURCE = "Wikimedia Commons";

  it("is its parts, the empty ones left out", () => {
    expect(creditLine(["Jane Doe"], [LICENCE, SOURCE])).toBe("Jane Doe · CC BY-SA 4.0 · Wikimedia Commons");
    expect(creditLine([""], [LICENCE, SOURCE])).toBe("CC BY-SA 4.0 · Wikimedia Commons");
    expect(creditLine(["Georges Seurat", "A Sunday on La Grande Jatte"], ["Art Institute of Chicago · CC0"])).toBe("Georges Seurat · A Sunday on La Grande Jatte · Art Institute of Chicago · CC0");
  });

  it("that is too long loses the end of the author's name, never the licence or the source", () => {
    const line = creditLine([`${"A very long list of authors, ".repeat(8)}and Jane Doe`], [LICENCE, SOURCE]);
    // A space before the "…" is not kept, so the line may be one short of 140.
    expect([139, 140]).toContain(line.length);
    expect(line.endsWith("… · CC BY-SA 4.0 · Wikimedia Commons")).toBe(true);
    expect(line.startsWith("A very long list of authors, A very long")).toBe(true);
    // Exactly a line long: nothing is cut.
    const fits = "x".repeat(140 - " · CC BY-SA 4.0 · Wikimedia Commons".length);
    expect(creditLine([fits], [LICENCE, SOURCE])).toBe(`${fits} · CC BY-SA 4.0 · Wikimedia Commons`);
    expect(creditLine([`${fits}y`], [LICENCE, SOURCE])).toBe(`${fits.slice(0, -1)}… · CC BY-SA 4.0 · Wikimedia Commons`);
  });

  it("with a licence as long as a line keeps that licence whole, and gives the name up", () => {
    const licence = `Licence ${"L".repeat(140)}`;
    expect(creditLine(["Jane Doe"], [licence, SOURCE])).toBe(`${licence} · Wikimedia Commons`);
  });

  it("of an artwork is cut in its title, with the museum and its licence whole", () => {
    const line = creditLine(["Georges Seurat", "T".repeat(200)], ["Art Institute of Chicago · CC0"]);
    expect(line).toHaveLength(140);
    expect(line.startsWith("Georges Seurat · TTT")).toBe(true);
    expect(line.endsWith("… · Art Institute of Chicago · CC0")).toBe(true);
  });
});

describe("a picture on Commons (legal review of 0.80.0, point 9)", () => {
  const picture = (licence?: string): object => ({ ...NO_SOUNDS.picture, thumburl: "https://upload.wikimedia.org/thumb/Paris.jpg", extmetadata: { Artist: { value: "Jane Doe" }, ...(licence === undefined ? {} : { LicenseShortName: { value: licence } }) } });
  const found = async (info: object): Promise<unknown> => {
    wikimedia({ "commons.wikimedia.org": commonsApi({ "File:Paris.jpg": info }) });
    return (await lookUpFiles(["File:Paris.jpg"], new AbortController().signal)).get("File:Paris.jpg");
  };

  it("is taken with its author and its licence", async () => {
    expect(await found(picture("CC BY 2.0"))).toEqual({ url: "https://upload.wikimedia.org/thumb/Paris.jpg", credit: "Jane Doe · CC BY 2.0 · Wikimedia Commons" });
    expect(await found(picture("Public domain"))).toMatchObject({ credit: "Jane Doe · Public domain · Wikimedia Commons" });
  });

  it.each([["no licence named", undefined], ["an empty licence", ""], ["not for money (NC)", "CC BY-NC 2.0"], ["no changes (ND)", "CC BY-ND 4.0"], ["neither", "CC BY-NC-ND 3.0"]])("with %s counts as not there", async (_, licence) => {
    expect(await found(picture(licence))).toBe("missing");
  });
});

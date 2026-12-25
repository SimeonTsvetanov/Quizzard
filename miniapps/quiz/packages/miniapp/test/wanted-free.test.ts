// @vitest-environment jsdom
// The free clip of a wanted file (wanted/free.ts, free-lookup.ts; agents media SPEC §6, PLAN MD-07): found on Commons —
// by its name or through an article's Wikidata item —, fetched as an MP3, cut to the part asked for and put in the place
// with its credit; else noted, and the person is asked. Wikimedia is a stand-in (wikimedia.ts); the cut is the real one.
import { type MediaEntry, type Question, editQuestion } from "@simeonts/quizzard-quiz-core";
import { type WantedFile, clearWanted, setWanted } from "@simeonts/quizzard-quiz-core/wanted";
import { describe, expect, it, vi } from "vitest";
import { type FreeResult, fillFree } from "../src/wanted/free.ts";
import { DOWNLOAD_MAX_MS } from "../src/wanted/free-fetch.ts";
import { lookUpClips } from "../src/wanted/free-lookup.ts";
import { type FakeApp, fakeApp, pubNight } from "./agent-app.ts";
import { clipFile } from "./clip-files.ts";
import { type Asked, type HostAnswer, MP3_COPY, MP3_ORIGINAL, MP3_SOUND, NOT_READY, NO_SOUNDS, OGG_SOUND, commonsApi, failed, refusedUnread, wikimedia } from "./wikimedia.ts";

vi.mock("../src/media/clip.ts", async () => ({ prepareClip: (await import("./clip-files.ts")).tried }));

const MB = 1024 * 1024;
const CREDIT = "Jane Doe · CC BY-SA 4.0 · Wikimedia Commons";
const RODINO = "File:Mila Rodino.ogg";
const ANTHEM: WantedFile = { type: "audio", what: "The anthem of Bulgaria", from: 2, to: 5, free: { file: RODINO } };

/** Ten seconds of MP3, `times` over. */
async function mp3(times = 1): Promise<Uint8Array<ArrayBuffer>> {
  const one = new Uint8Array(await clipFile("ten-seconds.mp3", "audio/mpeg").arrayBuffer());
  const all = new Uint8Array(one.length * times);
  for (let index = 0; index < times; index += 1) all.set(one, index * one.length);
  return all;
}

/** Commons with files, and the host its bytes come from. */
async function commons(files: Readonly<Record<string, object>>, bytes?: Uint8Array<ArrayBuffer>, more: Readonly<Record<string, HostAnswer>> = {}): Promise<Asked[]> {
  const body = bytes ?? (await mp3());
  return wikimedia({ "commons.wikimedia.org": commonsApi(files), "upload.wikimedia.org": () => new Response(body, { headers: { "content-type": "audio/mpeg", "content-length": String(body.length) } }), ...more });
}

interface Slot {
  readonly fake: FakeApp;
  readonly question: () => Question;
  readonly fill: (signal?: AbortSignal) => Promise<FreeResult>;
  /** The files put on the device, by id. */
  readonly stored: Map<string, Blob>;
}

/** The creator on a quiz whose first question waits for a file. */
function waiting(wanted: WantedFile = ANTHEM): Slot {
  const fake = fakeApp();
  Object.assign(fake.app, { view: { hasAskedToKeep: true } });
  const quiz = pubNight(fake.env);
  const questionId = quiz.rounds[0]?.questions[0]?.id ?? "";
  fake.app.current = { quiz: setWanted(quiz, questionId, "question", wanted, fake.env), media: [] };
  const stored = new Map<string, Blob>(); // the fake database cannot hold jsdom's Blobs
  vi.spyOn(fake.store, "putMedia").mockImplementation((_quizId, id, blob) => {
    stored.set(id, blob);
    return Promise.resolve();
  });
  const question = (): Question => {
    const found = fake.app.current?.quiz.rounds[0]?.questions[0];
    if (!found) throw new Error("no question");
    return found;
  };
  return { fake, question, stored, fill: (signal) => fillFree({ app: fake.app, questionId, place: "question", ...(signal ? { signal } : {}) }) };
}

/** A host that never answers; the request ends when its signal does. */
const never = ((_url: URL, init: RequestInit | undefined) => new Promise<Response>((_resolve, reject) => {
  init?.signal?.addEventListener("abort", () => { reject(new DOMException("Aborted", "AbortError")); });
})) as unknown as HostAnswer; // because a host answers at once everywhere else: the stand-in for fetch takes a promise as well

/** The entry a fill made; the test fails when there is none. */
function entryOf(result: FreeResult): MediaEntry {
  if (!result.ok) throw new Error(`not filled: ${result.reason}`);
  return result.entry;
}

/** Edits the open quiz while something is on its way, as the person would. */
const meanwhile = ({ fake: { app } }: Slot, edit: (quiz: NonNullable<typeof app.current>["quiz"]) => typeof quiz): void => {
  if (app.current) app.change(edit(app.current.quiz));
};

describe("a sound on Commons", () => {
  it("is fetched as the MP3 Commons made of it, cut to the part that was asked for, and credited", async () => {
    const slot = waiting();
    const asked = await commons({ [RODINO]: OGG_SOUND });
    const result = await slot.fill();
    const entry = entryOf(result);
    expect(entry).toMatchObject({ type: "audio", mime: "audio/mpeg", name: "Mila Rodino.mp3", credit: CREDIT, source: { name: "Mila Rodino.ogg", from: 2, to: 5, commons: RODINO } });
    expect(entry.source?.seconds).toBeCloseTo(10, 1);
    expect(entry.seconds).toBeGreaterThanOrEqual(2.9);
    expect(entry.seconds).toBeLessThanOrEqual(3.35);
    expect(result).toMatchObject({ note: null, text: null, isFirstMinute: false });
    expect(slot.question()).toMatchObject({ kind: "audio", media: { id: entry.id } });
    expect(slot.question().wanted).toBeUndefined();
    expect([...slot.stored.keys()]).toEqual([entry.id]);
    expect(asked.map(({ url }) => url.href.split("?")[0])).toEqual(["https://commons.wikimedia.org/w/api.php", MP3_COPY]);
    expect(Object.fromEntries(asked[0]?.url.searchParams ?? [])).toMatchObject({ prop: "videoinfo", viprop: "url|mime|mediatype|size|derivatives|extmetadata", origin: "*", titles: RODINO });
  });

  it("that is an MP3 itself is taken as it is: Commons makes no MP3 of it", async () => {
    const asked = await commons({ "File:Speech.mp3": MP3_SOUND });
    const entry = entryOf(await waiting({ ...ANTHEM, free: { file: "File:Speech.mp3" } }).fill());
    expect(entry).toMatchObject({ name: "Speech.mp3", source: { name: "Speech.mp3", commons: "File:Speech.mp3" } });
    expect(asked[1]?.url.href).toBe(MP3_ORIGINAL);
  });

  it("with no part asked for goes in whole, and still says where it is from", async () => {
    const bytes = await mp3();
    await commons({ [RODINO]: OGG_SOUND }, bytes);
    const result = await waiting({ type: "audio", what: "The anthem", free: { file: RODINO } }).fill();
    expect(entryOf(result)).toMatchObject({ bytes: bytes.length, credit: CREDIT, source: { name: "Mila Rodino.ogg", seconds: 10.03, from: 0, to: 10.03, commons: RODINO } });
    expect(result).toMatchObject({ isFirstMinute: false });
  });

  it("longer than 3 minutes with no part asked for gives its first minute, and says so", async () => {
    await commons({ [RODINO]: { ...OGG_SOUND, duration: undefined } }, await mp3(19));
    const result = await waiting({ type: "audio", what: "The anthem", free: { file: RODINO } }).fill();
    expect(result).toMatchObject({ ok: true, isFirstMinute: true, note: null });
    expect(entryOf(result).source).toMatchObject({ from: 0, to: 60 });
    // Nobody watched it come in: the note stays with the file, for the row and for an assistant's reading (review A7).
    expect(result).toMatchObject({ text: "Only the first minute of the free clip was taken.", entry: { source: { note: "first-minute" } } });
    expect(Math.abs((entryOf(result).seconds ?? 0) - 60)).toBeLessThan(0.4);
  });

  it("of 3 minutes and less stays whole, and so does a long one whose end was asked for", async () => {
    await commons({ [RODINO]: { ...OGG_SOUND, duration: 180 } });
    expect(await waiting({ type: "audio", what: "The anthem", free: { file: RODINO } }).fill()).toMatchObject({ isFirstMinute: false, entry: { source: { to: 180 } } });
    await commons({ [RODINO]: { ...OGG_SOUND, duration: undefined } }, await mp3(19));
    expect(await waiting({ type: "audio", what: "The anthem", to: 90, free: { file: RODINO } }).fill()).toMatchObject({ isFirstMinute: false, entry: { source: { from: 0, to: 90 } } });
  });
});

describe("a clip named by an article", () => {
  const claim = (value: unknown, rank = "normal", qualifiers?: object): object => ({ rank, mainsnak: { snaktype: "value", datavalue: { value } }, ...(qualifiers ? { qualifiers } : {}) });
  const item = (id: string): object => ({ "entity-type": "item", "numeric-id": Number(id.slice(1)), id });
  const wikipedia = (title: string, id: string): HostAnswer => () => Response.json({ query: { pages: [{ pageid: 1, ns: 0, title, pageprops: { wikibase_item: id } }] } });
  const wikidata = (entities: Readonly<Record<string, object>>): HostAnswer => (url) => {
    const id = url.searchParams.get("ids") ?? "";
    return Response.json({ entities: { [id]: { id, claims: entities[id] ?? {} } }, success: 1 });
  };

  it("an anthem: the country's item names the song, the song's item its sound — the one that holds now", async () => {
    const asked = await commons({ [RODINO]: OGG_SOUND }, undefined, {
      "bg.wikipedia.org": wikipedia("България", "Q219"),
      "www.wikidata.org": wikidata({ Q219: { P85: [claim(item("Q1"), "normal", { P582: [{ datavalue: { value: { time: "+1944-00-00T00:00:00Z" } } }] }), claim(item("Q213828"))] }, Q213828: { P51: [claim("Old.ogg", "deprecated"), claim("Mila Rodino.ogg")] } }),
    });
    const slot = waiting({ ...ANTHEM, free: { wiki: "bg", of: "България", play: "anthem" } });
    expect(entryOf(await slot.fill())).toMatchObject({ credit: CREDIT, source: { commons: RODINO } });
    expect(asked.map(({ url }) => url.hostname)).toEqual(["bg.wikipedia.org", "www.wikidata.org", "www.wikidata.org", "commons.wikimedia.org", "upload.wikimedia.org"]);
  });

  it.each([["audio", "P51"], ["voice", "P990"], ["pronunciation", "P443"]])("%s: %s of the article's item", async (play, property) => {
    await commons({ [RODINO]: OGG_SOUND }, undefined, { "en.wikipedia.org": wikipedia("Bulgaria", "Q219"), "www.wikidata.org": wikidata({ Q219: { [property]: [claim("Mila_Rodino.ogg")] } }) });
    expect(await waiting({ ...ANTHEM, free: { wiki: "en", of: "Bulgaria", play } }).fill()).toMatchObject({ ok: true });
  });

  it("an item without such a sound, and an article that is not there: not found", async () => {
    for (const page of [wikipedia("Bulgaria", "Q219"), () => Response.json({ query: { pages: [{ ns: 0, title: "Bulgaria", missing: true }] } })]) {
      await commons({}, undefined, { "en.wikipedia.org": page, "www.wikidata.org": wikidata({}) });
      const slot = waiting({ ...ANTHEM, free: { wiki: "en", of: "Bulgaria", play: "anthem" } });
      expect(await slot.fill()).toEqual({ ok: false, reason: "not-found" });
      expect(slot.question().wanted).toMatchObject({ freeState: "not-found" });
    }
  });
});

describe("a clip that cannot be had is the person's to add", () => {
  it.each<[string, object | undefined, string]>([
    ["no such file", undefined, "not-found"],
    ["a picture", NO_SOUNDS.picture, "not-found"],
    ["a film", NO_SOUNDS.film, "not-found"],
    ["MIDI", NO_SOUNDS.midi, "not-found"],
    ["a sound without an MP3 yet", NOT_READY, "cannot-convert"],
    ["an MP3 over 30 MB", { ...MP3_SOUND, size: 30 * MB + 1 }, "too-big"],
    ["a copy that is not on Wikimedia's own address", { ...OGG_SOUND, derivatives: [{ src: "https://evil.example/a.mp3", type: "audio/mpeg", transcodekey: "mp3" }] }, "cannot-convert"],
    ["an answer of another shape", { mime: 7, derivatives: [null, 7, {}] }, "not-found"],
    // The legal review of 0.80.0, point 9: only a sound whose licence is named and lets it be played anywhere and cut is free.
    ["a sound whose licence Commons does not name", { ...OGG_SOUND, extmetadata: { Artist: { value: "Jane Doe" } } }, "not-found"],
    ["a sound with an empty licence", { ...OGG_SOUND, extmetadata: { Artist: { value: "Jane Doe" }, LicenseShortName: { value: " " } } }, "not-found"],
    ["a sound that may not be used for money (NC)", { ...OGG_SOUND, extmetadata: { LicenseShortName: { value: "CC BY-NC-SA 3.0" } } }, "not-found"],
    ["a sound that may not be changed, so not cut (ND)", { ...MP3_SOUND, extmetadata: { LicenseShortName: { value: "CC BY-ND 2.0" } } }, "not-found"],
  ])("%s: nothing is downloaded, and why is noted on the wait", async (_, info, reason) => {
    const slot = waiting();
    const asked = await commons(info ? { [RODINO]: info } : {});
    expect(await slot.fill()).toEqual({ ok: false, reason });
    expect(slot.question()).toMatchObject({ kind: "audio", wanted: { ...ANTHEM, freeState: reason } });
    expect(slot.question().media).toBeUndefined();
    expect(asked).toHaveLength(1);
    expect(slot.stored.size).toBe(0);
  });

  it("a copy over 30 MB is left at its announced size, and one that announces none as soon as it is past it", async () => {
    let pulled = 0;
    const endless = (): ReadableStream<Uint8Array> => new ReadableStream({ pull(controller) { pulled += 1; controller.enqueue(new Uint8Array(MB)); } });
    for (const [headers, most] of [[{ "content-length": String(31 * MB) }, 2], [{}, 34]] as const) {
      pulled = 0;
      const slot = waiting();
      await commons({ [RODINO]: OGG_SOUND }, undefined, { "upload.wikimedia.org": () => new Response(endless(), { headers }) });
      expect(await slot.fill()).toEqual({ ok: false, reason: "too-big" });
      expect(pulled).toBeLessThanOrEqual(most);
      expect(slot.question().wanted).toMatchObject({ freeState: "too-big" });
    }
  });

  it("a sound that ends before the part starts (said with its length: review A5), a file that is gone and bytes that are no sound", async () => {
    for (const [wanted, upload, reason, more] of [
      [{ ...ANTHEM, from: 30, to: 40 }, undefined, "too-short", { seconds: 10 }],
      [ANTHEM, () => new Response("Not found", { status: 404 }), "not-found", {}],
      [ANTHEM, () => new Response("Gone", { status: 410 }), "not-found", {}],
      [ANTHEM, () => new Response("<html>"), "cannot-convert", {}],
    ] as const) {
      const slot = waiting(wanted);
      await commons({ [RODINO]: OGG_SOUND }, undefined, upload ? { "upload.wikimedia.org": upload } : {});
      const result = await slot.fill();
      expect(result).toMatchObject({ ok: false, reason });
      if ("seconds" in more) expect(result).toMatchObject({ seconds: expect.closeTo(more.seconds, 0) as number });
      expect(slot.question().wanted).toMatchObject({ freeState: reason });
    }
  });

  it("a film in a browser that has no encoders is not even asked about: it would have to be converted (wanted-film.test.ts)", async () => {
    const asked = await commons({});
    const slot = waiting({ type: "video", what: "The rocket", free: { file: "File:Rocket.webm" } });
    expect(await slot.fill()).toEqual({ ok: false, reason: "cannot-convert" });
    expect(asked).toEqual([]);
  });
});

describe("what is not the clip's fault changes nothing in the quiz: it can be tried later", () => {
  const unchanged = async (reason: string, more: Readonly<Record<string, HostAnswer>>): Promise<void> => {
    const slot = waiting();
    await commons({ [RODINO]: OGG_SOUND }, undefined, more);
    const before = slot.question();
    expect(await slot.fill()).toEqual({ ok: false, reason });
    expect(slot.question()).toBe(before);
    expect(slot.stored.size).toBe(0);
  };

  it("Wikimedia asks to wait: busy — for the question and for the file, readable or not", async () => {
    await unchanged("busy", { "commons.wikimedia.org": refusedUnread });
    await unchanged("busy", { "commons.wikimedia.org": () => new Response(null, { status: 429 }) });
    await unchanged("busy", { "upload.wikimedia.org": () => new Response(null, { status: 429 }) });
    // An API answer that is only an error does not mean that there is no such file.
    await unchanged("busy", { "commons.wikimedia.org": () => Response.json({ error: { code: "maxlag", info: "Waiting" } }) });
  });

  it("no connection: offline", async () => {
    await unchanged("offline", { "commons.wikimedia.org": failed });
  });

  it("the connection breaks off while the file comes", async () => {
    await unchanged("busy", { "upload.wikimedia.org": () => new Response(new ReadableStream({ pull(controller) { controller.error(new TypeError("network error")); } })) });
  });

  it("this device has no room", async () => {
    const slot = waiting();
    vi.spyOn(slot.fake.store, "putMedia").mockRejectedValue(new DOMException("full", "QuotaExceededError"));
    await commons({ [RODINO]: OGG_SOUND });
    expect(await slot.fill()).toEqual({ ok: false, reason: "space" });
    expect(slot.question().wanted).toEqual(ANTHEM);
  });

  it("a storage that breaks for another reason is not \"no room\": failed, and reported (review A6)", async () => {
    const slot = waiting();
    const broken = new Error("the database went away");
    const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(slot.fake.store, "putMedia").mockRejectedValue(broken);
    await commons({ [RODINO]: OGG_SOUND });
    expect(await slot.fill()).toEqual({ ok: false, reason: "failed" });
    expect(report).toHaveBeenCalledWith(expect.any(String), broken);
    expect(slot.question().wanted).toEqual(ANTHEM);
  });

  it("a full quiz is not a clip that is too big: it waits, and the quiz says so (review A3)", async () => {
    const slot = waiting();
    const { app } = slot.fake;
    const big: MediaEntry = { id: "big", type: "video", mime: "video/mp4", name: "film.mp4", bytes: 250 * MB - 10, seconds: 60 };
    const first = app.current?.quiz.rounds[0]?.questions[1]?.id ?? "";
    if (app.current) app.current = { quiz: editQuestion(app.current.quiz, first, { answerMedia: { id: "big" } }), media: [big] };
    await commons({ [RODINO]: OGG_SOUND });
    expect(await slot.fill()).toEqual({ ok: false, reason: "quiz-full" });
    expect(slot.question().wanted).toEqual(ANTHEM);
  });

  it("a file Wikimedia refuses to hand out (403) is not a file that does not exist: busy, reported, tried later (review A5)", async () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await unchanged("busy", { "upload.wikimedia.org": () => new Response("Forbidden", { status: 403 }) });
    expect(report).toHaveBeenCalledWith(expect.any(String), 403);
  });

  it("a download that never ends is given up after two minutes: busy (review B6)", async () => {
    vi.useFakeTimers();
    try {
      const slot = waiting();
      await commons({ [RODINO]: OGG_SOUND }, undefined, { "upload.wikimedia.org": never });
      const filled = slot.fill();
      await vi.advanceTimersByTimeAsync(DOWNLOAD_MAX_MS.audio + 10_000);
      expect(await filled).toEqual({ ok: false, reason: "busy" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("a device with little room downloads nothing (review B5)", async () => {
    const slot = waiting();
    const asked = await commons({ [RODINO]: OGG_SOUND });
    vi.stubGlobal("navigator", { onLine: true, storage: { estimate: () => Promise.resolve({ quota: 100 * MB, usage: 0 }) } });
    try {
      expect(await slot.fill()).toEqual({ ok: false, reason: "space" });
      expect(asked.filter(({ url }) => url.hostname === "upload.wikimedia.org")).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("stopped, before it began and in the middle", async () => {
    const slot = waiting();
    const stop = new AbortController();
    await commons({ [RODINO]: OGG_SOUND }, undefined, { "upload.wikimedia.org": () => { stop.abort(); return new Response(null, { status: 404 }); } });
    expect(await slot.fill(stop.signal)).toEqual({ ok: false, reason: "stopped" });
    expect(await slot.fill(stop.signal)).toEqual({ ok: false, reason: "stopped" });
    expect(slot.question().wanted).toEqual(ANTHEM);
  });
});

describe("the quiz moved on while the clip was fetched", () => {
  /** Runs `edit` when the file is asked for. */
  const during = async (slot: Slot, edit: () => void): Promise<FreeResult> => {
    const body = await mp3();
    await commons({ [RODINO]: OGG_SOUND }, undefined, { "upload.wikimedia.org": () => { edit(); return new Response(body); } });
    return slot.fill();
  };

  it("the person's own file stays, and the free clip leaves nothing behind", async () => {
    const slot = waiting();
    const forget = vi.spyOn(slot.fake.store, "deleteMedia").mockResolvedValue(undefined);
    const result = await during(slot, () => { meanwhile(slot, (quiz) => editQuestion(quiz, slot.question().id, { media: { id: "mine" } })); });
    expect(result).toEqual({ ok: false, reason: "gone" });
    expect(slot.question()).toMatchObject({ media: { id: "mine" } });
    expect(forget).toHaveBeenCalledExactlyOnceWith(expect.any(String), [...slot.stored.keys()]);
  });

  it("another file is asked for, none is, or another quiz is open: this clip is not the answer", async () => {
    const slot = waiting();
    vi.spyOn(slot.fake.store, "deleteMedia").mockResolvedValue(undefined);
    const next: WantedFile = { type: "audio", what: "Shumi Maritsa" };
    expect(await during(slot, () => { meanwhile(slot, (quiz) => setWanted(quiz, slot.question().id, "question", next, slot.fake.env)); })).toEqual({ ok: false, reason: "changed" });
    expect(slot.question()).toMatchObject({ wanted: next });

    const cleared = waiting();
    vi.spyOn(cleared.fake.store, "deleteMedia").mockResolvedValue(undefined);
    expect(await during(cleared, () => { meanwhile(cleared, (quiz) => clearWanted(quiz, cleared.question().id, "question")); })).toEqual({ ok: false, reason: "gone" });

    const left = waiting();
    const other = pubNight(left.fake.env, "Another");
    expect(await during(left, () => { left.fake.app.current = { quiz: other, media: [] }; })).toEqual({ ok: false, reason: "gone" });
    expect(left.fake.app.current?.quiz).toBe(other);
    expect(left.stored.size).toBe(0);
  });
});

it("a place that names no free clip is not tried", async () => {
  const asked = await commons({});
  expect(await waiting({ type: "audio", what: "The anthem" }).fill()).toEqual({ ok: false, reason: "gone" });
  expect(asked).toEqual([]);
});

describe("nothing but Wikimedia is ever asked, whatever an opened quiz file says (PLAN fence 5)", () => {
  it.each<[string, NonNullable<WantedFile["free"]>]>([
    ["a streaming site", { file: "https://youtube.com/watch?v=abc.mp3" }],
    ["an address on the home network", { file: "http://192.168.0.1/clip.mp3" }],
    ["the same without a scheme", { file: "192.168.0.1/clip.mp3" }],
    ["another host, scheme-relative", { file: "//evil.example/clip.mp3" }],
    ["a file of the device", { file: "file:///etc/clip.mp3" }],
    ["two titles in one", { file: "File:A.ogg|File:B.ogg" }],
    ["a host in the wiki", { wiki: "evil.example/", of: "Bulgaria", play: "anthem" }],
    ["a wiki that is not one of ours", { wiki: "fr", of: "Bulgarie", play: "anthem" }],
    ["an address as the article", { wiki: "en", of: "https://evil.example/Bulgaria", play: "anthem" }],
    ["a play a newer Quizmage added", { wiki: "en", of: "Bulgaria", play: "speech" }],
    ["a play that is a name every object has", { wiki: "en", of: "Bulgaria", play: "constructor" }],
  ])("%s: not found, and no request at all", async (_, free) => {
    const asked = await commons({});
    const slot = waiting({ ...ANTHEM, free });
    expect(await slot.fill()).toEqual({ ok: false, reason: "not-found" });
    expect(asked).toEqual([]);
    expect(slot.question().wanted).toMatchObject({ freeState: "not-found" });
  });
});

it("several titles are asked about in one question, and every one gets its answer by the name it was written with", async () => {
  const answer: HostAnswer = () => Response.json({ query: { normalized: [{ from: "File:mila_Rodino.ogg", to: RODINO }], pages: [{ title: RODINO, videoinfo: [OGG_SOUND] }, { title: "File:None.ogg", missing: true }] } });
  const asked = wikimedia({ "commons.wikimedia.org": answer });
  const found = await lookUpClips(["File:mila_Rodino.ogg", "File:None.ogg"], new AbortController().signal);
  expect(Object.fromEntries(found)).toEqual({ "File:mila_Rodino.ogg": { url: MP3_COPY, seconds: 10.03, credit: CREDIT }, "File:None.ogg": "missing" });
  expect(asked).toHaveLength(1);
});

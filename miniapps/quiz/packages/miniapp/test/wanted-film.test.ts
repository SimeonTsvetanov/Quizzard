// @vitest-environment jsdom
// The free film of a wanted file (wanted/free.ts, free-copy.ts, free-fetch.ts; agents media SPEC §6, PLAN MD-11): which of
// Commons' copies is fetched, that it becomes an MP4 or nothing, and that a browser which cannot make one downloads nothing.
// Wikimedia is a stand-in (wikimedia.ts), and so is the encoder, which Node and jsdom do not have: the real one runs in
// tests/e2e/quiz-free-film.spec.ts.
import type { Question } from "@simeonts/quizzard-quiz-core";
import { type WantedFile, setWanted } from "@simeonts/quizzard-quiz-core/wanted";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Convert from "../src/media/cut/convert.ts";
import { CONVERT_MAX_MS, type FreeResult, fillFree } from "../src/wanted/free.ts";
import { copyOf } from "../src/wanted/free-copy.ts";
import { DOWNLOAD_MAX_MS } from "../src/wanted/free-fetch.ts";
import { queueOf } from "../src/wanted/queue.ts";
import { type FakeApp, fakeApp, pubNight } from "./agent-app.ts";
import { clipFile } from "./clip-files.ts";
import { clipsApp, questionIds, waitingQuiz } from "./clips-app.ts";
import { type Asked, FILM_COPIES, FILM_ORIGINAL, type HostAnswer, OGG_SOUND, WEBM_FILM, commonsApi, filmAt, wikimedia } from "./wikimedia.ts";

const { clipSeconds, canWriteMp4, canRead, cutClip } = vi.hoisted(() => ({ clipSeconds: vi.fn<typeof Convert.clipSeconds>(), canWriteMp4: vi.fn<typeof Convert.canWriteMp4>(), canRead: vi.fn<typeof Convert.canRead>(), cutClip: vi.fn<typeof Convert.cutClip>() }));

vi.mock("../src/media/cut/convert.ts", async (original) => ({ ...(await original<typeof Convert>()), clipSeconds, canWriteMp4, canRead, cutClip }));
vi.mock("../src/media/clip.ts", async () => ({ prepareClip: (await import("./clip-files.ts")).tried }));

const MB = 1024 * 1024;
const ROCKET = "File:Rocket.webm";
const LAUNCH: WantedFile = { type: "video", what: "The launch of a rocket", from: 1, to: 3, free: { file: ROCKET } };
const FILM_480 = filmAt("480p.vp9.webm");

/** The encoder's stand-in: an MP4 of two seconds, whatever was asked for. */
const made = (): Convert.CutResult => ({ ok: true, blob: new Blob([clipFile("clip.mp4", "video/mp4")], { type: "video/mp4" }) });

beforeEach(() => {
  vi.stubGlobal("AudioEncoder", () => undefined);
  vi.stubGlobal("VideoEncoder", () => undefined);
  clipSeconds.mockReset().mockResolvedValue(3);
  canWriteMp4.mockReset().mockResolvedValue(true);
  canRead.mockReset().mockResolvedValue(true);
  cutClip.mockReset().mockImplementation(() => Promise.resolve(made()));
});

afterEach(() => { vi.unstubAllGlobals(); });

interface Slot {
  readonly fake: FakeApp;
  readonly question: () => Question;
  readonly fill: (more?: { readonly signal?: AbortSignal; readonly onBytes?: (bytes: number) => void }) => Promise<FreeResult>;
  readonly stored: Map<string, Blob>;
}

/** The creator on a quiz whose first question waits for a film. */
function waiting(wanted: WantedFile = LAUNCH): Slot {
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
  return { fake, question, stored, fill: (more = {}) => fillFree({ app: fake.app, questionId, place: "question", ...more }) };
}

/** Commons with one film; its host hands out the 3 s fixture for every address, or what `upload` answers. */
async function commons(info: object | undefined, upload?: HostAnswer, more: Readonly<Record<string, HostAnswer>> = {}): Promise<Asked[]> {
  const body = new Uint8Array(await clipFile("film.webm", "video/webm").arrayBuffer());
  return wikimedia({ "commons.wikimedia.org": commonsApi(info ? { [ROCKET]: info } : {}), "upload.wikimedia.org": upload ?? (() => new Response(body, { headers: { "content-type": "video/webm", "content-length": String(body.length) } })), ...more });
}

const downloads = (asked: readonly Asked[]): string[] => asked.filter(({ url }) => url.hostname === "upload.wikimedia.org").map(({ url }) => url.href);

/** What is known of a film whose copies are these. */
const film = (...derivatives: readonly object[]): typeof WEBM_FILM => ({ ...WEBM_FILM, derivatives: [...derivatives] });
const { hls, dash, mov, high, middle, low } = FILM_COPIES;

describe("a film on Commons", () => {
  it("is fetched as the 480p WebM, cut to the part that was asked for, taken in as an MP4 and credited", async () => {
    const slot = waiting();
    const asked = await commons(WEBM_FILM);
    const result = await slot.fill();
    if (!result.ok) throw new Error(result.reason);
    expect(result.entry).toMatchObject({ type: "video", mime: "video/mp4", name: "Rocket.mp4", credit: "Jane Doe · CC BY-SA 4.0 · Wikimedia Commons", source: { name: "Rocket.webm", seconds: 3, from: 1, to: 3, commons: ROCKET } });
    expect(result).toMatchObject({ note: null, text: null, isFirstMinute: false });
    expect(downloads(asked)).toEqual([FILM_480]);
    expect(cutClip.mock.lastCall?.[0]).toMatchObject({ isVideo: true, start: 1, end: 3 });
    expect(cutClip.mock.lastCall?.[0].file.type).toBe("video/webm");
    expect(slot.question()).toMatchObject({ kind: "video", media: { id: result.entry.id } });
    expect(slot.question().wanted).toBeUndefined();
    expect([...slot.stored.values()].map((blob) => blob.type)).toEqual(["video/mp4"]);
  });

  it("carries the licence's address and the author's own words on, as a sound does", async () => {
    const licenceUrl = "https://creativecommons.org/licenses/by-sa/4.0/";
    await commons({ ...WEBM_FILM, extmetadata: { ...WEBM_FILM.extmetadata, LicenseUrl: { value: licenceUrl }, Attribution: { value: "Film by Jane D." } } });
    expect(await waiting().fill()).toMatchObject({ entry: { credit: "Film by Jane D. · CC BY-SA 4.0 · Wikimedia Commons", attribution: { licenceUrl } } });
  });

  it("with no part asked for is converted whole up to 3 minutes; of a longer one the first minute is kept, and it says so", async () => {
    const whole: WantedFile = { type: "video", what: "The launch", free: { file: ROCKET } };
    await commons({ ...WEBM_FILM, duration: 180 });
    expect(await waiting(whole).fill()).toMatchObject({ ok: true, isFirstMinute: false, entry: { mime: "video/mp4", source: { from: 0, to: 3, commons: ROCKET } } });
    clipSeconds.mockResolvedValue(200);
    await commons({ ...WEBM_FILM, duration: 200 });
    const long = await waiting(whole).fill();
    expect(long).toMatchObject({ isFirstMinute: true, text: "Only the first minute of the free clip was taken.", entry: { source: { from: 0, to: 60, note: "first-minute" } } });
  });

  it("named by an article is the item's video (P10)", async () => {
    const asked = await commons(WEBM_FILM, undefined, {
      "en.wikipedia.org": () => Response.json({ query: { pages: [{ pageid: 1, ns: 0, title: "Rocket", pageprops: { wikibase_item: "Q41291" } }] } }),
      "www.wikidata.org": () => Response.json({ entities: { Q41291: { id: "Q41291", claims: { P10: [{ rank: "normal", mainsnak: { snaktype: "value", datavalue: { value: "Rocket.webm" } } }] } } } }),
    });
    expect(await waiting({ ...LAUNCH, free: { wiki: "en", of: "Rocket", play: "video" } }).fill()).toMatchObject({ ok: true, entry: { source: { commons: ROCKET } } });
    expect(downloads(asked)).toEqual([FILM_480]);
  });
});

it("the note with Undo calls a film a video", async () => {
  await commons(WEBM_FILM);
  const app = clipsApp();
  const quiz = await waitingQuiz(app, [LAUNCH]);
  const [questionId = ""] = questionIds(quiz);
  const before = quiz.rounds[0]?.questions[0];
  if (!before) throw new Error("no question");
  const result = await queueOf(app.fake.app).fetchNext({ quizId: quiz.id, questionId, place: "question" }, new AbortController().signal, before);
  expect(result).toMatchObject({ ok: true, entry: { type: "video" } });
  expect(app.fake.toasts.map((toast) => toast.message)).toEqual(["Video added"]);
});

describe("which copy of a film is fetched", () => {
  const original = { url: FILM_ORIGINAL, bytes: 9_000_000 };
  const copy = (key: string, megabits: number): object => ({ url: filmAt(key), bytes: Math.ceil((megabits * 1_000_000 * 3.01) / 8) });

  it.each<[string, Record<string, unknown>, unknown]>([
    ["480p is there: that one, wherever it stands", WEBM_FILM, copy("480p.vp9.webm", 1)],
    ["only 240p and 1080p: the smallest that is tall enough", film(low, high), copy("1080p.vp9.webm", 4)],
    ["only 240p: the film itself, a WebM too", film(low), original],
    ["only 240p, and the film itself is an Ogg: the 240p", { ...film(low), mime: "application/ogg" }, copy("240p.vp9.webm", 0.2)],
    ["only 240p, and the film itself is over 60 MB: the 240p", { ...film(low), size: 61 * MB }, copy("240p.vp9.webm", 0.2)],
    ["no WebM copy, and the film itself is a WebM: that one", film(hls, dash, mov), original],
    ["nothing is made yet: the list is the film alone, a VP8 one", film({ src: FILM_ORIGINAL, type: 'video/webm; codecs="vp8, vorbis"' }), original],
    ["the same of a codec a quiz's film is not made of", film({ src: FILM_ORIGINAL, type: 'video/webm; codecs="av01.0.08M.08, opus"' }), "no-copy"],
    ["only streams and QuickTime, and the film itself is an Ogg", { ...film(hls, dash, mov), mime: "application/ogg" }, "no-copy"],
    ["an older VP8 copy", film({ ...middle, src: filmAt("480p.webm"), transcodekey: "480p.webm" }), copy("480p.webm", 1)],
    ["every one over 60 MB: 20 minutes at 480p", { ...film(middle, high), duration: 1200, size: 900 * MB }, "too-big"],
    ["a size nobody gives is found out while it comes", film({ ...middle, bandwidth: undefined }), { url: FILM_480 }],
    ["addresses that are not Wikimedia's", { ...film({ ...middle, src: "https://evil.example/480p.webm" }), url: "http://192.168.0.1/Rocket.webm" }, "no-copy"],
    ["an answer of another shape", { ...WEBM_FILM, url: 7, derivatives: [null, 7, "x", { transcodekey: 480 }] }, "no-copy"],
  ])("%s", (_, info, found) => {
    expect(copyOf(info, "video")).toEqual(found);
  });
});

describe("a film that cannot be had is the person's to add: nothing is downloaded", () => {
  const licensed = (value: string): object => ({ ...WEBM_FILM, extmetadata: { LicenseShortName: { value } } });

  it.each<[string, object | undefined, string]>([
    ["no such file", undefined, "not-found"],
    ["a sound", OGG_SOUND, "not-found"],
    ["a licence that forbids money (NC)", licensed("CC BY-NC 4.0"), "not-found"],
    ["a licence that forbids changes (ND)", licensed("CC BY-ND 4.0"), "not-found"],
    ["an empty licence", licensed(" "), "not-found"],
    ["only streams", { ...film(hls, dash), mime: "application/ogg" }, "cannot-convert"],
    ["too big", { ...film(middle), duration: 1200, size: 900 * MB }, "too-big"],
  ])("%s: %s", async (_, info, reason) => {
    const slot = waiting();
    const asked = await commons(info);
    expect(await slot.fill()).toEqual({ ok: false, reason });
    expect(slot.question()).toMatchObject({ kind: "video", wanted: { ...LAUNCH, freeState: reason } });
    expect(downloads(asked)).toEqual([]);
    expect(slot.stored.size).toBe(0);
  });

  it("a film is not a sound: a question that waits for a sound does not get one", async () => {
    const asked = await commons(WEBM_FILM);
    expect(await waiting({ ...LAUNCH, type: "audio" }).fill()).toEqual({ ok: false, reason: "not-found" });
    expect(downloads(asked)).toEqual([]);
  });

  it("a browser without encoders: Wikimedia is not even asked", async () => {
    vi.stubGlobal("VideoEncoder", undefined);
    const slot = waiting();
    const asked = await commons(WEBM_FILM);
    expect(await slot.fill()).toEqual({ ok: false, reason: "cannot-convert" });
    expect(slot.question().wanted).toEqual({ ...LAUNCH, freeState: "cannot-convert" });
    expect(asked).toEqual([]);
  });

  it("a browser whose encoders write no H.264, or no sound an MP4 holds", async () => {
    canWriteMp4.mockResolvedValue(false);
    const slot = waiting();
    const asked = await commons(WEBM_FILM);
    expect(await slot.fill()).toEqual({ ok: false, reason: "cannot-convert" });
    expect(canWriteMp4).toHaveBeenCalledWith(true);
    expect(downloads(asked)).toEqual([]);
  });

  it("a device without room beside it", async () => {
    vi.stubGlobal("navigator", { onLine: true, storage: { estimate: () => Promise.resolve({ quota: 240 * MB, usage: 0 }) } });
    const slot = waiting();
    const asked = await commons({ ...film(middle), duration: 400 }); // 48 MB
    expect(await slot.fill()).toEqual({ ok: false, reason: "space" });
    expect(slot.question().wanted).toEqual(LAUNCH);
    expect(downloads(asked)).toEqual([]);
  });
});

describe("a film that was fetched and did not become an MP4", () => {
  const whole: WantedFile = { type: "video", what: "The launch", free: { file: ROCKET } };

  it("never goes in as a WebM: with a part and without one, unreadable or not to be written", async () => {
    for (const wanted of [LAUNCH, whole]) {
      canRead.mockResolvedValueOnce(false);
      const unread = waiting(wanted);
      await commons(WEBM_FILM);
      expect(await unread.fill()).toEqual({ ok: false, reason: "cannot-convert" });
      cutClip.mockResolvedValueOnce({ ok: false, reason: "unsupported" });
      const unwritten = waiting(wanted);
      expect(await unwritten.fill()).toEqual({ ok: false, reason: "cannot-convert" });
      expect([unread.stored.size, unwritten.stored.size]).toEqual([0, 0]);
      expect(unwritten.question().wanted).toEqual({ ...wanted, freeState: "cannot-convert" });
    }
  });

  it("an MP4 that is over a video's limit is too big, a film that ends before the part starts is too short", async () => {
    await commons(WEBM_FILM);
    cutClip.mockResolvedValueOnce({ ok: false, reason: "too-big" });
    expect(await waiting().fill()).toEqual({ ok: false, reason: "too-big" });
    expect(await waiting({ ...LAUNCH, from: 30, to: 40 }).fill()).toMatchObject({ ok: false, reason: "too-short", seconds: 3 });
  });

  it("a copy over 60 MB that nobody announced is left as soon as that shows, and every byte of it counts", async () => {
    const endless = (): ReadableStream<Uint8Array> => new ReadableStream({ pull(controller) { controller.enqueue(new Uint8Array(MB)); } });
    await commons(film({ ...middle, bandwidth: undefined }), () => new Response(endless()));
    let bytes = 0;
    expect(await waiting().fill({ onBytes: (more) => { bytes += more; } })).toEqual({ ok: false, reason: "too-big" });
    expect(bytes).toBe(61 * MB);
  });
});

describe("a film takes longer than a sound", () => {
  const untilAborted = (signal: AbortSignal | null | undefined): Promise<never> => new Promise((_resolve, reject) => { signal?.addEventListener("abort", () => { reject(new DOMException("Aborted", "AbortError")); }); });

  it("its download is given up after five minutes, not two: busy, and the quiz waits as it did", async () => {
    vi.useFakeTimers();
    try {
      const slot = waiting();
      await commons(WEBM_FILM, ((_url: URL, init: RequestInit | undefined) => untilAborted(init?.signal)) as unknown as HostAnswer); // because a host answers at once everywhere else
      let result: FreeResult | undefined;
      const filled = slot.fill().then((one) => { result = one; });
      await vi.advanceTimersByTimeAsync(DOWNLOAD_MAX_MS.audio + 10_000);
      expect(result).toBeUndefined();
      await vi.advanceTimersByTimeAsync(DOWNLOAD_MAX_MS.video);
      await filled;
      expect(result).toEqual({ ok: false, reason: "busy" });
      expect(slot.question().wanted).toEqual(LAUNCH);
    } finally {
      vi.useRealTimers();
    }
  });

  it("one that is converted for more than five minutes is given up, so that the clips after it get their turn: nothing final", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const { promise: begun, resolve: begin } = Promise.withResolvers<undefined>();
      cutClip.mockImplementation(({ signal }) => new Promise((resolve) => { begin(undefined); signal.addEventListener("abort", () => { resolve({ ok: false, reason: "cancelled" }); }); }));
      const slot = waiting();
      await commons(WEBM_FILM);
      const filled = slot.fill();
      await begun;
      await vi.advanceTimersByTimeAsync(CONVERT_MAX_MS);
      expect(await filled).toEqual({ ok: false, reason: "failed" });
      expect(report).toHaveBeenCalledWith("Quizmage: a free film took too long to convert and was given up");
      expect(slot.question().wanted).toEqual(LAUNCH);
    } finally {
      report.mockRestore();
      vi.useRealTimers();
    }
  });

  it("whoever asked for it may stop it while it is converted", async () => {
    const stop = new AbortController();
    cutClip.mockImplementation(() => { stop.abort(); return Promise.resolve({ ok: false, reason: "cancelled" }); });
    await commons(WEBM_FILM);
    expect(await waiting().fill({ signal: stop.signal })).toEqual({ ok: false, reason: "stopped" });
  });
});

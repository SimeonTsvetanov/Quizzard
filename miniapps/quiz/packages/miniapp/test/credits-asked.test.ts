// @vitest-environment jsdom
// What is asked of Commons for a full credit and what of its answer is stored (agents media PLAN MD-14). No live answer
// with `Attribution` and `LicenseUrl` was seen from where this was built (docs/agents/STACK.md, "Media"): these are made
// after the fields the CommonsMetadata extension documents.
import type { PendingPicture } from "@simeonts/quizzard-quiz-core/draft";
import { describe, expect, it, vi } from "vitest";
import { rightsOf } from "../src/media/cut/made.ts";
import { fetchPictures } from "../src/screens/ai/pictures.ts";
import { attributionOf, creditOf, ownerOf } from "../src/screens/ai/pictures/commons.ts";
import { lookUpClips } from "../src/wanted/free-lookup.ts";
import { NO_SOUNDS, OGG_SOUND, commonsApi, wikimedia } from "./wikimedia.ts";

vi.mock("../src/media/import.ts", () => ({ importMedia: (file: File, { id }: { id: string }) => Promise.resolve({ ok: true, blob: file, entry: { id, type: "image", mime: file.type, name: file.name, bytes: file.size } }) }));

const BY_SA = "https://creativecommons.org/licenses/by-sa/4.0/";
/** What Commons says of a file's rights, its fields as it writes them. */
const rights = (fields: Readonly<Record<string, string>>): { readonly extmetadata: object } => ({ extmetadata: Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, { value, source: "commons-desc-page" }])) });
const JANE = { Artist: '<a href="https://x">Jane <b>Doe</b></a>', LicenseShortName: "CC BY-SA 4.0" };

describe("what a credit needs besides its line", () => {
  it("is the licence's address, on https however Commons writes it", () => {
    for (const address of [BY_SA, BY_SA.replace("https:", "http:"), BY_SA.replace("https:", "")]) expect(attributionOf(rights({ ...JANE, LicenseUrl: address }))).toEqual({ attribution: { licenceUrl: BY_SA } });
  });

  it("is nothing when the line says it all, or the address is on no host of licences", () => {
    for (const address of [undefined, "", "https://evil.example/by-sa/4.0/", "data:text/html,<script>alert(1)</script>"]) expect(attributionOf(rights({ ...JANE, ...(address === undefined ? {} : { LicenseUrl: address }) }))).toEqual({});
    expect(attributionOf({})).toEqual({});
  });

  it("is a long author in full — but never a whole page of one", () => {
    const author = "Institute of Everything, ".repeat(10).trim();
    const info = rights({ ...JANE, Artist: `<p>${author}</p>` });
    expect(creditOf(info)).toHaveLength(140);
    expect(attributionOf(info)).toEqual({ attribution: { author } });
    const { author: cut = "" } = attributionOf(rights({ ...JANE, Artist: "x".repeat(5000) })).attribution ?? {};
    expect([cut.length, cut.at(-1)]).toEqual([500, "…"]);
  });
});

it("an author who set how to be named is named so, and markup is never kept", () => {
  const info = rights({ ...JANE, Attribution: '<span onclick="x()">Photo by <i>Jane D.</i><script></script></span>' });
  expect(ownerOf(info)).toEqual({ author: "Photo by Jane D.", licence: "CC BY-SA 4.0" });
  expect(creditOf(info)).toBe("Photo by Jane D. · CC BY-SA 4.0 · Wikimedia Commons");
  expect(ownerOf(rights({ ...JANE, Attribution: " <br> " })).author).toBe("Jane Doe");
});

const ASKED = "Artist|Attribution|LicenseShortName|LicenseUrl";

it("a picture is asked about and stored with its title on Commons and its licence's address", async () => {
  const asked = wikimedia({
    "commons.wikimedia.org": commonsApi({ "File:Paris.jpg": { ...NO_SOUNDS.picture, ...rights({ ...JANE, LicenseUrl: BY_SA }) } }),
    "upload.wikimedia.org": () => new Response("jpeg", { headers: { "content-type": "image/jpeg" } }),
  });
  const wanted: PendingPicture = { id: "p1", ref: { from: "file", title: "File:Paris.jpg" }, path: "rounds[0].questions[0].picture", place: { round: 1, question: 1 } };
  const outcome = await fetchPictures([wanted], 0, new AbortController().signal, () => undefined);
  expect(outcome.ok && outcome.entries).toMatchObject([{ id: "p1", credit: "Jane Doe · CC BY-SA 4.0 · Wikimedia Commons", attribution: { commons: "File:Paris.jpg", licenceUrl: BY_SA } }]);
  expect(asked[0]?.url.searchParams.get("iiextmetadatafilter")).toBe(ASKED);
});

it("so is a sound, whose piece carries all of it on", async () => {
  const asked = wikimedia({ "commons.wikimedia.org": commonsApi({ "File:A.ogg": { ...OGG_SOUND, ...rights({ ...JANE, LicenseUrl: BY_SA }) } }) });
  const sound = (await lookUpClips(["File:A.ogg"], new AbortController().signal)).get("File:A.ogg");
  expect(sound).toMatchObject({ credit: "Jane Doe · CC BY-SA 4.0 · Wikimedia Commons", attribution: { licenceUrl: BY_SA } });
  expect(asked[0]?.url.searchParams.get("viextmetadatafilter")).toBe(ASKED);
  const entry = { credit: "C", attribution: { licenceUrl: BY_SA } };
  expect(rightsOf(entry)).toEqual(entry);
  expect(rightsOf({})).toEqual({});
});

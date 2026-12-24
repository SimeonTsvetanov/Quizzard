// matchFiles (agents media SPEC §4): several picked files are placed by name, and only where nothing else fits as well.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type MatchSlot, type PickedFile, matchFiles } from "../src/wanted.ts";

const sound = (name: string): MatchSlot => ({ wanted: { type: "audio", what: "Any clip", name } });
const audio = (name: string): PickedFile => ({ name, type: "audio" });

/** The index of the slot each file went to, in the files' order; `null` = the person assigns it. */
function placed(slots: readonly MatchSlot[], files: readonly PickedFile[]): (number | null)[] {
  const { matched, unmatched } = matchFiles(slots, files);
  expect(matched.length + unmatched.length).toBe(files.length);
  return files.map((file) => {
    const pair = matched.find((one) => one.file === file);
    return pair ? slots.indexOf(pair.slot) : null;
  });
}

describe("matchFiles: names people's files have", () => {
  const slots = [sound("Queen Bohemian Rhapsody"), sound("Мила Родино"), sound("Beyoncé Déjà Vu"), sound("ABBA Waterloo")];
  it.each([
    ["Queen - Bohemian Rhapsody (Official Video Remastered 2011).mp3", 0],
    ["bohemian_rhapsody.M4A", 0],
    ["Химн на България - МИЛА РОДИНО.mp3", 1],
    ["мила-родино.ogg", 1],
    ["Beyonce - Deja Vu.flac", 2],
    ["Beyonce\u0301 De\u0301ja\u0300 Vu.wav", 2],
    ["Waterloo.mp3", 3],
    ["03 - x.mp3", 2],
    ["2.mp3", 1],
    ["04 Untitled.mp3", null],
    ["04.mp3", 3],
    ["02 Unknown Song.mp3", null],
    ["01 Mila Rodino.mp3", 1],
    ["Mila Rodino.mp3", 1],
    ["himn - mila rodino (instrumental).m4a", 1],
    ["01 - Waterloo.mp3", 3],
    ["Queen - We Will Rock You.mp3", null],
    ["ABBA - Mamma Mia.mp3", null],
    ["05 - x.mp3", null],
    ["0 - x.mp3", null],
    ["track03.mp3", null],
    ["recording.mp3", null],
    [".mp3", null],
    ["", null],
  ])("%s → %s", (name, slot) => {
    expect(placed(slots, [audio(name)])).toEqual([slot]);
  });

  it("a track number on a named song is the album's: the name places it, in Cyrillic or in Latin letters", () => {
    const anthems = [sound("Мила Родино"), sound("Шуми Марица"), sound("Ode to Joy")];
    expect(placed(anthems, [audio("02 Mila Rodino.mp3"), audio("03 - Шуми Марица.mp3"), audio("01 Ода на радостта.mp3")])).toEqual([0, 1, null]);
    expect(placed(anthems, [audio("02 Mila Rodino.mp3"), audio("01 Shumi Maritsa.mp3")])).toEqual([0, 1]);
  });

  it.each([
    ["Щъркел", "Shtarkel.mp3"], ["Жълтата дюля", "zhaltata_dyulya.mp3"], ["Хубава си, моя горо", "Hubava si moya goro.mp3"], ["Хубава си, моя горо", "Khubava si moia goro.mp3"],
    ["София", "Sofia.mp3"], ["София", "Sofiya.mp3"], ["Райна Княгиня", "Rajna Knyaginya.mp3"], ["Царевец", "Carevec.mp3"], ["Tsarevets", "Царевец.mp3"], ["Yu-Gi-Oh", "Ю Ги Ох.mp3"],
  ])("%s is %s", (asked, name) => {
    expect(placed([sound("Queen"), sound(asked)], [audio(name)])).toEqual([1]);
  });

  it("matches й and ё however the device writes them", () => {
    expect(placed([sound("Край реката"), sound("Чёрный кот")], [audio("Чёрный кот.mp3".normalize("NFD")), audio("край реката.mp3".normalize("NFD"))])).toEqual([1, 0]);
  });

  it("an apostrophe does not part a word", () => {
    expect(placed([sound("Don’t Stop Me Now")], [audio("dont stop me now.mp3")])).toEqual([0]);
  });

  it("a number past the checklist is a word of the title", () => {
    expect(placed([sound("1999"), sound("99 Luftballons")], [audio("99 Luftballons.mp3"), audio("1999.mp3")])).toEqual([1, 0]);
  });

  it("without a name the description's words count, and one common word is not enough", () => {
    const described: MatchSlot[] = [{ wanted: { type: "audio", what: "The first 20 s of the Bulgarian anthem, instrumental" } }, { wanted: { type: "audio", what: "The sound of a steam train" } }];
    expect(placed(described, [audio("steam train.mp3"), audio("Bulgarian national anthem (instrumental).mp3"), audio("The Final Countdown.mp3")])).toEqual([1, 0, null]);
  });

  it("the leading number decides between slots that fit alike", () => {
    const same = [sound("Queen"), sound("Queen")];
    expect(placed(same, [audio("Queen.mp3")])).toEqual([null]);
    expect(placed(same, [audio("02 - Queen.mp3"), audio("01 - Queen.mp3")])).toEqual([1, 0]);
  });

  it("two files that fit one slot alike are both left to the person", () => {
    expect(placed([sound("Waterloo")], [audio("Waterloo.mp3"), audio("Waterloo.m4a")])).toEqual([null, null]);
  });

  it("a file goes only to a slot of its type, a picture nowhere", () => {
    const mixed: MatchSlot[] = [sound("Waterloo"), { wanted: { type: "video", what: "Waterloo" } }];
    expect(placed(mixed, [{ name: "Waterloo.mp4", type: "video" }, { name: "Waterloo.jpg", type: "image" }])).toEqual([1, null]);
    expect(placed([sound("Waterloo")], [{ name: "01 - Waterloo.mp4", type: "video" }])).toEqual([null]);
  });

  it("no slots or no files", () => {
    expect(placed([], [audio("1.mp3")])).toEqual([null]);
    expect(matchFiles([sound("x")], [])).toEqual({ matched: [], unmatched: [] });
  });
});

// Few words, so names collide often.
const wordArb = fc.constantFrom("queen", "abba", "мила", "родино", "waterloo", "the", "é", "live");
const nameArb = fc.oneof(
  fc.tuple(fc.option(fc.integer({ min: 0, max: 12 }), { nil: undefined }), fc.array(wordArb, { maxLength: 4 })).map(([number, words]) => [...(number === undefined ? [] : [String(number)]), ...words].join(" - ")),
  fc.string({ unit: "grapheme", maxLength: 30 }),
);
const wordsArb = fc.array(wordArb, { minLength: 1, maxLength: 4 }).map((words) => words.join(" "));
const slotArb = (text: fc.Arbitrary<string>): fc.Arbitrary<MatchSlot> => fc.record({ wanted: fc.record({ type: fc.constantFrom("audio" as const, "video" as const), what: text, name: text }, { requiredKeys: ["type", "what"] }) });
const fileArb = (text: fc.Arbitrary<string>): fc.Arbitrary<PickedFile> => fc.record({ name: text.map((name) => `${name}.mp3`), type: fc.constantFrom("audio" as const, "video" as const, "image" as const) });
const caseArb = (text: fc.Arbitrary<string>): fc.Arbitrary<[MatchSlot[], PickedFile[]]> => fc.tuple(fc.array(slotArb(text), { maxLength: 10 }), fc.array(fileArb(text), { maxLength: 10 }));

describe("matchFiles: properties", () => {
  it("every file is matched once or left once, never two to one slot, never to a slot of another type", () => {
    fc.assert(fc.property(caseArb(nameArb), ([slots, files]) => {
      const { matched, unmatched } = matchFiles(slots, files);
      expect(new Set([...matched.map((pair) => pair.file), ...unmatched]).size).toBe(files.length);
      expect(matched.length + unmatched.length).toBe(files.length);
      expect(new Set(matched.map((pair) => pair.slot)).size).toBe(matched.length);
      for (const { slot, file } of matched) expect(file.type).toBe(slot.wanted.type);
    }), { numRuns: 500 });
  });

  it("single best for the slot: a second file as good as a matched one leaves both unmatched", () => {
    fc.assert(fc.property(caseArb(nameArb), ([slots, files]) => {
      for (const { slot, file } of matchFiles(slots, files).matched) {
        const twin = { ...file };
        const { matched, unmatched } = matchFiles(slots, [...files, twin]);
        expect(matched.some((pair) => pair.slot === slot)).toBe(false);
        expect(unmatched).toEqual(expect.arrayContaining([file, twin]));
      }
    }));
  });

  it("single best for the file: a second slot as good as a matched one leaves the file unmatched", () => {
    fc.assert(fc.property(caseArb(wordsArb), ([slots, files]) => {
      for (const { slot, file } of matchFiles(slots, files).matched) {
        expect(matchFiles([...slots, { ...slot }], files).unmatched).toContain(file);
      }
    }));
  });

  it("the other files never help a pair: a matched one stays matched when any other file is not picked", () => {
    fc.assert(fc.property(caseArb(nameArb), fc.nat(), ([slots, files], n) => {
      const fewer = files.filter((_, index) => index !== n % Math.max(files.length, 1));
      const kept = matchFiles(slots, files).matched.filter((pair) => fewer.includes(pair.file));
      expect(matchFiles(slots, fewer).matched).toEqual(expect.arrayContaining(kept));
    }));
  });

  it("the order the files were picked in does not matter", () => {
    fc.assert(fc.property(caseArb(nameArb), ([slots, files]) => {
      const pairs = new Map(matchFiles(slots, files).matched.map((pair) => [pair.file, pair.slot]));
      expect(new Map(matchFiles(slots, [...files].reverse()).matched.map((pair) => [pair.file, pair.slot]))).toEqual(pairs);
    }));
  });
});

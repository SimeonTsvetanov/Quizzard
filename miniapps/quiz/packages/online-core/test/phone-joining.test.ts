// A phone that tapped "Join the game" (phone-model.ts; SPEC O2): the room answers a `join` with `joined`, or with its
// lobby when the hero was taken a moment before. A lobby that answers an earlier `look` (the picker asks every 4 s) can
// arrive after the tap: it is a refusal only when its `taken` holds the hero this phone asked for.
import { describe, expect, it } from "vitest";
import { type PhoneDown, type PhoneModel, PROTOCOL, phoneModel, phoneStart } from "../src/index.ts";

const lobby = (taken: readonly string[]): Extract<PhoneDown, { t: "lobby" }> => ({ t: "lobby", lang: "en", taken, state: "lobby" });
const down = (model: PhoneModel, message: PhoneDown): PhoneModel => phoneModel(model, { type: "down", frame: { v: PROTOCOL, message } }, 0).model;

/** A phone that asked to join with the duck. */
function joining(): PhoneModel {
  const looking = down(phoneModel(phoneStart(), { type: "connect" }, 0).model, lobby([]));
  return phoneModel(looking, { type: "join", name: "Owls", hero: "duck" }, 0).model;
}

describe("a lobby while joining", () => {
  it("is a refusal when its taken heroes hold the one asked for", () => {
    const refused = down(joining(), lobby(["owl", "duck"]));
    expect(refused.link).toBe("looking");
    expect(refused.lobby?.taken).toEqual(["owl", "duck"]);
  });

  it("is only news of the heroes taken when the one asked for is free: the phone keeps waiting for its seat", () => {
    const late = down(joining(), lobby(["owl"]));
    expect(late.link).toBe("joining");
    expect(late.lobby?.taken).toEqual(["owl"]);
    expect(phoneModel(late, { type: "join", name: "Owls", hero: "duck" }, 0).send).toEqual([]);
  });

  it("asks again after a refusal, and the next refusal is read against the new hero", () => {
    const refused = down(joining(), lobby(["duck"]));
    const again = phoneModel(refused, { type: "join", name: "Owls", hero: "owl" }, 0);
    expect(again.send).toEqual([{ t: "join", name: "Owls", hero: "owl" }]);
    expect(down(again.model, lobby(["duck"])).link).toBe("joining");
    expect(down(again.model, lobby(["duck", "owl"])).link).toBe("looking");
  });
});

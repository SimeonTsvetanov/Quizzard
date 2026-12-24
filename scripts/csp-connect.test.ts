// The hosts the app may talk to (app.config `csp.connect`), one by one: a new one is a decision — it goes into Privacy
// too — and never a side effect. The free clips of a quiz (agents media SPEC §8, PLAN MD-07) come from the pictures'
// hosts and needed none of their own. The Wikipedias' and the relay's rules: languages.test.ts.
import { expect, it } from "vitest";
import { app } from "../app.config.ts";

it("connect-src names the picture and clip sources, the room server and the relay, and nobody else", () => {
  const own = [app.online.rooms, app.agents.relay].map((address) => new URL(address).host);
  const others = app.csp.connect.filter((source) => !own.includes(new URL(source).host));
  expect(others).toEqual([
    "https://commons.wikimedia.org", "https://thumb.wikimedia.org", "https://upload.wikimedia.org",
    "https://en.wikipedia.org", "https://bg.wikipedia.org", "https://de.wikipedia.org", "https://www.wikidata.org",
    "https://flagcdn.com", "https://api.artic.edu", "https://www.artic.edu",
  ]);
});

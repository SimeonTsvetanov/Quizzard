// The site's visit count (src/visit.ts): what is written for an opened page, and that nothing else of the request is.
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import worker from "../src/worker.ts";
import { SITE, STRANGER, freshAddress } from "./support.ts";

/** Sends one visit to the Worker with a dataset that remembers its rows. */
async function visit(body: string, { origin = SITE, agent = "Mozilla/5.0 Firefox/150.0" } = {}): Promise<{ status: number; rows: AnalyticsEngineDataPoint[] }> {
  const rows: AnalyticsEngineDataPoint[] = [];
  const headers = { Origin: origin, "User-Agent": agent, "CF-Connecting-IP": freshAddress() };
  const cf: Partial<IncomingRequestCfProperties> = { country: "BG" };
  const request = new Request<unknown, IncomingRequestCfProperties>("https://rooms.test/visit", { method: "POST", headers, body, cf: cf as IncomingRequestCfProperties });
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, { ...env, VISITS: { writeDataPoint: (row = {}) => { rows.push(row); } } }, ctx);
  await waitOnExecutionContext(ctx);
  return { status: response.status, rows };
}

describe("POST /visit", () => {
  it("writes the page, the country and the site before, and nothing else", async () => {
    expect(await visit('{"page":"/bg/quiz-maker/","from":"www.google.com","name":"Anna"}'))
      .toEqual({ status: 204, rows: [{ indexes: ["/bg/quiz-maker/"], blobs: ["/bg/quiz-maker/", "BG", "www.google.com"], doubles: [1] }] });
    expect((await visit('{"page":"/"}')).rows).toEqual([{ indexes: ["/"], blobs: ["/", "BG", ""], doubles: [1] }]);
  });

  it.each(["", "[]", '{"page":"/?name=Anna"}', '{"page":"/join/#123456"}', '{"page":"https://quizmage.com/"}', `{"page":"/${"a".repeat(300)}/"}`])("refuses %s", async (body) => {
    expect(await visit(body)).toEqual({ status: 400, rows: [] });
  });

  it("leaves out robots, and refuses other sites", async () => {
    expect(await visit('{"page":"/"}', { agent: "Mozilla/5.0 (compatible; Googlebot/2.1)" })).toEqual({ status: 204, rows: [] });
    expect(await visit('{"page":"/"}', { origin: STRANGER })).toEqual({ status: 403, rows: [] });
  });

  it("drops a site before that is no host name", async () => {
    expect((await visit('{"page":"/","from":"https://a.example/private?x=1"}')).rows[0]?.blobs?.[2]).toBe("");
  });
});

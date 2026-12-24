// The assistant's sign-in (SPEC §4b), end to end through the Worker: discovery, registration, our page, the code, the
// token, refresh, "Disconnect" — with the sign-in library's records in the desk (src/kv.ts), no KV namespace.
import { CLOSE } from "@simeonts/quizzard-quiz-agent-link";
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DESK_NAME } from "../src/desk.ts";
import { hashSecret } from "../src/secret.ts";
import { App, BASE, CALLBACK, SITE, STRANGER, authorizePath, codeFor, freshAddress, linked, listTools, mcp, newKey, openPage, postPage, postToken, register, resetDay, send, setDay, signIn, typeCode } from "./support.ts";

beforeEach(resetDay);

describe("what an assistant finds before it signs in", () => {
  it("401 with where the sign-in is described", async () => {
    const response = await mcp(null, "tools/list");
    expect(response.status).toBe(401);
    const challenge = response.headers.get("WWW-Authenticate") ?? "";
    expect(challenge).toMatch(/^Bearer /);
    expect(challenge).toContain(`resource_metadata="${BASE}/.well-known/oauth-protected-resource/mcp"`);
    expect((await mcp("not-a-token", "tools/list")).status).toBe(401);
  });

  it("the resource's metadata names /mcp and this server as its authorization server", async () => {
    const response = await send("GET", "/.well-known/oauth-protected-resource/mcp", { origin: null });
    expect(response.status).toBe(200);
    const metadata = await response.json<Record<string, unknown>>();
    expect(metadata["resource"]).toBe(`${BASE}/mcp`);
    expect(metadata["authorization_servers"]).toEqual([BASE]);
  });

  it("the server's metadata offers what Claude and ChatGPT need", async () => {
    const response = await send("GET", "/.well-known/oauth-authorization-server", { origin: null });
    expect(response.status).toBe(200);
    const metadata = await response.json<Record<string, unknown>>();
    expect(metadata["issuer"]).toBe(BASE);
    expect(metadata["authorization_endpoint"]).toBe(`${BASE}/authorize`);
    expect(metadata["token_endpoint"]).toBe(`${BASE}/oauth/token`);
    expect(metadata["registration_endpoint"]).toBe(`${BASE}/oauth/register`);
    expect(metadata["code_challenge_methods_supported"]).toEqual(["S256"]);
    expect(metadata["token_endpoint_auth_methods_supported"]).toContain("none");
    expect(metadata["client_id_metadata_document_supported"]).toBe(true);
    expect(metadata["grant_types_supported"]).toEqual(expect.arrayContaining(["authorization_code", "refresh_token"]));
    expect(metadata["scopes_supported"]).toEqual(["quizzes"]);
  });
});

describe("the sign-in page", () => {
  it("is plain HTML under its own strict policy, names where it goes back to and escapes the client's name", async () => {
    const assistant = await register();
    const page = await openPage(assistant);
    expect(page.response.status).toBe(200);
    expect(page.response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    const policy = page.response.headers.get("Content-Security-Policy") ?? "";
    expect(policy).toMatch(/^default-src 'none'; style-src 'nonce-[\w-]+'; form-action 'self' https:\/\/assistant\.example; base-uri 'none'; frame-ancestors 'none'$/);
    expect(page.response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(page.response.headers.get("Cache-Control")).toBe("no-store");
    expect(page.cookie).toMatch(/^__Host-/);
    expect(page.html).toContain('<html lang="en">');
    // Where the sign-in goes back to stands by itself, large, before the name the client gave itself.
    expect(page.html).toContain('<p class="host"><bdi>assistant.example</bdi></p>');
    expect(page.html).toContain("calls itself “<bdi>Test &lt;b&gt;assistant&lt;/b&gt;</bdi>” — name not checked");
    expect(page.html).not.toContain("<b>assistant");
    expect(page.html).not.toMatch(/<script|<img|<link|javascript:|\son[a-z]+=/i);
    expect(page.html).toContain('<label for="code">Connection code</label>');
    expect(page.handle).not.toBe("");
  });

  it("says at the point of choice where what the assistant reads goes, with a link to the privacy notice; and what it may remove", async () => {
    const assistant = await register();
    const en = (await openPage(assistant)).html;
    expect(en).toContain("goes to the company that runs it, under that company&#39;s terms");
    // Changed on purpose 2026-12-23 (the legal review, L1): "does not store them; it keeps only what the connection
    // needs" was no longer true of a quiz made while Quizmage is closed.
    expect(en).toContain("does not store them, with one exception: a new quiz made while Quizmage is closed waits encrypted for your device for at most 7 days. Otherwise it keeps only what the connection needs.");
    // Changed on purpose 2026-12-24: what works with Quizmage closed stood as the last point of the list headed "While
    // Quizmage is open on your device, the assistant can:". It is a line of its own under the list now.
    expect(en).not.toContain("<li>make a new quiz also while Quizmage is closed");
    expect(en).toMatch(/<p>While Quizmage is open on your device, the assistant can:<\/p>\n<ul>(<li>[^<]+<\/li>){3}<\/ul>\n<p>With Quizmage closed, it can still make a new quiz: it is added by itself when you next open Quizzes on this device\.<\/p>/);
    expect(en).toContain('<a href="https://quizmage.com/privacy/" rel="noopener">Read the privacy notice</a>');
    // The footer before said "Your quizzes stay on your device … keeps none of them", and the list "remove something only after you say yes".
    expect(en).not.toContain("stay on your device");
    expect(en).toContain("remove a question at once; delete a round or a whole quiz only after you say yes in Quizmage");
    const bg = (await openPage(assistant, { "Accept-Language": "bg" })).html;
    expect(bg).toContain("отива при компанията, която го управлява");
    expect(bg).toContain("да премахва въпрос веднага; да изтрива рунд или цял куиз само след като потвърдите в Quizmage");
    expect(bg).toContain('href="https://quizmage.com/privacy/"');
    expect(bg).toMatch(/(<li>[^<]+<\/li>){3}<\/ul>\n<p>И при затворен Quizmage асистентът може да направи нов куиз: той се добавя сам, щом отворите Куизове на това устройство\.<\/p>/);
    expect(bg).toContain("с едно изключение: нов куиз, направен при затворен Quizmage, чака шифрован за Вашето устройство най-много 7 дни.");
    const de = (await openPage(assistant, { "Accept-Language": "de" })).html;
    expect(de).toContain("mit einer Ausnahme: Ein neues Quiz, das bei geschlossenem Quizmage entsteht, wartet verschlüsselt höchstens 7 Tage auf dein Gerät.");
    expect(de).toMatch(/(<li>[^<]+<\/li>){3}<\/ul>\n<p>Auch bei geschlossenem Quizmage kann er ein neues Quiz erstellen: Es wird von selbst hinzugefügt, wenn du Quizze auf diesem Gerät das nächste Mal öffnest\.<\/p>/);
    expect(de).toContain("geht an das Unternehmen, das ihn betreibt");
    expect(de).toContain("eine Frage sofort entfernen; eine Runde oder ein ganzes Quiz erst löschen, nachdem du in Quizmage zugestimmt hast");
  });

  it("speaks Bulgarian and German by Accept-Language, English otherwise", async () => {
    const assistant = await register();
    expect((await openPage(assistant, { "Accept-Language": "bg-BG,bg;q=0.9,en;q=0.8" })).html).toContain('<html lang="bg">');
    expect((await openPage(assistant, { "Accept-Language": "fr;q=0.9, de;q=0.8, en;q=0.1" })).html).toContain("Verbindungscode");
    expect((await openPage(assistant, { "Accept-Language": "ja" })).html).toContain('<html lang="en">');
  });

  it("shows a page of its own, and redirects nowhere, for a client it does not know or a redirect that is not the client's", async () => {
    const assistant = await register();
    const unknown = await send("GET", await authorizePath({ ...assistant, clientId: "nobody" }), { origin: null });
    expect(unknown.status).toBe(400);
    expect(unknown.headers.get("Location")).toBeNull();
    expect(await unknown.text()).toContain("This sign-in request cannot be used");
    const elsewhere = (await authorizePath(assistant)).replace(encodeURIComponent(CALLBACK), encodeURIComponent("https://evil.example/cb"));
    const refused = await send("GET", elsewhere, { origin: null });
    expect(refused.status).toBe(400);
    expect(refused.headers.get("Location")).toBeNull();
  });

  it("a wrong code shows the same page with what to do; the right one then signs in", async () => {
    const key = newKey();
    const code = await codeFor(key);
    const assistant = await register();
    const page = await openPage(assistant);
    const wrong = await typeCode(page, assistant, "ZZZZZZZZ");
    expect(wrong.response.status).toBe(200);
    expect(wrong.html).toContain('<p class="bad" id="problem" role="alert">That code is not right, or its time is up.');
    expect(wrong.html).toContain('aria-invalid="true"');
    // The handle that was posted is used up (it was checked before the code was looked at): the page has a new one.
    expect(wrong.handle).not.toBe("");
    expect(wrong.handle).not.toBe(page.handle);
    expect(wrong.response.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
    expect((await postPage(page, assistant, { code, decision: "approve" })).status).toBe(400);
    const right = await postPage(wrong, assistant, { code, decision: "approve" });
    expect(right.status).toBe(302);
    const back = new URL(right.headers.get("Location") ?? "");
    expect(back.origin + back.pathname).toBe(CALLBACK);
    expect(back.searchParams.get("state")).toBe("state-1");
    expect(back.searchParams.get("code")).not.toBeNull();
  });

  it("Cancel goes back to the assistant with access_denied and uses no code", async () => {
    const key = newKey();
    const code = await codeFor(key);
    const assistant = await register();
    const denied = await postPage(await openPage(assistant), assistant, { decision: "deny" });
    expect(denied.status).toBe(302);
    expect(new URL(denied.headers.get("Location") ?? "").searchParams.get("error")).toBe("access_denied");
    expect((await signIn(code)).access_token).not.toBe("");
  });

  it("a form without its page's cookie, or posted twice, is told to start again", async () => {
    const assistant = await register();
    const page = await openPage(assistant);
    const stolen = await postPage({ ...page, cookie: "" }, assistant, { code: await codeFor(newKey()), decision: "approve" });
    expect(stolen.status).toBe(400);
    expect(await stolen.text()).toContain("This page has expired");
    const code = await codeFor(newKey());
    expect((await postPage(page, assistant, { code, decision: "approve" })).status).toBe(302);
    expect((await postPage(page, assistant, { code: await codeFor(newKey()), decision: "approve" })).status).toBe(400);
    expect((await send("POST", page.path, { origin: null }, { body: "{}", headers: { "Content-Type": "application/json" } })).status).toBe(400);
    expect((await send("PUT", page.path, { origin: null })).status).toBe(405);
  });
});

describe("a client that names itself by a metadata document (Claude, ChatGPT)", () => {
  const CLIENT_ID = "https://assistant.example/oauth/client.json";

  it("is read from its address, shown with its domain, and signs in without registering", async () => {
    const document = { client_id: CLIENT_ID, client_name: "Example Assistant", redirect_uris: [CALLBACK], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] };
    const asked: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      asked.push(input instanceof Request ? input.url : String(input));
      return Promise.resolve(Response.json(document, { headers: { "Cache-Control": "max-age=60" } }));
    });
    const key = newKey();
    const assistant = { clientId: CLIENT_ID, verifier: "v".repeat(43), address: freshAddress() };
    const page = await openPage(assistant);
    expect(page.response.status).toBe(200);
    expect(asked).toEqual([CLIENT_ID]);
    expect(page.html).toContain("<bdi>Example Assistant</bdi>, as published at <bdi>assistant.example</bdi>, wants to work");
    expect(page.html).not.toContain("name not checked");
    const posted = await postPage(page, assistant, { code: await codeFor(key), decision: "approve" });
    expect(posted.status).toBe(302);
    const code = new URL(posted.headers.get("Location") ?? "").searchParams.get("code") ?? "";
    const token = await postToken({ grant_type: "authorization_code", code, client_id: CLIENT_ID, redirect_uri: CALLBACK, code_verifier: assistant.verifier, resource: `${BASE}/mcp` });
    expect(token.status).toBe(200);
    const { access_token: accessToken } = await token.json<{ access_token: string }>();
    expect((await listTools(accessToken)).map((tool) => tool.name)).toEqual(["quizmage_status"]);
  });

  it("a document that cannot be read gives our page, and no redirect", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => Promise.resolve(new Response("gone", { status: 404 })));
    const response = await send("GET", await authorizePath({ clientId: "https://nobody.example/client.json", verifier: "v".repeat(43), address: freshAddress() }), { origin: null });
    expect(response.status).toBe(400);
    expect(response.headers.get("Location")).toBeNull();
    expect(await response.text()).toContain("This sign-in request cannot be used");
  });
});

describe("tokens", () => {
  it("the whole dance: register, page, code, token, the app's allow, /mcp", async () => {
    const key = newKey();
    const app = await App.open(key);
    const tokens = await signIn(await codeFor(key));
    expect(tokens.token_type.toLowerCase()).toBe("bearer");
    expect(tokens.expires_in).toBe(3600);
    const asking = await app.nextOf("asking");
    expect(asking).toMatchObject({ host: "assistant.example", verified: false });
    app.send({ t: "allow", link: asking.link });
    expect(await app.nextOf("linked")).toEqual({ t: "linked", host: "assistant.example" });
    expect((await listTools(tokens.access_token)).length).toBeGreaterThan(1);
  });

  it("a token is for one device: another device's assistant sees its own app only", async () => {
    const one = await linked();
    const otherKey = newKey();
    const other = await signIn(await codeFor(otherKey));
    expect((await listTools(one.token)).length).toBeGreaterThan(1);
    expect((await listTools(other.access_token)).map((tool) => tool.name)).toEqual(["quizmage_status"]);
  });

  it("a token is asked for /mcp only: another resource is refused before the page", async () => {
    const assistant = await register();
    const elsewhere = (await authorizePath(assistant)).replace(encodeURIComponent(`${BASE}/mcp`), encodeURIComponent("https://other.example/mcp"));
    const response = await send("GET", elsewhere, { origin: null });
    // Our own page, not the redirect the sign-in library offers: nobody pressed a button (test/audit.test.ts).
    expect(response.status).toBe(400);
    expect(response.headers.get("Location")).toBeNull();
    expect(await response.text()).toContain("This sign-in request cannot be used");
  });

  it("a code is changed for a token once, and only with its verifier", async () => {
    const assistant = await register();
    const posted = await postPage(await openPage(assistant), assistant, { code: await codeFor(newKey()), decision: "approve" });
    const code = new URL(posted.headers.get("Location") ?? "").searchParams.get("code") ?? "";
    const fields = { grant_type: "authorization_code", code, client_id: assistant.clientId, redirect_uri: CALLBACK, resource: `${BASE}/mcp` };
    const wrong = await postToken({ ...fields, code_verifier: "x".repeat(43) });
    expect(wrong.status).toBe(400);
    expect((await wrong.json<{ error: string }>()).error).toBe("invalid_grant");
  });

  it("refresh gives a new access token; an unknown refresh token is invalid_grant", async () => {
    const { tokens } = await linked();
    const refreshed = await postToken({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: tokens.assistant.clientId });
    expect(refreshed.status).toBe(200);
    const next = await refreshed.json<{ access_token: string; refresh_token: string }>();
    expect(next.access_token).not.toBe(tokens.access_token);
    expect((await listTools(next.access_token)).length).toBeGreaterThan(1);
    const unknown = await postToken({ grant_type: "refresh_token", refresh_token: "nothing", client_id: tokens.assistant.clientId });
    expect(unknown.status).toBe(400);
    expect((await unknown.json<{ error: string }>()).error).toBe("invalid_grant");
  });

  it("keeps no token, code or key in the clear", async () => {
    const { key, tokens } = await linked();
    const dump = await runInDurableObject(env.DESK.getByName(DESK_NAME), (_desk, state) => JSON.stringify(["kv", "codes", "tries", "tally", "takers"].map((table) => state.storage.sql.exec(`SELECT * FROM ${table}`).toArray())));
    expect(dump).toContain(await hashSecret(key));
    for (const secret of [key, tokens.access_token, tokens.refresh_token]) expect(dump).not.toContain(secret);
  });

  it("no new sign-in when the day's rows are used up: 503 with when to come back", async () => {
    await setDay({ rows: 400 });
    const response = await send("POST", "/oauth/register", { origin: null }, { body: JSON.stringify({ redirect_uris: [CALLBACK], token_endpoint_auth_method: "none" }), headers: { "Content-Type": "application/json" } });
    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("3600");
  });

  it("a signed-in assistant goes on when the day's rows are used up", async () => {
    const { token } = await linked();
    await setDay({ rows: 400 });
    expect((await mcp(token, "tools/list")).status).toBe(200);
  });
});

describe("the page's rate (12 a minute per address)", () => {
  it("an address that opens the page too often is asked to wait, in the page's own frame", async () => {
    const assistant = await register();
    const statuses: number[] = [];
    let last = "";
    for (let n = 0; n < 14; n += 1) {
      const page = await openPage(assistant);
      statuses.push(page.response.status);
      last = page.html;
    }
    expect(statuses.filter((status) => status === 200).length).toBeLessThanOrEqual(12);
    expect(statuses).toContain(429);
    expect(last).toContain("<h1>One moment</h1>");
  });
});

describe("Disconnect (POST /link/forget)", () => {
  it("ends the assistant's tokens, the waiting code and the open link", async () => {
    const { key, app, token, tokens } = await linked();
    const code = await codeFor(key);
    const response = await send("POST", "/link/forget", {}, { body: JSON.stringify({ v: 1, key }) });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(await app.nextOf("bye")).toEqual({ t: "bye", why: "disconnected" });
    expect((await app.untilClosed()).code).toBe(CLOSE.bye);
    expect((await mcp(token, "tools/list")).status).toBe(401);
    const refresh = await postToken({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: tokens.assistant.clientId });
    expect((await refresh.json<{ error: string }>()).error).toBe("invalid_grant");
    const assistant = await register();
    expect((await postPage(await openPage(assistant), assistant, { code, decision: "approve" })).status).toBe(200);
  });

  it("leaves other devices alone, and is only for the site", async () => {
    const one = await linked();
    const other = await linked();
    expect((await send("POST", "/link/forget", { origin: STRANGER }, { body: JSON.stringify({ v: 1, key: one.key }) })).status).toBe(403);
    expect((await send("POST", "/link/forget", { origin: SITE }, { body: JSON.stringify({ v: 1, key: one.key }) })).status).toBe(200);
    expect((await mcp(one.token, "tools/list")).status).toBe(401);
    expect((await mcp(other.token, "tools/list")).status).toBe(200);
    expect(other.app.closed).toBeNull();
  });
});

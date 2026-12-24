// The sign-in page's two requests (docs/agents/SPEC.md §4b; reached through the sign-in library's default handler):
// GET shows who asks and a field for the app's code; POST takes the code. A right code is used up, and the grant is
// made for its device; a wrong one shows the page again with what to do, and is counted against the address (desk.ts).
// The order of a POST is the security review's (2026-12-23): first that the form is this browser's own and its page is
// still good (the library's cookie and record) — only then is the code looked at, so that a form from elsewhere can
// neither use a code up nor count a wrong try against anyone. And a typed code is not the last word: the sign-in gets an
// id, and the device's app must allow that id before its token reaches a tool (device.ts).
import { AuthorizationError, type AuthRequest, CimdFetchError, type OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { base64url, readCode, shownName } from "@simeonts/quizzard-quiz-agent-link";
import { rateKeyOf } from "./address.ts";
import { readCaps } from "./caps.ts";
import { DESK_NAME } from "./desk.ts";
import { log } from "./log.ts";
import type { AuthEnv, GrantNote, Signed } from "./oauth.ts";
import { languageOf, type PageLanguage } from "./page-texts.ts";
import { type Asking, type CodeProblem, type Notice, noticePage, pageHeaders, signInPage } from "./page.ts";
import { hashSecret, newId } from "./secret.ts";

/** The one thing a sign-in allows: to work with the quizzes of the device whose code was typed. */
export const SCOPE = "quizzes";
/** The largest form the page posts: a handle, a code and a button. */
const FORM_MAX_BYTES = 4_096;
/** Random bytes in the nonce of the page's style element. */
const NONCE_BYTES = 16;
const FORM_TYPE = "application/x-www-form-urlencoded";

function newNonce(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(NONCE_BYTES)));
}

/** Asks the page's per-minute limit for the request's address (opening the page and posting a code count alike). */
async function isUnderRate(env: AuthEnv, request: Request): Promise<boolean> {
  if (!readCaps(env).hasRateLimits) return true;
  return (await env.AUTHORIZE.limit({ key: rateKeyOf(request.headers.get("CF-Connecting-IP")) })).success;
}

/** The library's helpers; it puts them on the bindings before it calls the default handler. */
function helpersOf(env: AuthEnv): OAuthHelpers {
  // Safe: @cloudflare/workers-oauth-provider sets `OAUTH_PROVIDER` on the env it hands its handlers.
  return (env as AuthEnv & { readonly OAUTH_PROVIDER: OAuthHelpers }).OAUTH_PROVIDER;
}

function notice(language: PageLanguage, what: Notice, status: number): Response {
  const nonce = newNonce();
  return new Response(noticePage(language, what, nonce), { status, headers: pageHeaders(nonce, null) });
}

function originOf(uri: string): string | null {
  try {
    const url = new URL(uri);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    // Because a redirect that is not a web address (an app's own scheme) has no origin to allow.
    return null;
  }
}

/** What the page shows of a checked request. */
async function askingOf(oauth: OAuthHelpers, request: AuthRequest): Promise<Asking> {
  const consent = await oauth.describeConsent(request);
  return { name: shownName(consent.clientName), domain: consent.clientDomain ?? null, host: consent.redirectHost.toLowerCase(), isLocal: consent.redirectIsLoopback, returnOrigin: originOf(consent.redirectUri) };
}

/** Reads the request the address asks for; an answer instead when it cannot be used. */
async function parse(oauth: OAuthHelpers, request: Request, language: PageLanguage): Promise<AuthRequest | Response> {
  try {
    return await oauth.parseAuthRequest(request);
  } catch (error) {
    // Never a redirect from here, also where the library offers one (a known client with a wrong `response_type`):
    // an address of this server would send a person's browser on to a client's without anyone having pressed a button.
    if (error instanceof AuthorizationError || error instanceof CimdFetchError) {
      log("sign-in-failed");
      return notice(language, "invalid", 400);
    }
    throw error;
  }
}

/** The page with its field on a first visit: a new handle, bound to this browser by the library's cookie. */
async function page(oauth: OAuthHelpers, request: Request, env: AuthEnv, language: PageLanguage): Promise<Response> {
  // Because every first visit keeps the request for ten minutes (a row): an address opens the page a few times a minute.
  if (!(await isUnderRate(env, request))) return notice(language, "limited", 429);
  const parsed = await parse(oauth, request, language);
  if (parsed instanceof Response) return parsed;
  return fresh(oauth, parsed, language, null, 200, new Headers());
}

/**
 * The page with a new handle for a checked request: on a first visit, and after a code that was not taken (the handle
 * it was posted with is used up by then).
 */
async function fresh(oauth: OAuthHelpers, request: AuthRequest, language: PageLanguage, problem: CodeProblem | null, status: number, cookies: Headers): Promise<Response> {
  const asking = await askingOf(oauth, request);
  const nonce = newNonce();
  const headers = pageHeaders(nonce, asking.returnOrigin);
  const consent = await oauth.beginConsent(request);
  // The library's headers bind the handle to this browser (a cookie); the page's own policy is the stricter one.
  for (const source of [cookies, consent.headers]) for (const [name, value] of source) if (name.toLowerCase() === "set-cookie") headers.append(name, value);
  return new Response(signInPage(language, asking, consent.handle, nonce, problem), { status, headers });
}

async function readForm(request: Request): Promise<URLSearchParams | null> {
  if (!(request.headers.get("Content-Type") ?? "").toLowerCase().startsWith(FORM_TYPE)) return null;
  const body = await request.text();
  return body.length > FORM_MAX_BYTES ? null : new URLSearchParams(body);
}

/** The page's status after a code that was not taken. */
const NOT_TAKEN_STATUS = { wrong: 200, wait: 429, full: 503 } as const;

/** Takes the posted form: Cancel goes back to the assistant with a refusal; a code is looked at by the desk. */
async function submit(oauth: OAuthHelpers, request: Request, env: AuthEnv, language: PageLanguage): Promise<Response> {
  // A browser says where a form was posted from. The page posts to itself; a form on another site is not the person's
  // own sign-in. (Not the `Origin` header: a browser may leave it out, or write "null", for a page like this one.)
  if (request.headers.get("Sec-Fetch-Site")?.toLowerCase() === "cross-site") {
    log("sign-in-failed");
    return notice(language, "invalid", 403);
  }
  const form = await readForm(request.clone());
  const handle = form?.get("handle") ?? "";
  if (form === null || handle === "") return notice(language, "invalid", 400);
  try {
    if (form.get("decision") === "deny") {
      const denied = await oauth.denyConsent(request, handle);
      return new Response(null, { status: 302, headers: denied.headers });
    }
    if (!(await isUnderRate(env, request))) return notice(language, "limited", 429);
    // First the form itself: the library checks that this browser opened the page (its cookie) and that the page is
    // still good (its record, which it uses up). A form that fails here has not touched the code or the count of tries.
    const approved = await oauth.approveConsent(request, handle, { scope: [SCOPE] });
    const address = rateKeyOf(request.headers.get("CF-Connecting-IP"));
    const code = readCode(form.get("code") ?? "");
    const redeemed = await env.DESK.getByName(DESK_NAME).redeemCode(code === null ? "" : await hashSecret(code), address, Date.now(), approved.request.clientId);
    if (redeemed.kind !== "ok") {
      if (redeemed.kind === "wait") log("code-waiting", { seconds: redeemed.seconds });
      else if (redeemed.kind === "wrong") log("code-wrong", { left: redeemed.left });
      else log("rows-full");
      return await fresh(oauth, approved.request, language, redeemed, NOT_TAKEN_STATUS[redeemed.kind], approved.headers);
    }
    const asking = await askingOf(oauth, approved.request);
    const link = newId();
    const { redirectTo } = await oauth.completeAuthorization({
      request: approved.request,
      // No ":" in it (base64url), as the library asks of a user id.
      userId: redeemed.device,
      metadata: { link } satisfies GrantNote,
      scope: [SCOPE],
      props: { device: redeemed.device, link } satisfies Signed,
      // Two assistants, or one assistant on two computers, may be signed in for one device at a time.
      revokeExistingGrants: false,
    });
    log("signed-in");
    // The app is asked now, or when it opens next; until it allows this id the token reaches nothing.
    await env.DEVICES.getByName(redeemed.device).asked(redeemed.device, { link, host: new URL(redirectTo).host.toLowerCase(), name: asking.name, verified: asking.domain !== null }, Date.now());
    approved.headers.set("Location", redirectTo);
    approved.headers.set("Cache-Control", "no-store");
    return new Response(null, { status: 302, headers: approved.headers });
  } catch (error) {
    // The page's time is up, it was used, or it was opened in another browser: start again from the assistant.
    if (error instanceof AuthorizationError) {
      log("sign-in-failed");
      return notice(language, "expired", 400);
    }
    throw error;
  }
}

/**
 * Answers /authorize.
 * @param request - a GET (the page) or a POST (its form)
 * @param env - the Worker's bindings, with the sign-in library's helpers on them
 */
export async function authorize(request: Request, env: AuthEnv): Promise<Response> {
  const language = languageOf(request.headers.get("Accept-Language"));
  const oauth = helpersOf(env);
  if (request.method === "GET" || request.method === "HEAD") return page(oauth, request, env, language);
  if (request.method === "POST") return submit(oauth, request, env, language);
  return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
}

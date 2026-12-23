// The sign-in page's two requests (docs/agents/SPEC.md §4b; reached through the sign-in library's default handler):
// GET shows who asks and a field for the app's code; POST takes the code. A right code is used up, and the grant is
// made for its device; a wrong one shows the same page with what to do, and is counted against the address (desk.ts).
import { AuthorizationError, type AuthRequest, CimdFetchError, type OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { base64url, readCode } from "@simeonts/quizzard-quiz-agent-link";
import { rateKeyOf } from "./address.ts";
import { readCaps } from "./caps.ts";
import { DESK_NAME } from "./desk.ts";
import { log } from "./log.ts";
import { type AuthEnv, SCOPE, type Signed } from "./oauth.ts";
import { languageOf, type PageLanguage } from "./page-texts.ts";
import { type Asking, type CodeProblem, type Notice, noticePage, pageHeaders, signInPage } from "./page.ts";
import { hashSecret } from "./secret.ts";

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
  return { name: consent.clientName, domain: consent.clientDomain ?? null, host: consent.redirectHost, isLocal: consent.redirectIsLoopback, returnOrigin: originOf(consent.redirectUri) };
}

/** Reads the request the address asks for; an answer instead when it cannot be used. */
async function parse(oauth: OAuthHelpers, request: Request, language: PageLanguage): Promise<AuthRequest | Response> {
  try {
    return await oauth.parseAuthRequest(request);
  } catch (error) {
    // The library made the redirect only for a client and a redirect address it has checked.
    if (error instanceof AuthorizationError && error.redirectTo !== undefined) return Response.redirect(error.redirectTo, 302);
    if (error instanceof AuthorizationError || error instanceof CimdFetchError) {
      log("sign-in-failed");
      return notice(language, "invalid", 400);
    }
    throw error;
  }
}

/** The page with its field, on a first visit (a new handle) or after a wrong code (the handle it was posted with). */
async function page(oauth: OAuthHelpers, request: Request, env: AuthEnv, language: PageLanguage, again: { readonly handle: string; readonly problem: CodeProblem; readonly status: number } | null): Promise<Response> {
  // Because every first visit keeps the request for ten minutes (a row): an address opens the page a few times a minute.
  if (again === null && !(await isUnderRate(env, request))) return notice(language, "limited", 429);
  const parsed = await parse(oauth, request, language);
  if (parsed instanceof Response) return parsed;
  const asking = await askingOf(oauth, parsed);
  const nonce = newNonce();
  const headers = pageHeaders(nonce, asking.returnOrigin);
  if (again !== null) return new Response(signInPage(language, asking, again.handle, nonce, again.problem), { status: again.status, headers });
  const consent = await oauth.beginConsent(parsed);
  // The library's headers bind the handle to this browser (a cookie); the page's own policy is the stricter one.
  for (const [name, value] of consent.headers) if (name.toLowerCase() === "set-cookie") headers.append(name, value);
  return new Response(signInPage(language, asking, consent.handle, nonce, null), { headers });
}

async function readForm(request: Request): Promise<URLSearchParams | null> {
  if (!(request.headers.get("Content-Type") ?? "").toLowerCase().startsWith(FORM_TYPE)) return null;
  const body = await request.text();
  return body.length > FORM_MAX_BYTES ? null : new URLSearchParams(body);
}

/** Takes the posted form: Cancel goes back to the assistant with a refusal; a code is looked at by the desk. */
async function submit(oauth: OAuthHelpers, request: Request, env: AuthEnv, language: PageLanguage): Promise<Response> {
  const form = await readForm(request.clone());
  const handle = form?.get("handle") ?? "";
  if (form === null || handle === "") return notice(language, "invalid", 400);
  const again = (problem: CodeProblem, status: number): Promise<Response> => page(oauth, new Request(request.url, { headers: request.headers }), env, language, { handle, problem, status });
  try {
    if (form.get("decision") === "deny") {
      const denied = await oauth.denyConsent(request, handle);
      return new Response(null, { status: 302, headers: denied.headers });
    }
    const address = rateKeyOf(request.headers.get("CF-Connecting-IP"));
    if (!(await isUnderRate(env, request))) return await again({ kind: "limited" }, 429);
    const code = readCode(form.get("code") ?? "");
    const redeemed = await env.DESK.getByName(DESK_NAME).redeemCode(code === null ? "" : await hashSecret(code), address, Date.now());
    if (redeemed.kind === "wait") {
      log("code-waiting", { seconds: redeemed.seconds });
      return await again(redeemed, 429);
    }
    if (redeemed.kind === "wrong") {
      log("code-wrong", { left: redeemed.left });
      return await again(redeemed, 200);
    }
    const approved = await oauth.approveConsent(request, handle, { scope: [SCOPE] });
    const { redirectTo } = await oauth.completeAuthorization({
      request: approved.request,
      // No ":" in it (base64url), as the library asks of a user id.
      userId: redeemed.device,
      metadata: {},
      scope: [SCOPE],
      props: { device: redeemed.device } satisfies Signed,
      // Two assistants, or one assistant on two computers, may be signed in for one device at a time.
      revokeExistingGrants: false,
    });
    log("signed-in");
    await env.DEVICES.getByName(redeemed.device).linked(new URL(redirectTo).host.toLowerCase());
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
  if (request.method === "GET" || request.method === "HEAD") return page(oauth, request, env, language, null);
  if (request.method === "POST") return submit(oauth, request, env, language);
  return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
}

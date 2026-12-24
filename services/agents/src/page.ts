// The relay's one page: the sign-in at /authorize (docs/agents/SPEC.md §4b). Plain HTML, no script, no picture, no
// request to anywhere; every value that came from the assistant (its name, its domain, the host it goes back to) is
// escaped and stands in a `<bdi>`, so that it cannot turn the words around it. What a person can rely on comes first
// and large: the host the sign-in goes back to. A name a client registered is only what it calls itself, and the page
// says so (the security review of 2026-12-23: "Claude (claude.ai)" is a name anyone can register). The page's own policy lets it post only to itself and — because Chrome applies `form-action` to the redirect
// that follows a post — to where the sign-in goes back.
import { CODE_LENGTH } from "@simeonts/quizzard-quiz-agent-link";
import { PAGE_TEXTS, PRIVACY_URL, type PageLanguage } from "./page-texts.ts";

/** What the sign-in page shows of the request. */
export interface Asking {
  /** The assistant's own name for itself, made showable (agent-link `shownName`); may be empty. Never trusted, always shown after `host`. */
  readonly name: string;
  /** The checked domain of a client that named itself by a web address. */
  readonly domain: string | null;
  /** The host the sign-in goes back to. */
  readonly host: string;
  /** The sign-in goes back to a program on this computer. */
  readonly isLocal: boolean;
  /** The origin the sign-in goes back to, for `form-action`; `null` when it is not http(s). */
  readonly returnOrigin: string | null;
}

/** What went wrong with the code that was typed. */
export type CodeProblem =
  | { readonly kind: "wrong"; readonly left: number }
  | { readonly kind: "wait"; readonly seconds: number }
  | { readonly kind: "limited" }
  | { readonly kind: "full" };

/** A page that only says something: the request cannot be used, the page's time is up, or the address opened it too often. */
export type Notice = "invalid" | "expired" | "limited";

const ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/**
 * Escapes a text for HTML, element content and attribute values alike.
 * @param text - any text
 */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => ESCAPES[character] ?? "");
}

/**
 * Fills `{name}` places with escaped values and escapes the rest. A value stands in the element given: `bdi` for
 * anything a client sent (its direction stays its own), `strong` for the page's own numbers.
 */
function fill(template: string, values: Readonly<Record<string, string>>, element: "bdi" | "strong"): string {
  return template
    .split(/(\{[a-z]+\})/)
    .map((piece) => (/^\{[a-z]+\}$/.test(piece) ? `<${element}>${escapeHtml(values[piece.slice(1, -1)] ?? "")}</${element}>` : escapeHtml(piece)))
    .join("");
}

const STYLE = `
:root{color-scheme:light dark;--bg:#f5f5f7;--card:#fff;--text:#1d1d1f;--soft:#515154;--line:#d2d2d7;--accent:#00804f;--on:#fff;--bad:#b3261e}
@media (prefers-color-scheme:dark){:root{--bg:#000;--card:#1c1c1e;--text:#f5f5f7;--soft:#a1a1a6;--line:#48484a;--accent:#34d399;--on:#00281a;--bad:#ff8a80}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:1.5rem;background:var(--bg);color:var(--text);font:1.0625rem/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{width:100%;max-width:30rem;background:var(--card);border:1px solid var(--line);border-radius:1.25rem;padding:1.75rem}
h1{font-size:1.375rem;line-height:1.25;margin:0 0 1rem}
p,ul{margin:0 0 1rem}
ul{padding-inline-start:1.25rem}
.soft{color:var(--soft);font-size:.9375rem}
.to{margin-bottom:.25rem}
.host{font-size:1.5rem;line-height:1.25;font-weight:700;overflow-wrap:anywhere;margin-bottom:1rem}
.warn{border-inline-start-color:var(--bad);font-weight:600}
.note{border-inline-start:.25rem solid var(--line);padding-inline-start:.75rem}
.bad{color:var(--bad);font-weight:600}
label{display:block;font-weight:600;margin-bottom:.375rem}
input{width:100%;min-height:3rem;padding:.5rem .75rem;border:1px solid var(--line);border-radius:.75rem;background:var(--bg);color:var(--text);font:600 1.375rem/1.2 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.12em;text-transform:uppercase}
input[aria-invalid=true]{border-color:var(--bad)}
.buttons{display:flex;flex-wrap:wrap;gap:.75rem;margin-top:1.25rem}
button{flex:1 1 9rem;min-height:2.75rem;padding:.5rem 1rem;border-radius:999px;border:1px solid var(--line);background:transparent;color:var(--text);font:inherit;font-weight:600;cursor:pointer}
button.go{background:var(--accent);border-color:var(--accent);color:var(--on)}
:focus-visible{outline:.1875rem solid var(--accent);outline-offset:.125rem}
footer{margin-top:1.5rem;padding-top:1rem;border-top:1px solid var(--line)}
footer p{margin:0}
footer a{color:var(--accent)}
`.trim();

/** The page's frame. */
function frame(language: PageLanguage, title: string, body: string, nonce: string): string {
  return `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(title)}</title>
<style nonce="${nonce}">${STYLE}</style>
</head>
<body>
<main>
${body}
<footer><p class="soft">${escapeHtml(PAGE_TEXTS[language].footer)} <a href="${PRIVACY_URL}" rel="noopener">${escapeHtml(PAGE_TEXTS[language].privacy)}</a></p></footer>
</main>
</body>
</html>
`;
}

function problemText(language: PageLanguage, problem: CodeProblem): string {
  const texts = PAGE_TEXTS[language];
  if (problem.kind === "wrong") return fill(texts.wrong, { left: String(problem.left) }, "strong");
  if (problem.kind === "wait") return fill(texts.wait, { minutes: String(Math.max(1, Math.ceil(problem.seconds / 60))) }, "strong");
  return escapeHtml(problem.kind === "limited" ? texts.limited : texts.full);
}

/**
 * Writes the sign-in page.
 * @param language - the page's language
 * @param asking - what the request says of itself
 * @param handle - the library's one-time handle of this page, posted back with the code
 * @param nonce - the nonce of the page's one style element
 * @param problem - what was wrong with the code typed before; `null` on a first visit
 */
export function signInPage(language: PageLanguage, asking: Asking, handle: string, nonce: string, problem: CodeProblem | null): string {
  const texts = PAGE_TEXTS[language];
  const values = { name: asking.name, domain: asking.domain ?? "" };
  // Who asks, in the words that are true of it: a name read from the client's own web address, a name it only gave
  // itself, or none.
  const unchecked = asking.name === "" ? texts.asksNameless : texts.asks;
  const who = asking.domain === null ? unchecked : texts.asksFrom;
  const error = problem === null ? "" : `<p class="bad" id="problem" role="alert">${problemText(language, problem)}</p>\n`;
  const body = `<h1>${escapeHtml(texts.heading)}</h1>
<p class="soft to">${escapeHtml(texts.goesTo)}</p>
<p class="host"><bdi>${escapeHtml(asking.host)}</bdi></p>
<p>${fill(who, values, "bdi")}</p>
${asking.isLocal ? `<p class="note">${escapeHtml(texts.local)}</p>\n` : ""}<p>${escapeHtml(texts.may)}</p>
<ul>${texts.mayList.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>
<p>${escapeHtml(texts.closedToo)}</p>
<form method="post">
<input type="hidden" name="handle" value="${escapeHtml(handle)}">
${error}<label for="code">${escapeHtml(texts.label)}</label>
<input id="code" name="code" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="${String(CODE_LENGTH + 4)}" required autofocus aria-describedby="${problem === null ? "hint" : "problem hint"}"${problem === null ? "" : ' aria-invalid="true"'}>
<p class="soft" id="hint">${escapeHtml(texts.hint)}</p>
<p class="note warn">${escapeHtml(texts.only)}</p>
<div class="buttons">
<button class="go" type="submit" name="decision" value="approve">${escapeHtml(texts.connect)}</button>
<button type="submit" name="decision" value="deny" formnovalidate>${escapeHtml(texts.cancel)}</button>
</div>
</form>`;
  return frame(language, texts.title, body, nonce);
}

/**
 * Writes a page that only says something.
 * @param language - the page's language
 * @param notice - what to say
 * @param nonce - the nonce of the page's one style element
 */
export function noticePage(language: PageLanguage, notice: Notice, nonce: string): string {
  const texts = PAGE_TEXTS[language];
  const words = { invalid: [texts.invalidHeading, texts.invalid], expired: [texts.expiredHeading, texts.expired], limited: [texts.limitedHeading, texts.limited] } as const;
  const [heading, text] = words[notice];
  return frame(language, heading, `<h1>${escapeHtml(heading)}</h1>\n<p>${escapeHtml(text)}</p>`, nonce);
}

/**
 * The page's headers: its own strict policy, no framing, no caching, no referrer.
 * @param nonce - the nonce of the page's one style element
 * @param returnOrigin - where the sign-in goes back to, allowed as a form target beside the page itself; `null` = only itself
 */
export function pageHeaders(nonce: string, returnOrigin: string | null): Headers {
  return new Headers({
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": `default-src 'none'; style-src 'nonce-${nonce}'; form-action 'self'${returnOrigin === null ? "" : ` ${returnOrigin}`}; base-uri 'none'; frame-ancestors 'none'`,
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
  });
}

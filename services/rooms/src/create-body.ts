// The body of `POST /rooms` (docs/online/ARCHITECTURE.md §5): `{ v, lang }`, read by hand as online-core's guards are —
// no Zod in the Worker. A body that is too long, not JSON or of another shape is refused before any object is touched.
import { ONLINE_LANGUAGES, SPOKEN_VERSIONS, type Lang } from "@simeonts/quizzard-quiz-online-core";

/** The longest body read, in characters; `{"v":1,"lang":"bg"}` is 19. */
export const CREATE_BODY_MAX = 256;

/** A host's request for a room: its protocol version and the game's language. */
export interface CreateBody {
  readonly v: number;
  readonly lang: Lang;
}

/** What reading a body gives: the request, or why it was refused. */
export type CreateRead = { readonly ok: true; readonly body: CreateBody } | { readonly ok: false; readonly code: "body" | "version" };

function isLang(value: unknown): value is Lang {
  return ONLINE_LANGUAGES.some((lang) => lang === value);
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // because a body that is not JSON is the client's mistake, answered as `body`, not a failure of the Worker
    return undefined;
  }
}

/**
 * Reads a request's body as text, stopping as soon as it is longer than {@link CREATE_BODY_MAX} bytes, so a large body
 * costs no more than a small one.
 * @param request - the incoming request
 * @returns the text, or `null` when the body is too long
 */
export async function readBodyText(request: Request): Promise<string | null> {
  if (request.body === null) return "";
  // because the runtime types a request body as a stream of `any`, while a fetch body is always bytes
  const reader = request.body.getReader() as ReadableStreamDefaultReader<Uint8Array>;
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    length += part.value.byteLength;
    if (length > CREATE_BODY_MAX) {
      await reader.cancel();
      return null;
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Reads `{ v, lang }` from a request body; other fields are ignored.
 * @param text - the body as text
 * @returns the body, or `version` for a protocol this room does not speak, or `body` for anything else
 */
export function readCreateBody(text: string): CreateRead {
  if (text.length > CREATE_BODY_MAX) return { ok: false, code: "body" };
  const value = parse(text);
  if (typeof value !== "object" || value === null) return { ok: false, code: "body" };
  const v: unknown = Reflect.get(value, "v");
  const lang: unknown = Reflect.get(value, "lang");
  if (typeof v !== "number" || !isLang(lang)) return { ok: false, code: "body" };
  // Version 0 is `PROTOCOL - 1` today and never existed: only versions from 1 on are spoken.
  if (v < 1 || !SPOKEN_VERSIONS.includes(v)) return { ok: false, code: "version" };
  return { ok: true, body: { v, lang } };
}

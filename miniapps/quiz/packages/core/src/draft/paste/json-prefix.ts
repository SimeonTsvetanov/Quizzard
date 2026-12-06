// Whether a text is the start of valid JSON: what an answer cut by the assistant's length limit is, and what two
// of its parts put together must still be (join.ts) — else they are not one answer.

/** What JSON allows next. */
type Expect = "value" | "value-or-end" | "key" | "key-or-end" | "colon" | "next";

/** One token: a text and its closing quote (none when cut — maybe right after a backslash), a number, a word, or a sign. */
const TOKEN = /\s*(?:("(?:[^"\\]|\\.)*\\?)("?)|(-?[\d.eE+-]+)|([a-z]+)|([{}[\]:,]))/y;
const WORDS = ["true", "false", "null"];
/** A number, or the start of one. */
const NUMBER = /^-?(?:\d+(?:\.\d*)?(?:[eE][+-]?\d*)?)?$/;

/** One token as read. */
interface Token {
  readonly text: string | undefined;
  readonly isClosed: boolean;
  readonly number: string | undefined;
  readonly word: string | undefined;
  readonly sign: string | undefined;
  /** Nothing follows it: a text, number or word may be cut there. */
  readonly isLast: boolean;
}

/** What a value token leads to; `undefined` when it is not a value. */
function afterValue(token: Token, stack: string[]): Expect | undefined {
  const { text, number, word, sign, isLast } = token;
  if (sign === "{" || sign === "[") {
    stack.push(sign);
    return sign === "{" ? "key-or-end" : "value-or-end";
  }
  const isWhole = (text !== undefined && token.isClosed) || (number !== undefined && NUMBER.test(number)) || (word !== undefined && WORDS.includes(word));
  const isCut = isLast && (text !== undefined || (word !== undefined && WORDS.some((one) => one.startsWith(word))));
  return isWhole || isCut ? "next" : undefined;
}

/** What a sign after a value leads to: the next key or value, or the end of an object or list. */
function afterNext(sign: string | undefined, stack: string[]): Expect | undefined {
  if (sign === ",") return stack.at(-1) === "{" ? "key" : "value";
  if ((sign === "}" && stack.at(-1) === "{") || (sign === "]" && stack.at(-1) === "[")) {
    stack.pop();
    return "next";
  }
  return undefined;
}

/** What one token leads to; `undefined` when JSON does not allow it here. */
function step(expect: Expect, token: Token, stack: string[]): Expect | undefined {
  const isKey = token.text !== undefined && (token.isClosed || token.isLast);
  switch (expect) {
    case "value-or-end":
      return token.sign === "]" ? afterNext(token.sign, stack) : afterValue(token, stack);
    case "value":
      return afterValue(token, stack);
    case "key-or-end":
      if (token.sign === "}") return afterNext(token.sign, stack);
      return isKey ? "colon" : undefined;
    case "key":
      return isKey ? "colon" : undefined;
    case "colon":
      return token.sign === ":" ? "value" : undefined;
    case "next":
      return afterNext(token.sign, stack);
    default:
      return undefined;
  }
}

/**
 * Whether a text is the start of one JSON value (or the whole of it, with anything after it).
 * @param json - strict JSON, maybe cut anywhere
 */
export function isJsonPrefix(json: string): boolean {
  const stack: string[] = [];
  let expect: Expect | undefined = "value";
  TOKEN.lastIndex = 0;
  for (;;) {
    const start = TOKEN.lastIndex;
    const found = TOKEN.exec(json);
    if (!found) return json.slice(start).trim() === "";
    const [, text, quote, number, word, sign] = found;
    expect = step(expect, { text, isClosed: quote === '"', number, word, sign, isLast: TOKEN.lastIndex === json.length }, stack);
    if (expect === undefined) return false;
    if (expect === "next" && stack.length === 0) return true;
  }
}

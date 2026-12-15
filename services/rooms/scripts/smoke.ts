// The room's smoke test (services/rooms/README.md): one tiny game through the real protocol against a running room —
// create, host, look, two joins, a question, two answers, lock, end, clean closes. `pnpm rooms:smoke` with `ROOMS_URL`
// (rooms.yml: the address `wrangler deploy` reported; locally `http://localhost:8787` beside `pnpm rooms:dev`).
// Prints step names, statuses and counts only — never the PIN, the key, a token or the address. Exit code 0 or 1.
import { type PhoneQuestion, PROTOCOL, isPin } from "@simeonts/quizzard-quiz-online-core";
import { RoomSocket, SITE_ORIGIN, SmokeError, type Step, USER_AGENT, traffic } from "./smoke-socket.ts";

/** A freshly deployed workers.dev address can answer with Cloudflare's own page for a little while: tries, and the pause. */
const CREATE_TRIES = 6;
const CREATE_PAUSE_MS = 5_000;
/** The whole run's limit, whatever hangs. */
const RUN_MS = 120_000;
/** The error codes the Worker answers (src/http.ts `ErrorCode`): the only body words the log repeats. */
const ROOM_ERRORS: ReadonlySet<string> = new Set(["not-found", "origin", "pin", "upgrade", "body", "version", "rate", "full", "busy"]);
const QUESTION: PhoneQuestion = { id: "smoke-1", no: 1, of: 1, text: "Smoke test: the capital of France?", type: "open" };

/** What `POST /rooms` hands the host; never printed. */
interface Opened {
  readonly pin: string;
  readonly key: string;
}

/** A seated phone. */
interface Team {
  readonly phone: RoomSocket<"phone">;
  readonly seat: number;
}

/** Every socket the run opened, so a failure can drop them all and the process ends. */
type Sockets = RoomSocket<"host" | "phone">[];

function say(line: string): void {
  process.stdout.write(`${line}\n`);
}

function pass(step: Step, note: string): void {
  say(`pass  ${step} → ${note}`);
}

function readBase(text: string | undefined): URL | null {
  if (text === undefined || !URL.canParse(text)) return null;
  const url = new URL(text);
  return url.protocol === "https:" || url.protocol === "http:" ? url : null;
}

function field(body: unknown, name: string): unknown {
  return typeof body === "object" && body !== null ? Reflect.get(body, name) : undefined;
}

/** The create's status in words: what it says about the CREATE rate limit binding, which only a real deploy shows. */
async function createStatus(response: Response): Promise<string> {
  if (response.status === 201) return "201 (the CREATE rate limit binding answered: allowed)";
  // because a body that is not JSON is reported as "unknown", as any code outside the Worker's list is
  const error = field(await response.json().catch(() => null), "error");
  const code = typeof error === "string" && ROOM_ERRORS.has(error) ? error : "unknown";
  const retry = response.headers.get("Retry-After");
  return `${String(response.status)} ${code}${retry === null ? "" : ` (Retry-After ${retry} s)`}`;
}

function post(base: URL): Promise<Response | null> {
  const headers = { Origin: SITE_ORIGIN, "User-Agent": USER_AGENT, "Content-Type": "application/json" };
  const request = fetch(new URL("/rooms", base), { method: "POST", headers, body: JSON.stringify({ v: PROTOCOL, lang: "en" }) });
  // because a network error is retried like Cloudflare's own page: both mean the room is not answering yet
  return request.catch(() => null);
}

/** `POST /rooms` until the room itself answers (its JSON), then reads the room out of a 201. */
async function create(base: URL): Promise<Opened> {
  for (let attempt = 1; ; attempt += 1) {
    const response = await post(base);
    if (response?.headers.get("Content-Type")?.startsWith("application/json") === true) {
      const status = await createStatus(response.clone());
      if (response.status !== 201) throw new SmokeError("create", status);
      const body: unknown = await response.json();
      const pin = field(body, "pin");
      const key = field(body, "key");
      if (typeof pin !== "string" || !isPin(pin) || typeof key !== "string" || key === "") throw new SmokeError("create", "201 without a PIN and a key");
      pass("create", status);
      return { pin, key };
    }
    const seen = response === null ? "no answer" : `${String(response.status)}, not the room's JSON`;
    if (attempt >= CREATE_TRIES) throw new SmokeError("create", seen);
    say(`wait  create → ${seen} (try ${String(attempt)} of ${String(CREATE_TRIES)})`);
    await new Promise((resolve) => setTimeout(resolve, CREATE_PAUSE_MS));
  }
}

/** A phone joins a team and waits for its seat. */
async function join(base: URL, pin: string, team: { name: string; hero: string }, sockets: Sockets): Promise<Team> {
  const phone = await RoomSocket.open(base, pin, "phone", "join");
  sockets.push(phone);
  phone.send({ t: "join", ...team });
  const joined = await phone.next("join", "joined");
  return { phone, seat: joined.seat };
}

/** The lobby: the host with its key, a phone that looks, two phones that join. */
async function lobby(base: URL, sockets: Sockets): Promise<{ host: RoomSocket<"host">; teams: readonly Team[] }> {
  const room = await create(base);
  const host = await RoomSocket.open(base, room.pin, "host", "host");
  sockets.push(host);
  host.send({ t: "host", key: room.key });
  await host.next("host", "room");
  pass("host", "the room's picture");
  const looker = await RoomSocket.open(base, room.pin, "phone", "look");
  sockets.push(looker);
  looker.send({ t: "look" });
  const seen = await looker.next("look", "lobby");
  pass("look", `lobby, ${String(seen.taken.length)} heroes taken`);
  const teams = [await join(base, room.pin, { name: "Smoke A", hero: "banana-nerd" }, sockets), await join(base, room.pin, { name: "Smoke B", hero: "cactus-cool" }, sockets)];
  pass("join", `${String(teams.length)} seats`);
  return { host, teams };
}

/** One question: shown, answered by both phones, locked with both answers frozen; then the end and the closes. */
async function play(base: URL, sockets: Sockets): Promise<void> {
  const { host, teams } = await lobby(base, sockets);
  host.send({ t: "show", n: 1, show: { at: "question", q: QUESTION, clock: { run: true, leftMs: 60_000 } } });
  await host.next("show", "ack", (ack) => ack.n === 1);
  for (const { phone } of teams) await phone.next("show", "picture", ({ picture }) => picture.show.at === "question");
  pass("show", `the question on ${String(teams.length)} phones`);
  for (const { phone } of teams) phone.send({ t: "answer", q: QUESTION.id, n: 1, given: { type: "open", text: "Paris" } });
  for (const { phone } of teams) await phone.next("answer", "saved", (saved) => saved.q === QUESTION.id && saved.n === 1);
  pass("answer", `${String(teams.length)} saved`);
  host.send({ t: "lock", n: 2, q: QUESTION.id });
  const answers = await host.next("lock", "answers", (frozen) => frozen.q === QUESTION.id);
  const frozen = teams.filter(({ seat }) => answers.by[seat] !== undefined).length;
  if (frozen !== teams.length) throw new SmokeError("lock", `${String(frozen)} of ${String(teams.length)} answers frozen`);
  pass("lock", `answers with ${String(frozen)} of ${String(teams.length)}`);
  host.send({ t: "end", n: 3 });
  await host.next("end", "ack", (ack) => ack.n === 3);
  for (const { phone } of teams) await phone.next("end", "picture", ({ picture }) => picture.state === "ended");
  pass("end", "the room is ended (its alarm wipes it 30 min later)");
  const clean = (await Promise.all(sockets.map((socket) => socket.close()))).filter(Boolean).length;
  if (clean !== sockets.length) throw new SmokeError("close", `${String(clean)} of ${String(sockets.length)} sockets closed cleanly`);
  pass("close", `${String(clean)} sockets closed cleanly`);
}

async function main(): Promise<number> {
  const base = readBase(process.env["ROOMS_URL"]);
  if (base === null) {
    say("FAIL  ROOMS_URL is not set to an http(s) address");
    return 1;
  }
  const sockets: Sockets = [];
  try {
    await play(base, sockets);
    say(`smoke: PASS — frames sent ${String(traffic.sent)}, received ${String(traffic.received)}`);
    return 0;
  } catch (error: unknown) {
    for (const socket of sockets) socket.abort();
    // Only a SmokeError carries words of the smoke scripts; anything else is named by its type, never by its message.
    const line = error instanceof SmokeError ? `${error.step}: ${error.message}` : `unexpected ${error instanceof Error ? error.name : "error"}`;
    say(`FAIL  ${line}`);
    say(`smoke: FAIL — frames sent ${String(traffic.sent)}, received ${String(traffic.received)}`);
    return 1;
  }
}

// A hang anywhere (a socket that never closes) still ends the run red, within the job's time.
setTimeout(() => {
  say(`FAIL  the whole run took over ${String(RUN_MS / 1000)} s`);
  process.exit(1);
}, RUN_MS).unref();
process.exitCode = await main();

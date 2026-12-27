# Agents (an AI assistant works in Quizmage through tools) — SPEC

Status: **approved to start by Moni on 2026-12-23**; §7 answered "as recommended" (DECISIONS). **Steps 1 and 2 are built; live as a beta behind a hidden switch since 2026-12-23, step 3 (the quizmaster) is not started.** Plan: [PLAN.md](PLAN.md). Facts and sources: [STACK.md](STACK.md).
Source: Moni, 2026-12-21 and 2026-12-23: an agent with access should do everything a person can do in the app, from
making quizzes to hosting them as the quizmaster; first goal: it makes and changes quizzes through a direct link to
the app (not only through the pasted prompt), adds video and audio from the person's computer or phone and cuts
them. He asked for both ways: **WebMCP** (the browser's own agent) and **ordinary MCP** (Claude, ChatGPT and others).
Replaces: DECISIONS 2026-11-28 ("not through a server, an MCP endpoint…; MCP stays not in v1") for the Quiz creator.
"Make a quiz with AI" (the pasted draft) stays as it is: it works on every plan and phone, with no connection.

## 1. What it is

A person opens Quizmage, turns on "Connect an assistant" and their AI assistant gets a set of **tools**: list my
quizzes, read one, make a quiz, add a round, change a question, check what is missing. The assistant calls a tool, the
open app does the work with the same code a tap would run, and the person sees the change on the screen at once.

- **One list of tools, two doors.** The tools are written once (name, description, input, what they do). Door A hands
  them to the browser (WebMCP). Door B hands them to a remote MCP server that passes each call to the open app.
- **The app stays the only place where quizzes live** (IndexedDB on the device). No account, no copy on a server
  that the server can read.
- **The app must be open** while the assistant reads or changes a quiz. With the app closed, door B does one thing
  (since 2026-12-23, §4d): it takes a **new** quiz and keeps it, sealed to the device, until the app opens. Every
  other tool then says that it needs Quizmage open.

## 2. Facts checked on 2026-12-23 (details and sources in STACK.md)

| Fact | Consequence |
|---|---|
| WebMCP is a Community Group draft; Chrome 149+ and Edge 150+ run origin trials; Opera's built-in AI calls page tools since 2026-12-10; Mozilla positive (no build yet); WebKit opposed. Not confirmed: Gemini in Chrome for ordinary users, Chrome on Android. | Door A reaches few people today. It is cheap (no server) and grows by itself. Never the only door. |
| The WebMCP API changed in most Chrome versions of 2026 (`navigator.modelContext` removed in 152). | One small adapter file, feature-detected, covered by a test with a fake `document.modelContext`. |
| MCP's current revision is 2026-07-28: stateless Streamable HTTP; authorization is optional. | Door B is one POST endpoint. |
| Claude accepts a custom connector by URL on every plan (Free: one), with "No sign-in" or OAuth; calls come from Anthropic's cloud, also for the phone apps. ChatGPT accepts custom MCP servers on the web with OAuth or no authentication (plans below Business not confirmed). | Door B must be a public HTTPS server: a new Worker. A phone can use it through Claude. |
| Cloudflare: `createMcpHandler` (package `agents` 0.38.1) serves 2026-07-28 and older clients on one route; `McpAgent` is frozen. Free plan: 100,000 Worker requests and 100,000 Durable Object requests a day, shared by the whole account (the rooms too). | A second Worker beside `quizmage-rooms`, with its own daily budget in one config module. |
| Claude waits 240 s for a tool and takes about 150,000 characters back; Claude Code 25,000 tokens. | A tool answers within 30 s; reading a quiz is by round, never the whole file with media. |
| Files: binary input is an open question in WebMCP; MCP's file extension is experimental and needs Anthropic's approval; an assistant in claude.ai cannot read the person's disk. | Step 2 (media) is built around "the person picks the file, the assistant says what to do with it" and web links. |

## 3. Rules (proposed)

- **R1 The person is in charge.** Nothing is connected until they press "Connect an assistant". While connected the
  app shows a line that cannot be missed ("An assistant is connected · Disconnect") and a list of what it did.
- **R2 What a person can undo, the assistant can do at once; what a person is asked about, the assistant is asked
  about too.** Deleting a quiz or a round asks the person in the app (the same sheet as today), not the assistant.
- **R3 The same rules as a tap.** Tools call the core's operations (`ops.ts`, `question-ops.ts`, `draft/`): the same
  limits, the same checks, the same saving. No second code path that can drift.
- **R4 Tools answer in sentences an assistant can act on.** The core's operations return the same quiz when they do
  nothing; a tool says why ("The round has 50 questions, the most there can be").
- **R5 Few, wide tools.** About twelve, not sixty: every tool costs the assistant attention.
- **R6 Text a person typed is untrusted for the assistant.** Tools that return quiz text mark it so
  (`untrustedContentHint`), and descriptions never contain user text.
- **R7 Nothing is kept on the server** — except a new quiz waiting in the inbox, sealed to the device, at most 7 days
  (§4d; Moni, 2026-12-23). The relay passes every other call and its answer and forgets them. No quiz text in logs,
  and nothing of a quiz in storage that the relay could read.
- **R8 Behind a switch, and every limit in one place.** Beta, off by default; daily budgets read from one module,
  each accepting "off" (LEARNINGS 2026-12-17).
- **R9 The offline promise holds.** The app works as today with the switch off or with no network.

## 4. How it is built (proposed)

```
 assistant in the browser ──WebMCP──┐
                                    ├─▶ tools (one catalogue) ─▶ core ops ─▶ app.change() ─▶ IndexedDB + screen
 Claude / ChatGPT ─MCP─▶ relay ─ws──┘
```

### 4a. Building blocks
- **`miniapps/quiz/packages/agent-tools`** (new, pure, no DOM): the catalogue. Each tool = name, title, description,
  input schema, hints (read-only / asks the person / returns user text) and a function over a small `Workspace`
  interface (list, read, change the open quiz, create, ask the person). Unit-tested with a fake workspace.
- **Workspace in the creator** (`miniapp/src/agent/`): the real one. Uses `app.change` + `app.draw` for the open quiz
  and the store for the others; never redraws the Play screen; holds app updates while a call runs
  (`update-hold.ts`). Created in `mountCreator`, removed on its abort signal. Loaded lazily, only when the switch is on
  (the quiz's first open has 0.9 KB left of its 75 KB budget).
- **Door A, WebMCP adapter**: when `document.modelContext` exists, registers the catalogue; unregisters with an
  `AbortSignal` on disconnect. `consequentialHint` on tools that ask the person.
- **Door B, relay** (`services/agents`, Worker `quizmage-agents`, `agents.quizmage.com`): `/mcp` served by
  `createMcpHandler`; one Durable Object per connection holds the app's WebSocket (hibernating) and matches each call
  to its answer by an id. Origin allowlist, rate limits and a daily budget as in the rooms. Own workflow, own
  `[deploy agents]` marker. The rooms Worker is not touched.
- **The app's side of door B**: a WebSocket to the relay while connected; reconnects quietly; the protocol's frames
  live in a small shared package with a version number, as `online-core` does.

### 4b. Connecting Claude or ChatGPT (door B)
Recommended: **sign-in with a code.** The person adds the connector once (URL `https://agents.quizmage.com/mcp`).
The assistant's "Connect" opens our page, which asks for the code the app shows ("Connect an assistant" → 8
characters, good for 10 minutes). The server gives the assistant a token tied to that device — and that token reaches
nothing yet: **the app allows each sign-in** (below). From the person's yes on, the assistant works whenever the app
is open on that device.
- **The allow step** (the security review of 2026-12-23: a code can be phished, so a typed code alone lets nobody in).
  The relay tells the app `asking {link, host, name, verified}` — when the code is typed and again after every
  reconnect while the sign-in waits — and the app asks "Let this assistant in?": the host the sign-in went back to,
  large and first (the one thing the relay checked); then what the client calls itself, as a claim ("It calls itself
  “…” — the name is not checked", unless `verified`); then what a yes gives. "Refuse" has the focus; "Let it in"
  takes no press in the question's first 0.6 s. The answer goes back as `allow` or `refuse`; the relay confirms a yes
  with `linked {host}`. Until then every call answers that it waits for the person and to press "Let it in" in
  Quizmage, and nothing reaches the app. **The tool list is not what is gated** (2026-12-23, the first real try): a
  client asks for the list once, right after its sign-in, and keeps it, and the relay cannot tell it of a change — so
  a signed-in assistant is always listed `quizmage_status` and the app's catalogue as of its last connection, before
  the yes and with the app closed too (then a call answers "Quizmage is not open"); only a device whose app never
  connected lists `quizmage_status` alone. The list holds the fixed catalogue, nothing of a quiz. Escape, Back and a click outside are **no answer**: the sign-in keeps waiting in the
  row (the same words and buttons) and behind the banner's "Answer" until the person answers or its ten minutes are
  over; a refusal, the ten minutes and "Disconnect" end its token. No question is shown over a game.
- **The list of assistants.** After every `welcome` and whenever it changes the relay sends
  `links {links: [{link, host, name, verified, since}]}`; the row lists exactly that — never a host from the device's
  memory — each with since when and its own "Disconnect" (`drop`), which ends that one assistant's token, deletes the quizzes
  it left waiting (§4d) and leaves the others working. "Add another assistant" draws a new code; the code is on show only while nobody is let in or
  the person asked for one, and never while a sign-in waits. The list of what was done notes "Assistant connected:
  host".
- **"Disconnect" (sheet, banner) and "Stop" on the row = a new key.** They end every assistant at once: the socket
  closes, the device key is discarded, and the relay forgets the device and all its sign-ins; the next "Connect"
  draws a new key and needs a new code and a new yes.
- **Nothing waits for a "Disconnect" that never comes** (storage limitation, 2026-12-23). A sign-in's grant lives 180
  days from its last refresh (30 until 2026-12-23: Moni asked for longer) and never longer than 365 days from the
  moment the code was typed (the review of 2026-12-23: refreshing alone would renew it for ever; each refresh gets
  the smaller of 180 days and what is left of the year, and is refused after it). A client that registered itself
  and never completed a sign-in is deleted after 1 day; one that signed in keeps the library's 180 days. The relay takes an allowed sign-in whose grant has ended out of the device's list (at
  the app's next `hello`, and by the device's alarm) and the row then no longer lists it. A device with no open app
  and no sign-in left is deleted by its own alarm, at most 180 days after the app was last connected — with every sealed quiz that
  still waited, which by then is long deleted (7 days, §4d); the desk clears
  an ended day's counts and address hashes and every expired code and record once a day by itself.
- **The banner says what is true**: "Waiting for an assistant" while the door is open and nobody was let in; "An
  assistant is connected" only from the person's yes on; with only the browser's door on, "This browser's assistant can
  use Quizmage's tools" (the page knows that the browser has the tools, not whether its assistant is there).
- **`bye silent`**: the relay closes the link when the app let three calls in a row run out of time (30 s each). The
  row says so and offers "Connect again" (the same key, the same assistants); nothing is tried again by itself.
- Why not the code as a tool argument (simpler, no sign-in page): the code would sit in the chat, every call would
  carry it, and the assistant can lose it. Kept as the fallback if a client cannot do the sign-in.
- The sign-in is OAuth 2.1 by `@cloudflare/workers-oauth-provider`; there is still no account: the "user" is a
  random id of the device. Stored on the server: that id, the token's hash and its dates. Nothing of the quizzes
  but the sealed inbox of §4d.

### 4c. The tools of step 1 (texts, rounds, settings, pictures by name)
| Tool | Does | Kind |
|---|---|---|
| `get_guide` | The quiz format and its limits (today's `draftGuide()`) | reads |
| `list_quizzes` | Names, ids, sizes, what is unfinished | reads |
| `get_quiz` / `get_round` | Outline of a quiz; one round with its questions | reads, user text |
| `check_quiz` | What is missing before it can be played (`missingParts`) | reads |
| `create_quiz` | A whole quiz from the draft format (as "Make a quiz with AI") | changes |
| `add_round` | One round of any kind from the draft format | changes |
| `add_questions` | Questions into a round | changes |
| `update_question` | Text, answer, options, time, points, explanation, note, picture by name | changes |
| `update_round` / `update_quiz` | Name, rules, time, points, order; quiz name, language, teams | changes |
| `move_item` | A question or a round to another place | changes |
| `remove_item` | A question (at once, with Undo in the app); a round or a quiz (asks the person) | changes, asks |
| `open_in_app` | Shows a quiz, round or question on the person's screen | changes the view |

Answers use the draft format's shapes and its problem list (path, rule, numbers), so an assistant that knows one
knows the other.

### 4d. The inbox: a new quiz while the app is closed (Moni, 2026-12-23)
Why: on a phone the browser stops Quizmage's page as soon as the person switches to the assistant, so every call
answered "Quizmage is not open". A computer with two windows works; a phone needs something that does not need the
page. Changing a quiz that exists stays live-only: it needs the quiz, which is on the device.

- **What works closed.** `get_guide` (the relay serves the same text from the same source); `create_quiz` (below);
  `quizmage_status` (says which of the two states it is and what works in each). `list_quizzes` answers "not open"
  and how many new quizzes wait — never a name. Every other tool: one sentence — it needs Quizmage open, a computer
  with Quizmage in a window beside the assistant works best, a new quiz can be made now. With the app open nothing
  changes.
- **`create_quiz` closed.** The relay reads the input with the SAME pure code the app uses (agent-tools
  `readNewQuiz`, core `./draft`): the same limits and the same problem sentences; a wrong quiz is refused and
  nothing is kept. One that names more than 40 pictures (`INBOX_PICTURES_MAX`) is refused with a sentence that says
  so: they are fetched with nobody waiting. A good one is sealed at once (below) and stored as one item; the answer is "Saved. It is waiting
  and will be added the next time Quizmage is opened on that device — nothing shows there yet." The quiz is in the
  Worker's memory only between the check and the seal. It has no id until the app adds it.
- **Sealed to the device.** The app makes an ECDH P-256 key pair once per device key (WebCrypto; the private key
  non-extractable, kept as a key object in the IndexedDB database `quizzard-quiz-agent`, never sent) and sends the
  PUBLIC key in `hello` (`inboxKey`, the raw point as base64url). For each quiz the relay makes a one-time P-256
  pair, derives a secret (ECDH), from it an AES-256-GCM key (HKDF-SHA-256; salt = the one-time point and the
  device's point, info `quizmage-inbox-v1`) and encrypts the input's JSON text with a random 12-byte nonce and the
  item's id as additional data. Stored: `version 1 ‖ one-time point ‖ nonce ‖ ciphertext and tag`, as base64url. The
  one-time private key is never kept: the relay, and whoever reads its storage, cannot open what it stores. A device
  whose app never sent a key has no inbox ("not open" as before). A `hello` with ANOTHER key deletes what waited: it
  could not be opened any more.
- **Limits.** At most 5 quizzes wait for one device; each at most the size of one call's input (200,000 characters);
  each is deleted 7 days after it was made (the device's one alarm), when the app took it, at "Disconnect" / `forget`,
  and with the device's record. `INBOX_PER_DAY` (80, or "off") caps the quizzes kept in a day for everyone, counted
  at the desk beside the day's rows, and `INBOX_PER_DEVICE` (10) one device's share of them. A full inbox answers
  "Five quizzes are already waiting; they are added when Quizmage is opened".
- **Kept safely (the review of 2026-12-23).** A device keeps one quiz at a time: calls that come together cannot
  pass the five or be counted without being kept — the desk is asked last, and a count is given back when the quiz
  is not written after all. What is over is deleted before the list is read. After the desk answered, the device
  looks again: the sign-in must still be allowed (else the answer is "unknown", which ends the token) and the inbox
  key the same (else "not open": the app is there now). Each item names the sign-in that made it (`link`), and it is
  deleted when that sign-in leaves the device's list for any reason: `drop`, `refuse`, pushed out by a ninth,
  its grant ended or revoked. Calls that come while the app is closed count against the device's calls of the day
  (`CALLS_PER_LINK`, in memory). A closed app's answer is never longer than an open app's (20,000 characters), and a
  problem sentence quotes at most 120 characters of a value the draft sent.
- **Frames** (protocol stays 1; an app before the inbox sends no key and gets no `inbox` frame, and it ignores a
  frame it does not know): `hello` gains the optional `inboxKey`; relay → app `inbox {items: [{id, sealed, since, link?, host?}]}`
  (`link` = the sign-in that made it, `host` = where that sign-in went back to, as the list of assistants shows it)
  after `welcome` (one frame per quiz: a sealed quiz can be as large as a frame); app → relay `took {id}` once the
  quiz is stored, or `dropped {id}` when it cannot be opened or read. Either deletes the relay's copy.
- **In the app.** Each item is opened with the device's key and read AGAIN with the same check (the relay is not
  believed). Its pictures are fetched by name BEFORE its turn in the queue of the assistant's calls — a live call
  never waits for them — eight at a time, at most 40, within one minute for the whole quiz. Whatever cannot be had
  (no such picture, a slow source, no network, a full device) is left out, and the line says so: no assistant is
  there to send the quiz again, and a quiz that waited for its pictures would be tried for seven days. Then it is
  kept through the session's workspace, in the queue, under an id made from the item's id (SHA-256, in the shape of
  a random UUID): a page closed between keeping it and `took` finds the quiz there and does not add it twice. When
  its turn comes the app looks again: nothing is added after "Stop", after the link closed, or for an assistant the
  person disconnected meanwhile. Then `took`. Not kept now (a full device, the session's end): it stays at the relay
  and is tried again, a little later and at every new link. Never over a game: it waits until the game ends.
- **What the person sees.** In the library, one line per quiz: "claude.ai made a quiz while Quizmage was closed:
  <name>" (the host the relay named; "Your assistant made …" without one) with **Open** and **Remove** (the
  library's delete, with its Undo); a toast when it arrives; in the list of what was done "Made a quiz (while
  closed)". The lines are kept in `quizzard-quiz-agent` beside the pair and are there again after a reload, until
  Open, Remove or their ✕; "Stop" deletes the pair and leaves the lines of quizzes that are in the library. The row
  of door B says once: "With Quizmage closed, your assistant can still make a new quiz. It is added the next time
  you open Quizmage here." The question "Let this assistant in?" and the sign-in page say the same before the yes.
- **The app still connects only from the creator**, with the switch on and door B remembered — never from Home. So
  "the next time Quizmage is opened" means: Quizzes opened on that device.
- **Cost of the choice** (DECISIONS 2026-12-23): a sealed copy of a quiz is on the relay for up to 7 days; the
  privacy text says so. What is promised instead: once it is sealed the relay cannot open it (it reads the quiz in
  memory for the check before that).

## 5. Not in step 1
- **Step 2, media:** audio and video — its own SPEC and PLAN in [media/](media/SPEC.md) (2026-12-24). The assistant
  names the file that is wanted and the part to keep, the person picks the files once, the app cuts them (`cutClip`
  already runs without the dialog, `media/playlist.ts`); free clips come from Wikimedia Commons only. No link an
  assistant names is ever fetched.
- **Step 3, quizmaster:** the game's actions (next, reveal, timer, points, marks) as tools, with the rule of who
  decides a doubtful answer. A SPEC of its own.
- Later: Teams, Scores and Answer sheet as tools; a listing in Claude's and ChatGPT's directories (needs the
  sign-in of §4b and a review by them); WebMCP in a service worker (a proposal only); export and `.quiz` files.
- Never: a copy of the quizzes on our server that the server can read; an assistant that reads or changes an
  existing quiz with the app closed (a NEW quiz is the one exception, §4d).

## 6. What changes in what Quizmage promises
- `ai-notice.md` says "{App} itself never talks to that assistant" and `privacy.md` says it "does not contact any
  AI service": both stay true with the switch off and need a new paragraph for the switch on (what passes through
  the relay, that it is not stored — but for a new quiz made while the app is closed, which waits sealed for at most
  7 days (§4d) —, who the assistant's maker is: the person's own choice). `legal-reviewer` checks
  the EU AI Act side (the app still has no AI of its own) before release; the lawyer list grows by one line.
- `privacy.md` gets the relay as a recipient (Cloudflare, as the rooms), with retention "in transit only" for every call but that sealed quiz (until the app
  fetches it, at most 7 days), and the token record (180 days idle, 365 days in all). FAQ in `app.config.ts`, `llms.txt` and `service.json` say that an MCP door exists
  (`scripts/seo.test.ts` asserts today that they never do: the test changes with the decision).
- CSP `connect-src` gains `https://` and `wss://agents.quizmage.com`.

## 7. Moni decided on 2026-12-23: the first of each ("Да одобрявам ги")
1. **Door B connects by sign-in with a code** (§4b) — or the simpler code-in-chat first.
2. **A second Worker `quizmage-agents` on `agents.quizmage.com`** — or inside the rooms Worker (cheaper to build,
   but a mistake there can stop Play online).
3. **Step 1 is beta behind a switch, on per device** (`#/quiz?agent=on`), as Play online started.
4. **Chrome's WebMCP origin trial**: Moni registers quizmage.com with his Google account (steps in PLAN §0) — or
   door A works only for people who turn on a browser flag, and in Opera.
5. **Order: step 1 → step 2 → step 3**, each a release of its own.

## 8. Done when (step 1)
- With the switch on, in Claude (web and phone) connected by §4b: "make me a 3-round quiz about Bulgaria, then
  make question 2 of round 1 harder" changes the open app while the person watches, and survives a reload.
- The same catalogue runs through WebMCP in Chrome with the testing flag (DevTools → Application → WebMCP → Run tool)
  and in Opera's built-in AI.
- Deleting a round through a tool shows the app's own question; "Disconnect" ends door A and door B at once.
- With the switch off: no request to the relay, no tool registered, sizes inside today's budgets.
- A day's use by 50 people stays inside the free plan with the rooms' share untouched (numbers in PLAN).
- Tried on a real phone and a real computer by Moni; legal texts updated; `pnpm verify`, e2e and CI green.

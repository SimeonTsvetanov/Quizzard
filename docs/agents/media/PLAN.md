# Agents, step 2: media — PLAN

Status: **draft for building, 2026-12-24.** Spec: [SPEC.md](SPEC.md). Parent plan: [../PLAN.md](../PLAN.md) (its
fences 1–6 stay). Each task ends green (`pnpm verify`) and deployable behind the same switch (`#/quiz?agent=on`).
One builder per task; a code review at each gate (G).

## 0. Moni's own steps
- **Approve one deploy of the relay** in GitHub (environment `rooms`), at MD-10. Nothing new is created: no
  route, no storage, no new row. What changes there: the bundled guide and draft reader, one check
  (`INBOX_CLIPS_MAX`) and three sentences.
- **Lend his iPhone for ten minutes at MD-00** (three checks in Safari, SPEC §2b) — or run the page we send him.
- **Try it** at MD-13: the two stories of SPEC §10, with his own Claude, on the phone and on the computer.
- Nothing to buy. No Cloudflare setting. No new account.

## 0a. The fences
1. **First open of the quiz stays inside 75 KB** (72.1 used after MD-01: the schema's optional fields cost 0.3 KB).
   From here step 2 may add at most **0.1 KB** there: one inline test "does this quiz want a file?" on the quiz
   screen. Everything else — the sheet, the filling, the free-clip code, the queue, `matchFiles` (core entry
   `./wanted`), the words — is in lazy chunks. `scripts/size-check.ts` is the judge; the budget is not raised.
2. **The rooms are not touched**: no change in `services/rooms`, `online-core` or what a game sends. A test
   starts a game from a quiz with wanted files and asserts that neither the player's data nor a room frame
   contains `wanted`.
3. **The relay changes once, by adding**: no new frame, no new stored thing, no cap lowered; `check-config`
   still adds up to 99,952 rows. Deploys only on purpose, never in the evening; marker `[deploy agents]`.
4. **No bytes of a file leave the device** except to its own storage. A test sends a marked clip through a whole
   session (slot, fill, cut, read) and searches every frame and every tool answer for the mark.
5. **Only Wikimedia hosts are fetched because of a tool.** A unit test gives `set_media` and the draft reader
   other addresses (`https://youtube.com/…`, `http://192.168.0.1/…`, `file:`) and expects a refusal sentence and
   no `fetch` call.
6. **No existing test edited to pass, no lint rule weakened.** Tests that change on purpose: the catalogue's
   count (14 → 16), `agent-link`'s "the catalogue has 14", the guide's snapshot.
7. **With the switch off nothing new runs** except showing wanted files that are already in a quiz (they are
   quiz data). The e2e of the parent's fence 2 runs unchanged.

## 1. Tasks

| Task | What | Test / done when |
|---|---|---|
| **MD-00** | **Facts.** Check every row of SPEC §2b from a real browser on quizmage.com and on Moni's iPhone: `videoinfo` and its `derivatives`, CORS on a transcode, the search, the Wikidata properties, `AudioEncoder` and what Safari decodes, MP3 → MP3 trim by copying. Write the answers with dates into `docs/agents/STACK.md`. | STACK has a "Media" section with each claim confirmed or corrected; SPEC §6 "copy before encode" and "video" are kept or struck accordingly. Nothing is built on a guess. |
| **MD-01** | **Core model.** `core/src/wanted.ts` (`WantedFile`, `setWanted`, `clearWanted`, `fillWanted`, `wantedFiles`, `withoutWanted`), optional fields in `questionSchema` and `mediaEntrySchema` (`source`), the limits in `limits.ts`. Kind changes as a picked file does. | Unit and property tests: a v1 fixture with the new fields opens and round-trips; an old fixture is byte-equal after open; `missingParts` still says `file`; filling removes `wanted`; 100 % of the new file. |
| **MD-02** | **Where it must not travel.** `withoutWanted` in the export assembler's input and where a game is started; the `.quiz` file keeps it. | Tests of fence 2; an exported page's quiz JSON has no `wanted`; AC7's quiz-file test passes with wanted files in it. |
| **MD-03** | **Draft format.** `audio` / `video` on a question in `core/src/draft` (reader, convert, issues en/de/bg as the others, `PendingClip` beside `PendingPicture`). Check first what today's reader does with an unknown question field (the deployed relay runs it until MD-10). | Unit tests: each shape, each refusal sentence, clip with picture, clip in a pyramid, a cut range of 0.2 s; the reader's property test still holds. |
| **MD-04** | **`matchFiles`** (pure, core). | Property tests: never two files to one slot, never a video to a sound slot, a file is matched only when it is the single best both ways; table tests with Cyrillic names, "03 - x.mp3", accents. |
| **G1** | Review of MD-01–04 (`code-reviewer`, `test-analyzer`). | Findings fixed. |
| **MD-05** | **Filling a slot without a window.** `miniapp/src/wanted/fill.ts`: the editor's own pick path with the cut before it (SPEC §6); `MediaEntry.source` written by every cut, the window's too; the cut window opens with a start and an end (`createTrim` gains two optional numbers). | e2e (Chromium): a slot with 0:02–0:05 filled with a 10 s fixture gives a 3 s M4A that plays; a too-short file; a browser without encoders (WebKit project) takes a fitting file whole and says so. |
| **MD-06** | **The line and the sheet** (SPEC §7): the quiz screen's line (0.1 KB in first open, the rest lazy), "Files to add" with "Choose all at once", rows, the unmatched list, progress, Listen, Change the cut, Take off; the editor's "Wanted:" line; en/bg/de. | e2e on the phone project: six slots, one multi-file pick fills four by name, two assigned by tap; reload in the middle loses nothing. a11y green. `ux-reviewer` pass. Size check green. |
| **MD-07** | **Free audio.** `miniapp/src/wanted/free.ts`: `lookUpClips` (`videoinfo`), `{of, play}` through Wikidata, the MP3 transcode, trim, credit, `source.commons`; the 30 MB and 60 s rules; `freeState`. No new host in the CSP (asserted). | Unit tests on recorded API answers (found, missing, a picture, MIDI, too big, 429 → "busy"); e2e with the routes faked, as the pictures' e2e does. |
| **MD-08** | **The tools.** `set_media`, `find_free_media`; `get_round` / `get_quiz` / `check_quiz` wider; `update_question`'s two sentences; the `Workspace` gains `media` (set, cut, remove, search) with the fake's side; the real side in `miniapp/src/agent/media.ts`; the list of what was done; the toast with Undo. The 20 s answer for a slow cut. | Unit tests per tool: the happy path, each refusal, each limit (90 % lines, as AG-01); fence 5's test; e2e: a test page calls `set_media` to cut and the clip on screen is shorter, Undo restores it. |
| **MD-09** | **The queue and the inbox.** `miniapp/src/wanted/queue.ts`; bulk calls answer at once and queue; an inbox quiz is kept with its wanted files and the queue runs after; never over a game; the library line's "· n files to add". | e2e against the local relay (`pnpm e2e:agents`): a closed-app quiz with two free clips and three wanted files arrives; the clips come in; the line says 3; fence 4's test. |
| **G2** | Reviews: `code-reviewer`, `security-auditor` (fences 4 and 5, the untrusted texts shown in the sheet, file names), `silent-failure-hunter` (the queue, the cut that outlives its call). | Findings fixed. |
| **MD-10** | **Guide, relay, texts.** `guide-media.ts` and `TOOLS_NOTE`; the relay: `INBOX_CLIPS_MAX` (20) in `agent-link/limits.ts` and `services/agents/src/inbox.ts`, the closed sentences in `words.ts`; `privacy.md`, `ai-notice.md`, FAQ, `llms.txt`; `legal-reviewer` (also the credits question of SPEC §8); the how-to page and its pictures (`docs-writer`). | workerd tests: a closed `create_quiz` with clips is kept sealed, 21 free clips are refused with the sentence; `check-config`, `compliance-check`, `docs:check`, `docs:images` green. |
| **MD-11** (done 2026-12-25, DECISIONS; Safari is open: no WebKit where it was built) | **Free video**, only if MD-00 says the conversion works somewhere useful: the smallest ≥ 480p WebM → MP4 through `cutClip`, 60 MB, `cannot-convert` elsewhere. | e2e in Chromium with a 3 s WebM fixture; the WebKit project gets the wanted file and the right sentence. If MD-00 says no: the task is struck and SPEC §6 says "video: the person's file only". |
| **MD-12** | **Release as beta behind the switch**: one push, the site and the relay (Moni approves); smoke with the real MCP client script against the live relay: a closed quiz with one anthem and one wanted file. | SPEC §10 except Moni's own try. STATUS, CHANGELOG, DECISIONS. |
| **MD-13** | **After Moni's try**: fixes; then the guide section for the pasted prompt; then — if he wants it — music under questions as a tool (`update_quiz` `music`, which asks the person: the pack is a 33 MB download). | Moni says so. |
| **MD-14** (done 2026-12-25, DECISIONS; the `legal-reviewer` still has to read it) | **Credits** (legal review of 0.80.0, DECISIONS 2026-12-24). A **Credits** list in the player's menu and in the exported file: for every free picture and sound its title, author, the licence as a link, the link to its page on Wikimedia Commons and, for a cut sound, "cut to a–b". Commons is asked for `LicenseUrl|Attribution` too (`extmetadata`), for pictures as well as sounds, and both are stored with the file. Before it the credit line was shown in the question's editor only. **Blocks switching the beta on for everyone, not the hidden beta.** | Unit: the list from a quiz's media (title, author, licence link, Commons link, the part). e2e: the menu's list in the player and in an exported file, phone and desktop, axe. `legal-reviewer` reads it against CC BY-SA 4.0 §3(a). |

## 2. Order, and what runs side by side
MD-00 first, alone (half a day; it can strike or shrink MD-07 and MD-11).
Then two lanes that share no file:
- **Lane A (core, pure):** MD-01 → MD-02 → MD-03, with MD-04 beside any of them → G1.
- **Lane B (creator):** MD-05 can start as soon as MD-01 is in; MD-06 after MD-04 and MD-05; MD-07 beside MD-06
  (other folder).
Then MD-08 (needs A and B) → MD-09 → G2 → MD-10 → MD-11 → MD-12 → MD-13.
The relay is deployed with the site in MD-12, as 0.79.0 was. Neither order is quite safe (found at MD-03): the reader
before it ignores `audio` and `video` without a word. With the site first, a closed quiz whose clip is wrong passes the
old relay, and the new app refuses it and drops it (`miniapp/src/agent/inbox.ts` `prepared`) — rare, for the old guide
names no clips. With the relay first — and for every app that updates late — a quiz arrives as text questions, its
clips lost. **Closed at MD-10:** the relay teaches and takes clips only for an app whose last `hello` offered `set_media`,
and the new app reads a wrong clip of a waiting quiz again as plain words instead of dropping the quiz; either order is
safe now (services/agents/README.md, "Order of a release that teaches clips").
Size: MD-00–04 about two working days; MD-05–07 about three; MD-08–09 about three; reviews, texts and release
about two.

## 3. The day's budget
Nothing moves. Step 2 adds no Worker request, no Durable Object request and no row: a wanted file is text inside
a call that is counted already, and every clip is fetched by the browser from Wikimedia. A call's input stays
under 200,000 characters (a wanted file is about 300). `hello` grows by two tools, to about 18,000 of 65,536
bytes. `check-config` must print the same sums as before MD-10; the task fails if it does not.

## 4. Risks
- **Commons is not what §2b assumes** (no MP3 transcode with CORS, another answer shape). MD-00 comes first for
  this reason. Fallback, in order: fetch the original and convert with `cutClip` where the browser can; else
  free audio is a computer-only feature and the phone gets a wanted file. The design does not break: a free clip
  that cannot be had is always a wanted file.
- **Wikimedia limits requests without a key** (the planning container got HTTP 429). A person's browser is one
  address with a handful of calls; the queue takes one clip at a time and treats 429 as "busy, later"
  (`pictures/net.ts:30`), three tries, then `not-found`. `find_free_media` is one request a call.
- **iPhone cannot cut** (no encoder, or no decoder for the file). Copy-trim for MP3/M4A covers the common case;
  else the file plays whole and the row says so. The assistant is told in the tool's answer, not left guessing.
- **An assistant invents file names.** `find_free_media` and `{of, play}` give real ones; a wrong one ends as a
  wanted file with the assistant's own description. The guide forbids naming a `File:` from memory.
- **Text an assistant wrote is shown to the person** (`what`, `name`): plain text only, cut to its limit, never
  HTML, never a link; marked untrusted when a tool returns it (R6). `security-auditor` reads the sheet in G2.
- **A cut outlives its call** (a long video on a phone). The call answers at 20 s; the cut runs under the
  session's signal, holds app updates (`update-hold.ts`), and its result is applied only if the question still
  points at the same clip. `silent-failure-hunter` checks the paths where it is dropped.
- **Wrong match in "Choose all at once".** A file is placed only when it is the single best match both ways;
  every placed row shows the file's name and has Listen and Take off. A wrong guess costs one tap.
- **Copyright.** The app downloads from Wikimedia only (fence 5); what a person picks from their own device is
  theirs to answer for, as today. The guide tells assistants not to promise chart music for free.
- **The first-open budget** has 0.2 KB of room. If the inline test cannot be had in 0.1 KB, the line moves into
  the lazy chunk the quiz screen already loads for its "not finished" note; the budget is not raised.
- **Credits for clips played to a room** (SPEC §8): if `legal-reviewer` asks for a visible credit, that is a
  small player change (a credits line on the final screen) and a task of its own before the beta goes public,
  for pictures and clips together.

## 5. Explicitly not in step 2
YouTube, Spotify or any web link; fetching an address an assistant names; recording from the microphone or
camera; AI-made audio; fade and volume; playing a part without cutting; an assistant hearing or seeing a clip;
files through the relay; changing an existing quiz's media with the app closed; the quizmaster's tools (step 3).
Reasons: SPEC §9.

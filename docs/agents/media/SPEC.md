# Agents, step 2: media (an assistant asks for, finds and cuts audio and video) — SPEC

Status: **draft for building, 2026-12-24.** Moni's standing word of 2026-12-23 covers it ("go on without asking");
the relay's deploy still needs his Approve in GitHub. Plan: [PLAN.md](PLAN.md). Parent: [../SPEC.md](../SPEC.md)
(R1–R9 stay as they are). Source: Moni, 2026-12-21/23: "the agent can do everything a person can … add video/audio
from your computer or phone, cut them, everything."

## 1. What it is, in one paragraph

An assistant cannot see the person's files and cannot send megabytes through a tool call. So it does the three
things it can: it **says exactly which file is wanted** (a "wanted file" on the question, with the part to keep),
it **names free audio or video** that Quizmage fetches itself from Wikimedia Commons, and it **cuts a clip that
is already in the quiz**. The person's part shrinks to one loud line — "Add the 6 files this quiz is waiting for" —
and one file pick. All of it works for a quiz made while Quizmage was closed (the inbox): the wanted files travel
inside the quiz and wait on the phone.

## 2. Facts

### 2a. Read in the code (2026-12-24)

| Fact | Where |
|---|---|
| A quiz carries audio as MP3 or M4A (`audio/mpeg`, `audio/mp4`, `audio/x-m4a`), 15 MB each; video as MP4 only, 50 MB; 250 MB a quiz. | `core/src/limits.ts:82-86`, `:104-108`, `checkMedia` `:120-126` |
| The importer: format and limits first, then the clip is tried in a hidden element (10 s to read its length; a video must have a picture), then the room on the device. Nothing is re-encoded. | `miniapp/src/media/import.ts:53-69`, `media/clip.ts:10`, `:50-75` |
| A clip that is too big or in another format (wav, ogg, opus, flac, mov, webm, mkv … up to 2 GB) must be cut, and can be only where the browser has WebCodecs encoders. | `media/cut/can-cut.ts:10`, `:13`, `:16-20`, `:34-38` |
| **The cut needs no window.** `cutClip({file, isVideo, start, end, maxHeight, level, maxBytes, onProgress, signal})` returns the new MP4/M4A or `too-big` / `unsupported` / `cancelled`. `canRead`, `canWriteMp4`, `clipSeconds` are beside it. | `media/cut/convert.ts:12-24`, `:67`, `:93`, `:101`, `:116` |
| It already runs without the window: the playlist cuts each song to its question's time. (Parent SPEC §5 says "its only caller is the dialog" — no longer true.) | `media/playlist.ts:41-55` |
| The window is a thin shell: it reads start/end from the trim bar and calls `cutClip`; defaults 720p, "medium". It cannot be opened with a start and end set. | `media/cut/dialog.ts:55-84`, `:121-122`; `cut/trim.ts:12-20`, `:140` |
| **A cut is physical and the picked file is not kept.** Only the result is stored; "Cut" on a stored clip re-encodes that clip. A later cut can only shorten. | `screens/editor-files.ts:76-86`, `:96-110` |
| Fade and volume do not exist in the cut. Mediabunny 1.66.4 has a per-sample hook that could carry them. | `convert.ts:168-174`; `mediabunny/dist/modules/src/conversion.d.ts:275` |
| A question has three file pointers: `media`, `answerMedia`, `music`. Every object of the format is "loose": unknown fields are kept, so optional fields need no new version (as `answerMedia`, `music`, `credit` did not). | `core/src/model.ts:3-5`, `:27-49`, `:61-82`; `core/src/migrate.ts:17-22` |
| An audio or video question without its file is "not finished" with the part `file`. | `core/src/ready.ts:71-73`, `:114-120` |
| What an assistant reads of a file today: type, name, seconds, credit. `check_quiz` says "audio or video: the person adds it in the app". An assistant cannot remove a clip. The guide says "No audio, no video". | `agent-tools/src/view.ts:60-65`; `tools/check.ts:13`; `agent-tools/src/pictures.ts:44`; `tools/read.ts:23`; `core/src/draft/guide-round.ts:5` |
| Pictures "by name" are **not a search**: an exact Commons `File:` title, or a Wikipedia article whose Wikidata item names the file (P18, P41, P154, P94, P242). Commons is asked with `prop=imageinfo`; anything whose mime is not `image/*` is refused. The file is fetched from `upload.wikimedia.org` with `fetch` and read as a blob, so that host answers with CORS today. | `screens/ai/pictures/articles.ts:20`; `pictures/commons.ts:37`, `:52`; `pictures/net.ts:22-32`; `screens/ai/pictures.ts:54-63` |
| A live call has 25 s for its pictures; the inbox fetches 8 at a time, at most 40, one minute a quiz. | `agent/desk.ts:15`; `agent/inbox.ts:32-34`; `agent-link/src/limits.ts` (`INBOX_PICTURES_MAX`) |
| A tool answers at most 20,000 characters and takes 200,000; a `hello` may offer 40 tools in 65,536 bytes. | `agent-tools/src/result.ts:5`, `:14`; `agent-link/src/limits.ts` |

### 2b. To verify before the task that needs it

Requests from the planning container were rate-limited (HTTP 429), so these are from memory. MD-00 checks each
from a browser on quizmage.com and writes the result into `docs/agents/STACK.md`.

**MD-00, 2026-12-24** (details and sources: [../STACK.md](../STACK.md), "Media"). The container was refused again
(429 on every live Wikimedia call), so the Wikimedia rows were checked in Wikimedia's own code and documentation,
the browser rows in headless Chromium 158. Each row is marked **confirmed**, **corrected** or **open**; a live
answer in a person's browser is still the first step of MD-07.

| Claim | Check | MD-00 |
|---|---|---|
| `prop=videoinfo` answers for audio and video files with `url`, `mime`, `size`, `duration`, `derivatives` (the transcodes) and `extmetadata`. | `https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&origin=*&titles=File:Mila_Rodino.ogg&prop=videoinfo&viprop=url%7Cmime%7Csize%7Cderivatives%7Cextmetadata` (any existing audio title) | **confirmed in the source, corrected in one point; live answer open.** `duration` is not a `viprop` value: it comes with `size`. `derivatives` holds only the transcodes that are ready (`{src, type, transcodekey, width, height, bandwidth?}`); the original is in it only when there is none. `origin=*` works on this endpoint today (pictures). |
| Every audio file has an **MP3 transcode** on `upload.wikimedia.org/wikipedia/commons/transcoded/…`, listed in `derivatives`, served with `access-control-allow-origin: *`. | The answer above, then `fetch()` of the derivative's `src` from the page. | **corrected.** An MP3 transcode (`transcodekey: "mp3"`, `audio/mpeg`) is made for every sound that is not MP3 already; **an MP3 source has none — take the original**; a file whose job has not run has none. `upload.wikimedia.org` sends `access-control-allow-origin: *` (seen, on a 429). **Open:** a 200 for a transcode, `Range`. |
| Commons video is WebM (VP9/VP8) or Ogg Theora; **no MP4/H.264 transcode** is served. | `derivatives` of a video title, e.g. `File:Big_Buck_Bunny_4K.webm`. | **confirmed in the source.** No `*.mp4` transcode is switched on. Made: VP9 WebM at 240p, 480p, 1080p; besides them `360p.mpeg4.mov` and DASH/HLS entries, which the picker must skip (choose by `transcodekey`). |
| A search for media of one type works without a key: `generator=search&gsrnamespace=6&gsrsearch=filetype:audio <words>`. | `https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&origin=*&generator=search&gsrnamespace=6&gsrlimit=8&gsrsearch=filetype%3Aaudio%20national%20anthem%20Bulgaria&prop=videoinfo&viprop=url%7Cmime%7Csize%7Cderivatives%7Cextmetadata&viextmetadatafilter=Artist%7CLicenseShortName` | **open** (no live answer). `videoinfo` as the `prop` of a generator is allowed; `extmetadata` is "expensive", so 8 results with a filter is the right size. |
| Wikidata names clips: P51 (audio), P443 (pronunciation), P990 (the subject's voice), P10 (video), P85 (anthem → that item's P51). | `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*&props=claims&ids=Q219` | **open** (no live answer; the numbers are as remembered). |
| iPhone: `AudioEncoder` (AAC) exists in Safari 26 and later, so `canCut("audio")` is true; whether WebCodecs there decodes MP3, Opus and VP9 is not known. | On Moni's iPhone: `typeof AudioEncoder`, then `canRead` and `cutClip` on an MP3, an Opus-in-Ogg and a VP9 WebM. | **open: Moni's iPhone** (STACK, the three checks). Chromium 158 on Linux: AAC encoder no, Opus yes, H.264 yes; decodes MP3, Opus, Vorbis, VP9, VP8. |
| Mediabunny can trim MP3 → MP3 and M4A → M4A by copying packets from any start (today only "the first N seconds" of M4A, `convert.ts:134`). | A unit run in the browser: `Conversion.init({trim, copy: {mode: "forced"}})` with `Mp3OutputFormat`. | **corrected, then confirmed.** M4A → M4A from any start: yes, as written. MP3 → MP3: `copy: {mode: "forced"}` alone is refused (`cannot_copy`); with `shiftTolerance: Infinity` it works (CBR and VBR). The piece is up to 0.3 s longer than asked. Safari: open. |
| Wikimedia's limit for API calls without a key from a browser. | `https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits` | **confirmed** (page of 2026-11-08): a browser without a login gets 200 requests a minute, at most 3 at once. **New:** the API's 429 has no CORS header, so a page sees a failed fetch, not a status. |

## 3. The honest split

| The assistant does | The person does |
|---|---|
| Writes audio and video questions and says **which file** each needs, in words the person can act on, with the part to keep ("the first 20 s"). | Picks the files: one tap for all of them, or one by one. |
| Names **free** audio or video (a Commons file, or "the anthem of Bulgaria"); Quizmage fetches, converts and credits it. | Nothing — or picks their own file when none is free. |
| Searches Commons through the app and sees real titles, lengths and licences (app open). | — |
| **Cuts** a clip that is in the quiz ("keep 0:12–0:40"), and takes a clip off. Both have Undo in the app. | Listens; changes the cut in the cut window if they hear it differently. |
| Reads what media a quiz has: names, lengths, sizes, credits, what part of the source was kept, what is still wanted and why. | — |
| With Quizmage closed: all of the first two rows inside a new quiz. | Opens Quizmage: free clips arrive by themselves, the rest is the one line. |

What an assistant can **never** do, and the guide says so: read, hear or send a file; fetch from any address but
Wikimedia Commons; add a file from the person's device without the person's tap.

## 4. Data model (core) — still format version 1

```ts
/** A file a question waits for (core/src/wanted.ts). Text in it was typed by an assistant or a person: untrusted. */
interface WantedFile {
  /** "audio" or "video" today; an open string in the file's schema (below). */
  readonly type: "audio" | "video";
  /** What to add, for the person: "The first 20 s of the Bulgarian anthem, instrumental". 1–200 characters. */
  readonly what: string;
  /** Words a file's name is matched by when several are picked at once: "Mila Rodino". Up to 80. */
  readonly name?: string;
  /** The part of the file to keep, in seconds of the source. Absent = whole. */
  readonly from?: number;
  readonly to?: number;
  /** A free clip to try first: a Commons file, or a Wikipedia article and which of its clips. */
  readonly free?: { readonly file: string } | { readonly wiki: string; readonly of: string; readonly play: "audio" | "anthem" | "voice" | "pronunciation" | "video" };
  /** Set by the app after it tried `free`: why it is the person's turn now. */
  readonly freeState?: "not-found" | "cannot-convert" | "too-big" | "too-short" | "cannot-cut";
}
```

- `Question.wanted?: WantedFile` (for `media`) and `Question.answerWanted?: WantedFile` (for `answerMedia`). Added
  to `questionSchema` as optional loose objects. No migration, no `QUIZ_VERSION` change; an older Quizmage keeps
  the fields untouched (`model.ts:3-5`). `type`, `play` and `freeState` are open strings, as a kind and an answer type
  are: a value a later version adds is kept, never a reason to refuse the quiz. A wanted file of a `type` this version
  does not know is waited for nowhere (`wantedFiles`, `fillWanted`, `setWanted`, the sheet, the quiz screen's line and
  the editor's note all pass it by); `withoutWanted` still strips it, as it strips every wanted file. A `file` or `wiki` in an opened quiz file is
  therefore any text: what fetches it checks it first.
- `MediaEntry.source?: { name?: string; seconds?: number; from: number; to: number; commons?: string }`: what the
  stored clip is a part of. Written by every cut (the window's too). It is information for reading; the app does
  not need it to play.
- **Filling a slot removes `wanted`** in the same change that sets `media` (`editQuestion` too, whoever calls it); Undo
  brings both back. A kind that cannot play the wanted type drops it, as it drops the file — with Undo also when the
  question had no file yet, and so only the wait is lost. An Undo takes back only what its own change left there: a
  file put in the place since is a later choice and stays.
- A wanted file changes the question's kind as a picked file would (`setQuestionKind`: text → audio/video). Only
  where the creator shows a question's file: standard rounds and the Safe (the pictures' rule, `agent-tools/src/pictures.ts:35-39`).
- **Readiness does not change.** A question with `wanted` and no `media` is unfinished with the part `file`
  (`ready.ts:118`). "Not finished" counts, the question before Play and before export all work as today.
- **Limits** (`limits.ts`): `WANTED_TEXT_MAX` 200, `WANTED_NAME_MAX` 80, shortest cut 0.5 s (the trim bar's
  `MIN_LENGTH`), `WANTED_PER_QUIZ_MAX` 100 — for a whole draft, and for a round or questions added to a quiz, counted with what it waits
  for already (too-many-clips); a copied question waits for nothing when its quiz is full. The size limits are today's:
  15 / 50 / 250 MB after the cut.
- **Ops** (`core/src/wanted.ts`, pure): `setWanted`, `clearWanted`, `wantedFiles(quiz)` (in play order, with
  place), `fillWanted(quiz, questionId, place, mediaId, registries, only?)` — with `only`, the wanted file a clip was
  made for, it fills only while the place still waits for exactly that one —, `matchFiles(slots, fileNames)` (below),
  `withoutWanted(quiz)`.
- **Where `wanted` is stripped** (`withoutWanted`): the exported one-file quiz and whatever a game hands to the
  player or to a room. The saved `.quiz` file **keeps** it, so a quiz can be finished on another device.
- **Draft format** (`core/src/draft`, shared by the tools, the inbox and the relay's check): a question may have
  `"audio"` or `"video"`: a string (= `what`) or `{ "want", "name"?, "free"?, "from"?, "to"? }`. `free` is
  `"File:….ogg"` or `{ "of": "Bulgaria", "play": "anthem" }`; every address is refused, Wikimedia's own too — in `of` as
  well: what starts with a scheme, `//`, `www.` or a host and a path (`youtu.be/abc`) is no title ("AC/DC" and
  "Youtube.com" are). A description that is nothing but an address or a `File:` name is refused; one that only starts
  like one ("File: the anthem, first 20 s") is words. Not both, and not with `picture`. New problem sentences in `issue.ts`: clip-and-picture, clip-not-in-this-round, cut-range,
  want-empty, free-not-commons, too-many-clips (`WANTED_PER_QUIZ_MAX`). All stop the draft; only a tiebreak question's
  clip is left out and said, as its picture is. The reader before this one ignores `audio` and `video` without a word:
  the question arrives as a text question (checked 2026-12-24).

`matchFiles` (pure, property-tested): a file is offered only to slots of its type. File names and each slot's
`name` (else `what`) are lowercased, stripped of accents, punctuation and endings, written in Latin letters
(Bulgarian's streamlined system: ж = zh, ч = ch, ш = sh, щ = sht, ц = ts, ю = yu, я = ya, ъ = a, ь = y, й = y; the
common variants kh, c, j, ia count as the same) and compared by shared words: "Mila Rodino.mp3" is for "Мила Родино".
A leading number in a file name matches the slot's place in the checklist. It places the file alone only when the
name says nothing else ("2.mp3", "03 - x.mp3"); beside a name ("02 Mila Rodino.mp3", "04 Untitled.mp3") it is the
album's track number as likely as not, so it only decides between slots the words fit alike. A file goes to a slot
only when that pairing is the single best for both; everything else comes back as "not matched" for the person to
assign.

## 5. Tools: two new, five wider (14 → 16)

### 5a. `set_media` (new; changes; never asks the person)
"Sets what one question plays: asks the person for a file, takes a free clip from Wikimedia Commons, cuts the
clip it has, or takes it off."

| Field | Meaning |
|---|---|
| `quizId`, `questionId` | required |
| `place` | `"question"` (default) or `"answer"` (the clip shown with the answer) |
| `type` | `"audio"` or `"video"`; needed when the question has no clip and none is wanted yet |
| `want` | what the person should add, up to 200 characters → a wanted file |
| `name` | words to match a picked file's name by |
| `free` | `"File:…"` or `{of, play}` → fetched now; when it cannot be had the question keeps a wanted file with `want` (required with `free`) and the answer says why |
| `from`, `to` | seconds. With `want` / `free`: the part of that file to keep. **Alone, on a question that has a clip: cuts the clip it has** (seconds of that clip as `get_round` shows it) |
| `remove` | `true`: takes the clip and any wanted file off (Undo in the app) |

Answers, always one sentence and data `{questionId, roundId, file?, wanted?}`:
- "The person is now asked for this file. They see it in Quizmage as a file to add."
- "Fetched from Wikimedia Commons: 0:20 of “Mila Rodino.ogg”, 412 kB. Credit: …"
- "The clip is now 0:28 long (it was 3:05). The person can undo this in Quizmage for 7 days: with Restore in the
  assistant's list of what was done."
- "Still cutting: it takes longer than a call may. It will be in place when it is done; read the round again."
  (the call answers after 20 s; the cut goes on under the session's signal)
- Refusals (R4): no such free file / it is not audio; this browser cannot cut clips — the clip stays whole, the
  person can cut it on a computer; the cut would be shorter than 0.5 s or past the clip's end (says the length);
  a wider cut needs the file again — call with `want`; the quiz has no room (says how much is left); a game is on.

One free clip per `set_media` call, fetched inside the call's 25 s. Free clips named in `create_quiz`,
`add_round` and `add_questions` are **queued**: the call answers at once ("6 clips are being fetched; check_quiz
says which arrived") and the app resolves them one at a time afterwards. The inbox uses the same queue.

### 5b. `find_free_media` (new; reads; app open only)
"Searches Wikimedia Commons for free audio or video and returns real file titles to use as `free`."
Input `{ query (up to 100), type: "audio" | "video" }`. Answer: up to 8 of `{ title, seconds, bytes, mime,
author, licence }`. The text comes from strangers: hinted as untrusted (R6). It is the cure for made-up file
names; the guide tells the assistant to search before it names a `File:`. Closed app: "needs Quizmage open; name
it with `{of, play}` or describe it in `want`".

### 5c. Wider
- `create_quiz`, `add_round`, `add_questions`: the draft's `audio` / `video` (§4). Answers add "Files the person
  must add: n. Free clips being fetched: m."
- `get_round`: a question's `file` gains `bytes` and `source` (what part of what it is); new `wanted` (and
  `answerWanted`): `{type, what, name?, from?, to?, free?, state}`, where `state` is `"waiting for the person"`,
  `"fetching"`, `"not found for free"`, `"cannot convert on this device"` or `"too big"`.
- `get_quiz`: `media` gains `wanted` (count) and `roomBytes` (what is left of 250 MB) — both only while the quiz waits for files.
- `check_quiz`: the `file` sentence becomes "audio or video: set_media (a free clip, or `want` to ask the
  person)"; data gains `wanted: [{roundId, round, questionId, question, type, what, state}]`; the text gains "Files
  the person still has to add: n — tell them to open the quiz in Quizmage and press “Add files”."
- `update_question`: unchanged in shape; its two refusals about clips now point to `set_media`.

Hints: `set_media` changes; `find_free_media` reads and returns outside text. Neither asks the person: a cut and
a removal have Undo (R2). Descriptions stay ≤ 500 characters, names ≤ 30, field descriptions ≤ 150 (the
catalogue's tests).

### 5d. `get_guide`
A new section "Audio and video" (`core/src/draft/guide-media.ts`) replaces "No audio, no video" for the tools,
and `TOOLS_NOTE` (`tools/read.ts:23`) loses "added by the person, not by you". It teaches, in this order:
1. You cannot send or hear a file. You choose between a free clip and the person's own file.
2. Free first when the thing is free by nature (anthems, speeches, animal sounds, classical recordings,
   pronunciations): `find_free_media`, then `free`. Never name a `File:` you did not get from a search or from
   `{of, play}`.
3. Chart music, film scenes, TV: always `want` — describe it so a person can find it in their own files
   ("Bohemian Rhapsody by Queen, the opera part, about 3:05–3:35"), give `name`, give `from`/`to` when you know
   the place, and say in the note what the host should accept.
4. Keep clips short: 10–30 s. Times are seconds of the file.
5. After the person added files, read the round: you see lengths, not sound. Ask the person how it sounds before
   you cut again; a cut can be undone only by them.
6. Closed app: put every `audio` / `video` into the one `create_quiz`; free clips and the list of files wait for
   the person.
The pasted-prompt guide ("Make a quiz with AI") gets this section only after Moni's try (a flag on
`draftGuide`); the converter accepts the fields everywhere from the start.

## 6. What the app does

- **Filling a slot** (`miniapp/src/wanted/fill.ts`, lazy): the picked file goes the editor's own way
  (`questionFiles(...).pick`, `editor-files.ts:145-164`) with one step before it: when the slot has `from`/`to`,
  or the file must be cut anyway (`mustCut`), and `canCut(type)`, it is cut with `cutClip` (video 720p, "medium",
  the type's `maxBytes`), no window. `to` past the file's end is brought to the end; `from` past the end → not
  cut, the row says so and offers the cut window. No encoders: a file that fits is taken whole and the row says
  "plays whole"; one that does not fit gets today's refusal text. The clip answers the request it was cut for and no
  other: when the slot asks for another file by the time it is ready (another song, another part, a video), the quiz
  stays as it is, the clip is taken off the device and the row says "asks another". A cut keeps its file's text tags
  (title, artist) and never its cover art.
- **Several files at once** go by `matchFiles` (§4): by name, in Cyrillic or Latin letters; a bare number by place.
- **Copy before encode** (MD-00, 2026-12-24: confirmed in Chromium; Safari open): an MP3 or M4A that only needs
  trimming is cut by copying its packets — no encoder, no quality loss, works where `canCut` is false. Else
  `cutClip`. MP3 stays MP3 and needs `copy: {mode: "forced", shiftTolerance: Infinity}`; M4A stays M4A. The piece
  may be up to 0.3 s longer than asked (whole packets).
- **Free clips** (`miniapp/src/wanted/free.ts`, lazy; beside `screens/ai/pictures/`): `{of, play}` → the
  article's Wikidata item → P51 / P85→P51 / P990 / P443 / P10 → a Commons title. `lookUpClips` (a sibling of
  `lookUpFiles`, `prop=videoinfo`) gives length, size, the MP3 transcode and the credit. **Audio:** the MP3
  transcode (`transcodekey: "mp3"`; for a source that is MP3 already, the original — MD-00) is fetched (source at
  most 30 MB), trimmed to `from`/`to` or to the first 60 s when no cut was asked
  and it is longer than 3 minutes (said in the answer), imported like a picked file, `credit` and
  `source.commons` set. **Video** (kept by MD-00: VP9 and VP8 WebM → MP4 worked in Chromium): the smallest WebM derivative of
  at least 480p (today `480p.vp9.webm`; the list also has QuickTime and streaming entries to skip), at most 60 MB,
  converted to MP4 by `cutClip`; only where `canCut("video")` and `canRead` say yes, else `freeState: "cannot-convert"`. MIDI and
  anything Commons calls neither audio nor video: "not found". A sound whose MP3 is not made yet: `cannot-convert`.
  As built (MD-07, 2026-12-24): `fillFree({app, questionId, place, signal?})` tries one place and answers with the filled
  place (`isFirstMinute` when only that was kept) or a reason. Only `not-found`, `cannot-convert` and `too-big` are written
  as `freeState`; `busy`, `offline` and `space` leave the quiz as it was, for the queue to try later. A clip taken whole
  has a `source` as well (0 to its end), for its `commons` title.
  **As built (MD-11, 2026-12-25): video.** *Which copy* (`wanted/free-copy.ts`, by `transcodekey`, never by place): the
  smallest WebM of at least 480 lines (480p, else 1080p); else the file itself when it is a WebM (VP9 or VP8 where Commons
  names the codecs); else the tallest smaller one (240p). DASH, HLS and `360p.mpeg4.mov` are never taken; no copy at all:
  `cannot-convert`. A copy whose size is known — `bandwidth` × length, or the file's own — to be over 60 MB is passed over
  for the next one; all of them: `too-big`, nothing downloaded. *Which part:* a sound's rule, unchanged — the part asked for;
  without one the whole film up to 3 minutes, of a longer one the first minute, and it is said. *Conversion:* `cutPart` →
  `cutClip` (720p at most, "medium"), always, so what goes in is an MP4; a WebM never does, also when the cut comes back
  empty-handed (`cannot-convert`, not `cannot-cut`). *A browser that cannot:* without `AudioEncoder` and `VideoEncoder`
  Wikimedia is asked nothing at all; with them but without H.264 or a sound codec for MP4 (`canWriteMp4`) only the question
  about the file is asked and nothing is downloaded. *Times:* a download may take 5 minutes (a sound 2; 60 MB at 2 Mbit/s
  take four), then `busy`; a conversion 5 minutes, then `failed` (tried again as every `failed`; not final, for a page that
  stood still in the background is late too). *Budget:* the bytes of a visit are counted as they come, also those of a
  download that ends with nothing. `find_free_media` lists only what can be fetched, for sounds and films, and the article's
  film is P10. **Open:** Safari and Firefox (no WebKit where this was built), and every live answer (STACK, "Media").
- **The queue** (`miniapp/src/wanted/queue.ts`): one clip at a time, never over a game, stops with the session
  or the quiz; a failure writes `freeState` and moves on. It runs after a bulk tool call, after an inbox quiz is
  kept, and when a quiz with unresolved `free` is opened (also with the switch off: the fields are quiz data).
  As built (MD-09, 2026-12-24): a clip belongs to whoever asked — the assistant's session, or the creator once the quiz was
  opened — and goes on while one of them is there. The quiz may be open or only stored (`wanted/shelf.ts`). "Add files"
  stays beside "Fetching…": nobody has to wait for a clip they have. Without a connection a clip is counted among the
  files to add, and fetched when there is one; without room on the device it waits for the quiz's next
  opening. A clip that could not be had just now is left alone for a minute, or drawing the screen would ask again for ever.
  As built after the two reviews (2026-12-24; DECISIONS of that day):
  - **What is final and what is not.** Written as `freeState` (the person's turn): `not-found` (only a missing file,
    HTTP 404 or 410), `cannot-convert` (the browser cannot read the format), `too-big`, `too-short` (the clip ends before
    `from`; the answer states its length) and `cannot-cut` (a part was asked and this browser cannot cut: the whole file
    is **not** taken in its place — the row says to add the file on a computer or one that is cut already). Everything
    else leaves the quiz as it was and is tried again: `busy` (429, 5xx, any other refusal, a download over 120 s),
    `offline`, `space` (only `QuotaExceededError`), `quiz-full` (the 250 MB of the quiz), `failed` (anything else that
    broke — logged with `console.error`, never called "no space" or "not found").
  - **`set_media` never says "Nothing was changed" once the wait is written.** It answers `missed` with the reason and
    that the question now waits for the person; only a question that was deleted meanwhile is `gone`.
  - **The queue tells the truth.** `busy` stops the whole queue for 60 s, then twice as long each time up to 15 min;
    `offline` waits for the `online` event or a minute; `space`, `quiz-full` and `failed` are tried again by a timer (cleared
    with the creator) up to three times, then wait for the quiz's next opening. The line shows the reason ("1 free clip is
    waiting: this device has no room…"); `get_round` and `check_quiz` report "waiting to try again: …", "waiting for the
    person to allow the download in Quizmage" or "not fetched yet…" instead of "fetching" (`StoredQuiz.clipWaits`).
  - **Limits on downloads, for every path** (`ClipQueue`): the first `WANTED_PER_QUIZ_MAX` places of a quiz; 40 clips or
    300 MB a visit, then the line asks with a button "Fetch n more clips"; a quiz that came from a file
    (`storage/clip-consent.ts`, pref `clips.ask`, survives a reload; a copy made in the library inherits the mark, no
    quiz the person still has loses it, and a deleted quiz gives it up — legal review of 0.80.0) and a connection with
    `saveData` wait for that tap from the start; a download starts only with 200 MB free beyond the clip; an inbox quiz keeps at most
    `INBOX_CLIPS_MAX` (20) free clips, the rest become the person's files. All requests to Wikimedia (pictures, clips,
    `find_free_media`) share one limiter (`screens/ai/pictures/net.ts`): 3 at once, 150 a minute.
  - **Only a named, free licence** (legal review of 0.80.0): a file whose `LicenseShortName` is empty or has `NC` or
    `ND` is "not found" for a free sound, in `find_free_media` and for a picture (`commons.ts` `isFree`).
  - **A clip that is not as asked says so later too**: `source.note` (`first-minute` | `shorter`) is kept with the clip,
    shown in the editor's facts and in `get_round`.
  - **Undo that lasts** (`agent/undos.ts`): every change of a question's file by an assistant is kept with the old media
    id for 7 days in `quizzard-quiz-agent` (at most 40), listed in the assistant's sheet under "Changes you can take
    back" with **Restore**; the first opening's sweep skips those files (pref `clips.kept`, which expires by itself).
    Disconnect keeps them (they are the person's safety net, not the assistant's). A deleted quiz takes its changes
    with it (Undo of the delete returns them), and a mount drops the ones older than 7 days or of a quiz that is gone,
    with the beta switch off too (`agent/agent-kept.ts` in the assistant's chunk, fetched with the switch off only where the pref `agent.undos` says one is kept;
    legal review of 0.80.0). No Undo is offered when the old
    bytes cannot be read, and an Undo that changes nothing says so. A `want` that takes a person's picture off says so
    in the answer.
  - **Cuts by an assistant**: one at a time per app ("Still cutting; read the round again"), ended with the call's
    signal and after 5 minutes at most; a part that is the whole clip is refused ("nothing to cut"); a cut that ends
    after its call was answered and failed (also `changed`) is toasted and reported with the next call on that quiz.
  - **Words of a stranger**: `want` and `name` are one plain line (no control or format characters, 200 at most) when
    written and again where shown, inside quotation marks and a `<bdi>` after the app's own label ("Asked for:"); a
    `want` with `://` or `www.` is refused (`want-address`).
  - **Hints**: `set_media` is destructive (MCP) and consequential (WebMCP); `find_free_media`, `set_media`, `create_quiz`,
    `add_round`, `add_questions` and `update_question` are open-world; only `update_*` is idempotent.
- **An assistant's cut of a stored clip**: the stored blob → `cutClip` (or the packet copy) → a new entry with
  `source` → the question points at it. The toast is the app's "replaced" Undo, worded for the assistant.
- **Inbox** (parent §4d): pictures as today, before the quiz's turn. Clips are **not** fetched there: the quiz
  is kept with its wanted files and the queue takes over. Nothing is ever dropped — a clip that cannot be had
  stays a wanted file the person sees. The relay refuses a closed `create_quiz` with more than
  `INBOX_CLIPS_MAX` (20) free clips, in a sentence.

## 7. What the person sees (phone first)

One loud line when they must act; items one under another; the action lives where the thing is.

1. **Quiz screen**, above the rounds, only while files are wanted: **"Add the 6 files this quiz is waiting for"**
   with one button **Add files**. Fetching: a quiet line "Fetching 2 free clips…".
2. **The sheet "Files to add"** (`miniapp/src/wanted/sheet.ts`, lazy), a `<dialog>` like the app's others:
   - top: **Choose all at once** — "Pick them together; Quizmage matches them by name. Use files you have the right to use."
     (`<input type="file" multiple accept="audio/*,video/*">`)
   - then one row per file, in play order: `1 · Sound · Round 2, question 3` / the assistant's words / `Keep
     0:00–0:20` / **Choose file**.
   - a filled row: the file's name and length, "cut to 0:00–0:20", **Listen**, **Change the cut** (the cut
     window, opened with that start and end), **Take off**.
   - files that matched no row: "Which question is “track07.mp3” for?" with the open rows as buttons.
   - progress in the row ("Cutting… 40 %"); the sheet can be closed, the work goes on, the line on the quiz
     screen counts down.
3. **The question's editor**: above the kind's own file picker, "Wanted: <words> · keep 0:00–0:20" — the picker
   below is the same one as always and fills the slot.
4. **The inbox's line** in the library gains "· 6 files to add" before **Open**.
5. **An assistant's cut**: a toast "Your assistant cut this clip to 0:12–0:40 · Undo"; in the list of what was
   done: "Cut a clip", "Asked for a file", "Added a free clip", "Took a clip off".
6. Free clips show their credit where pictures do: the editor, under the file, and the quiz's **Credits** (MD-14).

| Key | English | Bulgarian (draft) |
|---|---|---|
| line | Add the {{n}} files this quiz is waiting for | Добавете {{n}}-те файла, които този куиз чака |
| line, one | Add the file this quiz is waiting for | Добавете файла, който този куиз чака |
| button | Add files | Добави файлове |
| fetching | Fetching {{n}} free clips… | Тегля {{n}} свободни клипа… |
| sheet title | Files to add | Файлове за добавяне |
| all | Choose all at once | Избери всички наведнъж |
| all, hint | Pick them together; Quizmage matches them by name. Use files you have the right to use. | Изберете ги заедно; Quizmage ги разпределя по име. Използвайте файлове, които имате право да ползвате. |
| row | {{type}} · Round {{r}}, question {{q}} | {{type}} · Рунд {{r}}, въпрос {{q}} |
| types | Sound / Video | Звук / Видео |
| keep | Keep {{from}}–{{to}} | Остава {{from}}–{{to}} |
| pick | Choose file | Избери файл |
| listen | Listen | Чуй |
| recut | Change the cut | Промени изрязването |
| off | Take off | Махни |
| unmatched | Which question is “{{name}}” for? | За кой въпрос е „{{name}}“? |
| cutting | Cutting… {{percent}} % | Изрязвам… {{percent}} % |
| whole | This browser cannot cut clips. The file plays whole. | Този браузър не може да изрязва клипове. Файлът се пуска целият. |
| shorter | The file is shorter than the part that was asked for. | Файлът е по-къс от частта, която е поискана. |
| asks another | The question asks for another file now. Choose the file again. | Въпросът вече иска друг файл. Изберете файла отново. |
| not taken off | Another file is here now, so nothing was taken off. Change it in the question. | Тук вече има друг файл, затова нищо не беше махнато. Сменете го във въпроса. |
| no longer wanted (toast, Undo) | The question no longer waits for a file | Въпросът вече не чака файл |
| not free | No free clip was found. Add your own file. | Не намерих свободен клип. Добавете свой файл. |
| free, not usable | The free clip cannot be used here. Add your own file. | Свободният клип не може да се използва тук. Добавете свой файл. |
| free, too big | The free clip is too big. Add your own file. | Свободният клип е твърде голям. Добавете свой файл. |
| from Commons | From Wikimedia Commons · {{credit}} | От Wikimedia Commons · {{credit}} |
| editor | Wanted: {{what}} | Търси се: {{what}} |
| toast | Your assistant cut this clip to {{from}}–{{to}} | Асистентът ви изряза клипа до {{from}}–{{to}} |
| inbox | · {{n}} files to add | · {{n}} файла за добавяне |

German follows the same table when the texts are final (`de` is a release language).

## 8. Legal and privacy

- **No new recipient.** Wikimedia (Commons, Wikidata, the Wikipedias) is already where pictures come from; the
  same hosts get the same kind of request, so the person's IP address goes there as it does for pictures. New:
  the **search words** of `find_free_media` (the assistant's, not the person's files) and larger downloads.
  `privacy.md` names audio and video beside pictures and the search; `screens/ai/pictures.ts:6` ("nothing but
  titles, codes and file names leaves the device") is reworded.
- **Nothing of a file reaches the relay or the assistant.** The assistant gets a file's name, length, size and
  credit (the name and length it gets today). `ai-notice.md` says so in one sentence, and that the words of a
  wanted file were written by the assistant.
- **The inbox** stores the same sealed quiz as before; it may now contain wanted files (text). No new retention.
- **Licences.** Commons hosts free works only; the credit line ("Author · Licence · Wikimedia Commons") is kept
  on the file and shown in the editor, as for pictures. Open for `legal-reviewer` before release: whether a clip
  played to a room under CC BY / BY-SA needs its credit where the audience can see it (a credits line at the end
  of the game or in the exported page). The same question exists for pictures today; the answer applies to both.
- **The person's own files** are their business, as today (Terms). The app fetches from **no address but
  Wikimedia's**: an assistant cannot make it download from a streaming site, by design, and the guide tells the
  assistant so.
- CSP: no change expected (same hosts; `media-src blob:` is there, `app/index.html:4`); MD-07 asserts it.

## 9. Not in step 2, and why

- **YouTube, Spotify, any streaming or web link.** Their terms forbid it, most of it is not free to copy, and no
  browser can fetch it without a server of ours in the middle — which would make Quizmage the downloader.
- **Fetching any address an assistant names.** It would let a tool make the person's browser call addresses
  inside their own network; and the licence would be unknown. (Changes parent §5's "a link the app can fetch".)
- **Recording from the microphone or camera.** A new permission, a new screen and new formats per browser; it is
  a creator feature for people first — a SPEC of its own, the assistant then gets it for free as a slot filler.
- **AI-made audio or voices.** Needs a paid service and a server; Quizmage would have AI of its own, which
  changes the AI notice and the EU AI Act position.
- **Fade and volume.** The cut has neither; the hook exists (§2a). After Moni has heard cuts made by an assistant.
- **"Play only this part" without cutting.** It would put whole songs into exported quizzes and needs the player
  and the rooms to change.
- **Music under questions** (the playlist, Quizmage's own pack) as tools: last task of the plan, may move to 2b.
- **Changing an existing quiz's media with the app closed**; files through the relay; the assistant hearing or
  seeing a clip (transcripts, waveforms); step 3 (quizmaster).

## 10. Done when

- Closed app, phone: "make a music quiz, 2 rounds, national anthems free and 5 pop intros from my files" → on
  opening Quizmage the anthems are in with credits, one line asks for 5 files, one pick fills them, each cut as
  asked, the quiz plays. No pairing again, no second app open.
- Open app, computer: "cut question 3 to the chorus, 0:45–1:05" changes the clip while the person watches; Undo
  brings the old one back; `get_round` shows the new length and its source.
- `check_quiz` names every file still wanted and why. A made-up `File:` becomes a wanted file, never a broken
  question.
- Switch off: nothing new is loaded or requested, the first open is inside 75 KB; a `.quiz` file with wanted
  files still shows the line and the sheet.
- Exported quiz and a room's game hold no `wanted` text. `pnpm verify`, e2e, a11y green; legal texts updated;
  tried by Moni on his phone and his computer.

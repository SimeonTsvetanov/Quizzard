---
description: How {App} handles your data: what stays in your browser, what leaves your device and only when you choose, the hosts involved and your GDPR rights.
---
<!-- From the forge template app-shell/templates/legal/privacy.md (legal-pages §2, 2026-11-07), filled for Quizmage on 2026-11-22 with the wording of GG Counter's and TeamSync's privacy texts where the facts are the same, and checked against the code the same day (where: docs/DECISIONS.md 2026-11-22 "Policy pages filled"). Not legal advice. One bullet per layer the app really has: no feedback webhook, no API, no AI service (the AI windows only copy and paste text; DECISIONS 2026-11-28). {App} and {privacy email} are filled by scripts/generate.ts from app.config.ts. -->

**Privacy** — Last updated: 16 December 2026

- **Who is responsible:** {App} is made by Simeon Tsvetanov, Bulgaria (contact: {privacy email}). The
  names, players and scores you enter stay on your device and under your control only, except the
  team names and answers of a quiz you play online (see "Playing a quiz online" below); where data
  reaches us, the section "When data reaches us" below applies.
- **In the browser:** {App} and its tools (Teams, Scores, Answer sheet and Quizzes) run
  on your device. Names,
  players and scores are not uploaded anywhere (except, in a quiz played online, the team names,
  answers and standings that go through that game's room, below), and they are never put in the page address (only
  the number of teams can be, e.g. `#/teams?teams=4`). Apart from the rooms of a quiz played online
  (below), there is no server of our own, and the app
  loads no fonts, scripts, images or trackers from third parties. The one exception: free pictures
  (Wikimedia, FlagCDN, the Art Institute of Chicago), fetched only when an AI assistant's answer names them (see below).
- **Stored on your device only:** everything below is kept in your browser's local storage on this
  device; the quizzes you make with Quizzes are kept in your browser's IndexedDB database
  on this device. Nothing is kept in cookies or the browser's private file storage.
  - **{App} itself:** your settings (theme, background and language), whether the app
    already asked the browser to keep its data, the tool you opened last, the last
    version whose "What's new" you saw, dismissed prompts (when you last closed the offer to
    install the app) and an unsent problem report draft (its type, title and text).
  - **Teams:** your last names list (so it is still there next time), the number of teams, the
    last teams you made (the names in each team, so they are still on screen after the page
    reloads, until you make new teams or select **Clear and start over**), and a short code made
    from the last list you made teams from (not the names themselves) with how many times in a row
    teams were made from it.
  - **Scores:** your game — player names, the colour you gave a name (if any), when each player was added, their scores and when the
    game was last changed, and for each
    player a history of their most recent score changes (the points of each change and when it was
    made, up to 50 per player).
  - **Answer sheet:** your team's game — each round's name, the answers you wrote, whether you
    marked each one right or wrong, what a right answer is worth in each round (and for a single
    question when it differs) and the round's bonus points, and whether you chose to hide the
    answers on the screen.
  - **Quizzes:** the quizzes you make — each quiz's name, its rounds (name, rules, time and
    points per question), the questions with their answers, options and explanations, and when the
    quiz was made and last changed, and your own note to each question. The pictures, audio and
    video you add to a quiz are kept as files in the same database, each with its name, size,
    length or dimensions and a small preview picture; a photo is scaled down and saved again
    without the data the camera wrote into it (such as the place it was taken), audio and video
    are kept as you added them, or — when you cut and shrink one — as the smaller file your
    browser makes on your device with the Mediabunny library that comes with the app; the clip is
    not uploaded, and only the cut file is kept. A picture, an audio clip or a video you add to an answer, and a song you add as
    music under a question (one by one or as a playlist), are kept the same way as a question's own file. A game you are playing (team names, scores and the tiebreak's marks, when you play alone the answers you tapped or typed and whether you marked each one right or wrong, where the
    game is, whether questions run by themselves, whether the time-up sound is on, each team's hero and colour, whether the heroes are on and the
    language you picked while playing, and which song the breaks' music stopped at and where) is kept in local storage, and so is whether you last switched the heroes on, so the next
    new game starts the same way; a quiz exported to one file keeps both the same way in the browser that opens that file, where the browser allows it. Which of the wizard's tips this device has already shown is kept in local storage
    too, so each tip shows only once; **Show the tips again** in Help forgets it. Whether a round's questions show as cards or as a list is kept there as well. If you close or reload the page right after a change, that
    quiz is kept for a moment in local storage and moved into the database the next time you open
    Quizzes. With the first media file you add, the app asks the browser to keep this
    site's storage persistent (`navigator.storage.persist()`), and before storing a file it asks
    the browser how much space is free (`navigator.storage.estimate()`). Local storage also keeps whether this
    device has already seen the short celebration of a first quiz that is ready to play, so it is shown only once.
    A game played online also keeps, with the game, its room's PIN, the room's host key (a random code that lets
    this device take the room back after a reload), which team is which phone, the lobby's team names and heroes,
    and each team's answers and your marks; and, only if you turned it off with `?online=off`, that **Play online**
    is off on this device.
  - **A phone in a game played online** (the page `quizmage.com/join`): the room's PIN, the team's seat number,
    a random token that lets the phone come back to its seat after a reload, and a time ten hours after it joined —
    kept in local storage and deleted when the room says goodbye to the open page, or else the next time the join
    page is opened after that time or with another room's PIN; and, for this tab only, whether the page already
    reloaded once for a newer version of the room.
  - **Files you make with Quizzes:** **Export to play** and **Save quiz file** write a
    file on your device that contains the quiz and its pictures, audio and video (the quiz file
    also your notes; the exported file carries them inside but never shows them on the stage).
    These files leave your device only when you send or share them yourself; **Share** hands the
    quiz file to the app you choose in your device's share menu.
  - **Separate from the author's other apps:** {App} is on its own web address (`quizmage.com`).
    The TeamSync and GG Counter sites are on another address, so your browser keeps their data apart:
    {App} cannot read, change or delete what they saved, and they do not see {App}'s data.
  - When the app reloads itself — to put a new version in at a quiet moment, or because part of a
    new version cannot load — this tab's session storage keeps the time of that reload until the tab
    is closed, so the app never reloads in a loop.
  - **The earlier address:** until December 2026 {App} was called Quizzard and lived at
    `simeontsvetanov.github.io/Quizzard/`, which now leads to `quizmage.com`. What you saved there
    stays in your browser under that address; {App} at `quizmage.com` cannot read, change or delete
    it and starts empty. To delete it, use **Clear my data** in the old copy if your browser or phone
    still has one, or clear the site data of `simeontsvetanov.github.io` in your browser — that also
    deletes the data of the author's other apps on that address.

  None of this leaves your device or is synced anywhere (a game played online: see below). **Settings → Your data** shows what
  each tool and {App} itself have saved, with a **Clear** for each tool; **Export my data** and
  **Import data** cover {App}'s settings and the tools' data in one file (not the quizzes in
  Quizzes), and **Clear my data** deletes all of it, the quizzes included. Clearing this site's data in your browser removes everything
  {App} saved.
- **Offline copy:** so {App} works without internet, your browser keeps an offline copy of the
  app's own files (not your data) in its Cache Storage, managed by a service worker. If you tap
  **Keep data on this device** in Settings → Storage, the app asks the browser to keep this site's
  storage persistent (`navigator.storage.persist()`), so it is not cleared automatically when space
  runs low. Clearing this site's data removes both.
- **Make a quiz with AI:** {App} does not contact any AI service. You copy the instructions to
  an assistant of your choice and paste its answer back; the text is read and checked on your
  device. **Copy and open** opens the assistant's own website in a new tab; for ChatGPT the
  instructions are in that page's address, so ChatGPT receives them when the page opens, before you
  send them. **Paste** reads your clipboard when you press it. In browsers where you have allowed {App}
  to see what you copy (Chrome, Edge), an AI window that waits for an answer also reads the clipboard
  when you come back to the page, and takes only an assistant's answer from it, never over text you
  typed; {App} never asks for that permission by itself. What you type into the assistant is covered
  by that assistant's own privacy terms. Your choices in its form, the assistant you picked and which AI
  window you used last are kept in this browser's local storage for the next time. So that the same topic
  does not bring the same questions again, the short answers of the last questions you took from an
  assistant (up to 60 per language, such as "Lake Baikal" or "1989") are kept there too, and the next
  instructions ask the assistant not to use them again; they reach an assistant only inside instructions
  you give it yourself. **Forget answers from earlier AI quizzes**, under the form of an AI window,
  deletes only them (**Undo** brings them back for a few seconds). **Clear** next to Quizzes in
  **Settings → Your data** deletes them too, together with all your quizzes.
- **Playing a quiz online (beta):** only when the quizmaster taps **Play online**, {App} opens a room
  for that game on `rooms.quizmage.com`, a service of ours run for us by Cloudflare (Cloudflare Workers
  and Durable Objects, as our processor). Teams join it on their phones at `quizmage.com/join` with the
  room's PIN. While the game runs, the room holds: the quiz's language; each team's name, hero and seat
  number with the fingerprint of a random token its phone keeps; the host key's fingerprint (never the key
  itself); what the phones are shown — each round's name and rules text, each question's words with its
  options and time, then its right answer, each team's result and points and the standings; and each team's
  answers, which the room passes to the quizmaster's device. The rest of the quiz — questions not yet shown,
  explanations, pictures, audio and video — and your notes are never sent.
  Everyone in the room sees the team names and the standings. **Deleted:** everything in a room is
  deleted thirty minutes after the quiz ends, at once when the quizmaster closes it (**New game**, Back in
  the lobby, or going on with points by hand; if that device is offline then, at the other times here), and at the latest ten hours after it was opened; a room is
  never listed anywhere. Cloudflare's storage may keep its own recovery history of a room for up to
  30 days, which we do not use. Like any website, the room receives your IP address and your browser's
  user agent with each request; it uses the IP address (an IPv6 address by its first half) only as the key
  of Cloudflare's one-minute counters that limit how often rooms can be opened and joined from one address,
  and never stores or logs it. Our logs of the rooms hold only event names and
  counts — never a PIN, a name, an answer, a token or an address. A game you play on this device only
  sends nothing.
- **Pictures for a quiz made with AI:** only when an assistant's answer that names pictures is
  pasted or shared into an AI window, {App} fetches them itself, from free sources only:
  - **Wikimedia** (run by the Wikimedia Foundation): Wikipedia (en.wikipedia.org, bg.wikipedia.org,
    de.wikipedia.org) and Wikidata (www.wikidata.org) for the pictures of the articles named, then
    Wikimedia Commons (commons.wikimedia.org, thumb.wikimedia.org, upload.wikimedia.org) for the files,
    under its own [privacy policy](https://foundation.wikimedia.org/wiki/Policy:Privacy_policy);
  - **FlagCDN** (flagcdn.com, by Flagpedia.net) for country flags;
  - **the Art Institute of Chicago** (api.artic.edu, www.artic.edu) for public-domain artworks, under
    its own [privacy policy](https://www.artic.edu/privacy-policy).

  Each of them receives the usual data of a web request — your IP address, your browser's user agent
  and the titles, codes or file names asked for — and nothing else. The pictures are stored in your
  quiz with their author and licence, which the question's editor shows.
- **Quizmage's music:** only when you press **Use Quizmage's music**, the app downloads the songs your
  quiz needs from this same website (GitHub Pages, as for the app itself; no other service is
  contacted). They are free music (CC0: their makers gave up their rights) and are stored in your quiz like a song of
  your own, with their title, artist and licence.
- **Sharing to the installed app (Android):** when you share a text from another app to the installed
  {App}, the app's service worker takes it on your device, keeps it for a moment in the browser's
  Cache Storage and deletes it as soon as Quizzes shows it in an AI window. An answer that stops
  mid-way is kept there until its next part is shared or the window is closed, and is no longer used
  after an hour. Nothing is sent to a server.
- **Sharing and copying:** the text you share is made on your device and leaves it only when you
  share it. **Share** and **Copy** in Teams send the teams (the names in each team and how many
  people each has) and a last line "— Made with {App}N" with a link to {App}, where N is how many
  times in a row teams were made from the same list of names on this device (for example
  "{App}3"); it says nothing else about you; **Share** in Scores sends the leaderboard (player names, scores, the date and time, and
  a link to {App}); **Share result** at the end of a quiz game sends the quiz's name, every team's place, name
  and points (and who won a tie) or, played alone, your points, and a link to {App} — in an exported quiz file too, where it uses your
  device's share menu or the clipboard; **Share app** sends the name and the link of {App}. The text goes to the app you
  choose in your device's share menu, to WhatsApp, or to the clipboard, and is then covered by that
  app's own privacy terms. Nothing is ever shared automatically.
- **No accounts, no ads, no tracking, no cookies, no analytics.**
- **Problem reports:** **Report a problem** never sends anything by itself. **Open on GitHub**
  opens GitHub's "new issue" page with your text filled in; the text is part of that page's
  address, so GitHub receives it when the page opens, and it becomes a **public** issue only when
  you submit it there (you need a free GitHub account; the GitHub Privacy Statement applies; without
  one you can write to us by email instead, see below). Technical details are added only if you tick
  them — only the app version is ticked at the start: the others are your browser's user agent
  (browser, version and operating system), the screen size, whether the app is installed, your
  browser's language and the time. Never your names, players or scores; you see every detail before
  you send. The error screen sends nothing: **Copy details** copies
  the error message, where in the app's code it happened, the last action, the app version, your
  browser's user agent, whether the app is installed and the time to your clipboard.
- **Links to other sites:** links to other sites, such as GitHub, LinkedIn, WhatsApp, Buy Me a Coffee and the sources named on the pages of the tools, open those
  sites, which have their own privacy policies. In a quiz exported to one file, the Quizmage logo is a link
  to the Quizmage site; it opens only when someone selects it.
- **Hosting:** the site is hosted on GitHub Pages. GitHub logs visitor IP addresses for security
  purposes — see the GitHub Privacy Statement. The name `quizmage.com` is registered with Cloudflare,
  which also answers the lookups of that name (DNS); the pages themselves come from GitHub, not
  through Cloudflare.

## When data reaches us (GDPR Art. 13)

This applies only to an email you send to one of our addresses at `quizmage.com`, to a GitHub
issue you submit and to the room of a quiz played online.

- **Controller:** Simeon Tsvetanov, Bulgaria — {privacy email}.
- **What and why (purpose):** your message, your email address and any technical details you
  included — to answer you and to fix the problem you report; in a room of a quiz played online,
  the team names, heroes, answers and results listed above — to run the game the quizmaster and the
  teams started, and the IP address — to protect the rooms from being flooded.
- **Legal basis:** legitimate interest in answering the messages people send, in running the
  online game people start and in keeping {App} working (Art. 6(1)(f) GDPR).
- **Recipients:** Cloudflare (receives an email sent to an address at `quizmage.com` and forwards
  it to the contact mailbox, and runs the rooms of online play for us as our processor) and Google
  (provider of that mailbox); for issues, GitHub, which hosts and publishes them under its own privacy
  statement.
- **Transfers outside the EU:** Cloudflare, Google and GitHub may process this data outside the EU, in
  particular in the USA; a room of online play runs in the Cloudflare data centre nearest the device that
  opened it. Each states that it takes part in the EU–US Data Privacy Framework (Commission adequacy
  decision of 10 July 2023); Cloudflare also uses the EU standard contractual clauses. See their privacy
  statements.
- **Retention:** a room of online play as described above (deleted with the room, at the latest
  ten hours after it was opened). Emails are deleted at the latest one month after the conversation ends. Public
  GitHub issues stay public until we delete them; you can edit your text on GitHub at any time or
  ask us at {privacy email} to delete the issue.
- **Your rights:** access, rectification, erasure, restriction, objection and data portability —
  write to {privacy email}. You can also complain to the Commission for Personal Data Protection (КЗЛД),
  2 Prof. Tsvetan Lazarov Blvd, 1592 Sofia, kzld@cpdp.bg.

- **Contact:** {privacy email}

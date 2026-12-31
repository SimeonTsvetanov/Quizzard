---
description: How {App} handles your data: what stays in your browser, what leaves it and when, how page openings are counted, and your GDPR rights.
---
<!-- From the forge template app-shell/templates/legal/privacy.md (legal-pages §2, 2026-11-07), filled for Quizmage on 2026-11-22 with the wording of GG Counter's and TeamSync's privacy texts where the facts are the same, and checked against the code the same day (where: docs/DECISIONS.md 2026-11-22 "Policy pages filled"). Not legal advice. One bullet per layer the app really has: no feedback webhook, no AI service; since 2026-12-16 one server of our own, only for "Play online" (services/rooms) (the AI windows only copy and paste text; DECISIONS 2026-11-28); since 2026-12-23 a second one, the relay of "Connect an assistant" (services/agents), reached only on a device with that beta switched on — every retention there was read from services/agents/src and wrangler.jsonc that day (docs/agents/PLAN.md AG-08); free sounds, files to add and the 7-day Restore were read from miniapp/src/wanted and src/agent on 2026-12-24 (docs/agents/media/PLAN.md MD-10). {App} and {privacy email} are filled by scripts/generate.ts from app.config.ts. -->

**Privacy** — Last updated: 31 December 2026

- **Who is responsible:** {App} is made by Simeon Tsvetanov, Bulgaria (contact: {privacy email}). The
  names, players and scores you enter stay on your device and under your control only; where data
  reaches us, the section "When data reaches us" below applies.
- **In the browser:** {App} and its tools (Teams, Scores, Answer sheet and Quizzes) run
  entirely on your device. Names,
  players and scores are not uploaded anywhere, and they are never put in the page address (only
  the number of teams can be, e.g. `#/teams?teams=4`). The app
  loads no fonts, scripts, images or trackers from third parties. Our own server counts how often the pages are opened
  (see "Counting visits" below). Three exceptions, each only when you
  use it: a quiz played with **Play online** goes through a small server of ours (see "Play online" below), an AI assistant
  you connect yourself reads and changes your quizzes (see "Connect an assistant" below), and free pictures,
  sounds and videos (Wikimedia, FlagCDN, the Art Institute of Chicago) are fetched when an AI assistant or a quiz file names them (see below).
- **Stored on your device only:** everything below is kept in your browser's local storage on this
  device; the quizzes you make with Quizzes are kept in your browser's IndexedDB database
  on this device. {App} keeps nothing in cookies or the browser's private file storage (the one cookie of the sign-in
  page of **Connect an assistant** is set by our relay, not by the app; see below).
  - **{App} itself:** your settings (theme, background and language), whether the app
    already asked the browser to keep its data, the tool you opened last, the last
    version whose "What's new" you saw, dismissed prompts (when you last closed the offer to
    install the app), an unsent problem report draft (its type, title and text) and, if you changed it, your
    choice in **Count my visits**.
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
    not uploaded, and only the cut file is kept. With such a clip the quiz notes which part of which file it is, with that
    file's name. A question can also wait for a file you have not added yet: the quiz then keeps the description of it, the
    words its name is matched by, the part to keep and the free clip (a sound or a video) to try first. Local storage keeps which quizzes came
    from a file and wait for your tap before their free clips are downloaded; a copy you make of such a quiz waits too, and
    the note goes when you delete the quiz. A picture, an audio clip or a video you add to an answer, and a song you add as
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
  - **Files you make with Quizzes:** **Export to play** and **Save quiz file** write a
    file on your device that contains the quiz and its pictures, audio and video, with each file's name, the name of the
    file a clip was cut from, and its credit (the quiz file
    also your notes and the descriptions of the files it still waits for; the exported file carries your notes inside but
    never shows them on the stage, and leaves those descriptions out).
    These files leave your device only when you send or share them yourself; **Share** hands the
    quiz file to the app you choose in your device's share menu.
  - **Separate from the author's other apps:** {App} is on its own web address (`quizmage.com`).
    The TeamSync and GG Counter sites are on another address, so your browser keeps their data apart:
    {App} cannot read, change or delete what they saved, and they do not see {App}'s data.
  - This tab's session storage keeps, until the tab is closed: that the opening animation was shown, the time when
    the app last reloaded itself (to put a new version in at a quiet moment, or because part of a new version could
    not load), and on `quizmage.com/join` that the page reloaded once for a newer room, so nothing reloads in a loop.
    What you type in **Search your quizzes** or **Find a question**, and the name and size of the file you last
    exported, stay in this tab's history, so they are still there after a reload.
  - **The earlier address:** until December 2026 {App} was called Quizzard and lived at
    `simeontsvetanov.github.io/Quizzard/`, which now leads to `quizmage.com`. What you saved there
    stays in your browser under that address; {App} at `quizmage.com` cannot read, change or delete
    it and starts empty. To delete it, use **Clear my data** in the old copy if your browser or phone
    still has one, or clear the site data of `simeontsvetanov.github.io` in your browser — that also
    deletes the data of the author's other apps on that address.

  - **Play online:** the device of the quizmaster keeps, with the saved game, the room's PIN and its secret key, the
    teams' names and heroes and their answers. The key and the phones' answers go when that device next learns that the
    room is gone, and at the latest when a new game of the quiz is started or the quiz is deleted; the team names and
    points stay with the saved game until then. A team's phone keeps the PIN, its seat and a secret token, so it comes
    back to the same room after a reload. They are deleted when the room tells the phone that it has ended, or when
    `quizmage.com/join` is next opened more than ten hours after the team joined. If
    you open Quizzes with `?online=off` in the address, the choice to hide **Play online** is kept too.
  - **Connect an assistant (Beta):** nothing, unless you open Quizzes with `?agent=on` in the address: then the choice
    to show **Connect an assistant** is kept. Once you connect an assistant, local storage also keeps whether the
    browser's own assistant was let in, and for assistants outside the browser a random key of this device (a
    secret that is never shown and is sent only to our relay), whether that connection is on and the web address the
    first connected assistant came from (such as `claude.ai`). **Disconnect** deletes them; if there is no internet
    at that moment, the old key (up to five of them) waits there until the relay has been told to forget it.
    The browser's database (IndexedDB) also keeps the key pair for quizzes made while {App} is closed — the private
    key in a form that cannot be read out — and the numbers of the waiting quizzes this device has already added;
    **Disconnect** deletes them too.
    **What the assistant did** is a list in the page's memory only: it is gone when you leave Quizzes or reload.
    When an assistant changes or takes off the file of a question, the question as it was and the file it had before stay
    on this device for 7 days (at most the last 40 such changes, each with the quiz's name and what was done), so that
    **Restore** under **Changes you can take back** can bring them back; local storage notes that such a change is kept, and which
    earlier files stay for it and until when.
    After that the change is deleted when Quizzes next opens with an internet connection — also after you turned the
    beta off — and the old file when you next open that quiz. **Disconnect** does not delete them, because they are there
    for you; deleting the quiz deletes them with its files (**Undo** right after brings them back; without an internet
    connection the changes go the next time Quizzes opens with one), and **Clear** next to Quizzes in
    **Settings → Your data** deletes everything.

  Apart from a game played online and an assistant you connect yourself (both below), none of this leaves your device or is synced anywhere. **Settings → Your data** shows what
  each tool and {App} itself have saved, with a **Clear** for each tool; **Export my data** and
  **Import data** cover {App}'s settings and the tools' data in one file (not the quizzes in
  Quizzes; and never the secret keys of an online room, of a team's place in one or of **Connect an assistant**, which
  stay on this device; your choice in **Count my visits** is not in the file either, so set it again on another device), and **Clear my data** deletes all of it, the quizzes included. Clearing this site's data in your browser removes everything
  {App} saved.
- **Offline copy:** so {App} works without internet, your browser keeps an offline copy of the
  app's own files (not your data) in its Cache Storage, managed by a service worker. If you tap
  **Keep data on this device** in Settings → Storage, the app asks the browser to keep this site's
  storage persistent (`navigator.storage.persist()`), so it is not cleared automatically when space
  runs low. Clearing this site's data removes both.
- **Play online (Beta):** only when a quizmaster presses **Play online**, or a team joins such a
  game at `quizmage.com/join`. The devices then talk to our room server at `rooms.quizmage.com`, which
  runs at Cloudflare. A quiz played any other way sends nothing of the quiz or the game. The same server also
  counts opened pages (see "Counting visits" below).
  - **What passes through the room:** each team's name and hero, its answers, the question on show
    (its text and options, without the right answer), the round's name and rules, the clock and, after
    the reveal, the right answer, the points and the standings, which are passed on to the phones. The quiz
    itself and its pictures, audio and video stay on the quizmaster's device. No account, email address or phone
    number is asked for; a team name does not have to be a real name.
  - **Who sees it:** the quizmaster and whoever looks at the stage see the team names and the answers; the
    phones in the same room see the team names in the standings. Rooms are not listed anywhere.
  - **How long:** the room is deleted with everything in it 30 minutes after the game ends, and at the latest ten hours after it was
    opened. Cloudflare's storage can keep a technical recovery history for up to 30 days; we do not use it.
  - **IP address:** like any server, the room server receives your IP address. It is used only to
    limit how many rooms and connections one address can open in a minute and how many rooms in a day. For the
    daily limit the server keeps, only for a device that opens a room, a code made from the address with a random key that changes every day
    (a salted hash), not the address itself; the code and the key are deleted when the first room of a later day is opened. Our log holds only event
    names and counts (for example "room opened"), never a PIN, a name, an answer or an address.
- **Connect an assistant (Beta):** off for everyone. It exists only on a device where the beta was switched on
  (by opening Quizzes with `?agent=on` in the address), and nothing is connected until you press **Let the assistant
  in** or **Connect** there yourself. An AI assistant you chose then gets tools to read, make and change the quizzes
  in Quizzes while {App} is open on this device; an assistant outside the browser can also make a **new** quiz while
  {App} is closed (see "A quiz made while {App} is closed" below). {App} has no AI of its own and chooses no assistant for you.
  - **What an assistant can read and where it goes:** the names of your quizzes and, for a quiz it reads, its rounds
    and their rules, the questions with their answers, options, explanations and your host notes, and the names, sizes, lengths and
    credits of the pictures, audio and video in it, which part of a longer file a clip is, and the descriptions of the files it still
    waits for — not the files themselves: no picture, sound or video of yours ever goes to an assistant or through our relay. **What the assistant reads goes to the company that
    runs that assistant** (for example Anthropic for Claude, OpenAI for ChatGPT, or the maker of your browser) and is
    handled under **their** terms and privacy policy, as is everything you type to it. {App} does not control what
    they keep, for how long, or what they use it for. Connect an assistant only to quizzes you would also paste into it.
    Do not connect an assistant to quizzes that hold other people's personal data, above all children's names, unless
    you are allowed to share it with that company. Do not ask an assistant to write other people's personal data,
    above all children's names, into a quiz either, unless you are allowed to: a quiz made while {App} is closed is
    also kept, encrypted, at our relay for up to 7 days. Assistants have their own minimum age; follow it.
  - **In this browser (WebMCP):** the page gives the tools to the assistant built into your browser. Nothing passes
    through a server of ours.
  - **Claude, ChatGPT and others (MCP):** the assistant's calls reach the open app through our relay at
    `agents.quizmage.com`, which runs at Cloudflare. Each call (which tool, and what it sends, such as the text of a
    new question) and the app's answer (such as a round's questions) **pass through the relay in memory only: they
    are not stored and not written to a log** — with one exception, a new quiz made while {App} is closed (next
    point). No account, email address or phone number is asked for.
  - **A quiz made while {App} is closed:** when an assistant you let in makes a **new** quiz and {App} is not open on
    this device, the relay does not drop the call. It checks the quiz in memory (the same check the app does), then
    **encrypts it with a public key your browser made and keeps only the encrypted copy**: the text of the quiz as the
    assistant sent it — its name, rounds, questions, answers, notes, the names of the pictures and free clips it asks for and
    the descriptions of the files it wants you to add, no files. The matching private key was made in your browser, is stored there in a form that cannot be read
    out, and never leaves it: **once it is encrypted, only this device can open the copy; neither we nor Cloudflare
    hold the key.** For the moment of the check before that, the relay reads the quiz in its memory. We treat the
    encrypted copy as personal data all the same: the rights and periods below apply to it.
    The copy waits at the relay until you next open Quizzes on this device with the connection on; then the app
    fetches it, checks it again, adds the quiz to your list, tells you so, and the relay deletes its copy at once. A
    copy nobody fetched is deleted by the relay itself **7 days** after it was made. At most **5** quizzes wait for
    one device at a time, and a device can have at most 10 kept in a day.
    When the quiz is added, the app fetches the pictures and at most 20 free clips (sounds and videos) it names from the free sources below,
    without another tap; they then receive your IP address (see "Pictures for a quiz made with AI" and "Free sounds and
    videos for a quiz"). A picture that cannot be fetched within a minute is left out; for a clip that cannot be had, the quiz asks you for a file. The line that tells you about the quiz, with the web address of the assistant that
    made it, is kept in this browser and stays until you close it, open the quiz or remove it; the quiz stays until
    you delete it.
    **Disconnect** or **Stop** for the whole connection deletes the key pair on this device at once and every waiting
    copy as soon as the relay is told (at once with internet, otherwise the next time Quizzes opens with internet,
    and in any case after the 7 days). **Disconnect** next to one assistant deletes the copies that assistant left
    waiting, as does the end of its access for any other reason. A copy the app cannot open or read is deleted and
    not added. **Clear** next to Quizzes in **Settings → Your data**, and **Clear my data**, tell the relay to delete
    the waiting copies as **Disconnect** does (see the next point). If you clear this site's data in your browser
    instead, nobody can open the waiting copies any more; the relay deletes them after their 7 days. Nothing
    else is ever kept this way: reading or changing a quiz you already have works only while {App} is open, and
    passes through memory only. A browser that cannot keep such a key gets no waiting quizzes at all.
  - **What the relay keeps about this device:** when you press **Connect**, your browser makes a random key; the relay
    keeps only a code made from it (its SHA-256 hash), never the key. Under that code it keeps the list of tools your
    app offers (the app's own descriptions, never anything of a quiz), the public key for quizzes made while {App} is
    closed and any such encrypted copies that wait (see above), how many connections and calls the device made
    today, and for each assistant that signed in with your code: a random number, the web address its sign-in went
    back to (such as `claude.ai`), the name the assistant gave itself, whether that name was checked, and when. A
    sign-in you have not answered is ended after 10 minutes. **Disconnect** next to one assistant removes that
    assistant and ends its access; an assistant whose access has run out (180 days after it last renewed it and at
    the latest 365 days after you let it in, see "The sign-in" below) is taken off the list by the relay itself,
    within a day after its access has run out, also while {App} is closed. **Disconnect** or **Stop** for the whole connection deletes this record and every sign-in at once. If you
    do neither, the relay deletes the record by itself: at most 180 days after this device was last connected to it
    or, if an assistant you let in still had access then, when that access has run out. **Clear** next to Quizzes in
    **Settings → Your data**, and **Clear my data**, first tell the relay to delete this record and every sign-in, as
    **Disconnect** does: {App} waits up to 2 seconds for the relay and then clears this device either way, so
    without internet at that moment the relay is not told. Clearing this site's data in your browser never tells
    the relay. Where the relay was not told, press **Disconnect** first, or the record stays for the time above,
    when nobody can reach your quizzes with it or tell whose it was.
  - **The code:** the 8 characters the app shows are kept at the relay only as a hash, are good for 10 minutes and
    for one sign-in, and are deleted when they are used or when you ask for a new code; a code nobody used is deleted
    within a day after its 10 minutes.
  - **The sign-in:** the page where you type the code is our relay's. It keeps the sign-in request (which assistant
    asks and where it goes back to), encrypted, for 10 minutes, and sets **one cookie** in your browser for those 10
    minutes: a random value that ties the page to the browser that opened it, so that nobody else can finish your
    sign-in. It is needed for the sign-in and is not used to recognise you later. After the sign-in the relay keeps a
    record of the permission and of the assistant's access tokens — the tokens only as hashes, what they stand for
    encrypted, tied to the code of the device key: an access token for 1 hour, the permission and the token that
    renews it for 180 days from the last renewal, and never longer than 365 days from the sign-in. So the record lasts
    while the assistant keeps working, at most 180 days after it last renewed its access and at most 365 days in all,
    unless you disconnect it earlier; after that the assistant must be connected again with a new code. An assistant
    that registers itself with the relay also leaves what it says about itself (its name, return addresses and, if it
    sends them, web links and contacts); a registration nobody completed a sign-in with is deleted after 1 day, one
    that was used is kept for 180 days and longer while it is still used. Records whose time is over are deleted
    by the relay itself within a day.
  - **IP address:** like any server, the relay receives the IP address of your device (the app's connection and the
    sign-in page) and of the assistant's servers (its calls). It is used only for limits: how many requests one
    address makes in a minute, how many connections it opens in a day and how many wrong codes it types in 10 minutes.
    For the daily limit and the wrong codes the relay keeps a code made from the address with a random key that
    changes every day (a salted hash), not the address itself; a device's connections of the day are counted the same
    way. These codes and the day's totals (numbers only) are deleted within a day after the day ends.
  - **Logs and backups:** our log holds only fixed event names and counts (for example "link opened"), never a code,
    a key, a token, an address, a call or anything of a quiz. Cloudflare's storage can keep a technical recovery
    history for up to 30 days; we do not use it. An encrypted copy of a quiz made while {App} was closed can be part
    of that history; it stays encrypted there, and the key that opens it is only in your browser.
- **Make a quiz with AI:** {App} does not contact any AI service. You copy the instructions to
  an assistant of your choice and paste its answer back; the text is read and checked on your
  device. **Copy and open** opens the assistant's own website in a new tab; for ChatGPT the
  instructions are in that page's address, so ChatGPT receives them when the page opens, before you
  send them. The instructions can contain your quiz: **Check the answers with AI** puts in its name and every question
  with its answer, your host note and the explanation; the windows that add a round or questions put in the questions it
  already has. **Share to an app** hands the instructions to the app you choose in your device's share menu. **Paste** reads your clipboard when you press it. In browsers where you have allowed {App}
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
- **Pictures for a quiz made with AI:** only when an assistant's answer that names pictures is
  pasted or shared into an AI window, or an assistant you connected names a picture for a question, {App} fetches them itself, from free sources only:
  - **Wikimedia** (run by the Wikimedia Foundation): Wikipedia (en.wikipedia.org, bg.wikipedia.org,
    de.wikipedia.org) and Wikidata (www.wikidata.org) for the pictures of the articles named, then
    Wikimedia Commons (commons.wikimedia.org, thumb.wikimedia.org, upload.wikimedia.org) for the files,
    under its own [privacy policy](https://foundation.wikimedia.org/wiki/Policy:Privacy_policy);
  - **FlagCDN** (flagcdn.com, by Flagpedia.net) for country flags;
  - **the Art Institute of Chicago** (api.artic.edu, www.artic.edu) for public-domain artworks, under
    its own [privacy policy](https://www.artic.edu/privacy-policy).

  Each of them receives the usual data of a web request — your IP address, your browser's user agent,
  the address of this site (`quizmage.com`) and the titles, codes or file names asked for — and nothing else. When Wikimedia does not answer a request in a way the
  app can read, the app asks the same address once more for the answer's headers only (a `HEAD` request), to tell "please
  wait" from "no connection". The pictures are stored in your
  quiz with their author and licence, which the question's editor shows.
- **Free sounds and videos for a quiz:** a question can name a free sound or video — an AI assistant wrote it there, or it is in a
  quiz file you opened. {App} then fetches it from **Wikimedia** only, from the same addresses as the pictures: it looks up
  the article or the file named, then downloads the clip (a sound up to 30 MB, a video up to 60 MB) and cuts it on your
  device. A video is also turned into an MP4 there, by your browser with the Mediabunny library that comes with the app;
  the clip is not uploaded. In a browser that cannot do this no video is downloaded: Wikimedia receives nothing about it
  or, in some browsers, only the question about the file.
  - **When:** after an assistant you connected wrote the question, when a quiz made while {App} was closed is added, and
    when you open a quiz that still waits for such a clip. For a quiz that came **from a file**, for a copy you make of
    it before that, and when your browser is set to save data, nothing is downloaded until you press **Fetch the free clip** (with several: "Fetch the 3 free clips"). After 40
    clips or 300 MB in one visit {App} asks you before it goes on.
  - **Search:** when an assistant you connected searches for free audio or video, your browser sends its search words to
    Wikimedia Commons, and the assistant gets the titles, lengths, sizes, authors and licences found.
  - Wikimedia receives the usual data of a web request, as for the pictures, and the titles, file names or search words —
    nothing else of your quiz. The clip is stored in your quiz with its author, its licence and its file name on Wikimedia
    Commons. No other web address in a quiz is ever downloaded.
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
  device's share menu or the clipboard; **Share** and **Copy invitation** of a **Play online** room send the quiz's name and
  the link and PIN of the room, and whoever has them can join it while it takes teams; **Share app** sends the name and the link of {App}. The text goes to the app you
  choose in your device's share menu, to WhatsApp, or to the clipboard, and is then covered by that
  app's own privacy terms. Nothing is ever shared automatically.
- **Counting visits:** when a page of {App} opens, it sends our own server (`rooms.quizmage.com`, which runs at
  Cloudflare) the page's path, without anything after `?` or `#`, and the host name of the site you came from, if your
  browser gives one (for example `www.google.com`). The server adds the country, which Cloudflare derives from the IP address
  of the connection. These three things and the time are all that is kept, for three months. No cookie or identifier is
  set or read, no IP address is stored, and two visits by one person cannot be told apart. Opening a tool inside
  {App} is not counted, only the page itself. As with every request, the server receives your
  IP address and what your browser calls itself; it uses the address only to limit how many counts one connection can
  send in a minute, and the browser's name only to leave out robots, and it keeps neither. Nothing is combined with an online game or an assistant.
  - **You can say no:** Settings → **Count my visits** → **Off**. The choice is kept in this browser's local storage
    until you select **Clear my data**. Nothing is counted either when your browser sends Global Privacy
    Control or Do Not Track, or does not let {App} read its local storage. `quizmage.com/join` and exported quiz files never count.
- **No accounts, no ads, no tracking of people.** No cookies either, with one exception: the sign-in page of
  **Connect an assistant** sets one short-lived cookie that the sign-in needs (see above).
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
  to the Quizmage site, and **Credits** links to the licences and to the files' pages on Wikimedia Commons; each opens
  only when someone selects it.
- **Hosting:** the site is hosted on GitHub Pages. GitHub logs visitor IP addresses for security
  purposes — see the GitHub Privacy Statement. The name `quizmage.com` is registered with Cloudflare,
  which also answers the lookups of that name (DNS); the pages themselves come from GitHub, not
  through Cloudflare.

## When data reaches us (GDPR Art. 13)

This applies to opening a page of {App} (**Counting visits**), to a game played with **Play online**, to an assistant you connect through our relay (**Connect an assistant**), to an email you send to one of our addresses at `quizmage.com` and to a GitHub
issue you submit. The free pictures, sounds and videos of a quiz do not reach us: see **Free pictures, sounds and
videos** in this list.

- **Controller:** Simeon Tsvetanov, Bulgaria — {privacy email}.
- **What and why (purpose):** your message, your email address and any technical details you
  included — to answer you and to fix the problem you report. For **Play online**: the team name, hero and
  answers and the IP address — to run the game you joined and to protect the server from misuse. For **Connect an
  assistant**: the IP address, the code of your device's key, the sign-in records and, in passing, the assistant's
  calls and the app's answers — to carry your assistant's calls to your open app, to check a new quiz made while {App}
  is closed and keep it, encrypted, until your app fetches it, and to protect the relay from misuse. For **Counting visits**: the page, the
  country, the site you came from and, in passing, the IP address and the browser's name — to know how often each page of the site is opened and
  where people find it, so we know what to improve.
- **Legal basis:** legitimate interest in answering the messages people send, in running the game and the connection people
  ask for, in protecting the servers, in keeping {App} working and in knowing how much it is used (Art. 6(1)(f) GDPR). This includes keeping such a
  quiz for you until you open {App}.
- **Recipients:** Cloudflare (runs the room server of **Play online**, which also counts visits, and the relay of **Connect an assistant** for us, as a processor; receives an email sent to an address at `quizmage.com` and forwards
  it to the contact mailbox) and Google (provider of that mailbox); for issues, GitHub, which hosts
  and publishes them under its own privacy statement. The company that runs an assistant you connect also
  receives data: at your request, our relay sends it the app's answers to its calls. It does not work for us. It handles
  that data under its own terms, for a personal account normally as a controller of its own, and it may do so outside the
  EU; its privacy policy says where and for how long.
- **Transfers outside the EU:** Cloudflare, Google and GitHub may process this data in the USA. Each
  states that it takes part in the EU–US Data Privacy Framework (Commission adequacy decision of
  10 July 2023); see their privacy statements.
- **Free pictures, sounds and videos:** your browser asks Wikimedia, FlagCDN or the Art Institute of Chicago directly; we never
  receive these requests. As far as we are responsible for starting them, the basis is our legitimate interest in giving
  you the quiz you or your assistant asked for (Art. 6(1)(f) GDPR). The Wikimedia Foundation is in the USA and stores data
  there; we have not found a statement that it takes part in the EU–US Data Privacy Framework. If you do not want this,
  do not let a quiz name free pictures, sounds or videos.
- **Retention:** a room of **Play online** is deleted 30 minutes after the game ends, at the latest ten hours after it
  was opened (see above). The counts of **Counting visits** are deleted after three months; the IP address is not stored. For **Connect an assistant** nothing of a call or a quiz is kept, except the encrypted copy of a new quiz made while {App} was closed:
  until the app fetches it, at most 7 days; the code lasts 10 minutes, the
  sign-in records at most 180 days after the assistant last renewed its access and at most 365 days after the sign-in, and the record of the device until you press
  **Disconnect** or, if you do not, at most 180 days after the device was last connected to the relay or, if later, until the
  last assistant's access has run out; the address codes and the day's totals within a day after the day ends (see above). Emails are deleted at the latest one month after the conversation ends. Public
  GitHub issues stay public until we delete them; you can edit your text on GitHub at any time or
  ask us at {privacy email} to delete the issue.
- **Your rights:** access, rectification, erasure, restriction, objection and data portability —
  write to {privacy email}. You can also complain to the Commission for Personal Data Protection (КЗЛД),
  2 Prof. Tsvetan Lazarov Blvd, 1592 Sofia, kzld@cpdp.bg. You do not have to give us any of this; without it the
  game or the connection cannot work. **Counting visits** is not needed for anything: with it off, {App} works the same. The relay's records carry no name, so we usually cannot tell which are yours:
  **Disconnect** deletes them at once. You can object to **Counting visits** at any time with **Count my visits** in Settings; what
  was counted before cannot be linked to you, so we cannot find or delete it for one person.

- **Contact:** {privacy email}

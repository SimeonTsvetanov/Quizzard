# Changelog

All notable user-facing changes. Format: Keep a Changelog · SemVer.

## [Unreleased]

## [0.87.0] - 2027-01-02
### Added
- **The teams' phones stay awake during an online game**, from joining to the end of the game. A phone nobody touches may sleep after 30 minutes with nothing new from the quizmaster.
### Fixed
- The quizmaster's screen stays awake also when the browser let it go in the middle of a game: the next tap or key asks again. The audience window keeps its own screen awake.
- A page that loads out of sight, such as after an update, is counted as opened when it is shown.

## [0.86.0] - 2026-12-31
### Added
- Quizmage counts how often its pages are opened, on its own server: the page, the country and the site you came from, kept for three months. No cookies, no IP address, nothing you type and nothing that tells who you are. **Settings** > **Count my visits** turns it off, and it is off when your browser asks sites not to track you.
### Changed
- The privacy notice, the questions and answers, the page of Scores and the user guide say so.

## [0.85.1] - 2026-12-27
### Changed
- Help, the questions and answers, the quiz maker's page and the user guide say what the app does today, in English, Bulgarian and German: a number as an answer, the invitation link of an online game, changing the round's earlier answers, Quizmage's own music, and what needs a connection.
- The privacy notice, terms and support page say more exactly what stays on the quizmaster's and the teams' devices after an online game, and what the instructions for an AI assistant can contain.
### Security
- **Export my data** no longer puts the secret keys of an online room or of a connected assistant in the file, and **Import data** does not take them from an older one. A room's key stops working when the room ends; if you gave someone such a file while an assistant was connected, press **Disconnect** and connect it again.

## [0.85.0] - 2026-12-27
### Changed
- **Making a quiz on a computer is one screen.** The rounds and questions are at the left, the question or round you write is in the middle, and its slide is at the right with time, points and everything rarely set under it. Select anything and it opens beside the list; there is no **Done**, and Back returns to your quizzes at once.
- **Your quizzes starts from one place:** **New quiz**, **Make a quiz with AI** and **Open a quiz file** stand together, with **Join a game (Beta)** under them. Every quiz has **Play** and **Edit**; rename, copy, save and delete are behind its three dots.
- The quiz's name is changed at the top of the screen. **Export to play**, the quiz file, **Print answers**, **Music for the quiz** and **Check the answers with AI** are behind the three dots beside **Play**.
- The eye over the list hides the questions from people who look at your screen.
- On a phone the pages are calmer: one main button on each, and three dots in place of a row of icons.
- Long answer options are shown whole while you write them.
### Fixed
- Turning a tablet no longer closes an open window with what was typed in it.
- Deleting a round no longer loses a change that arrived while the question was open.

## [0.84.0] - 2026-12-27
### Added
- **Play online: send the room as a link.** Under the PIN in the lobby are two buttons: **Share** opens your device's share menu, **Copy invitation** puts it on the clipboard. The invitation names the quiz and holds a link that opens the room straight at the team's name, and the PIN. For a team that comes late, both are also in the game's menu.
### Fixed
- **Play online:** a tap on an old room's link no longer costs a team its place in the game it is playing.
- **Play online:** a link to another room now works also while the join page is open, and the quizmaster who opens the room's own link gets a button back to the game.

## [0.83.1] - 2026-12-27
### Fixed
- **Play online:** the row that shows who has answered lay over the questions, most of all over the Golden pyramid's on a tablet. It now has its own place on every slide, for 1 to 13 teams, on a tablet, a phone, a laptop and a big screen. When a slide is full, the pictures and the heroes get smaller first; a question is never covered.
- The Golden pyramid's drawing no longer touches the round's title on an upright screen, also without phones.
- "Time is up" no longer covers the last answer or question.

## [0.83.0] - 2026-12-27
### Added
- **Play online: go back to the round's earlier questions.** While a round is on, the phone shows its questions as numbers. Tap one to write or change that answer, and one button takes you back to the question on the big screen, with its time left. When the round is over, the phone lists the team's answers and says whether the quizmaster has them.
### Changed
- **Play online:** a question's answer can change until its round ends, also after its time is up. The Golden pyramid still closes when its time is up.
- **Play online:** the last question of a round waits for the quizmaster to press **Close the round**; it is no longer left automatically.
- **Play online:** "Time is up" no longer covers the teams' names on the big screen.
### Fixed
- **Play online:** a new team that joined while the quizmaster's connection was down could be removed, with its answers.
- **Play online:** a change made without a connection that comes too late is now said on the phone.

## [0.82.1] - 2026-12-27
### Fixed
- **Play online: a Golden pyramid lost most of its answers when the time ran out.** The phones said "Saved", but the marking showed only the first question's answer and "No answer" for the other three. All ten answers now reach the marking, however the question ends. It was there since 0.66.

## [0.82.0] - 2026-12-25
### Added
- **Connect an assistant (Beta): free video.** A free video from Wikimedia Commons that an assistant names is fetched, cut to the part asked for and turned into the MP4 a quiz carries, with its credit, where the browser can convert it (at most 60 MB to download). Where it cannot, the question waits for your own file and says so.
### Changed
- Privacy, Terms and AI notice say "free clips" (sounds and video).

## [0.81.0] - 2026-12-25
### Added
- **Credits.** A quiz with free pictures or sounds now lists them: title, author, licence and the file's page on Wikimedia Commons, and the part a sound was cut to. In a game and in an exported quiz: the menu → **Credits**. In the Quiz creator: **Quiz file, printing and music** → **Credits**. Shown only when the quiz has such a file.

## [0.80.0] - 2026-12-24
### Added
- **Files to add.** A quiz can now wait for audio or video files: the quiz shows **Add the files this quiz is waiting for** above **Play**, and the sheet **Files to add** takes them all in one pick (**Choose all at once**), puts each on its question by its name and cuts the part that was asked for. A file it cannot place asks **Which question is this for?**
- **Connect an assistant (Beta): audio and video.** A connected assistant can say which file a question needs and which part to keep, find free sounds on Wikimedia Commons (Quizmage fetches them itself and keeps the credit), and cut a clip that is already in the quiz. It never sends or receives your files, and no link is ever fetched. Its changes to clips can be put back with **Restore** for 7 days. Works for a quiz made while Quizmage was closed too (at most 20 free sounds in one). On the assistant's side this starts when the server is updated.
### Changed
- Cutting a clip keeps its credit and no longer carries the album cover along (a 3-second cut is tens of kilobytes again).
- When Wikimedia is busy, picture search says so instead of "no connection".
- Free pictures keep their licence in the credit however long the author's name is, and a file with no licence, or one that forbids changes or commercial use, is no longer taken.
- Privacy, Terms and AI notice describe the above.
### Fixed
- **Connect an assistant (Beta):** a line closed in **Quizzes** ("… made a quiz while Quizmage was closed") no longer comes back after an immediate reload.

## [0.79.1] - 2026-12-24
### Changed
- **Settings → Your data → Clear** (and **Clear my data**) now also tells the server of **Connect an assistant (Beta)** to forget this device: its assistants are disconnected and a quiz waiting there is deleted. Without internet at that moment the server ends the record by itself, as before. Privacy says so.
- **Connect an assistant (Beta):** the sign-in page says what works with Quizmage closed in a line of its own, and what an assistant is told names the app's parts as the app does (**Quizzes**).
- The Quiz creator opens a little faster: the texts of the AI windows load with those windows.

## [0.79.0] - 2026-12-24
### Added
- **Connect an assistant (Beta): a new quiz also with Quizmage closed.** Made for phones, where the browser stops the page when you switch to the assistant: ask Claude or ChatGPT for a quiz at any time, and it is added the next time you open **Quizzes** on that device, with a line that says who made it and **Open** / **Remove**. Until then it waits encrypted for your device, for at most 7 days, at most 5 at a time. Changing a quiz that already exists still needs Quizmage open, best on a computer beside the assistant.
### Changed
- **A connected assistant stays connected for 180 days without use** (it was 30), at most a year in all.
- **Let this assistant in?** and the sign-in page say what an assistant can do while Quizmage is closed. Privacy, Terms and AI notice follow.

## [0.78.0] - 2026-12-23
### Added
- **Connect an assistant (Beta), off until you switch it on.** An AI assistant can read, make and change your quizzes in the Quiz creator while Quizmage is open: through the browser's own assistant where the browser offers page tools, or Claude, ChatGPT and others with a code from the app. No assistant gets in before you answer **Let this assistant in?**; deleting a round or a quiz always asks you; **Disconnect** ends it at once. The beta is switched on per device with the address `quizmage.com/#/quiz?agent=on` and is not in the menus otherwise. The way for Claude and ChatGPT starts working when its server is switched on. Guide: **Connect an assistant** in the docs.
### Changed
- **Privacy, Terms and AI notice** say what the new beta sends and keeps.

## [0.77.0] - 2026-12-20
### Changed
- **Up to 13 teams in a game** (it was 12), so all thirteen heroes can play at once. Every team still has a hero and a colour of its own: the thirteenth team colour is magenta. With thirteen teams every hero is in the game, so a team can change its hero only after a team is removed. **Play online (Beta)** takes 13 phones in a room too.

## [0.76.0] - 2026-12-19
### Added
- **A new hero: Bóbr Curvy.** A curvy beaver who winks, with a headscarf tied in a bow, a fan in her paw and a big flat tail that sways; she throws flowers from her fan. Thirteen heroes now for up to twelve teams, so every team still gets a hero of its own and one hero stays free. She is in **Choose a hero**, in the random draw, and on the phones of an online game.

## [0.75.0] - 2026-12-18
### Changed
- **Longer and custom times in the AI windows.** In **Add a round with AI** and **Make a quiz with AI**, **Time per question** now goes up to 10 minutes (3, 4, 5 and 10 min added), and the last choice, **Custom…**, opens a field for any time from 5 seconds to 10 minutes. **Time for the round** of **Make the quizmaster laugh** and **Free game** has **Custom…** too, in minutes (half minutes, up to 10). A typed time is kept for the next time.

## [0.74.0] - 2026-12-18
### Changed
- **Bigger heroes.** The heroes grow into the room each screen leaves, as large as fits: on the leaderboard (with 4 teams about 1.5× as tall), at the start of a tiebreak (about 2×, the names and marks now beside them on a wide screen), on the tie screen, on the final podium (the winner about 1.6×), beside the teams and in the host's hero buttons. Names, points and captions keep their size. With more teams they shrink only as much as they must to fit. **Play online:** the heroes on the phone are bigger too, when picking one and while waiting.

## [0.73.0] - 2026-12-18
### Changed
- **Every team has a hero of its own.** In **Choose a hero**, a hero another team already has is greyed out with "taken by" and that team's name, and cannot be chosen. The number of teams never passes the number of heroes (12 and 12 now): more teams will come with more heroes. A game saved earlier with two teams on one hero keeps them.

## [0.72.0] - 2026-12-17
### Added
- **Two new heroes: Drago and Presteak.** Drago is a chubby baby dragon who breathes fire; Presteak is a black-and-white cow standing on two legs who squirts milk from her udder. Twelve heroes now for up to twelve teams, so every team of a new game gets a hero of its own. They are in **Choose a hero**, in the random draw, and on the phones of an online game.

## [0.71.0] - 2026-12-17
### Added
- **Music between the rounds.** A quiz that has music now plays its songs also while you mark and count: on the screen that announces a round's answers, on the round's score screen (the marking of an online game too) and on the leaderboard. Not while the answers are shown one by one. It goes on where the last break or score screen stopped, plays from the quizmaster's screen only, and **Mute** silences it. A quiz without music stays as it was.

## [0.70.1] - 2026-12-17
### Changed
- **Play online (beta): the end of a round says "The round is over"** and names the round that comes after the answers: its name, or "Round 3/4" for a round without one, with its number of questions in brackets: "After the answers: Music (8 questions)". On the phones and on the big screen. This replaces "Thumbs off the phones" of 0.70.0.
- **Play online (beta): "Next:" on the phone reads the same way** after a round's points and on the leaderboard: "Next: Music (8 questions)".

## [0.70.0] - 2026-12-17
### Changed
- **Play online (beta): marking the typed answers is clearer.** Every team's answer has a row of its own, one under the other: the team, what it typed, **✓** and **✗**. Two teams that gave the same answer are no longer put in one row. A line above the rows says what to do and how many answers are left to mark, and a row that still waits has a gold edge and says "Waits for your mark".
- **Play online (beta): an answer that is the same as the right one is marked right for you.** Before, you had to confirm it with **✓**. Press **✗** on it if you disagree.
- **Play online (beta): the phone numbers the questions as the big screen does**, within the round: "Question 2 of 8", in every round. Before, it counted through the whole quiz.
- **Play online (beta): "Thumbs off the phones" in place of "Pens down"** at the end of a round, on the big screen and on the phones, where the team's hero now stands in place of a pencil. A game without phones still says "Pens down".

## [0.69.0] - 2026-12-17
### Added
- **Play online (beta): pictures in the guide.** "Play online" in the user documentation now shows each step with a picture, with numbers on the controls the steps name: the **Play online (Beta)** button, the waiting screen with its QR code and PIN, the team's page on the phone, a question on the phone and on the stage, marking the answers, and a team's points after a round.
- **Play online (beta): two tips from the wizard**, each shown once per device: on the Teams screen, what **Play online** does; at the first answers to mark, what to do with them. **Show the tips again** in Help brings them back.

### Changed
- **Play online (beta): the phone counts only the quiz's own questions.** "Question 3 of 15" no longer counts the tiebreak questions, and a tiebreak question says "Tiebreak" in place of a number.
- **Play online (beta): a round played in the room says so on the phone.** After **Make the quizmaster laugh** or a task round the phone says that the quizmaster gave the points; before, it said that no answer of the team had arrived.
- **Play online (beta), Bulgarian:** the phone says „Дузпи“ as the stage does (it said „Тайбрек“), and „Разсмей куизмастъра“ in the round's own words.
- **Play online (beta): up to 60 tries to join a minute from one internet address** (30 before), so a full room of 12 phones on one venue Wi-Fi gets back in at once after the network drops.

## [0.68.2] - 2026-12-17
### Changed
- **"Join a game (Beta)" is now in Quizzes**, at the top of **Your quizzes**, beside **New quiz**, **Open a quiz file** and **Make a quiz with AI**. It is no longer on the home screen or in the menu.
- **Every number of Play online in one place:** the Limits page has a "Play online" table (12 teams, 90 rooms a day and 10 from one internet address, 30 minutes after the end, 10 hours at most), and the quiz Help, the README, Terms and Support give the same numbers.

## [0.68.1] - 2026-12-17
### Changed
- **Play online (beta): one internet address can open at most 10 rooms a day**, so one person cannot use up the day's rooms for everyone. Teams that join are not counted. Privacy says how the address is counted without keeping it.

## [0.68.0] - 2026-12-16
### Added
- **Play online (Beta) is here for everyone.** In a quiz, press **Play** and then **Play online (Beta)** on the Teams screen: the stage shows a PIN and a QR code, and up to 12 teams answer on their own phones, without an account. Tapped answers are scored for you, you mark each different typed answer once, and the phones follow the whole show. It needs internet.
- **Join a game (Beta)**: a button on the home screen and in the menu opens the page where a team types the PIN.

### Changed
- **The heroes are on from the start of a new game**, in the app and in an exported quiz. If you switched them off on this device, they stay off; **Heroes** on the Teams screen changes it.
- **Privacy and Terms** say what a game played online sends, who sees it and when it is deleted, and a team reads it in short before it joins. A quiz played any other way still sends nothing.

## [0.67.2] - 2026-12-16
### Changed
- **Play online (beta): an answer you pick on the phone looks picked, not right.** The option gets a gold ring and its letter turns gold, as when you play alone; before, it turned green with a tick, as if the answer was correct.
- **Play online (beta): "Save" turns green once your answer is saved**, and goes back to its plain look when you change the words.

## [0.67.1] - 2026-12-16
### Changed
- **Play online (beta): "Start the game again" asks how.** In a game played online, "Start the game again" and "Play again" now offer **Same teams** (the phones stay in the room and get the quiz again from the start) or **New game** (the room closes at once, the phones are told, and you choose again how to play; "Play online" opens a new room with a new PIN). Before, the game stayed tied to the old room, so after an online game the teams screen showed neither "Play alone" nor "Play online". Seen only where the beta is switched on.
- **Play online (beta): a phone whose room the quizmaster closed early says so**, and how to join the next game with its new PIN.

## [0.67.0] - 2026-12-16
### Added
- **Play online (beta): a team's phone now follows the whole show, so a team can play away from the TV.** Besides the question, the phone shows the start of each round with its rules, "Pens down", every answer as the host reveals it (the right answer, yours, a tick or a cross and the points), the round's points with what comes next, the standings, the break with its clock, the black screen, the tiebreak and, at the end, your team's place. When the host pauses the clock, the phone says "Paused". Seen only where the beta is switched on.

### Changed
- **Play online (beta): a typed answer saves itself.** You no longer have to tap **Save**: what you typed counts as soon as you stop typing for a moment, leave the field, lock the phone or the time runs out, even if it is only half an answer. While waiting for the quiz, the phone now says the quiz goes on in a moment.

## [0.66.4] - 2026-12-16
### Fixed
- **Play online (beta): the note under the button says what is true and is shown whole.** A device that is connected to the internet is no longer told "No internet" when the room cannot be reached; it now reads "The room could not be reached…". In an upright window with several teams the note is brought into sight instead of lying under the list's lower edge. Seen only where the beta is switched on.

## [0.66.3] - 2026-12-16
### Fixed
- **Play online (beta): on a phone the note under the button stays on the screen.** On an upright phone the note that says why a room could not be opened went beside the buttons and was cut by the screen's edge, and the buttons shrank to half their width. It now stands under the button, whole. Seen only where the beta is switched on.

## [0.66.2] - 2026-12-16
### Added
- **Groundwork for playing a quiz online.** Soon teams will be able to join a quiz with a PIN or a QR code and answer on their own phones, while the host marks the answers on the stage. The parts for it are in this version, but it is a beta that is still being tested and is not switched on yet: nothing changes in how you make and play quizzes today.

## [0.66.1] - 2026-12-15
### Changed
- **New versions also install by themselves while a tool is open.** Before, an update waited until you went back to the home screen. Now it goes in when you move inside a tool (in **Quizzes**: from your list to a quiz, a round or a question), when you start a game with **Play** (the game opens as it would have), or when you leave the tool's screen alone for 15 seconds; what you did stays on the screen. As soon as a new version is downloading, a short note says so. Still never while a quiz is played, a task runs, a window is open, you type in a field or a note still offers **Undo**.

## [0.66.0] - 2026-12-15
### Added
- **Playing a quiz alone, the Golden pyramid is answered on the screen.** Under each of its four questions there is now a field. Tap it and a window opens with the question and one numbered field for each answer it asks for: 1, 2, 3 or 4. Enter takes you to the next field, **Done** closes the window, and what you typed shows in the field ("Rome · Paris"). You can change your answers while the time runs; when it runs out, or you move on, they are final. After the round you mark each answer ✓ or ✗ on the score screen, one point each. An answer that matches a right one exactly is suggested as right, and the same answer typed twice counts once. The answer slides show your answers under the right ones. No more writing on paper.

## [0.65.0] - 2026-12-15
### Added
- **Two new heroes for the quiz stage: MonkY and MishiMaus.** MonkY is a plush monkey in a monk's robe: its tail fetches a banana from behind its back and flings it at the team it overtakes. MishiMaus is a plush rat with two big front teeth who throws cheese. Both are in **Choose a hero** and in the random cast, so a quiz now has ten heroes before one repeats.

## [0.64.1] - 2026-12-14
### Changed
- **Home opens with less to download.** The long texts (the FAQ, Help's steps and the description) are already written in each language's page, so the app now fetches them only when it needs them: when you change the language inside the app or open Help or About. Nothing looks different.

### Fixed
- Changing the language while Help or About was still opening could show the window's headings in one language and its text in the other.

## [0.64.0] - 2026-12-14
### Added
- **Home says that Quizmage was called Quizzard.** One sentence under **How it works** names the app, its old name and its author, in English, Bulgarian and German. The FAQ answers "Is Quizmage the same as Quizzard?", and **About** shows "Formerly Quizzard".
- Links to the **More free tools** page and to the policy pages (Terms, Privacy, AI notice, Legal notice, Contact) now show a preview picture, title and description when you share them.

### Changed
- **New versions install by themselves at the next break**, without a tap: when you go to another screen (the screen you go to opens in the new version), switch to another app, open Quizmage, or leave the home screen alone a few seconds. Never while a quiz is played, a task runs (saving or opening a quiz file, adding pictures or music, an AI run), a window is open, you type in a field or a note still offers **Undo**. The note says when it installs; **Update now** still works at once.
- **Teams keeps the teams you made** after a reload or an update, until you start over.
- **"Share result" sends a result worth sending**: a 🏆 heading with the quiz's name, every team with its medal (🥇 🥈 🥉) or place and its points, who won a tie, and "🧙 Played with Quizmage" with the link on its own last line. Played alone, it says "🎯 I scored 7 of 24 points in “Quiz”!". The link opens Quizmage in the language of the quiz.
- On the final screen a team whose name was left empty is shown as "Team 2", not as a blank.
- Search engines and AI assistants now read Quizmage, its tool pages and its author as one app by one person, with Quizzard as its former name.

### Fixed
- **The hint on a quiz's title screen names the button under it** ("Select “Start” to begin"; it said "Next" while the button said "Start"). On a narrow phone, where the button shows only its mark, the hint shows the same mark. The hints for a black screen or a break, for restarting and for the audience window's sound now take their buttons' words too.

## [0.63.0] - 2026-12-14
### Added
- **A new quiz starts step by step.** **New quiz** opens a small window where the wizard asks one thing at a time: first "What is your quiz called?" (with the quiz language under it), then "What kind is the first round?". Your first quiz made by hand then opens its first question in a simple form — the kind of question, the question, how it is answered and the answer — with everything else under **More settings**. **Done** takes you to the quiz's page, ready to play. From your second quiz on, the round opens right after the two questions. Help → **Show the tips again** brings the simple first question back.
- **Add a round with AI.** In a quiz you make by hand, choose the kind of round — Standard, Golden pyramid, Safe, Make the quizmaster laugh or Free game — and you get the settings of that kind only (questions, time, points, bonus, prizes). One run adds one round. Each time it also adds 3 tiebreak questions after the ones your quiz has; yours stay first and untouched. **Undo** takes back the round and those questions.

### Changed
- **Write rounds with AI is gone** from a quiz you make by hand; **Add a round with AI** takes its place. **Make a quiz with AI** still writes a whole quiz, always with its tiebreak questions.
- In a round added with AI every question plays with the time and points you chose. If the assistant sends a round of another kind than you asked for, Quizmage sends the answer back instead of adding it.
- A tap anywhere else closes a tip of the wizard.

## [0.62.0] - 2026-12-13
### Added
- **An offer to install Quizmage.** If the app is not installed yet, the home screen shows a small "Install Quizmage as an app" note with an **Install** button. Close it with ✕ and it stays away for 30 days. It does not show in the browser built into another app (Instagram, Facebook and the like), where installing is not possible.
- **Install app always shows what to do.** Menu → **Install app** opens a sheet: the **Install** button when the browser offers one, and under it the steps for your browser (Chrome on Android, Safari on iPhone and iPad, Chrome and Edge on a computer). Before, the button did nothing when the browser gave no install window.

### Changed
- **Updates install by themselves.** A new version goes in at a quiet moment — when the app has just opened, or on the home screen with nothing open — and a note says "Updated to …" with a link to What's new. It never happens while you play a quiz, write in a tool or have a window open, and never while Quizmage is open in another tab; then a note with **Reload** waits for you, as before.
- **Check for updates works with one tap.** It says "Checking…", then "Downloading the new version…", then updates. Before, the first tap seemed to do nothing.
- What's new after an update is a note you can open, not a window over the app.

## [0.61.0] - 2026-12-13
### Added
- **Swipe for the menu inside every tool.** On a phone, swipe left with one finger to open the menu and right to close it — now also in Quizzes, Teams, Scores and the Answer sheet, not only on the home screen. A swipe that starts in a text box you are typing in, on a slider, on a handle you drag or on a row that scrolls sideways moves that instead; while a quiz is playing or another window is open the swipe does nothing.
- **Answer sheet: a bin in the writing box.** On a phone the box you write an answer in has a bin at its top right. It asks first, then removes that answer; **Undo** brings it back.

### Changed
- **Answer sheet: Enter starts a new line of the same answer** in the writing box on a phone. **Next** goes to the next answer. An answer keeps its lines in the sheet. With a keyboard in the line itself, Enter still goes to the next answer and Shift+Enter starts a new line; a pasted list keeps its lines.
- **Answer sheet:** the list shows at most three lines of an answer; a longer one ends in "…". Open the answer to see and write all of it.
- **Answer sheet:** on a phone the "Remove answers" button under the answers is gone — the bin in the writing box does it. On a computer it stays.

## [0.60.0] - 2026-12-13
### Added
- **Answer sheet: an eye that hides your answers.** Tap the eye beside "Answers" and the text of every answer is blurred, so nobody at the next table can read your phone. The answer you are writing stays readable, and the choice is kept the next time you open the sheet.
- **Answer sheet: a big box for writing, right above the keyboard.** On a phone, tap an answer and it opens in a large box over the keyboard, with room for a long answer. **Next** (or Enter) goes to the next answer, **Done** closes it, and so does the phone's Back.
- **Answer sheet: move an answer.** Hold the number of a line and drag it to its new place; the numbers follow. Without dragging: tap a number, then the number of the place it should go to. With a keyboard: Arrow Up and Arrow Down on the number.

### Changed
- **Answer sheet:** a line whose answer you deleted stays, empty. Before, deleting the last letter and pressing Backspace once more removed the whole line. Lines are removed with "Remove answers".

### Fixed
- The name Quizmage that flies from the opening screen to the home screen on a phone stopped a little too high and jumped down at the end. It now lands in its place.

## [0.59.1] - 2026-12-12
### Fixed
- "Leave the game?": Back pressed right after **Cancel**, and then Back once more, sometimes closed the question and stayed in the game instead of leaving it.

## [0.59.0] - 2026-12-12
### Added
- **Share result** at the end of a quiz: the final screen has a button that shares the places with their points — or, when you played alone, "I scored 13 of 16 points". It works in the exported quiz file too.
- **Mute** in the quiz menu: one switch turns every sound of the stage off, and a mark on the stage says "Sound off".
- **Play again** at the end of a game played alone starts the same quiz from the beginning.
- **Find a question** in a quiz you are making: type a few letters to see only the questions that have them.
- "Can I play a quiz alone?" in the questions on the home page.

### Changed
- **Nothing is cut on the quiz stage any more, on a small phone or a big TV.** A button whose words do not fit shows only its icon (Next becomes an arrow). Long lists — the score entry, the leaderboard, the tiebreak — scroll when the teams do not fit. A long team name is shown whole: smaller, on two lines, or on a line of its own.
- **The Back button of the browser or the phone closes what is open** — the menu, Settings, Help, a dialog — before it leaves the page. In the middle of a game, Back and ✕ ask "Leave the game?" first.
- On a phone a round opens as a list, and while the questions are blurred a line says "Questions are hidden — tap the eye to show".
- On a phone a button in the quiz creator that has no room for its words shows its icon. On a wide screen the creator uses the width (up to 1680 px).
- Inside a tool the header shows the tool's name, and its buttons are icons with a name on hover.
- **Teams:** names typed with commas or semicolons become separate names ("Ana, Boris; Vera" is three people).
- **Answer sheet:** the box for an answer grows with the text.
- Export in Settings says clearly that quizzes are not in the backup file (keep each one with "Save quiz file"), and Import checks the file before it replaces anything.
- "Report a problem" says that a report becomes a public issue on GitHub, and only the app version is ticked at the start. Privacy says so too.
- Help opens one section at a time.
- Points typed with a comma or as a half show how they were read: "Counted as 2.5".

### Fixed
- The audience window finds the game again after the host's page reloads; before, it stayed frozen.
- The grey text at the bottom of the pages was too pale in the light theme.
- With the text of the browser at 200 %, Scores and the tools' pages no longer run off the screen.
- After "Clear Quizzes data" in Settings, closing Settings sometimes left it in the browser's history, so Back opened it again.
- A few Bulgarian texts were corrected („Печат на отговорите“, „отдолу“).

## [0.58.4] - 2026-12-11
### Added
- **The menu on a phone has a close button (✕) at the top**, always in view while the list scrolls. Before, the only way out on a narrow phone was the thin strip of page beside the menu.
- **Swipe to open and close the menu on the home screen:** swipe left with one finger to open it, swipe right to close it. Inside a tool the swipe does nothing.

## [0.58.3] - 2026-12-11
### Changed
- The Bulgarian and the German pages say that the policy pages (Terms, Privacy, AI notice, Legal notice, Support) are in English.
- Privacy now says what a game you play alone keeps on your device: the answers you gave and your own marks.
- "Does my data leave my device?" in the questions on the home page now says that **Copy and open ChatGPT** puts the instructions in the address of the ChatGPT page it opens.

### Fixed
- Help in Quizzes was out of date: it counted four sample quizzes (there are two in each language), named two languages for the stage (there are three) and did not say that a picture can come from a Bulgarian or a German Wikipedia article by its address.
- The home page described "Make a quiz with AI" as a short form; it asks only for a topic and who plays, the rest is under **More options**.

## [0.58.2] - 2026-12-10
### Changed
- A link to Quizmage shared in a chat or on a social network shows a picture of its own page, in the page's language: the home page shows the name with the tagline, and the page of each tool shows its title. Until now every link showed the same English picture.

## [0.58.1] - 2026-12-10
### Changed
- The Bulgarian and German pages of the four tools show the tool in their own language: the pictures are taken from the Bulgarian and the German app.
- The pages of the tools and the first picture of the home page load faster.

## [0.58.0] - 2026-12-10
### Added
- **Quizmage in German (beta), at its own address: [quizmage.com/de/](https://quizmage.com/de/).** The whole app, the four tools and the stage speak German; choose "Deutsch (Beta)" in Settings. The German version is new: if you find a mistake, the line at the bottom of the German home page opens "Report a problem".
- **A page for each tool in German:** [Quiz-Maker](https://quizmage.com/de/quiz-maker/), [Team-Generator](https://quizmage.com/de/team-generator/), [Punktezähler](https://quizmage.com/de/score-keeper/) and [Antwortbogen fürs Quiz](https://quizmage.com/de/answer-sheet/).
- **German as a quiz language:** make a quiz with AI in German; numbers are read and written the German way (1.000,5). A picture can also come from the German Wikipedia when the assistant gives the address of a German article; the instructions still ask for the titles of English Wikipedia articles.
- **Two German sample quizzes:** "Quer durch Deutschland" and "Musik, Film & Sport".

### Changed
- The Bulgarian tagline is „Всичко за куиз вечерта“.

## [0.57.0] - 2026-12-09
### Added
- **Play a quiz alone.** Keep one team, or press "Play alone" on Teams. Tap your answer on the slide, or type it when the question asks for a written one. After each round, mark every typed answer ✓ or ✗; the answers you tapped are scored for you, and Quizmage adds up the points. The game ends with your result: "X of Y points".
- The answer slides show your own answer next to the right one, and "Next" waits until every typed answer of the round is marked.
- It works in the exported quiz file too, and your answers and marks stay after a reload.

### Changed
- A game can have 1 to 12 teams (it was 2 to 12), also in a quiz made with AI.
- In Bulgarian the Answer sheet is called „Лист за отговори“ everywhere.

## [0.56.0] - 2026-12-08
### Added
- **A page for each tool**, in English and Bulgarian: [Pub quiz maker](https://quizmage.com/quiz-maker/), [Random team generator](https://quizmage.com/team-generator/), [Score keeper](https://quizmage.com/score-keeper/) and [Quiz answer sheet](https://quizmage.com/answer-sheet/) (the Bulgarian ones are below quizmage.com/bg/). Each says what the tool does, how to use it in three steps, its limits in numbers and the usual questions, with a button that opens the tool.
- **Links to these pages** under the Quizmage name on the home page, and **About this tool** next to each tool in Help.
- **Quizmage and Kahoot! at a glance** on the quiz maker's page: five dated facts with their sources. The two are different tools, and the page says so.

### Changed
- The browser tab and search results now say what Quizmage is: "Quizmage — Free Pub Quiz Maker, Teams & Score Keeper" (in Bulgarian: „Quizmage — безплатен създател на куизове, отбори и точки“). The big name on the home page stays Quizmage.
- Help opens a moment later the first time (it loads when you ask for it); it still works offline.
- Terms, Privacy and the other policy pages each have a one-sentence description for search results.

## [0.55.0] - 2026-12-08
### Added
- **Quizmage in Bulgarian has its own address: quizmage.com/bg/.** The page there is in Bulgarian from the first moment, so Google and Bing can show it to people who search in Bulgarian. English stays at quizmage.com.
- **The address follows your language.** Choose a language in Settings and the address changes with it, without a reload: a link you copy or share opens in that language. Old links with `?lang=bg` still work.
- **Languages in the footer** (on a computer): English and Български, each a link to its address.
- **Installed in Bulgarian, opens in Bulgarian.** Installing from quizmage.com/bg/ gives an app that starts in Bulgarian, with its shortcuts named in Bulgarian.

### Changed
- If you chose Bulgarian before, quizmage.com now opens at quizmage.com/bg/ for you. Nothing else changes: your quizzes, teams and scores are the same at both addresses.

## [0.54.0] - 2026-12-07
### Changed
- **Quizzard is now Quizmage.** A new name and a home of its own: **quizmage.com**. Everything else is the same: the wizard, the four tools, free, no account, works offline.
- **A new address.** The old address (simeontsvetanov.github.io/Quizzard) leads to the new one. Your browser keeps saved data per address, so Quizmage starts empty at quizmage.com. A copy of the old site that your browser or phone still has keeps working with its data, but gets no more updates: save your quizzes there with **Save quiz file**, open them at quizmage.com, then remove the old copy and install Quizmage from the new address.
- **Privacy:** the page now says that the name quizmage.com and the forwarding of emails sent to its addresses are run by Cloudflare.

## [0.53.2] - 2026-12-07
### Changed
- **New contact addresses.** Quizzard now answers from addresses on its own domain: a general one in Terms and the Legal notice, one for help on the Support page and one for your data on the Privacy page.

## [0.53.1] - 2026-12-07
### Changed
- **Make a quiz with AI: More options now comes before the button.** The choices (rounds, difficulty, language, assistant and the rest) sit above **Copy and open ChatGPT**, so you set them first and then copy. On the smallest phones the button is a short scroll away.
- **How it works in Bulgarian.** With the app in Bulgarian, the three pictures on the home screen show the app and a sample quiz in Bulgarian. Only the pictures for your language and theme are downloaded.

## [0.53.0] - 2026-12-07
### Added
- **Tips from the wizard.** The first time you open an empty **Your quizzes**, a new quiz's first question and the stage, the Quizzard wizard says in a short bubble what to do next. Three more tips come once each where they help: how to show a quiz on a TV, what **Export** does, and that **Undo** brings back what you deleted. Each shows once on this device; close it with ✕ or Escape. **Help → Tips from the wizard → Show the tips again** brings them back.
- **How it works on the home screen.** Three steps — Make, Play, Score — each with a picture of the app and one line, under the tools.
- **A small celebration** the first time one of your quizzes is ready to play: "Your quiz is ready to play." and a burst of stars from **Play**, under a second and over at any tap or key. With reduced motion, only the line shows.

### Removed
- **The topic shortcuts under Quizzes on the home screen** (Movies, Football, Music). They looked like more tools. The topic ideas are still in **Make a quiz with AI**.

## [0.52.0] - 2026-12-06
### Changed
- **Simpler words on the pictures' wait.** The card now says **Downloading pictures** above the hero and **Please wait…** under it, instead of a line about what the hero does. The hero still does its magic at the counter each time the number changes.
- **Make a quiz with AI in one step.** The window now opens with just the topic, six topic ideas to tap, **Who plays** (Kids, Family, Friends, Quiz fans) and one button, **Copy and open ChatGPT** (or the assistant you chose). Every other choice — the assistant, difficulty, language, rounds, questions, time, points, kinds of answer, special rounds, pictures and more — is under **More options**, which shows in one line what is set (for example "3 rounds × 6 questions · Medium · English · ChatGPT"). Nothing was removed, and your choices are remembered as before.

### Added
- **Topic ideas on the home screen.** Under **Quizzes**, tap Movies, Football or Music (in Bulgarian: Кино, Футбол, България) and **Make a quiz with AI** opens with that topic already typed in.

## [0.51.1] - 2026-12-06
### Changed
- **A hero keeps you company while the pictures download.** When an AI answer brings pictures, a card shows in the middle of the AI window instead of a small line at its bottom: one of the heroes — a different one, drawn at random, each time — does its magic at the counter beside it ("1 of 6"), and again each time the next picture starts (the duck turns round and splashes it with water, the unicorn fires its horn …). With reduced motion the hero stands still and the counter just changes.

## [0.51.0] - 2026-12-06
### Added
- **Sample quizzes.** With no quizzes yet, **Your quizzes** now starts with **Play a sample quiz**: pick one and it opens on the stage at once, ready to play, without being saved. Each sample has two rounds of five questions, a special round and three tiebreak questions, with a short explanation for every answer. There are two in English ("Around the world", "Pop culture 2000s–today") and two in Bulgarian („Около света“, „България и светът“). **Make my own copy** adds a sample to your quizzes so you can change it. Once you have quizzes, the samples are under **Sample quizzes** below them.
- **A line of plain facts** under the tools on the home screen and in an empty **Your quizzes**: free, no account, works offline, your quizzes stay on your device.

### Changed
- **A new quiz opens on its first question.** **New quiz** no longer asks for a name and an empty round first: it makes "Round 1" with one question and puts the cursor in the question field. Type the question and its answer and the quiz can be played. The quiz is called "New quiz" until you rename it on its page, and a new quiz you leave without typing anything is not kept.
- **Play shows up when there is something to play.** Until a question has its answer, **Play**, **Preview** and **Export** are hidden, and one line says "Add a question with its answer to play." with a link to the first unfinished question.

## [0.50.0] - 2026-12-06
### Changed
- **AI quizzes are different every time.** Asking for the same topic again no longer brings back almost the same, best-known questions. For each round, Quizzard picks at random a different angle on your topic — such as records, where names come from, or the last few years — and the round stays about your topic, seen from that side. New questions for a round get one or two angles, tiebreak questions angles whose answers are numbers.
- **The assistant looks things up.** The instructions ask the assistant to search the web 1 to 5 times before writing, if it can; an assistant that cannot search simply skips this.
- **Fresher, more surprising questions.** The instructions ask for facts with a surprise in them, not the questions every quiz asks, true and checkable on Wikipedia or another reliable source, with a line in the explanation on why each is interesting. They lean to recent facts: about half from 2000 to today, a third from the 1980s and 90s, and older ones only when they are very well known (unless your topic is about one era).
- **Answers do not come back.** Quizzard remembers the answers of the questions you took from an assistant — up to 60 per language, on this device only — and the next instructions ask the assistant not to use them again. To start afresh, press **Forget answers from earlier AI quizzes** under the form of an AI window: it shows how many are kept, deletes only them (your quizzes stay) and offers **Undo**. **Clear** next to Quizzes in **Settings → Your data** deletes them too, but together with every quiz on this device.

## [0.49.0] - 2026-12-06
### Changed
- **ChatGPT gets the instructions typed in.** In the AI windows, **Copy and open ChatGPT** opens ChatGPT with the instructions already in its message box: send them there. They are still copied too, in case the box stays empty. Gemini and Claude open as before, with the instructions copied.
- **One press to paste the answer.** Copy the assistant's answer — with the Copy button under the answer or on its block of code — and press **Paste**: Quizzard reads it and does the job at once, without a second button. Pasting into the field yourself does the same.
- **The answer can come in by itself.** In Chrome and Edge, once you have allowed Quizzard to see what you copy, the answer goes in when you come back from the assistant, while the window waits for one. Quizzard never asks for this without a press and never replaces text you typed into the field.
- **Answers cut off in the middle can be finished.** Quizzard keeps the part it has and says what to do: write "continue" to the assistant („продължи“ in Bulgarian), copy the next part and press **Paste the next part** — the parts are joined. A cut answer shared from the assistant's app waits for its next share the same way.
- **Messier answers are accepted.** Answers with citation marks, comments, stray quotes, Markdown escapes or invisible characters, and a copied page source, are read without asking the assistant again.
- **Shorter instructions.** They are about a quarter shorter, so they fit assistants with a small message box, such as Copilot. For **Another** assistant, instructions over about 10,000 characters are reported, with how to shorten them.

### Fixed
- **On a phone, the AI window's messages no longer cover its buttons.** A message shows under the buttons it is about — **Paste**, **Make the quiz**, **Paste the next part**, **Copy for the assistant** — instead of over them at the bottom of the window, and an error is marked with a red warning sign.

## [0.48.1] - 2026-12-05
### Changed
- **The Quiz creator is now called Quizzes** (in Bulgarian „Куизове“), with "Create and play quizzes" („Създавай и играй куизове“) under the name on the home screen, so it is clearer what it does. The new name is also in the tool's header, **Help**, **Settings → Your data**, the installed app's shortcuts and the user guides. Your quizzes, their address (`#/quiz`) and everything you saved stay as they were.
## [0.48.0] - 2026-12-05
### Changed
- **The Quiz creator is now the main card on the home screen.** It is the large card at the top, with "Build your own quiz night — or let AI write it" and **Open**; the whole card opens it. **Teams**, **Scores** and **Answer sheet** are three smaller cards in one row below it. On a phone the home screen still fits on one screen, and a small card shows the tool's icon and name; on a tablet, a computer or a projector it also shows its line and **Open**. The tool you used last no longer takes the top place: it is the first of the small cards the next time you open Quizzard.
- **Help → How it works** starts with the Quiz creator.

## [0.47.0] - 2026-12-02
### Added
- **Write tiebreak questions with AI.** A new AI button writes only tiebreak questions, in the quiz's language and without pictures. It is on the quiz while the quiz has fewer than 5 tiebreak questions it can play (also when it has none yet), and in the tiebreak questions next to **Add question**. It asks for the number the quiz still lacks to have 5 — or 1 to 5 more when it has them — and the assistant sees the quiz's rounds and tiebreak questions so it repeats none. The new questions fill the empty tiebreak questions first, and **Undo** puts the tiebreak back as it was.

### Changed
- **Write rounds with AI now brings the tiebreak questions a quiz lacks.** A quiz made empty and filled with **Write rounds with AI** ended without tiebreak questions. Now, while a quiz has fewer than 5 it can play, the instructions also ask for the missing ones, in the same answer; they go into the quiz's tiebreak questions (made if there are none), and **Undo** takes them away with the rounds. If the answer brings fewer, the window says so: send the list back, or **Make it as it is** adds empty ones that **Write tiebreak questions with AI** fills later. A quiz that already has 5 is asked nothing about them, as before.

## [0.46.0] - 2026-12-02
### Added
- **Quizzard's music.** No songs of your own? **Use Quizzard's music** (under **Quiz file, printing and music**, and in the list of questions without music) gives every question without music a song from 60 free instrumental songs (CC0, from the Free Music Archive). Only the songs your quiz needs are downloaded, when you press it, about half a megabyte each, with progress and **Cancel**; without a connection nothing is added. Every question gets a different song, a round keeps one style, longer questions get calmer songs, and each song is cut to its question's time without losing quality. The same quiz always gets the same songs. The question shows each song's title, artist and licence, the quiz file and the exported quiz carry them, and **Undo** or **Remove the music** takes them off.

### Changed
- **The music never plays one song on repeat.** When a question's time is longer than its song, the quiz's next song follows, and the next, until the time is up — never the same song twice in a row (only a quiz with a single song plays it again). A break plays the songs one after another the same way, and the next break goes on where the last one stopped, also after a reload. Every song fades in and out over a second, so a cut song no longer stops short. This applies to your own songs and to Quizzard's music, in the app and in an exported quiz.

### Fixed
- **The host panel's break card in a narrow window:** **End the break** no longer runs past the right edge (it did at about 1000 px wide, in Bulgarian even at 1280 px). The card's buttons now move to a new line when they do not fit.
- **After Skip to the tie screen on a phone held upright,** the **Undo** note no longer covers **Play the tiebreak questions** for its five seconds. When the note would cover a button, it moves to the top of the screen.

## [0.45.1] - 2026-12-02
### Fixed
- **The tiebreak's right and wrong buttons show that they were pressed.** Marking a team right (✓) or wrong (✕) worked, but the button looked the same, and nothing else on the screen changes until every team is marked and the answer is shown, so it looked as if the buttons did nothing. Now the pressed button is filled, on the stage and in the host panel.

## [0.45.0] - 2026-12-02
### Added
- **For developers: one mascot format.** `docs/quiz-creator/MASCOT-FORMAT.md` describes a hero as four small pieces (the drawing on the shared rig, its paint classes, its palette tokens and its registry entry) and has a ready-to-paste prompt that asks an AI to draw a new hero in that format, with Stichy as the worked example.
- **For developers: the mascot check.** `pnpm mascot:check` checks every registered hero against the format (it is part of `pnpm verify`); `pnpm mascot:check <svg> --paint <css> --palette <css> --entry <ts|json>` checks a new one before it is added, and says what to fix.
- **For developers: the mascots playground.** An unlisted developer page (in no menu, search engine or sitemap) shows every hero from the mascot list: a gallery in the twelve team colours, every animation with replay, a quarter speed and a frame scrub, the real stage scenes on a small made-up game of 2 to 12 teams, a sheet of all heroes in all animations, and **Try a new mascot**, which checks a pasted hero with the mascot check and shows it on the rig. Nothing on the page is saved or sent.
- `docs/VISION.md` records an idea for Quizzard's future. It is not a plan.
### Fixed
- **Points entry on a phone held upright:** a team name too long to read beside its buttons gets a line of its own above them, so even a 40-character name shows in full.
- **Make the quizmaster laugh** with eight teams on a phone: every team's row shows in full above the points guide.
- **The tiebreak with many teams** on a phone or a small laptop window: team names, **No answer** and how a number was read stay readable. When the rows do not fit, the list scrolls instead of shrinking.
- **A tie for first place with seven teams or more** shows one row per team, with its points, **−**, **+** and **Winner**, in two columns (one on a phone held upright). The buttons and names no longer shrink until they are hard to tap or read, and no team stands alone on a second line. On a phone held upright, a team name too long for its row takes a second line, so a name such as "Big Quizzard (10)" shows in full.
- **Points entry with many teams:** when the list of teams is longer than the screen, its last row fades out, so you can see there is more to scroll. On a phone held upright with nine teams or more, the points guide takes one line, so more teams show.
- **This round** and **Total** over the points are never smaller than the team names. Where a **Safe** round's "5 + 10 bonus" would be too small to read, it is left out; the points guide says what the bonus is.
- **The tiebreak and a tie for first place on a phone held upright:** the answer field, **No answer**, **−**, **+** and **Winner** are larger. On a phone on its side, a **−** that cannot take a point yet is not drawn.
- **For developers:** the mascot check accepts only the format's paint and palette (no `url()`, escapes, at-rules or named colours), never lets a pasted drawing borrow the older heroes' exception, and the mascots page has a **Motion** switch to pause its animations.

## [0.44.0] - 2026-12-01
### Changed
- **Heroes are optional and off by default.** A new game starts with **Team 1** to **Team 4** and no heroes. Switch on **Heroes** at the top of **Teams** to give every team a hero: a name you never typed becomes the hero's name, and a name you typed stays (unless it reads like **Team 2**). Switched off before the game starts, those names are **Team 1** … again, and switched on again the same heroes come back.
- **Heroes on stage** in the player's menu is the same setting as **Heroes** on **Teams**. In the middle of a game it changes only the stage, as before: team names stay.
- **Your choice is remembered on this device:** after a game with the heroes on, the next new game starts with them on, and after one with them off, with them off. A quiz exported to one file starts with the heroes off too and has its own switch on its **Teams** screen.
- A game saved before this version continues with the heroes off: switch them on in the menu or on **Teams**.
- With the heroes off, a team you add is called **Team 5**, or the lowest number no team has, so two teams never share a name after one was removed.

## [0.43.1] - 2026-12-01
### Fixed
- **Points entry with seven teams or more** after a round without answers (**Make the quizmaster laugh**, the free game): every team's hero and name show again beside its buttons. The table had shrunk to a narrow strip, so the names had no room at all.
- **This round** and **Total** stand over their columns in the points entry, over each column of teams when there are two or more.
- In a **Safe** round, what the digits give ("5 + 10 bonus") stands under the team's total, inside its row: it no longer covers the next team's buttons or the points legend, nor takes the name's room. On a phone on its side it stands beside the total.
- On a phone on its side, a team's name and its buttons no longer overlap in the points entry.
- In a **Safe** round with many teams, the code's five windows no longer cover the first team column: they move under the word **Code** when the answers are narrow.
- Long team names get more of the width in the points entry: the answers beside the table take only the width they need, and a round without answers uses a wider table.
- **This round** and **Total** stand just above the first team, not high above a short list.
- **Presenter mode:** in the points entry the teams' rows come first in the host panel, under its title, so they show without scrolling on a laptop.

## [0.43.0] - 2026-12-01
### Added
- **Tiebreak questions.** Played only when two or more teams finish level on first place. **Add tiebreak questions** in **Quiz creator** adds three (up to 50, no points); **Undo** brings removed ones back. The new answer kind **Number** reads what you type.
- **The shootout.** The stage opens **Tiebreak!** and asks the level teams one question at a time: the host types each team's number, and the closest wins. The first team to win a question alone wins the quiz; from three teams, a team that misses while others score is out. **Skip to the tie screen** leaves it. The heroes march to a line and react to each result.
- **Make a quiz with AI** always asks for 5 tiebreak questions. With fewer, **Make it as it is** adds empty ones.
- **A new hero: Stichy**, a stitched teddy bear with a button eye and an X eye that throws hearts. A game's first six teams get six different kinds of hero.
### Changed
- **Points on the podium.** On the **Leaderboard**, every hero shows its team's points under its name, on the podium as on the ground.
- **Teams level on points stand together.** On the **Leaderboard** and the **Final result**, teams that share a place stand side by side on its block, for example two teams on block 1 and no block 2. Teams that draw level hop together onto their block after the round's scene. When more than five teams share the podium's places, all of them stand on their block, with smaller heroes. When more than three teams hold podium places, the caption names three and counts the others ("+3 more").
- **The duck is now called Farty.** A team in a saved game that is still called "Big Quizzard" keeps its name.
- On **A tie for first place**, the points you add read "+1 on the tie screen".
- **A tie for first place** comes after the tiebreak questions, for the teams still in. Its tile in the menu is **Tie**.
### Fixed
- On a phone, the **Leaderboard** list no longer reaches past its box when a long caption under the heroes takes a third line, and the heroes' scene waits until the list has risen into place.
- **A tie for first place** with six or twelve level teams: the cards are drawn smaller, so the heading, every card and the hint fit the screen.
- On the podium, names of teams that share a step are no longer broken inside a word, and the heroes of a shared win are no smaller than the hero of third place.
- A hero's points read as in the list: "2,5 точки" in Bulgarian.
- **Long team names show in full.** A name too long for its place is drawn smaller, so "Resident (12)" reads in full on every screen.
- A year reads 1989, not 1,989.
- From seven teams, the points entry and the break give teams more room.

## [0.42.0] - 2026-11-30
### Added
- **Heroes on stage.** In a quiz you play, every team has a hero — Quizzard, B1, B2, B3, Resident, Big Quizzard or Horny — that acts out the game. After each round the standings come to life: the heroes walk on, push or magic each other into their new places, and the points a team gained pop up over its hero. When first place is shared, the heroes of the level teams face each other and shake their fists; give a tiebreak point and that hero cheers. At the end the award ceremony plays: the winner jumps with the cup and confetti falls, second place applauds, third place claps sourly and, with more than three teams, the last place sulks. A caption under each scene says what happens, and a screen reader hears the standings once.
- **A random hero for every team.** A new game starts with 4 teams, each with a hero drawn at random: the first teams get heroes of different kinds, then the other bananas, and from the eighth team on heroes repeat in a new team colour. Each team's name is its hero's name ("Resident", "B1"; "B1 (2)" when taken). A name you never typed follows a changed hero; a name you typed stays.
- **Choose a hero.** On the teams screen, select a team's hero to open **Choose a hero** and pick another; the same hero may be chosen by several teams. The audience window shows the change at once.
- **Small heroes in other places.** A head in the team's colour stands beside each team's name in the points entry, the **Leaderboard** list, the **Scores** table and the break; the head hops when a team's points go up.
- **Heroes on stage** in the player's menu turns all of it off (every screen is drawn without heroes; the teams keep their names, and a team you add is called "Team 5" and so on) and back on. Nothing moves when your device asks for reduced motion: the scenes show their end at once.
### Changed
- The exported quiz file carries the heroes too: it is still one file that plays offline, and its audience window shows them.
- A game you saved before gets heroes by the order of its teams; its names stay.
- The user guide has a new reference page, **Heroes**, and **Play a quiz** describes choosing and watching them.

## [0.41.0] - 2026-11-29
### Added
- **More picture sources for a quiz made with AI.** Besides a Wikipedia article's picture, the assistant can now ask for a country's flag by its code (from FlagCDN, public domain), a city's or region's flag, a logo, a coat of arms or a location map of an article (through Wikidata), and a painting from the Art Institute of Chicago (public domain). The instructions tell the assistant which way fits which question; everything is still checked before the quiz is made, and each picture keeps its author and licence in the question's editor. The tick is now called **Pictures from free sources**, and a new reference page, **Pictures for a quiz made with AI**, lists every way to name a picture.

## [0.40.0] - 2026-11-29
### Added
- **Pictures without browsing.** An assistant can name a picture by the title of a Wikipedia article ("Adele", "Eiffel Tower", "Flag of Japan"): Quizzard downloads that article's main picture from Wikimedia Commons by itself, only when its licence is free. Every assistant can do this — none has to open a web page — so a quiz with pictures no longer depends on the assistant browsing. A title that does not exist or has no free picture goes back to the assistant.
- **Too few pictures?** When pictures were asked for and the answer has fewer than half of them, Quizzard says so and gives the assistant the numbers to fix — or **Make it as it is** takes the quiz anyway.
### Changed
- **Make a quiz with AI:** "Pictures from Wikimedia Commons" is ticked from the start.
- A quiz made with AI takes the language chosen in the form (Bulgarian when Quizzard is in Bulgarian, unless you change it), even if the assistant's answer names another. An answer pasted without copying the instructions first keeps its own language.
- Help, the user guide, the README and the wiki describe everything new since 0.37.0.

## [0.39.5] - 2026-11-29
### Changed
- **Make a quiz with AI, with pictures ticked:** the instructions now require one standard round made only of picture questions, and a picture for about one in four of the other questions (with the question or with its answer) — the assistant is told the exact numbers and to count them before it answers. "Write rounds" and "Write questions" ask the same.

## [0.39.4] - 2026-11-29
### Fixed
- A long author and licence under a picture's name in the question's editor wraps inside its card.
- The check that keeps a slide's parts apart is skipped in a browser that measures zoomed text differently, so no slide there is drawn smaller than it needs.

## [0.39.3] - 2026-11-29
### Fixed
- **A long question beside a picture no longer lies over the options or the timer.** The slide now checks that none of its parts — the top line, the question, the picture, the options, the explanation — cover each other, on every layout, and draws the texts smaller until they do not.
### Changed
- **Pictures from Wikimedia Commons show alone on the slide.** Their author and licence are kept with the quiz and shown in the question's editor, under the file's name.

## [0.39.2] - 2026-11-28
### Fixed
- The list of answers beside the points is fitted again once the stage's fonts have arrived, so its last answer is not cut off on the first visit.

## [0.39.1] - 2026-11-28
### Fixed
- **Points entry after a round:** with a long title ("Answers and scores") or long answers, a team no longer jumps into a second column over the others, and every team's name shows again. The teams stay in one column (two from seven teams on) and the rows get lower to fit; with many teams the stepper and the type stay smaller, so the names keep their room.
- The list of answers beside the points is drawn a little smaller when it is long, so its last answers are no longer cut off.

## [0.39.0] - 2026-11-28
### Added
- **Make a quiz with AI — a form instead of a chat.** Choose the topic, who plays, the difficulty, the language, the number of rounds and questions, the time, the points, the kinds of answer and the special rounds — each with an ⓘ that says what it is — and the assistant writes the quiz at once, without questions. Your choices are kept for the next time.
- **Copy and open your assistant.** Pick ChatGPT, Gemini, Claude or another once; one press copies the instructions and opens it in a new tab. On a phone, **Share to an app** sends them to the assistant's app.
- **Pictures from Wikimedia Commons.** The assistant may add free photos to the questions; Quizzard downloads each one and shows its author and licence on the slide. A file name that does not exist is sent back to the assistant to fix, so a made-up picture never gets in.
- **Write rounds with AI** in a quiz and **Write questions with AI** in a standard round: the assistant sees what the quiz already has and does not repeat it; **Undo** takes the new ones away.
- **Check the answers with AI**: the assistant reads every question with its answer and lists the ones it doubts, each with a suggestion and a button to the question. Nothing changes by itself.
- **Android, installed:** **Share** an assistant's answer to Quizzard and the AI window you copied the instructions from opens again — in its quiz or round — with the answer already pasted.
### Changed
- What must be fixed in an assistant's answer is listed in the language of the app (English or Bulgarian), and copied for the assistant in the same words.
- A notification too long for one line now wraps instead of pushing its button off a phone's screen.
- After a refused answer, **Paste** puts the corrected answer in place of the old one; closing an AI window stops what it was doing (nothing is added half-way); only one AI window opens at a time.
### Fixed
- A one-round quiz written without a list of rounds keeps its name, language and teams; JSON typed with curly quotes keeps the quotes inside its texts.

## [0.38.1] - 2026-11-28
### Changed
- **Make a quiz with AI:** the instructions now tell the assistant to put the whole quiz in one block of code and nothing around it but one line of what to do next, so the block's own Copy button takes exactly what you paste.

## [0.38.0] - 2026-11-28
### Added
- **Quiz creator — "Make a quiz with AI".** Your own assistant (ChatGPT, Gemini, Claude or another) writes the questions: copy the instructions into a chat, answer what it asks, paste its answer back and press "Make the quiz". Quizzard checks the quiz and adds it to your quizzes, ready to edit and play — text questions with open answers, multiple choice and true / false, and the rounds Golden pyramid, Safe, Make the quizmaster laugh and Free game.
- When an answer cannot be taken, Quizzard lists what must be fixed — which round, which question, what is wrong — and "Copy for the assistant" gives the list to send back.
- Quizzard sends nothing to any AI service: you carry the text. The instructions are also on the site as `ai.md` for assistants that read web pages.

## [0.37.2] - 2026-11-27
### Changed
- **The animated light background has no sun any more.** In its place, abstract clouds hang from the top edge — three soft rounded bands in the same style as the mountains at the bottom — and drift slowly sideways.

## [0.37.1] - 2026-11-27
### Changed
- **Teams:** the number of members on a team's band is plain words, without a ringed pill; on a phone the buttons under the teams sit on a frosted bar instead of a solid block.
- **Answer sheet:** "Add an answer" is a quiet tinted button, without the dashed outline.
### Fixed
- **What's new** showed the raw `**` marks of a headline; headlines are bold now.

## [0.37.0] - 2026-11-27
### Changed
- **The quiz stage has a new, cleaner look, in a dark and a light theme.** Dark: a calm night sky — near-black with one soft blue glow rising from the bottom and a few still stars; light: warm paper with a soft glow. The stage follows the theme you chose in Settings (the exported quiz file follows the device).
- **Nothing on a slide has an outline or a pill around it any more.** The question's number and the answer options are soft tiles; the round, the time, the points and the word "Answer" are plain words; the option letters are plain letters; the timer is a thin ring. One accent a theme — gold in the dark, amber words and emerald buttons in the light; green only marks the right answer.
- **One window for everything that opens over the stage** — the menu, the scores, the break and every confirmation: a calm rounded sheet over the blurred stage with grouped rows. An action that cannot be taken back is red words on a quiet button, never a red block.
- The control bar, the host panel, the special rounds, the leaderboard and the final screen use the same surfaces and the same accent.

## [0.36.2] - 2026-11-27
### Fixed
- **Safe with "Show the answers one by one" off — the slide with the whole code was broken:** it said "0/5", left the vault's windows empty and ran the code off the screen. It is the fifth digit's place now, and it dials the whole code: the five digits click in one after the other while the dial spins, then the door opens.

## [0.36.1] - 2026-11-26
### Changed
- **User docs, README, Help and the texts for search engines and AI assistants are up to date** with this week's changes: name colours, music under questions and for the whole quiz, the Back arrow, answers with one press, the pyramid's one screen, the Safe's sequence, the round's switches, clips that run with their timer, blurred questions. Every screenshot was made again (light and dark) and six were added: the round with its settings, the music tools, an answer slide, the pyramid, the Safe and the name-colour window.

## [0.36.0] - 2026-11-26
### Changed
- **Quiz creator — the questions of a round are blurred until you ask to see them.** An eye button in the round's header, beside copy and delete, shows them and hides them again; hidden is the start. The players may be watching your screen while you get the quiz ready: the cards keep their kind, time and points, the text and pictures are not readable.

## [0.35.1] - 2026-11-26
### Changed
- The quiz creator may load up to 75 KB of code on its first open (60 KB before): room for what was added this week.

## [0.35.0] - 2026-11-26
### Changed
- **Safe — the code is dialled as one sequence.** After "Answers", one press starts it: each digit's slide turns the dial, clicks the digit in and gives way to the next by itself, and the door opens after the fifth. Beside the vault the code stands as it grows — the digits found so far, the current one large, the rest as "?". The timer button pauses the sequence; a round with "Questions follow by themselves" off shows each digit with Next.
- **Safe with "Show the answers one by one" off** shows one slide with the whole code and the door opening, then the score entry.
- **A round with "Show the answers one by one" off keeps the "Answers" slide** after its last question — a stop you pass by hand, so the answers never come up by themselves — and the screen after it is headed "Answers and scores".

## [0.34.0] - 2026-11-26
### Added
- **Round settings — "Show the answers one by one".** On by default. Off: the round has no answer slides; all its answers show at once on the screen where the points are entered.
- **Round settings — "Questions follow by themselves".** On by default. Off: in this round a question's time running out brings nothing by itself; the host moves on with Next. The switch in the player's menu still turns it off for the whole game.
### Changed
- **Audio and video questions — the timer runs with the clip.** It starts when the clip starts. A clip longer than the time stops when the time is up; a shorter one ends and the timer runs on. When the time is up the game moves on by itself and, when the next question has a clip, plays it at once.

## [0.33.1] - 2026-11-26
### Fixed
- **A special round's rules text follows its numbers.** The text a Safe, "Make the quizmaster laugh" or a Free game starts with named the starting values for good ("3 points for first place, 1 for second", "5 minutes"); now it changes with the prizes, the bonus, the most points and the time — also in quizzes made earlier. A text you rewrote yourself is left as it is.

## [0.33.0] - 2026-11-26
### Changed
- **Golden pyramid — the four questions are on one screen.** While playing, the pyramid stands beside all four questions at once, each with how many answers it asks for, under one timer of their times added up (2 minutes each make 8). The music of the round plays on. The answers follow one by one as before.
### Added
- **Music in a break.** When the quiz has music, a break plays its songs one after the other from the first, and round again; pausing the break rests the music and it stops when the break ends. A quiz without music has a silent break.

## [0.32.0] - 2026-11-26
### Changed
- **While playing — an answer is one slide and one press.** "Next" shows the answer's slide with the question at the top, and about a second later the answer comes in by itself, then the text with it. There is no second press ("Show answer") on an answer any more.

## [0.31.1] - 2026-11-26
### Fixed
- **Music for the whole quiz:** the two pickers stand one under the other with their whole names — "Choose a folder of songs" and "Choose single songs" — instead of two buttons cut to "Songs…".

## [0.31.0] - 2026-11-26
### Added
- **Quiz creator — music under a question.** "Music while the time runs (optional)" in every question that is not audio or video, and in "Make the quizmaster laugh": a song that starts by itself with the question's timer and stops with it, and goes round when it is shorter. Added and cut like any audio clip.
- **Music for the whole quiz.** Under "Quiz file, printing and music", "Choose a folder of songs" or "Choose single songs" gives every question without music one of your songs, in the order of their names, starting again from the first when there are fewer songs than questions. Questions that have a song keep it; audio and video questions get none. While some questions have no music the quiz says how many, lists them ("Round 1 – question 3") and "Choose songs" fills them. "Remove the music" takes it off all questions, with Undo.

## [0.30.0] - 2026-11-26
### Changed
- **While playing — "Next" starts the clip first.** On a question with audio or video, and on an answer with a clip of its own, the first press of Next (the button, the forward arrow, Space or →) plays the clip and the button says "Play the clip"; the next press moves on. The clip's own play button works as before, and a clip that was already started is not started again.

## [0.29.1] - 2026-11-26
### Added
- **While playing: a forward arrow beside Back** in the control bar, on a computer and a tablet. The wide button in the middle stays as it is.
### Fixed
- **Quiz creator — a word of the answer is not broken over two lines.** An answer whose longest word does not fit its line ("Австрали" + "я") is drawn smaller until the word is whole; only a word too long even at the smallest size is still broken.

## [0.29.0] - 2026-11-26
### Added
- **Quiz creator — the file with the answer can be a clip.** "Picture, audio or video with the answer (optional)" takes a picture, an audio clip or a video; it is shown or played when the answer is revealed. A clip that is too long or too big opens the cut window, with the same limits as a question's clip.

## [0.28.2] - 2026-11-26
### Changed
- **Help and the user docs follow the app:** the laugh round without a question, the red mark of an unfinished question, texts that shrink to fit, times read in minutes, the Back arrow, and name colours in Scores (Help of Scores, limits, README).

## [0.28.1] - 2026-11-26
### Changed
- **Quiz creator — "Make the quizmaster laugh": the time is set in minutes,** in steps of half a minute (0.5 to 10 min), instead of seconds in steps of five. On every slide — in the creator and on the stage — a time of whole or half minutes reads as minutes ("5 min", "1.5 min"), not as seconds.

## [0.28.0] - 2026-11-25
### Changed
- **Quiz creator — "Make the quizmaster laugh" needs no question.** The round is ready as soon as it is added: its screen carries a built-in explanation in the language the quiz is played in, the opening says the rules in four lines, and the round shows "What the teams see" with one optional field for a text of your own. Time (5 minutes) and the two prizes (3 and 1) are in the round's settings. The round is never "not finished".
### Added
- **An unfinished question is marked on its card:** a red edge and a red light, next to the "Not finished" label.

## [0.27.3] - 2026-11-25
### Fixed
- **Quiz creator — a slide never cuts its text.** A long answer, question or text with the answer no longer ends in "…": the texts are drawn smaller until all of them fit — in the editor's preview, on the thumbnails, on the stage and in an exported quiz.

## [0.27.2] - 2026-11-25
### Changed
- **The Back arrow at the top goes one step back.** In the Quiz creator it leads from a question to its round, then to the quiz and to your quizzes, and only then Home (it used to jump Home from anywhere). The Quizzard logo still goes Home in one step.

## [0.27.1] - 2026-11-25
### Changed
- **Scores — name colours:** the text on a meeple colour is dark or light, whichever reads better; on a custom colour it is always white.

## [0.27.0] - 2026-11-25
### Added
- **Scores — a colour for each player's name.** A palette button beside the name (when you add a player and on every card) offers the seven Carcassonne meeple colours, any custom colour and "No colour". The colour fills the name field only; without one the field looks as before. It is saved with the game and travels with an exported game.

## [0.26.0] - 2026-11-25
### Fixed
- **Quiz creator, while playing — changing the language keeps the game as it is.** A break, a running timer and a playing clip go on, the audience window stays open (it used to close and open again), and a quiz played from an exported file no longer risks starting over.
- **The cut window** closes with the screen it was opened from and stops its work; it waits until the clip's length is known before "Cut and shrink" can be pressed; a browser that cannot write what a quiz carries gets the usual message instead of an empty window.
- **Removing or replacing the picture with an answer** offers Undo, like every other file.
- A round's prize that is missing in an older quiz shows the same number in the editor as on the stage.
- A picture over 60 MB is refused with the right limit in the message.
### Changed
- **Help, the FAQ and the texts for search engines and AI assistants** describe the Quiz creator as it is: five round kinds, cutting a clip, the picture with the answer, the host panel, the language while playing. The Help of Scores speaks of Scores, not of GG Counter.
- A cut clip is H.264 with AAC sound, or with Opus where the browser has no AAC (Firefox, Linux).
- The Privacy text names the cut on the device, the picture with an answer and what a saved game keeps.
### Removed
- The trial page for cutting clips (`/lab/`): the cut window in the editor took its place.

## [0.25.4] - 2026-11-25
### Fixed
- **Scores:** after you enter points in "Adjust score" the page goes back to its top by itself — on a phone the keyboard used to leave it scrolled down.

## [0.25.3] - 2026-11-25
### Fixed
- **Scores, on a phone:** the buttons at the top no longer slide under the menu button. The plus button left the header — the "Add Player" card is on the screen anyway — so Leaderboard and Clear session have room on every phone.

## [0.25.2] - 2026-11-25
### Fixed
- **Quiz creator, while playing — a long answer beside a picture no longer runs over the question and the text below.** A longer answer is set smaller and its part of the slide grows with it; no word is broken in the middle.
### Changed
- **The word "Answer" stands at the top of the answer screen**, beside the question's number, in the display face — not between the question and its answer.

## [0.25.1] - 2026-11-25
### Fixed
- **Quiz creator, while playing — the answer with a picture and a long text no longer overlaps.** The picture keeps its room, the answer stands beside it and the text under both; everything is drawn a little smaller until it fits.
- **The answer screen puts the weight where it belongs:** the question is small and quiet (the room has read it; its number is what matters), the answer and its picture are the largest things, and the text with the answer is small again.
- **The notes over the control bar** ("The game starts again · Undo", "Continuing your last game") go after 5 seconds instead of 10, and at once when you tap anywhere else.

## [0.25.0] - 2026-11-25
### Added
- **Quiz creator — a picture with the answer.** Every question can keep a picture that is shown when the answer is revealed, in place of the question's own picture or clip: "Picture with the answer (optional)" under the explanation.
### Fixed
- **Quiz creator:** a "Cut and shrink" button stood under every file field, also when there was nothing to cut (since 0.23.0). It now shows only for a file that must be cut.

## [0.24.0] - 2026-11-25
### Added
- **Quiz creator — two rounds without answers.** "Add round" now also offers:
  - **Make the quizmaster laugh:** every team has 5 minutes to think up a joke and tells it; the quizmaster picks the two funniest. First place wins 3 points and second place 1 — you can change both. Only two teams score.
  - **Free game:** one screen with your own task — draw, build, sing — with text and, if you like, a picture, a sound or a video, a timer and the most points a team can get (3 unless you change it).
- Both are played as: the rules with the prizes, the task with its timer, the points, the leaderboard. Nothing is revealed, so there is no "Answers" screen.
### Changed
- **While playing:** a timer over 99 seconds reads as a clock ("5:00"), and whole minutes are written as minutes ("5 min").

## [0.23.1] - 2026-11-25
### Fixed
- **Quiz creator, while playing — a long text with the answer is shown whole.** The explanation was cut after two lines. Now all of it is on the screen: a longer text is set smaller, the answer above it gives way, and it keeps clear of the Quizzard mark.
### Changed
- The text shown with the answer can be up to 700 characters (about 100 words), up from 500.

## [0.23.0] - 2026-11-25
### Added
- **Quiz creator — cut and shrink a video or a sound while adding it.** A clip that is too big for a quiz, or in a format a quiz does not carry (a phone's MOV, a WAV), is no longer refused: a window opens with the clip on one bar — frames of the video or the loudness of the sound — with a handle at each end. Move the handles to the part you want, play just that part, pick the picture size and the quality, and select "Cut and shrink". The new, smaller file goes on the question.
- **A clip that already fits can be cut too:** "Cut" stands next to "Replace". It is always up to you.
- If you close the window without cutting, the question says why the file is not in yet, and "Cut and shrink" is the highlighted button.
### Changed
- **Pictures over 15 MB are taken in** (up to 60 MB): a photo is scaled down to 1,920 px anyway, so its limit is checked on what is stored.
- Where a browser cannot re-encode (older Safari, Firefox on Android), big files are refused with the reason, as before.

## [0.22.5] - 2026-11-25
### Changed
- **Quiz creator, while playing — a long clip stops at the question's time.** A video or sound that is longer than the time set for its question plays from its start and stops when that time has played (30 seconds set, 30 seconds played). Play starts it again from the beginning. A shorter clip plays to its own end, and with the answer the clip is not limited.

## [0.22.4] - 2026-11-25
### Added
- **Quiz creator, host panel — a Break card:** start a break of 5, 10 or 15 minutes at any time, pause and resume its countdown, and end it. A paused break says "Paused" on the big screen.

## [0.22.3] - 2026-11-25
### Added
- **Quiz creator, while playing — Language in the menu:** English or Български for the stage, the buttons and the menu, whatever language the quiz was written in. The game stays where it is, and the choice is remembered for that quiz.

## [0.22.2] - 2026-11-25
### Fixed
- **"More free tools"** (footer and the 404 page) opened a GitHub search that found none of the apps. It now opens Quizzard's own page with Quizzard, TeamSync, GG Counter and PDF → PNG.

## [0.22.1] - 2026-11-25
### Added
- **Quiz creator, host panel:** start, pause and restart the timer from the Timer card, and see and correct every team's points per round in a Scores table right on the panel.
### Changed
- **Quiz creator, while playing:** the Scores and Menu windows and the host panel now have the look of the stage — deep violet, soft rows, gold numbers — instead of grey boxes.
### Fixed
- **Background:** on a very wide screen (wider than 2600 px) the stars stopped part of the way across; they now cover the whole screen.

## [0.22.0] - 2026-11-24
### Added
- **Quiz creator — two special rounds: Golden pyramid and Safe.** "Add round" asks for the kind. A
  Golden pyramid has 4 questions that ask for 1, 2, 3 and 4 answers (10 points); you list every answer
  that counts, as many as you like. A Safe has 5 questions answered with one digit each — the code of a
  safe; all five win a bonus (3 unless you change it). Both arrive ready to fill in, with their rules.
- **While playing:** a pyramid of gold blocks fills tier by tier and its blocks turn over at each answer;
  a vault door turns its dial to each digit and opens after the fifth. Each round opens with a short
  animated explanation of how it scores; at score entry of a Safe you count the right digits and the
  bonus is added for you.
- **The Quizzard logo on the stage:** large on the title and the final screen, small in a corner on the
  others. In an exported quiz it links to Quizzard, so whoever gets the file finds where to make their own.
### Changed
- **Quiz creator, while playing — a calmer, more polished stage** in the look of Quizzard's main screen: no
  more outlines around answers, chips, score rows and lists — soft fills and depth instead, a few stars over
  the stage, the same look in the menu, the scores table and the host panel.

- **Help, the FAQ, the README and the user guide** describe the Quiz creator as it is today: media, playing on a big screen, export, the special rounds, and "Check for updates" in the menu.

## [0.21.0] - 2026-11-24
### Added
- **Quiz creator, while playing — all answers of the round on one screen.** After the answers were shown one by
  one, the score screen lists them all, short ("1 — A: Caterpillar", "2 — True", "3 — A cow"). On a computer or
  TV the list stands beside the points entry; on a phone it comes first and "Next" brings the points.
- **A break from the score screen:** 5, 10 or 15 minutes. During the break the room sees the countdown, the
  standings so far and the answers of the round just played.
- **Pictures and video get the room:** they are as large as the slide allows — an upright picture or clip stands
  beside the question at full height. A button on the picture or clip (or the key Z) shows it over the whole
  stage; a video keeps playing. The host panel has the same button for the audience window.
### Fixed
- **Quiz creator in a private Safari window:** pictures, audio and video can be added and quiz files with media
  open (Safari does not store files the usual way there).
- **Quiz creator on a short phone:** the field you move to in the question editor no longer hides under the bar
  with "Done".
- **Home:** the arrow in "Open" no longer jumps when the font arrives; the animated background rests while the
  menu or a dialog is open.

## [0.20.4] - 2026-11-24
### Changed
- **Quiz creator on a computer:** "Add another" and "Done" stand right under the live preview of the question
  and stay in view while you fill in the form (they used to hang alone at the bottom of the page). Time and
  Points are on one level.

## [0.20.3] - 2026-11-24
### Added
- **Menu → Check for updates:** asks for a new version right away. If there is one, the app updates itself and
  reloads; if not, it tells you that you have the latest version.

## [0.20.2] - 2026-11-24
### Fixed
- **Scores on iPhone and iPad:** "Adjust score" opens the keyboard that has a minus, so points can be taken away
  (for example -8). Other phones keep the number pad.

## [0.20.1] - 2026-11-24
### Changed
- **Quiz creator, while playing:** when the answer is shown it is the large text in the middle of the screen; the
  question steps back to the top, smaller.
- A game you open again says "Continuing your last game" and offers "Start again" right there — it clears the
  points and goes back to the first screen (still in the menu as "Start the game again").
### Fixed
- An empty round no longer shows a plus sign that looked like a button; "Add question" is the one button.

## [0.20.0] - 2026-11-24
### Added
- **Quiz creator, easier to use.** A new quiz asks for its name first. Rounds and questions have the same row of
  buttons (move up, move down, copy, delete, more) and can be dragged into place; a question can be moved to
  another round. Long rounds can be shown as a compact list, and a search finds a question in any quiz.
- **While playing:** the stage shows where you are — question "1/10" and "Round 1/3", with the total dimmer.
  The control bar is the same on the stage and on the host's panel: Back on the left, a wide Next in the middle,
  the tools on the right, each with a name when you point at it.
- Play from any question, a sound when the time runs out (can be turned off), the screen stays awake during a
  game, and a printable answer sheet for the host.
- Before a game starts you are told which questions are unfinished (no text or no answer).
- User guides: "Make a quiz" and "Play a quiz".
### Changed
- Removing a picture, audio or video, a team or the scores can be undone or asks first; opening a quiz file over
  an existing quiz asks before it replaces anything.
- File limits are shown the way your device counts them (15 MB, 50 MB, 250 MB).
### Fixed
- Back from the quiz library always returns to Home (it could stay on the page in Safari).
- Twelve teams fit on a small phone; a long points note is no longer cut on the stage.

## [0.19.0] - 2026-11-24
### Added
- **Quiz creator: pictures, audio and video.** Add a file from your device to a question — pick it, drop it or
  paste it. Pictures are never stretched or cropped; large photos are made smaller automatically. Audio (MP3,
  M4A) and video (MP4) play on the stage with their own controls, and the timer waits for the clip. A file that
  is too big or of another format is refused with a message that says why.
- **Quiz files:** "Save quiz file" makes one file with the quiz and everything in it; "Open a quiz file" adds a
  quiz someone sent you. Share it straight from the phone where the phone allows it.
- **For the host:** a private note per question (only you see it), a black screen (key B), a break timer of 5,
  10 or 15 minutes, a grid to jump to any screen, and clicker keys (Page Up / Page Down).
- "Apply time and points to all questions" in a round's settings.

## [0.18.0] - 2026-11-24
### Added
- **Quiz creator: play your quiz.** "Play" runs it in the app, and "Export to play" saves it as one file that
  opens on any computer without the internet. The game has it all: team names, each question with a timer that
  moves on by itself, answers revealed one by one with the explanation, points per team after every round, a
  leaderboard that shows who moved up or down, a tie-break and a podium. A game you leave continues where it was.
- **Presenter view:** open the audience window on the projector and keep the control panel for yourself —
  what is on the big screen, what comes next, the answer in advance, the timer and the points.
- Keys while playing: Space or → next, ← back, T timer, R restart the timer, M menu, S scores, F full screen.

## [0.17.0] - 2026-11-23
### Added
- **Quiz creator** (first part): make your own quizzes. A library of quizzes, rounds with their own default
  time and points, and text questions answered as an open answer, multiple choice (one or several correct
  options) or true / false. Every question can have its own time and points — a number, a note such as
  "1 for the band, 2 with the song", or both — and an explanation shown with the answer. Each question is a
  small slide, and Preview shows the quiz as it will look. Everything is saved on your device as you type.
- Coming next in the Quiz creator: playing the quiz on a big screen (export), pictures, audio and video.

## [0.16.3] - 2026-11-23
### Changed
- The animated background is everywhere now: behind Scores too, and on the Terms, Privacy, Contact and other
  pages and the "page not found" page. Settings → Background → Simple still turns it off everywhere.
- Light theme: the sun's beams are stronger and reach all the way down, over the mountains.

## [0.16.2] - 2026-11-23
### Changed
- Light theme: the sun is calmer and more grown-up — soft beams of uneven width that drift across each other
  like light through haze, a bright core with a wide glow and a faint lens halo, instead of drawn stripes.

## [0.16.1] - 2026-11-23
### Changed
- Opening and closing a tool is smoother: nothing else moves while the tile grows into the tool, and the tool
  appears sooner.
- Answer sheet: the button that removes answers shows a bin instead of a bare line.
- The Terms, Privacy, Contact and other pages use the app's fonts, with the text on a see-through card over the
  app's glow.
- A new "page not found": the wizard stands in for the zero of 404 — "This page vanished in a puff of smoke".
  It follows the app's language.

## [0.16.0] - 2026-11-23
### Added
- A new animated background: a starry night sky that drifts slowly in the dark theme, soft mountains under a
  turning sun in the light theme. Settings → Background → Simple brings back the quiet look with one tap.

## [0.15.1] - 2026-11-23
### Changed
- On phones and in the installed app the home screen has no top bar: just the menu button, beside the wizard and
  the greeting. Inside a tool the bar with Back stays.
- The name QUIZZARD sits at the bottom of the home screen there.
### Fixed
- The opening animation: the name no longer grows past its size and then snaps small — it flies to its place
  at the size it keeps.
- Switching screens very quickly no longer shows "Something went wrong".

## [0.15.0] - 2026-11-23
### Added
- A new opening: the wizard and the name QUIZZARD appear, then the wizard flies into the header and the name
  to its place under the tools (in the footer on a computer). Each time you come back to the home screen the
  letters of the name arrive again and it breathes softly a few times.
### Changed
- Glass: the menu, Settings, Help and the other windows are see-through panels over a softly blurred page, with the app's colour
  in their titles, icons and chosen options.
- Teams, Scores and Answer sheet have a bolder look inside: glass panels, the display font, clearer buttons
  and short animations.
- On a computer the home tiles share each row evenly, and in Scores "Add Player" and "Leaderboard" are as wide
  as the player cards.

## [0.14.1] - 2026-11-23
### Changed
- Answer sheet: **Delete round** asks first when the round has answers or points. An empty round still goes at
  once, and Undo is offered either way.
### Fixed
- Home no longer keeps the processor busy: the lights and stars behind the tiles stand still, and the wizard
  greets you with a short bob and then rests. Better for the battery on a long quiz night.

## [0.14.0] - 2026-11-23
### Changed
- A bolder look everywhere. Each tool has its own colour — Teams emerald, Scores gold, Answer sheet blue —
  on its home tile and through its whole screen.
- New fonts: Unbounded for headings and the big numbers, Manrope for text, both with Cyrillic.
- Home: the wizard greets you, the tiles carry their tool's colour and icon, over soft lights
  and a few stars.
- Answer sheet: its top bar is a banner in the tool's colour.
### Fixed
- Going back from a tool closes into the tile you opened, not into the top one: the tiles keep their order
  while the app is open, and the tool used last moves to the top the next time you open Quizzard.

## [0.13.0] - 2026-11-23
### Changed
- A new home screen: a greeting, the tools as tiles that rise in one after another, the tool you used last
  on top as a wide card, and a soft glow in the app's colours behind them.
- Opening a tool grows out of its tile, and going back shrinks into it again.
### Fixed
- "Ready to work offline ✓" no longer cuts another note short when it arrives at the same moment.

## [0.12.0] - 2026-11-23
### Added
- A small icon for the browser tab — the wizard's hat with a star — that stays readable at tab size.
- Each long-press shortcut (Teams, Scores, Answer sheet) has its own icon.
- The install window in Chrome and Edge shows pictures of the app.
### Changed
- The icon of the installed app sits on the wizard's cream background.

## [0.11.0] - 2026-11-23
### Changed
- The small notes ("Copied ✓", "Round 2 deleted · Undo") no longer linger: a plain note goes after about
  2.5 seconds, one with Undo after 5, and either goes at once when you tap anywhere else.
- Updated the libraries the tools are built with (React, Radix, i18next, Lucide icons).

## [0.10.0] - 2026-11-23
### Added
- Answer sheet: remove a line you added — tap the red minus next to "Add an answer", then the minus on
  the line. Undo brings it back.
- Answer sheet: a game can have up to 1,000 rounds. When the round numbers no longer fit, swipe them
  sideways or use the arrows at the ends; the plus for the next round is always in view.
### Changed
- Answer sheet: tidier layout — the round's result, "A right answer gives", every line's points and the
  bonus sit under one another in one column, with the same spacing throughout.

## [0.9.0] - 2026-11-23
### Added
- Help, Settings, About and the other windows opened from the menu have a Back arrow to the menu, and
  closing them returns to the open menu instead of the screen under it.
- A user guide: how to make teams, keep score, use the answer sheet, install the app and back up your
  data, with pictures in the light and the dark theme.
### Changed
- Teams: its Help no longer describes things only the separate TeamSync site has.

## [0.8.0] - 2026-11-23
### Added
- Long-press the installed app's icon to open Teams, Scores or Answer sheet directly.
- Quizzard offers to install itself when you are back on the home screen after a tool saved something —
  never on top of a tool.
- Help answers "Can my data disappear on an iPhone?" and how to keep it.
### Changed
- Answer sheet: the number at the end of a line is what the line brings. Type 6 and the line counts as
  right with 6 points; a wrong line shows 0.
- Answer sheet: a new line appears only when you tap "Add an answer" (or press Enter on the last line) —
  no empty line that is always there.
- Answer sheet: the rounds moved into the top bar next to the total, so more answers fit on the screen;
  "Delete round" is always at the bottom of a round.
- Search engines and AI assistants now get an accurate description of all three tools and ten questions
  with answers.
### Fixed
- Terms said Export covers only Quizzard's settings; it covers the tools' data too. The privacy notice
  now describes the last line of shared teams exactly.
- Import refuses a file that is too large before writing anything, and never writes outside a tool's
  own data.

## [0.7.0] - 2026-11-23
### Added
- Answer sheet: each round can say what a right answer gives ("A right answer gives" — 1 by default, for
  example 2 for a double round). Every line of the round follows; a question you change by hand keeps
  its own points and gets a green edge.
### Changed
- Answer sheet: tapping ✓ or ✗ no longer adds an empty line under the last one; a new line appears only
  when you write an answer (or press Enter on an empty line you left unanswered).
- Answer sheet is now one app screen instead of a long page: the total stays at the top, the rounds are
  numbers with their points (tap one to open it, + for the next round), and only the questions of the
  open round scroll. "Clear game" moved to the eraser at the top.

## [0.6.0] - 2026-11-23
### Added
- Answer sheet: a new tool for your team's scribe. Write the answers of each round on your phone instead
  of paper, tap ✓ or ✗ when they are read out and see the round's points and the total at once. A right
  answer gives 1 point; change it for any question (0.5, 2 …) and add bonus points to a round. The game
  stays on your device until you clear it.

## [0.5.0] - 2026-11-23
### Changed
- Teams and Scores now keep their data only inside Quizzard, separate from the TeamSync and GG Counter
  sites: clearing or changing something here never touches those apps, and the other way round. A list
  or game you saved before this version is still in TeamSync or GG Counter; in Quizzard, Teams and
  Scores start empty.

## [0.4.0] - 2026-11-22
### Added
- Help has a section for Teams and one for Scores — steps, features and questions; inside a tool its
  section comes first.
- Settings → Your data shows what Teams, Scores and Quizzard have saved, with a Clear for each tool.
  Export my data and Import data now carry the tools' data too.
- About lists the open-source projects the tools are built with.
### Changed
- Sharing the leaderboard from Scores ends with a link to Quizzard, and Share app says "Quizzard".
- Clear my data deletes the tools' data too and says so before you confirm.
### Fixed
- A note such as "Teams copied ✓" no longer stays on top of the menu you open right after it.
- Report a problem no longer mentions an email it never asks for, and the error screen no longer offers
  a "Send error report" button that could not send.

## [0.3.0] - 2026-11-22
### Added
- Scores: keep score on game night inside Quizzard — players, +/− and custom amounts, the last changes
  and their history, medals for the top three, and sharing the leaderboard. It is GG Counter, so a game
  saved there shows up here in the same browser, and the other way round.
- In Teams, copied and shared teams now end with a link to Quizzard.
### Fixed
- A notice such as "Ready to work offline" no longer replaces a message that has a button (for example
  Undo after Clear); it waits its turn.

## [0.2.0] - 2026-11-22
### Added
- Teams: make fair random teams in seconds inside Quizzard. It is TeamSync, so the names you saved there
  are here too, in the same browser.

## [0.1.0] - 2026-11-22
### Added
- The new Quizzard: a home screen with a card for each tool, light and dark themes, English and
  Bulgarian, and it works offline once installed. It replaces the 2025 version of Quizzard.

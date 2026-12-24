# Privacy and data

Quizmage keeps your names, players, scores and answers on your device. Two things send data through a server of Quizmage, both only when you start them: a quiz you play online, which is deleted after the game, and an AI assistant you connect (a beta that is off until you switch it on), whose calls are passed on and not stored, except a new quiz made while Quizmage is closed, which waits encrypted for your device for at most 7 days. This page explains what it saves, where, and when anything leaves your device. The full legal text is the Privacy notice in the menu (**Menu** > **Privacy**).

## What stays on your device

Quizmage has no accounts, no ads, no tracking and no analytics, and it sets no cookies, except one short-lived cookie on the sign-in page of **Connect an assistant**. It has two small servers: one runs the rooms of [Play online](#when-data-leaves-your-device), the other passes on the calls of an assistant you connect. It loads nothing from other websites, with one exception: the free pictures that an AI assistant's answer names, which Quizmage downloads from Wikimedia, FlagCDN or the Art Institute of Chicago (see [When data leaves your device](#when-data-leaves-your-device)). Your names, players, scores and answers are never put in the page address. Only the number of teams can be, for example `#/teams?teams=4`. The author can't see, back up or recover your data. Use **Export my data** if you want a copy, and enter only names of people who are fine with it.

Quizmage keeps the following in your browser's local storage on this device:

- **Quizmage itself:** your theme, background and language, the tool you opened last, the last version whose changes you saw, when you last closed the offer to install, whether Quizmage already asked the browser to keep its data, and an unsent problem report draft.
- **Teams:** your last list of names, the number of teams, and a short code made from the last list you made teams from, with how many times in a row teams were made from it. The code is not the names.
- **Scores:** the players, the colour you gave a name, their scores, when each player was added, and for each player the points and time of up to 50 recent changes.
- **Answer sheet:** each round's name, your answers, whether each is marked right or wrong, the points of each round and question, and the bonus points.
- **Quizzes:** your quizzes (their rounds, questions, answers, explanations and host notes) and the pictures, audio and video you added to them, including each picture shown with an answer and the author and licence of each picture downloaded for a quiz made with AI. These are kept in your browser's IndexedDB database on this device (`quizzard-quiz`), because they can be large. In local storage it keeps the game of each quiz you play (where the game is, the team names, the points and the marks of a tiebreak, the answers you tapped or typed and your own right or wrong marks when you play alone, whether questions run by themselves, whether the time-up sound is on, each team's hero and colour, whether the heroes are on, and the language you picked in the player's menu), whether you last switched the heroes on or off, for the next game you start, whether you look at a round as cards or as a list, whether this device has already seen the short celebration of a first quiz that is ready to play, your last choices in the AI windows' form, the assistant you picked, which AI window you gave instructions from last, the short answers of the last questions you took from an assistant (up to 60 per language, so the next instructions can ask for different ones), and, for a moment, the last change that is not yet written to the database.

A photo is scaled down and saved again without the notes the camera wrote into it, such as the place it was taken. When you cut and shrink a clip, your browser makes the smaller file on your device; the clip is not uploaded, and only the cut file is kept.

An exported quiz keeps its game, with the same details, in the local storage of the browser that opens the file, if that browser allows it.

None of this is synced anywhere. **Settings** > **Your data** shows what each tool and Quizmage have saved, with a **Clear** for each tool. **Clear** next to Quizzes deletes every quiz too. To delete only the answers kept from AI assistants, select **Forget answers from earlier AI quizzes** at the end of **More options** in **Make a quiz with AI**, or under the form of another AI window; **Undo** brings them back for a few seconds.

## Separate from TeamSync and GG Counter

Teams and Scores started as the TeamSync and GG Counter sites. Those sites are on another web address, so your browser keeps their data apart: Quizmage can't read, change or delete what they saved, and they don't see Quizmage's data. A list or game you saved there is still there, and Teams and Scores in Quizmage start empty.

Until December 2026 Quizmage was called Quizzard and lived at `simeontsvetanov.github.io/Quizzard/`, which leads to `quizmage.com`. What you saved there stays in your browser under that address. Quizmage at `quizmage.com` can't read it and starts empty. To delete it, use **Clear my data** in the old copy if your browser or phone still has one, or clear the site data of `simeontsvetanov.github.io` in your browser. That also deletes the data of TeamSync and GG Counter on that address.

Clearing this site's data in your browser removes everything Quizmage saved. **Clear my data** in Quizmage deletes your settings, the tools' data and your quizzes.

## The offline copy

So Quizmage works without internet, your browser keeps a copy of the app's own files, not your data, in its Cache Storage. A service worker manages it. On Android, a text you share from another app to the installed Quizmage is kept there for a moment too, and deleted once the AI window shows it; it is not sent to any server. If you select **Keep data on this device** in **Settings**, Quizmage asks the browser to keep this site's storage permanent. Clearing this site's data in your browser removes the offline copy too.

## When data leaves your device

Data leaves your device only in the following cases, and only when you start them:

- **Play online (Beta):** when you select **Play online**, or join such a game on `quizmage.com/join`, the team names, heroes, answers, the question on show without its right answer, and after the reveal the right answer and the points pass through Quizmage's room server, which runs at Cloudflare. The quiz itself and its pictures, audio and video stay on the quizmaster's device. The room and everything in it are deleted 30 minutes after the game ends, and at the latest ten hours after it opened; Cloudflare's storage can keep a technical recovery history for up to 30 days, which Quizmage does not use. The server uses your IP address only to limit how many rooms and connections one address opens. For the daily limit it keeps a code made from the address of the device that opens a room, with a key that changes every day, not the address itself; the code is deleted when the first room of a later day opens. A team's phone keeps the PIN and a secret token until the room ends, so it finds its seat again after a reload.

- **Connect an assistant (Beta):** only after you switch this beta on and connect an assistant yourself ([Connect an assistant](../how-to/connect-an-assistant.md)). The assistant can then read your quizzes in Quizzes: their names, rounds, questions, answers, explanations and host notes, and the names, lengths and picture credits of their files, not the files. **What it reads goes to the company that runs the assistant** (for example Anthropic for Claude or OpenAI for ChatGPT), under that company's terms; Quizmage has no say in what they keep. With **In this browser (WebMCP)** nothing passes through a server of Quizmage. With **Claude, ChatGPT and others (MCP)** the calls and the answers pass through Quizmage's relay, which runs at Cloudflare, and are not stored or logged there, with one exception: a new quiz that the assistant makes while Quizmage is closed waits at the relay until you open Quizzes on this device. The relay keeps:
  - a new quiz made while Quizmage was closed, encrypted with a key that only your browser can open, so that once it is encrypted neither Quizmage nor Cloudflare can open it (for the check before that, the relay reads the quiz in its memory): until the app fetches it, and at most 7 days; at most 5 quizzes wait at a time. **Disconnect** deletes them, and **Disconnect** next to one assistant deletes the ones that assistant left waiting. When the quiz is added, the app fetches the pictures it names from the free picture sources, which then receive your IP address;
  - a code made from a random key of your device (not the key), the public half of the key for such quizzes, the list of the app's tools, the day's counts, and for each assistant you let in the web address it came from, the name it gave itself and when. **Disconnect** or **Stop** for the whole connection deletes all of it at once. If you do neither, the relay deletes it by itself: at most 180 days after this device was last connected to it or, if an assistant you let in still had access then, when that access has run out. **Clear** next to Quizzes in **Settings** > **Your data**, and **Clear my data**, tell the relay to delete it too: Quizmage waits up to 2 seconds for the relay and then clears this device either way, so without internet the relay is not told. Clearing this site's data in your browser never tells the relay, so select **Disconnect** first;
  - the code you type, as a code made from it, for 10 minutes;
  - the sign-in's records (the assistant's permission and access tokens, as codes or encrypted) for at most 180 days after the assistant last renewed its access and at most 365 days after the sign-in, and what an assistant registered about itself (its name, return addresses and, if it sends them, web links and contacts) for 1 day if nobody signed in with it, otherwise for 180 days or while it is used;
  - codes made from IP addresses with a key that changes every day, for the daily limits and the count of wrong codes, deleted within a day after the day ends;
  - a log of event names and counts only.

  Cloudflare's storage can keep a technical recovery history for up to 30 days, which Quizmage does not use; an encrypted quiz can be part of it and stays encrypted there.

  The sign-in page sets one cookie for 10 minutes, which ties the page to your browser. On your device, Quizmage keeps the switch, the random key, whether a connection is on, the key pair for quizzes made while Quizmage is closed and, for each such quiz that was added, the line that tells you about it until you open the quiz, remove it or close the line; **Disconnect** removes the keys.

- **Share and Copy in Teams:** the teams (the names in each team) and a last line with a link to Quizmage go to the app you choose, to WhatsApp or to the clipboard. The number after "Quizmage" in that line only counts shuffles of the same list on this device.
- **Share in Scores:** the leaderboard (player names, scores, the date and time, and a link) goes the same way.
- **Share result at the end of a quiz game:** the quiz's name, every team's place, name and points (and who won a tie) or, played alone, your points, and a link to Quizmage go the same way. In an exported quiz they go to your device's share menu or to the clipboard.
- **Share app:** the name and the link of Quizmage.
- **Report a problem:** **Open on GitHub** opens GitHub with the text you wrote in the page address, so GitHub receives it when the page opens. It becomes a public issue only when you submit it there. Only the app version is ticked at the start; your browser, screen size, display mode, language and the time are added only if you tick them, and none of them contains names, players, scores or answers. Without a GitHub account you can write to the support email address instead.
- **Quiz files and exported quizzes:** **Save quiz file**, **Share** and **Export** in Quizzes make a file with the quiz and its pictures, audio and video. The file goes where you save or send it; Quizmage uploads nothing. An exported quiz plays from that file alone and loads nothing from the internet. Its Quizmage logo is a link to the Quizmage website and opens it only when you select it.
- **Make a quiz with AI:** Quizmage doesn't contact any AI service. You carry the text: **Copy and open** copies the instructions and opens the assistant's own website in another tab, **Share to an app** hands them to the app you choose, and you paste the assistant's answer back. For ChatGPT, the instructions are in the page address, so ChatGPT receives them when the page opens, before you send them. The answer is read and checked on your device. **Paste** reads your clipboard when you select it. In Chrome and Edge, once you have allowed Quizmage to see what you copy, an AI window that waits for an answer also reads the clipboard when you come back, takes only an assistant's answer and never replaces text you typed. Quizmage never asks for that permission by itself. What you give the assistant is covered by that assistant's privacy terms.
- **Pictures for a quiz made with AI:** Quizmage downloads pictures only when an assistant's answer that names them is pasted or shared into an AI window, or an assistant you connected names one for a question. It asks only free sources:
  - **Wikimedia**, run by the Wikimedia Foundation: Wikipedia (English, Bulgarian or German) and Wikidata for the pictures of the articles named, then Wikimedia Commons for the files. Its [privacy policy](https://foundation.wikimedia.org/wiki/Policy:Privacy_policy) applies.
  - **FlagCDN** (by Flagpedia.net) for country flags.
  - **The Art Institute of Chicago** for public-domain artworks. Its [privacy policy](https://www.artic.edu/privacy-policy) applies.

  Each of them receives what any web request carries — your IP address and your browser — and the titles, codes or file names asked for, nothing else. Quizmage sends no cookies with these requests. The pictures are kept in your quiz with their author and licence, which the question's editor shows. Every source is listed in [Pictures for a quiz made with AI](../reference/ai-pictures.md).
- **Quizmage's music:** only when you select **Use Quizmage's music**, Quizmage downloads the songs your quiz needs from its own website on GitHub Pages; no other service is asked. The songs are kept in your quiz with their title, artist and licence.
- **Hosting:** Quizmage is hosted on GitHub Pages, which logs visitor IP addresses for security. The name `quizmage.com` is registered with Cloudflare, which also answers the lookups of that name; the pages themselves come from GitHub.

Once a text is shared, the app you chose and its privacy terms apply. Nothing is ever shared automatically.

## Can your data disappear?

Yes, in some cases. Clearing the site's data in your browser removes it. Safari on iPhone and iPad can also delete the data of a site that you haven't opened for 7 days, unless Quizmage is on your Home Screen. Use **Export my data** to keep a copy. Quizzes are not in that file: save each quiz with **Save quiz file** in **Quizzes**.

## Related

- [Back up and move your data](../how-to/back-up-and-move-your-data.md)
- [Make a quiz](../how-to/make-a-quiz.md)
- [Pictures for a quiz made with AI](../reference/ai-pictures.md)
- [Install the app](../how-to/install-the-app.md)
- [Settings](../reference/settings.md)
- [Quizmage user documentation](../index.md)

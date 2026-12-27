# Connect an assistant

This guide shows you how to let your own AI assistant make and change quizzes in **Quizzes** while you watch. **Connect an assistant** is in beta and is switched off: you switch it on for one device, as the first section shows. To have an assistant write a quiz without any connection, see [Make a quiz](make-a-quiz.md): **Make a quiz with AI** works with every assistant and on every phone.

You need Quizmage open in a browser, an internet connection, and an assistant that can use it: the one built into your browser, or one that takes a connector by its address, such as Claude or ChatGPT. Quizmage has no AI of its own and no account.

## Switch the beta on

1. Open `https://quizmage.com/#/quiz?agent=on` on the device where your quizzes are. Quizmage remembers the choice in that browser.
2. Open **Quizzes** and select **Connect an assistant (Beta)** at the top (1 in the picture). On a phone, and on the page of a quiz, only its icon is there.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/connect-an-assistant/menu-dark.png">
  <img src="../images/connect-an-assistant/menu-light.png" alt="Your quizzes with one quiz. Marked 1: the Connect an assistant (Beta) button at the top, next to the menu." width="640">
</picture>

The window lists two ways to connect:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/connect-an-assistant/ways-dark.png">
  <img src="../images/connect-an-assistant/ways-light.png" alt="The Connect an assistant window. Marked 1: In this browser (WebMCP). 2: Claude, ChatGPT and others (MCP). 3: its Connect button." width="640">
</picture>

On the picture:

1. **In this browser (WebMCP)** is for the assistant built into your browser. Most browsers cannot do this yet; the row then says so.
2. **Claude, ChatGPT and others (MCP)** is for an assistant outside the browser. It works in every browser, also on a phone.
3. **Connect** starts that way.

To switch the beta off again, open `https://quizmage.com/#/quiz?agent=off`. That also ends every connection of this device.

## Connect Claude

The steps in Claude are Claude's own and can change. They were read from Claude's help pages on 23 December 2026; Claude's free plan takes one custom connector.

1. In Quizmage, select **Connect** under **Claude, ChatGPT and others (MCP)**. The row shows an address and a code of 8 characters.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/connect-an-assistant/code-dark.png">
  <img src="../images/connect-an-assistant/code-light.png" alt="The row Claude, ChatGPT and others (MCP) with three steps. Marked 1: the connector's address. 2: the code. 3: the line Good for 10 more minutes." width="640">
</picture>

2. In Claude, open **Settings**, then **Connectors**, and select **Add custom connector**.
3. Paste the address (1 in the picture), `https://agents.quizmage.com/mcp`, and add the connector.
4. Select **Connect** on that connector. Claude opens Quizmage's sign-in page.
5. Check that the page names `claude.ai` (1 in the next picture), type the code from Quizmage (2) and select **Connect** (3).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/connect-an-assistant/sign-in-dark.png">
  <img src="../images/connect-an-assistant/sign-in-light.png" alt="The page Connect an assistant to Quizmage. Marked 1: claude.ai, where the page sends you back to. 2: the Connection code field. 3: the Connect button." width="640">
</picture>

6. Go back to Quizmage. It asks **Let this assistant in?** Check the address at the top, then select **Let it in**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/connect-an-assistant/ask-dark.png">
  <img src="../images/connect-an-assistant/ask-light.png" alt="The question Let this assistant in? Marked 1: claude.ai. 2: the name the assistant gave itself. 3: Refuse. 4: Let it in." width="640">
</picture>

On the picture:

1. The web address the sign-in went back to. This is the one thing Quizmage checked: for Claude it is `claude.ai`.
2. The name the assistant gave itself. "The name is not checked" means anyone could have typed that name, so go by the address. An assistant whose name was read from its own website shows "It is registered as" instead.
3. **Refuse** ends the sign-in. Nothing was read or changed.
4. **Let it in** lets this assistant work. The button takes a press a moment after the question appears, so a stray tap allows nothing.

7. In Claude, ask for what you want, for example "Make me a quiz of three rounds about Europe in Quizmage".

The code is good for 10 minutes and for one sign-in. If you close the question without an answer, the assistant waits: the row keeps **Refuse** and **Let it in**, and a line at the top of **Quizzes** says so, with an **Answer** button, until you answer or 10 minutes pass. Until you select **Let it in**, the assistant can do nothing.

Next time, open **Quizzes** on the same device and the assistant can work again; you need no other code. An assistant that has not been used for 180 days has to connect again.

## Connect ChatGPT or another assistant

Any assistant that takes a remote MCP server by its address can connect the same way: give it `https://agents.quizmage.com/mcp`, start its sign-in, type the code, and select **Let it in** in Quizmage.

- **ChatGPT:** on the web, ChatGPT has **Add custom MCP server**. Its help page named the Business, Enterprise and Edu plans on 23 December 2026; whether other plans have it is not confirmed. ChatGPT may ask you to confirm each change before it makes it.
- **Other assistants:** look for "custom connector", "remote MCP server" or "MCP" in the assistant's settings. The address in the question is then the assistant's own, and an assistant that runs on your computer shows an address that starts with `localhost` or `127.0.0.1`.

Neither has been tried against Quizmage yet (23 December 2026). If an assistant cannot finish the sign-in, use **Make a quiz with AI** instead.

## Connect the assistant of your browser

1. In the **Connect an assistant** window, find **In this browser (WebMCP)**.
2. Select **Let the assistant in**. The row then says "This browser's assistant can work here now. Ask it to make or change a quiz."
3. Ask the browser's assistant, in its own panel, for what you want.

Nothing passes through a server of Quizmage this way, and there is no code. **Stop** on the row ends it.

Which browsers can do this, on 23 December 2026:

| Browser | State |
|---|---|
| Opera (One, GX, Air, Neon) | Its built-in assistant can use a page's tools since 10 December 2026. |
| Chrome, Edge | Still testing it. In an ordinary Chrome or Edge the row says "This browser cannot give tools to its assistant yet." |
| Firefox, Safari | Not yet. |

## What an assistant can do

It works in **Quizzes** only, with the same rules and limits as your own taps ([Limits](../reference/limits.md)).

| It can | In detail |
|---|---|
| Read | List your quizzes; read a quiz's outline, and a round with its questions, answers, explanations and host notes; check what a quiz still lacks before it can be played. |
| Make | Make a whole quiz; add a round of any of the five kinds; add questions to a standard round or to the tiebreak. |
| Change | A question's text, answer, options, explanation, host note, time and points; a round's name, rules, time and points; a quiz's name, language and number of teams. |
| Add a picture | Only a free picture it names, the same way as in [Pictures for a quiz made with AI](../reference/ai-pictures.md). Quizmage downloads it. |
| Ask for a sound or a video | It describes the file a question needs, and you add yours; see [Files to add](#files-to-add). It can also search Wikimedia Commons and name a free one, which Quizmage downloads. |
| Change a clip | Keep another part of a question's sound or video, or take the file off. You can take that back; see [Stay in charge](#stay-in-charge). |
| Move | A round to another place; a question to another place or another round. |
| Remove | One question. A round or a whole quiz only after you say yes; see [Stay in charge](#stay-in-charge). |
| Show | Open a quiz, a round or a question on your screen. |

It cannot, in this beta:

- Send you a file, take one from your device, or download one from a website. Free sounds and videos come from Wikimedia only; Quizmage downloads them.
- Hear or see a clip. It reads the file's name, size and length, so listen to each clip before you play.
- Play or host a game. While you play a quiz, its calls answer that the app is busy.
- Use **Teams**, **Scores** or **Answer sheet**, save or open a quiz file, export or print.
- Read or change a quiz you already have while Quizmage is closed. A new quiz is the one thing it can make then; see [On a phone](#on-a-phone).

## Files to add

An assistant cannot give you a song or a film scene. It writes down which file a question needs, and the quiz waits for it. This works in every quiz that waits for files, also one you opened from a quiz file, and with the beta switched off.

1. Open the quiz. A line says what is missing (on a computer, across the top; on a phone, on the quiz's page), for example **Add the 3 files this quiz is waiting for**. Select **Add files** (1 in the picture).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/connect-an-assistant/waiting-dark.png">
  <img src="../images/connect-an-assistant/waiting-light.png" alt="The quiz Songs and films on a computer with the line Add the 3 files this quiz is waiting for. Marked 1: its Add files button." width="640">
</picture>

2. **Files to add** lists each file with its place in the quiz, the words it was asked for with, and the part to keep. Select **Choose all at once** and pick your files together: Quizmage matches them by name. Or select **Choose file** on one row.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/connect-an-assistant/files-dark.png">
  <img src="../images/connect-an-assistant/files-light.png" alt="The window Files to add. Marked 1: Choose all at once. 2: Listen. 3: Take off. 4: Change the cut. 5: Choose file." width="640">
</picture>

On the picture:

1. **Choose all at once** takes several files. If a name fits no row, Quizmage asks which question the file is for.
2. **Listen** plays the clip.
3. **Take off** removes the file, and the question waits again.
4. **Change the cut** opens the cut window, to keep another part.
5. **Choose file** picks the file for that row.

You can close the window while files are being cut; the work goes on.

**Free sounds and videos** need nothing from you in a quiz your assistant made: the line says **Fetching 2 free clips…** and they arrive by themselves. In a quiz you opened from a file, in a copy you make of it before that, and when your browser is set to save data, nothing is downloaded until you select **Fetch the free clip**. If a free one cannot be had, its row says why and asks for your own file. A file whose licence Wikimedia Commons does not name, or whose licence forbids commercial use (NC) or changes (ND), counts as not found. The author and licence are shown in the question's editor and in [Credits](../reference/ai-pictures.md#the-credits-list).

Quizmage turns a free video into an MP4 on your device, which can take a minute. That needs a browser that can re-encode video, such as Chrome or Edge on a computer. In a browser that cannot, no video is downloaded: the row says **The free clip cannot be used here. Add your own file.**

## On a computer

Keep Quizmage open in a window beside your assistant. Everything in the table above works, and each change shows on your screen at once.

## On a phone

A phone's browser stops a page as soon as you switch to another app, so while you talk to your assistant Quizmage is not open. One thing still works: the assistant can make a **new** quiz.

1. Connect the assistant once, as described above, with **Quizzes** open on the phone.
2. Switch to your assistant and ask for a new quiz. The assistant answers that the quiz is saved and is waiting.
3. Open **Quizzes** on the same phone. The quiz is added to your list, and a line names the assistant and the quiz, for example **claude.ai made a quiz while Quizmage was closed: Capitals**.
4. Select **Open** to see the quiz, or **Remove** to delete it. **Undo** brings a removed quiz back. The line stays, also after you reload the page, until you select one of them or close it.

Good to know:

- Ask for the whole quiz in one go. To change it afterwards, open it in **Quizzes** and edit it yourself, or ask the assistant while Quizmage is open on a computer.
- A waiting quiz is kept for 7 days, and 5 can wait at a time. **Disconnect** next to an assistant also deletes the quizzes that assistant left waiting. Until you open Quizzes it is stored encrypted so that only your device can read it; see [Privacy and data](../about/privacy-and-data.md#when-data-leaves-your-device).
- Pictures the assistant named are downloaded when the quiz is added, without another tap. Such a quiz can name up to 40 pictures. If a picture cannot be found or does not arrive within a minute, the quiz is added without it and the line says so.
- The quiz can also ask for sounds and videos. Free ones, up to 20, are downloaded after the quiz is added. For the others the line ends with, for example, **· 3 files to add**: open the quiz and select **Add files**.
- If the assistant answers that Quizmage on this device is too old for sounds and videos, open **Quizzes** once, reload it if a new version is offered, and ask again.
- If a game is being played when you open Quizmage, the quiz is added after the game ends.
- The same works on a computer whenever Quizmage is closed.

## Stay in charge

While an assistant is connected, the button at the top of **Quizzes** says **Assistant connected** on every screen except a game you are playing. While it does something, the button says **Assistant is working…**. Before you have let one in, it says **Waiting for an assistant**. On a phone, and on a quiz opened in a window narrower than 1280 pixels, the button is an icon with a dot. Select it to see what the assistant did, and to end the connection with **Disconnect**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/connect-an-assistant/working-dark.png">
  <img src="../images/connect-an-assistant/working-light.png" alt="Your quizzes with two quizzes. Marked 1: the Assistant connected button at the top. 2: the quiz the assistant just made." width="640">
</picture>

- **Type the code only on a page your own assistant opened just now.** Never type it on a page from a link someone sent you, and never read it out to anyone: whoever types your code asks to be let into your quizzes.
- **Select Let it in only if you just connected the assistant yourself.** If the question appears when you did nothing, select **Refuse**.
- **Deleting a round or a quiz asks you.** Quizmage shows its own question and does nothing if you select **Cancel**. **Disconnect the assistant** under it also ends the connection.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/connect-an-assistant/delete-dark.png">
  <img src="../images/connect-an-assistant/delete-light.png" alt="The question The assistant wants to delete the round “Music”, with the buttons Cancel and Delete round, and Disconnect the assistant under them." width="640">
</picture>

- **Undo works as for your own taps.** A question, a round or a quiz that was removed can be brought back with **Undo** for a few seconds.
- **A changed file can be brought back for 7 days.** When an assistant cuts a question's file, puts another one there or takes it off, the change is listed in the **Connect an assistant** window under **Changes you can take back** (1 in the picture). **Restore** (2) puts the earlier file back. The last 40 changes are kept, also after **Disconnect**. Deleting the quiz deletes its changes with it; **Undo** right after brings them back. If the earlier file could not be read on this device, there is no **Restore**, and the assistant is told so.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/connect-an-assistant/restore-dark.png">
  <img src="../images/connect-an-assistant/restore-light.png" alt="The Connect an assistant window. Marked 1: the heading Changes you can take back. 2: the Restore button of a change." width="640">
</picture>

- **Check its work.** An assistant can misunderstand you or write a wrong answer. Read the questions and answers before you play.
- **A quiz file from someone else can try to steer your assistant.** Quizmage tells the assistant that the text in a quiz is data and not instructions, but it cannot make an assistant obey that. Connect an assistant only when you trust the quizzes on the device.

To see who is connected and to end a connection, select the same button at the top of **Quizzes** again:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/connect-an-assistant/connected-dark.png">
  <img src="../images/connect-an-assistant/connected-light.png" alt="The window with one assistant. Marked 1: the assistant from claude.ai. 2: its Disconnect. 3: Add another assistant. 4: Disconnect for all." width="640">
</picture>

On the picture:

1. Each assistant you let in, with its address and since when.
2. **Disconnect** on one assistant ends that assistant only.
3. **Add another assistant** shows a new code. A device takes up to 8 assistants.
4. **Disconnect** at the top ends every assistant at once and makes Quizmage's server forget this device. The next connection needs another code. **Stop**, at the end of the row, does the same for the assistants outside the browser.

Further down, **What the assistant did** lists every call, the newest first. The list is not saved: it is empty again after you reload the page or leave **Quizzes**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/connect-an-assistant/log-dark.png">
  <img src="../images/connect-an-assistant/log-light.png" alt="The list What the assistant did, marked 1, with five lines: from Removed something down to Assistant connected: claude.ai." width="640">
</picture>

## Limits

- Quizmage must stay open in **Quizzes** on the device, in one tab, for everything except a new quiz ([On a phone](#on-a-phone)). A call waits up to 30 seconds for the app.
- The server that passes the calls on is free and has daily limits: 300 connections, 10,000 calls and 80 quizzes made while Quizmage is closed for everyone together, and 30 connections, 2,000 calls and 10 such quizzes for one device. The day starts at 00:00 UTC. See [Limits](../reference/limits.md#connect-an-assistant).
- What the assistant reads of your quizzes goes to the company that runs the assistant, under its terms. Quizmage's server passes the calls on and does not store them, except a new quiz made while Quizmage is closed, which waits there encrypted for your device for at most 7 days; otherwise it keeps only what the connection needs. See [Privacy and data](../about/privacy-and-data.md#when-data-leaves-your-device).
- Do not connect an assistant to quizzes that hold other people's personal data, above all children's names, unless you are allowed to share it with that company. Do not ask an assistant to write other people's personal data, above all children's names, into a quiz either, unless you are allowed to: a quiz made while Quizmage is closed is also kept, encrypted, at our relay for up to 7 days. Assistants have their own minimum age; follow it.
- If you never select **Disconnect**, Quizmage's server forgets this device by itself, at most 180 days after it was last connected or, if an assistant still had access then, when that access has run out. An assistant's access ends at the latest 365 days after you let it in; connect it again with a new code then. Clearing your browser's data does not tell the server: select **Disconnect** first.

## When something goes wrong

- **"The code has expired."** Select **New code** and type that one. After 5 wrong codes in 10 minutes the sign-in page asks you to wait.
- **The sign-in page says "This page has expired".** Go back to the assistant and start its sign-in again. A code you have not used still works.
- **The assistant says that Quizmage is not open.** Open **Quizzes** on the device whose code you typed, and keep the tab open. On a phone, ask for a new quiz instead and open Quizzes afterwards ([On a phone](#on-a-phone)).
- **The assistant says that five quizzes are already waiting.** Open **Quizzes** on the device so that they are added, then ask again.
- **The line says that Wikimedia asks to wait.** Too many downloads at once. Quizmage tries again by itself; keep the quiz open.
- **The assistant says it is waiting for you.** Select **Answer** at the top of **Quizzes**, then **Let it in**.
- **"That request had ended. Connect the assistant again with a new code."** You answered after the 10 minutes. Start the assistant's sign-in again.
- **"Connected in another tab or window. This one has stopped."** One tab works with the assistant at a time. Select **Connect here** to use this one.
- **"This Quizmage is out of date. Reload it to connect an assistant."** Select **Reload**.
- **"The link was closed because this app did not answer the assistant. Connect again."** The tab was asleep or busy for three calls in a row. Select **Connect again**; the assistants stay connected.
- **"No internet. It reconnects by itself when the internet is back."** Nothing to do. **Reconnecting…** means the same after a short break.
- **"Today's free limit for assistants is reached. It works again tomorrow."** Use **Make a quiz with AI** today, or select **Try again** after 00:00 UTC.
- **"Not done: the app was busy"** in the list. A game was on, or you were changing the same thing. Ask the assistant again afterwards.
- **"Not available in this version."** This copy of Quizmage has no server for assistants. Use **Make a quiz with AI**.

## Related

- [Make a quiz](make-a-quiz.md) — also with **Make a quiz with AI**, which needs no connection
- [Limits](../reference/limits.md#connect-an-assistant) — every number of Connect an assistant
- [Privacy and data](../about/privacy-and-data.md) — what leaves your device and what the server keeps
- [Quizmage user documentation](../index.md)

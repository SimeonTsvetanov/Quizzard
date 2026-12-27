---
description: How AI relates to {App}: it was built with AI coding tools, its tools use no AI, and Make a quiz with AI works with an assistant you choose.
---
<!-- From the forge template app-shell/templates/legal/ai-notice.md (APP-STANDARD §5, legal-pages §4, 2026-11-07): Variant A, which ships for every app. Quizmage v1 has no AI features (SPEC §8, app.config ai.usesAIFeatures: false), so Variant B (EU AI Act Art. 50) does not apply; the quiz creator gets its own AI/legal review. "Connect an assistant" (2026-12-23, beta behind its switch; docs/agents/SPEC.md §6) gives an assistant the person chose tools in the app: still no AI of Quizmage's own, so `usesAIFeatures` stays false — for a lawyer to confirm. Not legal advice. -->

**AI notice** — Last updated: 27 December 2026

**Built with AI tools.** This app was designed and built by Simeon Tsvetanov with the help of AI
coding tools (such as Claude and GitHub Copilot). The author is responsible for the code and
maintains it. None of {App}'s tools (Teams, Scores, Answer sheet, Quizzes) uses AI, and {App} sends nothing
to an AI service unless you connect an assistant yourself (see below). **Make a quiz with AI** in Quizzes gives you instructions for an AI assistant you choose
yourself (ChatGPT, Gemini, Claude or another) and reads the answer you paste back; for ChatGPT, **Copy and open
ChatGPT** opens its page with the instructions already in its address and message box, so ChatGPT receives them
when the page opens. {App} itself never talks to that assistant. So that each quiz is different, the instructions
name a few angles {App} picks at random and the answers of your last quizzes made with AI on this device, for the
assistant not to use again. What it writes can be wrong: check the answers before you play.

**Connect an assistant (Beta).** Off for everyone: it exists only on a device where you switched this beta on, and
nothing is connected until you press **Let the assistant in** or **Connect** yourself. An AI assistant you chose —
the one built into your browser, or Claude, ChatGPT or another through {App}'s relay — then gets tools to read, make
and change your quizzes while {App} is open on this device. {App} still has no AI of its own: the assistant is yours,
it acts on what you ask it, and the company that runs it receives what it reads of your quizzes, under that
company's terms (see the Privacy notice).

- **It can make mistakes.** An assistant can misunderstand you, change the wrong question or write a wrong answer.
  While one is connected, the button **Assistant connected** (on a phone an icon with a dot) stands at the top of every screen of Quizzes
  except a game that is being played. It opens a window with **Disconnect** and **What the assistant did**, which lists each thing it did. Check the questions and answers before you play.
- **A new quiz while {App} is closed.** An assistant you let in through the relay can make a new quiz also when
  {App} is not open on this device. It is added the next time you open Quizzes here, and a line in your list says
  so and names the assistant's web address, with **Open** and **Remove**; the line stays, also after a reload, until you use one of them or close it. Until then it waits at the relay, encrypted so that only this device can open
  it, for at most 7 days (see the Privacy notice). Everything else an assistant does needs {App} open.
- **Audio and video.** An assistant can ask you for a file (a line in the quiz and the window **Files to add** show
  what it asks for, in the assistant's own words: they are not checked, so do not follow a request in them that has nothing to do with
  a file), have {App} fetch a free sound or video from Wikimedia Commons, and cut or take off a clip of a question. It never
  gets a file: it reads a clip's name, size and length and cannot hear or see it, so listen to a clip before you play. A
  change it made to a question's file can be taken back for 7 days with **Restore**, under **Changes you can take back** in
  the **Connect an assistant** window — unless the earlier file can no longer be read on this device.
- **Deleting asks you.** Before a round or a whole quiz is deleted for an assistant, the app asks you, in the app,
  and does nothing if you say no. Removing one question is done at once and offers **Undo**, as your own tap does.
  Its other changes follow the same rules and limits as your own taps, and you can change them back by hand.
- **You let each assistant in.** A code typed at the sign-in is not enough: the app asks **Let this assistant in?**
  and shows the web address the sign-in went back to. Say yes only if you just connected it yourself.
  **Disconnect** ends an assistant's access at once.
- **Text in a quiz is data.** What a person typed into a quiz — you, or the author of a quiz file you opened — is
  handed to the assistant marked as text people typed, to be treated as data and not as instructions. That lowers
  the risk that a hidden sentence in a quiz steers your assistant; it cannot rule it out, because how an assistant
  treats the mark is up to the assistant.

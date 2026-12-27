# Pictures for a quiz made with AI

This page lists every way an AI assistant can name a picture in **Make a quiz with AI**, **Add a round with AI** and **Write questions with AI**, where Quizmage downloads each picture from, its licence, and what happens when a picture can't be found. To make the quiz, see [Make a quiz](../how-to/make-a-quiz.md#let-your-ai-assistant-write-the-quiz).

## How it works

- The assistant doesn't open any web page and doesn't send a picture. It writes what a picture shows, and Quizmage downloads the picture itself, from free sources only: Wikimedia Commons (found through Wikipedia and Wikidata), FlagCDN and the Art Institute of Chicago.
- The assistant is asked for pictures when **Pictures from free sources** is ticked in the form. It is ticked to start with.
- A picture goes with the question (`picture`) or with the answer (`answerPicture`). A question has at most one of each. A question with a `picture` becomes a picture question; it still needs its text.
- Pictures are taken in standard rounds and in a Safe. In any other round, and in the tiebreak questions, they are left out. **Write tiebreak questions with AI** asks for none. When **Make a quiz with AI** makes the quiz, the message afterwards counts them among the details adjusted to fit Quizmage's limits.
- The same picture named by two questions is downloaded once, and both questions show it.
- Quizmage checks every picture before it makes the quiz, and adds nothing until each one is found.
- The slide shows the picture alone. Its author and licence are kept with the quiz and shown in the question's editor, under the file name, and in the quiz's [**Credits**](#the-credits-list).
- Downloading needs an internet connection. Quizmage asks the sources only when an answer is pasted or shared into an AI window, or you select the button that takes it, such as **Make the quiz**.

## Ways to name a picture

The assistant names each picture in one of five ways.

| Way | Example | What Quizmage downloads |
|---|---|---|
| A Wikipedia article | `"Eiffel Tower"` | The article's picture, from Wikimedia Commons |
| Another picture of an article | `{ "of": "Barcelona", "show": "flag" }` | The article's flag, logo, coat of arms or location map |
| A country's flag | `{ "flag": "jp" }` | The flag from FlagCDN |
| An artwork | `{ "artwork": "A Sunday on La Grande Jatte", "artist": "Georges Seurat" }` | A public-domain work of the Art Institute of Chicago |
| A Wikimedia Commons file | `"File:Name.jpg"` | That exact file |

### A Wikipedia article

The exact title of an English Wikipedia article, as the article writes it:

```json
{ "q": "Which city is this?", "a": "Paris", "picture": "Eiffel Tower" }
```

- Quizmage takes the picture of the article's Wikidata item ("image"). An article without one gives its main picture, only when that picture's licence is free.
- A title that redirects to another article, such as a different spelling, gives that article's picture.
- The address of an English, Bulgarian or German Wikipedia article works too, for example `"https://bg.wikipedia.org/wiki/Рила"`: Quizmage then asks that Wikipedia.
- A painting with its own article can be named by its title, for example `"The Starry Night"`.

### Another picture of an article

An article's title in `of`, and which of its pictures in `show`:

```json
{ "q": "Whose flag is this?", "a": "Barcelona", "picture": { "of": "Barcelona", "show": "flag" } }
```

| `show` | What it gives |
|---|---|
| `flag` | The flag of a city, a region or a country. For a country, the flag comes from FlagCDN. |
| `logo` | The logo, only where it is free, such as a simple or public one (for example NASA's) |
| `coat of arms` | The coat of arms |
| `map` | The location map |

- Without `show`, Quizmage takes the article's picture, as in [A Wikipedia article](#a-wikipedia-article).
- `"wiki": "bg"` looks the title up in Bulgarian Wikipedia, `"wiki": "de"` in German Wikipedia. English Wikipedia is used otherwise.
- Quizmage reads these pictures from the article's Wikidata item. It takes the value marked as preferred first, and skips a value marked as deprecated or one that has an end date, such as a former flag.

### A country's flag

The country's ISO 3166 code, in `flag`:

```json
{ "q": "Whose flag is this?", "a": "Japan", "picture": { "flag": "jp" } }
```

- Two letters for a country: `"bg"`, `"jp"`, `"de"`.
- A US state or a part of the United Kingdom: `"us-ca"`, `"gb-sct"`, `"gb-eng"`.
- The European Union and the United Nations: `"eu"`, `"un"`.
- Quizmage checks the code against FlagCDN's own list of flags, and downloads a PNG 1,280 pixels wide.
- The assistant is told to use this way for every country flag.

### An artwork

A work of the Art Institute of Chicago, by its title and its artist:

```json
{ "q": "Who painted this?", "a": "Georges Seurat", "picture": { "artwork": "A Sunday on La Grande Jatte", "artist": "Georges Seurat" } }
```

- Quizmage searches the museum's public-domain works only. The title must match, and so must the artist's last name when `artist` is given.
- A painting that isn't in the Art Institute of Chicago can be named by its Wikipedia article instead, for example `"The Starry Night"`.
- The picture is a JPEG 843 pixels wide, the size the museum asks apps to use.

### A Wikimedia Commons file

The exact name of a file on [Wikimedia Commons](https://commons.wikimedia.org/):

```json
{ "q": "Which bridge is this?", "a": "Tower Bridge", "picture": "File:Name.jpg" }
```

- The assistant is told to use this way only when it opened the file's page, and never to invent or guess a file name.
- The address of the file's page on Commons or on a Wikipedia, or the file's own address on `upload.wikimedia.org`, works too.
- Quizmage downloads a copy about 1,600 pixels on its long side.

## Licences and credits

Every picture keeps a credit line with its author and licence. The question's editor shows it under the file name, and the [**Credits** list](#the-credits-list) shows it in full; the slide doesn't.

| Source | Licence | Credit line |
|---|---|---|
| Wikimedia Commons (a Wikipedia article, another picture of an article, a Commons file) | The licence Commons gives for that file, for example CC BY-SA 4.0 or public domain | Author · Licence · Wikimedia Commons |
| FlagCDN (a country's flag) | Public domain | Flag · public domain · FlagCDN (flagpedia.net) |
| The Art Institute of Chicago (an artwork) | Public domain (CC0) | Artist · Title · Art Institute of Chicago · CC0 |

A credit line longer than 140 characters is shortened in the author's name (for an artwork, in its title), which then ends with "…". The licence and the source are always kept whole. An author who told Wikimedia Commons how they want to be named is named that way.

### The Credits list

**Credits** lists the files of a quiz that came from a free source: these pictures, the free sounds and videos from Wikimedia Commons and the songs of **Use Quizmage's music**. A quiz without such files has no **Credits**. You find it in three places:

- On the quiz, under **Quiz file, printing and music**; on a computer, under the three dots at the top.
- In the game's menu.
- In the menu of an exported quiz. The list is inside the file, so it opens without internet; only its links need a connection.

For a file from Wikimedia Commons the list shows:

- Its title and its author. A long author's name is shown in full, up to 500 characters.
- Its licence. The name is a link to the licence's text when Wikimedia Commons gives its address and the address belongs to a site that publishes licences, such as creativecommons.org. Otherwise it is plain text.
- A link to the file's page on Wikimedia Commons.
- For a cut sound or video, the part that was kept, for example "cut to 0:00–0:20".

For any other source the list shows the credit line above. The links open in a new tab, so the game stays where it is. A quiz made before the list existed has it too, with what was kept then.

## What isn't available

- **Album covers, film posters and most modern brand logos.** They are protected by copyright and are not on any free source. Wikipedia shows many of them in its articles, but not under a free licence, so Quizmage doesn't take them. The assistant is told to picture the singer, an actor or a place instead. For a cover or a poster, add your own picture in the question's editor: under **Kind of question**, select **Picture**, then **Choose a picture**.
- **Pictures without a free licence.** A file whose licence Wikimedia Commons does not name, or whose licence forbids commercial use (NC) or changes (ND), counts as not found.
- **Private people and children.** The assistant is told not to picture them.
- **Pictures in a Golden pyramid, Make the quizmaster laugh or a Free game.** These rounds take no picture from the assistant. You can still add a file to a Free game by hand.

## When a picture can't be found

Quizmage lists what must be fixed, in the language of the app, with the round and the question of each picture. Select **Copy for the assistant** and paste the list into the chat; the assistant answers with a corrected quiz. The quiz is made only when every picture is found.

| What happened | What the assistant is told |
|---|---|
| The text names no picture Quizmage can download, such as an address of another website | Name the picture in one of the five ways. |
| There is no such file on Wikimedia Commons | Give the title of a Wikipedia article whose picture shows it, and never guess a file name. |
| The file is not a picture Quizmage can show | Choose a photo or a drawing in JPEG, PNG, WebP or GIF. |
| The article doesn't exist, or has no free picture of the kind asked | Give the title of another article that has one. Album covers, film posters and most modern logos are not free. |
| FlagCDN has no flag for the code | Use the country's two-letter ISO 3166 code, or `{ "of": "…", "show": "flag" }` for another flag. |
| The Art Institute of Chicago has no public-domain artwork of that title and artist | Name the work by its Wikipedia article, or choose another one. |

While the pictures are downloaded, the window counts them, for example "Downloading pictures… 3 of 9". If they can't be downloaded, nothing is added and the window says why:

- Without a connection: "The pictures could not be downloaded: no connection. Connect to the internet and press the button again."
- When a source asks Quizmage to wait: "A picture source is busy. Wait a minute and press the button again."
- When the device has no room for them: "This browser did not save the change. Free some space or leave private browsing, then try again."

The pictures of a quiz count towards its 250 MB, like any picture.

## How many pictures

With **Pictures from free sources** ticked, the instructions tell the assistant the exact number of pictures it must give, and to count them before it answers. A picture with the question or with the answer counts.

| What is asked for | Pictures required | Example |
|---|---|---|
| Two or more standard rounds (**Make a quiz with AI**) | One standard round all of picture questions, and about one in four of the questions of the other standard rounds (at least 1) | 3 rounds of 6 questions: 6 + 3 = 9 |
| One standard round (also a standard round from **Add a round with AI**) | About one in three of its questions (at least 1) | 6 questions: 2 |
| Special rounds only (also a Safe from **Add a round with AI**) | None; the assistant may give pictures to questions of a Safe | — |
| **Write questions with AI** | About one in four of the questions asked for (at least 1) | 5 questions: 2 |

When the answer has fewer than half of the required pictures, Quizmage lists that as a problem with both numbers, for example 4 pictures where 9 are required. A picture shown by several questions counts once. Send the list to the assistant, or select **Make it as it is** to take the answer with the pictures it has.

This count applies only when the instructions were given from that AI window with the tick on. An answer pasted without them is not counted.

## Related

- [Make a quiz](../how-to/make-a-quiz.md)
- [Limits](limits.md)
- [Privacy and data](../about/privacy-and-data.md)
- [Quizmage user documentation](../index.md)

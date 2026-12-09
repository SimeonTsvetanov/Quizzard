// Pictures of a draft (guide.ts, "Pictures"): an assistant names what a picture shows, and Quizmage fetches it
// itself (the creator's ai/pictures.ts) from free sources only — no assistant needs to open a web page (Moni
// 2026-11-29: Gemini left every picture out rather than browse). The ways to name one:
// - a Wikipedia article's title ("Eiffel Tower"): its picture through Wikidata (P18), else the article's free
//   main picture; `{ "of": "Japan", "show": "flag" | "logo" | "coat of arms" | "map" }` for another of its pictures;
// - `{ "flag": "jp" }`: a country's flag from FlagCDN (public domain), by its ISO 3166 code;
// - `{ "artwork": "A Sunday on La Grande Jatte", "artist": "Georges Seurat" }`: a public-domain work of the Art Institute of Chicago;
// - `"File:Name.jpg"`: an exact file of Wikimedia Commons.
// Here: how each is read, and the list of pictures a converted draft still waits for.

/** Which of an article's pictures: its photo, flag, logo, coat of arms or location map (Wikidata P18, P41, P154, P94, P242). */
export type PictureShow = "photo" | "flag" | "logo" | "arms" | "map";

/** What a draft's picture names. */
export type PictureRef =
  | { readonly from: "file"; readonly title: string }
  | { readonly from: "article"; readonly wiki: string; readonly title: string; readonly show: PictureShow }
  | { readonly from: "flag"; readonly code: string }
  | { readonly from: "artwork"; readonly title: string; readonly artist: string };

/** A picture a converted draft points at and the creator must still fetch. */
export interface PendingPicture {
  /** The media id the question already points at. */
  readonly id: string;
  /** What it is: a file, an article's picture, a flag or an artwork. */
  readonly ref: PictureRef;
  /** Where in the draft it was named, for the issue when it cannot be fetched. */
  readonly path: string;
  /** `round` and `question` of the place (from 1), for the issue's words. */
  readonly place: Readonly<Record<string, number>>;
}

/** A Commons page that names a file: `/wiki/File:…`, `/wiki/Special:FilePath/…`, `/wiki/Special:Redirect/file/…` — also a Wikipedia's own file page, which shows the Commons file of that name. */
const FILE_PAGE = /^https?:\/\/(?:commons|[a-z-]+)\.(?:m\.)?(?:wikimedia|wikipedia)\.org\/wiki\/(?:(?:File|Image|Файл):|Special:FilePath\/|Special:Redirect\/file\/)([^?#]+)/i;
/** `/w/index.php?title=File:…`. */
const INDEX_PAGE = /^https?:\/\/(?:commons|[a-z-]+)\.(?:m\.)?(?:wikimedia|wikipedia)\.org\/w\/index\.php\?(?:.*&)?title=(?:File|Image):([^&#]+)/i;
/** A file's own address on Commons' file hosts, full size or a thumbnail. */
const COMMONS_FILE = /^https?:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)/i;
/** A host name at the start of an address written without its scheme ("commons.wikimedia.org/…"). */
const BARE_HOST = /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+\//i;

/**
 * A title as Commons writes it: `File:` first, spaces for underscores, the first letter in capitals. A file
 * name never has "/", "\\" or ":" in it (MediaWiki refuses them), and always ends in a file ending.
 */
function asTitle(name: string): string | undefined {
  const plain = name.replace(/_/g, " ").replace(/\s+/g, " ").trim();
  const bare = plain.replace(/^(?:file|image|файл):\s*/i, "");
  if (bare === "" || /[#<>[\]|{}/\\:]/.test(bare) || !/\.[a-z0-9]{2,5}$/i.test(bare)) return undefined;
  return `File:${bare.charAt(0).toUpperCase()}${bare.slice(1)}`;
}

/** Decodes `%…` in an address part; the part itself when it is not valid. */
function decoded(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/**
 * The Commons title a draft's picture names, from its file name ("File:Eiffel Tower.jpg", "Eiffel_Tower.jpg"),
 * a page that shows the file (Commons or a Wikipedia), or its file's address on upload.wikimedia.org;
 * `undefined` for anything else — another website, a made-up address, a name without a file ending.
 * Whether the file exists is for Commons to say (the creator asks it before it takes the quiz).
 * @param value - what the draft holds
 */
export function commonsTitle(value: string): string | undefined {
  const written = value.trim();
  const text = BARE_HOST.test(written) ? `https://${written}` : written;
  for (const pattern of [FILE_PAGE, INDEX_PAGE, COMMONS_FILE]) {
    const part = pattern.exec(text)?.[1];
    if (part !== undefined) return asTitle(decoded(part.replace(/\+/g, " ")));
  }
  return /^[a-z]+:\/\//i.test(text) ? undefined : asTitle(text);
}

/**
 * The Wikipedias whose articles' main pictures can be fetched. Its own list, not the quiz's languages: a new one also
 * needs its host in the app's connect-src and in Privacy (scripts/languages.test.ts checks the first).
 */
export const PICTURE_WIKIS = ["en", "bg", "de"] as const;

/** An article page of one of those Wikipedias: `https://en.wikipedia.org/wiki/Eiffel_Tower`. */
const ARTICLE_PAGE = new RegExp(`^https?:\\/\\/(${PICTURE_WIKIS.join("|")})\\.(?:m\\.)?wikipedia\\.org\\/wiki\\/([^?#]+)`, "i");

/** Tells whether a code names one of {@link PICTURE_WIKIS}. */
function isPictureWiki(code: string | undefined): code is (typeof PICTURE_WIKIS)[number] {
  return (PICTURE_WIKIS as readonly (string | undefined)[]).includes(code);
}

/** Longest article title MediaWiki allows, in characters. */
const TITLE_MAX = 255;

/**
 * The Wikipedia article a draft's picture names, when it names no Commons file: a title as the article has it
 * ("Eiffel Tower", "Flag of Japan", "Adele") — English Wikipedia unless an article's address says otherwise;
 * `undefined` for an address elsewhere or text that cannot be a title. Whether the article exists and has a free
 * main picture is for Wikipedia to say.
 * @param value - what the draft holds
 */
export function articleTitle(value: string): { readonly wiki: string; readonly title: string } | undefined {
  const written = value.trim();
  const page = ARTICLE_PAGE.exec(written);
  const raw = page ? decoded(page[2] ?? "") : written;
  if (!page && /^[a-z]+:\/\/|^www\.|\.(?:org|com|net)\//i.test(written)) return undefined;
  const title = raw.replace(/_/g, " ").replace(/\s+/g, " ").trim();
  if (title === "" || title.length > TITLE_MAX || /[#<>[\]|{}\n]/.test(title) || /^(?:file|image|файл|special):/i.test(title)) return undefined;
  return { wiki: (page?.[1] ?? "en").toLowerCase(), title: `${title.charAt(0).toUpperCase()}${title.slice(1)}` };
}

/** The words a draft may use for `show`, and what each means. */
const SHOWS: Readonly<Record<string, PictureShow>> = {
  photo: "photo", picture: "photo", image: "photo", portrait: "photo", artwork: "photo", painting: "photo",
  flag: "flag", logo: "logo", "coat of arms": "arms", "coat-of-arms": "arms", arms: "arms", emblem: "arms", "map": "map", "location map": "map",
};

/** A short text of a draft, trimmed; `undefined` when it is none. */
function text(value: unknown, max = 255): string | undefined {
  if (typeof value !== "string") return undefined;
  const plain = value.replace(/\s+/g, " ").trim();
  return plain === "" || plain.length > max ? undefined : plain;
}

/** A flag's code as FlagCDN writes it: two letters, or a region after a dash ("us-ca", "gb-sct"); "eu" and "un" too. */
const FLAG_CODE = /^[a-z]{2}(?:-[a-z0-9]{1,3})?$/;

/**
 * What a draft's picture names: a Commons file, a Wikipedia article's picture, a flag or an artwork (see the top of
 * this file); `undefined` for anything else. Whether it exists is for its source to say.
 * @param value - what the draft holds under `picture` or `answerPicture`
 */
export function pictureFrom(value: unknown): PictureRef | undefined {
  if (typeof value === "string") {
    const file = commonsTitle(value);
    if (file !== undefined) return { from: "file", title: file };
    const article = articleTitle(value);
    return article ? { from: "article", ...article, show: "photo" } : undefined;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const raw = value as Readonly<Record<string, unknown>>;
  const flag = text(raw["flag"], 10)?.toLowerCase();
  if (flag !== undefined) return FLAG_CODE.test(flag) ? { from: "flag", code: flag } : undefined;
  const artwork = text(raw["artwork"]);
  if (artwork !== undefined) return { from: "artwork", title: artwork, artist: text(raw["artist"]) ?? "" };
  const file = text(raw["file"]);
  if (file !== undefined) {
    const title = commonsTitle(file);
    return title === undefined ? undefined : { from: "file", title };
  }
  const of = text(raw["of"] ?? raw["article"] ?? raw["title"]);
  const article = of === undefined ? undefined : articleTitle(of);
  if (!article) return undefined;
  const wiki = text(raw["wiki"], 5)?.toLowerCase();
  const show = SHOWS[(text(raw["show"], 30) ?? "photo").toLowerCase()] ?? "photo";
  return { ...article, from: "article", ...(isPictureWiki(wiki) ? { wiki } : {}), show };
}

/**
 * One key per picture, whatever the order of its fields in the draft: the same picture named twice is one file.
 * @param ref - what a picture names
 */
export function pictureKey(ref: PictureRef): string {
  if (ref.from === "article") return `article|${ref.wiki}|${ref.title}|${ref.show}`;
  if (ref.from === "flag") return `flag|${ref.code}`;
  if (ref.from === "artwork") return `artwork|${ref.title}|${ref.artist}`;
  return `file|${ref.title}`;
}

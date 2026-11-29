// Pictures of a draft (guide.ts, "Pictures"): an assistant names a Wikipedia article whose main picture shows
// the subject ("Eiffel Tower"), or an exact file of Wikimedia Commons. Either way the picture is a Commons
// file — free to use, with its author and licence — and Quizzard fetches it itself (the creator's
// ai/pictures.ts): an article's main picture is taken only when its licence is free. No assistant needs to
// open a web page for it (Moni 2026-11-29: Gemini left every picture out rather than browse). Here: what
// counts as a file name or an article title, and the list of pictures a converted draft still waits for.

/** A picture a converted draft points at and the creator must still fetch. */
export interface PendingPicture {
  /** The media id the question already points at. */
  readonly id: string;
  /** The file's title on Commons, `File:…` with spaces — or, with `wiki`, the title of a Wikipedia article. */
  readonly title: string;
  /** The Wikipedia ("en", "bg") of an article whose main picture is meant; absent for a Commons file. */
  readonly wiki?: string;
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

/** The Wikipedias whose articles' main pictures can be fetched (the app's connect-src lists their hosts). */
export const PICTURE_WIKIS = ["en", "bg"] as const;

/** An article page of one of those Wikipedias: `https://en.wikipedia.org/wiki/Eiffel_Tower`. */
const ARTICLE_PAGE = /^https?:\/\/(en|bg)\.(?:m\.)?wikipedia\.org\/wiki\/([^?#]+)/i;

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

// What is wrong with a draft (convert.ts), said so an assistant can fix it by itself: where, which rule,
// and the numbers of the rule. `error` stops the quiz from being made; `fixed` was put right while reading
// (a text cut to its longest length, a number brought into its range) and is only reported. The words come
// in every quiz language (German in issue-de.ts): the person reads them in the app's language and sends the same
// words on to their assistant, which reads any. `WORDS` needs one entry per language of QUIZ_LANGUAGES.
import type { QuizLang } from "../languages.ts";
import { DE_ISSUE_WORDS } from "./issue-de.ts";

/** Every rule a draft can break. */
export type DraftCode =
  | "not-object"
  | "wrong-type"
  | "no-rounds"
  | "too-many-rounds"
  | "rounds-room"
  | "round-wrong-kind"
  | "unknown-round-type"
  | "no-questions"
  | "too-many-questions"
  | "questions-room"
  | "wrong-count"
  | "question-no-text"
  | "answer-missing"
  | "options-count"
  | "option-empty"
  | "correct-missing"
  | "correct-unknown"
  | "accepted-too-few"
  | "digit-invalid"
  | "task-no-text"
  | "picture-not-commons"
  | "picture-not-found"
  | "picture-not-image"
  | "picture-no-article"
  | "picture-no-flag"
  | "picture-no-artwork"
  | "pictures-missing"
  | "clip-and-picture"
  | "clip-not-in-this-round"
  | "cut-range"
  | "want-empty"
  | "want-address"
  | "free-not-commons"
  | "too-many-clips"
  | "name-missing"
  | "list-too-long"
  | "field-ignored"
  | "text-too-long"
  | "number-out-of-range"
  | "language-unknown"
  | "number-invalid"
  | "tiebreak-missing"
  | "tiebreak-few"
  | "tiebreak-moved"
  | "tiebreak-twice"
  | "tiebreak-ignored";

/** Numbers and words of a broken rule, for its message. */
export type IssueValues = Readonly<Record<string, string | number>>;

/** One thing wrong with a draft. */
export interface DraftIssue {
  /** `error`: the quiz cannot be made until it is fixed. `fixed`: put right while reading. */
  readonly level: "error" | "fixed";
  /** Where, as a path into the draft: `rounds[2].questions[0].options`. Places count from 0. */
  readonly path: string;
  readonly code: DraftCode;
  /** `round` and `question` (counted from 1, when the issue is inside one) and the rule's own numbers. */
  readonly values: IssueValues;
}

/** The languages the messages come in: every language a quiz can be in. */
export type IssueLang = QuizLang;

/** The words of a language: each rule with `{name}` where a value goes, the places and the message's first line. */
interface IssueWords {
  readonly rules: Readonly<Record<DraftCode, string>>;
  readonly round: string;
  readonly question: string;
  /** The message's first line — the same in every job, the prompts name it — and what to send again, per job. */
  readonly head: string;
  readonly again: Readonly<Record<IssueTarget, string>>;
  /** The words for which picture of an article was asked (`{show}`). */
  readonly shows: Readonly<Record<string, string>>;
  /** `number-out-of-range` for a number that may have decimals (a tiebreak answer: its values carry `decimals`). */
  readonly decimalRange: string;
}

/** What the assistant was asked for: a whole quiz, one round to add, questions to add. */
export type IssueTarget = "quiz" | "round" | "questions";

const EN: IssueWords = {
  round: "Round {round}",
  question: "question {question}",
  head: "Quizmage could not take the quiz.",
  again: {
    quiz: "Fix these problems and send the whole quiz again, in one code block as before:",
    round: "Fix these problems and send the new round and its tiebreak questions again, as one list in one code block — not the quiz's own rounds:",
    questions: "Fix these problems and send ALL the new questions again, as { \"questions\": [ … ] } in one code block:",
  },
  shows: { photo: "main picture", flag: "flag", logo: "logo", arms: "coat of arms", map: "location map" },
  decimalRange: "{value} is not allowed here (numbers from {min} to {max}, with at most {decimals} decimals); {used} was used.",
  rules: {
    "not-object": "The quiz must be one JSON object with a \"rounds\" list.",
    "wrong-type": "This must be {expected}.",
    "no-rounds": "The quiz has no rounds. Add at least one round to \"rounds\".",
    "too-many-rounds": "Rounds in a quiz: at most {max}; this one has {found}. Remove or merge rounds.",
    "rounds-room": "New rounds that still fit in the quiz: {room} (at most {max} in all); sent: {found}. Send fewer.",
    "round-wrong-kind": "No round of the kind asked for came. Send ONE round with \"type\": \"{kind}\".",
    "unknown-round-type": "Unknown round type \"{type}\". Use one of: {allowed}.",
    "no-questions": "This round has no questions. Add at least one question to \"questions\".",
    "too-many-questions": "Questions in a round: at most {max}; this one has {found}. Split it into two rounds.",
    "questions-room": "New questions that still fit in the round: {room} (at most {max} in all); sent: {found}. Send fewer.",
    "wrong-count": "Questions in a \"{type}\" round: exactly {expected}; this one has {found}.",
    "question-no-text": "The question has no text. Put the question in \"q\".",
    "answer-missing": "The question has no answer. Give \"a\" (a text, or true / false), or \"options\" with \"correct\".",
    "options-count": "Options of a multiple-choice question: {min} to {max}; this one has {found}.",
    "option-empty": "Option {option} is empty. Every option needs a text.",
    "correct-missing": "No option is marked as right. Set \"correct\" to the number of the right option (the first is 1), or a list of numbers.",
    "correct-unknown": "\"correct\" is \"{value}\", which does not name one option. Write the option's number without quotes (the first option is 1).",
    "accepted-too-few": "Answers this Golden pyramid question asks for: {needed}, so \"accepted\" must list at least that many; it lists {found}.",
    "digit-invalid": "A Safe question is answered with one digit. Set \"digit\" to a whole number from 0 to 9.",
    "task-no-text": "A free game needs its task. Put what the teams must do in \"text\".",
    "picture-not-commons": "\"{value}\" names no picture Quizmage can fetch. Write the exact title of an English Wikipedia article (\"Eiffel Tower\"), { \"of\": \"Japan\", \"show\": \"flag\" }, { \"flag\": \"jp\" }, { \"artwork\": \"…\", \"artist\": \"…\" } or an exact Commons file (\"File:….jpg\").",
    "picture-not-found": "There is no file \"{title}\" on Wikimedia Commons. Give the exact title of a Wikipedia article whose main picture shows it instead (\"Eiffel Tower\") — never guess a file name.",
    "picture-not-image": "\"{title}\" on Wikimedia Commons is not a picture Quizmage can show. Choose a photo or a drawing (JPEG, PNG, WebP or GIF).",
    "picture-no-article": "Wikipedia ({wiki}) has no article \"{title}\" with a free {show}. Give the exact title of another article that has one (a person, a place, a country, an animal…) — album covers, film posters and most modern logos are not free.",
    "picture-no-flag": "FlagCDN has no flag \"{code}\". Use the country's two-letter ISO 3166 code (\"bg\", \"jp\", \"us-ca\" for a US state), or { \"of\": \"…\", \"show\": \"flag\" } for another flag.",
    "picture-no-artwork": "The Art Institute of Chicago has no public-domain artwork \"{title}\"{artist}. Name the work by its Wikipedia article instead ({ \"of\": \"The Starry Night\" }), or choose another one.",
    "pictures-missing": "The person asked for pictures and the quiz has {found}. At least {needed} questions need one (one standard round all of pictures, about one in four of the others): add them as the section Pictures says.",
    "clip-and-picture": "A question plays or shows one file of its own: \"picture\", \"audio\" or \"video\"; this one has {found}. Keep one (a picture can also go in \"answerPicture\").",
    "clip-not-in-this-round": "A \"{type}\" round cannot play audio or video. Move the question to a standard or Safe round, or write one that needs no \"{field}\".",
    "cut-range": "The part to keep must not start before 0 s and must be at least {min} s long. \"from\" and \"to\" are seconds of the file.",
    "want-empty": "Say in \"want\" what the person should add, in words they can find it by (\"The first 20 s of the Bulgarian anthem\"); it is needed beside \"free\" too.",
    "want-address": "Leave the web address out of \"want\": the person reads these words in Quizmage, and no address is opened or fetched. Say what to add in words they can find it by.",
    "free-not-commons": "\"{value}\" names no free {type} Quizmage can fetch. Give the exact name of a file on Wikimedia Commons (\"File:….ogg\") or { \"of\": \"Bulgaria\", \"play\": … } with one of {allowed} — never a web address. When there is no free one, leave \"free\" out and describe the file in \"want\": the person adds their own.",
    "too-many-clips": "Files a quiz may wait for: at most {max}; this one asks for {found}. Leave some \"audio\" and \"video\" out.",
    "name-missing": "The name was missing; \"{used}\" was used.",
    "list-too-long": "Entries a list may have: {max}; only the first {max} were kept.",
    "field-ignored": "\"{field}\" is not used in a \"{type}\" round and was left out.",
    "text-too-long": "The text was longer than {max} characters and was cut. Shorten it.",
    "number-out-of-range": "{value} is not allowed here (whole numbers from {min} to {max}, in steps of {step}); {used} was used.",
    "language-unknown": "Language \"{value}\" is not supported; \"{used}\" was used. Use \"en\", \"bg\" or \"de\".",
    "number-invalid": "A tiebreak answer is one number: a JSON number with a dot for decimals (1989, 8848.86); this question was left out.",
    "tiebreak-missing": "The quiz needs exactly {expected} tiebreak questions in \"tiebreak\", each with \"q\" and \"number\"; it has {found}.",
    "tiebreak-few": "New tiebreak questions asked for: {expected}, each with \"q\" and one \"number\"; the answer has {found} that can be played.",
    "tiebreak-moved": "Tiebreak questions go in the quiz's \"tiebreak\" list, not in \"rounds\"; this round was read as them.",
    "tiebreak-twice": "The quiz already has its tiebreak questions; this \"tiebreak\" round in \"rounds\" was left out.",
    "tiebreak-ignored": "The quiz already has enough tiebreak questions; these were left out.",
  },
};

const BG: IssueWords = {
  round: "Рунд {round}",
  question: "въпрос {question}",
  head: "Quizmage не можа да приеме куиза.",
  again: {
    quiz: "Поправи тези проблеми и изпрати целия куиз отново, в един блок с код, както преди:",
    round: "Поправи тези проблеми и изпрати новия рунд и въпросите за дузпи отново, като един списък в един блок с код — не рундовете, които куизът вече има:",
    questions: "Поправи тези проблеми и изпрати ВСИЧКИ нови въпроси отново, като { \"questions\": [ … ] } в един блок с код:",
  },
  shows: { photo: "свободна главна снимка", flag: "свободно знаме", logo: "свободно лого", arms: "свободен герб", map: "свободна карта" },
  decimalRange: "{value} не е позволено тук (числа от {min} до {max}, с най-много {decimals} знака след десетичния знак); използвано е {used}.",
  rules: {
    "not-object": "Куизът трябва да е един JSON обект със списък \"rounds\".",
    "wrong-type": "Тук трябва да има {expected}.",
    "no-rounds": "Куизът няма рундове. Добави поне един рунд в \"rounds\".",
    "too-many-rounds": "Рундове в един куиз: най-много {max}; в този са {found}. Махни или слей рундове.",
    "rounds-room": "Нови рундове, които още се побират в куиза: {room} (най-много {max} общо); изпратени: {found}. Изпрати по-малко.",
    "round-wrong-kind": "Не дойде рунд от поискания вид. Изпрати ЕДИН рунд с \"type\": \"{kind}\".",
    "unknown-round-type": "Непознат вид рунд \"{type}\". Използвай един от: {allowed}.",
    "no-questions": "Този рунд няма въпроси. Добави поне един въпрос в \"questions\".",
    "too-many-questions": "Въпроси в един рунд: най-много {max}; в този са {found}. Раздели го на два рунда.",
    "questions-room": "Нови въпроси, които още се побират в рунда: {room} (най-много {max} общо); изпратени: {found}. Изпрати по-малко.",
    "wrong-count": "Въпроси в рунд от вида \"{type}\": точно {expected}; в този са {found}.",
    "question-no-text": "Въпросът няма текст. Сложи въпроса в \"q\".",
    "answer-missing": "Въпросът няма отговор. Дай \"a\" (текст или true / false) или \"options\" с \"correct\".",
    "options-count": "Възможни отговори на въпрос с избор: от {min} до {max}; в този са {found}.",
    "option-empty": "Отговор {option} е празен. Всеки възможен отговор трябва да има текст.",
    "correct-missing": "Нито един отговор не е отбелязан като верен. Сложи в \"correct\" номера на верния отговор (първият е 1) или списък с номера.",
    "correct-unknown": "\"correct\" е \"{value}\", което не посочва един от отговорите. Напиши номера на отговора без кавички (първият е 1).",
    "accepted-too-few": "Отговори, които този въпрос от Златната пирамида иска: {needed}, затова \"accepted\" трябва да изброи поне толкова; изброява {found}.",
    "digit-invalid": "На въпрос от Сейфа се отговаря с една цифра. Сложи в \"digit\" цяло число от 0 до 9.",
    "task-no-text": "Свободната игра има нужда от задача. Напиши в \"text\" какво правят отборите.",
    "picture-not-commons": "\"{value}\" не посочва снимка, която Quizmage може да изтегли. Напиши точното заглавие на статия от английската Уикипедия (\"Eiffel Tower\"), { \"of\": \"Japan\", \"show\": \"flag\" }, { \"flag\": \"jp\" }, { \"artwork\": \"…\", \"artist\": \"…\" } или точен файл от Commons (\"File:….jpg\").",
    "picture-not-found": "В Wikimedia Commons няма файл \"{title}\". Вместо това дай точното заглавие на статия от Уикипедия, чиято главна снимка го показва (\"Eiffel Tower\") — никога не измисляй име на файл.",
    "picture-not-image": "\"{title}\" в Wikimedia Commons не е изображение, което Quizmage може да покаже. Избери снимка или рисунка (JPEG, PNG, WebP или GIF).",
    "picture-no-article": "В Уикипедия ({wiki}) няма статия \"{title}\" със {show}. Дай точното заглавие на друга статия, която има (човек, място, държава, животно…) — обложки на албуми, плакати на филми и повечето съвременни логота не са свободни.",
    "picture-no-flag": "FlagCDN няма знаме \"{code}\". Използвай двубуквения код ISO 3166 на държавата (\"bg\", \"jp\", \"us-ca\" за щат в САЩ) или { \"of\": \"…\", \"show\": \"flag\" } за друго знаме.",
    "picture-no-artwork": "Art Institute of Chicago няма произведение в обществено достояние \"{title}\"{artist}. Посочи произведението чрез статията му в Уикипедия ({ \"of\": \"The Starry Night\" }) или избери друго.",
    "pictures-missing": "Човекът поиска снимки, а в куиза има {found}. Поне {needed} въпроса трябва да имат снимка (един обикновен рунд изцяло от снимки, около един от четири от останалите): добави ги, както казва разделът Pictures.",
    "clip-and-picture": "Един въпрос показва или пуска един свой файл: \"picture\", \"audio\" или \"video\"; този има {found}. Остави един (снимка може да има и в \"answerPicture\").",
    "clip-not-in-this-round": "В рунд от вида \"{type}\" не може да се пуска звук или видео. Премести въпроса в обикновен рунд или в Сейфа, или напиши такъв, който няма нужда от \"{field}\".",
    "cut-range": "Частта, която остава, не може да започва преди 0 сек и трябва да е дълга поне {min} сек. \"from\" и \"to\" са секунди от файла.",
    "want-empty": "Напиши в \"want\" какво да добави човекът, с думи, по които да го намери (\"Първите 20 сек от химна на България\"); нужно е и когато има \"free\".",
    "want-address": "Махни уеб адреса от \"want\": човекът чете тези думи в Quizmage и никой адрес не се отваря или тегли. Опиши какво да добави с думи, по които да го намери.",
    "free-not-commons": "\"{value}\" не посочва свободен файл ({type}), който Quizmage може да изтегли. Дай точното име на файл от Wikimedia Commons (\"File:….ogg\") или { \"of\": \"Bulgaria\", \"play\": … } с едно от {allowed} — никога уеб адрес. Ако няма свободен, махни \"free\" и опиши файла в \"want\": човекът добавя свой.",
    "too-many-clips": "Файлове, които един куиз може да чака: най-много {max}; този иска {found}. Махни част от \"audio\" и \"video\".",
    "name-missing": "Липсваше име; използвано е \"{used}\".",
    "list-too-long": "Записи, които един списък може да има: {max}; запазени са първите {max}.",
    "field-ignored": "\"{field}\" не се използва в рунд от вида \"{type}\" и е пропуснато.",
    "text-too-long": "Текстът беше по-дълъг от {max} знака и е съкратен. Скъси го.",
    "number-out-of-range": "{value} не е позволено тук (цели числа от {min} до {max}, през {step}); използвано е {used}.",
    "language-unknown": "Езикът \"{value}\" не се поддържа; използван е \"{used}\". Използвай \"en\", \"bg\" или \"de\".",
    "number-invalid": "Отговорът на въпрос за дузпи е едно число: JSON число с точка за десетичните (1989, 8848.86); този въпрос е пропуснат.",
    "tiebreak-missing": "Куизът трябва да има точно {expected} въпроса за дузпи в \"tiebreak\", всеки с \"q\" и \"number\"; има {found}.",
    "tiebreak-few": "Поискани нови въпроса за дузпи: {expected}, всеки с \"q\" и едно \"number\"; в отговора има {found}, които могат да се играят.",
    "tiebreak-moved": "Въпросите за дузпи са в списъка \"tiebreak\" на куиза, не в \"rounds\"; този рунд е прочетен като тях.",
    "tiebreak-twice": "Куизът вече има въпроси за дузпи; този рунд \"tiebreak\" в \"rounds\" е пропуснат.",
    "tiebreak-ignored": "Куизът вече има достатъчно въпроси за дузпи; тези са пропуснати.",
  },
};

const WORDS: Readonly<Record<IssueLang, IssueWords>> = { en: EN, bg: BG, de: DE_ISSUE_WORDS };

/** Puts the values in place of `{name}`. */
function fill(text: string, values: IssueValues): string {
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = values[name];
    return value === undefined ? placeholder : String(value);
  });
}

/** "Round 3, question 2: " — where an issue is, for a person and for an assistant. */
function placeOf(values: IssueValues, words: IssueWords): string {
  const round = values["round"] === undefined ? "" : fill(words.round, values);
  const question = values["question"] === undefined ? "" : fill(words.question, values);
  const place = [round, question].filter((part) => part !== "").join(", ");
  return place === "" ? "" : `${place.charAt(0).toUpperCase()}${place.slice(1)}: `;
}

/** The most a message quotes of one value the draft sent, in UTF-16 units: enough to find it, never the whole draft back. */
export const QUOTE_MAX = 120;

/** A value as a message quotes it: a long one is cut, with "…" — a draft's own text never fills the answer about it. */
function clipped(value: string): string {
  return value.length <= QUOTE_MAX ? value : `${value.slice(0, QUOTE_MAX).replace(/[\uD800-\uDBFF]$/u, "")}…`;
}

/**
 * An issue as one sentence that names the place, the rule and the fix.
 * @param issue - the issue
 * @param lang - the language of the words (English unless said)
 */
export function issueText(issue: DraftIssue, lang: IssueLang = "en"): string {
  const words = WORDS[lang];
  const quoted = Object.fromEntries(Object.entries(issue.values).map(([name, value]) => [name, typeof value === "string" ? clipped(value) : value]));
  const show = quoted["show"];
  const artist = quoted["artist"];
  const values = {
    ...quoted,
    ...(typeof show === "string" ? { show: words.shows[show] ?? show } : {}),
    ...(artist === undefined ? {} : { artist: artist === "" ? "" : ` (${String(artist)})` }),
  };
  const rule = issue.code === "number-out-of-range" && issue.values["decimals"] !== undefined ? words.decimalRange : words.rules[issue.code];
  return `${placeOf(values, words)}${fill(rule, values)} (${issue.path === "" ? "quiz" : clipped(issue.path)})`;
}

/**
 * The message a person sends back to their assistant: every error, then what to do; `""` when nothing must be fixed.
 * @param issues - what the reading found
 * @param lang - the language of the words (English unless said)
 * @param target - what the assistant was asked for (a whole quiz unless said)
 */
export function issuesForAssistant(issues: readonly DraftIssue[], lang: IssueLang = "en", target: IssueTarget = "quiz"): string {
  const errors = issues.filter((issue) => issue.level === "error");
  if (errors.length === 0) return "";
  const words = WORDS[lang];
  return [`${words.head} ${words.again[target]}`, ...errors.map((issue) => `- ${issueText(issue, lang)}`)].join("\n");
}

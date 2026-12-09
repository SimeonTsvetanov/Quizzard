// The quizzes the paste corpus (corpus.ts) is made of: a whole Bulgarian quiz the size the instructions ask for
// by default (4 rounds of 8 and the 5 tiebreak questions) and smaller English and German ones, all written the way
// assistants write them — quotes („…“ in German and Bulgarian), apostrophes, brackets and dashes inside the texts.

/** A Bulgarian quiz of 4 rounds × 8 questions and 5 tiebreak questions, as an assistant answers the instructions. */
export const QUIZ_BG = {
  name: "Петъчен куиз в „Под липите“",
  language: "bg",
  teams: 6,
  rounds: [
    {
      type: "standard",
      name: "Българска литература",
      seconds: 30,
      points: 1,
      questions: [
        { q: "Кой е написал „Под игото“?", a: "Иван Вазов" },
        { q: "Как се казва главният герой на „Бай Ганьо“?", a: "Ганьо Балкански" },
        { q: "Кой поет загива на 5 юни 1876 г.?", options: ["Христо Ботев", "Пейо Яворов", "Димчо Дебелянов", "Гео Милев"], correct: 1 },
        { q: "„Железният светилник“ е роман на Димитър Талев.", a: true },
        { q: "Кой написа стихотворението „Аз съм българче“?", a: "Иван Вазов", explanation: "Учи се наизуст в първи клас." },
        { q: "Кои от тези са разкази на Елин Пелин?", options: ["„Андрешко“", "„Косачи“", "„Дядо Йоцо гледа“", "„Гераците“"], correct: [1, 2] },
        { q: "Как се казва сборникът с „Българска антология“ [1910] на Пенчо Славейков?", a: "„На острова на блажените“" },
        { q: "Кой е авторът на „Тютюн“?", a: "Димитър Димов", points: 2, pointsNote: "1 за името, 1 за фамилията" },
      ],
    },
    {
      type: "standard",
      name: "География",
      seconds: 30,
      points: 1,
      questions: [
        { q: "Кой е най-високият връх на Балканския полуостров?", a: "Мусала" },
        { q: "През кой град минава река Марица?", options: ["Пловдив", "Варна", "Русе", "Бургас"], correct: 1 },
        { q: "Колко са областите в България?", a: "28" },
        { q: "Дунав е най-дългата река в Европа.", a: false, explanation: "Най-дългата е Волга." },
        { q: "Кое е най-голямото езеро в България?", a: "Бургаското (Вая)" },
        { q: "В коя планина е Рилският манастир?", a: "Рила" },
        { q: "С кои държави граничи България?", options: ["Румъния", "Гърция", "Унгария", "Турция"], correct: [1, 2, 4] },
        { q: "Как се казва нос на Черно море с 'малък Гибралтар' за прякор?", a: "Калиакра" },
      ],
    },
    {
      type: "standard",
      name: "Музика и кино",
      seconds: 45,
      points: 1,
      questions: [
        { q: "Коя група пее „Хайде да се напием“?", a: "Ахат" },
        { q: "Кой изпълнява „Синя пролет“?", a: "Лили Иванова", explanation: "Песента е от 1975 г." },
        { q: "В кой филм звучи „Една българска роза“?", a: "„Една жена на 33“" },
        { q: "Кой е режисьор на „Козият рог“ (1972)?", options: ["Методи Андонов", "Рангел Вълчанов", "Едуард Захариев", "Людмил Стайков"], correct: 1 },
        { q: "Кой е най-известният български оперен бас?", a: "Борис Христов" },
        { q: "„Мера според мера“ е филм на Георги Дюлгеров.", a: true },
        { q: "Как се казва героят на Тодор Колев в „Двойникът“?", a: "Асен Гюзелев / Калоян" },
        { q: "Назовете групата и песента.", a: "ФСБ — „Не си отивай“", points: 2, pointsNote: "1 за групата, 1 за песента", seconds: 60 },
      ],
    },
    {
      type: "standard",
      name: "Наука и спорт",
      seconds: 30,
      points: 1,
      questions: [
        { q: "Кой българин е изобретил цифровия часовник?", a: "Петър Петров" },
        { q: "Колко гола вкара Христо Стоичков на Мондиал '94?", a: "6" },
        { q: "Какъв е химичният символ на златото?", options: ["Ag", "Au", "Gd", "Go"], correct: 2 },
        { q: "Стефка Костадинова държи световния рекорд в скока на височина.", a: true, explanation: "2,09 м от 1987 г." },
        { q: "Кой е първият български космонавт?", a: "Георги Иванов" },
        { q: "В кой град е стадион „Христо Ботев“ на Ботев Пловдив?", a: "Пловдив" },
        { q: "Колко играчи има един волейболен отбор на игрището?", a: "6" },
        { q: "Какво измерва единицата {паскал}?", a: "Налягане" },
      ],
    },
  ],
  tiebreak: [
    { q: "В коя година е Освобождението на България?", number: 1878 },
    { q: "Колко метра е висок връх Мусала?", number: 2925, unit: "м" },
    { q: "Колко километра е дълъг Дунав в България?", number: 471, unit: "км", explanation: "Реката е северната граница на страната." },
    { q: "В коя година е създадена Българската академия на науките?", number: 1869 },
    { q: "Колко квадратни километра е България?", number: 110993.6, unit: "км²" },
  ],
} as const;

/** An English quiz of 2 rounds × 4 questions and 5 tiebreak questions. */
export const QUIZ_EN = {
  name: "Friday Night Quiz",
  language: "en",
  teams: 4,
  rounds: [
    {
      type: "standard",
      name: "Books & Films",
      seconds: 30,
      points: 1,
      questions: [
        { q: "Who wrote “Hamlet”?", a: "William Shakespeare" },
        { q: "What's the name of the wizard school in Harry Potter?", a: "Hogwarts" },
        { q: "Which of these films won Best Picture?", options: ["Titanic", "Avatar", "Inception", "Gravity"], correct: 1 },
        { q: "\"The Godfather\" was released in 1972.", a: true, explanation: "It premiered in March 1972." },
      ],
    },
    {
      type: "standard",
      name: "Science",
      seconds: 30,
      points: 1,
      questions: [
        { q: "What's the chemical symbol for gold?", a: "Au" },
        { q: "Which planet is known as the Red Planet?", options: ["Venus", "Mars", "Jupiter", "Mercury"], correct: 2 },
        { q: "How many bones are in the human body [adult]?", a: "206" },
        { q: "Light travels faster than sound.", a: true },
      ],
    },
  ],
  tiebreak: [
    { q: "In which year did the Berlin Wall fall?", number: 1989 },
    { q: "How many keys does a standard piano have?", number: 88 },
    { q: "How high is Mount Everest?", number: 8848.86, unit: "m" },
    { q: "In which year did the Titanic sink?", number: 1912 },
    { q: "How many kilometres is a marathon?", number: 42.195, unit: "km" },
  ],
} as const;

/** A German quiz of 2 rounds × 4 questions and 5 tiebreak questions, „…“ around titles as German assistants write. */
export const QUIZ_DE = {
  name: "Quizabend im „Goldenen Hirsch“",
  language: "de",
  teams: 5,
  rounds: [
    {
      type: "standard",
      name: "Bücher & Filme",
      seconds: 30,
      points: 1,
      questions: [
        { q: "Wer schrieb „Faust“?", a: "Johann Wolfgang von Goethe" },
        { q: "Wie heißt der Kater in „Pettersson und Findus“?", a: "Findus" },
        { q: "Welcher Film spielt im „Grand Budapest Hotel“?", options: ["Grand Budapest Hotel", "Titanic", "Casablanca", "Amélie"], correct: 1 },
        { q: "„Das Boot“ kam 1981 in die Kinos.", a: true, explanation: "Der Film startete im September 1981." },
      ],
    },
    {
      type: "standard",
      name: "Natur & Technik",
      seconds: 30,
      points: 1,
      questions: [
        { q: "Welches chemische Symbol hat Gold?", a: "Au" },
        { q: "Welcher Planet heißt „der Rote Planet“?", options: ["Venus", "Mars", "Jupiter", "Merkur"], correct: 2 },
        { q: "Wie viele Knochen hat ein erwachsener Mensch [ungefähr]?", a: "206" },
        { q: "Licht ist schneller als Schall.", a: true },
      ],
    },
  ],
  tiebreak: [
    { q: "In welchem Jahr fiel die Berliner Mauer?", number: 1989 },
    { q: "Wie viele Tasten hat ein Klavier?", number: 88 },
    { q: "Wie hoch ist die Zugspitze?", number: 2962, unit: "m" },
    { q: "Wie lang ist ein Marathon?", number: 42.195, unit: "km" },
    { q: "Wie viele Einwohner hat Liechtenstein, gerundet auf Tausend?", number: 40000 },
  ],
} as const;

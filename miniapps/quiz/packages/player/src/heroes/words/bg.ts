// The heroes' own texts in Bulgarian (heroes PLAN §4). Team names are filled in quoted („Левски“) with
// singular verbs („Левски“ избутва „ЦСКА“ от 1-во място), which reads right for any typed name.
import type { HeroWords } from "./en.ts";

/** Bulgarian texts of the heroes. */
export const bg: HeroWords = {
  magic: {
    wizard: "омагьосва {{b}} със звезди",
    banana: "замерва {{b}} с банани",
    alien: "обстрелва {{b}} със сърчица",
    duck: "се обръща и напръсква {{b}} с вода",
    unicorn: "изстрелва рога си по {{b}}",
    bear: "замеря {{b}} с плюшени сърчица",
    monkey: "мята банани по {{b}} с опашката си",
    rat: "замеря {{b}} със сирене",
    dragon: "бълва огън по {{b}}",
    cow: "пръска {{b}} с мляко",
    beaver: "намига и замеря {{b}} с цветенца",
  },
  scene: {
    magic: "{{a}} {{magic}} и взема {{place}}",
    push: "{{a}} избутва {{b}} от {{place}}",
    enter: "{{a}} излиза на сцената и маха на всички",
    stepIn: "{{a}} заема {{place}}",
    off: "{{a}} изхвърча от сцената",
    edge: "{{a}} отлита чак до ръба",
    toPlace: "{{a}} отлита право на {{place}}",
    landOn: "{{a}} тупва право върху {{b}}",
    getup: "{{a}} става замаян",
    sulk: "{{a}} се цупи: вън от подиума",
    fist: "{{a}} става ядосан и се заканва на {{b}}",
    exit: "{{a}} напуска сцената с наведена глава",
    row: "Всички са тук. Чакаме първите точки.",
    standings: "Класиране: {{list}}",
  },
  live: { after: "След {{round}}: {{list}}" },
  place: "{{nth}} място",
  gained: "+{{n}}",
  points: { one: "точка", other: "точки" },
  more: "и още {{n}}",
  ceremony: {
    win: "{{a}} печели купата",
    clap: "{{a}} ръкопляска",
    grumpy: "{{a}} ръкопляска неохотно",
    sulk: "{{a}} се цупи",
    line: "Награждаване! {{parts}}.",
    share: "{{list}} делят победата",
  },
  shootout: { line: "Дузпи! {{list}} застават на линията." },
  picker: { title: "Изберете герой", button: "{{n}}. Героят на {{team}}: {{hero}}. Смени", short: "{{n}}. {{team}}. Смени героя", team: "Отбор {{n}}", current: "избран", taken: "взет от {{team}}", hint: "Изберете героя, за да го смените." },
  and: " и ",
};

// The heroes' own texts in Bulgarian (heroes PLAN §4). Team names are filled in quoted („Левски“) with
// singular verbs („Левски“ избутва „ЦСКА“ от 1-во място), which reads right for any typed name.
import type { HeroWords } from "./en.ts";

/** Bulgarian texts of the heroes. */
export const bg: HeroWords = {
  name: {
    wizard: "Магьосникът Quizzard",
    "banana-nerd": "Банан Умника",
    "banana-grump": "Банан Сърдитко",
    "banana-goof": "Банан Смешко",
    alien: "Извънземното",
    duck: "Гуменото пате",
    unicorn: "Еднорогът",
  },
  magic: {
    wizard: "омагьосва {{b}} със звезди",
    banana: "замерва {{b}} с банани",
    alien: "обстрелва {{b}} със сърчица",
    duck: "се обръща и напръсква {{b}} с вода",
    unicorn: "изстрелва рога си по {{b}}",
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
  ceremony: {
    win: "{{a}} печели купата",
    clap: "{{a}} ръкопляска",
    grumpy: "{{a}} пляска кисело",
    sulk: "а {{a}} се цупи",
    line: "Награждаване! {{parts}}.",
    share: "{{list}} делят победата",
  },
  tie: { standoff: "{{list}} са наравно: юмруците горе!", won: "{{a}} печели баража" },
  picker: { title: "Избери герой", button: "{{n}}. Героят на {{team}}: {{hero}}. Смени", current: "избран", hint: "Докосни героя, за да го смениш." },
  and: " и ",
};

// The words and the sample data of the tool pages' pictures in every language on show but English (SEO pass S-02):
// the same screens and the same kind of data as the English docs pictures (tests/docs/shots.ts ENGLISH_SHOTS), with
// the names, rounds and quiz written in the page's language. Labels are copied from each mini-app's i18n/<lang>.ts;
// a code added to APP_LANGUAGES fails the typecheck here until its words and data are written.
import type { AppLang } from "../../app.config.ts";
import { QUIZ_FILE_BG, QUIZ_FILE_DE, sampleSheet, type ShotLanguage } from "./shots.ts";

/** Each language but English: its words and its sample data. Sample data only: real-looking first names. */
export const TOOL_SHOT_LANGUAGES: Readonly<Record<Exclude<AppLang, "en">, ShotLanguage>> = {
  bg: {
    labels: {
      generateTeams: "Направи отбори", shuffleAgain: "Разбъркай отново",
      playerName: "Име на играч", newPlayerColour: "Цвят на името на новия играч",
      colours: { red: "Червен", blue: "Син", yellow: "Жълт", green: "Зелен" },
      adjustScore: "Промени точките на {name}", customAdjustment: "Промяна на точките",
    },
    names: ["Мария", "Георги", "Ива", "Калин", "Елена", "Николай", "Петя", "Стоян", "Десислава"],
    players: [
      { name: "Мария", amount: 34, colour: "red" }, { name: "Георги", amount: 27, colour: "blue" }, { name: "Ива", amount: 27, colour: "yellow" },
      { name: "Калин", amount: 12, colour: "green" }, { name: "Елена", amount: -3 },
    ],
    lastScored: "Георги",
    sheet: sampleSheet(["Обща култура", "Музика"], [["Канбера", "Au", "Юпитер", "Оруел", "1969"], ["Сигнал", "ФСБ", "Тангра", "Щурците", "Ахат"]]),
    quiz: QUIZ_FILE_BG,
  },
  de: {
    labels: {
      generateTeams: "Teams auslosen", shuffleAgain: "Neu mischen",
      playerName: "Spielername", newPlayerColour: "Namensfarbe des neuen Spielers",
      colours: { red: "Rot", blue: "Blau", yellow: "Gelb", green: "Grün" },
      adjustScore: "Punkte für {name} ändern", customAdjustment: "Eigene Punkteänderung",
    },
    names: ["Anna", "Lukas", "Mia", "Jonas", "Lena", "Felix", "Hannah", "Paul", "Emma"],
    players: [
      { name: "Anna", amount: 34, colour: "red" }, { name: "Lukas", amount: 27, colour: "blue" }, { name: "Mia", amount: 27, colour: "yellow" },
      { name: "Jonas", amount: 12, colour: "green" }, { name: "Lena", amount: -3 },
    ],
    lastScored: "Lukas",
    sheet: sampleSheet(["Allgemeinwissen", "Musik"], [["Canberra", "Au", "Jupiter", "Orwell", "1969"], ["Nena", "Falco", "Juli", "Kraftwerk", "Heino"]]),
    quiz: QUIZ_FILE_DE,
  },
};

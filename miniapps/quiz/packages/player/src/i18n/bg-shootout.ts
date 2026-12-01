import type { Messages } from "./en.ts";

/** Bulgarian texts of the shootout (TIEBREAK-PLAN §7; one term, "дузпи"): spread into bg.ts as `shootout`. */
export const bgShootout: Messages["shootout"] = {
  title: "Дузпи!",
  sub: "{{count}} отбора са равни с {{points}}",
  rules: "По един въпрос: печели най-близкият отговор. Първият отбор, спечелил въпрос сам, печели куиза.",
  knockout: "При три и повече отбора отпада всеки, който не уцели, когато други уцелят.",
  kicker: "Дузпи · Въпрос {{n}}",
  guess: "Числото на {{team}}",
  readAs: "прочетено: {{value}}",
  invalid: "Не е число",
  noAnswer: "Без отговор",
  noAnswerName: "{{team}}: без отговор",
  right: "{{team}} позна",
  wrong: "{{team}} не позна",
  off: "разлика {{n}}",
  out: "Отпадна",
  dots: "{{team}}: уцелени: {{scored}}, пропуснати: {{missed}}",
  wins: "{{team}} печели дузпите!",
  level: "Още са равни — следващ въпрос.",
  levelLast: "Още са равни — въпросите за дузпи свършиха.",
  knocked: "Отпадат: {{teams}}",
  hintNumber: "Въведете числото на всеки отбор и покажете отговора: печели най-близкият.",
  hintMark: "Покажете отговора и отбележете кой позна.",
  skip: "Към екрана за равенство",
  skipped: "Дузпите са прескочени",
  replay: "Изиграй дузпите",
};

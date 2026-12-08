import type { Messages } from "./en.ts";

/** Bulgarian texts of a game played alone (SOLO-SPEC): spread into bg.ts as `solo`. */
export const bgSolo: Messages["solo"] = {
  yourAnswer: "Вашият отговор",
  yourAnswerIs: "Вашият отговор: {{text}}",
  yourPick: "Вашият избор",
  rightAnswer: "Верен отговор",
  noAnswer: "Няма отговор",
  alone: "Играй сам",
  aloneNote: "Играете сами: натиснете или напишете отговора си на екрана. Натиснатите отговори се точкуват сами. Написаните отбелязвате сами като верни или грешни след рунда.",
  aloneText: "Другите отбори и техните {{points}} ще бъдат премахнати.",
  right: "Вярно",
  wrong: "Грешно",
  markRight: "Отбележи като верен",
  markWrong: "Отбележи като грешен",
  markIt: "Отбележете",
  markFirst: "Първо отбележете всеки написан отговор като верен или грешен.",
  roundSum: "Този рунд: {{points}}",
  fromAnswers: "От Вашите отговори",
  outOf_one: "{{n}} от {{total}} точка",
  outOf_other: "{{n}} от {{total}} точки",
  laughEvery: "Измислете един виц, докато тече таймерът",
  laughPrizes: "Точките си давате сами: първата награда за много смешен виц, втората за смешен",
  laughFirst: "Много смешен",
  laughSecond: "Смешен",
  laughNone: "Не е смешен",
};

import type { Messages } from "./en.ts";

/** Bulgarian texts of the questions asked before something is lost and of the Undo strip: spread into bg.ts as `confirm` and `undo`. */
export const bgConfirm: Pick<Messages, "confirm" | "undo"> = {
  confirm: {
    removeTeamTitle: "Да се премахне ли {{team}}?",
    removeTeamText_one: "Неговите {{points}} от {{count}} рунд ще се загубят.",
    removeTeamText_other: "Неговите {{points}} от {{count}} рунда ще се загубят.",
    remove: "Премахни",
    cancel: "Отказ",
    restartTitle: "Да започне ли играта отначало?",
    restartOnlineText: "Играете онлайн: можете да започнете отначало със същите отбори в същата стая и телефоните остават. Или нова игра: стаята се затваря веднага, телефоните получават съобщение и избирате отново как да играете.",
    restartSame: "Същите отбори",
    restartNew: "Нова игра",
    restartText_one: "Това изчиства {{points}} на {{count}} отбор и връща играта в началото.",
    restartText_other: "Това изчиства {{points}} на {{count}} отбора и връща играта в началото.",
    restart: "Започни отначало",
    exitTitle: "Да излезем ли от играта?",
    exitKept: "Играта се пази: „Играй“ я продължава оттам, докъдето стигнахте.",
    exitLost: "Играта с примерен куиз не се пази: „Играй“ я започва отначало.",
    exit: "Излез",
  },
  undo: {
    action: "Отмени",
    cleared: "Точките са изчистени",
    restarted: "Играта започва отначало",
    jumped: "Отидохте на друг екран",
    back: "Обратно, където бях",
  },
};
